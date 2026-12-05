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
import { KEY_TOP, BW, WW, isBlack, keySurface, keyX, keyZ } from './piano';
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
  PALM = 0.100;
/** [세 마디의 길이, 반지름, 손목에서 뿌리까지의 옆·앞·위 거리]. 오른손 엄지 쪽이 -x. */
const FING: [number, number, number, number, number, number, number][] = [
  [0.036, 0.024, 0.021, 0.0094, -0.0261, PALM, 0.006],
  [0.042, 0.026, 0.022, 0.0097, -0.009, PALM + 0.002, 0.008],
  [0.039, 0.0255, 0.021, 0.0091, 0.0075, PALM - 0.003, 0.006],
  [0.032, 0.020, 0.019, 0.0081, 0.02224, PALM - 0.0043, 0.006],
];
const ROOT_RADIUS = [0.0091, 0.0092, 0.0085, 0.00755];
const METACARPAL_EXTENSION = [0, -0.0029, 0, 0.003, 0.0058];
const METACARPAL_SPREAD = [-0.19, -0.012, 0, 0.060, 0.25];
const THUMB = { meta: 0.042, prox: 0.020, dist: 0.016, r: 0.0108, off: -0.035, depth: 0.052, drop: 0.006, roll: 1.12 };
// 넓은 화음에서 엄지와 새끼 쪽 손허리뼈가 손목을 중심으로 벌어진다.
function knuckleOffset(digit: number, opening: number, weight = 0) {
  const reach = Math.max(weight, opening);
  // 건반을 짚을 때 손허리의 가로 아치가 펴지며 특히 새끼 쪽이 낮아진다.
  const extension = METACARPAL_EXTENSION[digit] * reach;
  const offset = digit ? FING[digit - 1][4] + extension : THUMB.off;
  const little = digit === 4 ? reach : 0;
  const depth = digit ? FING[digit - 1][5] - 0.0047 * little : THUMB.depth;
  const height = digit ? FING[digit - 1][6] - 0.005 * little : -THUMB.drop;
  const angle = opening * METACARPAL_SPREAD[digit];
  return [offset * Math.cos(angle) + depth * Math.sin(angle), depth * Math.cos(angle) - offset * Math.sin(angle), height];
}
function digitBase(wrist: V3, f: V3, l: V3, u: V3, side: number, digit: number, opening = 0, weight = 0) {
  const [offset, depth, height] = knuckleOffset(digit, opening, weight);
  return wrist.clone().addScaledVector(f, depth).addScaledVector(l, side * offset).addScaledVector(u, height);
}
function thumbDirection(f: V3, l: V3, u: V3, side: number) {
  return f.clone().multiplyScalar(0.80).addScaledVector(l, side * -0.60).addScaledVector(u, -0.09).normalize();
}
const THIGH = 0.44,
  SHIN = 0.45;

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

function fingerSkin(skin: HandSurface, nails: HandSurface, frames: BoneFrame[], bones: number[], lengths: number[], r: number, thumb: boolean, nailBed: THREE.Color, metacarpal: number, rootRadius: number) {
  let root: number[] = [], last: number[] = [];
  // 손허리뼈의 중간에서 시작한 엄지는 아래의 손바닥 옆 구멍에 이어진다.
  const proximal = thumb
    ? [[0.82, 1.12, 0.95, 1.11], [0.93, 1.05, 0.91, 0.99]]
    : [[0, 1, 1.13, 0.90], [0.08, 0.995, 1.07, 0.90], [0.16, 0.99, 0.96, 0.90], [0.38, 0.955, 0.90, 0.89], [0.53, 0.95, 0.84, 0.83], [0.68, 0.93, 0.80, 0.79], [0.86, 0.92, 0.79, 0.76]];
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
        const radius = j === 0 ? rootRadius : r;
        const girth = j === 1 && !thumb ? width * 0.87 : width;
        const p = center.clone().addScaledVector(side, radius * girth * Math.cos(a)).addScaledVector(up, r * z);
        if (!thumb && j === 0 && t < 0.38) {
          // 물갈퀴는 손등에서 짧고, 옆면을 돌아 손바닥 쪽으로 갈수록 첫마디를 더 감싼다.
          const web = lerp(0.025, 0.32, ss(-Math.sin(a), -0.9, 0.90));
          p.addScaledVector(frame.dir, lengths[0] * web * (1 - t / 0.38));
        }
        const dorsal = Math.max(0, Math.sin(a));
        const knuckle = !thumb && j === 0 ? dorsal ** 2 * Math.exp(-((t / 0.25) ** 2)) : 0;
        p.addScaledVector(up, 0.004 * knuckle);
        // 굽힌 뿌리의 둥근 마디 앞쪽에 생기는 얕은 가로 주름.
        const rootFold = !thumb && j === 0 && t === 0.16 ? dorsal ** 2 : 0;
        const fold = j > 0 && t === 0.10 ? dorsal ** 2 : 0;
        const blush = (j === 2 ? 0.7 : 1 - ss(t, 0, 0.45)) * 0.07;
        const tint = new THREE.Color(1 - 0.08 * fold - 0.06 * rootFold, 1 - blush - 0.08 * fold - 0.15 * rootFold - 0.19 * knuckle, 1 - blush - 0.08 * fold - 0.15 * rootFold - 0.23 * knuckle);
        if (!thumb && j === 0 && t < 0.38) {
          return skin.vertex(p, bones[0], metacarpal, 0.48 * (1 - ss(t, 0, 0.38)), tint);
        }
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
      const t = lerp(0.23 + 0.09 * corner, 0.83 - 0.07 * corner, v);
      const i = DISTAL.findIndex(([s]) => s >= t);
      const a = DISTAL[i - 1], b = DISTAL[i], h = (t - a[0]) / (b[0] - a[0]);
      const width = lerp(a[1], b[1], h), back = lerp(a[2], b[2], h), pad = lerp(a[3], b[3], h);
      const x = u * width * (0.77 + 0.06 * Math.sin(Math.PI * v));
      const z = (back - pad + (back + pad) * Math.sqrt(1 - (x / width) ** 2)) / 2;
      const p = end.p.clone().addScaledVector(end.dir, length * t).addScaledVector(side, r * x).addScaledVector(up, r * z + 0.00010 + 0.00032 * Math.sin(Math.PI * v) * (1 - u * u));
      row.push(nails.vertex(p, bone, bone, 0, tint));
    }
    if (previous.length) for (let k = 0; k < across; k++) nails.quad(previous[k + 1], previous[k], row[k + 1], row[k]);
    previous = row;
  }
}

function palmSkin(skin: HandSurface, wrist: BoneFrame, side: number, fore: number, hand: number, thumbBone: number, roots: number[][], metacarpals: Map<number, number>) {
  const { p: w, dir: f } = wrist;
  const l = V().crossVectors(f, wrist.up).normalize(), u = V().crossVectors(l, f);
  // +x 가장자리에서 손등을 가로질러 -x로, 손바닥 쪽으로 되돌아온다.
  const fingers = roots.slice(1);
  if (side > 0) fingers.reverse();
  const half = DIGIT_SIDES / 2;
  // 같은 테두리를 손등과 손바닥에서 감싼다. MCP 사이 살은 연속이며,
  // 손가락이 움직이면 두 밑동 사이의 짧은 막도 함께 늘어난다.
  const top = fingers.flatMap(r => r.slice(0, half + 1));
  const bottom = fingers.slice().reverse().flatMap(r => [...r.slice(half), r[0]]);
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
  for (const depth of [-0.024, -0.009, 0.008, 0.021, 0.036, 0.051, 0.068, 0.082, 0.096]) {
    const progress = ss(depth, 0.008, 0.105);
    const width = 0.026 + 0.012 * ss(depth, -0.005, 0.057);
    const thick = 0.018 - 0.006 * ss(depth, -0.006, 0.073);
    const row = coords.map((tip, k) => {
      const a = k * Math.PI * 2 / n, sin = Math.sin(a);
      const outer = lerp(Math.cos(a) * width, tip.x, progress);
      const thumbSide = ss(-side * outer, 0.014, 0.032) * bell((depth - 0.061) / 0.031);
      const x = outer + side * 0.005 * thumbSide;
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
      const knuckle = sin > 0 ? bell((depth - 0.096) / 0.013) * Math.max(0, tip.y - 0.005) * ss(depth, 0.068, 0.096) : 0;
      const p = w.clone().addScaledVector(f, z).addScaledVector(l, x).addScaledVector(u, y + 0.42 * knuckle);
      // 손허리뼈가 벌어질 때 손바닥 옆면 전체가 따라간다. MCP 굽힘은
      // 첫마디 쪽에서만 섞어 손등에 단단한 가로 경계가 생기지 않게 한다.
      if (depth >= 0.051) {
        const front = ss(depth, 0.058, 0.096);
        const flush = front * ss(tip.y, 0.004, 0.020);
        const hollow = sin > 0 ? front * (1 - ss(tip.y, 0.005, 0.018)) * sin : 0;
        const tint = new THREE.Color(1 - 0.15 * hollow, 1 - 0.26 * flush - 0.21 * hollow, 1 - 0.30 * flush - 0.20 * hollow);
        return skin.vertex(p, hand, metacarpals.get(skin.boneAt(rim[k]))!, ss(depth, 0.025, 0.099), tint);
      }
      const thenarWeight = 0.74 * ss(-side * x, 0.006, 0.030) * bell((z - 0.049) / 0.035);
      if (depth >= 0.008) return skin.vertex(p, hand, thumbBone, thenarWeight);
      return skin.vertex(p, fore, hand, ss(depth, -0.022, 0.01));
    });
    rows.push(row);
  }
  rows.push(rim);
  skin.bridge([skin.vertex(w.clone().addScaledVector(f, -0.025), fore)], rows[0]);
  // 손목과 검지 MCP 사이의 옆면을 열어 엄지 손허리뼈를 감싼다. 첫 물갈퀴와 두덩은 벌림에 따라 함께 움직인다.
  const lo = 4, hi = 6, span = 6;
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
  // 엄지를 벌릴 때 손바닥 쪽에서 바깥 고리로 갈수록 엄지 뼈의 회전을 더 따른다.
  let edge = hole;
  for (const blend of [0.25, 0.54, 0.79]) {
    const center = holeCenter.clone().lerp(thumbCenter, blend);
    const web = hole.map((v, k) => {
      const t = perimeter[k] * thumbRim.length, j = Math.floor(t);
      const rim = skin.points[thumbRim[j]].clone().lerp(skin.points[thumbRim[(j + 1) % thumbRim.length]], t - j);
      const p = skin.points[v].clone().lerp(rim, blend);
      const normal = p.clone().sub(center).normalize();
      p.addScaledVector(normal, 0.0025 * Math.sin(Math.PI * blend));
      return skin.vertex(p, hand, thumbBone, ss(blend, 0, 1));
    });
    skin.bridge(edge, web);
    edge = web;
  }
  skin.bridge(edge, thumbRim, perimeter);
}

// 관절 범위 안에서 손끝의 높이와 옆자리를 먼저 맞춘다. 건반의 길이 방향에는
// 여러 접촉점이 있으므로 마디가 뒤집히는 대신 조금 더 앞이나 안쪽을 짚을 수 있다.
const DEG = Math.PI / 180;
// 앞 레일은 흰건반보다 10mm 낮으며 z=2~22mm에 놓여 있다.
const RAIL_TOP = KEY_TOP - 0.010;
const RAIL_BACK = 0.002, RAIL_FRONT = 0.022;
type Pad = { vertices: V3[]; cap: V3 };
const FINGER_SPREAD = [0.40, 0.30, 0.36, 0.50];
const RELAXED_YAW = [-21, -6, -2, 3.9, 11.7].map(degrees => degrees * DEG);
const RELAXED_PIP = [0.63, 0.88, 0.96, 0.945, 0.88];
const RELAXED_MCP = [0.30, 0.23, 0.25, 0.235, 0.07];
type DigitTarget = { point: V3; weight: number; note?: Note; pressure: number };

function bendDigit(lengths: number[], forward: number, down: number, thumb: boolean) {
  const [a, b, c] = lengths;
  const coupling = thumb ? 0.90 : 0.70;
  const minMcp = (thumb ? -12 : -15) * DEG;
  const maxMcp = (thumb ? 50 : 82) * DEG;
  const distance = Math.hypot(forward, down);
  let lo = 0, hi = (thumb ? 55 : 105) * DEG;
  for (let j = 0; j < 16; j++) {
    const mid = (lo + hi) / 2;
    const x = a + b * Math.cos(mid) + c * Math.cos(mid * (1 + coupling));
    const y = b * Math.sin(mid) + c * Math.sin(mid * (1 + coupling));
    // 이만큼 굽힌 채 MCP를 최대로 펴도 목표보다 낮으면 굽힘을 조금 푼다.
    if (x * x + y * y > distance * distance && x * Math.sin(minMcp) + y * Math.cos(minMcp) <= down) lo = mid;
    else hi = mid;
  }
  const pip = lo, dip = coupling * pip;
  const x = a + b * Math.cos(pip) + c * Math.cos(pip + dip);
  const y = b * Math.sin(pip) + c * Math.sin(pip + dip);
  const mcp = clamp(Math.asin(clamp(down / Math.hypot(x, y), -1, 1)) - Math.atan2(y, x), minMcp, maxMcp);
  return [mcp, mcp + pip, mcp + pip + dip];
}

// 건반을 따라 본 엄지→새끼 좌표. 붙은 손가락들은 타건 중인 쪽을 우선해 함께
// 비킨다. 양쪽 벌림 한계 안에서 가중 최소제곱으로 가장 가까운 순서를 고른다.
function orderedTips(digits: { x: number; min: number; max: number; priority: number }[]) {
  let spacing = 0.017;
  for (let i = 0; i < digits.length; i++) {
    for (let j = i + 1; j < digits.length; j++) {
      spacing = Math.min(spacing, (digits[j].max - digits[i].min) / (j - i));
    }
  }
  const blocks: { first: number; last: number; sum: number; weight: number; min: number; max: number; x: number }[] = [];
  digits.forEach((d, i) => {
    const offset = i * spacing;
    const block = { first: i, last: i, sum: (d.x - offset) * d.priority, weight: d.priority,
      min: d.min - offset, max: d.max - offset, x: clamp(d.x, d.min, d.max) - offset };
    while (blocks.length && blocks[blocks.length - 1].x > block.x) {
      const prev = blocks.pop()!;
      block.first = prev.first;
      block.sum += prev.sum;
      block.weight += prev.weight;
      block.min = Math.max(block.min, prev.min);
      block.max = Math.min(block.max, prev.max);
      block.x = clamp(block.sum / block.weight, block.min, block.max);
    }
    blocks.push(block);
  });
  const result: number[] = [];
  for (const b of blocks) for (let i = b.first; i <= b.last; i++) result[i] = b.x + i * spacing;
  return result;
}

interface HandRig {
  side: 1 | -1;
  wrist: V3;
  opening: number;
  smoothX: number;
  smoothZ: number;
  f: V3;
  u: V3;
  l: V3;
}

/** PIP·DIP의 아치를 유지하면서 검은 건반을 지날 때만 MCP에서 살짝 든다. */
function prepareDigit(H: HandRig, target: DigitTarget, i: number, o: V3, rest: number, pad: Pad) {
  const { wrist, f, l, u, side } = H;
  const palmYaw = Math.atan2(f.x, -f.z) * side;
  const thumb = i === 0;
  const lengths = thumb ? [THUMB.meta, THUMB.prox, THUMB.dist] : FING[i - 1].slice(0, 3);
  const base = digitBase(wrist, f, l, u, side, i, H.opening, target.weight * (1 - rest));
  const pip = RELAXED_PIP[i], mcp = RELAXED_MCP[i];
  const neutral = [mcp, mcp + pip, mcp + (thumb ? 1.90 : 1.40) * pip];
  const neutralYaw = palmYaw + RELAXED_YAW[i];
  const spread = thumb ? 0 : FINGER_SPREAD[i - 1];
  const minYaw = palmYaw - (thumb ? 59 * DEG : spread), maxYaw = palmYaw + (thumb ? -4 * DEG : spread);
  const projected = (angles: number[]) => lengths.reduce((sum, len, j) => sum + len * Math.cos(angles[j]), 0);
  const rel = neutral.map(a => a - mcp);
  const planarX = projected(rel);
  // MCP를 들면 손끝이 앞으로도 움직인다. 가장 멀리 나가는 자세와 손끝 살의
  // 길이를 포함해 검은 건반의 앞 모서리를 지나기 전에 미리 띄운다.
  const deepest = base.z + o.z - planarX - 0.010;
  const hover = KEY_TOP + (thumb ? 0.012 : 0.009) + 0.018 * ss(-deepest, 0.020, 0.055);
  const planarY = lengths.reduce((sum, len, j) => sum + len * Math.sin(rel[j]), 0);
  const minMcp = thumb ? -10 * DEG : 0.025;
  const minDrop = planarX * Math.sin(minMcp) + planarY * Math.cos(minMcp);
  // 옥타브를 벌릴 때에는 손목이 낮아진다. 쉬는 손가락은 손허리뼈를
  // 손목에서 조금 세워 손등의 아치를 유지하고 검은 건반의 턱을 넘긴다.
  const deficit = Math.max(0, hover + minDrop - base.y);
  const metacarpal = base.clone().sub(wrist);
  const lift = Math.min(7 * DEG, deficit / Math.max(0.025, metacarpal.dot(f))) * (1 - target.weight) * (1 - rest);
  base.copy(wrist).add(metacarpal.applyAxisAngle(l, lift));
  const clearance = base.y - hover;
  const relaxedMcp = clamp(Math.asin(clamp(clearance / Math.hypot(planarX, planarY), -1, 1)) - Math.atan2(planarY, planarX), minMcp, mcp);
  neutral.forEach((_, j) => { neutral[j] = rel[j] + relaxedMcp; });
  const reach = projected(neutral);
  const drop = lengths.reduce((sum, len, j) => sum + len * Math.sin(neutral[j]), 0);
  const relaxed = base.clone().add(V(side * Math.sin(neutralYaw) * reach, -drop, -Math.cos(neutralYaw) * reach));
  const weight = target.weight * (1 - rest);
  const goal = relaxed.lerp(target.point.clone().sub(o), weight);
  const pressed = target.note;
  const slope = pressed ? keySurface(pressed.midi, 1, target.pressure) - keySurface(pressed.midi, 0, target.pressure) : 0;
  const keyCenter = pressed ? keyX(pressed.midi) : 0;
  const black = !!pressed && isBlack(pressed.midi);
  const halfWidth = black ? BW * 0.41 : WW / 2 - 0.0006;
  const insideLeft = pressed && isBlack(pressed.midi - 1) ? keyX(pressed.midi - 1) + BW / 2 : -Infinity;
  const insideRight = pressed && isBlack(pressed.midi + 1) ? keyX(pressed.midi + 1) - BW / 2 : Infinity;
  const center = side * base.x;
  return {
    thumb, lengths, base, minYaw, maxYaw, goal, center, target, weight, neutral, angles: neutral, reach,
    priority: 1 + 1000 * weight ** 4, x: 0, min: 0, max: 0,
    keyCenter, black, halfWidth, insideLeft, insideRight, slope, pad, padX: 0, thickness: 0.004,
  };
}

/** 기울어진 윗면을 실제로 덮는 피부 중 가장 낮은 점을 찾는다. 검토된 경로에서는
 * 흰건반 옆의 턱과 검은건반 사이로 끝마디 전체가 들어갈 여유도 확인한다. */
function fitPad(d: ReturnType<typeof prepareDigit>, at: V3, dir: V3, up: V3, o: V3) {
  const lateral = V().crossVectors(dir, up);
  const slope = d.slope;
  const hx = lateral.y - slope * lateral.z, hy = dir.y - slope * dir.z, hz = up.y - slope * up.z;
  let lowest = Infinity, lowestOverRail = Infinity;
  let anywhere = Infinity, contactX = 0, contactWeight = 0;
  let shiftLo = -Infinity, shiftHi = Infinity;
  for (const v of d.pad.vertices) {
    const height = v.x * hx + v.y * hy + v.z * hz;
    const x = at.x + o.x + v.x * lateral.x + v.y * dir.x + v.z * up.x;
    const z = at.z + o.z + v.x * lateral.z + v.y * dir.z + v.z * up.z;
    if (!d.black && z >= -0.15 && z <= 0) {
      const y = at.y + v.x * lateral.y + v.y * dir.y + v.z * up.y;
      if (y < KEY_TOP) {
        shiftLo = Math.max(shiftLo, d.keyCenter - d.halfWidth - x);
        shiftHi = Math.min(shiftHi, d.keyCenter + d.halfWidth - x);
      }
      if (z < -0.055 && y < KEY_TOP + 0.018) {
        shiftLo = Math.max(shiftLo, d.insideLeft - x);
        shiftHi = Math.min(shiftHi, d.insideRight - x);
      }
    }
    if (v.y < -0.010) continue;
    anywhere = Math.min(anywhere, height);
    if (d.thumb && (v === d.pad.cap || (z >= RAIL_BACK && z <= RAIL_FRONT))) {
      lowestOverRail = Math.min(lowestOverRail, v.x * lateral.y + v.y * dir.y + v.z * up.y);
    }
    if (Math.abs(x - d.keyCenter) > d.halfWidth || z < -0.15 || z > (d.black ? -0.059 : 0)) continue;
    if (!d.black && z < -0.055 && (x < d.insideLeft || x > d.insideRight)) continue;
    lowest = Math.min(lowest, height);
  }
  if (!Number.isFinite(lowest)) lowest = anywhere;
  let desiredOffset = 0;
  if (d.thumb) {
    for (const v of d.pad.vertices) {
      if (v.y < -0.010) continue;
      const w = Math.max(0, 1 - (v.x * hx + v.y * hy + v.z * hz - anywhere) / 0.001);
      contactX += w * (v.x * lateral.x + v.y * dir.x + v.z * up.x);
      contactWeight += w;
    }
    desiredOffset = contactX / contactWeight;
  }
  const shift = (d.goal.x - desiredOffset) - at.x;
  const safeShift = shiftLo <= shiftHi ? clamp(shift, shiftLo, shiftHi) : (shiftLo + shiftHi) / 2;
  d.padX = lerp(d.padX, d.goal.x - at.x - safeShift, 0.6);
  // 건반 모서리에서 접촉 정점이 바뀌어도 피부가 깜빡이지 않게 0.12mm 여유를 두고 수렴시킨다.
  const contact = 0.00012 - lowest + slope * (at.z - (d.target.point.z - o.z));
  const rail = RAIL_TOP - d.target.point.y - lowestOverRail;
  d.thickness = lerp(d.thickness, Math.max(contact, rail + 0.00005), 0.66);
}

export class Pianist {
  root = new THREE.Group();
  private rig = new Rig();
  private skeleton: THREE.Skeleton;
  private lids: THREE.Object3D[] = [];
  private hands: HandRig[] = [];
  private paths?: HandPath[];
  private pads = new Map<string, Pad>();
  private groups: { t: number; x: number; z: number; notes: Note[] }[][] = [[], []];
  private lookBack: number;
  private blinkAt = 2;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor(
    private look: Look,
    private mats: Materials,
    private piece: Piece,
    high: boolean,
  ) {
    this.lookBack = piece.notes.reduce((longest, n) => Math.max(longest, n.up - n.t), 0) + 0.12;
    const R = this.rig;
    for (const n of ['pelvis', 'chest', 'neck', 'head']) R.add(n);
    for (const s of ['L', 'R']) {
      for (const n of ['upper', 'fore', 'hand', 't0', 't1', 't2']) R.add(n + s);
      for (let f = 1; f <= 4; f++) {
        R.add(`metacarpal${f}${s}`);
        for (let j = 0; j < 3; j++) R.add(`f${f}${j}${s}`);
      }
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
    for (const side of [-1, 1] as const) this.hands.push({ side, opening: 0, wrist: V(side * 0.16, KEY_TOP + 0.05, 0.1), smoothX: side * 0.16, smoothZ: 0.1, f: V(0, 0, -1), u: V(0, 1, 0), l: V(1, 0, 0) });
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
      const metacarpals = new Map<number, number>();
      const nailBed = new THREE.Color(L.skin).lerp(new THREE.Color('#ffe1da'), 0.46);
      for (let i = 0; i < 5; i++) {
        const names = [0, 1, 2].map((j) => (i ? `f${i}${j}` : `t${j}`) + s);
        const [a, b, c, radius] = i ? FING[i - 1] : [THUMB.meta, THUMB.prox, THUMB.dist, THUMB.r];
        const meta = i ? R.i(`metacarpal${i}${s}`) : hand;
        if (i) metacarpals.set(R.i(names[0]), meta);
        roots.push(fingerSkin(surface, nails, names.map((name) => P.get(name)), names.map((name) => R.i(name)), [a, b, c], radius, i === 0, nailBed, meta, i ? ROOT_RADIUS[i - 1] : radius));
      }
      palmSkin(surface, t('hand'), side, fore, hand, R.i('t0' + s), roots, metacarpals);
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
  /** t: 곡 시각(초). rest(0…1): 시작 전·끝난 뒤 건반 위 준비 자세로. pedal(0…1): 오른발 */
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

    const targets = ([0, 1] as const).map((hand) => this.digitTargets(hand, t, poses?.[hand]?.tips));

    // 손목 목표(건반 좌표 → 연주자 좌표)
    for (const hand of [0, 1] as const) {
      const gs = this.groups[hand];
      const H = this.hands[hand];
      const side = H.side;
      const ready = V(side * 0.12, KEY_TOP + 0.073, 0.076 - o.z);
      const planned = poses?.[hand];
      const thumb = targets[hand][0];
      H.opening = Math.max(...targets[hand].slice(1).map(d =>
        ss(Math.abs(d.point.x - thumb.point.x), 0.102, 0.155) * Math.min(d.weight, thumb.weight))) * (1 - rest);
      if (planned) {
        H.wrist.copy(planned.wrist).sub(o);
        const span = Math.abs(planned.tips[4].x - planned.tips[0].x);
        H.wrist.y += 0.020 - 0.009 * ss(span, 0.120, 0.157);
        const thumbWeight = targets[hand][0].weight;
        H.wrist.y = Math.min(H.wrist.y, KEY_TOP + 0.0535 + 0.036 * (1 - thumbWeight));
        this.placeWrist(H.wrist, H, targets[hand]);
        H.wrist.lerp(ready, rest);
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
      const play = V(H.smoothX - o.x, KEY_TOP + 0.063 + lift - dip - 0.008 * thumb.weight, H.smoothZ - o.z);
      this.placeWrist(play, H, targets[hand]);
      H.wrist.copy(play.lerp(ready, rest));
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
      // 아래팔이 건반 쪽을 향하게 팔꿈치를 잡고 손목의 좌우 편위·굴곡을 제한한다.
      const reach = V(W.x - S.x, 0, W.z - S.z).normalize();
      const yaw = poses?.[hand] ? 0 : clamp(Math.atan2(reach.x, -reach.z) * 0.17, -0.15, 0.15);
      const f = V(Math.sin(yaw), 0, -Math.cos(yaw));
      const E = solveElbow(S, W, UPPER, FORE, f.clone().negate().add(V(side * 0.10, -0.30, 0)));
      const fore = W.clone().sub(E).normalize();
      const foreYaw = Math.atan2(fore.x, -fore.z), forePitch = Math.asin(fore.y);
      const wristYaw = clamp(yaw, foreYaw - 20 * DEG, foreYaw + 20 * DEG);
      const pitch = clamp(0, forePitch - 32 * DEG, forePitch + 32 * DEG);
      H.f.set(Math.sin(wristYaw), 0, -Math.cos(wristYaw));
      H.l.crossVectors(H.f, V(0, 1, 0)).normalize();
      H.f.applyAxisAngle(H.l, pitch);
      H.u.crossVectors(H.l, H.f);
      pose.arm(side, S, E, W, H.f, H.u);
      this.playFingers(pose, H, targets[hand], rest);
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

  /** 마지막 마디에 고정된 살을 뼈 끝 좌표로 저장한다. 접촉 높이는 끝 10mm, 옆 건반 여유는 끝마디 전체에서 잰다. */
  private measurePad(geometry: THREE.BufferGeometry, name: string, length: number) {
    const index = this.rig.i(name);
    const vertices: V3[] = [];
    const { position, skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== index || skinWeight.getX(i) < 0.999) continue;
      const v = V().fromBufferAttribute(position, i).applyMatrix4(this.skeleton.boneInverses[index]);
      if (v.y < 0) continue;
      v.y -= length;
      vertices.push(v);
    }
    this.pads.set(name, { vertices, cap: vertices.reduce((a, b) => a.y > b.y ? a : b) });
  }

  /** 같은 화음의 손목이 모든 손가락의 벌림 범위와 건반 앞뒤 범위에 들어오도록 맞춘다. */
  private placeWrist(wrist: V3, hand: HandRig, targets: DigitTarget[]) {
    const side = hand.side;
    const o = this.root.position;
    const original = side * (wrist.x + o.x);
    let lo = -Infinity, hi = Infinity;
    const knuckles = targets.map((target, i) => knuckleOffset(i, hand.opening, target.weight));
    const offsets = knuckles.map(([x]) => x);
    const reaches = targets.map((target, i) => {
      if (!target.note) return 0;
      const length = i ? FING[i - 1].slice(0, 3).reduce((a, b) => a + b) : THUMB.meta + THUMB.prox + THUMB.dist;
      const top = KEY_TOP + (isBlack(target.note.midi) ? 0.018 : 0);
      const drop = wrist.y + knuckles[i][2] - top + 0.006;
      const reach = Math.sqrt(Math.max(0, length * length - drop * drop));
      const x = side * target.point.x - offsets[i];
      const spread = i ? FINGER_SPREAD[i - 1] : 59 * DEG;
      const outer = i < 4 ? offsets[4] + 0.016 - (4 - i) * 0.017 - offsets[i] : Infinity;
      const slack = 0.19 * ss(1 - target.weight, 0, 1);
      const min = x - Math.min(outer, reach * (i ? Math.sin(spread) : -Math.sin(4 * DEG)));
      // 흰건반을 옆으로 짚는 엄지는 뼈 중심보다 넓은 패드가 옆 건반에 걸리지 않게 한다.
      const padMargin = !i && !isBlack(target.note.midi) ? 0.004 : 0;
      const max = x + reach * Math.sin(spread) - padMargin;
      lo = Math.max(lo, min - slack);
      hi = Math.min(hi, max + slack);
      return reach;
    });
    // 검은건반 사이의 흰건반은 옆 테두리가 좁다. 누르는 긴 손가락의
    // MCP도 그 통로에 맞추어 첫마디가 옆 검은건반으로 넘어가지 않게 한다.
    let anchor = 0, total = 0;
    if (!this.paths) targets.forEach((d, i) => {
      if (!i || !d.note) return;
      anchor += (side * d.point.x - offsets[i]) * d.weight;
      total += d.weight;
    });
    const preferred = total ? lerp(original, anchor / total, Math.min(1, total)) : original;
    const x = lo <= hi ? clamp(preferred, lo, hi) : (lo + hi) / 2;
    wrist.x = x * side - o.x;
    const originalZ = wrist.z + o.z + (this.paths ? 0.023 : 0);
    lo = -Infinity;
    hi = Infinity;
    const onBlack = Math.max(0, ...targets.map(d => d.weight * ss(-d.point.z, 0.045, 0.070)));
    const wide = this.paths ? ss(Math.abs(targets[4].point.x - targets[0].point.x), 0.134, 0.150) : 1;
    targets.forEach((target, i) => {
      if (!target.note) return;
      const black = isBlack(target.note.midi);
      const dx = side * target.point.x - x - offsets[i];
      const span = Math.sqrt(Math.max(0, reaches[i] ** 2 - dx * dx));
      const depth = knuckles[i][1];
      const front = black ? -0.071 : -0.016;
      const back = lerp(-0.134, -0.039, wide * (1 - onBlack));
      const max = front + depth + span;
      const spread = i ? FINGER_SPREAD[i - 1] : 59 * DEG;
      const lateral = Math.min(Math.abs(dx), reaches[i] * Math.sin(spread));
      const slack = 0.19 * ss(1 - target.weight, 0, 1);
      const min = back + depth + lateral / Math.tan(spread);
      lo = Math.max(lo, min - slack);
      hi = Math.min(hi, max + slack);
    });
    const z = lo <= hi ? clamp(originalZ, lo, hi) : (lo + hi) / 2;
    // 엄지 첫마디가 앞 레일 위에 눕지 않게 손목도 함께 건반 안쪽으로 보낸다.
    const limit = this.paths ? lerp(0.099, 0.071, targets[0].weight) : lerp(0.078, 0.056, targets[0].weight);
    wrist.z = Math.min(z, limit) - o.z;
  }

  private digitTargets(hand: 0 | 1, t: number, tips?: V3[]): DigitTarget[] {
    const targets = Array.from({ length: 5 }, (_, i) => ({ point: tips?.[i].clone() ?? V(), weight: 0, pressure: 0 } as DigitTarget));
    for (let i = lowerBoundNotes(this.piece.notes, t - this.lookBack); i < this.piece.notes.length; i++) {
      const n = this.piece.notes[i];
      if (n.t > t + 0.16) break;
      if (n.hand !== hand || n.up < t - 0.12) continue;
      const weight = ss(t, n.t - 0.16, n.t) * (1 - ss(t, n.up, n.up + 0.12));
      const target = targets[n.finger];
      if (weight <= target.weight) continue;
      const pressure = tips ? keyPressure(n, t) : ss(t, n.t - 0.03, n.t + 0.004) * (1 - ss(t, n.up - 0.01, n.up + 0.04));
      if (!tips) {
        const z = isBlack(n.midi) ? -0.078 : n.finger ? -0.057 : -0.043;
        target.point.set(keyX(n.midi), keySurface(n.midi, z, pressure), z);
      }
      target.note = n;
      target.weight = weight;
      target.pressure = pressure;
    }
    const thumb = targets[0];
    if (tips && thumb.note && !isBlack(thumb.note.midi)) {
      const z = Math.min(thumb.point.z, -0.043);
      thumb.point.x -= (hand ? 1 : -1) * 0.004 * thumb.weight;
      thumb.point.y += keySurface(thumb.note.midi, z, thumb.pressure) - keySurface(thumb.note.midi, thumb.point.z, thumb.pressure);
      thumb.point.z = z;
    }
    const little = targets[4];
    if (tips && little.note && !isBlack(little.note.midi) && little.point.z > -0.055) little.point.x += (hand ? 1 : -1) * 0.0035 * little.weight;
    for (const d of targets) {
      if (!d.note || isBlack(d.note.midi) || d.point.z > -0.055) continue;
      const midi = d.note.midi, center = keyX(midi);
      const lo = isBlack(midi - 1) ? keyX(midi - 1) + BW / 2 : center - WW / 2;
      const hi = isBlack(midi + 1) ? keyX(midi + 1) - BW / 2 : center + WW / 2;
      d.point.x += ((lo + hi) / 2 - d.point.x) * d.weight;
    }
    return targets;
  }

  private playFingers(pose: Pose, H: HandRig, targets: DigitTarget[], rest: number) {
    const { f, l, side } = H;
    const s = side > 0 ? 'R' : 'L';
    const pitch = Math.asin(f.y), cosPitch = Math.cos(pitch);
    const palmYaw = side * Math.atan2(f.x, -f.z);
    const o = this.root.position;
    const digits = targets.map((target, i) => {
      const name = (i ? `f${i}2` : 't2') + s;
      return prepareDigit(H, target, i, o, rest, this.pads.get(name)!);
    });
    // 가장 낮은 피부 정점은 마디 각도에 따라 달라진다. 같은 접촉점을 다시 풀어
    // 내려간 건반의 기울기까지 맞춘다.
    const iterations = 14;
    for (let pass = 1; pass <= iterations; pass++) {
      const last = pass === iterations;
      for (const d of digits) {
        const { base, goal, minYaw, maxYaw, weight, thumb } = d;
        const dx = side * (goal.x - base.x - d.padX * weight);
        d.x = side * (goal.x - d.padX * weight);
        if (weight) {
          const limit = dx < 0 ? minYaw : maxYaw;
          const required = dx * limit > 0 ? dx / Math.sin(limit) : 0;
          const forward = Math.max(required, Math.hypot(dx, Math.max(0, base.z - goal.z)));
          // 손가락을 손목 좌표에서 굽힌 뒤 손목 피치를 적용한다.
          // 기울어진 손의 세계 높이를 그 반대로 환산해야 엄지 패드가 건반을 통과하지 않는다.
          const yaw = clamp(Math.atan2(dx, Math.max(0, base.z - goal.z)), minYaw, maxYaw);
          const alongPalm = Math.cos(yaw - palmYaw);
          const down = (base.y - goal.y - d.thickness * weight + d.reach * alongPalm * f.y) / cosPitch;
          const solution = bendDigit(d.lengths, forward, down, thumb);
          d.angles = solution.map((angle, j) => lerp(d.neutral[j], angle, weight));
          d.reach = d.lengths.reduce((sum, len, j) => sum + len * Math.cos(d.angles[j]), 0);
        }
        d.min = d.center + d.reach * Math.sin(minYaw);
        d.max = d.center + d.reach * Math.sin(maxYaw);
      }
      const xs = orderedTips(digits);
      digits.forEach((d, i) => {
        const { angles, reach, base, thumb, weight } = d;
        if (!weight && !last) return;
        const yaw = clamp(Math.asin(clamp((xs[i] - d.center) / Math.max(0.001, reach), -1, 1)), d.minYaw, d.maxYaw);
        const forward = V(side * Math.sin(yaw), 0, -Math.cos(yaw));
        const at = base.clone();
        if (last && i) pose.set(`metacarpal${i}${s}`, base, f, H.u);
        for (let j = 0; j < 3; j++) {
          const angle = angles[j];
          const dir = forward.clone().multiplyScalar(Math.cos(angle));
          dir.y = -Math.sin(angle);
          const up = forward.clone().multiplyScalar(Math.sin(angle));
          up.y = Math.cos(angle);
          if (pitch) {
            dir.applyAxisAngle(l, pitch);
            up.applyAxisAngle(l, pitch);
          }
          if (thumb) up.applyAxisAngle(dir, -side * THUMB.roll);
          if (last) pose.set((thumb ? `t${j}` : `f${i}${j}`) + s, at.clone(), dir, up);
          at.addScaledVector(dir, d.lengths[j]);
          if (j !== 2 || last || !weight) continue;
          fitPad(d, at, dir, up, o);
        }
      });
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
      // 바인드 자세에서는 밑동의 두 옆면 사이를 조금 열어 피부 법선이 뒤집히지 않게 한다.
      const at = digitBase(W, f, l, u, side, i + 1).addScaledVector(l, side * (i - 1.5) * 0.004);
      this.set(`metacarpal${i + 1}${s}`, at.clone(), f, u);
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
