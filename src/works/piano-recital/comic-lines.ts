// 3D 코믹 가변 굵기 잉크선, 의상 접힘선, 건반 접촉 그림자, 빠른 구절 손 동작선(#147):
// · taperedTube(): 끝이 가늘어지고 가운데가 도톰해지는 3D 붓·펜 잉크선 지오메트리
// · buildComicFaceInk(): 얼굴 곡면을 따르는 눈꺼풀 주름·눈썹·콧대·턱선·머리 윤곽의 선택적 잉크선
// · buildComicBodyInk(): 뼈에 묶여 자세와 함께 휘는 옷깃·허리선·치마 주름 잉크선
// · ComicKeyShadows: 눌린 손끝 바로 아래 건반 윗면에 놓는 접촉 그림자(1 드로 호출, 저품질에서도 건반 접촉 판독 유지)
// · ComicMotionLines: 빠른 도약 구간에서만 움직이는 손 뒤쪽 가장자리에 얹는 소량의 동작선(손끝·건반을 가리지 않음)
import * as THREE from 'three';
import { BW, WW, isBlack, keySurface, keyX } from './piano';
import type { Look } from './pianist';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const ss = THREE.MathUtils.smoothstep;

/**
 * 곡선을 따라 굵기가 변하고 양끝이 가늘어지는(taper) 3D 잉크선 지오메트리.
 * radiusFn(u)는 u ∈ [0, 1]에서의 배율(기본: sin(u * π)^0.65).
 */
export function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs = 14,
  maxRadius = 0.0016,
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
 * 곡선을 따라 굵기가 변하고 양끝이 가늘어지는(taper) 스킨드 3D 잉크선 지오메트리.
 * 각 샘플 점의 [뼈 a, 뼈 b, b의 몫] 가중치를 그대로 입혀 몸통·의상 변형을 밀착해 따른다.
 */
export function skinnedTaperedTube(
  samples: { p: THREE.Vector3; w: [number, number, number] }[],
  maxRadius = 0.0018,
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
    // 같은 뼈 쌍이면 보간, 다르면 가까운 쪽 가중치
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

/** 잉크선 전용 무광 단색 재질(블룸에 번지지 않게 toneMapped 유지) */
export function makeInkMaterial(color: THREE.ColorRepresentation = '#101522'): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color });
}

/** pianist.ts buildHead()의 조각된 머리 표면을 단위 방향 벡터로 계산해 잉크선이 곡면에 1.2mm 밀착되게 한다 */
function skullSurfacePoint(dx: number, dy: number, dz: number, lift = 0.0014): THREE.Vector3 {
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

/**
 * 얼굴의 표정을 설명하는 선택적 가변 굵기 잉크선:
 * 눈꺼풀 주름(eye 그룹 자식), 눈썹·콧대·코끝·광대·턱선·입가·머리 윤곽(head 곡면에 밀착).
 */
export function buildComicFaceInk(
  head: THREE.Group,
  eyes: THREE.Object3D[],
  look: Look,
  inkMat: THREE.Material,
  disposables: (THREE.BufferGeometry | THREE.Material)[],
) {
  const addStroke = (
    parent: THREE.Object3D,
    pts: THREE.Vector3[],
    radius: number,
    segs = 12,
    profile?: (u: number) => number,
  ) => {
    const geo = taperedTube(new THREE.CatmullRomCurve3(pts), segs, radius, 5, profile);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, inkMat);
    parent.add(mesh);
    return mesh;
  };

  // 눈두덩 위 눈꺼풀 주름 + 속눈썹 바깥 꼬리 강조(눈 그룹에 붙여 눈 깜빡임을 따른다)
  eyes.forEach((eye, i) => {
    const sx = i === 0 ? -1 : 1;
    addStroke(
      eye,
      [
        V(-0.011 * sx, 0.0085, -0.0025),
        V(-0.002 * sx, 0.0112, -0.0068),
        V(0.007 * sx, 0.0102, -0.0055),
        V(0.0135 * sx, 0.0062, -0.0012),
      ],
      0.001,
      10,
    );
    addStroke(
      eye,
      [
        V(-0.0135 * sx, 0.0005, -0.0022),
        V(-0.004 * sx, -0.0038, -0.0072),
        V(0.006 * sx, -0.0036, -0.0068),
        V(0.0145 * sx, 0.0008, -0.0024),
      ],
      0.0015,
      12,
      (u) => Math.pow(Math.sin(u * Math.PI), 0.55) * (0.75 + 0.45 * u),
    );
  });

  // 눈썹: 안쪽이 도톰하고 바깥쪽 끝이 예리하게 가늘어지는 붓선(얼굴 표면 밀착)
  for (const sx of [-1, 1]) {
    addStroke(
      head,
      [
        skullSurfacePoint(sx * 0.14, 0.34, -0.93, 0.0022),
        skullSurfacePoint(sx * 0.32, 0.39, -0.86, 0.0022),
        skullSurfacePoint(sx * 0.48, 0.37, -0.79, 0.002),
        skullSurfacePoint(sx * 0.62, 0.31, -0.72, 0.0016),
      ],
      0.0024,
      12,
      (u) => Math.pow(Math.sin(u * Math.PI), 0.5) * (1.15 - 0.6 * u),
    );
    // 광대 아래·턱선으로 이어지는 얇은 얼굴 입체선(정확한 머리 곡면 위 1.4mm)
    addStroke(
      head,
      [
        skullSurfacePoint(sx * 0.82, -0.14, -0.55, 0.0014),
        skullSurfacePoint(sx * 0.72, -0.45, -0.52, 0.0014),
        skullSurfacePoint(sx * 0.5, -0.72, -0.48, 0.0014),
        skullSurfacePoint(sx * 0.18, -0.88, -0.44, 0.0014),
      ],
      0.001,
      14,
    );
  }

  // 콧대 옆 그림자선 + 코끝 작은 곡선(머리 곡면 밀착)
  addStroke(
    head,
    [
      skullSurfacePoint(0.09, 0.16, -0.98, 0.0016),
      skullSurfacePoint(0.11, -0.06, -0.99, 0.0016),
      skullSurfacePoint(0.08, -0.25, -0.96, 0.0016),
      skullSurfacePoint(0.0, -0.30, -0.95, 0.0016),
    ],
    0.00095,
    12,
  );
  // 입술 선 강조(가운데가 살짝 도톰하고 입꼬리가 가늘어짐)
  addStroke(
    head,
    [
      skullSurfacePoint(-0.22, -0.5, -0.84, 0.0014),
      skullSurfacePoint(-0.08, -0.51, -0.86, 0.0014),
      skullSurfacePoint(0.08, -0.51, -0.86, 0.0014),
      skullSurfacePoint(0.22, -0.5, -0.84, 0.0014),
    ],
    0.0011,
    12,
  );

  // 틀어 올린 머리(bun)의 매듭 경계선
  if (look.hairStyle === 'bun') {
    addStroke(
      head,
      [V(-0.042, 0.032, 0.09), V(-0.02, 0.064, 0.116), V(0.02, 0.064, 0.116), V(0.042, 0.032, 0.09)],
      0.0013,
      14,
    );
  }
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
 * 몸통·치마의 실제 loft 링 표면에 밀착한 스킨드 가변 굵기 잉크 주름선:
 * 링의 실제 타원 둘레(각도 theta)와 동일한 [pelvis, chest] 가중치를 써서
 * 어떤 자세에서도 몸에서 뜨지 않고 옷 곡면을 따라 자연스럽게 휜다.
 */
export function buildComicBodyInk(
  torsoRings: readonly TorsoRingInfo[],
  skirtFallRings: readonly TorsoRingInfo[] | null,
  look: Look,
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const side = V();
  const upn = V();
  const ringPoint = (r: TorsoRingInfo, theta: number, lift = 0.0038) => {
    side.crossVectors(r.dir, r.up).normalize();
    upn.crossVectors(side, r.dir).normalize();
    return r.c
      .clone()
      .addScaledVector(side, Math.cos(theta) * (r.rx + lift))
      .addScaledVector(upn, Math.sin(theta) * (r.ry + lift));
  };

  if (look.topKind === 'dress' && torsoRings.length >= 11) {
    // 1) 네크라인(인덱스 9: h = 0.47 목걸이·깃 높이) 앞·옆 곡선
    const neckRing = torsoRings[9];
    const neckSamples = [];
    for (let i = 0; i <= 10; i++) {
      // theta = 0(+x 오른쪽), π/2(앞 -z), π(-x 왼쪽), 3π/2(등 +z)
      const th = -0.35 * Math.PI + (i / 10) * 1.7 * Math.PI;
      neckSamples.push({ p: ringPoint(neckRing, th, 0.003), w: neckRing.w });
    }
    out.push(skinnedTaperedTube(neckSamples, 0.0012, 5));

    // 2) 등과 옆구리 드레스 세로 주름선(허리 h=0.16[4] ~ 어깨 아래 h=0.40[7], 실제 링 표면 밀착!)
    for (const theta of [-0.32 * Math.PI, -0.5 * Math.PI, -0.68 * Math.PI, 0.12 * Math.PI, 0.88 * Math.PI]) {
      const creaseSamples = [];
      for (let j = 4; j <= 7; j++) {
        const r = torsoRings[j];
        creaseSamples.push({ p: ringPoint(r, theta, 0.004), w: r.w });
      }
      out.push(skinnedTaperedTube(creaseSamples, 0.0013, 5));
    }

    // 3) 허리 아래 스커트 플레어 주름선(엉덩이[2] → 허리[4], 실제 링 표면 밀착)
    for (const theta of [-0.25 * Math.PI, -0.5 * Math.PI, -0.75 * Math.PI]) {
      const hipSamples = [];
      for (let j = 2; j <= 4; j++) {
        const r = torsoRings[j];
        hipSamples.push({ p: ringPoint(r, theta, 0.0042), w: r.w });
      }
      out.push(skinnedTaperedTube(hipSamples, 0.0014, 5));
    }
  }

  if (look.skirt && skirtFallRings && skirtFallRings.length >= 4) {
    // 무릎 아래로 떨어지는 치마 자락 세로 주름선(실제 fall 링 표면에 밀착)
    for (const theta of [0.18 * Math.PI, 0.5 * Math.PI, 0.82 * Math.PI]) {
      const fallSamples = skirtFallRings.map((r) => ({ p: ringPoint(r, theta, 0.005), w: r.w }));
      out.push(skinnedTaperedTube(fallSamples, 0.0016, 5));
    }
  }
  return out;
}

/** 32×32 부드러운 원형 접촉 그림자 알파 텍스처(DOM 없이 DataTexture로 생성) */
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
      data[idx] = 14;
      data[idx + 1] = 20;
      data[idx + 2] = 34;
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

/**
 * 손끝이 건반에 닿는 지점에 놓는 접촉 그림자(최대 10개 손가락을 단일 InstancedMesh 1 드로 호출로 그린다).
 * 저품질(그림자 지도 축소)이나 측면 조명에서도 어느 손가락이 어느 건반을 누르는지 분명히 읽히게 한다.
 */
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
      opacity: 0.62,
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
 * 손끝·건반 영역(y <= KEY_TOP + 0.03)을 절대 가리지 않고 손목/손등 뒤쪽 궤적에만 짧게 나타난다.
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

  constructor(color: THREE.ColorRepresentation = '#a8cce8') {
    // 단위 길이(z: 0 → -1)의 양끝 가늘어지는 얇은 동작선 지오메트리 하나를 6개 메시가 공유한다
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

  /**
   * hands: [왼손, 오른손]의 세계 좌표 손목 위치와 속도 벡터(m/s).
   * speed < 0.45 m/s인 차분한 구절·따라 치기·동작 줄이기에서는 완전히 숨긴다.
   */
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
        // 손목보다 살짝 뒤쪽(속도 반대 방향)과 위쪽에 놓아 손가락·건반을 가리지 않는다
        this.pos
          .copy(wrist)
          .addScaledVector(this.dir, -0.025)
          .addScaledVector(this.side, lat);
        this.pos.y = Math.max(0.76, wrist.y + elev);
        // 건반 앞끝보다 몸 쪽(+z)으로 유지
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
