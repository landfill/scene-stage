// 24번가 극장 1층 로비와 2층으로 가는 계단(#46): 거리의 문을 지나 상영관 문까지 걸어가는 길.
// 들어서면 왼쪽에 매표소, 오른쪽에 매점, 가운데에 붉은 천을 깐 계단이 있다. 계단참의 큰 포스터(고른 작품)를 보고 오른쪽으로 꺾어
// 한 번 더 오르면 2층 상영관 문이다. 걷는 동안 작품과 상영관을 준비하므로 기다리는 시간이 로비를 지나는 시간이 된다.
// 걷기는 저절로 나아가고 언제든 건너뛰어도 된다(skip). 좌표: 문이 +z, 안쪽이 -z, 상영관 문이 +x. 단위는 미터.
import * as THREE from 'three';
import type { StreetTime } from './local-time';
import { Batch, at, box, glowQuad, panel, quadGeo, wall, type Tile } from './kit';
import { yawToward } from './layout';
import { STRIDE, roomMats, type RoomCtx } from './rooms';

const EYE = 1.62;
/** 평면: 계단 두 번(각 10단), 계단참, 2층 복도. rise는 한 번에 오르는 높이 */
export const LOBBY = {
  x0: -5.4,
  x1: 6.4,
  front: 7.4,
  height: 6.7,
  /** 매표소 벽과 매점·발코니 앞면 */
  face: -1.0,
  back: -4.8,
  rise: 1.7,
  steps: 10,
  run: 0.3,
  /** 첫 계단: x -half..half, z from에서 -z로. 계단참은 back까지 */
  first: { half: 1.25, from: 0.9 },
  /** 둘째 계단: x from에서 +x로, z는 계단참과 같다 */
  second: { from: 1.25 },
  /** 상영관 문이 난 벽 */
  end: 8.4,
};
const FLIGHT = LOBBY.steps * LOBBY.run;
const LANDING = LOBBY.first.from - FLIGHT;
const UP = LOBBY.rise * 2;
const HALL = LOBBY.second.from + FLIGHT;
/** 둘째 계단과 상영관 문의 가운데 */
const AISLE = (LANDING + LOBBY.back) / 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 바닥 높이. 계단은 단 대신 비탈로 본다(눈높이가 단마다 튀지 않게) */
export function lobbyFloor(x: number, z: number) {
  const a = clamp01((LOBBY.first.from + LOBBY.run / 2 - z) / FLIGHT) * LOBBY.rise;
  return z > LANDING ? a : LOBBY.rise + clamp01((x - LOBBY.second.from + LOBBY.run / 2) / FLIGHT) * LOBBY.rise;
}

/** 걷는 길(바닥 위 점들). 마지막 점은 상영관 문을 막 지난 자리 */
const TRAIL = new THREE.CatmullRomCurve3(
  (
    [
      [1.0, 6.8],
      [0.7, 4.6],
      [0.15, 2.3],
      [0, 0.6],
      [0, -1.5],
      [0.22, -2.75],
      [1.15, AISLE],
      [2.7, AISLE],
      [4.6, AISLE],
      [LOBBY.end - 0.55, AISLE],
    ] as const
  ).map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'centripetal',
);
const TRAIL_LENGTH = TRAIL.getLength();
/** 걷는 빠르기(m/s, 바닥 위 거리): 평지, 계단 */
const PACE = { flat: 3.1, stairs: 2.1 };

export interface Step {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
}
const trailAt = (s: number) => {
  const over = s - TRAIL_LENGTH;
  const p = TRAIL.getPointAt(clamp01(s / TRAIL_LENGTH));
  if (over > 0) p.x += over; // 끝을 지나면 문 안쪽으로 곧게
  return p;
};
/** 걸은 거리 s에서의 눈: 1.9m 앞을 보며 걷고, 들어서면서 매표소를 한 번 돌아본다 */
export function lobbyEye(s: number): Step {
  const p = trailAt(s);
  // 비탈의 꺾이는 자리를 앞뒤로 고르게 한다
  const y = [-0.36, -0.18, 0, 0.18, 0.36].reduce((sum, d) => {
    const q = trailAt(Math.max(0, s + d));
    return sum + lobbyFloor(q.x, q.z);
  }, 0) / 5;
  const q = trailAt(s + 1.9);
  const glance = 0.34 * Math.exp(-(((s - 1.7) / 1.0) ** 2));
  const climb = (lobbyFloor(q.x, q.z) - lobbyFloor(p.x, p.z)) / 1.9;
  return { pos: new THREE.Vector3(p.x, y + EYE, p.z), yaw: yawToward(q.x - p.x, q.z - p.z) + glance, pitch: Math.atan(climb * 0.5) - 0.02 };
}
/** 시간표: 시각(초)마다 걸은 거리. 천천히 시작하고, 계단에서 느려진다 */
const TIMES = (() => {
  const n = 240;
  const out = [0];
  for (let i = 1; i <= n; i++) {
    const s = ((i - 0.5) / n) * TRAIL_LENGTH;
    const p = trailAt(s),
      q = trailAt(s + 0.3);
    const up = lobbyFloor(q.x, q.z) - lobbyFloor(p.x, p.z);
    const pace = (up > 0.02 ? PACE.stairs : PACE.flat) * Math.min(1, 0.35 + s / 0.9);
    out.push(out[i - 1] + TRAIL_LENGTH / n / pace);
  }
  return out;
})();
/** 문에서 상영관 문까지 걸리는 시간(초) */
export const LOBBY_SECONDS = TIMES[TIMES.length - 1];
export function lobbyDistance(t: number) {
  if (t >= LOBBY_SECONDS) return TRAIL_LENGTH;
  let i = 1;
  while (TIMES[i] < t) i++;
  const k = (t - TIMES[i - 1]) / (TIMES[i] - TIMES[i - 1]);
  return ((i - 1 + clamp01(k)) / (TIMES.length - 1)) * TRAIL_LENGTH;
}

export interface LobbyArt {
  /** 벽의 불 켜진 간판들 */
  office: THREE.Texture;
  snack: THREE.Texture;
  hall: THREE.Texture;
  now: THREE.Texture;
  /** 매표소 위 상영작 글판 */
  board: THREE.Texture;
}

export class Lobby {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
  needsRender = true;
  onStep?: () => void;
  /** 상영관 문을 열고 들어설 때(어두워지기 시작할 때) */
  onDoor?: () => void;
  private poster: THREE.MeshBasicMaterial;
  private sides: THREE.MeshBasicMaterial[] = [];
  private doors: THREE.Group[] = [];
  private bulbs: THREE.InstancedMesh;
  private day: THREE.PointLight;
  private t = 0;
  private stride = 0;
  private walked = 0;
  private opened = false;
  private done: ((how: 'end' | 'skip') => void) | null = null;

  constructor(ctx: RoomCtx, art: LobbyArt) {
    const { scene } = this;
    const R = roomMats(ctx);
    const L = LOBBY;
    const lit = (map: THREE.Texture | null, k = 1) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k) });
    const mats: Record<string, THREE.Material> = {
      ...R.mats,
      // 벽은 화면을 넓게 덮어 난반사만 셈한다(booth.ts와 같은 이유)
      ochre: new THREE.MeshLambertMaterial({ color: '#8d7459' }),
      cream: new THREE.MeshLambertMaterial({ color: '#cfc2aa' }),
      walnut: new THREE.MeshLambertMaterial({ color: '#4a2a18' }),
      walnutDark: new THREE.MeshLambertMaterial({ color: '#2c180e' }),
      runner: new THREE.MeshLambertMaterial({ color: '#8c1a26' }),
      padded: new THREE.MeshStandardMaterial({ color: '#7a1420', roughness: 0.5, envMapIntensity: 0.9 }),
      stone: new THREE.MeshLambertMaterial({ color: '#b9a98f' }),
      glowIn: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdca6').multiplyScalar(1.15) }),
      popcorn: new THREE.MeshLambertMaterial({ color: '#f4dc92', emissive: '#7a5a1c' }),
      tealTile: new THREE.MeshLambertMaterial({ color: '#2f6f6a' }),
      hush: new THREE.MeshBasicMaterial({ color: '#07070c' }),
      porthole: new THREE.MeshBasicMaterial({ color: '#1b2440' }),
      nosing: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb870').multiplyScalar(0.8) }),
    };
    const b = new Batch(mats);
    const m1: Tile = [1, 1];
    const half = L.first.half;

    // ── 껍데기: 바닥, 천장, 벽 ──
    b.put('polished', panel(L.x1 - L.x0, L.front - L.face + 2, [2.4, 1.2]).rotateX(-Math.PI / 2), at((L.x0 + L.x1) / 2, 0, (L.front + L.face - 2) / 2));
    b.put('cream', panel(L.end - L.x0, L.front - L.back).rotateX(Math.PI / 2), at((L.end + L.x0) / 2, L.height, (L.front + L.back) / 2));
    b.put('ochre', panel(L.front - L.face, L.height), at(L.x0, L.height / 2, (L.front + L.face) / 2, Math.PI / 2));
    b.put('ochre', panel(L.front - L.face, L.height), at(L.x1, L.height / 2, (L.front + L.face) / 2, -Math.PI / 2));
    b.put('ochre', panel(L.end - L.x0, L.height), at((L.end + L.x0) / 2, L.height / 2, L.back));
    b.put('ochre', panel(L.end - L.x1, L.height), at((L.end + L.x1) / 2, L.height / 2, L.face, Math.PI));
    b.put('walnutDark', panel(L.x1 - L.x0, L.height), at((L.x0 + L.x1) / 2, L.height / 2, L.front, Math.PI));
    // 옆벽 아래: 세로 나무 살(거리에서 문 너머로 보이는 로비와 같은 살)
    for (const [x, s] of [[L.x0, 1], [L.x1, -1]] as const) {
      b.put('walnutDark', panel(L.front - L.face, 1.25), at(x + s * 0.01, 0.625, (L.front + L.face) / 2, (s * Math.PI) / 2));
      for (let z = L.face + 0.12; z < L.front; z += 0.24) b.put('walnut', box(0.05, 1.22, 0.12), at(x + s * 0.03, 0.61, z));
      b.put('bronze', box(0.05, 0.035, L.front - L.face), at(x + s * 0.03, 1.26, (L.front + L.face) / 2));
    }

    // ── 왼쪽: 매표소. 벽을 뚫은 창 안이 밝다 ──
    const lw = -half - L.x0;
    const win = { x: 0.95, y: 1.05, w: 2.3, h: 1.15 };
    b.put('ochre', wall(lw, L.height, [win], m1, 0.24), at(L.x0, 0, L.face));
    const ox = L.x0 + win.x + win.w / 2;
    b.put('glowIn', panel(win.w, win.h), at(ox, win.y + win.h / 2, L.face - 0.7));
    b.put('cream', panel(win.w, 0.7).rotateX(-Math.PI / 2), at(ox, win.y + 0.001, L.face - 0.35));
    for (const dx of [-0.72, 0, 0.72]) {
      // 창 안쪽 선반의 입장권 두루마리와 자리표
      b.put('walnut', box(0.5, 0.03, 0.2), at(ox + dx, win.y + 0.72, L.face - 0.6));
      for (let k = 0; k < 3; k++) b.put(k === 1 ? 'tealTile' : 'runner', new THREE.CylinderGeometry(0.055, 0.055, 0.1, 16), at(ox + dx - 0.15 + k * 0.15, win.y + 0.79, L.face - 0.6));
    }
    for (const dx of [-win.w / 6, win.w / 6]) b.put('bronze', box(0.035, win.h, 0.05), at(ox + dx, win.y + win.h / 2, L.face));
    b.put('walnut', box(win.w + 0.5, 0.9, 0.12), at(ox, 0.55, L.face + 0.06));
    for (let x = -1.25; x <= 1.26; x += 0.25) b.put('walnutDark', box(0.02, 0.86, 0.01), at(ox + x, 0.55, L.face + 0.125));
    b.put('stone', box(win.w + 0.6, 0.06, 0.36), at(ox, win.y - 0.02, L.face + 0.14));
    for (const s of [-1, 1]) b.put('bronze', box(0.05, win.h + 0.05, 0.06), at(ox + s * (win.w / 2 + 0.025), win.y + win.h / 2, L.face + 0.02));
    b.put('bronze', box(win.w + 0.1, 0.05, 0.06), at(ox, win.y + win.h + 0.025, L.face + 0.02));
    b.put('pool', glowQuad(4.4, 2.6, new THREE.Color('#ffd9a0'), 0.5, true), at(ox, 0.012, L.face + 0.9));

    // ── 오른쪽: 매점, 그 위는 2층 발코니 ──
    const rw = L.x1 - half;
    const rx = (half + L.x1) / 2;
    const nook = { x: 0.7, y: 1.02, w: rw - 1.4, h: 1.35 };
    b.put('ochre', wall(rw, UP - 0.28, [nook], m1, 0.24), at(half, 0, L.face));
    b.put('tealTile', panel(nook.w, nook.h), at(rx, nook.y + nook.h / 2, L.face - 0.62));
    b.put('walnut', box(nook.w, 0.03, 0.24), at(rx, nook.y + 0.82, L.face - 0.5));
    for (let i = 0; i < 15; i++) {
      // 병과 종이잔
      const x = rx - nook.w / 2 + 0.25 + i * ((nook.w - 0.5) / 14);
      if (i % 3 === 2) b.put('padded', new THREE.CylinderGeometry(0.06, 0.045, 0.17, 14), at(x, nook.y + 0.92, L.face - 0.5));
      else b.put(i % 2 ? 'bronze' : 'glowIn', new THREE.CylinderGeometry(0.03, 0.04, 0.2 + (i % 4) * 0.02, 12), at(x, nook.y + 0.94, L.face - 0.5));
    }
    b.put('walnut', box(nook.w + 0.5, 1.0, 0.62), at(rx, 0.5, L.face + 0.34));
    for (let x = -nook.w / 2; x <= nook.w / 2; x += 0.28) b.put('walnutDark', box(0.03, 0.92, 0.012), at(rx + x, 0.5, L.face + 0.656));
    b.put('stone', box(nook.w + 0.6, 0.055, 0.74), at(rx, 1.03, L.face + 0.36));
    // 팝콘 기계: 불 켜진 유리 상자에 수북이
    const px = rx - 0.75;
    b.put('padded', box(0.74, 0.16, 0.46), at(px, 1.14, L.face + 0.3));
    b.put('padded', box(0.78, 0.14, 0.5), at(px, 1.92, L.face + 0.3));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.put('bronze', box(0.025, 0.64, 0.025), at(px + sx * 0.35, 1.53, L.face + 0.3 + sz * 0.21));
    b.put('glowIn', box(0.6, 0.02, 0.36), at(px, 1.84, L.face + 0.3));
    for (let i = 0; i < 90; i++) {
      const a = i * 2.399,
        r = 0.028 * Math.sqrt(i);
      b.put('popcorn', new THREE.IcosahedronGeometry(0.034 + (i % 3) * 0.006, 0), at(px + Math.cos(a) * r * 1.15, 1.25 + 0.2 * (1 - i / 90) + (i % 4) * 0.012, L.face + 0.3 + Math.sin(a) * r * 0.68, a));
    }
    b.put('glass', box(0.7, 0.6, 0.42), at(px, 1.53, L.face + 0.3));
    for (let k = 0; k < 4; k++) b.put(k % 2 ? 'padded' : 'cream', new THREE.CylinderGeometry(0.075, 0.055, 0.19, 16), at(px + 0.75 + k * 0.2, 1.155, L.face + 0.42));
    b.put('pool', glowQuad(5.6, 2.8, new THREE.Color('#ffd9a0'), 0.45, true), at(rx, 0.012, L.face + 1.3));

    // ── 2층 바닥(발코니와 복도)과 난간 ──
    const slab = (x0: number, x1: number, z0: number, z1: number) => {
      b.put('walnut', box(x1 - x0, 0.28, z1 - z0), at((x0 + x1) / 2, UP - 0.141, (z0 + z1) / 2));
      b.put('runner', panel(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), at((x0 + x1) / 2, UP + 0.002, (z0 + z1) / 2));
    };
    slab(half, L.end, LANDING, L.face);
    slab(HALL, L.end, L.back, LANDING);
    b.put('bronze', box(rw, 0.06, 0.03), at(rx, UP - 0.03, L.face + 0.02));
    const rail = (a: THREE.Vector3, c: THREE.Vector3, gap = 0.16) => {
      const d = new THREE.Vector3().subVectors(c, a);
      const len = d.length();
      const bar = (r: number, y: number) => b.put(
        'bronze',
        new THREE.CylinderGeometry(r, r, len, 10)
          .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
          .translate((a.x + c.x) / 2, (a.y + c.y) / 2 + y, (a.z + c.z) / 2),
      );
      bar(0.03, 0.96);
      bar(0.014, 0.14);
      const n = Math.max(2, Math.round(len / gap));
      for (let i = 0; i <= n; i++) {
        const p = a.clone().lerp(c, i / n);
        const post = i === 0 || i === n;
        b.put(post ? 'bronze' : 'steel', box(post ? 0.05 : 0.016, post ? 1.0 : 0.84, post ? 0.05 : 0.016), at(p.x, p.y + (post ? 0.5 : 0.54), p.z));
      }
    };
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    rail(v(half + 0.03, UP, L.face - 0.05), v(L.x1, UP, L.face - 0.05));
    rail(v(half + 0.03, UP, LANDING + 0.05), v(half + 0.03, UP, L.face - 0.05));
    rail(v(half + 0.03, UP, LANDING + 0.05), v(HALL, UP, LANDING + 0.05));

    // ── 계단 ──
    const tread = L.rise / L.steps;
    for (let i = 0; i < L.steps; i++) {
      const y = tread * (i + 1);
      const z = L.first.from - L.run * (i + 0.5);
      b.put('walnut', box(half * 2, y, L.run), at(0, y / 2, z));
      b.put('runner', box(1.7, 0.012, L.run + 0.012), at(0, y + 0.006, z));
      b.put('runner', box(1.7, tread, 0.012), at(0, y - tread / 2, z + L.run / 2 + 0.006));
      b.put('nosing', box(half * 2 - 0.1, 0.012, 0.012), at(0, y - 0.012, z + L.run / 2 + 0.014));
      const x = L.second.from + L.run * (i + 0.5);
      const top = L.rise + y;
      const depth = LANDING - L.back;
      b.put('walnut', box(L.run, top, depth), at(x, top / 2, AISLE));
      b.put('runner', box(L.run + 0.012, 0.012, 1.7), at(x, top + 0.006, AISLE));
      b.put('runner', box(0.012, tread, 1.7), at(x - L.run / 2 - 0.006, top - tread / 2, AISLE));
      b.put('nosing', box(0.012, 0.012, depth - 0.1), at(x - L.run / 2 - 0.014, top - 0.012, AISLE));
    }
    b.put('walnut', box(half * 2, L.rise, LANDING - L.back), at(0, L.rise / 2, AISLE));
    b.put('runner', panel(half * 2, LANDING - L.back).rotateX(-Math.PI / 2), at(0, L.rise + 0.004, AISLE));
    // 계단 양옆 벽과 벽 난간
    b.put('ochre', panel(L.face - L.back, L.height), at(-half, L.height / 2, (L.face + L.back) / 2, Math.PI / 2));
    b.put('ochre', panel(L.face - LANDING, UP), at(half, UP / 2, (L.face + LANDING) / 2, -Math.PI / 2));
    rail(v(-half + 0.08, 0, L.first.from + 0.1), v(-half + 0.08, L.rise, LANDING), 0.3);
    rail(v(half - 0.08, 0, L.first.from + 0.1), v(half - 0.08, L.rise, LANDING), 0.3);
    rail(v(L.second.from, L.rise, L.back + 0.08), v(HALL, UP, L.back + 0.08), 0.3);
    // 계단과 2층 복도 벽 아래: 바닥을 따라 오르는 나무 판과 그 위의 놋쇠 띠
    const dado = (a: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, h = 1.0) => {
      const lift = (p: THREE.Vector3, y: number, d: number) => p.clone().addScaledVector(n, d).setY(p.y + y);
      b.put('walnut', quadGeo([lift(a, 0, 0.012), lift(c, 0, 0.012), lift(c, h, 0.012), lift(a, h, 0.012)], n));
      b.put('bronze', quadGeo([lift(a, h, 0.02), lift(c, h, 0.02), lift(c, h + 0.035, 0.02), lift(a, h + 0.035, 0.02)], n));
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      for (let i = 1; i * 0.3 < len; i++) {
        const p = a.clone().lerp(c, (i * 0.3) / len);
        b.put('walnutDark', box(Math.abs(n.z) ? 0.02 : 0.012, h - 0.06, Math.abs(n.z) ? 0.012 : 0.02), at(p.x + n.x * 0.014, p.y + h / 2, p.z + n.z * 0.014));
      }
    };
    const inX = v(1, 0, 0),
      inZ = v(0, 0, 1);
    const faceY = lobbyFloor(0, L.face);
    dado(v(-half, faceY, L.face), v(-half, L.rise, LANDING), inX);
    dado(v(-half, L.rise, LANDING), v(-half, L.rise, L.back), inX);
    dado(v(half, faceY, L.face), v(half, L.rise, LANDING), v(-1, 0, 0));
    dado(v(-half, L.rise, L.back), v(L.second.from, L.rise, L.back), inZ, 0.62);
    dado(v(L.second.from, L.rise, L.back), v(HALL, UP, L.back), inZ);
    dado(v(HALL, UP, L.back), v(L.end, UP, L.back), inZ);
    dado(v(L.end, UP, L.back), v(L.end, UP, AISLE - 1.0), v(-1, 0, 0));
    dado(v(L.end, UP, AISLE + 1.0), v(L.end, UP, L.face), v(-1, 0, 0));
    // 문에서 계단까지 깐 붉은 천
    b.put('runner', box(1.9, 0.016, L.front - L.first.from), at(0, 0.008, (L.front + L.first.from) / 2));
    for (const s of [-1, 1]) b.put('bronze', box(0.03, 0.018, L.front - L.first.from), at(s * 0.93, 0.009, (L.front + L.first.from) / 2));

    // ── 계단참의 큰 포스터: 고른 작품. 둘레에 전구를 두른다 ──
    const PO = { w: 1.62, h: 2.43, x: 0, y: L.rise + 1.95, z: L.back + 0.07 };
    this.poster = lit(null, 0.95);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(PO.w, PO.h), this.poster);
    face.position.set(PO.x, PO.y, PO.z + 0.012);
    scene.add(face);
    b.put('walnutDark', box(PO.w + 0.34, PO.h + 0.34, 0.1), at(PO.x, PO.y, PO.z - 0.045));
    b.put('bronze', box(PO.w + 0.06, PO.h + 0.06, 0.02), at(PO.x, PO.y, PO.z));
    const ring: THREE.Vector3[] = [];
    const [bw, bh] = [PO.w / 2 + 0.1, PO.h / 2 + 0.1];
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) ring.push(v(PO.x - bw + (2 * bw * i) / 10, PO.y + s * bh, PO.z + 0.03));
    for (let i = 1; i < 15; i++) for (const s of [-1, 1]) ring.push(v(PO.x + s * bw, PO.y - bh + (2 * bh * i) / 15, PO.z + 0.03));
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), ring.length);
    ring.forEach((p, i) => this.bulbs.setMatrixAt(i, new THREE.Matrix4().setPosition(p)));
    this.bulbs.computeBoundingSphere();
    scene.add(this.bulbs);
    b.put('pool', glowQuad(4.6, 5.4, new THREE.Color('#ffc98a'), 0.42, false), at(PO.x, PO.y, L.back + 0.014));

    // ── 불 켜진 간판과 상영작 글판 ──
    const sign = (map: THREE.Texture, w: number, h: number, m: THREE.Matrix4, k = 1.05) => {
      b.put('walnutDark', box(w + 0.08, h + 0.08, 0.1), m.clone().multiply(at(0, 0, -0.056)));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit(map, k));
      face.applyMatrix4(m);
      scene.add(face);
    };
    sign(art.office, 1.5, 0.36, at(ox, 2.6, L.face + 0.12));
    sign(art.board, 2.7, 1.62, at(ox, 3.95, L.face + 0.12), 0.95);
    sign(art.snack, 1.5, 0.36, at(rx, 2.68, L.face + 0.12));
    sign(art.now, 1.1, 0.25, at(PO.x, PO.y + PO.h / 2 + 0.36, PO.z + 0.06));
    sign(art.hall, 2.0, 0.4, at(L.end - 0.12, UP + 2.76, AISLE, -Math.PI / 2), 1.1);

    // ── 양옆 벽의 다른 상영작 포스터 ──
    for (const [x, y, z, ry] of [[L.x0 + 0.06, 2.35, 3.2, Math.PI / 2], [L.x1 - 0.06, 2.35, 3.2, -Math.PI / 2], [HALL + 1.7, UP + 1.62, L.back + 0.06, 0]] as const) {
      const mat = lit(null, 0.85);
      this.sides.push(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5), mat);
      mesh.applyMatrix4(at(x, y, z, ry).multiply(at(0, 0, 0.02)));
      scene.add(mesh);
      b.put('bronze', box(1.1, 1.6, 0.06), at(x, y, z, ry).multiply(at(0, 0, -0.015)));
      b.put('pool', glowQuad(2.8, 3.4, new THREE.Color('#ffc98a'), 0.3, false), at(x, y, z, ry).multiply(at(0, 0, -0.045)));
    }

    // ── 상영관 문: 누빈 붉은 가죽에 둥근 창 둘. 다가서면 안으로 열린다 ──
    const D = { w: 0.92, h: 2.35 };
    for (const [z0, z1] of [[L.back, AISLE - D.w], [AISLE + D.w, L.face]]) b.put('ochre', panel(z1 - z0, L.height - UP), at(L.end, (L.height + UP) / 2, (z0 + z1) / 2, -Math.PI / 2));
    b.put('ochre', panel(D.w * 2, L.height - UP - D.h), at(L.end, (L.height + UP + D.h) / 2, AISLE, -Math.PI / 2));
    for (const s of [-1, 1]) b.put('bronze', box(0.14, D.h + 0.08, 0.08), at(L.end, UP + D.h / 2 + 0.04, AISLE + s * (D.w + 0.04)));
    b.put('bronze', box(0.14, 0.08, D.w * 2 + 0.16), at(L.end, UP + D.h + 0.04, AISLE));
    // 문 너머: 어두운 상영관 통로 끝에 스크린 빛이 어린다
    b.put('hush', new THREE.BoxGeometry(3, D.h + 0.6, D.w * 2 + 0.8).scale(-1, 1, 1), at(L.end + 1.52, UP + D.h / 2 + 0.2, AISLE));
    b.put('pool', glowQuad(2.5, 2.7, new THREE.Color('#7f9cff'), 0.16, false), at(L.end + 2.95, UP + 1.36, AISLE, -Math.PI / 2));
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(L.end, UP, AISLE + s * D.w);
      const leaf = new Batch(mats);
      // 문짝의 안쪽 끝이 -s 방향
      leaf.put('padded', box(0.06, D.h, D.w - 0.012), at(0, D.h / 2, (-s * D.w) / 2));
      for (let r = 0; r < 7; r++) for (let c = 0; c < 4; c++) {
        const y = 0.28 + r * 0.29,
          z = -s * (0.13 + c * 0.22);
        if (Math.hypot(y - 1.55, z + (s * D.w) / 2) > 0.27) leaf.put('bronze', new THREE.SphereGeometry(0.014, 8, 6), at(-0.032, y, z));
      }
      leaf.put('bronze', new THREE.TorusGeometry(0.2, 0.024, 10, 32), at(-0.032, 1.55, (-s * D.w) / 2, Math.PI / 2));
      leaf.put('porthole', new THREE.CircleGeometry(0.19, 28), at(-0.034, 1.55, (-s * D.w) / 2, -Math.PI / 2));
      leaf.put('bronze', box(0.05, 0.5, 0.035), at(-0.07, 1.08, -s * (D.w - 0.1)));
      leaf.put('bronze', box(0.012, 0.24, D.w - 0.06), at(-0.034, 0.14, (-s * D.w) / 2));
      leaf.build(g);
      g.userData.side = s;
      this.doors.push(g);
      scene.add(g);
    }
    // 문 양옆 벽등과 줄 세우는 붉은 끈
    for (const s of [-1, 1]) {
      b.put('houseLamp', box(0.09, 0.36, 0.14), at(L.end - 0.05, UP + 1.9, AISLE + s * 1.42));
      b.put('houseWash', glowQuad(1.1, 2.4, new THREE.Color('#ffc890'), 0.7, false), at(L.end - 0.01, UP + 2.1, AISLE + s * 1.42, -Math.PI / 2));
      for (const x of [L.end - 1.0, L.end - 2.3]) {
        b.put('bronze', new THREE.CylinderGeometry(0.022, 0.022, 0.94, 12), at(x, UP + 0.47, AISLE + s * 1.12));
        b.put('bronze', new THREE.CylinderGeometry(0.13, 0.15, 0.03, 20), at(x, UP + 0.017, AISLE + s * 1.12));
        b.put('bronze', new THREE.SphereGeometry(0.036, 12, 10), at(x, UP + 0.96, AISLE + s * 1.12));
      }
      b.put('padded', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(L.end - 1.0, UP + 0.88, AISLE + s * 1.12), v(L.end - 1.65, UP + 0.66, AISLE + s * 1.12), v(L.end - 2.3, UP + 0.88, AISLE + s * 1.12)]), 16, 0.02, 8));
    }

    // ── 천장: 다운라이트와 매단 등 셋 ──
    for (let x = L.x0 + 1; x < L.x1; x += 1.9) for (const z of [0.6, 2.6, 4.6, 6.4]) b.put('houseLamp', new THREE.CircleGeometry(0.09, 16).rotateX(Math.PI / 2), at(x, L.height - 0.004, z));
    for (const [x, z, y] of [[-2.0, 2.6, 4.7], [0.4, 3.4, 5.1], [2.7, 2.6, 4.7]]) {
      b.put('bronze', new THREE.CylinderGeometry(0.008, 0.008, L.height - y, 6), at(x, (L.height + y) / 2, z));
      b.put('glowIn', new THREE.SphereGeometry(0.24, 24, 16), at(x, y - 0.2, z));
      b.put('bronze', new THREE.CylinderGeometry(0.1, 0.13, 0.08, 20), at(x, y + 0.03, z));
      b.put('bronze', new THREE.TorusGeometry(0.245, 0.012, 8, 32).rotateX(Math.PI / 2), at(x, y - 0.2, z));
    }
    for (const x of [HALL + 0.6, HALL + 2.6]) b.put('houseLamp', new THREE.CircleGeometry(0.09, 16).rotateX(Math.PI / 2), at(x, L.height - 0.004, AISLE));

    b.build(scene);
    // ── 등: 로비, 계단참, 2층 복도, 거리에서 드는 빛 ──
    const hemi = new THREE.HemisphereLight('#ffe9cc', '#4a3226', 0.9);
    scene.add(hemi);
    const point = (c: string, k: number, x: number, y: number, z: number, d: number) => {
      const l = new THREE.PointLight(c, k, d, 1.6);
      l.position.set(x, y, z);
      scene.add(l);
      return l;
    };
    point('#ffd9ac', 27, 0.4, 4.3, 3.2, 14);
    point('#ffd2a0', 10, 0.3, 5.2, -2.7, 7);
    point('#ffd2a0', 8, HALL + 1.2, 5.5, AISLE + 0.2, 8);
    this.day = point('#9dd5ff', 0, 0.4, 2.4, L.front - 0.5, 9);
    scene.environment = ctx.env;
    scene.environmentIntensity = 0.45;
    this.place(0);
  }

  /** 이번에 볼 작품의 포스터를 계단참에, 나머지를 양옆 벽에 건다 */
  show(poster: THREE.Texture | null, others: THREE.Texture[]) {
    this.poster.map = poster;
    this.poster.needsUpdate = true;
    this.sides.forEach((m, i) => {
      m.map = others.length ? others[i % others.length] : null;
      m.needsUpdate = true;
    });
    this.needsRender = true;
  }

  setDaylight({ day, dawn, dusk }: StreetTime) {
    this.day.color.set('#9dd5ff').lerp(new THREE.Color('#ff9960'), Math.min(1, dawn + dusk));
    this.day.intensity = 9 * day;
    this.needsRender = true;
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 72 : aspect < 1.25 ? 62 : 54;
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
  }

  /** 문에서 상영관 문까지 걷는다. 끝까지 갔으면 'end', 건너뛰었으면 'skip' */
  walk() {
    this.finish('skip');
    this.t = this.walked = this.stride = 0;
    this.opened = false;
    this.place(0);
    return new Promise<'end' | 'skip'>((ok) => (this.done = ok));
  }
  skip() {
    this.finish('skip');
  }
  private finish(how: 'end' | 'skip') {
    const done = this.done;
    this.done = null;
    done?.(how);
  }

  /** 매 프레임. 걷는 중이면 true */
  update(dt: number) {
    if (!this.done) return false;
    this.t += dt;
    const s = lobbyDistance(this.t);
    this.stride += s - this.walked;
    this.walked = s;
    if (this.stride >= STRIDE) {
      this.stride %= STRIDE;
      this.onStep?.();
    }
    this.place(this.t);
    if (!this.opened && this.t > LOBBY_SECONDS - 0.95) {
      this.opened = true;
      this.onDoor?.();
    }
    if (this.t >= LOBBY_SECONDS) this.finish('end');
    return true;
  }
  private place(t: number) {
    const s = lobbyDistance(t);
    const { pos, yaw, pitch } = lobbyEye(s);
    // 걸음마다 아주 조금 오르내린다
    pos.y += Math.sin((s / STRIDE) * Math.PI) ** 2 * 0.028;
    this.camera.position.copy(pos);
    this.camera.rotation.set(pitch, yaw, 0, 'YXZ');
    // 문은 두 걸음 앞에서 열리기 시작한다
    const k = clamp01((t - (LOBBY_SECONDS - 1.5)) / 1.1);
    const open = k * k * (3 - 2 * k) * 1.35;
    for (const g of this.doors) g.rotation.y = g.userData.side * open;
    // 포스터 둘레 전구가 차례로 밝아진다
    const c = new THREE.Color();
    for (let i = 0; i < this.bulbs.count; i++) this.bulbs.setColorAt(i, c.set('#ffd08a').multiplyScalar(Math.sin(i * 0.9 - t * 7) > 0.2 ? 2.1 : 0.9));
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    this.needsRender = true;
  }

  dispose() {
    this.finish('skip');
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
