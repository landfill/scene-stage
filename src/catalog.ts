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
export const coverSource = (w: Work) => w.cover.replace(/\.jpg$/, '.webp');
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
// 영문 부호·악센트와 띄어쓰기를 무시한다. 한글은 분해한 뒤 다시 음절로 합친다.
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const initials = (s: string) => s.replace(/[가-힣]/g, c => 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor((c.charCodeAt(0) - 0xac00) / 588)]);

/** 두 가게에서 쓰는 검색. 초성은 제목·이름에서만 찾고, 여러 단어는 서로 다른 항목에 걸쳐도 된다. */
export function textIndex(w?: Work, extra: string[] = []) {
  const fields = w ? [w.title, w.byline, w.subtitle, w.artist, w.sourceTitle, w.spine] : [];
  const names = fold([...extra, ...fields].join(' '));
  const short = initials(names);
  const text = names + (w ? fold([categoryName(w), ...w.tags, w.description].join(' ')) : '');
  const has = (term: string) => /^[ㄱ-ㅎ]{2,}$/.test(term) ? short.includes(term) : text.includes(term);
  return (q: string) => {
    if (!q.trim()) return true;
    const terms = q.split(/\s+/).map(fold).filter(Boolean);
    return terms.length > 0 && terms.every(has);
  };
}
const haystack = new Map(works.map(w => [w.slug, textIndex(w)]));
export const matchesText = (w: Work, q: string) => haystack.get(w.slug)!(q);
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
