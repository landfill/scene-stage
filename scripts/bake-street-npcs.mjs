// 거리 NPC(가까이 선 사람)의 리깅 모델을 한 번 구워 둔다: Quaternius Ultimate Modular Men & Women(CC0 1.0).
//   node scripts/bake-street-npcs.mjs
// 원본은 아래 주소에서 내려받아 scripts/.cache/quaternius에 남긴다(다시 구울 때는 그것을 쓴다).
// 결과: public/street/npcs.glb (네 사람, 사람마다 메시 하나·재질 하나 = 그리기 호출 하나)
//
// 굽는 일
//  1. 스키닝을 적용한 원래 자세(T자)의 정점·법선을 세계 좌표로 꺼내고, 얼굴이 -Z(거리의 앞)를 보게 돌린다.
//     발바닥이 y=0에 닿고 키가 1.72m가 되게 줄이며 골반을 x=z=0에 둔다.
//  2. 같은 자리 정점 중 법선 사잇각이 62° 이하인 것끼리 법선을 평균한다(원래 프리미티브 안에서만:
//     옷깃·벨트·머리카락 경계는 또렷하게 남는다). 추가 폴리곤은 없다.
//  3. 손: 원본 손은 손목~가운뎃손가락 끝이 아래팔보다 길고(사람은 0.75배쯤) 손가락이 부채처럼 쫙 펴져 있다.
//     손(과 손가락)을 HAND_SCALE로 줄이고, 손가락을 손바닥 쪽으로 가볍게 말고(CURL) 벌어진 사이를 모은 자세로 굽는다.
//     손가락 뼈(30여 개)와 Root의 가중치를 손·골반으로 합쳐 49~51개 뼈를 20개로 줄인다.
//     남은 뼈는 회전 없이 자리만 가진다(쉬는 자세의 세계 회전 = 단위). 런타임 리타깃이 단순해진다.
//  4. 피아노홀 연주자의 두상과 머리카락을 거리 크기에 맞춰 단순화한다. 눈·눈썹·입술은 원거리와 같은 얼굴 그림을 쓴다.
//  5. 부위·재질 슬롯마다 역할을 정점 속성 _ROLE로 남긴다.
//     색은 런타임에 거리의 밤 팔레트(people.ts)로 칠한다. 같은 위치·법선·가중치·역할의 정점은 하나로 합친다.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { runnerImport } from 'vite';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/street/npcs.glb');
const CACHE = join(ROOT, 'scripts/.cache/quaternius');
const BASE = 'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb';
const HEIGHT = 1.72;
const SMOOTH_DEG = 62;

/** 역할 순서(런타임 npc-close.ts의 uRole과 같은 순서, face는 skin 위에 그림을 얹는다) */
const ROLES = ['top', 'inner', 'accent', 'skin', 'bottom', 'legs', 'shoe', 'sole', 'hair', 'face'];
/** 원본: 이름, 주소, 부위(메시 이름 뒤쪽)·재질 → 역할. 원피스(LimeGreen)는 허리띠 위·아래로 웃옷·아래옷을 나눈다 */
const MODELS = [
  {
    id: 'suit',
    file: 'modular_men/Suit.glb',
    roles: {
      'Body/Suit': 'top', 'Body/White': 'inner', 'Body/Tie': 'accent', 'Body/Skin': 'skin',
      'Head/Skin': 'skin', 'Head/Hair': 'hair', 'Head/Eyebrows': 'brow', 'Head/Eye': 'eye',
      'Feet/Black': 'shoe', 'Legs/Suit': 'bottom',
    },
  },
  {
    id: 'casual',
    file: 'modular_men/Casual.glb',
    roles: {
      'Body/Purple': 'top', 'Body/Skin': 'skin', 'Feet/Purple': 'shoe', 'Feet/White': 'sole',
      'Head/Skin': 'skin', 'Head/Eyebrows': 'brow', 'Head/Eye': 'eye', 'Head/Hair': 'hair',
      'Legs/Skin': 'legs', 'Legs/LightBlue': 'bottom',
    },
  },
  {
    id: 'dress',
    file: 'modular_women/Formal.glb',
    split: 'LimeGreen',
    roles: {
      'Body/LimeGreen': 'top', 'Body/Skin': 'skin', 'Body/Gold': 'accent',
      'Legs/LimeGreen': 'bottom', 'Legs/Skin': 'legs', 'Feet/Skin': 'legs', 'Feet/Red': 'shoe',
      'Head/Skin': 'skin', 'Head/Red': 'hair', 'Head/Brown': 'brow',
    },
  },
  {
    id: 'blouse',
    file: 'modular_women/Casual.glb',
    roles: {
      'Body/White': 'top', 'Body/Skin': 'skin', 'Feet/Skin': 'skin', 'Feet/Grey': 'shoe',
      'Head/Skin': 'skin', 'Head/Hair_Blond': 'hair', 'Head/Hair_Brown': 'brow', 'Head/Brown': 'eye',
      'Legs/Orange': 'bottom',
    },
  },
];
/** 손 크기(손목을 중심으로). 손목~가운뎃손가락 끝이 아래팔의 0.8배쯤 된다 */
const HAND_SCALE = 0.74;
/**
 * 쉬는 손: 마디(2: 손허리, 3: 첫마디, 4: 끝마디)마다 손바닥 쪽으로 마는 각(라디안), 손가락을 가운데로 모으는 각(spread).
 * T자 자세에서 손바닥은 아래(-Y), 손가락 뼈의 로컬 x축이 접히는 축이다(음수가 손바닥 쪽). 새끼 쪽일수록 더 만다
 */
const CURL = {
  Index: { bend: [0.32, 0.5, 0.32], spread: 0.1 },
  Middle: { bend: [0.4, 0.58, 0.36], spread: 0 },
  Ring: { bend: [0.48, 0.64, 0.4], spread: -0.1 },
  Pinky: { bend: [0.56, 0.7, 0.44], spread: -0.2 },
};
/** 엄지: 손바닥 앞으로 모으고(fold) 끝을 조금 굽힌다(tip) */
const THUMB = { fold: 0.32, tip: 0.3 };
/** 남기는 뼈(20). 손가락은 손으로, Root는 골반으로 */
const KEEP = ['Hips', 'Abdomen', 'Torso', 'Chest', 'Neck', 'Head', 'Shoulder.L', 'UpperArm.L', 'LowerArm.L', 'Hand.L', 'Shoulder.R', 'UpperArm.R', 'LowerArm.R', 'Hand.R', 'UpperLeg.L', 'LowerLeg.L', 'Foot.L', 'UpperLeg.R', 'LowerLeg.R', 'Foot.R'];

// ── GLB 읽기 ────────────────────────────────────────────────
function parseGlb(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));
  return { json, bin };
}
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
function readAccessor({ json, bin }, i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const C = COMP[a.componentType];
  const n = SIZE[a.type];
  const stride = bv.byteStride || n * C.BYTES_PER_ELEMENT;
  const out = new Float32Array(a.count * n);
  const view = new DataView(bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0));
  const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < n; c++) {
      let v = view[get](k * stride + c * C.BYTES_PER_ELEMENT, true);
      if (a.normalized) v = Math.max(v / NORM[a.componentType], -1);
      out[k * n + c] = v;
    }
  return out;
}
function nodeMatrix(n) {
  const m = new THREE.Matrix4();
  if (n.matrix) return m.fromArray(n.matrix);
  return m.compose(new THREE.Vector3(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(n.scale ?? [1, 1, 1])));
}

async function source(file) {
  const path = join(CACHE, file);
  try {
    await stat(path);
    return readFile(path);
  } catch {
    const res = await fetch(`${BASE}/${file}`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, buf);
    return buf;
  }
}

// ── 한 사람 굽기 ─────────────────────────────────────────────
/** 손을 줄이고 손가락을 쉬는 자세로 굽힌다(원본 노드의 로컬 회전·배율을 고친다: 스키닝한 정점이 그 자세로 구워진다) */
function restHands(json) {
  const byName = new Map(json.nodes.map((n) => [n.name, n]));
  const q = new THREE.Quaternion();
  const turn = (n, e) => {
    if (!n) return;
    const r = new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])).multiply(q.setFromEuler(e));
    n.rotation = r.toArray();
  };
  for (const s of ['L', 'R']) {
    const hand = byName.get(`Hand.${s}`);
    hand.scale = (hand.scale ?? [1, 1, 1]).map((v) => v * HAND_SCALE);
    // 손가락 뼈의 로컬 z축은 손등 쪽(+Y)을 본다: 모으는 회전의 부호는 좌우가 반대
    const side = s === 'L' ? 1 : -1;
    for (const [f, c] of Object.entries(CURL))
      c.bend.forEach((b, k) => turn(byName.get(`${f}${k + 2}.${s}`), new THREE.Euler(-b, 0, k ? 0 : side * c.spread, 'XYZ')));
    turn(byName.get(`Thumb2.${s}`), new THREE.Euler(-THUMB.fold * 0.5, 0, side * THUMB.fold, 'XYZ'));
    turn(byName.get(`Thumb3.${s}`), new THREE.Euler(-THUMB.tip, 0, 0, 'XYZ'));
  }
}

// 연주자의 조형은 전처리 때만 읽는다. 거리 번들에 피아노홀의 표정·머리카락 모듈을 싣지 않는다.
const sourceModule = async path => (await runnerImport(join(ROOT, 'src', path), { configFile: false })).module;
const { buildPortrait } = await sourceModule('works/piano-recital/memory-face.ts');
const { faceUV } = await sourceModule('street/figure.ts');
await MeshoptSimplifier.ready;
const portraits = { suit: 0, casual: 'letter', dress: 'window', blouse: 'lamp' };
// 연주자의 가는 펜 획은 줄이면 머리에서 떨어져 보인다. 면이 이어진 다발 중 넓은 것만 남긴다.
function hairLocks(geometry) {
  const { position } = geometry.attributes;
  const indices = geometry.index.array;
  const parent = Uint32Array.from({ length: position.count }, (_, i) => i);
  const root = (i) => parent[i] === i ? i : (parent[i] = root(parent[i]));
  const tri = new THREE.Triangle();
  const area = new Float32Array(position.count);
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i]);
    parent[root(indices[i + 1])] = a;
    parent[root(indices[i + 2])] = a;
  }
  for (let i = 0; i < indices.length; i += 3) {
    tri.setFromAttributeAndIndices(position, indices[i], indices[i + 1], indices[i + 2]);
    area[root(indices[i])] += tri.getArea();
  }
  return indices.filter((i) => area[root(i)] >= 0.0013); // 13cm²
}

function portraitParts(id, head) {
  const group = new THREE.Group();
  buildPortrait(group, false, [], [], portraits[id]);
  const hair = group.getObjectByName('hair').geometry;
  const face = group.getObjectByName('pianist-face').geometry;
  face.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(face.attributes.position.count * 2), 2));
  faceUV(face, undefined, 0);

  const simplify = (g, indices, triangles) => MeshoptSimplifier.simplify(
    Uint32Array.from(indices), g.attributes.position.array, 3, triangles * 3, 1,
  )[0];
  const locks = simplify(hair, hairLocks(hair), id === 'casual' ? 990 : 1400);
  let crown = 0;
  for (const i of locks) crown = Math.max(crown, hair.attributes.position.getY(i));
  const scale = 1.02;
  const origin = new THREE.Vector3(head.x, HEIGHT - crown * scale, head.z - 0.018);
  const weight = new Float32Array(KEEP.length);
  weight[KEEP.indexOf('Head')] = 1;
  const part = (g, role, idx = g.index.array) => {
    const { position, normal, color } = g.attributes;
    g.scale(scale, scale, scale).translate(origin.x, origin.y, origin.z);
    const uv = role === 'face' ? g.attributes.uv.array : new Float32Array(position.count * 2);
    if (role === 'hair') {
      // 다발의 밝기 차이를 보존하고 머리색은 런타임에 입힌다.
      for (let i = 0; i < position.count; i++)
        uv[2 * i] = Math.min(1, Math.sqrt(color.getX(i) + color.getY(i) + color.getZ(i)));
    }
    return { role, P: position.array, N: normal.array, W: Array(position.count).fill(weight), idx, uv };
  };
  const ears = [-1, 1].map((s) => part(new THREE.SphereGeometry(1, 8, 5)
    .scale(0.009, 0.024, 0.014).rotateY(0.44 * s).translate(0.076 * s, -0.009, 0.006), 'skin'));
  return [part(face, 'face', simplify(face, face.index.array, 590)), part(hair, 'hair', locks), ...ears];
}

function bake(model, glb) {
  const { json } = glb;
  restHands(json);
  const parent = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const world = new Map();
  const worldOf = (i) => {
    if (world.has(i)) return world.get(i);
    const m = nodeMatrix(json.nodes[i]);
    if (parent.has(i)) m.premultiply(worldOf(parent.get(i)));
    world.set(i, m);
    return m;
  };
  const nameOf = (i) => json.nodes[i].name;
  const nodeByName = new Map(json.nodes.map((n, i) => [n.name, i]));
  const keptOf = (i) => {
    // 남기는 뼈 중 가장 가까운 조상(자신 포함). Root는 Hips로
    for (let j = i; j !== undefined; j = parent.get(j)) {
      const k = KEEP.indexOf(nameOf(j));
      if (k >= 0) return k;
    }
    return 0;
  };

  // 1) 스키닝을 적용한 원래 자세로 꺼낸다(프리미티브마다)
  const prims = [];
  json.nodes.forEach((node) => {
    if (node.mesh === undefined) return;
    const mesh = json.meshes[node.mesh];
    const skin = json.skins[node.skin];
    const ibm = readAccessor(glb, skin.inverseBindMatrices);
    const jm = skin.joints.map((j, k) => worldOf(j).clone().multiply(new THREE.Matrix4().fromArray(ibm, k * 16)));
    const part = mesh.name.split('_').pop();
    for (const p of mesh.primitives) {
      const mat = json.materials[p.material].name;
      const role = model.roles[`${part}/${mat}`];
      if (!role) throw new Error(`${model.id}: ${part}/${mat}에 역할이 없다`);
      const pos = readAccessor(glb, p.attributes.POSITION);
      const nrm = readAccessor(glb, p.attributes.NORMAL);
      const jo = readAccessor(glb, p.attributes.JOINTS_0);
      const we = readAccessor(glb, p.attributes.WEIGHTS_0);
      const idx = readAccessor(glb, p.indices);
      const n = pos.length / 3;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      const W = []; // 남기는 뼈별 가중치
      const v = new THREE.Vector3(), nn = new THREE.Vector3(), acc = new THREE.Vector3(), accN = new THREE.Vector3();
      const m3 = new THREE.Matrix3();
      for (let i = 0; i < n; i++) {
        acc.set(0, 0, 0);
        accN.set(0, 0, 0);
        const w = new Float32Array(KEEP.length);
        for (let c = 0; c < 4; c++) {
          const wt = we[i * 4 + c];
          if (wt <= 0) continue;
          const j = jo[i * 4 + c];
          acc.addScaledVector(v.fromArray(pos, i * 3).applyMatrix4(jm[j]), wt);
          accN.addScaledVector(nn.fromArray(nrm, i * 3).applyMatrix3(m3.setFromMatrix4(jm[j])), wt);
          w[keptOf(skin.joints[j])] += wt;
        }
        acc.toArray(P, i * 3);
        accN.normalize().toArray(N, i * 3);
        W.push(w);
      }
      prims.push({ part, mat, role, P, N, W, idx });
    }
  });

  // 뼈의 원래 자리(세계)
  const bonePos = KEEP.map((name) => new THREE.Vector3().setFromMatrixPosition(worldOf(nodeByName.get(name))));
  const extra = (name) => new THREE.Vector3().setFromMatrixPosition(worldOf(nodeByName.get(name)));

  // 2) 앞(-Z)으로 돌리고, 발바닥 y=0·키 1.72m·골반 x=z=0
  const box = new THREE.Box3();
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) box.expandByPoint(new THREE.Vector3().fromArray(p.P, i));
  const eyes = new THREE.Vector3();
  let ne = 0;
  for (const p of prims)
    if (p.role === 'eye' || p.role === 'brow')
      for (let i = 0; i < p.P.length; i += 3) {
        eyes.add(new THREE.Vector3().fromArray(p.P, i));
        ne++;
      }
  eyes.divideScalar(ne);
  const head = bonePos[KEEP.indexOf('Head')];
  const flip = eyes.z > head.z; // 눈이 +Z 쪽이면 돌린다
  const scale = HEIGHT / (box.max.y - box.min.y);
  const hips = bonePos[0];
  const T = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeRotationY(flip ? Math.PI : 0))
    .multiply(new THREE.Matrix4().makeTranslation(-hips.x, -box.min.y, -hips.z));
  // 구두와 전체 키는 그대로 두고 허벅지·종아리를 함께 늘린다. 관절과 손끝도 같은 좌표로 옮긴다.
  const hipY = extra('UpperLeg.L').applyMatrix4(T).y;
  const narrow = model.id === 'dress' || model.id === 'blouse';
  const newHipY = narrow ? 1.012 : 0.982;
  const shoeY = 0.16;
  const legScale = (newHipY - shoeY) / (hipY - shoeY);
  const trunkScale = (HEIGHT - newHipY) / (HEIGHT - hipY);
  const width = narrow ? 0.94 : 0.91, depth = 0.94;
  const resize = (v) => {
    v.applyMatrix4(T);
    v.x *= width;
    v.z *= depth;
    if (v.y > hipY) v.y = newHipY + (v.y - hipY) * trunkScale;
    else if (v.y > shoeY) v.y = shoeY + (v.y - shoeY) * legScale;
    return v;
  };
  const normal = (heightScale) => new THREE.Matrix3().getNormalMatrix(
    new THREE.Matrix4().makeScale(width, heightScale, depth).multiply(T),
  );
  const shoes = normal(1), legs = normal(legScale), trunk = normal(trunkScale);
  for (const p of prims) {
    const v = new THREE.Vector3();
    for (let i = 0; i < p.P.length; i += 3) {
      resize(v.fromArray(p.P, i)).toArray(p.P, i);
      const n = v.y > newHipY ? trunk : v.y > shoeY ? legs : shoes;
      v.fromArray(p.N, i).applyMatrix3(n).normalize().toArray(p.N, i);
    }
  }
  bonePos.forEach(resize);
  const at = (name) => resize(extra(name));

  // 원피스: 허리띠(장식) 높이에서 위는 웃옷, 아래는 아래옷(삼각형 단위로 나눠 경계 번짐 없음)
  if (model.split) {
    let beltY = 0, nb = 0;
    for (const p of prims) if (p.role === 'accent') for (let i = 1; i < p.P.length; i += 3) (beltY += p.P[i]), nb++;
    beltY /= nb;
    for (const p of prims) {
      if (p.mat === model.split && p.part === 'Body') {
        p.triRole = new Uint8Array(p.idx.length / 3);
        const rTop = ROLES.indexOf('top'), rBot = ROLES.indexOf('bottom');
        for (let t = 0; t < p.idx.length; t += 3) {
          const cy = (p.P[p.idx[t] * 3 + 1] + p.P[p.idx[t + 1] * 3 + 1] + p.P[p.idx[t + 2] * 3 + 1]) / 3;
          p.triRole[t / 3] = cy < beltY ? rBot : rTop;
        }
      }
    }
  }

  // 3) 같은 자리 정점의 법선을 62° 안에서 평균한다(프리미티브 안에서)
  const cosLim = Math.cos((SMOOTH_DEG * Math.PI) / 180);
  for (const p of prims) {
    const buckets = new Map();
    const n = p.P.length / 3;
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(p.P[i * 3] * 1e5)},${Math.round(p.P[i * 3 + 1] * 1e5)},${Math.round(p.P[i * 3 + 2] * 1e5)}`;
      (buckets.get(k) ?? buckets.set(k, []).get(k)).push(i);
    }
    const orig = p.N.slice();
    for (const ids of buckets.values()) {
      if (ids.length < 2) continue;
      for (const i of ids) {
        let sx = orig[i * 3], sy = orig[i * 3 + 1], sz = orig[i * 3 + 2];
        for (const j of ids) {
          if (i === j) continue;
          const d = orig[i * 3] * orig[j * 3] + orig[i * 3 + 1] * orig[j * 3 + 1] + orig[i * 3 + 2] * orig[j * 3 + 2];
          if (d >= cosLim) (sx += orig[j * 3]), (sy += orig[j * 3 + 1]), (sz += orig[j * 3 + 2]);
        }
        const l = Math.hypot(sx, sy, sz) || 1;
        p.N[i * 3] = sx / l;
        p.N[i * 3 + 1] = sy / l;
        p.N[i * 3 + 2] = sz / l;
      }
    }
  }

  // 4) 원본 Head 중 옷깃에 이어지는 목만 남긴다. 위 단면은 새 두상 안쪽까지 연장한다.
  const hi = KEEP.indexOf('Head');
  const neck = prims.find((p) => p.part === 'Head' && p.role === 'skin');
  const ring = [];
  for (let i = 0; i < neck.idx.length; i += 3) {
    const tri = neck.idx.subarray(i, i + 3);
    if (tri.every((v) => neck.W[v][hi] < 0.45)) ring.push(...tri);
  }
  neck.idx = ring;
  for (const i of new Set(ring)) {
    if (neck.W[i][hi] < 0.2) continue;
    neck.P[3 * i + 1] = head.y + 0.077;
    neck.W[i].fill(0);
    neck.W[i][hi] = 1;
  }
  // 카드룸 앞에 앉은 인물도 목부터 마지막 머리카락까지 같은 인덱스 버퍼를 쓴다.
  const parts = [...prims.filter((p) => p.part !== 'Head'), neck, ...portraitParts(model.id, head)];

  // 5) 가중치 네 개로 줄이고 8비트로, 같은 정점은 합친다
  const pos = [], nrm = [], joints = [], weights = [], roles = [], uv = [], index = [];
  const seen = new Map();
  let headStart;
  for (const p of parts) {
    if (p === neck) headStart = index.length;
    const emit = (i, role) => {
      const w = p.W[i];
      const top = [...w.keys()].filter((k) => w[k] > 1e-4).sort((a, b) => w[b] - w[a]).slice(0, 4);
      const sum = top.reduce((s, k) => s + w[k], 0);
      const q = top.map((k) => Math.round((w[k] / sum) * 255));
      q[0] += 255 - q.reduce((s, x) => s + x, 0);
      while (top.length < 4) top.push(0), q.push(0);
      for (let c = 0; c < 4; c++) if (!q[c]) top[c] = 0;
      const N8 = [0, 1, 2].map((c) => Math.round(p.N[i * 3 + c] * 127));
      const u = Math.round((p.uv?.[2 * i] ?? 0) * 65535), v = Math.round((p.uv?.[2 * i + 1] ?? 0) * 65535);
      const key = [0, 1, 2].map((c) => Math.round(p.P[i * 3 + c] * 1e5)).join(',') + '|' + N8.join(',') + '|' + top.join(',') + '|' + q.join(',') + '|' + role + '|' + u + ',' + v;
      let id = seen.get(key);
      if (id === undefined) {
        id = pos.length / 3;
        seen.set(key, id);
        pos.push(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]);
        nrm.push(...N8);
        joints.push(...top);
        weights.push(...q);
        roles.push(role);
        uv.push(u, v);
      }
      return id;
    };
    if (p.triRole) {
      for (let t = 0; t < p.idx.length; t += 3) {
        const r = p.triRole[t / 3];
        const a = emit(p.idx[t], r), b = emit(p.idx[t + 1], r), c = emit(p.idx[t + 2], r);
        if (a !== b && b !== c && a !== c) index.push(a, b, c);
      }
    } else {
      const n = p.P.length / 3;
      const remap = new Int32Array(n);
      const role = ROLES.indexOf(p.role);
      for (const i of new Set(p.idx)) remap[i] = emit(i, role);
      for (let t = 0; t < p.idx.length; t += 3) {
        const a = remap[p.idx[t]], b = remap[p.idx[t + 1]], c = remap[p.idx[t + 2]];
        if (a !== b && b !== c && a !== c) index.push(a, b, c);
      }
    }
  }

  // 리타깃 자료: 손끝 방향, 발바닥의 뒤꿈치·발끝, 머리 꼭대기
  const ext = { bones: KEEP, headStart };
  for (const s of ['L', 'R']) {
    const hand = bonePos[KEEP.indexOf(`Hand.${s}`)];
    const tip = at(nodeByName.has(`Middle3.${s}`) ? `Middle3.${s}` : `Middle2.${s}`);
    ext[`handTip${s}`] = tip.toArray().map((x) => +x.toFixed(4));
    // 발: 발 뼈에 가장 많이 실린 정점 중 바닥(가장 낮은 곳)의 뒤·앞 끝
    const fi = KEEP.indexOf(`Foot.${s}`);
    let minY = Infinity, minZ = Infinity, maxZ = -Infinity;
    const foot = bonePos[fi];
    for (let i = 0; i < roles.length; i++) {
      if (joints[i * 4] !== fi || weights[i * 4] < 128) continue;
      minY = Math.min(minY, pos[i * 3 + 1]);
      minZ = Math.min(minZ, pos[i * 3 + 2]);
      maxZ = Math.max(maxZ, pos[i * 3 + 2]);
    }
    // 뒤꿈치는 가장 뒤에서 조금 앞, 발끝은 가장 앞에서 조금 뒤(둥근 끝이 바닥에 파묻히지 않게)
    ext[`heel${s}`] = [foot.x, Math.max(0, minY), maxZ - 0.015].map((x) => +x.toFixed(4));
    ext[`toe${s}`] = [foot.x, Math.max(0, minY), minZ + 0.02].map((x) => +x.toFixed(4));
    void hand;
  }
  let headTop = 0;
  for (let i = 0; i < roles.length; i++) if (joints[i * 4] === hi) headTop = Math.max(headTop, pos[i * 3 + 1]);
  ext.headTop = +headTop.toFixed(4);
  const parents = KEEP.map((name, k) => {
    for (let j = parent.get(nodeByName.get(name)); j !== undefined; j = parent.get(j)) {
      const k = KEEP.indexOf(nameOf(j));
      if (k >= 0) return k;
    }
    return k === 0 ? -1 : 0; // 여성 모델의 넓적다리는 Root에 달려 있다: 골반에 단다
  });
  console.log(`${model.id}: ${index.length / 3} tris, ${roles.length} verts (원래 ${prims.reduce((s, p) => s + p.P.length / 3, 0)}), 뼈 ${json.skins[0].joints.length}→${KEEP.length}, 돌림 ${flip}, 배율 ${scale.toFixed(5)}`);
  return { id: model.id, pos: new Float32Array(pos), nrm: new Int8Array(nrm), joints: new Uint8Array(joints), weights: new Uint8Array(weights), roles: new Uint8Array(roles), uv: new Uint16Array(uv), index: new Uint16Array(index), bonePos, parents, ext };
}

// ── GLB 쓰기 ────────────────────────────────────────────────
function writeGlb(chars) {
  const chunks = [];
  let offset = 0;
  const bufferViews = [], accessors = [];
  const view = (arr, stride, target) => {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (offset % 4)) % 4;
    if (pad) chunks.push(new Uint8Array(pad)), (offset += pad);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(stride ? { byteStride: stride } : {}), ...(target ? { target } : {}) });
    chunks.push(bytes);
    offset += bytes.length;
    return bufferViews.length - 1;
  };
  /** 한 원소를 4바이트 경계에 맞춰 늘어놓는다(정점 속성) */
  const strided = (arr, n, C) => {
    const per = n * C.BYTES_PER_ELEMENT;
    const stride = Math.ceil(per / 4) * 4;
    if (stride === per) return { arr, stride: 0 };
    const count = arr.length / n;
    const out = new C((count * stride) / C.BYTES_PER_ELEMENT);
    const k = stride / C.BYTES_PER_ELEMENT;
    for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) out[i * k + c] = arr[i * n + c];
    return { arr: out, stride };
  };
  const accessor = (arr, type, componentType, count, opts = {}) => {
    const n = SIZE[type];
    const s = opts.vertex ? strided(arr, n, arr.constructor) : { arr, stride: 0 };
    accessors.push({ bufferView: view(s.arr, s.stride, opts.target), componentType, count, type, ...(opts.normalized ? { normalized: true } : {}), ...(opts.min ? { min: opts.min, max: opts.max } : {}) });
    return accessors.length - 1;
  };
  const nodes = [], meshes = [], skins = [], scenes = [{ nodes: [] }];
  for (const c of chars) {
    const n = c.roles.length;
    // 자리는 16비트(KHR_mesh_quantization): 상자 가운데와 가장 긴 반쪽 길이로 되돌린다(0.03mm 안쪽)
    const min = [0, 1, 2].map((k) => Math.min(...c.pos.filter((_, i) => i % 3 === k)));
    const max = [0, 1, 2].map((k) => Math.max(...c.pos.filter((_, i) => i % 3 === k)));
    const center = min.map((m, k) => (m + max[k]) / 2);
    const half = Math.max(...min.map((m, k) => (max[k] - m) / 2));
    const q = new Int16Array(n * 3);
    for (let i = 0; i < n * 3; i++) q[i] = Math.round(((c.pos[i] - center[i % 3]) / half) * 32767);
    const qmin = [0, 1, 2].map((k) => Math.min(...q.filter((_, i) => i % 3 === k)));
    const qmax = [0, 1, 2].map((k) => Math.max(...q.filter((_, i) => i % 3 === k)));
    c.dequant = new THREE.Matrix4().makeTranslation(center[0], center[1], center[2]).multiply(new THREE.Matrix4().makeScale(half, half, half));
    // 법선과 역할은 한 정점 4바이트에 같이 둔다(x, y, z, 역할)
    const nr = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) {
      nr[i * 4] = c.nrm[i * 3];
      nr[i * 4 + 1] = c.nrm[i * 3 + 1];
      nr[i * 4 + 2] = c.nrm[i * 3 + 2];
      nr[i * 4 + 3] = c.roles[i];
    }
    const nrView = view(nr, 4, 34962);
    accessors.push({ bufferView: nrView, byteOffset: 0, componentType: 5120, normalized: true, count: n, type: 'VEC3' });
    const NORMAL = accessors.length - 1;
    accessors.push({ bufferView: nrView, byteOffset: 0, componentType: 5121, count: n, type: 'VEC4' });
    const _ROLE = accessors.length - 1; // .w가 역할
    const attributes = {
      POSITION: accessor(q, 'VEC3', 5122, n, { vertex: true, target: 34962, normalized: true, min: qmin, max: qmax }),
      NORMAL,
      TEXCOORD_0: accessor(c.uv, 'VEC2', 5123, n, { vertex: true, target: 34962, normalized: true }),
      JOINTS_0: accessor(c.joints, 'VEC4', 5121, n, { vertex: true, target: 34962 }),
      WEIGHTS_0: accessor(c.weights, 'VEC4', 5121, n, { vertex: true, target: 34962, normalized: true }),
      _ROLE,
    };
    const indices = accessor(c.index, 'SCALAR', 5123, c.index.length, { target: 34963 });
    meshes.push({ name: c.id, primitives: [{ attributes, indices, material: 0 }], extras: { roles: ROLES, dequant: [...center, half].map((x) => +x.toFixed(6)), ...c.ext } });
    // 뼈: 회전 없이 부모에서의 자리만
    const base = nodes.length + 1;
    const rootNode = nodes.length;
    nodes.push({ name: c.id, children: [] });
    c.bonePos.forEach((b, k) => {
      const p = c.parents[k];
      const t = p < 0 ? b : b.clone().sub(c.bonePos[p]);
      nodes.push({ name: KEEP[k], translation: t.toArray().map((x) => +x.toFixed(6)), children: [] });
    });
    c.parents.forEach((p, k) => (p < 0 ? nodes[rootNode].children.push(base + k) : nodes[base + p].children.push(base + k)));
    const ibm = new Float32Array(KEEP.length * 16);
    c.bonePos.forEach((b, k) => new THREE.Matrix4().makeTranslation(-b.x, -b.y, -b.z).multiply(c.dequant).toArray(ibm, k * 16));
    skins.push({ joints: KEEP.map((_, k) => base + k), skeleton: base, inverseBindMatrices: accessor(ibm, 'MAT4', 5126, KEEP.length) });
    nodes.push({ name: `${c.id}-mesh`, mesh: meshes.length - 1, skin: skins.length - 1 });
    scenes[0].nodes.push(rootNode, nodes.length - 1);
  }
  for (const n of nodes) if (n.children && !n.children.length) delete n.children;
  const json = {
    asset: { version: '2.0', generator: 'scene-stage scripts/bake-street-npcs.mjs', copyright: 'Quaternius — Ultimate Modular Men & Women (CC0 1.0)' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes,
    nodes,
    meshes,
    skins,
    materials: [{ name: 'npc', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.02, roughnessFactor: 0.72 } }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };
  const bin = Buffer.concat([...chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)), Buffer.alloc((4 - (offset % 4)) % 4)]);
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

const chars = [];
for (const m of MODELS) chars.push(bake(m, parseGlb(await source(m.file))));
const out = writeGlb(chars);
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, out);
console.log(`${OUT}: ${(out.length / 1024).toFixed(1)} KB`);
