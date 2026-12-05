// node scripts/bake-hand-mesh.mjs [고정 버전 left.glb·right.glb가 있는 폴더]
// GLTFLoader는 베이크할 때만 쓴다. 브라우저와 Node는 결과를 동기로 읽어 손목에 배치한다.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Vector3, MathUtils } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const base = 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/';
const hashes = {
  left: 'bc67783144944ea1cda54d9247885825ea5fb9d4651469fe7d00be517a5c2b87',
  right: '291790c14f7f88a7f9bd35330c47392ed8e8d395ae6728f4bb7089f1bc1f2b96',
};
const output = new URL('../src/works/piano-recital/data/hands/mesh.json', import.meta.url);
const bones = [];
const hands = {};
const positions = [], normals = [], uvs = [], indices = [], joints = [], weights = [];
async function readHand(side) {
  let buffer;
  if (process.argv[2]) {
    const file = await readFile(join(process.argv[2], side + '.glb'));
    buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  } else {
    const response = await fetch(base + side + '.glb');
    if (!response.ok) throw new Error(`GLB ${side}: ${response.status}`);
    buffer = await response.arrayBuffer();
  }
  if (createHash('sha256').update(new Uint8Array(buffer)).digest('hex') !== hashes[side]) {
    throw new Error(`${side}.glb가 WebXR 1.0.20 원본과 다르다`);
  }
  const { scene } = await new GLTFLoader().parseAsync(buffer, '');
  return scene.getObjectByProperty('isSkinnedMesh', true);
}

// 미리보기의 강체 회전을 손목의 로컬 기저(+x 옆, +y 손끝, +z 손등)로 표현한다.
function bake(mesh, side) {
  const right = side === 'R' ? 1 : -1;
  const rotate = v => new Vector3(right * v.z, -v.y, right * v.x);
  const source = mesh.skeleton.bones;
  const bone = name => source.find(b => b.name === name);
  const wrist = bone('wrist').position;
  const local = p => rotate(p.clone().sub(wrist));
  const a = mesh.geometry.attributes;
  const firstVertex = positions.length / 3;
  const names = new Map([['wrist', 'hand' + side]]);
  const tips = new Map();
  const digits = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].map((prefix, finger) => {
    const parts = finger ? ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']
      : ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'];
    if (finger) names.set(prefix + '-metacarpal', 'hand' + side);
    return parts.slice(0, 3).map((part, j) => {
      const name = (finger ? `f${finger}${j}` : `t${j}`) + side;
      const parent = bone(prefix + '-' + part);
      const child = bone(prefix + '-' + parts[j + 1]);
      const position = local(parent.position), delta = local(child.position).sub(position);
      const length = delta.length(), dir = delta.normalize();
      // 원본 관절의 로컬 +Y(손톱 쪽)를 손목 좌표계로 옮겨 그대로 기록한다.
      const up = rotate(new Vector3(0, 1, 0).applyQuaternion(parent.quaternion));
      names.set(parent.name, name);
      if (j === 2) {
        names.set(child.name, name);
        tips.set(name, { position, dir, surface: 0 });
      }
      return { name, position: position.toArray(), dir: dir.toArray(), up: up.toArray(), length };
    });
  });
  const palette = source.map(b => names.get(b.name));
  const vertices = [];
  for (let i = 0; i < a.position.count; i++) {
    const raw = new Vector3().fromBufferAttribute(a.position, i);
    const point = local(raw);
    const weightsByName = new Map();
    for (let j = 0; j < 4; j++) {
      const weight = a.skinWeight.getComponent(i, j);
      if (!weight) continue;
      const name = palette[a.skinIndex.getComponent(i, j)];
      weightsByName.set(name, (weightsByName.get(name) ?? 0) + weight);
    }
    const dominant = [...weightsByName].sort((a, b) => b[1] - a[1])[0][0];
    const tip = tips.get(dominant);
    const along = tip ? point.clone().sub(tip.position).dot(tip.dir) : 0;
    if (tip) tip.surface = Math.max(tip.surface, along);
    vertices.push({ weightsByName, dominant, along, wristDepth: raw.y - wrist.y });
    // 축 순열만 저장하고 손목 평행이동은 최종 Float32 변환 직전에 적용한다.
    positions.push(...rotate(raw).toArray());
    normals.push(...rotate(new Vector3().fromBufferAttribute(a.normal, i)).toArray());
  }
  for (const { weightsByName, dominant, along, wristDepth } of vertices) {
    const tip = tips.get(dominant);
    if (tip && along >= tip.surface - 0.010) {
      weightsByName.clear();
      weightsByName.set(dominant, 1);
    }
    const handWeight = weightsByName.get('hand' + side) ?? 0;
    const fore = handWeight * MathUtils.smoothstep(wristDepth, 0.001, 0.021);
    if (fore) {
      weightsByName.set('hand' + side, handWeight - fore);
      weightsByName.set('fore' + side, fore);
    }
    const sorted = [...weightsByName].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    if (!sorted.length || sorted.length > 4) throw Error('손 스킨 가중치 수 오류');
    const sum = sorted.reduce((total, [, w]) => total + w, 0);
    for (let j = 0; j < 4; j++) {
      const [name, weight] = sorted[j] ?? [sorted[0][0], 0];
      if (!bones.includes(name)) bones.push(name);
      joints.push(bones.indexOf(name));
      weights.push(weight / sum);
    }
  }
  uvs.push(...a.uv.array);
  indices.push(...Array.from(mesh.geometry.index.array, i => firstVertex + i));
  hands[side] = { origin: rotate(wrist).toArray(), firstVertex, count: vertices.length, digits, surfaceLengths: digits.map(d => tips.get(d[2].name).surface) };
}

function encode(array) {
  return Buffer.from(array.buffer).toString('base64');
}

for (const side of ['left', 'right']) bake(await readHand(side), side === 'right' ? 'R' : 'L');
const data = {
  hands, bones, position: encode(new Float32Array(positions)), normal: encode(new Float32Array(normals)),
  uv: encode(new Float32Array(uvs)), index: encode(new Uint16Array(indices)),
  skinIndex: encode(new Uint8Array(joints)), skinWeight: encode(new Float32Array(weights)),
};
await writeFile(output, JSON.stringify(data, null, 2) + '\n');
console.log(`양손 ${positions.length / 3} 정점, ${indices.length / 3} 삼각형`);
