// 사람의 생김새: 모델 파일 없이 코드로 짓는다.
// · 머리: 구를 깎아 턱·광대·이마뼈·눈두덩·뒤통수를 만들고 코·귀·목을 붙인다. 얼굴 그림은 앞에서 본 평면 UV로 입힌다.
// · 얼굴: 흐릿하게 그린 16가지(눈썹·눈·코 그늘·입, 주름, 수염, 안경)를 한 장에 모아 사람마다 한 칸씩 쓴다.
//   흰 바탕에 어두운 결만 그려 피부색(인스턴스 색)에 곱한다. 가까이서도 섬뜩하지 않게 대비를 낮추고 흐린다.
// · 머리 모양 여덟(짧게 깎은·옆 가르마·단발·긴 생머리·포니테일·올림머리·곱슬·벗어진)과 모자 둘(야구모자·털모자).
//   머리 둘레 껍질의 머리선(앞·옆·뒤 높이)을 정하고, 적도 아래로는 곧게 늘어진 자락으로 만든다.
// · 옷: 앞섶·밑단·옆 솔기 결, 옷깃·후드, 소맷부리·바짓단이 있는 팔다리, 밑창, 엄지가 있는 손.
// 좌표: 머리는 목 밑(어깨 사이)이 원점, 얼굴은 -z. 몸통·옷깃은 골반이 원점.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './layout';

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const gauss = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));

/** 머리 가운데 높이(목 밑에서)와 반지름 */
export const HEAD = { cy: 0.17, rx: 0.079, ry: 0.112, rz: 0.097 };
/** 얼굴 그림 한 칸에 담기는 머리의 너비·높이(m) */
const FACE_W = 0.17,
  FACE_H = 0.25;

const lathe = (prof: [number, number][], seg: number) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg);

// ── 머리 ─────────────────────────────────────────────────────
/** 앞쪽은 평면 UV(얼굴 칸), 뒤쪽은 칸 가장자리(그림 없는 살결)로 */
function faceUV(g: THREE.BufferGeometry, sideOf?: (i: number) => number) {
  const p = g.attributes.position as THREE.BufferAttribute,
    uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i) - HEAD.cy,
      z = p.getZ(i);
    let u = 0.5 + x / FACE_W;
    const v = 0.5 + y / FACE_H;
    // 뒤통수는 칸의 위쪽 가장자리(그림 없는 살결)로: 멀리서 밉맵이 섞여도 얼굴 결이 번지지 않게
    if (z > 0.012) {
      uv.setXY(i, (sideOf ? sideOf(i) : Math.sign(x) || 1) > 0 ? 0.995 : 0.005, 0.985);
      continue;
    }
    uv.setXY(i, clamp(u, 0.005, 0.995), clamp(v, 0.005, 0.995));
  }
}
export function headGeometry(high: boolean) {
  // 이음매는 뒤통수(+z)에 둔다: phiStart π/2
  const sph = new THREE.SphereGeometry(1, high ? 16 : 12, high ? 13 : 9, Math.PI / 2);
  const pos = sph.attributes.position as THREE.BufferAttribute;
  const su = (sph.attributes.uv as THREE.BufferAttribute).clone();
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i),
      dy = pos.getY(i),
      dz = pos.getZ(i);
    let x = dx * HEAD.rx,
      y = dy * HEAD.ry,
      z = dz * HEAD.rz;
    const front = ss(-dz, 0.25, 0.85);
    // 아래턱: 턱끝으로 갈수록 좁아지고(앞이 더), 턱끝은 둥글게 모인다
    const low = ss(-dy, 0.0, 0.95);
    x *= 1 - 0.3 * low;
    z *= 1 - (0.1 + 0.12 * front) * low;
    // 뒤통수는 크고 둥글게, 얼굴은 조금 평평하게
    if (dz > 0) z *= 1 + 0.1 * dz * ss(dy, -0.5, 0.3);
    z *= 1 - 0.06 * front * (1 - Math.abs(dx));
    const ax = Math.abs(x);
    // 이마뼈는 볼록, 그 아래 눈두덩은 오목, 광대는 볼록, 입 둘레는 조금 앞으로
    z -= 0.004 * front * gauss(y - 0.03, 0.01) * ss(0.06 - ax, 0, 0.02);
    z += 0.006 * front * gauss(y - 0.007, 0.011) * ss(ax, 0.008, 0.024) * ss(0.06 - ax, 0, 0.015);
    z -= 0.004 * gauss(y + 0.016, 0.016) * gauss(ax - 0.048, 0.014) * ss(-dz, 0, 0.6);
    z -= 0.005 * front * gauss(y + 0.055, 0.02) * gauss(x, 0.03);
    pos.setXYZ(i, x, y + HEAD.cy, z);
  }
  sph.computeVertexNormals();
  // 뒤쪽 꼭짓점이 어느 옆인지: 구의 u가 0.5보다 작으면 +x 쪽
  faceUV(sph, (i) => (su.getX(i) < 0.5 ? 1 : -1));
  const parts: THREE.BufferGeometry[] = [sph.toNonIndexed()];
  // 코: 콧등에서 코끝·콧방울로 내려오는 작은 쐐기
  {
    const R = [0, HEAD.cy + 0.02, -0.088],
      T = [0, HEAD.cy - 0.021, -0.109],
      L = [-0.0135, HEAD.cy - 0.03, -0.091],
      Rr = [0.0135, HEAD.cy - 0.03, -0.091],
      B = [0, HEAD.cy - 0.033, -0.097];
    const tri = [R, L, T, R, T, Rr, L, B, T, T, B, Rr];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(tri.length * 2).fill(0), 2));
    g.computeVertexNormals();
    faceUV(g);
    parts.push(g);
  }
  if (high) {
    // 귀: 머리 옆, 눈높이
    for (const s of [-1, 1]) {
      const e = new THREE.SphereGeometry(1, 6, 5).scale(0.009, 0.027, 0.017).rotateY(s * 0.35).translate(s * 0.077, HEAD.cy + 0.002, 0.012).toNonIndexed();
      faceUV(e);
      parts.push(e);
    }
  }
  // 목
  const neck = new THREE.CylinderGeometry(0.045, 0.054, 0.15, 8, 1, true).translate(0, 0.045, 0.004).toNonIndexed();
  faceUV(neck);
  const nu = neck.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < nu.count; i++) nu.setY(i, 0.005);
  parts.push(neck);
  return mergeGeometries(parts)!;
}

// ── 얼굴 그림 ─────────────────────────────────────────────────
export const FACES = 16;
/** 16가지 얼굴을 한 장(4×4)에. 칸 k의 UV 왼쪽 아래 */
export const faceCell = (k: number) => [(k % 4) * 0.25, 1 - (Math.floor(k / 4) + 1) * 0.25] as const;
function paintFace(g: CanvasRenderingContext2D, C: number, r: () => number) {
  const U = (x: number) => (0.5 + x / FACE_W) * C;
  const V = (y: number) => (0.5 - y / FACE_H) * C;
  const px = (m: number) => (m / FACE_W) * C;
  const ink = (a: number, rgb = '62,40,32') => `rgba(${rgb},${a})`;
  const ell = (x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => {
    g.beginPath();
    g.ellipse(U(x), V(y), px(rx), (ry / FACE_H) * C, rot, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  const age = r();
  const beard = r() < 0.62 ? 0 : r() < 0.4 ? 1 : r() < 0.5 ? 2 : 3; // 없음·수염 자국·콧수염·턱수염
  const glasses = r() < 0.75 ? 0 : r() < 0.5 ? 1 : 2;
  const lip = beard ? 0 : r() < 0.55 ? 0 : r() < 0.6 ? 1 : 2;
  const brow = 0.35 + r() * 0.45,
    browW = 1.6 + r() * 1.8,
    arch = 0.001 + r() * 0.004,
    tilt = (r() - 0.5) * 0.006;
  const eyeW = 0.0105 + r() * 0.003,
    eyeH = 0.0036 + r() * 0.0016;
  const mw = 0.017 + r() * 0.005,
    smile = (r() - 0.3) * 0.004;
  // 눈두덩 그늘과 볼 홍조
  for (const s of [-1, 1]) {
    ell(s * 0.031, 0.009, 0.02, 0.012, ink(0.14));
    ell(s * 0.046, -0.026, 0.019, 0.013, `rgba(190,80,72,${0.04 + r() * 0.08})`);
  }
  // 눈: 아몬드 모양, 눈동자, 윗눈꺼풀 선
  for (const s of [-1, 1]) {
    const ex = s * 0.031,
      ey = 0.006;
    g.beginPath();
    g.moveTo(U(ex - eyeW), V(ey));
    g.quadraticCurveTo(U(ex), V(ey + eyeH * 2), U(ex + eyeW), V(ey));
    g.quadraticCurveTo(U(ex), V(ey - eyeH * 1.5), U(ex - eyeW), V(ey));
    g.fillStyle = ink(0.36);
    g.fill();
    ell(ex, ey, 0.004, 0.004 * 1.45, ink(0.68, '24,16,14'));
    g.beginPath();
    g.moveTo(U(ex - eyeW * 1.05), V(ey + 0.0005));
    g.quadraticCurveTo(U(ex), V(ey + eyeH * 2.2), U(ex + eyeW * 1.05), V(ey + 0.0005));
    g.strokeStyle = ink(0.55, '30,20,16');
    g.lineWidth = 1.3;
    g.stroke();
    // 눈썹
    g.beginPath();
    g.moveTo(U(s * 0.012), V(0.025));
    g.quadraticCurveTo(U(s * 0.029), V(0.031 + arch), U(s * 0.046), V(0.025 - tilt));
    g.strokeStyle = ink(brow, '40,27,20');
    g.lineWidth = browW;
    g.lineCap = 'round';
    g.stroke();
    // 나이: 눈 밑 선
    if (age > 0.6) {
      g.beginPath();
      g.moveTo(U(ex - eyeW * 0.8), V(ey - 0.009));
      g.quadraticCurveTo(U(ex), V(ey - 0.012), U(ex + eyeW), V(ey - 0.008));
      g.strokeStyle = ink(0.14 * age);
      g.lineWidth = 1;
      g.stroke();
    }
  }
  // 코 그늘과 콧구멍
  ell(0, -0.031, 0.012, 0.0045, ink(0.2));
  for (const s of [-1, 1]) ell(s * 0.0065, -0.0315, 0.0028, 0.0017, ink(0.32, '40,24,20'));
  // 팔자 주름
  if (age > 0.45)
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(U(s * 0.016), V(-0.033));
      g.quadraticCurveTo(U(s * 0.027), V(-0.045), U(s * 0.026), V(-0.06));
      g.strokeStyle = ink(0.16 * age);
      g.lineWidth = 1.2;
      g.stroke();
    }
  // 수염
  const hair = '34,25,20';
  if (beard === 1) {
    ell(0, -0.086, 0.058, 0.034, ink(0.16, hair));
    ell(0, -0.046, 0.026, 0.0075, ink(0.18, hair));
  } else if (beard === 2) ell(0, -0.045, 0.024, 0.0065, ink(0.72, hair));
  else if (beard === 3) {
    ell(0, -0.088, 0.06, 0.038, ink(0.66, hair));
    ell(0, -0.046, 0.026, 0.0075, ink(0.7, hair));
    for (const s of [-1, 1]) ell(s * 0.06, -0.05, 0.01, 0.032, ink(0.55, hair));
  }
  // 입: 입술 선, 윗입술·아랫입술(입술 색은 셋)
  const lipRGB = ['150,78,72', '178,72,80', '158,32,48'][lip];
  const lipA = [0.2, 0.3, 0.42][lip];
  const my = -0.056;
  ell(0, my + 0.0038, mw * 0.9, 0.0038, `rgba(${lipRGB},${lipA})`);
  ell(0, my - 0.0052, mw * 0.72, 0.0042, `rgba(${lipRGB},${lipA * 0.6})`);
  g.beginPath();
  g.moveTo(U(-mw), V(my + smile));
  g.quadraticCurveTo(U(0), V(my - smile * 0.6), U(mw), V(my + smile));
  g.strokeStyle = ink(0.34, '80,36,34');
  g.lineWidth = 1.1;
  g.stroke();
  // 안경: 둥근 테·네모 테, 코다리, 다리
  if (glasses) {
    g.strokeStyle = 'rgba(16,16,18,0.88)';
    g.lineWidth = 1.7;
    for (const s of [-1, 1]) {
      g.beginPath();
      if (glasses === 1) g.ellipse(U(s * 0.031), V(0.006), px(0.0145), (0.0135 / FACE_H) * C, 0, 0, Math.PI * 2);
      else g.roundRect(U(s * 0.031) - px(0.016), V(0.016), px(0.032), (0.02 / FACE_H) * C, 2);
      g.stroke();
      g.beginPath();
      g.moveTo(U(s * 0.046), V(0.011));
      g.lineTo(U(s * 0.068), V(0.013));
      g.stroke();
    }
    g.beginPath();
    g.moveTo(U(-0.016), V(0.01));
    g.quadraticCurveTo(U(0), V(0.015), U(0.016), V(0.01));
    g.stroke();
  }
}
export function faceAtlas(high: boolean) {
  const C = high ? 128 : 64,
    N = 4;
  const cv = document.createElement('canvas');
  cv.width = cv.height = C * N;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, C * N, C * N);
  for (let k = 0; k < FACES; k++) {
    g.save();
    g.translate((k % N) * C, Math.floor(k / N) * C);
    // 낮음은 반 크기로 그려도 같은 얼굴이 되게 축척만 바꾼다
    paintFace(g, C, rng(77 + k * 131));
    g.restore();
  }
  // 흐리게: 그림처럼 부드럽게(캔버스 필터가 없으면 그대로)
  const out = document.createElement('canvas');
  out.width = out.height = C * N;
  const o = out.getContext('2d')!;
  o.fillStyle = '#fff';
  o.fillRect(0, 0, C * N, C * N);
  o.filter = high ? 'blur(0.8px)' : 'blur(0.4px)';
  o.drawImage(cv, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ── 머리 모양 ─────────────────────────────────────────────────
interface Hair {
  /** 껍질 반지름 */
  R: [number, number, number];
  /** 머리선 높이(머리 가운데 기준, 음수는 아래로 늘어진 자락의 끝): 앞·옆·뒤 */
  front: number;
  side: number;
  back: number;
  /** 얼굴을 비우는 너비(앞에서 잰 각도) */
  face?: number;
  /** 자락이 아래로 갈수록 벌어지는 정도 */
  flare?: number;
  /** 정수리 부피, 곱슬, 한쪽으로 내려온 앞머리 */
  top?: number;
  noise?: number;
  part?: number;
  /** 위쪽 경계(벗어진 머리): 앞에서 잰 각도 → 높이 */
  crown?: (d: number) => number;
}
function shell(o: Hair, ws: number, hs: number) {
  const g = new THREE.SphereGeometry(1, ws, hs, Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const F = o.face ?? 0.55;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i),
      dy = pos.getY(i),
      dz = pos.getZ(i);
    const th = Math.acos(clamp(dy, -1, 1));
    const hl = Math.hypot(dx, dz) || 1e-6;
    const hx = hl < 1e-5 ? 0 : dx / hl,
      hz = hl < 1e-5 ? 1 : dz / hl;
    const d = Math.acos(clamp(-hz, -1, 1)); // 0 얼굴 쪽, π 뒤
    let Y = o.front + (o.side - o.front) * ss(d, F - 0.2, F + 0.25) + (o.back - o.side) * ss(d, 1.9, 2.75);
    if (o.part) Y -= o.part * ss(hx, 0.1, 0.7) * (1 - ss(d, 0.6, 1.2));
    // 관자놀이: 이마 머리선 양 끝이 둥글게 올라간다(앞머리를 내린 머리는 빼고)
    if (o.front > 0.05) Y += 0.014 * ss(Math.abs(hx), 0.3, 0.62) * (1 - ss(d, 0.9, 1.35));
    let y = th <= Math.PI / 2 ? o.R[1] * Math.cos(th) : -(th - Math.PI / 2) * 0.4;
    y = Math.max(y, Y);
    if (o.crown) y = Math.min(y, Math.max(o.crown(d), Y));
    let x: number, z: number;
    if (y >= 0) {
      const e = Math.sqrt(Math.max(0, 1 - (y / o.R[1]) ** 2));
      x = o.R[0] * e * hx;
      z = o.R[2] * e * hz;
      // 머리선 가까이서는 껍질이 머리에 붙는다(헬멧처럼 떠 보이지 않게). 얼굴 쪽은 머리가 평평한 만큼 더 붙인다
      const eh = Math.sqrt(Math.max(0, 1 - (Math.min(y, HEAD.ry * 0.999) / HEAD.ry) ** 2));
      const k = 1.025 - 0.05 * ss(-hz, 0.25, 0.85);
      const t = ss(y - Y, 0, 0.035);
      x = lerp(HEAD.rx * eh * hx * k, x, t);
      z = lerp(HEAD.rz * eh * hz * k, z, t);
    } else {
      // 적도 아래: 곧게 늘어진 자락. 등 뒤 자락은 아래로 갈수록 좁아지고, 등·어깨 밖으로 둥글게 내려온다
      const k = 1 + (o.flare ?? 0.2) * -y;
      const back = ss(hz, 0.2, 0.7);
      x = o.R[0] * hx * k * (1 - back * Math.min(0.25, -y * 0.9));
      z = o.R[2] * hz * k;
      if (hz > 0.2) z = Math.max(z, lerp(z, 0.112 + 0.022 * Math.max(0, 1 - (x / 0.085) ** 2), ss(-y, 0.0, 0.08)));
    }
    let f = 1 + (o.top ?? 0) * Math.max(0, dy) ** 3;
    {
      const ph = Math.atan2(dz, dx);
      f *= 1 + 0.012 * Math.sin(9 * ph + 1) * Math.sin(7 * th) * ss(y - Y, 0.01, 0.04);
    }
    if (o.noise) {
      const ph = Math.atan2(dz, dx);
      f *= 1 + o.noise * (Math.sin(13 * ph) * Math.sin(11 * th) * 0.5 + Math.sin(7 * ph + 3) * Math.sin(5 * th + 1) * 0.5);
    }
    pos.setXYZ(i, x * f, (y > 0 ? y * f : y) + HEAD.cy, z * f);
  }
  g.computeVertexNormals();
  return g;
}
/** 머리 모양 여덟: 짧게 깎은·옆 가르마·단발·긴 생머리·포니테일·올림머리·곱슬·벗어진 */
export const HAIR_STYLES = 8;
export function hairGeometries(high: boolean) {
  const ws = high ? 14 : 10,
    hs = high ? 11 : 8;
  const tight: Hair = { R: [0.085, 0.118, 0.104], front: 0.07, side: 0.004, back: -0.055 };
  const crop = shell({ ...tight, R: [0.084, 0.117, 0.103], back: -0.06 }, ws, hs);
  const sidePart = shell({ R: [0.088, 0.123, 0.107], front: 0.07, side: 0.0, back: -0.062, top: 0.07, part: 0.03 }, ws, hs);
  const bob = shell({ R: [0.092, 0.124, 0.11], front: 0.045, side: -0.075, back: -0.085, face: 0.7, flare: 0.25 }, ws, hs);
  const long = shell({ R: [0.09, 0.122, 0.108], front: 0.072, side: -0.06, back: -0.28, face: 0.72, flare: 0.2 }, ws, hs);
  // 포니테일: 머리를 뒤로 묶어 늘어뜨린다
  const tail = lathe(
    [
      [0, -0.21],
      [0.012, -0.2],
      [0.021, -0.15],
      [0.026, -0.08],
      [0.024, -0.02],
      [0.016, 0.004],
      [0, 0.01],
    ],
    high ? 7 : 5,
  )
    .rotateX(-0.45)
    .translate(0, HEAD.cy + 0.035, 0.1);
  const ponytail = mergeGeometries([shell({ ...tight, back: -0.045 }, ws, hs), tail])!;
  // 올림머리: 정수리 뒤에 틀어 올린 쪽
  const bun = mergeGeometries([
    shell({ ...tight, side: 0.02, back: -0.02 }, ws, hs),
    new THREE.SphereGeometry(0.042, high ? 9 : 6, high ? 7 : 5).scale(1, 0.85, 1).translate(0, HEAD.cy + 0.088, 0.062),
  ])!;
  const curly = shell({ R: [0.1, 0.132, 0.116], front: 0.072, side: -0.015, back: -0.06, noise: 0.07, top: 0.03, face: 0.6 }, high ? 18 : 12, high ? 13 : 9);
  // 벗어진 머리: 옆과 뒤에만 말굽 모양으로
  const receding = shell({ R: [0.083, 0.116, 0.102], front: 0.03, side: 0.0, back: -0.06, crown: (d) => (d < 1.1 ? -1 : lerp(0.035, 0.068, ss(d, 1.6, 2.8))) }, ws, hs);
  return [crop, sidePart, bob, long, ponytail, bun, curly, receding];
}
/** 모자 둘: 야구모자(챙), 털모자 */
export function hatGeometries(high: boolean) {
  const ws = high ? 16 : 10,
    hs = high ? 10 : 7;
  const crown = shell({ R: [0.094, 0.125, 0.112], front: 0.06, side: 0.036, back: 0.026, top: 0.02 }, ws, hs);
  const brim = new THREE.CylinderGeometry(0.086, 0.086, 0.007, high ? 12 : 8, 1, false, Math.PI / 2, Math.PI)
    .scale(1.05, 1, 1.05)
    .rotateX(-0.14)
    .translate(0, HEAD.cy + 0.062, -0.034);
  const cap = mergeGeometries([crown, brim])!;
  const beanie = shell({ R: [0.095, 0.128, 0.113], front: 0.052, side: 0.012, back: -0.022, top: 0.08 }, ws, hs);
  return { cap, beanie };
}
/** 머리카락 결(위에서 아래로 흐르는 가는 줄). 털모자에서는 골이 된다 */
export function hairTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(232,232,232)';
  g.fillRect(0, 0, 64, 128);
  const r = rng(909);
  for (let i = 0; i < 160; i++) {
    const x = r() * 64,
      y = r() * 128,
      l = 20 + r() * 90;
    g.strokeStyle = r() < 0.7 ? `rgba(0,0,0,${0.08 + r() * 0.2})` : `rgba(255,255,255,${0.1 + r() * 0.2})`;
    g.lineWidth = 0.6 + r() * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 3, y + l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── 옷 ───────────────────────────────────────────────────────
/** 몸통·코트 자락의 결: 앞섶(가운데 선), 밑단, 옆 솔기. 회전체 UV는 u 0.5가 앞, v 0이 아래 */
export function clothTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  // 밑단: 아래쪽 띠가 조금 어둡다
  const hem = g.createLinearGradient(0, S * 0.84, 0, S);
  hem.addColorStop(0, 'rgba(0,0,0,0)');
  hem.addColorStop(0.35, 'rgba(0,0,0,0.16)');
  hem.addColorStop(0.55, 'rgba(0,0,0,0.05)');
  hem.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = hem;
  g.fillRect(0, S * 0.84, S, S * 0.16);
  // 옆 솔기
  g.fillStyle = 'rgba(0,0,0,0.1)';
  g.fillRect(S * 0.25 - 0.5, 0, 1, S);
  g.fillRect(S * 0.75 - 0.5, 0, 1, S);
  // 앞섶: 가운데 선과 그 옆의 겹친 그늘, 단추 자리
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(S * 0.5 - 1, S * 0.06, 2, S * 0.94);
  g.fillStyle = 'rgba(0,0,0,0.08)';
  g.fillRect(S * 0.5 + 1, S * 0.06, 3, S * 0.94);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  for (let y = S * 0.18; y < S * 0.9; y += S * 0.16) {
    g.beginPath();
    g.arc(S * 0.5 - 3, y, 1.1, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 옷깃(목을 두른 띠, 코트는 더 크게 벌려 쓴다)과 등에 내려앉은 후드. 골반 좌표 */
export function collarGeometry(high: boolean) {
  const prof: [number, number][] = [
    [0.054, 0.468],
    [0.071, 0.49],
    [0.073, 0.53],
    [0.069, 0.566],
    [0.062, 0.577],
    [0.055, 0.571],
    [0.054, 0.52],
    [0.054, 0.468],
  ];
  return lathe(prof, high ? 12 : 8).scale(1.12, 1, 0.95);
}
export function hoodGeometry(high: boolean) {
  return mergeGeometries([
    new THREE.SphereGeometry(1, high ? 9 : 6, high ? 7 : 5).scale(0.1, 0.066, 0.058).translate(0, 0.488, 0.088),
    new THREE.TorusGeometry(0.068, 0.014, 5, high ? 12 : 8, Math.PI).rotateX(Math.PI / 2).scale(1.1, 1, 0.9).translate(0, 0.505, 0.01),
  ])!;
}
/** 팔다리: 어깨 둥글기·알통·팔꿈치, 소맷부리, 허벅지·무릎, 바짓단. 관절(원점)에서 아래로 */
export function limbGeometries(high: boolean, U: number, F: number, T: number, S: number) {
  const seg = high ? 6 : 5;
  const upper = lathe(
    [
      [0, -U - 0.044],
      [0.032, -U - 0.034],
      [0.045, -U - 0.012],
      [0.049, -U * 0.7],
      [0.052, -U * 0.35],
      [0.05, -0.02],
      [0.038, 0.016],
      [0, 0.028],
    ],
    seg,
  );
  const fore = lathe(
    [
      [0, -F + 0.002],
      [0.031, -F],
      [0.046, -F + 0.006],
      [0.046, -F + 0.026],
      [0.04, -F + 0.034],
      [0.042, -F * 0.5],
      [0.047, -0.01],
      [0.038, 0.035],
      [0, 0.046],
    ],
    seg,
  );
  const thigh = lathe(
    [
      [0, -T - 0.058],
      [0.042, -T - 0.046],
      [0.059, -T - 0.016],
      [0.062, -T * 0.75],
      [0.071, -T * 0.4],
      [0.078, -0.03],
      [0.066, 0.045],
      [0, 0.076],
    ],
    seg,
  );
  const shin = lathe(
    [
      [0, -S + 0.006],
      [0.051, -S + 0.004],
      [0.054, -S + 0.016],
      [0.049, -S + 0.03],
      [0.049, -S * 0.65],
      [0.055, -S * 0.3],
      [0.058, -0.02],
      [0.045, 0.04],
      [0, 0.058],
    ],
    seg,
  );
  return { upper, fore, thigh, shin };
}
/** 손: 손바닥(안쪽을 본다), 모은 손가락, 앞으로 나온 엄지. 손목이 원점 */
export function handGeometry(high: boolean) {
  const w = high ? 7 : 5;
  return mergeGeometries([
    new THREE.SphereGeometry(1, w, 5).scale(0.017, 0.042, 0.037).translate(0, -0.04, 0.003),
    new THREE.SphereGeometry(1, w - 1, 4).scale(0.0145, 0.033, 0.033).translate(0.002, -0.08, 0.006),
    new THREE.CapsuleGeometry(0.0105, 0.026, 1, 5).rotateX(0.55).translate(0, -0.037, -0.03),
  ])!;
}
/** 신: 갑피와 밑창(색이 다르다). 발목이 원점 */
export function shoeGeometries(ankle: number) {
  const upper = new THREE.CapsuleGeometry(0.047, 0.16, 1, 6)
    .rotateX(Math.PI / 2)
    .scale(1, 0.72, 1)
    .translate(0, -ankle + 0.019 + 0.033, -0.05);
  const sole = new THREE.BoxGeometry(0.096, 0.02, 0.268).translate(0, -ankle + 0.01, -0.05);
  return { upper, sole };
}
