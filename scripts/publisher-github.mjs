import { createPrivateKey, sign } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const apiOrigin = 'https://api.github.com';
export const actionsApp = 15368;
export const requiredCheck = 'Validate site';
export const fullSha = /^[a-f0-9]{40}$/;
const grants = {
  actions: 'read',
  checks: 'read',
  contents: 'write',
  metadata: 'read',
  pages: 'read',
  pull_requests: 'write',
};

export class PublisherError extends Error {
  constructor(message, action, category = 'Permanent') {
    super(message);
    this.action = action;
    this.category = category;
  }
}

export function checkCredentials(clientId, privateKey) {
  if (!clientId?.trim())
    throw new PublisherError(
      'PUBLISHER_CLIENT_ID is missing.',
      'Set the App Client ID in editorial-publisher variables.',
    );
  if (!/^[a-zA-Z0-9_.-]+$/.test(clientId))
    throw new PublisherError(
      'PUBLISHER_CLIENT_ID has an invalid format.',
      'Copy the Client ID from the GitHub App settings.',
    );
  if (!privateKey?.trim())
    throw new PublisherError(
      'PUBLISHER_PRIVATE_KEY is missing.',
      'Set the matching PEM in editorial-publisher secrets.',
    );
  try {
    const key = createPrivateKey(privateKey);
    if (key.asymmetricKeyType !== 'rsa') throw new Error();
    return key;
  } catch {
    throw new PublisherError(
      'PUBLISHER_PRIVATE_KEY is not an RSA private key.',
      'Replace it with the original GitHub App PEM.',
    );
  }
}

// Retry safe reads only. A timeout on a write can mean GitHub already applied it.
export async function readWithRetry(request, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (error) {
      if (
        !(error instanceof PublisherError) ||
        error.category !== 'Temporary' ||
        attempt >= 3 ||
        error.retryAfter > 30000
      )
        throw error;
      await wait(Math.max(error.retryAfter ?? 0, 1000 * 2 ** attempt));
    }
  }
}

async function github(token, path, method = 'GET', body, allow = []) {
  const request = async () => {
    let response, raw;
    try {
      response = await fetch(apiOrigin + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      raw = await response.text();
    } catch {
      throw new PublisherError(
        'GitHub API connection failed or timed out.',
        'Wait for GitHub to recover, then rerun the original request.',
        'Temporary',
      );
    }
    const { status, headers } = response;
    const retry = headers.get('retry-after');
    if (!response.ok && !allow.includes(status)) {
      if (
        status >= 500 ||
        status === 429 ||
        (status === 403 &&
          (retry ||
            headers.get('x-ratelimit-remaining') === '0' ||
            /secondary rate limit/i.test(raw)))
      ) {
        const error = new PublisherError(
          'GitHub API is temporarily unavailable or rate limited (HTTP ' +
            status +
            ').',
          'Wait for GitHub to recover or the rate limit to reset, then rerun the original request.',
          'Temporary',
        );
        error.retryAfter = retry
          ? Number(retry) * 1000
          : status < 500
            ? Math.max(
                60000,
                Number(headers.get('x-ratelimit-reset') ?? 0) * 1000 -
                  Date.now(),
              )
            : 0;
        throw error;
      }
      if (status === 401)
        throw new PublisherError(
          'GitHub rejected the credential (HTTP 401).',
          'Check the App Client ID and matching PEM at authentication. If the run had a token, rerun to mint a fresh one and check revocation.',
        );
      if (status === 403 || status === 404)
        throw new PublisherError(
          'GitHub denied access or the resource is missing (HTTP ' +
            status +
            ').',
          'Check the installation repository selection, granted permissions, and the resource in the failed stage.',
        );
      throw new PublisherError(
        'GitHub rejected the operation (HTTP ' + status + ').',
        'Check repository settings and the pending publication PR, then rerun after correcting the cause.',
      );
    }
    return { status, result: raw ? JSON.parse(raw) : null };
  };
  return method === 'GET' ? readWithRetry(request) : request();
}

export function repositoryApi(repo, token) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? ''))
    throw new Error('Invalid repository name.');
  return (path, method, body, allow) =>
    github(
      token,
      '/repos/' + repo + (path ? '/' + path : ''),
      method,
      body,
      allow,
    );
}

export async function mintInstallation(repo, clientId, key) {
  const seconds = Math.floor(Date.now() / 1000);
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims =
    encode({ alg: 'RS256', typ: 'JWT' }) +
    '.' +
    encode({ iss: clientId, iat: seconds - 60, exp: seconds + 540 });
  const jwt =
    claims +
    '.' +
    sign('RSA-SHA256', Buffer.from(claims), key).toString('base64url');
  const { status, result: installation } = await repositoryApi(repo, jwt)(
    'installation',
    'GET',
    undefined,
    [404],
  );
  if (status === 404 || installation.suspended_at)
    throw new PublisherError(
      'The App has no active installation for this repository.',
      'Install or unsuspend the App and select this repository.',
    );
  if (!Number.isSafeInteger(installation.id))
    throw new PublisherError(
      'GitHub did not return an installation ID.',
      'Inspect the App installation for this repository.',
    );
  for (const [permission, access] of Object.entries(grants)) {
    const actual = installation.permissions?.[permission];
    if (actual !== access && !(access === 'read' && actual === 'write'))
      throw new PublisherError(
        'Installation lacks ' + permission + ': ' + access + '.',
        'Set the App repository permissions and accept the pending installation changes.',
      );
  }
  const { result } = await github(
    jwt,
    '/app/installations/' + installation.id + '/access_tokens',
    'POST',
    {
      repositories: [repo.split('/')[1]],
      permissions: grants,
    },
  );
  const token = result?.token;
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_.-]+$/.test(token))
    throw new PublisherError(
      'GitHub did not return a usable installation token.',
      'Inspect the App installation and rerun.',
    );
  if (process.env.GITHUB_ACTIONS === 'true')
    console.log('::add-mask::' + token);
  try {
    if (
      Object.entries(grants).some(
        ([permission, access]) => result.permissions?.[permission] !== access,
      ) ||
      !(Date.parse(result.expires_at) > Date.now() + 55 * 60000)
    )
      throw new PublisherError(
        'Installation token grants or lifetime differ from the request.',
        'Review the App permissions and rerun to mint a new token.',
      );
    // Repository lookup above binds the installation to this repo. Confirm the
    // restricted token separately, since repository metadata may be public.
    const { result: scope } = await github(
      token,
      '/installation/repositories?per_page=2',
    );
    if (
      scope.total_count !== 1 ||
      scope.repositories[0]?.full_name.toLowerCase() !== repo.toLowerCase()
    )
      throw new PublisherError(
        'Installation token has an unexpected repository scope.',
        'Restrict the App token to this repository.',
      );
    return token;
  } catch (error) {
    await revokeInstallation(token);
    throw error;
  }
}

export async function revokeInstallation(token) {
  try {
    await github(token, '/installation/token', 'DELETE');
  } catch {
    console.warn(
      'Could not revoke the installation token. GitHub expires it automatically.',
    );
  }
}

export async function requireProtection(api) {
  const { result: rules } = await api('rules/branches/main?per_page=100');
  if (
    !rules.some(
      (r) =>
        r.type === 'pull_request' &&
        r.parameters?.allowed_merge_methods?.includes('squash'),
    ) ||
    !rules.some((r) => r.type === 'deletion') ||
    !rules.some((r) => r.type === 'non_fast_forward') ||
    !rules.some(
      (r) =>
        r.type === 'required_status_checks' &&
        r.parameters.strict_required_status_checks_policy &&
        r.parameters.required_status_checks.some(
          (check) =>
            check.context === requiredCheck &&
            check.integration_id === actionsApp,
        ),
    )
  )
    throw new PublisherError(
      'Main is missing effective publication rules.',
      'Enable the main ruleset in docs/PUBLISHER-OPERATIONS.md with no bypass, squash PRs, and strict Validate site.',
    );
}

export function siteRoot(env) {
  const origin = env.SITE_URL || 'https://alhammoud.github.io';
  const base = env.BASE_PATH || '/knowledge-blog';
  if (
    !/^https:\/\/[a-z\d.-]+\/?$/i.test(origin) ||
    !/^(?:\/[a-z\d_-]+)*\/?$/i.test(base)
  )
    throw new PublisherError(
      'Invalid SITE_URL or BASE_PATH.',
      'Use an HTTPS origin and a slash-prefixed Pages path (use / at the domain root).',
    );
  return new URL(base.replace(/\/$/, '') + '/', origin).href;
}

export async function preflight(api, main, env) {
  await requireProtection(api);
  const { result: repo } = await api('');
  if (
    repo.default_branch !== 'main' ||
    repo.archived ||
    !repo.allow_squash_merge
  )
    throw new PublisherError(
      'Repository settings do not allow publishing through main with squash merges.',
      'Check the default branch, archived status and pull request merge settings.',
    );
  for (const file of ['ci.yml', 'deploy.yml']) {
    const { status, result } = await api(
      'actions/workflows/' + file,
      'GET',
      undefined,
      [404],
    );
    if (status === 404 || result.state !== 'active')
      throw new PublisherError(
        file + ' is missing or inactive.',
        'Enable the workflow in GitHub Actions.',
      );
  }
  const { result: checks } = await api(
    'commits/' + main + '/check-runs?check_name=Validate%20site',
  );
  if (
    !checks.check_runs.some(
      (r) => r.app?.id === actionsApp && r.name === requiredCheck,
    )
  )
    throw new PublisherError(
      'Validate site has no GitHub Actions check on current main.',
      'Run or rerun Validate on main first and confirm the ruleset check source.',
    );
  const { status, result: pages } = await api('pages', 'GET', undefined, [404]);
  if (
    status === 404 ||
    pages.build_type !== 'workflow' ||
    !pages.public ||
    new URL(pages.html_url).href !== siteRoot(env)
  )
    throw new PublisherError(
      'GitHub Pages is missing, private, or configured for a different URL or source.',
      'Set Pages source to GitHub Actions and match the repository SITE_URL and BASE_PATH to its public URL.',
    );
}

export function report(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
}
