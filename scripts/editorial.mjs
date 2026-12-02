import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  existsSync,
} from 'node:fs';
import { resolve, relative, dirname, isAbsolute, sep } from 'node:path';
import matter from 'gray-matter';
import { checkRegistry, parseArticle } from './publication.mjs';
import {
  fingerprint,
  publicationError,
  languages,
  categories,
  tagSlug,
} from './editorial-core.mjs';

const root = resolve('src/content/articles');
const ledgerFile = 'editorial/approvals.json';
const ledger = JSON.parse(readFileSync(ledgerFile, 'utf8'));
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? files(resolve(dir, e.name))
      : /\.mdx?$/.test(e.name)
        ? [resolve(dir, e.name)]
        : [],
  );
}
function key(file) {
  return relative(process.cwd(), file).replaceAll('\\', '/');
}
function articlePath(input) {
  const file = resolve(input ?? '');
  const local = relative(root, file);
  if (
    !local ||
    local.split(sep)[0] === '..' ||
    isAbsolute(local) ||
    !/\.mdx?$/.test(file)
  )
    throw new Error('Use an .md or .mdx file inside src/content/articles/.');
  return file;
}
const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'check') {
    const authors = JSON.parse(readFileSync('editorial/authors.json', 'utf8'));
    checkRegistry(authors);
    const routes = new Set(),
      translations = new Set(),
      tags = new Map();
    let count = 0;
    for (const file of files(root)) {
      const raw = readFileSync(file, 'utf8'),
        { data } = parseArticle(raw);
      if (
        !languages.includes(data.lang) ||
        !key(file).startsWith(`src/content/articles/${data.lang}/`)
      )
        throw new Error(`${key(file)}: language must match its folder.`);
      if (
        data.authorId !== undefined &&
        !authors.some((a) => a.id === data.authorId)
      )
        throw new Error('Unknown author: ' + key(file));
      if (!['draft', 'published'].includes(data.status ?? 'draft'))
        throw new Error(`${key(file)}: invalid status.`);
      if (!/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(data.urlSlug ?? ''))
        throw new Error(
          `${key(file)}: urlSlug must contain letters/numbers separated by hyphens.`,
        );
      const route = `${data.lang}/${data.urlSlug}`;
      if (routes.has(route))
        throw new Error(`Duplicate article route: ${route}`);
      routes.add(route);
      if (data.translationKey) {
        const group = `${data.lang}/${data.translationKey}`;
        if (translations.has(group))
          throw new Error(`Duplicate language in translation group: ${group}`);
        translations.add(group);
      }
      for (const tag of data.tags ?? []) {
        const id = `${data.lang}/${tagSlug(tag)}`;
        if (tags.has(id) && tags.get(id) !== tag)
          throw new Error(`Ambiguous tag: ${tag}`);
        tags.set(id, tag);
      }
      const error = publicationError(data, raw, ledger[key(file)]);
      if (error) throw new Error(`${key(file)}: ${error}`);
      count++;
    }
    console.log(
      `Editorial checks passed: ${count} article files; published content requires an exact SHA-256 approval.`,
    );
  } else if (command === 'new') {
    const [lang, slug, ...titleWords] = args;
    if (
      !languages.includes(lang) ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug ?? '')
    )
      throw new Error(
        'Usage: npm run new:article -- ar my-slug "Article title"',
      );
    const file = resolve(root, lang, `${slug}.md`);
    if (existsSync(file)) throw new Error('That article already exists.');
    mkdirSync(dirname(file), { recursive: true });
    const title = titleWords.join(' ') || slug;
    writeFileSync(
      file,
      matter.stringify(
        '\n## Start here\n\nWrite your article, verify sources, and request editorial review.\n',
        {
          title,
          description:
            'Replace with a concise, accurate summary before publication.',
          lang,
          urlSlug: slug,
          status: 'draft',
          category: categories[0],
          tags: [],
        },
      ),
    );
    console.log(`Created draft: ${key(file)}`);
  } else if (command === 'approve') {
    const file = articlePath(args[0]);
    const editor = args[args.indexOf('--editor') + 1];
    if (
      !args.includes('--confirm') ||
      !args.includes('--editor') ||
      !editor ||
      editor.startsWith('--')
    )
      throw new Error(
        'After human review: npm run approve -- <file> --editor <github-login> --confirm',
      );
    const raw = readFileSync(file, 'utf8'),
      { data } = parseArticle(raw);
    if (
      data.status !== 'published' ||
      !Number.isFinite(new Date(data.publishedAt).getTime())
    )
      throw new Error(
        'Set status: published and a valid publishedAt before approving.',
      );
    ledger[key(file)] = {
      sha256: fingerprint(raw),
      editor,
      approvedAt: new Date().toISOString(),
    };
    writeFileSync(ledgerFile, JSON.stringify(ledger, null, 2) + '\n');
    console.log(
      `Recorded approval for ${key(file)}. Any edit requires renewed review. Commit the article and editorial/approvals.json together.`,
    );
  } else throw new Error('Expected check, new, or approve.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
