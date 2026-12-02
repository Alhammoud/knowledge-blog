import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePublication, parseArticle } from '../scripts/publication.mjs';
import { isPublic } from '../scripts/editorial-core.mjs';
import authors from '../editorial/authors.json' with { type: 'json' };

const owner = authors.find((a) => a.id === 'alhammoud');
const writer = {
  ...owner,
  id: 'guest',
  githubId: 42,
  name: { en: 'Guest', ar: 'ضيف', de: 'Gast' },
};
const path = 'src/content/articles/ar/مقال تجريبي.md';
const raw =
  '---\ntitle: عنوان المقال\nauthorId: guest\nlang: ar\nurlSlug: مقال\nstatus: draft\nreferences:\n  - id: study\n    title: A study\n    url: https://example.org/study\n---\n\nالنتيجة [1](#ref-study).\n';
const inputs = {
  path,
  raw,
  previous: null,
  authors: [owner, writer],
  actor: { id: 42, login: 'writer' },
  revision: 'a'.repeat(40),
  now: '2026-01-02T00:00:00Z',
};

test('delegated author publishes the reviewed bytes and body with audit metadata', () => {
  const { content, approval, data, byline } = preparePublication(inputs);
  assert.equal(parseArticle(content).body, parseArticle(raw).body);
  assert.equal(byline, 'ضيف');
  assert.equal(approval.githubId, 42);
  assert.equal(approval.reviewedCommit, inputs.revision);
  assert.ok(isPublic(data, content, approval, new Date(inputs.now)));
  assert.equal(isPublic(data, content + 'edit', approval), false);
  assert.equal(
    preparePublication({
      ...inputs,
      previous: content,
      now: '2026-01-03T00:00:00Z',
    }).data.publishedAt,
    inputs.now,
  );
});
test('revocation, spoofed login, reassignment, legacy owner and mixed inputs fail closed', () => {
  for (const changes of [
    { actor: { id: 999, login: owner.id } },
    { authors: [owner, { ...writer, selfPublish: false }] },
    { raw: raw.replace('authorId: guest\n', '') },
    { previous: raw.replace('authorId: guest\n', '') },
    { path: path + 'x' },
    { revision: 'HEAD' },
    { raw: raw.replace('status: draft', 'status: published') },
    { raw: raw.replace('status: draft', 'status: draft\nlayout: /layout') },
    { raw: raw.replace(/^---/, '---javascript') },
    { raw: raw + '<em>HTML</em>' },
    { raw: raw.replace('#ref-study', '#ref-unknown') },
    { raw: raw.replace('[1](#ref-study)', 'uncited') },
  ])
    assert.throws(() => preparePublication({ ...inputs, ...changes }));
  assert.equal(
    preparePublication({
      ...inputs,
      actor: { id: owner.githubId, login: 'owner' },
    }).byline,
    'ضيف',
  );
});
