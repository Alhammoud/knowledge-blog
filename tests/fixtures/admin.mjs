import { createHash } from 'node:crypto';
import { createAdminServer } from '../../admin/server.mjs';
import { repo } from '../../admin/github.mjs';
import { fingerprint } from '../../scripts/editorial-core.mjs';

const api = 'https://api.github.com';
const date = '2026-01-01T10:00:00Z';
const ownerId = 987654;
const owner = { id: ownerId, login: 'fixture-owner', type: 'User' };
const name = 'المالك التجريبي';
const main = 'a'.repeat(40);
const deployed = 'b'.repeat(40);
const modified = 'c'.repeat(40);
const revision = 'd'.repeat(40);
const siteRoot = 'https://fixture.invalid/blog/';
const canary = 'PRIVATE_FIXTURE_ADMIN_80231';
const draftTitle = 'مسودة تجريبية خاصة';
const fingerprinted = (
  title,
  lang,
  urlSlug,
  status = 'draft',
  body = '# Test',
) =>
  `---\ntitle: ${JSON.stringify(title)}\nlang: ${lang}\nurlSlug: ${urlSlug}\nstatus: ${status}\n${status === 'published' ? 'publishedAt: 2026-01-01\n' : ''}---\n${body}\n`;
const path = (lang, filename) => `src/content/articles/${lang}/${filename}.md`;
const approvedPath = path('ar', 'مقال');
const draftPath = path('ar', 'مسودة');
const pendingPath = path('en', 'pending');
const approved = fingerprinted('مقال منشور', 'ar', 'verified', 'published');
const stillMerged = fingerprinted(
  'Artikel im Hauptbranch',
  'de',
  'merged',
  'published',
);

export function fakeGitHub({
  actor = ownerId,
  comments = 'stale',
  badEvidence,
  unavailable,
} = {}) {
  const change = { sha: modified, commit: { committer: { date } } };
  const entry = {
    editor: owner.login,
    approvedAt: date,
    githubId: ownerId,
    reviewedCommit: revision,
    approvalComment: 17,
  };
  const draft = fingerprinted(
    draftTitle,
    'ar',
    'private',
    'draft',
    `<script>alert(1)</script>\n${canary}`,
  );
  const ledger = JSON.stringify({
    [approvedPath]: { ...entry, sha256: fingerprint(approved) },
    [path('de', 'merged')]: {
      editor: owner.login,
      approvedAt: date,
      sha256: fingerprint(stillMerged),
    },
  });
  const snapshots = {
    [main]: {
      'editorial/authors.json': JSON.stringify([
        {
          id: 'alhammoud',
          githubId: ownerId,
          selfPublish: true,
          name: { ar: name, de: name, en: name },
        },
      ]),
      'editorial/approvals.json': ledger,
      [approvedPath]: approved,
      [draftPath]: draft,
      [path('de', 'merged')]: stillMerged,
      [path('en', 'unknown')]: 'Invalid article',
    },
    [revision]: {
      [pendingPath]: fingerprinted('Pending review fixture', 'en', 'pending'),
      [approvedPath]: fingerprinted('مقال منشور', 'ar', 'verified'),
    },
  };
  const pull = {
    number: 22,
    state: 'open',
    draft: false,
    head: {
      sha: revision,
      ref: 'submit-article',
      repo: { full_name: 'fixture/fork' },
    },
    base: { sha: main, ref: 'main', repo: { full_name: repo } },
  };
  const comment = {
    id: 17,
    issue_url: api + '/repos/' + repo + '/issues/15',
    user: owner,
    body: '/publish ' + revision,
    created_at: date,
    updated_at: date,
  };
  const blobs = {};
  const requests = [];
  function tree(sha) {
    return Object.entries(snapshots[sha] ?? {}).map(([path, text]) => {
      const sha = createHash('sha1').update(text).digest('hex');
      const size = Buffer.byteLength(text);
      blobs[sha] = {
        size,
        content: Buffer.from(text).toString('base64'),
        encoding: 'base64',
      };
      return { path, sha, size, mode: '100644', type: 'blob' };
    });
  }

  async function fakeFetch(input, init) {
    const url = new URL(input);
    requests.push({ url: url.href, init });
    if (url.href === 'https://github.com/login/oauth/access_token') {
      return Response.json({ access_token: 'fixture-login-only' });
    }
    if (url.href === api + '/user') return Response.json({ id: actor });
    if (url.origin === new URL(siteRoot).origin) {
      if (!url.pathname.endsWith('/verified/'))
        return new Response('', { status: 404 });
      return new Response(
        `<meta name="publisher-build" content="${deployed}">
<meta name="article-sha256" content="${badEvidence === 'hash' ? 'wrong' : fingerprint(approved)}">
<link rel="canonical" href="${siteRoot}ar/articles/verified/">
<meta name="author" content="${name}"><h1>مقال منشور</h1>`,
        { headers: { 'Content-Type': 'text/html' } },
      );
    }
    const route = url.pathname.replace('/repos/' + repo + '/', '');
    if (unavailable === route) return new Response('', { status: 503 });
    if (route === 'branches/main')
      return Response.json({ commit: { sha: main } });
    if (route.startsWith('git/trees/'))
      return Response.json({ tree: tree(route.split('/').at(-1)) });
    if (route.startsWith('git/blobs/'))
      return Response.json(blobs[route.split('/').at(-1)]);
    if (route === 'commits') return Response.json([change]);
    if (route === 'pulls') return Response.json([pull]);
    if (route === 'pulls/22') return Response.json(pull);
    if (route === 'pulls/22/files')
      return Response.json([{ filename: pendingPath, status: 'added' }]);
    if (route === 'issues/22/comments') {
      return Response.json([
        {
          ...comment,
          body: '/publish ' + (comments === 'stale' ? main : revision),
          ...(comments === 'edited' && { updated_at: '2026-01-02T00:00:00Z' }),
          ...(comments === 'unauthorized' && { user: { ...owner, id: 666 } }),
        },
      ]);
    }
    if (route === 'issues/comments/17') return Response.json(comment);
    if (route === 'actions/workflows/deploy.yml/runs') {
      const sha = url.searchParams.get('head_sha');
      return Response.json({
        workflow_runs:
          sha === deployed
            ? [
                {
                  id: 40,
                  head_sha: deployed,
                  head_branch: 'main',
                  conclusion: badEvidence === 'run' ? 'failure' : 'success',
                },
              ]
            : [
                {
                  id: 38,
                  head_sha: modified,
                  head_branch: 'main',
                  conclusion: 'failure',
                },
              ],
      });
    }
    if (route === 'compare/' + modified + '...' + deployed)
      return Response.json({
        status: badEvidence === 'lineage' ? 'diverged' : 'ahead',
      });
    throw new Error('Unmocked fixture request ' + url.href);
  }

  return {
    ownerId,
    siteRoot: new URL(siteRoot),
    token: 'fixture-repository-read',
    fetch: fakeFetch,
    requests,
  };
}

export async function fixtureServer(options = {}) {
  const stub = fakeGitHub(options);
  const config = {
    ...stub,
    origin: '',
    clientId: 'fixture-oauth',
    clientSecret: 'fixture-secret',
  };
  // Ask the OS for an available port before creating the handler with its canonical origin.
  const { createServer } = await import('node:http');
  const wire = createServer();
  await new Promise((resolve, reject) => {
    wire.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:' + wire.address().port;
  const admin = createAdminServer({ ...config, origin });
  wire.on('request', admin.listeners('request')[0]);
  return {
    ...stub,
    origin,
    end: () => new Promise((resolve) => wire.close(resolve)),
  };
}

export { canary, draftTitle, draftPath, main, revision };
