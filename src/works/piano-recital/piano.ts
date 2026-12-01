// 그랜드 피아노: 88건반(흰 52·검은 36), 열린 뚜껑과 받침대, 금빛 철골과 줄, 보면대의 악보, 세 다리와 페달.
// 좌표(m): 건반이 x축을 따라 놓이고 가운데가 x=0, 흰 건반 앞끝이 z=0, 피아노 몸통은 -z로 뻗는다. 연주자는 +z에 앉는다.
// 줄을 치면 해머가 닿는 자리(줄 앞쪽)에 따뜻한 빛이 잠깐 맺힌다(뚜껑 너머로 보인다).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Materials } from './styles';

export const KEY_TOP = 0.72;
const WW = 1.222 / 52; // 흰 건반 하나의 너비
const WL = 0.15; // 흰 건반 길이(보이는 부분)
const BW = 0.0128,
  BL = 0.095;
/** 케이스 너비·길이 */
const CW = 1.5,
  CL = 2.2;
const RIM_LO = 0.6,
  RIM_HI = 0.93;
const FRONT = 0.17; // 건반 뒤 이름판까지

export const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
/** 흰 건반 순번(A0 = 0) */
function whiteIndex(m: number) {
  let k = 0;
  for (let i = 21; i < m; i++) if (!isBlack(i)) k++;
  return k;
}
/** 건반 가운데 x */
export function keyX(m: number) {
  if (!isBlack(m)) return (whiteIndex(m) + 0.5 - 26) * WW;
  // 검은 건반: 두 흰 건반 경계에서 묶음 안쪽으로 조금 비켜난다(C#·D#은 2개, F#·G#·A#는 3개 묶음)
  const edge = (whiteIndex(m + 1) - 26) * WW;
  const pc = m % 12;
  const shift = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 }[pc as 1 | 3 | 6 | 8 | 10] ?? 0;
  return edge + shift * WW;
}
/** 손끝이 닿는 깊이(z): 검은 건반은 안쪽 */
export const keyZ = (m: number) => (isBlack(m) ? -0.075 : -0.035);
export const keyY = (m: number) => (isBlack(m) ? KEY_TOP + 0.012 : KEY_TOP);

/** 위에서 본 케이스 윤곽 [x, 깊이 s(>0이 -z)] */
function outline(n = 80): [number, number][] {
  const pts: [number, number][] = [];
  const L = -CW / 2,
    R = CW / 2;
  // 왼쪽(베이스) 곧은 옆면
  pts.push([L, 0]);
  pts.push([L, CL - 0.32]);
  // 꼬리: 왼쪽 뒤에서 둥글게
  for (let i = 1; i <= 12; i++) {
    const a = Math.PI - (i / 12) * (Math.PI / 2);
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
    curveSegments: 24,
  });
  g.rotateX(Math.PI / 2); // (x, s, h) → (x, -h, s)
  g.scale(1, -1, -1); // → (x, h, -s)
  g.translate(0, y0, 0);
  return g;
}

export interface PianoParts {
  group: THREE.Group;
  /** 매 프레임: 건반이 눌린 깊이(0…1, midi별)와 줄에 맺힌 빛(0…1) */
  update(press: Float32Array, glow: Float32Array, pedal: number): void;
  /** 받침대·뚜껑이 빛을 받는 기준 위치 */
  lidTip: THREE.Vector3;
  dispose(): void;
}

function scoreTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 360;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2ead8';
  g.fillRect(0, 0, 512, 360);
  g.strokeStyle = 'rgba(40,32,24,0.75)';
  g.fillStyle = 'rgba(40,32,24,0.85)';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let sys = 0; sys < 4; sys++) {
    for (const off of [0, 38]) {
      const y0 = 30 + sys * 84 + off;
      g.lineWidth = 1;
      for (let l = 0; l < 5; l++) {
        g.beginPath();
        g.moveTo(24, y0 + l * 5);
        g.lineTo(488, y0 + l * 5);
        g.stroke();
      }
      for (let x = 44; x < 480; x += 13 + rnd() * 10) {
        const y = y0 - 4 + Math.floor(rnd() * 12) * 2.5;
        g.beginPath();
        g.ellipse(x, y, 3.2, 2.4, -0.4, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(x + 3, y);
        g.lineTo(x + 3, y - 14);
        g.stroke();
      }
      for (let x = 24; x <= 488; x += 116) {
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x, y0 + 20);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildPiano(high: boolean, mats: Materials, finish: 'black' | 'walnut' = 'black'): PianoParts {
  const group = new THREE.Group();
  const lacquer = finish === 'walnut' ? mats.get('#4a2c18', 'wood') : mats.get(mats.style === 'arcade' ? '#4a3a6a' : '#08080a', 'lacquer');
  const plateMat = mats.get('#b48a3e', 'metal');
  const woodIn = mats.get('#6b4a2c', 'wood');
  const felt = mats.get('#5c1018', 'cloth');
  const ivory = mats.get('#f4efe4', 'plain');
  const ebony = mats.get('#0d0d0f', 'lacquer');
  const brass = mats.get('#c9a050', 'metal');
  const stringMat = new THREE.LineBasicMaterial({ color: '#cfc6b0', transparent: true, opacity: 0.55 });
  const pts = outline();
  const outer = shapeOf(pts);

  // ── 케이스(림): 바깥 윤곽에 안쪽 구멍 ─────────
  const rimShape = shapeOf(pts);
  rimShape.holes.push(new THREE.Path(inset(pts, 0.05).map(([x, s]) => new THREE.Vector2(x, s)).reverse()));
  const rim = new THREE.Mesh(slab(rimShape, RIM_LO, RIM_HI - RIM_LO), lacquer);
  rim.castShadow = rim.receiveShadow = true;
  rim.position.z = -FRONT;
  group.add(rim);
  // 바닥판
  const bottom = new THREE.Mesh(slab(outer, RIM_LO, 0.03), lacquer);
  bottom.position.z = -FRONT;
  group.add(bottom);
  // 안쪽: 울림판(나무)과 금빛 철골(둥근 구멍들)
  const sound = new THREE.Mesh(slab(shapeOf(inset(pts, 0.05)), RIM_LO + 0.03, 0.12), woodIn);
  sound.position.z = -FRONT;
  group.add(sound);
  const plateShape = shapeOf(inset(pts, 0.08));
  const holes = [
    [-0.35, 0.75, 0.07],
    [-0.1, 0.8, 0.06],
    [0.18, 0.85, 0.055],
    [-0.3, 1.35, 0.065],
    [-0.05, 1.3, 0.05],
    [-0.4, 1.75, 0.05],
  ];
  for (const [x, s, r] of holes) {
    const h = new THREE.Path();
    h.absarc(x, s, r, 0, Math.PI * 2, true);
    plateShape.holes.push(h);
  }
  const plate = new THREE.Mesh(slab(plateShape, RIM_LO + 0.15, 0.025, 0.004), plateMat);
  plate.position.z = -FRONT;
  plate.receiveShadow = true;
  group.add(plate);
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
  const lidGeo = slab(shapeOf(lidPts), 0, 0.022);
  lidGeo.translate(CW / 2, 0, -FRONT);
  const lid = new THREE.Mesh(lidGeo, lacquer);
  lid.castShadow = true;
  const hinge = new THREE.Group();
  hinge.position.set(-CW / 2, RIM_HI, 0);
  lid.position.x = 0;
  hinge.add(lid);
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
  group.add(nameboard);
  const felt1 = new THREE.Mesh(new THREE.BoxGeometry(CW - 0.22, 0.006, 0.01), felt);
  felt1.position.set(0, KEY_TOP + 0.003, -WL - 0.003);
  group.add(felt1);
  // 보면대와 악보
  const desk = new THREE.Group();
  desk.position.set(0, RIM_HI - 0.02, -FRONT - 0.12);
  desk.rotation.x = -0.32;
  const deskBoard = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.3, 0.012), lacquer);
  deskBoard.position.y = 0.15;
  desk.add(deskBoard);
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.012, 0.04), lacquer);
  ledge.position.set(0, 0.006, 0.02);
  desk.add(ledge);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.24), new THREE.MeshStandardMaterial({ map: scoreTexture(), roughness: 0.9, side: THREE.DoubleSide }));
  sheet.position.set(0, 0.135, 0.008);
  sheet.rotation.y = 0;
  desk.add(sheet);
  group.add(desk);

  // ── 건반(인스턴스): 뒤쪽 축을 중심으로 앞이 내려간다 ─────────
  const whites: number[] = [],
    blacks: number[] = [];
  for (let m = 21; m <= 108; m++) (isBlack(m) ? blacks : whites).push(m);
  const wGeo = new THREE.BoxGeometry(WW - 0.0012, 0.022, WL).translate(0, -0.011, -WL / 2);
  const bGeo = mergeGeometries([
    new THREE.BoxGeometry(BW, 0.012, BL).translate(0, 0.006, -BL / 2 - (WL - BL)),
    new THREE.BoxGeometry(BW * 0.82, 0.006, BL - 0.004).translate(0, 0.015, -BL / 2 - (WL - BL) - 0.002),
  ])!;
  const wKeys = new THREE.InstancedMesh(wGeo, ivory, whites.length);
  const bKeys = new THREE.InstancedMesh(bGeo, ebony, blacks.length);
  wKeys.castShadow = bKeys.castShadow = true;
  wKeys.receiveShadow = bKeys.receiveShadow = true;
  group.add(wKeys, bKeys);
  const PIVOT = -0.42; // 보이지 않는 건반 뒤쪽 축
  const q = new THREE.Quaternion(),
    pos = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1),
    X = new THREE.Vector3(1, 0, 0);
  const placeKey = (mesh: THREE.InstancedMesh, i: number, m: number, p: number) => {
    const ang = p * 0.026; // 앞끝이 약 1cm
    q.setFromAxisAngle(X, ang);
    // 축(PIVOT) 기준 회전: 건반의 원점(앞끝 윗면)이 축에서 -PIVOT만큼 앞에 있다
    const arm = -PIVOT;
    pos.set(keyX(m), KEY_TOP - Math.sin(ang) * arm, PIVOT + Math.cos(ang) * arm);
    m4.compose(pos, q, one);
    mesh.setMatrixAt(i, m4);
  };
  whites.forEach((m, i) => placeKey(wKeys, i, m, 0));
  blacks.forEach((m, i) => placeKey(bKeys, i, m, 0));

  // ── 다리 셋(바퀴), 리라와 페달 셋 ─────────
  const legGeo = new THREE.CylinderGeometry(0.07, 0.045, RIM_LO - 0.06, 12).translate(0, (RIM_LO - 0.06) / 2 + 0.06, 0);
  const legAt = [
    [-CW / 2 + 0.1, -FRONT - 0.18],
    [CW / 2 - 0.1, -FRONT - 0.18],
    [-CW / 2 + 0.45, -FRONT - CL + 0.32],
  ];
  for (const [x, z] of legAt) {
    const leg = new THREE.Mesh(legGeo, lacquer);
    leg.position.set(x, 0, z);
    leg.castShadow = true;
    group.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 12).rotateZ(Math.PI / 2), brass);
    wheel.position.set(x, 0.03, z);
    group.add(wheel);
  }
  const lyre = new THREE.Group();
  lyre.position.set(0, 0, -FRONT - 0.32);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, RIM_LO - 0.08, 0.035), lacquer);
    post.position.set(sx * 0.08, (RIM_LO - 0.08) / 2 + 0.08, 0);
    post.castShadow = true;
    lyre.add(post);
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.14), lacquer);
  box.position.set(0, 0.07, 0.02);
  lyre.add(box);
  const pedals: THREE.Mesh[] = [];
  for (const px of [-0.06, 0, 0.06]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.13).translate(0, 0, 0.065), brass);
    p.position.set(px, 0.07, 0.07);
    lyre.add(p);
    pedals.push(p);
  }
  group.add(lyre);

  const gcol = new THREE.Color();
  return {
    group,
    lidTip,
    update(press, gl, pedal) {
      whites.forEach((m, i) => placeKey(wKeys, i, m, press[m - 21]));
      blacks.forEach((m, i) => placeKey(bKeys, i, m, press[m - 21]));
      wKeys.instanceMatrix.needsUpdate = bKeys.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 88; i++) {
        const g = gl[i];
        gcol.setRGB(1.0 * g, 0.72 * g, 0.42 * g);
        glow.setColorAt(i, gcol);
      }
      glow.instanceColor!.needsUpdate = true;
      // 오른쪽 댐퍼 페달
      pedals[2].rotation.x = pedal * 0.12;
    },
    dispose() {
      sg.dispose();
    },
  };
}

/** 피아노 의자: 가죽 쿠션과 검은 다리 */
export function buildBench(mats: Materials, finish: 'black' | 'walnut' = 'black') {
  const g = new THREE.Group();
  const lac = finish === 'walnut' ? mats.get('#4a2c18', 'wood') : mats.get('#0a0a0c', 'lacquer');
  const leather = mats.get(finish === 'walnut' ? '#5a1a1e' : '#16110f', 'velvet');
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.34, 6, 1, 4), leather);
  // 쿠션 가장자리를 둥글게
  const p = cushion.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const ex = Math.abs(x) / 0.29,
      ez = Math.abs(z) / 0.17;
    if (y > 0) p.setY(i, y + 0.012 * (1 - Math.max(ex, ez) ** 4));
  }
  cushion.geometry.computeVertexNormals();
  cushion.position.y = 0.49;
  cushion.castShadow = cushion.receiveShadow = true;
  g.add(cushion);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.32), lac);
  frame.position.y = 0.44;
  g.add(frame);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.42, 8), lac);
      leg.position.set(sx * 0.25, 0.21, sz * 0.13);
      leg.castShadow = true;
      g.add(leg);
    }
  return g;
}
