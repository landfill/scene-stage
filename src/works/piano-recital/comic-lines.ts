// 3D 코믹 가변 굵기 잉크선(단일 병합 드로 호출), 표정 눈, 의상 잉크선, 건반 접촉 그림자, 빠른 손 동작선(#147)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BW, WW, isBlack, keySurface, keyX } from './piano';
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

/**
 * pianist.ts buildHead()의 조각된 머리 표면 수식을 공유한다.
 * stylized=true(코믹 모드)일 때는 뉴 유니버스 스타일의 또렷한 턱선·광대·눈썹뼈·콧대 평면으로 조각해
 * 얼굴 잉크선과 메시가 sub-mm 단위로 정확히 밀착되게 한다.
 */
export function skullSurfacePoint(dx: number, dy: number, dz: number, lift = 0.0015, stylized = false): THREE.Vector3 {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len,
    uy = dy / len,
    uz = dz / len;
  const G = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
  const front = ss(-uz, 0.1, 0.85);
  const low = ss(-uy, 0.0, 1.0);
  // 코믹(뉴 유니버스): 턱선을 날렵하게 모으되 귀 아래 각진 턱 코너와 또렷한 광대 평면을 준다
  const jawCorner = stylized ? 0.05 * G(Math.abs(ux) - 0.62, uy + 0.42, 0.16, 0.16) * ss(-uz, -0.2, 0.5) : 0;
  const x = ux * 0.077 * (1 - (stylized ? 0.33 : 0.28) * low * low * (0.6 + 0.4 * front) + jawCorner);
  const y = uy * (uy > 0 ? 0.103 : stylized ? 0.12 : 0.12);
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
  out += (stylized ? 0.0068 : 0.005) * (G(ux - 0.54, uy + 0.06, 0.135, 0.105) + G(ux + 0.54, uy + 0.06, 0.135, 0.105)) * front; // 광대
  const ridge = ss(uy, 0.22, 0.05) * ss(uy, -0.34, -0.2);
  out += (stylized ? 0.0145 : 0.012) * G(ux, 0, stylized ? 0.062 : 0.07, 1) * ridge * front; // 직선 콧대
  out += (stylized ? 0.0155 : 0.012) * G(ux, uy + 0.24, 0.092, 0.064) * front; // 각진 코끝
  out += 0.004 * (G(ux - 0.11, uy + 0.29, 0.06, 0.05) + G(ux + 0.11, uy + 0.29, 0.06, 0.05)) * front; // 콧방울
  out -= (stylized ? 0.0042 : 0.003) * G(ux, uy + 0.37, 0.085, 0.038) * front; // 코밑·인중
  out += (stylized ? 0.0046 : 0.004) * G(ux, uy + 0.45, 0.22, 0.033) * front; // 윗입술
  out -= (stylized ? 0.0028 : 0.002) * G(ux, uy + 0.5, 0.25, 0.014) * front; // 입술 사이
  out += (stylized ? 0.0042 : 0.0035) * G(ux, uy + 0.55, 0.18, 0.033) * front; // 아랫입술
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

function colorNonIndexed(g: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  const n = out.attributes.position.count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  out.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return out;
}

/**
 * 뉴 유니버스 스타일의 각진 그래픽 눈(날렵한 아몬드 흰자·집중 동공·호박빛 홍채·캐치라이트·굵은 각진 눈꺼풀 쐐기를 눈당 1 메시로 병합) +
 * 모든 정적 얼굴 잉크선(평평하게 깎인 그래픽 눈썹·미간 주름·콧대·코밑 그래픽 그림자·입·아랫입술 그림자·귀 이륜)을 단일 메시 1 드로 호출로 합쳐 붙인다.
 */
export function buildComicFaceInk(
  head: THREE.Group,
  eyes: THREE.Object3D[],
  look: Look,
  inkMat: THREE.Material,
  disposables: (THREE.BufferGeometry | THREE.Material)[],
) {
  const inkColor = (inkMat as THREE.MeshBasicMaterial).color ?? new THREE.Color('#0c0812');
  const eyeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  disposables.push(eyeMat);

  const S = (dx: number, dy: number, dz: number, lift = 0.0018) => skullSurfacePoint(dx, dy, dz, lift, true);
  const staticStrokes: THREE.BufferGeometry[] = [];
  const pushStroke = (pts: THREE.Vector3[], radius: number, segs = 12, profile?: (u: number) => number) => {
    staticStrokes.push(taperedTube(new THREE.CatmullRomCurve3(pts), segs, radius, 5, profile));
  };

  // 1) 눈: 차분하고 집중한 반쯤 감은(half-lidded) 뉴 유니버스형 날렵한 눈(놀란 둥근 눈 방지: 굵고 곧은 윗눈꺼풀이 홍채 윗부분을 살짝 덮는다)
  eyes.forEach((eye, i) => {
    const sx = i === 0 ? -1 : 1;
    for (const c of eye.children) c.visible = false;

    // 눈알을 납작하고 깊게 안착시켜 옆모습에서 튀어나오지 않게 한다
    const sc = new THREE.SphereGeometry(0.0118, 12, 8).scale(1.26, 0.42, 0.22);
    sc.rotateZ(sx * 0.1);
    sc.translate(0, -0.0002, 0.0022);
    // 홍채 윗부분이 윗눈꺼풀 아래 살짝 물리도록 높이를 맞추어 차분하고 카리스마 있는 눈매를 만든다
    const irisOuter = new THREE.SphereGeometry(0.0056, 10, 6).scale(1.0, 0.86, 0.22);
    irisOuter.translate(-sx * 0.0005, -0.0008, -0.0006);
    const irisCore = new THREE.SphereGeometry(0.0038, 8, 6).scale(1.0, 0.86, 0.22);
    irisCore.translate(-sx * 0.0005, -0.001, -0.0016);
    const glint = new THREE.SphereGeometry(0.0013, 6, 4);
    glint.translate(-sx * 0.0022, 0.0004, -0.0025);

    const parts: THREE.BufferGeometry[] = [
      colorNonIndexed(sc, '#f2ebe2'),
      colorNonIndexed(irisOuter, '#442214'),
      colorNonIndexed(irisCore, '#120a08'),
      colorNonIndexed(glint, '#fffcf2'),
      // 곧고 묵직한 윗눈꺼풀 쐐기(홍채 윗부분을 덮어 시크하고 집중한 표정 형성)
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.0148 * sx, -0.0016, 0.0002),
            V(-0.005 * sx, 0.0034, -0.0028),
            V(0.006 * sx, 0.0044, -0.0026),
            V(0.016 * sx, 0.0024, 0.0012),
          ]),
          12,
          0.0029,
          4,
          (u) => Math.pow(Math.sin(u * Math.PI), 0.32) * (0.78 + 0.42 * u),
        ),
        inkColor,
      ),
      // 윗눈꺼풀 아래 얇은 그늘 덮개(흰자 상단 노출 제거)
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.0115 * sx, -0.0004, -0.0004),
            V(0.0, 0.0022, -0.0026),
            V(0.0125 * sx, 0.0018, 0.0004),
          ]),
          8,
          0.0016,
          4,
        ),
        inkColor,
      ),
      // 아래 속눈썹 바깥쪽 얇고 절제된 선
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.007 * sx, -0.004, -0.0012),
            V(0.0035 * sx, -0.0044, -0.002),
            V(0.0135 * sx, -0.001, 0.0006),
          ]),
          8,
          0.00085,
          4,
        ),
        inkColor,
      ),
      // 윗눈꺼풀 바로 위 쌍꺼풀 주름선
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.0105 * sx, 0.0062, -0.0006),
            V(0.0008 * sx, 0.0086, -0.0032),
            V(0.013 * sx, 0.0068, 0.0005),
          ]),
          8,
          0.00075,
          4,
        ),
        inkColor,
      ),
    ];
    const eyeGeo = mergeGeometries(parts)!;
    parts.forEach((g) => g.dispose());
    disposables.push(eyeGeo);
    const eyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
    eyeMesh.userData.noShadow = true;
    eye.add(eyeMesh);
  });

  // 2) 뉴 유니버스 시그니처: 낮고 곧게 뻗은 굵은 직선형 눈썹(눈 바로 위에서 안쪽이 힘있게 내려온 집중 표정)
  for (const sx of [-1, 1]) {
    staticStrokes.push(
      graphicRibbon(
        [
          S(sx * 0.09, 0.19, -0.97, 0.002),
          S(sx * 0.27, 0.235, -0.92, 0.0022),
          S(sx * 0.47, 0.265, -0.83, 0.002),
          S(sx * 0.63, 0.23, -0.72, 0.0014),
        ],
        (u) => 0.0048 * (1.0 - 0.62 * u * u) * Math.min(1, u * 6 + 0.4),
        0.002,
        10,
      ),
    );
    // 귀 안쪽 소용돌이(이륜) 잉크선
    if (look.hairStyle !== 'bob') {
      pushStroke(
        [V(sx * 0.083, 0.013, 0.002), V(sx * 0.085, 0.002, 0.013), V(sx * 0.082, -0.014, 0.008)],
        0.0011,
        8,
      );
    }
  }

  // 3) 미간 집중 주름(눈썹 사이 짧은 각진 세로 획)
  pushStroke([S(0.03, 0.22, -0.97, 0.0016), S(0.034, 0.13, -0.98, 0.0016)], 0.00095, 6);
  pushStroke([S(-0.038, 0.21, -0.97, 0.0016), S(-0.036, 0.14, -0.98, 0.0016)], 0.0008, 6);

  // 4) 절제된 직선 콧대 선 + 코밑 그래픽 그림자 바(과장된 굵은 곡선 제거)
  pushStroke(
    [
      S(0.064, 0.12, -0.98, 0.0012),
      S(0.072, -0.08, -0.99, 0.0012),
      S(0.056, -0.25, -0.96, 0.0013),
      S(-0.015, -0.31, -0.95, 0.0013),
    ],
    0.0008,
    12,
    (u) => Math.sin(u * Math.PI) * (0.45 + 0.75 * u),
  );
  pushStroke(
    [S(-0.078, -0.312, -0.94, 0.0014), S(0.0, -0.332, -0.94, 0.0015), S(0.078, -0.312, -0.94, 0.0014)],
    0.0018,
    8,
    (u) => Math.sin(u * Math.PI),
  );

  // 5) 단단하고 세련된 입 선 + 아랫입술 밑 짧은 그래픽 그림자 바
  pushStroke(
    [
      S(-0.26, -0.495, -0.82, 0.0014),
      S(-0.08, -0.492, -0.86, 0.0014),
      S(0.08, -0.492, -0.86, 0.0014),
      S(0.26, -0.49, -0.82, 0.0014),
    ],
    0.00145,
    12,
  );
  pushStroke(
    [S(-0.1, -0.602, -0.79, 0.0014), S(0.0, -0.614, -0.8, 0.0015), S(0.1, -0.602, -0.79, 0.0014)],
    0.0019,
    8,
    (u) => Math.sin(u * Math.PI),
  );

  // 정적 얼굴 잉크선을 전부 합쳐 단일 드로 호출(1 Mesh)로 추가
  const mergedFaceInk = mergeNonIndexed(staticStrokes);
  disposables.push(mergedFaceInk);
  const faceInkMesh = new THREE.Mesh(mergedFaceInk, inkMat);
  faceInkMesh.userData.noShadow = true;
  head.add(faceInkMesh);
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
    this.update([], 0, false);
  }

  update(contacts: readonly FingerContactSample[], rest: number, plain: boolean) {
    const vis = !plain && rest < 0.85;
    this.mesh.visible = vis;
    if (!vis) return;
    const fade = 1 - ss(rest, 0.25, 0.85);
    this.mat.opacity = 0.78 * fade;
    for (let i = 0; i < 10; i++) {
      const c = contacts[i];
      if (!c) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const blk = isBlack(c.midi);
      const kx = keyX(c.midi);
      const clampedX = clamp(c.x, kx - (blk ? BW * 0.36 : WW * 0.42), kx + (blk ? BW * 0.36 : WW * 0.42));
      const clampedZ = clamp(c.z, -0.14, blk ? -0.062 : -0.01);
      const y = keySurface(c.midi, clampedZ, c.pressure) + 0.0007;
      const w = (blk ? BW * 1.15 : WW * 0.92) * (0.85 + 0.25 * c.pressure);
      const len = (blk ? 0.028 : 0.034) * (0.85 + 0.25 * c.pressure);
      this.dummy.position.set(clampedX, y, clampedZ);
      this.dummy.rotation.set(c.pressure * 0.026, 0, 0);
      this.dummy.scale.set(w, 1, len);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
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
  private mat: THREE.MeshBasicMaterial;
  private geo: THREE.BufferGeometry;
  private dir = V();
  private side = V();
  private up = V(0, 1, 0);
  private pos = V();
  private target = V();

  constructor(color: THREE.ColorRepresentation = '#ffaa4a') {
    this.group.name = 'comic-motion-lines';
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.0025, -0.5), V(0, 0, -1)]);
    this.geo = taperedTube(curve, 8, 0.0017, 4, (u) => Math.sin(u * Math.PI));
    this.mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.geo, this.mat);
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
    if (!enabled || rest > 0.1) {
      for (const m of this.lines) m.visible = false;
      return;
    }
    let maxIntensity = 0;
    for (let h = 0; h < 2; h++) {
      const { wrist, velocity } = hands[h];
      // 건반 방향(-z)으로 꼬리가 뻗지 않도록 좌우 도약(x)과 건반 진입(-z) 성분만 쓴다
      const dx = velocity.x;
      const dz = Math.min(0, velocity.z);
      const speed = Math.hypot(dx, dz);
      const k = clamp((speed - 0.45) / 0.75, 0, 1);
      if (k > maxIntensity) maxIntensity = k;
      if (k <= 0.01) {
        for (let s = 0; s < 3; s++) this.lines[h * 3 + s].visible = false;
        continue;
      }
      // dir.y = 0, dir.z <= 0이므로 튜브 꼬리(-dir)는 항상 +z(연주자 몸 쪽)와 수평(±x)으로만 뻗는다
      this.dir.set(dx / speed, 0, dz / speed);
      this.side.crossVectors(this.dir, this.up);
      if (this.side.lengthSq() < 1e-6) this.side.set(0, 0, 1);
      else this.side.normalize();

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
    this.mat.opacity = maxIntensity * 0.62;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
