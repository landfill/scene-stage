// 사람의 생김새: 모델 파일 없이 코드로 짓는다. 기준은 그림책 같은 캐릭터: 사실적인 이목구비 대신 단순한 얼굴,
// 옷이 옷으로 읽히는 실루엣(치마·원피스·코트 자락, 소맷부리·바짓단), 소품(스카프·모자·꽃핀·가방).
// · 머리: 구를 깎아 턱·광대·이마뼈·뒤통수를 만들고 코·귀·목을 붙인다. 얼굴은 앞에서 본 평면 UV로 그림 한 칸을 입힌다.
// · 얼굴: 작은 눈·옅은 눈썹·볼 홍조·짧은 입 선만 그린 16가지를 한 장에 모아 사람마다 한 칸(피부색에 곱한다).
// · 머리 모양 여덟과 모자 넷(야구모자·털모자·베레모·버킷햇), 꽃핀.
// · 옷: 치마·원피스·코트 자락, 옷깃·후드·스카프, 소맷부리·바짓단, 밑창, 엄지 있는 손, 가방(색은 무광 단색).
// 좌표: 머리는 목 밑(어깨 사이)이 원점, 얼굴은 -z. 몸통·옷깃·스카프는 골반이 원점.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './layout';

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const gauss = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));

/** 머리 가운데 높이(목 밑에서)와 반지름 */
export const HEAD = { cy: 0.17, rx: 0.083, ry: 0.108, rz: 0.098 };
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
    x *= 1 - 0.16 * low;
    z *= 1 - (0.05 + 0.07 * front) * low;
    // 뒤통수는 크고 둥글게, 얼굴은 조금 평평하게
    if (dz > 0) z *= 1 + 0.1 * dz * ss(dy, -0.5, 0.3);
    z *= 1 - 0.03 * front * (1 - Math.abs(dx));
    const ax = Math.abs(x);
    // 이마뼈는 볼록, 그 아래 눈두덩은 오목, 광대는 볼록, 입 둘레는 조금 앞으로
    z -= 0.006 * front * gauss(y - 0.03, 0.01) * ss(0.06 - ax, 0, 0.02);
    z += 0.006 * front * gauss(y - 0.007, 0.011) * ss(ax, 0.008, 0.024) * ss(0.06 - ax, 0, 0.015);
    z -= 0.004 * gauss(y + 0.016, 0.016) * gauss(ax - 0.048, 0.014) * ss(-dz, 0, 0.6);
    z -= 0.005 * front * gauss(y + 0.055, 0.02) * gauss(x, 0.03);
    pos.setXYZ(i, x, y + HEAD.cy, z);
  }
  sph.computeVertexNormals();
  // 뒤쪽 꼭짓점이 어느 옆인지: 구의 u가 0.5보다 작으면 +x 쪽
  faceUV(sph, (i) => (su.getX(i) < 0.5 ? 1 : -1));
  const parts: THREE.BufferGeometry[] = [sph.toNonIndexed()];
  // 코: 하나의 매끈한 덩어리. 위(콧등)는 좁고 얼굴 쪽으로 기울고, 아래(코끝·콧방울)는 둥글고 넓다. 2cm 남짓 앞으로
  {
    const g = new THREE.SphereGeometry(1, high ? 10 : 7, high ? 9 : 6);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const t = (y + 1) / 2; // 0 코끝 아래, 1 콧등 위
      const w = lerp(1.18, 0.5, ss(t, 0.15, 0.9)) * (z > 0 ? 1.15 : 1);
      const d = lerp(1, 0.55, ss(t, 0.2, 1));
      p.setXYZ(i, x * 0.0125 * w, y * 0.027, z * 0.0125 * d);
    }
    g.computeVertexNormals();
    const n = g.rotateX(0.34).translate(0, HEAD.cy - 0.012, -0.098).toNonIndexed();
    faceUV(n);
    parts.push(n);
  }
  // 귀: 머리 옆, 눈높이(멀리서도 머리 옆 윤곽이 보이게)
  for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(1, high ? 7 : 5, high ? 6 : 4).scale(0.011, 0.031, 0.019).rotateY(s * 0.4).translate(s * 0.08, HEAD.cy + 0.0, 0.012).toNonIndexed();
    faceUV(e);
    parts.push(e);
  }
  // 목
  const neck = new THREE.CylinderGeometry(0.051, 0.058, 0.1, 8, 1, true).translate(0, 0.02, 0.004).toNonIndexed();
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
/** 얼굴 그림의 바탕 회색(sRGB 222 → 선형 0.73). 피부색에 1/0.73을 곱해 넣으면 바탕이 피부색이 되고,
 *  그보다 밝은 붓자국(볼·콧등의 빛)도 그릴 수 있다 */
const FACE_BASE = 222;
export const FACE_GAIN = 1 / Math.pow((FACE_BASE / 255 + 0.055) / 1.055, 2.4);
function paintFace(g: CanvasRenderingContext2D, C: number, r: () => number) {
  const U = (x: number) => (0.5 + x / FACE_W) * C;
  const V = (y: number) => (0.5 - y / FACE_H) * C;
  const px = (m: number) => (m / FACE_W) * C;
  const py = (m: number) => (m / FACE_H) * C;
  const lw = (k: number) => Math.max(1, (C / 128) * k);
  const ell = (x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => {
    g.beginPath();
    g.ellipse(U(x), V(y), px(rx), py(ry), rot, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  const stroke = (pts: [number, number][], color: string, width: number) => {
    g.beginPath();
    g.moveTo(U(pts[0][0]), V(pts[0][1]));
    if (pts.length === 3) g.quadraticCurveTo(U(pts[1][0]), V(pts[1][1]), U(pts[2][0]), V(pts[2][1]));
    else for (const p of pts.slice(1)) g.lineTo(U(p[0]), V(p[1]));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.stroke();
  };
  const warm = 0.07 + r() * 0.1,
    gap = 0.029 + r() * 0.004,
    eyeW = 0.0105 + r() * 0.0025,
    lid = 0.0028 + r() * 0.0016,
    brow = 0.5 + r() * 0.35,
    browUp = r() * 0.004,
    mouthW = 0.014 + r() * 0.006,
    lips = 0.18 + r() * 0.2,
    smile = r() * 0.0028,
    age = r();
  // 1) 그늘: 눈두덩, 콧방울 옆, 코 밑, 아랫입술 밑, 턱 옆, 관자놀이
  for (const s of [-1, 1]) {
    ell(s * 0.031, 0.007, 0.022, 0.013, 'rgba(96,52,46,0.2)');
    ell(s * 0.014, -0.012, 0.006, 0.02, 'rgba(110,60,52,0.12)');
    ell(s * 0.062, -0.06, 0.02, 0.042, 'rgba(92,62,66,0.12)');
    ell(s * 0.066, 0.03, 0.014, 0.03, 'rgba(92,62,70,0.08)');
  }
  ell(0, -0.036, 0.014, 0.005, 'rgba(92,46,40,0.26)');
  ell(0, -0.07, 0.014, 0.005, 'rgba(100,54,48,0.12)');
  // 2) 따뜻한 볼과 코끝
  for (const s of [-1, 1]) for (const k of [1, 0.7, 0.45]) ell(s * 0.046, -0.026, 0.026 * k, 0.02 * k, `rgba(214,88,66,${warm * 0.55})`);
  ell(0, -0.023, 0.011, 0.009, `rgba(214,96,78,${warm * 0.6})`);
  // 3) 붓자국: 이마는 옆으로, 볼은 비스듬히 아래로, 콧등은 세로로. 밝은 결과 따뜻한 결이 섞인다
  for (let i = 0; i < 70; i++) {
    const x = (r() - 0.5) * 0.15,
      y = -0.1 + r() * 0.19;
    if (Math.abs(y - 0.006) < 0.012 && Math.abs(Math.abs(x) - gap) < 0.016) continue; // 눈은 비운다
    const a = y > 0.03 ? (r() - 0.5) * 0.6 : Math.abs(x) > 0.025 ? Math.sign(x) * (0.6 + r() * 0.5) : Math.PI / 2 + (r() - 0.5) * 0.4;
    const l = 0.007 + r() * 0.012;
    const c = r();
    const col = c < 0.45 ? `rgba(255,244,228,${0.14 + r() * 0.16})` : c < 0.85 ? `rgba(214,112,84,${0.08 + r() * 0.1})` : `rgba(110,92,128,${0.06 + r() * 0.06})`;
    stroke(
      [
        [x, y],
        [x + Math.cos(a) * l, y - Math.sin(a) * l],
      ],
      col,
      lw(1.4 + r() * 1.6),
    );
  }
  // 4) 눈썹: 짧은 털 결 여러 줄
  for (const s of [-1, 1])
    for (let k = 0; k < 7; k++) {
      const t = k / 6;
      const x0 = s * (0.012 + t * 0.03),
        y0 = 0.024 + Math.sin(t * Math.PI) * (0.004 + browUp) - t * 0.002;
      stroke(
        [
          [x0, y0 - 0.002],
          [x0 + s * 0.006, y0 + 0.002],
        ],
        `rgba(46,30,22,${brow * (0.6 + 0.4 * Math.sin(t * Math.PI))})`,
        lw(1.6),
      );
    }
  // 5) 눈: 짙은 윗눈꺼풀 선, 눈동자, 옅은 아랫눈꺼풀, 작은 빛
  for (const s of [-1, 1]) {
    const ex = s * gap,
      ey = 0.006;
    stroke(
      [
        [ex - eyeW, ey - 0.0005],
        [ex, ey + lid * 1.6],
        [ex + eyeW, ey + 0.0008],
      ],
      'rgba(28,16,14,0.9)',
      lw(2.2),
    );
    ell(ex, ey - 0.0002, 0.0042, 0.0045, 'rgba(34,22,18,0.82)');
    stroke(
      [
        [ex - eyeW * 0.8, ey - lid],
        [ex, ey - lid * 1.8],
        [ex + eyeW * 0.8, ey - lid * 0.9],
      ],
      'rgba(90,50,44,0.3)',
      lw(1),
    );
    ell(ex + 0.0018, ey + 0.0014, 0.0012, 0.0012, 'rgba(255,255,255,0.45)');
    if (age > 0.6) stroke([[ex - eyeW * 0.6, ey - 0.011], [ex, ey - 0.013], [ex + eyeW * 0.7, ey - 0.01]], `rgba(96,56,50,${0.18 * age})`, lw(1));
  }
  // 6) 입: 윗입술 선, 아랫입술(조금 밝게), 입꼬리
  ell(0, -0.059, mouthW * 0.66, 0.0036, `rgba(184,84,78,${lips * 0.7})`);
  stroke(
    [
      [-mouthW, -0.054 + smile],
      [0, -0.0545 - smile * 0.5],
      [mouthW, -0.054 + smile],
    ],
    'rgba(96,36,34,0.55)',
    lw(1.6),
  );
  ell(0, -0.05, mouthW * 0.7, 0.003, 'rgba(150,66,60,0.16)');
  if (age > 0.5)
    for (const s of [-1, 1])
      stroke(
        [
          [s * 0.016, -0.033],
          [s * 0.027, -0.045],
          [s * 0.025, -0.06],
        ],
        `rgba(100,56,50,${0.16 * age})`,
        lw(1.2),
      );
}
export function faceAtlas(high: boolean) {
  const C = high ? 256 : 128,
    N = 4;
  const cv = document.createElement('canvas');
  cv.width = cv.height = C * N;
  const g = cv.getContext('2d')!;
  const base = `rgb(${FACE_BASE},${FACE_BASE},${FACE_BASE})`;
  g.fillStyle = base;
  g.fillRect(0, 0, C * N, C * N);
  for (let k = 0; k < FACES; k++) {
    g.save();
    g.translate((k % N) * C, Math.floor(k / N) * C);
    // 칸 크기만 다르고 같은 얼굴(낮음은 반 크기)
    paintFace(g, C, rng(77 + k * 131));
    g.restore();
  }
  // 살짝 흐리게(캔버스 필터가 없으면 그대로)
  const out = document.createElement('canvas');
  out.width = out.height = C * N;
  const o = out.getContext('2d')!;
  o.fillStyle = base;
  o.fillRect(0, 0, C * N, C * N);
  o.filter = high ? 'blur(0.9px)' : 'blur(0.5px)';
  o.drawImage(cv, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 수염: 턱과 아래 볼을 덮는 덩어리(턱끝이 조금 더 두툼), 코 밑 콧수염. 머리 좌표, 머리카락 색 */
export function beardGeometry(high: boolean) {
  const g = new THREE.SphereGeometry(1, high ? 18 : 11, high ? 9 : 6, (3 * Math.PI) / 2 - 1.75, 3.5, 0.5 * Math.PI, 0.46 * Math.PI);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i),
      dz = pos.getZ(i);
    let dy = pos.getY(i);
    const hl = Math.hypot(dx, dz) || 1e-6;
    const d = Math.acos(clamp(-dz / hl, -1, 1)); // 0 얼굴 앞, π/2 옆
    // 위 경계: 앞은 아랫입술 밑, 옆으로 갈수록 귀 높이(구레나룻)까지 올라간다
    const top = lerp(-0.068, -0.004, ss(d, 0.35, 1.25)) / HEAD.ry;
    if (dy > top) dy = top;
    const front = ss(-dz, 0.25, 0.85),
      low = ss(-dy, 0.0, 0.95);
    const k = 1.07 + 0.06 * ss(-dy, 0.7, 0.97) * front;
    const e = Math.sqrt(Math.max(0, 1 - dy * dy)) / (hl || 1);
    pos.setXYZ(i, dx * e * HEAD.rx * (1 - 0.16 * low) * k, dy * HEAD.ry * (1 + 0.07 * front * ss(-dy, 0.7, 0.97)) + HEAD.cy, dz * e * HEAD.rz * (1 - (0.05 + 0.07 * front) * low) * k);
  }
  g.computeVertexNormals();
  return g;
}
export function mustacheGeometry(high: boolean) {
  // 윗입술을 덮는 납작한 활 모양(가운데가 조금 높고 양 끝이 입꼬리로 살짝 내려온다)
  return new THREE.TorusGeometry(0.034, 0.0058, high ? 6 : 4, high ? 12 : 8, Math.PI * 0.5)
    .rotateZ(Math.PI * 0.25)
    .scale(1, 0.42, 0.62)
    .rotateX(-0.25)
    .translate(0, HEAD.cy - 0.061, -0.093);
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
      x = o.R[0] * hx * k * (1 - back * Math.min(0.36, -y * 1.25));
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
  // 머리카락: 굵은 붓자국 다발(결이 위에서 아래로)
  return brushTexture(909, { w: 64, h: 128, strokes: 260, width: [1.5, 4], hem: false });
}

// ── 옷 ───────────────────────────────────────────────────────
/** 결 텍스처: 위아래로 흐르는 짧은 붓자국(밝고 어두운). 머리카락 결에 쓴다. 색은 인스턴스 색에 곱한다.
 *  회전체 UV는 u가 둘레, v가 길이라 결이 옷의 세로 주름을 따른다. 아래쪽 띠(밑단·소맷부리)는 조금 어둡다 */
export function brushTexture(seed: number, o: { w?: number; h?: number; strokes?: number; width?: [number, number]; hem?: boolean } = {}) {
  const W = o.w ?? 128,
    H = o.h ?? 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(214,214,214)';
  g.fillRect(0, 0, W, H);
  const r = rng(seed);
  const [w0, w1] = o.width ?? [2, 5];
  g.lineCap = 'round';
  for (let i = 0; i < (o.strokes ?? 560); i++) {
    const x = r() * W,
      y = r() * H,
      l = 6 + r() * 18,
      a = (r() - 0.5) * 1.3;
    const light = r() < 0.5;
    g.strokeStyle = light ? `rgba(255,250,240,${0.07 + r() * 0.15})` : `rgba(20,16,30,${0.06 + r() * 0.15})`;
    g.lineWidth = w0 + r() * (w1 - w0);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.sin(a) * l * 0.5 + (r() - 0.5) * 3, y + l * 0.5, x + Math.sin(a) * l, y + Math.cos(a) * l);
    g.stroke();
    // 위아래로 이어 그려 이음매가 없게
    if (y + l > H) {
      g.beginPath();
      g.moveTo(x, y - H);
      g.lineTo(x + Math.sin(a) * l, y - H + Math.cos(a) * l);
      g.stroke();
    }
  }
  if (o.hem !== false) {
    const hem = g.createLinearGradient(0, H * 0.9, 0, H);
    hem.addColorStop(0, 'rgba(0,0,0,0)');
    hem.addColorStop(0.5, 'rgba(10,8,16,0.2)');
    hem.addColorStop(1, 'rgba(10,8,16,0.1)');
    g.fillStyle = hem;
    g.fillRect(0, H * 0.9, W, H * 0.1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 치마·원피스·코트 자락: 허리에서 무릎 아래로 퍼진다(길이·퍼짐은 사람마다 배율로) */
export function skirtGeometry(high: boolean) {
  return lathe(
    [
      [0, -0.5],
      [0.235, -0.5],
      [0.232, -0.47],
      [0.215, -0.34],
      [0.19, -0.2],
      [0.168, -0.06],
      [0.158, 0.03],
      [0.152, 0.09],
    ],
    high ? 14 : 9,
  ).scale(1.1, 1, 0.82);
}
/** 스카프: 목을 두른 둥근 고리와 앞으로 늘어진 한 자락. 골반 좌표 */
export function scarfGeometry(high: boolean) {
  return mergeGeometries([
    new THREE.TorusGeometry(0.072, 0.026, high ? 7 : 5, high ? 14 : 9).rotateX(Math.PI / 2).scale(1.12, 1, 0.95).translate(0, 0.505, 0.004),
    new THREE.CapsuleGeometry(0.024, 0.17, 2, high ? 7 : 5).scale(1.25, 1, 0.55).rotateZ(0.12).rotateX(-0.12).translate(-0.045, 0.39, -0.085),
  ])!;
}
/** 베레모(비스듬히 얹은 납작한 모자), 버킷햇(둥근 챙), 꽃핀. 머리 좌표 */
export function beretGeometry(high: boolean) {
  return mergeGeometries([
    new THREE.SphereGeometry(1, high ? 14 : 9, high ? 8 : 6).scale(0.112, 0.042, 0.11).rotateZ(-0.22).translate(0.012, HEAD.cy + 0.088, 0.01),
    new THREE.CylinderGeometry(0.006, 0.006, 0.02, 5).rotateZ(-0.22).translate(0.022, HEAD.cy + 0.133, 0.01),
  ])!;
}
export function bucketGeometry(high: boolean) {
  const seg = high ? 16 : 10;
  return mergeGeometries([
    new THREE.CylinderGeometry(0.083, 0.095, 0.075, seg, 1, false).translate(0, HEAD.cy + 0.098, 0.004),
    lathe(
      [
        [0.09, 0.0],
        [0.128, -0.03],
        [0.13, -0.038],
        [0.09, -0.012],
        [0.09, 0.0],
      ],
      seg,
    ).translate(0, HEAD.cy + 0.068, 0.004),
  ])!;
}
export function flowerGeometry() {
  const petals: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    petals.push(new THREE.SphereGeometry(0.012, 6, 4).scale(1, 0.6, 1).translate(Math.cos(a) * 0.012, 0, Math.sin(a) * 0.012));
  }
  return mergeGeometries(petals)!.rotateZ(0.9).translate(0.05, HEAD.cy + 0.075, 0.055);
}
/** 토트백: 가방 몸과 어깨에 건 끈. 오른쪽에 멘 모양(왼쪽은 뒤집어 쓴다). 골반 좌표 */
export function toteGeometry() {
  return mergeGeometries([
    new THREE.BoxGeometry(0.06, 0.3, 0.3).translate(0.25, 0.02, 0.0),
    new THREE.BoxGeometry(0.012, 0.32, 0.018).rotateZ(0.17).translate(0.225, 0.33, -0.07),
    new THREE.BoxGeometry(0.012, 0.32, 0.018).rotateZ(0.17).translate(0.225, 0.33, 0.07),
  ])!;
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
