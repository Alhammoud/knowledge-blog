import {
  mkdtempSync,
  cpSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import matter from 'gray-matter';
import { load } from 'cheerio';
import { fingerprint } from './editorial-core.mjs';
const source = process.cwd(),
  dir = mkdtempSync(join(tmpdir(), 'knowledge-blog-test-'));
function run(args, cwd = dir, env = {}, success = true) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  if ((result.status === 0) !== success)
    throw new Error(result.stdout + result.stderr);
  if (success) console.log(result.stdout);
  return result;
}
try {
  for (const file of [
    'src',
    'scripts',
    'public',
    'editorial',
    'astro.config.mjs',
    'tsconfig.json',
    'package.json',
  ])
    cpSync(join(source, file), join(dir, file), { recursive: true });
  symlinkSync(
    join(source, 'node_modules'),
    join(dir, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  // Keep the fixture build independent of all real articles and approvals.
  // The actual repository is validated separately by npm run validate.
  const contentRoot = join(dir, 'src/content/articles');
  rmSync(contentRoot, { recursive: true, force: true });
  const fixtures = [
    'ar/learning-to-question.mdx',
    'ar/notebook-margins.md',
    'en/learning-to-question.md',
    'de/learning-to-question.md',
  ];
  const authorFile = join(dir, 'editorial/authors.json');
  const authors = JSON.parse(readFileSync(authorFile, 'utf8'));
  authors.push({
    id: 'fixture-writer',
    githubId: 42,
    selfPublish: true,
    name: { ar: 'كاتب تجريبي', de: 'Testautor', en: 'Fixture Writer' },
  });
  writeFileSync(authorFile, JSON.stringify(authors));
  const ledger = {};
  for (const file of fixtures) {
    const key = `src/content/articles/${file}`;
    const target = join(dir, key);
    mkdirSync(dirname(target), { recursive: true });
    const input = readFileSync(
      join(source, 'tests/fixtures/articles', `${file}.fixture`),
      'utf8',
    );
    const parsed = matter(input);
    // Synthetic approvals are limited to dedicated test fixtures.
    if (file.startsWith('en/')) parsed.data.authorId = 'fixture-writer';
    parsed.data.status = 'published';
    parsed.data.publishedAt = '2026-01-01';
    const raw = matter.stringify(parsed.content, parsed.data);
    writeFileSync(target, raw);
    ledger[key] = {
      sha256: fingerprint(raw),
      editor: 'test-fixture',
      approvedAt: '2026-01-01T00:00:00Z',
    };
  }
  writeFileSync(join(dir, 'editorial/approvals.json'), JSON.stringify(ledger));
  const draft = `---\ntitle: Secret unpublished marker Z91\ndescription: This article must never reach any generated public output.\nlang: en\nurlSlug: secret-draft\nstatus: draft\ncategory: science\n---\nPRIVATE_DRAFT_CANARY_Z91\n`;
  writeFileSync(join(dir, 'src/content/articles/en/secret-draft.md'), draft);
  const future = draft
    .replaceAll(
      'Secret unpublished marker Z91',
      'Future unpublished marker Z92',
    )
    .replaceAll('secret-draft', 'future-article')
    .replace('status: draft', 'status: published\npublishedAt: 2099-01-01');
  writeFileSync(join(dir, 'src/content/articles/en/future.md'), future);
  ledger['src/content/articles/en/future.md'] = {
    sha256: fingerprint(future),
    editor: 'test-fixture',
    approvedAt: '2026-01-01T00:00:00Z',
  };
  writeFileSync(join(dir, 'editorial/approvals.json'), JSON.stringify(ledger));
  run(['scripts/editorial.mjs', 'check']);
  const buildSha = 'a'.repeat(40);
  run(['node_modules/astro/bin/astro.mjs', 'build'], dir, {
    PUBLISHER_BUILD_SHA: buildSha,
  });
  const html = readFileSync(
    join(dir, 'dist/en/articles/learning-to-question/index.html'),
    'utf8',
  );
  const $ = load(html);
  if (
    $('meta[name=publisher-build]').attr('content') !== buildSha ||
    $('meta[name=article-sha256]').attr('content') !==
      ledger['src/content/articles/en/learning-to-question.md'].sha256
  )
    throw new Error(
      'Public fixture is missing its exact approval hash or build commit.',
    );
  run(['scripts/check-site.mjs']);
  for (const path of [
    'ar/articles/learning-to-question/index.html',
    'de/articles/fragen-lernen/index.html',
    'ar/tags/المعرفة/index.html',
  ])
    if (!existsSync(join(dir, 'dist', path)))
      throw new Error(`Missing published fixture ${path}`);
  run(['node_modules/@playwright/test/cli.js', 'test'], source, {
    TEST_DIST: join(dir, 'dist'),
    FIXTURE_SITE: '1',
  });
  // Approval invalidation and production preview rejection must fail closed.
  const changed = join(dir, 'src/content/articles/en/learning-to-question.md');
  writeFileSync(
    changed,
    readFileSync(changed, 'utf8') + '\nUnreviewed edit.\n',
  );
  const failed = run(['scripts/editorial.mjs', 'check'], dir, {}, false);
  if (!failed.stderr.includes('stale'))
    throw new Error('Expected stale approval failure.');
  run(
    ['node_modules/astro/bin/astro.mjs', 'build'],
    dir,
    { PREVIEW_DRAFTS: '1' },
    false,
  );
  console.log(
    'Integration passed: linked and independent translations, MDX, publication gate, future/draft exclusion, search, sharing, accessibility, and browser flows.',
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
