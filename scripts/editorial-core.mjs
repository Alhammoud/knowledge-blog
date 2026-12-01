import { createHash } from 'node:crypto';

export const languages = ['ar', 'en', 'de'];
export const categories = [
  'philosophy',
  'science',
  'psychology',
  'evolution',
  'critical-thinking',
  'human-behavior',
  'reflections',
];
export function fingerprint(raw) {
  return createHash('sha256').update(raw.replace(/\r\n/g, '\n')).digest('hex');
}
export function publicationError(data, raw, approval, now = new Date()) {
  if ((data.status ?? 'draft') !== 'published') return null;
  if (
    !data.publishedAt ||
    !Number.isFinite(new Date(data.publishedAt).getTime())
  )
    return 'Published articles require a valid publishedAt date.';
  if (!approval || approval.sha256 !== fingerprint(raw))
    return 'Missing or stale editorial approval. Review this exact file and run npm run approve.';
  if (
    !approval.editor?.trim() ||
    !Number.isFinite(new Date(approval.approvedAt).getTime()) ||
    new Date(approval.approvedAt) > now
  )
    return 'Invalid editorial approval record.';
  return null;
}
export function isPublic(data, raw, approval, now = new Date()) {
  return (
    data.status === 'published' &&
    !publicationError(data, raw, approval, now) &&
    new Date(data.publishedAt) <= now
  );
}
export function tagSlug(tag) {
  return tag.trim().normalize('NFC').toLocaleLowerCase().replace(/\s+/gu, '-');
}
