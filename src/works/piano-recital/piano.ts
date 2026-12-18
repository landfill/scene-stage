// 그랜드 피아노: 88건반(흰 52·검은 36), 열린 뚜껑과 받침대, 금빛 철골과 줄, 보면대의 악보, 세 다리와 페달.
// 좌표(m): 건반이 x축을 따라 놓이고 가운데가 x=0, 흰 건반 앞끝이 z=0, 피아노 몸통은 -z로 뻗는다. 연주자는 +z에 앉는다.
// 줄을 치면 해머가 닿는 자리(줄 앞쪽)에 따뜻한 빛이 잠깐 맺힌다(뚜껑 너머로 보인다).
import * as THREE from 'three';
import type { Note } from './piece';
import type { Mood } from './sets';
import type { scoreBook } from './score-book';
import { concertLacquer } from './lacquer';
import type { Materials } from './styles';

export const KEY_TOP = 0.72;
export const WW = 1.222 / 52; // 흰 건반 하나의 너비
export const WL = 0.15; // 흰 건반 길이(보이는 부분)
export const BW = 0.0128,
  BL = 0.095;
/** 케이스 너비·길이 */
const CW = 1.5,
  CL = 2.2;
const RIM_LO = 0.6,
  RIM_HI = 0.93;
const FRONT = 0.17; // 건반 뒤 이름판까지

// 보면대 상단에 앉는 나비와 같은 경사를 사용한다.
const DESK_Y = RIM_HI - 0.02, DESK_Z = -FRONT - 0.12, DESK_HEIGHT = 0.3;
export const DESK_TILT = -0.32;
export function deskTop(x: number) {
  return new THREE.Vector3(x, DESK_Y + DESK_HEIGHT * Math.cos(DESK_TILT), DESK_Z + DESK_HEIGHT * Math.sin(DESK_TILT));
}

// 페달 회전축과 윗면의 치수를 구두 접촉 계산과 공유한다.
const LYRE_Z = -FRONT - 0.32;
const PEDAL_Y = 0.07, PEDAL_Z = 0.07, PEDAL_LENGTH = 0.13, PEDAL_HALF = 0.006, PEDAL_SPACING = 0.06;
const PEDAL_ANGLE = 0.12;

/** 연주자 쪽으로 가장 멀리 나온 댐퍼 페달 윗모서리(세계 좌표). */
export function damperTip(depth: number) {
  const a = depth * PEDAL_ANGLE;
  return new THREE.Vector3(
    PEDAL_SPACING,
    PEDAL_Y + PEDAL_HALF * Math.cos(a) - PEDAL_LENGTH * Math.sin(a),
    LYRE_Z + PEDAL_Z + PEDAL_HALF * Math.sin(a) + PEDAL_LENGTH * Math.cos(a),
  );
}

/** 자동 운지 곡의 움직이는 건반을 그림과 손끝 IK가 함께 읽는다. */
export function autoKeyPressure(n: Note, t: number) {
  const smoothstep = THREE.MathUtils.smoothstep;
  return smoothstep(t, n.t - 0.03, n.t + 0.004) * (1 - smoothstep(t, n.up - 0.01, n.up + 0.04));
}

export const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
/** 흰 건반 순번(A0 = 0) */
function whiteIndex(m: number) {
  let k = 0;
  for (let i = 21; i < m; i++) if (!isBlack(i)) k++;
  return k;
}
/** 건반 가운데 x */
function keyCenter(m: number) {
  if (!isBlack(m)) return (whiteIndex(m) + 0.5 - 26) * WW;
  // 검은 건반: 두 흰 건반 경계에서 묶음 안쪽으로 조금 비켜난다(C#·D#은 2개, F#·G#·A#는 3개 묶음)
  const edge = (whiteIndex(m + 1) - 26) * WW;
  const pc = m % 12;
  const shift = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 }[pc as 1 | 3 | 6 | 8 | 10] ?? 0;
  return edge + shift * WW;
}
const keyCenters = Array.from({ length: 88 }, (_, i) => keyCenter(i + 21));
export function keyX(midi: number) {
  return keyCenters[midi - 21] ?? keyCenter(midi);
}
/** 손끝이 닿는 깊이(z): 검은 건반은 안쪽 */
export const keyZ = (m: number) => (isBlack(m) ? -0.075 : -0.035);
const PIVOT = -0.42;
export const KEY_ANGLE = 0.026;
// 건반 메시와 손끝 그림자가 공유하는 윗면 경계
export const WHITE_TOP_WIDTH = WW - 0.0012;
export const BLACK_TOP_WIDTH = BW * 0.82;
export const BLACK_TOP_FRONT = -(WL - BL) - 0.004;
/** 회전한 건반의 세계 좌표 z에서 만나는 윗면(검은 건반의 윗단 포함). */
export function keySurface(midi: number, z: number, pressure: number) {
  const angle = pressure * KEY_ANGLE;
  return KEY_TOP + (isBlack(midi) ? 0.018 : 0) / Math.cos(angle) - (z - PIVOT) * Math.tan(angle);
}
export const keyY = (m: number) => (isBlack(m) ? KEY_TOP + 0.012 : KEY_TOP);

/** 실제 그랜드 피아노 흑건반처럼 아래(BW)에서 윗면(BW*0.82)과 앞 경사면(-0.055→-0.059)으로 좁아지는 단일 테이퍼 프리즘. */
export function buildBlackKeyGeometry(): THREE.BufferGeometry {
  const xb = BW / 2;
  const xt = BLACK_TOP_WIDTH / 2;
  const h = 0.018;
  const zb0 = -(WL - BL); // -0.055: 하단 앞끝
  const zt0 = BLACK_TOP_FRONT; // -0.059: 윗면 앞끝(keySurface·손끝 접촉 영역과 일치)
  const z1 = -WL; // -0.150: 뒤끝
  const bFL: [number, number, number] = [-xb, 0, zb0];
  const bFR: [number, number, number] = [xb, 0, zb0];
  const bBL: [number, number, number] = [-xb, 0, z1];
  const bBR: [number, number, number] = [xb, 0, z1];
  const tFL: [number, number, number] = [-xt, h, zt0];
  const tFR: [number, number, number] = [xt, h, zt0];
  const tBL: [number, number, number] = [-xt, h, z1];
  const tBR: [number, number, number] = [xt, h, z1];
  const pos: number[] = [];
  const quad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };
  quad(tFL, tFR, tBR, tBL); // 윗면 (+Y)
  quad(bBL, bBR, bFR, bFL); // 아랫면 (-Y)
  quad(bFL, bFR, tFR, tFL); // 앞 경사면 (+Z, +Y)
  quad(bBR, bBL, tBL, tBR); // 뒷면 (-Z)
  quad(bFR, bBR, tBR, tFR); // 오른쪽 경사면 (+X, +Y)
  quad(bBL, bFL, tFL, tBL); // 왼쪽 경사면 (-X, +Y)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** 위에서 본 케이스 윤곽 [x, 깊이 s(>0이 -z)] */
function outline(n = 26): [number, number][] {
  const pts: [number, number][] = [];
  const L = -CW / 2,
    R = CW / 2;
  // 왼쪽(베이스) 곧은 옆면
  pts.push([L, 0]);
  pts.push([L, CL - 0.32]);
  // 꼬리: 왼쪽 뒤에서 둥글게
  for (let i = 1; i <= 5; i++) {
    const a = Math.PI - (i / 5) * (Math.PI / 2);
    pts.push([L + 0.36 + Math.cos(a) * 0.36, CL - 0.32 + Math.sin(a) * 0.32]);
  }
  // 오른쪽 굽은 옆면(벤트사이드): 꼬리에서 앞으로 S자
  const tail: [number, number] = [L + 0.36, CL];
  const p0 = tail,
    p1: [number, number] = [L + 0.95, CL - 0.02],
    p2: [number, number] = [R - 0.05, CL - 1.05],
    p3: [number, number] = [R, 0.5];
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  pts.push([R, 0]);
  return pts;
}
/** 윤곽을 안쪽으로 d만큼 줄인다(무게중심 쪽으로 단순 축소 + 앞 가장자리 고정) */
function inset(pts: [number, number][], d: number): [number, number][] {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cs = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return pts.map(([x, s]) => {
    const dx = x - cx,
      ds = s - cs,
      l = Math.hypot(dx, ds) || 1;
    return [x - (dx / l) * d, Math.max(d, s - (ds / l) * d)];
  });
}
const shapeOf = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, s]) => new THREE.Vector2(x, s)));
/** 모양을 바닥에 눕혀 y0에서 h만큼 세운다(모양의 s가 -z) */
function slab(shape: THREE.Shape, y0: number, h: number, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.rotateX(Math.PI / 2); // (x, s, h) → (x, -h, s)
  g.scale(1, -1, -1); // → (x, h, -s)
  g.translate(0, y0, 0);
  return g;
}

/** 마루와 맞닿는 자리의 부드러운 그림자. 넓은 간접광 그늘과
 * 바퀴·다리 끝의 좁은 그늘을 함께 굽고 한 장씩만 올린다. */
function floorShadow(w: number, d: number, z: number, feet: number[][]) {
  const c = document.createElement('canvas');
  c.width = c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.scale(c.width / w, c.height / d);
  const shade = (x: number, y: number, rx: number, ry: number, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(6,3,10,${alpha})`);
    gradient.addColorStop(.52, `rgba(6,3,10,${alpha * .48})`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  shade(0, 0, w / 2, d / 2, .56);
  for (const [x, footZ] of feet) {
    shade(x, footZ - z, .17, .17, .49);
    shade(x, footZ - z, .059, .057, .91);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.position.set(0, .002, z);
  mesh.renderOrder = 1;
  return mesh;
}

/** 검은 이름판의 금박. 무대 조명에 흔들리지 않도록 문자와 장식은 같은 판에 인쇄한다. */
function hallMark() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ctx.strokeStyle = '#ebc37e';
  ctx.font = 'bold 49px serif';
  ctx.textAlign = 'center';
  ctx.fillText('88ᵀᴴ  ST.', 384, 69);
  ctx.font = '26px serif';
  ctx.fillText('P I A N O   H A L L', 384, 109);
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(384, 72);
    ctx.scale(sign, 1);
    ctx.lineWidth = 4;
    ctx.stroke(new Path2D('M144 0 H320 M146 12 H260 M157 -12 H260'));
    ctx.fill(new Path2D('M319 0 L336 -9 L354 0 L336 9 Z'));
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.35, .066),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  plate.position.set(0, .85, -FRONT + .001);
  return plate;
}

export interface PianoParts {
  group: THREE.Group;
  /** 매 프레임: 건반이 눌린 깊이(0…1, midi별)와 줄에 맺힌 빛(0…1) */
  update(press: Float32Array, glow: Float32Array, pedal: number): void;
  /** 따라 치기: 누르는 건반 윗면을 손 색으로 칠한다(건반마다 RGB, 0이면 칠하지 않음). null이면 모두 지운다 */
  mark(colors: Float32Array | null): void;
  /** 받침대·뚜껑이 빛을 받는 기준 위치 */
  lidTip: THREE.Vector3;
  dispose(): void;
}

export function buildPiano(high: boolean, mats: Materials, mood: Mood, book: ReturnType<typeof scoreBook>): PianoParts {
  const group = new THREE.Group();
  const plateMat = mats.get('#f2c25a', 'metal');
  const woodIn = mats.get('#3a200e', 'wood');
  const felt = mats.get('#b01828', 'velvet');
  const ivory = new THREE.MeshStandardMaterial({ color: '#e3dfd5', roughness: .41 });
  const ebony = mats.get('#0d0d0f', 'lacquer');
  const brass = mats.get('#c9a050', 'metal');
  const stringMat = new THREE.LineBasicMaterial({ color: '#8a7a5a', transparent: true, opacity: 0.35 });
  const pts = outline();
  const outer = shapeOf(pts);

  const holes: [number, number, number, number][] = [
    [-0.32, 1.12, 0.26, 0.34],
    [0.16, 0.78, 0.2, 0.22],
    [-0.42, 1.72, 0.15, 0.2],
    [0.38, 0.52, 0.1, 0.12],
    [-0.08, 1.42, 0.1, 0.16],
    [-0.12, 0.62, 0.07, 0.07],
    [0.45, 0.85, 0.05, 0.05],
  ];
  const braces = [
    [-.62, .22, .62, .22, .05],
    [-.55, .24, -.5, 1.85, .035],
    [-.25, .24, -.36, 1.6, .035],
    [.05, .24, -.12, 1.25, .035],
    [.35, .24, .1, .95, .035],
    [.55, .24, .42, .62, .035],
  ];
  const whites: number[] = [],
    blacks: number[] = [];
  for (let m = 21; m <= 108; m++) (isBlack(m) ? blacks : whites).push(m);
  // 줄: 건반마다 하나, 케이스 안쪽 끝까지(베이스가 길다)
  const inner = inset(pts, 0.1);
  const depthAt = (x: number) => {
    // 윤곽에서 x에 가장 먼 s
    let best = 0.6;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i],
        b = inner[(i + 1) % inner.length];
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
        const k = (x - a[0]) / (b[0] - a[0]);
        best = Math.max(best, a[1] + (b[1] - a[1]) * k);
      }
    }
    return best;
  };
  const sv: number[] = [];
  const strikeZ = -FRONT - 0.16;
  const stringY = RIM_LO + 0.19;
  for (let m = 21; m <= 108; m++) {
    const x = keyX(m) * 0.95;
    const end = -FRONT - depthAt(x) + 0.05;
    for (const dx of high ? [-0.0025, 0.0025] : [0]) sv.push(x + dx, stringY, strikeZ + 0.04, x + dx, stringY, end);
  }
  const lacquer = concertLacquer({
    outline: inset(pts, .05), holes, braces, strings: sv, blackKeys: blacks.map(keyX),
    width: CW, length: CL, front: FRONT, keyTop: KEY_TOP, whiteWidth: WW, stringHeight: stringY,
  }, mood);

  // ── 케이스(림): 바깥 윤곽에 안쪽 구멍 ─────────
  const rimShape = shapeOf(pts);
  rimShape.holes.push(new THREE.Path(inset(pts, 0.05).map(([x, s]) => new THREE.Vector2(x, s)).reverse()));
  const rim = new THREE.Mesh(slab(rimShape, RIM_LO, RIM_HI - RIM_LO), lacquer);
  rim.castShadow = rim.receiveShadow = true;
  rim.position.z = -FRONT;
  group.add(rim);
  // 얇은 황동 띠를 각진 벤트사이드 그대로 두른다. 위·아래를 한 번에 그린다.
  const binding: number[] = [];
  for (const [y, h] of [[RIM_LO + .018, .004], [RIM_HI - .012, .006]]) {
    for (let i = 0; i < pts.length; ++i) {
      const [x, s] = pts[i], [x1, s1] = pts[(i + 1) % pts.length];
      const a = [x, y, -s - FRONT], b = [x1, y, -s1 - FRONT];
      const c = [x1, y + h, -s1 - FRONT], d = [x, y + h, -s - FRONT];
      binding.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const trim = new THREE.BufferGeometry();
  trim.setAttribute('position', new THREE.Float32BufferAttribute(binding, 3));
  trim.computeVertexNormals();
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#f7d8a0', metalness: .78, roughness: .29, emissive: '#6f4626',
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(trim, trimMat));
  // 바닥판
  const bottom = new THREE.Mesh(slab(outer, RIM_LO, 0.03), lacquer);
  bottom.position.z = -FRONT;
  group.add(bottom);
  // 안쪽: 울림판(나무)과 금빛 철골(둥근 구멍들)
  const sound = new THREE.Mesh(slab(shapeOf(inset(pts, 0.05)), RIM_LO + 0.03, 0.12), woodIn);
  sound.position.z = -FRONT;
  group.add(sound);
  const plateShape = shapeOf(inset(pts, 0.08));
  // 철골의 큰 창(울림판이 어둡게 비친다)과 작은 둥근 구멍들
  for (const [x, s, rx, ry] of holes) {
    const h = new THREE.Path();
    h.absellipse(x, s, rx, ry, 0, Math.PI * 2, true, 0);
    plateShape.holes.push(h);
  }
  const plate = new THREE.Mesh(slab(plateShape, RIM_LO + 0.15, 0.025, 0.004), plateMat);
  plate.position.z = -FRONT;
  plate.receiveShadow = true;
  group.add(plate);
  // 철골의 버팀대: 앞 가로대에서 꼬리 쪽으로 부채꼴
  const plateTop = RIM_LO + 0.15 + 0.025;
  const brace = (x0: number, s0: number, x1: number, s1: number, w = 0.035) => {
    const a = new THREE.Vector3(x0, plateTop + 0.012, -FRONT - s0),
      b = new THREE.Vector3(x1, plateTop + 0.012, -FRONT - s1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, a.distanceTo(b)), plateMat);
    m.position.copy(a).lerp(b, 0.5);
    m.lookAt(b);
    m.castShadow = true;
    group.add(m);
  };
  for (const [x, s, x1, s1, w] of braces) brace(x, s, x1, s1, w);
  // 꼬리 쪽 둘레의 붉은 펠트
  const feltShape = shapeOf(inset(pts, 0.05));
  feltShape.holes.push(new THREE.Path(inset(pts, 0.1).map(([x, s]) => new THREE.Vector2(x, s)).reverse()));
  const feltRing = new THREE.Mesh(slab(feltShape, plateTop - 0.004, 0.012), felt);
  feltRing.position.z = -FRONT;
  group.add(feltRing);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sv, 3));
  group.add(new THREE.LineSegments(sg, stringMat));
  // 댐퍼 줄(펠트 띠)과 해머 레일
  const dampers = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.02, 0.03), felt);
  dampers.position.set(0, stringY + 0.02, strikeZ + 0.02);
  group.add(dampers);
  // 줄에 맺히는 빛(건반마다 하나, 더하기 합성)
  const glowGeo = new THREE.PlaneGeometry(0.03, 0.42).rotateX(-Math.PI / 2).translate(0, 0, -0.17);
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffc884', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.InstancedMesh(glowGeo, glowMat, 88);
  glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(88 * 3), 3);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 88; i++) {
    m4.makeTranslation(keyX(21 + i) * 0.95, stringY + 0.004, strikeZ);
    glow.setMatrixAt(i, m4);
    glow.setColorAt(i, new THREE.Color(0, 0, 0));
  }
  glow.frustumCulled = false;
  group.add(glow);

  // ── 뚜껑: 곧은 옆면(왼쪽)에 경첩, 앞 접이(건반 위)는 접혀 올라간 채 ─────────
  const lidPts = pts.map(([x, s]) => [x, Math.max(0.36, s)] as [number, number]);
  const lidGeo = slab(shapeOf(lidPts), 0, 0.022, .0035);
  lidGeo.translate(CW / 2, 0, -FRONT);
  const lid = new THREE.Mesh(lidGeo, lacquer);
  lid.castShadow = true;
  const hinge = new THREE.Group();
  hinge.position.set(-CW / 2, RIM_HI, 0);
  lid.position.x = 0;
  hinge.add(lid);
  const hingeBar = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, CW, 8).rotateZ(Math.PI / 2), trimMat);
  hingeBar.position.set(CW / 2, .01, -FRONT - .356);
  hinge.add(hingeBar);
  const LID = 0.62;
  hinge.rotation.z = LID;
  group.add(hinge);
  // 받침대: 오른쪽 림에서 뚜껑 밑면까지
  const propBase = new THREE.Vector3(CW / 2 - 0.12, RIM_HI, -FRONT - 1.05);
  const lidAt = new THREE.Vector3(CW - 0.18, 0, -FRONT - 1.05).applyAxisAngle(new THREE.Vector3(0, 0, 1), LID).add(new THREE.Vector3(-CW / 2, RIM_HI, 0));
  const propLen = propBase.distanceTo(lidAt);
  const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, propLen, 8), lacquer);
  prop.position.copy(propBase).lerp(lidAt, 0.5);
  prop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lidAt.clone().sub(propBase).normalize());
  group.add(prop);
  const lidTip = new THREE.Vector3(CW - 0.1, 0, -FRONT - 1.2).applyAxisAngle(new THREE.Vector3(0, 0, 1), LID).add(new THREE.Vector3(-CW / 2, RIM_HI, 0));

  // ── 건반 앞부분: 건반 바닥, 양쪽 볼, 앞 레일, 이름판, 보면대 ─────────
  const keyBed = new THREE.Mesh(new THREE.BoxGeometry(CW, 0.06, FRONT + 0.03), lacquer);
  keyBed.position.set(0, KEY_TOP - 0.05, -FRONT / 2 + 0.015);
  keyBed.receiveShadow = true;
  group.add(keyBed);
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, FRONT + 0.05, 1, 1, 1), lacquer);
    cheek.position.set(sx * (CW / 2 - 0.055), KEY_TOP - 0.01, -FRONT / 2 + 0.025);
    cheek.castShadow = true;
    group.add(cheek);
  }
  const slip = new THREE.Mesh(new THREE.BoxGeometry(CW - 0.22, 0.04, 0.02), lacquer);
  slip.position.set(0, KEY_TOP - 0.03, 0.012);
  group.add(slip);
  const nameboard = new THREE.Mesh(new THREE.BoxGeometry(CW - 0.22, 0.07, 0.025), lacquer);
  nameboard.position.set(0, KEY_TOP + 0.03, -WL - 0.02);
  nameboard.rotation.x = -0.25;
  group.add(nameboard, hallMark());
  const keyRail = new THREE.Mesh(new THREE.BoxGeometry(CW - .22, .003, .002), trimMat);
  keyRail.position.set(0, .03, .013);
  nameboard.add(keyRail);
  const felt1 = new THREE.Mesh(new THREE.BoxGeometry(CW - 0.22, 0.006, 0.01), felt);
  felt1.position.set(0, KEY_TOP + 0.003, -WL - 0.003);
  group.add(felt1);
  // 보면대와 악보
  const desk = new THREE.Group();
  desk.position.set(0, DESK_Y, DESK_Z);
  desk.rotation.x = DESK_TILT;
  const deskBoard = new THREE.Mesh(new THREE.BoxGeometry(0.78, DESK_HEIGHT, 0.012), lacquer);
  deskBoard.position.y = DESK_HEIGHT / 2;
  desk.add(deskBoard);
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.012, 0.04), lacquer);
  ledge.position.set(0, 0.006, 0.02);
  desk.add(ledge);
  // 펼친 악보책: 두 쪽이 가운데 접힌 곳에서 살짝 앞으로 꺾인다
  const pageMat = new THREE.MeshStandardMaterial({ map: book.map, roughness: .94, side: THREE.DoubleSide });
  for (const sx of [-1, 1]) {
    const pg = new THREE.PlaneGeometry(0.24, 0.31, 10, 1);
    const uv = pg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 0.5 + sx * uv.getX(i) * 0.5);
    const pp = pg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i) + 0.12; // 접힌 곳에서 바깥으로 0…0.24
      pp.setXYZ(i, sx * x, pp.getY(i), 0.020 * Math.sin((x / 0.24) * Math.PI * 0.94));
    }
    pg.computeVertexNormals();
    const page = new THREE.Mesh(pg, pageMat);
    page.position.set(0, 0.17, 0.01);
    page.rotation.y = sx * -.078;
    page.castShadow = true;
    desk.add(page);
  }
  group.add(desk);

  // ── 건반(인스턴스): 뒤쪽 축을 중심으로 앞이 내려간다 ─────────
  const wGeo = new THREE.BoxGeometry(WHITE_TOP_WIDTH, 0.022, WL).translate(0, -0.011, -WL / 2);
  const bGeo = buildBlackKeyGeometry();
  const wKeys = new THREE.InstancedMesh(wGeo, ivory, whites.length);
  const bKeys = new THREE.InstancedMesh(bGeo, ebony, blacks.length);
  wKeys.castShadow = bKeys.castShadow = true;
  wKeys.receiveShadow = bKeys.receiveShadow = true;
  group.add(wKeys, bKeys);
  const q = new THREE.Quaternion(),
    pos = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1),
    X = new THREE.Vector3(1, 0, 0);
  const placeKey = (mesh: THREE.InstancedMesh, i: number, m: number, p: number) => {
    const ang = p * KEY_ANGLE; // 앞끝이 약 1cm
    q.setFromAxisAngle(X, ang);
    // 축(PIVOT) 기준 회전: 건반의 원점(앞끝 윗면)이 축에서 -PIVOT만큼 앞에 있다
    const arm = -PIVOT;
    pos.set(keyX(m), KEY_TOP - Math.sin(ang) * arm, PIVOT + Math.cos(ang) * arm);
    m4.compose(pos, q, one);
    mesh.setMatrixAt(i, m4);
  };
  whites.forEach((m, i) => placeKey(wKeys, i, m, 0));
  blacks.forEach((m, i) => placeKey(bKeys, i, m, 0));
  // 따라 치기의 건반 칠: 건반 윗면에 얹은 얇은 판(건반과 함께 눌림). 칠하지 않는 건반은 크기 0
  const markMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false });
  const markGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  const marks = new THREE.InstancedMesh(markGeo, markMat, 88);
  marks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(88 * 3), 3);
  marks.frustumCulled = false;
  marks.renderOrder = 2;
  marks.visible = false;
  group.add(marks);
  const zero = new THREE.Vector3(0, 0, 0),
    msz = new THREE.Vector3(),
    gcol = new THREE.Color();
  let marking: Float32Array | null = null;
  const placeMarks = (press: Float32Array) => {
    if (!marking) return;
    for (let i = 0; i < 88; i++) {
      const m = 21 + i;
      const on = marking[i * 3] + marking[i * 3 + 1] + marking[i * 3 + 2] > 0;
      const ang = press[i] * KEY_ANGLE;
      q.setFromAxisAngle(X, ang);
      const blk = isBlack(m);
      // 흰 건반은 앞끝에서, 검은 건반은 그 앞끝(흰 건반 뒤쪽 BL)에서 시작하는 윗면
      const z0 = blk ? -(WL - BL) - 0.004 : -0.004;
      const len = blk ? BL - 0.012 : WL - 0.012;
      const top = blk ? 0.0185 : 0.0006;
      const arm = -PIVOT + z0;
      pos.set(keyX(m), KEY_TOP + top - Math.sin(ang) * arm, PIVOT + Math.cos(ang) * arm);
      if (on) msz.set(blk ? BW * 0.78 : WW * 0.8, 1, len);
      else msz.copy(zero);
      m4.compose(pos, q, msz);
      marks.setMatrixAt(i, m4);
      marks.setColorAt(i, gcol.setRGB(marking[i * 3], marking[i * 3 + 1], marking[i * 3 + 2]));
    }
    marks.instanceMatrix.needsUpdate = true;
    marks.instanceColor!.needsUpdate = true;
  };

  // ── 다리 셋(바퀴), 리라와 페달 셋 ─────────
  // 네모지고 아래로 가늘어지는 다리, 놋쇠 바퀴
  const legGeo = new THREE.CylinderGeometry(0.085, 0.055, RIM_LO - 0.09, 4, 1).rotateY(Math.PI / 4).translate(0, (RIM_LO - 0.09) / 2 + 0.09, 0);
  const legAt = [
    [-CW / 2 + 0.1, -FRONT - 0.18],
    [CW / 2 - 0.1, -FRONT - 0.18],
    [-CW / 2 + 0.45, -FRONT - CL + 0.32],
  ];
  group.add(floorShadow(2.7, 3.3, -1.04, [...legAt, [0, LYRE_Z]]));
  for (const [x, z] of legAt) {
    const leg = new THREE.Mesh(legGeo, lacquer);
    leg.position.set(x, 0, z);
    leg.castShadow = true;
    group.add(leg);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.035, 4).rotateY(Math.PI / 4), brass);
    cuff.position.set(x, 0.097, z);
    group.add(cuff);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .036, 12).rotateZ(Math.PI / 2), trimMat);
    wheel.position.set(x, 0.04, z);
    group.add(wheel);
  }
  const lyre = new THREE.Group();
  lyre.position.set(0, 0, LYRE_Z);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, RIM_LO - 0.08, 0.04), lacquer);
    post.position.set(sx * 0.1, (RIM_LO - 0.08) / 2 + 0.08, 0);
    lyre.add(post);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, RIM_LO - 0.12, 6), brass);
    rod.position.set(sx * 0.03, (RIM_LO - 0.12) / 2 + 0.1, 0.01);
    post.castShadow = true;
    lyre.add(rod);
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.14), lacquer);
  box.position.set(0, 0.07, 0.02);
  lyre.add(box);
  const pedals: THREE.Mesh[] = [];
  for (const px of [-PEDAL_SPACING, 0, PEDAL_SPACING]) {
    const p = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, PEDAL_HALF * 2, PEDAL_LENGTH).translate(0, 0, PEDAL_LENGTH / 2),
      brass,
    );
    p.position.set(px, PEDAL_Y, PEDAL_Z);
    lyre.add(p);
    pedals.push(p);
  }
  group.add(lyre);

  return {
    group,
    lidTip,
    mark(colors) {
      marking = colors;
      marks.visible = !!colors;
    },
    update(press, gl, pedal) {
      whites.forEach((m, i) => placeKey(wKeys, i, m, press[m - 21]));
      blacks.forEach((m, i) => placeKey(bKeys, i, m, press[m - 21]));
      placeMarks(press);
      wKeys.instanceMatrix.needsUpdate = bKeys.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 88; i++) {
        const g = gl[i];
        gcol.setRGB(0.35 * g, 0.24 * g, 0.12 * g);
        glow.setColorAt(i, gcol);
      }
      glow.instanceColor!.needsUpdate = true;
      // 오른쪽 댐퍼 페달
      pedals[2].rotation.x = pedal * PEDAL_ANGLE;
    },
    dispose() {
      sg.dispose();
      markGeo.dispose();
      markMat.dispose();
    },
  };
}

/** 피아노 의자: 가죽 쿠션과 검은 다리 */
export function buildBench(mats: Materials) {
  const g = new THREE.Group();
  const lac = mats.get('#0a0a0c', 'lacquer');
  const leather = mats.get('#121012', 'leather');
  // 단추로 누른 쿠션: 격자 꼭짓점 중 다이아몬드 자리를 오목하게
  const cg = new THREE.BoxGeometry(0.6, 0.09, 0.36, 8, 1, 5);
  const p = cg.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (y <= 0) continue;
    const ix = Math.round((x + 0.3) / 0.075),
      iz = Math.round((z + 0.18) / 0.072);
    const edge = Math.max(Math.abs(x) / 0.3, Math.abs(z) / 0.18);
    const tuft = (ix + iz) % 2 === 0 && edge < 0.9 ? -0.018 : 0.006;
    p.setY(i, y + tuft * (1 - edge ** 6));
    // 가장자리는 둥글게 내려앉는다
    if (edge > 0.95) p.setY(i, y - 0.012);
  }
  cg.computeVertexNormals();
  const cushion = new THREE.Mesh(cg, leather);
  cushion.position.y = 0.44;
  cushion.castShadow = cushion.receiveShadow = true;
  g.add(cushion);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.38), lac);
  frame.position.y = 0.365;
  frame.castShadow = true;
  g.add(frame);
  const feet: number[][] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.33, 4).rotateY(Math.PI / 4), lac);
      leg.position.set(sx * 0.27, 0.165, sz * 0.15);
      leg.castShadow = true;
      feet.push([leg.position.x, leg.position.z]);
      g.add(leg);
    }
  g.add(floorShadow(1.1, .78, 0, feet));
  return g;
}
