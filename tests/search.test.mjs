import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSearch, searchArticles } from '../src/lib/search.ts';
const item = (title, text, category = 'science') => ({
  title,
  text,
  category,
  description: '',
  tags: [],
  categoryLabel: '',
  url: '/',
  date: '',
  minutes: 1,
});
test('Arabic diacritics, alef variants, tatweel, and German accents normalize', () => {
  assert.equal(normalizeSearch('إِنْسَان'), normalizeSearch('انسان'));
  assert.equal(normalizeSearch('المعـرفة'), normalizeSearch('المعرفة'));
  assert.equal(normalizeSearch('größer'), normalizeSearch('grosser'));
});
test('full text, category restriction, AND terms, and title ranking work', () => {
  const data = [
    item('Essay', 'critical thought'),
    item('Critical thought', 'body'),
    item('Critical', 'thought', 'philosophy'),
  ];
  assert.equal(
    searchArticles(data, 'critical thought')[0].title,
    'Critical thought',
  );
  assert.equal(
    searchArticles(data, 'critical thought', 'philosophy').length,
    1,
  );
  assert.equal(searchArticles(data, 'critical missing').length, 0);
  assert.equal(searchArticles(data, ' ').length, 0);
});
test('punctuation is a literal query, not an executable pattern', () => {
  assert.deepEqual(searchArticles([item('Essay', 'safe')], '[.*<script>'), []);
});
