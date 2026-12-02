import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { load } from 'cheerio';
import { preparePublication, ownerId } from './publication.mjs';
import { fingerprint } from './editorial-core.mjs';

const env = process.env;
const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
const number = Number(event.issue.number);
const actor = event.comment.user;
const revision = /^\/publish ([a-f0-9]{40})$/.exec(
  event.comment.body.trim(),
)?.[1];
const repo = env.GITHUB_REPOSITORY;
const runURL =
  'https://github.com/' + repo + '/actions/runs/' + env.GITHUB_RUN_ID;
const ledgerPath = 'editorial/approvals.json';

async function api(path, method = 'GET', body, allow = []) {
  const res = await fetch('https://api.github.com/repos/' + repo + '/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + env.APP_TOKEN,
      Accept: 'application/vnd.github+json',
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  const result = await res.json();
  if (!res.ok && !allow.includes(res.status))
    throw new Error(
      method + ' ' + path + ': ' + res.status + ' ' + result.message,
    );
  return { status: res.status, result };
}
async function get(path) {
  return (await api(path)).result;
}
const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
function fileAt(ref, path) {
  const entry = git('ls-tree', '-z', ref, '--', path);
  if (!entry) return null;
  if (!entry.startsWith('100644 blob '))
    throw new Error('Expected a regular article file.');
  const object = ref + ':' + path;
  if (Number(git('cat-file', '-s', object)) > 1024 * 1024)
    throw new Error('Article exceeds the GitHub text review limit.');
  return git('show', object);
}
function getMain() {
  git('fetch', '--quiet', 'origin', 'refs/heads/main');
  return git('rev-parse', 'FETCH_HEAD').trim();
}
function registry(main) {
  return JSON.parse(git('show', main + ':editorial/authors.json'));
}
async function assertReviewed() {
  const pr = await get('pulls/' + number);
  if (
    pr.state !== 'open' ||
    pr.base.repo.full_name !== repo ||
    pr.base.ref !== 'main' ||
    pr.head.sha !== revision ||
    pr.changed_files !== 1
  )
    throw new Error(
      'Review the current single-article PR revision and authorize that version.',
    );
}
async function requireProtection() {
  const rules = await get('rules/branches/main?per_page=100');
  if (
    !rules.some((r) => r.type === 'pull_request') ||
    !rules.some(
      (r) =>
        r.type === 'required_status_checks' &&
        r.parameters.strict_required_status_checks_policy &&
        r.parameters.required_status_checks.some(
          (s) => s.context === 'Validate site' && s.integration_id === 15368,
        ),
    )
  )
    throw new Error(
      'Enable the documented main ruleset and required GitHub Actions check before publishing.',
    );
}
const comment = (body) =>
  api('issues/' + number + '/comments', 'POST', { body });
async function createCandidate(main, branch, path, prepared, ledger) {
  const tree = await get('git/commits/' + main);
  const updated = await api('git/trees', 'POST', {
    base_tree: tree.tree.sha,
    tree: [
      { path, mode: '100644', type: 'blob', content: prepared.content },
      {
        path: ledgerPath,
        mode: '100644',
        type: 'blob',
        content:
          JSON.stringify({ ...ledger, [path]: prepared.approval }, null, 2) +
          '\n',
      },
    ],
  });
  const ref = await api('git/ref/heads/' + branch, 'GET', null, [404]);
  let sha;
  if (ref.status === 200) {
    sha = ref.result.object.sha;
    const commit = await get('git/commits/' + sha);
    if (
      commit.tree.sha !== updated.result.sha ||
      commit.parents.length !== 1 ||
      commit.parents[0].sha !== main
    )
      throw new Error(
        'Publication branch has changed. Inspect it before retrying.',
      );
  } else {
    const commit = await api('git/commits', 'POST', {
      message: 'Publish reviewed article from #' + number,
      tree: updated.result.sha,
      parents: [main],
    });
    sha = commit.result.sha;
    await api('git/refs', 'POST', { ref: 'refs/heads/' + branch, sha });
  }
  const prs = await get(
    'pulls?state=open&base=main&head=' +
      encodeURIComponent(repo.split('/')[0] + ':' + branch),
  );
  const pr =
    prs[0] ??
    (
      await api('pulls', 'POST', {
        head: branch,
        base: 'main',
        title: 'Publish: ' + prepared.data.title,
        body: 'Reviewed in #' + number + ' at `' + revision + '`. ' + runURL,
      })
    ).result;
  if (pr.head.sha !== sha || pr.head.repo.full_name !== repo)
    throw new Error('Unexpected publication PR head.');
  return { pr, sha };
}
async function verifyPage(sha, prepared) {
  const base = (env.BASE_PATH ?? '/knowledge-blog').replace(/\/$/, '');
  const url = new URL(
    base +
      '/' +
      prepared.data.lang +
      '/articles/' +
      encodeURIComponent(prepared.data.urlSlug) +
      '/',
    env.SITE_URL,
  ).href;
  for (let attempt = 0; attempt < 100; attempt++) {
    const { workflow_runs: runs } = await get(
      'actions/workflows/deploy.yml/runs?branch=main&head_sha=' + sha,
    );
    const run = runs[0];
    if (run?.status === 'completed') {
      if (run.conclusion !== 'success')
        throw new Error('Deployment ' + run.conclusion + ': ' + run.html_url);
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) {
        const $ = load(await response.text());
        if (
          $('h1').first().text().trim() === prepared.data.title &&
          $('meta[name=author]').attr('content') === prepared.byline
        )
          return url;
      }
    }
    await sleep(10000);
  }
  throw new Error('Could not verify the deployment and public article: ' + url);
}

let permitted = false;
try {
  if (
    !event.issue.pull_request ||
    !revision ||
    actor.type !== 'User' ||
    !Number.isSafeInteger(number)
  )
    throw new Error(
      'Use /publish followed by the reviewed commit on an article PR.',
    );
  const initial = getMain();
  if (
    !registry(initial).some(
      (a) => a.githubId === actor.id && (a.selfPublish || a.id === ownerId),
    )
  )
    throw new Error('Account has no publishing delegation.');
  permitted = true;
  await requireProtection();
  git('fetch', '--quiet', 'origin', 'refs/pull/' + number + '/head');
  if (git('rev-parse', 'FETCH_HEAD').trim() !== revision)
    throw new Error('The review commit has changed.');
  const fork = git('merge-base', initial, revision).trim();
  const fields = git(
    'diff',
    '--no-renames',
    '--name-status',
    '-z',
    fork,
    revision,
  ).split('\0');
  if (
    fields.length !== 3 ||
    !['A', 'M'].includes(fields[0]) ||
    !/^src\/content\/articles\/(ar|de|en)\/[\p{L}\p{M}\p{N} _-]+\.md$/u.test(
      fields[1],
    )
  )
    throw new Error('Submit a single added or modified Markdown article.');
  const path = fields[1],
    raw = fileAt(revision, path),
    previous = fileAt(fork, path);
  const inputs = {
    path,
    raw,
    previous,
    actor,
    revision,
    now: event.comment.created_at,
  };
  let deployed = false;
  for (let round = 0; round < 6 && !deployed; round++) {
    const main = getMain(),
      ledger = JSON.parse(git('show', main + ':' + ledgerPath));
    const prepared = preparePublication({ ...inputs, authors: registry(main) });
    let mergeSha;
    const current = fileAt(main, path);
    if (
      ledger[path]?.reviewedCommit === revision &&
      current &&
      ledger[path].sha256 === fingerprint(current)
    ) {
      mergeSha = git('log', '-1', '--format=%H', main, '--', path).trim();
    } else {
      await assertReviewed();
      if (current !== previous)
        throw new Error(
          'The target article changed on main. Update and review the draft.',
        );
      const branch = ['publication', number, revision, main, actor.id].join(
        '-',
      );
      // Keep timestamps stable across separate comments retrying the same candidate.
      const prior = await api('git/ref/heads/' + branch, 'GET', null, [404]);
      if (prior.status === 200) {
        const entry = await get(
          'contents/' + ledgerPath + '?ref=' + prior.result.object.sha,
        );
        const saved = JSON.parse(Buffer.from(entry.content, 'base64'))[path];
        Object.assign(
          prepared,
          preparePublication({
            ...inputs,
            authors: registry(main),
            now: saved.approvedAt,
          }),
        );
      }
      const { pr, sha } = await createCandidate(
        main,
        branch,
        path,
        prepared,
        ledger,
      );
      console.log('Validating ' + pr.html_url);
      for (let attempt = 0; attempt < 90; attempt++) {
        const { check_runs: runs } = await get(
          'commits/' + sha + '/check-runs?check_name=Validate%20site',
        );
        const check = runs.find(
          (r) => r.app?.id === 15368 && r.name === 'Validate site',
        );
        if (check?.status === 'completed') {
          if (check.conclusion !== 'success')
            throw new Error(
              'Validation ' + check.conclusion + ': ' + check.html_url,
            );
          break;
        }
        if (attempt === 89)
          throw new Error('Validation pending: ' + pr.html_url);
        await sleep(10000);
      }
      await assertReviewed();
      const latest = getMain();
      preparePublication({ ...inputs, authors: registry(latest) });
      if (latest !== main) {
        await api('pulls/' + pr.number, 'PATCH', { state: 'closed' });
        continue;
      }
      await requireProtection();
      const merge = await api(
        'pulls/' + pr.number + '/merge',
        'PUT',
        { sha, merge_method: 'squash' },
        [405, 409],
      );
      if (!merge.result.merged) {
        if (getMain() !== main) {
          await api('pulls/' + pr.number, 'PATCH', { state: 'closed' });
          continue;
        }
        throw new Error(
          'Merge blocked: ' + pr.html_url + ' ' + merge.result.message,
        );
      }
      mergeSha = merge.result.sha;
    }
    const url = await verifyPage(mergeSha, prepared);
    await comment('Published · ' + url);
    const source = await get('pulls/' + number);
    if (source.state === 'open' && source.head.sha === revision)
      await api('pulls/' + number, 'PATCH', { state: 'closed' });
    deployed = true;
  }
  if (!deployed)
    throw new Error(
      'The base branch kept changing. Retry this reviewed request.',
    );
} catch (error) {
  console.error(error.message);
  if (permitted)
    await comment('Publication stopped. ' + error.message + '\n' + runURL);
  process.exitCode = 1;
}
