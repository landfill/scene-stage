// node scripts/bake-hand-mesh.mjs [고정 버전 left.glb·right.glb가 있는 폴더]
// GLTFLoader와 바인드 변환은 베이크할 때만 쓴다. 결과는 브라우저와 Node가 동기로 읽는다.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BufferAttribute, Matrix4, Vector3, MathUtils } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

const base = 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/';
const hashes = {
  left: 'bc67783144944ea1cda54d9247885825ea5fb9d4651469fe7d00be517a5c2b87',
  right: '291790c14f7f88a7f9bd35330c47392ed8e8d395ae6728f4bb7089f1bc1f2b96',
};
const output = new URL('../src/works/piano-recital/data/hands/mesh.json', import.meta.url);
const server = await createServer({
  configFile: false,
  // 바인드 자세만 읽는다. 렌더링용 모듈을 제외해 출력 파일이 없어도 처음부터 베이크할 수 있다.
  plugins: [{
    name: 'only-pianist-bind-pose',
    transform(_, id) {
      if (id.endsWith('/piano-recital/hand-mesh.ts')) return 'export function bakedHands() { throw new Error("bind pose only"); }';
    },
  }],
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
const bones = [];
const positions = [], normals = [], uvs = [], indices = [], joints = [], weights = [];

function frame(origin, direction, dorsal) {
  const y = direction.clone().normalize();
  const x = new Vector3().crossVectors(y, dorsal).normalize();
  const z = new Vector3().crossVectors(x, y);
  return new Matrix4().makeBasis(x, y, z).setPosition(origin);
}

function segment(source, sourceDir, sourceUp, target, targetDir, targetUp, lengthScale = 1, widthScale = 1) {
  return frame(target, targetDir, targetUp)
    .multiply(new Matrix4().makeScale(widthScale, lengthScale, widthScale))
    .multiply(frame(source, sourceDir, sourceUp).invert());
}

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

// WebXR tip은 피부 안에 있다. 끝마디 길이는 실제 표면의 가장 먼 정점까지 재서 맞춘다.
function fingertipAxis(attributes, distal, tip, start, direction) {
  let end = 0;
  const axis = new Vector3();
  const { skinIndex, skinWeight, position } = attributes;
  for (let i = 0; i < position.count; i++) {
    for (let k = 0; k < 4; k++) {
      const id = skinIndex.getComponent(i, k);
      if ((id === distal || id === tip) && skinWeight.getComponent(i, k) > 0.5) {
        const offset = new Vector3().fromBufferAttribute(position, i).sub(start);
        const along = offset.dot(direction);
        if (along > end) {
          end = along;
          axis.copy(offset);
        }
      }
    }
  }
  if (!end) throw new Error('끝마디의 피부 정점을 찾을 수 없다');
  return axis;
}

function bindSegments(mesh, pose, side, lengths) {
  const source = mesh.skeleton.bones;
  const sideName = side === 'right' ? 'R' : 'L';
  const dorsal = new Vector3(side === 'right' ? 1 : -1, 0, 0);
  const id = name => source.findIndex(b => b.name === name);
  const point = name => source[id(name)].position;
  const wrist = point('wrist');
  const hand = pose.get('hand' + sideName);
  // 손가락 굵기는 검지–새끼 뿌리 사이의 폭과 같은 비율로 맞춘다.
  const palmScale = pose.get('f10' + sideName).p.distanceTo(pose.get('f40' + sideName).p) /
    point('index-finger-phalanx-proximal').distanceTo(point('pinky-finger-phalanx-proximal'));
  const parts = new Map();
  function assign(sourceName, name, transform, end) {
    parts.set(id(sourceName), { name: name + sideName, transform, end });
  }
  assign('wrist', 'hand', segment(wrist, new Vector3(0, -1, 0), dorsal, hand.p, hand.dir, hand.up));
  for (const [digit, prefix] of ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].entries()) {
    const names = (digit ? ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']
      : ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip']).map(part => prefix + '-' + part);
    const bone = j => digit ? `f${digit}${j}` : `t${j}`;
    if (digit) {
      const from = point(names[0]).clone().sub(wrist);
      const to = pose.get(bone(0) + sideName).p.clone().sub(hand.p);
      assign(prefix + '-metacarpal', 'hand', segment(wrist, from, dorsal, hand.p, to, hand.up, to.length() / from.length()));
    }
    for (let j = 0; j < 3; j++) {
      const start = point(names[j]);
      const direction = point(names[j + 1]).clone().sub(start);
      const length = direction.length();
      direction.normalize();
      const target = pose.get(bone(j) + sideName);
      const distal = j === 2;
      if (distal) direction.copy(fingertipAxis(mesh.geometry.attributes, id(names[j]), id(names[j + 1]), start, direction));
      const extent = distal ? direction.length() : length;
      direction.normalize();
      // 연주 뼈의 끝은 손끝 살 안쪽이다. 둥근 패드가 축 끝을 3.6mm 감싼다.
      const scale = (lengths[digit][j] + (distal ? 0.0036 : 0)) / extent;
      const transform = segment(start, direction, dorsal, target.p, target.dir, target.up, scale, palmScale);
      const end = distal ? { start: target.p, dir: target.dir, length: lengths[digit][j] } : undefined;
      assign(names[j], bone(j), transform, end);
      if (distal) assign(names[j + 1], bone(j), transform, end);
    }
  }
  return { parts, wrist, sideName };
}

// UV 경계의 복제 정점도 원본에서 같은 법선을 썼으면 베이크 뒤 한 법선을 공유한다.
function smoothNormals(geometry, original) {
  geometry.computeVertexNormals();
  const groups = new Map(), keys = [];
  const normal = geometry.attributes.normal;
  for (let i = 0; i < normal.count; i++) {
    const key = [original.position, original.normal].flatMap(a => [a.getX(i), a.getY(i), a.getZ(i)]).join(',');
    const sum = groups.get(key) ?? new Vector3();
    sum.add(new Vector3().fromBufferAttribute(normal, i));
    groups.set(key, sum);
    keys.push(key);
  }
  for (const n of groups.values()) n.normalize();
  return keys.flatMap(key => groups.get(key).toArray());
}

function bake(mesh, rig) {
  const { parts, wrist, sideName } = rig;
  const geometry = mesh.geometry.clone();
  const a = mesh.geometry.attributes;
  const offset = positions.length / 3;
  const points = [];
  for (let i = 0; i < a.position.count; i++) {
    const original = new Vector3().fromBufferAttribute(a.position, i);
    const position = new Vector3();
    const influences = new Map();
    let endPart, sourceTotal = 0;
    for (let j = 0; j < 4; j++) {
      const weight = a.skinWeight.getComponent(i, j);
      if (!weight) continue;
      sourceTotal += weight;
      const part = parts.get(a.skinIndex.getComponent(i, j));
      position.addScaledVector(original.clone().applyMatrix4(part.transform), weight);
      influences.set(part.name, (influences.get(part.name) ?? 0) + weight);
      if (part.end) endPart = part;
    }
    position.divideScalar(sourceTotal);
    if (endPart) {
      const { start, dir, length } = endPart.end;
      if (position.clone().sub(start).dot(dir) >= length - 0.010) {
        influences.clear();
        influences.set(endPart.name, 1);
      }
    }
    // 원본 손목의 마지막 두 줄은 아래팔과 손목에 함께 묶는다.
    const fore = MathUtils.smoothstep(original.y - wrist.y, 0.001, 0.021);
    if (fore > 0 && influences.has('hand' + sideName)) {
      const hand = 'hand' + sideName;
      const handWeight = influences.get(hand);
      const split = handWeight * fore;
      influences.set(hand, handWeight - split);
      influences.set('fore' + sideName, split);
    }
    const sorted = [...influences].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    if (sorted.length > 4 || !sorted.length) throw new Error('손 스킨 가중치 수 오류');
    const total = sorted.reduce((sum, [, w]) => sum + w, 0);
    points.push(...position.toArray());
    for (let j = 0; j < 4; j++) {
      const [name, weight] = sorted[j] ?? [sorted[0][0], 0];
      if (!bones.includes(name)) bones.push(name);
      joints.push(bones.indexOf(name));
      weights.push(weight / total);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  positions.push(...points);
  normals.push(...smoothNormals(geometry, a));
  uvs.push(...a.uv.array);
  indices.push(...Array.from(geometry.index.array, i => i + offset));
}

function encode(array) {
  return Buffer.from(array.buffer).toString('base64');
}
try {
  const { Pianist, FING, THUMB } = await server.ssrLoadModule('/src/works/piano-recital/pianist.ts');
  const pose = Pianist.bindPose();
  for (const side of ['left', 'right']) {
    const mesh = await readHand(side);
    bake(mesh, bindSegments(mesh, pose, side, [[THUMB.meta, THUMB.prox, THUMB.dist], ...FING]));
  }
  const data = {
    bones, position: encode(new Float32Array(positions)), normal: encode(Int16Array.from(normals, n => Math.round(n * 32767))),
    uv: encode(new Float32Array(uvs)), index: encode(new Uint16Array(indices)),
    skinIndex: encode(new Uint8Array(joints)), skinWeight: encode(new Float32Array(weights)),
  };
  await writeFile(output, JSON.stringify(data, null, 2) + '\n');
  console.log(`양손 ${positions.length / 3} 정점, ${indices.length / 3} 삼각형`);
} finally {
  await server.close();
}
