import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fingerprint,
  isPublic,
  publicationError,
} from '../scripts/editorial-core.mjs';
const now = new Date('2026-12-01T12:00:00Z');
const data = { status: 'published', publishedAt: '2026-11-30' };
const raw = '---\nstatus: published\n---\nAn approved essay.';
const approval = {
  sha256: fingerprint(raw),
  editor: 'editor',
  approvedAt: '2026-11-30T12:00:00Z',
};
test('unapproved content and drafts fail closed', () => {
  assert.equal(isPublic(data, raw, undefined, now), false);
  assert.equal(
    isPublic({ ...data, status: 'draft' }, raw, approval, now),
    false,
  );
  assert.equal(isPublic({}, raw, approval, now), false);
});
test('only the exact approved published content is eligible', () => {
  assert.equal(isPublic(data, raw, approval, now), true);
  assert.equal(isPublic(data, raw + '\nChanged.', approval, now), false);
  assert.match(publicationError(data, raw + 'x', approval, now), /stale/);
});
test('future content stays out until a later build', () => {
  assert.equal(
    isPublic({ ...data, publishedAt: '2026-12-02' }, raw, approval, now),
    false,
  );
});
test('invalid dates and approval identities are rejected', () => {
  assert.equal(
    isPublic({ ...data, publishedAt: 'nonsense' }, raw, approval, now),
    false,
  );
  assert.equal(isPublic(data, raw, { ...approval, editor: '' }, now), false);
  assert.equal(
    isPublic(data, raw, { ...approval, approvedAt: '2030-01-01' }, now),
    false,
  );
});
test('line endings do not invalidate an otherwise identical file', () => {
  assert.equal(fingerprint(raw.replaceAll('\n', '\r\n')), fingerprint(raw));
});
