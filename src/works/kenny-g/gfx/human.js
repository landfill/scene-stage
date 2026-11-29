// 관절이 있는 복셀 휴먼 — 몸통/머리/팔(2관절 IK)/다리(무릎)
import * as THREE from 'three';
import { Vox, rng, lerpColor } from './voxel.js';

export const S = 0.04; // 1복셀 = 4cm
// 체형 비율 (2cm 반복셀 단위). 키 약 1.8m 기준: 손끝이 허벅지 중간에 오고, 다리가 키의 절반을 넘는다
const UA = 16, FA = 15;          // 상완, 전완(팔꿈치→손목)
const TH = 22, SN = 21;          // 허벅지, 정강이(무릎→발목)
export const HIP = (TH + SN + 3) * S / 2; // 선 자세의 골반 높이 = 다리 전체 길이(발 높이 3 포함)
const SIT_HIP = 21 * S;          // 앉은 자세의 골반 높이: 의자·좌석에 맞춰 둔 값이라 다리 길이와 무관하게 유지
const DOWN = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Vector3();

const SKIN = [0xe8b896, 0xd9a07c, 0xc68863, 0xf1c9a8, 0x9a6a4a];

function part(vox, pivot) {
  const g = vox.upsample(2, true).build({ scale: S / 2, pivot: [pivot[0] * 2, pivot[1] * 2, pivot[2] * 2], jitter: 0.03 });
  return g;
}

function buildTorso(o) {
  const v = new Vox();
  const { top, accent, skin, dress, jacket } = o;
  for (let y = 0; y <= 14; y++) {
    const half = y < 3 ? 5 : y < 12 ? 6 : 6;
    const waist = y >= 3 && y <= 7 ? 5 : half;
    const hw = dress && y < 9 ? (y < 6 ? 4 : 5) : waist;
    for (let x = -hw; x <= hw; x++) for (let z = -3; z <= 3; z++) {
      if ((Math.abs(x) === hw) && Math.abs(z) === 3 && (y < 2 || y > 12)) continue;
      v.set(x, y, z, top);
    }
  }
  // 어깨
  for (let x = -7; x <= 7; x++) for (let z = -2; z <= 2; z++) for (let y = 12; y <= 14; y++) if (Math.abs(x) >= 7) v.set(x, y, z, top);
  if (jacket) {
    // 라펠 + 셔츠 V
    for (let y = 4; y <= 14; y++) {
      const w = Math.max(0, Math.floor((y - 4) / 3.2));
      for (let x = -w; x <= w; x++) v.set(x, y, 3, accent);
    }
    for (let y = 6; y <= 13; y++) { v.set(-3 + (14 - y) % 2 * 0, y, 3, top); }
    for (let y = 5; y <= 14; y++) { const a = Math.round((y - 4) * 0.55); v.set(-a - 1, y, 3, top); v.set(a + 1, y, 3, top); v.set(-a - 1, y, 4, top); v.set(a + 1, y, 4, top); }
    // 벨트
    v.box(-5, 1, 3, 5, 1, 3, 0x14110f);
  }
  if (dress) {
    // 치마: 아래로 퍼지는 A라인 (골반 기준 아래로)
    // 네크라인 / 소매 없음 느낌
    v.box(-3, 14, 3, 3, 14, 3, skin);
    v.box(-2, 13, 3, 2, 13, 3, skin);
  } else if (!jacket) {
    v.box(-2, 14, 3, 2, 14, 3, accent);
  }
  if (!dress) return part(v, [0, 0, 0]);
  // 치마(2cm 복셀): 허리에서 부드럽게 퍼지는 A라인, 세로 주름과 밑단
  const up = v.upsample(2, true);
  const sk = new Vox();
  for (let y = -27; y <= 1; y++) {
    const t = (1 - y) / 28, rBase = 9.5 + t * 8.5 + Math.sin(t * 3.1) * 1.2;
    for (let x = -22; x <= 22; x++) for (let z = -20; z <= 20; z++) {
      const ang = Math.atan2(z, x);
      const pleat = Math.sin(ang * 13 + t * 1.5);
      const r = rBase + pleat * (0.4 + t * 1.3), rz = r * 0.82;
      const d = (x * x) / (r * r) + (z * z) / (rz * rz);
      if (d > 1 || d < 0.62) continue;                 // 속이 빈 껍질
      let c = lerpColor(top, 0x000000, 0.1 * (1 - (pleat * 0.5 + 0.5)) + 0.05 * t);
      if (y <= -26) c = lerpColor(top, 0xffffff, 0.25);
      else if (y === -24) c = lerpColor(top, 0x000000, 0.12);
      sk.set(x, y, z, c);
    }
  }
  for (let x = -10; x <= 10; x++) for (let z = -8; z <= 8; z++) if ((x * x) / 100 + (z * z) / 64 <= 1) up.set(x, 1, z, lerpColor(top, 0x000000, 0.18)); // 허리끈
  const g = up.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
  // 치마는 별도 메시: 다리 각도에 따라 셰이더에서 흔들린다
  const sg = sk.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
  for (const m of [...sg.children]) { m.userData.skirt = true; g.add(m); }
  return g;

}

function buildNeckHead(o) {
  const v = new Vox();
  const { skin, hairStyle, hair, hair2, seed = 3 } = o;
  const R = rng(seed);
  // 머리카락
  const hc = (x, y, z) => {
    const t = hash(x, y, z);
    return t < 0.28 ? hair2 : t < 0.5 ? lerpColor(hair, hair2, 0.5) : hair;
  };
  const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  if (hairStyle === 'curly') {
    // 케니: 두피 캡(얇게) — 긴 곱슬 가닥은 아래에서 고해상도로 한 올씩 만든다
    v.ellipsoid(0, 7.6, -0.6, 5.2, 5.8, 5.4, hc, 0, (x, y, z) => (z > 2 && y < 9 && Math.abs(x) < 5) || (z > 3 && y < 11 && Math.abs(x) < 4));
  } else if (hairStyle === 'long') {
    // 길고 웨이브진 머리
    v.ellipsoid(0, 7, -0.6, 5.7, 6.0, 5.6, hc, 0, (x, y, z) => z > 2 && y < 10 && Math.abs(x) < 4);
    v.box(-4, 10, 3, 4, 12, 4, hair); v.box(-4, 9, 3, -3, 10, 3, hair); v.box(3, 9, 3, 4, 10, 3, hair);
    for (let y = -13; y <= 3; y++) {
      const wave = Math.round(Math.sin(y * 0.55) * 1.2);
      for (let x = -6; x <= 6; x++) for (let z = -5; z <= -1; z++) {
        const edge = z < -4; // 성긴 틈은 맨 바깥 한 겹에만: 안쪽 겹은 빈틈없이 채워야 등 쪽 옷이 비치지 않는다
        if (hash(x, y + 100, z) > 0.2 || !edge) { if (Math.abs(x + wave * 0.5) <= (y < -9 ? 4 : y < -1 ? 5 : 6)) v.set(x, y, z, hc(x, y, z)); } // 어깨 아래로는 팔 안쪽으로 좁힌다 (팔이 머리카락을 뚫지 않게)
      }
      for (const sx of [-6, 6]) for (let z = -1; z <= 2; z++) if (y > -2 && (hash(sx, y, z) > 0.25)) v.set(sx + (sx > 0 ? wave * 0 : 0), y, z, hc(sx, y, z));
    }
    // 앞으로 내려온 머리
    for (const sx of [-5, 5]) for (let y = -8; y <= 7; y++) for (let z = 0; z <= 3; z++) if (hash(sx, y + 50, z) > 0.2) v.set(sx, y, z, hc(sx, y, z));
  } else if (hairStyle === 'short') {
    v.ellipsoid(0, 7.5, -0.5, 5.4, 5.6, 5.4, hc, 0, (x, y, z) => z > 2 && y < 11);
    v.box(-4, 11, 2, 4, 12, 4, hair);
  } else if (hairStyle === 'grey') {
    v.ellipsoid(0, 7.5, -0.5, 5.4, 5.4, 5.3, hc, 0, (x, y, z) => z > 2 && y < 11);
    v.box(-4, 11, 2, 4, 12, 4, hair);
  }
  // ── 고해상도 머리/목/얼굴 (2배 해상도)
  const up = v.upsample(2, true);
  const F = new Vox();
  const sk = (x, y, z) => lerpColor(skin, 0x000000, 0.05 * (1 - z / 10) + 0.015 * hash(x, y, z));
  const surf = (x, y) => { for (let z = 12; z >= -12; z--) if (F.has(x, y, z)) return z; return -99; };
  for (let x = -10; x <= 10; x++) for (let y = 0; y <= 27; y++) for (let z = -10; z <= 11; z++) {
    const jaw = y < 11 ? 0.72 + 0.28 * Math.max(0, (y - 1)) / 10 : 1;
    const dx = x / (8.6 * jaw), dy = (y - 14.5) / 12.6, dz = (z - 0.5) / (9.4 * (y < 7 ? 0.82 + 0.03 * y : 1));
    if (dx * dx + dy * dy + dz * dz <= 1) F.set(x, y, z, sk(x, y, z));
  }
  // 목 / 어깨선
  for (let x = -4; x <= 4; x++) for (let y = -6; y <= 3; y++) for (let z = -3; z <= 4; z++) if (x * x + z * z * 1.2 <= 17) F.set(x, y, z, lerpColor(skin, 0x000000, 0.1));
  // 귀
  for (const sx of [-1, 1]) for (let y = 12; y <= 18; y++) for (let z = -1; z <= 3; z++) if ((y - 15) ** 2 / 9 + (z - 1) ** 2 / 5 <= 1) F.set(sx * 9, y, z, lerpColor(skin, 0xb04030, 0.12)), F.set(sx * 10, y, z, lerpColor(skin, 0xb04030, 0.16));
  const dark = 0x2a1810, flush = lerpColor(skin, 0xff6a60, 0.22), lipC = lerpColor(skin, 0xa83a34, 0.55);
  // 눈 (감은 눈: 눈꺼풀 곡선 + 속눈썹), 눈썹, 눈두덩
  for (const sx of [-1, 1]) {
    for (let k = 3; k <= 6; k++) { const x = sx * k, z = surf(x, 15); if (z > -99) { F.set(x, 15, z, dark); F.set(x, 16, z, lerpColor(skin, 0x6a3a30, 0.25)); } }
    for (let k = 3; k <= 7; k++) { const x = sx * k, z = surf(x, 19 - (k > 5 ? 1 : 0)); if (z > -99) { F.set(x, 19 - (k > 5 ? 1 : 0), z + 1, hair2); F.set(x, 20 - (k > 5 ? 1 : 0), z, hair2); } }
    for (const [x, y] of [[4, 8], [5, 8], [4, 9], [5, 9]]) { const z = surf(sx * x, y); if (z > -99) F.set(sx * x, y, z, flush); }
  }
  // 코
  for (let y = 9; y <= 15; y++) { const z = surf(0, y); if (z > -99) for (let k = 1; k <= (y < 11 ? 4 : y < 13 ? 3 : 1); k++) F.set(0, y, z + k, lerpColor(skin, 0x000000, 0.05 * k)); }
  { const z = surf(0, 10); for (const sx of [-1, 1]) { F.set(sx * 1, 9, z + 2, lerpColor(skin, 0x000000, 0.1)); F.set(sx * 2, 9, z + 1, lerpColor(skin, 0x000000, 0.08)); F.set(sx * 1, 8, z + 1, dark); } }
  // 입술 / 턱 라인
  for (let x = -4; x <= 4; x++) { const z = surf(x, 5); if (z > -99) { F.set(x, 5, z, lipC); F.set(x, 6, z, lerpColor(lipC, skin, 0.3)); } }
  for (let x = -3; x <= 3; x++) { const z = surf(x, 3); if (z > -99) F.set(x, 3, z, lerpColor(lipC, skin, 0.15)); }
  for (const x of [-4, 4]) { const z = surf(x, 5); if (z > -99) F.set(x, 5, z, lerpColor(skin, 0x6a2a2a, 0.3)); }
  for (const [k, vv] of F.m) if (!up.m.has(k)) up.m.set(k, vv);
  if (hairStyle === 'curly') {
    // 고해상도 곱슬 가닥: 두피에서 시작해 나선으로 말리며 어깨 아래까지 흘러내린다
    const NS = 150;
    for (let i = 0; i < NS; i++) {
      const a = (R() * 2 - 1) * Math.PI;              // 0 = 뒤통수, ±π = 얼굴 정면
      const front = Math.abs(a) > 2.15;               // 얼굴 쪽: 짧은 앞머리만
      const side = Math.abs(a) > 1.25 && !front;      // 귀 옆: 어깨 앞으로 흘러내림
      const len = front ? 5 + R() * 4 : 26 + R() * 16;
      const y0 = front ? 24 + R() * 2 : 18 + R() * 8;
      const ph = R() * 6.28, cw = 0.75 + R() * 0.5, amp = 1.0 + R() * 0.9;
      const c0 = lerpColor(hair, hair2, R()), c1 = lerpColor(c0, 0xd9a860, 0.35);
      for (let k = 0; k < len; k++) {
        const y = Math.round(y0 - k);
        // 머리 위에서는 두상 반지름을 따라가고, 아래로 내려오면 목·어깨 선으로 퍼진다
        const hy = Math.max(-1, Math.min(1, (y - 14.5) / 12.6));
        let r = y > 4 ? 9.4 * Math.sqrt(Math.max(0.12, 1 - hy * hy)) + 0.8 : 8.2 + Math.min(5, (4 - y) * 0.42);
        if (!side && y <= 4) r = 7.4 + Math.min(2.5, (4 - y) * 0.2);
        const x = Math.sin(a) * r + Math.sin(k * cw + ph) * amp;
        const z = -Math.cos(a) * r * 1.04 + 0.5 + Math.cos(k * cw + ph) * amp;
        if (z > 5 && y < 21 && Math.abs(x) < 7.5) continue;   // 얼굴은 가리지 않는다
        const col = k > len * 0.6 ? c1 : (k % 5 === 0 ? lerpColor(c0, 0x000000, 0.2) : c0);
        const xi = Math.round(x), zi = Math.round(z);
        up.set(xi, y, zi, col); up.set(xi + (x > xi ? 1 : -1), y, zi, col);
        if (k % 2) up.set(xi, y, zi + (z > zi ? 1 : -1), col);
      }
    }
  }
  return up.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.008 });
}

function buildArm(o, side) {
  const up = new Vox(), fo = new Vox();
  const { top, skin, sleeve = top, cuff } = o;
  // 2cm 복셀로 직접 조형: 둥근 어깨 → 팔꿈치 → 손목으로 가늘어지는 타원 단면
  const slim = o.dress ? 0.84 : 1.0;                 // 민소매(드레스)는 맨팔이라 조금 가늘게
  const tube = (v, y, rx, rz, col) => {
    for (let x = -5; x <= 4; x++) for (let z = -5; z <= 4; z++) {
      const dx = (x + 0.5) / rx, dz = (z + 0.5) / rz;
      if (dx * dx + dz * dz <= 1) v.set(x, y, z, col);
    }
  };
  // 상완 (피벗=어깨 위쪽, 아래로 -y): 어깨는 둥글게 솟고 팔꿈치로 갈수록 가늘다
  for (let y = 3; y >= -UA; y--) {
    const t = Math.max(0, -y) / UA;
    const cap = y > 0 ? Math.sqrt(Math.max(0.05, 1 - (y / 3.6) ** 2)) : 1;
    const r = (3.7 - t * 0.9 + Math.exp(-((t - 0.35) ** 2) / 0.06) * 0.25) * cap * slim;
    tube(up, y, r, r * 1.05, o.dress && y < -5 ? skin : sleeve);
  }
  // 전완: 팔꿈치 아래가 살짝 도톰했다가 손목으로 가늘어진다
  const fu = new Vox();
  for (let y = 0; y >= -FA; y--) {
    const t = -y / FA;
    const r = (2.9 + Math.exp(-((t - 0.2) ** 2) / 0.05) * 0.35 - t * 0.85) * slim + (o.dress ? 0 : 0.25);
    const col = o.dress || y <= 1 - FA ? skin : (cuff && y <= 4 - FA ? cuff : sleeve);
    tube(fu, y, Math.max(2.0, r), Math.max(2.0, r * 0.95), col);
  }
  // 손: 손바닥 + 네 손가락(+z 방향, 끝마디 굽힘) + 엄지
  const sk2 = lerpColor(skin, 0x000000, 0.06), tip = lerpColor(skin, 0xffd0c0, 0.25);
  const H = -FA; // 손목 높이
  for (let x = -2; x <= 1; x++) for (let y = H - 5; y <= H - 1; y++) for (let z = -2; z <= 1; z++) fu.set(x, y, z, skin);
  for (let x = -2; x <= 1; x++) {
    const len = x === -2 || x === 1 ? 4 : 5;
    for (let z = 2; z < 2 + len; z++) for (let y = H - 4; y <= H - 3; y++) fu.set(x, y, z, z > len ? tip : skin);
    fu.set(x, H - 5, 1 + len, tip); fu.set(x, H - 5, len, sk2);
  }
  const tx = side === 'L' ? -3 : 2;
  for (let z = -1; z <= 3; z++) fu.set(tx, H - 3, z, skin); fu.set(tx, H - 4, 3, tip); fu.set(tx, H - 3, 4, tip);
  return [up.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 }), fu.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.015 })];
}

function buildLeg(o) {
  // 2cm 복셀로 직접 조형: 허벅지 → 무릎 → 종아리 → 발목으로 가늘어지는 타원 단면, 둥근 발
  const th = new Vox(), sh = new Vox();
  const { pants, shoe, skin, bare } = o;
  const slim = bare ? 0.84 : 1.0;                  // 맨다리는 조금 가늘게, 바지는 통이 있다
  const tube = (v, y, rx, rz, cz, col) => {
    for (let x = -6; x <= 6; x++) for (let z = -7; z <= 7; z++) {
      const dx = (x + 0.0) / rx, dz = (z - cz) / rz;
      if (dx * dx + dz * dz <= 1) v.set(x, y, z, typeof col === 'function' ? col(x, y, z) : col);
    }
  };
  // 허벅지 (y 0 → -TH)
  for (let y = 0; y >= -TH; y--) {
    const t = -y / TH;
    const r = (4.9 - t * 1.5) * slim;
    const col = o.dress ? (y > -16 ? o.top : skin) : pants;
    tube(th, y, r, r * 1.05, 0, bare && !o.dress ? pants : col);
  }
  // 정강이 (y 0 → -SN): 무릎, 종아리 볼륨, 발목
  for (let y = 0; y >= (bare ? -SN - 1 : -SN); y--) {
    const t = Math.min(1, -y / SN);
    const calf = Math.exp(-((t - 0.3) ** 2) / 0.05) * 0.9;
    const r = (3.5 - t * (bare ? 0.75 : 1.4) + calf * (bare ? 0.6 : 0.25)) * slim + (bare ? 0 : 0.5 * (1 - t) + 0.6);
    tube(sh, y, Math.max(bare ? 2.6 : 1.9, r), Math.max(bare ? 2.7 : 2.0, r * 1.08), -calf * 0.6, bare ? skin : pants);
  }
  if (!bare) tube(sh, -SN, 3.3, 3.6, 0.3, lerpColor(pants, 0x000000, 0.2)); // 바짓단
  // 발 / 신발 (앞 = +z)
  const sole = lerpColor(shoe, 0x000000, 0.4);
  // 맨발은 작고 낮게(발목과 비율이 맞게), 신발은 조금 크게
  const fz1 = bare ? 7 : 10, fw = bare ? 2.6 : 3.2, fy0 = bare ? -SN - 2 : -SN - 1;
  for (let y = -SN - 3; y <= fy0; y++) for (let x = -3; x <= 3; x++) for (let z = (bare ? -3 : -4); z <= fz1; z++) {
    const w = z > fz1 - 4 ? fw - (z - (fz1 - 4)) * 0.5 : z < -2 ? fw - 0.5 : fw;
    const top = y === fy0 ? (z > 2 ? false : true) : true;   // 발등은 앞으로 갈수록 낮아진다
    if (Math.abs(x) <= w && top) sh.set(x, y, z, y === -SN - 3 ? sole : shoe);
  }
  return [th.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 }), sh.build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 })];
}

// 같은 옷차림의 파츠는 한 번만 메싱하고 지오메트리를 공유한다
const GC = new Map();
const cached = (key, fn) => { let g = GC.get(key); if (!g) { g = fn(); GC.set(key, g); } return Array.isArray(g) ? g.map((x) => x.clone()) : g.clone(); };
const W_BASE = { skin: 0xefc3a2, hair: 0x9a3a1a, hair2: 0xc0602a, hairStyle: 'long', top: 0xf3ead8, accent: 0xf3ead8, bare: true, shoe: 0xefc3a2, seed: 71 };
export const CAST = {
  woman: { ...W_BASE, dress: true },
  womanSit: { ...W_BASE, dress: false, pants: 0xe2d4b8 },
  man: { skin: 0xd9a888, hair: 0x3a281a, hair2: 0x5a3c26, hairStyle: 'short', top: 0x2f4058, accent: 0x2f4058, pants: 0x3a3a44, shoe: 0x201810, seed: 72 },
};

export function makeHuman(opts = {}) {
  const o = {
    skin: SKIN[0], hair: 0x5a3a20, hair2: 0x8a5a30, hairStyle: 'short', top: 0x222226, accent: 0x111114, pants: 0x1a1a1f, shoe: 0x0e0e10,
    jacket: false, dress: false, bare: false, cuff: null, sleeve: undefined, seed: 5, ...opts,
  };
  if (o.sleeve === undefined) o.sleeve = o.top;
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = HIP; root.add(hips);
  const K = (...a) => a.join('|');
  const torso = cached(K('T', o.top, o.accent, o.skin, o.dress, o.jacket), () => buildTorso(o)); hips.add(torso);
  const chest = new THREE.Group(); chest.position.y = 0; hips.add(chest); // 확장 여지
  const headPivot = new THREE.Group(); headPivot.position.set(0, 15 * S, 0); hips.add(headPivot);
  headPivot.add(cached(K('H', o.skin, o.hairStyle, o.hair, o.hair2, o.seed), () => buildNeckHead(o)));
  const arms = {};
  for (const [name, sx] of [['R', -1], ['L', 1]]) {
    const piv = new THREE.Group(); piv.position.set(sx * 8 * S, 13.5 * S, 0); hips.add(piv);
    const [u, f] = cached(K('A', name, o.top, o.skin, o.sleeve, o.cuff, o.dress), () => buildArm(o, name));
    const upper = new THREE.Group(); upper.add(u); piv.add(upper);
    const fore = new THREE.Group(); fore.position.y = -UA * S / 2; upper.add(fore); fore.add(f);
    arms[name] = { piv, upper, fore, sx, lu: UA * S / 2, lf: (FA / 2 + 1.2) * S }; // lf: 팔꿈치→손바닥 중심
  }
  const legs = {};
  for (const [name, sx] of [['R', -1], ['L', 1]]) {
    const piv = new THREE.Group(); piv.position.set(sx * 3 * S, HIP, 0); root.add(piv);
    const [t, s] = cached(K('L', o.pants, o.shoe, o.skin, o.bare, o.dress, o.dress ? o.top : 0), () => buildLeg(o));
    const thigh = new THREE.Group(); thigh.add(t); piv.add(thigh);
    const shin = new THREE.Group(); shin.position.y = -TH * S / 2; thigh.add(shin); shin.add(s);
    legs[name] = { piv, thigh, shin };
  }
  // 치마 흔들림: 좌우 절반이 각자 그쪽 다리의 각도를 약간 늦게 따라간다
  torso.traverse((m) => {
    if (!m.isMesh || !m.userData.skirt) return;
    const U = { uL: { value: 0 }, uR: { value: 0 }, uSway: { value: 0 } };
    const mat = m.material.clone();
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uL, uR, uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sd = max(0.0, 0.02 - position.y);
        float sw = smoothstep(-0.07, 0.07, position.x);
        float ang = mix(uR, uL, sw);
        transformed.z += -sin(ang) * sd * 0.95;
        transformed.y += (1.0 - cos(ang)) * sd * 0.6;
        transformed.x += uSway * sd * sd * 1.2;`);
    };
    mat.customProgramCacheKey = () => 'skirt';
    m.material = mat;
    let last = 0;
    m.onBeforeRender = () => {
      const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000) || 0.016; last = now;
      const k = Math.min(1, dt * 9);
      U.uL.value += (legs.L.thigh.rotation.x - U.uL.value) * k;
      U.uR.value += (legs.R.thigh.rotation.x - U.uR.value) * k;
      U.uSway.value += (hips.rotation.z * 0.8 - U.uSway.value) * Math.min(1, dt * 4);
    };
  });
  // 긴 머리 바람: 목 아래로 늘어진 머리카락이 뒤(-z)로 날린다. h.wind (0..1) 로 세기를 준다
  const WU = { uWind: { value: 0 }, uWT: { value: 0 }, uHead: { value: new THREE.Vector3() } };
  if (o.hairStyle === 'long') headPivot.traverse((m) => {
    if (!m.isMesh) return;
    const mat = m.material.clone();
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, WU);
      sh.vertexShader = 'uniform float uWind, uWT; uniform vec3 uHead;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        // 늘어진 머리는 머리를 따라 통째로 돌지 않고 아래로 드리운다: 고개를 들거나 기울여도 등을 파고들지 않게 되돌린다
        float hd = max(0.0, -position.y);
        float hg = smoothstep(0.0, 0.22, hd) * smoothstep(0.06, 0.2, length(position.xz));
        float hy = -uHead.y * hg * 0.35, hc = cos(hy), hs = sin(hy);
        transformed.xz = vec2(transformed.x * hc + transformed.z * hs, -transformed.x * hs + transformed.z * hc);
        transformed.z += hd * sin(uHead.x) * hg;
        transformed.x -= hd * sin(uHead.z) * hg;
        // 머리채 전체가 한 덩어리로 부드럽게 휘어야 한다: 복셀마다 위상이 다르면 가닥이 찢어져 틈으로 옷이 비친다
        float hw = clamp((0.1 - position.y) / 0.5, 0.0, 1.0) * smoothstep(0.06, 0.2, length(position.xz));
        float hb = hw * hw * (0.85 + 0.15 * sin(uWT * 1.4 + position.y * 2.5));
        transformed.z -= uWind * hb * 0.2;
        transformed.y += uWind * hb * 0.07;
        transformed.x += uWind * hb * sin(uWT * 0.9) * 0.02;`);
    };
    mat.customProgramCacheKey = () => 'hairwind';
    m.material = mat;
    m.onBeforeRender = () => { WU.uWT.value = performance.now() / 1000; WU.uHead.value.set(headPivot.rotation.x, headPivot.rotation.y, headPivot.rotation.z); WU.uWind.value += (h.wind - WU.uWind.value) * 0.08; };
  });
  const h = { root, hips, torso, headPivot, arms, legs, o, wind: 0 };
  h.aimArm = (side, targetWorld, pole = null, fingerTo = null) => aimArm(h, arms[side], targetWorld, pole, fingerTo);
  h.stand = () => {
    for (const k of ['R', 'L']) {
      arms[k].upper.quaternion.identity(); arms[k].fore.quaternion.identity();
      legs[k].thigh.rotation.set(0, 0, 0); legs[k].shin.rotation.set(0, 0, 0); legs[k].piv.position.y = HIP;
    }
    hips.position.y = HIP;
  };
  h.sit = (seatY = 0) => {
    // 골반은 좌석 높이에 두고, 길어진 정강이만큼 발을 앞으로 내밀어 발바닥 높이를 유지한다
    const knee = Math.acos(Math.min(1, (SIT_HIP - 10 * S) / ((SN + 3) * S / 2)));
    for (const k of ['R', 'L']) { legs[k].thigh.rotation.x = -Math.PI / 2; legs[k].shin.rotation.x = Math.PI / 2 - knee; legs[k].piv.position.y = SIT_HIP; }
    hips.position.y = SIT_HIP;
    root.userData.sitDrop = seatY;
  };
  return h;
}

// 시선 연기용 펄스: t0에서 서서히 올라 t1부터 서서히 내려온다 (0..1)
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
export const glance = (t, t0, t1, rise = 0.9, fall = 1.1) => sstep(t0, t0 + rise, t) * (1 - sstep(t1, t1 + fall, t));

// 2본 IK: 어깨→손목, 목표는 월드 좌표
export function aimArm(h, arm, targetWorld, pole, fingerTo = null) {
  h.hips.updateWorldMatrix(true, false);
  _e.copy(targetWorld); h.hips.worldToLocal(_e); // 몸통 로컬
  const sh = arm.piv.position;
  _v.copy(_e).sub(sh);
  let dist = _v.length();
  const lu = arm.lu, lf = arm.lf;
  dist = Math.min(Math.max(dist, 0.06), lu + lf - 0.002);
  _v.normalize();
  const a = (dist * dist + lu * lu - lf * lf) / (2 * dist);
  const hgt = Math.sqrt(Math.max(0, lu * lu - a * a));
  // 폴 벡터 (팔꿈치 방향)
  const pv = pole ? _w.copy(pole) : _w.set(arm.sx * 0.5, -1, -0.35);
  const perp = pv.clone().sub(_v.clone().multiplyScalar(pv.dot(_v))).normalize();
  const elbow = sh.clone().add(_v.clone().multiplyScalar(a)).add(perp.multiplyScalar(hgt));
  const du = elbow.clone().sub(sh).normalize();
  const df = _e.clone().sub(elbow).normalize();
  arm.upper.quaternion.setFromUnitVectors(DOWN, du);
  const qf = new THREE.Quaternion().setFromUnitVectors(DOWN, df);
  arm.fore.quaternion.copy(arm.upper.quaternion).invert().multiply(qf);
  if (fingerTo) { // 손바닥 회전: 손가락(+z)이 fingerTo 쪽을 향하게
    const fl = h.hips.worldToLocal(fingerTo.clone()).sub(_e);
    const fw = arm.upper.quaternion.clone().multiply(arm.fore.quaternion).invert();
    fl.applyQuaternion(fw);
    arm.fore.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(fl.x, fl.z)));
  }
}

// 소프라노 색소폰 (피벗 = 마우스피스 끝, +z 방향으로 뻗음)
export function makeSax() {
  const v = new Vox();
  const GOLD = 0xe2b23c, GOLD2 = 0xc99a2c, KEY = 0xf3e7c0, BLACK = 0x101010;
  // 마우스피스 + 넥
  v.box(0, 0, 0, 0, 0, 4, BLACK); v.box(-1, 0, 2, 1, 1, 4, BLACK);
  v.box(0, -1, 4, 0, 0, 7, GOLD2, 1);
  v.box(-1, -2, 6, 1, 0, 8, GOLD, 1);
  // 바디 : 곧은 튜브 (소프라노)
  for (let z = 7; z <= 44; z++) {
    const r = z < 14 ? 1 : z < 36 ? 1.3 : 1.3 + (z - 36) * 0.38;
    const yy = -2 - (z > 38 ? (z - 38) * 0.15 : 0);
    v.ellipsoid(0, yy, z, Math.max(1, r), Math.max(1, r), 0.8, (x, y, zz) => (z % 9 === 0 ? GOLD2 : GOLD), 1);
  }
  // 벨 입구 (위로 들린 플레어)
  for (let a = 0; a < 16; a++) {
    const ang = a / 16 * Math.PI * 2;
    v.set(Math.round(Math.cos(ang) * 4.2), Math.round(-2.5 + Math.sin(ang) * 4.2 + 0.8), 46, GOLD, 1);
    v.set(Math.round(Math.cos(ang) * 3.6), Math.round(-2.5 + Math.sin(ang) * 3.6 + 0.6), 45, GOLD, 1);
  }
  for (let a = 0; a < 16; a++) { const ang = a / 16 * Math.PI * 2; v.set(Math.round(Math.cos(ang) * 3.2), Math.round(-2.3 + Math.sin(ang) * 3.2), 46, 0x3a2410); }
  // 키 컵 / 로드
  for (let z = 14; z <= 40; z += 3) { v.set(0, 0, z, KEY, 1); if (z % 6 === 2) v.set(1, 0, z, KEY, 1); }
  v.box(-1, 0, 20, 1, 0, 36, GOLD2, 1);
  v.set(-2, -1, 18, KEY, 1); v.set(2, -1, 24, KEY, 1); v.set(-2, -1, 30, KEY, 1); v.set(2, -1, 34, KEY, 1);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.015 });
}
