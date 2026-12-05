import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { load } from 'cheerio';
import {
  checkRegistry,
  parseArticle,
  preparePublication,
  PublicationValidationError,
  ownerId,
} from './publication.mjs';
import { fingerprint, isPublic } from './editorial-core.mjs';
import {
  PublisherError,
  checkCredentials,
  fullSha,
  mintInstallation,
  preflight,
  readWithRetry,
  report,
  repositoryApi,
  requireProtection,
  revokeInstallation,
  siteRoot,
  actionsApp,
  requiredCheck,
} from './publisher-github.mjs';

const ledgerPath = 'editorial/approvals.json';
const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
function fileAt(ref, path) {
  const entry = git('ls-tree', '-z', ref, '--', path);
  if (!entry) return null;
  if (
    !entry.startsWith('100644 blob ') ||
    Number(git('cat-file', '-s', ref + ':' + path)) > 1024 * 1024
  )
    throw new PublisherError(
      'Expected a regular article file under 1 MiB.',
      'Submit one regular Markdown file.',
    );
  return git('show', ref + ':' + path);
}
async function fetchRef(ref, wait) {
  return readWithRetry(() => {
    try {
      git('fetch', '--quiet', '--no-tags', 'origin', ref);
      return git('rev-parse', 'FETCH_HEAD').trim();
    } catch (error) {
      if (
        /could not resolve|timed out|failed to connect|connection reset|unexpected disconnect|HTTP 5\d\d/i.test(
          error.stderr ?? '',
        ) ||
        error.code === 'ETIMEDOUT'
      )
        throw new PublisherError(
          'Git fetch failed temporarily.',
          'Rerun when GitHub is reachable.',
          'Temporary',
        );
      throw new PublisherError(
        'Could not fetch the required Git ref.',
        'Check whether the source PR or main ref still exists.',
      );
    }
  }, wait);
}
const registry = (main) =>
  JSON.parse(git('show', main + ':editorial/authors.json'));
const ledgerAt = (main) => JSON.parse(git('show', main + ':' + ledgerPath));
const requestError = (reason) =>
  new PublisherError(
    reason,
    'Review the current single-article PR and explicitly approve its full commit SHA.',
  );
const actorAllowed = (authors, actor, ownerOnly) =>
  actor?.type === 'User' &&
  authors.some(
    (a) =>
      a.githubId === actor.id &&
      (a.id === ownerId || (!ownerOnly && a.selfPublish)),
  );

function approvalRevision(comment) {
  const revision = /^\/publish ([a-f0-9]{40})$/.exec(
    comment?.body?.trim(),
  )?.[1];
  if (
    !revision ||
    !Number.isSafeInteger(comment.id) ||
    comment.id < 1 ||
    !Number.isFinite(Date.parse(comment.created_at)) ||
    Date.parse(comment.created_at) > Date.now() ||
    (comment.updated_at && comment.updated_at !== comment.created_at)
  )
    throw requestError(
      'Expected an original, unedited /publish comment with a full commit SHA.',
    );
  return revision;
}

function prepare(inputs, main) {
  try {
    return preparePublication({ ...inputs, authors: registry(main) });
  } catch (error) {
    // YAML errors can quote arbitrary submission text. Only report our own validation messages.
    if (error instanceof PublicationValidationError)
      throw requestError(error.message);
    throw requestError(
      'The reviewed draft has invalid frontmatter, links, or references.',
    );
  }
}

function ledgerText(ledger, path, prepared) {
  return (
    JSON.stringify({ ...ledger, [path]: prepared.approval }, null, 2) + '\n'
  );
}

export async function runPublisher(env = process.env, wait = sleep) {
  const mode = env.PUBLISHER_MODE ?? 'publish';
  const summarize = (message) => report(message, env);
  const repo = env.GITHUB_REPOSITORY;
  const runURL =
    'https://github.com/' + repo + '/actions/runs/' + env.GITHUB_RUN_ID;
  let stage = 'Request',
    state = 'No publication write attempted.',
    token,
    api,
    number;
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const recovery = mode === 'recovery';
    const health = mode === 'health';
    const verify = recovery && event.inputs?.operation === 'verify';
    const getMain = () => fetchRef('refs/heads/main', wait);
    let initial = await getMain();
    const authors = registry(initial);
    checkRegistry(authors);
    if (!health) {
      number = Number(
        recovery ? event.inputs?.submission_pr : event.issue?.number,
      );
      if (
        !Number.isSafeInteger(number) ||
        number < 1 ||
        (!recovery && !event.issue?.pull_request)
      )
        throw requestError('Expected a submission pull request.');
      if (
        recovery
          ? authors.find((a) => a.id === ownerId).githubId !==
            Number(env.GITHUB_ACTOR_ID)
          : !actorAllowed(authors, event.comment?.user)
      )
        throw requestError(
          'The authenticated account has no delegation for this operation.',
        );
      if (!recovery) approvalRevision(event.comment);
    }

    stage = 'Authentication';
    if (recovery) {
      if (!env.RECOVERY_TOKEN)
        throw new PublisherError(
          'The read-only workflow token is missing.',
          'Check the recovery workflow permissions.',
        );
    } else {
      const key = checkCredentials(
        env.PUBLISHER_CLIENT_ID,
        env.PUBLISHER_PRIVATE_KEY,
      );
      token = await mintInstallation(
        repo,
        env.PUBLISHER_CLIENT_ID,
        key,
        (issued) => {
          if (env.GITHUB_ACTIONS === 'true')
            console.log('::add-mask::' + issued);
        },
      );
    }
    api = repositoryApi(repo, token ?? env.RECOVERY_TOKEN);
    const get = async (path) => (await api(path)).result;
    stage = 'Repository preflight';
    await preflight(api, initial, env);
    if (health) {
      summarize(
        'Publisher health check passed. Token scope, main rules, workflow/check availability, and Pages configuration verified.',
      );
      return;
    }

    stage = 'Editorial approval';
    const commentId = Number(
      recovery ? event.inputs?.approval_comment : event.comment.id,
    );
    if (!Number.isSafeInteger(commentId) || commentId < 1)
      throw requestError('Expected a numeric approval comment ID.');
    async function readApproval(id) {
      const { status, result: comment } = await api(
        'issues/comments/' + id,
        'GET',
        undefined,
        [404],
      );
      if (
        status === 404 ||
        comment.issue_url?.toLowerCase() !==
          'https://api.github.com/repos/' +
            repo.toLowerCase() +
            '/issues/' +
            number ||
        comment.id !== id ||
        !actorAllowed(registry(initial), comment.user, recovery)
      )
        throw requestError(
          'The approval is missing or belongs to a different PR or account.',
        );
      approvalRevision(comment);
      return comment;
    }
    const original = await readApproval(commentId);
    const revision = approvalRevision(original);
    if (
      !recovery &&
      (original.user.id !== event.comment.user.id ||
        original.created_at !== event.comment.created_at ||
        revision !== approvalRevision(event.comment))
    )
      throw requestError('The approval differs from the original event.');
    const assertReviewed = async (allowClosed = false) => {
      const pr = await get('pulls/' + number);
      if (
        (!allowClosed && pr.state !== 'open') ||
        pr.base.repo.full_name.toLowerCase() !== repo.toLowerCase() ||
        pr.base.ref !== 'main' ||
        pr.head.sha !== revision ||
        pr.changed_files !== 1
      )
        throw requestError(
          'The PR no longer points to the exact reviewed article revision.',
        );
    };
    await assertReviewed(true);
    if ((await fetchRef('refs/pull/' + number + '/head', wait)) !== revision)
      throw requestError('The reviewed Git ref has changed.');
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
      throw requestError(
        'Submit exactly one added or modified Markdown article.',
      );
    const path = fields[1],
      raw = fileAt(revision, path),
      previous = fileAt(fork, path);
    const inputs = { path, raw, previous, revision };
    const prepareFrom = (approval) => {
      const prepared = prepare(
        { ...inputs, actor: approval.user, now: approval.created_at },
        initial,
      );
      prepared.approval.approvalComment = approval.id;
      return prepared;
    };

    for (let round = 0; round < 4; round++) {
      stage = 'Editorial approval';
      initial = await getMain();
      const ledger = ledgerAt(initial);
      let prepared = prepareFrom(original);
      const current = fileAt(initial, path);
      let mergeSha;
      if (
        ledger[path]?.reviewedCommit === revision &&
        current &&
        isPublic(parseArticle(current).data, current, ledger[path])
      ) {
        // A recovery PR can be produced independently; verify the exact bytes
        // recorded on main instead of regenerating its timestamp or formatting.
        const published = parseArticle(current);
        const expected = parseArticle(
          prepare(
            {
              ...inputs,
              actor: original.user,
              now: ledger[path].approvedAt,
            },
            initial,
          ).content,
        );
        if (
          !isDeepStrictEqual(published.data, expected.data) ||
          fingerprint(published.body) !== fingerprint(expected.body)
        )
          throw requestError(
            'The published file differs from the reviewed article and expected publication metadata.',
          );
        mergeSha = git('log', '-1', '--format=%H', initial, '--', path).trim();
        prepared = {
          ...prepared,
          data: published.data,
          approval: ledger[path],
        };
      } else {
        if (verify)
          throw new PublisherError(
            'Main has no valid approval for the reviewed revision.',
            'Merge the reviewed recovery PR through the required checks before verifying.',
          );
        await assertReviewed();
        if (current !== previous)
          throw requestError('The target article changed on main.');
        if (recovery) {
          stage = 'Recovery patch';
          const out = env.RECOVERY_OUTPUT;
          if (
            !out ||
            git('rev-parse', 'HEAD').trim() !== initial ||
            git('status', '--porcelain')
          )
            throw new PublisherError(
              'Recovery requires a clean checkout at current main.',
              'Rerun the recovery workflow from main.',
            );
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, prepared.content);
          writeFileSync(ledgerPath, ledgerText(ledger, path, prepared));
          git('add', '--intent-to-add', '--', path, ledgerPath);
          mkdirSync(out, { recursive: true });
          writeFileSync(
            join(out, 'publication.patch'),
            git('diff', '--binary', 'HEAD', '--', path, ledgerPath),
          );
          summarize(
            'Recovery patch ready for owner review. Base `' +
              initial +
              '`, approved draft `' +
              revision +
              '`, SHA-256 `' +
              prepared.approval.sha256 +
              '`. See docs/PUBLISHER-OPERATIONS.md.',
          );
          return;
        }

        stage = 'Publication PR';
        const branch = [
          'publication',
          number,
          revision,
          initial,
          original.user.id,
        ].join('-');
        const ref = await api(
          'git/ref/heads/' + branch,
          'GET',
          undefined,
          [404],
        );
        let sha;
        if (ref.status === 200) {
          sha = ref.result.object.sha;
          if (!fullSha.test(sha)) throw new Error();
          await fetchRef('refs/heads/' + branch, wait);
          const saved = ledgerAt(sha)[path];
          if (saved?.approvalComment !== original.id) {
            if (!Number.isSafeInteger(saved?.approvalComment))
              throw new PublisherError(
                'Publication branch has no traceable approval.',
                'Have the owner inspect and close the old candidate before removing its branch and rerunning.',
              );
            const prior = await readApproval(saved.approvalComment);
            if (
              prior.user.id !== original.user.id ||
              approvalRevision(prior) !== revision
            )
              throw requestError(
                'The existing publication branch has a different approval.',
              );
            prepared = prepareFrom(prior);
          }
          const changed = git(
            'diff',
            '--no-renames',
            '--name-only',
            '-z',
            initial,
            sha,
          )
            .split('\0')
            .filter(Boolean);
          if (
            git('show', '-s', '--format=%P', sha).trim() !== initial ||
            changed.length !== 2 ||
            !changed.includes(path) ||
            !changed.includes(ledgerPath) ||
            fileAt(sha, path) !== prepared.content ||
            fileAt(sha, ledgerPath) !== ledgerText(ledger, path, prepared)
          )
            throw new PublisherError(
              'Publication branch differs from the expected atomic commit.',
              'Inspect the existing candidate before retrying.',
            );
        } else {
          const base = await get('git/commits/' + initial);
          state =
            'Publication branch or PR may exist. Merge has not been attempted.';
          const { result: tree } = await api('git/trees', 'POST', {
            base_tree: base.tree.sha,
            tree: [
              { path, mode: '100644', type: 'blob', content: prepared.content },
              {
                path: ledgerPath,
                mode: '100644',
                type: 'blob',
                content: ledgerText(ledger, path, prepared),
              },
            ],
          });
          const commit = await api('git/commits', 'POST', {
            message: 'Publish reviewed article from #' + number,
            tree: tree.sha,
            parents: [initial],
          });
          sha = commit.result.sha;
          await api('git/refs', 'POST', { ref: 'refs/heads/' + branch, sha });
        }
        state =
          'Publication branch or PR exists. Merge has not been attempted.';
        const prs = await get(
          'pulls?state=all&base=main&head=' +
            encodeURIComponent(repo.split('/')[0] + ':' + branch),
        );
        const pr =
          prs.find((item) => item.state === 'open') ??
          prs[0] ??
          (
            await api('pulls', 'POST', {
              head: branch,
              base: 'main',
              title: 'Publish reviewed article from #' + number,
              body:
                'Reviewed commit `' +
                revision +
                '`, approval https://github.com/' +
                repo +
                '/pull/' +
                number +
                '#issuecomment-' +
                prepared.approval.approvalComment +
                '. ' +
                runURL,
            })
          ).result;
        if (
          pr.state !== 'open' ||
          pr.head.sha !== sha ||
          pr.head.repo.full_name.toLowerCase() !== repo.toLowerCase()
        )
          throw new PublisherError(
            'The candidate PR is closed or its head differs from the prepared commit.',
            'Inspect the candidate and reopen it only after confirming the exact commit.',
          );

        stage = 'Required CI';
        summarize(
          'Validating publication PR #' + pr.number + ' at `' + sha + '`.',
        );
        for (let attempt = 0; ; attempt++) {
          const { check_runs: runs } = await get(
            'commits/' + sha + '/check-runs?check_name=Validate%20site',
          );
          const check = runs.find(
            (r) => r.app?.id === actionsApp && r.name === requiredCheck,
          );
          if (check?.status === 'completed') {
            if (check.conclusion !== 'success')
              throw new PublisherError(
                'Validate site failed on publication PR #' + pr.number + '.',
                'Inspect its CI log and rerun the check after correcting the cause.',
              );
            break;
          }
          if (attempt === 53)
            throw new PublisherError(
              'Validate site has not completed.',
              'Check Actions availability and rerun the original request once CI passes.',
              'Temporary',
            );
          await wait(10000);
        }

        stage = 'Protected merge';
        await assertReviewed();
        if ((await getMain()) !== initial) {
          await api('pulls/' + pr.number, 'PATCH', { state: 'closed' });
          continue;
        }
        await requireProtection(api);
        const live = await readApproval(prepared.approval.approvalComment);
        if (
          approvalRevision(live) !== revision ||
          live.user.id !== prepared.approval.githubId ||
          live.created_at !== prepared.approval.approvedAt
        )
          throw requestError('The approval changed while waiting for CI.');
        state =
          'Merge attempted. Check main and the candidate PR before taking manual action.';
        const merge = await api(
          'pulls/' + pr.number + '/merge',
          'PUT',
          { sha, merge_method: 'squash' },
          [405, 409],
        );
        if (!merge.result.merged) {
          if ((await getMain()) !== initial) {
            await api('pulls/' + pr.number, 'PATCH', { state: 'closed' });
            continue;
          }
          throw new PublisherError(
            'GitHub blocked the merge of PR #' + pr.number + '.',
            'Inspect required reviews, checks and branch rules. Rerun after satisfying them.',
          );
        }
        mergeSha = merge.result.sha;
      }

      stage = 'Public verification';
      state =
        'Article and approval are on main. Public deployment has not been verified.';
      if (!verify && recovery) {
        summarize(
          'This revision is already on main. Run the recovery workflow in verify mode.',
        );
        return;
      }
      const url = await verifyPage({ get, wait, mergeSha, prepared, env });
      state = 'Article hash and public deployment verified.';
      summarize(
        'Published · ' + url + ' · SHA-256 `' + prepared.approval.sha256 + '`',
      );
      if (!recovery) {
        stage = 'Publication receipt';
        await api('issues/' + number + '/comments', 'POST', {
          body:
            'Published · ' +
            url +
            '\n\nSHA-256 `' +
            prepared.approval.sha256 +
            '`',
        });
      }
      return;
    }
    throw new PublisherError(
      'Main changed repeatedly during publication.',
      'Rerun the original request when main settles.',
      'Temporary',
    );
  } catch (error) {
    const diagnostic =
      error instanceof PublisherError
        ? error
        : new PublisherError(
            'The publisher stopped unexpectedly in this stage.',
            'Inspect the failed stage and trusted main configuration, then rerun the original request.',
          );
    const message = [
      'Publication check stopped at **' + stage + '**.',
      'Reason: ' + diagnostic.message,
      'Classification: ' + diagnostic.category,
      'Action: ' + diagnostic.action,
      'Article state: ' + state,
      'Retry: Rerun the original request after correction if its approval and reviewed revision are still valid.',
      'Run: ' + runURL,
    ].join('\n\n');
    summarize(message);
    if (mode === 'publish' && token && api && number) {
      try {
        await api('issues/' + number + '/comments', 'POST', { body: message });
      } catch {
        summarize(
          'Could not write a PR comment. The diagnostic is in this run summary.',
        );
      }
    }
    throw diagnostic;
  } finally {
    if (token) await revokeInstallation(token);
  }
}

export async function verifyPage({
  get,
  wait,
  mergeSha,
  prepared,
  env,
  attempts = 72,
}) {
  if (!fullSha.test(mergeSha)) throw new Error('Missing merge commit SHA.');
  const url = new URL(
    prepared.data.lang +
      '/articles/' +
      encodeURIComponent(prepared.data.urlSlug) +
      '/',
    siteRoot(env),
  ).href;
  const runsAt = async (sha) =>
    (await get('actions/workflows/deploy.yml/runs?branch=main&head_sha=' + sha))
      .workflow_runs;
  for (let attempt = 0; attempt < attempts; attempt++) {
    // CDN can retain an older version with identical title and byline.
    const liveURL = new URL(url);
    liveURL.searchParams.set('publisher', prepared.approval.sha256);
    let deployed;
    try {
      const page = await fetch(liveURL.href, {
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      if (page.ok) {
        const $ = load(await page.text());
        const marker = $('meta[name=publisher-build]').attr('content');
        if (
          fullSha.test(marker ?? '') &&
          $('meta[name=article-sha256]').attr('content') ===
            prepared.approval.sha256 &&
          $('link[rel=canonical]').attr('href') === url &&
          $('meta[name=author]').attr('content') === prepared.byline &&
          $('h1').first().text().trim() === prepared.data.title
        )
          deployed = marker;
      } else if (
        page.status !== 404 &&
        page.status !== 429 &&
        page.status < 500
      ) {
        throw new PublisherError(
          'Public article returned HTTP ' + page.status + '.',
          'Check Pages visibility and the configured public URL.',
        );
      }
    } catch (error) {
      if (error instanceof PublisherError) throw error;
      // Network and CDN propagation are bounded by the verification window.
    }
    if (
      deployed &&
      (await runsAt(deployed)).some((r) => r.conclusion === 'success')
    ) {
      if (
        deployed === mergeSha ||
        (await get('compare/' + mergeSha + '...' + deployed)).status === 'ahead'
      )
        return url;
    }
    const [run] = await runsAt(mergeSha);
    if (
      run?.status === 'completed' &&
      ['failure', 'timed_out', 'action_required'].includes(run.conclusion)
    )
      throw new PublisherError(
        'Pages workflow ended with ' + run.conclusion + '.',
        'Correct the deploy failure, rerun it on main and rerun publication verification.',
      );
    if (attempt + 1 < attempts)
      await wait(Math.min(10000, 1000 * 2 ** attempt));
  }
  throw new PublisherError(
    'The approved article SHA-256 could not be verified on public Pages.',
    'Check the Pages run, public URL and metadata. Rerun verification after deployment or CDN propagation.',
    'Temporary',
  );
}
