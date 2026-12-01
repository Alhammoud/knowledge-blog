import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getArticles, articlePath } from '../../lib/articles';
import { locales, site, type Locale } from '../../lib/site';
export function getStaticPaths() {
  return locales.map((lang) => ({ params: { lang } }));
}
export async function GET(context: APIContext) {
  const lang = context.params.lang as Locale;
  return rss({
    title: site.title[lang],
    description: site.description[lang],
    site: context.site!,
    items: (await getArticles(lang, true)).map((a) => ({
      title: a.data.title,
      description: a.data.description,
      pubDate: a.data.publishedAt!,
      link: articlePath(a),
      categories: a.data.tags,
    })),
    customData: `<language>${lang}</language>`,
  });
}
