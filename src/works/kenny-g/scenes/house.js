// 절벽 위의 집 — 노을과 불 켜진 창
import * as THREE from 'three';
import { Vox, GLOW, METAL, rng, lerpColor } from '../gfx/voxel.js';
import { makeHuman, CAST, S, glance } from '../gfx/human.js';
import { makeSky, makeOceanGPU, heightfield, makePine, makeCypress, makeBush, makeRock, makeGull, makeLighthouse } from '../gfx/world.js';
import { makeBeam, softSprite } from '../gfx/fx.js';
import { makeCandle } from '../gfx/props.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CELL = 0.3, OX = -65, OZ = -70;

export function makeHouseModel() {
  const v = new Vox();
  const W = 84, D = 50, WH = 34;
  const WALL = 0xf1ece0, TRIM = 0xfafafa, ROOF = 0x363a46, WOOD = 0x8a6038, STONE = 0x8a8a90;
  v.box(0, 0, 0, W - 1, 3, D - 1, STONE);
  for (let x = 0; x < W; x++) for (let y = 4; y < 4 + WH; y++) for (const z of [0, D - 1]) v.set(x, y, z, (y % 3 === 0) ? 0xd9d3c4 : WALL);
  for (let z = 0; z < D; z++) for (let y = 4; y < 4 + WH; y++) for (const x of [0, W - 1]) v.set(x, y, z, (y % 3 === 0) ? 0xd9d3c4 : WALL);
  for (const [x, z] of [[0, 0], [W - 1, 0], [0, D - 1], [W - 1, D - 1]]) v.box(x, 4, z, x, 3 + WH, z, TRIM);
  // 창문 (앞면 z=D-1)
  const win = (x0, y0, w, h, lit = 1.0) => {
    for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + h; y++) {
      const mull = (x === x0 + (w >> 1)) || (y === y0 + (h >> 1) + 1);
      const frame = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (frame || mull) v.set(x, y, D - 1, TRIM);
      else v.set(x, y, D - 1, lerpColor(0xff9a3c, 0xffd890, ((y - y0) / h) * 0.7 + 0.15 * lit), GLOW);
    }
  };
  for (const x of [8, 22, 54, 68]) { win(x, 8, 10, 16); win(x, 29, 10, 11); }
  win(36, 29, 10, 11); // 상층 중앙
  // 문
  v.box(37, 4, D - 1, 45, 24, D - 1, 0x4a3020); v.box(38, 14, D - 1, 44, 22, D - 1, 0xffc070, GLOW); v.box(41, 4, D - 1, 41, 22, D - 1, 0x4a3020);
  // 측면 창
  for (const z of [10, 30]) for (const sx of [0, W - 1]) { for (let y = 10; y < 22; y++) for (let k = 0; k < 8; k++) v.set(sx, y, z + k, (k === 0 || k === 7 || y === 10 || y === 21) ? TRIM : 0xffc474, (k === 0 || k === 7 || y === 10 || y === 21) ? 0 : GLOW); }
  // 지붕 (박공: 능선이 x방향)
  const ridge = 4 + WH + 24;
  for (let z = -4; z < D + 4; z++) {
    const f = 1 - Math.abs((z - D / 2 + 0.5) / (D / 2 + 4));
    const y = 4 + WH + Math.floor(f * 24);
    for (let x = -4; x < W + 4; x++) { v.set(x, y, z, ((x + z) % 6 < 3) ? ROOF : 0x2f3340); v.set(x, y - 1, z, ROOF); }
  }
  // 박공 벽
  for (const sx of [0, W - 1]) for (let z = 1; z < D - 1; z++) { const f = 1 - Math.abs((z - D / 2 + 0.5) / (D / 2 + 4)); for (let y = 4 + WH; y < 4 + WH + f * 24 - 1; y++) v.set(sx, y, z, WALL); }
  // 굴뚝
  v.box(68, 4 + WH, 12, 77, ridge + 8, 20, 0x8a4a3a); v.box(67, ridge + 8, 11, 78, ridge + 9, 21, 0x5a5a60);
  // 도머 창
  for (const x of [20, 60]) {
    for (let y = 0; y < 14; y++) for (let k = 0; k < 12; k++) { const f = (k - 6) / 6; if (y < 10) v.set(x + k, 4 + WH + 4 + y, D - 4, (k < 1 || k > 10 || y < 1) ? TRIM : 0xffd080, (k < 1 || k > 10 || y < 1) ? 0 : GLOW); }
    for (let k = -1; k < 13; k++) { const hh = 10 + Math.floor(6 - Math.abs(k - 5.5)); v.set(x + k, 4 + WH + 4 + Math.min(hh, 14), D - 4, ROOF); v.set(x + k, 4 + WH + 3 + Math.min(hh, 14), D - 4, ROOF); }
  }
  // 포치(데크) + 난간 + 기둥 + 처마
  v.box(-6, 3, D, W + 5, 4, D + 16, WOOD);
  for (let x = -6; x < W + 6; x++) for (let z = D; z < D + 17; z++) if ((x + z * 2) % 7 === 0) v.set(x, 4, z, 0x6a4a2a);
  for (let x = -6; x <= W + 5; x += 4) { v.box(x, 5, D + 16, x, 14, D + 16, TRIM); }
  v.box(-6, 14, D + 16, W + 5, 15, D + 16, TRIM);
  for (const x of [-4, 22, 62, W + 3]) v.box(x, 5, D + 14, x + 1, 38, D + 15, TRIM);
  for (let x = -7; x < W + 7; x++) for (let z = D - 2; z < D + 18; z++) { const y = 38 + Math.floor((z - D) * -0.15); v.set(x, 41 - Math.floor((z - D + 2) * 0.12), z, (x % 5 < 3) ? 0x40444f : ROOF); }
  // 계단
  for (let s = 0; s < 4; s++) v.box(34, 3 - s * 1, D + 16 + s * 2, 48, 3 - s * 1 + (s ? 0 : 0), D + 17 + s * 2, WOOD);
  // 포치 랜턴
  for (const x of [8, 30, 54, 76]) { v.box(x, 28, D + 13, x, 30, D + 13, 0xffd890, GLOW); v.box(x, 31, D + 13, x, 36, D + 13, 0x2a2a30); }
  return v;
}

function buildTerrain() {
  const nx = Math.round(130 / CELL), nz = Math.round(100 / CELL);
  const R = rng(9);
  const info = (xv, zv) => {
    const u = xv * CELL + OX, w = zv * CELL + OZ;
    const d = Math.pow(Math.pow(Math.abs(u) / 44, 4) + Math.pow(Math.abs(w + 6) / 36, 4), 0.25);
    return { u, w, d };
  };
  const hFn = (xv, zv) => {
    const { u, w, d } = info(xv, zv);
    let h;
    if (d < 1) h = 12 + Math.max(0, Math.sin(u * 0.21) * 0.3 + Math.sin(w * 0.17 + u * 0.1) * 0.3 - 0.3);
    else h = 12 - (d - 1) * 55 + Math.sin(u * 0.9 + w * 0.7) * 0.6;
    return Math.max(-8, h) / CELL;
  };
  const colorFn = (xv, y, zv, depth, top) => {
    const { u, w, d } = info(xv, zv);
    const yy = y * CELL;
    if (yy > 11 && d < 0.985 && depth <= 1) {
      if (Math.abs(u) < 1.1 && w > 4) return (xv + zv) % 3 === 0 ? 0xb9b4a6 : 0xa6a193;
      const t = Math.sin(u * 0.5) * Math.sin(w * 0.45) * 0.5 + 0.5;
      return lerpColor(0x4f7a30, 0x8aa443, t * 0.8);
    }
    if (yy > 10.5 && d < 1.03) return 0x5a4630;
    const band = Math.floor((yy + 40) * 1.7) % 4;
    return [0x7b6350, 0x937a60, 0x6a5444, 0x887058][band];
  };
  const v = heightfield({ nx, nz, hFn, colorFn, minY: -27 });
  return v.build({ scale: CELL, pivot: [-OX / CELL, 0, -OZ / CELL], jitter: 0.06 });
}

function chair() {
  const v = new Vox(); const C = 0xe9e4d6;
  v.box(0, 0, 0, 1, 7, 1, C); v.box(8, 0, 0, 9, 7, 1, C); v.box(0, 0, 8, 1, 7, 9, C); v.box(8, 0, 8, 9, 7, 9, C);
  v.box(0, 7, 0, 9, 8, 9, C); v.box(0, 8, 8, 9, 20, 9, C);
  v.box(0, 7, 0, 0, 12, 8, C); v.box(9, 7, 0, 9, 12, 8, C);
  return v.build({ scale: 0.06, pivot: [5, 0, 5], jitter: 0.03 });
}

export function createHouse(envTex) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 600);
  scene.environment = envTex; scene.environmentIntensity = 0.3;
  scene.fog = new THREE.FogExp2(0xe0906a, 0.0062);
  const sun = new THREE.Vector3(0.2, 0.1, -1).normalize();
  const sky = makeSky({ top: 0x19234f, mid: 0x9a4a7a, hor: 0xffa468, sunDir: sun.toArray(), sunCol: 0xffb060, sunSize: 0.7, cloud: 0.7, cloudLit: 0xff9a78, cloudDark: 0x4a3068 });
  scene.add(sky.mesh);
  const ocean = makeOceanGPU({ nx: 290, nz: 210, cell: 0.6, y: 0, amp: 0.22, deep: 0x12294a, shallow: 0x3a5a8a, spec: 0xffa850, sunXZ: [sun.x, sun.z], glitterW: 70, glitter: 2.2 });
  scene.add(ocean.mesh);
  const terrain = buildTerrain(); terrain.position.y = -CELL; scene.add(terrain);
  const house = makeHouseModel().build({ scale: 0.15, pivot: [42, 0, 25], jitter: 0.03 });
  house.position.set(0, 12, -8); scene.add(house);
  // 정원/나무/소품
  const R = rng(23);
  const hy = 12;
  const cy = makeCypress(34, 4).build({ scale: 0.22, jitter: 0.05 });
  for (const [x, z] of [[-12, -6], [13, -9], [-26, 4], [27, 0]]) { const g = cy.clone(); g.position.set(x, hy, z); g.scale.setScalar(0.9 + R() * 0.4); scene.add(g); }
  const pines = [makePine(24, 3), makePine(30, 8)].map(p => p.build({ scale: 0.26, jitter: 0.05 }));
  for (let i = 0; i < 14; i++) { const g = pines[i % 2].clone(); g.position.set(-40 + R() * 80, hy, -34 + R() * 12); g.scale.setScalar(0.8 + R() * 0.6); scene.add(g); }
  const bushes = [makeBush(4, 1, [0x4d7a8a, 0x6a8fb0, 0x8aa8d0]), makeBush(3, 2, [0xd88aa8, 0xe8a8c0, 0x6a9a4a]), makeBush(4, 3)].map(b => b.build({ scale: 0.17, jitter: 0.06 }));
  for (let i = 0; i < 22; i++) { const g = bushes[i % 3].clone(); const x = -17 + (i % 11) * 3.4; g.position.set(x, hy, -3.2 + Math.floor(i / 11) * 0.2 + 0.2); g.scale.setScalar(0.9 + R() * 0.4); scene.add(g); }
  const ch = chair();
  const SEATX = 0.9; // 손이 닿는 거리
  for (const x of [-SEATX, SEATX]) { const c = ch.clone(); c.position.set(x, hy, 24); c.rotation.y = Math.PI + (x > 0 ? -0.15 : 0.15); scene.add(c); }
  const seat = [makeHuman(CAST.womanSit), makeHuman(CAST.man)];
  seat.forEach((p, i) => { p.sit(); p.root.position.set(i ? SEATX : -SEATX, hy + 0.4 - 0.5, 23.85); p.root.rotation.y = 0.0; p.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(p.root); });
  const tableV = new Vox(); tableV.cylY(0, 0, 4, 8, 9, 0x8a6038); tableV.box(0, 0, 0, 0, 7, 0, 0x6a4a2a);
  const table = tableV.build({ scale: 0.06, jitter: 0.03 }); table.position.set(0, hy, 24.75); scene.add(table); // 맞잡은 손 아래를 비우려고 탁자는 한 걸음 앞에
  const candle = makeCandle(9); candle.position.set(0, hy + 0.55, 24.75); scene.add(candle);
  const lantern = candle.userData.flame;
  // 바다 위 바위섬 + 등대
  const rocks = makeRock(14, 5, 0x5a5a62, 0x7a7a80).build({ scale: 0.7, jitter: 0.05 });
  for (const [x, z, s] of [[-30, 34, 1], [34, 48, 1.4], [8, 70, 1.8], [-46, 60, 1.1]]) { const g = rocks.clone(); g.position.set(x, -1, z); g.scale.setScalar(s); scene.add(g); }
  const lh = makeLighthouse(0.26); lh.position.set(-70, 2, 96); scene.add(lh);
  const lhPivot = new THREE.Group(); lhPivot.position.set(-70, 2 + lh.userData.lampY, 96); scene.add(lhPivot);
  const lhBeam = makeBeam(70, 4, 0xfff0c0, 0.5); lhPivot.add(lhBeam);
  const lhBeam2 = makeBeam(70, 4, 0xfff0c0, 0.5); lhBeam2.rotation.y = Math.PI; lhPivot.add(lhBeam2);
  // 연기
  const SM = 40, smokePos = new Float32Array(SM * 3), smokeLife = new Float32Array(SM);
  const smokeGeo = new THREE.BufferGeometry(); smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ size: 1.4, map: softSprite(), transparent: true, opacity: 0.22, depthWrite: false, color: 0xd8c8c0, sizeAttenuation: true }));
  smoke.frustumCulled = false; scene.add(smoke);
  const chimney = V3(0.2 + (73 - 42) * 0.15, hy + 0.15 * (4 + 34 + 24 + 10), -8 + (16 - 25) * 0.15);
  for (let i = 0; i < SM; i++) smokeLife[i] = Math.random();
  // 조명
  scene.add(new THREE.HemisphereLight(0xffc096, 0x2a3060, 0.75));
  const sunL = new THREE.DirectionalLight(0xffa860, 3.0); sunL.position.copy(sun).multiplyScalar(80).add(V3(0, 12, 0)); sunL.target.position.set(0, 12, 0);
  sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048);
  const sc = sunL.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 22; sc.bottom = -22; sc.near = 10; sc.far = 160; sunL.shadow.bias = -0.0005; sunL.shadow.normalBias = 0.05;
  scene.add(sunL, sunL.target);
  const fillL = new THREE.DirectionalLight(0xffd0a8, 0.7); fillL.position.set(10, 14, 60); scene.add(fillL);
  const win = new THREE.PointLight(0xffb060, 18, 22, 1.5); win.position.set(0, hy + 3, 0); scene.add(win);
  const porch = new THREE.PointLight(0xffc880, 8, 12, 1.6); porch.position.set(0, hy + 2.2, 3); scene.add(porch);
  const candleL = new THREE.PointLight(0xffa850, 3.5, 6, 1.8); candleL.position.set(0, hy + 1.2, 24.75); scene.add(candleL);
  // 갈매기
  const gulls = [];
  for (let i = 0; i < 5; i++) { const g = makeGull(); g.scale.setScalar(2.4); scene.add(g); gulls.push({ g, ph: Math.random() * 6, r: 18 + Math.random() * 22 }); }
  const anchor = V3(0, 14, -6);
  const _h = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  function update(ctx) {
    const { t, dt, shot } = ctx;
    const tl = shot ? shot.local : t;
    // 시선: 나란히 바다를 보다가 그녀가 먼저, 이어서 그가 서로를 돌아본다 (여자 = -x 쪽, 남자 = +x 쪽)
    const alone = !!(shot && shot.alone);
    seat[1].root.visible = !alone;
    // 혼자: 두 손을 무릎에 모은 채, 빈 옆자리를 돌아봤다가 다시 바다로, 고개를 떨군다
    const gz = alone ? [glance(tl, 1.8, 4.6, 1.2, 1.6), 0] : [glance(tl, 1.4, 6.0, 1.1, 1.4), glance(tl, 2.5, 6.4, 1.0, 1.4)];
    const low = alone ? glance(tl, 5.0, 99, 1.6) : 0;
    seat.forEach((p, i) => { const d = i ? -1 : 1, g = gz[i]; p.hips.rotation.set(-0.08, d * 0.16 * g, -d * 0.05 * g); p.headPivot.rotation.set(0.03 * g + 0.18 * low, d * (0.1 + 0.72 * g) + Math.sin(t * 0.3 + i) * 0.05, -d * 0.05 * g); });
    // 손: 바깥 손은 무릎에, 안쪽 손은 눈이 마주친 뒤 가운데로 뻗어 맞잡는다
    const reach = alone ? 0 : glance(tl, 3.4, 99, 1.6), midH = _h.set(0, hy + 1.06 + Math.sin(t * 0.8) * 0.004, 23.97);
    seat.forEach((p, i) => {
      const d = i ? -1 : 1, inner = i ? 'R' : 'L', outer = i ? 'L' : 'R';
      p.root.updateMatrixWorld(true);
      const knee = (sx) => p.root.localToWorld(new THREE.Vector3(sx * 0.14, 0.9, 0.36 + (sx * d > 0 ? 0.03 : 0)));
      p.aimArm(outer, knee(-d), new THREE.Vector3(-d * 0.4, -1, 0.2));
      p.aimArm(inner, knee(d).lerp(midH, reach), new THREE.Vector3(d * 0.3, -1, 0.3));
    });
    sky.follow(camera, t);
    ocean.update(t, camera.position.x, camera.position.z + 40, camera.position);
    candleL.intensity = 3.2 + Math.sin(t * 13) * 0.5 + Math.sin(t * 7.1) * 0.4;
    lantern.scale.y = 1 + Math.sin(t * 15) * 0.25;
    lhPivot.rotation.y = t * 0.55;
    win.intensity = 16 + Math.sin(t * 0.7) * 2;
    for (let i = 0; i < SM; i++) {
      smokeLife[i] += dt * 0.13;
      if (smokeLife[i] > 1) smokeLife[i] = 0;
      const k = smokeLife[i];
      smokePos[i * 3] = chimney.x + k * 7 + Math.sin(k * 6 + i) * 0.6;
      smokePos[i * 3 + 1] = chimney.y + k * 9;
      smokePos[i * 3 + 2] = chimney.z + Math.sin(k * 4 + i * 2) * 0.5;
    }
    smokeGeo.attributes.position.needsUpdate = true;
    gulls.forEach((o, i) => {
      const a = t * 0.22 + o.ph;
      o.g.position.set(Math.cos(a) * o.r, 16 + Math.sin(a * 2 + i) * 2, 24 + Math.sin(a) * o.r * 0.5);
      o.g.rotation.y = -a + Math.PI; const f = Math.sin(t * 5 + i) * 0.5; o.g.userData.wl.rotation.z = f; o.g.userData.wr.rotation.z = -f;
    });
  }
  return { scene, camera, update, anchor, focus: V3(0, hy + 1.25, 23.9), look: { mem: 1, bloom: 0.8 }, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } };
}
