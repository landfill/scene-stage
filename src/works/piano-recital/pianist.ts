// 연주자: 한 덩어리로 이어진 몸(스킨드 메시)과 뼈대.
// · 몸통·팔·다리는 관절 사이를 링으로 이어 감싼 연속 메시이고, 관절 가까이에서는 두 뼈의 가중치가 섞여
//   어깨→팔꿈치→손목이 끊기지 않고 휜다. 로우폴리(면마다 한 법선)는 유지하되 관절 둘레는 링을 촘촘히 둔다.
// · 머리는 정이십면체를 잘게 나눈 구를 조각해(이마뼈·눈두덩·광대·콧대·코끝·입술·턱) 얼굴을 짓고, 홍채와 움직이는 눈꺼풀·눈썹·귀를 붙인다.
// · 팔: 어깨→손목 두 뼈 IK, 팔꿈치는 몸 바깥 아래로. 아래팔 뼈의 비틀림은 손등 방향을 따라 손목에서 이어진다.
// · 손가락: 마디 셋(엄지는 손허리뼈와 둘)을 평면 IK로 풀어 손끝이 건반 윗면에 정확히 닿는다(누르면 건반과 함께 내려간다).
//   치지 않는 손가락은 건반 위 몇 mm에서 살짝 굽혀 쉰다.
// · 오른발은 페달 갈이에 맞춰 뗐다 밟는다.
// 좌표: 뿌리(root)는 의자 위 엉덩관절 아래 바닥, 연주자는 -z(피아노)를 본다. 뼈는 모두 뿌리의 자식이고 매 프레임 자리와 방향을 직접 정한다.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BW, WW, KEY_TOP, keyX, keySurface, isBlack, damperTip } from './piano';
import type { Piece } from './piece';
import { buildPortrait, type Portrait } from './memory-face';
import { portraitNeck } from './memory-palette';
import { greetingAt, lowerArms, stepToBench, waveToAudience } from './greeting';
import {
  ComicKeyShadows,
  ComicMotionLines,
  buildComicBodyInk,
  buildFaceDetails,
  faceTraits,
  makeInkMaterial,
  skullSurfacePoint,
  taperedTube,
  type FingerContactSample,
} from './comic-lines';
import {
  applyComicShader,
  createComicUniforms,
  makeOutlineMaterial,
  type ComicShaderRole,
  type ComicStyleConfig,
  type ComicUniforms,
} from './comic-shader';
import { resolveExpression, type ExpressionProfile } from './direction';
import { bakedHands, digits, joinWrist, type HandSide } from './hand-mesh';
import { RestingFingers } from './resting-fingers';
import { HandPath, type ChordLibrary, type HandFrame, yawLimits } from './hand-path';
import { archClearance, contactAngles, freeArch, blackCenters, type HandRig, type PlacedFinger, type FingerTarget } from './finger-ik';
import { facet, type MatKind, type Materials } from './styles';

import chordLibrary from './data/hands/key-poses.json' with { type: 'json' };
import { guideFreeFinger } from './data/hands/finger-arcs';
import wristTracks from './data/hands/wrist-adjustments.json' with { type: 'json' };

type WristTrack = Record<number, number[]>;
type PerformanceTracks = Record<string, WristTrack>;

export interface Look {
  /** 곡별 두상과 색. 숫자 세 가지는 기억의 거리 시안이다. */
  portrait?: Portrait;
  /** 허리와 어깨의 너비 배율 */
  build?: number;
  skin: string;
  lip: string;
  hair: string;
  hairStyle: 'bun' | 'bob' | 'short' | 'wavy' | 'afro';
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

/** 쉬는 손가락의 둘째 관절을 더 굽힐 수 있는 한도 */
const REST_PIP = THREE.MathUtils.degToRad(55);
type FreeArch = { base: V3; tip: FingerTarget | undefined; angles: number[]; minPhi: number; dodge: number };

// ── 몸 치수(m) ─────────────────────────────────────────────
/** 엉덩관절 높이(의자 윗면 0.48 위에 앉은 자리) */
export const HIP_Y = 0.555;
const CHEST_UP = 0.24,
  NECK_UP = 0.215,
  HEAD_UP = 0.075;
const HEAD_OFFSET = V(0, 0.105, 0.004);
const SH = V(0.178, 0.178, 0.006); // 가슴뼈 기준 어깨
const UPPER = 0.29,
  FORE = 0.262;
const THIGH = 0.44,
  SHIN = 0.45;
// 발 뼈 기준으로 +y가 앞코, +z가 발등이다. 발목에서 굽 뒷모서리까지의 거리와 밑창 깊이(m).
const HEEL_RADIUS = 0.027, HEEL_BACK = 0.031, HEEL_HEIGHT = 0.019, SOLE_DEPTH = 0.047, TOE = 0.198;

/** 굽을 마루에 고정하고 밑창이 페달 앞끝에 접하도록 회전한다. */
function footOnFloor(side: -1 | 1, root: V3, pedal: number) {
  const heel = V(-0.20, 0, -0.13);
  // 왼발은 앞코가 낮으므로 굽 앞쪽, 오른발은 앞코가 높으므로 굽 뒤쪽으로 지탱한다.
  const heelOffset = side < 0 ? HEEL_BACK - 2 * HEEL_RADIUS : HEEL_BACK;
  let tilt = -Math.atan2(HEEL_HEIGHT, TOE + heelOffset);
  if (side > 0) {
    const tip = damperTip(pedal);
    heel.set(tip.x + 0.01, 0, -0.125);
    // 페달 접점과 굽 축을 이은 선에서 굽 높이만큼 밑창을 띄운다.
    const dz = heel.z - tip.z;
    tilt = Math.atan2(tip.y, dz) - Math.asin(HEEL_HEIGHT / Math.hypot(tip.y, dz));
  }
  const ankle = heel.sub(root)
    .addScaledVector(V(0, Math.sin(tilt), -Math.cos(tilt)), heelOffset)
    .addScaledVector(V(0, Math.cos(tilt), Math.sin(tilt)), SOLE_DEPTH + HEEL_HEIGHT);
  return { ankle, pitch: -tilt };
}

/** 다리 살의 단면 반지름 [옆, 위]. k: 엉덩관절에서 다리를 따라 잰 길이 */
function legProfile(k: number): [number, number] {
  if (k < 0) return [0.088, 0.082];
  if (k < THIGH) return [lerp(0.088, 0.058, k / THIGH), lerp(0.08, 0.056, k / THIGH)];
  return [lerp(0.058, 0.044, (k - THIGH) / SHIN), lerp(0.056, 0.042, (k - THIGH) / SHIN)];
}
/** 긴 치마의 무릎판(허리 → 두 무릎 가운데). k 0…1에서의 가운데와 반지름 [옆, 위] */
function skirtLap(k: number, knee: V3) {
  return {
    c: V(0, HIP_Y + 0.03, 0.06).lerp(V(knee.x, knee.y + 0.025, knee.z - 0.02), k),
    rx: lerp(0.19, 0.2, k),
    ry: lerp(0.1, 0.075, k),
  };
}
/** 무릎 앞으로 떨어지는 치마 자락의 앞뒤 반지름(무릎 높이) */
const SKIRT_FALL = 0.085;
/** 손목 뼈에서 손바닥 아랫면까지의 깊이(손 메시 data/hands/mesh.json을 잰 값): [손목에서 손끝 쪽으로 간 거리, 깊이] */
const PALM: [number, number][] = [
  [0, 0.022],
  [0.02, 0.037],
  [0.04, 0.039],
  [0.06, 0.03],
  [0.08, 0.028],
  [0.1, 0.024],
];
/** 무릎에 얹은 손목의 앞뒤 자리(뿌리 좌표). 손끝이 건반 받침 앞끝(연주자에게서 0.41) 밑으로 들어가지 않을 만큼 몸 쪽 */
const LAP_Z = -0.22;
/** 손바닥 반폭(옆으로 이만큼 떨어진 곳도 무릎에 닿는지 본다) */
const PALM_HALF = 0.035;
/** 무릎 위에 얹은 손바닥·손끝 살과 옷 사이의 틈(옷 면의 facet 들썩임 0.003을 넘게) */
const LAP_CLEAR = 0.005;
/** 무릎에 얹은 손끝: 손끝 뼈 끝에서 살 아랫면까지 */
const TIP_PAD = 0.011;
/** 손끝 살이 손끝 뼈 끝에서 옆·앞뒤로 퍼진 반경 */
const TIP_REACH = 0.014;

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
function hem(rings: Ring[], rx: number, ry: number) {
  return [...rings, { ...rings[rings.length - 1], rx, ry }];
}
function loft(rings: Ring[], seg: number, capStart = true, capEnd = true) {
  const pos: number[] = [],
    uv: number[] = [],
    si: number[] = [],
    sw: number[] = [],
    idx: number[] = [];
  const side = V(),
    upn = V();
  const maxJ = Math.max(1, rings.length - 1);
  for (let j = 0; j < rings.length; j++) {
    const r = rings[j];
    const vCoord = j / maxJ;
    side.crossVectors(r.dir, r.up).normalize();
    upn.crossVectors(side, r.dir).normalize();
    for (let k = 0; k < seg; k++) {
      const uCoord = k / seg;
      const a = uCoord * Math.PI * 2;
      const p = r.c
        .clone()
        .addScaledVector(side, Math.cos(a) * r.rx)
        .addScaledVector(upn, Math.sin(a) * r.ry + (r.dy ?? 0) * Math.max(0, Math.sin(a)));
      pos.push(p.x, p.y, p.z);
      uv.push(uCoord, vCoord);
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
    uv.push(0.5, j / maxJ);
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
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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

export class Pianist {
  root = new THREE.Group();
  private rig = new Rig();
  private skeleton: THREE.Skeleton;
  private setExpression!: ReturnType<typeof buildPortrait>;
  private blinkTimes: number[] = [];
  private hands: HandRig[] = [];
  private paths: HandPath[];
  private resting: RestingFingers[] = [];
  /** 이번 프레임에서 건반을 누르지 않는 손가락의 최종 관절각. 쉬는 움직임을 더할 때 출발점이 된다. */
  private freeArches = new Map<string, FreeArch>();
  private pads = new Map<string, V3[]>();
  private lastTime = -Infinity;
  private wristOffsets = [V(), V()];
  private elbowYaw = [0, 0];
  private elbowYawVel = [0, 0];
  private elbowReady = false;
  private corrections: (number[] | undefined)[] = [];
  get wristCorrections(): readonly (number[] | undefined)[] {
    return this.corrections;
  }
  private angleCache = new Map<string, { key: string; angles: number[] }>();

  private priorTips = new Map<string, V3>();
  private maxTravel = Infinity;
  /** 이번 프레임의 두 다리(엉덩관절·무릎, 뿌리 좌표): 무릎 윗면 높이를 잰다 */
  private legs: { hip: V3; knee: V3 }[] = [];
  /** 긴 치마 무릎판이 향하는 무릎(바인드 자세 두 무릎의 가운데). 치마가 아니면 없다 */
  private skirtKnee?: V3;
  private skirtPose?: number[];

  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  private expression: ExpressionProfile;
  private lastRelease: number;
  private comic?: { config: ComicStyleConfig; uniforms: ComicUniforms };
  private inkMat?: THREE.Material;
  private outlineMat?: THREE.MeshBasicMaterial;
  private handOutlineMat?: THREE.MeshBasicMaterial;
  private outlineGroup?: THREE.Group;
  private keyShadows?: ComicKeyShadows;
  private motionLines?: ComicMotionLines;
  private contacts: FingerContactSample[] = Array.from({ length: 10 }, () => ({ midi: 0, x: 0, z: 0, pressure: 0 }));
  private motionSamples = Array.from({ length: 2 }, () => ({ wrist: V(), velocity: V() }));

  constructor(
    private look: Look,
    private mats: Materials,
    private piece: Piece,
    high: boolean,
    poses: ChordLibrary = chordLibrary,
    private wristTrack: WristTrack = (wristTracks as PerformanceTracks)[piece.title] ?? {},
    expression?: Partial<ExpressionProfile>,
    comic?: ComicStyleConfig | { config: ComicStyleConfig; uniforms: ComicUniforms },
  ) {
    this.expression = resolveExpression(expression);
    this.lastRelease = piece.notes.reduce((end, n) => Math.max(end, n.t + n.d), 0);
    if (comic) {
      if ('uniforms' in comic) {
        if (comic.config.enabled) this.comic = comic;
      } else if (comic.enabled) {
        this.comic = { config: comic, uniforms: createComicUniforms(comic) };
      }
    }
    if (this.comic) {
      const inkColor = this.comic.config.inkColor ?? '#0c0812';
      this.inkMat = makeInkMaterial(inkColor);
      this.outlineMat = makeOutlineMaterial(inkColor, 0.0028);
      this.handOutlineMat = makeOutlineMaterial(inkColor, 0.0012);
      this.disposables.push(this.inkMat, this.outlineMat, this.handOutlineMat);
      this.outlineGroup = new THREE.Group();
      this.outlineGroup.name = 'comic-outlines';
      this.root.add(this.outlineGroup);
    }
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
    const bind = Pianist.bindPose();
    this.applyPose(bind);
    this.root.updateMatrixWorld(true);
    this.skeleton.calculateInverses();

    this.buildBody(bind, high);
    this.flushSkinned();
    this.buildHead(high);
    if (this.comic) {
      this.keyShadows = new ComicKeyShadows();
      this.keyShadows.mesh.userData.noShadow = true;
      this.root.add(this.keyShadows.mesh);
      if (this.comic.config.motionFx !== false) {
        this.motionLines = new ComicMotionLines(this.comic.uniforms.uRimColor.value, this.comic.uniforms);
        this.motionLines.group.userData.noShadow = true;
        this.motionLines.group.traverse((obj) => (obj.userData.noShadow = true));
        this.root.add(this.motionLines.group);
      }
    }
    this.paths = ([0, 1] as const).map(
      (hand) => new HandPath(piece.notes, hand, piece.reviewed, (frame) => this.seatChord(frame, hand), poses, this.expression.touch),
    );
    if (this.expression.restingFingers)
      this.resting = ([0, 1] as const).map((hand) => new RestingFingers(piece.notes, hand));
    for (const side of [-1, 1] as const)
      this.hands.push({
        side,
        wrist: V(side * 0.16, KEY_TOP + 0.05, 0.1),
        f: V(0, 0, -1),
        u: V(0, 1, 0),
        l: V(1, 0, 0),
      });
  }

  static bindPose(): Pose {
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
    const outlineSources: THREE.BufferGeometry[] = [];
    for (const [m, gs] of this.pending) {
      const keepColor = gs.every((x) => !!x.attributes.color);
      const keep = keepColor
        ? ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight']
        : ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
      const g = mergeGeometries(
        gs.map((x) => {
          for (const k of Object.keys(x.attributes)) if (!keep.includes(k)) x.deleteAttribute(k);
          if (!x.attributes.uv) {
            x.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
          }
          return x.index ? x.toNonIndexed() : x;
        }),
      )!;
      gs.forEach((x) => x.dispose());
      this.bindMesh(g, m);
      if (this.comic && this.outlineMat && m !== this.inkMat && !keepColor) {
        outlineSources.push(g);
      }
    }
    this.pending.clear();
    // 몸통·소매·바지·목의 역면 헐 잉크 윤곽선을 단 1개 SkinnedMesh(1 드로 호출)로 합쳐 outlineGroup에 둔다
    if (this.outlineGroup && this.outlineMat && outlineSources.length) {
      const mergedOutline = mergeGeometries(
        outlineSources.map((src) => {
          const view = new THREE.BufferGeometry();
          view.setAttribute('position', src.attributes.position);
          view.setAttribute('normal', src.attributes.normal);
          view.setAttribute('skinIndex', src.attributes.skinIndex);
          view.setAttribute('skinWeight', src.attributes.skinWeight);
          return view;
        }),
      )!;
      const outMesh = new THREE.SkinnedMesh(mergedOutline, this.outlineMat);
      outMesh.castShadow = false;
      outMesh.receiveShadow = false;
      outMesh.userData.noShadow = true;
      outMesh.frustumCulled = false;
      this.outlineGroup.add(outMesh);
      outMesh.bind(this.skeleton, new THREE.Matrix4());
      this.disposables.push(mergedOutline);
    }
  }

  private mat(color: THREE.ColorRepresentation, kind: MatKind = 'plain', role?: ComicShaderRole) {
    if (this.comic && role) return this.mats.getComic(color, kind, role, this.comic.uniforms);
    return this.mats.get(color, kind);
  }

  private bindMesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.SkinnedMesh(g, m);
    const isInk = m === this.inkMat;
    mesh.castShadow = mesh.receiveShadow = !isInk;
    if (isInk) mesh.userData.noShadow = true;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    this.disposables.push(g);
    return mesh;
  }

  // ── 몸 ─────────────────────────────────────────────────────
  private buildBody(P: Pose, high: boolean) {
    const L = this.look;
    const R = this.rig;
    const cloth = this.mat(L.top, L.topKind === 'dress' ? 'velvet' : 'cloth', L.topKind === 'dress' ? 'velvet' : 'cloth');
    const skin = this.mat(L.skin, 'skin', 'skin');
    const pants = this.mat(L.bottom, 'cloth', 'cloth');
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
    // 팔·골반의 관절은 건반과 의자에 맞춘 채 의복과 몸통의 윤곽만 바꾼다.
    for (const ring of prof) {
      const h = ring[0];
      const amount = ((L.build ?? 1) - 1) * ss(h, 0.06, 0.18) * (1 - ss(h, 0.39, 0.49));
      ring[1] *= 1 + amount;
      ring[2] *= 1 + amount * 0.4;
    }
    const along = (h: number, cz: number) => {
      // 골반 위 CHEST_UP까지는 곧게, 그 위는 가슴뼈 방향(바인드의 숙임)을 따른다
      if (h <= CHEST_UP) return pv.clone().add(V(0, h, cz));
      return cp.p.clone().addScaledVector(cp.dir, h - CHEST_UP).addScaledVector(cp.up, -cz);
    };
    const shape = <T extends THREE.BufferGeometry>(g: T, amp: number, seed: number): T => (this.comic ? g : facet(g, amp, seed));
    const shirtMat = this.mat(L.shirt, 'cloth', 'shirt');
    const torso: Ring[] = prof.map(([h, rx, rz, cz]) => {
      const w: [number, number, number] = h < 0.46 ? [pelvis, chest, ss(h, 0.04, 0.3)] : [chest, neck, ss(h, 0.46, 0.52) * 0.3];
      const dir = h <= CHEST_UP ? V(0, 1, 0) : cp.dir.clone();
      return { c: along(h, cz), dir, up: V(0, 0, -1), rx: Math.max(rx, 0.001), ry: Math.max(rz, 0.001), w };
    });
    this.skinned(shape(loft(torso, TS, false, false), 0.003, 1), cloth);
    // 목: 가슴 → 목 → 머리 밑(살)
    const np = P.get('neck'),
      hp = P.get('head');
    const neckRings: Ring[] = [
      { c: along(0.44, -0.012), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.056, ry: 0.052, w: [chest, neck, 0.15] },
      { c: np.p.clone().addScaledVector(np.dir, 0.0), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.05, ry: 0.05, w: [chest, neck, 0.6] },
      { c: np.p.clone().addScaledVector(np.dir, 0.05), dir: np.dir.clone(), up: V(0, 0, -1), rx: 0.047, ry: 0.049, w: [neck, head, 0.25] },
      { c: hp.p.clone().addScaledVector(hp.dir, 0.03), dir: hp.dir.clone(), up: V(0, 0, -1), rx: 0.043, ry: 0.047, w: [neck, head, 1] },
    ];
    const formal = this.comic && (typeof L.portrait === 'number' || L.portrait === 'bells');
    if (this.comic && L.portrait !== undefined) {
      // 목 아래는 셔츠 속에, 위는 턱과 귀 뒤의 두상 안에 묻는다.
      // 뒤통수가 들릴 때도 경계가 드러나지 않게 마지막 두 단면은 머리 뼈에 고정한다.
      const n = high ? 36 : 24;
      const collar = (height: number, width: number, depth: number): Ring => ({
        c: along(height, -0.004), dir: cp.dir, up: cp.up, rx: width, ry: depth, w: [chest, neck, 0],
      });
      const throat = (h: number, front: number, width: number, depth: number, follow: number): Ring => ({
        c: hp.p.clone().addScaledVector(hp.dir, h).addScaledVector(hp.up, front),
        dir: hp.dir, up: hp.up, rx: width, ry: depth, w: [neck, head, follow],
      });
      const bridge = [
        collar(0.444, 0.063, 0.054),
        collar(0.479, 0.058, 0.054),
        collar(0.498, 0.052, 0.05),
        throat(-0.016, 0.004, 0.049, 0.049, 0.14),
        throat(-0.003, 0.005, 0.048, 0.05, 0.28),
        throat(0.01, 0.007, 0.048, 0.052, 0.48),
        throat(0.022, 0.009, 0.049, 0.055, 0.69),
        // 귀 뒤에서 뒤통수 쪽으로 갈수록 단면의 중심도 뒤로 보낸다.
        // 두상에 닿을 때까지 곡률을 맞춘 뒤 마지막 두 단면을 안쪽에 묻는다.
        throat(0.035, 0.007, 0.0492, 0.0565, 0.88),
        throat(0.041, 0.006, 0.0499, 0.057, 0.98),
        throat(0.046, 0.005, 0.0508, 0.058, 1),
        throat(0.051, 0.004, 0.052, 0.06, 1),
        throat(0.056, 0.003, 0.0535, 0.063, 1),
        throat(0.06, 0.003, 0.055, 0.066, 1),
        throat(0.064, 0.002, 0.052, 0.058, 1),
        throat(0.068, 0.007, 0.047, 0.055, 1),
      ];
      if (L.portrait === 'waltz' || L.portrait === 'window' || L.portrait === 'lamp' || L.portrait === 'valse') {
        // 어깨 윗면에서 좁혀 올라갔다가 유양돌기 뒤에서 두상과 잇는다.
        const widths = [59, 47, 40.5, 35.5, 34.5, 34, 34.6, 36, 37.4, 39, 41.7, 44, 46, 45, 43];
        const depths = [51, 45, 41, 38, 37, 37.5, 39, 41.7, 44, 46, 48, 51, 54, 53, 50];
        const scale = L.portrait === 'waltz' ? .98 : L.portrait === 'lamp' ? 1.045 : L.portrait === 'valse' ? 1.015 : 1;
        const rear = [0, 0, 0, 0, 0, .3, 1, 1.6, 2.5, 3.75, 5.3, 5.5, 3, 0, 0];
        const nape = L.portrait === 'waltz' ? 1 : L.portrait === 'window' ? .82 : L.portrait === 'valse' ? .6 : .4;
        bridge.forEach((ring, i) => {
          ring.rx = widths[i]*scale/1000;
          // 앞쪽 목선을 유지한 채 뒤쪽만 뒤통수 단면에 접하도록 한다.
          const offset = rear[i]*nape/2000;
          ring.ry = depths[i]*scale/1000 + offset;
          ring.c.addScaledVector(hp.up, -offset);
        });
      }
      // 목과 두상이 같은 좌표에서 피부색과 그림자를 계산한다.
      const g = loft(bridge, n, false, false);
      const neckSkin = portraitNeck(R.b('head').matrixWorld, HEAD_OFFSET, L.portrait);
      this.disposables.push(neckSkin);
      this.bindMesh(g, neckSkin).name = 'portrait-neck';
    } else {
      this.skinned(shape(loft(neckRings, 10, false, true), 0.0012, 2), skin);
    }
    // 웃옷 자락(턱시도): 허리 아래로 퍼져 의자를 덮는다
    if (L.topKind === 'tuxedo') {
      const hem: Ring[] = [
        [0.12, 0.15, 0.1, 0],
        [0.02, 0.165, 0.112, 0.01],
        [-0.06, 0.18, 0.13, 0.03],
        [-0.12, 0.19, 0.145, 0.05],
      ].map(([h, rx, rz, cz]) => ({ c: pv.clone().add(V(0, h, cz)), dir: V(0, -1, 0), up: V(0, 0, -1), rx, ry: rz, w: [pelvis, chest, h > 0.06 ? 0.4 : 0] as [number, number, number] }));
      const hemG = shape(loft(hem, TS, false, false), 0.003, 3);
      if (this.comic) {
        // 재킷 자락(24cm)의 UV.y 스케일을 몸통·소매(56cm)와 맞춰 그래픽 주름 띠 폭을 통일한다
        const uv = hemG.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.42);
      }
      this.skinned(hemG, cloth, true);
    }

    const hands = bakedHands(name => R.i(name), s => R.b('hand' + s).matrixWorld);
    let forearmSkin: THREE.Material;
    if (this.comic) {
      forearmSkin = skin;
    } else {
      const fs = skin.clone() as THREE.MeshPhysicalMaterial;
      fs.flatShading = false;
      fs.sheen = 0.05;
      this.disposables.push(fs);
      forearmSkin = fs;
    }
    let cuffAccentMat: THREE.MeshBasicMaterial | undefined;
    const paintSkinned = (g: THREE.BufferGeometry, hex: THREE.ColorRepresentation) => {
      const c = new THREE.Color(hex);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
      return g;
    };
    if (this.comic && L.topKind === 'tuxedo') {
      cuffAccentMat = new THREE.MeshBasicMaterial({ vertexColors: true });
      this.disposables.push(cuffAccentMat);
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
        if (k < UPPER - 0.035)
          return [lerp(0.052, 0.044, (k - 0.06) / (UPPER - 0.095)), lerp(0.049, 0.042, (k - 0.06) / (UPPER - 0.095))];
        if (k < UPPER + 0.02) return [0.043, 0.041];
        if (k < UPPER + 0.07) return [lerp(0.043, 0.046, (k - UPPER - 0.02) / 0.05), lerp(0.041, 0.041, 0)];
        const f = clamp((k - UPPER - 0.07) / (FORE - 0.07), 0, 1);
        const end = L.topKind === 'dress' ? [0.027, 0.02] : [0.036, 0.033];
        return [lerp(0.046, end[0], f), lerp(0.04, end[1], f)];
      };
      // 위팔 링은 앞(-z)을, 팔꿈치를 지나며 손등 방향으로 바뀐다(아래팔 뼈의 비틀림과 같게)
      const elbowS = 0.05 + UPPER;
      const armUp = (sv: number) =>
        V(0, 0, -1)
          .lerp(handUp, ss(sv, elbowS - 0.045, elbowS + 0.045))
          .normalize();
      const total = pts.slice(1).reduce((sum, p, j) => sum + p.distanceTo(pts[j]), 0);
      const elbowBulge = (sv: number) => 0.005 * Math.exp(-((sv - elbowS) ** 2) / 0.0004);
      if (L.topKind === 'dress') {
        // 7부 소매: 팔꿈치 아래 6cm까지 옷, 그 아래는 살(손목에서 손뼈와 섞인다)
        const cut = elbowS + 0.06;
        const sl = chain({
          pts,
          bones: [chest, upper, fore],
          up: armUp,
          prof: (sv) => armProf(sv).map((v) => v + 0.006) as [number, number],
          step: 0.03,
          blend: 0.035,
          s1: cut,
          dy: elbowBulge,
        });
        const sk = chain({
          pts,
          bones: [chest, upper, fore],
          up: armUp,
          prof: armProf,
          step: 0.016,
          blend: 0.035,
          s0: cut - 0.03,
          s1: total - 0.016,
          to: hand,
          toBlend: 0.018,
        });
        // 타원 단면의 끝을 안쪽으로 접어 팔을 움직여도 소매 안쪽이 비지 않게 한다.
        this.skinned(loft(hem(sl, sk[0].rx - 0.003, sk[0].ry - 0.003), 20, false, false), cloth, true);
        const forearm = loft(sk, 20, false, false);
        joinWrist(forearm, hands, s, R.b('hand' + s).matrixWorld);
        this.skinned(forearm, forearmSkin);
      } else {
        // 재킷 끝과 셔츠 끝은 14~18mm 떨어져 있다. 안쪽 고리는 두 층의 단면을 덮는다.
        const sewn = { pts, bones: [chest, upper, fore], up: armUp, step: 0.025, blend: 0.035 };
        const sleeveEnd = this.comic ? total - 0.023 : total - 0.018;
        const sleeve = chain({ ...sewn, prof: armProf, s1: sleeveEnd, dy: elbowBulge });
        this.skinned(loft(hem(sleeve, 0.029, 0.024), 20, false, false), cloth, true);
        const cuff = chain({ ...sewn, s0: this.comic ? total - 0.026 : total - 0.023, s1: total - 0.004, prof: () => [0.03, 0.025] });
        this.skinned(loft(hem(cuff, 0.023, 0.017), 20, false, false), shirtMat, true);
        // 코믹 정장 소매 끝: 시안·마젠타 이중 인쇄 어긋남 띠 + 바깥쪽 소매 단추 2개(단일 vertexColor 스킨드 메시로 병합)
        if (this.comic && cuffAccentMat) {
          const cyanRing = chain({
            ...sewn,
            step: 0.003,
            s0: total - 0.026,
            s1: total - 0.023,
            prof: (sv) => armProf(sv).map((v) => v + 0.0017) as [number, number],
          });
          const magentaRing = chain({
            ...sewn,
            step: 0.003,
            s0: total - 0.0295,
            s1: total - 0.026,
            prof: (sv) => armProf(sv).map((v) => v + 0.0014) as [number, number],
          });
          const secondStripe = L.accent === '#18e4ff' ? '#ff2e92' : (this.comic.config.rimColor ?? '#ff2e92');
          this.skinned(paintSkinned(loft(cyanRing, 20, false, false), L.accent), cuffAccentMat);
          this.skinned(paintSkinned(loft(magentaRing, 20, false, false), secondStripe), cuffAccentMat);
          // 소매 바깥쪽 작은 단추 2개
          const btnRef = sleeve[Math.max(0, sleeve.length - 2)];
          const bSide = V().crossVectors(btnRef.dir, btnRef.up).normalize();
          const bUp = V().crossVectors(bSide, btnRef.dir).normalize();
          for (const backOff of [0.024, 0.044]) {
            const bp = btnRef.c
              .clone()
              .addScaledVector(btnRef.dir, -backOff)
              .addScaledVector(bSide, side * (btnRef.rx + 0.0012))
              .addScaledVector(bUp, -0.006);
            const btnG = new THREE.SphereGeometry(0.0062, 7, 5).scale(0.45, 1, 1);
            btnG.translate(bp.x, bp.y, bp.z);
            const cnt = btnG.attributes.position.count;
            const si = new Uint16Array(cnt * 4);
            const sw = new Float32Array(cnt * 4);
            for (let bi = 0; bi < cnt; bi++) {
              si[bi * 4] = fore;
              sw[bi * 4] = 1;
            }
            btnG.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
            btnG.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
            this.skinned(paintSkinned(btnG, '#141020'), cuffAccentMat);
          }
        }
        // The closed WebXR wrist already extends into the shirt. Keep the end
        // of its inner lining below the textured wrist in every forearm pose.
        const wrist = chain({ ...sewn, s0: total - 0.021, s1: total - 0.004, to: hand, toBlend: 0.018,
          prof: (sv) => {
            const taper = ss(sv, total - 0.021, total - 0.004);
            return [lerp(0.023, 0.017, taper), lerp(0.016, 0.011, taper)];
          },
        });
        this.skinned(loft(wrist, 20, false, false), skin);
      }
    }


    for (const s of ['L', 'R'] as const) {
      for (const d of digits[s]) this.measurePad(hands, d.segments[2].name, d.contactLength, d.surface);
    }
    let handTint: THREE.ColorRepresentation = 0xffffff;
    if (this.comic) {
      // Skin2-Albedo.webp(밝은 살구톤)를 선형 색공간에서 연주자 피부색(L.skin)에 맞춰 얼굴·손목과 이질감 없이 잇는다
      const c = new THREE.Color(L.skin);
      c.r = Math.min(1, c.r / 0.73);
      c.g = Math.min(1, c.g / 0.43);
      c.b = Math.min(1, c.b / 0.31);
      handTint = c;
    }
    this.bindMesh(hands, this.mat(handTint, 'handSkin', 'hand'));
    if (this.comic && this.handOutlineMat && this.outlineGroup) {
      const handOut = new THREE.SkinnedMesh(hands, this.handOutlineMat);
      handOut.castShadow = false;
      handOut.receiveShadow = false;
      handOut.userData.noShadow = true;
      handOut.frustumCulled = false;
      this.outlineGroup.add(handOut);
      handOut.bind(this.skeleton, new THREE.Matrix4());
    }

    // 다리, 신
    for (const side of [-1, 1] as const) {
      const s = side > 0 ? 'R' : 'L';
      // 발목까지 오는 드레스 안쪽의 다리 표면은 생략한다. 보행·페달·무릎 계산용 뼈는 유지한다.
      if (!L.skirt) {
        const H = P.get('thigh' + s).p,
          K = P.get('shin' + s).p,
          A = P.get('foot' + s).p;
        const rings = chain({
          pts: [H.clone().add(V(-side * 0.01, 0.03, 0.05)), H, K, A],
          bones: [pelvis, R.i('thigh' + s), R.i('shin' + s)],
          up: V(0, 1, 0).lerp(V(0, 0, -1), 0.3).normalize(),
          prof: (sv) => legProfile(sv - 0.06),
          step: 0.05,
          blend: 0.05,
        });
        this.skinned(shape(loft(rings, AS, true, true), 0.003, 30 + side), pants);
      }
      // 신(발 뼈): 앞코가 둥글고 굽이 있다. 발 뼈의 +y가 발끝
      // 밑창은 로우폴리와 코믹 모두 같은 평면을 유지한다. 변형은 갑피에만 준다.
      const footShape = new THREE.Shape();
      footShape.moveTo(-0.032, -0.025);
      footShape.quadraticCurveTo(0, -0.044, 0.032, -0.025);
      footShape.quadraticCurveTo(0.039, 0.06, 0.036, 0.135);
      footShape.quadraticCurveTo(0.028, 0.195, 0, TOE);
      footShape.quadraticCurveTo(-0.028, 0.195, -0.036, 0.135);
      footShape.quadraticCurveTo(-0.039, 0.06, -0.032, -0.025);
      const sole = new THREE.ExtrudeGeometry(footShape, { depth: 0.012, bevelEnabled: false, curveSegments: 8 });
      sole.translate(0, 0, -SOLE_DEPTH);
      const heel = new THREE.CylinderGeometry(HEEL_RADIUS, HEEL_RADIUS, HEEL_HEIGHT, 12)
        .rotateX(Math.PI / 2).translate(0, HEEL_RADIUS - HEEL_BACK, -SOLE_DEPTH - HEEL_HEIGHT / 2);
      const upper = new THREE.CapsuleGeometry(0.036, 0.142, 4, 10).scale(0.96, 1, 0.72).translate(0, 0.078, -0.014);
      const ankle = new THREE.CylinderGeometry(0.036, 0.041, 0.056, 10).rotateX(Math.PI / 2).translate(0, 0.002, 0.018);
      const parts = [sole, heel, shape(upper, 0.001, 40 + side), ankle].map((g) => {
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
        return g.index ? g.toNonIndexed() : g;
      });
      const shoeG = mergeGeometries(parts)!;
      parts.forEach((g) => g.dispose());
      shoeG.computeVertexNormals();
      const shoe = new THREE.Mesh(shoeG, this.mats.get(L.shoe, 'shoe'));
      shoe.castShadow = true;
      R.b('foot' + s).add(shoe);
    }
    let skirtFall: Ring[] | null = null;
    if (L.skirt) {
      // 긴 치마: 허리에서 두 허벅지를 함께 덮는 무릎판 → 무릎에서 바닥으로 떨어지는 자락. 뒤는 의자 위에 조금 퍼진다
      const kneeL = P.get('shinL').p,
        kneeR = P.get('shinR').p;
      const knee = kneeL.clone().lerp(kneeR, 0.5);
      this.skirtKnee = knee.clone();
      const skirtM = this.mat(L.bottom, 'velvet', 'velvet');
      const lapRings: Ring[] = [];
      for (let i = 0; i <= 8; i++) {
        const { c, rx, ry } = skirtLap(i / 8, knee);
        lapRings.push({ c, dir: V(0, -0.05, -1).normalize(), up: V(0, 1, 0), rx, ry, w: [pelvis, pelvis, 0] });
      }
      // 무릎에서 바닥까지: 앞이 조금 나오며 퍼진다
      const fall: Ring[] = [];
      for (let i = 0; i <= 6; i++) {
        const k = i / 6;
        const y = lerp(knee.y + 0.02, 0.012, k);
        fall.push({ c: V(knee.x, y, knee.z - 0.02 - 0.06 * k), dir: V(0, -1, 0), up: V(0, 0, -1), rx: lerp(0.2, 0.27, k), ry: lerp(SKIRT_FALL, 0.16, k), w: [pelvis, pelvis, 0] });
      }
      // 앉은 모양에 고정된 먹선은 입장할 때 펼쳐지는 치맛자락을 따라가지 못한다.
      if (L.portrait === undefined) skirtFall = fall;
      // 앉은 상태에서 골반에 고정된 무릎판과 치맛자락을 걸을 때는 수직으로 펼친다.
      const standing = (r: Ring, k: number): Ring => {
        // 보폭이 가장 클 때에도 구두 뒤축이 자락 밖으로 드러나지 않게 종아리 아래에서만 넓힌다.
        const flare = ss(k, 0.79, 0.98);
        const z = -0.10 * k - 0.04 * Math.sin(Math.PI * k) + 0.078 * flare;
        return {
          ...r, c: V(0, HIP_Y + 0.075 - 0.93 * k, z),
          dir: V(0, -1, 0), up: V(0, 0, -1),
          rx: 0.19 + 0.18 * k + 0.065 * flare,
          ry: 0.108 + 0.012 * k + 0.045 * flare,
        };
      };
      // 뒤·옆: 의자 위로 퍼진 엉덩이 쪽 자락
      const back: Ring[] = [
        [0.17, 0.15, 0.1],
        [0.06, 0.2, 0.15],
        [-0.04, 0.22, 0.17],
      ].map(([h, rx, rz]) => ({ c: V(0, HIP_Y + h, 0.02), dir: V(0, -1, 0), up: V(0, 0, -1), rx, ry: rz, w: [pelvis, chest, h > 0.1 ? 0.3 : 0] as [number, number, number] }));
      const drape = (walk: boolean) => {
        const top = walk ? lapRings.map((r, i) => standing(r, 0.5 * i / 8)) : lapRings;
        const hem = walk ? fall.map((r, i) => standing(r, 0.5 + 0.5 * i / 6)) : fall;
        return mergeGeometries([
          shape(loft(top, TS, true, false), 0.003, 50),
          shape(loft(hem, TS, false, false), walk ? 0.003 : 0.004, walk ? 50 : 51),
          shape(loft(back, TS, false, true), 0.003, 52),
        ])!.toNonIndexed();
      };
      const seated = drape(false), walking = drape(true);
      seated.morphAttributes.position = [walking.attributes.position];
      seated.morphAttributes.normal = [walking.attributes.normal];
      skirtM.side = THREE.DoubleSide;
      this.skirtPose = this.bindMesh(seated, skirtM).morphTargetInfluences;
    }

    // 가슴 뼈에 붙는 것: 턱시도의 셔츠 V·나비넥타이·옷깃(코믹은 오픈칼라 정장), 드레스의 허리띠·목걸이
    // 가슴 뼈 좌표: +y가 척추 위, +z가 앞(연주자가 보는 쪽)
    const C = R.b('chest');
    const at = (y: number, front: number) => V(0, y - CHEST_UP, front);
    if (L.topKind === 'tuxedo') {
      if (this.comic) {
        // 몸통 단면(prof) 앞면에 정확히 밀착하는 오픈칼라 흰 셔츠 + 곡면 라펠(어느 각도에서도 뜨지 않는다)
        const chestSurf = (h: number, x: number, lift: number) => {
          let k = 0;
          while (k < prof.length - 2 && prof[k + 1][0] < h) k++;
          const a = prof[k],
            b = prof[k + 1];
          const u = clamp((h - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1);
          const rx = Math.max(0.02, lerp(a[1], b[1], u));
          const rz = lerp(a[2], b[2], u);
          const cz = lerp(a[3], b[3], u);
          const nx = clamp(x / rx, -0.96, 0.96);
          const frontZ = -cz + rz * Math.sqrt(Math.max(0.04, 1 - nx * nx)) + lift;
          return V(x, h - CHEST_UP, frontZ);
        };
        const stripGeo = (rows: [number, number, number][], lift: number) => {
          const pos: number[] = [],
            uv: number[] = [],
            idx: number[] = [];
          const cols = 4;
          for (let r = 0; r < rows.length; r++) {
            const [h, x0, x1] = rows[r];
            const v = r / Math.max(1, rows.length - 1);
            for (let c = 0; c <= cols; c++) {
              const u = c / cols;
              const p = chestSurf(h, lerp(x0, x1, u), lift);
              pos.push(p.x, p.y, p.z);
              uv.push(u, v);
            }
          }
          for (let r = 0; r < rows.length - 1; r++) {
            for (let c = 0; c < cols; c++) {
              const a = r * (cols + 1) + c,
                b = a + 1,
                d = a + (cols + 1),
                e = d + 1;
              idx.push(a, b, d, b, e, d);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          g.setIndex(idx);
          g.computeVertexNormals();
          return g.toNonIndexed();
        };
        const toNonIdx = (g: THREE.BufferGeometry) => {
          for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          return g.index ? g.toNonIndexed() : g;
        };

        // 1) 목을 단정하게 감싸는 오픈칼라 흰 셔츠(앞 목은 열어 갈색 목이 자연스럽게 보인다)
        const shirtParts: THREE.BufferGeometry[] = [];
        // 칼라의 접힌 선은 셔츠 윗단과 같은 곡면에 붙인다.
        const collarAt = (x: number, z: number, k: number) => {
          const front = Math.max(0, z);
          const height = 0.475 + 0.046 * k - 0.014 * front - 0.01 * front * front;
          // 뒷깃의 밑단만 재킷 안으로 접어 등 중앙에서 흰 천이 드러나지 않게 한다.
          const tuck = 0.016 * Math.max(0, -z) * (1 - k) ** 2;
          return V(x * lerp(0.073, 0.054, k), height - CHEST_UP, z * lerp(0.08, 0.056, k) + 0.005 + tuck);
        };
        if (L.portrait !== undefined) {
          // 셔츠가 옷깃 아래로 겹쳐 들어가도록 목에서 허리까지 한 장으로 잇는다.
          shirtParts.push(stripGeo([
            [0.27, -0.004, 0.004], [0.34, -0.028, 0.028], [0.40, -0.046, 0.046],
            [0.44, -0.055, 0.055], [0.47, -0.053, 0.053], [0.485, -0.035, 0.035],
          ], 0.0035));
          // 목 뒤는 높고 앞은 낮은 밴드. 아래쪽을 벌려 앞섶에 포갠다.
          const gap = formal ? 0 : .33;
          const band = new THREE.CylinderGeometry(1, 1, 1, 40, 3, true, gap, Math.PI * 2 - gap * 2);
          const points = band.attributes.position;
          for (let i = 0; i < points.count; i++) {
            const x = points.getX(i), z = points.getZ(i), k = points.getY(i) + 0.5;
            points.setXYZ(i, ...collarAt(x, z, k).toArray());
          }
          shirtParts.push(toNonIdx(band));
          for (const side of [-1, 1]) {
            const wing: [number, number, number][] = formal ? [
              [0.415, 0.037, 0.039], [0.44, 0.017, 0.052],
              [0.461, 0.006, 0.059], [0.478, 0.015, 0.058], [0.49, 0.029, 0.054],
            ] : [
              [0.421, 0.041, 0.042], [0.444, 0.023, 0.055], [0.463, 0.014, 0.060],
              [0.478, 0.017, 0.059], [0.491, 0.019, 0.051],
            ];
            shirtParts.push(stripGeo(wing.map(([h, a, b]) => side > 0 ? [h, a, b] : [h, -b, -a]), 0.009));
          }
          if (formal) {
            // 작은 실크 보타이. 양쪽 주름이 매듭으로 갈수록 가늘어지게 한다.
            const bowParts = [-1, 1].map(side => {
              const wing = new THREE.CylinderGeometry(0.017, 0.008, 0.035, 12, 1)
                .scale(1, 1, 0.51).rotateZ(-side * Math.PI / 2).rotateY(side * 0.22);
              return wing.translate(...chestSurf(0.467, side * 0.022, 0.028).toArray());
            });
            const knot = new THREE.SphereGeometry(0.011, 14, 10).scale(0.92, 1.08, 0.76)
              .translate(...chestSurf(0.467, 0, 0.031).toArray());
            const bow = mergeGeometries([...bowParts, knot])!;
            for (const part of [...bowParts, knot]) part.dispose();
            this.disposables.push(bow);
            C.add(new THREE.Mesh(bow, this.mat('#40304d', 'cloth', 'cloth')));
          }
        } else {
          shirtParts.push(
            stripGeo(
              [
                [0.27, -0.004, 0.004],
                [0.34, -0.028, 0.028],
                [0.41, -0.048, 0.048],
                [0.455, -0.056, 0.056],
                [0.482, -0.048, 0.048],
              ],
              0.0025,
            ),
          );
          // 목 뒤~옆을 밀착해 감싸는 단정한 셔츠 칼라(앞쪽은 오픈 V)
          const colGeo = new THREE.CylinderGeometry(0.051, 0.058, 0.036, 16, 1, true, 0.44, Math.PI * 2 - 0.88);
          colGeo.rotateX(-0.18);
          colGeo.translate(...at(0.496, -0.008).toArray());
          shirtParts.push(toNonIdx(colGeo));
          // 셔츠 칼라 앞쪽 작은 접힘 날개(가슴 표면에 밀착)
          for (const sx of [-1, 1]) {
            shirtParts.push(
              stripGeo(
                sx > 0
                  ? [
                      [0.435, 0.022, 0.058],
                      [0.465, 0.024, 0.064],
                      [0.49, 0.03, 0.056],
                    ]
                  : [
                      [0.435, -0.058, -0.022],
                      [0.465, -0.064, -0.024],
                      [0.49, -0.056, -0.03],
                    ],
                0.0048,
              ),
            );
          }
        }
        const mergedShirt = mergeGeometries(shirtParts)!;
        shirtParts.forEach((g) => g.dispose());
        mergedShirt.computeVertexNormals();
        this.disposables.push(mergedShirt);
        shirtMat.side = THREE.DoubleSide;
        const frontShirt = new THREE.Mesh(mergedShirt, shirtMat);
        if (L.portrait !== undefined) frontShirt.name = 'portrait-shirt';
        C.add(frontShirt);

        // 2) 가슴 곡면에 밀착한 테일러드 재킷 라펠(좌우 병합, 단일 드로 호출)
        const lapelParts: THREE.BufferGeometry[] = [];
        for (const sx of [-1, 1]) {
          if (formal) {
            // 가슴 쪽은 넓게, 어깨 쪽은 한 번 접혀 목으로 올라가는 피크 라펠.
            const edge: [number, number, number][] = [
              [0.265, 0.002, 0.022], [0.34, 0.022, 0.075], [0.4, 0.038, 0.102],
              [0.431, 0.045, 0.113], [0.434, 0.046, 0.081], [0.44, 0.047, 0.093],
              [0.47, 0.049, 0.079], [0.49, 0.051, 0.061],
            ];
            lapelParts.push(stripGeo(edge.map(([h, a, b]) => sx > 0 ? [h, a, b] : [h, -b, -a]), 0.007));
            continue;
          }
          const rows: [number, number, number][] =
            sx > 0
              ? [
                  [0.265, 0.004, 0.026],
                  [0.33, 0.022, 0.072],
                  [0.4, 0.04, 0.094],
                  [0.45, 0.05, 0.088],
                  [0.485, 0.044, 0.074],
                ]
              : [
                  [0.265, -0.026, -0.004],
                  [0.33, -0.072, -0.022],
                  [0.4, -0.094, -0.04],
                  [0.45, -0.088, -0.05],
                  [0.485, -0.074, -0.044],
                ];
          lapelParts.push(stripGeo(rows, 0.0065));
        }
        const mergedLapels = mergeGeometries(lapelParts)!;
        lapelParts.forEach((g) => g.dispose());
        mergedLapels.computeVertexNormals();
        this.disposables.push(mergedLapels);
        const lapelMat = L.portrait === 'corridor' ? this.mat('#4c466b', 'cloth', 'cloth')
          : L.portrait === 'bells' ? this.mat('#55384f', 'cloth', 'cloth')
          : L.portrait === 'letter' ? this.mat('#59393b', 'cloth', 'cloth')
          : formal ? this.mat('#41354e', 'cloth', 'cloth') : cloth;
        lapelMat.side = THREE.DoubleSide;
        C.add(new THREE.Mesh(mergedLapels, lapelMat));

        // 두 건반 모양의 작은 핀. 가슴과 함께 움직이는 한 개의 메시로 유지한다.
        const pinParts = [-1, 1].map((side) => {
          const pos = chestSurf(0.42 + side * 0.0015, 0.068 + side * 0.0038, 0.0095);
          return new THREE.BoxGeometry(0.0055, 0.017, 0.003).rotateZ(-0.28).rotateY(0.23).translate(...pos.toArray());
        });
        const pin = mergeGeometries(pinParts)!;
        pinParts.forEach((g) => g.dispose());
        this.disposables.push(pin);
        C.add(new THREE.Mesh(pin, this.mats.get('#ffda86', 'metal')));

        // 3) 라펠 안쪽 V·칼라 경계 밀착 잉크선(단일 메시)
        if (this.inkMat) {
          // 셔츠 앞섶과 단추는 기존 잉크선에 병합한다.
          const inkStrokes: THREE.BufferGeometry[] = [
            taperedTube(
              new THREE.CatmullRomCurve3([0.31, 0.34, 0.41, 0.455, 0.476].map((h) => chestSurf(h, -0.009, 0.0045))),
              12, 0.00075, 4,
            ),
            ...[0.354, 0.402, 0.45].map((h) =>
              new THREE.SphereGeometry(0.0045, 8, 5).deleteAttribute('uv').scale(1, 1, 0.45).translate(...chestSurf(h, 0, 0.005).toArray()),
            ),
          ];
          for (const sx of [-1, 1]) {
            if (L.portrait !== undefined) {
              const edgeLine = (points: [number, number][], depth: number) => taperedTube(
                new THREE.CatmullRomCurve3(points.map(([h, x]) => chestSurf(h, sx * x, depth))),
                12, 0.00125, 4,
              );
              const fold = (formal ? [[.035, 1], [.17, .82], [.31, .55], [.44, .25], [.5, .09]]
                : [[.33, 1], [.334, .82], [.35, .55], [.375, .25], [.39, .09]])
                .map(([a,k]) => collarAt(sx * Math.sin(a), Math.cos(a), k).add(V(0, 0, .0004)));
              inkStrokes.push(
                taperedTube(new THREE.CatmullRomCurve3(fold), 10, 0.00085, 4),
                edgeLine([[0.268, 0.003], [0.34, 0.022], [0.4, 0.038], [0.435, 0.045]], 0.0085),
                edgeLine(formal ? [[0.416, 0.038], [0.44, 0.017], [0.46, 0.007]]
                  : [[0.422, 0.041], [0.444, 0.023], [0.463, 0.014], [0.488, 0.019]], 0.0105),
                edgeLine([[0.416, 0.038], [0.44, 0.052], [0.461, 0.059], [0.488, 0.052]], 0.0105),
              );
              continue;
            }
            inkStrokes.push(
              taperedTube(
                new THREE.CatmullRomCurve3([
                  chestSurf(0.268, sx * 0.004, 0.0082),
                  chestSurf(0.34, sx * 0.024, 0.0082),
                  chestSurf(0.415, sx * 0.044, 0.0082),
                  chestSurf(0.482, sx * 0.046, 0.0082),
                ]),
                10,
                0.0017,
                4,
              ),
              taperedTube(
                new THREE.CatmullRomCurve3([
                  chestSurf(0.33, sx * 0.072, 0.008),
                  chestSurf(0.4, sx * 0.094, 0.008),
                  chestSurf(0.46, sx * 0.084, 0.008),
                ]),
                8,
                0.0014,
                4,
              ),
            );
          }
          const mergedChestInk = mergeGeometries(
            inkStrokes.map((g) => {
              const out = g.index ? g.toNonIndexed() : g;
              if (out !== g) g.dispose();
              return out;
            }),
          )!;
          this.disposables.push(mergedChestInk);
          const inkMesh = new THREE.Mesh(mergedChestInk, this.inkMat);
          inkMesh.userData.noShadow = true;
          C.add(inkMesh);
        }
      } else {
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
      }
    } else {
      const sash = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 4, TS).rotateX(Math.PI / 2).scale(1.0, 1, 0.72), this.mats.get(L.accent, 'velvet'));
      sash.position.copy(at(0.16, 0.003));
      C.add(sash);
      if (this.comic && L.portrait !== undefined) {
        // 목 뒤에서 양쪽 어깨를 지나 가슴의 곡면을 따라 내려오는 금줄과 물방울 펜던트.
        const waltz = L.portrait === 'waltz';
        const chainWidth = waltz ? .053 : .051, height = .499;
        const chain = new THREE.CatmullRomCurve3([
          V(0,height-.004,-.043), V(chainWidth,height,-.004), V(.067,.483,.048),
          V(.052,.446,.079), V(0,.418,.099),
          V(-.052,.446,.079), V(-.067,.483,.048), V(-chainWidth,height,-.004),
        ], true);
        const gold = new THREE.MeshBasicMaterial({ color: 0xffcd78 });
        const gem = new THREE.MeshBasicMaterial({ color: L.portrait === 'lamp' ? 0x1fbe92 : L.portrait === 'window' ? 0xfff5d5 : L.portrait === 'valse' ? 0xd8344c : 0x2388bc });
        this.disposables.push(gold, gem);
        const line = new THREE.TubeGeometry(chain, 64, .00165, 5, true).translate(0, -CHEST_UP, 0);
        const bezel = new THREE.OctahedronGeometry(.011).scale(.88, 1.26, .55).translate(0, .409 - CHEST_UP, .104);
        const tube = line.toNonIndexed();
        const ornament = mergeGeometries([tube, bezel]);
        const jewel = new THREE.OctahedronGeometry(.0076).scale(.84, 1.25, .56).translate(0, .409 - CHEST_UP, .107);
        this.disposables.push(ornament, jewel);
        line.dispose();
        tube.dispose();
        bezel.dispose();
        C.add(new THREE.Mesh(ornament, gold), new THREE.Mesh(jewel, gem));
      } else {
        const neckl = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.004, 4, 16).rotateX(Math.PI / 2 + 0.35), this.mats.get(L.shirt, 'metal'));
        neckl.position.copy(at(0.47, 0.014));
        C.add(neckl);
      }
    }
    if (this.comic && this.inkMat) {
      for (const stroke of buildComicBodyInk(torso, skirtFall, L)) {
        this.skinned(stroke, this.inkMat);
      }
    }
  }

  // ── 머리: 조각한 얼굴, 건반을 보는 눈, 눈썹, 귀, 머리카락 ─────────────────
  // 머리 뼈 좌표: +y가 위, +z가 얼굴 앞. 얼굴 모양은 -z가 앞인 좌표로 짓고 뒤집어 붙인다
  private buildHead(high: boolean) {
    const L = this.look;
    const traits = faceTraits(L, this.piece.title);
    const head = new THREE.Group();
    head.position.copy(HEAD_OFFSET);
    head.rotation.y = Math.PI;
    this.rig.b('head').add(head);
    // 다음 악구로 넘어가기 직전에 깜박인다. 긴 악구에서는 중간의 마디 경계도 사용한다.
    // 연주 시각만으로 재현할 수 있도록 초기화 시점에 정하고 임의 탐색 때도 같은 표정을 쓴다.
    const phrase = Math.max(1, Math.round(this.expression.phraseBars));
    this.blinkTimes = [-0.84];
    for (let i = 1; i < this.piece.bars.length; i++) {
      const time = this.piece.bars[i];
      const gap = time - this.blinkTimes[this.blinkTimes.length - 1];
      if (gap > 3.3 && (i % phrase === 0 || gap > 6.2 + 0.8 * Math.sin(i * 2.4))) {
        this.blinkTimes.push(time - 0.27 - 0.11 * Math.cos(i * 1.7));
      }
    }
    const headOutlineParts: THREE.BufferGeometry[] = [];
    if (L.portrait !== undefined && this.comic && this.outlineMat) {
      this.setExpression = buildPortrait(head, high, headOutlineParts, this.disposables, L.portrait);
    } else {
      this.buildStandardHead(head, high, traits, headOutlineParts);
    }
    if (this.comic && this.outlineMat && headOutlineParts.length) {
      const headOutGeo = mergeGeometries(headOutlineParts)!;
      headOutlineParts.forEach((og) => og.dispose());
      this.disposables.push(headOutGeo);
      const headOut = new THREE.Mesh(headOutGeo, this.outlineMat);
      headOut.name = 'comic-head-outline';
      // 인물의 머리카락과 귀는 작은 외곽선 메시로만 그림자를 만든다.
      headOut.castShadow = L.portrait !== undefined;
      headOut.receiveShadow = false;
      headOut.userData.noShadow = !headOut.castShadow;
      head.add(headOut);
    }
  }

  private buildStandardHead(head: THREE.Group, high: boolean, traits: ReturnType<typeof faceTraits>, headOutlineParts: THREE.BufferGeometry[]) {
    const L = this.look;
    const ico = new THREE.IcosahedronGeometry(1, high ? 15 : 10);
    let g: THREE.BufferGeometry = ico.index ? ico.toNonIndexed() : ico;
    const p = g.attributes.position as THREE.BufferAttribute;
    const skinC = new THREE.Color(L.skin),
      lipC = new THREE.Color(L.lip),
      hairC = new THREE.Color(L.hair),
      browShade = new THREE.Color(L.skin).multiplyScalar(0.86),
      blushC = new THREE.Color(L.skin).lerp(new THREE.Color('#e0857a'), 0.26);
    const col: number[] = [];
    const G = (x: number, y: number, sx: number, sy: number) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i),
        dy = p.getY(i),
        dz = p.getZ(i);
      const front = ss(-dz, 0.1, 0.85);
      const u = dx,
        v = dy;
      const pt = skullSurfacePoint(dx, dy, dz, 0, !!this.comic, traits);
      p.setXYZ(i, pt.x, pt.y, pt.z);
      const c = skinC.clone();
      const lip = Math.max(G(u, v + 0.458, 0.166, 0.042), G(u, v + 0.536, 0.156, 0.039)) * front;
      c.lerp(lipC, clamp(lip * 1.3, 0, 0.85));
      c.lerp(browShade, 0.52 * (G(u - 0.36, v - 0.12, 0.16, 0.1) + G(u + 0.36, v - 0.12, 0.16, 0.1)) * front);
      c.lerp(blushC, 0.28 * (G(u - 0.5, v + 0.2, 0.14, 0.1) + G(u + 0.5, v + 0.2, 0.14, 0.1)) * front);
      // 깔끔한 헤어라인 페이드(afro: 테이퍼드 페이드, wavy: 물결 머리 아래 두피 빈틈을 막는 자연스러운 헤어라인)
      if (L.hairStyle === 'afro' || L.hairStyle === 'wavy') {
        const backW = ss(dz, -0.25, 0.42);
        const sideW = ss(Math.abs(u), 0.44, 0.78);
        const fadeBase =
          L.hairStyle === 'afro'
            ? 0.42 - 0.30 * sideW - 1.05 * backW
            : 0.46 - 0.36 * sideW - 1.12 * backW;
        const sideburn =
          G(Math.abs(u) - 0.82, v - 0.06, 0.14, 0.18) * ss(dz, -0.58, -0.15) * (1 - ss(dz, 0.12, 0.34));
        const fadeSpan = lerp(0.10, 0.22, backW);
        const fadeH = clamp((v - fadeBase) / fadeSpan, 0, 1);
        const fadeMask = clamp(Math.max(ss(fadeH, 0.0, 1.0), sideburn * 0.86), 0, 1);
        c.lerp(hairC, fadeMask * 0.96);
      }
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (this.comic) {
      // 정점을 합쳐(weld) 매끄러운 셀 셰이딩 법선과 틈 없는 역면 헐 잉크 윤곽선을 만든다
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'color') g.deleteAttribute(k);
      const welded = mergeVertices(g, 1e-5);
      g.dispose();
      g = welded;
    }
    g.computeVertexNormals();
    let faceMat: THREE.Material;
    if (this.comic) {
      const lm = new THREE.MeshLambertMaterial({ vertexColors: true });
      applyComicShader(lm, 'face', this.comic.uniforms);
      faceMat = lm;
    } else {
      faceMat = new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.6,
        sheen: 0.3,
        sheenColor: new THREE.Color('#ffcfb0'),
      });
    }
    this.disposables.push(faceMat, g);
    const skull = new THREE.Mesh(g, faceMat);
    skull.name = 'pianist-face';
    skull.castShadow = true;
    head.add(skull);

    if (this.comic && this.outlineMat) {
      // 목이 들어가는 뒤통수 밑면(y < -0.052 && z > -0.025) 삼각형은 제외해 목 뒤에 검은 가로 절단선이 생기지 않게 한다
      const rawOut = g.index ? g.toNonIndexed() : g.clone();
      const op = rawOut.attributes.position as THREE.BufferAttribute;
      const on = rawOut.attributes.normal as THREE.BufferAttribute;
      const keptPos: number[] = [];
      const keptNorm: number[] = [];
      for (let t = 0; t < op.count; t += 3) {
        const cy = (op.getY(t) + op.getY(t + 1) + op.getY(t + 2)) / 3;
        const cz = (op.getZ(t) + op.getZ(t + 1) + op.getZ(t + 2)) / 3;
        if (cy < -0.052 && cz > -0.025) continue;
        for (let k = 0; k < 3; k++) {
          keptPos.push(op.getX(t + k), op.getY(t + k), op.getZ(t + k));
          keptNorm.push(on.getX(t + k), on.getY(t + k), on.getZ(t + k));
        }
      }
      rawOut.dispose();
      const skOut = new THREE.BufferGeometry();
      skOut.setAttribute('position', new THREE.Float32BufferAttribute(keptPos, 3));
      skOut.setAttribute('normal', new THREE.Float32BufferAttribute(keptNorm, 3));
      headOutlineParts.push(skOut);
    }

    this.setExpression = buildFaceDetails(head, L, traits, this.inkMat, this.disposables);
    // 귀(긴 머리에 가려지면 짓지 않는다)
    if (L.hairStyle !== 'bob') {
      if (this.comic) {
        const earParts: THREE.BufferGeometry[] = [];
        for (const sx of [-1, 1]) {
          const earG = new THREE.SphereGeometry(1, 8, 6).scale(0.0085, 0.027, 0.016);
          const ep = earG.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < ep.count; i++) if (ep.getX(i) * sx < 0) ep.setX(i, ep.getX(i) * 0.3);
          earG.rotateY(sx * 0.25);
          earG.translate(sx * 0.077, -0.005, 0.008);
          earG.computeVertexNormals();
          const nonIdx = earG.index ? earG.toNonIndexed() : earG;
          if (nonIdx !== earG) earG.dispose();
          for (const k of Object.keys(nonIdx.attributes)) if (k !== 'position' && k !== 'normal') nonIdx.deleteAttribute(k);
          earParts.push(nonIdx);
        }
        const earsGeo = mergeGeometries(earParts)!;
        earParts.forEach((eg) => eg.dispose());
        this.disposables.push(earsGeo);
        const ears = new THREE.Mesh(earsGeo, this.mat(L.skin, 'skin', 'skin'));
        ears.castShadow = true;
        head.add(ears);
        if (this.outlineMat) headOutlineParts.push(earsGeo.clone());
      } else {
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
    }
    this.buildHair(head, high, traits.part, headOutlineParts);
  }

  private buildHair(head: THREE.Group, high: boolean, parting: number, outlineOut?: THREE.BufferGeometry[]) {
    const L = this.look;
    const mat = this.mat(L.hair, 'hair', 'hair');
    const seg = high ? 14 : 11;
    /** 머리카락 덮개: 둘레마다 머리선에서 정수리까지, 가장자리는 두피에 붙고 안쪽으로 부푼다 */
    const shell = (o: {
      grow: number;
      hairline: number;
      back: number;
      side: number;
      puff?: number;
      part?: number;
      fall?: boolean;
      outward?: boolean;
    }) => {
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
          if (o.outward) idx.push(a, a + 1, b, b, a + 1, b + 1);
          else idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      if (o.outward) {
        // 이음새(i=0/NA)와 정수리 극점(j=NE) 법선을 매끄럽게 맞춰 테두리광·역면 외곽선이 끊기지 않게 한다
        const n = g.attributes.normal as THREE.BufferAttribute;
        for (let j = 0; j <= NE; j++) {
          const i0 = j;
          const i1 = NA * (NE + 1) + j;
          const nx = n.getX(i0) + n.getX(i1);
          const ny = n.getY(i0) + n.getY(i1);
          const nz = n.getZ(i0) + n.getZ(i1);
          const l = Math.hypot(nx, ny, nz) || 1;
          n.setXYZ(i0, nx / l, ny / l, nz / l);
          n.setXYZ(i1, nx / l, ny / l, nz / l);
        }
        for (let i = 0; i <= NA; i++) n.setXYZ(i * (NE + 1) + NE, 0, 1, 0);
      }
      const nonIdx = g.toNonIndexed();
      g.dispose();
      return nonIdx;
    };
    const parts: THREE.BufferGeometry[] = [];
    // 유선형으로 휘어 두상을 감싸며 끝이 날렵하게 모이는 부드러운 머리카락 가닥(바깥쪽 법선, 8각 매끄러운 단면)
    const makeStrand = (pts: THREE.Vector3[], wHalf: number, thick: number, segs = 9) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      const radial = 8;
      const pos: number[] = [];
      const idx: number[] = [];
      const p = V(),
        t = V(),
        outN = V(),
        sideV = V();
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        curve.getPointAt(u, p);
        curve.getTangentAt(u, t).normalize();
        outN.copy(p).normalize();
        sideV.crossVectors(t, outN);
        if (sideV.lengthSq() < 1e-8) sideV.set(1, 0, 0);
        else sideV.normalize();
        outN.crossVectors(sideV, t).normalize();
        const env = Math.sin(Math.pow(u, 0.68) * Math.PI);
        const wx = wHalf * env;
        const wy = thick * env;
        for (let j = 0; j < radial; j++) {
          const a = (j / radial) * Math.PI * 2;
          const ca = Math.cos(a),
            sa = Math.sin(a);
          pos.push(
            p.x + wx * ca * sideV.x + wy * sa * outN.x,
            p.y + wx * ca * sideV.y + wy * sa * outN.y,
            p.z + wx * ca * sideV.z + wy * sa * outN.z,
          );
        }
      }
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < radial; j++) {
          const jn = (j + 1) % radial;
          const a = i * radial + j,
            b0 = i * radial + jn,
            c = (i + 1) * radial + j,
            d = (i + 1) * radial + jn;
          idx.push(a, c, b0, b0, c, d);
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      lg.setIndex(idx);
      lg.computeVertexNormals();
      const nonIdx = lg.toNonIndexed();
      lg.dispose();
      return nonIdx;
    };
    const scalpPt = (a: number, e: number, rScale: number) => {
      // 앞머리와 가르마를 함께 움직이고 관자놀이와 뒷머리는 귀에 고정한다.
      a += parting * ss(Math.cos(a), -0.3, 0.9) * ss(e, 0.04, 0.94);
      const dx = Math.cos(e) * Math.sin(a),
        dy = Math.sin(e),
        dz = -Math.cos(e) * Math.cos(a);
      return V(dx * 0.077 * rScale, dy * (dy > 0 ? 0.103 : 0.12) * rScale, dz * 0.094 * rScale);
    };

    if (L.hairStyle === 'bun') {
      parts.push(shell({ grow: 0.09, hairline: 0.5, back: -0.55, side: 0.05, puff: 0.04, part: 0.04 }));
      parts.push(new THREE.IcosahedronGeometry(0.045, 1).scale(1, 0.85, 0.9).translate(0, 0.03, 0.1));
    } else if (L.hairStyle === 'bob') {
      parts.push(shell({ grow: 0.15, hairline: 0.42, back: -0.9, side: -0.72, puff: 0.06, part: 0.08, fall: true }));
    } else if (L.hairStyle === 'short') {
      parts.push(shell({ grow: 0.08, hairline: 0.55, back: -0.45, side: 0.15, puff: 0.08, part: 0.06 }));
    } else if (L.hairStyle === 'afro') {
      // 뉴 유니버스풍 세련된 테이퍼드 사이드스윕 컷: 두상을 따라 매끄럽게 감기는 베이스 + 유선형 레이어드 가닥
      const baseShell = shell({
        grow: 0.075,
        hairline: 0.43,
        back: -0.62,
        side: 0.1,
        puff: 0.12,
        part: 0.045,
        outward: !!this.comic,
      });
      parts.push(baseShell);
      if (this.comic && outlineOut) outlineOut.push(baseShell.clone());
      const strandSpecs: [number, number, number, number, number, number, number, number, number, number][] = [
        // 앞머리 메인 스윕(과한 리젠트 봉우리 없이 자연스러운 볼륨으로 앞이마를 감싸며 흐르는 5가닥)
        [-0.45, 1.06, -0.18, 0.84, 0.14, 0.39, 1.21, 1.11, 0.024, 0.014],
        [-0.22, 1.12, 0.08, 0.88, 0.36, 0.38, 1.23, 1.12, 0.025, 0.014],
        [0.06, 1.15, 0.34, 0.88, 0.56, 0.4, 1.22, 1.11, 0.024, 0.014],
        [0.32, 1.08, 0.58, 0.82, 0.78, 0.38, 1.20, 1.10, 0.022, 0.013],
        // 가르마 반대편(왼쪽 관자놀이 위로 깔끔하게 떨어지는 3가닥)
        [-0.52, 1.04, -0.74, 0.78, -0.84, 0.34, 1.20, 1.10, 0.022, 0.013],
        [-0.36, 0.94, -0.58, 0.64, -0.66, 0.34, 1.19, 1.10, 0.02, 0.012],
        [0.58, 0.94, 0.82, 0.68, 0.96, 0.32, 1.19, 1.09, 0.021, 0.012],
        // 앞이마 페이스 프레이밍 포인트 락(직선 이마 헤어라인 경계를 자연스럽게 깨 주는 날렵한 쉼표형 앞머리 3가닥)
        [-0.12, 0.84, 0.02, 0.56, -0.06, 0.33, 1.17, 1.10, 0.015, 0.009],
        [0.14, 0.82, 0.28, 0.56, 0.2, 0.33, 1.18, 1.10, 0.015, 0.009],
        [-0.4, 0.78, -0.54, 0.54, -0.46, 0.34, 1.17, 1.10, 0.014, 0.009],
        // 정수리 상단 볼륨 웨이브(앞뒤 높이가 매끄럽게 이어지며 뒤로 넘어간다)
        [-0.28, 1.32, -0.62, 1.08, -1.18, 0.62, 1.23, 1.13, 0.026, 0.015],
        [0.26, 1.32, 0.62, 1.08, 1.18, 0.62, 1.23, 1.13, 0.026, 0.015],
        [0.0, 1.38, 0.06, 1.14, 0.18, 0.76, 1.24, 1.14, 0.027, 0.015],
        // 옆머리·귀 위 테이퍼 흐름(귀 위에서 뒤쪽으로 날렵하게 넘김)
        [-0.86, 0.94, -1.24, 0.66, -1.62, 0.22, 1.20, 1.09, 0.023, 0.013],
        [0.86, 0.94, 1.24, 0.66, 1.62, 0.22, 1.20, 1.09, 0.023, 0.013],
        [-1.18, 0.80, -1.56, 0.46, -1.92, 0.04, 1.18, 1.08, 0.022, 0.012],
        [1.18, 0.80, 1.56, 0.46, 1.92, 0.04, 1.18, 1.08, 0.022, 0.012],
        // 뒤통수 레이어드 볼륨(뒷목으로 매끄럽게 모여 떨어지는 세련된 뒷태)
        [-1.65, 1.00, -2.05, 0.60, -2.35, -0.06, 1.22, 1.08, 0.025, 0.014],
        [1.65, 1.00, 2.05, 0.60, 2.35, -0.06, 1.22, 1.08, 0.025, 0.014],
        [-2.25, 1.02, -2.58, 0.56, -2.78, -0.18, 1.21, 1.08, 0.026, 0.014],
        [2.25, 1.02, 2.58, 0.56, 2.78, -0.18, 1.21, 1.08, 0.026, 0.014],
        [3.12, 1.08, 3.08, 0.54, 3.12, -0.26, 1.22, 1.08, 0.027, 0.014],
        [-2.75, 0.76, -2.92, 0.22, -3.02, -0.36, 1.16, 1.06, 0.023, 0.012],
        [2.75, 0.76, 2.92, 0.22, 3.02, -0.36, 1.16, 1.06, 0.023, 0.012],
      ];
      for (const [a0, e0, am, em, a1, e1, sc, tc, w, th] of strandSpecs) {
        const p0 = scalpPt(a0, e0, 1.03);
        const p1 = scalpPt(am, em, sc);
        const p2 = scalpPt(lerp(am, a1, 0.58), lerp(em, e1, 0.55), lerp(sc, tc, 0.45));
        const p3 = scalpPt(a1, e1, tc);
        const strand = makeStrand([p0, p1, p2, p3], w, th, high ? 10 : 7);
        parts.push(strand);
        if (this.comic && outlineOut) outlineOut.push(strand.clone());
      }
    } else {
      // 물결 머리: 가르마에서 귀 뒤와 뒷목으로 이어지는 부드러운 웨이브
      const baseShell = shell({
        grow: 0.085,
        hairline: 0.46,
        back: -0.68,
        side: 0.04,
        puff: 0.13,
        part: 0.05,
        outward: true,
      });
      parts.push(baseShell);
      if (this.comic && outlineOut) outlineOut.push(baseShell.clone());
      const wavySpecs: [number, number, number, number, number, number, number, number, number, number][] = [
        // 이마에서 부드럽게 아치를 그리며 뒤·옆으로 넘어가는 로맨틱 올백·가르마 웨이브
        [-0.32, 0.74, -0.58, 0.94, -1.12, 0.46, 1.26, 1.14, 0.026, 0.015],
        [-0.08, 0.72, -0.32, 0.98, -0.78, 0.56, 1.28, 1.15, 0.027, 0.015],
        [0.16, 0.72, 0.44, 0.98, 0.95, 0.54, 1.28, 1.15, 0.027, 0.015],
        [0.42, 0.74, 0.72, 0.92, 1.28, 0.42, 1.26, 1.14, 0.026, 0.015],
        // 관자놀이 옆을 감싸며 부드럽게 흘러내리는 옆머리 웨이브(눈썹 위를 산뜻하게 비운다)
        [0.04, 0.62, 0.34, 0.54, 0.64, 0.28, 1.20, 1.12, 0.019, 0.011],
        [-0.26, 0.60, -0.54, 0.50, -0.78, 0.24, 1.19, 1.12, 0.018, 0.011],
        [0.58, 0.68, 0.96, 0.44, 1.38, 0.06, 1.21, 1.11, 0.023, 0.013],
        [-0.58, 0.68, -0.96, 0.44, -1.38, 0.06, 1.21, 1.11, 0.023, 0.013],
        // 정수리~뒤통수 풍성한 웨이브 층
        [0.0, 1.22, 0.14, 1.04, 0.45, 0.68, 1.28, 1.16, 0.029, 0.016],
        [-0.45, 1.24, -0.95, 0.96, -1.62, 0.38, 1.27, 1.14, 0.028, 0.015],
        [0.45, 1.24, 0.95, 0.96, 1.62, 0.38, 1.27, 1.14, 0.028, 0.015],
        // 귀 뒤·뒷목까지 살짝 길게 흐르는 부드러운 뒷머리 웨이브
        [-1.18, 0.76, -1.68, 0.36, -2.08, -0.24, 1.23, 1.12, 0.026, 0.014],
        [1.18, 0.76, 1.68, 0.36, 2.08, -0.24, 1.23, 1.12, 0.026, 0.014],
        [-1.78, 0.94, -2.22, 0.48, -2.52, -0.34, 1.24, 1.12, 0.027, 0.015],
        [1.78, 0.94, 2.22, 0.48, 2.52, -0.34, 1.24, 1.12, 0.027, 0.015],
        [-2.42, 0.98, -2.75, 0.44, -2.92, -0.42, 1.24, 1.11, 0.028, 0.015],
        [2.42, 0.98, 2.75, 0.44, 2.92, -0.42, 1.24, 1.11, 0.028, 0.015],
        [3.12, 1.04, 3.06, 0.42, 3.12, -0.46, 1.25, 1.12, 0.029, 0.015],
        [-2.78, 0.56, -2.94, 0.02, -3.02, -0.52, 1.18, 1.09, 0.024, 0.013],
        [2.78, 0.56, 2.94, 0.02, 3.02, -0.52, 1.18, 1.09, 0.024, 0.013],
      ];
      for (const [a0, e0, am, em, a1, e1, sc, tc, w, th] of wavySpecs) {
        const p0 = scalpPt(a0, e0, 1.03);
        const p1 = scalpPt(am, em, sc);
        const p2 = scalpPt(lerp(am, a1, 0.58), lerp(em, e1, 0.55), lerp(sc, tc, 0.42));
        const p3 = scalpPt(a1, e1, tc);
        const strand = makeStrand([p0, p1, p2, p3], w, th, high ? 10 : 7);
        parts.push(strand);
        if (this.comic && outlineOut) outlineOut.push(strand.clone());
      }
    }

    // 큰 머리 덩어리 위로 가르마에서 시작해 관자놀이까지 이어지는 가는 결.
    // 같은 메시로 합쳐서 머리카락의 윤곽과 본체가 정확히 겹치게 한다.
    for (const side of [-1, 1]) {
      const wavy = L.hairStyle === 'wavy';
      const volume = wavy ? 1.31 : L.hairStyle === 'afro' ? 1.27 : L.hairStyle === 'bob' ? 1.22 : 1.16;
      for (let i = 0; i < 3; i++) {
        const a = 0.07 + 0.34 * i;
        const strand = makeStrand([
          scalpPt(side * a, 1.26, 1.12),
          scalpPt(side * (a + 0.18), 0.98, volume + 0.04),
          scalpPt(side * (a + 0.48), 0.69 - 0.05 * i, volume),
          scalpPt(side * (a + 0.76), 0.28 - 0.13 * i, 1.08),
        ], 0.0065 - 0.001 * i, 0.0035, high ? 13 : 8);
        parts.push(strand);
        if (this.comic && outlineOut) outlineOut.push(strand.clone());
      }
    }
    const g = mergeGeometries(
      parts.map((x) => {
        for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k);
        if (!x.attributes.normal) x.computeVertexNormals();
        return x.index ? x.toNonIndexed() : x;
      }),
    )!;
    parts.forEach((x) => x.dispose());
    this.disposables.push(g);
    // 가는 머리 끝은 두 변의 외적 길이 제곱이 매우 작다. 면적이 0인 극점만 제거한다.
    const hair = new THREE.Mesh(this.comic ? g : facet(g, 0.0007, 3, 1e-18), mat);
    hair.name = 'hair';
    (mat as THREE.Material).side = THREE.DoubleSide;
    hair.castShadow = true;
    head.add(hair);
  }

  // ── 매 프레임 ───────────────────────────────────────────
  /** t: 곡 시각(초). rest(0…1): 시작 전·끝난 뒤 손을 무릎으로. pedal(0…1): 오른발 */
  update(t: number, dt: number, rest: number, pedal: number, opts?: { plain?: boolean; reducedMotion?: boolean; ceremony?: boolean; directed?: boolean; memoryEnding?: boolean; butterfly?: boolean }) {
    const elapsed = t - this.lastTime;
    // 순차 재생과 즉시 탐색이 모든 곡(검수·자동)에서 동일한 손 자세를 내도록 프레임 간 이동 제한을 두지 않는다.
    this.maxTravel = Infinity;
    this.lastTime = t;
    const P = this.piece;
    const o = this.root.position;
    const pose = new Pose();
    const poses = this.paths.map((path) => path.sample(t));
    const exp = this.expression;
    const greeting = opts?.ceremony && !opts.reducedMotion && !opts.plain && rest === 1
      ? greetingAt(t, this.lastRelease, exp.releaseScale, exp.seatedJazz) : undefined;
    const jazz = exp.seatedJazz && (opts?.directed || opts?.ceremony) && !opts.plain && !opts.reducedMotion
      ? jazzMotion(P, t, this.lastRelease) : undefined;
    const weight = jazz?.hip ?? 0;
    if (this.skirtPose) this.skirtPose[0] = greeting?.stand ?? 0;

    // 다리: 왼발은 바닥, 오른발은 페달. 손을 무릎에 얹으려면 먼저 놓아야 한다
    this.legs = [];
    for (const side of [-1, 1] as const) {
      const hip = V(side * 0.095 + weight, HIP_Y - 0.01, -0.02);
      const { ankle, pitch } = footOnFloor(side, o, pedal);
      const knee = solveElbow(hip, ankle, THIGH, SHIN, V(side * 0.15, 1, -0.3));
      // 손은 앉은 자세의 허벅지를 기준으로 계산한 뒤 손목과 함께 옆으로 내린다.
      if (greeting?.stand) {
        const start = hip.clone().add(greeting.shift);
        const foot = stepToBench(t, side, ankle, pitch);
        const pole = V(side * 0.15, 1, -0.3).lerp(V(side * 0.06, 0, -1), greeting.stand);
        pose.leg(side, start, solveElbow(start, foot.ankle, THIGH, SHIN, pole), foot.ankle, foot.pitch);
      } else pose.leg(side, hip, knee, ankle, pitch);
      this.legs.push({ hip, knee });
    }

    // 손목 목표(건반 좌표 → 연주자 좌표)
    const restPitch = [0, 0];
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand];
      const side = H.side;
      const lap = V(side * 0.12, HIP_Y + 0.09, LAP_Z);
      // 무릎 위: 손등이 허벅지(치마 무릎판) 기울기를 따르고 손바닥이 그 윗면에 얹힌다
      const here = this.lapTop(lap.x, lap.z),
        ahead = this.lapTop(lap.x, lap.z - 0.08);
      restPitch[hand] = Number.isFinite(here) && Number.isFinite(ahead) ? clamp((ahead - here) / 0.08, -0.45, 0.05) : -0.3;
      const rf = V(0, restPitch[hand], -1).normalize();
      const lift = this.palmClearance(lap, rf, V(0, 1, 0).addScaledVector(rf, -rf.y).normalize());
      if (Number.isFinite(lift)) lap.y = lift;
      const planned = poses[hand];
      if (planned) {
        restPath(H.wrist, planned.wrist.clone().sub(o), lap, rest);
        // 손목 보정은 순차 재생과 즉시 탐색이 같은 시각에 동일한 자세를 내도록 프레임 간 잔여 오프셋을 넘기지 않는다.
        this.wristOffsets[hand].set(0, 0, 0);
      }
      else H.wrist.copy(lap);
    }

    // 상체의 준비와 이완은 악보 시각으로 정한다. 손가락과 오디오의 시간축은 건드리지 않는다.
    const motion = opts?.reducedMotion ? 0 : 1;
    const bar = P.barAt(Math.max(0, t));
    const bt = P.bars[bar], next = P.bars[bar + 1];
    const inBar = clamp((t - bt) / Math.max(0.01, (next ?? P.length) - bt), 0, 1);
    const phraseBars = Math.max(1, Math.round(exp.phraseBars));
    const phrasePos = ((bar % phraseBars) + inBar) / phraseBars;
    const breathe = Math.sin(phrasePos * Math.PI * 2) * 0.016 * exp.breath;
    const phraseLift = ss(phrasePos, 0.76, 0.92) * (1 - ss(phrasePos, 0.92, 1)) * exp.phraseLift;

    // 갑자기 바뀌는 셈여림 기호에도 몸은 앞뒤 0.2초 동안 부드럽게 반응한다.
    const level = (time: number) => {
      const a = Math.max(0, Math.floor(time * 5) / 5);
      return lerp(P.level(a), P.level(a + 0.2), ss(time, a, a + 0.2));
    };
    const lvl = level(t + 0.08);
    const dynLean =
      0.05 * clamp(lvl - 0.5, 0, 0.8) * exp.lean -
      (exp.lean > 1 ? 0.025 * clamp(0.55 - lvl, 0, 0.25) * (exp.lean - 1) : 0);
    const cresc = exp.crescendoLean > 0
      ? clamp((level(t + 0.35) - level(t - 0.35)) / 0.056, 0, 1) * exp.crescendoLean
      : 0;

    // 첫 숨에 가슴이 열리고, 마지막 울림을 들은 뒤 손이 내려갈 때 고개를 천천히 든다.
    const inhale = ss(t, -2.95, -1.62) * (1 - ss(t, -1.62, -0.15)) * motion;
    const tail = t - this.lastRelease;
    const listen = ss(tail, -0.25, 0.84) * (1 - ss(tail, 0.84, 3.65)) * motion;
    const lean = clamp(
      0.09 + dynLean + (breathe + cresc - phraseLift) * (1 - rest) - rest * 0.05 -
        0.034 * inhale + 0.046 * listen,
      0.008, 0.24,
    );

    // 큰 도약 때 고개가 90ms 앞서고 어깨는 조금 뒤따른다. 과거 프레임을 누적하지 않아
    // 느린 재생·일시 정지·즉시 탐색에서도 동일하다. 왼쪽 40%, 오른쪽 60%로 손 위치를 합친다.
    let look = 0, center = 0;
    for (let i = -4; i <= 4; i++) {
      const sample = t + i * 0.06;
      const left = this.paths[0].wristX(sample) - o.x;
      const right = this.paths[1].wristX(sample) - o.x;
      look += (left * 0.4 + right * 0.6) * Math.max(0, 3.5 - Math.abs(i - 1.5)) / 12;
      center += (left + right) * 0.5 * Math.max(0, 4 - Math.abs(i + 1)) / 16;
    }
    const focus = ss(t, -2.05, -0.55) * (1 - ss(tail, 0.6, 3.5));
    const cx = center * (1 - rest);
    // 연출 시점에서는 골반은 고정하고 악구를 타고 체중을 옮긴다. 첫 박에
    // 가라앉힌 어깨를 한숨 늦게 열어, 같은 박에 양쪽 팔이 함께 솟지 않게 한다.
    const playingArc = !exp.seatedJazz && opts?.directed && !opts.plain && !opts.reducedMotion
      ? (1 - rest) * ss(t, -.32, .84) * (1 - ss(tail, -.85, .30)) : 0;
    const cycle = phrasePos * Math.PI * 2;
    const settle = Math.cos(inBar * Math.PI * 2 - .38);
    const carry = jazz?.shoulders ?? playingArc * Math.sin(cycle - .64) * exp.sway;
    const rise = playingArc * (.006 * Math.cos(cycle + .44) - .003 * settle) * exp.breath;
    // 정면이 -Z이고 머리와 가슴 모두 뿌리의 직속 뼈다. 오른쪽을 향하려면 Y 회전은 음수다.
    pose.spine(
      lean + (greeting?.bend ?? 0) + (jazz?.lean ?? 0),
      -cx * 0.32 * exp.sway + (greeting?.turn ?? 0),
      -cx * 0.16 * exp.sway + (greeting?.tilt ?? 0) - (jazz?.roll ?? 0),
      .009 * inhale - .004 * listen + rise,
      jazz?.waist ?? .014 * carry,
      -.012 * playingArc * (Math.sin(cycle) + .42 * settle),
      weight,
    );
    // 다음 첫 박을 미리 준비하고, 악구 첫머리를 제외한 약박은 작게 풀어 준다.
    const accent = (i: number) => i % phraseBars === 0 ? 1 : 0.64;
    const nod = (accent(bar) * ss(t, bt - 0.16, bt) * (1 - ss(t, bt, bt + 0.32)) +
      (next === undefined ? 0 : accent(bar + 1) * ss(t, next - 0.16, next))) *
      0.05 * lvl * exp.nod * (1 - rest) * motion;
    const softBow = clamp((0.66 - lvl) / 0.3, 0, 1) * exp.softHeadBow * (1 - rest);
    // 마지막 화음을 놓은 다음 눈이 먼저 불빛을 찾고 뒤따라 턱을 든다.
    // 가로등까지의 각도(왼쪽 51°, 위로 18°) 중 마지막 몇 도는 홍채의 이동으로 채운다.
    const memory = opts?.memoryEnding && opts.ceremony && !opts.plain && !opts.reducedMotion && typeof this.look.portrait === 'number';
    // 29마디. 눈이 먼저 나비를 찾고 턱이 뒤따른다. 손이 이동하기 전에 건반으로 돌아온다.
    const waltz = opts?.butterfly && !opts.plain && !opts.reducedMotion && this.look.portrait === 'waltz';
    const measure = bar + 1 + inBar;
    const role = opts?.directed && !opts.plain && !opts.reducedMotion ? this.look.portrait : undefined;
    // 마디 진행률만 사용한다. 탐색 직후에도 눈길이 먼저 움직이고 목과 어깨는 천천히 따라간다.
    const phrase = (start: number, peak: number, hold: number, end: number) =>
      ss(measure, start, peak) * (1 - ss(measure, hold, end));
    let pitch = -.24, turn = .79, tilt = 0;
    let glance = 0, eyes = 0, close = 0, smile = 0;
    if (memory) {
      glance = ss(tail, .40, 1.62) * (1 - ss(tail, 2.48, 3.5));
      eyes = ss(tail, .24, .88) * (1 - ss(tail, 2.32, 3.08));
    } else if (waltz) {
      glance = phrase(29.06, 29.79, 30.16, 31.13);
      eyes = phrase(28.97, 29.47, 30.04, 30.78);
      pitch = .015; turn = -.16; smile = glance * .65;
    } else if (role === 'lamp') {
      close = phrase(28.96, 29.055, 29.39, 29.53);
      glance = phrase(28.94, 29.25, 29.42, 29.92);
      pitch = .022; turn = -.085; tilt = -.058; smile = glance * .45;
    } else if (role === 'bells' && !exp.seatedJazz) {
      eyes = phrase(9.05, 9.43, 9.94, 10.44);
      glance = phrase(9.12, 9.68, 10.04, 10.72);
      pitch = -.09; turn = .31; tilt = .045; smile = glance * .34;
    } else if (role === 'letter') {
      eyes = phrase(34.71, 34.99, 35.43, 35.87);
      glance = phrase(34.76, 35.12, 35.56, 36.07);
      pitch = .21; turn = -.44; tilt = -.075; smile = phrase(35, 35.47, 35.89, 36.46) * .78;
    } else if (role === 'window') {
      eyes = phrase(35.68, 36.07, 36.76, 37.2);
      glance = phrase(35.76, 36.26, 36.93, 37.55);
      pitch = -.14; turn = .49; tilt = -.088; smile = glance * .94;
    } else if (role === 'valse') {
      // 63마디 D6. 눈이 먼저 다 켜진 샹들리에를 찾고, 64마디 끝에서 건반으로 돌아온다.
      eyes = phrase(63.02, 63.38, 64.08, 64.62);
      glance = phrase(63.08, 63.56, 64.18, 64.9);
      pitch = -.12; turn = .3; tilt = .04; smile = glance * .52;
    }
    pose.headTurn(
      lerp(0.32 - rest * 0.12 + nod + softBow - 0.115 * inhale + 0.102 * listen - 0.065 * ss(tail, 1.6, 3.9) * motion + (greeting?.nod ?? 0), pitch, glance),
      lerp(-Math.atan(look * 1.2) * focus + (greeting?.glance ?? 0), turn, glance),
      (-cx * 0.1 * exp.sway + (breathe - phraseLift) * exp.headTilt + listen * 0.055) * motion + (greeting?.tilt ?? 0) + tilt * glance - (jazz?.head ?? 0),
    );

    if (greeting?.stand) {
      for (const name of ['pelvis', 'chest', 'neck', 'head']) pose.get(name).p.add(greeting.shift);
    }

    // 팔·손·손가락
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand];
      // 손목과 팔뚝이 같은 방향을 보도록 한 뒤 이 손등 기저에서 손가락 각을 잰다.
      const planned = poses[hand];
      const yaw = (planned?.yaw ?? 0) * (1 - rest);
      const f = V(Math.sin(yaw), lerp(Math.tan(planned?.pitch ?? 0), restPitch[hand], rest), -Math.cos(yaw)).normalize();
      const u = V(0, 1, 0)
        .addScaledVector(f, -f.y)
        .normalize()
        .applyAxisAngle(f, -(planned?.roll ?? 0) * (1 - rest));
      H.f.copy(f);
      H.u.copy(u);
      H.l.crossVectors(f, u).normalize();
      // 무릎으로 내려가는 길과 무릎 위에서 손바닥이 옷 속으로 들어가지 않게
      if (rest > 0) H.wrist.y = Math.max(H.wrist.y, this.palmClearance(H.wrist, f, u));
    }
    // Place the loaded fingers first, then lift free digits over nearby joints.
    const placed: PlacedFinger[] = [];
    const order = this.hands.flatMap((H, hand) =>
      Array.from({ length: 5 }, (_, i) => ({ H, i, tip: poses[hand]?.tips[i] })),
    );
    order.sort(
      (a, b) =>
        Number(b.tip?.midi !== undefined) - Number(a.tip?.midi !== undefined) ||
        (b.tip?.weight ?? 0) - (a.tip?.weight ?? 0),
    );
    for (const { H, i, tip } of order) this.contactFingers(pose, H, i, tip, rest, placed);

    this.corrections = [];
    if (!rest)
      for (const hand of [0, 1] as const) {
        const H = this.hands[hand],
          tips = poses[hand]?.tips;
        if (!tips) continue;
        let best = this.handQuality(pose, H, tips, placed);
        if (best < 0.000001) {
          continue;
        }
        const original = poses[hand]!.wrist.clone().sub(o),
          other = placed.filter((p) => p.side !== H.side);
        const fingers = order.filter((item) => item.H === H);
        let minPhi = 0;
        const place = (position: V3) => {
          H.wrist.copy(position);
          const result = other.slice();
          for (const { i, tip } of fingers) this.contactFingers(pose, H, i, tip, 0, result, minPhi);
          return result;
        };
        let chosen = H.wrist.clone();
        const offset = this.wristOffsets[hand];
        const front = H.f.clone(),
          normal = H.u.clone(),
          lateral = H.l.clone();
        let chosenPitch = 0,
          chosenRoll = 0;
        const orient = (pitch: number, roll: number) => {
          H.f.copy(front).applyAxisAngle(lateral, pitch);
          H.u.copy(normal).applyAxisAngle(lateral, pitch).applyAxisAngle(H.f, roll);
          H.l.crossVectors(H.f, H.u).normalize();
        };
        // 작은 보폭(0.7mm·2mm)으로 먼저 미세 보정해 사소한 잔차에서 베이크된 큰 보정(8~16mm)이나 4~10mm 점프로 튀지 않게 한다.
        const guide = this.wristTrack[Math.round(t * 120) * 2 + hand];
        let solved = false;
        const refineWrist = (steps: readonly number[]) => {
          for (const step of steps) {
            if (best < 0.000001) break;
            for (let pass = 0; pass < 2; pass++) {
              const before = best;
              for (const axis of ['y', 'z', 'x'] as const) {
                const start = chosen.clone();
                for (const sign of [-1, 1]) {
                  const trial = start.clone();
                  trial[axis] += sign * step;
                  const candidate = place(trial);
                  const score = this.handQuality(pose, H, tips, candidate) + 0.000025 * original.distanceTo(trial);
                  if (score < best) {
                    best = score;
                    chosen = trial;
                  }
                }
              }
              if (best < 0.000001 || before === best) break;
            }
            if (best < 0.000001) break;
          }
        };
        refineWrist([0.0007, 0.002]);
        if (best < 0.000001) solved = true;
        if (!solved && guide) {
          const shift = V(guide[0], guide[1], guide[2]);
          const seated = poses[hand]!.seated.wrist.clone().sub(o);
          const anchors = original.distanceTo(seated) < 0.012 ? [original, seated] : [original];
          orient(guide[3], guide[4]);
          minPhi = guide[5];
          for (const anchor of anchors) {
            const trial = anchor.clone().add(shift);
            const score = this.handQuality(pose, H, tips, place(trial));
            if (score <= guide[6] + 1e-7 && score < best && Math.abs(Math.atan2(H.f.x, -H.f.z)) <= Math.PI / 18 + 1e-10) {
              chosen = trial;
              best = score;
              chosenPitch = guide[3];
              chosenRoll = guide[4];
              solved = true;
              break;
            }
          }
          if (!solved) {
            orient(0, 0);
            minPhi = 0;
          }
        }
        if (!solved) refineWrist([0.004, 0.01, 0.02, 0.002, 0.0007]);
        // 옆 흰건반 모서리에 손끝이 조금 걸치면 마지막 0.7mm 보폭 안에서 한 번 더 맞춘다.
        // 〈볕이 접힌 편지〉 5마디처럼 양손이 모일 때 손목을 크게 꺾지 않는다.
        if (!solved && this.piece.reviewed && best < .0001) refineWrist([.00015, .00005]);
        if (!solved && !this.piece.reviewed && best > 0.0001) {
          minPhi = (-2 * Math.PI) / 180;
          const floating = this.handQuality(pose, H, tips, place(chosen));
          if (floating < best) best = floating;
          else minPhi = 0;
        }
        if (!solved && best > 0.0001) {
          for (const pitch of [0, 0.035, -0.035, 0.08, -0.08]) {
            for (const roll of [0, 0.035, -0.035, 0.08, -0.08]) {
              orient(pitch, roll);
              const yaw = Math.abs(Math.atan2(H.f.x, -H.f.z));
              if (yaw > Math.PI / 18) continue;
              const score = this.handQuality(pose, H, tips, place(chosen));
              if (score < best) {
                best = score;
                chosenPitch = pitch;
                chosenRoll = roll;
              }
              if (best < 0.000001) break;
            }
            if (best < 0.000001) break;
          }
          orient(chosenPitch, chosenRoll);
        }
        offset.copy(chosen).sub(original);
        placed.splice(0, placed.length, ...place(chosen));
        this.corrections[hand] = [
          offset.x,
          offset.y,
          offset.z,
          chosenPitch,
          chosenRoll,
          minPhi,
          this.handQuality(pose, H, tips, placed),
        ];
      }

    if (this.resting.length && !rest && motion) this.moveRestingFingers(pose, t, placed);

    // 팔꿈치 평면의 수평 방향은 손 방향을 부드럽게 따라간다(탐색 시 초기화).
    const resetElbow = !!greeting || !this.elbowReady || elapsed < 0 || elapsed > 0.25;
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand];
      const targetYaw = Math.atan2(H.f.x, -H.f.z);
      if (resetElbow) {
        this.elbowYaw[hand] = targetYaw;
        this.elbowYawVel[hand] = 0;
      } else if (elapsed > 0) {
        const omega = 22;
        const d = this.elbowYaw[hand] - targetYaw;
        const v = this.elbowYawVel[hand];
        const e = Math.exp(-omega * elapsed);
        const b = v + omega * d;
        this.elbowYaw[hand] = targetYaw + (d + b * elapsed) * e;
        this.elbowYawVel[hand] = (v - omega * b * elapsed) * e;
      }
      // 손마다 타건을 준비할 때 팔을 열고 무게가 실리면 모은다. 손등 방향과
      // 접촉점은 그대로 두고, 전완의 회전만 손목 편위 한도 안에서 바꾼다.
      const sweep = (poses[hand]?.armSweep ?? 0) * motion * (1 - rest);
      const yaw = this.elbowYaw[hand] - H.side * 0.046 * clamp(exp.sway, 0, 1.4) * sweep;
      const S = pose.shoulder(H.side);
      // 쇄골 바깥쪽이 팔의 준비 동작에 따라 들리고, 체중이 실리는 쪽은
      // 앞으로 나간다. 이후 IK는 원래 손목과 손끝을 목표로 팔꿈치만 다시 푼다.
      S.y += playingArc * .006 * sweep - H.side * .005 * carry;
      S.z += playingArc * .003 * sweep - H.side * .008 * carry;
      if (greeting?.stand) {
        S.add(greeting.shift);
        lowerArms(pose.t, H, greeting, S);
      }
      const E = playingElbow(S, H.wrist, V(Math.sin(yaw), 0, -Math.cos(yaw)), targetYaw);
      const wave = hand === 1 && greeting?.wave;
      if (wave) {
        const before = H.wrist.clone();
        const rotation = waveToAudience(H, wave, greeting.swing);
        // 손을 드는 동안 전완이 세워진다. 건반과 평행한 평면 대신 몸 바깥으로 팔꿈치를 푼다.
        const pole = E.clone().sub(S).normalize().lerp(V(.44, -1, .65), wave);
        E.copy(solveElbow(S, H.wrist, UPPER, FORE, pole));
        for (const digit of digits.R) for (const joint of digit.segments) {
          const bone = pose.get(joint.name);
          bone.p.sub(before).applyMatrix4(rotation).add(H.wrist);
          bone.dir.transformDirection(rotation);
          bone.up.transformDirection(rotation);
        }
      }
      pose.arm(H.side, S, E, H.wrist, H.f, H.u);
      if (wave) pose.fingersRest(H.side, wave);
    }
    this.elbowReady = true;

    for (const p of placed) this.priorTips.set(p.side + '/' + p.finger, p.joints[2]);

    // 70ms에 걸쳐 감고 잠깐 멈춘 뒤 125ms에 걸쳐 뜬다. 시작과 마지막 여운에는 천천히 눈을 감는다.
    let blink = opts?.ceremony
      ? ss(tail, 0.4, 1.2) * (1 - ss(tail, 2.25, 2.95))
      : Math.max(1 - ss(t, -2.65, -1.95), ss(rest, 0.35, 0.97) * ss(t, 0, 1));
    if (memory) blink = ss(tail, 0.04, 0.25) * (1 - ss(tail, 0.32, 0.59));
    const expressive = !opts?.reducedMotion && !opts?.plain;
    if (expressive) {
      for (const time of this.blinkTimes) {
        if (time > t + 0.07) break;
        const delta = t - time;
        if (delta < 0.15) blink = Math.max(blink, ss(delta, -0.07, 0) * (1 - ss(delta, 0.025, 0.15)));
      }
    }
    // 짧은 음표마다 표정을 바꾸지 않고 셈여림과 다음 악구를 내다본다.
    // 입장·퇴장 동작에서는 눈을 뜨고 인사할 때만 가볍게 미소를 보인다.
    const playing = expressive ? ss(t, 0, 1.2) * (1 - ss(tail, -1.6, 0.25)) : 0;
    const phraseEnd = ss(phrasePos, 0.72, 0.94) * (1 - ss(phrasePos, 0.94, 1));
    const rising = playing ? ss(level(t + 0.45) - level(t - 0.45), 0, 0.095) : 0;
    const effort = playing * (0.64 * ss(lvl, 0.54, 1.06) + 0.36 * rising) * (1 - 0.65 * phraseEnd);
    const afterglow = exp.seatedJazz ? greeting?.smile ?? 0 : ss(tail, -1.65, 1.1) * (1 - ss(tail, 3.8, 5.45));
    const release = playing * (0.24 * (1 - ss(lvl, 0.46, 0.79)) + 0.40 * phraseEnd);
    const breath = ss(t, -1.76, -1.14) * (1 - ss(t, -1.14, -0.26)) + playing * phraseEnd * 0.65;
    if (expressive) this.setExpression(Math.max(blink, close), effort, Math.max(release, afterglow, smile), breath, look, focus, eyes);
    else this.setExpression(0, 0, 0, 0);

    this.applyPose(pose);

    // 3D 코믹 보조 효과: 손끝-건반 접촉 그림자, 빠른 손 가장자리 색 어긋남·동작선(기존 HandPath 표본 재사용)
    if (this.comic) {
      const plain = !!opts?.plain;
      const reducedMotion = !!opts?.reducedMotion;
      if (this.keyShadows) {
        this.keyShadows.mesh.position.copy(o).negate();
        let count = 0;
        for (const hand of [0, 1] as const) {
          const tips = poses[hand]?.tips;
          if (!tips) continue;
          for (let i = 0; i < 5; i++) {
            const tip = tips[i];
            if (tip && tip.midi !== undefined && tip.weight > 0.45) {
              const contact = this.contacts[count++];
              contact.midi = tip.midi;
              contact.x = tip.point.x;
              contact.z = tip.point.z;
              contact.pressure = tip.pressure;
            }
          }
        }
        this.keyShadows.update(this.contacts, rest, plain, count);
      }

      if (this.motionLines) {
        const enabled = !plain && !reducedMotion && rest < 0.1;
        if (enabled) {
          this.motionLines.group.position.copy(o).negate();
          for (const hand of [0, 1] as const) {
            const sample = this.motionSamples[hand];
            sample.wrist.copy(this.hands[hand].wrist).add(o);
            const planned = poses[hand];
            if (planned) sample.velocity.copy(planned.velocity);
            else sample.velocity.set(0, 0, 0);
          }
        }
        this.motionLines.update(this.motionSamples, enabled, rest);
      }
    }
  }

  // Residual in metres across the rigid pad, key footprint and free phalanges.
  // A wrist correction must keep every already loaded finger in contact.
  private handQuality(pose: Pose, H: HandRig, tips: (FingerTarget | undefined)[], placed: PlacedFinger[]) {
    const o = this.root.position;
    let cost = 0;
    for (const [i, digit] of digits[H.side > 0 ? 'R' : 'L'].entries()) {
      const tip = tips[i],
        midi = tip?.midi,
        held = midi !== undefined;
      const center = held ? keyX(midi) : 0;
      const black = held && isBlack(midi);
      const name = digit.segments[2].name,
        at = pose.get(name),
        tx = V().crossVectors(at.dir, at.up);
      const p = at.p.clone().add(o).addScaledVector(at.dir, digit.contactLength);
      let inside = Infinity,
        gap = Infinity,
        penetration = 0;
      const dst = !held ? tip?.destination : undefined;
      const dstP = dst !== undefined ? tip!.pressure : 0;
      const dstBlack = dst !== undefined && isBlack(dst);
      const dstX = dst !== undefined ? keyX(dst) : 0;
      const obstacle = (x: number, y: number, z: number) => {
        if (z < -0.15 || z > 0) return;
        if (!held) {
          const onDstWhite = dst !== undefined && !dstBlack && dstP > 0 && Math.abs(x - dstX) <= WW / 2 + 0.0008;
          const whiteTop = onDstWhite ? keySurface(dst!, z, dstP) - 0.0004 : KEY_TOP;
          penetration = Math.max(penetration, Math.min(whiteTop - y, -z, z + 0.15));
        }
        if (z >= -0.055) return;
        for (const k of blackCenters[Math.round(x / WW) + 26] ?? []) {
          if (black && Math.abs(k - center) < 0.0001) continue;
          const isDstKey = dst !== undefined && dstBlack && dstP > 0 && Math.abs(k - dstX) < 0.0001;
          const blackTop = isDstKey ? keySurface(dst!, z, dstP) : KEY_TOP + 0.018;
          penetration = Math.max(
            penetration,
            Math.min(BW / 2 - Math.abs(k - x), blackTop - y, -0.055 - z, z + 0.15),
          );
        }
      };
      if (!held) {
        const pip = pose.get(digit.segments[1].name).p.clone().lerp(at.p, 0.5).add(o);
        obstacle(pip.x, pip.y, pip.z);
        obstacle(at.p.x + o.x, at.p.y + o.y, at.p.z + o.z);
      }
      for (const v of this.pads.get(name)!) {
        const x = p.x + v.x * tx.x + v.y * at.dir.x + v.z * at.up.x;
        const y = p.y + v.x * tx.y + v.y * at.dir.y + v.z * at.up.y;
        const z = p.z + v.x * tx.z + v.y * at.dir.z + v.z * at.up.z;
        obstacle(x, y, z);
        if (!held) continue;
        let edge = Math.max(
          Math.abs(x - center) - (black ? BW * 0.41 : WW / 2 - 0.0006),
          -0.15 - z,
          z - (black ? -0.059 : 0),
        );
        if (!black && z < -0.055)
          for (const n of [midi - 1, midi + 1]) if (isBlack(n)) edge = Math.max(edge, BW / 2 - Math.abs(x - keyX(n)));
        inside = Math.min(inside, edge);
        if (edge <= 0) gap = Math.min(gap, y - keySurface(midi, z, tip!.pressure));
        if (!black && z < 0 && z > -0.15)
          penetration = Math.max(
            penetration,
            Math.min(Math.abs(x - center) - WW / 2 - 0.0006, KEY_TOP - y - 0.00085, -z, z + 0.15),
          );
      }
      if (held)
        cost += Math.max(0, inside + 0.00005) * 8 + (isFinite(gap) ? Math.max(0, Math.abs(gap) - 0.00009) * 5 : 0.001);
      cost += penetration * (held && !this.piece.reviewed ? 0 : 1);
      const previous = this.priorTips.get(H.side + '/' + i);
      if (previous && Number.isFinite(this.maxTravel)) {
        const end = at.p.clone().addScaledVector(at.dir, digit.segments[2].length);
        cost += 0.65 * Math.max(0, end.distanceTo(previous) - this.maxTravel);
      }
    }
    for (let j = 0; j < placed.length; j++)
      for (const b of placed.slice(j + 1)) {
        const a = placed[j];
        if (b.side !== H.side && a.side !== H.side) continue;
        cost += Math.max(0, 0.01604 - a.joints[2].distanceTo(b.joints[2]));
      }
    return cost;
  }

  // Calibrate the common chord pose at both ends of key travel using the actual
  // WebXR pad vertices. The performance baker shares this path with new chords.
  private seatChord(frame: HandFrame, hand: 0 | 1) {
    const model = digits[hand ? 'R' : 'L'];
    const original = frame.wrist.clone();
    const v = [original.x, original.y, original.z, frame.pitch, frame.roll, frame.yaw];
    const bounds = [
      [v[0] - 0.035, v[0] + 0.035],
      [KEY_TOP + 0.023, KEY_TOP + 0.091],
      [v[2] - 0.06, v[2] + 0.06],
      [0, 0.42],
      [-0.36, 0.36],
      [-Math.PI / 18, Math.PI / 18],
    ];
    function fit(this: Pianist, q: number[]) {
      const f = V(Math.sin(q[5]) * Math.cos(q[3]), Math.sin(q[3]), -Math.cos(q[5]) * Math.cos(q[3]));
      const u = V(0, 1, 0).addScaledVector(f, -f.y).normalize().applyAxisAngle(f, -q[4]),
        l = V().crossVectors(f, u);
      const H: HandRig = { side: hand ? 1 : -1, f, u, l, wrist: V(q[0], q[1], q[2]) };
      let loss = 0;
      for (const pressure of [0, 1]) {
        const pose = new Pose(),
          placed: PlacedFinger[] = [];
        const order = [0, 1, 2, 3, 4].sort((a, b) => Number(!!frame.targets[b]) - Number(!!frame.targets[a]));
        for (const i of order) {
          const target = frame.targets[i],
            midi = target?.note.midi,
            black = midi !== undefined && isBlack(midi);
          const center = midi === undefined ? 0 : keyX(midi);
          const tip = target && {
            ...target,
            weight: 1,
            midi,
            pressure,
            point: V(target.x, keySurface(midi!, target.z, pressure), target.z),
          };
          this.contactFingers(pose, H, i, tip, 0, placed);
          const digit = model[i],
            name = digit.segments[2].name,
            at = pose.get(name);
          const tx = V().crossVectors(at.dir, at.up);
          const pad = this.pads.get(name)!;
          let outside = Infinity,
            neighbor = 0,
            gap = Infinity,
            fallback = Infinity;
          for (const pt of pad) {
            const p = at.p
              .clone()
              .addScaledVector(tx, pt.x)
              .addScaledVector(at.dir, pt.y + digit.contactLength)
              .addScaledVector(at.up, pt.z);
            if (midi !== undefined) {
              let edge = Math.max(
                Math.abs(p.x - center) - (black ? BW * 0.41 : WW / 2 - 0.0006),
                -0.15 - p.z,
                p.z - (black ? -0.059 : 0),
              );
              if (!black && p.z < -0.055)
                for (const k of [midi - 1, midi + 1])
                  if (isBlack(k)) edge = Math.max(edge, BW / 2 - Math.abs(p.x - keyX(k)));
              const dy = p.y - keySurface(midi, p.z, pressure);
              outside = Math.min(outside, edge);
              fallback = Math.min(fallback, Math.abs(dy));
              if (edge <= 0) gap = Math.min(gap, dy);
              if (!black && p.z >= -0.15 && p.z < 0 && p.y < KEY_TOP - 0.0003)
                neighbor = Math.max(neighbor, Math.abs(p.x - center) - WW / 2 - 0.0002);
            }
            if (!black && p.y < KEY_TOP + 0.0182 && p.z < -0.0545 && p.z > -0.1505) {
              for (const x of blackCenters[Math.round(p.x / WW) + 26] ?? [])
                neighbor = Math.max(
                  neighbor,
                  Math.min(BW / 2 + 0.0003 - Math.abs(x - p.x), -0.0545 - p.z, p.z + 0.1505, KEY_TOP + 0.0182 - p.y),
                );
            }
          }
          if (midi !== undefined)
            loss +=
              900 * Math.max(0, outside + 0.0015) ** 2 +
              8 * Math.max(0, (Number.isFinite(gap) ? Math.abs(gap) : fallback) - 0.00008) ** 2;
          loss += 12 * neighbor ** 2;
        }
        for (const a of placed)
          for (const b of placed)
            if (a.finger < b.finger) {
              const distance = a.joints[2].distanceTo(b.joints[2]);
              loss += 3 * Math.max(0, 0.0165 - distance) ** 2;
            }
      }
      return loss;
    }
    let best = fit.call(this, v);
    if (best < 0.00000005) return;
    const initial = v.slice();
    // 작은 보폭(1.5mm·3mm)을 먼저 시도해 사소한 잔차에서 6mm씩 불필요하게 손목이 어긋나지 않게 한다.
    for (const step of [0.0015, 0.003, 0.006, 0.003, 0.0015, 0.00075, 0.000375, 0.0001875]) {
      for (let pass = 0; pass < 4; pass++) {
        const before = best;
        for (let k = 0; k < v.length; k++) {
          const old = v[k],
            delta = k < 3 ? step : step * 12;
          let pick = old;
          for (const sign of [-1, 1]) {
            v[k] = clamp(old + sign * delta, bounds[k][0], bounds[k][1]);
            const score =
              fit.call(this, v) +
              0.001 * v.reduce((sum, p, j) => sum + ((p - initial[j]) * (j < 3 ? 1 : 0.05)) ** 2, 0);
            if (score < best) {
              best = score;
              pick = v[k];
            }
          }
          v[k] = pick;
        }
        if (best === before || best < 0.00000005) break;
      }
      if (best < 0.00000005) break;
    }
    frame.wrist.set(v[0], v[1], v[2]);
    frame.pitch = v[3];
    frame.roll = v[4];
    frame.yaw = v[5];
  }

  /** 마지막 10mm의 실제 표면 정점을 손끝 뼈의 좌표로 보관한다. */
  private measurePad(geometry: THREE.BufferGeometry, name: string, length: number, surface: number) {
    const index = this.rig.i(name);
    const vertices: V3[] = [];
    const { position, skinIndex, skinWeight } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== index || skinWeight.getX(i) < 0.999) continue;
      const v = V().fromBufferAttribute(position, i).applyMatrix4(this.skeleton.boneInverses[index]);
      if (v.y >= surface - 0.01 - 1e-7) {
        v.y -= length;
        vertices.push(v);
      }
    }
    this.pads.set(name, vertices);
  }

  /** 무릎(허벅지·긴 치마 무릎판) 윗면 높이(뿌리 좌표 x, z). 그 아래에 아무것도 없으면 -Infinity */
  private lapTop(x: number, z: number) {
    let top = -Infinity;
    // 축을 따라 t(0…1)인 곳의 단면 타원 윗면. 축 끝을 넘으면 끝 단면을 둥글게 닫는다(무릎머리, 무릎 앞 치마 자락)
    const tube = (a: V3, b: V3, ring: (t: number) => { rx: number; ry: number }, cap: number) => {
      const ax = b.x - a.x,
        az = b.z - a.z,
        flat = Math.hypot(ax, az);
      const t = ((x - a.x) * ax + (z - a.z) * az) / (flat * flat);
      if (t < 0) return;
      const { rx, ry } = ring(Math.min(t, 1));
      const side = Math.abs((x - a.x) * az - (z - a.z) * ax) / flat;
      const past = t > 1 ? ((t - 1) * flat) / cap : 0;
      const q = (side / rx) ** 2 + past * past;
      if (q >= 1) return;
      const y = lerp(a.y, b.y, Math.min(t, 1));
      top = Math.max(top, y + (ry * Math.sqrt(1 - q) * a.distanceTo(b)) / flat);
    };
    for (const { hip, knee } of this.legs) {
      const len = hip.distanceTo(knee);
      tube(hip, knee, (t) => {
        const [rx, ry] = legProfile(t * len);
        return { rx, ry };
      }, legProfile(len)[1]);
    }
    if (this.skirtKnee) {
      const knee = this.skirtKnee;
      tube(skirtLap(0, knee).c, skirtLap(1, knee).c, (t) => skirtLap(t, knee), SKIRT_FALL);
    }
    return top;
  }

  /** (x, z) 둘레 r 안에서 가장 높은 무릎 윗면: 손끝 살은 뼈 끝보다 넓게 퍼져 허벅지 옆 비탈에 걸친다 */
  private lapTopNear(x: number, z: number, r: number) {
    let top = this.lapTop(x, z);
    for (let k = 0; k < 8; k++) top = Math.max(top, this.lapTop(x + r * Math.cos((k * Math.PI) / 4), z + r * Math.sin((k * Math.PI) / 4)));
    return top;
  }

  /** 손목이 w에 있고 손등이 f(손끝 쪽)·u(손등 쪽)를 볼 때, 손바닥 아랫면이 무릎 윗면에 닿지 않는 가장 낮은 손목 높이.
   *  손바닥 아래에 무릎이 없으면 -Infinity */
  private palmClearance(w: V3, f: V3, u: V3) {
    const l = V().crossVectors(f, u).normalize();
    const p = V();
    let need = -Infinity;
    for (const [along, depth] of PALM)
      for (const s of [-PALM_HALF, 0, PALM_HALF]) {
        p.copy(w).addScaledVector(f, along).addScaledVector(u, -depth).addScaledVector(l, s);
        const top = this.lapTop(p.x, p.z);
        if (Number.isFinite(top)) need = Math.max(need, top + LAP_CLEAR + (w.y - p.y));
      }
    return need;
  }

  /** 목표를 포함하는 평면에서 세 마디를 푼다. 엄지의 첫 마디는 손허리뼈다. */
  private contactFingers(
    pose: Pose,
    H: HandRig,
    i: number,
    tip: FingerTarget | undefined,
    rest: number,
    placed: PlacedFinger[],
    minPhi = 0,
  ) {
    const { f, u, l, side, wrist } = H;
    const s = side > 0 ? 'R' : 'L';
    if (this.resting.length) this.freeArches.delete(side + '/' + i);
    const thumbLift = rest ? 0 : tip?.thumbLift ?? 0;
    const leavingBlack = thumbLift > 0 && tip?.destination !== undefined && isBlack(tip.destination);
    // 해제 구간에서는 손허리손목관절에 허용한 3°의 신전 여유까지 쓴다.
    if (thumbLift) minPhi = -THREE.MathUtils.degToRad(3) * thumbLift;

    const digit = digits[s][i],
      { root, segments, contactLength: c } = digit;
    const a = segments[0].length,
      b = segments[1].length;
    const base = wrist.clone().addScaledVector(f, root.y).addScaledVector(l, root.x).addScaledVector(u, root.z);
    // Forward kinematics of the lifted arch. Raise it from the MCP when
    // the wrist plays low over the black keys, preserving both joint bends.
    const restingAngles = [0.02, 0.72, 1.21];
    const lengths = [a, b, c];
    const reach = lengths.reduce((sum, length, j) => sum + length * Math.cos(restingAngles[j]), 0);
    const drop = lengths.reduce((sum, length, j) => sum + length * Math.sin(restingAngles[j]), 0);
    const relaxed = base
      .clone()
      .addScaledVector(f, i ? reach : 0.046)
      .addScaledVector(l, i ? 0 : -side * 0.055)
      .addScaledVector(u, i ? -drop - 0.006 : -0.008);
    relaxed.y = lerp(Math.max(relaxed.y, KEY_TOP + 0.03 - this.root.position.y), relaxed.y, rest);
    // 무릎 위에서는 늘어진 손끝도 허벅지(치마) 윗면에 얹힌다
    if (rest > 0) relaxed.y = Math.max(relaxed.y, this.lapTopNear(relaxed.x, relaxed.z, TIP_REACH) + TIP_PAD);
    const surface = relaxed.sub(base);
    if (tip) {
      const target = tip.point.clone().sub(this.root.position).sub(base);
      const weight = tip.weight * (1 - rest);
      const y = lerp(surface.y, target.y, weight);
      surface.lerp(target, 1 - (1 - weight) ** 2);
      surface.y = y;
      if (i && tip.midi === undefined) {
        // During travel, a world-space key can slide underneath its knuckle.
        // Keep the fingertip ahead of it until the wrist is ready to strike.
        const ahead = lerp(reach, 0.015, weight ** 2);
        surface.addScaledVector(f, Math.max(0, ahead - surface.dot(f)));
      }
    }
    const pad = this.pads.get(i ? `f${i}2${s}` : 't2' + s)!;
    const forward = V(),
      dir = V(),
      up = V(),
      lateral = V();
    let phi = 0,
      bend = 0,
      thickness = 0.006;
    const active = tip?.midi;
    const limit = THREE.MathUtils.degToRad(6);
    const [minYaw, maxYaw] = i && active === undefined ? [-limit, limit] : yawLimits[i];
    const destination = active ?? tip?.destination;
    let fitted: number[] | undefined;
    if (tip && destination !== undefined && tip.weight > 0) {
      const goal =
        active !== undefined
          ? tip
          : {
              ...tip,
              midi: destination,
              point: V(tip.point.x, keySurface(destination, tip.point.z, tip.pressure), tip.point.z),
            };
      const worldBase = base.clone().add(this.root.position);
      const key = [
        ...worldBase.toArray(),
        ...f.toArray(),
        ...u.toArray(),
        destination,
        ...goal.point.toArray(),
        tip.bend,
        tip.yaw,
        minPhi,
      ].join(',');
      const name = segments[2].name;
      const cached = this.angleCache.get(name);
      if (cached?.key === key) fitted = cached.angles;
      else {
        fitted = contactAngles(worldBase, f, l, u, side, i, a, b, c, goal, pad, segments[2].roll, minPhi);
        this.angleCache.set(name, { key, angles: fitted });
      }
    }
    const d = V();
    // 관절을 굽히면 건반에 닿는 정점도 바뀐다. 먼저 각도를 구하고 살 두께를 보정한다.
    for (let pass = 0; pass < 6; pass++) {
      d.copy(surface);
      d.y += thickness * (1 - rest);
      const weight = (1 - rest) * (tip?.weight ?? 0);
      const travel = active === undefined ? THREE.MathUtils.smootherstep(weight, 0.57, 1) : weight;
      const rawYaw = fitted?.[0] ?? tip?.yaw ?? (i ? 0 : -0.9);
      // 자유 엄지(active === undefined)는 원거리 접촉 해(fitYaw)로 꺾이지 않도록 계획 각도(tip.yaw)에서 travel로 연속 수렴한다.
      const targetYaw = i ? rawYaw : active === undefined && tip ? lerp(tip.yaw, rawYaw, travel) : rawYaw;
      // 엄지가 흑건반 앞쪽을 향할 때는 내려오기 전에 먼저 가장자리를 벗어난다.
      const yawWeight = leavingBlack && tip!.yaw > -0.9 ? weight ** 4 : weight;
      const yaw = lerp(i ? 0 : -0.9, i ? clamp(targetYaw, minYaw, maxYaw) : targetYaw, yawWeight);
      forward
        .copy(f)
        .multiplyScalar(Math.cos(yaw))
        .addScaledVector(l, side * Math.sin(yaw));
      const rawBend = fitted?.[1] ?? tip?.bend ?? 0.65;
      // 공중 준비 중(active === undefined, pressure === 0)에는 목표 화음 자체가 40° 이상 굽어 있다면 불필요하게 40° 아래로 펴지지 않게 유지하되,
      // 실제 타건·해제 중 건반이 눌려 움직이는 구간(pressure > 0)에는 접촉 굴곡과 연속되도록 자연스럽게 해제한다.
      const archFloor =
        active === undefined && i ? Math.min(tip?.bend ?? (40 * Math.PI) / 180, (40 * Math.PI) / 180) * (1 - (tip?.pressure ?? 0)) : 0;
      bend = lerp(i ? (40 * Math.PI) / 180 : 0.38, Math.max(rawBend, archFloor), travel);
      const solve = (bend: number) => {
        const along = a + b * Math.cos(bend) + c * Math.cos(1.7 * bend),
          down = b * Math.sin(bend) + c * Math.sin(1.7 * bend);
        const radius = Math.hypot(along, down);
        return (
          Math.atan2(forward.y, u.y) +
          Math.asin(clamp(-d.y / (radius * Math.hypot(forward.y, u.y)), -1, 1)) -
          Math.atan2(down, along)
        );
      };
      let ideal = solve(bend);
      if ((rest > 0 || thumbLift) && ideal < minPhi) {
        // 손허리 관절을 더 젖힐 수 없으면 굽힌 관절을 펴서 목표 높이를 지킨다.
        let lo = 0,
          hi = bend;
        for (let k = 0; k < 14; k++) {
          const mid = (lo + hi) / 2;
          if (solve(mid) < minPhi) hi = mid;
          else lo = mid;
        }
        bend = lerp(bend, lo, thumbLift || rest);
        ideal = solve(bend);
      }
      phi = clamp(ideal, minPhi, i ? 1.12 : 0.95);
      if (pass === 5) break;
      const angle = phi + 1.7 * bend;
      dir.copy(forward).multiplyScalar(Math.cos(angle)).addScaledVector(u, -Math.sin(angle));
      up.copy(u).multiplyScalar(Math.cos(angle)).addScaledVector(forward, Math.sin(angle));
      up.applyAxisAngle(dir, segments[2].roll);
      lateral.crossVectors(dir, up);
      thickness = 0;
      for (const v of pad) thickness = Math.max(thickness, -(v.x * lateral.y + v.y * dir.y + v.z * up.y));
    }
    if (!rest && active !== undefined) {
      // At the edge of a key the lowest pad vertex may lie beyond the
      // keycap. Settle the vertices above its actual moving top.
      const x = keyX(active),
        black = isBlack(active),
        half = black ? BW * 0.41 : WW / 2 - 0.0006;
      for (let pass = 0; pass < 12; pass++) {
        const distal = phi + 1.7 * bend;
        const length = a * Math.cos(phi) + b * Math.cos(phi + bend) + c * Math.cos(distal);
        const drop = a * Math.sin(phi) + b * Math.sin(phi + bend) + c * Math.sin(distal);
        const end = base.clone().add(this.root.position).addScaledVector(forward, length).addScaledVector(u, -drop);
        dir.copy(forward).multiplyScalar(Math.cos(distal)).addScaledVector(u, -Math.sin(distal));
        up.copy(u)
          .multiplyScalar(Math.cos(distal))
          .addScaledVector(forward, Math.sin(distal))
          .applyAxisAngle(dir, segments[2].roll);
        lateral.crossVectors(dir, up);
        let gap = Infinity;
        for (const v of pad) {
          const px = end.x + v.x * lateral.x + v.y * dir.x + v.z * up.x;
          const pz = end.z + v.x * lateral.z + v.y * dir.z + v.z * up.z;
          const py = end.y + v.x * lateral.y + v.y * dir.y + v.z * up.y;
          if (Math.abs(px - x) > half || pz < -0.15 || pz > (black ? -0.059 : 0)) continue;
          if (
            !black &&
            pz < -0.055 &&
            [active - 1, active + 1].some((k) => isBlack(k) && Math.abs(px - keyX(k)) < BW / 2)
          )
            continue;
          gap = Math.min(gap, py - keySurface(active, pz, tip!.pressure));
        }
        if (!Number.isFinite(gap) || Math.abs(gap) < 0.000055) break;
        const leverMcp = Math.max(0.015, length * u.y + drop * forward.y);
        const nextPhi = phi + clamp(gap / leverMcp, -0.16, 0.16);
        if (nextPhi < minPhi) {
          const lever = b * Math.cos(phi + bend) + 1.7 * c * Math.cos(distal);
          bend = Math.max(
            0,
            bend + clamp(((nextPhi - minPhi) * Math.max(0.02, length)) / Math.max(0.01, lever), -0.18, 0),
          );
        }
        if (nextPhi > (i ? 1.12 : 0.95)) {
          const lever =
            b * (u.y * Math.cos(phi + bend) + forward.y * Math.sin(phi + bend)) +
            1.7 * c * (u.y * Math.cos(distal) + forward.y * Math.sin(distal));
          if (Math.abs(lever) > 0.001)
            bend = clamp(bend + clamp(gap / lever, -0.12, 0.12), 0, ((i ? 85 : 62) * Math.PI) / 180);
        }
        phi = clamp(nextPhi, minPhi, i ? 1.12 : 0.95);
      }
    }
    let dipBend = 0.7 * bend;
    if (active === undefined && !rest) {
      const yaw = Math.atan2(side * forward.dot(l), forward.dot(f));
      const seed = [yaw, phi, bend, dipBend];
      if (leavingBlack && thumbLift < 1) {
        // 아래로 굽히기 전에 현재 손목에서 충돌 없는 중립 아치의 방향을 미리 구한다.
        // 이전 프레임과 무관하게 옆면·앞면 사이의 같은 경로로 내려온다.
        const neutral = freeArch(
          H, i, base, undefined, [-0.9, 0, 0.38, 0.38 * 0.7], 0, placed, pad, this.root.position, undefined, Infinity,
        );
        seed[0] = lerp(yaw, clamp(neutral[0], -1.05, -0.75), ss(1 - thumbLift, 0, 0.7));
      }
      if (this.piece.reviewed && guideFreeFinger(this.piece.title, this.lastTime, segments[2].name, seed)) {
        if (i) seed[0] = clamp(seed[0], -limit, limit);
        else minPhi = -THREE.MathUtils.degToRad(3);
      }
      const planned = seed.slice();
      const angles = freeArch(
        H,
        i,
        base,
        tip,
        seed,
        minPhi,
        placed,
        pad,
        this.root.position,
        this.priorTips.get(side + '/' + i),
        this.maxTravel,
      );
      if (angles[0] !== yaw)
        forward
          .copy(f)
          .multiplyScalar(Math.cos(angles[0]))
          .addScaledVector(l, side * Math.sin(angles[0]));
      [, phi, bend, dipBend] = angles;
      if (this.resting.length) this.freeArches.set(side + '/' + i, {
        base, tip, angles: angles.slice(), minPhi,
        dodge: Math.max(...angles.map((x, j) => Math.abs(x - planned[j]))),
      });
    }
    placed.push({ side, finger: i, joints: this.placeDigit(pose, H, i, base, forward, [phi, bend, dipBend]) });
  }

  /** 뿌리와 굽힘각으로 세 마디를 놓고 마디 끝의 위치를 돌려준다. */
  private placeDigit(pose: Pose, H: HandRig, i: number, base: V3, forward: V3, [phi, bend, dipBend]: number[]) {
    const { segments, contactLength: c } = digits[H.side > 0 ? 'R' : 'L'][i];
    const at = base.clone();
    const angles = [phi, phi + bend, phi + bend + dipBend];
    const joints: V3[] = [];
    [segments[0].length, segments[1].length, c].forEach((length, j) => {
      const angle = angles[j];
      const dir = forward.clone().multiplyScalar(Math.cos(angle)).addScaledVector(H.u, -Math.sin(angle));
      const up = H.u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(forward, Math.sin(angle));
      pose.set(segments[j].name, at.clone(), dir, up.applyAxisAngle(dir, segments[j].roll));
      joints.push(at.clone().addScaledVector(dir, segments[j].length));
      at.addScaledVector(dir, length);
    });
    return joints;
  }

  /**
   * 손목과 누르는 손가락을 정한 뒤 쉬는 손가락만 움직인다. 그래서 타건·손목·팔은 이 단계가 없을 때와 같다.
   * 원래 자세는 이미 충돌 검사를 거쳤으므로, 닿을 때는 새 자세를 찾지 않고 원래 자세 쪽으로 물러난다.
   */
  private moveRestingFingers(pose: Pose, t: number, placed: PlacedFinger[]) {
    // 첫 음 앞과 마지막 음 뒤에는 손을 무릎으로 옮기기 전에 원래 자세로 돌아온다.
    const presence = ss(t, -0.25, 0.35) * (1 - ss(t, this.lastRelease + 0.1, this.lastRelease + 0.8));
    const amount = this.expression.restingFingers! * presence;
    if (!amount) return;
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand], s = H.side > 0 ? 'R' : 'L';
      const offsets = this.resting[hand].sample(t);
      // 손을 옮기는 동안에는 손가락을 모아 들어, 지나가는 검은건반 위로 처지지 않게 한다.
      // 순간 속도는 프레임마다 크게 바뀌므로 앞뒤 0.28초 동안 옮긴 거리(m)로 본다.
      const x = [-0.14, -0.07, 0, 0.07, 0.14].map((d) => this.paths[hand].wristX(t + d));
      const travel = x.slice(1).reduce((sum, v, k) => sum + Math.abs(v - x[k]), 0);
      const droop = lerp(1, 0.25, ss(travel, 0.01, 0.09));
      for (let i = 0; i < 5; i++) {
        const own = placed.find((p) => p.side === H.side && p.finger === i);
        const arch = this.freeArches.get(H.side + '/' + i);
        // 건반을 누르는 손가락은 자유 자세가 기록되지 않는다.
        if (!own || !arch) continue;
        // 건반이나 옆 손가락을 피해 이미 자세를 바꾼 손가락에는 움직임을 더하지 않는다.
        const share = amount * (1 - (arch.tip?.weight ?? 0)) * (1 - ss(arch.dodge, 0, 0.08));
        const [yaw, phi, bend, dip] = arch.angles;
        // 약한 음은 건반 가까이에서 누른다. 손끝과 건반 사이의 거리에 비례하므로 닿는 순간에는 0이 된다.
        const end = own.joints[2], midi = offsets[i].midi, near = presence * (this.expression.touch ?? 0) * offsets[i].near;
        // 흰건반을 치더라도 손끝이 아직 검은건반 쪽에 있으면 그 위로 지나갈 높이를 남긴다.
        const floor = midi === undefined || isBlack(midi) ? 0.018 : 0.018 * (1 - ss(end.z + this.root.position.z, -0.075, -0.045));
        const gap = near ? Math.max(0, end.y + this.root.position.y - KEY_TOP - floor - 0.007) : 0;
        const settle = (0.5 * near * gap) / Math.max(0.03, Math.hypot(end.x - arch.base.x, end.z - arch.base.z));
        if (share <= 0 && !settle) continue;
        const goal = [
          clamp(phi + share * offsets[i].mcp * (offsets[i].mcp > 0 ? droop : 1) + settle, Math.min(phi, arch.minPhi), i ? 1.12 : 0.95),
          clamp(bend + share * offsets[i].pip, bend, Math.max(bend, i ? REST_PIP : 1.08)),
        ];
        const pad = this.pads.get(i ? `f${i}2${s}` : 't2' + s)!;
        const others = placed.filter((p) => p !== own);
        const { evaluate } = archClearance(H, i, arch.base, arch.tip, others, pad, this.root.position, undefined, Infinity);
        const pick = (k: number) => [yaw, lerp(phi, goal[0], k), lerp(bend, goal[1], k), dip];
        const allowed = Math.max(0, evaluate(arch.angles)) + 1e-7;
        let k = 1;
        if (evaluate(pick(1)) > allowed) {
          let blocked = 1;
          k = 0;
          for (let pass = 0; pass < 7; pass++) {
            const mid = (k + blocked) / 2;
            if (evaluate(pick(mid)) > allowed) blocked = mid;
            else k = mid;
          }
        }
        const angles = pick(k);
        const forward = H.f.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(H.l, H.side * Math.sin(yaw));
        own.joints = this.placeDigit(pose, H, i, arch.base, forward, angles.slice(1));
      }
    }
  }

  dispose() {
    this.keyShadows?.dispose();
    this.motionLines?.dispose();
    for (const d of this.disposables) d.dispose();
    this.skeleton.dispose();
  }
}

// 마디 길이가 변해도 체중 이동은 악보를 따라간다. 네 마디 호흡 안에 두 마디의
// 느린 흔들림을 겹치고, 마지막 긴 화음에서는 소리를 놓기 전에 먼저 가라앉힌다.
function jazzMotion(piece: Piece, t: number, last: number) {
  if (t <= -.35 || t >= last - 1) return;
  const i = piece.barAt(Math.max(0, t));
  const start = piece.bars[i], end = piece.bars[i + 1] ?? piece.length;
  const beat = (i + clamp((t - start) / (end - start), 0, 1)) * Math.PI;
  const level = lerp(piece.level(start), piece.level(end), ss(t, end - .96, end));
  const energy = ss(t, -.35, 1.65) * (1 - ss(t, last - 10, last - 1)) *
    (.42 + .58 * ss(level, .46, 1.05)) * (1 - .45 * ss(Math.cos(beat * .5), .5, 1));
  const sway = (delay: number) => {
    const at = t - delay;
    const j = piece.barAt(Math.max(0, at));
    const phase = (j + (at - piece.bars[j]) / ((piece.bars[j + 1] ?? piece.length) - piece.bars[j])) * Math.PI;
    return energy * (Math.sin(phase - .66) + .32 * Math.sin(phase * .5 + .42));
  };
  const shoulders = sway(.24);
  return {
    hip: .012 * sway(0), waist: .018 * sway(.13), shoulders,
    roll: .045 * shoulders, head: .068 * sway(.39),
    lean: energy * (.029 * Math.sin(beat * 2 - .54) + .021 * Math.sin(beat * .5)),
  };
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
  spine(lean: number, yaw: number, roll: number, lift = 0, lateral = 0, depth = 0, weight = 0) {
    const hip = V(weight, HIP_Y, 0);
    this.set('pelvis', hip, V(0, 1, 0), V(0, 0, -1));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, yaw, roll, 'YXZ'));
    const up = V(0, 1, 0).applyQuaternion(q),
      fwd = V(0, 0, -1).applyQuaternion(q);
    const lower = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean * 0.4, yaw * 0.3, roll * 0.4, 'YXZ'));
    const chest = hip.clone().add(V(0, CHEST_UP + lift, 0).applyQuaternion(lower));
    chest.x += lateral;
    chest.z += depth;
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
  /** GLB의 손목 상대 위치와 관절 축을 같은 강체 변환으로 옮긴다. */
  fingersRest(side: number, openness = 1) {
    const s: HandSide = side > 0 ? 'R' : 'L';
    const hand = this.get('hand' + s);
    const lateral = V().crossVectors(hand.dir, hand.up).normalize();
    const rotation = new THREE.Matrix4().makeBasis(lateral, hand.dir, lateral.clone().cross(hand.dir));
    for (const digit of digits[s]) {
      for (const joint of digit.segments) {
        const p = joint.position.clone().applyMatrix4(rotation).add(hand.p);
        const dir = joint.dir.clone().transformDirection(rotation), up = joint.up.clone().transformDirection(rotation);
        if (openness < 1) {
          const curled = this.get(joint.name);
          p.lerp(curled.p, 1 - openness);
          dir.lerp(curled.dir, 1 - openness);
          up.lerp(curled.up, 1 - openness);
        }
        this.set(joint.name, p, dir, up);
      }
    }
  }
  leg(side: number, hip: V3, knee: V3, ankle: V3, footPitch = 0) {
    const s = side > 0 ? 'R' : 'L';
    this.set('thigh' + s, hip, knee.clone().sub(hip), V(0, 1, 0));
    this.set('shin' + s, knee, ankle.clone().sub(knee), V(0, 0, -1));
    // 발: +y가 발끝(-z), +z가 발등 위
    this.set('foot' + s, ankle, V(0, -Math.sin(footPitch), -Math.cos(footPitch)), V(0, Math.cos(footPitch), -Math.sin(footPitch)));
  }
}

/** 건반에서 무릎으로(rest 0→1), 또는 그 반대로 가는 손목 길. 곧게 내리면 손끝이 건반 앞끝과 건반 받침을 지나므로
 *  먼저 위·몸 쪽으로 들어 건반 앞끝을 넘긴 뒤 무릎으로 내린다. a: 건반 위 손목, b: 무릎 위 손목(뿌리 좌표). */
function restPath(out: V3, a: V3, b: V3, rest: number) {
  if (rest <= 0) return out.copy(a);
  if (rest >= 1) return out.copy(b);
  const s = 1 - rest;
  // 세 번 베지에: 건반에서는 위·몸 쪽으로 들고, 무릎에는 몸 쪽에서 낮게 다가가 앉힌다.
  const c1 = V(a.x, a.y + 0.12, a.z + 0.11);
  const c2 = V(b.x, b.y + 0.06, b.z + 0.18);
  return out
    .copy(a)
    .multiplyScalar(s * s * s)
    .addScaledVector(c1, 3 * s * s * rest)
    .addScaledVector(c2, 3 * s * rest * rest)
    .addScaledVector(b, rest * rest * rest);
}

function softClamp(x: number, soft: number, hard: number) {
  const ax = Math.abs(x);
  if (ax <= soft) return x;
  const span = hard - soft;
  return Math.sign(x) * (soft + span * Math.tanh((ax - soft) / span));
}

/** Intersect the forearm circle in the wrist's vertical plane with the upper-arm sphere. */
function playingElbow(shoulder: V3, wrist: V3, forward: V3, wristYaw?: number) {
  const horizontal = V(forward.x, 0, forward.z).normalize();
  const lateral = V(-horizontal.z, 0, horizontal.x);
  const d = shoulder.clone().sub(wrist);
  const raw = Math.atan2(-d.dot(lateral), Math.max(0.1, -d.dot(horizontal)));
  let deviation = 0.17 * Math.tanh(raw / 0.17);
  if (wristYaw !== undefined) {
    const yaw = Math.atan2(horizontal.x, -horizontal.z);
    deviation = wristYaw + softClamp(yaw + deviation - wristYaw, 0.16, 0.205) - yaw;
  }
  horizontal.applyAxisAngle(V(0, 1, 0), -deviation);
  const depth = -d.dot(horizontal),
    height = d.y;
  const span = Math.hypot(depth, height);
  const along = clamp((d.lengthSq() + FORE ** 2 - UPPER ** 2) / (2 * Math.max(0.001, span)), -FORE, FORE);
  const away = Math.sqrt(Math.max(0, FORE ** 2 - along ** 2));
  return wrist
    .clone()
    .addScaledVector(horizontal, -(depth * along + height * away) / span)
    .addScaledVector(V(0, 1, 0), (height * along - depth * away) / span);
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
