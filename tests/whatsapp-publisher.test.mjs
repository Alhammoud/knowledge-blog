import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint } from '../scripts/editorial-core.mjs';
import { runWhatsApp } from '../scripts/whatsapp-publisher.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'whatsapp-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = 'src/content/articles/ar/fixture.md';
  await mkdir(join(root, 'src/content/articles/ar'), { recursive: true });
  await mkdir(join(root, 'editorial'));
  await writeFile(
    join(root, 'editorial/authors.json'),
    JSON.stringify([{ id: 'alhammoud', githubId: 17 }]),
  );
  const raw =
    '---\ntitle: عنوان المقال\ndescription: النص المعروض للمراجعة\nlang: ar\nurlSlug: مقال\nstatus: published\npublishedAt: 2020-01-01\n---\n';
  const version = fingerprint(raw);
  await writeFile(join(root, path), raw);
  await writeFile(
    join(root, 'editorial/approvals.json'),
    JSON.stringify({
      [path]: { sha256: version, editor: 'owner', approvedAt: '2020-01-01' },
    }),
  );
  const env = {
    WHATSAPP_CHANNEL_ID: '123456789@newsletter',
    WHAPI_TOKEN: 'mock',
    GITHUB_TRIGGERING_ACTOR: 'owner',
    GITHUB_SHA: 'a'.repeat(40),
  };
  const event = {
    repository: { id: 99, owner: { id: 17 } },
    issue: { number: 4 },
    comment: { user: { type: 'User', id: 17, login: 'owner' } },
  };
  const url =
    'https://alhammoud.github.io/knowledge-blog/ar/articles/' +
    encodeURIComponent('مقال') +
    '/';
  const mock = {
    version,
    posts: [],
    comments: [],
    refs: new Set(),
    response: () => Response.json({ sent: true }),
  };
  async function request(target, options) {
    if (target === url)
      return new Response(
        '<link rel="canonical" href="' +
          url +
          '"><meta name="article-sha256" content="' +
          mock.version +
          '">',
      );
    assert.equal(target, 'https://gate.whapi.cloud/messages/text');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer mock');
    mock.posts.push(JSON.parse(options.body));
    return mock.response();
  }
  async function api(endpoint, method, data) {
    if (endpoint === 'issues/4/comments') {
      mock.comments.push(data.body);
      return;
    }
    if (endpoint === 'git/refs' && method === 'POST') {
      if (mock.refs.has(data.ref)) return { status: 422 };
      mock.refs.add(data.ref);
      return { status: 201 };
    }
    assert.ok(endpoint.startsWith('git/ref/'));
    return {
      status: mock.refs.has(endpoint.replace('git/ref/', 'refs/')) ? 200 : 404,
    };
  }
  function run(body) {
    return runWhatsApp({
      root,
      env,
      event: { ...event, comment: { ...event.comment, body } },
      api,
      request,
    });
  }
  async function preview() {
    await run('جهّز نبذة واتساب | ar/مقال');
    const message = mock.comments.at(-1);
    assert.ok(
      message.includes('عنوان المقال\n\nالنص المعروض للمراجعة\n\n' + url),
    );
    return message.match(/`(انشر النبذة على قناتي [^`]+)`/u)[1];
  }
  return { mock, env, event, url, root, path, raw, run, preview };
}

test('preview, concurrent approvals and retry deliver the reviewed message once', async (t) => {
  const { mock, env, url, run, preview } = await fixture(t);
  const approval = await preview();
  assert.equal(mock.posts.length, 0);
  const results = await Promise.allSettled([run(approval), run(approval)]);
  assert.ok(results.some((r) => r.status === 'fulfilled'));
  await run(approval);
  assert.match(mock.comments.at(-1), /بالفعل/);
  assert.deepEqual(mock.posts, [
    {
      to: env.WHATSAPP_CHANNEL_ID,
      body: 'عنوان المقال\n\nالنص المعروض للمراجعة\n\n' + url,
    },
  ]);
});

test('authorization, destination, version and public page checks precede any send', async (t) => {
  const { mock, env, event, root, path, raw, run, preview } = await fixture(t);
  const approval = await preview();
  event.comment.user.id = 18;
  await assert.rejects(run(approval), /authenticated blog owner/);
  event.comment.user.id = 17;
  env.WHATSAPP_CHANNEL_ID = '987654321@newsletter';
  await assert.rejects(run(approval), /fresh preview/);
  env.WHATSAPP_CHANNEL_ID = '123456789@newsletter';
  await assert.rejects(
    run(approval.replace(/[a-f0-9]{64}$/, '0'.repeat(64))),
    /fresh preview/,
  );
  mock.version = 'stale';
  await assert.rejects(run(approval), /Public page/);
  await writeFile(
    join(root, path),
    raw.replace('status: published', 'status: draft'),
  );
  await assert.rejects(run(approval), /No approved/);
  assert.equal(mock.posts.length, 0);
  assert.equal(mock.refs.size, 0);
});

test('a lost provider acknowledgement keeps the claim on retry', async (t) => {
  const { mock, run, preview } = await fixture(t);
  const approval = await preview();
  mock.response = () => {
    throw new Error('simulated timeout after delivery');
  };
  await assert.rejects(run(approval), /reconciliation/);
  await assert.rejects(run(approval), /delivery claim/);
  assert.equal(mock.posts.length, 1);
});
