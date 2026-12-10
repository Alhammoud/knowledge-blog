import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import authors from '../editorial/authors.json' with { type: 'json' };
import { ownerId as editorialOwner } from '../scripts/publication.mjs';
import { listArticles } from './articles.mjs';
import { createAuth } from './auth.mjs';
import { articlePath, createGitHub, fullSha } from './github.mjs';
import {
  details,
  end,
  filtered,
  filters,
  inventory,
  login,
  message,
  shell,
} from './view.mjs';

export function configuration(env = process.env) {
  const origin = env.ADMIN_ORIGIN || 'http://127.0.0.1:4310';
  const url = new URL(origin);
  const localHttp =
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(url.hostname);
  if (origin !== url.origin || (!localHttp && url.protocol !== 'https:'))
    throw new Error('Invalid ADMIN_ORIGIN.');
  const port = Number(env.ADMIN_PORT || 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid ADMIN_PORT.');
  const clientId = env.ADMIN_OAUTH_CLIENT_ID;
  const clientSecret = env.ADMIN_OAUTH_CLIENT_SECRET;
  if (!clientId?.trim() || !clientSecret?.trim())
    throw new Error('Set the dedicated admin GitHub OAuth credentials.');
  const siteRoot = new URL(
    env.ADMIN_SITE_ROOT || 'https://alhammoud.github.io/knowledge-blog/',
  );
  if (
    siteRoot.protocol !== 'https:' ||
    siteRoot.username ||
    siteRoot.password ||
    siteRoot.search ||
    siteRoot.hash ||
    !siteRoot.pathname.endsWith('/')
  )
    throw new Error(
      'Set ADMIN_SITE_ROOT to the public HTTPS site URL ending in /.',
    );
  return {
    origin,
    port,
    clientId,
    clientSecret,
    ownerId: authors.find((author) => author.id === editorialOwner).githubId,
    token: env.ADMIN_GITHUB_READ_TOKEN,
    siteRoot,
    fetch,
  };
}

export function createAdminServer(config) {
  const auth = createAuth(config);
  const host = new URL(config.origin).host;
  let activeInventory;

  function inventoryRequest() {
    // Serve concurrent requests from the same in-flight snapshot without storing a shared cache.
    activeInventory ??= listArticles(config).finally(() => {
      activeInventory = undefined;
    });
    return activeInventory;
  }

  return createServer(async (req, res) => {
    const nonce = randomBytes(18).toString('base64');
    const policy = [
      "default-src 'none'",
      `style-src 'nonce-${nonce}'`,
      "form-action 'self'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join('; ');
    res.setHeaders(
      new Headers({
        'Cache-Control': 'private, no-store, max-age=0',
        Vary: 'Cookie',
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'same-origin',
        'X-Robots-Tag': 'noindex, nofollow',
        ...(config.origin.startsWith('https:') && {
          'Strict-Transport-Security': 'max-age=31536000',
        }),
      }),
    );

    function send(status, value, type = 'text/html') {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8' });
      res.end(value);
    }
    const json = (status, data) =>
      send(status, JSON.stringify(data), 'application/json');
    const redirect = (location) =>
      res.writeHead(303, { Location: location }).end();
    const page = (status, title, body, owner) =>
      send(status, shell(title, nonce, owner) + body + end);

    let api = false;
    let owner = false;
    try {
      if (
        req.headers.host !== host ||
        !req.url?.startsWith('/') ||
        req.url.startsWith('//')
      ) {
        return send(400, 'Bad request', 'text/plain');
      }
      const url = new URL(req.url, config.origin);
      if (url.origin !== config.origin)
        return send(400, 'Bad request', 'text/plain');
      const path = url.pathname;
      api = path.startsWith('/api/');
      if (req.method === 'GET' && path === '/login')
        return redirect(auth.start(res));
      if (req.method === 'GET' && path === '/auth/callback') {
        res.setHeader('Referrer-Policy', 'no-referrer');
        const status = await auth.finish(req, res, url.searchParams);
        if (status === 303) return redirect('/');
        return page(
          status,
          'تعذّر تسجيل الدخول',
          message(
            'تعذّر تسجيل الدخول',
            status === 403
              ? 'يتطلب الوصول حساب مالك المدوّنة ومحاولة تسجيل دخول صالحة.'
              : 'تعذّر الاتصال بخدمة تسجيل الدخول.',
            '<a href="/">العودة إلى تسجيل الدخول</a>',
          ),
        );
      }

      owner = auth.authorized(req);
      if (!owner) {
        if (api) return json(401, { error: 'unauthorized' });
        return page(401, 'لوحة الإدارة', login());
      }
      if (path === '/logout' && req.method === 'POST') {
        if (req.headers.origin !== config.origin)
          return send(403, 'Forbidden', 'text/plain');
        auth.logout(req, res);
        return redirect('/');
      }
      if (req.method !== 'GET') {
        res.setHeader('Allow', path === '/logout' ? 'GET, POST' : 'GET');
        return json(405, { error: 'method_not_allowed' });
      }
      if (path === '/preview') {
        const sha = url.searchParams.get('rev') ?? '';
        const file = url.searchParams.get('path') ?? '';
        if (!fullSha.test(sha) || !articlePath.test(file))
          return send(400, 'Invalid revision or article path', 'text/plain');
        const raw = await createGitHub(config).file(sha, file);
        if (raw === null)
          return send(404, 'Article source unavailable', 'text/plain');
        return send(200, raw, 'text/plain');
      }

      const key = url.searchParams.get('key');
      const query = filters(url.searchParams);
      if (path === '/api/articles') {
        const result = await inventoryRequest();
        if (key !== null) {
          const article = result.articles.find((row) => row.key === key);
          return article
            ? json(200, {
                sha: result.sha,
                article,
                incomplete: result.incomplete,
              })
            : json(result.incomplete ? 502 : 404, {
                error: 'article_unavailable',
              });
        }
        return json(200, {
          ...result,
          articles: filtered(result.articles, query),
        });
      }
      if (path === '/article') {
        const result = await inventoryRequest();
        const article = result.articles.find((row) => row.key === key);
        if (!article)
          return page(
            result.incomplete ? 502 : 404,
            'المقال غير متاح',
            message(
              'المقال غير متاح',
              'ارجع إلى قائمة المقالات لتحميل النسخ الحالية.',
              '<a href="/">قائمة المقالات</a>',
            ),
            true,
          );
        return page(
          200,
          article.title,
          details(article, result.incomplete),
          true,
        );
      }
      if (path !== '/') {
        if (api) return json(404, { error: 'not_found' });
        return page(
          404,
          'الصفحة غير متاحة',
          message(
            'الصفحة غير متاحة',
            'ارجع إلى قائمة المقالات.',
            '<a href="/">قائمة المقالات</a>',
          ),
          true,
        );
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write(
        shell('متابعة المقالات', nonce, true) +
          '<p class="loading" role="status">جارٍ تحميل المقالات من GitHub…</p>',
      );
      res.end(inventory(await inventoryRequest(), query) + end);
    } catch {
      const body = message(
        'البيانات غير متاحة',
        'تعذّر تحميل البيانات. أعد المحاولة بعد التحقق من الاتصال وصلاحيات القراءة.',
        '<a href="/">إعادة المحاولة</a>',
      );
      if (res.headersSent)
        return res.end('<div class="results">' + body + '</div>' + end);
      if (api) return json(502, { error: 'evidence_unavailable' });
      return page(502, 'البيانات غير متاحة', body, owner);
    }
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = configuration();
  createAdminServer(config).listen(config.port, '127.0.0.1', () => {
    console.log('Admin listening on 127.0.0.1:' + config.port);
  });
}
