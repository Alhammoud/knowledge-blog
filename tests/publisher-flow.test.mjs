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
import { generateKeyPairSync } from 'node:crypto';
import { runPublisher } from '../scripts/publish-request.mjs';
import { fingerprint } from '../scripts/editorial-core.mjs';

const key = generateKeyPairSync('rsa', {
  modulusLength: 2048,
}).privateKey.export({ type: 'pkcs8', format: 'pem' });
const grants = {
  actions: 'read',
  checks: 'read',
  contents: 'write',
  metadata: 'read',
  pages: 'read',
  pull_requests: 'write',
};

// Real Git refs and article bytes, with GitHub/Pages responses confined to this process.
for (const scenario of [
  'moving main',
  'failed CI',
  'blocked merge',
  'lost merge response',
  'different SHA',
  'no approval',
  'owner recovery',
]) {
  test('publisher flow: ' + scenario, async (t) => {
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
        id: 41,
        issue_url: 'https://api.github.com/repos/fixture/blog/issues/1',
        user: {
          id: scenario === 'owner recovery' ? 1 : 2,
          login: 'writer',
          type: 'User',
        },
        body: '/publish ' + revision,
        created_at: '2026-01-02T00:00:00Z',
      },
    };
    writeFileSync('event.json', JSON.stringify(event));
    const env = {
      GITHUB_EVENT_PATH: join(dir, 'event.json'),
      GITHUB_REPOSITORY: 'fixture/blog',
      GITHUB_RUN_ID: '1',
      PUBLISHER_CLIENT_ID: 'fixture',
      PUBLISHER_PRIVATE_KEY: key,
      SITE_URL: 'https://pages.invalid',
      BASE_PATH: '/blog',
    };

    const branches = new Map(),
      candidates = new Map(),
      receipts = [];
    const trees = new Map(),
      pullRequests = new Map();
    let mergeCount = 0,
      moved = false,
      fault = true,
      deployedSha;
    const url = 'https://pages.invalid/blog/en/articles/fixture/';
    if (scenario === 'owner recovery') {
      Object.assign(env, {
        PUBLISHER_MODE: 'recovery',
        RECOVERY_TOKEN: 'read-only',
        RECOVERY_OUTPUT: join(dir, '.git/recovery'),
        GITHUB_ACTOR_ID: '1',
      });
      event.inputs = {
        operation: 'prepare',
        submission_pr: '1',
        approval_comment: '41',
      };
      writeFileSync('event.json', JSON.stringify(event));
    }
    if (scenario === 'different SHA') {
      event.comment.body = '/publish ' + 'c'.repeat(40);
      writeFileSync('event.json', JSON.stringify(event));
    }
    const source = () => ({
      state: 'open',
      base: { repo: { full_name: 'fixture/blog' }, ref: 'main' },
      head: { sha: revision },
      changed_files: 1,
    });
    t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
      if (String(url).startsWith('https://pages.invalid/')) {
        const current = git('show', 'main:' + path);
        return new Response(
          '<meta name="author" content="Writer"><h1>Fixture</h1>' +
            '<link rel="canonical" href="https://pages.invalid/blog/en/articles/fixture/">' +
            '<meta name="publisher-build" content="' +
            deployedSha +
            '">' +
            '<meta name="article-sha256" content="' +
            fingerprint(current + '\n') +
            '">',
        );
      }
      const endpoint = String(url).split('/repos/fixture/blog')[1]?.slice(1);
      const method = options.method ?? 'GET';
      const body = JSON.parse(options.body ?? 'null');
      let result,
        status = 200;
      if (endpoint === 'installation') result = { id: 1, permissions: grants };
      else if (String(url).endsWith('/access_tokens'))
        result = {
          token: 'fixture',
          expires_at: new Date(Date.now() + 3600000).toISOString(),
          permissions: grants,
        };
      else if (String(url).includes('/installation/repositories'))
        result = {
          total_count: 1,
          repositories: [{ full_name: 'fixture/blog' }],
        };
      else if (String(url).endsWith('/installation/token'))
        return new Response(null, { status: 204 });
      else if (endpoint === '')
        result = { default_branch: 'main', allow_squash_merge: true };
      else if (endpoint === 'pages')
        result = {
          build_type: 'workflow',
          public: true,
          html_url: 'https://pages.invalid/blog/',
        };
      else if (endpoint.startsWith('rules/branches/'))
        result = [
          { type: 'deletion' },
          { type: 'non_fast_forward' },
          {
            type: 'pull_request',
            parameters: { allowed_merge_methods: ['squash'] },
          },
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
      else if (endpoint === 'pulls/1') result = source();
      else if (endpoint === 'issues/comments/41') {
        if (scenario === 'no approval') status = 404;
        else result = event.comment;
      } else if (endpoint.startsWith('git/ref/heads/')) {
        const ref = endpoint.slice('git/ref/'.length);
        if (branches.has('refs/' + ref))
          result = { object: { sha: branches.get('refs/' + ref) } };
        else status = 404;
      } else if (endpoint.startsWith('git/commits/'))
        result = {
          tree: {
            sha: git('rev-parse', endpoint.split('/').at(-1) + '^{tree}'),
          },
        };
      else if (endpoint === 'git/trees') {
        const pendingTree = 'tree-' + trees.size;
        trees.set(pendingTree, body.tree);
        result = { sha: pendingTree };
      } else if (endpoint === 'git/commits') {
        // Write the same tree and commit the Git Data API would create, in a
        // separate index so the fixture's main checkout stays untouched.
        const gitIndex = (args, input) =>
          execFileSync('git', args, {
            encoding: 'utf8',
            env: {
              ...process.env,
              GIT_INDEX_FILE: join(dir, '.git/candidate-index'),
            },
            input,
            stdio: ['pipe', 'pipe', 'pipe'],
          }).trim();
        gitIndex(['read-tree', body.parents[0]]);
        for (const { path, content } of trees.get(body.tree)) {
          const blob = gitIndex(['hash-object', '-w', '--stdin'], content);
          gitIndex([
            'update-index',
            '--add',
            '--cacheinfo',
            '100644,' + blob + ',' + path,
          ]);
        }
        const sha = gitIndex([
          'commit-tree',
          gitIndex(['write-tree']),
          '-p',
          body.parents[0],
          '-m',
          body.message,
        ]);
        candidates.set(sha, trees.get(body.tree));
        result = { sha };
      } else if (endpoint === 'git/refs') {
        branches.set(body.ref, body.sha);
        git('update-ref', body.ref, body.sha);
        result = {};
      } else if (endpoint.startsWith('pulls?')) {
        const head = new URL(url).searchParams.get('head').split(':')[1];
        result = [...pullRequests.values()].filter(
          (item) => item.head.ref === head,
        );
      } else if (endpoint === 'pulls') {
        result = {
          number: pullRequests.size + 2,
          state: 'open',
          head: {
            sha: branches.get('refs/heads/' + body.head),
            ref: body.head,
            repo: { full_name: 'fixture/blog' },
          },
        };
        pullRequests.set(result.number, result);
      } else if (endpoint.includes('/check-runs?')) {
        const candidate = candidates.has(endpoint.split('/')[1]);
        if (candidate && !moved && scenario === 'moving main') {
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
              conclusion:
                candidate && fault && scenario === 'failed CI'
                  ? 'failure'
                  : 'success',
            },
          ],
        };
      } else if (method === 'PATCH' && /^pulls\/\d+$/.test(endpoint)) {
        result = pullRequests.get(Number(endpoint.split('/')[1]));
        result.state = 'closed';
      } else if (/^pulls\/\d+\/merge$/.test(endpoint)) {
        if (scenario === 'blocked merge' && fault)
          return Response.json({ merged: false }, { status: 405 });
        mergeCount++;
        for (const entry of candidates.get(body.sha)) {
          mkdirSync(join(dir, entry.path, '..'), { recursive: true });
          writeFileSync(entry.path, entry.content);
          git('add', entry.path);
        }
        git('commit', '-m', 'Publish fixture');
        deployedSha = git('rev-parse', 'HEAD');
        pullRequests.get(Number(endpoint.split('/')[1])).state = 'closed';
        if (scenario === 'lost merge response' && fault)
          throw new TypeError('Connection dropped');
        result = { merged: true, sha: deployedSha };
      } else if (endpoint.startsWith('actions/workflows/'))
        result = endpoint.includes('/runs?')
          ? { workflow_runs: [{ status: 'completed', conclusion: 'success' }] }
          : { state: 'active' };
      else if (endpoint === 'issues/1/comments') {
        receipts.push(body.body);
        result = {};
      } else assert.fail('Unexpected API request ' + method + ' ' + endpoint);
      return Response.json(result ?? {}, { status });
    });

    if (scenario === 'different SHA' || scenario === 'no approval') {
      await assert.rejects(
        runPublisher(env, async () => {}),
        scenario === 'different SHA'
          ? /exact reviewed article revision/
          : /approval is missing/,
      );
      assert.equal(branches.size, 0);
      assert.equal(mergeCount, 0);
      return;
    }
    if (scenario === 'owner recovery') {
      git('update-index', '--assume-unchanged', 'editorial/authors.json');
      // Keep the mock event outside the worktree's status, as Actions does.
      const eventPath = join(dir, '.git/event.json');
      writeFileSync(eventPath, JSON.stringify(event));
      rmSync('event.json');
      env.GITHUB_EVENT_PATH = eventPath;
      await runPublisher(env, async () => {});
      const patch = readFileSync(
        join(env.RECOVERY_OUTPUT, 'publication.patch'),
        'utf8',
      );
      assert.match(patch, /"approvalComment": 41/);
      assert.match(patch, /status: published/);
      assert.equal(branches.size, 0);
      assert.equal(mergeCount, 0);
      git('add', path, 'editorial/approvals.json');
      git('commit', '-m', 'Manually merged fixture');
      deployedSha = git('rev-parse', 'HEAD');
      event.inputs.operation = 'verify';
      writeFileSync(eventPath, JSON.stringify(event));
      await runPublisher(env, async () => {});
      assert.deepEqual(receipts, []);
      return;
    }
    const failures = {
      'failed CI': /Validate site failed/,
      'blocked merge': /GitHub blocked the merge/,
      'lost merge response': /timed out/,
    };
    if (failures[scenario])
      await assert.rejects(
        runPublisher(env, async () => {}),
        failures[scenario],
      );
    fault = false;
    await runPublisher(env, async () => {});
    await runPublisher(env, async () => {});
    assert.equal(mergeCount, 1);
    assert.equal(branches.size, scenario === 'moving main' ? 2 : 1);
    assert.equal(
      receipts.filter((message) => message.startsWith('Published · ' + url))
        .length,
      2,
    );
    const ledger = JSON.parse(readFileSync('editorial/approvals.json', 'utf8'));
    if (scenario === 'moving main')
      assert.equal(ledger.other.editor, 'fixture');
    assert.equal(ledger[path].reviewedCommit, revision);
    assert.equal(ledger[path].approvalComment, 41);
  });
}
