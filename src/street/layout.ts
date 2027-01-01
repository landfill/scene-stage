// 아트스트리트의 평면도. 단위는 미터, y는 위. 남쪽 입구 길에서 북쪽 광장으로 들어선다.
// 광장에 다섯 거리가 모인다. 건물마다 자기 장르의 번지수를 단다.
// 안내판(표지판)이 다섯 건물과 거기 걸린 작품을 알려 준다. 길 들머리, 건물마다 하나, 광장에 하나.
// 이 파일은 빌드 스크립트(scripts/detail-pages.mjs)도 Node로 바로 읽는다: 다른 모듈을 가져오지 않는다.

export type VenueId = 'hall' | 'bar' | 'cinema' | 'gallery' | 'cafe';

/** 정면 위의 한 자리. u는 정면을 바라볼 때 오른쪽으로 잰 거리, y는 높이(가운데) */
export interface Slot {
  u: number;
  y: number;
  w: number;
  h: number;
  /** 그 아래 작품 명판의 가운데 높이(없으면 건물의 label.y) */
  ly?: number;
}

/** 건물 안에서 머무는 자리: seat는 작품을 보는 감상실, 그 밖은 감상실에서 오갈 수 있는 방 */
export type SpotId = 'seat' | 'booth';
export interface SideRoom {
  id: Exclude<SpotId, 'seat'>;
  name: string;
}
export interface Venue {
  id: VenueId;
  /** 건물 앞 주소(/piano-hall). 간판 이름이 바뀌어도 그대로 둔다 */
  path: string;
  number: string;
  name: string;
  /** 간판의 영문 이름 */
  en: string;
  kind: string;
  sign: string;
  /** 정면 가운데의 바닥 */
  x: number;
  z: number;
  /** 정면이 바라보는 방향(바깥쪽) */
  nx: number;
  nz: number;
  width: number;
  height: number;
  door: Slot;
  /** 포스터 라이트박스 자리(채우는 순서대로) */
  posters: Slot[];
  /** 작품 명판: 포스터 아래, 같은 u(높이는 자리마다 다를 수 있다: Slot.ly) */
  label: { y: number; w: number; h: number };
  /** 건물 앞에 설 때 정면에서 떨어지는 거리 */
  stand: number;
  /** 문(과 문 위 안내)이 정면에서 바깥쪽으로 떨어진 거리 */
  doorInset: number;
  /** 작품 대신 들어가서 하는 게임(52번가 카드룸) */
  game?: 'holdem';
  /** 감상실이 위층에 있는 건물(#46): 문을 지나 1층 로비에서 계단으로 올라간다(lobby.ts) */
  upstairs?: { level: number; name: string };
  /** 감상하다가 오갈 수 있는 곁방(#46). 방은 rooms.ts의 buildRoom이 자리마다 짓는다 */
  sideRooms?: SideRoom[];
}

export const EYE = 1.62;
/**
 * 24번가 극장 문 위 차양(글판 상자). y는 밑면 높이, d는 벽에서 내민 길이.
 * 밑면을 문 양옆 포스터 틀(윗변 3.45m)보다 높이 걸어, 포스터 앞에 다가가 올려다봐도 차양이 포스터를 가리지 않게 한다.
 */
export const MARQUEE = { y: 3.5, h: 1.0, w: 4.4, d: 1.4 };
/** 24번가 극장 데크 탁자에서 양옆 의자 가운데까지의 거리(마주 앉은 두 사람의 무릎이 탁자 밑에서 엇갈리지 않을 만큼) */
export const DECK_STOOL = 0.62;
/**
 * 24번가 극장 차양 위 벽의 큰 포스터 둘(상영작 가운데 가장 최근에 오른 두 편, 왼쪽이 더 최근).
 * 길 들머리에서 걸어오며 멀리서도 보인다. u는 가운데, y는 가운데 높이
 */
export const BILLBOARD = { u: [-1.5, 1.5], y: 6.85, w: 2.6, h: 3.9 };
/** 가장 최근에 오른 작품 n편(featuredOrder가 큰 순): 극장 차양 위 큰 포스터, 안내판 줄 접기 */
export const newest = <T extends { featuredOrder: number }>(list: T[], n: number) => [...list].sort((a, b) => b.featuredOrder - a.featuredOrder).slice(0, n);
/**
 * 88번가 피아노홀 포스터 벽: 유리 로비 양옆 강판 벽에 두 줄 격자로 모은다(정면에 서면 한 화면에 든다).
 * 눈높이 아랫줄을 먼저 다 채운다(로비에 가까운 열부터, 왼쪽·오른쪽 번갈아). 윗줄은 9번째 곡부터 쓴다.
 * 한쪽에 네 열, 모두 열여섯 자리
 */
export const HALL_WALL = {
  /** 열의 가운데(정면 가운데에서 잰 거리, 양쪽 같은 자리) */
  cols: [5.45, 6.75, 8.05, 9.35],
  gap: 1.3,
  /** 줄: 포스터 가운데 높이와 그 아래 명판 가운데 높이 */
  rows: [
    { y: 2.37, ly: 1.12 },
    { y: 5.02, ly: 3.77 },
  ],
  w: 1.06,
  h: 1.5,
  label: { w: 1.06, h: 0.7 },
};
/**
 * 88번가 피아노홀 앞 입간판: 골라 둔 곡 둘(slug)을 유리문 오른쪽 앞에 세운다(왼쪽에는 안내판).
 * 문 가까이 둬서, 건물 앞 전체를 보는 자리에서 포스터 벽(첫 열 4.92m부터)을 가리지 않는다. face는 판이 바라보는 쪽
 */
export const HALL_STANDS = [
  { x: 1.95, z: -23.25, face: { x: -0.22, z: 1 }, slug: 'la-rue-des-souvenirs' },
  { x: 3.08, z: -23.4, face: { x: -0.3, z: 1 }, slug: 'christmas-for-three' },
];
/** 12번가 재즈바 앞마당 입간판: 골라 둔 곡 둘(slug)을 문 양옆 앞마당 가장자리에 세운다 */
export const BAR_STANDS = [
  { x: -15.8, z: -8.2, face: { x: 1, z: -0.18 }, slug: 'christmas-trio' },
  { x: -15.8, z: -15.8, face: { x: 1, z: 0.18 }, slug: 'small-hours' },
];
/**
 * 입간판에 걸 작품(입간판 순서대로). 거리 장면·입간판 버튼·빌드 검사가 같은 목록을 쓴다.
 * 벽·칠판과 겹쳐 거는 '중복 진열'이라 벽 자리 수에 더하지 않는다. 골라 둔 slug가 없거나 다른 건물 곡이면 던진다
 */
export function standWorks<T extends { slug: string; category: string; venue?: string | null }>(id: 'hall' | 'bar', list: T[]): T[] {
  return (id === 'hall' ? HALL_STANDS : BAR_STANDS).map((s) => {
    const w = list.find((x) => x.slug === s.slug);
    if (!w || venueOf(w) !== id) throw Error(`입간판 곡 확인: ${id} ${s.slug}`);
    return w;
  });
}
/** 12번가 재즈바 셋 리스트 칠판에 올릴 수 있는 벽 밖 작품 최대 수 */
export const BAR_CHALK_CAPACITY = 4;
/** 입간판 크기: 포스터(2:3)와 그 위 머리띠(곡 제목), 아래 띠(부제·연주자), 바닥에서 띄운 높이 */
export const STAND = { w: 0.74, h: 1.11, head: 0.2, foot: 0.12, bottom: 0.44 };
/**
 * 12번가 재즈바 정면: 문 양옆에 포스터 둘씩(앞마당 안), 그 바깥은 아치 창(화단 너머로 무대와 바가 보인다).
 * 지붕은 톱니 셋(5m마다, 북쪽을 보는 가파른 쪽이 유리). 벽 위 끝 높이와 톱니 꼭대기 높이
 */
export const BAR = { wallTop: 6.2, peak: 8.7, teeth: 3, window: { u: 5.75, w: 2.5, sill: 0.75, top: 4.1 } };

export const VENUES: Venue[] = [
  {
    id: 'hall',
    path: 'piano-hall',
    number: '88',
    name: '88번가 피아노홀',
    en: '88th St. Piano Hall',
    kind: '공연',
    sign: '피아노홀',
    x: 0,
    z: -26,
    nx: 0,
    nz: 1,
    width: 28,
    height: 11,
    door: { u: 0, y: 1.45, w: 2.8, h: 2.9 },
    posters: HALL_WALL.rows.flatMap((r) =>
      HALL_WALL.cols.flatMap((c) => [-c, c].map((u) => ({ u, y: r.y, ly: r.ly, w: HALL_WALL.w, h: HALL_WALL.h }))),
    ),
    label: { y: HALL_WALL.rows[0].ly, ...HALL_WALL.label },
    stand: 12.6,
    doorInset: 0.03,
  },
  {
    // 광장 서쪽 화단을 끊은 앞마당 끝. 카페와 마주 본다
    id: 'bar',
    path: 'jazz-bar',
    number: '12',
    name: '12번가 재즈바',
    en: 'Twelve Bar',
    kind: '재즈',
    sign: '재즈바',
    x: -18.2,
    z: -12,
    nx: 1,
    nz: 0,
    width: 15,
    height: BAR.peak,
    door: { u: 0, y: 1.4, w: 2.0, h: 2.8 },
    posters: [
      { u: -2.15, y: 2.32, w: 1.0, h: 1.5 },
      { u: 2.15, y: 2.32, w: 1.0, h: 1.5 },
      { u: -3.5, y: 2.32, w: 1.0, h: 1.5 },
      { u: 3.5, y: 2.32, w: 1.0, h: 1.5 },
    ],
    label: { y: 1.06, w: 1.0, h: 0.66 },
    stand: 8.4,
    doorInset: -0.16,
  },
  {
    id: 'cinema',
    path: 'cinema',
    number: '24',
    name: '24번가 극장',
    en: 'Cinema 24',
    kind: '영화',
    sign: '극장',
    x: 5.4,
    z: 7,
    nx: -1,
    nz: 0,
    width: 18,
    height: 9,
    door: { u: 0, y: 1.35, w: 2.4, h: 2.7 },
    // 문과 양쪽 진열창 사이 벽돌 기둥
    posters: [
      { u: -2.3, y: 2.6, w: 1.1, h: 1.56 },
      { u: 2.3, y: 2.6, w: 1.1, h: 1.56 },
      { u: -3.85, y: 2.6, w: 1.1, h: 1.56 },
      { u: 3.85, y: 2.6, w: 1.1, h: 1.56 },
    ],
    label: { y: 1.2, w: 1.1, h: 0.73 },
    stand: 6.4,
    doorInset: -0.3,
    upstairs: { level: 2, name: '상영관' },
    sideRooms: [{ id: 'booth', name: '영사실' }],
  },
  {
    // 사무동 1층 유리 진열창 안쪽(유리에서 0.4m 안)에 전시벽을 세우고 작품을 건다. 바닥은 테라스 높이(0.45m)
    id: 'gallery',
    path: 'gallery',
    number: '1',
    name: '1번가 갤러리',
    en: 'One of One',
    kind: '전시',
    sign: '갤러리',
    x: -6.92,
    z: 11,
    nx: 1,
    nz: 0,
    width: 18,
    height: 10,
    door: { u: 0, y: 1.95, w: 2.2, h: 3.0 },
    posters: [
      { u: -2.35, y: 2.5, w: 1.1, h: 1.5 },
      { u: 2.35, y: 2.5, w: 1.1, h: 1.5 },
      { u: -4.7, y: 2.5, w: 1.1, h: 1.5 },
      { u: 4.7, y: 2.5, w: 1.1, h: 1.5 },
      { u: -7.0, y: 2.5, w: 1.1, h: 1.5 },
      { u: 7.0, y: 2.5, w: 1.1, h: 1.5 },
    ],
    label: { y: 1.3, w: 1.1, h: 0.7 },
    stand: 6.6,
    doorInset: 0.42,
  },
  {
    // 광장 동쪽 화단 뒤. 화단을 끊은 길로 문까지 간다. 포스터 대신 진열창 너머로 카드 테이블이 보인다
    id: 'cafe',
    path: 'card-room',
    number: '52',
    name: '52번가 카드룸',
    en: 'Fifty-Two',
    kind: '게임',
    sign: '카드룸',
    x: 18.2,
    z: -12,
    nx: -1,
    nz: 0,
    width: 13,
    height: 8.5,
    door: { u: 0, y: 1.4, w: 2.2, h: 2.8 },
    posters: [],
    label: { y: 1.2, w: 1, h: 0.7 },
    stand: 7.4,
    doorInset: -0.12,
    game: 'holdem',
  },
];

export const venueById = (id: string | null | undefined) => VENUES.find((v) => v.id === id);
/**
 * 작품 → 건물: 작품 데이터의 venue(피아노 독주 hall, 그 밖의 음악 bar, 영화 장면 cinema, 시 gallery).
 * 적지 않았으면 분류를 따른다(scene = 극장, 그 밖은 12번가 재즈바). 52번가 카드룸은 작품을 걸지 않는다
 */
export const venueOf = (w: { category: string; venue?: string | null }): VenueId => {
  const v = venueById(w.venue);
  return v && !v.game ? v.id : w.category === 'scene' ? 'cinema' : 'bar';
};
/**
 * 건물별 벽 포스터·칠판 배정(빌드 검사와 브라우저가 같은 규칙을 쓴다).
 * 12번가 재즈바는 최신(featuredOrder 큰 순) 네 곡만 벽에 걸고 나머지는 앞마당 셋 리스트 칠판으로 보낸다.
 * 다른 건물은 주어진 순서대로 벽 포스터 자리에 배정한다.
 */
export function assignVenueWorks<T extends { slug: string; featuredOrder: number }>(venue: Venue, list: T[]) {
  if (venue.id === 'bar') {
    const ordered = [...list].sort((a, b) => b.featuredOrder - a.featuredOrder);
    return { wall: ordered.slice(0, venue.posters.length), chalk: ordered.slice(venue.posters.length) };
  }
  return { wall: list.slice(0, venue.posters.length), chalk: [] as T[] };
}
/** 안내판 줄 접기: 5곡 이상인 건물만 최신 3곡 + '외 n곡' 한 줄로 접는다 */
export const DIRECTORY_COLLAPSE_MIN = 5;
export const DIRECTORY_KEEP = 3;
export interface DirectoryEntry<T> {
  key: string;
  work?: T;
  more?: number;
}
export function directoryEntries<T extends { slug: string; featuredOrder: number }>(venue: Venue, list: T[]): DirectoryEntry<T>[] {
  if (list.length >= DIRECTORY_COLLAPSE_MIN) {
    return [
      ...newest(list, DIRECTORY_KEEP).map((work) => ({ key: work.slug, work })),
      { key: `more-${venue.id}`, more: list.length - DIRECTORY_KEEP },
    ];
  }
  return list.map((work) => ({ key: work.slug, work }));
}
// ── 주소 ─────────────────────────────────────────────────────
/**
 * 거리의 주소: 들머리 /, 건물 앞 /{path}, 작품 /works/{slug}, 들어가서 감상 …/play.
 * 작품 주소에는 건물을 넣지 않는다: 작품이 다른 건물로 옮겨 가도 퍼진 링크(유튜브 설명란 등)가 그대로 맞는다.
 * 작품이 없는 건물(52번가 카드룸)은 건물 주소에 /play를 붙인다
 */
export const placeUrl = (v: Venue | null, work?: string | null, inside = false) => {
  const base = work ? `/works/${work}` : v ? `/${v.path}` : '/';
  return inside && base !== '/' ? base + '/play' : base;
};
/** 감상 주소 뒤에 붙는 곁방(?room=booth). 그 건물에 없는 방이면 감상실 */
export const readSpot = (v: Venue | null, search: string): SpotId => {
  const id = new URLSearchParams(search).get('room');
  return v?.sideRooms?.find((r) => r.id === id)?.id ?? 'seat';
};
/** 자리의 이름: '2층 상영관', '영사실' */
export const spotName = (v: Venue, spot: SpotId) =>
  v.sideRooms?.find((r) => r.id === spot)?.name ?? (v.upstairs ? `${v.upstairs.level}층 ${v.upstairs.name}` : '객석');
export interface Place {
  /** 건물 주소로 왔을 때의 건물(작품 주소면 작품의 건물을 부르는 쪽이 찾는다) */
  venue: Venue | null;
  work: string | null;
  inside: boolean;
  /** 옛 주소(/street?at=&work=&in=1)나 모르는 경로: 지금 주소로 고쳐 써야 한다 */
  legacy: boolean;
}
export function readPlace(pathname: string, search: string): Place {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { venue: null, work: null, inside: false, legacy: false };
  if (path === '/street') {
    const q = new URLSearchParams(search);
    return { venue: venueById(q.get('at')) ?? null, work: q.get('work'), inside: q.has('in'), legacy: true };
  }
  const w = path.match(/^\/works\/([a-z0-9-]+)(\/play)?$/);
  if (w) return { venue: null, work: w[1], inside: !!w[2], legacy: false };
  const m = path.match(/^\/([a-z0-9-]+)(\/play)?$/);
  const v = m ? VENUES.find((x) => x.path === m[1]) : undefined;
  if (v) return { venue: v, work: null, inside: !!m![2], legacy: false };
  return { venue: null, work: null, inside: false, legacy: true };
}
function jongseong(c: number) {
  return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : null;
}

/** 이름 뒤 조사 '(으)로' */
export function ro(word: string) {
  const jong = jongseong(word.charCodeAt(word.length - 1));
  if (jong === null) return '(으)로';
  return jong === 0 || jong === 8 ? '로' : '으로';
}

/** 제목 뒤 문장부호를 빼고 받침을 본다. 숫자는 끝자리의 한자음, 발음을 모르는 글자는 null. */
export function particle(word: string, kind: 'subject' | 'object' | 'topic') {
  const last = word.normalize('NFC').match(/([\p{L}\p{N}])[^\p{L}\p{N}]*$/u)?.[1];
  if (!last) return null;
  const jong = jongseong(last.charCodeAt(0));
  if (jong === null && !/^[0-9]$/.test(last)) return null;
  const closed = jong === null ? '013678'.includes(last) : jong !== 0;
  if (kind === 'subject') return closed ? '이' : '가';
  if (kind === 'topic') return closed ? '은' : '는';
  return closed ? '을' : '를';
}

/** 정면을 바라볼 때의 오른쪽 */
export const rightOf = (v: Venue) => ({ x: v.nz, z: -v.nx });
/** 건물 앞에 세운 입간판(88번가 피아노홀·12번가 재즈바)의 정면 좌표(u: 오른쪽, w: 정면에서 바깥쪽) */
export function standsOf(v: Venue) {
  const r = rightOf(v);
  return (v.id === 'hall' ? HALL_STANDS : v.id === 'bar' ? BAR_STANDS : []).map((s) => ({
    u: (s.x - v.x) * r.x + (s.z - v.z) * r.z,
    w: (s.x - v.x) * v.nx + (s.z - v.z) * v.nz,
  }));
}
/** 정면 좌표(u: 오른쪽, off: 정면에서 바깥쪽) → 세계 좌표 */
export function onFacade(v: Venue, u: number, off = 0) {
  const r = rightOf(v);
  return { x: v.x + r.x * u + v.nx * off, z: v.z + r.z * u + v.nz * off };
}
/** 정면을 바라보는 고개(yaw). 카메라는 -z를 볼 때 yaw 0, 왼쪽으로 돌면 + */
export const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const facingYaw = (v: Venue) => yawToward(-v.nx, -v.nz);

// ── 걸을 수 있는 곳 ─────────────────────────────────────────
export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export const WALK: Rect[] = [
  // 입구 길(갤러리 계단 앞 ~ 극장 데크 앞)
  { x0: -4.3, x1: 3.5, z0: -1.5, z1: 31 },
  // 극장 문 앞(데크 사이 빈자리)
  { x0: 3.5, x1: 4.95, z0: 2.2, z1: 11.8 },
  // 광장
  { x0: -13.4, x1: 13.4, z0: -24.9, z1: -1.2 },
  // 광장 북서쪽 모퉁이(언덕 길 들머리)
  { x0: -17.6, x1: -13.4, z0: -24.9, z1: -21.2 },
  // 광장 동쪽: 화단 사이 길로 52번가 카드룸 문 앞까지
  { x0: 13.4, x1: 17.7, z0: -13.8, z1: -10.2 },
  // 광장 서쪽: 화단을 넓게 끊은 12번가 재즈바 앞마당(포스터 넷과 문이 다 든다)
  { x0: -17.7, x1: -13.4, z0: -16.4, z1: -7.6 },
];
export interface Circle {
  x: number;
  z: number;
  r: number;
}
export const SCULPTURE = { x: 0, z: -11, plinth: 2.05 };
/** 화단(쌓은 돌 벽): 들머리 길 양쪽, 광장 동·서쪽. 동쪽은 52번가 카드룸 길에서, 서쪽은 12번가 재즈바 앞마당에서 끊긴다 */
export interface Bed {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export const BEDS: Bed[] = [
  { x0: -9.4, x1: -4.45, z0: 20.6, z1: 32 },
  { x0: 3.6, x1: 8.6, z0: 17.2, z1: 32 },
  { x0: -18, x1: -13.55, z0: -20.6, z1: -16.8 },
  { x0: -18, x1: -13.55, z0: -7.2, z1: -1.4 },
  { x0: 13.55, x1: 18, z0: -24.6, z1: -14.2 },
  { x0: 13.55, x1: 18, z0: -9.8, z1: -1.4 },
];
// ── 안내판(표지판) ────────────────────────────────────────────
// 같은 판을 길 들머리, 건물마다 하나, 광장에 세운다. 판에는 마을 전체(건물·작품)와 '지금 여기', 그 자리에서 본 방향·거리, 작은 지도.
// 건물 앞에 섰을 때 포스터·명판·문을 가리지 않는 자리, 52번가 카드룸 진열창으로 가는 시선을 막지 않는 자리에 둔다.
export interface Sign {
  id: string;
  x: number;
  z: number;
  /** 판이 바라보는 곳(읽는 사람이 서는 쪽) */
  face: { x: number; z: number };
  /** '지금 여기' */
  here: string;
  /** 그 건물 앞의 판 */
  venue?: VenueId;
  /** 화살표와 지도의 '앞'(없으면 읽는 사람이 판을 보는 쪽). 들머리는 길을 따라 북쪽 */
  ahead?: { x: number; z: number };
}
/** 판 크기(m)와 바닥에서 띄운 높이 */
export const SIGN = { w: 1.55, h: 2.7, bottom: 0.32 };
export const SIGNS: Sign[] = [
  { id: 'entry', x: -2.13, z: 21.45, face: { x: 0.3, z: 29 }, here: '남쪽 들머리', ahead: { x: 0, z: -1 } },
  // 광장 남동쪽, 길에서 들어서는 사람을 본다(조각과 88번가 피아노홀로 가는 시선 오른쪽)
  { id: 'plaza', x: 3.23, z: -3.55, face: { x: -0.5, z: 2.0 }, here: '광장' },
  // 88번가 피아노홀 유리 로비 왼쪽 앞: 문과 포스터 벽 사이(정면에서 포스터를 가리지 않는다)
  { id: 'hall', x: -2.9, z: -24.5, face: { x: -1.3, z: -14 }, here: '88번가 피아노홀 앞', venue: 'hall', ahead: { x: 0, z: -1 } },
  // 극장 남쪽 데크 끝, 들머리에서 오는 사람을 본다
  { id: 'cinema', x: 2.8, z: 16.6, face: { x: -1.5, z: 20.5 }, here: '24번가 극장 앞', venue: 'cinema' },
  // 갤러리 계단 남쪽 끝(광장 쪽)
  { id: 'gallery', x: -3.7, z: 2.6, face: { x: 0.5, z: 6.5 }, here: '1번가 갤러리 앞', venue: 'gallery' },
  // 카페 길 어귀 남쪽, 큰 나무 옆(광장에서 카페 진열창으로 가는 시선 밖)
  { id: 'cafe', x: 12.2, z: -15.0, face: { x: 8, z: -11 }, here: '52번가 카드룸 앞', venue: 'cafe' },
  // 12번가 재즈바 앞마당 북쪽 어귀(정면을 보는 자리에서는 시야 밖), 광장에서 오는 사람을 본다
  { id: 'bar', x: -12.2, z: -17.4, face: { x: -8, z: -13 }, here: '12번가 재즈바 앞', venue: 'bar' },
];
/** 판이 바라보는 쪽(단위 벡터) */
export function signNormal(s: Sign) {
  const dx = s.face.x - s.x,
    dz = s.face.z - s.z,
    L = Math.hypot(dx, dz) || 1;
  return { x: dx / L, z: dz / L };
}
/** 판을 읽는 자리(판 앞 d m) */
export function signFront(s: Sign, d = 1.8) {
  const n = signNormal(s);
  return { x: s.x + n.x * d, z: s.z + n.z * d };
}
/** 들머리 안내판(처음 선 자리에서 보이는 판) */
export const PYLON = { x: SIGNS[0].x, z: SIGNS[0].z, ...SIGN };
export const TREES = [
  { x: 9.6, z: -16.5, size: 1, bench: true, seed: 3 },
  { x: -10.6, z: -5.2, size: 0.72, bench: false, seed: 11 },
  { x: -15.7, z: -19.0, size: 0.62, bench: false, seed: 19 },
  { x: 15.2, z: -5, size: 0.55, bench: false, seed: 23 },
  { x: -5.6, z: 28.6, size: 0.48, bench: false, seed: 31 },
  { x: 5.2, z: 23.5, size: 0.42, bench: false, seed: 37 },
];
// ── 거리의 물건(실제 거리에 있을 자리) ──────────────────────────
/** 가로등: arm은 등이 뻗은 방향(x), banner는 깃발 무늬 번호, shadow는 그림자를 드리우는 등(높음에서만) */
export const LAMPS: { x: number; z: number; arm: number; banner?: number; shadow?: boolean }[] = [
  { x: -3.95, z: 24.2, arm: 1, banner: 0, shadow: true },
  { x: 3.3, z: 19.6, arm: -1, banner: 1 },
  { x: -3.95, z: 11, arm: 1, banner: 2 },
  { x: -12.75, z: -8.5, arm: 1, shadow: true },
  { x: 12.75, z: -17.6, arm: -1, shadow: true },
  { x: -12.75, z: -21.5, arm: 1 },
  { x: 12.75, z: -4.6, arm: -1 },
];
// 들머리에서 피아노홀을 알리던 남색 가로등 깃발. 뒷면에서도 같은 그림이 보인다.
export const HALL_BANNER = 1;
/** Shorts 포스터는 광장 남서쪽 갤러리 옆벽과 극장 왼쪽 포스터 위의 빈 벽에만 건다. */
export const SHORTS_POSTERS = [
  { id: 'plaza', x: -8.15, y: 1.90, z: 2, nx: 0, nz: -1 },
  { id: 'cinema', x: 5.4, y: 4.29, z: 3.35, nx: -1, nz: 0 },
] as const;

/** 광장 남쪽 벤치(조각과 88번가 피아노홀을 바라본다)와 그 옆 휴지통 */
export const BENCHES = [
  { x: -7, z: -2.4, bin: -8.6 },
  { x: 7, z: -2.4, bin: 8.6 },
];
/** 갤러리 쪽 길가 자전거 거치대 */
export const BIKES = { x: -3.72, z: 15.3 };
/** 52번가 카드룸 길 북쪽 화단 앞 입간판(판 잃은 사람 옆, 정면·광장 시선을 비운다) */
export const AFRAME = { x: 16.65, z: -13.55 };
/** 12번가 재즈바 앞마당 남쪽 어귀의 입간판(오늘의 연주 순서). 가로등 옆, 정면을 보는 자리의 시선 밖 */
export const BAR_AFRAME = { x: -13.95, z: -8.15 };
/** 언덕 길 들머리(88번가 피아노홀 서쪽 모퉁이와 언덕 비탈 어귀)의 출입금지 바리케이드. 남쪽으로 비켜 들어갈 틈을 남기고 구석 첫 볼라드 시야를 비운다 */
export const HILL_BARRICADE = { x: -14.7, z: -24.4, face: { x: 0.56, z: 0.83 } };
/** 12번가 재즈바 칠판 앞면 쪽에 서 있는지(앞면 법선 (0.94, 0.34)) */
export const inFrontOfBarBoard = (x: number, z: number) => (x - BAR_AFRAME.x) * 0.94 + (z - BAR_AFRAME.z) * 0.34 > 0;
/** 12번가 재즈바 칠판을 가까이서 읽는 자리 */
export const BAR_BOARD_POSE = {
  x: BAR_AFRAME.x + 1.7,
  z: BAR_AFRAME.z + 0.61,
  yaw: yawToward(-1.7, -0.61),
  pitch: -0.44,
};
/** 거리 오락기에서 하는 게임. 주소는 /games/{id} */
export type ArcadeGame = 'stepchase' | 'jongno-gugu';
export const ARCADE_TITLES: Record<ArcadeGame, string> = { stepchase: 'StepChase', 'jongno-gugu': '종로 구구주의보' };
export interface Cabinet {
  game: ArcadeGame;
  /** 앞마당에 세워 둔 건물 */
  venue: VenueId;
  x: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  /** 앞에 서는 거리(없으면 2.85)와 고개(없으면 -0.25) */
  stand?: number;
  pitch?: number;
}
const stepChase = { game: 'stepchase', width: 0.82, height: 1.84 } as const;
const gugu = { game: 'jongno-gugu', width: 0.82, height: 2.17, stand: 3.05, pitch: -0.1 } as const;
/*
 * 오락기 여섯 대: 들머리 길, 광장 남쪽, 피아노홀 앞마당에 두 게임을 한 대씩 마주 세운다.
 * 문·포스터·안내판·입간판 시선과 카드룸 이스터에그 공간을 비우고,
 * 다가오는 주된 동선(광장 (0, -4), 들머리 길 (0.3, 22))에서 화면이 보이게 방향(yaw)을 맞춘다.
 */
/** StepChase 세 대. 2D 거리 사진(public/street)에도 이 셋이 찍혀 있다. 첫 대가 기본 주소의 오락기다 */
export const CABINETS: Cabinet[] = [
  // 극장 남쪽 데크 앞 가장자리: 길 한가운데와 극장 안내판(2.8, 16.6) 시선을 비우고 들머리 길 (0.3, 22) 쪽으로 돌린다.
  { ...stepChase, x: 2.6, z: 12.5, yaw: -1.0, venue: 'cinema' },
  { ...stepChase, x: -8.5, z: -20.5, yaw: 0, venue: 'hall' },
  // 광장 동쪽 남쪽 화단 앞: 광장 안내판 왼쪽으로 시선을 비워 광장 (0, -4)과 카드룸 앞 모두에서 화면이 보인다.
  { ...stepChase, x: 12.3, z: -7.8, yaw: -1.8, venue: 'cafe' },
];
export const CABINET = CABINETS[0];
/** 〈종로 구구주의보〉 세 대. 간판과 비둘기까지 담으려고 조금 더 물러서서 본다. 첫 대가 기본 주소의 오락기다 */
export const GUGU_CABINETS: Cabinet[] = [
  // 피아노홀 오른쪽 앞마당: 광장에 들어서면 조각 오른쪽, 큰 나무 줄기 왼쪽으로 화면이 보이게 돌려 둔다(앞자리가 나무 둘레 벤치에 걸리지도 않는다).
  // 피아노홀 포스터를 읽는 자리에서는 등 뒤라 포스터를 가리지 않는다.
  { ...gugu, x: 8.5, z: -20.5, yaw: -0.45, venue: 'hall' },
  // 갤러리 남쪽 콘크리트 벽 앞 서쪽 인도: 문·포스터·자전거 거치대·볼라드·들머리 안내판 시선을 비우고 들머리 길 (0.3, 22)과 갤러리 앞을 향한다.
  { ...gugu, x: -3.4, z: 19.5, yaw: 1.92, venue: 'gallery' },
  // 광장 서쪽 남쪽 화단 안쪽: 화면은 광장을 향해 조금 북쪽으로 돌려 둔다.
  { ...gugu, x: -12.55, z: -6.2, yaw: 1.8, venue: 'bar' },
];
/** 거리의 오락기 모두 */
export const MACHINES: Cabinet[] = [...CABINETS, ...GUGU_CABINETS];
/** 오락기 화면을 마주 보고 서는 자리 */
export const cabinetPose = (c: Cabinet) => {
  const d = c.stand ?? 2.85;
  return { x: c.x + Math.sin(c.yaw) * d, z: c.z + Math.cos(c.yaw) * d, yaw: c.yaw, pitch: c.pitch ?? -0.25 };
};
export const CABINET_POSES: Partial<Record<VenueId, ReturnType<typeof cabinetPose>>> = Object.fromEntries(CABINETS.map((c) => [c.venue, cabinetPose(c)]));
export const CABINET_POSE = cabinetPose(CABINET);
export const arcadePath = (game: ArcadeGame, play = false) => `/games/${game}${play ? '/play' : ''}`;
export const ARCADE_PATHS = (Object.keys(ARCADE_TITLES) as ArcadeGame[]).flatMap((game) => [arcadePath(game), arcadePath(game, true)]);
export const CABINET_PATH = arcadePath('stepchase');
export const CABINET_PLAY_PATH = arcadePath('stepchase', true);
/** 주소가 가리키는 오락기. 같은 게임이 여러 대면 ?at=건물로 고르고, 없거나 모르는 값이면 첫 대 */
export function readCabinet(path: string, search = ''): Cabinet | null {
  const clean = path.replace(/\/$/, '');
  const same = MACHINES.filter((c) => clean === arcadePath(c.game) || clean === arcadePath(c.game, true));
  const at = new URLSearchParams(search).get('at');
  return same.find((c) => c.venue === at) ?? same[0] ?? null;
}
// 광장 서편 조각과 벤치 사이. 들머리 길 오른편은 가챠 앞과 뒤에 지날 틈을 남긴다.
export const CLOCK_TOWER = { x: -6.15, z: -9.1, r: 1.47 };
export const GACHA = { x: 1.59, z: 21.7, yaw: -0.38, r: 1.02 };
export const GACHA_POSE = {
  x: GACHA.x + 4.1 * Math.sin(GACHA.yaw), z: GACHA.z + 4.1 * Math.cos(GACHA.yaw),
  yaw: GACHA.yaw, pitch: -0.074,
};
export const OBSTACLES: Circle[] = [
  CLOCK_TOWER, GACHA,
  { x: SCULPTURE.x, z: SCULPTURE.z, r: SCULPTURE.plinth + 0.35 },
  { x: TREES[0].x, z: TREES[0].z, r: 2.55 },
  { x: TREES[1].x, z: TREES[1].z, r: 1.25 },
  ...SIGNS.map((s) => ({ x: s.x, z: s.z, r: 0.95 })),
  ...LAMPS.map((l) => ({ x: l.x, z: l.z, r: 0.35 })),
  ...BENCHES.flatMap((b) => [
    { x: b.x - 0.55, z: b.z, r: 0.55 },
    { x: b.x + 0.55, z: b.z, r: 0.55 },
    { x: b.bin, z: b.z, r: 0.35 },
  ]),
  { x: BIKES.x, z: BIKES.z, r: 0.95 },
  { x: AFRAME.x, z: AFRAME.z, r: 0.45 },
  { x: BAR_AFRAME.x, z: BAR_AFRAME.z, r: 0.45 },
  { x: HILL_BARRICADE.x, z: HILL_BARRICADE.z, r: 0.58 },
  ...MACHINES.map((c) => ({ x: c.x, z: c.z, r: 0.8 })),
  ...HALL_STANDS.map((s) => ({ x: s.x, z: s.z, r: 0.55 })),
  ...BAR_STANDS.map((s) => ({ x: s.x, z: s.z, r: 0.55 })),
];
export const START = { x: 0.3, z: 29, yaw: 0, pitch: 0.02 };

const inRect = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 + m && x <= r.x1 - m && z >= r.z0 + m && z <= r.z1 - m;
export const walkable = (x: number, z: number) => WALK.some((r) => inRect(r, x, z)) && OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r);

// ── 포스터 앞의 시선을 가리는 것 ─────────────────────────────
/**
 * 건물 앞에 세운 판(district.ts·props.ts의 치수). board: 입간판 판 한 장(쇠 틀까지), post: 칠판 입간판(두 판이 A자로
 * 벌어져 서 있어 둥근 기둥으로 본다. 12번가 재즈바 것은 1.65배로 크다)
 */
type Occluder =
  | { kind: 'board'; x: number; z: number; nx: number; nz: number; half: number; y0: number; y1: number }
  | { kind: 'post'; x: number; z: number; r: number; y1: number };
const STAND_H = STAND.h + STAND.head + STAND.foot;
export const OCCLUDERS: Occluder[] = [
  { kind: 'post', x: CLOCK_TOWER.x, z: CLOCK_TOWER.z, r: 0.78, y1: 9.45 },
  { kind: 'post', x: GACHA.x, z: GACHA.z, r: 0.71, y1: 2.73 },
  ...[...HALL_STANDS, ...BAR_STANDS].map((s) => {
    const L = Math.hypot(s.face.x, s.face.z);
    return { kind: 'board' as const, x: s.x, z: s.z, nx: s.face.x / L, nz: s.face.z / L, half: (STAND.w + 0.07) / 2, y0: STAND.bottom - 0.035, y1: STAND.bottom + STAND_H + 0.035 };
  }),
  { kind: 'post', x: AFRAME.x, z: AFRAME.z, r: 0.34, y1: 0.95 },
  { kind: 'post', x: BAR_AFRAME.x, z: BAR_AFRAME.z, r: 0.53, y1: 1.57 },
];
/** 눈(x, EYE, z)에서 점 p로 가는 시선을 판이 가리는지 */
export function sightBlocked(x: number, z: number, p: { x: number; y: number; z: number }) {
  const dx = p.x - x,
    dy = p.y - EYE,
    dz = p.z - z;
  return OCCLUDERS.some((o) => {
    if (o.kind === 'board') {
      const de = (x - o.x) * o.nx + (z - o.z) * o.nz,
        dp = (p.x - o.x) * o.nx + (p.z - o.z) * o.nz;
      if (de * dp >= 0) return false;
      const t = de / (de - dp);
      const side = (x + dx * t - o.x) * -o.nz + (z + dz * t - o.z) * o.nx;
      const y = EYE + dy * t;
      return Math.abs(side) <= o.half && y >= o.y0 && y <= o.y1;
    }
    // 기둥: 시선이 기둥에 가장 가까이 지나는 곳의 높이가 기둥보다 낮으면 가린다
    const t = ((o.x - x) * dx + (o.z - z) * dz) / (dx * dx + dz * dz);
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(x + dx * t - o.x, z + dz * t - o.z) < o.r && EYE + dy * t < o.y1;
  });
}
/** 건물 정면의 포스터 자리 s(포스터와 그 아래 명판)를 (x, z)에서 볼 때 가려진 몫(0…1) */
export function slotBlocked(v: Venue, s: Slot, x: number, z: number) {
  let n = 0,
    hit = 0;
  for (const [cy, w, h] of [
    [s.y, s.w, s.h],
    [s.ly ?? v.label.y, v.label.w, v.label.h],
  ])
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++) {
        const c = onFacade(v, s.u + (i / 4 - 0.5) * w, 0.03);
        n++;
        if (sightBlocked(x, z, { x: c.x, y: cy + (j / 4 - 0.5) * h, z: c.z })) hit++;
      }
  return hit / n;
}

/** 건물 앞에 서는 자리와 고개(main.ts의 카메라 받침). lift: 렌즈 시프트(화면 가운데에 올 높이의 올려본각 tan) */
export interface FrontPose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  lift?: number;
}
/** 정면 전체를 보는 자리 */
export function overviewPose(v: Venue): FrontPose {
  const p = onFacade(v, 0, v.stand);
  return { x: p.x, z: p.z, yaw: facingYaw(v), pitch: 0, lift: ((v.id === 'hall' ? 4.4 : 3.2) - EYE) / v.stand };
}
/** 포스터 자리 s(포스터와 명판)를 읽는 자리. fov는 카메라의 세로 시야각(도), aspect는 화면비 */
export function inspectPose(v: Venue, s: Slot, fov: number, aspect: number): FrontPose {
  const tv = Math.tan((fov * Math.PI) / 360),
    th = tv * aspect;
  const top = s.y + s.h / 2 + 0.2,
    bottom = (s.ly ?? v.label.y) - v.label.h / 2 - 0.15;
  const mid = (top + bottom) / 2;
  const need = Math.max((top - bottom) / 2 / tv, (Math.max(s.w, v.label.w) / 2 + 0.35) / th);
  // 높이 걸린 포스터(88번가 피아노홀 윗줄)는 시선을 35°보다 더 올려 잡지 않게 조금 물러서서 본다
  let d = Math.min(v.stand - 1, Math.max(2.6, need * 1.3 + 0.3, (mid - EYE) / Math.tan(0.62)));
  let p = onFacade(v, s.u, d);
  while (!walkable(p.x, p.z) && d < v.stand + 2) p = onFacade(v, s.u, (d += 0.2));
  if (!slotBlocked(v, s, p.x, p.z)) return { x: p.x, z: p.z, yaw: facingYaw(v), pitch: 0, lift: (mid - EYE) / d };
  // 앞에 세운 입간판이 포스터·명판을 가리면(12번가 재즈바 바깥 포스터) 가까운 옆으로 비켜 서서 포스터 쪽으로 고개를 조금 돌린다.
  // 같은 거리면 문 쪽(정면 가운데)부터
  const c = onFacade(v, s.u, 0);
  const door = s.u > 0 ? -1 : 1;
  for (let k = 1; k <= 16; k++)
    for (const side of [door, -door]) {
      const q = onFacade(v, s.u + side * k * 0.15, d);
      if (!walkable(q.x, q.z) || slotBlocked(v, s, q.x, q.z)) continue;
      const dist = Math.hypot(c.x - q.x, c.z - q.z);
      return { x: q.x, z: q.z, yaw: yawToward(c.x - q.x, c.z - q.z), pitch: 0, lift: (mid - EYE) / dist };
    }
  return { x: p.x, z: p.z, yaw: facingYaw(v), pitch: 0, lift: (mid - EYE) / d };
}

/** (x,z)에서 (nx,nz)로 가려 할 때 갈 수 있는 곳까지: 축을 나눠 미끄러지고, 둥근 장애물에서는 밀려난다 */
export function slide(x: number, z: number, nx: number, nz: number) {
  let px = x,
    pz = z;
  if (walkable(nx, pz)) px = nx;
  if (walkable(px, nz)) pz = nz;
  for (const o of OBSTACLES) {
    const dx = px - o.x,
      dz = pz - o.z,
      d = Math.hypot(dx, dz);
    if (d < o.r && d > 1e-4) {
      const k = o.r / d;
      const ox = o.x + dx * k,
        oz = o.z + dz * k;
      if (WALK.some((r) => inRect(r, ox, oz))) {
        px = ox;
        pz = oz;
      }
    }
  }
  return { x: px, z: pz };
}

/** (x,z)에서 (tx,tz)를 향해 곧게 걸을 때 막히기 직전까지의 자리. 벽 너머를 누르면 벽 앞에서 멈춘다 */
export function reach(x: number, z: number, tx: number, tz: number, step = 0.1) {
  const L = Math.hypot(tx - x, tz - z);
  const n = Math.ceil(L / step);
  let last = { x, z };
  for (let i = 1; i <= n; i++) {
    const t = Math.min(1, (i * step) / L);
    const px = x + (tx - x) * t,
      pz = z + (tz - z) * t;
    if (!walkable(px, pz)) {
      // 벽에 코를 박지 않게 조금 물러선다
      const back = Math.max(0, ((i - 1) * step - 0.3) / L);
      return { x: x + (tx - x) * back, z: z + (tz - z) * back };
    }
    last = { x: px, z: pz };
  }
  return last;
}

/** 선분이 둥근 장애물을 지나는가(나의 길) */
function blocked(ax: number, az: number, bx: number, bz: number) {
  for (const o of OBSTACLES) {
    const vx = bx - ax,
      vz = bz - az;
    const L = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((o.x - ax) * vx + (o.z - az) * vz) / L));
    if (Math.hypot(ax + vx * t - o.x, az + vz * t - o.z) < o.r + 0.2) return true;
  }
  // 길과 광장 사이, 극장 데크 같은 바깥을 가로지르지 않는지 몇 군데 찍어 본다
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const x = ax + (bx - ax) * t,
      z = az + (bz - az) * t;
    if (!WALK.some((r) => inRect(r, x, z))) return true;
  }
  return false;
}
/** 선분 a + t·v(t 0~1)가 사각형 r 안에 드는 t 구간(리앙-바스키 자르기). 안 들면 null */
function spanIn(r: Rect, ax: number, az: number, vx: number, vz: number): [number, number] | null {
  let t0 = 0,
    t1 = 1;
  for (const [p, q] of [
    [-vx, ax - r.x0],
    [vx, r.x1 - ax],
    [-vz, az - r.z0],
    [vz, r.z1 - az],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}
/**
 * 걷는 사람의 선분이 막혔는가.
 * 걸을 수 있는 곳(WALK)은 선분이 사각형마다 드는 구간을 합쳐 처음부터 끝까지 덮이는지 잰다(몇 군데 찍어 보면 모퉁이를 깎는 짧은 토막을 놓친다).
 * 장애물에서는 0.2m 더 떨어져 지난다. 다만 끝점이 이미 그 여유 안에 서 있으면(장애물에 밀려나 선 자리) 거기보다 더 다가가지만 않으면 된다.
 * 도착점은 장애물 밖일 때만 그렇다(장애물 안으로 가는 길은 없다). 출발점은 장애물 안이어도 빠져나오는 쪽으로는 갈 수 있다
 */
function blockedOnFoot(ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax,
    vz = bz - az;
  const L2 = vx * vx + vz * vz || 1;
  for (const o of OBSTACLES) {
    const t = Math.max(0, Math.min(1, ((o.x - ax) * vx + (o.z - az) * vz) / L2));
    const da = Math.hypot(ax - o.x, az - o.z),
      db = Math.hypot(bx - o.x, bz - o.z);
    const clear = Math.min(o.r + 0.2, da - 1e-6, db >= o.r ? db - 1e-6 : Infinity);
    if (Math.hypot(ax + vx * t - o.x, az + vz * t - o.z) < clear) return true;
  }
  const spans = WALK.map((r) => spanIn(r, ax, az, vx, vz))
    .filter((s): s is [number, number] => s !== null)
    .sort((p, q) => p[0] - q[0]);
  let covered = 0;
  for (const [t0, t1] of spans) {
    if (t0 > covered + 1e-9) break;
    covered = Math.max(covered, t1);
  }
  return covered < 1 - 1e-9;
}
const WAYPOINTS = [
  { x: 0, z: 2 },
  { x: -0.4, z: 14 },
  // 들머리 오른쪽 가로등과 뽑기 기계 사이의 좁은 길도 이어진다.
  { x: 3.08, z: GACHA.z + 1.35 },
  { x: 3.08, z: GACHA.z - 1.35 },
  { x: 1.15, z: GACHA.z - 2.1 },
  { x: -8.65, z: -5.25 }, // 광장 서쪽 나무의 열린 쪽
  { x: -6.8, z: -11 },
  { x: 6.8, z: -11 },
  { x: 0, z: -4.5 },
  { x: 0, z: -18.5 },
  { x: 2.4, z: 7 },
  { x: 11.5, z: -12 },
  { x: -11.5, z: -12 },
  { x: 7.4, z: -22.4 }, // 피아노홀 오른쪽 포스터 벽 앞: 오락기 뒤로 드나드는 길
];
/** a에서 b까지 갈 나(카메라)의 길(꺾는 점 목록, b 포함). 곧게 못 가면 가까운 경유지를 한두 개 고르고, 여의치 않으면 보행자 길 찾기를 쓴다 */
export function route(ax: number, az: number, bx: number, bz: number) {
  if (!blocked(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  const d = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
  const a = { x: ax, z: az },
    b = { x: bx, z: bz };
  let best: { x: number; z: number }[] | null = null,
    len = Infinity;
  for (const w of WAYPOINTS) {
    if (blocked(ax, az, w.x, w.z) || blocked(w.x, w.z, bx, bz)) continue;
    const l = d(a, w) + d(w, b);
    if (l < len) [best, len] = [[w, b], l];
  }
  if (best) return best;
  for (const w of WAYPOINTS)
    for (const w2 of WAYPOINTS) {
      if (w === w2 || blocked(ax, az, w.x, w.z) || blocked(w.x, w.z, w2.x, w2.z) || blocked(w2.x, w2.z, bx, bz)) continue;
      const l = d(a, w) + d(w, w2) + d(w2, b);
      if (l < len) [best, len] = [[w, w2, b], l];
    }
  return best ?? findRoute(ax, az, bx, bz) ?? [b];
}
/** 거쳐 갈 점끼리 걸어서 곧게 갈 수 있는가(한 번만 잰다) */
let links: boolean[][] | null = null;
/**
 * a에서 b까지 걷는 사람의 길(꺾는 점 목록, b 포함). 곧게 못 가면 거쳐 갈 점을 이어 가장 짧은 길을 찾는다(몇 개를 거치든).
 * 이을 수 없으면 null을 돌려 걷는 사람이 다른 곳을 고르게 한다. route처럼 곧은 선으로 대신하면 처음 놓을 때 그 선 위(건물 안)에 놓여
 * 벽에 막히지 않고 건물 안을 걷는다(움직임은 걸을 수 있는 곳에 선 동안만 막힌다)
 */
export function findRoute(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] | null {
  if (!walkable(bx, bz)) return null;
  if (!blockedOnFoot(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  const nw = WAYPOINTS.length;
  links ??= WAYPOINTS.map((p, i) => WAYPOINTS.map((q, j) => i !== j && !blockedOnFoot(p.x, p.z, q.x, q.z)));
  // 장애물에 붙어 선(0.2m 여유 안) 끝점: 그 둘레를 돌아 나갈 점을 더 둔다(0.3m 밖에 12개, 이웃한 둘 사이는 여유 밖으로 이어진다).
  // 없으면 안내판에 밀려 붙은 사람은 거기서 더 다가가지 않고는 어디로도 못 가 제자리에 선다
  const W = [...WAYPOINTS];
  for (const o of OBSTACLES) {
    if (Math.hypot(ax - o.x, az - o.z) >= o.r + 0.2 && Math.hypot(bx - o.x, bz - o.z) >= o.r + 0.2) continue;
    for (let k = 0; k < 12; k++) {
      const q = { x: o.x + Math.cos((k * Math.PI) / 6) * (o.r + 0.3), z: o.z + Math.sin((k * Math.PI) / 6) * (o.r + 0.3) };
      if (walkable(q.x, q.z)) W.push(q);
    }
  }
  const n = W.length;
  const linked = (i: number, j: number) => (i < nw && j < nw ? links![i][j] : !blockedOnFoot(W[i].x, W[i].z, W[j].x, W[j].z));
  const d = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
  const a = { x: ax, z: az },
    b = { x: bx, z: bz };
  // 다익스트라: a에서 각 거칠 점까지 가장 짧은 거리. 거기서 b로 곧게 갈 수 있으면 b까지
  const dist = W.map((w) => (blockedOnFoot(ax, az, w.x, w.z) ? Infinity : d(a, w)));
  const prev = W.map(() => -1);
  const done = W.map(() => false);
  let best = Infinity,
    last = -1;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!done[k] && dist[k] < Infinity && (i < 0 || dist[k] < dist[i])) i = k;
    if (i < 0 || dist[i] >= best) break;
    done[i] = true;
    const end = dist[i] + d(W[i], b);
    if (end < best && !blockedOnFoot(W[i].x, W[i].z, bx, bz)) [best, last] = [end, i];
    for (let j = 0; j < n; j++) {
      if (done[j]) continue;
      const via = dist[i] + d(W[i], W[j]);
      if (via < dist[j] && linked(i, j)) [dist[j], prev[j]] = [via, i];
    }
  }
  if (last < 0) return null;
  const out = [b];
  for (let i = last; i >= 0; i = prev[i]) out.unshift({ x: W[i].x, z: W[i].z });
  return out;
}

// ── 시드 고정 난수 ───────────────────────────────────────────
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
