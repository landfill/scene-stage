// 벽난로 앞 느린 춤 — 촛불, 턴테이블, 창밖의 달
import * as THREE from 'three';
import { Vox, GLOW, METAL, rng, lerpColor } from '../gfx/voxel.js';
import { makeHuman, CAST, S } from '../gfx/human.js';
import { softSprite } from '../gfx/fx.js';
import { makeCandle } from '../gfx/props.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SC = 0.08;

function room() {
  const E = new Vox(), R = rng(3);
  const X = 100, Z = 76, Hh = 40;
  // 바닥 (널판) + 러그
  for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) {
    const p = (x >> 2) & 1, seam = z % 12 === 0 || ((x + (z / 12 | 0) * 9) % 40 === 0);
    E.set(x, 0, z, seam ? 0x3a2412 : (p ? 0x8a5a34 : 0x7a4c2a));
  }
  const cx = 50, cz = 38;
  for (let x = 0; x < X; x++) for (let z = 0; z < Z; z++) {
    const dx = (x - cx) / 1.25, dz = z - cz, d = Math.hypot(dx, dz);
    if (d < 30) {
      const ring = d > 27 ? 0xe8dcc0 : d > 24 ? 0x4a1620 : d > 17 && d < 19 ? 0xd8b060 : d > 9 && d < 11 ? 0xe8dcc0 : (Math.floor(d / 3) % 2 ? 0x82283a : 0x6c1f2e);
      E.set(x, 1, z, ring);
    }
  }
  // 뒷벽 + 창
  for (let x = 0; x < X; x++) for (let y = 1; y < Hh; y++) {
    const inWin = x >= 28 && x < 72 && y >= 10 && y < 33 && !(y > 27 && (Math.abs(x - 50) > 22 - (y - 27) * 3.5));
    if (inWin) continue;
    E.set(x, y, 0, y < 12 ? ((x % 8 < 1 || y === 11) ? 0x4a2c18 : 0x5e3a22) : lerpColor(0xe4d3b0, 0xcdb78f, y / 50 + ((x + y) % 5) * 0.01));
  }
  for (let x = 27; x < 73; x++) for (let y = 9; y < 34; y++) {
    const edge = x === 27 || x === 72 || y === 9 || y === 33 || (y > 27 && Math.abs(x - 50) === Math.floor(22 - (y - 27) * 3.5) + 1);
    if (edge) E.set(x, y, 0, 0xf4efe4);
  }
  for (const x of [49, 50]) for (let y = 10; y < 33; y++) E.set(x, y, 0, 0xf4efe4);
  for (let x = 28; x < 72; x++) E.set(x, 21, 0, 0xf4efe4);
  // 창밖 풍경 (밤하늘, 달, 바다)
  const pic = new Vox();
  for (let x = 26; x < 74; x++) for (let y = 8; y < 36; y++) {
    const sea = y < 17;
    if (sea) {
      const dm = Math.abs(x - 58);
      const glit = Math.max(0, 1 - dm / (4 + (17 - y) * 0.8)) * ((x * 7 + y * 13) % 3 === 0 ? 1 : 0.4);
      pic.set(x, y, -8, lerpColor(0x0a1a3a, 0x1c3a68, (y - 8) / 9 * 0.5 + R() * 0.1), 0);
      if (glit > 0.2) pic.set(x, y, -8, lerpColor(0x3a5a8a, 0xdde8ff, glit), 2);
    } else {
      const t = (y - 17) / 18;
      const c = lerpColor(0x1a2c5c, 0x070b22, Math.min(1, t));
      pic.set(x, y, -8, c, 2);
      if (R() < 0.012 + t * 0.02) pic.set(x, y, -8, 0xcfd8ff, 2);
    }
  }
  const mx = 58, my = 28;
  for (let x = -6; x <= 6; x++) for (let y = -6; y <= 6; y++) { const d = Math.hypot(x, y); if (d <= 4.6) pic.set(mx + x, my + y, -7, d > 3.8 ? 0xfff0c8 : 0xfffbe8, 2); else if (d < 6) pic.set(mx + x, my + y, -8, 0x6a7ab0, 2); }
  pic.set(34, 20, -8, 0xffe890, 2); pic.set(34, 21, -8, 0xffd860, 2); // 먼 등대 불빛
  // 커튼 (옆으로 모은 주름)
  for (const [x0, x1] of [[20, 29], [71, 80]]) for (let x = x0; x < x1; x++) for (let y = 3; y < 38; y++) {
    const fold = Math.round(Math.sin(x * 1.1) * 1.4); E.set(x, y, 2 + fold, lerpColor(0x8a2a38, 0xb8404e, 0.5 + 0.5 * Math.sin(x * 1.1 + 1)));
  }
  for (let x = 18; x < 82; x++) E.box(x, 36, 1, x, 37, 2, 0xc9a24a, METAL);
  // 왼벽 + 벽난로
  for (let z = 0; z < Z; z++) for (let y = 1; y < Hh; y++) E.set(0, y, z, y < 12 ? 0x5e3a22 : 0xdccaa4);
  for (let z = 24; z < 52; z++) for (let y = 1; y < 28; y++) for (let x = 0; x < 9; x++) {
    const open = z >= 31 && z < 45 && y < 15 && x > 0;
    if (open) continue;
    E.set(x, y, z, ((x + y + z) % 3 === 0) ? 0x8a8782 : ((x * 3 + y) % 2 ? 0x6a6762 : 0x7a7772));
  }
  for (let z = 22; z < 54; z++) E.box(0, 28, z, 12, 29, z, 0x4a2c18);
  for (let z = 31; z < 45; z++) for (let x = 1; x < 8; x++) E.set(x, 1, z, 0x1a1210);
  for (let x = 1; x < 8; x++) for (let y = 1; y < 15; y++) { E.set(x, y, 31, 0x2a2420); E.set(x, y, 44, 0x2a2420); }
  for (let z = 31; z < 45; z++) for (let y = 1; y < 15; y++) E.set(1, y, z, 0x1a1210);
  // 액자 (벽난로 위)
  E.box(1, 32, 30, 2, 38, 46, 0xc9a24a, METAL); E.box(1, 33, 31, 1, 37, 45, 0x2a3a5a); for (let z = 33; z < 44; z++) E.set(1, 36 - (z % 3), z, 0xe8c070);
  // 오른벽 + 책장
  for (let z = 0; z < Z; z++) for (let y = 1; y < Hh; y++) E.set(99, y, z, y < 12 ? 0x5e3a22 : 0xdccaa4);
  for (let z = 6; z < 40; z++) for (let y = 1; y < 38; y++) for (let x = 91; x < 99; x++) {
    const shelf = y % 8 === 0 || z === 6 || z === 39;
    if (shelf) { E.set(x, y, z, 0x4a2c18); continue; }
    if (x < 93 && y % 8 !== 0) { E.set(x, y, z, 0x2a1a10); continue; }
    const h = 0.7 + R() * 0.3; if ((y % 8) > h * 6) { E.set(x, y, z, 0x2a1a10); continue; }
    const cols = [0x7a2a2a, 0x2a4a6a, 0x3a5a3a, 0xc9a24a, 0x5a3a6a, 0xd8d0b8, 0x8a4a2a];
    E.set(x, y, z, cols[(z * 5 + (y >> 3) * 3 + (R() < 0.2 ? 1 : 0)) % cols.length]);
  }
  // 천장 보
  for (let x = 0; x < X; x += 20) E.box(x, Hh, 0, x + 2, Hh + 2, Z, 0x3a2412);
  E.box(0, Hh, 0, X, Hh + 1, 1, 0x3a2412);
  // 소파
  const sx = 62, sz = 8;
  E.box(sx, 1, sz, sx + 30, 6, sz + 12, 0x4a5a6a); E.box(sx, 6, sz + 9, sx + 30, 14, sz + 12, 0x4a5a6a); E.box(sx - 2, 1, sz, sx, 10, sz + 12, 0x4a5a6a); E.box(sx + 30, 1, sz, sx + 32, 10, sz + 12, 0x4a5a6a);
  for (let i = 0; i < 3; i++) E.box(sx + 1 + i * 10, 6, sz + 1, sx + 9 + i * 10, 8, sz + 9, 0x56687a);
  E.box(sx + 3, 8, sz + 6, sx + 9, 13, sz + 9, 0xd8b060); E.box(sx + 22, 8, sz + 6, sx + 28, 13, sz + 9, 0xa04048);
  // 협탁 + 와인
  E.cylY(82, 52, 8, 17, 18, 0x6a4026); E.box(82, 1, 52, 82, 16, 52, 0x4a2c18); E.cylY(82, 52, 4, 0, 0, 0x4a2c18);
  E.box(79, 19, 51, 79, 23, 51, 0xe8f0ff, 0); E.box(85, 19, 53, 85, 23, 53, 0xe8f0ff, 0); E.set(79, 22, 51, 0x7a1a2a); E.set(85, 22, 53, 0x7a1a2a);
  // 턴테이블 캐비닛
  E.box(8, 1, 6, 24, 12, 18, 0x5a3820); E.box(8, 12, 6, 24, 13, 18, 0x3a2412); E.box(9, 13, 7, 23, 14, 17, 0x111114);
  // 플로어 램프
  E.box(96, 0, 46, 96, 30, 46, 0x2a2a30); E.cylY(96, 46, 3, 31, 36, 0xffd890, 2);
  return { E, pic };
}

export function createDance(envTex) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 60);
  const st = { spin: 0 };
  scene.background = new THREE.Color(0x0a0608);
  scene.environment = envTex; scene.environmentIntensity = 0.12;
  scene.fog = new THREE.FogExp2(0x1a0e0a, 0.02);
  const { E, pic } = room();
  const pivot = [50, 0, 38];
  const roomM = E.build({ scale: SC, pivot, jitter: 0.04, glow: 1.0 }); scene.add(roomM);
  const picM = pic.build({ scale: SC, pivot, jitter: 0.0, glow: 0.8, shadows: false }); scene.add(picM);

  const man = makeHuman(CAST.man);
  const woman = makeHuman(CAST.woman);
  [man, woman].forEach(h => { h.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(h.root); });

  // 불꽃
  const fire = new THREE.Group(); scene.add(fire);
  const NF = 46, fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.4), toneMapped: false });
  const flames = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), fm, NF); flames.frustumCulled = false; scene.add(flames);
  const fseed = Array.from({ length: NF }, () => ({ a: Math.random(), x: Math.random() - 0.5, z: Math.random() - 0.5, s: 0.6 + Math.random() }));
  const fpos = V3(-50 * SC + 4 * SC, 1 * SC, (38 - 38) * SC);
  const fireP = V3((4 - 50) * SC, 0.1, (38 - 38) * SC);
  // 로그
  const lg = new Vox(); lg.box(0, 0, 0, 12, 2, 2, 0x4a2c18); lg.box(1, 2, 4, 11, 4, 6, 0x3a2412); lg.box(0, 0, 8, 12, 2, 10, 0x4a2c18);
  const logM = lg.build({ scale: SC * 0.7, pivot: [6, 0, 5], jitter: 0.05 }); logM.position.set((4 - 50) * SC, 0.09, 0); logM.rotation.y = Math.PI / 2; scene.add(logM);

  // 촛불
  const candles = [];
  const cpos = [[(82 - 50) * SC, 18 * SC + 0.0, (52 - 38) * SC], [(-0.0), 0, 0]];
  const c1 = makeCandle(10); c1.position.set((82 - 50) * SC, 18 * SC + 0.05, (52 - 38) * SC); scene.add(c1); candles.push(c1);
  for (const z of [34, 40, 46]) { const c = makeCandle(6 + (z % 3) * 3); c.position.set((6 - 50) * SC, 29 * SC + 0.02, (z - 38) * SC); scene.add(c); candles.push(c); }
  const c3 = makeCandle(8); c3.position.set((20 - 50) * SC, 14 * SC + 0.02, (12 - 38) * SC); scene.add(c3); candles.push(c3);
  // 턴테이블 디스크
  const disc = new Vox(); for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { const d = Math.hypot(a, b); if (d <= 5.2) disc.set(a, 0, b, d < 1.6 ? 0xc0504a : d < 2.6 ? 0xd8b060 : ((Math.floor(d * 1.3) % 2) ? 0x16161a : 0x24242a)); }
  const discM = disc.build({ scale: SC * 0.7, jitter: 0.02 }); discM.position.set((16 - 50) * SC, 14.4 * SC, (12 - 38) * SC); scene.add(discM);
  const arm = new Vox(); arm.box(0, 0, 0, 6, 0, 0, 0xc0c0c8, METAL); const armM = arm.build({ scale: SC * 0.7, jitter: 0 }); armM.position.set((21 - 50) * SC, 15 * SC, (10 - 38) * SC); armM.rotation.y = 2.6; scene.add(armM);

  // 조명
  scene.add(new THREE.HemisphereLight(0x3a4a7a, 0x20100a, 0.35));
  const fl = new THREE.PointLight(0xff8a30, 22, 11, 1.5); fl.position.set((6 - 50) * SC, 0.6, 0); fl.castShadow = true; fl.shadow.mapSize.set(1024, 1024); fl.shadow.bias = -0.002; scene.add(fl);
  const moon = new THREE.SpotLight(0x9ab8ff, 42, 16, 0.75, 0.8, 1.2); moon.position.set(0, 2.6, -3.0); moon.target.position.set(0, 0, 0.5); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.001; scene.add(moon, moon.target);
  const lamp = new THREE.PointLight(0xffc880, 7, 7, 1.6); lamp.position.set((96 - 50) * SC - 0.3, 2.4, (46 - 38) * SC); scene.add(lamp);
  const candleL = new THREE.PointLight(0xffb060, 3.2, 5, 1.8); candleL.position.set((82 - 50) * SC, 1.7, (52 - 38) * SC); scene.add(candleL);
  const warmFill = new THREE.PointLight(0xffa860, 6, 9, 1.6); warmFill.position.set(0.6, 1.8, 1.4); scene.add(warmFill);
  // 먼지/불티
  const NP = 70, pp = new Float32Array(NP * 3); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const sparks = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.05, map: softSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffb060, opacity: 0.9 }));
  sparks.frustumCulled = false; scene.add(sparks);
  const sd = Array.from({ length: NP }, () => ({ a: Math.random(), x: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 4, y: Math.random() * 2.5 }));

  const anchor = V3(0, 1.3, 0.2);
  const dummy = new THREE.Object3D();
  const frame = new THREE.Group(); // 커플 기준 프레임
  const tmpA = V3(0, 0, 0);
  function update(ctx) {
    const { t, dt } = ctx;
    const th = t * 0.33;
    const cx = Math.sin(t * 0.17) * 0.35, cz = 0.3 + Math.cos(t * 0.13) * 0.25;
    frame.position.set(cx, 0, cz); frame.rotation.y = th; frame.updateMatrixWorld(true);
    // 정면으로 마주 서면 머리가 겹친다: 반 걸음 비껴 서서 서로의 어깨 너머를 본다
    const place = (h, lx, lz, rotY) => { const p = frame.localToWorld(V3(lx, 0, lz)); h.root.position.copy(p); h.root.rotation.y = th + rotY; };
    place(man, -0.24, -0.1, Math.PI / 2 + 0.12); place(woman, 0.24, 0.1, -Math.PI / 2 + 0.12);
    anchor.set(cx, 1.3, cz); st.spin = th;
    const sw = Math.sin(t * 1.3);
    for (const [h, s] of [[man, 1], [woman, -1]]) {
      h.hips.rotation.set(0.04, 0, sw * 0.045 * s); h.headPivot.rotation.set(-0.05, 0.1 * s, -sw * 0.03 * s);
      const st = Math.sin(t * 2.0 + (s > 0 ? 0 : Math.PI));
      h.legs.R.thigh.rotation.x = st * 0.18; h.legs.L.thigh.rotation.x = -st * 0.18;
      h.legs.R.shin.rotation.x = Math.max(0, -st) * 0.25; h.legs.L.shin.rotation.x = Math.max(0, st) * 0.25;
      h.root.position.y = Math.abs(Math.sin(t * 1.0)) * 0.012;
    }
    woman.hips.rotation.z -= 0.0; man.hips.rotation.x = 0.0; // 약간 앞으로 기대어 서로 가까이
    // 그녀는 그의 어깨에 머리를 기대고, 그는 그녀 쪽으로 고개를 살짝 기울인다
    woman.headPivot.rotation.set(0.16, 0.36, 0.2 - sw * 0.02); man.headPivot.rotation.set(0.06, 0.32, 0.1 + sw * 0.02);
    // 손: 마주 잡은 손 + 허리 + 어깨
    const wp = (lx, ly, lz) => frame.localToWorld(V3(lx, ly, lz));
    man.aimArm('L', wp(0.0, 1.4, -0.34), V3(0.6, -1, -0.2));
    woman.aimArm('R', wp(0.0, 1.4, -0.34), V3(-0.6, -1, 0.2));
    man.aimArm('R', wp(0.3, 1.24, 0.26), V3(-0.6, -1, 0.3));
    const mSh = man.hips.localToWorld(man.arms.R.piv.position.clone());
    woman.aimArm('L', mSh.add(V3(0, -0.1, 0)), V3(0.9, -0.8, 0.3)); // 어깨 바로 아래 팔에 손을 얹고 팔꿈치는 바깥으로: 늘어진 머리카락을 뚫지 않게
    // 불꽃
    for (let i = 0; i < NF; i++) {
      const f = fseed[i]; f.a += dt * (0.8 + f.s * 0.6); if (f.a > 1) f.a = 0;
      const k = f.a, sc = (1 - k) * f.s;
      dummy.position.set(fireP.x + 0.05 + f.x * 0.25 * (1 - k * 0.6), 0.1 + k * 0.5 + Math.abs(f.s) * 0.04, fireP.z + f.z * 0.55 * (1 - k * 0.5));
      dummy.scale.setScalar(Math.max(0.01, sc)); dummy.rotation.set(t * 3 + i, i, 0); dummy.updateMatrix(); flames.setMatrixAt(i, dummy.matrix);
    }
    flames.instanceMatrix.needsUpdate = true;
    fl.intensity = 20 + Math.sin(t * 11) * 4 + Math.sin(t * 23 + 1) * 2.5;
    candles.forEach((c, i) => { c.userData.flame.scale.y = 1 + Math.sin(t * 14 + i * 2) * 0.3; });
    candleL.intensity = 3 + Math.sin(t * 13) * 0.6;
    discM.rotation.y = -t * 3.4;
    for (let i = 0; i < NP; i++) { const p = sd[i]; p.y += dt * 0.05; if (p.y > 2.7) p.y = 0.1; pp[i * 3] = p.x + Math.sin(t * 0.3 + i) * 0.2; pp[i * 3 + 1] = p.y; pp[i * 3 + 2] = p.z; }
    pg.attributes.position.needsUpdate = true;
  }
  Object.assign(st, { scene, camera, update, anchor, look: { mem: 1, bloom: 0.8 }, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } });
  return st;
}
