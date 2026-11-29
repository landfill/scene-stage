// 콘서트 홀 — 무대 / 케니 / 밴드 / 객석
import * as THREE from 'three';
import { Vox, GLOW, METAL, NORMAL, rng, lerpColor, materials } from '../gfx/voxel.js';
import { makeHuman, makeSax, S, HIP } from '../gfx/human.js';
import { makePiano, makeBench, makeStool, makeBass, makeDrumKit, makeMicStand, makeWedge } from '../gfx/props.js';
import { saxAt, SONG, dyn } from '../audio.js';
import { makeBeam, makeDust, softSprite } from '../gfx/fx.js';

const H = 0.1; // 환경 복셀 크기
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const KENNY_POS = V3(0, 0.8, 0.3);

const hsh = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };

// 무대(고해상도, 5cm 복셀): 널판 바닥, 풋라이트, 목재 슬랫 뒷벽, 프로시니엄, 벨벳 커튼
function buildStageFine() {
  const E = new Vox();
  const WOOD = [0x6e4727, 0x7d5330, 0x66401f, 0x86592f];
  // 바닥 널판 (폭 15cm, 길이 4.5m, 이음매와 못자국)
  for (let x = -141; x <= 141; x++) for (let z = -121; z <= 69; z++) {
    const pz = Math.floor((z + 200) / 3), px = Math.floor((x + 400 + pz * 37) / 90);
    const seam = (z + 200) % 3 === 0, joint = (x + 400 + pz * 37) % 90 === 0;
    const nail = !seam && ((x + 400 + pz * 37) % 90 === 2 || (x + 400 + pz * 37) % 90 === 88);
    let c = WOOD[Math.floor(hsh(pz, px) * 4)];
    if (seam || joint) c = lerpColor(c, 0x1c0f06, 0.55); else if (nail) c = lerpColor(c, 0x1c0f06, 0.4);
    else c = lerpColor(c, 0x3a2412, hsh(x * 0.37, pz) * 0.12);
    E.set(x, 15, z, c);
  }
  // 무대 앞·옆 판재 + 금색 몰딩 + 풋라이트
  for (let x = -142; x <= 142; x++) for (let y = 0; y <= 15; y++) {
    const panel = (x + 400) % 24 === 0 || y === 3 || y === 11;
    E.set(x, y, 70, y >= 14 ? 0xcaa24a : panel ? 0x120a06 : 0x24160d, y >= 14 ? METAL : 0);
  }
  for (let x = -142; x <= 142; x++) E.set(x, 15, 70, 0xd8b45a, METAL);
  for (let x = -126; x <= 126; x += 18) { E.box(x - 1, 16, 66, x + 1, 17, 67, 0x1a1a1e); E.box(x - 1, 17, 66, x + 1, 17, 66, 0xffd9a0, GLOW); }
  for (const sx of [-142, 142]) for (let z = -121; z <= 70; z++) for (let y = 0; y <= 15; y++) E.set(sx, y, z, 0x1c120c);
  // 뒷벽: 둥근 단면의 세로 슬랫 + 틈새 LED
  for (let x = -150; x <= 150; x++) for (let y = 16; y <= 211; y++) {
    const ph = ((x + 400) % 8);
    const dark = Math.max(0, (y - 140) / 120);
    if (ph < 5) {
      const depth = ph === 0 || ph === 4 ? 0 : ph === 2 ? 2 : 1;
      const c = lerpColor([0x4a2e1a, 0x5a3a22, 0x6a4628][depth], 0x120a06, dark + hsh(Math.floor((x + 400) / 8), Math.floor(y / 40)) * 0.12);
      E.set(x, y, -124 + depth, c);
    } else {
      E.set(x, y, -125, 0x0c0705);
      if (ph === 6 && (Math.floor((x + 400) / 8) % 2 === 0) && y > 22 && y < 204) E.set(x, y, -124, 0xffa24a, GLOW);
    }
  }
  // 프로시니엄: 상인방과 기둥 (금색 몰딩 + 패널 조각)
  const arch = (x, y, z) => {
    const edge = y === 184 || y === 200 || y === 185 || y === 199;
    const carve = ((x + 400) % 12 < 2) || y === 192;
    E.set(x, y, z, edge ? 0xd0a848 : carve ? 0x5c0e1a : 0x7a1424, edge ? METAL : 0);
  };
  for (let x = -144; x <= 144; x++) for (let y = 184; y <= 200; y++) for (const z of [60, 66]) arch(x, y, z);
  for (let x = -144; x <= 144; x++) for (let z = 60; z <= 66; z++) { E.set(x, 184, z, 0xd0a848, METAL); E.set(x, 200, z, 0xd0a848, METAL); }
  for (const x0 of [-144, 132]) for (let x = x0; x <= x0 + 12; x++) for (let y = 16; y <= 184; y++) for (const z of [60, 66]) {
    const edge = x === x0 || x === x0 + 12, flute = (x - x0) % 3 === 0;
    E.set(x, y, z, edge ? 0xd0a848 : flute ? 0x5c0e1a : (y % 40 < 2 ? 0xd0a848 : 0x7a1424), edge || y % 40 < 2 ? METAL : 0);
  }
  for (const x of [-144, -132, 132, 144]) for (let y = 16; y <= 184; y++) for (let z = 60; z <= 66; z++) E.set(x, y, z, 0x7a1424);
  // 벨벳 커튼: 굵은 주름 + 잔주름, 윗단 스캘럽, 금색 술, 타이백
  for (let x = -140; x <= 140; x++) for (let y = 17; y <= 184; y++) {
    const side = Math.abs(x) > 112;
    const sw = 160 + Math.abs(Math.sin(x * 0.045)) * 16;
    const swag = y > sw;
    if (!side && !swag) continue;
    const tie = side && y > 64 && y < 72;
    const pinch = side ? 1 - 0.45 * Math.exp(-((y - 68) ** 2) / 900) : 1;
    const fold = Math.sin(x * 0.45) * 2.6 * pinch + Math.sin(x * 1.3 + y * 0.02) * 0.9;
    const sh = 0.5 + 0.5 * Math.sin(x * 0.45 + 0.9);
    let c = lerpColor(0x2a0509, 0xb01c30, (0.25 + 0.75 * sh) * Math.min(1, 0.55 + y / 190));
    let kind = 0;
    if (tie) { c = 0xd8b45a; kind = METAL; }
    if (swag && y < sw + 3) { c = (x + 400) % 3 === 0 ? 0xa8842e : 0xe0bc5a; kind = METAL; }
    if (side && y < 20) { c = (x + 400) % 2 ? 0xe0bc5a : 0xa8842e; kind = METAL; }
    E.set(x, y, 56 + Math.round(fold), c, kind);
  }
  return E;
}

// 홀 외곽(벽·천장)은 어둡고 멀어서 10cm 복셀 그대로 둔다
function buildShell() {
  const E = new Vox();
  for (let x = -75; x <= 75; x++) for (let y = 8; y <= 105; y++) E.set(x, y, -64, 0x0c0705);
  for (const sx of [-76, 76]) for (let z = -62; z <= 190; z++) for (let y = 0; y <= 105; y++) {
    const rib = (z % 14 < 3);
    E.set(sx + (rib ? (sx > 0 ? -2 : 2) : 0), y, z, lerpColor(0x3a2518, 0x0c0705, Math.min(1, y / 110)));
  }
  for (const sx of [-74, 74]) for (let z = -50; z <= 190; z += 14) { E.box(sx, 40, z, sx, 46, z + 1, 0xffc070, GLOW); }
  for (let x = -76; x <= 76; x++) for (let z = -62; z <= 190; z++) E.set(x, 108, z, (x % 12 === 0 || z % 14 === 0) ? 0x2d1c10 : 0x0d0807);
  for (let x = -66; x <= 66; x += 22) for (let z = 50; z <= 190; z += 28) E.cylY(x, z, 2, 107, 107, 0xffd9a0, GLOW);
  return E;
}

// 객석 바닥(계단식 카펫)과 좌석 위치
function buildAudienceHall() {
  const E = new Vox();
  const rows = 12, rowD = 11, z0 = 52;
  const seats = [];
  for (let z = 36; z <= 190; z++) for (let x = -75; x <= 75; x++) {
    const r = z < z0 ? -1 : Math.floor((z - z0) / rowD);
    const level = r < 0 ? 0 : Math.min(r, 14) * 2 + 2;
    const aisle = Math.abs(x) < 3 || Math.abs(Math.abs(x) - 40) < 2;
    E.set(x, level, z, aisle ? 0x1f1218 : lerpColor(0x2b0c12, 0x3c1118, ((x + z) % 7) / 7));
    if (r >= 0 && (z - z0) % rowD === 0) for (let y = 0; y <= level; y++) { const lamp = y === level && (Math.abs(x) === 2 || Math.abs(Math.abs(x) - 40) === 1); E.set(x, y, z, lamp ? 0x9a5a24 : 0x1a0e0a, lamp ? GLOW : 0); }
  }
  for (let r = 0; r < rows; r++) {
    const rz = z0 + r * rowD, lv = r * 2 + 2;
    for (let sx = -72; sx <= 72; sx += 6) {
      if (Math.abs(sx) < 5 || Math.abs(Math.abs(sx) - 40) < 5) continue;
      seats.push([(sx + 3) * H, (lv + 1) * H, (rz + 5.5) * H]);
    }
  }
  return { E, seats };
}

// 극장 좌석 한 개 (2cm 복셀, 인스턴싱): 둥근 등받이, 쿠션, 목재 팔걸이, 금색 번호판
function seatModel() {
  const v = new Vox();
  const RED = 0x8a1626, RED2 = 0x741220, WOODc = 0x3a2412;
  v.box(-5, 0, -1, 5, 8, 3, 0x16100e);                       // 받침
  v.box(-6, 9, -5, 6, 11, 4, RED);                            // 쿠션
  for (let x = -5; x <= 5; x++) for (let z = -4; z <= 3; z++) if ((x + 6) % 4 === 0 || (z + 5) % 4 === 0) v.set(x, 12, z, RED2); else v.set(x, 12, z, RED);
  for (let y = 9; y <= 27; y++) {                             // 등받이 (윗부분 둥글게, 살짝 뒤로)
    const hw = y > 24 ? 6 - (y - 24) : 6, lean = Math.floor((y - 9) / 7);
    for (let x = -hw; x <= hw; x++) { v.set(x, y, 5 + lean, (x === 0 || y % 6 === 0) ? RED2 : RED); v.set(x, y, 6 + lean, 0x4a0c14); }
  }
  for (const sx of [-7, 7]) { v.box(sx, 0, -3, sx, 14, 4, 0x1c120c); v.box(sx, 15, -4, sx, 15, 5, WOODc); v.box(sx, 14, -4, sx, 14, -4, WOODc); }
  v.box(-1, 22, 8, 1, 23, 8, 0xd8b45a, METAL);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.04 });
}

function personVox(pal, seed) {
  const v = new Vox();
  const { skin, hair, cloth } = pal;
  const c2 = lerpColor(cloth, 0x000000, 0.25), sk2 = lerpColor(skin, 0x000000, 0.1);
  // 몸통 (앞 = -z, 무대를 향함): 어깨선, 깃, 팔
  for (let y = 0; y <= 10; y++) { const hw = y > 8 ? 5 : 4 + (y > 5 ? 1 : 0); v.box(-hw, y, -2, hw, y, 2, cloth); }
  for (const sx of [-1, 1]) { v.box(sx * 6, 2, -2, sx * 6, 9, 1, cloth); v.box(sx * 6, 1, -4, sx * 6, 2, -1, c2); v.box(sx * 6, 1, -5, sx * 6, 1, -5, skin); }
  v.box(-1, 9, -2, 1, 10, -2, lerpColor(cloth, 0xffffff, 0.5));
  v.box(-1, 10, -1, 1, 11, 1, sk2);
  v.ellipsoid(0, 15.2, 0, 4, 4.6, 4.2, hair, 0, (x, y, z) => (z < -2 && y < 16.5));
  v.ellipsoid(0, 14.2, -1.8, 3.3, 3.8, 2.8, skin, 0, (x, y, z) => y > 16.5);
  v.set(-2, 14, -4, 0x20140e); v.set(1, 14, -4, 0x20140e); v.set(0, 13, -5, sk2); v.box(-1, 12, -4, 0, 12, -4, lerpColor(skin, 0xa83a34, 0.5));
  v.set(-4, 14, -1, skin); v.set(4, 14, -1, skin);
  if (seed % 3 === 0) v.box(-4, 9, 1, 4, 13, 3, hair); else if (seed % 3 === 1) v.box(-3, 18, -3, 3, 19, 2, hair);
  return v.upsample(2, true).build({ scale: S / 2, pivot: [0, 0, 0], jitter: 0.04 });
}

export function createHall(pipeEnv) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070509);
  scene.fog = new THREE.FogExp2(0x0b0710, 0.032);
  if (pipeEnv) scene.environment = pipeEnv;
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 140);
  const mats = materials();

  // ── 환경
  const stage = buildStageFine().build({ scale: H / 2, jitter: 0.035, ao: true, glow: 1.5 });
  scene.add(stage);
  scene.add(buildShell().build({ scale: H, jitter: 0.04, glow: 1.5 }));
  const aud = buildAudienceHall();
  const audMesh = aud.E.build({ scale: H, jitter: 0.04 });
  scene.add(audMesh);

  // 달 (무대 뒤 조명 원반)
  const moon = new Vox();
  for (let x = -62; x <= 62; x++) for (let y = -62; y <= 62; y++) {
    const d = Math.hypot(x, y);
    if (d <= 54) moon.set(x, y, 0, d > 50 ? 0xffe2b0 : lerpColor(0xfff3dc, 0xffd8a0, d / 54 + 0.06 * Math.sin(x * 0.21) * Math.sin(y * 0.17)), GLOW);
    else if (d > 58 && d <= 60.5) moon.set(x, y, 0, 0xffc890, GLOW);
  }
  const moonMesh = moon.build({ scale: H / 2, glow: 0.9, shadows: false });
  moonMesh.position.set(0, 5.8, -6.0);
  const moonMat = mats.glow.clone(); moonMat.color = new THREE.Color(1, 1, 1);
  moonMesh.traverse(o => { if (o.isMesh) o.material = moonMat; });
  scene.add(moonMesh);

  // ── 인물
  const kenny = makeHuman({ skin: 0xe2ac86, hair: 0x6a4222, hair2: 0xa77438, hairStyle: 'curly', top: 0x16161b, accent: 0x08080a, pants: 0x131318, shoe: 0x0a0a0a, jacket: true, seed: 21 });
  kenny.o.cuff = null;
  kenny.root.position.copy(KENNY_POS);
  kenny.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(kenny.root);
  const sax = makeSax();
  sax.scale.setScalar(0.65); // 소프라노 길이(약 1.2m → 실물에 가깝게): 두 손이 굽힌 팔로 닿는 거리 안에 들어온다
  kenny.hips.add(sax);

  
  for (const [x, z, r] of [[-1.6, 2.4, 0.35], [2.2, 2.3, -0.4], [4.4, 1.2, -0.7], [-3.8, 1.7, 0.6]]) {
    const w = makeWedge(); w.position.set(x, 0.8, z); w.rotation.y = r; scene.add(w);
  }

  // 피아니스트
  const piano = makePiano(); piano.position.set(-5.4, 0.8, 0.1); scene.add(piano);
  const bench = makeBench(); bench.position.set(-6.15, 0.8, 0.1); bench.rotation.y = Math.PI / 2; scene.add(bench);
  const pianist = makeHuman({ skin: 0xd6a07a, hair: 0x2a1c14, hair2: 0x3c2a1c, hairStyle: 'short', top: 0x2a3a52, accent: 0x14202e, pants: 0x14141a, jacket: false, seed: 33 });
  pianist.root.position.set(-6.2, 0.8, 0.1); pianist.root.rotation.y = Math.PI / 2;
  pianist.sit(); pianist.root.children[0]; scene.add(pianist.root);

  // 베이시스트
  const bassist = makeHuman({ skin: 0xc58a62, hair: 0x15100c, hair2: 0x2a1e16, hairStyle: 'short', top: 0x4a1f26, accent: 0x2a0f14, pants: 0x1a1a1f, jacket: false, seed: 44 });
  bassist.root.position.set(3.7, 0.8, -0.3); bassist.root.rotation.y = -0.65;
  scene.add(bassist.root);
  const bassGtr = makeBass(); bassist.hips.add(bassGtr);
  bassGtr.position.set(0.04, -0.12, 0.2); bassGtr.rotation.set(0.0, -0.1, 0.55);

  // 드러머
  const rig = new THREE.Group(); rig.position.set(1.9, 0.8, -3.6); rig.rotation.y = Math.PI; scene.add(rig);
  const kit = makeDrumKit(); rig.add(kit);
  const stool = makeStool(); stool.position.set(0, 0.28, 0.75); stool.scale.setScalar(0.8); rig.add(stool);
  const drummer = makeHuman({ skin: 0xe0b08a, hair: 0x6a4a2a, hair2: 0x8a6a3a, hairStyle: 'short', top: 0x1f3a33, accent: 0x102018, pants: 0x1a1a1f, seed: 55 });
  drummer.root.position.set(0, 0.27, 0.75); drummer.root.rotation.y = Math.PI;
  rig.add(drummer.root); drummer.sit();
  const hatLocal = V3(26 * S, 33 * S, 6 * S), snareLocal = V3(14 * S, 27 * S, 8 * S), tomLocal = V3(-9 * S, 31 * S, -2 * S), tom2Local = V3(8 * S, 32 * S, -2 * S);

  // ── 객석 인물 (인스턴싱, 팔레트 6종)
  const pals = [
    { skin: 0xe8b896, hair: 0x2a1c14, cloth: 0x3b3f55 }, { skin: 0xd9a07c, hair: 0x1a1210, cloth: 0x553a3a },
    { skin: 0xc68863, hair: 0x7a5530, cloth: 0x2f4a44 }, { skin: 0xf1c9a8, hair: 0xb89050, cloth: 0x4a3a58 },
    { skin: 0xe8b896, hair: 0x8a8a90, cloth: 0x2a2a30 }, { skin: 0x9a6a4a, hair: 0x120c0a, cloth: 0x5a4a32 },
  ];
  const R = rng(99);
  const slots = [...aud.seats];
  {
    const sg = seatModel().children;
    const dm = new THREE.Object3D();
    for (const m of sg) {
      const inst = new THREE.InstancedMesh(m.geometry, m.material, slots.length);
      slots.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.updateMatrix(); inst.setMatrixAt(i, dm.matrix); });
      inst.frustumCulled = false; inst.receiveShadow = true; scene.add(inst);
    }
  }
  const groups = pals.map(() => []);
  for (const s of slots) { if (R() < 0.13) continue; groups[Math.floor(R() * pals.length)].push(s); }
  const crowd = [];
  const dummy = new THREE.Object3D();
  const lighters = [];
  pals.forEach((pal, gi) => {
    const g = personVox(pal, 100 + gi);
    const mesh = g.children[0];
    const inst = new THREE.InstancedMesh(mesh.geometry, mats.lit, groups[gi].length);
    inst.castShadow = false; inst.receiveShadow = true;
    groups[gi].forEach((p, i) => {
      const ph = R() * 6.28, amp = 0.015 + R() * 0.03, sp = 0.5 + R() * 0.5;
      const has = R() < 0.16;
      // 관객은 무대 중앙의 케니를 바라본다 (기본 정면 = -z)
      const yaw = Math.atan2(p[0] - KENNY_POS.x, p[2] - KENNY_POS.z) + (R() - 0.5) * 0.14;
      crowd.push({ inst, i, p: [p[0], p[1] + 0.44, p[2] - 0.02], ph, amp, sp, has, yaw });
      if (has) lighters.push(crowd[crowd.length - 1]);
    });
    inst.frustumCulled = false;
    scene.add(inst);
  });
  // 라이터는 재현부(약 196초)부터 하나둘 켜져 마지막 절정에서 모두 켜진다
  { const RL = rng(7); lighters.forEach((c) => { const u = RL(); c.on = 196 + u * u * 40; }); }
  const flameGeo = new THREE.BoxGeometry(0.07, 0.11, 0.07);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.8, 0.7), toneMapped: false });
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, Math.max(1, lighters.length));
  flames.frustumCulled = false; scene.add(flames);
  // 불꽃 주변의 부드러운 빛무리 (멀리서도 켜진 라이터가 읽히도록)
  const haloPos = new Float32Array(Math.max(1, lighters.length) * 3).fill(-99);
  const haloGeo = new THREE.BufferGeometry(); haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  const halos = new THREE.Points(haloGeo, new THREE.PointsMaterial({ size: 0.55, map: softSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffb060, opacity: 0.55, sizeAttenuation: true }));
  halos.frustumCulled = false; scene.add(halos);

  // ── 조명
  scene.add(new THREE.HemisphereLight(0x39406a, 0x1a100c, 0.5));
  const key = new THREE.SpotLight(0xffd8a6, 38, 22, 0.34, 0.75, 1.4);
  key.position.set(1.2, 7.2, 5.2); key.target.position.set(0, 1.9, 0.3);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.radius = 4;
  key.shadow.camera.near = 2; key.shadow.camera.far = 20;
  scene.add(key, key.target);
  const rim = new THREE.SpotLight(0x6f8fff, 45, 20, 0.45, 0.8, 1.4);
  rim.position.set(-2.8, 6.2, -4.2); rim.target.position.set(0, 2.0, 0.5); scene.add(rim, rim.target);
  const rim2 = new THREE.SpotLight(0xff7ab0, 28, 20, 0.5, 0.9, 1.4);
  rim2.position.set(3.4, 5.2, -3.5); rim2.target.position.set(0.3, 2.0, 0.6); scene.add(rim2, rim2.target);
  const fill = new THREE.SpotLight(0xffe9c8, 22, 24, 0.6, 0.9, 1.5);
  fill.position.set(-1.5, 4.0, 9.0); fill.target.position.set(0, 1.8, 0.4); scene.add(fill, fill.target);
  const moonLight = new THREE.PointLight(0xffb674, 14, 14, 1.6); moonLight.position.set(0, 4.8, -4.6); scene.add(moonLight);
  const pSpot = new THREE.SpotLight(0xffc88a, 60, 16, 0.5, 0.8, 1.4); pSpot.position.set(-5.4, 5.4, 3.0); pSpot.target.position.set(-5.4, 1.5, 0.1); scene.add(pSpot, pSpot.target);
  const pSpot2 = new THREE.SpotLight(0xffd8b0, 34, 16, 0.5, 0.8, 1.4); pSpot2.position.set(-8.0, 4.6, -2.6); pSpot2.target.position.set(-6.2, 1.8, 0.1); scene.add(pSpot2, pSpot2.target);
  const bSpot = new THREE.SpotLight(0xffb0a0, 20, 14, 0.4, 0.8, 1.5); bSpot.position.set(4.0, 5.4, 2.8); bSpot.target.position.set(3.7, 1.4, -0.3); scene.add(bSpot, bSpot.target);
  const dSpot = new THREE.SpotLight(0xa0ffd8, 16, 14, 0.4, 0.8, 1.5); dSpot.position.set(1.9, 5.6, -0.6); dSpot.target.position.set(1.9, 1.4, -3.6); scene.add(dSpot, dSpot.target);

  // 볼류메트릭 빔
  const beams = [];
  const addBeam = (from, to, color, len, r, intensity) => {
    const b = makeBeam(len, r, color, intensity);
    b.position.copy(from); b.lookAt(to); scene.add(b); beams.push({ b, from, to: to.clone(), base: intensity });
    return b;
  };
  addBeam(V3(1.2, 7.2, 5.2), V3(0, 0.8, 0.3), 0xffd9a8, 8.6, 1.5, 0.22);
  addBeam(V3(-2.8, 6.2, -4.2), V3(0, 0.8, 0.5), 0x7f9fff, 8.4, 1.3, 0.2);
  addBeam(V3(3.4, 5.2, -3.5), V3(0.3, 0.8, 0.6), 0xff80b8, 7.6, 1.0, 0.14);
  const sweep = [];
  for (let i = 0; i < 4; i++) {
    const x = -6 + i * 4;
    const b = makeBeam(15, 0.9, i % 2 ? 0xff9ad0 : 0x7fb8ff, 0.0);
    b.position.set(x, 8.6, -3.0); scene.add(b); sweep.push({ b, x, i });
  }
  const dust = makeDust(260, [-4, 0.8, -3], [4, 6.5, 6]);
  scene.add(dust.points);

  // 음표 스파클(복셀 큐브) 파티클
  const N = 140;
  const pGeo = new THREE.BoxGeometry(0.045, 0.045, 0.045);
  const pMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.6, 0.85), toneMapped: false });
  const pInst = new THREE.InstancedMesh(pGeo, pMat, N); pInst.frustumCulled = false; scene.add(pInst);
  const parts = Array.from({ length: N }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }));
  let pHead = 0, lastIdx = -1;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const mouthLocal = V3(0, 2.4 * S, 5.2 * S);
  const state = { e: 0, lift: 0, yaw: 0, dipT: 0, solo: 0, climax: 0, swell: 0 };
  const look = { mem: 0, bloom: 0.62 };
  const soloCol = new THREE.Color(1.1, 0.6, 0.8);

  function emit(pos, n, spread = 0.5) {
    for (let i = 0; i < n; i++) {
      const q = parts[pHead++ % N];
      q.life = 1; q.s = 0.5 + Math.random() * 1.1;
      q.p.copy(pos).add(_c.set((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12));
      q.v.set((Math.random() - 0.5) * spread, 0.25 + Math.random() * 0.6, (Math.random() - 0.1) * spread);
    }
  }

  // 연주 포즈 (케니)
  function poseKenny(t, dt, sx, ctx) {
    const held = sx.idx >= 0 && (sx.on || (sx.age - sx.dur < 1.8 && sx.next && sx.next[0] - t < 2.6));
    const on = held && ctx.playing;
    const target = on ? 1 : 0;
    state.e += (target - state.e) * Math.min(1, dt * (on ? 3.5 : 0.9));
    const e = state.e;
    const pit = sx.pitch ?? 70;
    const breath = Math.sin(t * 1.6) * 0.5 + 0.5;
    const sway = Math.sin(t * 0.78) * 0.045 * e + Math.sin(t * 0.37) * 0.02;
    const onsetBump = sx.on ? Math.exp(-sx.age * 7) : 0;
    const lift = (pit - 69) * 0.018 + sx.dyn * 0.12 * (sx.on ? 1 : 0);
    state.lift += (lift - state.lift) * Math.min(1, dt * 5);

    kenny.hips.rotation.set(-0.05 * e + onsetBump * 0.03, Math.sin(t * 0.5) * 0.08 * e, sway);
    kenny.hips.position.y = HIP + (-0.012 - onsetBump * 0.02) * e - Math.abs(Math.sin(t * 0.78)) * 0.006 * e;
    kenny.headPivot.rotation.set(-0.14 * e - state.lift * 0.4 + 0.1 * (1 - e), -0.05 * e + Math.sin(t * 0.43) * 0.06, -sway * 0.8);
    kenny.root.rotation.y = Math.sin(t * 0.3) * 0.08;
    // 다리
    kenny.legs.R.thigh.rotation.set(0.1 * e, 0, 0.03); kenny.legs.L.thigh.rotation.set(-0.06 * e, 0, -0.03);
    kenny.legs.R.shin.rotation.x = -0.1 * e - onsetBump * 0.05; kenny.legs.L.shin.rotation.x = 0.08 * e + onsetBump * 0.05;

    // 색소폰 위치: 입 ↔ 가슴 사이 보간
    kenny.hips.updateMatrixWorld(true);
    _a.copy(mouthLocal).applyQuaternion(kenny.headPivot.quaternion).add(kenny.headPivot.position);
    const chest = V3(0.0, 11 * S, 6.5 * S);
    sax.position.lerpVectors(chest, _a, e);
    const down = 1.15 - state.lift * 0.9; // 벨이 내려가는 각도
    sax.rotation.set(THREE.MathUtils.lerp(1.35, 0.78 + 0.35 * (1 - dyn(t)) - state.lift * 0.8 + onsetBump * 0.05, e), Math.sin(t * 0.5) * 0.05 * e, 0.0);
    sax.rotation.x = THREE.MathUtils.lerp(1.35, 0.72 - state.lift * 1.0 + onsetBump * 0.04 + breath * 0.02, e);
    sax.updateMatrixWorld(true);
    // 손
    const lp = sax.localToWorld(V3(2.4 * S, -2.5 * S, 13 * S)), rp = sax.localToWorld(V3(-2.4 * S, -2.5 * S, 19 * S));
    const lf = sax.localToWorld(V3(0, 1.5 * S, 15 * S)), rf = sax.localToWorld(V3(0, 1.5 * S, 21 * S));
    const jitter = (k) => Math.sin(t * 9 + k) * 0.004 * e * (sx.on ? 1 : 0);
    lp.y += jitter(1); rp.y += jitter(2.7);
    kenny.aimArm('L', lp.add(V3(0.0, 0.005, 0)), V3(0.7, -1, -0.15), lf);
    kenny.aimArm('R', rp, V3(-0.7, -1, -0.2), rf);
    // 팔이 가슴 앞에서 어색하지 않게: 쉬는 동안엔 내려뜨림 보간
    if (e < 0.98) {
      const rest = (arm, sxn) => { arm.upper.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0, sxn * 0.05)), 1 - e); arm.fore.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0, 0)), 1 - e); };
      if (e < 0.5) { rest(kenny.arms.L, 1); rest(kenny.arms.R, -1); }
    }
  }

  // 이벤트 시각 기준 경과 시간 (정렬 배열, 이진 탐색)
  const findLast = (arr, t, f = (x) => x) => { let lo = 0, hi = arr.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (f(arr[m]) <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  const padSorted = [...(SONG.piano || []), ...SONG.rhodes].sort((a, b) => a[0] - b[0]);
  const bassN = SONG.bass, snareN = SONG.drums.snare, shakN = SONG.drums.shaker, kickN = SONG.drums.kick;
  function poseBand(t, dt, ctx) {
    // 피아니스트: 로즈 노트에 맞춰 손 움직임
    const idx = SONG.rhodes;
    let ph = 0;
    pianist.hips.rotation.set(0.1 + Math.sin(t * 0.7) * 0.03, 0, Math.sin(t * 0.5) * 0.04);
    pianist.headPivot.rotation.set(0.25, Math.sin(t * 0.4) * 0.1, 0);
    pianist.root.position.y = 0.8 + 0.43 - 0.4 + 0.0;
    const kx = V3(0, 0, 0);
    pianist.root.updateMatrixWorld(true);
    const keyZ = (m) => (m - 66) * 0.011;
    const pi = findLast(padSorted, t, (n) => n[0]);
    const pn = pi >= 0 ? padSorted[pi] : null, pAge = pn ? t - pn[0] : 9;
    const pj = pi >= 1 ? padSorted[pi - 1] : pn;
    const hnd = (phase, side) => {
      const n = side > 0 ? pn : pj;
      const press = n ? Math.exp(-(t - n[0]) * 9) : 0;
      const z = n ? 0.1 + (n[2] - 66) * 0.016 : 0.1;
      return V3(-5.62, 0.8 + 1.33 - 0.035 * press, z + side * 0.12);
    };
    pianist.aimArm('L', hnd(0.0, 1), V3(0.4, -1, 0.0));
    pianist.aimArm('R', hnd(1.3, -1), V3(-0.4, -1, 0.0));
    // 베이시스트
    const sw = Math.sin(t * 0.9);
    bassist.hips.rotation.set(-0.02, 0, sw * 0.05);
    bassist.headPivot.rotation.set(0.12, -0.15, -sw * 0.04);
    bassist.root.position.y = 0.8 - Math.abs(sw) * 0.01;
    bassist.legs.R.thigh.rotation.x = 0.1; bassist.legs.L.thigh.rotation.x = -0.04;
    bassGtr.updateMatrixWorld(true);
    const bi = findLast(bassN, t, (n) => n[0]);
    const bn = bi >= 0 ? bassN[bi] : null, bAge = bn ? t - bn[0] : 9;
    const slide = bn ? (bn[2] - 41) * 0.9 : 0;
    const neck = bassGtr.localToWorld(V3((26 + slide) * S, 1 * S, 3 * S)), body = bassGtr.localToWorld(V3(-1 * S, 2 * S, 4 * S));
    neck.y += Math.exp(-bAge * 12) * 0.012;
    bassist.aimArm('L', neck, V3(0.5, -1, 0.2));
    body.y -= Math.exp(-bAge * 18) * 0.03;
    bassist.aimArm('R', body, V3(-0.5, -1, 0.4));
    // 드러머
    rig.updateMatrixWorld(true);
    const dkick = SONG.drums.kick;
    let kAge = 9; for (let i = 0; i < dkick.length; i++) { if (dkick[i] <= t) kAge = t - dkick[i]; else break; }
    const kb = Math.exp(-kAge * 14);
    drummer.hips.rotation.set(-0.04, Math.sin(t * 0.9) * 0.06, Math.sin(t * 0.5) * 0.03);
    drummer.headPivot.rotation.set(0.1, Math.sin(t * 0.45) * 0.1, 0);
    drummer.legs.R.thigh.rotation.x = -Math.PI / 2 + 0.15 * kb;
    const hat = kit.localToWorld(hatLocal.clone()), sn = kit.localToWorld(snareLocal.clone());
    const si = findLast(shakN, t, (n) => n[0]), qi = findLast(snareN, t, (n) => n[0]);
    hat.y += 0.05 * (si >= 0 ? Math.exp(-(t - shakN[si][0]) * 22) : 0) - 0.01;
    sn.y += 0.05 * (qi >= 0 ? Math.exp(-(t - snareN[qi][0]) * 20) : 0) - 0.01;
    drummer.aimArm('R', hat, V3(-0.4, -1, 0.5));
    drummer.aimArm('L', sn, V3(0.4, -1, 0.5));
  }

  function update(ctx) {
    const { t, dt, level = 0 } = ctx;
    const sx = saxAt(t);
    ctx.sax = sx;
    poseKenny(t, dt, sx, ctx);
    poseBand(t, dt, ctx);

    // 음표 스파클: 새 음이 시작될 때
    if (ctx.playing && sx.idx !== lastIdx) {
      lastIdx = sx.idx;
      if (sx.on) {
        sax.updateMatrixWorld(true);
        const bell = sax.localToWorld(V3(0, 0.3 * S, 46 * S));
        emit(bell, 4 + Math.round(sx.dyn * 4), 0.6);
      }
    }
    if (ctx.seekReset) lastIdx = -1;
    for (let i = 0; i < N; i++) {
      const q = parts[i];
      if (q.life > 0) {
        q.life -= dt * 0.38;
        q.p.addScaledVector(q.v, dt);
        q.v.y *= 0.995; q.v.x += Math.sin(t * 2 + i) * 0.02 * dt;
        const sc = Math.max(0, q.life) * q.s * (0.6 + 0.4 * Math.sin(t * 8 + i));
        dummy.position.copy(q.p); dummy.scale.setScalar(Math.max(0.0001, sc)); dummy.rotation.set(t + i, t * 0.7, 0); dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
      } else pInst.setMatrixAt(i, zero);
    }
    pInst.instanceMatrix.needsUpdate = true;
    dust.update(dt, t);

    // 관객
    const beat = ctx.playing ? 1 : 0.4;
    for (const c of crowd) {
      const s = Math.sin(t * c.sp + c.ph) * c.amp * beat;
      dummy.position.set(c.p[0], c.p[1], c.p[2]);
      dummy.rotation.set(0, c.yaw, s);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      c.inst.setMatrixAt(c.i, dummy.matrix);
    }
    for (const g of new Set(crowd.map(c => c.inst))) g.instanceMatrix.needsUpdate = true;
    lighters.forEach((c, i) => {
      const s = Math.sin(t * c.sp + c.ph) * c.amp * beat;
      const fl = 0.8 + Math.sin(t * 13 + i * 3.1) * 0.2 + Math.sin(t * 7.3 + i) * 0.1;
      const u = ctx.playing ? Math.min(1, Math.max(0, (t - c.on) / 1.6)) : 0, lit = u * u * (3 - 2 * u); // 손을 들어 올리며 켠다
      // 든 사람의 머리 바로 위에 둔다: 옆으로 띄우면 옆자리가 비었을 때 빈 좌석에 불만 켜진 것처럼 보인다
      dummy.position.set(c.p[0] + s * 0.8, c.p[1] + 0.66 + 0.22 * lit + s * 0.3, c.p[2] - 0.1);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(fl, fl * (0.9 + Math.sin(t * 17 + i) * 0.2), fl).multiplyScalar(Math.max(0.0001, lit));
      dummy.updateMatrix(); flames.setMatrixAt(i, dummy.matrix);
      haloPos[i * 3] = dummy.position.x; haloPos[i * 3 + 1] = lit > 0.5 ? dummy.position.y : -99; haloPos[i * 3 + 2] = dummy.position.z;
    });
    flames.instanceMatrix.needsUpdate = true; haloGeo.attributes.position.needsUpdate = true;

    // 무드 (섹션별 조명)
    // 섹션 전환은 몇 초에 걸쳐 스며든다 (시크 직후에는 바로 맞춘다)
    const kS = dt > 0.04 ? 1 : Math.min(1, dt * 0.45);
    state.solo += ((t > 128 && t < 192 ? 1 : 0) - state.solo) * kS;
    state.climax += (((t > 78 && t < 99) || (t > 200 && t < 250) ? 1 : 0) - state.climax) * kS;
    const solo = state.solo, climax = state.climax;
    // 길게 끄는 음: 음이 이어지는 동안 빛이 부풀고 카메라가 살짝 다가간다
    const sw = ctx.playing && sx.on && sx.dur > 1.2 ? Math.min(1, Math.max(0, (sx.age - 0.5) / 1.6)) * Math.min(1, Math.max(0, (sx.dur - sx.age) / 0.6)) : 0;
    state.swell += (sw - state.swell) * Math.min(1, dt * 2.2);
    const swell = state.swell;
    look.bloom = 0.62 + 0.22 * swell; st.push = 1.6 * swell;
    const e = state.e;
    key.intensity = 32 + 14 * e * sx.dyn + 12 * swell;
    rim.intensity = 44 + 20 * solo + 12 * climax + 10 * swell;
    moonMat.color.setRGB(0.55 + 0.45 * sx.dyn, 0.5 + 0.35 * sx.dyn, 0.45 + 0.25 * sx.dyn).multiplyScalar(1 + 0.12 * swell);
    moonMat.color.lerp(soloCol, 0.45 * solo);
    moonLight.intensity = 10 + 8 * e * sx.dyn + 5 * swell;
    sweep.forEach(({ b, x, i }) => {
      const k = Math.max(solo, 0.5 * climax);
      b.material.uniforms.intensity.value += (0.34 * k - b.material.uniforms.intensity.value) * Math.min(1, dt * 1.5);
      const a = Math.sin(t * 0.35 + i * 1.7) * 0.5, c2 = Math.cos(t * 0.27 + i * 2.3) * 0.4;
      b.lookAt(x + a * 6, 0.8, 4 + 10 * (0.5 + 0.5 * Math.sin(t * 0.23 + i)) + c2 * 4);
    });
    beams.forEach(({ b, base }, i) => { b.material.uniforms.intensity.value = base * (0.7 + 0.5 * e * sx.dyn + 0.35 * swell); });
    mats.glow.needsUpdate = false;
  }

  const st = { scene, camera, update, kenny, sax, state, look, push: 0, moon: moonMesh, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } };
  return st;
}
