import {
  mkdtempSync,
  cpSync,
  symlinkSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  rmSync,
  existsSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import matter from 'gray-matter';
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
  symlinkSync(join(source, 'node_modules'), join(dir, 'node_modules'), 'dir');
  const ledger = {};
  for (const lang of ['ar', 'en', 'de'])
    for (const file of readdirSync(join(dir, 'src/content/articles', lang))) {
      const key = `src/content/articles/${lang}/${file}`;
      const input = readFileSync(join(dir, key), 'utf8'),
        parsed = matter(input);
      // These are synthetic approvals ONLY in a disposable copy. The source drafts are never changed.
      parsed.data.status = 'published';
      parsed.data.publishedAt = '2026-01-01';
      const raw = matter.stringify(parsed.content, parsed.data);
      writeFileSync(join(dir, key), raw);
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
  run(['node_modules/astro/bin/astro.mjs', 'build']);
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
