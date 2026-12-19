import records from './data/works.json';

export const categories = {
  all: '전체',
  music: '오늘의 음악',
  scene: '오늘의 장면',
} as const;
export type Category = keyof typeof categories;
export type Work = (typeof records)[number];
export const works = [...records].sort((a, b) => a.featuredOrder - b.featuredOrder);
export const bySlug = (slug?: string | null) => works.find((w) => w.slug === slug);
export const categoryName = (w: Work) => categories[w.category as Category];
/** 비디오 가게는 /video 아래에 있다(첫 화면 /은 거리). 선반 /video, 상세 /video/works/{slug}, 감상 …/play */
export const BASE = '/video';
export const detailUrl = (w: Work) => `${BASE}/works/${w.slug}`;
export const playUrl = (w: Work) => `${BASE}/works/${w.slug}/play`;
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
  const full = location.pathname.replace(/\/+$/, '');
  const path = (full.startsWith(BASE) ? full.slice(BASE.length) : full) || '/';
  const q = new URLSearchParams(location.search);
  const category = readCategory(q);
  if (path === '/') return { name: 'room', category, slug: bySlug(q.get('tape'))?.slug };
  const m = path.match(/^\/works\/([a-z0-9-]+)(\/play)?$/);
  const work = m && bySlug(m[1]);
  if (!work) return { name: 'missing', category };
  return { name: m[2] ? 'play' : 'inspect', category, work };
}
// ── 선반 상태: 분류, 찾기, 정렬 ───────────────────────────────
export const sorts = { shelf: '진열순', title: '제목순', runtime: '짧은 순' } as const;
export type Sort = keyof typeof sorts;
export interface ShelfQuery {
  category: Category;
  q: string;
  sort: Sort;
}
export function readQuery(p = new URLSearchParams(location.search)): ShelfQuery {
  const sort = p.get('sort') || 'shelf';
  return {
    category: readCategory(p),
    q: (p.get('q') || '').slice(0, 60),
    sort: Object.hasOwn(sorts, sort) ? (sort as Sort) : 'shelf',
  };
}
export function roomUrl(query: ShelfQuery, slug?: string) {
  const p = new URLSearchParams();
  if (query.category !== 'all') p.set('category', query.category);
  if (query.q.trim()) p.set('q', query.q.trim());
  if (query.sort !== 'shelf') p.set('sort', query.sort);
  if (slug) p.set('tape', slug);
  return p.size ? `${BASE}?${p}` : BASE;
}
const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, '');
const haystack = new Map(
  works.map((w) => [
    w.slug,
    fold([w.title, w.byline, w.subtitle, w.artist ?? '', w.sourceTitle, w.spine, categoryName(w), ...w.tags, w.description].join(' ')),
  ]),
);
/** 가게 주인에게 묻기: 제목·시인명·부제·아티스트·원작·분류·태그·소개에서 찾는다. 띄어쓰기는 무시한다. */
export const matchesText = (w: Work, q: string) => !q.trim() || haystack.get(w.slug)!.includes(fold(q));
export const matches = (w: Work, query: ShelfQuery) =>
  (query.category === 'all' || w.category === query.category) && matchesText(w, query.q);
export function ordered(list: Work[], sort: Sort) {
  const out = [...list];
  // 제목순은 선반 옆면에 보이는 제목(spine)으로 줄 세운다. 보이는 글자와 순서가 맞아야 정렬이 눈에 읽힌다
  if (sort === 'title') out.sort((a, b) => a.spine.localeCompare(b.spine, 'en', { numeric: true, sensitivity: 'base' }));
  else if (sort === 'runtime') out.sort((a, b) => a.runtime - b.runtime);
  else out.sort((a, b) => a.featuredOrder - b.featuredOrder);
  return out;
}
