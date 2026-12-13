// 3D 코믹 가변 굵기 잉크선(단일 병합 드로 호출), 표정 눈, 의상 잉크선, 건반 접촉 그림자, 빠른 손 동작선(#147)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLACK_TOP_FRONT, BLACK_TOP_WIDTH, KEY_ANGLE, WHITE_TOP_WIDTH, WL, isBlack, keySurface, keyX } from './piano';
import type { ComicUniforms } from './comic-shader';
import type { Look } from './pianist';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const ss = THREE.MathUtils.smoothstep;

/**
 * 곡선을 따라 굵기가 변하고 양끝이 가늘어지는(taper) 3D 잉크선 지오메트리.
 */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs = 12,
  maxRadius = 0.0018,
  radialSegs = 5,
  radiusFn: (u: number) => number = (u) => Math.pow(Math.sin(clamp(u, 0, 1) * Math.PI), 0.65),
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const p = V();
  const n = V();
  const b = V();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, p);
    const r = Math.max(0, maxRadius * radiusFn(u));
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    for (let j = 0; j < radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(
        p.x + r * (ca * n.x + sa * b.x),
        p.y + r * (ca * n.y + sa * b.y),
        p.z + r * (ca * n.z + sa * b.z),
      );
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const jn = (j + 1) % radialSegs;
      const a = i * radialSegs + j;
      const b0 = i * radialSegs + jn;
      const c = (i + 1) * radialSegs + j;
      const d = (i + 1) * radialSegs + jn;
      // Frenet 프레임(T×N=B)에서 바깥쪽 법선(+N)을 향하도록 감기 순서를 맞춘다
      idx.push(a, b0, c, b0, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 곡선을 따라 굵기가 변하고 양끝이 가늘어지는 스킨드 3D 잉크선 지오메트리.
 */
export function skinnedTaperedTube(
  samples: { p: THREE.Vector3; w: [number, number, number] }[],
  maxRadius = 0.0016,
  radialSegs = 5,
  radiusFn: (u: number) => number = (u) => Math.pow(Math.sin(clamp(u, 0, 1) * Math.PI), 0.65),
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(samples.map((s) => s.p));
  const tubularSegs = Math.max(4, (samples.length - 1) * 3);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const pos: number[] = [];
  const uv: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const idx: number[] = [];
  const p = V();
  const n = V();
  const b = V();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, p);
    const fIdx = u * (samples.length - 1);
    const k0 = Math.min(samples.length - 1, Math.floor(fIdx));
    const k1 = Math.min(samples.length - 1, k0 + 1);
    const frac = fIdx - k0;
    const w0 = samples[k0].w;
    const w1 = samples[k1].w;
    const boneA = frac < 0.5 ? w0[0] : w1[0];
    const boneB = frac < 0.5 ? w0[1] : w1[1];
    const blend = w0[0] === w1[0] && w0[1] === w1[1] ? w0[2] + (w1[2] - w0[2]) * frac : frac < 0.5 ? w0[2] : w1[2];

    const r = Math.max(0, maxRadius * radiusFn(u));
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    for (let j = 0; j < radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(
        p.x + r * (ca * n.x + sa * b.x),
        p.y + r * (ca * n.y + sa * b.y),
        p.z + r * (ca * n.z + sa * b.z),
      );
      uv.push(j / radialSegs, u);
      si.push(boneA, boneB, 0, 0);
      sw.push(1 - blend, blend, 0, 0);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const jn = (j + 1) % radialSegs;
      const a = i * radialSegs + j;
      const b0 = i * radialSegs + jn;
      const c = (i + 1) * radialSegs + j;
      const d = (i + 1) * radialSegs + jn;
      // Frenet 프레임(T×N=B)에서 바깥쪽 법선(+N)을 향하도록 감기 순서를 맞춘다
      idx.push(a, b0, c, b0, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 잉크선 전용 무광 단색 재질 */
export function makeInkMaterial(color: THREE.ColorRepresentation = '#0c0812'): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color });
}

// 턱 너비와 턱끝 높이는 두상에, 나머지 치수는 그 두상 위에 붙이는 이목구비에 쓴다.
// 같은 연주자의 두 공연(편지·기억)은 얼굴을 공유하고, 가르마와 표정 강도만 다르다.
export function faceTraits(look: Look, title: string) {
  const base = {
    jaw: 0, chin: 0, nose: 1, cheek: 1, arch: 0, brow: 1, eye: 1, tilt: 0,
    mouth: 0.27, corners: 0.01, iris: '#75422f', warmth: 0.65, part: 0,
  };
  switch (look.hairStyle) {
    case 'bun':
      return { ...base, jaw: -0.045, chin: -0.003, nose: 0.82, cheek: 0.8, arch: 0.035,
        brow: 0.78, tilt: 0.018, mouth: 0.253, corners: 0.027, iris: '#856134', warmth: 1, part: 0.12 };
    case 'bob':
      return { ...base, jaw: -0.012, chin: 0.005, nose: 0.93, cheek: 1.16, arch: 0.017,
        brow: 0.88, eye: 0.96, tilt: 0.032, mouth: 0.241, iris: '#422a20', warmth: 0.5, part: -0.32 };
    case 'short':
      return { ...base, jaw: 0.04, chin: 0.007, nose: 0.77, cheek: 0.93, arch: 0.028,
        brow: 0.86, eye: 1.09, tilt: -0.009, mouth: 0.281, corners: 0.032, iris: '#626646', warmth: 1.15, part: 0.36 };
    case 'afro':
      return { ...base, jaw: 0.075, chin: -0.001, nose: 0.9, cheek: 1.2, arch: -0.009,
        brow: 1.16, eye: 0.97, tilt: 0.01, mouth: 0.294, iris: '#562e18', warmth: 0.68, part: -0.23 };
    case 'wavy':
      if (title === '저녁 종소리')
        return { ...base, jaw: 0.057, chin: -0.005, nose: 1.13, cheek: 0.91, arch: 0.014,
          brow: 1.18, eye: 0.84, tilt: -0.022, mouth: 0.265, corners: -0.006, iris: '#534738', warmth: 0.56, part: -0.43 };
      return { ...base, jaw: -0.02, chin: -0.004, nose: 1.03,
        warmth: title === '기억의 거리' ? 0.38 : 0.91, part: title === '기억의 거리' ? 0.14 : -0.2 };
  }
}

type Traits = ReturnType<typeof faceTraits>;

/**
 * pianist.ts buildHead()의 조각된 머리 표면 수식을 공유한다.
 * stylized=true(코믹 모드)일 때는 뉴 유니버스 스타일의 또렷한 턱선·광대·눈썹뼈·콧대 평면으로 조각해
 * 얼굴 잉크선과 메시가 sub-mm 단위로 정확히 밀착되게 한다.
 */
export function skullSurfacePoint(dx: number, dy: number, dz: number, lift = 0.0015, stylized = false, traits?: Traits): THREE.Vector3 {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len,
    uy = dy / len,
    uz = dz / len;
  const G = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
  const front = ss(-uz, 0.1, 0.85);
  const low = ss(-uy, 0.0, 1.0);
  // 코믹(뉴 유니버스): 턱선을 날렵하게 모으되 귀 아래 각진 턱 코너와 또렷한 광대 평면을 준다
  const jawCorner = stylized ? 0.05 * G(Math.abs(ux) - 0.62, uy + 0.42, 0.16, 0.16) * ss(-uz, -0.2, 0.5) : 0;
  const x = ux * 0.077 * (1 - (stylized ? 0.33 : 0.28) * low * low * (0.6 + 0.4 * front) + jawCorner + (traits?.jaw ?? 0) * ss(low, 0.18, 0.77));
  const y = uy * (uy > 0 ? 0.103 : 0.12) + (traits?.chin ?? 0) * ss(low, 0.5, 1);
  let z = uz * 0.094;
  if (uz < 0) z *= 1 - (stylized ? 0.08 : 0.06) * front;
  // 코믹(뉴 유니버스): 뒤통수 아랫부분(후두골→목덜미)을 매끄럽게 안으로 다듬어 뒤통수가 둥글게 불거지지 않게 한다
  if (stylized && uz > 0 && uy < -0.15) {
    const napeTuck = ss(uz, 0.05, 0.85) * ss(-uy, 0.15, 0.85);
    z *= 1 - 0.34 * napeTuck;
  }
  let out = 0;
  out += (stylized ? 0.0075 : 0.006) * G(ux, uy - 0.3, 0.44, 0.062) * front; // 눈썹뼈 선반
  out -= (stylized ? 0.0082 : 0.007) * (G(ux - 0.36, uy - 0.12, 0.145, 0.085) + G(ux + 0.36, uy - 0.12, 0.145, 0.085)) * front; // 눈두덩
  out += (traits?.cheek ?? 1) * (stylized ? 0.0068 : 0.005) * (G(ux - 0.54, uy + 0.06, 0.135, 0.105) + G(ux + 0.54, uy + 0.06, 0.135, 0.105)) * front; // 광대
  const ridge = (1 - ss(uy, 0.03, 0.24)) * ss(uy, -0.34, -0.2);
  out += (traits?.nose ?? 1) * (stylized ? 0.0105 : 0.0095) * G(ux, 0, 0.088, 1) * ridge * front; // 직선 콧대
  out += (traits?.nose ?? 1) * (stylized ? 0.011 : 0.010) * G(ux, uy + 0.24, 0.092, 0.064) * front; // 각진 코끝
  out += 0.004 * (G(ux - 0.11, uy + 0.29, 0.06, 0.05) + G(ux + 0.11, uy + 0.29, 0.06, 0.05)) * front; // 콧방울
  out -= (stylized ? 0.0042 : 0.003) * G(ux, uy + 0.37, 0.085, 0.038) * front; // 코밑·인중
  // 입둘레·턱끝을 함께 받쳐 옆모습에서 입이 턱보다 안으로 무너지지 않게 한다.
  out += 0.005 * G(ux, uy + 0.54, 0.28, 0.18) * front;
  out += (stylized ? 0.0046 : 0.004) * G(ux, uy + 0.45, 0.22, 0.041) * front; // 윗입술
  out -= 0.0012 * G(ux, uy + 0.5, 0.25, 0.014) * front; // 입술 사이
  out += (stylized ? 0.0042 : 0.0035) * G(ux, uy + 0.55, 0.18, 0.04) * front; // 아랫입술
  out += (stylized ? 0.0085 : 0.006) * G(ux, uy + 0.82, 0.21, 0.092) * front; // 날렵한 턱끝
  z -= out;
  return V(x + ux * lift, y + uy * lift, z + uz * lift);
}

/** 굵기와 높이가 각지게 깎인 그래픽 리본 쐐기(뉴 유니버스풍 눈썹·눈꺼풀·코밑 그림자 획, 바깥쪽 법선) */
function graphicRibbon(
  pts: THREE.Vector3[],
  widthFn: (u: number) => number,
  depth = 0.0022,
  segs = 10,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const pos: number[] = [];
  const idx: number[] = [];
  const p = V(),
    t = V(),
    outN = V(),
    binorm = V();
  // 각 샘플에서 직사각형(4꼭짓점) 단면: 앞위(0), 앞아래(1), 뒤아래(2), 뒤위(3)
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t).normalize();
    // 머리 중심에서 바깥(+radial) 방향을 단면의 앞쪽으로 삼는다
    outN.copy(p).normalize();
    binorm.crossVectors(t, outN);
    if (binorm.lengthSq() < 1e-8) binorm.set(0, 1, 0);
    else binorm.normalize();
    const w = Math.max(0.0001, widthFn(u));
    const d = depth * (0.35 + 0.65 * Math.sin(u * Math.PI));
    const rings = [
      p.clone().addScaledVector(binorm, w).addScaledVector(outN, d),
      p.clone().addScaledVector(binorm, -w).addScaledVector(outN, d),
      p.clone().addScaledVector(binorm, -w).addScaledVector(outN, -d * 0.5),
      p.clone().addScaledVector(binorm, w).addScaledVector(outN, -d * 0.5),
    ];
    for (const q of rings) pos.push(q.x, q.y, q.z);
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      const a = i * 4 + j,
        b = i * 4 + jn,
        c = (i + 1) * 4 + j,
        d0 = (i + 1) * 4 + jn;
      idx.push(a, c, b, b, c, d0);
    }
  }
  // 시작(i=0)·끝(i=segs) 단면 캡(바깥 방향 감기)
  idx.push(0, 1, 2, 0, 2, 3);
  const last = segs * 4;
  idx.push(last, last + 2, last + 1, last, last + 3, last + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mergeNonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    return g.index ? g.toNonIndexed() : g;
  });
  const merged = mergeGeometries(normalized)!;
  parts.forEach((g) => g.dispose());
  normalized.forEach((g) => g.dispose());
  return merged;
}

// 눈·입술·눈썹의 좌표를 두상과 공유한다. 눈의 바깥쪽으로 갈수록 안쪽으로 휘어
// 측면에서도 흰자와 속눈썹이 두상 밖에 떠 있지 않는다.
export function buildFaceDetails(
  head: THREE.Group,
  look: Look,
  traits: Traits,
  comicInk: THREE.Material | undefined,
  disposables: (THREE.BufferGeometry | THREE.Material)[],
) {
  const comic = !!comicInk;
  const ink = comicInk ?? makeInkMaterial(new THREE.Color(look.hair).multiplyScalar(0.38));
  if (!comicInk) disposables.push(ink);
  const at = (u: number, v: number, lift = 0.001) =>
    skullSurfacePoint(u, v, -Math.sqrt(1 - u * u - v * v), lift, comic, traits);
  const strokes: THREE.BufferGeometry[] = [];
  const line = (pts: THREE.Vector3[], radius: number) =>
    strokes.push(taperedTube(new THREE.CatmullRomCurve3(pts), 12, radius, 5));

  // 양쪽 눈을 한 메시로 만든다. 아래 눈꺼풀과 눈꼬리는 고정하고 윗눈꺼풀만
  // 내려오도록 두 자세를 굽힌 안와 위에서 만든다. 감았을 때도 속눈썹 두께는 유지한다.
  const open: number[] = [], closed: number[] = [], colors: number[] = [], indices: number[] = [];
  const dark = new THREE.Color(comic ? '#20131d' : '#37201e');
  const white = new THREE.Color(comic ? '#c5ad9a' : '#b19b8a');
  const amber = new THREE.Color(traits.iris);
  const glint = new THREE.Color('#fff6d7');
  const nx = 32, ny = 10;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= nx; i++) {
      const s = i / nx;
      const u = 0.18 + 0.397 * s;
      const arch = Math.sin(Math.PI * s);
      const base = 0.081 + 0.029 * s + traits.tilt * (s - 0.5) - 0.033 * arch;
      const width = traits.eye * Math.pow(arch, 0.83) * (comic ? 0.065 : 0.060);
      const edge = Math.pow(arch, 0.42);
      for (let j = -1; j <= ny + 1; j++) {
        const v = clamp(j / ny, 0, 1);
        const lash = (j === -1 ? -0.010 : j === ny + 1 ? 0.024 : 0) * edge;
        const depth = 0.001 + 0.0036 * arch;
        const a = at(side * u, base + width * v + lash, depth);
        const b = at(side * u, base + lash, depth);
        open.push(a.x, a.y, a.z);
        closed.push(b.x, b.y, b.z);
        // 홍채 중심은 건반 쪽으로 약간 내려 두고 양쪽 각막의 반사광은 같은 방향에 둔다.
        const x = (u - 0.355) * 77, y = (base + width * v - 0.082) * 103;
        const r = Math.hypot(x, y);
        const col = white.clone().multiplyScalar(1 - 0.5 * v * v);
        if (r < 5.8) col.copy(dark).lerp(amber, ss(r, 2.2, 4.5) * (1 - ss(r, 4.5, 5.8)));
        col.lerp(glint, 1 - ss(Math.hypot(side * x + 1.65, y - 1.7), 0.65, 1.6));
        if (j <= 0 || j >= ny) col.copy(dark);
        colors.push(col.r, col.g, col.b);
        if (i && j > -1) {
          const k = colors.length / 3 - 1, prev = k - (ny + 3);
          indices.push(prev - 1, prev, k, prev - 1, k, k - 1);
        }
      }
    }
    line([at(side * 0.048, -0.303), at(side * 0.09, -0.299), at(side * 0.134, -0.308)], 0.0009);
    if (look.hairStyle !== 'bob') {
      line([V(side * 0.083, 0.013, 0.002), V(side * 0.085, 0.002, 0.013), V(side * 0.082, -0.014, 0.008)], 0.00092);
    }
  }
  const eyeGeo = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(open, 3).setUsage(THREE.DynamicDrawUsage);
  eyeGeo.setAttribute('position', positions);
  eyeGeo.computeBoundingSphere();
  eyeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  eyeGeo.setIndex(indices);
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const eyes = new THREE.Mesh(eyeGeo, eyeMat);
  eyes.name = 'pianist-eyes';
  const faceInk = mergeNonIndexed(strokes);
  const detail = new THREE.Mesh(faceInk, ink);
  eyes.userData.noShadow = detail.userData.noShadow = true;
  head.add(eyes, detail);
  disposables.push(eyeGeo, eyeMat, faceInk);
  // 눈썹·입술은 중립, 집중, 이완, 들숨의 네 자세를 처음에만 조각한다.
  // 표정마다 같은 정점 순서를 유지해 입꼬리, 입술 틈, 미간이 연속으로 이어진다.
  const pose = (effort: number, release: number, breath: number) => {
    const xyz: number[] = [], color: number[] = [], faces: number[] = [];
    const browInk = (ink as THREE.MeshBasicMaterial).color;
    const lip = new THREE.Color(look.lip);
    const shade = [0.88, 0.68, 0.26, 0.16, 1.08, 1.21, 0.94].map(k => lip.clone().multiplyScalar(k));
    for (const side of [-1, 1]) {
      // 힘줄 때 미간을 좁히고 들숨에 안쪽부터 든다. 왼쪽과 오른쪽의 높이를 조금 달리한다.
      const lift = 0.039 * breath + 0.031 * release - 0.046 * effort;
      const crest = 0.242 + traits.arch + 0.008 * side + lift * 0.45;
      const brow = graphicRibbon(
        [at(side * (0.128 - 0.028 * effort), 0.215 + lift, 0.0016),
         at(side * 0.32, crest - 0.011 + lift * 0.35, 0.0016),
         at(side * 0.49, crest, 0.0016), at(side * 0.65, 0.20 + traits.tilt, 0.0016)],
        s => traits.brow * (comic ? 0.0041 : 0.0032) * Math.pow(Math.sin(Math.PI * s), 0.46) * (1.25 - 0.76 * s),
        0.0011,
      );
      const offset = xyz.length / 3;
      const pos = brow.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        xyz.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        color.push(browInk.r, browInk.g, browInk.b);
      }
      for (const idx of brow.index!.array) faces.push(offset + idx);
      brow.dispose();
    }
    const lipStart = xyz.length / 3;
    for (let i = 0; i <= 28; i++) {
      const x = i / 14 - 1, full = 1 - x * x;
      const u = x * traits.mouth * (1 + 0.065 * release - 0.04 * effort);
      const corner = traits.corners + 0.055 * traits.warmth * release - 0.024 * effort;
      const seam = -0.497 + corner * x * x - 0.004 * Math.cos(2 * Math.PI * x);
      const gap = 0.008 + 0.014 * breath - 0.0035 * effort;
      const bow = 0.011 * Math.exp(-Math.pow((Math.abs(x) - 0.31) / 0.20, 2));
      const sections = [0.036 + bow, 0.026, gap, -gap, -gap - 0.017, -gap - 0.026, -gap - 0.038];
      for (let j = 0; j < sections.length; j++) {
        const v = seam + sections[j] * full;
        const point = at(u, v, 0.0006 + full * (j === 2 || j === 3 ? 0.0037 : 0.0016));
        xyz.push(point.x, point.y, point.z);
        color.push(shade[j].r, shade[j].g, shade[j].b);
        if (i && j) {
          const k = lipStart + i * sections.length + j, prev = k - sections.length;
          faces.push(prev - 1, prev, k, prev - 1, k, k - 1);
        }
      }
    }
    return { xyz, color, faces };
  };
  const neutral = pose(0, 0, 0);
  const tense = pose(1, 0, 0).xyz, relaxed = pose(0, 1, 0).xyz, inhale = pose(0, 0, 1).xyz;
  const features = new THREE.BufferGeometry();
  const coords = new THREE.Float32BufferAttribute(neutral.xyz, 3).setUsage(THREE.DynamicDrawUsage);
  features.setAttribute('position', coords);
  features.setAttribute('color', new THREE.Float32BufferAttribute(neutral.color, 3));
  features.setIndex(neutral.faces);
  features.computeBoundingSphere();
  const expression = new THREE.Mesh(features, eyeMat);
  expression.name = 'pianist-expression';
  expression.userData.noShadow = true;
  head.add(expression);
  disposables.push(features);

  let lastEffort = 0, lastRelease = 0, lastBreath = 0;
  const updateFeatures = (effort: number, release: number, breath: number) => {
    if (lastEffort === effort && lastRelease === release && lastBreath === breath) return;
    lastEffort = effort;
    lastRelease = release;
    lastBreath = breath;
    for (let i = 0; i < neutral.xyz.length; i++) {
      const n = neutral.xyz[i];
      coords.array[i] = n + (tense[i] - n) * effort + (relaxed[i] - n) * release + (inhale[i] - n) * breath;
    }
    coords.needsUpdate = true;
  };
  // 눈꺼풀이 지나간 행만 위 속눈썹 아래로 접는다. 남은 홍채와 반사광은 움직이지 않는다.
  // 깜박이지 않는 동안에는 버퍼를 다시 올리지 않는다.
  let previous = 0;
  return (blink: number, effort: number, release: number, breath: number) => {
    updateFeatures(effort, release, breath);
    // 고요한 여운에 눈이 부드럽게 좁아지고, 짧은 깜박임은 끝까지 닫힌다.
    blink = Math.max(blink, Math.min(0.53, 0.16 * effort + 0.36 * release));
    if (previous === blink) return;
    previous = blink;
    for (let k = 0; k < positions.count; k++) {
      const row = (k % (ny + 3)) - 1;
      if (row <= 0) continue;
      const v = Math.min(row / ny, 1);
      const amount = Math.max(0, 1 - (1 - blink) / v);
      for (let c = k * 3; c < k * 3 + 3; c++) {
        positions.array[c] = THREE.MathUtils.lerp(open[c], closed[c], amount);
      }
    }
    positions.needsUpdate = true;
  };
}

export interface TorsoRingInfo {
  c: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  rx: number;
  ry: number;
  w: [number, number, number];
}

/**
 * 몸통·치마의 실제 loft 링 표면에 밀착한 스킨드 잉크 주름선(단일 SkinnedMesh로 병합).
 */
export function buildComicBodyInk(
  torsoRings: readonly TorsoRingInfo[],
  skirtFallRings: readonly TorsoRingInfo[] | null,
  look: Look,
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const side = V();
  const upn = V();
  const ringPoint = (r: TorsoRingInfo, theta: number, lift = 0.0032) => {
    side.crossVectors(r.dir, r.up).normalize();
    upn.crossVectors(side, r.dir).normalize();
    return r.c
      .clone()
      .addScaledVector(side, Math.cos(theta) * (r.rx + lift))
      .addScaledVector(upn, Math.sin(theta) * (r.ry + lift));
  };

  if (look.topKind === 'tuxedo' && torsoRings.length >= 10) {
    // 정장 재킷의 등 솔기·어깨-허리 테일러드 절개선(실제 링 표면 밀착)
    for (const theta of [-0.5 * Math.PI, -0.22 * Math.PI, -0.78 * Math.PI]) {
      const pts = [];
      for (let j = 2; j <= 8; j++) pts.push({ p: ringPoint(torsoRings[j], theta, 0.0032), w: torsoRings[j].w });
      out.push(skinnedTaperedTube(pts, 0.0014, 5));
    }
  } else if (look.topKind === 'dress' && torsoRings.length >= 11) {
    const neckRing = torsoRings[9];
    const neckSamples = [];
    for (let i = 0; i <= 10; i++) {
      const th = -0.35 * Math.PI + (i / 10) * 1.7 * Math.PI;
      neckSamples.push({ p: ringPoint(neckRing, th, 0.003), w: neckRing.w });
    }
    out.push(skinnedTaperedTube(neckSamples, 0.0012, 5));
    for (const theta of [-0.32 * Math.PI, -0.5 * Math.PI, -0.68 * Math.PI]) {
      const pts = [];
      for (let j = 4; j <= 7; j++) pts.push({ p: ringPoint(torsoRings[j], theta, 0.0036), w: torsoRings[j].w });
      out.push(skinnedTaperedTube(pts, 0.0013, 5));
    }
  }

  if (look.skirt && skirtFallRings && skirtFallRings.length >= 4) {
    for (const theta of [0.18 * Math.PI, 0.5 * Math.PI, 0.82 * Math.PI]) {
      const fallSamples = skirtFallRings.map((r) => ({ p: ringPoint(r, theta, 0.0045), w: r.w }));
      out.push(skinnedTaperedTube(fallSamples, 0.0015, 5));
    }
  }
  return out;
}

/** 32×32 부드러운 원형 접촉 그림자 알파 텍스처 */
function makeContactShadowTex(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (2 * x) / (size - 1) - 1;
      const dy = (2 * y) / (size - 1) - 1;
      const r2 = dx * dx + dy * dy;
      const a = Math.max(0, Math.exp(-3.6 * r2) - Math.exp(-3.6)) / (1 - Math.exp(-3.6));
      const idx = (y * size + x) * 4;
      data[idx] = 12;
      data[idx + 1] = 8;
      data[idx + 2] = 20;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface FingerContactSample {
  midi: number;
  x: number;
  z: number;
  pressure: number;
}

/** 손끝-건반 접촉 그림자(단일 InstancedMesh 1 드로 호출) */
export class ComicKeyShadows {
  mesh: THREE.InstancedMesh;
  private tex: THREE.DataTexture;
  private mat: THREE.MeshBasicMaterial;
  private geo: THREE.PlaneGeometry;
  private dummy = new THREE.Object3D();

  constructor() {
    this.tex = makeContactShadowTex();
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 10);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  update(contacts: readonly FingerContactSample[], rest: number, plain: boolean, count = contacts.length) {
    const mesh = this.mesh;
    mesh.count = plain || rest >= 0.85 ? 0 : Math.min(count, contacts.length, mesh.instanceMatrix.count);
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) {
      // 손을 들어 올릴 때 한 번만 빈 삼각형을 제출한다. count=0이면 WebGL이
      // 실제 그리기를 건너뛰어 첫 음에서야 그림자 파이프라인을 준비할 수 있다.
      if (!plain && rest > 0 && rest < 0.85 && mesh.instanceMatrix.version === 0) {
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(0, this.dummy.matrix);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = 1;
        mesh.visible = true;
      }
      return;
    }
    this.mat.opacity = 0.78 * (1 - ss(rest, 0.25, 0.85));
    for (let i = 0; i < mesh.count; i++) {
      const c = contacts[i];
      const blk = isBlack(c.midi);
      const kx = keyX(c.midi);
      const half = (blk ? BLACK_TOP_WIDTH : WHITE_TOP_WIDTH) / 2;
      // 최대 회전 때 윗면 앞뒤 끝의 z 이동(흑건반도 0.47 mm 이하)을 남겨 둔다.
      const rear = -WL + 0.0005;
      const front = (blk ? BLACK_TOP_FRONT : 0) - 0.0005;
      // 손가락이 모서리에 놓이면 그림자만 건반 윗면 안으로 좁힌다.
      const x = clamp(c.x, kx - half, kx + half);
      const z = clamp(c.z, rear, front);
      const scale = 0.85 + 0.15 * c.pressure;
      const left = Math.max(kx - half, x - half * scale);
      const right = Math.min(kx + half, x + half * scale);
      const radius = (blk ? 0.014 : 0.017) * scale;
      const back = Math.max(rear, z - radius);
      const near = Math.min(front, z + radius);
      const centerZ = (back + near) / 2;
      const y = keySurface(c.midi, centerZ, c.pressure) + 0.0007;
      this.dummy.position.set((left + right) / 2, y, centerZ);
      this.dummy.rotation.set(c.pressure * KEY_ANGLE, 0, 0);
      this.dummy.scale.set(right - left, 1, near - back);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/**
 * 빠른 구절에서 움직이는 손 바깥·뒤쪽 가장자리에만 뜨는 소량의 동작선(손당 3가닥, 사전 할당).
 */
export class ComicMotionLines {
  group = new THREE.Group();
  private lines: THREE.Mesh[] = [];
  private mats: THREE.MeshBasicMaterial[];
  private geo: THREE.BufferGeometry;
  private dir = V();
  private pos = V();
  private target = V();

  constructor(color: THREE.ColorRepresentation = '#ffaa4a', private uniforms?: ComicUniforms) {
    this.group.name = 'comic-motion-lines';
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.0025, -0.5), V(0, 0, -1)]);
    this.geo = taperedTube(curve, 8, 0.0017, 4, (u) => Math.sin(u * Math.PI));
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.mats = [mat, mat.clone()];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.geo, this.mats[i < 3 ? 0 : 1]);
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.lines.push(m);
    }
  }

  update(
    hands: readonly { wrist: THREE.Vector3; velocity: THREE.Vector3 }[],
    enabled: boolean,
    rest: number,
  ) {
    const u = this.uniforms;
    if (u) u.uMotionL.value = u.uMotionR.value = 0;
    if (!enabled || rest >= 0.1) {
      for (const m of this.lines) m.visible = false;
      return;
    }
    for (let h = 0; h < 2; h++) {
      const { wrist, velocity } = hands[h];
      // 건반 방향(-z)으로 꼬리가 뻗지 않도록 좌우 도약(x)과 건반 진입(-z) 성분만 쓴다
      const dx = velocity.x;
      const dz = Math.min(0, velocity.z);
      const speed = Math.hypot(dx, dz);
      const k = clamp((speed - 0.45) / 0.75, 0, 1);
      if (k <= 0.01) {
        for (let s = 0; s < 3; s++) this.lines[h * 3 + s].visible = false;
        continue;
      }
      // dir.y = 0, dir.z <= 0이므로 튜브 꼬리(-dir)는 항상 +z(연주자 몸 쪽)와 수평(±x)으로만 뻗는다
      this.dir.set(dx / speed, 0, dz / speed);
      // 동작선과 인쇄 어긋남은 한 번 계산한 손별 속도와 방향을 함께 쓴다.
      this.mats[h].opacity = k * 0.62;
      if (u) {
        (h === 0 ? u.uMotionL : u.uMotionR).value = k;
        (h === 0 ? u.uMotionDirL : u.uMotionDirR).value.copy(this.dir);
      }

      const len = 0.036 + k * 0.052;
      for (let s = 0; s < 3; s++) {
        const m = this.lines[h * 3 + s];
        const backZ = 0.032 + s * 0.015;
        const elev = 0.003 + (s === 1 ? 0.005 : 0);
        this.pos.copy(wrist).addScaledVector(this.dir, -0.022);
        // 선 시작점과 꼬리 전체가 건반 앞끝(z=0) 밖(+z)이자 손목·소매 높이(카메라→타건점 시선 아래)에 머물도록 배치
        this.pos.z = Math.max(0.065, wrist.z + backZ, this.pos.z);
        this.pos.y = clamp(wrist.y + elev, 0.755, 0.792);
        this.target.copy(this.pos).addScaledVector(this.dir, 1);
        m.position.copy(this.pos);
        m.lookAt(this.target);
        m.scale.set(1, 1, len * (s === 1 ? 1.12 : 0.85));
        m.visible = true;
      }
    }
  }

  dispose() {
    this.geo.dispose();
    for (const mat of this.mats) mat.dispose();
  }
}
