// 소품 복셀 모델들 (그랜드 피아노, 드럼, 베이스, 마이크, 모니터 등)
import * as THREE from 'three';
import { Vox, GLOW, METAL, rng, lerpColor } from './voxel.js';
import { S } from './human.js';

export function makePiano() {
  // 건반 쪽이 -x, 꼬리가 +x. 폭은 z. 단위 S(4cm)
  const v = new Vox();
  const BLK = 0x0b0b0e, BLK2 = 0x17171c;
  const L = 56, W = 19;
  for (let x = 0; x <= L; x++) for (let z = -W; z <= W; z++) {
    let inside = x < 30;
    if (!inside) { const dx = (x - 30) / (L - 30), dz = z / W; inside = dx * dx + dz * dz <= 1; }
    if (x >= 30 && z > 0) { // 곡선(저음현 쪽 사선)
      const lim = W - (x - 30) * 0.15; inside = inside && z <= lim + 8;
    }
    if (!inside) continue;
    for (let y = 30; y <= 35; y++) {
      const edge = x === 0 || Math.abs(z) === W;
      v.set(x, y, z, y === 35 ? BLK2 : BLK);
    }
  }
  // 다리
  for (const [x, z] of [[4, -16], [4, 16], [46, 0]]) for (let y = 0; y < 30; y++) { v.box(x - 1, y, z - 1, x + 1, y, z + 1, BLK2); }
  for (const [x, z] of [[4, -16], [4, 16], [46, 0]]) v.box(x - 2, 0, z - 2, x + 2, 1, z + 2, 0xb99a3b, METAL);
  // 건반 + 건반 덮개
  v.box(-6, 30, -15, -1, 31, 15, BLK);
  for (let z = -14; z <= 14; z++) {
    v.box(-6, 32, z, -2, 32, z, 0xf2efe4);
    if ([-12, -10, -7, -5, -3, 0, 2, 5, 7, 9, 12].includes(z)) v.box(-4, 33, z, -2, 33, z, 0x050505);
  }
  v.box(-1, 33, -15, 0, 38, 15, BLK2); // 보면대 틀
  // 보면대(악보 자리)
  v.box(0, 36, -8, 1, 41, 8, BLK);
  // 뚜껑 (한쪽을 열어 비스듬히)
  for (let x = 6; x <= L - 2; x++) for (let k = 0; k < 17; k++) {
    const z = k * 1;
    const dx = (x - 30) / (L - 30);
    const maxz = x < 30 ? W : Math.sqrt(Math.max(0, 1 - dx * dx)) * W;
    if (z > maxz) continue;
    v.set(x, 36 + Math.round(k * 0.9), -z * 0 + (k), BLK2);
  }
  v.box(12, 36, 0, 12, 36, 18, BLK2); // 힌지
  // 골드 로고 라인
  v.box(-6, 31, -4, -6, 31, 4, 0xd9b85a, METAL);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeBench() {
  const v = new Vox();
  v.box(-9, 14, -3, 9, 17, 3, 0x0e0e12);
  v.box(-8, 17, -2, 8, 17, 2, 0x2a1a14);
  for (const [x, z] of [[-8, -2], [8, -2], [-8, 2], [8, 2]]) v.box(x, 0, z, x, 13, z, 0x0e0e12);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeStool() {
  const v = new Vox();
  v.cylY(0, 0, 5, 18, 20, 0x14141a); v.cylY(0, 0, 4, 19, 20, 0x2b2118);
  v.cylY(0, 0, 1, 2, 17, 0x888a90, METAL); v.cylY(0, 0, 4, 0, 1, 0x222226);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeBass() {
  // 일렉 베이스 : 몸통 +z 방향 아님 — 로컬 x로 넥이 뻗는다 (피벗=몸통 중심)
  const v = new Vox();
  const B = 0x6b1d12, B2 = 0x8c2c1a;
  v.ellipsoid(0, 0, 0, 8, 6, 2, (x, y, z) => (y > 2 ? B2 : B), 0);
  v.ellipsoid(-5, 4, 0, 3, 5, 2, B2, 0);
  v.box(8, 0, -1, 40, 1, 1, 0x3a2414); // 넥
  v.box(8, 1, -1, 40, 1, 1, 0x14100e);
  for (let x = 10; x <= 40; x += 4) v.set(x, 2, 0, 0xc0c0c0, METAL);
  v.box(40, 0, -1, 46, 2, 1, 0x3a2414);
  for (let i = 0; i < 4; i++) v.set(44 + (i % 2) * 2, 3 + Math.floor(i / 2), 0, 0xdddddd, METAL);
  v.box(-1, 0, 2, 3, 2, 2, 0x0e0e0e); v.box(-2, -3, 2, 2, -2, 2, 0x0e0e0e);
  for (let x = -3; x <= 38; x += 1) v.set(x, 2, 2, 0xd8d8d0, METAL);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeDrumKit() {
  const v = new Vox();
  const SH = 0x1b1b24, HEAD = 0xe9e4d6, GOLD = 0xd8b04a;
  const drum = (cx, cy, cz, r, h, tilt = 0) => {
    v.cylY(cx, cz, r, cy, cy + h, SH);
    v.cylY(cx, cz, r - 0.5, cy + h, cy + h, HEAD);
    v.cylY(cx, cz, r, cy, cy, 0xb9b9c4, METAL); v.cylY(cx, cz, r, cy + h, cy + h, 0xb9b9c4, METAL);
    for (let a = 0; a < 8; a++) { const an = a / 8 * Math.PI * 2; v.set(Math.round(cx + Math.cos(an) * r), cy + Math.floor(h / 2), Math.round(cz + Math.sin(an) * r), 0xcfd0d8, METAL); }
  };
  // 베이스 드럼 (정면=+z)
  v.box(-1, 6, -1, 0, 6, 0, SH);
  for (let a = 0; a < 360; a += 6) { /* 세워진 원통 */ }
  const R = 11;
  for (let x = -R; x <= R; x++) for (let y = 0; y <= 2 * R; y++) {
    if ((x * x + (y - R) ** 2) <= R * R) for (let z = -2; z <= 12; z++) {
      const rim = x * x + (y - R) ** 2 > (R - 1.2) * (R - 1.2);
      v.set(x, y + 3, z - 14, (z === 12 || z === -2) ? (rim ? 0xc0c0cc : HEAD) : SH, (z === 12 && rim) ? METAL : 0);
    }
  }
  v.ellipsoid(0, 14, -3, 3, 2.5, 1, GOLD, METAL);
  drum(-9, 24, -2, 6, 7); drum(8, 25, -2, 6, 7);
  drum(-16, 14, 6, 8, 12);
  // 스네어
  v.cylY(14, 8, 7, 22, 26, 0xc7c9d2, METAL);
  v.cylY(14, 8, 6, 26, 26, HEAD);
  v.box(13, 0, 8, 15, 21, 8, 0x999aa2, METAL);
  // 하이햇 / 심벌
  const cym = (cx, cy, cz, r) => { v.cylY(cx, cz, r, cy, cy, GOLD, METAL); v.box(cx, 0, cz, cx, cy - 1, cz, 0x999aa2, METAL); };
  cym(26, 32, 6, 6); cym(-22, 44, -6, 9); cym(8, 48, -14, 10); cym(-6, 40, -20, 9);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeMicStand() {
  const v = new Vox();
  v.cylY(0, 0, 4, 0, 0, 0x1a1a1e); v.box(0, 0, 0, 0, 38, 0, 0x9a9aa4, METAL);
  v.box(0, 38, 0, 0, 41, 6, 0x9a9aa4, METAL);
  v.ellipsoid(0, 41, 8, 2, 2, 3, 0x2a2a30, METAL);
  v.ellipsoid(0, 41, 8, 1.4, 1.4, 2.4, 0x777a85, METAL);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeWedge() {
  const v = new Vox();
  for (let z = 0; z < 16; z++) { const h = Math.max(2, 12 - z * 0.7); for (let y = 0; y < h; y++) for (let x = -10; x <= 10; x++) v.set(x, y, z, 0x15151a); }
  v.box(-9, 2, 0, 9, 8, 0, 0x08080a); v.set(9, 1, 0, 0xffd080, GLOW);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.02 });
}

export function makeCandle(h = 8) {
  const v = new Vox();
  v.box(0, 0, 0, 1, h, 1, 0xf2e6c6);
  v.box(0, 0, 0, 1, 0, 1, 0xd0c090);
  const g = v.build({ scale: S * 0.9, pivot: [0.5, 0, 0.5], jitter: 0.02 });
  const f = new Vox(); f.set(0, 0, 0, 0xffb540, GLOW); f.set(0, 1, 0, 0xffe08a, GLOW);
  const flame = f.build({ scale: S * 0.9, pivot: [0, 0, 0], glow: 3.0 });
  flame.position.set(0.5 * S * 0.9, (h + 1) * S * 0.9, 0.5 * S * 0.9);
  g.add(flame);
  g.userData.flame = flame;
  return g;
}
