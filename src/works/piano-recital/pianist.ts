// 연주자: 한 덩어리로 이어진 몸(스킨드 메시)과 뼈대.
// · 몸통·팔·다리·손은 관절 사이를 링으로 이어 감싼 연속 메시이고, 관절 가까이에서는 두 뼈의 가중치가 섞여
//   어깨→팔꿈치→손목→손끝이 끊기지 않고 휜다. 손은 손가락 사이와 엄지 두덩까지 이어진 하나의 매끄러운 표면이다.
// · 머리는 정이십면체를 잘게 나눈 구를 조각해(이마뼈·눈두덩·광대·콧대·코끝·입술·턱) 얼굴을 짓고, 감은 눈꺼풀 선·눈썹·귀를 붙인다.
// · 팔: 어깨→손목 두 뼈 IK, 팔꿈치는 몸 바깥 아래로. 아래팔 뼈의 비틀림은 손등 방향을 따라 손목에서 이어진다.
// · 손가락: 마디 셋(엄지는 손허리뼈와 둘)을 평면 IK로 풀어 손끝이 건반 윗면에 정확히 닿는다(누르면 건반과 함께 내려간다).
//   치지 않는 손가락은 건반 위 몇 mm에서 살짝 굽혀 쉰다.
// · 오른발은 페달 갈이에 맞춰 뗐다 밟는다.
// 좌표: 뿌리(root)는 의자 위 엉덩관절 아래 바닥, 연주자는 -z(피아노)를 본다. 뼈는 모두 뿌리의 자식이고 매 프레임 자리와 방향을 직접 정한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KEY_TOP, WW, isBlack, keySurface, keyX, keyZ } from './piano';
import { keyPressure, type Note, type Piece } from './piece';
import { HandPath } from './hand-path';
import { facet, type Materials } from './styles';

export interface Look {
  skin: string;
  lip: string;
  hair: string;
  hairStyle: 'bun' | 'bob' | 'short' | 'wavy';
  top: string;
  topKind: 'dress' | 'tuxedo';
  accent: string;
  shirt: string;
  bottom: string;
  skirt: boolean;
  shoe: string;
}

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

// ── 몸 치수(m) ─────────────────────────────────────────────
/** 엉덩관절 높이(의자 윗면 0.48 위에 앉은 자리) */
export const HIP_Y = 0.555;
const CHEST_UP = 0.24,
  NECK_UP = 0.215,
  HEAD_UP = 0.075;
const SH = V(0.178, 0.178, 0.006); // 가슴뼈 기준 어깨
const UPPER = 0.29,
  FORE = 0.262,
  PALM = 0.088;
/** [세 마디의 길이, 반지름, 손목에서 뿌리까지의 옆·앞·위 거리]. 오른손 엄지 쪽이 -x. */
const FING: [number, number, number, number, number, number, number][] = [
  [0.043, 0.026, 0.021, 0.0094, -0.024, PALM, 0.006],
  [0.047, 0.029, 0.022, 0.0097, -0.006, PALM + 0.002, 0.008],
  [0.044, 0.028, 0.021, 0.0091, 0.012, PALM - 0.003, 0.006],
  [0.037, 0.021, 0.019, 0.0081, 0.028, PALM - 0.011, 0.003],
];
const THUMB = { meta: 0.046, prox: 0.032, dist: 0.026, r: 0.0118, off: -0.026, depth: 0.022, drop: 0.008, roll: 1.12, opposition: 0.63 };
function digitBase(wrist: V3, f: V3, l: V3, u: V3, side: number, digit: number) {
  const offset = digit ? FING[digit - 1][4] : THUMB.off;
  const depth = digit ? FING[digit - 1][5] : THUMB.depth;
  const height = digit ? FING[digit - 1][6] : -THUMB.drop;
  return wrist.clone().addScaledVector(f, depth).addScaledVector(l, side * offset).addScaledVector(u, height);
}
function thumbDirection(f: V3, l: V3, u: V3, side: number) {
  return f.clone().multiplyScalar(0.80).addScaledVector(l, side * -0.60).addScaledVector(u, -0.09).normalize();
}
/** 손가락(검지·가운데·약지·새끼)이 옆으로 벌어지는 한계(라디안) */
const SPREAD = [0.55, 0.3, 0.36, 0.5];
const THIGH = 0.44,
  SHIN = 0.45;
/** 검은 건반 윗면(흰 건반보다 1.8cm 위) */
const keyTopY = (m: number) => KEY_TOP + (isBlack(m) ? 0.018 : 0);
/** 손끝 살의 두께: 손끝 뼈 끝이 건반 윗면에서 이만큼 위 */
const PAD = 0.0075;

// ── 뼈대 ─────────────────────────────────────────────────
class Rig {
  bones: THREE.Bone[] = [];
  private idx = new Map<string, number>();
  add(name: string) {
    const b = new THREE.Bone();
    b.name = name;
    this.idx.set(name, this.bones.length);
    this.bones.push(b);
    return this.bones.length - 1;
  }
  i(name: string) {
    return this.idx.get(name)!;
  }
  b(name: string) {
    return this.bones[this.i(name)];
  }
}
const _m = new THREE.Matrix4(),
  _x = V(),
  _y = V(),
  _z = V();
/** 뼈를 p에 두고 +y가 dir, +z가 up 쪽을 보게 */
function aim(b: THREE.Object3D, p: V3, dir: V3, up: V3) {
  _y.copy(dir).normalize();
  _z.copy(up).addScaledVector(_y, -up.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  _z.normalize();
  _x.crossVectors(_y, _z);
  _m.makeBasis(_x, _y, _z);
  b.position.copy(p);
  b.quaternion.setFromRotationMatrix(_m);
}

// ── 링을 이어 감싼 메시(스킨) ─────────────────────────────────
interface Ring {
  c: V3;
  dir: V3;
  up: V3;
  rx: number;
  ry: number;
  /** [뼈 a, 뼈 b, b의 몫] */
  w: [number, number, number];
  /** 위(up)쪽 반을 더 부풀리기(팔꿈치 뒤 같은 곳) */
  dy?: number;
}
function loft(rings: Ring[], seg: number, capStart = true, capEnd = true) {
  const pos: number[] = [],
    si: number[] = [],
    sw: number[] = [],
    idx: number[] = [];
  const side = V(),
    upn = V();
  for (const r of rings) {
    side.crossVectors(r.dir, r.up).normalize();
    upn.crossVectors(side, r.dir).normalize();
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const p = r.c
        .clone()
        .addScaledVector(side, Math.cos(a) * r.rx)
        .addScaledVector(upn, Math.sin(a) * r.ry + (r.dy ?? 0) * Math.max(0, Math.sin(a)));
      pos.push(p.x, p.y, p.z);
      si.push(r.w[0], r.w[1], 0, 0);
      sw.push(1 - r.w[2], r.w[2], 0, 0);
    }
  }
  for (let j = 0; j < rings.length - 1; j++)
    for (let k = 0; k < seg; k++) {
      const a = j * seg + k,
        b = j * seg + ((k + 1) % seg),
        c = (j + 1) * seg + k,
        d = (j + 1) * seg + ((k + 1) % seg);
      idx.push(a, c, b, b, c, d);
    }
  const cap = (j: number, flip: boolean, push: number) => {
    const r = rings[j];
    const p = r.c.clone().addScaledVector(r.dir, push);
    const ci = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    si.push(r.w[0], r.w[1], 0, 0);
    sw.push(1 - r.w[2], r.w[2], 0, 0);
    for (let k = 0; k < seg; k++) {
      const a = j * seg + k,
        b = j * seg + ((k + 1) % seg);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  };
  if (capStart) cap(0, false, -Math.min(rings[0].rx, rings[0].ry) * 0.6);
  if (capEnd) cap(rings.length - 1, true, Math.min(rings[rings.length - 1].rx, rings[rings.length - 1].ry) * 0.7);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** 관절 점들을 따라 링을 놓는다. prof(s)는 길이 s에서의 [rx, ry], blend는 관절 둘레에서 두 뼈를 섞는 반폭 */
function chain(o: {
  pts: V3[];
  bones: number[];
  up: V3 | ((s: number) => V3);
  prof: (s: number, L: number) => [number, number];
  step: number;
  blend: number;
  to?: number;
  toBlend?: number;
  dy?: (s: number) => number;
  s0?: number;
  s1?: number;
}): Ring[] {
  const seg = o.pts.slice(1).map((p, i) => p.clone().sub(o.pts[i]));
  const len = seg.map((v) => v.length());
  const acc = [0];
  for (const l of len) acc.push(acc[acc.length - 1] + l);
  const L = acc[acc.length - 1];
  const s0 = o.s0 ?? 0,
    s1 = o.s1 ?? L;
  const samples = new Set<number>();
  for (let s = s0; s < s1; s += o.step) samples.add(+s.toFixed(4));
  samples.add(+s1.toFixed(4));
  // 관절 둘레는 촘촘히
  for (let j = 1; j < o.pts.length - 1; j++)
    for (const d of [-o.blend, -o.blend / 2, 0, o.blend / 2, o.blend]) if (acc[j] + d > s0 && acc[j] + d < s1) samples.add(+(acc[j] + d).toFixed(4));
  const list = [...samples].sort((a, b) => a - b);
  return list.map((s) => {
    let i = 0;
    while (i < len.length - 1 && s > acc[i + 1]) i++;
    const t = clamp((s - acc[i]) / len[i], 0, 1);
    const c = o.pts[i].clone().addScaledVector(seg[i], t);
    // 방향: 관절 둘레에서 앞뒤 마디의 방향을 섞는다(링이 서로 겹치지 않게)
    let dir = seg[i].clone().normalize();
    if (i < len.length - 1 && s > acc[i + 1] - o.blend) dir.lerp(seg[i + 1].clone().normalize(), 0.5 * ss(s, acc[i + 1] - o.blend, acc[i + 1])).normalize();
    if (i > 0 && s < acc[i] + o.blend) dir = seg[i - 1].clone().normalize().lerp(seg[i].clone().normalize(), 0.5 + 0.5 * ss(s, acc[i], acc[i] + o.blend)).normalize();
    // 가중치: 관절 앞뒤 blend 안에서 두 뼈를 섞는다
    let w: [number, number, number] = [o.bones[i], o.bones[i], 0];
    if (i > 0 && s < acc[i] + o.blend) w = [o.bones[i - 1], o.bones[i], ss(s, acc[i] - o.blend, acc[i] + o.blend)];
    if (i < len.length - 1 && s > acc[i + 1] - o.blend) w = [o.bones[i], o.bones[i + 1], ss(s, acc[i + 1] - o.blend, acc[i + 1] + o.blend)];
    if (o.to !== undefined && s > L - (o.toBlend ?? 0)) w = [o.bones[o.bones.length - 1], o.to, ss(s, L - o.toBlend!, L)];
    const [rx, ry] = o.prof(s, L);
    const up = typeof o.up === 'function' ? o.up(s) : o.up;
    return { c, dir, up, rx, ry, w, dy: o.dy?.(s) };
  });
}

// ── 손의 피부 ─────────────────────────────────────────
// 피부는 손목에서 다섯 손가락까지 고리의 정점을 공유한다. 손톱은 끝마디에 고정된 별도의 얇은 표면이다.
class HandSurface {
  points: V3[] = [];
  private indices: number[] = [];
  private bones: number[] = [];
  private weights: number[] = [];
  private colors: number[] = [];

  vertex(p: V3, bone: number, next = bone, weight = 0, tint?: THREE.Color) {
    this.bones.push(bone, next, 0, 0);
    this.weights.push(1 - weight, weight, 0, 0);
    this.colors.push(tint?.r ?? 1, tint?.g ?? 1, tint?.b ?? 1);
    return this.points.push(p) - 1;
  }
  boneAt(vertex: number) {
    return this.bones[4 * vertex];
  }
  quad(a: number, b: number, c: number, d: number) {
    this.indices.push(a, c, b, b, c, d);
  }
  /** 두 윤곽을 잇는다. 엄지 구멍과 엄지 밑동은 분할 수가 다르다. */
  bridge(a: number[], b: number[], perimeter?: number[]) {
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      const v = a[i % a.length], w = b[j % b.length];
      if ((perimeter?.[i + 1] ?? (i + 1) / a.length) <= (j + 1) / b.length) {
        i++;
        if (a.length > 1) this.indices.push(v, w, a[i % a.length]);
      } else {
        j++;
        if (b.length > 1) this.indices.push(v, w, b[j % b.length]);
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry().setFromPoints(this.points);
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bones, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
}

const DIGIT_SIDES = 16;
// 끝마디 길이의 비율, 반너비, 손등 쪽 높이, 지문 쪽 높이 (높이와 너비는 손가락 반지름 단위).
// 뼈 끝을 넘어 감싸는 살은 지문 쪽이 더 도톰하고, 손톱이 앉는 등 쪽은 완만하다.
const DISTAL = [
  [0, 0.86, 0.77, 0.72], [0.10, 0.83, 0.68, 0.70], [0.17, 0.80, 0.70, 0.70], [0.32, 0.75, 0.62, 0.72],
  [0.58, 0.76, 0.60, 0.76], [0.78, 0.71, 0.55, 0.72], [0.92, 0.59, 0.44, 0.61],
  [1.02, 0.42, 0.29, 0.45], [1.08, 0.22, 0.13, 0.24],
];
type BoneFrame = { p: V3; dir: V3; up: V3 };

function fingerSkin(skin: HandSurface, nails: HandSurface, frames: BoneFrame[], bones: number[], lengths: number[], r: number, thumb: boolean, nailBed: THREE.Color) {
  let root: number[] = [], last: number[] = [];
  // 손허리뼈의 중간에서 시작한 엄지는 아래의 손바닥 옆 구멍에 이어진다.
  const proximal = thumb
    ? [[0.82, 1.12, 0.95, 1.11], [0.93, 1.05, 0.91, 0.99]]
    : [[0.19, 0.96, 0.90, 0.86], [0.38, 1.00, 0.84, 0.89], [0.68, 0.87, 0.74, 0.79], [0.86, 0.91, 0.79, 0.76]];
  const middle = [[0, 1.00, 0.93, 0.8], [0.07, 0.98, 0.90, 0.78], [0.10, 0.97, 0.81, 0.77],
    [0.15, 0.94, 0.85, 0.77], [0.29, 0.84, 0.71, 0.76],
    [0.55, 0.80, 0.66, 0.73], [0.81, 0.81, 0.68, 0.70]];
  [proximal, middle, DISTAL].forEach((profile, j) => {
    const frame = frames[j];
    for (const [t, width, back, pad] of profile) {
      const center = frame.p.clone().addScaledVector(frame.dir, lengths[j] * t);
      const dir = frame.dir.clone(), up = frame.up.clone();
      let other = j, mix = 0;
      if (j > 0 && t < 0.2) {
        other = j - 1;
        mix = 0.5 * (1 - ss(t, 0, 0.2));
      } else if (j < 2 && t > 0.78) {
        other = j + 1;
        mix = 0.5 * ss(t, 0.78, 1);
      }
      dir.lerp(frames[other].dir, mix).normalize();
      const side = V().crossVectors(dir, up.lerp(frames[other].up, mix)).normalize();
      up.crossVectors(side, dir);
      const row = Array.from({ length: DIGIT_SIDES }, (_, k) => {
        const a = k * 2 * Math.PI / DIGIT_SIDES;
        const z = ((back - pad) + (back + pad) * Math.sin(a)) * 0.5;
        const p = center.clone().addScaledVector(side, r * width * Math.cos(a)).addScaledVector(up, r * z);
        const dorsal = Math.max(0, Math.sin(a));
        const fold = j > 0 && t === 0.10 ? dorsal ** 2 : 0;
        const blush = (j === 2 ? 0.7 : 1 - ss(t, 0, 0.45)) * 0.07;
        const tint = new THREE.Color(1 - 0.12 * fold, 1 - blush - 0.19 * fold, 1 - blush - 0.16 * fold);
        return skin.vertex(p, bones[j], bones[other], mix, tint);
      });
      if (last.length) skin.bridge(last, row);
      else root = row;
      last = row;
    }
  });
  const end = frames[2], length = lengths[2], bone = bones[2];
  skin.bridge(last, [skin.vertex(end.p.clone().addScaledVector(end.dir, length * 1.10).addScaledVector(end.up, -r * 0.05), bone)]);

  nailPlate(nails, end, bone, length, r, nailBed);
  return root;
}

/** 뿌리와 자유단의 모서리는 둥글게, 가로 단면은 같은 높이의 피부 타원을 따라 휜다. */
function nailPlate(nails: HandSurface, end: BoneFrame, bone: number, length: number, r: number, nailBed: THREE.Color) {
  const side = V().crossVectors(end.dir, end.up).normalize();
  const up = V().crossVectors(side, end.dir);
  const ivory = new THREE.Color('#f6dfcc');
  const across = 8;
  let previous: number[] = [];
  for (const v of [0, 0.09, 0.28, 0.55, 0.81, 0.90, 0.96, 1]) {
    const row: number[] = [];
    const tint = nailBed.clone().lerp(ivory, 0.70 * ss(v, 0.89, 0.97));
    for (let k = 0; k <= across; k++) {
      const u = 2 * k / across - 1;
      const corner = u ** 4;
      const t = lerp(0.34 + 0.10 * corner, 0.92 - 0.08 * corner, v);
      const i = DISTAL.findIndex(([s]) => s >= t);
      const a = DISTAL[i - 1], b = DISTAL[i], h = (t - a[0]) / (b[0] - a[0]);
      const width = lerp(a[1], b[1], h), back = lerp(a[2], b[2], h), pad = lerp(a[3], b[3], h);
      const x = u * width * (0.77 + 0.06 * Math.sin(Math.PI * v));
      const z = (back - pad + (back + pad) * Math.sqrt(1 - (x / width) ** 2)) / 2;
      const p = end.p.clone().addScaledVector(end.dir, length * t).addScaledVector(side, r * x).addScaledVector(up, r * z + 0.00010);
      row.push(nails.vertex(p, bone, bone, 0, tint));
    }
    if (previous.length) for (let k = 0; k < across; k++) nails.quad(previous[k + 1], previous[k], row[k + 1], row[k]);
    previous = row;
  }
}

function palmSkin(skin: HandSurface, wrist: BoneFrame, side: number, fore: number, hand: number, thumbBone: number, roots: number[][]) {
  const { p: w, dir: f } = wrist;
  const l = V().crossVectors(f, wrist.up).normalize(), u = V().crossVectors(l, f);
  // +x 가장자리에서 손등을 가로질러 -x로, 손바닥 쪽으로 되돌아온다.
  const fingers = roots.slice(1);
  if (side > 0) fingers.reverse();
  const half = DIGIT_SIDES / 2;
  const top = fingers.flatMap((r) => r.slice(0, half + 1));
  const bottom = fingers.slice().reverse().flatMap((r) => [...r.slice(half), r[0]]);
  const rim = [...top, ...bottom.slice(1, -1)];
  const n = rim.length;
  const coords = rim.map((i) => {
    const d = skin.points[i].clone().sub(w);
    return { x: d.dot(l), y: d.dot(u), z: d.dot(f) };
  });
  const radial = side > 0 ? top.length - 1 : 0;
  const wrap = (k: number) => (k + n) % n;
  const rows: number[][] = [];
  const bell = (x: number) => Math.exp(-x * x);
  // 손목, 손허리, 손등의 마디를 거쳐 각각의 손가락 밑동까지.
  for (const depth of [-0.024, -0.009, 0.008, 0.021, 0.036, 0.051, 0.064, 0.075, 0.084]) {
    const progress = ss(depth, 0.008, 0.105);
    const width = 0.026 + 0.013 * ss(depth, -0.005, 0.057);
    const thick = 0.018 - 0.006 * ss(depth, -0.006, 0.073);
    const row = coords.map((tip, k) => {
      const a = k * Math.PI * 2 / n, sin = Math.sin(a);
      const x = lerp(Math.cos(a) * width, tip.x, progress);
      const z = depth + progress * (tip.z - (PALM + 0.009));
      // 힘줄은 손목에서는 모이고 손허리뼈를 따라 퍼져 네 마디에서 솟는다.
      let ridge = 0;
      for (const digit of FING) {
        const axis = side * digit[4] * lerp(0.44, 1, progress);
        ridge += bell((x - axis) / 0.0045) * 0.0019 + bell((x - axis) / 0.008) * 0.0045 * bell((z - digit[5]) / 0.014);
      }
      const thenar = 0.009 * bell((side * x + 0.019) / 0.015) * bell((z - 0.04) / 0.028);
      const h = Math.sign(sin) * thick * Math.abs(sin) ** 0.65 + (sin > 0 ? ridge : -thenar) * Math.abs(sin);
      const y = lerp(h + FING[1][6] * progress, tip.y, 0.62 * ss(depth, 0.065, 0.093));
      const p = w.clone().addScaledVector(f, z).addScaledVector(l, x).addScaledVector(u, y);
      if (depth >= 0.075) return skin.vertex(p, hand, skin.boneAt(rim[k]), 0.58 * ss(depth, 0.068, 0.089));
      const thenarWeight = 0.74 * ss(-side * x, 0.006, 0.030) * bell((z - 0.049) / 0.035);
      if (depth >= 0.008) return skin.vertex(p, hand, thumbBone, thenarWeight);
      return skin.vertex(p, fore, hand, ss(depth, -0.022, 0.01));
    });
    rows.push(row);
  }
  rows.push(rim);
  skin.bridge([skin.vertex(w.clone().addScaledVector(f, -0.025), fore)], rows[0]);
  // 엄지 옆면을 열어 손허리뼈를 감싼다. 첫 물갈퀴와 두덩은 벌림에 따라 함께 움직인다.
  const lo = 3, hi = 7, span = 9;
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < n; k++) {
    if (j >= lo && j < hi && wrap(k - radial + span) < 2 * span) continue;
    const next = wrap(k + 1);
    skin.quad(rows[j][k], rows[j][next], rows[j + 1][k], rows[j + 1][next]);
  }
  const hole: number[] = [];
  for (let k = -span; k < span; k++) hole.push(rows[lo][wrap(radial + k)]);
  for (let j = lo; j < hi; j++) hole.push(rows[j][wrap(radial + span)]);
  for (let k = span; k > -span; k--) hole.push(rows[hi][wrap(radial + k)]);
  for (let j = hi; j > lo; j--) hole.push(rows[j][wrap(radial - span)]);
  const thumb = roots[0];
  const center = (loop: number[]) => loop.reduce((v, i) => v.add(skin.points[i]), V()).divideScalar(loop.length);
  const holeCenter = center(hole), thumbCenter = center(thumb);
  const startDir = skin.points[hole[0]].clone().sub(holeCenter).normalize();
  const scores = thumb.map((i) => skin.points[i].clone().sub(thumbCenter).normalize().dot(startDir));
  const first = scores.indexOf(Math.max(...scores));
  const thumbRim = [...thumb.slice(first), ...thumb.slice(0, first)];
  // 손바닥 쪽 구멍은 길쭉하고 모서리마다 정점 간격이 다르다. 실제 둘레 길이로 엄지 단면에 대응시킨다.
  const distances = [0];
  hole.forEach((i, k) => distances.push(distances[k] + skin.points[i].distanceTo(skin.points[hole[(k + 1) % hole.length]])));
  const perimeter = distances.map((d) => d / distances[hole.length]);
  const webCenter = thumbCenter.clone().lerp(holeCenter, 0.48);
  const web = hole.map((i, k) => {
    const t = perimeter[k] * thumbRim.length, j = Math.floor(t);
    const p = skin.points[thumbRim[j]].clone().lerp(skin.points[thumbRim[(j + 1) % thumbRim.length]], t - j);
    p.lerp(skin.points[i], 0.48);
    const normal = p.clone().sub(webCenter).normalize();
    return skin.vertex(p.addScaledVector(normal, 0.002), hand, thumbBone, 0.67);
  });
  skin.bridge(hole, web);
  skin.bridge(web, thumbRim, perimeter);
}

// ── 손가락 평면 IK ─────────────────────────────────────────
/** 마디 길이 l1,l2,l3(셋째 마디는 둘째의 0.7배만큼 함께 굽는다)로 마디뿌리에서 (a 앞, b 아래)에 닿는 각 [φ, θ] */
function solveFinger(l1: number, l2: number, l3: number, a: number, b: number, contact = false): [number, number] {
  const dist = Math.hypot(a, b);
  const reach = (th: number) => {
    const x = l1 + l2 * Math.cos(th) + l3 * Math.cos(th * 1.7),
      y = l2 * Math.sin(th) + l3 * Math.sin(th * 1.7);
    return [x, y, Math.hypot(x, y)] as const;
  };
  let lo = contact ? 0 : 0.05,
    hi = contact ? 2.15 : 1.7;
  for (let k = 0; k < 22; k++) {
    const mid = (lo + hi) / 2;
    if (reach(mid)[2] > dist) lo = mid;
    else hi = mid;
  }
  const th = (lo + hi) / 2;
  const [x, y] = reach(th);
  const phi = Math.atan2(b, a) - Math.atan2(y, x);
  return [contact ? phi : clamp(phi, -0.45, 1.35), th];
}

interface HandRig {
  side: 1 | -1;
  wrist: V3;
  smoothX: number;
  smoothZ: number;
  f: V3;
  u: V3;
  l: V3;
}

export class Pianist {
  root = new THREE.Group();
  private rig = new Rig();
  private skeleton: THREE.Skeleton;
  private lids: THREE.Object3D[] = [];
  private hands: HandRig[] = [];
  private paths?: HandPath[];
  private pads = new Map<string, V3[]>();
  private groups: { t: number; x: number; z: number; notes: Note[] }[][] = [[], []];
  private blinkAt = 2;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor(
    private look: Look,
    private mats: Materials,
    private piece: Piece,
    high: boolean,
  ) {
    const R = this.rig;
    for (const n of ['pelvis', 'chest', 'neck', 'head']) R.add(n);
    for (const s of ['L', 'R']) {
      for (const n of ['upper', 'fore', 'hand', 't0', 't1', 't2']) R.add(n + s);
      for (let f = 1; f <= 4; f++) for (let j = 0; j < 3; j++) R.add(`f${f}${j}${s}`);
      for (const n of ['thigh', 'shin', 'foot']) R.add(n + s);
    }
    for (const b of R.bones) this.root.add(b);
    this.skeleton = new THREE.Skeleton(R.bones);

    // 묶음 자세(바인드): 의자에 앉아 건반 쪽으로 팔을 뻗은 모양. 연주 자세와 가까워 관절의 찌그러짐이 적다
    const bind = this.bindPose();
    this.applyPose(bind);
    this.root.updateMatrixWorld(true);
    this.skeleton.calculateInverses();

    this.buildBody(bind, high);
    this.flushSkinned();
    this.buildHead(high);
    if (piece.reviewed) this.paths = [new HandPath(piece.notes, 0), new HandPath(piece.notes, 1)];
    else this.planHands();
    for (const side of [-1, 1] as const) this.hands.push({ side, wrist: V(side * 0.16, KEY_TOP + 0.05, 0.1), smoothX: side * 0.16, smoothZ: 0.1, f: V(0, 0, -1), u: V(0, 1, 0), l: V(1, 0, 0) });
  }

  private bindPose(): Pose {
    const p = new Pose();
    p.spine(0.08, 0, 0);
    for (const side of [-1, 1] as const) {
      const S = p.shoulder(side);
      const E = S.clone().add(V(side * 0.07, -0.22, -0.16));
      const W = E.clone().add(V(-side * 0.03, -0.035, -0.255));
      p.arm(side, S, E, W, V(0, -0.04, -1).normalize(), V(0, 1, 0));
      p.fingersRest(side);
      p.leg(side, V(side * 0.095, HIP_Y - 0.01, -0.02), V(side * 0.11, HIP_Y - 0.02, -0.45), V(side * 0.12, 0.1, -0.52));
    }
    return p;
  }

  private applyPose(p: Pose) {
    for (const [name, t] of p.t) aim(this.rig.b(name), t.p, t.dir, t.up);
  }

  /** 같은 재질의 몸 조각은 모았다가 하나의 스킨드 메시로 합친다(그리기 호출을 줄인다) */
  private pending = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private skinned(g: THREE.BufferGeometry, m: THREE.Material, doubleSide = false) {
    if (doubleSide) m.side = THREE.DoubleSide;
    const list = this.pending.get(m) ?? [];
    list.push(g);
    this.pending.set(m, list);
  }
  private flushSkinned() {
    for (const [m, gs] of this.pending) {
      const indexed = gs.every((g) => g.index);
      const g = mergeGeometries(
        gs.map((x) => {
          for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'color', 'skinIndex', 'skinWeight'].includes(k)) x.deleteAttribute(k);
          return !indexed && x.index ? x.toNonIndexed() : x;
        }),
      )!;
      gs.forEach((x) => x.dispose());
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      mesh.bind(this.skeleton, new THREE.Matrix4());
      this.disposables.push(g);
    }
    this.pending.clear();
  }

  // ── 몸 ─────────────────────────────────────────────────────
  private buildBody(P: Pose, high: boolean) {
    const L = this.look;
    const R = this.rig;
    const cloth = this.mats.get(L.top, L.topKind === 'dress' ? 'velvet' : 'cloth');
    const skin = this.mats.get(L.skin, 'skin');
    const pants = this.mats.get(L.bottom, 'cloth');
    const TS = high ? 14 : 12; // 몸통 둘레
    const AS = high ? 9 : 8; // 팔

    const pelvis = R.i('pelvis'),
      chest = R.i('chest'),
      neck = R.i('neck'),
      head = R.i('head');
    // 몸통: 엉덩이 → 허리 → 가슴 → 어깨 → 목 밑. 바인드 자세의 가슴 기울기를 따라 링을 놓는다
    const pv = P.get('pelvis').p,
      cp = P.get('chest');
    const prof: [number, number, number, number][] = [
      // [골반에서 높이, 반너비, 반두께, 앞뒤 중심]
      [-0.09, 0.0, 0.0, 0.02],
      [-0.08, 0.13, 0.1, 0.02],
      [-0.03, 0.165, 0.115, 0.015],
      [0.06, 0.158, 0.1, 0.0],
      [0.16, 0.14, 0.092, -0.005],
      [0.26, 0.148, 0.1, -0.01],
      [0.34, 0.165, 0.108, -0.008],
      [0.4, 0.18, 0.1, 0.0],
      [0.44, 0.172, 0.088, 0.006],
      [0.47, 0.13, 0.07, 0.008],
      [0.495, 0.07, 0.055, 0.008],
      [0.5, 0.0, 0.0, 0.008],
    ];
    const along = (h: number, cz: number) => {
      // 골반 위 CHEST_UP까지는 곧게, 그 위는 가슴뼈 방향(바인드의 숙임)을 따른다
      if (h <= CHEST_UP) return pv.clone().add(V(0, h, cz));
      return cp.p.clone().addScaledVector(cp.dir, h - CHEST_UP).addScaledVector(cp.up, -cz);
    };
    const torso: Ring[] = prof.map(([h, rx, rz, cz]) => {
      const w: [number, number, number] = h < 0.46 ? [pelvis, chest, ss(h, 0.04, 0.3)] : [chest, neck, ss(h, 0.46, 0.52) * 0.3];
      const dir = h <= CHEST_UP ? V(0, 1, 0) : cp.dir.clone();
      return { c: along(h, cz), dir, up: V(0, 0, -1), rx: Math.max(rx, 0.001), ry: Math.max(rz, 0.001), w };
    });
    this.skinned(facet(loft(torso, TS, false, false), 0.003, 1), cloth);
    // 목: 가슴 → 목 → 머리 밑(살)
    const np = P.get('neck'),
      hp = P.get('head');
    const neckRings: Ring[] = [
      { c: along(0.44, -0.012), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.056, ry: 0.052, w: [chest, neck, 0.15] },
      { c: np.p.clone().addScaledVector(np.dir, 0.0), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.05, ry: 0.05, w: [chest, neck, 0.6] },
      { c: np.p.clone().addScaledVector(np.dir, 0.05), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.047, ry: 0.049, w: [neck, head, 0.25] },
      { c: hp.p.clone().addScaledVector(hp.dir, 0.03), dir: hp.dir.clone(), up: V(0, 0, -1), rx: 0.043, ry: 0.047, w: [neck, head, 1] },
    ];
    this.skinned(facet(loft(neckRings, 10, false, true), 0.0012, 2), skin);
    // 웃옷 자락(턱시도): 허리 아래로 퍼져 의자를 덮는다
    if (L.topKind === 'tuxedo') {
      const hem: Ring[] = [
        [0.12, 0.15, 0.1, 0],
        [0.02, 0.165, 0.112, 0.01],
        [-0.06, 0.18, 0.13, 0.03],
        [-0.12, 0.19, 0.145, 0.05],
      ].map(([h, rx, rz, cz]) => ({ c: pv.clone().add(V(0, h, cz)), dir: V(0, -1, 0), up: V(0, 0, -1), rx, ry: rz, w: [pelvis, chest, h > 0.06 ? 0.4 : 0] as [number, number, number] }));
      this.skinned(facet(loft(hem, TS, false, false), 0.003, 3), cloth, true);
    }

    for (const side of [-1, 1] as const) {
      const s = side > 0 ? 'R' : 'L';
      const t = (n: string) => P.get(n + s);
      const S = t('upper').p,
        E = t('fore').p,
        W = t('hand').p;
      const handUp = t('hand').up;
      const upper = R.i('upper' + s),
        fore = R.i('fore' + s),
        hand = R.i('hand' + s);
      // 팔: 어깨 안쪽(가슴)에서 시작해 어깨 → 팔꿈치 → 손목. 굵기는 어깨 둥글기 → 위팔 → 팔꿈치 → 아래팔 근육 → 손목으로
      // 어깨 둥글기: 몸통 안쪽 위에서 내려와 어깨 관절을 지난다(견장처럼 솟지 않게)
      const pts = [S.clone().add(V(-side * 0.03, 0.035, 0.004)), S, E, W];
      const armProf = (sv: number): [number, number] => {
        const k = sv - 0.05;
        if (k < 0) return [lerp(0.03, 0.05, ss(sv, 0, 0.05)), lerp(0.03, 0.048, ss(sv, 0, 0.05))];
        if (k < 0.06) return [lerp(0.052, 0.05, k / 0.06), lerp(0.05, 0.047, k / 0.06)];
        if (k < UPPER - 0.035) return [lerp(0.052, 0.044, (k - 0.06) / (UPPER - 0.095)), lerp(0.049, 0.042, (k - 0.06) / (UPPER - 0.095))];
        if (k < UPPER + 0.02) return [0.043, 0.041];
        if (k < UPPER + 0.07) return [lerp(0.043, 0.046, (k - UPPER - 0.02) / 0.05), lerp(0.041, 0.041, 0)];
        const f = clamp((k - UPPER - 0.07) / (FORE - 0.07), 0, 1);
        const end = L.topKind === 'dress' ? [0.027, 0.02] : [0.036, 0.033];
        return [lerp(0.046, end[0], f), lerp(0.04, end[1], f)];
      };
        // 위팔 링은 앞(-z)을, 팔꿈치를 지나며 손등 방향으로 바뀐다(아래팔 뼈의 비틀림과 같게)
      const elbowS = 0.05 + UPPER;
      const armUp = (sv: number) => V(0, 0, -1).lerp(handUp, ss(sv, elbowS - 0.045, elbowS + 0.045)).normalize();
      const elbowBulge = (sv: number) => 0.005 * Math.exp(-((sv - elbowS) ** 2) / 0.0004);
      if (L.topKind === 'dress') {
        // 7부 소매: 팔꿈치 아래 6cm까지 옷, 그 아래는 살(손목에서 손뼈와 섞인다)
        const cut = elbowS + 0.06;
        const sl = chain({ pts, bones: [chest, upper, fore], up: armUp, prof: (sv) => armProf(sv).map((v) => v * 1.08) as [number, number], step: 0.03, blend: 0.035, s1: cut, dy: elbowBulge });
        const sk = chain({ pts, bones: [chest, upper, fore], up: armUp, prof: armProf, step: 0.025, blend: 0.035, s0: cut - 0.03, to: hand, toBlend: 0.018 });
        // 소매 끝은 열린 채(안쪽도 그린다): 뾰족한 마개 없이
        this.skinned(facet(loft(sl, AS, false, false), 0.0018, 4), cloth, true);
        this.skinned(facet(loft(sk, AS, false, false), 0.001, 5), skin);
      } else {
        const sl = chain({ pts, bones: [chest, upper, fore], up: armUp, prof: armProf, step: 0.03, blend: 0.035, dy: elbowBulge });
        this.skinned(facet(loft(sl, AS, false, false), 0.0018, 4), cloth);
        // 셔츠 소맷부리: 아래팔 뼈에 붙은 고리
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.022, AS, 1, true), this.mats.get(L.shirt, 'cloth'));
        (cuff.material as THREE.Material).side = THREE.DoubleSide;
        cuff.position.y = FORE - 0.008;
        R.b('fore' + s).add(cuff);
      }
      const surface = new HandSurface(), nails = new HandSurface();
      const roots: number[][] = [];
      const nailBed = new THREE.Color(L.skin).lerp(new THREE.Color('#d59691'), 0.57);
      for (let i = 0; i < 5; i++) {
        const names = [0, 1, 2].map((j) => (i ? `f${i}${j}` : `t${j}`) + s);
        const [a, b, c, radius] = i ? FING[i - 1] : [THUMB.meta, THUMB.prox, THUMB.dist, THUMB.r];
        roots.push(fingerSkin(surface, nails, names.map((name) => P.get(name)), names.map((name) => R.i(name)), [a, b, c], radius, i === 0, nailBed));
      }
      palmSkin(surface, t('hand'), side, fore, hand, R.i('t0' + s), roots);
      const handSkin = surface.geometry();
      for (let i = 0; i < 5; i++) this.measurePad(handSkin, (i ? `f${i}2` : 't2') + s, i ? FING[i - 1][2] : THUMB.dist);
      this.skinned(handSkin, this.mats.get(L.skin, 'hand'));
      this.skinned(nails.geometry(), this.mats.get('#ffffff', 'nail'));
    }

    // 다리, 신
    for (const side of [-1, 1] as const) {
      const s = side > 0 ? 'R' : 'L';
      const H = P.get('thigh' + s).p,
        K = P.get('shin' + s).p,
        A = P.get('foot' + s).p;
      const rings = chain({
        pts: [H.clone().add(V(-side * 0.01, 0.03, 0.05)), H, K, A],
        bones: [pelvis, R.i('thigh' + s), R.i('shin' + s)],
        up: V(0, 1, 0).lerp(V(0, 0, -1), 0.3).normalize(),
        prof: (sv) => {
          const k = sv - 0.06;
          if (k < 0) return [0.088, 0.082];
          if (k < THIGH) return [lerp(0.088, 0.058, k / THIGH), lerp(0.08, 0.056, k / THIGH)];
          return [lerp(0.058, 0.044, (k - THIGH) / SHIN), lerp(0.056, 0.042, (k - THIGH) / SHIN)];
        },
        step: 0.05,
        blend: 0.05,
      });
      this.skinned(facet(loft(rings, AS, true, true), 0.003, 30 + side), L.skirt ? skin : pants);
      // 신(발 뼈): 앞코가 둥글고 굽이 있다. 발 뼈의 +y가 발끝
      const shoeG = mergeGeometries([
        new THREE.CapsuleGeometry(0.042, 0.17, 3, 8).scale(1, 1, 0.72).translate(0, 0.075, -0.012),
        new THREE.BoxGeometry(0.088, 0.25, 0.018).translate(0, 0.075, -0.047),
        new THREE.CylinderGeometry(0.04, 0.045, 0.07, 8).rotateX(Math.PI / 2).translate(0, 0, 0.02),
      ])!;
      const shoe = new THREE.Mesh(facet(shoeG, 0.002, 40 + side), this.mats.get(L.shoe, 'shoe'));
      shoe.castShadow = true;
      R.b('foot' + s).add(shoe);
    }
    if (L.skirt) {
      // 긴 치마: 허리에서 두 허벅지를 함께 덮는 무릎판 → 무릎에서 바닥으로 떨어지는 자락. 뒤는 의자 위에 조금 퍼진다
      const kneeL = P.get('shinL').p,
        kneeR = P.get('shinR').p;
      const knee = kneeL.clone().lerp(kneeR, 0.5);
      const skirtM = this.mats.get(L.bottom, 'velvet');
      const lapRings: Ring[] = [];
      for (let i = 0; i <= 8; i++) {
        const k = i / 8;
        const c = V(0, HIP_Y + 0.03, 0.06).lerp(V(knee.x, knee.y + 0.025, knee.z - 0.02), k);
        lapRings.push({ c, dir: V(0, -0.05, -1).normalize(), up: V(0, 1, 0), rx: lerp(0.19, 0.2, k), ry: lerp(0.1, 0.075, k), w: [pelvis, pelvis, 0] });
      }
      // 무릎에서 바닥까지: 앞이 조금 나오며 퍼진다
      const fall: Ring[] = [];
      for (let i = 0; i <= 6; i++) {
        const k = i / 6;
        const y = lerp(knee.y + 0.02, 0.012, k);
        fall.push({ c: V(knee.x, y, knee.z - 0.02 - 0.06 * k), dir: V(0, -1, 0), up: V(0, 0, -1), rx: lerp(0.2, 0.27, k), ry: lerp(0.085, 0.16, k), w: [pelvis, pelvis, 0] });
      }
      this.skinned(facet(loft(lapRings, TS, true, false), 0.003, 50), skirtM);
      this.skinned(facet(loft(fall, TS, false, false), 0.004, 51), skirtM, true);
      // 뒤·옆: 의자 위로 퍼진 엉덩이 쪽 자락
      const back: Ring[] = [
        [0.17, 0.15, 0.1],
        [0.06, 0.2, 0.15],
        [-0.04, 0.22, 0.17],
      ].map(([h, rx, rz]) => ({ c: V(0, HIP_Y + h, 0.02), dir: V(0, -1, 0), up: V(0, 0, -1), rx, ry: rz, w: [pelvis, chest, h > 0.1 ? 0.3 : 0] as [number, number, number] }));
      this.skinned(facet(loft(back, TS, false, true), 0.003, 52), skirtM);
    }

    // 가슴 뼈에 붙는 것: 턱시도의 셔츠 V·나비넥타이·옷깃, 드레스의 허리띠·목걸이
    // 가슴 뼈 좌표: +y가 척추 위, +z가 앞(연주자가 보는 쪽)
    const C = R.b('chest');
    const at = (y: number, front: number) => V(0, y - CHEST_UP, front);
    if (L.topKind === 'tuxedo') {
      const shirt = new THREE.Shape([new THREE.Vector2(-0.06, 0), new THREE.Vector2(0.06, 0), new THREE.Vector2(0, -0.21)]);
      const sm = new THREE.Mesh(new THREE.ShapeGeometry(shirt), this.mats.get(L.shirt, 'cloth'));
      sm.position.copy(at(0.475, 0.094));
      sm.rotation.x = 0.18;
      C.add(sm);
      const bow = mergeGeometries([
        new THREE.ConeGeometry(0.018, 0.04, 4).rotateZ(Math.PI / 2).translate(-0.02, 0, 0),
        new THREE.ConeGeometry(0.018, 0.04, 4).rotateZ(-Math.PI / 2).translate(0.02, 0, 0),
        new THREE.BoxGeometry(0.012, 0.014, 0.01),
      ])!;
      const bw = new THREE.Mesh(bow, this.mats.get(L.accent, 'cloth'));
      bw.position.copy(at(0.468, 0.09));
      C.add(bw);
      // 셔츠 깃: 목 밑을 두른 흰 고리(앞이 조금 낮다)
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.05, 10, 1, true), this.mats.get(L.shirt, 'cloth'));
      (collar.material as THREE.Material).side = THREE.DoubleSide;
      collar.position.copy(at(0.515, -0.006));
      collar.rotation.x = -0.2;
      C.add(collar);
      for (const sx of [-1, 1]) {
        const lap = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.056, 0.03), new THREE.Vector2(0.036, 0.23), new THREE.Vector2(0.006, 0.24)]);
        const lm = new THREE.Mesh(new THREE.ExtrudeGeometry(lap, { depth: 0.006, bevelEnabled: false }), this.mats.get(L.top, 'lacquer'));
        lm.scale.x = sx;
        lm.position.copy(at(0.25, 0.098));
        lm.rotation.set(0.12, 0, sx * -0.1);
        C.add(lm);
      }
    } else {
      const sash = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 4, TS).rotateX(Math.PI / 2).scale(1.0, 1, 0.72), this.mats.get(L.accent, 'velvet'));
      sash.position.copy(at(0.16, 0.003));
      C.add(sash);
      const neckl = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.004, 4, 16).rotateX(Math.PI / 2 + 0.35), this.mats.get(L.shirt, 'metal'));
      neckl.position.copy(at(0.47, 0.014));
      C.add(neckl);
    }
  }

  // ── 머리: 조각한 얼굴, 감은 눈, 눈썹, 귀, 머리카락 ─────────────────
  // 머리 뼈 좌표: +y가 위, +z가 얼굴 앞. 얼굴 모양은 -z가 앞인 좌표로 짓고 뒤집어 붙인다
  private buildHead(high: boolean) {
    const L = this.look;
    const head = new THREE.Group();
    head.position.set(0, 0.105, 0.004);
    head.rotation.y = Math.PI;
    this.rig.b('head').add(head);
    const ico = new THREE.IcosahedronGeometry(1, high ? 4 : 3);
    const g = ico.index ? ico.toNonIndexed() : ico;
    const p = g.attributes.position as THREE.BufferAttribute;
    const skinC = new THREE.Color(L.skin),
      lipC = new THREE.Color(L.lip),
      browShade = new THREE.Color(L.skin).multiplyScalar(0.86),
      blushC = new THREE.Color(L.skin).lerp(new THREE.Color('#e0857a'), 0.3);
    const col: number[] = [];
    const G = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i),
        dy = p.getY(i),
        dz = p.getZ(i);
      const front = ss(-dz, 0.1, 0.85);
      const low = ss(-dy, 0.0, 1.0);
      // 머리뼈: 위는 둥글고, 아래턱으로 좁아진다
      const x = dx * 0.077 * (1 - 0.28 * low * low * (0.6 + 0.4 * front));
      const y = dy * (dy > 0 ? 0.103 : 0.12);
      let z = dz * 0.094;
      if (dz < 0) z *= 1 - 0.06 * front;
      // 얼굴 특징(앞에서 본 u=dx, v=dy). out은 앞으로 내미는 양(m)
      const u = dx,
        v = dy;
      let out = 0;
      out += 0.006 * G(u, v - 0.3, 0.42, 0.07) * front; // 이마뼈
      out -= 0.007 * (G(u - 0.36, v - 0.12, 0.14, 0.09) + G(u + 0.36, v - 0.12, 0.14, 0.09)) * front; // 눈두덩
      out += 0.005 * (G(u - 0.55, v + 0.08, 0.13, 0.12) + G(u + 0.55, v + 0.08, 0.13, 0.12)) * front; // 광대
      const ridge = ss(v, 0.2, 0.05) * ss(v, -0.34, -0.2);
      out += 0.012 * G(u, 0, 0.07, 1) * ridge * front; // 콧대
      out += 0.012 * G(u, v + 0.25, 0.1, 0.07) * front; // 코끝
      out += 0.004 * (G(u - 0.11, v + 0.29, 0.06, 0.05) + G(u + 0.11, v + 0.29, 0.06, 0.05)) * front; // 콧방울
      out -= 0.003 * G(u, v + 0.38, 0.08, 0.04) * front; // 인중
      out += 0.004 * G(u, v + 0.45, 0.22, 0.035) * front; // 윗입술
      out -= 0.002 * G(u, v + 0.5, 0.25, 0.015) * front; // 입술 사이
      out += 0.0035 * G(u, v + 0.55, 0.18, 0.035) * front; // 아랫입술
      out += 0.006 * G(u, v + 0.82, 0.25, 0.1) * front; // 턱끝
      z -= out;
      p.setXYZ(i, x, y, z);
      const c = skinC.clone();
      const lip = Math.max(G(u, v + 0.45, 0.2, 0.03), G(u, v + 0.55, 0.16, 0.03)) * front;
      c.lerp(lipC, clamp(lip * 1.3, 0, 0.85));
      c.lerp(browShade, 0.5 * (G(u - 0.36, v - 0.12, 0.16, 0.1) + G(u + 0.36, v - 0.12, 0.16, 0.1)) * front);
      c.lerp(blushC, 0.5 * (G(u - 0.5, v + 0.2, 0.14, 0.1) + G(u + 0.5, v + 0.2, 0.14, 0.1)) * front);
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const faceMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: 0.6, sheen: 0.3, sheenColor: new THREE.Color('#ffcfb0') });
    this.disposables.push(faceMat, g);
    const skull = new THREE.Mesh(g, faceMat);
    skull.castShadow = true;
    head.add(skull);
    // 감은 눈: 눈두덩 위로 살짝 부푼 눈꺼풀과 아래로 둥근 속눈썹 선
    const lash = this.mats.get('#22140e', 'plain');
    const lidMat = this.mats.get(new THREE.Color(L.skin).multiplyScalar(0.96), 'skin');
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(sx * 0.03, 0.011, -0.081);
      head.add(eye);
      const lidG = new THREE.SphereGeometry(0.0125, 10, 6).scale(1.2, 0.62, 0.26);
      const lid = new THREE.Mesh(lidG, lidMat);
      lid.position.set(0, 0.0015, 0.0045);
      eye.add(lid);
      const arc = new THREE.CatmullRomCurve3([V(-0.013, 0.0005, -0.001), V(-0.006, -0.0032, -0.0055), V(0.002, -0.0036, -0.0058), V(0.012, 0.0, -0.0015)].map((q) => q.setX(q.x * sx)));
      const lm = new THREE.Mesh(new THREE.TubeGeometry(arc, 8, 0.001, 4), lash);
      lm.position.z = -0.0012;
      eye.add(lm);
      this.lids.push(eye);
      const brow = new THREE.CatmullRomCurve3([V(sx * 0.012, 0.034, -0.088), V(sx * 0.028, 0.039, -0.087), V(sx * 0.046, 0.034, -0.077)]);
      head.add(new THREE.Mesh(new THREE.TubeGeometry(brow, 6, 0.0023, 4), this.mats.get(new THREE.Color(L.hair).multiplyScalar(0.8), 'hair')));
    }
    // 입 선
    const mouth = new THREE.CatmullRomCurve3([V(-0.016, -0.0595, -0.0868), V(0, -0.0602, -0.0905), V(0.016, -0.0595, -0.0868)]);
    head.add(new THREE.Mesh(new THREE.TubeGeometry(mouth, 6, 0.0008, 4), this.mats.get(new THREE.Color(L.lip).multiplyScalar(0.55), 'plain')));
    // 귀(긴 머리에 가려지면 짓지 않는다)
    if (L.hairStyle !== 'bob') {
      for (const sx of [-1, 1]) {
        const earG = new THREE.SphereGeometry(1, 8, 6).scale(0.008, 0.027, 0.016);
        const ep = earG.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ep.count; i++) if (ep.getX(i) * sx < 0) ep.setX(i, ep.getX(i) * 0.3);
        earG.computeVertexNormals();
        const ear = new THREE.Mesh(earG, this.mats.get(L.skin, 'skin'));
        ear.position.set(sx * 0.077, -0.005, 0.008);
        ear.rotation.y = sx * 0.25;
        head.add(ear);
      }
    }
    this.buildHair(head, high);
  }

  private buildHair(head: THREE.Group, high: boolean) {
    const L = this.look;
    const mat = this.mats.get(L.hair, 'hair');
    const seg = high ? 14 : 11;
    /** 머리카락 덮개: 둘레마다 머리선에서 정수리까지, 가장자리는 두피에 붙고 안쪽으로 부푼다 */
    const shell = (o: { grow: number; hairline: number; back: number; side: number; puff?: number; part?: number; fall?: boolean }) => {
      const NA = seg * 2,
        NE = Math.round(seg * 0.9);
      const pos: number[] = [],
        idx: number[] = [];
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2;
        const ca = Math.cos(a);
        const lim = o.side + (o.hairline - o.side) * ss(ca, 0.3, 0.72) + (o.back - o.side) * ss(-ca, 0.1, 0.8);
        const e0 = Math.asin(clamp(lim, -0.99, 0.99));
        for (let j = 0; j <= NE; j++) {
          const vv = j / NE;
          const e = e0 + (Math.PI / 2 - e0) * vv;
          const dx = Math.cos(e) * Math.sin(a),
            dy = Math.sin(e),
            dz = -Math.cos(e) * ca;
          const root = ss(vv, 0, 0.14);
          const full = (o.grow + (o.puff ?? 0) * Math.max(0, dy) + (o.part ? o.part * Math.max(0, -dx) * ss(dy, 0.3, 0.9) : 0)) * (0.3 + 0.7 * root);
          const k = 1.01 + full;
          let x = dx * 0.077 * k,
            z = dz * 0.094 * k;
          const y = dy * (dy > 0 ? 0.103 : 0.12) * k;
          if (o.fall && dy < 0) {
            const hr = Math.hypot(dx, dz) || 1;
            const fk = k * (1 + 0.1 * -dy);
            const w = ss(-dy, 0, 0.45);
            x += ((dx / hr) * 0.077 * fk - x) * w;
            z += ((dz / hr) * 0.094 * fk - z) * w;
          }
          pos.push(x, y, z);
        }
      }
      for (let i = 0; i < NA; i++)
        for (let j = 0; j < NE; j++) {
          const a = i * (NE + 1) + j,
            b = (i + 1) * (NE + 1) + j;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      return g.toNonIndexed();
    };
    const parts: THREE.BufferGeometry[] = [];
    let sd = 9;
    const rr = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    if (L.hairStyle === 'bun') {
      parts.push(shell({ grow: 0.09, hairline: 0.5, back: -0.55, side: 0.05, puff: 0.04, part: 0.04 }));
      parts.push(new THREE.IcosahedronGeometry(0.045, 1).scale(1, 0.85, 0.9).translate(0, 0.03, 0.1));
    } else if (L.hairStyle === 'bob') {
      parts.push(shell({ grow: 0.15, hairline: 0.42, back: -0.9, side: -0.72, puff: 0.06, part: 0.08, fall: true }));
    } else if (L.hairStyle === 'short') {
      parts.push(shell({ grow: 0.08, hairline: 0.55, back: -0.45, side: 0.15, puff: 0.08, part: 0.06 }));
    } else {
      // 물결 머리: 덮개 위에 각진 머리 덩이(앞머리는 위로 쓸어 올림)
      parts.push(shell({ grow: 0.09, hairline: 0.64, back: -0.5, side: 0.12, puff: 0.1, part: 0.05 }));
      for (let i = 0; i < 26; i++) {
        const a = (rr() - 0.5) * Math.PI * 1.7;
        const e = 0.55 + rr() * 0.95;
        const dir = V(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a));
        const front = Math.max(0, Math.cos(a)) * (1 - Math.abs(e - 1.0));
        // 이마 쪽 덩이는 위로만(앞머리가 눈썹을 덮지 않게)
        if (Math.cos(a) > 0.5 && e < 0.85) continue;
        const sz = 0.026 + rr() * 0.014 + front * 0.01;
        const c = new THREE.IcosahedronGeometry(sz, 0).scale(1.35, 0.6, 1);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));
        c.rotateY(rr() * 0.6);
        c.translate(dir.x * 0.087, dir.y * 0.12 + 0.008 + front * 0.01, dir.z * 0.103);
        parts.push(c);
      }
    }
    const g = mergeGeometries(
      parts.map((x) => {
        for (const k of Object.keys(x.attributes)) if (k !== 'position') x.deleteAttribute(k);
        return x;
      }),
    )!;
    g.computeVertexNormals();
    this.disposables.push(g);
    const hair = new THREE.Mesh(facet(g, 0.0025, 3), mat);
    (mat as THREE.Material).side = THREE.DoubleSide;
    hair.castShadow = true;
    head.add(hair);
  }

  // ── 손 계획: 같은 순간에 누르는 음을 묶고 손목 자리를 정한다 ─────────────
  private planHands() {
    for (const hand of [0, 1] as const) {
      const hs = this.piece.notes.filter((n) => n.hand === hand);
      const side = hand ? 1 : -1;
      for (let i = 0; i < hs.length; ) {
        let j = i;
        while (j < hs.length && hs[j].t - hs[i].t < 0.03) j++;
        const notes = hs.slice(i, j);
        // 앞에서 누른 채 아직 떼지 않은 음(베이스를 잡은 채 위 화음을 치는 곳)도 손 안에 들어야 한다
        const held = hs.slice(Math.max(0, i - 24), i).filter((n) => n.up > notes[0].t + 0.05);
        const all = held.length ? [...notes, ...held] : notes;
        // 손목 x: 손가락마다 손목에서 그 건반까지의 자리를 평균하되, 옆으로 잘 벌어지는 엄지는 가볍게 친다
        const wt = (n: Note) => (n.finger === 0 ? 0.3 : 1);
        const sw = all.reduce((a, n) => a + wt(n), 0);
        const x = all.reduce((a, n) => a + (keyX(n.midi) - side * fingerOff(n.finger)) * wt(n), 0) / sw;
        // 손목은 닿는 자리에서 손바닥 + 굽힌 손가락만큼 앞(연주자 쪽). 엄지가 치면 짧은 엄지가 닿게 3cm 안으로
        const thumb = all.find((n) => n.finger === 0);
        // 엄지가 손 바깥으로 멀리 벌어지면(옥타브) 옆으로 뻗는 만큼 앞으로 덜 닿으니 손을 더 건반 쪽으로
        const wide = thumb ? Math.max(0, Math.abs(keyX(thumb.midi) - x) - 0.05) : 0;
        const z = all.reduce((a, n) => a + keyZ(n.midi), 0) / all.length + PALM + 0.056 - (thumb ? 0.03 + Math.min(0.03, wide * 0.7) : 0);
        this.groups[hand].push({ t: notes[0].t, x, z, notes });
        i = j;
      }
    }
  }

  // ── 매 프레임 ───────────────────────────────────────────
  /** t: 곡 시각(초). rest(0…1): 시작 전·끝난 뒤 손을 무릎으로. pedal(0…1): 오른발 */
  update(t: number, dt: number, rest: number, pedal: number) {
    const P = this.piece;
    const lvl = P.level(Math.max(0, t));
    const bar = P.barAt(Math.max(0, t));
    const bt = P.bars[bar],
      bl = (P.bars[bar + 1] ?? bt + 3) - bt;
    const inBar = clamp((t - bt) / bl, 0, 1);
    const o = this.root.position;
    const pose = new Pose();
    const poses = this.paths?.map((path) => path.sample(t));

    // 손목 목표(건반 좌표 → 연주자 좌표)
    for (const hand of [0, 1] as const) {
      const gs = this.groups[hand];
      const H = this.hands[hand];
      const side = H.side;
      const lap = V(side * 0.12, HIP_Y + 0.09, -0.3);
      const planned = poses?.[hand];
      if (planned) {
        H.wrist.copy(planned.wrist).sub(o).lerp(lap, rest);
        continue;
      }
      const i = lowerBound(gs, t) - 1;
      const g0 = gs[Math.max(0, i)],
        g1 = gs[i + 1];
      let x = g0 ? g0.x : side * 0.16 + o.x,
        z = g0 ? g0.z : 0.1;
      let lift = 0;
      if (i < 0 && g1) {
        x = g1.x;
        z = g1.z;
      } else if (g1) {
        const gap = g1.t - g0.t;
        const travel = Math.min(0.24, gap * 0.65);
        const k = ss(t, g1.t - travel, g1.t);
        x = g0.x + (g1.x - g0.x) * k;
        z = g0.z + (g1.z - g0.z) * k;
        lift = Math.sin(k * Math.PI) * Math.min(0.03, Math.abs(g1.x - g0.x) * 0.15);
      }
      let dip = 0;
      if (g0 && t >= g0.t) dip = 0.004 * g0.notes.reduce((a, n) => Math.max(a, n.v), 0) * Math.exp(-(t - g0.t) / 0.14);
      H.smoothX += (x - H.smoothX) * Math.min(1, dt * 20);
      H.smoothZ += (z - H.smoothZ) * Math.min(1, dt * 14);
      const play = V(H.smoothX - o.x, KEY_TOP + 0.048 + lift - dip, H.smoothZ - o.z);
      H.wrist.copy(play.lerp(lap, rest));
    }

    // 몸통: 손이 간 쪽으로, 세게 칠수록 조금 앞으로, 프레이즈마다 숨
    const cx = (this.hands[0].wrist.x + this.hands[1].wrist.x) / 2;
    const breathe = Math.sin(((bar % 2) + inBar) * Math.PI) * 0.016;
    const lean = 0.09 + 0.05 * clamp(lvl - 0.5, 0, 0.8) + breathe * (1 - rest) - rest * 0.05;
    pose.spine(lean, cx * 0.32, -cx * 0.16);
    const nod = Math.exp(-inBar * bl * 3.5) * 0.05 * lvl * (1 - rest);
    const look = (this.hands[0].wrist.x * 0.4 + this.hands[1].wrist.x * 0.6) * 0.8;
    pose.headTurn(0.32 - rest * 0.12 + nod, look - cx * 0.32, Math.sin(t * 0.37) * 0.04 - cx * 0.08);

    // 팔·손·손가락
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand];
      const side = H.side;
      const S = pose.shoulder(side);
      const W = H.wrist;
      // 손: 손등이 위(엄지 쪽이 조금 들림), 손가락은 앞(-z), 어깨→손목 방향을 조금 따른다
      const reach = V(W.x - S.x, 0, W.z - S.z).normalize();
      const f = V(0, 0, -1).lerp(reach, this.paths ? 0.08 : 0.35).normalize();
      f.y = -0.04 - rest * 0.3;
      f.normalize();
      const u = V(0, 1, 0).applyAxisAngle(f, side * -(0.1 + rest * 0.5));
      u.addScaledVector(f, -u.dot(f)).normalize();
      H.f.copy(f);
      H.u.copy(u);
      H.l.crossVectors(f, u).normalize();
      const E = solveElbow(S, W, UPPER, FORE, V(side * 0.75, -0.6, 0.3));
      pose.arm(side, S, E, W, f, u);
      const planned = poses?.[hand];
      if (planned) this.contactFingers(pose, H, planned.tips, t, rest);
      else this.poseFingers(pose, H, hand, t, rest);
    }

    // 다리: 왼발은 바닥, 오른발은 페달
    for (const side of [-1, 1] as const) {
      const hip = V(side * 0.095, HIP_Y - 0.01, -0.02);
      const ankle = side < 0 ? V(-0.17, 0.1, -0.56) : V(0.1, 0.12 - pedal * 0.01, -0.68);
      const knee = solveElbow(hip, ankle, THIGH, SHIN, V(side * 0.15, 1, -0.3));
      pose.leg(side, hip, knee, ankle, side > 0 ? -0.35 - pedal * 0.12 : 0.05);
    }

    // 눈꺼풀: 감은 채, 셀 때 가끔 살짝 뜬다
    this.blinkAt -= dt;
    if (this.blinkAt < -0.25) this.blinkAt = 3 + Math.random() * 4;
    const open = this.blinkAt < 0 && lvl > 0.7 ? 0.3 : 0;
    for (const lid of this.lids) lid.scale.y = 1 - open;

    this.applyPose(pose);
  }

  /** 끝의 10mm를 측정한다. 엄지는 끝마디 옆면으로 눌러 그 뼈에 고정된 피부를 함께 잰다. */
  private measurePad(geometry: THREE.BufferGeometry, name: string, length: number) {
    if (!this.piece.reviewed) return;
    const index = this.rig.i(name);
    const start = name.startsWith('t') ? 0 : length - 0.010;
    const vertices: V3[] = [];
    const { position, skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== index || skinWeight.getX(i) < 0.999) continue;
      const v = V().fromBufferAttribute(position, i).applyMatrix4(this.skeleton.boneInverses[index]);
      if (v.y < start) continue;
      v.y -= length;
      vertices.push(v);
    }
    this.pads.set(name, vertices);
  }

  /** 목표를 포함하는 평면에서 세 마디를 푼다. 엄지의 첫 마디는 손허리뼈다. */
  private contactFingers(pose: Pose, H: HandRig, tips: V3[], t: number, rest: number) {
    const { f, u, l, side, wrist } = H;
    const s = side > 0 ? 'R' : 'L';
    // 타건 전후에는 원래의 준비·이동 궤적으로 부드럽게 돌아간다. 유지음도 끝까지 건반에 둔다.
    const active = [0, 0, 0, 0, 0], slope = [0, 0, 0, 0, 0];
    let thumbWhiteX: number | undefined;
    for (const n of this.piece.notes) {
      if (n.t > t + 0.16) break;
      if (n.hand !== (side > 0 ? 1 : 0) || n.up < t - 0.12) continue;
      active[n.finger] = Math.max(active[n.finger], ss(t, n.t - 0.16, n.t - 0.02) * (1 - ss(t, n.up, n.up + 0.12)));
      if (n.t <= t && t < n.up) {
        // 키 윗면은 z에 대해 직선이다. 패드가 닿는 정점과 목표 중심의 깊이 차도 반영한다.
        const pressure = keyPressure(n, t);
        slope[n.finger] = keySurface(n.midi, 1, pressure) - keySurface(n.midi, 0, pressure);
        if (!n.finger && !isBlack(n.midi)) thumbWhiteX = keyX(n.midi);
      }
    }
    tips.forEach((tip, i) => {
      const [a, b, c] = i ? FING[i - 1] : [THUMB.meta, THUMB.prox, THUMB.dist];
      const base = digitBase(wrist, f, l, u, side, i);
      const relaxed = base.clone().addScaledVector(f, i ? 0.84 * (a + b + c) : 0.071)
        .addScaledVector(l, i ? 0 : -side * 0.037).addScaledVector(u, -0.033);
      const surface = tip.clone().sub(this.root.position);
      surface.z = lerp(surface.z, relaxed.z, (1 - active[i]) * 0.85);
      const clearance = KEY_TOP + 0.007 + 0.018 * ss(-surface.z - this.root.position.z, 0.038, 0.055);
      surface.y = lerp(surface.y, Math.max(clearance, surface.y - 0.005), 1 - active[i]);
      surface.lerp(relaxed, rest).sub(base);
      const pad = this.pads.get(i ? `f${i}2${s}` : 't2' + s)!;
      const forward = V(), dir = V(), up = V(), lateral = V(), bendUp = V(), axis = V();
      const orient = (angle: number) => {
        dir.copy(forward).multiplyScalar(Math.cos(angle)).addScaledVector(bendUp, -Math.sin(angle));
        up.copy(bendUp).multiplyScalar(Math.cos(angle)).addScaledVector(forward, Math.sin(angle));
        if (!i) up.applyAxisAngle(dir, -side * (THUMB.roll + THUMB.opposition));
      };
      let phi = 0, bend = 0, thickness = 0.006, padX = 0;
      const d = V();
      // 관절을 굽히면 건반에 닿는 정점도 바뀐다. 먼저 각도를 구하고 살 두께를 보정한다.
      const passes = i ? 3 : 6; // 엄지는 높이와 좌우 접촉 위치를 함께 수렴시킨다.
      for (let pass = 0; pass < passes; pass++) {
        d.copy(surface);
        d.y += thickness * (1 - rest);
        d.x -= padX * active[i] * (1 - rest);
        axis.copy(d).normalize();
        bendUp.copy(u);
        // 엄지 두덩이 벌어지면 손허리 관절은 손등 위보다 손바닥 옆으로 돌아 나온다.
        if (!i) bendUp.applyAxisAngle(axis, side * THUMB.opposition);
        forward.copy(d).addScaledVector(bendUp, -d.dot(bendUp)).normalize();
        [phi, bend] = solveFinger(a, b, c, d.dot(forward), -d.dot(bendUp), true);
        orient(phi + 1.7 * bend);
        // 깊게 굽힌 끝마디가 건반 뒤쪽으로 접히면 이웃 검은건반 사이를 건반의 길이 방향으로 통과시킨다.
        // 뿌리–손끝을 잇는 축 주위에서 굽힘면만 돌려 원래 접촉점과 세 마디의 길이를 지킨다.
        if (i && dir.z > 0 && active[i] > 0) {
          const response = axis.y * dir.z - axis.z * dir.y;
          if (Math.abs(response) > 0.1) {
            const twist = clamp(-dir.x / response, -0.36, 0.36) * ss(dir.z, 0, 0.38) * active[i];
            forward.applyAxisAngle(axis, twist);
            bendUp.applyAxisAngle(axis, twist);
            orient(phi + 1.7 * bend);
          }
        }
        if (pass === passes - 1) break;
        lateral.crossVectors(dir, up);
        const xHeight = lateral.y - slope[i] * lateral.z;
        const yHeight = dir.y - slope[i] * dir.z;
        const zHeight = up.y - slope[i] * up.z;
        thickness = 0;
        for (const v of pad) thickness = Math.max(thickness, -(v.x * xHeight + v.y * yHeight + v.z * zHeight));
        // 옆으로 닿는 엄지는 뼈 중심과 접촉면이 수 mm 어긋난다. 가장 낮은 살의 중심을 계획된 x에 둔다.
        if (!i) {
          let sum = 0, weights = 0, left = Infinity, right = -Infinity;
          for (const v of pad) {
            const gap = thickness + v.x * xHeight + v.y * yHeight + v.z * zHeight;
            const w = Math.max(0, 1 - gap / 0.0008);
            const x = v.x * lateral.x + v.y * dir.x + v.z * up.x;
            sum += w * x;
            weights += w;
            if (tip.y + gap < KEY_TOP) {
              left = Math.min(left, x);
              right = Math.max(right, x);
            }
          }
          padX = weights ? sum / weights : 0;
          // 눌린 흰건반 옆의 건반은 더 높다. 그 높이 아래로 들어가는 살은 누른 건반 폭 안에 둔다.
          if (thumbWhiteX !== undefined && left <= right) {
            const center = tip.x - thumbWhiteX;
            padX = clamp(padX, center + right - WW / 2, center + left + WW / 2);
          }
        }
      }
      const at = base.clone();
      const angles = [phi, phi + bend, phi + 1.7 * bend];
      [a, b, c].forEach((length, j) => {
        orient(angles[j]);
        pose.set(i ? `f${i}${j}${s}` : `t${j}${s}`, at.clone(), dir, up);
        at.addScaledVector(dir, length);
      });
    });
  }

  private poseFingers(pose: Pose, H: HandRig, hand: 0 | 1, t: number, rest: number) {
    const s = H.side > 0 ? 'R' : 'L';
    const o = this.root.position;
    const P = this.piece;
    const { f, u, l, side, wrist: W } = H;
    // 손가락마다 지금 누르는(또는 곧 누를) 음의 건반 윗면
    const target: (V3 | null)[] = [null, null, null, null, null];
    const amount = [0, 0, 0, 0, 0];
    const proximity = [0, 0, 0, 0, 0];
    const lo = lowerBoundNotes(P.notes, t - 6);
    for (let i = lo; i < P.notes.length; i++) {
      const n = P.notes[i];
      if (n.t > t + 0.12) break;
      if (n.hand !== hand || t < n.t - 0.12 || t > n.up + 0.06) continue;
      const fi = n.finger;
      // 다가가기(0.12초) → 누름 → 뗌
      const down = ss(t, n.t - 0.03, n.t + 0.004) * (1 - ss(t, n.up - 0.01, n.up + 0.04));
      const near = ss(t, n.t - 0.12, n.t - 0.03);
      const k = Math.max(down, near);
      if (k < amount[fi]) continue;
      amount[fi] = k;
      proximity[fi] = near * (1 - ss(t, n.up, n.up + 0.06));
      // 누르면 닿는 자리의 건반이 약 9mm 내려간다
      const y = keyTopY(n.midi) + PAD + (1 - Math.max(near, down)) * 0.012 - down * 0.009;
      // 엄지는 다른 손가락보다 건반 앞쪽(1.2cm)을 누른다
      target[fi] = V(keyX(n.midi) - o.x, y, keyZ(n.midi) + (fi === 0 ? 0.012 : -0.004) - o.z);
    }
    for (let fi = 1; fi <= 4; fi++) {
      const [l1, l2, l3] = FING[fi - 1];
      const K = digitBase(W, f, l, u, side, fi);
      // 건반을 향해 이웃 마디가 모일 때에는 쉬는 손가락도 같이 옆으로 비켜 준다.
      const T = K.clone().addScaledVector(f, (l1 + l2 + l3) * 0.84).addScaledVector(u, -0.033);
      let shift = 0;
      for (let other = 1; other <= 4; other++) {
        const key = target[other];
        if (!key || fi === other) continue;
        const away = Math.sign(fi - other) * side;
        const gap = T.clone().sub(key).dot(l) * away;
        const needed = clamp(0.018 * Math.abs(fi - other) - gap, 0, 0.025);
        shift += away * needed * proximity[other];
      }
      T.addScaledVector(l, clamp(shift, -0.025, 0.025) * (1 - rest));
      const clearance = KEY_TOP + PAD + 0.009 + 0.018 * ss(-T.z - o.z, 0.038, 0.055);
      T.y = lerp(Math.max(T.y, clearance), T.y, rest);
      if (target[fi]) T.lerp(target[fi]!, proximity[fi] * (1 - rest));
      const d = T.clone().sub(K);
      // 손가락 벌림: 검지·새끼는 더, 가운데는 덜(옥타브를 잡으면 새끼가 바깥으로 벌어진다)
      const spread = SPREAD[fi - 1];
      const yaw = clamp(Math.atan2(d.dot(l), d.dot(f)), -spread, spread) * (1 - rest);
      const fy = f.clone().applyAxisAngle(u, -yaw);
      let [phi, th] = solveFinger(l1, l2, l3, d.dot(fy), -d.dot(u));
      phi = lerp(phi, 0.21, rest);
      th = lerp(th, 0.57, rest);
      const c = [phi, phi + th, phi + th * 1.7];
      const at = K.clone();
      const ls = [l1, l2, l3];
      for (let j = 0; j < 3; j++) {
        const dir = fy.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(u, -Math.sin(c[j]));
        const up = u.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(fy, Math.sin(c[j]));
        pose.set(`f${fi}${j}${s}`, at.clone(), dir, up);
        at.addScaledVector(dir, ls[j]);
      }
    }
    // 엄지: 손허리뼈는 손에 붙어 있고, 첫마디·끝마디를 풀어 건반에 닿는다.
    // 엄지 건반이 손 바깥으로 멀면(옥타브·넓은 화음) 손허리뼈째 바깥으로 벌린다(엄지 뿌리 관절, 최대 약 40°)
    const base = digitBase(W, f, l, u, side, 0);
    let abduct = 0;
    if (target[0] && rest < 0.5) {
      const reach = target[0].clone().sub(base).dot(l) * -side; // 손 바깥쪽으로 떨어진 거리
      abduct = clamp((reach - 0.045) / 0.045, 0, 1) * 0.7 * side;
    }
    const md = thumbDirection(f, l, u, side).applyAxisAngle(u, abduct);
    pose.set('t0' + s, base, md, u.clone().addScaledVector(md, -u.dot(md)).normalize().applyAxisAngle(md, -side * THUMB.roll));
    const M = base.clone().addScaledVector(md, THUMB.meta);
    const tf = f.clone().multiplyScalar(0.85).addScaledVector(l, side * -0.45).normalize().applyAxisAngle(u, abduct);
    let T = target[0];
    if (!T || rest > 0.5) {
      T = M.clone().addScaledVector(tf, 0.045).addScaledVector(u, -0.022);
      T.y = lerp(Math.max(T.y, KEY_TOP + PAD + 0.008), T.y, rest);
    }
    const d = T.clone().sub(M);
    const tl = V().crossVectors(tf, u).normalize();
    // 엄지는 손바닥 옆(손 바깥쪽: 오른손은 왼쪽, 왼손은 오른쪽)으로 크게 벌어진다(옥타브·넓은 화음)
    const yaw = clamp(Math.atan2(d.dot(tl), d.dot(tf)), side > 0 ? -0.95 : -0.5, side > 0 ? 0.5 : 0.95);
    const fy = tf.clone().applyAxisAngle(u, -yaw);
    let [phi, th] = solveFinger(THUMB.prox, THUMB.dist, 0.0001, d.dot(fy), -d.dot(u));
    phi = clamp(phi, -0.3, 1.0);
    th = clamp(th, 0.05, 1.0);
    const c = [phi, phi + th];
    const at = M.clone();
    for (let j = 0; j < 2; j++) {
      const dir = fy.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(u, -Math.sin(c[j]));
      const up = u.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(fy, Math.sin(c[j]));
      pose.set(`t${j + 1}${s}`, at.clone(), dir, up.applyAxisAngle(dir, -side * THUMB.roll));
      at.addScaledVector(dir, j ? THUMB.dist : THUMB.prox);
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.skeleton.dispose();
  }
}

/** 오른손 기준 손가락의 옆자리(엄지 포함) */
function fingerOff(f: number) {
  return f === 0 ? -0.05 : FING[f - 1][4];
}

/** 뼈 자세 한 벌(뿌리 좌표): 이름 → 자리·방향(+y)·위(+z) */
class Pose {
  t = new Map<string, { p: V3; dir: V3; up: V3 }>();
  private chestM = new THREE.Matrix4();
  set(name: string, p: V3, dir: V3, up: V3) {
    this.t.set(name, { p, dir: dir.clone().normalize(), up: up.clone() });
  }
  get(name: string) {
    return this.t.get(name)!;
  }
  /** 골반은 거의 그대로, 가슴이 숙이고(lean) 돌고(yaw) 기운다(roll) */
  spine(lean: number, yaw: number, roll: number) {
    const hip = V(0, HIP_Y, 0);
    this.set('pelvis', hip, V(0, 1, 0), V(0, 0, -1));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, yaw, roll, 'YXZ'));
    const up = V(0, 1, 0).applyQuaternion(q),
      fwd = V(0, 0, -1).applyQuaternion(q);
    const lower = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean * 0.4, yaw * 0.3, roll * 0.4, 'YXZ'));
    const chest = hip.clone().add(V(0, CHEST_UP, 0).applyQuaternion(lower));
    this.set('chest', chest, up, fwd);
    // 가슴 좌표: x 옆, y 척추 위, z 앞(-z 세계 앞을 +z로)
    const xa = V().crossVectors(up, fwd).normalize();
    this.chestM.makeBasis(xa.clone().negate(), up, fwd.clone().negate()).setPosition(chest);
    const nd = up.clone().lerp(V(0, 1, 0), 0.3).normalize();
    const neck = chest.clone().addScaledVector(up, NECK_UP);
    this.set('neck', neck, nd, fwd);
    this.set('head', neck.clone().addScaledVector(nd, HEAD_UP), up, fwd);
  }
  headTurn(pitch: number, yaw: number, roll: number) {
    const n = this.get('neck');
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, roll, 'YXZ'));
    const up = V(0, 1, 0).applyQuaternion(q),
      fwd = V(0, 0, -1).applyQuaternion(q);
    const nd = n.dir.clone().lerp(up, 0.4).normalize();
    this.set('neck', n.p, nd, fwd);
    this.set('head', n.p.clone().addScaledVector(nd, HEAD_UP), up, fwd);
  }
  shoulder(side: number) {
    // chestM: x 오른쪽(세계 +x), y 척추 위, z 등 쪽
    return V(side * SH.x, SH.y, SH.z).applyMatrix4(this.chestM);
  }
  arm(side: number, S: V3, E: V3, W: V3, f: V3, u: V3) {
    const s = side > 0 ? 'R' : 'L';
    const ud = E.clone().sub(S).normalize(),
      fd = W.clone().sub(E).normalize();
    // 아래팔의 비틀림은 손등(u)을 따른다: 손목에서 이어진다
    const fu = u.clone().addScaledVector(fd, -u.dot(fd)).normalize();
    // 위팔은 아래팔과 손등 사이: 팔꿈치에서 비틀림이 갑자기 꺾이지 않게
    // 위팔은 앞(-z)을 기준으로(거의 수직이라 손등 방향은 불안정): 바인드와 같은 규칙
    this.set('upper' + s, S, ud, V(0, 0, -1));
    this.set('fore' + s, E, fd, fu);
    this.set('hand' + s, W, f, u);
  }
  /** 바인드용: 손가락을 살짝 굽혀 앞으로 */
  fingersRest(side: number) {
    const s = side > 0 ? 'R' : 'L';
    const W = this.get('hand' + s).p,
      f = this.get('hand' + s).dir,
      u = this.get('hand' + s).up;
    const l = V().crossVectors(f, u).normalize();
    FING.forEach(([l1, l2, l3], i) => {
      const at = digitBase(W, f, l, u, side, i + 1);
      const c = [0.25, 0.65, 0.95];
      [l1, l2, l3].forEach((len, j) => {
        const dir = f.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(u, -Math.sin(c[j]));
        const up = u.clone().multiplyScalar(Math.cos(c[j])).addScaledVector(f, Math.sin(c[j]));
        this.set(`f${i + 1}${j}${s}`, at.clone(), dir, up);
        at.addScaledVector(dir, len);
      });
    });
    const base = digitBase(W, f, l, u, side, 0);
    const md = thumbDirection(f, l, u, side);
    this.set('t0' + s, base, md, u.clone().addScaledVector(md, -u.dot(md)).normalize().applyAxisAngle(md, -side * THUMB.roll));
    const at = base.clone().addScaledVector(md, THUMB.meta);
    const tf = f.clone().multiplyScalar(0.85).addScaledVector(l, side * -0.45).normalize();
    [0.3, 0.55].forEach((cc, j) => {
      const dir = tf.clone().multiplyScalar(Math.cos(cc)).addScaledVector(u, -Math.sin(cc));
      const up = u.clone().multiplyScalar(Math.cos(cc)).addScaledVector(tf, Math.sin(cc));
      this.set(`t${j + 1}${s}`, at.clone(), dir, up.applyAxisAngle(dir, -side * THUMB.roll));
      at.addScaledVector(dir, j ? THUMB.dist : THUMB.prox);
    });
  }
  leg(side: number, hip: V3, knee: V3, ankle: V3, footPitch = 0) {
    const s = side > 0 ? 'R' : 'L';
    this.set('thigh' + s, hip, knee.clone().sub(hip), V(0, 1, 0));
    this.set('shin' + s, knee, ankle.clone().sub(knee), V(0, 0, -1));
    // 발: +y가 발끝(-z), +z가 발등 위
    this.set('foot' + s, ankle, V(0, -Math.sin(footPitch), -Math.cos(footPitch)), V(0, Math.cos(footPitch), -Math.sin(footPitch)));
  }
}

function lowerBound(gs: { t: number }[], t: number) {
  let lo = 0,
    hi = gs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (gs[m].t <= t) lo = m + 1;
    else hi = m;
  }
  return lo;
}
function lowerBoundNotes(ns: Note[], t: number) {
  let lo = 0,
    hi = ns.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ns[m].t < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}
/** 두 뼈 IK: 끝이 닿지 않으면 곧게 편 채 그 방향으로(목표를 끌어당긴다) */
function solveElbow(a: V3, b: V3, l1: number, l2: number, pole: V3) {
  const d = b.clone().sub(a);
  const len = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = d.normalize();
  const cosA = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  if (b.distanceTo(a) > l1 + l2 - 1e-3) b.copy(a).addScaledVector(dir, l1 + l2 - 1e-3);
  return a.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * sinA);
}
