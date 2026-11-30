import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BAR, type Vocal } from './score';
import type { Shot } from './timeline';

const U = 0.06; // 복셀 한 칸 = 6cm

// ─── 유틸 ────────────────────────────────────────────
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function dotTexture(soft = 1): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25 * soft, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Vox = [number, number, number, number];
function voxelMesh(vox: Vox[], mat: THREE.Material, size = U, fill = 0.96): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(size * fill, size * fill, size * fill);
  const m = new THREE.InstancedMesh(geo, mat, vox.length);
  const r = rng(vox.length * 7 + 3);
  const mtx = new THREE.Matrix4();
  const col = new THREE.Color();
  vox.forEach(([x, y, z, c], i) => {
    mtx.makeTranslation(x * size, y * size, z * size);
    m.setMatrixAt(i, mtx);
    col.set(c).multiplyScalar(0.93 + r() * 0.14);
    m.setColorAt(i, col);
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}
function fillBox(out: Vox[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number | ((x: number, y: number, z: number) => number)) {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++)
    out.push([x, y, z, typeof c === 'number' ? c : c(x, y, z)]);
}

// ─── 가수 (하프 복셀 + 2본 IK 리깅) ─────────────────────
// 오리지널 스타일라이즈드 캐릭터. 머리/몸통/팔/스커트는 U의 절반(H) 해상도로 만든다.
const H = U / 2;
const SKIN = 0xb47a58, SKIN_D = 0x8f5c40, HAIR = 0x1b110d, HAIR_H = 0x3d2618, GOWN = 0xf4eee2, GOWN_S = 0xd9d0bf, GOLD = 0xe0b868;
const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();
const mixHex = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();

// 머리 (H 단위): y 0(턱끝) ~ 11.5(정수리)
function headScale(y: number) {
  const top = y < 8.6 ? 1 : Math.sqrt(Math.max(0, 1 - ((y - 8.6) / 3.3) ** 2));
  const bot = y > 2.2 ? 1 : Math.sqrt(Math.max(0, 1 - ((2.2 - y) / 2.9) ** 2));
  return top * bot;
}
function headRX(y: number) { return 3.1 + 2.0 * sm(0, 7, y); }
function inHead(x: number, y: number, z: number) {
  if (y < 0 || y > 11.8) return false;
  const s = headScale(y);
  if (s <= 0.05) return false;
  const zc = 0.5 * (1 - sm(0, 8, y));
  const rz = 4.7;
  return (x / (headRX(y) * s)) ** 2 + ((z - zc) / (rz * s)) ** 2 <= 1;
}
function frontZ(x: number, y: number) {
  for (let z = 8; z >= -8; z--) if (inHead(x, y, z)) return z;
  return -99;
}

function buildHead() {
  const R = rng(42);
  const vox: Vox[] = [];
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const idx = new Map<string, number>();
  const put = (x: number, y: number, z: number, c: number) => {
    const k = key(x, y, z);
    const i = idx.get(k);
    if (i !== undefined) vox[i][3] = c; else { idx.set(k, vox.length); vox.push([x, y, z, c]); }
  };
  // 피부
  for (let y = 0; y <= 11; y++) for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) {
    if (!inHead(x, y, z)) continue;
    const fz = frontZ(x, y);
    const front = z >= fz - 0.5;
    let c = mixHex(SKIN_D, SKIN, 0.55 + 0.45 * sm(0, 7, y));
    if (front && y >= 8) c = mixHex(c, 0xd09a72, 0.35);                      // 이마 하이라이트
    if (front && Math.abs(Math.abs(x) - 3.3) < 1.7 && Math.abs(y - 4.6) < 1.6) c = mixHex(c, 0xc66c5c, 0.2); // 볼 홍조
    if (front && Math.abs(Math.abs(x) - 3.6) < 1.2 && Math.abs(y - 5.8) < 1.2) c = mixHex(c, 0xd8a078, 0.3); // 광대 하이라이트
    put(x, y, z, c);
  }
  // 목
  for (let y = -6; y < 0; y++) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    if ((x / 2.7) ** 2 + ((z + 0.4) / 2.8) ** 2 <= 1) put(x, y, z, mixHex(SKIN_D, SKIN, 0.35 + 0.1 * (z > 0 ? 1 : 0)));
  }
  const top = (x: number, y: number) => frontZ(x, y);
  // 눈 (감은 눈: 아래로 휜 속눈썹 곡선 + 아이섀도)
  for (const sd of [-1, 1]) {
    const ex = sd * 2.7;
    for (let dx = -2; dx <= 2; dx++) {
      const x = Math.round(ex + dx * 0.9 * sd);
      const ly = Math.abs(dx) >= 2 ? 7 : Math.abs(dx) === 1 ? 6.6 : 6;
      const y = Math.round(ly);
      const fz = top(x, y);
      if (fz > -50) { put(x, y, fz, 0x150b09); put(x, y - 1, fz, shade(SKIN_D, 0.75)); }
      if (Math.abs(dx) === 2 && fz > -50) put(x + sd, y - 1, top(x + sd, y - 1), 0x150b09); // 속눈썹 끝
      const fz2 = top(x, 8);
      if (fz2 > -50) put(x, 8, fz2, mixHex(SKIN, 0x6a3a44, 0.5));               // 아이섀도
      const fz3 = top(x, 9);
      if (fz3 > -50) put(x, 9, fz3, mixHex(SKIN, 0xe0b088, 0.35));
    }
    // 눈썹 (아치형)
    for (let dx = -2; dx <= 2; dx++) {
      const x = Math.round(sd * (2.9 + dx));
      const y = Math.abs(dx) <= 0 ? 10 : dx * sd > 0 ? 9 : 10;
      const fz = top(x, Math.min(10, y));
      if (fz > -50) put(x, Math.min(10, y), fz, HAIR);
    }
  }
  // 코
  for (let y = 3; y <= 8; y++) {
    const fz = top(0, y);
    if (fz > -50) put(0, y, fz + (y >= 4 && y <= 7 ? 1 : 0), mixHex(SKIN, 0xd09a72, y >= 6 ? 0.4 : 0));
  }
  for (const x of [-1, 0, 1]) { const fz = top(x, 4); if (fz > -50) { put(x, 4, fz + 1, SKIN); put(x, 3, fz, SKIN_D); } }
  put(0, 3, top(0, 4) + 2, mixHex(SKIN, 0xd09a72, 0.35));
  // 입술
  for (let x = -2; x <= 2; x++) {
    const fzU = top(x, 2), fzL = top(x, 1);
    if (fzU > -50) put(x, 2, fzU + 1, Math.abs(x) === 0 ? 0xb04c50 : 0x9c3d40);
    if (fzL > -50) put(x, 1, fzL + 1, x === 0 ? 0xd06868 : 0xb44d4d);
  }
  put(-3, 2, top(-3, 2), 0x8a3236); put(3, 2, top(3, 2), 0x8a3236);
  // 귀 + 귀걸이
  for (const sd of [-1, 1]) {
    for (let y = 4; y <= 7; y++) for (let z = -1; z <= 1; z++) put(sd * (Math.round(headRX(y)) + 1), y, z, SKIN_D);
    put(sd * 6, 3, 0, GOLD); put(sd * 6, 2, 0, 0xffe6a8); put(sd * 6, 1, 0, GOLD);
  }
  // 머리카락: 뒤/윗머리 + 볼륨
  for (let y = -2; y <= 15; y++) for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) {
    const inside = inHead(x, y, z);
    const d = ((x) / 6.6) ** 2 + ((y - 6.6) / 7.6) ** 2 + ((z + 0.8) / 6.9) ** 2;
    if (d > 1) continue;
    const scalp = inside && (y >= 10 || z < -1.5 || (y >= 9 && z < 1.5));
    const outer = !inside;
    if (!scalp && !outer) continue;
    // 얼굴이 보이는 열린 부분
    if (outer && z > -1.2 && y < 9.6 && Math.abs(x) < 7.5) continue;
    if (outer && y < 3 && z > -3) continue;
    // 앞머리: 옆으로 쓸어 넘김
    if (outer && z > 0.6 && y >= 9.6 && x > 1.5 - (y - 9.6) * 1.2 && y < 11) continue;
    const edge = d > 0.82;
    if (edge && R() < 0.14) continue; // 곱슬 가장자리
    let c = HAIR;
    const streak = Math.sin(x * 0.9 + y * 0.5 + z * 0.7) + R() * 0.8;
    if (streak > 1.25) c = HAIR_H;
    if (edge && R() < 0.2) c = mixHex(HAIR_H, 0x6a4028, 0.5);
    put(x, y, z, c);
  }
  return { vox, mouthZ: top(0, 1) + 2, mouthY: 1.5 };
}

function buildBackHair() {
  const R = rng(9);
  const vox: Vox[] = [];
  for (let y = 0; y >= -22; y--) {
    const w = 6.6 - 0.05 * -y + (y < -14 ? 1.4 : 0) + Math.sin(-y * 0.45) * 0.6;
    for (let x = -Math.ceil(w); x <= Math.ceil(w); x++) for (let z = -2; z <= 2; z++) {
      const ez = 1 - Math.abs(z) / 2.8;
      if (Math.abs(x) > w * (0.6 + ez * 0.4)) continue;
      if (y < -14 && R() < 0.28) continue;
      let c = HAIR;
      const s = Math.sin(x * 1.1 - y * 0.25) + R() * 0.7;
      if (s > 1.2) c = HAIR_H;
      vox.push([x, y, z, c]);
    }
  }
  return vox;
}

function buildTorso() {
  const R = rng(3);
  const vox: Vox[] = [];
  for (let y = 0; y <= 16; y++) {
    const rx = 5.4 + 1.7 * sm(4, 11, y) + 1.3 * sm(12, 16, y);
    const rz = 3.4 + 1.1 * sm(6, 11, y) - 0.7 * sm(13, 16, y);
    for (let x = -10; x <= 10; x++) for (let z = -7; z <= 7; z++) {
      if ((x / rx) ** 2 + (z / rz) ** 2 > 1) continue;
      const front = z > rz * 0.45;
      let c = ((x + y) & 3) === 0 ? GOWN_S : GOWN;
      const vEdge = (y - 9.5) * 1.05;
      if (y >= 10 && front && Math.abs(x) < vEdge) c = mixHex(SKIN, 0xd09a72, 0.15 + 0.1 * sm(10, 16, y));
      else if (y >= 10 && front && Math.abs(Math.abs(x) - vEdge) < 1.1) c = GOLD;
      if (y >= 14 && Math.abs(x) > rx - 2.4) c = mixHex(SKIN, SKIN_D, 0.25);
      if (y === 2 && front) c = GOLD; // 허리 장식
      if (R() < 0.04) c = 0xffffff;
      vox.push([x, y, z, c]);
    }
  }
  // 목걸이
  for (let a = -3; a <= 3; a++) vox.push([a, 12 - Math.round(Math.abs(a) * 0.6) + 2, 4, GOLD]);
  vox.push([0, 11, 4, 0xfff0c0], [0, 10, 4, 0xfff0c0]);
  return vox;
}

function buildSkirt() {
  const R = rng(11);
  const vox: Vox[] = [];
  const wY = 24;
  for (let y = 0; y < wY; y++) {
    const k = y / (wY - 1);
    const rx = 6.4 + (1 - k) * 9.2, rz = 5.0 + (1 - k) * 7.6, zc = -(1 - k) * 2.2;
    for (let x = -17; x <= 17; x++) for (let z = -16; z <= 12; z++) {
      const d = (x / rx) ** 2 + ((z - zc) / rz) ** 2;
      if (d > 1 || d < 0.55) continue;
      const ang = Math.atan2(z - zc, x);
      const fold = 0.84 + 0.16 * Math.sin(ang * 10 + y * 0.14) + 0.05 * Math.sin(ang * 23);
      let c = new THREE.Color(GOWN).multiplyScalar(fold);
      if (R() < 0.05) c = new THREE.Color(0xffffff);
      if (y < 2) c = c.lerp(new THREE.Color(GOLD), 0.35);
      vox.push([x, y + 0.5, z, c.getHex()]);
    }
  }
  return vox;
}

function limb(len: number, r0: number, r1: number, top: number, top2?: number): Vox[] {
  const v: Vox[] = [];
  for (let y = 0; y < len; y++) {
    const t = y / len;
    const r = r0 + (r1 - r0) * t;
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
      if (x * x + z * z <= r * r) {
        const front = z > 0 && x * x + z * z > (r - 1.1) ** 2;
        v.push([x, -y - 0.5, z, mixHex(top, top2 ?? SKIN_D, front ? 0 : 0.18)]);
      }
    }
  }
  return v;
}

function handFist(): Vox[] {
  const v: Vox[] = [];
  for (let y = 0; y < 6; y++) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) {
    if ((x / 2.3) ** 2 + ((y - 2.6) / 3.0) ** 2 + (z / 2.2) ** 2 <= 1) {
      const knuckle = z > 1 && (y === 3 || y === 1);
      v.push([x, -10 - y - 0.5, z, knuckle ? SKIN_D : SKIN]);
    }
  }
  for (let y = 0; y < 3; y++) v.push([2, -11 - y, 2, SKIN], [3, -12 - y, 1, SKIN]); // 엄지
  return v;
}
function handOpen(): Vox[] {
  const v: Vox[] = [];
  for (let y = 0; y < 3; y++) for (let x = -2; x <= 2; x++) for (let z = -1; z <= 1; z++) v.push([x, -10 - y - 0.5, z, SKIN]);
  const lens = [3, 4, 4, 3];
  lens.forEach((L, f) => {
    for (let k = 0; k < L; k++) v.push([-2 + f * 1.3, -13 - k, k * 0.45, k === L - 1 ? mixHex(SKIN, 0xd8a078, 0.5) : SKIN]);
  });
  for (let k = 0; k < 4; k++) v.push([3 + k * 0.6, -11.5 - k * 0.6, 0.4, SKIN]); // 엄지
  return v;
}

function buildMic(): { handle: Vox[]; head: Vox[] } {
  const handle: Vox[] = [], head: Vox[] = [];
  for (let y = 0; y < 6; y++) for (const [x, z] of [[0, 0]]) handle.push([x, -y, z, y === 4 ? GOLD : 0x22222a]);
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (x * x + y * y + z * z <= 4.2) head.push([x, -8 + y, z, ((x + y + z) & 1) ? 0xf0f0f6 : 0xb8b8c6]);
  }
  return { handle, head };
}

class Singer {
  root = new THREE.Group();
  torso = new THREE.Group();
  head = new THREE.Group();
  hairBack = new THREE.Group();
  skirt = new THREE.Group();
  armR = { up: new THREE.Group(), fo: new THREE.Group() };
  armL = { up: new THREE.Group(), fo: new THREE.Group() };
  mic = new THREE.Group();
  mouth: THREE.Mesh;
  gownMat: THREE.MeshStandardMaterial;
  private tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() };

  constructor() {
    const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.0 });
    const hairMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.2 });
    this.gownMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.15, emissive: 0xffe2b0, emissiveIntensity: 0.0 });
    const metal = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.9 });

    this.skirt.add(voxelMesh(buildSkirt(), this.gownMat, H, 1.0));
    this.root.add(this.skirt);

    this.torso.add(voxelMesh(buildTorso(), this.gownMat, H, 1.02));
    this.torso.position.y = 12 * U;
    this.root.add(this.torso);

    const hd = buildHead();
    this.head.add(voxelMesh(hd.vox, hairMat, H, 1.02));
    this.head.position.set(0, 10 * U, 0);
    this.torso.add(this.head);

    this.hairBack.add(voxelMesh(buildBackHair(), hairMat, H, 1.02));
    this.hairBack.position.set(0, 4 * H, -4.6 * H);
    this.head.add(this.hairBack);

    this.mouth = new THREE.Mesh(new THREE.BoxGeometry(4.2 * H, 1 * H, 0.9 * H), new THREE.MeshStandardMaterial({ color: 0x33080e, roughness: 0.7 }));
    this.mouth.position.set(0, hd.mouthY * H, (hd.mouthZ - 0.4) * H);
    this.head.add(this.mouth);

    const arm = (a: { up: THREE.Group; fo: THREE.Group }, sx: number, hand: Vox[]) => {
      const upV = limb(10, 2.9, 2.4, SKIN);
      for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (x * x + y * y + z * z <= 11) upV.push([x, y, z, SKIN]); // 어깨 볼
      const foV = limb(10, 2.3, 1.6, SKIN).concat(hand);
      a.up.add(voxelMesh(upV, skinMat, H, 1.02));
      a.fo.add(voxelMesh(foV, skinMat, H, 1.02));
      a.up.position.set(sx * 5 * U, 7 * U, 0);
      a.fo.position.set(0, -5 * U, 0);
      a.up.add(a.fo);
      this.torso.add(a.up);
    };
    arm(this.armR, -1, handFist());
    arm(this.armL, 1, handOpen());

    // 마이크: 손목 좌표계(마이크 축 = -y)
    const mm = buildMic();
    this.mic.add(voxelMesh(mm.handle, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.6 }), H), voxelMesh(mm.head, metal, H));
    this.mic.position.set(0, -5 * U, 0);
    this.armR.fo.add(this.mic);
  }

  private ik(S: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3, a: { up: THREE.Group; fo: THREE.Group }) {
    const { a: d, b: E, c: mid, q, q2 } = this.tmp;
    const L1 = 5, L2 = 5;
    d.copy(T).sub(S);
    const dist = Math.min(d.length(), L1 + L2 - 0.02);
    d.normalize();
    const T2 = S.clone().addScaledVector(d, dist);
    const aa = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
    mid.copy(S).addScaledVector(d, aa);
    const pp = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    E.copy(mid).addScaledVector(pp, h);
    const down = new THREE.Vector3(0, -1, 0);
    a.up.quaternion.setFromUnitVectors(down, E.clone().sub(S).normalize());
    q2.setFromUnitVectors(down, T2.clone().sub(E).normalize());
    q.copy(a.up.quaternion).invert().multiply(q2);
    a.fo.quaternion.copy(q);
  }

  update(t: number, v: Vocal, inten: number, level: number) {
    const breath = 0.5 + 0.5 * Math.sin(t * 1.15);
    const open = v.on * v.env;
    this.root.rotation.y = Math.sin(t * 0.21) * 0.1 + smooth(0.55, 1, inten) * Math.sin(t * 0.33) * 0.08;
    this.torso.scale.set(1, 1 + 0.012 * breath + 0.01 * open, 1);
    this.torso.rotation.z = Math.sin(t * 0.5) * 0.03 + 0.02;
    this.torso.rotation.x = -0.03 - 0.05 * open * v.pitch;
    this.skirt.rotation.z = Math.sin(t * 0.5 + 1) * 0.012;
    this.skirt.scale.set(1 + 0.008 * breath, 1, 1 + 0.008 * breath);
    const lift = v.on * (0.06 + 0.42 * v.pitch * v.pitch) * (0.4 + 0.6 * inten);
    this.head.rotation.x = 0.05 - lift + Math.sin(t * 0.7) * 0.015;
    this.head.rotation.y = Math.sin(t * 0.31) * 0.14 + 0.06;
    this.head.rotation.z = Math.sin(t * 0.43) * 0.04 - 0.03;
    this.hairBack.rotation.x = 0.08 + Math.sin(t * 1.3) * 0.05 + lift * 0.8;
    this.hairBack.rotation.z = Math.sin(t * 0.9) * 0.05;
    // 모음에 따라 입 모양이 달라진다: i/u 는 좁고 작게, a 는 크게
    this.mouth.scale.set(1 - open * 0.12 - (1 - v.shape) * 0.25 * open, 0.45 + open * 3.4 * (0.25 + 0.75 * v.shape), 1);
    this.gownMat.emissiveIntensity = 0.02 + inten * 0.06 + level * 0.08;

    // 마이크 팔: 팔꿈치를 살짝 벌리고 손은 턱 앞, 마이크는 입을 향한다
    const S = new THREE.Vector3(-5, 7, 0);
    const wr = new THREE.Vector3(-1.4 + Math.sin(t * 0.6) * 0.12, 6.2 + open * 0.25 + Math.sin(t * 0.5) * 0.12, 5.3);
    this.ik(S, wr, new THREE.Vector3(-1, -0.5, 0.15), this.armR);
    const dir = new THREE.Vector3(0.16, 0.9, -0.42).normalize();
    const foQ = this.armR.up.quaternion.clone().multiply(this.armR.fo.quaternion);
    const target = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    this.mic.quaternion.copy(foQ.invert().multiply(target));
    // 왼팔: 내려 → 내밀기 → 하늘로
    const s1 = smooth(0.28, 0.62, inten);
    const s2 = smooth(0.8, 1.0, inten) * (0.55 + 0.45 * v.on);
    const rest = new THREE.Vector3(6.6, 0.8, 1.6);
    const mid = new THREE.Vector3(8.2, 8.5, 6.4);
    const high = new THREE.Vector3(9.2, 15.5, 2.5);
    const T = rest.clone().lerp(mid, s1).lerp(high, s2);
    T.x += Math.sin(t * 0.8) * 0.3 * (0.4 + s1); T.y += Math.sin(t * 0.6 + 1) * 0.4 * s1; T.z += Math.sin(t * 0.7) * 0.3;
    this.ik(new THREE.Vector3(5, 7, 0), T, new THREE.Vector3(1, -0.3 + s2, -0.35), this.armL);
  }
}

// ─── 빔 (볼류메트릭 콘) ─────────────────────────────
function beam(color: THREE.Color, radius: number, length: number) {
  const geo = new THREE.ConeGeometry(radius, length, 40, 1, true);
  geo.translate(0, -length / 2, 0);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: color }, uI: { value: 0.3 }, uLen: { value: length } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT;
      uniform float uLen;
      void main(){ vT = clamp(position.z / uLen, 0., 1.);
        vec4 mv = modelViewMatrix * vec4(position,1.); vV = -mv.xyz; vN = normalMatrix * normal;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vT; uniform vec3 uColor; uniform float uI;
      void main(){ float e = abs(dot(normalize(vN), normalize(vV)));
        float a = pow(e, 1.6) * pow(1.0 - vT, 1.25) * smoothstep(0.0, 0.06, vT);
        gl_FragColor = vec4(uColor * a * uI, 1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

// ─── 분위기 색 (마디 기준 키프레임) ─────────────────────
interface Mood { spot: THREE.Color; back: THREE.Color; wall: THREE.Color }
const KF: [number, string, string, string][] = [
  [0, '#ffe9c4', '#1c2a55', '#ffb45a'],
  [12, '#fff0d8', '#7a3a7a', '#ff8fb0'],
  [20, '#ffd0a0', '#4a2f7a', '#ff7a8a'],
  [29, '#fff0d8', '#7a3a7a', '#ff8fb0'],
  [36, '#ffe6c8', '#3a4a9a', '#7fb0ff'],
  [43, '#ffd0a0', '#4a2f7a', '#ff7a8a'],
  [52, '#fff8ea', '#b06ad0', '#ffd27a'],
  [72, '#ffd9a8', '#24305c', '#ff9a4a'],
  [80, '#ffd9a8', '#141a36', '#ff9a4a'],
];
const kfC = KF.map(([b, s, k, w]) => ({ b, s: new THREE.Color(s), k: new THREE.Color(k), w: new THREE.Color(w) }));
function moodAt(t: number, out: Mood) {
  const b = t / BAR;
  let i = 0;
  while (i < kfC.length - 2 && b > kfC[i + 1].b) i++;
  const a = kfC[i], c = kfC[i + 1];
  const k = smooth(0, 1, (b - a.b) / (c.b - a.b));
  out.spot.copy(a.s).lerp(c.s, k); out.back.copy(a.k).lerp(c.k, k); out.wall.copy(a.w).lerp(c.w, k);
}

// ─── 무대 ─────────────────────────────────────────
export interface FrameIn {
  t: number; shot: Shot; u: number; vocal: Vocal; inten: number; level: number; fade: number;
}

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 1 }, grain: { value: 0.05 }, vig: { value: 1.15 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float fade; uniform float grain; uniform float vig; varying vec2 vUv;
    void main(){
      vec2 c = vUv - .5;
      float ab = 0.0016 * dot(c,c) * 4.0;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + c*ab).r; col.g = texture2D(tDiffuse, vUv).g; col.b = texture2D(tDiffuse, vUv - c*ab).b;
      float v = smoothstep(1.0, 0.25, length(c) * vig);
      col *= mix(1.0, v, 0.8);
      float n = fract(sin(dot(vUv * vec2(1920., 1080.) + fract(time) * 173., vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - .5) * grain;
      gl_FragColor = vec4(col * fade, 1.);
    }`,
};

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 120);
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  final: ShaderPass;
  singer = new Singer();
  mood: Mood = { spot: new THREE.Color(), back: new THREE.Color(), wall: new THREE.Color() };

  key: THREE.SpotLight; rimL: THREE.SpotLight; rimR: THREE.SpotLight; fill: THREE.PointLight;
  keyBeam: THREE.Mesh; sideBeams: THREE.Mesh[] = [];
  led: THREE.InstancedMesh; ledCols = 72; ledRows = 26; ledBase: THREE.Color[] = [];
  edge: THREE.Mesh;
  dust: THREE.Points; dustSeed: Float32Array;
  glitter: THREE.Points; glitSeed: Float32Array;
  aud: { lights: THREE.Points; base: Float32Array; phase: Float32Array; thr: Float32Array; n: number };
  overlay: THREE.Mesh;
  singer2 = new Singer();
  mirror = new THREE.Group();
  led2!: THREE.InstancedMesh;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // 렌더 해상도는 직접 정수 픽셀로 관리한다 (소수 dpr 로 인한 렌더타깃 크기 불일치 → 검은 영역 방지)
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    const sc = this.scene;
    sc.background = new THREE.Color(0x02020a);
    sc.fog = new THREE.FogExp2(0x05060f, 0.028);

    // 조명
    sc.add(new THREE.HemisphereLight(0x33406a, 0x120a0a, 0.22));
    this.key = new THREE.SpotLight(0xffe0b0, 900, 40, 0.3, 0.9, 1.6);
    this.key.position.set(0, 9.5, 5.5); this.key.target.position.set(0, 1.2, 0);
    sc.add(this.key, this.key.target);
    this.rimL = new THREE.SpotLight(0x6fa0ff, 420, 40, 0.5, 0.8, 1.6);
    this.rimL.position.set(-6, 6, -7); this.rimL.target.position.set(0, 1.4, 0);
    this.rimR = new THREE.SpotLight(0xff8ab0, 420, 40, 0.5, 0.8, 1.6);
    this.rimR.position.set(6, 6, -7); this.rimR.target.position.set(0, 1.4, 0);
    sc.add(this.rimL, this.rimL.target, this.rimR, this.rimR.target);
    this.fill = new THREE.PointLight(0xffc890, 4, 12, 1.6);
    this.fill.position.set(0.6, 1.7, 3.2);
    sc.add(this.fill);

    // 무대 바닥: 반투명 어두운 판. 아래에 뒤집은 가수/LED 복제본을 두어 반사처럼 보이게 한다 (추가 렌더 패스 없음)
    this.overlay = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 15.5),
      new THREE.MeshStandardMaterial({ color: 0x06060c, transparent: true, opacity: 0.8, roughness: 0.35, metalness: 0.2 }),
    );
    this.overlay.rotation.x = -Math.PI / 2; this.overlay.position.set(0, 0.004, -3.25);
    sc.add(this.overlay);
    // 무대 앞면 + 객석 바닥
    const front = new THREE.Mesh(new THREE.BoxGeometry(26, 1.0, 0.3), new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.6 }));
    front.position.set(0, -0.5, 4.6); sc.add(front);
    this.edge = new THREE.Mesh(new THREE.BoxGeometry(26, 0.03, 0.04), new THREE.MeshBasicMaterial({ color: 0xffb060 }));
    this.edge.position.set(0, 0.02, 4.48); sc.add(this.edge);
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ color: 0x08080e, roughness: 0.9 }));
    hall.rotation.x = -Math.PI / 2; hall.position.set(0, -0.95, 30); sc.add(hall);
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(60, 26), new THREE.MeshBasicMaterial({ color: 0x030308 }));
    backWall.position.set(0, 6, -10.6); sc.add(backWall);
    // 옆 커튼
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const cur = new THREE.Mesh(new THREE.BoxGeometry(0.9, 12, 0.35), new THREE.MeshStandardMaterial({ color: new THREE.Color(0x2a0d18).multiplyScalar(0.7 + (i % 2) * 0.5), roughness: 0.85 }));
        cur.position.set(sx * (11 + i * 0.85), 5.5, -7 + (i % 2) * 0.3 + i * 0.1); sc.add(cur);
      }
    }
    // 트러스 위 작은 조명들
    const trussMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const truss = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), trussMat, 40);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 40; i++) {
      m4.makeTranslation(-12 + (i % 20) * 1.25, 9 + Math.floor(i / 20) * 0.9, -4 + Math.floor(i / 20) * 5);
      truss.setMatrixAt(i, m4); truss.setColorAt(i, new THREE.Color(0xffe0b0).multiplyScalar(2.5));
    }
    sc.add(truss);

    // LED 스트링 백드롭
    const N = this.ledCols * this.ledRows;
    this.led = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.16, 0.07), new THREE.MeshBasicMaterial(), N);
    let i = 0;
    for (let c = 0; c < this.ledCols; c++) for (let r = 0; r < this.ledRows; r++, i++) {
      const x = -17 + (c / (this.ledCols - 1)) * 34;
      const y = 0.4 + r * 0.36;
      m4.makeTranslation(x, y, -10 + Math.abs(x) * 0.05);
      this.led.setMatrixAt(i, m4);
      this.led.setColorAt(i, new THREE.Color(0x000000));
    }
    sc.add(this.led);

    // 빔
    const spotCol = new THREE.Color(0xffe0b0);
    this.keyBeam = beam(spotCol, 2.4, 14);
    this.keyBeam.position.copy(this.key.position); this.keyBeam.lookAt(0, 0.6, 0);
    sc.add(this.keyBeam);
    for (const [x, c] of [[-7, 0x6fa0ff], [7, 0xff8ab0], [-3.5, 0xd0a0ff], [3.5, 0xffd080]] as const) {
      const b = beam(new THREE.Color(c), 0.9, 15);
      b.position.set(x, 9.3, -6); b.lookAt(x * 0.3, 0, -1);
      sc.add(b); this.sideBeams.push(b);
    }

    // 먼지
    const dn = 520;
    this.dustSeed = new Float32Array(dn * 4);
    const r = rng(90);
    const dpos = new Float32Array(dn * 3);
    for (let k = 0; k < dn; k++) { this.dustSeed.set([r(), r(), r(), r()], k * 4); }
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dpos, 3)),
      new THREE.PointsMaterial({ size: 0.05, map: dotTexture(), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe6c0 }));
    this.dust.frustumCulled = false; sc.add(this.dust);
    // 글리터
    const gn = 300;
    this.glitSeed = new Float32Array(gn * 4);
    for (let k = 0; k < gn; k++) this.glitSeed.set([r(), r(), r(), r()], k * 4);
    this.glitter = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(gn * 3), 3)),
      new THREE.PointsMaterial({ size: 0.085, map: dotTexture(0.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe0a0 }));
    this.glitter.frustumCulled = false; sc.add(this.glitter);

    // 가수
    sc.add(this.singer.root);
    // 바닥 반사용 복제본 (y 뒤집기). 가수와 LED 인스턴스 버퍼는 공유한다.
    this.led2 = new THREE.InstancedMesh(this.led.geometry, this.led.material, this.led.count);
    this.led2.instanceMatrix = this.led.instanceMatrix;
    this.led2.instanceColor = this.led.instanceColor;
    this.mirror.scale.y = -1;
    this.mirror.add(this.singer2.root, this.led2);
    sc.add(this.mirror);

    // 객석 (실루엣)
    const rows = 11, per = 30;
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.27, 0.3, 0.27), new THREE.MeshStandardMaterial({ color: 0x0d0d16, roughness: 0.9 }), rows * per);
    const bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.5, 0.36), new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.9 }), rows * per);
    const ra = rng(2024);
    const lightsPos: number[] = [];
    let hi = 0;
    for (let row = 0; row < rows; row++) {
      for (let c = 0; c < per; c++, hi++) {
        const x = -15.5 + (c / (per - 1)) * 31 + (ra() - 0.5) * 0.7 + (row % 2) * 0.4;
        const z = 7.4 + row * 1.25 + (ra() - 0.5) * 0.3;
        const base = -0.95 + row * 0.16;
        const hgt = 1.02 + ra() * 0.16;
        m4.makeTranslation(x, base + hgt + 0.33, z); heads.setMatrixAt(hi, m4);
        m4.makeTranslation(x, base + hgt - 0.02, z); bodies.setMatrixAt(hi, m4);
        if (ra() < 0.3) lightsPos.push(x + (ra() - 0.5) * 0.3, base + hgt + 0.85 + ra() * 0.35, z);
      }
    }
    sc.add(heads, bodies);
    const ln = lightsPos.length / 3;
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lightsPos), 3));
    lgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ln * 3), 3));
    const lights = new THREE.Points(lgeo, new THREE.PointsMaterial({ size: 0.34, map: dotTexture(0.5), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    lights.frustumCulled = false; sc.add(lights);
    const phase = new Float32Array(ln), thr = new Float32Array(ln);
    for (let k = 0; k < ln; k++) { phase[k] = ra() * 100; thr[k] = ra(); }
    this.aud = { lights, base: new Float32Array(lightsPos), phase, thr, n: ln };

    // 후처리
    const size = new THREE.Vector2(); this.renderer.getSize(size);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(sc, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.6, 0.6, 0.85);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
  }

  resize(w: number, h: number) {
    // 정수 픽셀 크기로 통일 (dpr 은 최대 1.75 배까지만)
    const q = Math.min(window.devicePixelRatio || 1, 1.75);
    const pw = Math.max(2, Math.floor(w * q)), ph = Math.max(2, Math.floor(h * q));
    this.renderer.setSize(pw, ph, false);
    this.composer.setSize(pw, ph);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private cameraFor(shot: Shot, u: number, t: number) {
    const k = u * u * (3 - 2 * u);
    const cam = this.camera;
    if (shot.orbit) {
      const o = shot.orbit;
      const a = lerp(o.a0, o.a1, k), r = lerp(o.r0, o.r1, k), y = lerp(o.y0, o.y1, k);
      cam.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
      cam.lookAt(0, o.ly, 0);
    } else {
      cam.position.set(lerp(shot.p0[0], shot.p1[0], k), lerp(shot.p0[1], shot.p1[1], k), lerp(shot.p0[2], shot.p1[2], k));
      cam.lookAt(lerp(shot.l0[0], shot.l1[0], k), lerp(shot.l0[1], shot.l1[1], k), lerp(shot.l0[2], shot.l1[2], k));
    }
    const s = shot.shake;
    cam.position.x += (Math.sin(t * 1.7) + Math.sin(t * 2.9 + 1)) * s;
    cam.position.y += (Math.sin(t * 1.3 + 2) + Math.sin(t * 3.1)) * s * 0.7;
    cam.fov = lerp(shot.f0, shot.f1, k);
    cam.updateProjectionMatrix();
  }

  private c1 = new THREE.Color();
  render(f: FrameIn) {
    const { t, inten, level } = f;
    moodAt(t, this.mood);
    const m = this.mood;
    const reveal = smooth(0.4, 3.6, t); // 오프닝: 스포트라이트가 서서히 켜진다
    const lightK = 0.12 + 0.88 * reveal;

    // 조명
    this.key.color.copy(m.spot);
    this.key.intensity = (70 + inten * 110) * lightK * (1 + level * 0.2);
    this.rimL.color.copy(m.back).lerp(new THREE.Color(0x6fa0ff), 0.5);
    this.rimR.color.copy(m.wall).lerp(new THREE.Color(0xffc79a), 0.6);
    const rimK = smooth(0.5, 5, t) * (0.25 + inten * 0.9);
    this.rimL.intensity = 90 * rimK; this.rimR.intensity = 85 * rimK;
    this.fill.intensity = 2.2 + inten * 3;
    (this.keyBeam.material as THREE.ShaderMaterial).uniforms.uI.value = (0.1 + inten * 0.16) * reveal;
    (this.keyBeam.material as THREE.ShaderMaterial).uniforms.uColor.value.copy(m.spot);
    this.sideBeams.forEach((b, i) => {
      const s = smooth(0.5, 0.95, inten) * (0.6 + 0.4 * Math.sin(t * 0.5 + i));
      (b.material as THREE.ShaderMaterial).uniforms.uI.value = s * 0.12;
      b.rotation.z = Math.sin(t * 0.4 + i * 1.7) * 0.08;
      b.lookAt(Math.sin(t * 0.3 + i * 2) * 3, 0, -1 + Math.cos(t * 0.27 + i) * 2);
    });
    (this.edge.material as THREE.MeshBasicMaterial).color.copy(m.wall).multiplyScalar(0.2 + inten * 0.9);
    this.bloom.strength = 0.35 + inten * 0.35 + level * 0.15;
    (this.scene.fog as THREE.FogExp2).color.copy(m.back).multiplyScalar(0.09);
    (this.scene.background as THREE.Color).copy(m.back).multiplyScalar(0.03);

    // LED 백드롭
    const ledK = 0.01 + smooth(3.0, 8, t) * (0.06 + inten * 0.6);
    let i = 0;
    const col = this.c1;
    for (let c = 0; c < this.ledCols; c++) {
      const ph = c * 0.61;
      for (let r = 0; r < this.ledRows; r++, i++) {
        const fall = ((t * (0.25 + inten * 0.5) + Math.sin(ph) * 3 + ph * 0.5) % 1);
        const yy = r / this.ledRows;
        const streak = Math.pow(Math.max(0, 1 - Math.abs(((yy + fall) % 1) - 0.5) * 3.2), 2.2);
        const twinkle = 0.5 + 0.5 * Math.sin(t * 2.1 + c * 1.3 + r * 0.7);
        const v = ledK * (0.18 + 0.9 * streak + 0.25 * twinkle);
        col.copy(m.wall).lerp(m.back, yy * 0.6).multiplyScalar(v * 1.1);
        this.led.setColorAt(i, col);
      }
    }
    this.led.instanceColor!.needsUpdate = true;

    // 먼지 / 글리터
    const dp = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < dp.count; k++) {
      const a = this.dustSeed[k * 4], b = this.dustSeed[k * 4 + 1], c = this.dustSeed[k * 4 + 2], d = this.dustSeed[k * 4 + 3];
      dp.setXYZ(k,
        (a - 0.5) * 9 + Math.sin(t * 0.13 + d * 20) * 0.6,
        ((b * 9 + 9 - t * (0.03 + d * 0.05)) % 9),
        (c - 0.35) * 11 + Math.cos(t * 0.11 + a * 20) * 0.6);
    }
    dp.needsUpdate = true;
    (this.dust.material as THREE.PointsMaterial).opacity = 0.15 + 0.55 * reveal;
    const gp = this.glitter.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < gp.count; k++) {
      const a = this.glitSeed[k * 4], b = this.glitSeed[k * 4 + 1], c = this.glitSeed[k * 4 + 2], d = this.glitSeed[k * 4 + 3];
      gp.setXYZ(k, (a - 0.5) * 7 + Math.sin(t * 0.9 + d * 30) * 0.3, ((b * 8 + 8 - t * (0.35 + d * 0.5)) % 8), (c - 0.5) * 6 + Math.cos(t * 0.7 + a * 30) * 0.3);
    }
    gp.needsUpdate = true;
    (this.glitter.material as THREE.PointsMaterial).opacity = smooth(0.85, 1, inten) * 0.9;

    // 객석의 불빛
    const cp = this.aud.lights.geometry.attributes.color as THREE.BufferAttribute;
    const lit = smooth(0.15, 0.9, inten) * 1.05;
    for (let k = 0; k < this.aud.n; k++) {
      const on = this.aud.thr[k] < lit ? 1 : 0;
      const fl = 0.75 + 0.25 * Math.sin(t * 6 + this.aud.phase[k]) * Math.sin(t * 3.7 + this.aud.phase[k] * 2);
      const v = on * fl * (0.9 + level * 0.6);
      cp.setXYZ(k, v * 1.6, v * 1.0, v * 0.42);
    }
    cp.needsUpdate = true;
    const lp = this.aud.lights.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < this.aud.n; k++) {
      lp.setXYZ(k, this.aud.base[k * 3] + Math.sin(t * 1.1 + this.aud.phase[k]) * 0.08 * inten, this.aud.base[k * 3 + 1] + Math.sin(t * 1.7 + this.aud.phase[k]) * 0.03, this.aud.base[k * 3 + 2]);
    }
    lp.needsUpdate = true;

    this.singer.update(t, f.vocal, inten, level);
    this.singer2.update(t, f.vocal, inten, level);
    this.cameraFor(f.shot, f.u, t);

    this.final.uniforms.time.value = t;
    this.final.uniforms.fade.value = f.fade;
    this.composer.render();
  }
}
