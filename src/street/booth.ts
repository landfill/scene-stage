// 24번가 극장 2층 영사실의 집기: 앞벽(관람 창·영사 창), 35mm 영사기, 되감기 탁자, 필름 통 선반, 거리 쪽 창.
// 바깥 위층 창에서 보이는 방(textures.ts의 drawUpper('booth'))과 같은 물건을 놓는다: 은빛 필름 통, 두 릴 영사기, PROJECTION 표지.
// 극장 안(rooms.ts의 cinemaHall)과 같은 좌표를 쓴다: 스크린은 -z 쪽, 이 방은 객석 뒷벽(z 12) 너머 위층.
// 영사기의 두 릴은 상영한 만큼 필름이 위에서 아래로 옮겨 감긴다. 도는 빠르기도 감긴 두께를 따른다(얇을수록 빨리 돈다).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { at, box, glowQuad, panel, wall, type Batch, type Tile } from './kit';

/** 영사실 바닥 높이, 방의 범위, 관람 창과 영사 창(앞벽의 구멍) */
export const BOOTH = {
  floor: 7.7,
  height: 2.9,
  x0: -3.5,
  x1: 2.7,
  /** 앞벽의 방 쪽 면과 두께, 뒷벽 */
  front: 12.35,
  thick: 0.3,
  back: 18.2,
  /** 관람 창: 가운데 x, 너비, 바닥에서 잰 아랫변과 높이. 선 자리에서 스크린 네 변이 모두 창 안에 들어야 한다(작품 화면이 창턱을 덮지 않게) */
  view: { x: -0.4, w: 1.94, y: 0.58, h: 1.08 },
  /** 영사 창(영사기 렌즈 앞) */
  port: { x: 0.92, w: 0.32, y: 1.2, h: 0.3 },
  /** 릴의 반지름, 심에 감긴 필름의 가장 얇은·두꺼운 반지름 */
  reel: { r: 0.36, min: 0.09, max: 0.325 },
};

/** 필름이 흐르는 빠르기(m/s). 35mm 24fps는 0.456이지만 조금 느긋하게 돈다 */
const FILM_SPEED = 0.34;

/** 상영한 몫(0..1)에 따라 두 릴에 감긴 필름의 반지름: 감긴 넓이가 상영한 만큼 옮겨 간다 */
export function filmRadii(progress: number) {
  const { min, max } = BOOTH.reel;
  const p = Math.min(1, Math.max(0, progress));
  const r = (k: number) => Math.sqrt(min * min + (max * max - min * min) * k);
  return { supply: r(1 - p), takeup: r(p) };
}

export function boothMats(): Record<string, THREE.Material> {
  return {
    // 위는 바랜 크림, 아래는 허리까지 녹색 페인트(오래된 극장 뒷방).
    // 화면을 가장 넓게 덮는 벽·바닥은 광택이 없어 난반사만 셈한다: 상영 내내 릴이 돌아 계속 그리는 방이라 한 프레임을 싸게 그려야 한다
    boothCream: new THREE.MeshLambertMaterial({ color: '#a89c82' }),
    boothGreen: new THREE.MeshLambertMaterial({ color: '#3f5247' }),
    boothFloor: new THREE.MeshLambertMaterial({ color: '#3a2620' }),
    boothCeiling: new THREE.MeshLambertMaterial({ color: '#4a453b' }),
    tin: new THREE.MeshStandardMaterial({ color: '#b9b8b0', metalness: 0.78, roughness: 0.36, envMapIntensity: 1.5 }),
    enamel: new THREE.MeshStandardMaterial({ color: '#54645c', metalness: 0.25, roughness: 0.42, envMapIntensity: 1.1 }),
    film: new THREE.MeshStandardMaterial({ color: '#1d1210', metalness: 0.1, roughness: 0.3, envMapIntensity: 1.2 }),
    paper: new THREE.MeshLambertMaterial({ color: '#e6dcc4' }),
    // 창틀·액자: 결 무늬(판자 줄눈)가 없는 칠한 나무
    trim: new THREE.MeshLambertMaterial({ color: '#3b2116' }),
    // 관람 창 유리: 등이 비친 점이 번지지 않게 빛을 받지 않는 옅은 막으로만
    pane: new THREE.MeshBasicMaterial({ color: '#8fa6b8', transparent: true, opacity: 0.035, depthWrite: false }),
    cord: new THREE.MeshLambertMaterial({ color: '#0d0c0c' }),
  };
}

/** 구멍 다섯을 낸 둥근 판 두 장과 심: 필름 릴의 쇠 부분(축은 z) */
function reelGeo(r: number, gap = 0.05, seg = 20) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.25, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const parts: THREE.BufferGeometry[] = [-1, 1].map((k) => new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: seg }).translate(0, 0, (k * gap) / 2 - 0.003));
  parts.push(new THREE.CylinderGeometry(r * 0.17, r * 0.17, gap + 0.03, 20).rotateX(Math.PI / 2).toNonIndexed());
  return mergeGeometries(parts)!;
}
const filmGeo = (gap = 0.036) => new THREE.CylinderGeometry(1, 1, gap, 40).rotateX(Math.PI / 2);

/** 두 점을 잇는 가는 막대 */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a);
  return new THREE.CylinderGeometry(r, r, d.length(), seg)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface BoothFittings {
  /** 영사기 렌즈 끝과, 앞벽의 영사 창을 빠져나가는 자리 */
  lens: THREE.Vector3;
  out: THREE.Vector3;
  /** 상영한 몫에 맞춰 두 릴의 필름을 감고, dt초 동안 돈 만큼 돌린다(돌리지 않으면 dt 0) */
  reels(progress: number, dt: number): void;
  /** 되감기 탁자의 갓등, 영사기 등집에서 새는 빛, 천장 등 */
  lights: { desk: THREE.PointLight; lamphouse: THREE.PointLight; bulb: THREE.PointLight };
}

/** 집기를 b에 넣고, 움직이는 것과 등은 scene에 바로 넣는다. mats는 b와 같은 재질 묶음 */
export function fitBooth(scene: THREE.Scene, b: Batch, mats: Record<string, THREE.Material>, art: { sign?: THREE.Texture | null; sheet?: THREE.Texture | null; prints?: THREE.Texture[] }): BoothFittings {
  const { floor: F, height: H, x0, x1, front: Z, thick, back, view, port } = BOOTH;
  const W = x1 - x0,
    L = back - Z,
    cx = (x0 + x1) / 2,
    cz = (back + Z) / 2;
  const plain: Tile = [1, 1];

  // ── 방: 앞벽(창 둘), 옆벽, 뒷벽, 바닥과 천장 ──
  b.put('boothCream', wall(W, H, [
    { x: view.x - view.w / 2 - x0, y: view.y, w: view.w, h: view.h },
    { x: port.x - port.w / 2 - x0, y: port.y, w: port.w, h: port.h },
  ], plain, thick), at(x0, F, Z));
  b.put('boothFloor', panel(W, L).rotateX(-Math.PI / 2), at(cx, F, cz));
  b.put('boothCeiling', panel(W, L).rotateX(Math.PI / 2), at(cx, F + H, cz));
  b.put('boothCream', panel(W, H), at(cx, F + H / 2, back, Math.PI));
  b.put('boothCream', panel(L, H), at(x1, F + H / 2, cz, -Math.PI / 2));
  // 거리 쪽 벽(왼쪽): 쇠 창살 창 하나. 창 너머 하늘빛은 거리의 시각을 따른다(rooms.ts가 'night' 판의 색을 바꾼다)
  const win = { z: 15.2, w: 2.0, y: 0.95, h: 1.35 };
  b.put('boothCream', wall(L, H, [{ x: back - win.z - win.w / 2, y: win.y, w: win.w, h: win.h }], plain, 0.2), at(x0, F, back, Math.PI / 2));
  b.put('night', panel(win.w, win.h), at(x0 - 0.18, F + win.y + win.h / 2, win.z, Math.PI / 2));
  // 창밖: 거리 건너 지붕들의 그림자와 불 켜진 창 몇
  for (const [u, w, h] of [[-0.72, 0.62, 0.5], [-0.12, 0.5, 0.78], [0.42, 0.56, 0.4], [0.86, 0.34, 0.62]]) b.put('cord', panel(w, h), at(x0 - 0.172, F + win.y + h / 2, win.z - u, Math.PI / 2));
  for (const [u, y] of [[-0.86, 0.3], [-0.6, 0.36], [-0.22, 0.6], [-0.22, 0.4], [0.0, 0.5], [0.36, 0.22], [0.84, 0.46]]) b.put('houseLamp', panel(0.045, 0.065), at(x0 - 0.168, F + win.y + y, win.z - u, Math.PI / 2));
  for (let i = 0; i <= 4; i++) b.put('steel', box(0.04, win.h, 0.035), at(x0 - 0.06, F + win.y + win.h / 2, win.z - win.w / 2 + (win.w * i) / 4));
  for (let i = 0; i <= 3; i++) b.put('steel', box(0.04, 0.035, win.w), at(x0 - 0.06, F + win.y + (win.h * i) / 3, win.z));
  // 허리 아래 녹색 페인트와 그 위의 가는 띠. 관람 창 자리는 비운다
  const dado = 1.02;
  const green = (a: number, c: number, y0: number, y1: number) => {
    if (c - a > 0.01) b.put('boothGreen', panel(c - a, y1 - y0), at((a + c) / 2, F + (y0 + y1) / 2, Z + 0.004));
  };
  const vl = view.x - view.w / 2,
    vr = view.x + view.w / 2;
  green(x0, vl, 0, dado);
  green(vr, x1, 0, dado);
  green(vl, vr, 0, view.y);
  for (const [a, c] of [[x0, vl], [vr, x1]]) b.put('steel', box(c - a, 0.022, 0.008), at((a + c) / 2, F + dado, Z + 0.006));
  b.put('boothGreen', panel(L, dado), at(x1 - 0.004, F + dado / 2, cz, -Math.PI / 2));
  b.put('boothGreen', panel(W, dado), at(cx, F + dado / 2, back - 0.004, Math.PI));
  b.put('boothGreen', panel(L, win.y), at(x0 + 0.004, F + win.y / 2, cz, Math.PI / 2));
  // 굽도리
  b.put('cord', box(W, 0.09, 0.02), at(cx, F + 0.045, Z + 0.01));

  // 관람 창: 두꺼운 나무 틀, 창턱, 비스듬한 유리
  const fr = 0.075;
  for (const s of [-1, 1]) b.put('trim', box(fr, view.h + fr * 2, 0.06), at(view.x + s * (view.w / 2 + fr / 2), F + view.y + view.h / 2, Z + 0.02));
  b.put('trim', box(view.w, fr, 0.06), at(view.x, F + view.y + view.h + fr / 2, Z + 0.02));
  b.put('trim', box(view.w + fr * 2 + 0.06, 0.05, 0.13), at(view.x, F + view.y - 0.025, Z + 0.05));
  b.put('pane', panel(view.w, view.h), at(view.x, F + view.y + view.h / 2, Z - 0.2));
  // 영사 창: 쇠 틀과 위에서 내려 닫는 방화 문(올려 둔 채)
  for (const s of [-1, 1]) b.put('steel', box(0.045, 0.72, 0.04), at(port.x + s * (port.w / 2 + 0.022), F + port.y + 0.33, Z + 0.02));
  b.put('steel', box(port.w + 0.09, 0.045, 0.04), at(port.x, F + port.y - 0.022, Z + 0.02));
  b.put('tin', box(port.w, 0.3, 0.012), at(port.x, F + port.y + port.h + 0.19, Z + 0.024));
  b.put('cord', box(0.06, 0.03, 0.03), at(port.x, F + port.y + port.h + 0.09, Z + 0.04));

  // ── 되감기 탁자: 관람 창 아래로 길게. 상판이 낮아 창 너머 스크린을 가리지 않는다 ──
  const T = { x0: -3.1, x1: 0.42, y: 0.53, d: 0.5 };
  const tw = T.x1 - T.x0,
    tx = (T.x0 + T.x1) / 2,
    tz = Z + T.d / 2 + 0.02;
  b.put('wood', box(tw, 0.045, T.d, plain), at(tx, F + T.y - 0.022, tz));
  b.put('tin', box(tw, 0.05, 0.012), at(tx, F + T.y - 0.03, tz + T.d / 2 + 0.004));
  for (let x = T.x0 + 0.04; x <= T.x1; x += (tw - 0.08) / 3) for (const z of [Z + 0.05, Z + T.d - 0.03]) b.put('steel', box(0.045, T.y - 0.04, 0.045), at(x, F + (T.y - 0.04) / 2, z));
  b.put('steel', box(tw - 0.1, 0.02, T.d - 0.08), at(tx, F + 0.12, tz));
  // 아래 칸: 앞을 보고 선 빈 릴과 필름 감긴 릴
  const reelS = reelGeo(0.2, 0.045, 14);
  const rackReel = reelGeo(0.17, 0.045, 14);
  const full = filmGeo(0.034).scale(0.15, 0.15, 1);
  const half = filmGeo(0.034).scale(0.095, 0.095, 1);
  const racked: [number, number, number][] = [[-2.78, 1, 0.1], [-2.3, 2, 0.5], [-1.62, 2, 0.2], [-1.17, 0, 0.9], [-0.72, 2, 1.3], [-0.28, 1, 0.4], [0.14, 2, 0.7]];
  for (const [x, wound, a] of racked) {
    const m = at(x, F + 0.3, Z + 0.34).multiply(new THREE.Matrix4().makeRotationX(-0.12)).multiply(new THREE.Matrix4().makeRotationZ(a));
    b.put('tin', rackReel.clone(), m);
    if (wound) b.put('film', (wound === 2 ? full : half).clone(), m);
  }
  // 상판 왼쪽: 손으로 돌리는 되감개 둘(릴이 앞을 본다)
  for (const [x, wound] of [[-2.72, 0.17], [-1.86, 0.1]]) {
    b.put('enamel', box(0.1, 0.05, 0.16), at(x, F + T.y + 0.025, Z + 0.2));
    b.put('enamel', box(0.05, 0.26, 0.05), at(x, F + T.y + 0.17, Z + 0.17));
    const m = at(x, F + T.y + 0.28, Z + 0.24).multiply(new THREE.Matrix4().makeRotationZ(x));
    b.put('tin', reelS.clone(), m);
    b.put('film', filmGeo(0.034).scale(wound, wound, 1), m);
    b.put('steel', rod(v3(x, F + T.y + 0.28, Z + 0.16), v3(x, F + T.y + 0.28, Z + 0.32), 0.012), undefined);
  }
  b.put('film', box(0.7, 0.026, 0.002), at(-2.29, F + T.y + 0.16, Z + 0.245));
  // 이음틀(스플라이서)과 상영 순서를 적은 종이, 머그
  b.put('steel', box(0.2, 0.03, 0.12), at(-0.96, F + T.y + 0.015, Z + 0.33));
  b.put('tin', box(0.05, 0.05, 0.1), at(-0.96, F + T.y + 0.05, Z + 0.33));
  b.put('paper', panel(0.2, 0.27).rotateX(-Math.PI / 2), at(-0.52, F + T.y + 0.003, Z + 0.33, 0.22));
  b.put('enamel', new THREE.CylinderGeometry(0.038, 0.034, 0.085, 18), at(0.2, F + T.y + 0.043, Z + 0.3));
  b.put('enamel', new THREE.TorusGeometry(0.024, 0.006, 8, 14), at(0.245, F + T.y + 0.045, Z + 0.3));
  // 갓등: 탁자 위로 목을 굽힌 작업등
  const neck = [v3(-1.42, F + T.y, Z + 0.12), v3(-1.46, F + T.y + 0.42, Z + 0.1), v3(-1.38, F + T.y + 0.58, Z + 0.17), v3(-1.27, F + T.y + 0.56, Z + 0.27)];
  b.put('steel', new THREE.CylinderGeometry(0.07, 0.08, 0.02, 20), at(neck[0].x, neck[0].y + 0.01, neck[0].z));
  b.put('steel', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neck), 20, 0.009, 8));
  b.put('enamel', new THREE.CylinderGeometry(0.028, 0.105, 0.11, 24, 1, true), at(neck[3].x, neck[3].y - 0.05, neck[3].z));
  b.put('enamel', new THREE.SphereGeometry(0.03, 14, 8), at(neck[3].x, neck[3].y + 0.005, neck[3].z));
  b.put('deskLamp', new THREE.CircleGeometry(0.09, 20).rotateX(Math.PI / 2), at(neck[3].x, neck[3].y - 0.092, neck[3].z));
  b.put('deskLamp', new THREE.SphereGeometry(0.036, 14, 10), at(neck[3].x, neck[3].y - 0.085, neck[3].z));
  b.put('deskWash', glowQuad(1.5, 1.5, new THREE.Color('#ffc27a'), 0.75, true), at(neck[3].x, F + T.y + 0.004, Z + 0.3));
  b.put('deskWash', glowQuad(1.5, 1.4, new THREE.Color('#ffc27a'), 0.4, false), at(neck[3].x - 0.35, F + T.y + 0.5, Z + 0.008));

  // ── 필름 통 선반: 탁자 왼쪽 위 벽과 오른쪽 벽 ──
  const cans = (x: number, y: number, z: number, n: number, seed: number) => {
    for (let i = 0; i < n; i++) {
      const j = Math.sin(seed * 12.9 + i * 78.2) * 0.012;
      b.put('tin', new THREE.CylinderGeometry(0.185, 0.185, 0.042, 24), at(x + j, y + 0.022 + i * 0.045, z + j));
      b.put('tin', new THREE.CylinderGeometry(0.19, 0.19, 0.012, 24), at(x + j, y + 0.036 + i * 0.045, z + j));
      if ((i + seed) % 3 !== 2) b.put('paper', box(0.12, 0.026, 0.004), at(x + j, y + 0.017 + i * 0.045, z + j + 0.187));
    }
  };
  for (const y of [1.42, 1.98]) {
    b.put('steel', box(1.74, 0.025, 0.42), at(-2.4, F + y, Z + 0.22));
    for (const x of [-3.2, -1.6]) b.put('steel', rod(v3(x, F + y, Z + 0.02), v3(x, F + y - 0.2, Z + 0.02), 0.01));
  }
  [[-3.0, 5], [-2.58, 3], [-2.16, 6], [-1.75, 4]].forEach(([x, n], i) => cans(x, F + 1.433, Z + 0.22, n, i));
  [[-2.92, 4], [-2.46, 6], [-2.0, 2], [-1.72, 5]].forEach(([x, n], i) => cans(x, F + 1.993, Z + 0.22, n, i + 5));
  for (const y of [0.1, 0.62, 1.14, 1.66, 2.18]) {
    b.put('steel', box(0.44, 0.025, 2.3), at(x1 - 0.23, F + y, 16.2));
    if (y < 2) for (let k = 0; k < 5; k++) cans(x1 - 0.24, F + y + 0.013, 15.28 + k * 0.46, 3 + ((k * 3 + Math.round(y * 9)) % 6), k + Math.round(y * 10));
  }
  for (const z of [15.05, 17.35]) for (const x of [x1 - 0.44, x1 - 0.03]) b.put('steel', box(0.035, 2.25, 0.035), at(x, F + 1.12, z));
  // 바닥에 쌓아 둔 필름 상자(팔각 통)
  for (const [x, z, n] of [[-3.05, 13.35, 2], [-3.0, 13.95, 1]]) for (let i = 0; i < n; i++) {
    b.put('enamel', new THREE.CylinderGeometry(0.25, 0.25, 0.3, 8), at(x, F + 0.15 + i * 0.31, z, 0.39));
    b.put('tin', new THREE.CylinderGeometry(0.256, 0.256, 0.02, 8), at(x, F + 0.3 + i * 0.31, z, 0.39));
  }

  // ── 벽의 것: PROJECTION 표지, 오늘의 상영표, 지난 포스터 ──
  const pin = (map: THREE.Texture, w: number, h: number, m: THREE.Matrix4) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map }));
    mesh.applyMatrix4(m);
    scene.add(mesh);
  };
  if (art.sign) {
    b.put('steel', box(0.86, 0.2, 0.02), at(view.x, F + 1.9, Z + 0.012));
    pin(art.sign, 0.84, 0.18, at(view.x, F + 1.9, Z + 0.024));
  }
  if (art.sheet) {
    b.put('trim', box(0.5, 0.66, 0.02), at(1.56, F + 1.62, Z + 0.012));
    pin(art.sheet, 0.44, 0.6, at(1.56, F + 1.62, Z + 0.024));
  }
  (art.prints ?? []).slice(0, 2).forEach((t, i) => pin(t, 0.62, 0.93, at(x0 + 0.012, F + 1.72, 13.3 + i * 0.001 + i * 3.6, Math.PI / 2)));

  // ── 영사기: 받침 기둥, 등집, 몸통, 렌즈, 위아래 릴 팔 ──
  const P = { x: port.x, y: F + port.y + port.h / 2, z: Z + 0.92 };
  b.put('cord', box(0.5, 0.06, 0.95), at(P.x + 0.04, F + 0.03, P.z + 0.35));
  b.put('enamel', new THREE.CylinderGeometry(0.13, 0.2, 0.82, 20), at(P.x + 0.04, F + 0.47, P.z + 0.35));
  b.put('enamel', box(0.36, 0.09, 1.12), at(P.x + 0.04, F + 0.92, P.z + 0.3));
  // 등집: 둥근 어깨의 큰 상자, 문틈과 환기 살, 새는 빛
  const lh = { z: P.z + 0.62, w: 0.44, h: 0.52, d: 0.66 };
  b.put('enamel', box(lh.w, lh.h - 0.12, lh.d), at(P.x + 0.04, P.y - 0.06, lh.z));
  b.put('enamel', new THREE.CylinderGeometry(lh.w / 2, lh.w / 2, lh.d, 28, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.72, 1), at(P.x + 0.04, P.y + lh.h / 2 - 0.12, lh.z));
  for (let i = 0; i < 6; i++) b.put('cord', box(0.008, 0.012, 0.34), at(P.x + 0.04 - lh.w / 2 - 0.001, P.y - 0.2 + i * 0.034, lh.z + 0.05));
  b.put('leak', box(0.006, 0.2, 0.014), at(P.x + 0.04 - lh.w / 2 - 0.002, P.y + 0.06, lh.z - 0.24));
  b.put('leak', new THREE.CircleGeometry(0.032, 20), at(P.x + 0.04 - lh.w / 2 - 0.004, P.y + 0.07, lh.z + 0.02, -Math.PI / 2));
  b.put('steel', new THREE.TorusGeometry(0.036, 0.008, 8, 24), at(P.x + 0.04 - lh.w / 2 - 0.004, P.y + 0.07, lh.z + 0.02, Math.PI / 2));
  // 배기관: 등집에서 천장으로
  b.put('tin', new THREE.CylinderGeometry(0.075, 0.075, F + H - (P.y + 0.3), 20), at(P.x + 0.04, (F + H + P.y + 0.3) / 2, lh.z + 0.1));
  for (const y of [P.y + 0.36, F + H - 0.05]) b.put('steel', new THREE.CylinderGeometry(0.088, 0.088, 0.035, 20), at(P.x + 0.04, y, lh.z + 0.1));
  // 몸통(필름이 지나는 상자)과 렌즈
  const body = { z: P.z + 0.06, w: 0.2, h: 0.62, d: 0.32 };
  b.put('steel', box(body.w, body.h, body.d), at(P.x, P.y - 0.06, body.z));
  b.put('enamel', box(0.012, body.h - 0.08, body.d - 0.06), at(P.x - body.w / 2 - 0.004, P.y - 0.06, body.z));
  const across = (r: number, w: number) => new THREE.CylinderGeometry(r, r, w, 22).rotateZ(Math.PI / 2);
  for (const [dy, dz, r] of [[0.16, 0.02, 0.036], [0.02, 0.07, 0.024], [-0.12, 0.03, 0.036], [-0.25, -0.03, 0.026]]) b.put('tin', across(r, 0.05), at(P.x - body.w / 2 - 0.03, P.y + dy, body.z + dz));
  b.put('film', box(0.03, 0.5, 0.004), at(P.x - body.w / 2 - 0.035, P.y - 0.03, body.z - 0.02));
  b.put('leak', box(0.03, 0.026, 0.02), at(P.x - body.w / 2 - 0.012, P.y, body.z - 0.09));
  b.put('bronze', new THREE.CylinderGeometry(0.056, 0.064, 0.3, 28).rotateX(Math.PI / 2), at(P.x, P.y, P.z - 0.24));
  b.put('steel', new THREE.CylinderGeometry(0.068, 0.068, 0.04, 28).rotateX(Math.PI / 2), at(P.x, P.y, P.z - 0.36));
  b.put('leak', new THREE.CircleGeometry(0.05, 24), at(P.x, P.y, P.z - 0.385, Math.PI));
  // 릴 팔: 몸통 위·아래에서 뒤로 휘어 나간다
  const up = v3(P.x - 0.05, F + 1.99, P.z + 0.02),
    low = v3(P.x - 0.05, F + 0.53, P.z + 0.02);
  b.put('steel', rod(v3(P.x + 0.03, P.y + 0.22, body.z), v3(P.x + 0.03, up.y, up.z), 0.022, 12));
  b.put('steel', rod(v3(P.x + 0.03, P.y - 0.3, body.z), v3(P.x + 0.03, low.y, low.z), 0.022, 12));
  for (const p of [up, low]) b.put('steel', across(0.02, 0.17), at(p.x, p.y, p.z));

  // 도는 것 둘: 위(풀리는 릴)·아래(감기는 릴)
  const { r } = BOOTH.reel;
  const flange = reelGeo(r, 0.05).rotateY(Math.PI / 2);
  const wound = filmGeo(0.036).rotateY(Math.PI / 2);
  const spin = [up, low].map((p) => {
    const g = new THREE.Group();
    g.position.copy(p);
    const film = new THREE.Mesh(wound, mats.film);
    g.add(new THREE.Mesh(flange, mats.tin), film);
    scene.add(g);
    return { g, film };
  });

  // ── 등 ──
  b.put('steel', rod(v3(-0.12, F + H, 13.95), v3(-0.12, F + H - 0.62, 13.95), 0.006));
  b.put('enamel', new THREE.CylinderGeometry(0.03, 0.2, 0.13, 26, 1, true), at(-0.12, F + H - 0.68, 13.95));
  b.put('houseLamp', new THREE.SphereGeometry(0.05, 16, 12), at(-0.12, F + H - 0.72, 13.95));
  const point = (c: string, x: number, y: number, z: number, d: number) => {
    const l = new THREE.PointLight(c, 0, d, 1.7);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  };
  const lights = {
    desk: point('#ffb765', neck[3].x + 0.02, neck[3].y - 0.16, neck[3].z + 0.04, 5),
    lamphouse: point('#e8efff', P.x - 0.62, P.y + 0.12, lh.z - 0.3, 3.2),
    bulb: point('#ffcf98', -0.12, F + H - 0.82, 14.1, 9),
  };

  return {
    lens: v3(P.x, P.y, P.z - 0.39),
    out: v3(P.x, P.y - 0.03, Z - thick),
    lights,
    reels(progress, dt) {
      const { supply, takeup } = filmRadii(progress);
      [supply, takeup].forEach((rad, i) => {
        spin[i].film.scale.set(1, rad, rad);
        // 렌즈 쪽에서 볼 때 두 릴 모두 필름이 아래로 흐르는 방향으로 돈다
        spin[i].g.rotation.x += (dt * FILM_SPEED) / rad;
      });
    },
  };
}
