// 해질녘 해변 산책
import * as THREE from 'three';
import { Vox, rng, lerpColor } from '../gfx/voxel.js';
import { makeHuman, CAST, S, HIP, glance } from '../gfx/human.js';
import { makeSky, makeOceanGPU, heightfield, makeRock, makeGull } from '../gfx/world.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CELL = 0.25, OX = -64, OZ = -40;

export function createBeach(envTex) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 500);
  scene.environment = envTex; scene.environmentIntensity = 0.3;
  scene.fog = new THREE.FogExp2(0xf0b080, 0.0085);
  const sun = new THREE.Vector3(0.85, 0.075, 0.5).normalize();
  const sky = makeSky({ top: 0x35458a, mid: 0xe0708a, hor: 0xffc070, sunDir: sun.toArray(), sunCol: 0xffc878, sunSize: 0.75, cloud: 0.8, cloudLit: 0xffb08a, cloudDark: 0x80507a });
  scene.add(sky.mesh);

  // 물가선 (바다 셰이더와 같은 식): 이 선보다 z가 큰 쪽이 물
  const SHORE_Z = -0.75, SURGE = 0.45; // 물가선은 최대 z≈-1.85 까지만 올라온다 (걷는 줄은 그보다 안쪽)
  const shoreAt = (x, t) => 0.55 * Math.sin(x * 0.12 + t * 0.55) + 0.3 * Math.sin(x * 0.4 + t * 0.9) + 0.2 + SHORE_Z + SURGE * Math.sin(x * 0.03 + t * 0.23);
  const ocean = makeOceanGPU({ nx: 320, nz: 200, cell: 0.28, y: 0, amp: 0.085, deep: 0x1a4a6a, shallow: 0x58a0a8, spec: 0xffb870, sunXZ: [sun.x, sun.z], glitterW: 40, glitter: 2.4, foam: 1, shoreZ: SHORE_Z, surge: SURGE });
  scene.add(ocean.mesh);
  const foamM = new THREE.Color(1, 0.97, 0.92);

  const R = rng(31);
  const hFn = (xv, zv) => {
    const x = xv * CELL + OX, z = zv * CELL + OZ;
    let h;
    if (z < 0) { h = -0.15 + (-z) * 0.052; if (z < -16) h += Math.pow((-z - 16) * 0.2, 1.5) + (Math.sin(x * 0.08 + z * 0.1) + Math.sin(x * 0.19 - z * 0.07)) * 0.5; }
    else h = -0.15 - z * 0.09;
    return Math.max(-3, h) / CELL;
  };
  const colorFn = (xv, y, zv, depth) => {
    const x = xv * CELL + OX, z = zv * CELL + OZ, yy = y * CELL;
    if (depth > 1) return 0xb09468;
    if (yy < 0.05) return 0x9a8058;
    if (yy < 0.28) return lerpColor(0xb89c70, 0xd8bc88, (yy - 0.05) / 0.23);
    if (z < -16 && yy > 1.0 && ((Math.sin(x * 0.7) + Math.sin(z * 0.5)) > 0.4)) return lerpColor(0x7a8a3a, 0x9aa04a, ((xv + zv) % 5) / 5);
    const rip = Math.sin(z * 5.5 + Math.sin(x * 0.7) * 1.6) * 0.5 + 0.5;
    return lerpColor(lerpColor(0xe0c890, 0xf6e6bc, ((xv * 7 + zv * 3) % 9) / 9), 0xcdb27c, rip * 0.35);
  };
  const terrain = heightfield({ nx: 512, nz: 224, hFn, colorFn, minY: -16 }).build({ scale: CELL, pivot: [-OX / CELL, 0, -OZ / CELL], jitter: 0.04 });
  terrain.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  terrain.position.y = -CELL; scene.add(terrain);

  // 소품: 바위, 유목, 풀
  const rocks = [makeRock(8, 2, 0x6a5e58, 0x8a7a70), makeRock(6, 7, 0x5a5a60, 0x7a7a80)].map(r => r.upsample(2, true).build({ scale: 0.13, jitter: 0.05 }));
  for (const [x, z, s] of [[26, 7, 2.0], [40, 11, 3.2], [-8, 14, 2.6], [-30, 9, 1.8], [58, 15, 3.5]]) { const g = rocks[(x | 0) % 2 ? 0 : 1].clone(); g.position.set(x, -0.5, z); g.scale.setScalar(s); scene.add(g); }
  const log = new Vox(); log.box(0, 0, 0, 40, 4, 4, 0x6a5a4a); log.box(8, 4, 1, 12, 14, 3, 0x5a4a3a); log.box(26, 4, 1, 28, 11, 3, 0x5a4a3a); log.box(0, 1, 1, 0, 3, 3, 0x8a7a68);
  const logM = log.build({ scale: 0.07, pivot: [20, 0, 2], jitter: 0.06 }); logM.position.set(34, 0.5, -9); logM.rotation.y = 0.35; scene.add(logM);
  const tuft = new Vox(); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28, l = 5 + (i % 3) * 3; for (let y = 0; y < l; y++) tuft.set(Math.round(Math.cos(a) * y * 0.35), y, Math.round(Math.sin(a) * y * 0.35), lerpColor(0x8a9a40, 0xc8c070, y / l)); }
  const tuftM = tuft.build({ scale: 0.1, pivot: [0, 0, 0], jitter: 0.06, shadows: false });
  for (let i = 0; i < 120; i++) {
    const x = -60 + R() * 120, z = -26 + R() * -8 + R() * 6; const g = tuftM.clone();
    const xv = Math.round((x - OX) / CELL), zv = Math.round((z - OZ) / CELL); g.position.set(x, hFn(xv, zv) * CELL, z); g.scale.setScalar(0.8 + R() * 0.8); g.rotation.y = R() * 6; scene.add(g);
  }

  // 사람
  const woman = makeHuman(CAST.woman);
  const man = makeHuman(CAST.man);
  [woman, man].forEach(h => { h.root.rotation.y = Math.PI / 2; h.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(h.root); });
  // 발자국
  const NFP = 70, fp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.085, 0.02, 0.2), new THREE.MeshBasicMaterial({ color: 0x6e4c2a }), NFP); fp.frustumCulled = false; scene.add(fp);

  // 갈매기
  const gulls = [];
  for (let i = 0; i < 6; i++) { const g = makeGull(); g.scale.setScalar(2.2); scene.add(g); gulls.push({ g, ph: Math.random() * 6, r: 14 + Math.random() * 20, y: 4 + Math.random() * 6 }); }

  scene.add(new THREE.HemisphereLight(0xffd0a8, 0x5a6a9a, 0.9));
  const sunL = new THREE.DirectionalLight(0xffb468, 3.4); sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048);
  const sc = sunL.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 100; sunL.shadow.bias = -0.0006; sunL.shadow.normalBias = 0.04;
  scene.add(sunL, sunL.target);
  const fill = new THREE.DirectionalLight(0xffdcb8, 0.8); fill.position.set(-30, 20, -20); scene.add(fill);

  const anchor = V3(0, 1, -2);
  const dummy = new THREE.Object3D();
  const speed = 0.95, STEP = Math.PI / 2.6; // 한 발 간격 = 걸음 반 주기
  const WALK_Z = -2.8, LEG = HIP, SWING = 0.42;
  const GAP = 0.46, PALM = 0.035; // 몸 중심 간격의 절반(가운데 두 팔이 겹치지 않는 거리), 맞잡은 손이 서로 파고들지 않게 띄우는 손바닥 두께
  function update(ctx) {
    const { t, dt, shot } = ctx;
    const k = shot ? shot.k : 0, tl = shot ? shot.local : t, alone = !!(shot && shot.alone);
    man.root.visible = !alone;
    const x = -28 + k * 16 + tl * speed;
    const zl = WALK_Z + Math.sin(x * 0.12) * 0.4;
    const ph = x * 2.6;
    // 두 사람 (손 잡고 나란히) — 여자는 바다쪽(+z)
    woman.wind = 0.3 + 0.15 * Math.sin(t * 0.7);
    // 다리는 골반 높이가 고정이라 벌어질수록 발이 뜬다: 디딘 발(곧게 편 뒷다리)이 모래에 닿도록 몸을 그만큼 내린다
    const drop = LEG * (1 - Math.cos(SWING * Math.abs(Math.sin(ph))));
    woman.root.position.set(x, 0.005 - drop, zl + GAP); man.root.position.set(x + 0.02, 0.005 - drop, zl - GAP);
    for (const [h, off] of [[woman, 0], [man, Math.PI]]) {
      const s = Math.sin(ph + off);
      h.legs.R.thigh.rotation.x = s * SWING; h.legs.L.thigh.rotation.x = -s * SWING;
      h.legs.R.shin.rotation.x = Math.max(0, -s) * 0.7; h.legs.L.shin.rotation.x = Math.max(0, s) * 0.7;
      h.hips.position.y = HIP; h.hips.rotation.set(0.03, Math.sin(ph + off) * 0.08, Math.sin(ph + off) * 0.03);
    }
    // 시선: 그가 먼저 바라보고, 그녀가 돌아봐 눈이 마주친 뒤, 그녀가 수줍게 바다로 고개를 돌린다
    const gM = glance(tl, 1.2, 5.6), gW = glance(tl, 2.8, 4.9), shy = glance(tl, 5.0, 6.6, 0.7, 1.4);
    woman.headPivot.rotation.set(0.14 * shy - 0.05 * gW, -0.35 + Math.sin(t * 0.4) * 0.08 + gW * 1.0, -0.06 * gW);
    // 혼자: 그가 걷던 쪽을 돌아봤다가, 고개를 떨군다
    const gE = glance(tl, 2.4, 4.4, 1.0, 1.3), low = glance(tl, 4.6, 99, 1.4);
    if (alone) woman.headPivot.rotation.set(0.2 * low, -0.35 * (1 - low * 0.7) + Math.sin(t * 0.4) * 0.06 + gE * 0.95, 0);
    man.headPivot.rotation.set(0.04 * gM, 0.05 + Math.sin(t * 0.37) * 0.08 - gM * 0.75, 0.05 * gM);
    woman.root.updateMatrixWorld(true); man.root.updateMatrixWorld(true);
    const mid = V3(x + 0.04, 0.84 - drop, zl); // 팔을 자연스럽게 내린 높이에서 맞잡는다
    // 맞잡은 손 (가운데)
    const sw = Math.sin(ph) * 0.45;
    // 진행 방향(+x)을 보고 걸으므로 L(몸의 +x)이 육지 쪽, R 이 바다 쪽이다.
    // 여자는 바다 쪽에 서 있으니 서로 가까운 손은 여자의 왼손과 남자의 오른손.
    if (alone) woman.aimArm('L', woman.root.localToWorld(V3(0.3, 0.84, sw * 0.45)).lerp(mid, gE * 0.75), V3(0.4, -1, 0.1)); // 잡을 손이 없는 쪽으로 잠깐 손이 간다
    else woman.aimArm('L', V3(mid.x, mid.y, mid.z + PALM), V3(0, -0.3, -1));   // 팔꿈치는 뒤로
    man.aimArm('R', V3(mid.x, mid.y, mid.z - PALM), V3(0, -0.3, -1));
    woman.aimArm('R', woman.root.localToWorld(V3(-0.3, 0.84, -sw * 0.45)), V3(-0.5, -1, 0.0));
    man.aimArm('L', man.root.localToWorld(V3(0.32, 0.84, sw * 0.45)), V3(0.5, -1, 0.0));
    anchor.set(x, 1.0, zl);
    // 발자국: 두 사람의 걸음마다 하나씩 남고, 물이 닿을 때마다 조금씩 지워진다
    const big = alone ? 1.5 : 1; // 혼자인 샷은 멀리서 잡으므로 자국이 읽히게 조금 키운다
    for (let i = 0; i < NFP; i++) {
      const who = i & 1, j = i >> 1;                       // who 0 = 여자(바다 쪽), 1 = 남자
      const idx = Math.floor((x - 0.25) / STEP - who * 0.5) - j;
      const fx = (idx + who * 0.5) * STEP, foot = idx & 1 ? 0.07 : -0.07;
      const fz = WALK_Z + Math.sin(fx * 0.12) * 0.4 + (who ? -GAP : GAP) + foot;
      const age = (x - fx) / speed;
      let wet = 0;
      for (let a = 0; a < age; a += 0.35) if (shoreAt(fx, t - a) < fz + 0.75) wet += 0.35; // 물가 가까이의 젖은 모래까지 스며든다
      const keep = alone && who ? 0 : Math.max(0, 1 - wet / 2.2) * Math.min(1, (NFP / 2 - j) / 5); // 혼자일 때는 한 줄만 남는다
      dummy.position.set(fx, 0.004, fz); dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(Math.max(0.0001, 0.4 + 0.6 * keep) * big, 0.5, Math.max(0.0001, 0.5 + 0.5 * keep) * big); // 모래 위로 거의 솟지 않는 얕은 자국
      if (keep <= 0) dummy.scale.setScalar(0.0001);
      dummy.updateMatrix(); fp.setMatrixAt(i, dummy.matrix);
    }
    fp.instanceMatrix.needsUpdate = true;
    sky.follow(camera, t);
    ocean.update(t, camera.position.x, camera.position.z + 18);
    sunL.position.set(x, 0, zl).addScaledVector(sun, 60); sunL.target.position.set(x, 0.5, zl);
    gulls.forEach((o, i) => {
      const a = t * 0.3 + o.ph;
      o.g.position.set(x + Math.cos(a) * o.r, o.y + Math.sin(a * 2 + i) * 1.2, 12 + Math.sin(a) * o.r * 0.5);
      o.g.rotation.y = -a + Math.PI; const f = Math.sin(t * 5 + i) * 0.5; o.g.userData.wl.rotation.z = f; o.g.userData.wr.rotation.z = -f;
    });
  }
  return { scene, camera, update, anchor, look: { mem: 1, bloom: 0.8 }, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } };
}
