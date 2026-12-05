import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import {
  checkCredentials,
  mintInstallation,
  preflight,
  readWithRetry,
  PublisherError,
} from '../scripts/publisher-github.mjs';
import { verifyPage } from '../scripts/publish-request.mjs';

const repo = 'fixture/blog';
const permissions = {
  actions: 'read',
  checks: 'read',
  contents: 'write',
  metadata: 'read',
  pages: 'read',
  pull_requests: 'write',
};
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
test('missing Client ID, missing PEM and malformed PEM fail without disclosing values', () => {
  assert.throws(
    () => checkCredentials('', ''),
    /PUBLISHER_CLIENT_ID is missing/,
  );
  assert.throws(
    () => checkCredentials('Iv1.fixture', ''),
    /PUBLISHER_PRIVATE_KEY is missing/,
  );
  assert.throws(
    () => checkCredentials('Iv1.fixture', 'private fixture'),
    /not an RSA private key/,
  );
});

for (const [scenario, pattern] of [
  ['bad credentials', /rejected the credential/],
  ['missing installation', /no active installation/],
  ['missing grant', /lacks checks/],
  ['excess token scope', /unexpected repository scope/],
  ['expired token', /rejected the credential/],
  ['success', null],
]) {
  test('installation authentication: ' + scenario, async (t) => {
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path === '/repos/fixture/blog/installation') {
        const [header, claims, signature] =
          options.headers.Authorization.slice(7).split('.');
        assert.equal(
          JSON.parse(Buffer.from(claims, 'base64url')).iss,
          'Iv1.fixture',
        );
        assert.ok(
          verify(
            'RSA-SHA256',
            Buffer.from(header + '.' + claims),
            publicKey,
            Buffer.from(signature, 'base64url'),
          ),
        );
        if (scenario === 'bad credentials')
          return new Response('body must not be logged', { status: 401 });
        if (scenario === 'missing installation')
          return new Response('{}', { status: 404 });
        return Response.json({
          id: 1,
          permissions:
            scenario === 'missing grant'
              ? { ...permissions, checks: undefined }
              : permissions,
        });
      }
      if (path === '/app/installations/1/access_tokens') {
        assert.deepEqual(JSON.parse(options.body), {
          repositories: ['blog'],
          permissions,
        });
        return Response.json({
          token: 'fixture-token',
          expires_at: new Date(Date.now() + 3600000).toISOString(),
          permissions,
        });
      }
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      if (path === '/installation/token') {
        assert.equal(options.method, 'DELETE');
        return new Response(null, { status: 204 });
      }
      if (scenario === 'expired token')
        return new Response('{}', { status: 401 });
      return Response.json({
        total_count: scenario === 'excess token scope' ? 2 : 1,
        repositories: [{ full_name: repo }],
      });
    });
    const issued = mintInstallation(
      repo,
      'Iv1.fixture',
      checkCredentials('Iv1.fixture', pem),
    );
    if (pattern) {
      await assert.rejects(issued, pattern);
      if (['expired token', 'excess token scope'].includes(scenario))
        assert.equal(calls.at(-1), '/installation/token');
      else assert.equal(calls.length, 1);
    } else assert.equal(await issued, 'fixture-token');
  });
}

test('backoff retries only temporary reads and honors the server delay', async () => {
  const delays = [];
  let calls = 0;
  const result = await readWithRetry(
    async () => {
      if (++calls <= 2) {
        const error = new PublisherError('Rate limited', 'Wait', 'Temporary');
        error.retryAfter = 1500;
        throw error;
      }
      return 'ok';
    },
    async (ms) => delays.push(ms),
  );
  assert.equal(result, 'ok');
  assert.deepEqual(delays, [1500, 2000]);
  calls = 0;
  await assert.rejects(
    readWithRetry(
      async () => {
        calls++;
        throw new PublisherError('Forbidden', 'Check permissions');
      },
      async () => assert.fail('Unexpected retry'),
    ),
    /Forbidden/,
  );
  assert.equal(calls, 1);
});

test('preflight fails before workflows or writes when effective branch rules are absent', async () => {
  await assert.rejects(
    preflight(
      async (endpoint) => {
        assert.equal(endpoint, 'rules/branches/main?per_page=100');
        return { result: [] };
      },
      'a'.repeat(40),
      {},
    ),
    /missing effective publication rules/,
  );
});

for (const scenario of [
  'failed deployment',
  '404 after successful deployment',
  'stale hash',
  'later deployment',
]) {
  test('public verification: ' + scenario, async (t) => {
    const mergeSha = 'a'.repeat(40),
      deployed = 'b'.repeat(40);
    const prepared = {
      data: { lang: 'en', title: 'Fixture', urlSlug: 'fixture' },
      byline: 'Writer',
      approval: { sha256: 'c'.repeat(64) },
    };
    const url = 'https://pages.invalid/blog/en/articles/fixture/';
    t.mock.method(globalThis, 'fetch', async (_, options) => {
      assert.equal(options.headers, undefined);
      if (scenario.startsWith('404')) return new Response('', { status: 404 });
      return new Response(
        '<meta name="author" content="Writer"><h1>Fixture</h1>' +
          '<link rel="canonical" href="' +
          url +
          '">' +
          '<meta name="publisher-build" content="' +
          deployed +
          '">' +
          '<meta name="article-sha256" content="' +
          (scenario === 'later deployment'
            ? prepared.approval.sha256
            : '0'.repeat(64)) +
          '">',
      );
    });
    const verification = verifyPage({
      mergeSha,
      prepared,
      attempts: 2,
      wait: async () => {},
      env: { SITE_URL: 'https://pages.invalid', BASE_PATH: '/blog' },
      get: async (path) =>
        path.startsWith('compare/')
          ? { status: 'ahead' }
          : {
              workflow_runs: [
                {
                  status: 'completed',
                  conclusion:
                    scenario === 'failed deployment' ? 'failure' : 'success',
                },
              ],
            },
    });
    if (scenario === 'later deployment') assert.equal(await verification, url);
    else
      await assert.rejects(
        verification,
        scenario === 'failed deployment'
          ? /Pages workflow ended with failure/
          : /SHA-256 could not be verified/,
      );
  });
}
