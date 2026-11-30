// 거리의 배치. 단위는 미터. x는 오른쪽, y는 위, 거리는 -z 방향으로 뻗는다.
// 입구 광장(z 0~16)에 표지판이 서고, 왼편에 공연장(오늘의 무대), 오른편에 극장(오늘의 장면)이 있다.
// 배경 건물은 간판 없는 덩어리로만 둔다(#10: 실제 작품이 있는 건물만 간판을 단다).

export type VenueId = 'hall' | 'cinema';

export interface Venue {
  id: VenueId;
  name: string; // 건물 이름(간판)
  kind: string; // 갈래
  sign: string; // 표지판 팔에 적는 말
  side: -1 | 1; // 거리 왼편(-1) 또는 오른편(1)
  z: number; // 입구 중심
  width: number; // 정면 너비(z 방향)
  height: number;
  /** 건물 앞에서 바라볼 때: 거리 가운데에서 맞은편으로 물러서는 최소 거리 */
  look: { across: number };
  /** 정면에서 화면에 담아야 할 높이 범위(바닥 ~ 간판 꼭대기) */
  band: [number, number];
  /** 포스터 위치(입구 중심에서 z 방향으로 떨어진 거리, 높이) */
  posters: { dz: number; y: number; w: number; h: number }[];
}

export const STREET = {
  /** 길(차도) 반폭, 보도 바깥선(건물 정면) */
  road: 4,
  facade: 8,
  eye: 1.65,
  /** 걸을 수 있는 범위 */
  start: 12,
  end: -86,
  /** 건물이 이어지는 끝. 그 너머는 그림 속 먼 도시 */
  far: -170,
};

export const VENUES: Venue[] = [
  {
    id: 'hall',
    name: '오늘의 무대',
    kind: '공연',
    sign: '공연장',
    side: -1,
    z: -34,
    width: 22,
    height: 12.5,
    look: { across: 3.8 },
    band: [0.4, 9.7],
    // 기둥 사이 바깥 칸에 한 장씩, 더 늘면 기둥 바깥쪽으로, 그다음은 정문 위(문 꼭대기와 엔태블러처 사이)
    posters: [
      { dz: 6.4, y: 2.75, w: 1.55, h: 2.15 },
      { dz: -6.4, y: 2.75, w: 1.55, h: 2.15 },
      { dz: 9.7, y: 2.75, w: 1.55, h: 2.15 },
      { dz: -9.7, y: 2.75, w: 1.55, h: 2.15 },
      { dz: 0, y: 6.35, w: 1.55, h: 2.15 },
    ],
  },
  {
    id: 'cinema',
    name: '오늘의 장면',
    kind: '영화',
    sign: '극장',
    side: 1,
    z: -66,
    width: 15,
    height: 11,
    look: { across: 4.4 },
    band: [0.1, 7.6],
    // 문 양쪽에 한 장씩, 더 늘면 바깥쪽으로(매표소는 정면 왼쪽 끝)
    posters: [
      { dz: 4.6, y: 1.75, w: 1.3, h: 1.85 },
      { dz: -4.6, y: 1.75, w: 1.3, h: 1.85 },
      { dz: 6.3, y: 1.75, w: 1.3, h: 1.85 },
    ],
  },
];

export const venueById = (id: string | null | undefined) => VENUES.find((v) => v.id === id);

/** 작품 slug → 건물. 작품 데이터의 분류(scene = 영화)를 따른다. */
export const venueOf = (category: string): VenueId => (category === 'scene' ? 'cinema' : 'hall');

export const SIGNPOST = { x: 1.25, z: 5.5 };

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

/** 푸른 시간의 건물 색: 그늘 속이라 차고 어둡다. 가로등 가까이에서만 따뜻해진다. */
export const WALLS = ['#8a6c48', '#80483f', '#356a70', '#3c5592', '#5d4f8c', '#9a8c70', '#4b6d5d', '#7a5a7a', '#a07a4a', '#40628a', '#6b4f60'];
export const ROOFS = ['#2c2f5e', '#6a3a3a', '#2f4a5a', '#58354f', '#3e3860'];

export interface Block {
  side: -1 | 1;
  z0: number; // 정면의 시작(z가 큰 쪽)
  z1: number; // 끝
  height: number;
  depth: number;
  color: string;
  roof: 'flat' | 'gable';
  shop: boolean; // 1층에 불 켜진 진열창
  seed: number;
}

/** 공연장·극장 자리를 비워 두고 양쪽에 배경 건물을 잇는다. */
export function blocks(): Block[] {
  const r = rng(41);
  const out: Block[] = [];
  for (const side of [-1, 1] as const) {
    let z = 1.5;
    while (z > STREET.far) {
      const top = (v: Venue) => v.z + v.width / 2 + 0.6;
      const bottom = (v: Venue) => v.z - v.width / 2 - 0.6;
      // 공연장·극장 자리에 들어섰으면 건너뛴다
      const inside = VENUES.find((v) => v.side === side && z <= top(v) && z > bottom(v));
      if (inside) {
        z = bottom(inside);
        continue;
      }
      let w = 6 + r() * 6;
      // 다음 블록이 공연장·극장에 닿으면 그 앞에서 끊는다
      const ahead = VENUES.find((v) => v.side === side && top(v) < z && z - w < top(v));
      if (ahead) {
        w = z - top(ahead);
        if (w < 2.5) {
          z = top(ahead);
          continue;
        }
      }
      const far = Math.min(1, -z / 120);
      out.push({
        side,
        z0: z,
        z1: z - w,
        height: 5.8 + r() * 5.5 + far * 2.5,
        depth: 9 + r() * 3,
        color: WALLS[Math.floor(r() * WALLS.length)],
        roof: r() < 0.38 ? 'gable' : 'flat',
        shop: r() < 0.45,
        seed: Math.floor(r() * 1e6),
      });
      z -= w + 0.15 + r() * 0.25;
    }
  }
  return out;
}

/** 가로등: 보도 가장자리를 따라 13m마다. 광장에는 양옆에 하나씩. */
export function lamps() {
  const out: { x: number; z: number }[] = [
    { x: -9.5, z: 9 },
    { x: 9.5, z: 9 },
  ];
  for (let z = 1; z > STREET.far + 10; z -= 13) {
    out.push({ x: -(STREET.road + 0.5), z });
    out.push({ x: STREET.road + 0.5, z: z - 6.5 });
  }
  // 건물 앞에 섰을 때 시야를 가리는 맞은편 가로등은 뺀다
  return out.filter((l) => !VENUES.some((v) => Math.sign(l.x) === -v.side && Math.abs(l.z - v.z) < 6));
}
