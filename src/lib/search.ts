export function normalizeSearch(value: string) {
  return value
    .toLocaleLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}
export type SearchItem = {
  title: string;
  description: string;
  text: string;
  tags: string[];
  category: string;
  categoryLabel: string;
  url: string;
  date: string;
  minutes: number;
};
export function searchArticles(
  items: SearchItem[],
  query: string,
  category = '',
) {
  const terms = normalizeSearch(query).slice(0, 200).split(' ').filter(Boolean);
  if (!terms.length) return [];
  return items
    .filter((item) => !category || item.category === category)
    .map((item) => {
      const title = normalizeSearch(item.title);
      const meta = normalizeSearch(
        `${item.description} ${item.tags.join(' ')}`,
      );
      const body = normalizeSearch(item.text);
      const matched = terms.every(
        (term) =>
          title.includes(term) || meta.includes(term) || body.includes(term),
      );
      const score = terms.reduce(
        (sum, term) =>
          sum +
          (title.includes(term) ? 5 : 0) +
          (meta.includes(term) ? 2 : 0) +
          (body.includes(term) ? 1 : 0),
        0,
      );
      return { item, score: matched ? score : 0 };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((result) => result.item);
}
