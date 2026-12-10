import { load } from 'cheerio';
import {
  fingerprint,
  isPublic,
  publicationError,
} from '../scripts/editorial-core.mjs';
import {
  checkRegistry,
  ownerId,
  parseArticle,
  preparePublication,
} from '../scripts/publication.mjs';
import {
  articlePath,
  createGitHub,
  encodePath,
  fullSha,
  github,
  repo,
} from './github.mjs';

const ledgerPath = 'editorial/approvals.json';
const deployUrl = (run) => run && github + '/actions/runs/' + run.id;
const pullUrl = (number) => github + '/pull/' + number;
const validDate = (date) =>
  typeof date === 'string' && Number.isFinite(Date.parse(date));

async function inBatches(items, read) {
  const results = [];
  for (let start = 0; start < items.length; start += 4) {
    results.push(
      ...(await Promise.all(items.slice(start, start + 4).map(read))),
    );
  }
  return results;
}

function articleRow({ path, sha, raw, authors, change, number, reviewed }) {
  const lang = articlePath.exec(path)[1];
  let data;
  try {
    ({ data } = parseArticle(raw));
    if (
      data.lang !== lang ||
      typeof data.title !== 'string' ||
      !data.title.trim()
    )
      data = null;
  } catch {
    data = null;
  }
  const author =
    data && authors.find((author) => author.id === (data.authorId ?? ownerId));
  return {
    data,
    row: {
      key: (number ?? 'main') + ':' + path,
      articleId: 'knowledge-blog:' + path,
      path,
      sha,
      lang,
      title: data?.title ?? path.split('/').at(-1),
      author: author?.name[lang] ?? null,
      updatedAt: validDate(change?.commit?.committer?.date)
        ? change.commit.committer.date
        : null,
      status: 'unavailable',
      approval: null,
      pull: number ? pullUrl(number) : null,
      review: '/preview?' + new URLSearchParams({ rev: reviewed ?? sha, path }),
      githubRevision:
        github + '/blob/' + (reviewed ?? sha) + '/' + encodePath(path),
      ledger: number ? null : github + '/blob/' + sha + '/' + ledgerPath,
      deployment: null,
      publicUrl: null,
    },
  };
}

async function publicEvidence(api, config, data, row, approval, change) {
  if (
    !change ||
    !row.author ||
    !isPublic(data, change.raw, approval) ||
    !/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u.test(data.urlSlug ?? '')
  )
    return;
  const canonical = new URL(
    data.lang + '/articles/' + encodeURIComponent(data.urlSlug) + '/',
    config.siteRoot,
  );
  const probe = new URL(canonical);
  probe.searchParams.set('publisher', approval.sha256);
  try {
    const response = await config.fetch(probe, {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const $ = load(await response.text());
      const deployed = $('meta[name=publisher-build]').attr('content');
      if (
        fullSha.test(deployed ?? '') &&
        $('meta[name=article-sha256]').attr('content') === approval.sha256 &&
        $('link[rel=canonical]').attr('href') === canonical.href &&
        $('meta[name=author]').attr('content') === row.author &&
        $('h1').first().text().trim() === data.title.trim()
      ) {
        const run = (await api.deployments(deployed)).find(
          (candidate) => candidate.conclusion === 'success',
        );
        if (
          run &&
          (deployed === change.sha ||
            (await api.get('compare/' + change.sha + '...' + deployed))
              .status === 'ahead')
        ) {
          row.status = 'verified';
          row.publicUrl = canonical.href;
          row.deployment = { url: deployUrl(run), result: run.conclusion };
          return;
        }
      }
    } else {
      await response.body?.cancel();
    }
  } catch {
    // Main stays pending verification when public evidence is unavailable.
  }
  const [run] = await api.deployments(change.sha);
  if (run)
    row.deployment = {
      url: deployUrl(run),
      result: run.conclusion ?? run.status,
    };
}

async function ledgerApproval(api, row, record) {
  row.approval = {
    editor: record.editor,
    githubId: Number.isSafeInteger(record.githubId) ? record.githubId : null,
    at: record.approvedAt,
    commit: fullSha.test(record.reviewedCommit ?? '')
      ? record.reviewedCommit
      : null,
    comment: null,
  };
  if (!row.approval.commit) return;
  if (Number.isSafeInteger(record.approvalComment)) {
    const comment = await api.get(
      'issues/comments/' + record.approvalComment,
      true,
    );
    const number = comment?.issue_url?.split('/').at(-1) ?? '';
    if (
      /^\d+$/.test(number) &&
      comment.issue_url.toLowerCase() ===
        'https://api.github.com/repos/' +
          repo.toLowerCase() +
          '/issues/' +
          number &&
      comment.id === record.approvalComment &&
      comment.user?.id === record.githubId &&
      comment.user?.type === 'User' &&
      comment.created_at === record.approvedAt &&
      comment.created_at === comment.updated_at &&
      comment.body?.trim() === '/publish ' + row.approval.commit
    ) {
      row.pull = pullUrl(number);
      row.approval.comment = row.pull + '#issuecomment-' + comment.id;
    }
  }
  if (!row.pull) {
    const associated = await api.pages(
      'commits/' + row.approval.commit + '/pulls',
    );
    const exact = associated.filter(
      (pr) =>
        pr.head?.sha === row.approval.commit &&
        pr.base?.ref === 'main' &&
        pr.base?.repo?.full_name?.toLowerCase() === repo.toLowerCase() &&
        Number.isSafeInteger(pr.number),
    );
    if (exact.length === 1) row.pull = pullUrl(exact[0].number);
  }
}

async function mainArticle(api, config, authors, ledger, sha, path) {
  const [raw, change] = await Promise.all([
    api.file(sha, path),
    api.lastChange(sha, path).catch(() => null),
  ]);
  const record = ledger[path];
  const reviewed =
    record?.sha256 === fingerprint(raw ?? '') &&
    fullSha.test(record?.reviewedCommit ?? '')
      ? record.reviewedCommit
      : null;
  const { row, data } = articleRow({
    path,
    sha,
    raw,
    authors,
    change,
    reviewed,
  });
  if (!data) return row;
  if ((data.status ?? 'draft') === 'draft') {
    row.status = 'draft';
  } else if (
    data.status === 'published' &&
    !publicationError(data, raw, record)
  ) {
    row.status = 'merged';
    await Promise.allSettled([
      ledgerApproval(api, row, record),
      publicEvidence(
        api,
        config,
        data,
        row,
        record,
        change && { sha: change.sha, raw },
      ),
    ]);
  }
  return row;
}

async function submissionRows(api, main, authors, ledger, pull) {
  const sha = pull.head.sha;
  const number = pull.number;
  const files = await api.pages('pulls/' + number + '/files');
  const current = await api.get('pulls/' + number);
  if (
    current.state !== 'open' ||
    current.head.sha !== sha ||
    current.base.ref !== 'main' ||
    current.base.sha !== pull.base.sha
  ) {
    throw new Error('Submission changed while reading');
  }
  return inBatches(
    files.filter(
      (file) => articlePath.test(file.filename) && file.status !== 'removed',
    ),
    async (file) => {
      const path = file.filename;
      const [raw, change] = await Promise.all([
        api.file(sha, path),
        api.lastChange(sha, path).catch(() => null),
      ]);
      if (raw === null) return null;
      const { data, row } = articleRow({
        path,
        sha,
        raw,
        authors,
        change,
        number,
      });
      if (!data) return row;
      if (ledger[path]?.reviewedCommit === sha && ledger[path].sha256) {
        const merged = await api.file(main, path);
        if (merged !== null && fingerprint(merged) === ledger[path].sha256)
          return null;
      }
      if ((data.status ?? 'draft') !== 'draft') return row;
      row.status = 'draft';
      if (
        pull.draft ||
        files.length !== 1 ||
        !['added', 'modified'].includes(file.status)
      )
        return row;
      const previous = await api.file(main, path);
      // Use the publisher's validation before presenting the PR as ready for review.
      const owner = authors.find((author) => author.id === ownerId);
      const input = { path, raw, previous, authors, revision: sha };
      try {
        preparePublication({
          ...input,
          actor: { id: owner.githubId },
          now: new Date().toISOString(),
        });
      } catch {
        return row;
      }
      row.status = 'pending';
      let comments;
      try {
        comments = await api.pages('issues/' + number + '/comments');
      } catch {
        row.status = 'unavailable';
        return row;
      }
      for (const comment of comments.reverse()) {
        if (
          comment.body?.trim() !== '/publish ' + sha ||
          comment.created_at !== comment.updated_at ||
          !validDate(comment.created_at) ||
          Date.parse(comment.created_at) > Date.now() ||
          !Number.isSafeInteger(comment.id) ||
          comment.id < 1 ||
          comment.user?.type !== 'User' ||
          typeof comment.user?.login !== 'string'
        )
          continue;
        try {
          preparePublication({
            ...input,
            actor: comment.user,
            now: comment.created_at,
          });
        } catch {
          continue;
        }
        row.status = 'approved';
        row.approval = {
          editor: comment.user.login,
          githubId: comment.user.id,
          at: comment.created_at,
          commit: sha,
          comment: row.pull + '#issuecomment-' + comment.id,
        };
        break;
      }
      return row;
    },
  );
}

export async function listArticles(config) {
  const api = createGitHub(config);
  const { commit } = await api.get('branches/main');
  const sha = commit.sha;
  const [authorText, ledgerText, tree, pulls] = await Promise.all([
    api.file(sha, 'editorial/authors.json'),
    api.file(sha, ledgerPath),
    api.tree(sha),
    api.pages('pulls?state=open&base=main').catch(() => null),
  ]);
  const authors = JSON.parse(authorText);
  checkRegistry(authors);
  const ledger = JSON.parse(ledgerText);
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger))
    throw new Error('Invalid ledger');
  let incomplete = !pulls;
  async function partial(read) {
    try {
      return await read();
    } catch {
      incomplete = true;
      return null;
    }
  }
  const main = await inBatches(
    tree.filter(
      (entry) =>
        articlePath.test(entry.path) &&
        entry.type === 'blob' &&
        ['100644', '100755'].includes(entry.mode),
    ),
    (entry) =>
      partial(() => mainArticle(api, config, authors, ledger, sha, entry.path)),
  );
  // Process submission PRs sequentially so their file reads share the same concurrency limit.
  const submissions = [];
  for (const pull of pulls ?? []) {
    if (
      !fullSha.test(pull.head?.sha ?? '') ||
      !Number.isSafeInteger(pull.number)
    )
      continue;
    const isPublisherCandidate =
      pull.head.repo?.full_name?.toLowerCase() === repo.toLowerCase() &&
      /^publication-\d+-[a-f0-9]{40}-[a-f0-9]{40}-\d+$/.test(pull.head.ref);
    if (isPublisherCandidate) continue;
    const rows = await partial(() =>
      submissionRows(api, sha, authors, ledger, pull),
    );
    submissions.push(...(rows ?? []));
  }
  const articles = [...main, ...submissions]
    .filter(Boolean)
    .sort(
      (a, b) =>
        (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') ||
        a.title.localeCompare(b.title, 'ar'),
    );
  return { sha, articles, incomplete };
}
