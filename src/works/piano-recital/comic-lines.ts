// 3D 코믹 가변 굵기 잉크선(단일 병합 드로 호출), 표정 눈, 의상 잉크선, 건반 접촉 그림자, 빠른 손 동작선(#147)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BW, WW, isBlack, keySurface, keyX } from './piano';
import type { Note } from './piece';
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
      idx.push(a, c, b0, b0, c, d);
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
      idx.push(a, c, b0, b0, c, d);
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

/** pianist.ts buildHead()의 조각된 머리 표면 수식을 동일하게 계산해 잉크선을 1.5mm 밀착시킨다 */
export function skullSurfacePoint(dx: number, dy: number, dz: number, lift = 0.0015): THREE.Vector3 {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len,
    uy = dy / len,
    uz = dz / len;
  const G = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
  const front = ss(-uz, 0.1, 0.85);
  const low = ss(-uy, 0.0, 1.0);
  const x = ux * 0.077 * (1 - 0.28 * low * low * (0.6 + 0.4 * front));
  const y = uy * (uy > 0 ? 0.103 : 0.12);
  let z = uz * 0.094;
  if (uz < 0) z *= 1 - 0.06 * front;
  let out = 0;
  out += 0.006 * G(ux, uy - 0.3, 0.42, 0.07) * front;
  out -= 0.007 * (G(ux - 0.36, uy - 0.12, 0.14, 0.09) + G(ux + 0.36, uy - 0.12, 0.14, 0.09)) * front;
  out += 0.005 * (G(ux - 0.55, uy + 0.08, 0.13, 0.12) + G(ux + 0.55, uy + 0.08, 0.13, 0.12)) * front;
  const ridge = ss(uy, 0.2, 0.05) * ss(uy, -0.34, -0.2);
  out += 0.012 * G(ux, 0, 0.07, 1) * ridge * front;
  out += 0.012 * G(ux, uy + 0.25, 0.1, 0.07) * front;
  out += 0.004 * (G(ux - 0.11, uy + 0.29, 0.06, 0.05) + G(ux + 0.11, uy + 0.29, 0.06, 0.05)) * front;
  out -= 0.003 * G(ux, uy + 0.38, 0.08, 0.04) * front;
  out += 0.004 * G(ux, uy + 0.45, 0.22, 0.035) * front;
  out -= 0.002 * G(ux, uy + 0.5, 0.25, 0.015) * front;
  out += 0.0035 * G(ux, uy + 0.55, 0.18, 0.035) * front;
  out += 0.006 * G(ux, uy + 0.82, 0.25, 0.1) * front;
  z -= out;
  return V(x + ux * lift, y + uy * lift, z + uz * lift);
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
 * 스파이더버스 스타일의 집중한 열린 눈(흰자·어두운 동공·하이라이트·굵은 가변 잉크 속눈썹을 눈당 1 메시로 병합) +
 * 모든 정적 얼굴 잉크선(굵은 눈썹·미간 주름·콧대·코끝·입·귀 윤곽)을 단일 메시 1 드로 호출로 합쳐 붙인다.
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

  const staticStrokes: THREE.BufferGeometry[] = [];
  const pushStroke = (pts: THREE.Vector3[], radius: number, segs = 12, profile?: (u: number) => number) => {
    staticStrokes.push(taperedTube(new THREE.CatmullRomCurve3(pts), segs, radius, 5, profile));
  };

  // 1) 눈: 열린 아몬드형 흰자 + 건반을 내려다보는 어두운 동공 + 하이라이트 + 굵은 윗속눈썹을 눈당 1개 메시로 병합(2 드로 호출)
  eyes.forEach((eye, i) => {
    const sx = i === 0 ? -1 : 1;
    for (const c of eye.children) c.visible = false;

    const parts: THREE.BufferGeometry[] = [
      colorNonIndexed(new THREE.SphereGeometry(0.0118, 10, 8).scale(1.24, 0.56, 0.34).translate(0, 0.001, 0.0012), '#f4eee6'),
      // 건반 쪽(살짝 아래·안쪽)을 집중해 응시하는 어두운 눈동자
      colorNonIndexed(
        new THREE.SphereGeometry(0.0058, 8, 6).scale(1.0, 0.9, 0.32).translate(-sx * 0.0008, -0.0016, -0.0026),
        '#180f0a',
      ),
      colorNonIndexed(
        new THREE.SphereGeometry(0.0016, 6, 4).translate(-sx * 0.0028, 0.0005, -0.0044),
        '#fff9ee',
      ),
      // 굵은 윗속눈썹 가변 잉크선
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.014 * sx, -0.0006, -0.0018),
            V(-0.0045 * sx, 0.0064, -0.005),
            V(0.0058 * sx, 0.0058, -0.0046),
            V(0.015 * sx, 0.0014, -0.0006),
          ]),
          12,
          0.0026,
          5,
          (u) => Math.pow(Math.sin(u * Math.PI), 0.42) * (0.82 + 0.38 * u),
        ),
        inkColor,
      ),
      // 얇은 아래 속눈썹 선
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.0115 * sx, -0.0032, -0.002),
            V(0.0, -0.0052, -0.0044),
            V(0.012 * sx, -0.0022, -0.0014),
          ]),
          8,
          0.00095,
          4,
        ),
        inkColor,
      ),
      // 눈꺼풀 위 쌍꺼풀/주름선
      colorNonIndexed(
        taperedTube(
          new THREE.CatmullRomCurve3([
            V(-0.0115 * sx, 0.0094, -0.0022),
            V(0.0, 0.0124, -0.0052),
            V(0.013 * sx, 0.0082, -0.0012),
          ]),
          8,
          0.00095,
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

  // 2) 굵고 각진 집중 눈썹(안쪽이 살짝 찌푸려 내려오고 바깥으로 힘있게 뻗는다)
  for (const sx of [-1, 1]) {
    pushStroke(
      [
        skullSurfacePoint(sx * 0.1, 0.23, -0.96, 0.003),
        skullSurfacePoint(sx * 0.28, 0.33, -0.89, 0.003),
        skullSurfacePoint(sx * 0.47, 0.35, -0.81, 0.0028),
        skullSurfacePoint(sx * 0.63, 0.28, -0.71, 0.002),
      ],
      0.0048,
      12,
      (u) => Math.pow(Math.sin(u * Math.PI), 0.38) * (1.25 - 0.55 * u),
    );
    // 귀 안쪽 소용돌이(이륜) 잉크선
    if (look.hairStyle !== 'bob') {
      pushStroke(
        [V(sx * 0.083, 0.013, 0.002), V(sx * 0.085, 0.002, 0.013), V(sx * 0.082, -0.014, 0.008)],
        0.0012,
        8,
      );
    }
  }

  // 3) 미간 세로 집중 주름(레퍼런스의 살짝 찌푸린 표정)
  pushStroke(
    [skullSurfacePoint(0.032, 0.27, -0.96, 0.0018), skullSurfacePoint(0.036, 0.16, -0.98, 0.0018)],
    0.0011,
    6,
  );
  pushStroke(
    [skullSurfacePoint(-0.04, 0.25, -0.96, 0.0018), skullSurfacePoint(-0.04, 0.17, -0.98, 0.0018)],
    0.0009,
    6,
  );

  // 4) 콧대·코끝·콧방울 선(표면 밀착)
  pushStroke(
    [
      skullSurfacePoint(0.08, 0.14, -0.98, 0.0016),
      skullSurfacePoint(0.1, -0.08, -0.99, 0.0016),
      skullSurfacePoint(0.075, -0.26, -0.96, 0.0016),
      skullSurfacePoint(-0.02, -0.32, -0.94, 0.0016),
    ],
    0.0012,
    12,
  );

  // 5) 단단하게 다문 입 선 + 아랫입술 밑 작은 그림자 획
  pushStroke(
    [
      skullSurfacePoint(-0.24, -0.5, -0.83, 0.0016),
      skullSurfacePoint(-0.08, -0.49, -0.86, 0.0016),
      skullSurfacePoint(0.08, -0.49, -0.86, 0.0016),
      skullSurfacePoint(0.24, -0.5, -0.83, 0.0016),
    ],
    0.0016,
    12,
  );
  pushStroke(
    [
      skullSurfacePoint(-0.1, -0.6, -0.8, 0.0015),
      skullSurfacePoint(0.0, -0.61, -0.81, 0.0015),
      skullSurfacePoint(0.1, -0.6, -0.8, 0.0015),
    ],
    0.001,
    6,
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

interface LeapSpan {
  a: number;
  b: number;
  vx: number;
}

/**
 * 악보 음표만으로 각 손의 이동 속도 구간을 미리 계산해 둔다(매 프레임 HandPath.sample 추가 호출 0회, O(log N) 결정적 조회).
 */
export class HandVelocityTrack {
  private spans: [LeapSpan[], LeapSpan[]] = [[], []];

  constructor(notes: readonly Note[]) {
    for (const hand of [0, 1] as const) {
      const groups: { t: number; x: number }[] = [];
      for (let i = 0; i < notes.length; ) {
        const nt = notes[i].t;
        let sum = 0,
          cnt = 0;
        let j = i;
        while (j < notes.length && notes[j].t - nt < 0.03) {
          if (notes[j].hand === hand) {
            sum += keyX(notes[j].midi);
            cnt++;
          }
          j++;
        }
        if (cnt > 0) groups.push({ t: nt, x: sum / cnt });
        i = j;
      }
      const list = this.spans[hand];
      for (let i = 1; i < groups.length; i++) {
        const dt = groups[i].t - groups[i - 1].t;
        const dx = groups[i].x - groups[i - 1].x;
        if (dt <= 0.02 || Math.abs(dx) < 0.04) continue;
        const travel = Math.min(0.24, dt * 0.65);
        list.push({ a: groups[i].t - travel, b: groups[i].t, vx: dx / travel });
      }
    }
  }

  /** 시각 t에서 해당 손의 수평 이동 속도(m/s, 결정적) */
  vxAt(hand: 0 | 1, t: number): number {
    const list = this.spans[hand];
    if (!list.length) return 0;
    let lo = 0,
      hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].a <= t) lo = mid;
      else hi = mid - 1;
    }
    const s = list[lo];
    if (t < s.a || t > s.b) return 0;
    const u = (t - s.a) / Math.max(0.02, s.b - s.a);
    // 시작·끝이 부드럽게 0으로 떨어지는 사인 포락선
    return s.vx * Math.sin(u * Math.PI) * 1.35;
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
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.004, -0.5), V(0, 0, -1)]);
    this.geo = taperedTube(curve, 8, 0.0019, 4, (u) => Math.sin(u * Math.PI));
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
      const speed = velocity.length();
      const k = clamp((speed - 0.45) / 0.75, 0, 1);
      if (k > maxIntensity) maxIntensity = k;
      if (k <= 0.01) {
        for (let s = 0; s < 3; s++) this.lines[h * 3 + s].visible = false;
        continue;
      }
      this.dir.copy(velocity).normalize();
      this.side.crossVectors(this.dir, this.up);
      if (this.side.lengthSq() < 1e-6) this.side.set(0, 0, 1);
      else this.side.normalize();

      const len = 0.045 + k * 0.075;
      for (let s = 0; s < 3; s++) {
        const m = this.lines[h * 3 + s];
        const lat = (s - 1) * 0.018;
        const elev = 0.028 + (s === 1 ? 0.012 : 0.004);
        this.pos
          .copy(wrist)
          .addScaledVector(this.dir, -0.025)
          .addScaledVector(this.side, lat);
        this.pos.y = Math.max(0.76, wrist.y + elev);
        this.pos.z = Math.max(this.pos.z, 0.015);
        this.target.copy(this.pos).addScaledVector(this.dir, 1);
        m.position.copy(this.pos);
        m.lookAt(this.target);
        m.scale.set(1, 1, len * (s === 1 ? 1.15 : 0.85));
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
