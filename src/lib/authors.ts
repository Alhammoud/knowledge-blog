import authors from '../../editorial/authors.json';
import { localePath, type Locale } from './site';

export const ownerId = 'alhammoud';
export function getAuthor(id = ownerId) {
  const author = authors.find((entry) => entry.id === id);
  if (!author) throw new Error(`Unknown author: ${id}`);
  return author;
}
export function authorPath(lang: Locale, id = ownerId) {
  return localePath(lang, id === ownerId ? 'author/' : `authors/${id}/`);
}
