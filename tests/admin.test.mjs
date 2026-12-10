import assert from 'node:assert/strict';
import test from 'node:test';
import { listArticles } from '../admin/articles.mjs';
import { configuration } from '../admin/server.mjs';
import {
  canary,
  draftPath,
  fakeGitHub,
  fixtureServer,
  main,
  revision,
} from './fixtures/admin.mjs';

const preview =
  '/preview?' + new URLSearchParams({ rev: main, path: draftPath });
const cookie = (response) =>
  response.headers.getSetCookie().at(-1).split(';')[0];

async function login(target, alterState = false) {
  const started = await fetch(target.origin + '/login', { redirect: 'manual' });
  assert.equal(started.status, 303);
  const { searchParams } = new URL(started.headers.get('location'));
  assert.equal(searchParams.has('scope'), false);
  const params = new URLSearchParams({
    code: 'fixture-code',
    state: alterState ? 'wrong' : searchParams.get('state'),
  });
  return fetch(target.origin + '/auth/callback?' + params, {
    redirect: 'manual',
    headers: { Cookie: cookie(started) },
  });
}

test('admin requires its own OAuth credentials and restricts insecure origins', () => {
  assert.throws(
    () => configuration({ PUBLISHER_PRIVATE_KEY: 'fixture' }),
    /dedicated/,
  );
  assert.throws(
    () => configuration({ ADMIN_ORIGIN: 'http://example.test' }),
    /ORIGIN/,
  );
});

test('direct API, article details and source deny requests before any GitHub reads', async (t) => {
  const target = await fixtureServer();
  t.after(target.end);
  for (const path of [
    '/',
    '/api/articles',
    '/api/articles?key=known',
    '/article?key=known',
    preview,
  ]) {
    const response = await fetch(target.origin + path, {
      headers: {
        'X-Forwarded-User': 'fixture-owner',
        'Cf-Access-Authenticated-User-Email': 'owner@example.test',
      },
    });
    assert.equal(response.status, 401, path);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    assert.doesNotMatch(await response.text(), new RegExp(canary));
  }
  assert.equal(target.requests.length, 0);
});

test('OAuth rejects forged state and a non-owner numeric account', async (t) => {
  const target = await fixtureServer({ actor: 1111 });
  t.after(target.end);
  const forged = await login(target, true);
  assert.equal(forged.status, 403);
  assert.equal(target.requests.length, 0);
  await forged.text();
  const denied = await login(target);
  assert.equal(denied.status, 403);
  assert.doesNotMatch(denied.headers.getSetCookie().join(' '), /admin-session/);
  await denied.text();
});

test('owner can use the API and pinned source, with read-only scope and logout', async (t) => {
  const target = await fixtureServer();
  t.after(target.end);
  const signedIn = await login(target);
  assert.equal(signedIn.status, 303);
  assert.match(
    signedIn.headers.getSetCookie().at(-1),
    /HttpOnly; SameSite=Lax/,
  );
  const headers = { Cookie: cookie(signedIn) };
  const response = await fetch(
    target.origin + '/api/articles?lang=en&status=pending',
    { headers },
  );
  assert.equal(response.status, 200);
  const data = await response.text();
  assert.doesNotMatch(
    data,
    new RegExp(canary + '|fixture-secret|fixture-repository-read'),
  );
  const { articles } = JSON.parse(data);
  assert.equal(articles.length, 1);
  assert.equal(articles[0].sha, revision);
  assert.equal(articles[0].status, 'pending');

  const source = await fetch(target.origin + preview, { headers });
  assert.equal(source.status, 200);
  assert.match(source.headers.get('content-type'), /text\/plain/);
  assert.equal(source.headers.get('x-content-type-options'), 'nosniff');
  assert.match(await source.text(), new RegExp(canary));
  const unknown = await fetch(
    target.origin + '/preview?rev=' + main + '&path=editorial/authors.json',
    { headers },
  );
  assert.equal(unknown.status, 400);
  await unknown.text();

  for (const { url, init } of target.requests) {
    if (url.startsWith('https://api.github.com/repos/')) {
      assert.equal(init.method, 'GET');
      assert.equal(
        init.headers.Authorization,
        'Bearer fixture-repository-read',
      );
    }
    if (url.startsWith('https://fixture.invalid/'))
      assert.equal(init.headers, undefined);
  }
  const write = await fetch(target.origin + '/api/articles', {
    method: 'POST',
    headers,
  });
  assert.equal(write.status, 405);
  await write.json();
  const crossOrigin = await fetch(target.origin + '/logout', {
    method: 'POST',
    headers,
  });
  assert.equal(crossOrigin.status, 403);
  await crossOrigin.text();
  const logout = await fetch(target.origin + '/logout', {
    method: 'POST',
    headers: { ...headers, Origin: target.origin },
    redirect: 'manual',
  });
  assert.equal(logout.status, 303);
  const loggedOut = await fetch(target.origin + preview, { headers });
  assert.equal(loggedOut.status, 401);
  await loggedOut.text();
});

test('states require current approval evidence and exact public deployment', async () => {
  const st = async (options) =>
    (await listArticles(fakeGitHub(options))).articles;
  const normal = await st();
  assert.deepEqual(normal.map((row) => row.status).sort(), [
    'draft',
    'merged',
    'pending',
    'unavailable',
    'verified',
  ]);
  const verified = normal.find((row) => row.status === 'verified');
  assert.match(verified.review, new RegExp(revision));
  assert.match(verified.pull, /\/pull\/15$/);
  assert.match(verified.approval.comment, /issuecomment-17$/);
  assert.match(verified.deployment.url, /runs\/40$/);
  assert.equal(verified.updatedAt, '2026-01-01T10:00:00Z');
  for (const badEvidence of ['hash', 'run', 'lineage']) {
    const rows = await st({ badEvidence });
    assert.equal(
      rows.find((row) => row.articleId === verified.articleId).status,
      'merged',
    );
  }
  for (const comments of ['edited', 'unauthorized', 'current']) {
    const record = (await st({ comments })).find((row) =>
      row.pull?.endsWith('/22'),
    );
    assert.equal(
      record.status,
      comments === 'current' ? 'approved' : 'pending',
    );
    if (comments === 'current') assert.equal(record.approval.commit, revision);
  }
  const partial = await listArticles(fakeGitHub({ unavailable: 'pulls' }));
  assert.equal(partial.incomplete, true);
  assert.equal(partial.articles.length, 4);
  const missing = await st({ unavailable: 'issues/22/comments' });
  assert.equal(
    missing.find((row) => row.pull?.endsWith('/22')).status,
    'unavailable',
  );
});
