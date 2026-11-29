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
export const bySlug = (slug?: string | null) => works.find((w) => w.slug === slug);
export const categoryName = (w: Work) => categories[w.category as Category];
export const detailUrl = (w: Work) => '/works/' + w.slug;
export const playUrl = (w: Work) => '/works/' + w.slug + '/play';
export const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export const runtimeText = (sec: number) => {
  const m = Math.floor(sec / 60),
    s = Math.round(sec % 60);
  return s ? `${m}분 ${s}초` : `${m}분`;
};
export const clock = (sec: number, hours = true) => {
  const t = Math.max(0, Math.floor(sec)),
    h = Math.floor(t / 3600),
    m = Math.floor((t % 3600) / 60),
    s = t % 60;
  const mm = String(m).padStart(hours ? 2 : 1, '0'),
    ss = String(s).padStart(2, '0');
  return hours ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

export type Route =
  | { name: 'room'; category: Category; slug?: string }
  | { name: 'inspect'; category: Category; work: Work }
  | { name: 'play'; category: Category; work: Work }
  | { name: 'missing'; category: Category };

export function readCategory(q = new URLSearchParams(location.search)): Category {
  const raw = q.get('category') || 'all';
  return Object.hasOwn(categories, raw) ? (raw as Category) : 'all';
}
export function readRoute(): Route {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const q = new URLSearchParams(location.search);
  const category = readCategory(q);
  if (path === '/') return { name: 'room', category, slug: bySlug(q.get('tape'))?.slug };
  const m = path.match(/^\/works\/([a-z0-9-]+)(\/play)?$/);
  const work = m && bySlug(m[1]);
  if (!work) return { name: 'missing', category };
  return { name: m[2] ? 'play' : 'inspect', category, work };
}
export function roomUrl(category: Category, slug?: string) {
  const q = new URLSearchParams();
  if (category !== 'all') q.set('category', category);
  if (slug) q.set('tape', slug);
  return q.size ? '/?' + q : '/';
}
export const visible = (category: Category) =>
  works.filter((w) => category === 'all' || w.category === category);
