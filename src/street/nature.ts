// 나무·화단 식물·언덕·하늘. 잎과 풀은 카드(알파 잘라내기)를 인스턴스로 흩뿌리고,
// 밤의 빛(아래에서 올려 비춘 나무, 볼라드 둘레)은 인스턴스 색에 미리 구워 둔다.
import * as THREE from 'three';
import { BEDS, TREES, rng } from './layout';
import { fbm, flowerCard, forestRidge, grassCard, leafCard } from './textures';
import { sway, Batch } from './kit';
import { hillY } from './district';
import { buildSkyline } from './skyline';
import type { StreetLight } from './wet';

type Light = { x: number; y: number; z: number; k: number };
const lightAt = (ls: Light[], x: number, y: number, z: number) => ls.reduce((s, l) => s + l.k * Math.exp(-((x - l.x) ** 2 + (y - l.y) ** 2 * 0.5 + (z - l.z) ** 2) / 5), 0);

// ── 가지: 굵기가 줄어드는 관 ─────────────────────────────────
function tube(pts: THREE.Vector3[], rad: number[], radial = 7, glow: (y: number) => number) {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
    const side = Math.abs(t.dot(up)) > 0.95 ? new THREE.Vector3(1, 0, 0) : up;
    const n1 = new THREE.Vector3().crossVectors(t, side).normalize();
    const n2 = new THREE.Vector3().crossVectors(t, n1).normalize();
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const n = n1.clone().multiplyScalar(Math.cos(a)).add(n2.clone().multiplyScalar(Math.sin(a)));
      const p = pts[i].clone().add(n.clone().multiplyScalar(rad[i]));
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push((j / radial) * Math.max(1, rad[i] * 12), i * 0.6);
      const k = glow(p.y);
      col.push(k, k, k);
    }
  }
  for (let i = 0; i < pts.length - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j,
        b = a + radial + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

interface Card {
  m: THREE.Matrix4;
  c: THREE.Color;
}

/** 나무 한 그루: 줄기와 가지는 묶음(bark)에, 잎 카드는 목록에 더한다 */
function tree(b: Batch, cards: Card[], x: number, z: number, size: number, seed: number) {
  const r = rng(seed);
  const tips: THREE.Vector3[] = [];
  const glow = (y: number) => 0.55 + 1.5 * Math.exp(-y / (2.2 * size));
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const pts = [from.clone()];
    const rads = [rad];
    const d = dir.clone();
    let p = from.clone();
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      d.add(new THREE.Vector3((r() - 0.5) * 0.35, 0.08 + (r() - 0.5) * 0.15, (r() - 0.5) * 0.35)).normalize();
      p = p.clone().add(d.clone().multiplyScalar(len / steps));
      pts.push(p);
      rads.push(rad * (1 - (i / steps) * 0.55));
    }
    b.put('bark', tube(pts, rads, depth > 1 ? 8 : 5, glow), new THREE.Matrix4().setPosition(x, 0, z));
    if (depth === 0) {
      tips.push(p);
      return;
    }
    const n = depth === 3 ? 4 + Math.floor(r() * 2) : 2 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 1.2;
      const spread = depth === 3 ? 0.75 : 0.6;
      const nd = d.clone().multiplyScalar(0.6).add(new THREE.Vector3(Math.cos(a) * spread, 0.35 + r() * 0.3, Math.sin(a) * spread)).normalize();
      grow(p, nd, len * (0.62 + r() * 0.15), rad * 0.45, depth - 1);
    }
    if (depth <= 1) tips.push(p.clone());
  };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 2.6 * size, 0.3 * size, 3);
  // 우듬지 범위
  let minY = Infinity,
    maxY = -Infinity,
    maxR = 0;
  for (const t of tips) {
    minY = Math.min(minY, t.y);
    maxY = Math.max(maxY, t.y);
    maxR = Math.max(maxR, Math.hypot(t.x, t.z));
  }
  const dark = new THREE.Color('#0c160f'),
    lit = new THREE.Color('#f6bb58'),
    mid = new THREE.Color('#6a5f27');
  for (const t of tips) {
    const count = 22 + Math.floor(r() * 10);
    for (let i = 0; i < count; i++) {
      const p = t.clone().add(new THREE.Vector3((r() - 0.5) * 1.9 * size, (r() - 0.35) * 1.2 * size, (r() - 0.5) * 1.9 * size));
      const s = (0.55 + r() * 0.45) * size * 0.95;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x + p.x, p.y, z + p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI)),
        new THREE.Vector3(s, s, s),
      );
      // 아래에서 올려 비춘 빛: 낮고 줄기에 가까운 잎일수록 밝고 노랗다
      const h = (p.y - minY + 1) / (maxY - minY + 2.5);
      const rad = Math.hypot(p.x, p.z) / (maxR + 1.5);
      const L = Math.max(0, 1.35 * Math.pow(1 - h, 1.5) * (0.5 + 0.5 * (1 - rad)) + (r() - 0.5) * 0.12);
      const c = L < 0.5 ? dark.clone().lerp(mid, L * 2) : mid.clone().lerp(lit, Math.min(1, (L - 0.5) * 1.6));
      if (L > 0.95) c.multiplyScalar(1 + (L - 0.95) * 0.8);
      cards.push({ m, c });
    }
  }
}

function cardMesh(tex: THREE.Texture, cards: Card[], uTime: { value: number }, uDay: { value: number }, tint: string, amp: number, size = 1) {
  const g = new THREE.PlaneGeometry(size, size);
  const mat = sway(new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: true }), { uTime, uDay, leafTint: { value: new THREE.Color(tint) } }, amp);
  const mesh = new THREE.InstancedMesh(g, mat, cards.length);
  cards.forEach((c, i) => {
    mesh.setMatrixAt(i, c.m);
    mesh.setColorAt(i, c.c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildNature(b: Batch, scene: THREE.Scene, lights: Light[], uTime: { value: number }, uDay: { value: number }, dense: number) {
  // 나무
  const leaves: Card[] = [];
  for (const t of TREES) tree(b, leaves, t.x, t.z, t.size, t.seed);
  scene.add(cardMesh(leafCard(5, 256, 'tree'), leaves, uTime, uDay, '#94b954', 0.06));
  // 화단: 떨기나무, 수국, 억새
  const r = rng(77);
  const shrubs: Card[] = [],
    flowers: Card[] = [],
    grass: Card[] = [];
  const dark = new THREE.Color('#0b140e'),
    green = new THREE.Color('#2f4a24'),
    warm = new THREE.Color('#b8b064');
  for (const bed of BEDS) {
    const area = (bed.x1 - bed.x0) * (bed.z1 - bed.z0);
    const top = bed.z1 - bed.z0 < 1.2 ? 0.35 : 0.55;
    const n = Math.round(area * 1.1 * dense);
    for (let i = 0; i < n; i++) {
      const x = bed.x0 + 0.3 + r() * (bed.x1 - bed.x0 - 0.6),
        z = bed.z0 + 0.3 + r() * (bed.z1 - bed.z0 - 0.6);
      const L = Math.min(1.4, 0.08 + lightAt(lights, x, 0.8, z));
      const kind = r();
      if (kind < 0.55) {
        for (let k = 0; k < 6; k++) {
          const s = 0.4 + r() * 0.3;
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(x + (r() - 0.5) * 0.5, top + 0.18 + r() * 0.3, z + (r() - 0.5) * 0.5),
            new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.2, r() * Math.PI * 2, (r() - 0.5) * 0.8)),
            new THREE.Vector3(s, s, s),
          );
          const c = L < 0.6 ? dark.clone().lerp(green, L / 0.6) : green.clone().lerp(warm, Math.min(1, (L - 0.6) * 1.4));
          shrubs.push({ m, c });
        }
        if (r() < 0.35) {
          const s = 0.42 + r() * 0.2;
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(x + (r() - 0.5) * 0.3, top + 0.55 + r() * 0.2, z + (r() - 0.5) * 0.3),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4 + (r() - 0.5) * 0.3, r() * Math.PI * 2, 0)),
            new THREE.Vector3(s, s, s),
          );
          flowers.push({ m, c: new THREE.Color(0.25 + L * 0.85, 0.25 + L * 0.85, 0.24 + L * 0.8) });
        }
      } else {
        for (let k = 0; k < 2; k++) {
          const s = 0.7 + r() * 0.5;
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(x, top + s * 0.45, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (k * Math.PI) / 2 + r(), 0)),
            new THREE.Vector3(s, s, s),
          );
          grass.push({ m, c: new THREE.Color('#5a5a3a').lerp(new THREE.Color('#e8d79a'), Math.min(1, L * 0.9)) });
        }
      }
    }
  }
  if (shrubs.length) scene.add(cardMesh(leafCard(9, 256, 'shrub'), shrubs, uTime, uDay, '#76a551', 0.03));
  if (flowers.length) scene.add(cardMesh(flowerCard(13), flowers, uTime, uDay, '#fff0ff', 0.02));
  if (grass.length) scene.add(cardMesh(grassCard(17), grass, uTime, uDay, '#dade97', 0.08));
  // 큰 나무와 둘째 나무를 아래에서 비추는 실제 빛(줄기·가지에 닿는다)
  for (const t of TREES.slice(0, 2)) {
    const s = new THREE.SpotLight('#ffd08a', 80 * t.size, 12 * t.size, 0.7, 0.8, 1.6);
    s.position.set(t.x + 0.9, 0.3, t.z + 0.9);
    s.target.position.set(t.x, 5 * t.size, t.z);
    scene.add(s, s.target);
  }
}

// ── 언덕: 땅, 숲의 우듬지, 먼 능선 ───────────────────────────
/** 거리 밖은 비탈로 오른다. 언덕 길 둘레는 길 높이를 따른다 */
const n2 = fbm(301, 4, 4);
export function terrainY(x: number, z: number) {
  const dx = Math.max(0, -34 - x, x - 34),
    dz = Math.max(0, -48 - z, z - 46);
  const out = Math.hypot(dx, dz);
  let h = out * 0.24 + (n2((x + 400) / 800, (z + 400) / 800) - 0.5) * (2 + out * 0.08);
  if (z < -22) {
    const px = -15.6 - (-24 - z) * 0.1;
    const d = Math.abs(x - px);
    h = Math.min(h, hillY(z) - 0.06 + Math.max(0, d - 3) * 0.3);
  }
  return out < 0.01 && z > -22 ? -0.06 : Math.max(-0.06, h);
}
/** 먼 능선 세 겹: 반지름, 높이, 둘레에 반복하는 수, 씨앗 */
const RINGS: [number, number, number, number][] = [
  [230, 58, 4, 401],
  [320, 84, 5, 402],
  [430, 110, 6, 403],
];
/** 능선의 숲 그림. 글꼴이 필요 없어 world.ts가 글꼴을 기다리는 동안 미리 그린다 */
export const ridgeTextures = () => RINGS.map(([, , , seed]) => forestRidge(seed, 2048, 512, 0.22, 0.2));
export function buildHills(scene: THREE.Scene, dense: number, ridges: THREE.Texture[]) {
  const segments = dense < 1 ? 72 : 134;
  const g = new THREE.PlaneGeometry(520, 520, segments, segments);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrainY(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#131d28' }));
  ground.position.y = -0.005;
  ground.name = 'terrain';
  ground.renderOrder = 2;
  scene.add(ground);
  // 숲: 낮은 다면체 우듬지
  const r = rng(303);
  const crowns: THREE.Matrix4[] = [],
    tones: THREE.Color[] = [];
  const want = Math.round(1400 * dense);
  for (let tries = 0; crowns.length < want && tries < want * 6; tries++) {
    const a = r() * Math.PI * 2,
      d = 42 + Math.pow(r(), 0.7) * 170;
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d - 10;
    const inside = x > -38 && x < 38 && z > -52 && z < 50;
    if (inside) continue;
    if (z < -22 && Math.abs(x - (-15.6 - (-24 - z) * 0.1)) < 5) continue;
    const s = 2.2 + r() * 2.6;
    crowns.push(new THREE.Matrix4().compose(new THREE.Vector3(x, terrainY(x, z) + s * 0.55, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0)), new THREE.Vector3(s, s * (0.9 + r() * 0.5), s)));
    tones.push(new THREE.Color().setHSL(0.5 + r() * 0.07, 0.36, 0.006 + r() * 0.007));
  }
  const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, dense < 1 ? 0 : 1), new THREE.MeshBasicMaterial(), crowns.length);
  crowns.forEach((m, i) => {
    cm.setMatrixAt(i, m);
    cm.setColorAt(i, tones[i]);
  });
  cm.instanceMatrix.needsUpdate = true;
  cm.name = 'crowns';
  cm.renderOrder = 2;
  scene.add(cm);
  // 먼 능선 세 겹
  for (const [k, [R, H, rep]] of RINGS.entries()) {
    const t = ridges[k];
    t.repeat.set(rep, 1);
    const cg = new THREE.CylinderGeometry(R, R, H, 96, 1, true);
    const cp = cg.attributes.position as THREE.BufferAttribute;
    // 북쪽(-z)을 더 높게
    for (let i = 0; i < cp.count; i++) {
      if (cp.getY(i) > 0) {
        const north = Math.max(0, -cp.getZ(i) / R);
        cp.setY(i, cp.getY(i) * (0.75 + north * 0.55));
      }
    }
    const m = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.4, side: THREE.BackSide, color: '#8899aa', fog: true }));
    m.position.y = H / 2 - 6;
    scene.add(m);
  }
}

// ── 하늘 ─────────────────────────────────────────────────────
export function buildSky(scene: THREE.Scene, noise: THREE.Texture, uDay: { value: number }) {
  buildSkyline(scene);
  const g = new THREE.SphereGeometry(900, 48, 24);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { tNoise: { value: noise }, uDay, uDirect: { value: 0 }, uDawn: { value: 0 }, uDusk: { value: 0 }, uSun: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vDir;
      void main(){
        vDir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }`,
    fragmentShader: `varying vec3 vDir;
      uniform sampler2D tNoise;
      uniform float uDay, uDirect, uDawn, uDusk;
      uniform vec3 uSun;
      void main(){
        vec3 dir = normalize(vDir);
        float h = max(0.0, dir.y);
        // 보랏빛 잔광은 도시 바로 뒤에만, 머리 위는 깊은 군청색으로 남긴다.
        vec3 c = mix(vec3(0.022, 0.042, 0.134), vec3(0.003, 0.006, 0.026), smoothstep(0.12, 0.61, h));
        float glow = 1.0 - smoothstep(0.12, 0.39, h);
        c += vec3(0.035, 0.018, 0.023) * glow * (0.65 - 0.35 * dir.z);
        // 가느다란 구름 두 겹. 같은 주기 잡음을 물웅덩이와 공유한다.
        vec2 plane = dir.xz / max(h + 0.04, 0.1);
        float a = texture2D(tNoise, plane * vec2(0.46, 0.40)).r;
        float b = texture2D(tNoise, plane * vec2(0.83, 1.88) + a * 0.10).r;
        float cloud = smoothstep(0.44, 0.72, 0.62 * a + 0.38 * b) * (1.0 - smoothstep(0.34, 0.74, h));
        c = mix(c, c * 0.42 + vec3(0.013, 0.012, 0.050) + glow * vec3(0.021, 0.015, 0.022), cloud);
        // 얇은 구름 뒤 달과 그 둘레의 번짐
        vec3 moon = normalize(vec3(-0.145, 0.455, -1.0));
        float d = length(dir - moon);
        float halo = 0.064 / (1.0 + 69.0 * d * d) + 0.46 / (1.0 + 1500.0 * d * d);
        float disk = 1.0 - smoothstep(0.020, 0.022, d);
        c += (vec3(0.67, 0.85, 1.0) * halo + vec3(1.5, 1.51, 1.46) * disk) * (1.0 - cloud * 0.47);
        // 같은 구름의 윗면에는 흰 빛, 낮은 해 쪽에는 따뜻한 옆빛이 돈다.
        float sd = length(dir - uSun);
        float altitude = smoothstep(0.05, 0.85, h);
        vec3 noon = mix(vec3(0.64,0.95,1.32), vec3(0.064,0.275,0.74), altitude);
        noon = mix(noon, vec3(1.28,1.28,1.23), 0.59 * cloud);
        vec3 rose = mix(vec3(1.18,0.54,0.26), vec3(0.055,0.14,0.39), smoothstep(0.10,0.69,h));
        rose += vec3(1.05,0.29,0.09) * (0.42 + cloud) / (1.0 + 4.0 * sd * sd);
        c = mix(c, noon, uDay);
        c = mix(c, rose * vec3(0.88,1.03,1.15), uDawn);
        c = mix(c, rose * vec3(1.1,0.75,0.8), uDusk);
        c += vec3(1.7,1.28,0.8) * uDirect * (0.15 / (0.05 + 11.0 * sd * sd)
          + 5.0 * (1.0 - smoothstep(0.026,0.030,sd))) * (1.0 - 0.6 * cloud);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(g, m);
  sky.renderOrder = 5; // 건물 뒤에 가린 하늘은 픽셀 셰이더를 거치지 않게 한다.
  scene.add(sky);
  const r = rng(707);
  const N = 700;
  const pos = new Float32Array(N * 3),
    size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2,
      y = 0.12 + Math.pow(r(), 0.8) * 0.88;
    const rr = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * rr * 850, y * 850, Math.sin(a) * rr * 850], i * 3);
    size[i] = 0.6 + Math.pow(r(), 6) * 2.4;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const sm = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPix: { value: 1 }, uDay },
    vertexShader: `attribute float size; uniform float uPix, uDay; varying float vA; void main(){ vA = (1.0 - smoothstep(0.0, 0.5, uDay)) * min(1.0, size * 0.5); gl_PointSize = size * uPix; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vA * smoothstep(0.5, 0.0, d), 1.0); }`,
  });
  const stars = new THREE.Points(sg, sm);
  stars.renderOrder = -9;
  scene.add(stars);
  return { sky: m, stars: sm };
}

// ── 불빛 둘레를 떠도는 작은 빛(반딧불·먼지) ───────────────────
export function buildMotes(scene: THREE.Scene, uTime: { value: number }) {
  const r = rng(808);
  const spots = [...TREES.slice(0, 3).map((t) => ({ x: t.x, z: t.z, y: 2.5, s: 4 })), { x: 0, z: -11, y: 1.5, s: 3 }, { x: 0, z: -22, y: 2, s: 6 }];
  const N = 120;
  const pos = new Float32Array(N * 3),
    seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const s = spots[i % spots.length];
    pos.set([s.x + (r() - 0.5) * s.s, s.y + (r() - 0.5) * 2.4, s.z + (r() - 0.5) * s.s], i * 3);
    seed[i] = r() * 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime, uPix: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uTime; uniform float uPix; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uTime*0.3+seed)*0.6, sin(uTime*0.23+seed*1.7)*0.4, cos(uTime*0.27+seed*0.7)*0.6);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        vA = 0.35 + 0.65 * pow(0.5 + 0.5*sin(uTime*1.1 + seed*3.0), 3.0);
        gl_PointSize = uPix * 7.0 / max(0.5, -mv.z) * 6.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); gl_FragColor = vec4(vec3(1.0,0.78,0.45) * vA * smoothstep(0.5,0.0,d) * 1.6, 1.0); }`,
  });
  const pts = new THREE.Points(g, m);
  scene.add(pts);
  return m;
}

// 작은 전구는 블룸의 축소 샘플 사이에서 밝기가 튀기 쉽다. 같은 등 위치에 원형 후광을 한 번에 그린다.
export function buildHalos(scene: THREE.Scene, lights: StreetLight[], uLamps: { value: number }) {
  const positions: number[] = [], colors: number[] = [], sizes: number[] = [];
  for (const { position, color, halo } of lights) {
    if (halo <= 0) continue;
    positions.push(position.x, position.y, position.z);
    colors.push(color.r, color.g, color.b);
    sizes.push(halo);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uHeight: { value: 1 }, uLamps },
    vertexShader: `attribute float size;
      attribute vec3 tint;
      uniform float uHeight, uLamps;
      varying vec3 light;
      void main(){
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        float z = max(-p.z, 0.1);
        p.xyz -= normalize(p.xyz) * 0.10;
        light = tint * uLamps * smoothstep(0.25, 1.0, z) * (1.0 - smoothstep(23.0, 54.0, z));
        gl_PointSize = clamp(size * uHeight * 0.5 * projectionMatrix[1][1] / z, 6.0, 240.0);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec3 light;
      void main(){
        vec2 d = gl_PointCoord * 2.0 - 1.0;
        float r = dot(d,d);
        float k = max(1.0 - r, 0.0);
        gl_FragColor = vec4(light * 0.82 * k * k / (1.0 + 42.0 * r), 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, mat);
  points.name = 'lantern-glow';
  points.layers.set(1);
  scene.add(points);
  return mat;
}
