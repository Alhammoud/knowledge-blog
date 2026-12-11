import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { fingerprint, isPublic } from './editorial-core.mjs';
import { ownerId, parseArticle } from './publication.mjs';
import { repositoryApi, siteRoot } from './publisher-github.mjs';

const prepare = 'جهّز نبذة واتساب';
const publish = 'انشر النبذة على قناتي';
const selector = /^(ar|en|de)\/([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)$/u;
const jsonFile = async (path) => JSON.parse(await readFile(path, 'utf8'));

async function reviewedArticle(root, article, env, request) {
  const [, lang, slug] = selector.exec(article);
  const approvals = await jsonFile(join(root, 'editorial/approvals.json'));
  for (const [path, approval] of Object.entries(approvals)) {
    if (!path.startsWith('src/content/articles/' + lang + '/')) continue;
    const raw = await readFile(join(root, path), 'utf8');
    const { data } = parseArticle(raw);
    if (
      data.lang !== lang ||
      data.urlSlug !== slug ||
      !isPublic(data, raw, approval)
    )
      continue;
    const url = new URL(
      lang + '/articles/' + encodeURIComponent(slug) + '/',
      siteRoot(env),
    ).href;
    const live = await request(url, {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (live.ok) {
      const $ = load(await live.text());
      if (
        $('link[rel=canonical]').attr('href') === url &&
        $('meta[name=article-sha256]').attr('content') === approval.sha256
      )
        return {
          body: [data.title, data.description, url].join('\n\n'),
          version: approval.sha256,
          url,
        };
    }
    throw new Error('Public page does not match the approved article yet.');
  }
  throw new Error(
    'No approved, published article matches this language and slug.',
  );
}

// Creating a ref is atomic across workflow runs. Keep the claim even when the
// POST times out or the runner stops between Whapi acknowledgement and receipt.
async function sendOnce(api, request, env, article, body) {
  if (!env.WHAPI_TOKEN?.trim()) throw new Error('Missing WHAPI_TOKEN.');
  const key = fingerprint(JSON.stringify([env.WHATSAPP_CHANNEL_ID, article]));
  const prefix = 'tags/whatsapp/' + key;
  const ref = (state) => ({
    ref: 'refs/' + prefix + '/' + state,
    sha: env.GITHUB_SHA,
  });
  const held = await api('git/refs', 'POST', ref('claim'), [422]);
  if (held.status !== 201) {
    const confirmed = await api(
      'git/ref/' + prefix + '/sent',
      'GET',
      undefined,
      [404],
    );
    if (confirmed.status === 200) return 'هذه النبذة منشورة على القناة بالفعل.';
    throw new Error(
      'Cannot acquire delivery claim ' +
        key +
        '. Check the original run and channel before recovery.',
    );
  }
  try {
    const response = await request('https://gate.whapi.cloud/messages/text', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.WHAPI_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: env.WHATSAPP_CHANNEL_ID, body }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok || (await response.json()).sent !== true)
      throw new Error();
    await api('git/refs', 'POST', ref('sent'));
    return 'أكّد Whapi.Cloud إرسال النبذة إلى القناة.';
  } catch {
    throw new Error(
      'Delivery needs reconciliation. Check the channel and Whapi logs for claim ' +
        key +
        '. Automatic resend is blocked.',
    );
  }
}

export async function runWhatsApp({
  event,
  env,
  root = '.',
  api,
  request = fetch,
}) {
  const authors = await jsonFile(join(root, 'editorial/authors.json'));
  const owner = authors.find((a) => a.id === ownerId);
  if (
    !owner ||
    event.comment.user.type !== 'User' ||
    event.comment.user.id !== owner.githubId ||
    event.repository.owner.id !== owner.githubId ||
    env.GITHUB_TRIGGERING_ACTOR !== event.comment.user.login
  )
    throw new Error('Only the authenticated blog owner may use this command.');
  const [command, article, digest, ...extra] = event.comment.body
    .trim()
    .split(/\s*\|\s*/u);
  if (
    !selector.test(article) ||
    extra.length ||
    !(
      (command === prepare && digest === undefined) ||
      (command === publish && /^[a-f0-9]{64}$/.test(digest))
    )
  )
    throw new Error(
      'Expected the review command with language/slug or the exact approval command from the preview.',
    );
  if (!/^\d+@newsletter$/.test(env.WHATSAPP_CHANNEL_ID))
    throw new Error(
      'Set WHATSAPP_CHANNEL_ID to the destination newsletter ID.',
    );
  const { body, version, url } = await reviewedArticle(
    root,
    article,
    env,
    request,
  );
  const signature = fingerprint(
    JSON.stringify([
      event.repository.id,
      event.issue.number,
      env.WHATSAPP_CHANNEL_ID,
      version,
      body,
    ]),
  );
  let message;
  if (command === prepare) {
    const fence = '`'.repeat(
      Math.max(3, ...Array.from(body.matchAll(/`+/g), (m) => m[0].length + 1)),
    );
    message = [
      'نبذة للمراجعة · القناة المنتهية بـ ' +
        env.WHATSAPP_CHANNEL_ID.split('@')[0].slice(-6),
      fence + '\n' + body + '\n' + fence,
      '<' + url + '>',
      'أرسل هذا الأمر في تعليق جديد لاعتماد النص أعلاه:',
      '`' + publish + ' | ' + article + ' | ' + signature + '`',
    ].join('\n\n');
  } else {
    if (digest !== signature)
      throw new Error(
        'Approval does not match. Prepare and review a fresh preview.',
      );
    message = await sendOnce(api, request, env, article, body);
  }
  await api('issues/' + event.issue.number + '/comments', 'POST', {
    body: message,
  });
}

if (import.meta.main) {
  const env = process.env;
  await runWhatsApp({
    event: await jsonFile(env.GITHUB_EVENT_PATH),
    env,
    api: repositoryApi(env.GITHUB_REPOSITORY, env.GITHUB_TOKEN),
  });
}
