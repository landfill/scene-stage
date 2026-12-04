// 실공장 예술마을의 평면도. 단위는 미터, y는 위.
// 옛 제사공장(실공장) 터를 고친 예술마을이라는 설정이다. 이름은 옛 건물의 내력에서 왔다:
// 붉은 벽돌 3번 창고는 극장(3번창고 극장), 고치를 쪄 실을 뽑던 자리의 강판 상자는 공연장(고치홀),
// 노출 콘크리트 사무동은 갤러리(사무동 갤러리). 남쪽 입구 길에서 북쪽(-z)을 바라보며 들어선다.
// 길 왼쪽이 사무동 갤러리, 오른쪽이 3번창고 극장, 길이 끝나면 광장과 청동 조각, 광장 끝에 고치홀. 그 너머는 언덕.
// 광장 동쪽 화단 너머, 공장에 증기를 대던 붉은 벽돌 건물은 홀덤카페 STEAM & SPADES가 됐다. 작품 대신 카드 테이블이 있다.
// 안내판(표지판)이 네 건물과 거기 걸린 작품을 알려 준다. 길 들머리, 건물마다 하나, 광장에 하나.

export type VenueId = 'hall' | 'cinema' | 'gallery' | 'cafe';

/** 정면 위의 한 자리. u는 정면을 바라볼 때 오른쪽으로 잰 거리, y는 높이(가운데) */
export interface Slot {
  u: number;
  y: number;
  w: number;
  h: number;
  /** 그 아래 작품 명판의 가운데 높이(없으면 건물의 label.y) */
  ly?: number;
}

export interface Venue {
  id: VenueId;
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
  /** 작품 대신 들어가서 하는 게임(홀덤카페) */
  game?: 'holdem';
}

export const EYE = 1.62;
/**
 * 3번창고 극장 문 위 차양(글판 상자). y는 밑면 높이, d는 벽에서 내민 길이.
 * 밑면을 문 양옆 포스터 틀(윗변 3.45m)보다 높이 걸어, 포스터 앞에 다가가 올려다봐도 차양이 포스터를 가리지 않게 한다.
 */
export const MARQUEE = { y: 3.5, h: 1.0, w: 4.4, d: 1.4 };
/**
 * 고치홀 포스터 벽: 유리 로비 양옆 강판 벽에 두 줄 격자로 모은다(정면에 서면 한 화면에 든다).
 * 로비에 가까운 열부터, 열마다 아랫줄·윗줄, 왼쪽·오른쪽 번갈아 채운다. 한쪽에 네 열, 모두 열여섯 자리
 */
export const HALL_WALL = {
  /** 열의 가운데(정면 가운데에서 잰 거리, 양쪽 같은 자리) */
  cols: [5.45, 6.9, 8.35, 9.8],
  gap: 1.45,
  /** 줄: 포스터 가운데 높이와 그 아래 명판 가운데 높이 */
  rows: [
    { y: 2.37, ly: 1.12 },
    { y: 5.02, ly: 3.77 },
  ],
  w: 1.06,
  h: 1.5,
  label: { w: 1.06, h: 0.7 },
};

export const VENUES: Venue[] = [
  {
    id: 'hall',
    name: '고치홀',
    en: 'COCOON HALL',
    kind: '공연',
    sign: '공연장',
    x: 0,
    z: -26,
    nx: 0,
    nz: 1,
    width: 28,
    height: 11,
    door: { u: 0, y: 1.45, w: 2.8, h: 2.9 },
    posters: HALL_WALL.cols.flatMap((c) =>
      HALL_WALL.rows.flatMap((r) => [-c, c].map((u) => ({ u, y: r.y, ly: r.ly, w: HALL_WALL.w, h: HALL_WALL.h }))),
    ),
    label: { y: HALL_WALL.rows[0].ly, ...HALL_WALL.label },
    stand: 12.6,
    doorInset: 0.03,
  },
  {
    id: 'cinema',
    name: '3번창고 극장',
    en: 'WAREHOUSE No.3 CINEMA',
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
  },
  {
    // 사무동 1층 유리 진열창 안쪽(유리에서 0.4m 안)에 전시벽을 세우고 작품을 건다. 바닥은 테라스 높이(0.45m)
    id: 'gallery',
    name: '사무동 갤러리',
    en: 'MILL OFFICE GALLERY',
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
    name: '홀덤카페',
    // 옛 보일러(증기)와 카드(스페이드)
    en: 'STEAM & SPADES',
    kind: '게임',
    sign: '홀덤카페',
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
/** 공연도 영화도 아닌 작품: 사무동 갤러리에 건다(시) */
const PLACE: Record<string, VenueId> = { 'parting-stone': 'gallery' };
/** 작품 → 건물: 따로 정한 것이 아니면 분류(scene = 영화)를 따른다 */
export const venueOf = (w: { slug: string; category: string }): VenueId => PLACE[w.slug] ?? (w.category === 'scene' ? 'cinema' : 'hall');
/** 이름 뒤 조사 '(으)로' */
export function ro(word: string) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '(으)로';
  const jong = (c - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

/** 정면을 바라볼 때의 오른쪽 */
export const rightOf = (v: Venue) => ({ x: v.nz, z: -v.nx });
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
  // 광장 동쪽: 화단 사이 길로 홀덤카페 문 앞까지
  { x0: 13.4, x1: 17.7, z0: -13.8, z1: -10.2 },
];
export interface Circle {
  x: number;
  z: number;
  r: number;
}
export const SCULPTURE = { x: 0, z: -11, plinth: 2.05 };
// ── 안내판(표지판) ────────────────────────────────────────────
// 같은 판을 길 들머리, 건물마다 하나, 광장에 세운다. 판에는 마을 전체(건물·작품)와 '지금 여기', 그 자리에서 본 방향·거리, 작은 지도.
// 건물 앞에 섰을 때 포스터·명판·문을 가리지 않는 자리, 홀덤카페 진열창으로 가는 시선을 막지 않는 자리에 둔다.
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
  { id: 'entry', x: -2.75, z: 22.6, face: { x: 0.3, z: 29 }, here: '남쪽 들머리', ahead: { x: 0, z: -1 } },
  // 광장 남동쪽, 길에서 들어서는 사람을 본다(조각과 고치홀로 가는 시선 오른쪽)
  { id: 'plaza', x: 5.0, z: -4.2, face: { x: -0.5, z: 2.0 }, here: '광장' },
  // 고치홀 유리 로비 왼쪽 앞: 문과 포스터 벽 사이(정면에서 포스터를 가리지 않는다)
  { id: 'hall', x: -2.9, z: -24.5, face: { x: -1.3, z: -14 }, here: '고치홀 앞', venue: 'hall', ahead: { x: 0, z: -1 } },
  // 극장 남쪽 데크 끝, 들머리에서 오는 사람을 본다
  { id: 'cinema', x: 2.8, z: 16.6, face: { x: -1.5, z: 20.5 }, here: '3번창고 극장 앞', venue: 'cinema' },
  // 갤러리 계단 남쪽 끝(광장 쪽)
  { id: 'gallery', x: -3.7, z: 2.6, face: { x: 0.5, z: 6.5 }, here: '사무동 갤러리 앞', venue: 'gallery' },
  // 카페 길 어귀 남쪽, 큰 나무 옆(광장에서 카페 진열창으로 가는 시선 밖)
  { id: 'cafe', x: 12.2, z: -15.0, face: { x: 8, z: -11 }, here: '홀덤카페 앞', venue: 'cafe' },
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
  { x: -15.4, z: -16.5, size: 0.62, bench: false, seed: 19 },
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
/** 광장 남쪽 벤치(조각과 고치홀을 바라본다)와 그 옆 휴지통 */
export const BENCHES = [
  { x: -7, z: -2.4, bin: -8.6 },
  { x: 7, z: -2.4, bin: 8.6 },
];
/** 갤러리 쪽 길가 자전거 거치대 */
export const BIKES = { x: -3.72, z: 15.3 };
/** 홀덤카페 길 어귀의 입간판 */
export const AFRAME = { x: 14.05, z: -13.35 };
export const OBSTACLES: Circle[] = [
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
];
export const START = { x: 0.3, z: 29, yaw: 0, pitch: 0.02 };

const inRect = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 + m && x <= r.x1 - m && z >= r.z0 + m && z <= r.z1 - m;
export const walkable = (x: number, z: number) => WALK.some((r) => inRect(r, x, z)) && OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r);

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

/** 선분이 둥근 장애물을 지나는가 */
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
const WAYPOINTS = [
  { x: 0, z: 2 },
  { x: -0.4, z: 14 },
  { x: -6.8, z: -11 },
  { x: 6.8, z: -11 },
  { x: 0, z: -4.5 },
  { x: 0, z: -18.5 },
  { x: 2.4, z: 7 },
  { x: 11.5, z: -12 },
];
/** a에서 b까지 걸어갈 길(꺾는 점 목록, b 포함). 곧게 못 가면 거쳐 갈 점을 한두 개 고른다 */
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
  return best ?? [b];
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
