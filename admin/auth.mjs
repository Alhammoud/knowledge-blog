import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const minutes = 60 * 1000;

export function createAuth({ origin, clientId, clientSecret, ownerId, fetch }) {
  const secure = origin.startsWith('https:');
  const sessionName = secure ? '__Host-admin-session' : 'admin-session';
  const stateName = secure ? '__Host-admin-state' : 'admin-state';
  const stateKey = randomBytes(32);
  const sessions = new Map();
  const callback = origin + '/auth/callback';

  function cookie(name, value, maxAge) {
    return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  }

  function readCookie(req, name) {
    const prefix = name + '=';
    return req.headers.cookie
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix))
      ?.slice(prefix.length);
  }

  function signState(value) {
    return createHmac('sha256', stateKey).update(value).digest('hex');
  }

  function verifier(state) {
    return signState('pkce:' + state);
  }

  function start(res) {
    const state = Date.now() + '.' + randomBytes(32).toString('hex');
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callback,
      state,
      code_challenge: createHash('sha256')
        .update(verifier(state))
        .digest('base64url'),
      code_challenge_method: 'S256',
    });
    res.setHeader(
      'Set-Cookie',
      cookie(stateName, state + '.' + signState(state), 600),
    );
    return url.href;
  }

  async function finish(req, res, params) {
    const state = params.get('state') ?? '';
    const code = params.get('code');
    const saved = readCookie(req, stateName) ?? '';
    const clearState = cookie(stateName, '', 0);
    res.setHeader('Set-Cookie', clearState);
    if (!code || !/^\d{13}\.[a-f0-9]{64}$/.test(state)) return 403;
    const expected = state + '.' + signState(state);
    const age = Date.now() - Number(state.split('.')[0]);
    if (
      saved.length !== expected.length ||
      !timingSafeEqual(Buffer.from(saved, 'latin1'), Buffer.from(expected)) ||
      age < 0 ||
      age > 10 * minutes
    )
      return 403;

    const tokenResponse = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          code_verifier: verifier(state),
          redirect_uri: callback,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!tokenResponse.ok) return 502;
    const { access_token: token } = await tokenResponse.json();
    if (typeof token !== 'string' || !token) return 403;
    const identity = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!identity.ok) return 502;
    if ((await identity.json()).id !== ownerId) return 403;

    const id = randomBytes(32).toString('hex');
    sessions.delete(readCookie(req, sessionName));
    for (const [key, expiresAt] of sessions) {
      if (expiresAt <= Date.now()) sessions.delete(key);
    }
    if (sessions.size >= 32) sessions.delete(sessions.keys().next().value);
    sessions.set(id, Date.now() + 60 * minutes);
    res.setHeader('Set-Cookie', [clearState, cookie(sessionName, id, 3600)]);
    return 303;
  }

  function authorized(req) {
    const id = readCookie(req, sessionName);
    const expiry = sessions.get(id);
    if (expiry > Date.now()) return true;
    sessions.delete(id);
    return false;
  }

  function logout(req, res) {
    sessions.delete(readCookie(req, sessionName));
    res.setHeader('Set-Cookie', cookie(sessionName, '', 0));
  }

  return { start, finish, authorized, logout };
}
