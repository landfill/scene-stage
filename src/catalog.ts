import records from './data/works.json';

export const categories = {
  all: '전체',
  jazz: '재즈 연주',
  music: '오늘의 음악',
  scene: '오늘의 장면',
} as const;
export type Category = keyof typeof categories;
export type Work = (typeof records)[number];
export const works = [...records].sort((a, b) => a.featuredOrder - b.featuredOrder);
export const categoryName = (w: Work) => categories[w.category as Category];
export const detailUrl = (w: Work) => '/works/' + w.slug;
export const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function readShelf() {
  const q = new URLSearchParams(location.search);
  const raw = q.get('category') || 'all';
  const category: Category = Object.hasOwn(categories, raw) ? (raw as Category) : 'all';
  const filtered = works.filter((w) => category === 'all' || w.category === category);
  const selected = filtered.find((w) => w.slug === q.get('tape')) || filtered[0];
  return { category, filtered, selected, view: q.get('view') === 'list' ? 'list' : 'shelf' };
}
export function homeUrl(category: Category, view: string, slug?: string) {
  const q = new URLSearchParams();
  if (category !== 'all') q.set('category', category);
  if (view === 'list') q.set('view', view);
  if (slug) q.set('tape', slug);
  return q.size ? '/?' + q : '/';
}
