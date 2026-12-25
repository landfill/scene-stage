// 거리를 짓는다: 바닥, 공연장(내후성 강판), 재즈바(톱니 지붕), 극장(붉은 벽돌 창고), 갤러리(노출 콘크리트), 52번가 카드룸(벽돌 건물), 광장의 조각·벤치·화단·볼라드,
// 안내판, 뒤편 건물과 언덕 길, 언덕. 고정된 것은 재질별로 묶어 한 번에 그리고, 움직이거나 빛이 바뀌는 것
// (포스터, 명판, 문, 문 위 안내, 안내판 글자판과 강조)만 따로 둔다.
import * as THREE from 'three';
import { Batch, box, panel, quadGeo, rod, shapeWall, wall, glowQuad, type Tile } from './kit';
import { BAR, BAR_STANDS, BEDS, DECK_STOOL, BILLBOARD, HALL_STANDS, HALL_WALL, MARQUEE, STAND, VENUES, SCULPTURE, PYLON, SIGN, SIGNS, SHORTS_POSTERS, TREES, rng, signNormal, type Sign, type Slot, type Venue, type VenueId } from './layout';
import { buildProps, type PropTex } from './props';
import type { StreetLight } from './wet';

export const TILE: Record<string, Tile> = {
  brick: [0.9, 0.9],
  concrete: [2.4, 1.2],
  corten: [1.5, 3],
  pavers: [2.4, 2.4],
  stone: [1, 0.5],
  wood: [1, 1],
};
export const WARM = new THREE.Color('#ffc078');
const AMBER = new THREE.Color('#ffa85a');
const SOFT = new THREE.Color('#ffd9a8');

export type Quad = [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];

/** 건물 정면 좌표(u 오른쪽, y 위, w 바깥쪽) → 세계 */
export class Place {
  M: THREE.Matrix4;
  constructor(o: { x: number; z: number; nx: number; nz: number }) {
    const r = { x: o.nz, z: -o.nx };
    this.M = new THREE.Matrix4().makeRotationY(Math.atan2(-r.z, r.x)).setPosition(o.x, 0, o.z);
  }
  m(u: number, y: number, w: number, ry = 0, rx = 0) {
    const l = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(u, y, w);
    return l.premultiply(this.M);
  }
  p(u: number, y: number, w: number) {
    return new THREE.Vector3(u, y, w).applyMatrix4(this.M);
  }
  /** 정면 위 사각형의 네 귀퉁이(왼아래부터 시계 반대) */
  quad(u0: number, u1: number, y0: number, y1: number, w: number): Quad {
    return [this.p(u0, y0, w), this.p(u1, y0, w), this.p(u1, y1, w), this.p(u0, y1, w)];
  }
}

export interface PosterIn {
  slug: string;
  venue: VenueId;
  slot: Slot | undefined;
  cover: THREE.Texture;
  label: THREE.Texture;
  link: { u0: number; v0: number; u1: number; v1: number } | null;
}
export interface PosterOut {
  lightbox: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** 끝까지 본 작품 표식(포스터 모서리의 반쪽 입장권) 자리와 메쉬(본 작품이 생길 때 만든다) */
  markMatrix: THREE.Matrix4;
  watchedMark: THREE.Mesh | null;
  quad: Quad;
  labelQuad: Quad;
  /** 명판의 '원본 서비스 ↗' 자리(원본 링크가 없는 작품은 null) */
  linkQuad: Quad | null;
  venue: VenueId;
}
/** 벽 포스터 말고 따로 내건 것: 88번가 피아노홀 앞 입간판(stand), 극장 차양 위 큰 포스터(bill). 누르면 그 작품 */
export interface FeatureIn {
  key: string;
  slug: string;
  venue: VenueId;
  map: THREE.Texture;
}
export interface FeatureOut {
  key: string;
  slug: string;
  venue: VenueId;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  markMatrix: THREE.Matrix4;
  watchedMark: THREE.Mesh | null;
  quad: Quad;
  /** 평소 밝기 */
  base: number;
}
export interface DoorOut {
  leaves: THREE.Mesh[];
  shut: THREE.Vector3[];
  slide: THREE.Vector3; // 오른쪽 문짝이 열리는 방향(세계), 왼쪽은 반대
  transom: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  quad: Quad;
  facade: Quad;
  inward: THREE.Vector3;
}
export interface DistrictOut {
  channel: Quad;
  hallBanner?: Quad;
  shorts: Quad[];
  chalkLines: Map<string, Quad>;
  posters: Map<string, PosterOut>;
  features: FeatureOut[];
  doors: Map<VenueId, DoorOut>;
  /** 안내판(SIGNS 순서)과, 지금 가리킨 줄을 밝히는 판 하나(고른 안내판 위로 옮겨 다닌다) */
  signs: SignOut[];
  signHighlight: THREE.Mesh;
  plantLights: { x: number; y: number; z: number; k: number }[];
  lamps: THREE.Light[];
  highlights: StreetLight[];
  /** 그림자를 드리우는 가로등(높음에서만) */
  shadowLights: THREE.SpotLight[];
}

/** 빛나는 글자판: 붙은 면과 앞뒤를 다투지 않도록 깊이를 조금 당긴다 */
function signMat(map: THREE.Texture, k = 1) {
  return new THREE.MeshBasicMaterial({ map, toneMapped: true, color: new THREE.Color(k, k, k), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
}
/** 바닥 위 둥근 빛 */
function pool(b: Batch, x: number, z: number, r: number, k: number, color = WARM) {
  b.put('pool', glowQuad(r * 2, r * 2, color, k, true), new THREE.Matrix4().setPosition(x, 0.02, z));
}
/** 벽을 올려 비춘 빛(정면 좌표) */
function upwash(b: Batch, P: Place, u: number, w: number, h: number, k: number, y0 = 0, color = WARM) {
  b.put('wash', glowQuad(w, h, color, k, false), P.m(u, y0 + h / 2, 0.035));
}
function downwash(b: Batch, P: Place, u: number, y1: number, w: number, h: number, k: number, color = WARM) {
  b.put('down', glowQuad(w, h, color, k, false), P.m(u, y1 - h / 2, 0.036));
}

// ── 바닥 ─────────────────────────────────────────────────────
function ground(b: Batch) {
  // 길·광장·건물 아래까지 한 장의 돌 포장
  const g = new THREE.PlaneGeometry(78, 96);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 78) / TILE.pavers[0], (uv.getY(i) * 96) / TILE.pavers[1]);
  b.put('pavers', g, new THREE.Matrix4().setPosition(0, 0, -6));
  // 조각을 둘러싼 동심원 포장
  const ring = new THREE.CircleGeometry(5.2, 64);
  ring.rotateX(-Math.PI / 2);
  b.put('ring', ring, new THREE.Matrix4().setPosition(SCULPTURE.x, 0.004, SCULPTURE.z));
}

// ── 공연장: 내후성 강판 상자, 가운데 유리 로비 ─────────────────
function hall(b: Batch, v: Venue, scene: THREE.Scene, lamps: THREE.Light[]) {
  const P = new Place(v);
  const D = 18,
    H = v.height,
    gw = 4.4, // 유리 반폭
    gh = 7.2;
  b.put('corten', box(14 - gw, H, D, TILE.corten), P.m(-(gw + 14) / 2, H / 2, -D / 2));
  b.put('corten', box(14 - gw, H, D, TILE.corten), P.m((gw + 14) / 2, H / 2, -D / 2));
  b.put('corten', box(gw * 2, H - gh, D, TILE.corten), P.m(0, gh + (H - gh) / 2, -D / 2));
  b.put('corten', box(gw * 2, gh, D - 10, TILE.corten), P.m(0, gh / 2, -10 - (D - 10) / 2));
  // 지붕 테두리
  b.put('steel', box(28.2, 0.18, 0.3), P.m(0, H + 0.09, 0.05));
  // 건반을 닮은 청동 차양과 두 겹의 처마. 포스터 두 줄과 양 끝의 현수막 자리를 비운다.
  for (const side of [-1, 1]) {
    for (const u of [4.52, 10.67, 11.10, 13.62]) {
      b.put('bronze', box(0.13, H - 0.25, 0.24), P.m(side * u, H * 0.5, 0.12));
      b.put('inlay', box(0.038, H - 0.42, 0.012), P.m(side * u, H * 0.5, 0.248));
    }
    b.put('steel', box(6.05, 0.20, 0.54), P.m(side * 7.57, 6.24, 0.22));
    b.put('inlay', box(6.02, 0.065, 0.02), P.m(side * 7.57, 6.27, 0.50));
    for (let i = 0; i < 16; i++) {
      const u = side * (4.86 + i * 0.36);
      const h = 0.68 + 3.48 * Math.pow(i / 15, 1.6);
      b.put('bronze', box(0.17, h, 0.33), P.m(u, 6.35 + h / 2, 0.15));
      b.put('inlay', box(0.035, h, 0.018), P.m(u + side * 0.051, 6.35 + h / 2, 0.32));
      if (i % 4 === 1) b.put('lamp', box(0.11, 0.044, 0.06), P.m(u, 6.35 + h, 0.30));
    }
    upwash(b, P, side * 7.5, 7.2, 4.2, 0.30, 6.16, AMBER);
    b.put('down', glowQuad(6.7, 5.8, AMBER, 0.15, false), P.m(side * 7.52, 3.28, 0.03));
    // 간판 양옆 가는 가로줄
    for (let i = 0; i < 3; i++)
      b.put('inlay', box(1.28 - i * 0.24, 0.032, 0.02), P.m(side * (5.45 - i * 0.12), 9.18 - i * 0.16, 0.09));
  }
  b.put('bronze', box(28.50, 0.19, 0.54), P.m(0, H - 0.25, 0.19));
  b.put('inlay', box(28.40, 0.07, 0.022), P.m(0, H - 0.18, 0.47));
  b.put('steel', box(14.40, 0.34, 0.43), P.m(0, H + 0.23, 0.06));
  b.put('inlay', box(14.24, 0.043, 0.02), P.m(0, H + 0.31, 0.29));
  // 로비 안
  b.put('lobbyBack', panel(gw * 2, gh), P.m(0, gh / 2, -9.98));
  b.put('lobbySide', panel(10, gh), P.m(-gw + 0.01, gh / 2, -5, Math.PI / 2));
  b.put('lobbySide', panel(10, gh), P.m(gw - 0.01, gh / 2, -5, -Math.PI / 2));
  b.put('lobbyFloor', panel(gw * 2, 10), P.m(0, 0.012, -5, 0, -Math.PI / 2));
  b.put('ceiling', panel(gw * 2, 10), P.m(0, gh - 0.01, -5, 0, Math.PI / 2));
  // 중층 발코니와 유리 난간, 아래 띠 조명
  b.put('concrete', box(gw * 2, 0.28, 4.4, TILE.concrete), P.m(0, 3.6, -7.8));
  b.put('glass', box(gw * 2, 1.0, 0.03), P.m(0, 4.25, -5.6));
  b.put('lamp', box(gw * 2, 0.04, 0.04), P.m(0, 3.45, -5.58));
  for (let k = -3; k <= 3; k++) b.put('lamp', new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12), P.m(k * 1.2, gh - 0.02, -3));
  // 로비에 매단 유리관 조명. 줄마다 길이를 달리해서 문과 간판 사이에 리듬을 준다.
  for (let i = -8; i <= 8; i++) {
    const u = i * 0.41, length = 0.64 + 1.85 * Math.pow(Math.cos(i * 0.34), 2);
    const w = -1.42 - Math.abs(i) * 0.14;
    b.put('bronze', box(0.082, length, 0.065), P.m(u, gh - length / 2, w));
    b.put('lamp', box(0.056, length * 0.64, 0.055), P.m(u, gh - length * 0.67, w + 0.05));
  }
  // 정면에서 윗줄 첫 포스터의 안쪽 모서리까지 보이도록 차양 양끝을 로비 너비 안에 둔다.
  b.put('steel', box(8.45, 0.25, 1.66), P.m(0, 3.98, 0.76));
  b.put('bronze', box(8.52, 0.11, 1.67), P.m(0, 4.13, 0.76));
  b.put('lamp', box(8.42, 0.044, 0.044), P.m(0, 3.88, 1.60));
  for (let i = -6; i <= 6; i++)
    b.put('lampHot', new THREE.CylinderGeometry(0.069, 0.069, 0.028, 8), P.m(i * 0.66, 3.85, 1.12));
  const lobby = new THREE.PointLight('#ffc48a', 60, 16, 2);
  lobby.position.copy(P.p(0, 4.8, -3.5));
  scene.add(lobby);
  lamps.push(lobby);
  // 유리 벽: 기둥(멀리언)과 가로대
  for (const u of [-gw, -2.9, -1.45, 1.45, 2.9, gw]) b.put('steel', box(0.09, gh, 0.14), P.m(u, gh / 2, 0.02));
  b.put('steel', box(gw * 2, 0.1, 0.14), P.m(0, 3.02, 0.02));
  b.put('steel', box(gw * 2, 0.12, 0.16), P.m(0, gh - 0.06, 0.02));
  b.put('glass', panel(gw * 2, gh - 3.07), P.m(0, 3.07 + (gh - 3.07) / 2, 0.01));
  b.put('glass', panel(gw - 1.45, 2.97), P.m(-(gw + 1.45) / 2, 1.485, 0.01));
  b.put('glass', panel(gw - 1.45, 2.97), P.m((gw + 1.45) / 2, 1.485, 0.01));
  // 이름: 뒤에서 빛나는 오려 낸 글자(장면 쪽에서 따로 붙인다) 아래 띠
  // 바닥 앞 단: 계단 한 단과 띠 조명
  b.put('concrete', box(18, 0.16, 1.2, TILE.concrete), P.m(0, 0.08, 0.6));
  b.put('lamp', box(18, 0.02, 0.02), P.m(0, 0.11, 1.21));
  b.put('pool', glowQuad(18, 1.4, AMBER, 0.32, true), P.m(0, 0.018, 1.9));
  // 강판 벽을 올려 비춘 빛(포스터 벽의 양 끝)
  const { cols, gap } = HALL_WALL;
  const gaps = [cols[0] - gap / 2 - 0.05, cols[cols.length - 1] + gap / 2 + 0.25];
  for (const u of gaps.flatMap((g) => [-g, g])) {
    upwash(b, P, u, 1.7, 7.5, 0.5);
    b.put('steel', box(0.22, 0.08, 0.14), P.m(u, 0.04, 0.12));
  }
  // 로비 빛이 앞바닥에 쏟아진다
  b.put('pool', glowQuad(10, 6, SOFT, 0.5, true), P.m(0, 0.016, 3.6));
  return P;
}

// ── 위층 방: 몸체에서 창 뒤를 파낸다 ─────────────────────────
/** 정면 뒤 몸체에서 파낸 방: u0..u1, y0..y1, 앞(몸체 앞면)에서 back(w, 음수)까지 */
interface Cut {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  back: number;
}
/** 앞면 front에서 뒤 rear까지의 몸체(상자)를 짓되, cuts 자리는 방 뒤부터만 채운다 */
function carved(b: Batch, P: Place, key: string, tile: Tile, u0: number, u1: number, y0: number, y1: number, front: number, rear: number, cuts: Cut[]) {
  const ys = [...new Set([y0, y1, ...cuts.flatMap((c) => [c.y0, c.y1])])].sort((a, c) => a - c);
  for (let i = 0; i < ys.length - 1; i++) {
    const ya = ys[i],
      yb = ys[i + 1];
    const put = (ua: number, ub: number, f: number) => {
      if (ub - ua > 1e-3 && f - rear > 1e-3) b.put(key, box(ub - ua, yb - ya, f - rear, tile), P.m((ua + ub) / 2, (ya + yb) / 2, (f + rear) / 2));
    };
    let u = u0;
    for (const c of cuts.filter((c) => c.y0 <= ya && c.y1 >= yb).sort((a, c) => a.u0 - c.u0)) {
      put(u, c.u0, front);
      put(c.u0, c.u1, c.back);
      u = c.u1;
    }
    put(u, u1, front);
  }
}
/** 파낸 방 안: 안쪽 벽 그림, 나무 바닥, 어두운 천장, 옆벽, 천장에 매단 등(창 가까이) */
function upperRoom(b: Batch, P: Place, c: Cut, front: number, key: string) {
  const w = c.u1 - c.u0,
    h = c.y1 - c.y0,
    d = front - c.back,
    uc = (c.u0 + c.u1) / 2,
    wc = (front + c.back) / 2;
  b.put(key, panel(w, h), P.m(uc, c.y0 + h / 2, c.back + 0.02));
  b.put('wood', panel(w, d, TILE.wood), P.m(uc, c.y0 + 0.01, wc, 0, -Math.PI / 2));
  b.put('ceiling', panel(w, d), P.m(uc, c.y1 - 0.01, wc, 0, Math.PI / 2));
  b.put('lobbySide', panel(d, h), P.m(c.u0 + 0.01, c.y0 + h / 2, wc, Math.PI / 2));
  b.put('lobbySide', panel(d, h), P.m(c.u1 - 0.01, c.y0 + h / 2, wc, -Math.PI / 2));
  const lw = front - Math.min(1.2, d * 0.4);
  b.put('steel', box(0.012, 0.55, 0.012), P.m(uc + w * 0.18, c.y1 - 0.275, lw));
  b.put('steel', new THREE.CylinderGeometry(0.06, 0.2, 0.16, 16, 1, true), P.m(uc + w * 0.18, c.y1 - 0.62, lw));
  b.put('lampHot', new THREE.CircleGeometry(0.19, 16).rotateX(Math.PI / 2), P.m(uc + w * 0.18, c.y1 - 0.69, lw));
  b.put('down', glowQuad(w * 0.8, h * 0.7, SOFT, 0.35, false), P.m(uc, c.y1 - h * 0.4, c.back + 0.04));
}

// ── 극장: 붉은 벽돌 창고, 철제 창, 데크와 퍼걸러 ─────────────
function cinema(b: Batch, v: Venue, scene: THREE.Scene, lamps: THREE.Light[]) {
  const P = new Place(v);
  const W = v.width,
    H = 9.6,
    D = 13.6;
  const store = [
    { x: 0.4, y: 0.45, w: 3.4, h: 2.85 },
    { x: W - 3.8, y: 0.45, w: 3.4, h: 2.85 },
  ];
  const door = { x: W / 2 - v.door.w / 2, y: 0, w: v.door.w, h: v.door.h };
  // 위층 창: 양 끝 둘(가운데 벽은 차양 위 큰 포스터 자리). 창 뒤로 방을 파낸다: 북쪽은 영사·필름 보관실, 남쪽은 사무실
  const upper = [-6.9, 6.9].map((u) => ({ x: W / 2 + u - 1.5, y: 4.5, w: 3.0, h: 3.1 }));
  const holes = [...store, door, ...upper];
  b.put('brick', wall(W, H, holes, TILE.brick, 1.0), P.m(-W / 2, 0, 0));
  const rooms: Cut[] = [-6.9, 6.9].map((u) => ({ u0: u - 1.8, u1: u + 1.8, y0: 4.3, y1: 7.95, back: -4.6 }));
  carved(b, P, 'brick', TILE.brick, -W / 2, W / 2, 0, H, -1.05, -D, rooms);
  upperRoom(b, P, rooms[0], -1.05, 'upperBooth');
  upperRoom(b, P, rooms[1], -1.05, 'upperOffice');
  b.put('concrete', box(W + 0.3, 0.22, 0.5, TILE.concrete), P.m(0, H + 0.11, -0.1));
  for (const side of [-1, 1])
    b.put('brick', box(0.18, H, 1.05, TILE.brick), P.m(side * (W / 2 - 0.09), H / 2, -0.53));
  // 창 너머 실내(1m 안쪽)
  for (const o of store) {
    const u = o.x - W / 2 + o.w / 2;
    b.put('shelves', panel(o.w, o.h), P.m(u, o.y + o.h / 2, -0.99));
    grid(b, P, u, o.y, o.w, o.h, -0.1, 4, 3);
    b.put('lamp', new THREE.SphereGeometry(0.09, 10, 8), P.m(u - o.w * 0.25, o.y + o.h - 0.45, -0.5));
    b.put('lamp', new THREE.SphereGeometry(0.09, 10, 8), P.m(u + o.w * 0.25, o.y + o.h - 0.45, -0.5));
  }
  for (const o of upper) grid(b, P, o.x - W / 2 + o.w / 2, o.y, o.w, o.h, -0.1, 4, 4);
  // 차양 위 벽: 큰 포스터 두 장의 쇠 틀과, 위에서 휘어 내려와 비추는 갓등(표지는 장면 쪽에서 붙인다)
  for (const u of BILLBOARD.u) {
    const { y, w, h } = BILLBOARD;
    b.put('steel', box(w + 0.18, h + 0.18, 0.14), P.m(u, y, 0.07));
    b.put('wash', glowQuad(w + 1.4, h + 1.4, SOFT, 0.2, false), P.m(u, y, 0.03));
    for (const du of [-w / 4, w / 4]) {
      const top = y + h / 2;
      b.put('steel', rod(P.p(u + du, top + 0.42, 0.02), P.p(u + du, top + 0.55, 0.45), 0.02, 6));
      b.put('steel', rod(P.p(u + du, top + 0.55, 0.45), P.p(u + du, top + 0.38, 0.75), 0.02, 6));
      b.put('steel', box(0.06, 0.14, 0.04), P.m(u + du, top + 0.42, 0.02));
      b.put('steel', new THREE.CylinderGeometry(0.06, 0.13, 0.14, 14, 1, true), P.m(u + du, top + 0.33, 0.78, 0, -0.5));
      b.put('lampHot', new THREE.CircleGeometry(0.12, 14).rotateX(Math.PI / 2), P.m(u + du, top + 0.27, 0.75, 0, -0.5));
    }
    downwash(b, P, u, y + h / 2 + 0.25, w + 0.4, h * 0.55, 0.35);
  }
  // 문: 안쪽 로비, 문짝은 따로
  b.put('lobbyBack', panel(door.w, door.h), P.m(0, door.h / 2, -0.99));
  b.put('lobbyFloor', panel(door.w, 1), P.m(0, 0.012, -0.5, 0, -Math.PI / 2));
  // 차양: 흰 글판(장면 쪽에서 글자를 붙인다)과 아래 다운라이트. 문 양옆 포스터보다 높이 건다(MARQUEE)
  b.put('steel', box(MARQUEE.w, MARQUEE.h, MARQUEE.d), P.m(0, MARQUEE.y + MARQUEE.h / 2, MARQUEE.d / 2));
  b.put('lamp', box(3.8, 0.03, 0.05), P.m(0, MARQUEE.y - 0.015, MARQUEE.d - 0.1));
  for (const h of [0.02, 0.19, 0.91]) {
    b.put('inlay', box(MARQUEE.w + 0.06, 0.036, 0.04), P.m(0, MARQUEE.y + h, MARQUEE.d));
    for (const side of [-1, 1])
      b.put('inlay', box(0.04, 0.036, MARQUEE.d), P.m(side * MARQUEE.w / 2, MARQUEE.y + h, MARQUEE.d / 2));
  }
  b.put('pool', glowQuad(4.2, 3.2, SOFT, 0.50, true), P.m(0, 0.018, 1.7));
  // 벽 원통등(위아래로 빛) — 위층 창 사이(가운데는 차양이 차지한다)
  for (const u of [-8.85, -4.6, 4.6, 8.85]) {
    b.put('steel', new THREE.CylinderGeometry(0.075, 0.075, 0.3, 12), P.m(u, 4.05, 0.12));
    upwash(b, P, u, 1.1, 4.4, 0.42, 4.2);
    downwash(b, P, u, 3.9, 1.1, 1.6, 0.2);
  }
  // 포스터 기둥 사이 아래에서 비추는 빛
  for (const u of [-1.55, 1.55, -3.1, 3.1, -4.6, 4.6]) upwash(b, P, u, 0.9, 2.6, 0.16);
  // 데크와 퍼걸러(진열창 앞)
  for (const s of [-1, 1]) {
    const uc = s * (W / 2 - 2.05);
    b.put('wood', box(4.1, 0.3, 1.9, TILE.wood), P.m(uc, 0.15, 0.95));
    b.put('lamp', box(4.1, 0.025, 0.025), P.m(uc, 0.27, 1.91));
    b.put('pool', glowQuad(4.1, 0.9, AMBER, 0.5, true), P.m(uc, 0.018, 2.3));
    for (const du of [-1.95, 0, 1.95]) b.put('corten', box(0.12, 3.0, 0.12, TILE.corten), P.m(uc + du, 1.8, 1.85));
    b.put('corten', box(4.2, 0.18, 0.14, TILE.corten), P.m(uc, 3.25, 1.85));
    for (let k = 0; k < 9; k++) b.put('corten', box(0.06, 0.12, 1.85), P.m(uc - 1.95 + k * 0.49, 3.3, 0.93));
    for (const du of [-1.1, 1.1]) {
      b.put('steel', new THREE.CylinderGeometry(0.32, 0.32, 0.03, 16), P.m(uc + du, 1.02, 1.0));
      b.put('steel', new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), P.m(uc + du, 0.66, 1.0));
      // 의자: 둥근 나무 판, 가운데 기둥과 발판 고리, 데크에 닿는 받침. 탁자에서 떨어뜨려 마주 앉은 두 사람의 무릎이 탁자 밑에서 겹치지 않는다
      for (const dc of [-DECK_STOOL, DECK_STOOL]) {
        b.put('wood', new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), P.m(uc + du + dc, 0.75, 1.0));
        b.put('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.43, 6), P.m(uc + du + dc, 0.515, 1.0));
        b.put('steel', new THREE.TorusGeometry(0.13, 0.01, 4, 16).rotateX(Math.PI / 2), P.m(uc + du + dc, 0.5, 1.0));
        b.put('steel', new THREE.CylinderGeometry(0.15, 0.17, 0.02, 16), P.m(uc + du + dc, 0.31, 1.0));
      }
    }
    const pend = new THREE.PointLight('#ffb870', 10, 7, 2);
    pend.position.copy(P.p(uc, 2.6, 1.0));
    scene.add(pend);
    lamps.push(pend);
  }
  const door0 = new THREE.PointLight('#ffcf98', 14, 9, 2);
  door0.position.copy(P.p(0, MARQUEE.y - 0.25, 1.6));
  scene.add(door0);
  lamps.push(door0);
  return P;
}
/** 철제 창살 */
function grid(b: Batch, P: Place, u: number, y: number, w: number, h: number, wOff: number, nu: number, ny: number) {
  b.put('glass', panel(w, h), P.m(u, y + h / 2, wOff - 0.02));
  for (let i = 0; i <= nu; i++) b.put('steel', box(0.05, h, 0.06), P.m(u - w / 2 + (w * i) / nu, y + h / 2, wOff));
  for (let j = 0; j <= ny; j++) b.put('steel', box(w, 0.05, 0.06), P.m(u, y + (h * j) / ny, wOff));
}

// ── 갤러리: 노출 콘크리트, 위층이 길 쪽으로 내민 유리 1층 ──────────
function gallery(b: Batch, scene: THREE.Scene, lamps: THREE.Light[]) {
  const P = new Place({ x: -5.3, z: 11, nx: 1, nz: 0 });
  const W = 18,
    D = 14;
  // 위층: 앞면에 세로로 긴 창 둘
  const slots = [
    { x: 3.4, y: 0.7, w: 1.1, h: 4.2 },
    { x: 10.2, y: 1.3, w: 2.6, h: 3.0 },
  ];
  b.put('concrete', wall(W, 5.7, slots, TILE.concrete, 0.9), P.m(-W / 2, 4.3, 0));
  b.put('concrete', box(W, 5.7, D - 0.9, TILE.concrete), P.m(0, 4.3 + 2.85, -0.9 - (D - 0.9) / 2));
  for (const s of slots) b.put(s.w < 2 ? 'shelves' : 'gallery', panel(s.w, s.h), P.m(s.x - W / 2 + s.w / 2, 4.3 + s.y + s.h / 2, -0.88));
  // 1층: 양 끝 콘크리트, 가운데 유리(1.2m 안쪽), 처마 밑 다운라이트
  b.put('concrete', box(1.0, 4.3, D, TILE.concrete), P.m(-W / 2 + 0.5, 2.15, -D / 2));
  b.put('concrete', box(1.0, 4.3, D, TILE.concrete), P.m(W / 2 - 0.5, 2.15, -D / 2));
  b.put('concrete', box(W, 0.3, 1.2, TILE.concrete), P.m(0, 4.15, -0.6));
  // 처마 끝 청동 물끊기와 유리벽 조명
  b.put('bronze', box(W, 0.13, 0.14), P.m(0, 4.04, 0.05));
  b.put('inlay', box(W, 0.025, 0.02), P.m(0, 4.09, 0.13));
  for (const u of [-7.95, -5.9, -3.5, 3.5, 5.9, 7.95]) {
    b.put('bronze', box(0.066, 3.54, 0.10), P.m(u, 2.23, -1.15));
    b.put('inlay', box(0.022, 3.54, 0.019), P.m(u, 2.23, -1.09));
  }
  const gw = W - 2;
  b.put('gallery', panel(gw, 3.6), P.m(0, 0.45 + 1.8, -6));
  b.put('lobbySide', panel(4.8, 3.85), P.m(-gw / 2 + 0.01, 0.45 + 1.92, -3.6, Math.PI / 2));
  b.put('lobbySide', panel(4.8, 3.85), P.m(gw / 2 - 0.01, 0.45 + 1.92, -3.6, -Math.PI / 2));
  b.put('wood', panel(gw, 4.8, TILE.wood), P.m(0, 0.46, -3.6, 0, -Math.PI / 2));
  b.put('ceiling', panel(gw, 4.8), P.m(0, 4.29, -3.6, 0, Math.PI / 2));
  // 안의 조각 받침과 작은 청동, 긴 의자
  b.put('concrete', box(0.7, 1.0, 0.7, TILE.concrete), P.m(-2.5, 0.95, -4.2));
  b.put('bronze', new THREE.IcosahedronGeometry(0.28, 2), P.m(-2.5, 1.72, -4.2));
  b.put('wood', box(2.2, 0.08, 0.5, TILE.wood), P.m(3.2, 0.92, -3.4));
  b.put('steel', box(2.0, 0.42, 0.42), P.m(3.2, 0.67, -3.4));
  // 유리벽: 멀리언, 가운데는 문(문짝은 따로)과 그 위 채광창
  for (const u of [-8, -5.9, -3.5, -1.1, 1.1, 3.5, 5.9, 8]) b.put('steel', box(0.07, 3.85, 0.1), P.m(u, 0.45 + 1.92, -1.2));
  b.put('steel', box(2.2, 0.08, 0.1), P.m(0, 0.45 + 3.02, -1.2));
  b.put('glass', panel(6.9, 3.85), P.m(-4.55, 0.45 + 1.92, -1.22));
  b.put('glass', panel(6.9, 3.85), P.m(4.55, 0.45 + 1.92, -1.22));
  b.put('glass', panel(2.2, 0.8), P.m(0, 0.45 + 3.45, -1.22));
  for (let u = -7.5; u <= 7.6; u += 2.5) {
    b.put('lamp', new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10), P.m(u, 3.99, -0.5));
    b.put('pool', glowQuad(1.8, 1.8, SOFT, 0.55, true), P.m(u, 0.47, -0.4));
  }
  const inside = new THREE.PointLight('#ffd9a8', 30, 12, 2);
  inside.position.copy(P.p(0, 3.2, -3.2));
  scene.add(inside);
  lamps.push(inside);
  // 테라스와 계단(띠 조명)
  b.put('concrete', box(W, 0.45, 1.3, TILE.concrete), P.m(0, 0.225, -0.55));
  b.put('concrete', box(W, 0.3, 0.45, TILE.concrete), P.m(0, 0.15, 0.32));
  b.put('concrete', box(W, 0.15, 0.45, TILE.concrete), P.m(0, 0.075, 0.77));
  b.put('lamp', box(W, 0.025, 0.025), P.m(0, 0.27, 0.56));
  b.put('lamp', box(W, 0.025, 0.025), P.m(0, 0.12, 1.0));
  b.put('pool', glowQuad(W, 0.8, AMBER, 0.45, true), P.m(0, 0.018, 1.4));
  // 위층 벽을 비추는 처마 위 빛
  for (const u of [-7.6, -4.4, -1.2, 2.0, 5.2, 8.0]) upwash(b, P, u, 2.0, 5.2, 0.42, 4.45);
  for (const u of [-8.4, 8.4]) upwash(b, P, u, 1.4, 4.0, 0.35, 0.45);
  return P;
}

// ── 52번가 카드룸 Fifty-Two: 붉은 벽돌 건물, 쇠 창틀 너머 카드 테이블, 굴뚝 ───────
// 1층 진열창 뒤로 깊이 3.3m의 방을 둔다(바닥·천장·옆벽·안쪽 벽 그림). 그 안에 초록 펠트 테이블과 갓등
function cafe(b: Batch, v: Venue, scene: THREE.Scene, lamps: THREE.Light[]) {
  const P = new Place(v);
  const W = v.width,
    H = v.height,
    D = 12,
    R = 3.6, // 방 안쪽 끝(정면에서)
    RH = 3.6; // 방 높이
  const win = [
    { x: 0.8, y: 0.55, w: 4.0, h: 2.8 },
    { x: W - 4.8, y: 0.55, w: 4.0, h: 2.8 },
  ];
  const door = { x: W / 2 - v.door.w / 2, y: 0, w: v.door.w, h: v.door.h };
  const upper = [
    { x: 1.6, y: 5.0, w: 1.7, h: 2.3 },
    { x: W - 3.3, y: 5.0, w: 1.7, h: 2.3 },
  ];
  b.put('brick', wall(W, H, [...win, door, ...upper], TILE.brick, 0.3), P.m(-W / 2, 0, 0));
  // 방 위와 뒤의 몸체, 방 양옆 벽. 위층 창 뒤로 방을 파낸다: 왼쪽은 서재, 오른쪽은 주인의 방
  const rooms: Cut[] = upper.map((o) => {
    const u = o.x - W / 2 + o.w / 2;
    return { u0: u - 1.35, u1: u + 1.35, y0: 4.4, y1: 7.95, back: -3.3 };
  });
  carved(b, P, 'brick', TILE.brick, -W / 2, W / 2, RH, H, -0.3, -R, rooms);
  upperRoom(b, P, rooms[0], -0.3, 'upperLibrary');
  upperRoom(b, P, rooms[1], -0.3, 'upperDen');
  b.put('brick', box(W, H, D - R, TILE.brick), P.m(0, H / 2, -R - (D - R) / 2));
  for (const s of [-1, 1]) b.put('brick', box(0.3, RH, R - 0.3, TILE.brick), P.m(s * (W / 2 - 0.15), RH / 2, -0.3 - (R - 0.3) / 2));
  b.put('concrete', box(W + 0.3, 0.25, 0.5, TILE.concrete), P.m(0, H + 0.125, -0.1));
  // 방 안
  const iw = W - 0.6;
  b.put('cardroom', panel(iw, RH), P.m(0, RH / 2, -R + 0.02));
  b.put('wood', panel(iw, R - 0.3, TILE.wood), P.m(0, 0.01, -0.3 - (R - 0.3) / 2, 0, -Math.PI / 2));
  b.put('ceiling', panel(iw, R - 0.3), P.m(0, RH - 0.01, -0.3 - (R - 0.3) / 2, 0, Math.PI / 2));
  b.put('lobbySide', panel(R - 0.3, RH), P.m(-iw / 2 + 0.01, RH / 2, -0.3 - (R - 0.3) / 2, Math.PI / 2));
  b.put('lobbySide', panel(R - 0.3, RH), P.m(iw / 2 - 0.01, RH / 2, -0.3 - (R - 0.3) / 2, -Math.PI / 2));
  // 카드 테이블: 나무 레일 위 초록 펠트, 기둥 받침, 둘레 의자, 갓등
  for (const u of [-3.7, 3.7]) {
    const at = (y: number, w: number) => P.m(u, y, w).multiply(new THREE.Matrix4().makeScale(1.55, 1, 1));
    b.put('wood', new THREE.CylinderGeometry(0.72, 0.72, 0.07, 36), at(0.78, -2.05));
    b.put('felt', new THREE.CylinderGeometry(0.62, 0.62, 0.02, 36), at(0.82, -2.05));
    b.put('steel', new THREE.CylinderGeometry(0.12, 0.2, 0.76, 12), P.m(u, 0.38, -2.05));
    for (const [du, dw] of [
      [-1.25, 0],
      [1.25, 0],
      [-0.6, 0.72],
      [0.6, 0.72],
      [-0.6, -0.72],
      [0.6, -0.72],
    ]) {
      b.put('wood', box(0.42, 0.06, 0.42, TILE.wood), P.m(u + du, 0.46, -2.05 + dw));
      b.put('steel', box(0.36, 0.44, 0.36), P.m(u + du, 0.22, -2.05 + dw));
    }
    b.put('steel', box(0.012, RH - 2.35, 0.012), P.m(u, 2.35 + (RH - 2.35) / 2, -2.05));
    b.put('steel', new THREE.CylinderGeometry(0.1, 0.34, 0.22, 20, 1, true), P.m(u, 2.28, -2.05));
    b.put('lampHot', new THREE.CylinderGeometry(0.3, 0.3, 0.01, 20), P.m(u, 2.18, -2.05));
    b.put('pool', glowQuad(2.8, 2.0, WARM, 0.75, true), P.m(u, 0.84, -2.05));
  }
  // 진열창: 쇠 창틀(창살), 위층 창 너머 사무실
  for (const o of win) grid(b, P, o.x - W / 2 + o.w / 2, o.y, o.w, o.h, -0.16, 4, 3);
  for (const o of upper) grid(b, P, o.x - W / 2 + o.w / 2, o.y, o.w, o.h, -0.12, 2, 3);
  // 문 위 차양과 그 아래 빛, 문턱
  b.put('steel', box(3.2, 0.1, 1.2), P.m(0, 3.62, 0.6));
  b.put('lamp', box(2.8, 0.025, 0.04), P.m(0, 3.56, 1.12));
  b.put('pool', glowQuad(3.6, 2.6, SOFT, 0.7, true), P.m(0, 0.018, 1.4));
  b.put('concrete', box(2.8, 0.1, 0.5, TILE.concrete), P.m(0, 0.05, 0.25));
  // 진열창 빛이 길에 번진다
  for (const o of win) b.put('pool', glowQuad(o.w + 0.6, 2.2, AMBER, 0.5, true), P.m(o.x - W / 2 + o.w / 2, 0.019, 1.2));
  // 벽 기둥을 쓸어 올리는 빛
  for (const u of [-6.05, -1.45, 1.45, 6.05]) upwash(b, P, u, 0.9, 4.6, 0.3);
  for (const u of [-4.05, 4.05]) downwash(b, P, u, 4.75, 2.2, 1.0, 0.18);
  // 굴뚝(뒤편 지붕 위로)
  b.put('brick', box(1.6, 18, 1.6, TILE.brick), P.m(3.6, 9, -8.5));
  b.put('concrete', box(1.95, 0.35, 1.95, TILE.concrete), P.m(3.6, 18.15, -8.5));
  const inside = new THREE.PointLight('#ffc890', 16, 8, 2);
  inside.position.copy(P.p(0, 2.9, -1.8));
  scene.add(inside);
  lamps.push(inside);
  const porch = new THREE.PointLight('#ffcf98', 7, 8, 2);
  porch.position.copy(P.p(0, 2.7, 2.0));
  scene.add(porch);
  lamps.push(porch);
  return P;
}

// ── 재즈바 Twelve Bar: 톱니 지붕 박공이 그대로 드러난 붉은 벽돌 정면 ─────────────
// 가운데 아치 문(위는 부채꼴 채광창, 거기 지금 하는 곡), 양옆 포스터 넷, 그 바깥 아치 창 너머로 바와 무대.
// 박공마다 둥근 창, 처마 높이에 벽돌 띠. 문 위에 음표 네온, 남쪽에 JAZZ 세로 간판
function bar(b: Batch, v: Venue, scene: THREE.Scene, lamps: THREE.Light[]) {
  const P = new Place(v);
  const W = v.width,
    D = 14,
    T = 0.5, // 정면 벽 두께(문설주 깊이)
    R = 3.6, // 1층 방 안쪽 끝(정면에서)
    RH = 4.4, // 방 높이
    { wallTop, peak, teeth } = BAR;
  const tw = W / teeth,
    run = tw * 0.88; // 완만한 쪽(지붕 판)의 너비, 나머지는 북쪽을 보는 가파른 채광 유리
  const X = (u: number) => u + W / 2;
  // 정면 둘레(왼쪽 아래부터 시계 반대): 오른쪽 처마에서 톱니를 따라 왼쪽으로
  const outline: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, wallTop],
  ];
  for (let k = teeth - 1; k >= 0; k--) outline.push([k * tw + run, peak], [k * tw, wallTop]);
  const wn = BAR.window;
  const wins = [-wn.u, wn.u].map((u) => ({ x: X(u) - wn.w / 2, y: wn.sill, w: wn.w, h: wn.top - wn.sill, arch: true }));
  const dr = v.door;
  const door = { x: X(dr.u) - dr.w / 2, y: 0, w: dr.w, h: dr.h + dr.w / 2, arch: true };
  // 박공마다 둥근 창(완만한 쪽 가운데쯤, 지붕선 아래)
  const oc = { y: 6.35, d: 0.8 };
  const oculi = [0, 1, 2].map((k) => ({ x: k * tw + 2.2 - oc.d / 2, y: oc.y, w: oc.d, h: oc.d, round: true }));
  b.put('brick', shapeWall(outline, [...wins, door, ...oculi], TILE.brick, T), P.m(-W / 2, 0, 0));
  // 뒤 박공(구멍 없음)
  b.put('brick', shapeWall(outline, [], TILE.brick, 0), P.m(W / 2, 0, -D, Math.PI));
  // 몸체: 1층 방 위·뒤, 방 양옆 벽
  b.put('brick', box(W, wallTop - RH, R - T, TILE.brick), P.m(0, RH + (wallTop - RH) / 2, -T - (R - T) / 2));
  b.put('brick', box(W, wallTop, D - R, TILE.brick), P.m(0, wallTop / 2, -R - (D - R) / 2));
  for (const s of [-1, 1]) b.put('brick', box(0.3, RH, R - T, TILE.brick), P.m(s * (W / 2 - 0.15), RH / 2, -T - (R - T) / 2));
  // 톱니 지붕: 완만한 쪽은 어두운 쇠 판, 가파른 쪽은 유리(안쪽 지붕 밑은 따뜻하게 밝다)
  const dir = (u: number, y: number) => P.p(u, y, 0).sub(P.p(0, 0, 0));
  for (let k = 0; k < teeth; k++) {
    const u0 = k * tw - W / 2,
      u1 = u0 + run,
      u2 = u0 + tw;
    b.put('steel', quadGeo([P.p(u0, wallTop, 0.12), P.p(u1, peak, 0.12), P.p(u1, peak, -D - 0.12), P.p(u0, wallTop, -D - 0.12)], dir(-(peak - wallTop), run)));
    // 유리 바로 안쪽(지붕 밑 나무 트러스가 따뜻하게 보인다)
    const gn = new THREE.Vector2(peak - wallTop, u2 - u1).normalize().multiplyScalar(-0.15);
    b.put('lobbySide', quadGeo([P.p(u1 + gn.x, peak + gn.y, -0.1), P.p(u2 + gn.x, wallTop + gn.y, -0.1), P.p(u2 + gn.x, wallTop + gn.y, -D + 0.1), P.p(u1 + gn.x, peak + gn.y, -D + 0.1)], dir(peak - wallTop, u2 - u1)));
    b.put('glass', quadGeo([P.p(u1, peak, 0), P.p(u2, wallTop, 0), P.p(u2, wallTop, -D), P.p(u1, peak, -D)], dir(peak - wallTop, u2 - u1)));
    for (let w = -1.5; w > -D; w -= 2.5) b.put('steel', rod(P.p(u1, peak, w), P.p(u2, wallTop, w), 0.03, 4));
  }
  // 박공 위 갓돌(둘레를 따라), 처마 높이 벽돌 띠, 아래 돌 굽(문 앞은 비운다)
  for (let i = 2; i < outline.length - 1; i++) {
    const [ax, ay] = outline[i],
      [bx, by] = outline[i + 1];
    const len = Math.hypot(bx - ax, by - ay),
      a = Math.atan2(by - ay, bx - ax);
    // 둘레 바깥쪽(시계 반대로 돌 때 오른쪽)으로 반 두께만큼 올려 얹는다
    const m = P.m((ax + bx) / 2 - W / 2 + Math.sin(a) * 0.08, (ay + by) / 2 - Math.cos(a) * 0.08, -T / 2 + 0.06).multiply(new THREE.Matrix4().makeRotationZ(a));
    b.put('concrete', box(len + 0.12, 0.16, T + 0.22, TILE.concrete), m);
  }
  b.put('brick', box(W + 0.06, 0.18, 0.12, TILE.brick), P.m(0, wallTop - 0.05, 0.06));
  b.put('brick', box(W + 0.06, 0.08, 0.08, TILE.brick), P.m(0, wallTop - 0.2, 0.04));
  for (const s of [-1, 1]) b.put('stone', box(W / 2 - dr.w / 2 - 0.1, 0.42, 0.1, TILE.stone), P.m(s * (W / 4 + dr.w / 4 + 0.05), 0.21, 0.05));
  // 아치 둘레 돌(띠와 이맛돌)
  const arch = (u: number, sy: number, r: number) => {
    const g = new THREE.RingGeometry(r, r + 0.24, 24, 1, 0, Math.PI);
    const pos = g.attributes.position as THREE.BufferAttribute,
      uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / TILE.concrete[0], pos.getY(i) / TILE.concrete[1]);
    b.put('concrete', g, P.m(u, sy, 0.025));
    b.put('concrete', box(0.28, 0.4, 0.09, TILE.concrete), P.m(u, sy + r + 0.14, 0.045));
    for (const s of [-1, 1]) b.put('concrete', box(0.36, 0.14, 0.08, TILE.concrete), P.m(u + s * (r + 0.12), sy - 0.05, 0.04));
  };
  // 아치 창: 아치 모양 유리, 쇠 창틀(아래는 격자, 위는 부챗살), 돌 창턱
  for (const o of wins) {
    const u = o.x - W / 2 + o.w / 2,
      r = o.w / 2,
      sy = o.y + o.h - r;
    const gs = new THREE.Shape();
    gs.moveTo(-r, 0);
    gs.lineTo(r, 0);
    gs.lineTo(r, sy - o.y);
    gs.absarc(0, sy - o.y, r, 0, Math.PI, false);
    gs.lineTo(-r, 0);
    b.put('glass', new THREE.ShapeGeometry(gs, 16), P.m(u, o.y, -0.26));
    for (const k of [1, 2]) {
      const du = -r + (o.w * k) / 3;
      const top = sy + Math.sqrt(r * r - du * du);
      b.put('steel', box(0.045, top - o.y, 0.05), P.m(u + du, (o.y + top) / 2, -0.24));
    }
    for (const y of [o.y + (sy - o.y) / 2, sy]) b.put('steel', box(o.w, 0.045, 0.05), P.m(u, y, -0.24));
    b.put('steel', new THREE.TorusGeometry(r - 0.025, 0.03, 4, 28, Math.PI), P.m(u, sy, -0.24));
    for (const a of [Math.PI / 4, (Math.PI * 3) / 4]) b.put('steel', rod(P.p(u, sy, -0.24), P.p(u + Math.cos(a) * r, sy + Math.sin(a) * r, -0.24), 0.02, 4));
    b.put('concrete', box(o.w + 0.24, 0.09, 0.34, TILE.concrete), P.m(u, o.y - 0.045, 0.06));
    arch(u, sy, r);
  }
  // 문: 아치 아래 부채꼴 채광창(글자판은 문 쪽에서 붙인다), 문짝 위 가로대
  {
    const r = dr.w / 2;
    const fan = new THREE.Shape();
    fan.absarc(0, 0, r, 0, Math.PI, false);
    fan.lineTo(r, 0);
    b.put('glass', new THREE.ShapeGeometry(fan, 16), P.m(dr.u, dr.h, v.doorInset - 0.06));
    b.put('steel', box(dr.w, 0.09, 0.14), P.m(dr.u, dr.h + 0.02, v.doorInset));
    b.put('steel', new THREE.TorusGeometry(r - 0.03, 0.035, 4, 24, Math.PI), P.m(dr.u, dr.h, v.doorInset));
    arch(dr.u, dr.h, r);
    b.put('concrete', box(2.6, 0.1, 0.5, TILE.concrete), P.m(0, 0.05, 0.25));
  }
  // 둥근 창: 안쪽 지붕 밑의 따뜻한 빛, 십자 창살, 돌 테
  for (const o of oculi) {
    const u = o.x - W / 2 + o.w / 2,
      y = o.y + o.h / 2,
      r = o.w / 2;
    b.put('lobbySide', panel(o.w + 0.1, o.h + 0.1), P.m(u, y, -T - 0.05));
    b.put('steel', box(o.w, 0.04, 0.04), P.m(u, y, -0.2));
    b.put('steel', box(0.04, o.h, 0.04), P.m(u, y, -0.2));
    const ring = new THREE.RingGeometry(r, r + 0.16, 32);
    const pos = ring.attributes.position as THREE.BufferAttribute,
      uv = ring.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / TILE.concrete[0], pos.getY(i) / TILE.concrete[1]);
    b.put('concrete', ring, P.m(u, y, 0.025));
  }
  // 1층 방: 안쪽 벽 그림(바·휘장·무대), 바닥·천장·옆벽
  const iw = W - 0.6,
    rd = R - T,
    rw = -T - rd / 2;
  b.put('jazzroom', panel(iw, RH), P.m(0, RH / 2, -R + 0.02));
  b.put('wood', panel(iw, rd, TILE.wood), P.m(0, 0.01, rw, 0, -Math.PI / 2));
  b.put('ceiling', panel(iw, rd), P.m(0, RH - 0.01, rw, 0, Math.PI / 2));
  b.put('lobbySide', panel(rd, RH), P.m(-iw / 2 + 0.01, RH / 2, rw, Math.PI / 2));
  b.put('lobbySide', panel(rd, RH), P.m(iw / 2 - 0.01, RH / 2, rw, -Math.PI / 2));
  // 창 너머: 남쪽은 바 카운터와 높은 의자, 북쪽은 무대 단과 마이크. 둘 다 촛불 켠 작은 테이블과 펜던트
  {
    const uB = -wn.u,
      uS = wn.u;
    b.put('wood', box(2.8, 1.08, 0.5, TILE.wood), P.m(uB - 0.05, 0.54, -2.85));
    b.put('wood', box(2.9, 0.06, 0.72, TILE.wood), P.m(uB, 1.11, -2.8));
    b.put('bronze', rod(P.p(uB - 1.4, 0.22, -2.58), P.p(uB + 1.4, 0.22, -2.58), 0.022, 6));
    for (const du of [-1.0, 0, 1.0]) {
      b.put('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.74, 6), P.m(uB + du, 0.37, -2.25));
      b.put('wood', new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16), P.m(uB + du, 0.76, -2.25));
    }
    b.put('wood', box(3.2, 0.42, 1.7, TILE.wood), P.m(uS - 0.15, 0.21, -2.75));
    b.put('lamp', box(3.2, 0.02, 0.02), P.m(uS - 0.15, 0.42, -1.9));
    b.put('pool', glowQuad(2.6, 1.4, SOFT, 0.75, true), P.m(uS + 0.2, 0.435, -2.7));
    b.put('steel', rod(P.p(uS - 0.6, 0.42, -2.1), P.p(uS - 0.6, 1.55, -2.05), 0.012, 4));
    b.put('steel', new THREE.SphereGeometry(0.035, 8, 6), P.m(uS - 0.6, 1.58, -2.04));
    for (const u of [uB + 0.55, uS - 1.1]) {
      b.put('steel', new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), P.m(u, 0.36, -1.45));
      b.put('wood', new THREE.CylinderGeometry(0.3, 0.3, 0.04, 20), P.m(u, 0.74, -1.45));
      b.put('lampHot', new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8), P.m(u, 0.79, -1.45));
      b.put('pool', glowQuad(0.9, 0.9, WARM, 0.7, true), P.m(u, 0.765, -1.45));
    }
    for (const u of [uB, uS]) {
      b.put('steel', box(0.01, RH - 2.7, 0.01), P.m(u, 2.7 + (RH - 2.7) / 2, -1.6));
      b.put('lampHot', new THREE.SphereGeometry(0.12, 12, 8), P.m(u, 2.66, -1.6));
      b.put('pool', glowQuad(2.0, 2.0, WARM, 0.38, true), P.m(u, 0.015, -1.6));
    }
  }
  // 네온 받침(가는 쇠 막대와 받침 다리), 네온이 벽돌에 번지는 빛, 문 위 작은 등과 문 앞 빛
  b.put('steel', box(4.4, 0.05, 0.05), P.m(0, 4.07, 0.08));
  for (const u of [-1.9, 1.9]) b.put('steel', box(0.04, 0.04, 0.1), P.m(u, 4.07, 0.03));
  b.put('pool', glowQuad(6.4, 2.4, new THREE.Color('#ffab4a'), 0.24, false), P.m(0, 4.6, 0.03));
  b.put('lamp', box(0.5, 0.03, 0.08), P.m(0, 3.98, 0.12));
  downwash(b, P, 0, 3.96, 2.4, 1.4, 0.3);
  b.put('pool', glowQuad(3.6, 2.6, SOFT, 0.62, true), P.m(0, 0.018, 1.4));
  // 벽 기둥을 쓸어 올리는 빛(창과 포스터 사이, 모퉁이)
  for (const u of [-4.3, 4.3, -7.25, 7.25]) upwash(b, P, u, 0.8, 5.2, 0.3);
  const porch = new THREE.PointLight('#ffcf98', 9, 9, 2);
  porch.position.copy(P.p(0, 3.3, 1.8));
  scene.add(porch);
  lamps.push(porch);
  return P;
}

// 광장 쪽에서 보이는 극장과 갤러리의 옆벽. 창 너머에는 불 켜진 작업실이 드문드문 보인다.
function sideWindows(b: Batch) {
  for (const [x, z, nz, gallery] of [
    [12.2, -2, -1, false], [12.2, 16, 1, false],
    [-12.3, 2, -1, true], [-12.3, 20, 1, true],
  ] as const) {
    const P = new Place({ x, z, nx: 0, nz });
    b.put('steel', box(13.65, 0.18, 0.23), P.m(0, gallery ? 9.78 : 9.5, 0.07));
    for (const u of [-4.15, 0, 4.15]) {
      const w = gallery ? 1.24 : 2.16;
      const h = gallery ? 3.65 : 2.72;
      const y = gallery ? 5.27 : 4.92;
      b.put('steel', box(w + 0.26, h + 0.26, 0.12), P.m(u, y + h / 2, 0.05));
      b.put(u === 0 ? 'loft' : 'nightWindow', panel(w, h), P.m(u, y + h / 2, 0.115));
      b.put('concrete', box(w + 0.42, 0.12, 0.28, TILE.concrete), P.m(u, y - 0.14, 0.125));
      for (const k of [-0.25, 0, 0.25])
        b.put('steel', box(w, 0.048, 0.06), P.m(u, y + h * (0.5 + k), 0.134));
      for (const k of gallery ? [0] : [-1, 0, 1])
        b.put('steel', box(0.042, h, 0.06), P.m(u + k * w * 0.25, y + h / 2, 0.14));
      b.put('steel', box(0.23, 0.38, 0.24), P.m(u, 3.28, 0.12));
      b.put('lamp', box(0.19, 0.036, 0.14), P.m(u, 3.075, 0.13));
      downwash(b, P, u, 3.08, 3.24, 3.1, 0.40);
    }
  }
}

// ── 뒤편 건물(광장 동쪽, 남쪽 들머리 뒤) ─────────────────────
function backdrop(b: Batch) {
  const r = rng(91);
  const blocks: { x: number; z: number; w: number; d: number; h: number; mat: string; face: number }[] = [
    { x: 24, z: -28, w: 10, d: 12, h: 6.5, mat: 'brick', face: Math.PI / 2 },
    { x: 26, z: 8, w: 13, d: 16, h: 10, mat: 'brick', face: Math.PI / 2 },
    { x: -27, z: 10, w: 13, d: 18, h: 7.5, mat: 'concrete', face: -Math.PI / 2 },
    { x: -10, z: 40, w: 14, d: 10, h: 7, mat: 'brick', face: Math.PI },
    { x: 9, z: 41, w: 15, d: 10, h: 8.5, mat: 'concrete', face: Math.PI },
    { x: 26, z: 32, w: 12, d: 12, h: 6, mat: 'concrete', face: Math.PI },
    { x: -27, z: 33, w: 12, d: 12, h: 6.5, mat: 'brick', face: Math.PI },
  ];
  for (const k of blocks) {
    b.put(k.mat, box(k.w, k.h, k.d, TILE[k.mat]), new THREE.Matrix4().makeRotationY(k.face).setPosition(k.x, k.h / 2, k.z));
    // 앞면(광장 쪽)의 불 켜진 창 몇 개와 벽 빛
    const P = new Place({ x: k.x + Math.sin(k.face + Math.PI) * -k.d / 2, z: k.z + Math.cos(k.face + Math.PI) * -k.d / 2, nx: -Math.sin(k.face + Math.PI), nz: -Math.cos(k.face + Math.PI) });
    for (let i = 0; i < 4; i++) {
      const u = (r() - 0.5) * (k.w - 2.5);
      const y = r() < 0.5 ? 1.6 : 4.6;
      if (y + 1.4 > k.h) continue;
      b.put(r() < 0.5 ? 'shelves' : 'gallery', panel(1.3 + r() * 0.8, 1.5), P.m(u, y + 0.75, 0.03));
    }
    for (let u = -k.w / 2 + 1.6; u < k.w / 2 - 1; u += 3.4 + r()) upwash(b, P, u, 1.3, Math.min(k.h - 0.5, 4), 0.28);
  }
}

// ── 언덕 길(광장 북서쪽에서 언덕으로) ─────────────────────────
export const hillY = (z: number) => (z > -25 ? 0 : Math.min(14, (-25 - z) * 0.16));
function hillPath(b: Batch) {
  const pts: [number, number][] = [];
  for (let z = -24; z >= -100; z -= 4) pts.push([-15.6 - (-24 - z) * 0.1, z]);
  // 길: 비탈 따라 이어지는 띠
  const pos: number[] = [],
    uv: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i],
      [x1, z1] = pts[i + 1];
    const y0 = hillY(z0),
      y1 = hillY(z1);
    const hw = 1.8;
    const quad = [
      [x0 - hw, y0, z0],
      [x0 + hw, y0, z0],
      [x1 + hw, y1, z1],
      [x1 - hw, y1, z1],
    ];
    for (const id of [0, 1, 2, 0, 2, 3]) {
      pos.push(...quad[id]);
      uv.push(id === 1 || id === 2 ? 3.6 / 2.4 : 0, ((-z0 + (id >= 2 ? 4 : 0)) / 2.4) % 1000);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  b.put('pavers', g);
  // 길가 볼라드와 집들
  const r = rng(97);
  pts.forEach(([x, z], i) => {
    if (i % 2 === 0) bollard(b, x - 2.1, z, hillY(z), 0.8, i === 0);
    if (i % 2 === 1) bollard(b, x + 2.1, z, hillY(z), 0.8);
  });
  for (let i = 0; i < 7; i++) {
    const z = -34 - i * 9.5;
    const side = i % 2 ? 1 : -1;
    const x = -15.6 - (-24 - z) * 0.1 + side * (6 + r() * 2);
    const w = 6 + r() * 3,
      d = 6 + r() * 2,
      h = 4.5 + r() * 2.5;
    const y = hillY(z);
    const mat = ['concrete', 'brick', 'corten'][Math.floor(r() * 3)];
    b.put(mat, box(w, h, d, TILE[mat]), new THREE.Matrix4().setPosition(x, y + h / 2, z));
    const P = new Place({ x: x - side * (w / 2), z, nx: -side, nz: 0 });
    b.put(r() < 0.5 ? 'shelves' : 'gallery', panel(1.6, 1.6), new THREE.Matrix4().setPosition(0, y, 0).multiply(P.m(-0.8, 1.9, 0.03)));
    b.put(r() < 0.5 ? 'gallery' : 'shelves', panel(1.2, 1.1), new THREE.Matrix4().setPosition(0, y, 0).multiply(P.m(1.6, 3.6, 0.03)));
  }
}

// ── 볼라드 ───────────────────────────────────────────────────
export function bollard(b: Batch, x: number, z: number, y = 0, k = 1, hillEntrance = false) {
  b.put('steel', new THREE.CylinderGeometry(0.07, 0.075, 0.95, 10), new THREE.Matrix4().setPosition(x, y + 0.475, z));
  b.put(hillEntrance ? 'hillLampHot' : 'lampHot', new THREE.CylinderGeometry(0.073, 0.073, 0.14, 10, 1, true), new THREE.Matrix4().setPosition(x, y + 0.78, z));
  b.put('bronze', new THREE.CylinderGeometry(0.082, 0.078, 0.024, 10), new THREE.Matrix4().setPosition(x, y + 0.86, z));
  b.put(hillEntrance ? 'hillPool' : 'pool', glowQuad(3.2, 3.2, WARM, 0.50 * k, true), new THREE.Matrix4().setPosition(x, y + 0.02, z));
}

// ── 화단(쌓은 돌 벽, 흙): 자리는 평면도(layout.ts의 BEDS) ─────────────
function beds(b: Batch) {
  for (const d of BEDS) {
    const w = d.x1 - d.x0,
      l = d.z1 - d.z0,
      h = l < 1.2 ? 0.35 : 0.55;
    b.put('stone', box(w, h, l, TILE.stone), new THREE.Matrix4().setPosition((d.x0 + d.x1) / 2, h / 2, (d.z0 + d.z1) / 2));
    b.put('soil', box(w - 0.24, 0.02, l - 0.24), new THREE.Matrix4().setPosition((d.x0 + d.x1) / 2, h + 0.005, (d.z0 + d.z1) / 2));
  }
}

// ── 조각: 청동 뫼비우스 띠(한 번 꼬인 고리) ────────────────────
function sculpture(b: Batch, scene: THREE.Scene, lamps: THREE.Light[]) {
  const { x, z } = SCULPTURE;
  const plinthH = 0.42;
  b.put('concrete', new THREE.CylinderGeometry(SCULPTURE.plinth, SCULPTURE.plinth + 0.04, plinthH, 64), new THREE.Matrix4().setPosition(x, plinthH / 2, z));
  b.put('steel', new THREE.CylinderGeometry(SCULPTURE.plinth + 0.014, SCULPTURE.plinth + 0.044, plinthH - 0.105, 64, 1, true), new THREE.Matrix4().setPosition(x, plinthH / 2, z));
  b.put('bronze', new THREE.TorusGeometry(SCULPTURE.plinth - 0.02, 0.042, 6, 72).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(x, plinthH - 0.013, z));
  b.put('lamp', new THREE.TorusGeometry(SCULPTURE.plinth + 0.02, 0.018, 6, 96).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(x, 0.05, z));
  b.put('pool', glowQuad(6.2, 6.2, AMBER, 0.45, true), new THREE.Matrix4().setPosition(x, 0.012, z));
  const R = 1.32,
    bw = 0.5,
    segs = 220,
    across = 6;
  const pos: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    for (let j = 0; j <= across; j++) {
      const s = (j / across - 0.5) * bw;
      // 고리는 세로로 서고(xy 평면), 띠는 한 바퀴에 반 번 꼬인다
      const rr = R + s * Math.cos(t / 2);
      pos.push(rr * Math.cos(t), rr * Math.sin(t) + R + plinthH + 0.12, s * Math.sin(t / 2));
    }
  }
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j,
        c = a + across + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#d1944b', metalness: 0.92, roughness: 0.34, side: THREE.DoubleSide, envMapIntensity: 1.8 }));
  m.position.set(x, 0, z);
  m.rotation.y = 0.42;
  m.name = 'sculpture';
  scene.add(m);
  // 받침에 묻은 두 등
  for (const a of [0.42 + 0.6, 0.42 + Math.PI + 0.6]) {
    const s = new THREE.SpotLight('#ffcf8f', 45, 7, 0.62, 0.6, 2);
    s.position.set(x + Math.cos(a) * 1.5, plinthH + 0.08, z + Math.sin(a) * 1.5);
    s.target.position.set(x, plinthH + R + 0.4, z);
    scene.add(s, s.target);
    lamps.push(s);
    b.put('steel', box(0.18, 0.08, 0.18), new THREE.Matrix4().setPosition(s.position.x, plinthH + 0.04, s.position.z));
  }
}

// ── 큰 나무 둘레 원형 벤치 ─────────────────────────────────────
function roundBench(b: Batch, x: number, z: number) {
  const R = 2.15;
  b.put('concrete', new THREE.CylinderGeometry(R, R, 0.36, 48, 1, true), new THREE.Matrix4().setPosition(x, 0.18, z));
  b.put('concrete', new THREE.CylinderGeometry(R - 0.5, R - 0.5, 0.5, 48, 1, true), new THREE.Matrix4().setPosition(x, 0.25, z));
  b.put('soil', new THREE.CircleGeometry(R - 0.5, 40).rotateX(-Math.PI / 2), new THREE.Matrix4().setPosition(x, 0.48, z));
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    b.put('wood', box(0.12, 0.06, 0.5, TILE.wood), new THREE.Matrix4().makeRotationY(-a).setPosition(x + Math.cos(a) * (R - 0.25), 0.46, z + Math.sin(a) * (R - 0.25)));
  }
  b.put('lamp', new THREE.TorusGeometry(R + 0.005, 0.016, 6, 96).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(x, 0.33, z));
  b.put('pool', glowQuad(R * 2 + 1.6, R * 2 + 1.6, AMBER, 0.5, true), new THREE.Matrix4().setPosition(x, 0.014, z));
}

// ── 안내판(들머리·건물 앞·광장) ─────────────────────────────────
export interface SignOut {
  board: THREE.Mesh;
  quad: Quad;
  place: Place;
  w: number;
  h: number;
  bottom: number;
}
function signBoard(b: Batch, scene: THREE.Scene, s: Sign, boardTex: THREE.Texture): SignOut {
  const n = signNormal(s);
  const P = new Place({ x: s.x, z: s.z, nx: n.x, nz: n.z });
  const { w, h, bottom } = SIGN;
  b.put('corten', box(w + 0.16, h + 0.16, 0.12, [1.5, 3]), P.m(0, bottom + h / 2, -0.07));
  b.put('steel', box(0.08, bottom + 0.05, 0.08), P.m(-w / 2 + 0.2, (bottom + 0.05) / 2, -0.07));
  b.put('steel', box(0.08, bottom + 0.05, 0.08), P.m(w / 2 - 0.2, (bottom + 0.05) / 2, -0.07));
  b.put('pool', glowQuad(2.8, 1.8, SOFT, 0.45, true), P.m(0, 0.02, 0.8));
  const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: true }));
  const depth = 0.012;
  board.applyMatrix4(P.m(0, bottom + h / 2, depth));
  board.name = `sign-${s.id}`;
  scene.add(board);
  return { board, quad: P.quad(-w / 2, w / 2, bottom, bottom + h, depth), place: P, w, h, bottom };
}

const STUB_ASPECT = 160 / 256;
// ── 포스터 라이트박스와 명판, 문 ───────────────────────────────
function posters(b: Batch, scene: THREE.Scene, places: Map<VenueId, Place>, list: PosterIn[]) {
  const out = new Map<string, PosterOut>();
  for (const v of VENUES) {
    const P = places.get(v.id)!;
    list
      .filter((p) => p.venue === v.id)
      .forEach((p) => {
        const s = p.slot;
        if (!s) return;
        if (v.id === 'gallery') {
          // 진열창 안 전시벽(흰 벽), 그 위 그림 조명
          b.put('plaster', box(1.75, 3.05, 0.12), P.m(s.u, 0.45 + 1.525, -0.08));
          b.put('steel', box(0.5, 0.05, 0.2), P.m(s.u, s.y + s.h / 2 + 0.32, 0.12));
          b.put('lamp', box(0.44, 0.012, 0.03), P.m(s.u, s.y + s.h / 2 + 0.295, 0.2));
          b.put('down', glowQuad(1.5, 2.6, SOFT, 0.35, false), P.m(s.u, s.y + 0.15, 0.0));
        }
        if (v.id === 'bar') {
          // 포스터 위로 휜 갓등(거위목)과 그 빛
          const top = s.y + s.h / 2;
          b.put('steel', rod(P.p(s.u, top + 0.3, 0.02), P.p(s.u, top + 0.46, 0.22), 0.016, 6));
          b.put('steel', rod(P.p(s.u, top + 0.46, 0.22), P.p(s.u, top + 0.42, 0.42), 0.016, 6));
          b.put('steel', box(0.05, 0.12, 0.03), P.m(s.u, top + 0.3, 0.015));
          b.put('steel', new THREE.CylinderGeometry(0.05, 0.11, 0.12, 14, 1, true), P.m(s.u, top + 0.37, 0.44));
          b.put('lampHot', new THREE.CircleGeometry(0.1, 14).rotateX(Math.PI / 2), P.m(s.u, top + 0.315, 0.44));
          b.put('down', glowQuad(s.w + 0.7, s.h + 0.6, SOFT, 0.32, false), P.m(s.u, s.y + 0.18, 0.0));
          b.put('pool', glowQuad(1.4, 1.0, SOFT, 0.22, true), P.m(s.u, 0.02, 0.5));
        }
        b.put('steel', box(s.w + 0.14, s.h + 0.14, 0.12), P.m(s.u, s.y, 0.06));
        const lb = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ map: p.cover, toneMapped: true }));
        lb.applyMatrix4(P.m(s.u, s.y, 0.135));
        scene.add(lb);
        // 포스터 오른쪽 위 모서리에 올릴 반쪽 입장권 자리(실제 메쉬·텍스처는 본 작품이 있을 때만 만든다)
        const mw = s.w * 0.28,
          mh = mw * STUB_ASPECT;
        const markMatrix = P.m(s.u + s.w / 2 - mw * 0.34, s.y + s.h / 2 - mh * 0.34, 0.144)
          .multiply(new THREE.Matrix4().makeRotationZ(-0.14))
          .multiply(new THREE.Matrix4().makeScale(mw, mh, 1));
        // 라이트박스가 벽에 번지는 빛
        b.put('wash', glowQuad(s.w + 1.1, s.h + 1.1, SOFT, 0.18, false), P.m(s.u, s.y, 0.03));
        const L = { ...v.label, y: s.ly ?? v.label.y };
        const lm = new THREE.Mesh(
          new THREE.PlaneGeometry(L.w, L.h),
          new THREE.MeshStandardMaterial({ map: p.label, emissive: '#ffffff', emissiveMap: p.label, emissiveIntensity: 0.1, roughness: 0.7 }),
        );
        lm.applyMatrix4(P.m(s.u, L.y, 0.036));
        scene.add(lm);
        b.put('steel', box(L.w + 0.04, L.h + 0.04, 0.02), P.m(s.u, L.y, 0.01));
        const lk = p.link;
        const lx = (t: number) => s.u - L.w / 2 + t * L.w,
          ly = (t: number) => L.y + L.h / 2 - t * L.h;
        out.set(p.slug, {
          lightbox: lb as PosterOut['lightbox'],
          label: lm as PosterOut['label'],
          markMatrix,
          watchedMark: null,
          quad: P.quad(s.u - s.w / 2, s.u + s.w / 2, s.y - s.h / 2, s.y + s.h / 2, 0.13),
          labelQuad: P.quad(s.u - L.w / 2, s.u + L.w / 2, L.y - L.h / 2, L.y + L.h / 2, 0.03),
          linkQuad: lk ? P.quad(lx(lk.u0), lx(lk.u1), ly(lk.v1), ly(lk.v0), 0.03) : null,
          venue: v.id,
        });
      });
  }
  return out;
}
function doors(b: Batch, scene: THREE.Scene, places: Map<VenueId, Place>, transoms: Map<VenueId, THREE.Texture>) {
  const out = new Map<VenueId, DoorOut>();
  for (const v of VENUES) {
    const P = places.get(v.id)!;
    const d = v.door;
    const inset = v.doorInset;
    const leaves: THREE.Mesh[] = [],
      shut: THREE.Vector3[] = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(d.w / 2 - 0.04, d.h - 0.06, 0.04),
        new THREE.MeshStandardMaterial({ color: '#b8c6cc', metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.22, envMapIntensity: 1.6, depthWrite: false }),
      );
      const frame = new THREE.Mesh(new THREE.BoxGeometry(d.w / 2, d.h, 0.05), new THREE.MeshStandardMaterial({ color: '#141416', metalness: 0.6, roughness: 0.45 }));
      frame.scale.set(1, 1, 0.6);
      // 문틀은 가장자리만: 가운데를 비운 액자처럼 네 변
      const edge = (w: number, h: number, x: number, y: number) => {
        const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), frame.material);
        e.position.set(x, y, 0);
        g.add(e);
      };
      const lw = d.w / 2;
      edge(lw, 0.07, 0, d.h / 2 - 0.035);
      edge(lw, 0.07, 0, -d.h / 2 + 0.035);
      edge(0.07, d.h, -lw / 2 + 0.035, 0);
      edge(0.07, d.h, lw / 2 - 0.035, 0);
      // 손잡이: 세로 막대(따뜻하게 빛난다)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.9, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8a').multiplyScalar(1.4), toneMapped: false }));
      bar.position.set(-s * (lw / 2 - 0.16), 0, 0.06);
      g.add(leaf, bar);
      g.applyMatrix4(P.m(d.u + (s * d.w) / 4, d.y, inset));
      scene.add(g);
      leaves.push(g as unknown as THREE.Mesh);
      shut.push(g.position.clone());
    }
    // 문 위 안내(고른 작품)
    const tw = d.w,
      th = 0.62;
    // 극장은 차양 앞면 아래 띠, 12번가 재즈바는 아치 문 위 부채꼴 채광창 안, 공연장은 유리문 위(멀리언 앞)
    const cin = v.id === 'cinema',
      arch = v.id === 'bar';
    const [pw, ph] = cin ? [4.2, 0.38] : arch ? [1.5, 0.42] : [tw, th];
    const ty = cin ? MARQUEE.y + 0.22 : arch ? d.y + d.h / 2 + 0.3 : d.y + d.h / 2 + (v.id === 'gallery' ? 0.36 : 0.42);
    const transom = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), signMat(transoms.get(v.id)!));
    const tw0 = cin ? MARQUEE.d + 0.03 : v.id === 'gallery' || arch ? inset + 0.04 : v.id === 'cafe' ? 0.05 : 0.12;
    transom.applyMatrix4(P.m(d.u, ty, tw0));
    scene.add(transom);
    // 판 뒤의 얇은 쇠 틀: 안내판에 두께가 생긴다
    if (!cin) b.put('steel', box(pw + 0.06, ph + 0.06, 0.04), P.m(d.u, ty, tw0 - 0.022));
    const slide = P.p(1, 0, 0).sub(P.p(0, 0, 0));
    const inward = P.p(0, 0, -1).sub(P.p(0, 0, 0));
    out.set(v.id, {
      leaves,
      shut,
      slide,
      inward,
      transom: transom as DoorOut['transom'],
      quad: P.quad(d.u - d.w / 2, d.u + d.w / 2, d.y - d.h / 2, d.y + d.h / 2, inset + 0.05),
      facade: P.quad(-v.width / 2, v.width / 2, 0, v.height, 0.06),
    });
  }
  return out;
}

export async function buildDistrict(
  b: Batch,
  scene: THREE.Scene,
  tex: {
    /** 안내판 글자판(SIGNS 순서) */
    signs: THREE.Texture[];
    transoms: Map<VenueId, THREE.Texture>;
    hallName: THREE.Texture;
    channel: THREE.Texture;
    shorts: THREE.Texture;
    cinemaNumber: THREE.Texture;
    chimney: THREE.Texture;
    marquee: THREE.Texture;
    blade: THREE.Texture;
    plaque: THREE.Texture;
    neon: THREE.Texture;
    ghost: THREE.Texture;
    /** 12번가 재즈바: 음표 네온, JAZZ 세로 간판, 벽돌에 바랜 옛 이름 */
    barNeon: THREE.Texture;
    barBlade: THREE.Texture;
    barGhost: THREE.Texture;
    /** 88번가 피아노홀 입간판·극장 큰 포스터의 그림(key: stand:0, stand:1, bill:0, bill:1) */
    features: FeatureIn[];
    props: PropTex;
  },
  list: PosterIn[],
  high: boolean,
  checkpoint: () => Promise<void>,
): Promise<DistrictOut> {
  await checkpoint();
  const lamps: THREE.Light[] = [];
  ground(b);
  const places = new Map<VenueId, Place>();
  const hv = VENUES.find((v) => v.id === 'hall')!,
    cv = VENUES.find((v) => v.id === 'cinema')!;
  places.set('hall', hall(b, hv, scene, lamps));
  places.set('bar', bar(b, VENUES.find((v) => v.id === 'bar')!, scene, lamps));
  await checkpoint();
  places.set('cinema', cinema(b, cv, scene, lamps));
  const G = gallery(b, scene, lamps);
  places.set('gallery', new Place(VENUES.find((v) => v.id === 'gallery')!));
  places.set('cafe', cafe(b, VENUES.find((v) => v.id === 'cafe')!, scene, lamps));
  await checkpoint();
  sideWindows(b);
  backdrop(b);
  hillPath(b);
  beds(b);
  sculpture(b, scene, lamps);
  roundBench(b, TREES[0].x, TREES[0].z);
  // 작은 나무의 둥근 화분(광장 안)
  b.put('stone', new THREE.CylinderGeometry(1.0, 1.0, 0.45, 32, 1, true), new THREE.Matrix4().setPosition(TREES[1].x, 0.225, TREES[1].z));
  b.put('soil', new THREE.CircleGeometry(0.98, 24).rotateX(-Math.PI / 2), new THREE.Matrix4().setPosition(TREES[1].x, 0.43, TREES[1].z));
  b.put('pool', glowQuad(3, 3, WARM, 0.35, true), new THREE.Matrix4().setPosition(TREES[1].x, 0.013, TREES[1].z));
  // 볼라드: 길 양가, 광장 둘레
  const bl: [number, number][] = [];
  for (let z = 30; z >= 1; z -= 4.2) if (Math.abs(z - PYLON.z) > 1.6) bl.push([-4.12, z]);
  for (let z = 30.5; z >= 17.5; z -= 4.2) bl.push([3.38, z]);
  for (let z = -2.5; z >= -24; z -= 4.3) {
    if (Math.abs(z + 12) > 4.6) bl.push([-13.2, z]); // 12번가 재즈바 앞마당 어귀는 비운다
    if (Math.abs(z + 12) > 2.2) bl.push([13.2, z]); // 카페로 가는 길은 비운다
  }
  for (const x of [-11, -7.5, 7.5, 11]) bl.push([x, -24.6]);
  // 안내판 바로 뒤·옆의 볼라드는 뺀다
  for (let i = bl.length - 1; i >= 0; i--) if (SIGNS.some((sg) => Math.hypot(bl[i][0] - sg.x, bl[i][1] - sg.z) < 1.5)) bl.splice(i, 1);
  for (const [x, z] of bl) bollard(b, x, z);
  await checkpoint();
  const signs = SIGNS.map((s, i) => signBoard(b, scene, s, tex.signs[i]));
  const signHighlight = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: '#ffb35c', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  signHighlight.matrixAutoUpdate = false;
  scene.add(signHighlight);
  const ps = posters(b, scene, places, list);
  const ds = doors(b, scene, places, tex.transoms);
  // 이름들
  const hp = places.get('hall')!;
  b.put('pool', glowQuad(14.6, 3.2, WARM, 0.2, false), hp.m(0, 9.0, 0.04)); // 오려 낸 글자 뒤로 번지는 빛
  const name = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 2.6), new THREE.MeshBasicMaterial({ map: tex.hallName, transparent: true, toneMapped: false, color: new THREE.Color(1.10, 1.1, 1.1) }));
  name.applyMatrix4(hp.m(0, 9.0, 0.08));
  scene.add(name);
  const plaqueW = 1.32, plaqueH = 0.44, u = 2.18, y = 2.55;
  b.put('steel', box(plaqueW + 0.04, plaqueH + 0.04, 0.08), hp.m(u, y, 0.044));
  const channel = new THREE.Mesh(new THREE.PlaneGeometry(plaqueW, plaqueH), signMat(tex.channel));
  channel.applyMatrix4(hp.m(u, y, 0.09));
  scene.add(channel);
  const channelQuad = hp.quad(u - plaqueW / 2, u + plaqueW / 2, y - plaqueH / 2, y + plaqueH / 2, 0.09);
  const w = 0.76, h = 1.14;
  const print = new THREE.PlaneGeometry(w, h);
  const ink = signMat(tex.shorts, 0.86);
  const shorts = SHORTS_POSTERS.map((s) => {
    const wall = new Place(s);
    b.put('steel', box(w + 0.06, h + 0.06, 0.075), wall.m(0, s.y, 0.038));
    const poster = new THREE.Mesh(print, ink);
    poster.applyMatrix4(wall.m(0, s.y, 0.08));
    scene.add(poster);
    return wall.quad(-w / 2, w / 2, s.y - h / 2, s.y + h / 2, 0.08);
  });
  const cp = places.get('cinema')!;
  const paint = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1 });
  const number = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.1), paint(tex.cinemaNumber));
  number.applyMatrix4(cp.m(4.1, 8.32, 0.025));
  scene.add(number);
  const mq = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.5), signMat(tex.marquee, 0.82));
  mq.applyMatrix4(cp.m(0, MARQUEE.y + 0.73, MARQUEE.d + 0.03));
  scene.add(mq);
  // 세로 간판: 두께 있는 상자의 양면에 글자판
  b.put('steel', box(0.16, 3.75, 1.0), cp.m(-8.55, 6.4, 0.6));
  for (const s of [1, -1]) {
    const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.6), signMat(tex.blade, 1.2));
    blade.applyMatrix4(cp.m(-8.55 + s * 0.09, 6.4, 0.6, (s * Math.PI) / 2));
    scene.add(blade);
  }
  const pq = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: tex.plaque, transparent: true, toneMapped: true }));
  pq.applyMatrix4(G.m(5.2, 9.3, 0.02));
  scene.add(pq);
  // 52번가 카드룸: 차양 위 붉은 네온(영문 이름), 위층 벽돌에 칠한 '52번가 카드룸'
  const fp = places.get('cafe')!;
  const chimney = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 6.2), paint(tex.chimney));
  chimney.applyMatrix4(fp.m(3.6, 14.4, -7.69));
  scene.add(chimney);
  const neon = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.0),
    new THREE.MeshBasicMaterial({ map: tex.neon, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.1, 1.1, 1.1), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  );
  neon.applyMatrix4(fp.m(0, 4.42, 0.07));
  scene.add(neon);
  b.put('steel', box(4.6, 0.05, 0.05), fp.m(0, 3.86, 0.05));
  const ghost = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.4),
    new THREE.MeshStandardMaterial({ map: tex.ghost, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  );
  ghost.applyMatrix4(fp.m(0, 6.15, 0.02));
  scene.add(ghost);
  // 따로 내건 것: 88번가 피아노홀 문 오른쪽 앞·12번가 재즈바 앞마당 입간판 둘씩, 극장 차양 위 큰 포스터 둘
  const features: FeatureOut[] = [];
  for (const f of tex.features) {
    const [kind, n] = f.key.split(':');
    const i = Number(n);
    const s = kind === 'bar-stand' ? BAR_STANDS[i] : kind === 'stand' ? HALL_STANDS[i] : undefined;
    if (s) {
      const L = Math.hypot(s.face.x, s.face.z);
      const SP = new Place({ x: s.x, z: s.z, nx: s.face.x / L, nz: s.face.z / L });
      const { w, h, head, foot, bottom } = STAND;
      const H = h + head + foot;
      // 쇠 틀과 두 다리(바닥에 넓은 발), 앞바닥에 번진 빛
      b.put('steel', box(w + 0.07, H + 0.07, 0.045), SP.m(0, bottom + H / 2, -0.026));
      for (const sx of [-1, 1]) {
        b.put('steel', box(0.035, bottom + 0.02, 0.035), SP.m(sx * (w / 2 - 0.05), (bottom + 0.02) / 2, -0.026));
        b.put('steel', box(0.06, 0.025, 0.46), SP.m(sx * (w / 2 - 0.05), 0.0125, -0.026));
      }
      b.put('pool', glowQuad(1.3, 1.1, SOFT, 0.3, true), SP.m(0, 0.02, 0.45));
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, H), new THREE.MeshBasicMaterial({ map: f.map, toneMapped: true, color: new THREE.Color(0.92, 0.92, 0.92) }));
      mesh.applyMatrix4(SP.m(0, bottom + H / 2, 0.002));
      scene.add(mesh);
      const mw = w * 0.3,
        mh = mw * STUB_ASPECT;
      const markMatrix = SP.m(w / 2 - mw * 0.34, bottom + foot + h - mh * 0.36, 0.008)
        .multiply(new THREE.Matrix4().makeRotationZ(-0.14))
        .multiply(new THREE.Matrix4().makeScale(mw, mh, 1));
      features.push({ ...f, mesh: mesh as FeatureOut['mesh'], markMatrix, watchedMark: null, quad: SP.quad(-w / 2, w / 2, bottom, bottom + H, 0.002), base: 0.92 });
    } else if (kind === 'bill' && BILLBOARD.u[i] !== undefined) {
      const P = places.get('cinema')!;
      const u = BILLBOARD.u[i],
        { y, w, h } = BILLBOARD;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: f.map, toneMapped: true }));
      mesh.applyMatrix4(P.m(u, y, 0.145));
      scene.add(mesh);
      const mw = w * 0.24,
        mh = mw * STUB_ASPECT;
      const markMatrix = P.m(u + w / 2 - mw * 0.34, y + h / 2 - mh * 0.34, 0.155)
        .multiply(new THREE.Matrix4().makeRotationZ(-0.14))
        .multiply(new THREE.Matrix4().makeScale(mw, mh, 1));
      features.push({ ...f, mesh: mesh as FeatureOut['mesh'], markMatrix, watchedMark: null, quad: P.quad(u - w / 2, u + w / 2, y - h / 2, y + h / 2, 0.145), base: 1 });
    }
  }
  // 12번가 재즈바: 문 위 음표 네온, 남쪽 JAZZ 세로 간판, 처마 띠 아래 바랜 음반점 간판
  const bp = places.get('bar')!;
  const bn = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshBasicMaterial({ map: tex.barNeon, transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.1, 1.1, 1.1), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  );
  bn.applyMatrix4(bp.m(0, 4.62, 0.11));
  scene.add(bn);
  b.put('steel', box(0.16, 2.9, 0.95), bp.m(-4.3, 5.05, 0.6));
  for (const y of [3.75, 6.35]) b.put('steel', box(0.05, 0.05, 0.2), bp.m(-4.3, y, 0.05));
  for (const s of [1, -1]) {
    const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 2.78), signMat(tex.barBlade, 1.15));
    blade.applyMatrix4(bp.m(-4.3 + s * 0.09, 5.05, 0.6, (s * Math.PI) / 2));
    scene.add(blade);
    b.put('pool', glowQuad(1.6, 3.4, new THREE.Color('#6fd6ff'), 0.12, false), bp.m(-4.3 + s * 0.12, 5.05, 0.6, (s * Math.PI) / 2));
  }
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.78),
    new THREE.MeshStandardMaterial({ map: tex.barGhost, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  );
  bg.applyMatrix4(bp.m(0, 5.62, 0.02));
  scene.add(bg);
  // 화단 식물이 받는 빛(볼라드·창·띠 조명)
  const plantLights = [
    ...bl.map(([x, z]) => ({ x, y: 0.8, z, k: 1 })),
    { x: 0, y: 2, z: -22, k: 3 },
    { x: 3.3, y: 2, z: 7, k: 1.6 },
    { x: -4.5, y: 1, z: 11, k: 2 },
    { x: SCULPTURE.x, y: 0.5, z: SCULPTURE.z, k: 1.4 },
    { x: 16.6, y: 1.6, z: -12, k: 2.2 },
    // 12번가 재즈바 앞마당과 아치 창(화단 너머)
    { x: -16.4, y: 2.4, z: -12, k: 2 },
    ...[-1, 1].map((s) => ({ x: -17.6, y: 1.8, z: -12 - s * BAR.window.u, k: 1.6 })),
  ];
  await checkpoint();
  const props = buildProps(b, scene, { hall: hp, bar: bp, cinema: cp, gallery: G, cafe: fp }, bl, tex.props, high);
  plantLights.push(...props.plantLights);
  return { channel: channelQuad, hallBanner: props.hallBanner, shorts, highlights: props.highlights, chalkLines: props.chalkLines, posters: ps, features, doors: ds, signs, signHighlight, plantLights, lamps, shadowLights: props.lights };
}
