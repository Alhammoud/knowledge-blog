import { getCollection, type CollectionEntry } from 'astro:content';
import { readFile } from 'node:fs/promises';
import {
  isPublic,
  publicationError,
  tagSlug as makeTagSlug,
} from '../../scripts/editorial-core.mjs';
import approvals from '../../editorial/approvals.json';
import { localePath, type Locale } from './site';
export type Article = CollectionEntry<'articles'>;
type Approval = { sha256: string; editor: string; approvedAt: string };
const ledger = approvals as Record<string, Approval>;
const now = new Date();
export const draftPreview =
  import.meta.env.DEV && import.meta.env.PREVIEW_DRAFTS === '1';
function approvalFor(article: Article) {
  const path = article.filePath?.replaceAll('\\', '/').replace(/^\.\//, '');
  return path ? ledger[path] : undefined;
}
export function approvedArticleHash(article: Article) {
  return draftPreview ? undefined : approvalFor(article)?.sha256;
}
export async function getArticles(
  lang?: Locale,
  publicOnly = false,
): Promise<Article[]> {
  const entries = await getCollection('articles');
  const selected: Article[] = [];
  for (const article of entries) {
    if (lang && article.data.lang !== lang) continue;
    if (!article.filePath) throw new Error(`Missing source for ${article.id}`);
    const raw = await readFile(article.filePath, 'utf8');
    const record = approvalFor(article);
    if (draftPreview && !publicOnly) {
      selected.push(article);
      continue;
    }
    const error = publicationError(article.data, raw, record, now);
    if (error) throw new Error(`${article.id}: ${error}`);
    if (isPublic(article.data, raw, record, now)) selected.push(article);
  }
  return selected.sort(
    (a, b) =>
      (b.data.publishedAt?.getTime() ?? 0) -
        (a.data.publishedAt?.getTime() ?? 0) || a.id.localeCompare(b.id),
  );
}
export function articlePath(article: Article) {
  return localePath(
    article.data.lang,
    `articles/${encodeURIComponent(article.data.urlSlug)}/`,
  );
}
export function tagSlug(tag: string) {
  return makeTagSlug(tag);
}
export function plainText(body: string) {
  return body
    .replace(/^import\s.*$/gm, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`#*_>~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function readingTime(article: Article) {
  const words = plainText(article.body ?? '')
    .split(/\s+/u)
    .filter(Boolean).length;
  return Math.max(
    1,
    Math.ceil(words / (article.data.lang === 'ar' ? 180 : 220)),
  );
}
export function translations(article: Article, articles: Article[]) {
  return article.data.translationKey
    ? articles.filter(
        (a) => a.data.translationKey === article.data.translationKey,
      )
    : [article];
}
export function relatedArticles(article: Article, articles: Article[]) {
  return articles
    .filter((a) => a.id !== article.id && a.data.lang === article.data.lang)
    .map((a) => ({
      article: a,
      score:
        (a.data.category === article.data.category ? 2 : 0) +
        a.data.tags.filter((t) => article.data.tags.includes(t)).length,
    }))
    .filter((a) => a.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((a) => a.article);
}
