import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Real Git refs and article bytes, with GitHub/Pages responses confined to this process.
test('a concurrent publication preserves both approvals; a repeated comment returns the deployed page', async (t) => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'publisher-flow-'));
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const git = (...args) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'core.autocrlf', 'false');
  git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', dir);
  mkdirSync('editorial');
  const owner = {
    id: 'alhammoud',
    githubId: 1,
    selfPublish: true,
    name: { en: 'Owner', de: 'Owner', ar: 'مالك' },
  };
  writeFileSync(
    'editorial/authors.json',
    JSON.stringify([
      owner,
      {
        ...owner,
        id: 'writer',
        githubId: 2,
        name: { en: 'Writer', ar: 'كاتب', de: 'Autor' },
      },
    ]),
  );
  writeFileSync('editorial/approvals.json', '{}\n');
  git('add', '.');
  git('commit', '-m', 'Initial registry');
  git('switch', '-c', 'submission');
  mkdirSync('src/content/articles/en', { recursive: true });
  const path = 'src/content/articles/en/fixture.md';
  writeFileSync(
    path,
    '---\ntitle: Fixture\nauthorId: writer\nlang: en\nurlSlug: fixture\nstatus: draft\n---\n\nArticle.\n',
  );
  git('add', path);
  git('commit', '-m', 'Reviewed draft');
  const revision = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/pull/1/head', revision);
  git('switch', 'main');
  const event = {
    issue: { number: 1, pull_request: {} },
    comment: {
      user: { id: 2, login: 'writer', type: 'User' },
      body: '/publish ' + revision,
      created_at: '2026-01-02T00:00:00Z',
    },
  };
  writeFileSync('event.json', JSON.stringify(event));
  const env = {
    GITHUB_EVENT_PATH: join(dir, 'event.json'),
    GITHUB_REPOSITORY: 'fixture/blog',
    GITHUB_RUN_ID: '1',
    APP_TOKEN: 'fixture',
    SITE_URL: 'https://pages.invalid',
    BASE_PATH: '/blog',
  };
  Object.assign(process.env, env);
  const branches = new Map(),
    candidates = new Map(),
    receipts = [];
  let pendingTree,
    candidate,
    mergeCount = 0,
    moved = false,
    sourceOpen = true;
  const source = () => ({
    state: sourceOpen ? 'open' : 'closed',
    base: { repo: { full_name: 'fixture/blog' }, ref: 'main' },
    head: { sha: revision },
    changed_files: 1,
  });
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (url === 'https://pages.invalid/blog/en/articles/fixture/')
      return new Response(
        '<meta name="author" content="Writer"><h1>Fixture</h1>',
      );
    const endpoint = String(url).split('/repos/fixture/blog/')[1],
      method = options.method ?? 'GET',
      body = JSON.parse(options.body ?? 'null');
    let result,
      status = 200;
    if (endpoint.startsWith('rules/branches/'))
      result = [
        { type: 'pull_request' },
        {
          type: 'required_status_checks',
          parameters: {
            strict_required_status_checks_policy: true,
            required_status_checks: [
              { context: 'Validate site', integration_id: 15368 },
            ],
          },
        },
      ];
    else if (endpoint === 'pulls/1') {
      if (method === 'PATCH') sourceOpen = false;
      result = source();
    } else if (endpoint.startsWith('git/ref/heads/')) {
      result = { message: 'Missing ref' };
      status = 404;
    } else if (endpoint.startsWith('git/commits/'))
      result = { tree: { sha: git('rev-parse', 'main^{tree}') } };
    else if (endpoint === 'git/trees') {
      pendingTree = body.tree;
      result = { sha: 'candidate-tree' };
    } else if (endpoint === 'git/commits') {
      candidate = 'candidate-' + branches.size;
      candidates.set(candidate, pendingTree);
      result = { sha: candidate };
    } else if (endpoint === 'git/refs') {
      branches.set(body.ref, body.sha);
      result = {};
    } else if (endpoint.startsWith('pulls?')) result = [];
    else if (endpoint === 'pulls')
      result = {
        number: branches.size + 1,
        head: { sha: candidate, repo: { full_name: 'fixture/blog' } },
        html_url: 'https://example.invalid/pr',
      };
    else if (endpoint.includes('/check-runs?')) {
      if (!moved) {
        moved = true;
        writeFileSync(
          'editorial/approvals.json',
          JSON.stringify({ other: { editor: 'fixture' } }),
        );
        git('add', 'editorial/approvals.json');
        git('commit', '-m', 'Another publication');
      }
      result = {
        check_runs: [
          {
            app: { id: 15368 },
            name: 'Validate site',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      };
    } else if (method === 'PATCH' && endpoint === 'pulls/2')
      result = { state: 'closed' };
    else if (endpoint === 'pulls/3/merge') {
      mergeCount++;
      for (const entry of candidates.get(body.sha)) {
        mkdirSync(join(dir, entry.path, '..'), { recursive: true });
        writeFileSync(entry.path, entry.content);
        git('add', entry.path);
      }
      git('commit', '-m', 'Publish fixture');
      result = { merged: true, sha: git('rev-parse', 'HEAD') };
    } else if (endpoint.startsWith('actions/workflows/'))
      result = {
        workflow_runs: [{ status: 'completed', conclusion: 'success' }],
      };
    else if (endpoint === 'issues/1/comments') {
      receipts.push(body.body);
      result = {};
    } else throw new Error('Unexpected API request ' + method + ' ' + endpoint);
    return Response.json(result, { status });
  });
  for (const retry of [1, 2])
    await import('../scripts/publish-request.mjs?attempt=' + retry);
  assert.equal(mergeCount, 1);
  assert.equal(branches.size, 2);
  assert.deepEqual(receipts, [
    'Published · https://pages.invalid/blog/en/articles/fixture/',
    'Published · https://pages.invalid/blog/en/articles/fixture/',
  ]);
  const ledger = JSON.parse(readFileSync('editorial/approvals.json', 'utf8'));
  assert.equal(ledger.other.editor, 'fixture');
  assert.equal(ledger[path].reviewedCommit, revision);
});
