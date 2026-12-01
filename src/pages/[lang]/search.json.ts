import type { APIRoute } from 'astro';
import {
  getArticles,
  articlePath,
  readingTime,
  plainText,
} from '../../lib/articles';
import {
  locales,
  categoryNames,
  formatDate,
  type Locale,
} from '../../lib/site';
export function getStaticPaths() {
  return locales.map((lang) => ({ params: { lang } }));
}
export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang as Locale;
  const articles = await getArticles(lang, true);
  return new Response(
    JSON.stringify(
      articles.map((a) => ({
        title: a.data.title,
        description: a.data.description,
        text: plainText(a.body ?? ''),
        tags: a.data.tags,
        category: a.data.category,
        categoryLabel: categoryNames[a.data.category][lang],
        url: articlePath(a),
        date: a.data.publishedAt ? formatDate(a.data.publishedAt, lang) : '',
        minutes: readingTime(a),
      })),
    ),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
