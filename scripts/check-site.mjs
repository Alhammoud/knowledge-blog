import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { sep } from 'node:path';
import { load } from 'cheerio';
import { parseArticle } from './publication.mjs';
import { isPublic } from './editorial-core.mjs';
const dist = resolve(process.env.TEST_DIST || 'dist');
const origin = process.env.SITE_URL || 'https://alhammoud.github.io';
const base = (process.env.BASE_PATH ?? '/knowledge-blog').replace(/\/$/, '');
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}
const errors = [],
  all = files(dist),
  html = all.filter((f) => f.endsWith('.html'));
// The dashboard runs from a separate Node process and must never ship with Pages.
for (const file of all) {
  const route = relative(dist, file).split(sep).join('/');
  if (
    /^(?:admin|api|auth|article|preview|login|logout)(?:[/.]|$)/.test(route)
  ) {
    errors.push(`Private admin route in public output: ${route}`);
  }
  if (
    /\.(?:html|m?js|json|map)$/.test(file) &&
    /ADMIN_OAUTH_CLIENT_SECRET|ADMIN_GITHUB_READ_TOKEN/.test(
      readFileSync(file, 'utf8'),
    )
  ) {
    errors.push(`Private admin data or UI in public output: ${route}`);
  }
}
function localFile(url) {
  const pathname = decodeURIComponent(url.pathname);
  if (base && pathname !== base && !pathname.startsWith(base + '/'))
    return null;
  const p = resolve(dist, `.${pathname.slice(base.length) || '/'}`);
  if (!p.startsWith(dist + sep) && p !== dist) return null;
  if (existsSync(p) && statSync(p).isDirectory()) return join(p, 'index.html');
  return p;
}
for (const file of html) {
  const text = readFileSync(file, 'utf8'),
    $ = load(text);
  const route =
    '/' +
    relative(dist, file)
      .split(sep)
      .join('/')
      .replace(/index\.html$/, '');
  if (!$('title').text()) errors.push(`${route}: missing title`);
  if ($('link[rel=canonical]').length !== 1)
    errors.push(`${route}: missing canonical`);
  const lang = $('html').attr('lang');
  if (!['ar', 'en', 'de'].includes(lang)) errors.push(`${route}: invalid lang`);
  if ($('html').attr('dir') !== (lang === 'ar' ? 'rtl' : 'ltr'))
    errors.push(`${route}: invalid direction`);
  if ($('h1').length !== 1) errors.push(`${route}: must have one h1`);
  for (const element of $('a[href],link[href],img[src],script[src]')) {
    const value = $(element).attr('href') || $(element).attr('src');
    if (!value || /^(mailto:|tel:|data:)/.test(value)) continue;
    const url = new URL(value, `${origin}${base}${route}`);
    if (url.origin !== new URL(origin).origin) continue;
    const target = localFile(url);
    if (!target || !existsSync(target)) {
      errors.push(`${route}: missing local target ${value}`);
      continue;
    }
    if (url.hash && target.endsWith('.html')) {
      const target$ = load(readFileSync(target, 'utf8')),
        id = decodeURIComponent(url.hash.slice(1));
      if (
        !target$('[id]')
          .toArray()
          .some((el) => target$(el).attr('id') === id)
      )
        errors.push(`${route}: missing anchor ${value}`);
    }
  }
  for (const script of $('script[type="application/ld+json"]')) {
    try {
      JSON.parse($(script).text());
    } catch {
      errors.push(`${route}: invalid JSON-LD`);
    }
  }
}
// Check every source against all publicly served textual output, not just routes.
const ledger = JSON.parse(readFileSync('editorial/approvals.json', 'utf8'));
const publicText = all
  .filter((f) => /\.(html|xml|json|js|txt)$/.test(f))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
for (const source of files(resolve('src/content/articles')).filter((f) =>
  /\.mdx?$/.test(f),
)) {
  const raw = readFileSync(source, 'utf8'),
    { data } = parseArticle(raw);
  const key = relative(process.cwd(), source).replaceAll('\\', '/');
  if (!isPublic(data, raw, ledger[key])) {
    const articleURL = `${base}/${data.lang}/articles/${encodeURIComponent(data.urlSlug)}/`;
    if (publicText.includes(articleURL))
      errors.push(`Unpublished URL leaked: ${key}`);
    for (const token of raw.match(/PRIVATE_DRAFT_CANARY_[A-Z0-9]+/g) ?? []) {
      if (publicText.includes(token))
        errors.push(`Unpublished body leaked: ${key}`);
    }
    const route = join(dist, data.lang, 'articles', data.urlSlug, 'index.html');
    if (existsSync(route)) errors.push(`Unpublished route exists: ${key}`);
  }
}
for (const lang of ['ar', 'en', 'de']) {
  if (!existsSync(join(dist, lang, 'rss.xml')))
    errors.push(`Missing ${lang} RSS`);
  const index = JSON.parse(
    readFileSync(join(dist, lang, 'search.json'), 'utf8'),
  );
  for (const item of index)
    if (!item.url.startsWith(`${base}/${lang}/articles/`))
      errors.push(`Search locale/base mismatch: ${item.url}`);
}
if (!existsSync(join(dist, 'sitemap-index.xml')))
  errors.push('Missing sitemap');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(
  `Static output passed: ${html.length} HTML pages, internal links/assets/anchors, structured data, locale feeds/search, and unpublished-content exclusion.`,
);
