import { parse, stringify } from 'yaml';
import { markdownToMdast } from 'satteri';
import { fingerprint } from './editorial-core.mjs';

export const ownerId = 'alhammoud';
export class PublicationValidationError extends Error {}

export function checkRegistry(authors) {
  const keys = new Set(),
    accounts = new Set();
  for (const author of authors) {
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(author.id) ||
      keys.has(author.id) ||
      !Number.isSafeInteger(author.githubId) ||
      author.githubId < 1 ||
      accounts.has(author.githubId) ||
      typeof author.selfPublish !== 'boolean' ||
      ['ar', 'de', 'en'].some(
        (lang) =>
          typeof author.name?.[lang] !== 'string' || !author.name[lang].trim(),
      )
    )
      throw new PublicationValidationError(
        'Invalid or duplicate editorial author.',
      );
    keys.add(author.id);
    accounts.add(author.githubId);
  }
  if (!keys.has(ownerId))
    throw new PublicationValidationError('Missing publication owner.');
}

export function parseArticle(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]*)$/.exec(raw);
  if (!match)
    throw new PublicationValidationError(
      'Use plain YAML frontmatter between --- lines.',
    );
  const data = parse(match[1], { maxAliasCount: 0 });
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new PublicationValidationError('Invalid article metadata.');
  return { data, body: match[2] };
}

const articleFields = new Set(
  'authorId title description lang urlSlug status publishedAt updatedAt category tags translationKey featured references'.split(
    ' ',
  ),
);

function checkMarkdown(body, references) {
  const cited = new Set(),
    definitions = new Map(),
    used = [],
    imageRefs = [];
  function checkImage(url) {
    // Relative image imports are resolved by the build. A single-file submission can use public assets or remote HTTPS images.
    if (
      !url ||
      !/^(?:https:\/\/|\/(?!\/))/.test(url) ||
      /[\\\u0000-\u001f]/u.test(url)
    )
      throw new PublicationValidationError(
        'Use an HTTPS image or a site-root public asset.',
      );
  }
  function visit(node) {
    if (node.type === 'html')
      throw new PublicationValidationError('Use Markdown without inline HTML.');
    if (node.type === 'image') checkImage(node.url);
    if (node.type === 'imageReference') imageRefs.push(node.identifier);
    if (node.url) {
      const url = new URL(node.url, 'https://example.invalid');
      if (!['https:', 'http:', 'mailto:'].includes(url.protocol))
        throw new PublicationValidationError('Unsupported link protocol.');
    }
    if (node.type === 'definition') definitions.set(node.identifier, node.url);
    if (node.type === 'linkReference') used.push(node.identifier);
    if (node.type === 'link' && node.url.startsWith('#ref-'))
      cited.add(decodeURIComponent(node.url.slice(5)));
    for (const child of node.children ?? []) visit(child);
  }
  visit(markdownToMdast(body));
  for (const id of imageRefs) checkImage(definitions.get(id));
  for (const id of used) {
    const url = definitions.get(id);
    if (url?.startsWith('#ref-')) cited.add(decodeURIComponent(url.slice(5)));
  }
  const ids = new Set(references.map((r) => r.id));
  if (
    ids.size !== references.length ||
    ids.size !== cited.size ||
    [...cited].some((id) => !ids.has(id))
  )
    throw new PublicationValidationError(
      'Each source needs one unique reference entry and a matching in-text citation.',
    );
}

// The caller reads both the registry and the previous article from protected main.
export function preparePublication({
  path,
  raw,
  previous,
  authors,
  actor,
  revision,
  now,
}) {
  checkRegistry(authors);
  const match =
    /^src\/content\/articles\/(ar|en|de)\/([\p{L}\p{M}\p{N} _-]+)\.md$/u.exec(
      path,
    );
  if (!match || !/^[0-9a-f]{40}$/.test(revision))
    throw new PublicationValidationError(
      'Expected one Markdown article and a full review commit.',
    );
  const { data, body } = parseArticle(raw);
  if (
    data.lang !== match[1] ||
    data.status !== 'draft' ||
    Object.keys(data).some((key) => !articleFields.has(key))
  )
    throw new PublicationValidationError(
      'Expected a draft in its language folder with supported metadata.',
    );
  const author = authors.find((a) => a.id === (data.authorId ?? ownerId));
  const editor = authors.find((a) => a.githubId === actor.id);
  if (
    !author ||
    !editor ||
    (editor.id !== ownerId && !(editor.id === author.id && editor.selfPublish))
  )
    throw new PublicationValidationError(
      'This GitHub account cannot approve this author.',
    );
  const old = previous === null ? null : parseArticle(previous).data;
  if (old && editor.id !== ownerId && (old.authorId ?? ownerId) !== editor.id)
    throw new PublicationValidationError(
      'Only the owner can reassign an article.',
    );
  if (
    old?.status === 'published' &&
    (data.urlSlug !== old.urlSlug || data.lang !== old.lang)
  )
    throw new PublicationValidationError('Keep the published URL stable.');
  checkMarkdown(body, data.references ?? []);
  data.status = 'published';
  data.publishedAt = old?.status === 'published' ? old.publishedAt : now;
  if (old?.status === 'published') data.updatedAt = now;
  else delete data.updatedAt;
  const content = '---\n' + stringify(data, { lineWidth: 0 }) + '---\n' + body;
  return {
    content,
    data,
    byline: author.name[data.lang],
    approval: {
      sha256: fingerprint(content),
      editor: actor.login,
      githubId: actor.id,
      reviewedCommit: revision,
      approvedAt: now,
    },
  };
}
