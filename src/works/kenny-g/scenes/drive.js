// 해안 도로 — 석양을 향해 달리는 컨버터블
import * as THREE from 'three';
import { Vox, GLOW, rng, lerpColor, materials } from '../gfx/voxel.js';
import { makeHuman, CAST, S, glance } from '../gfx/human.js';
import { makeSky, makeOceanGPU, heightfield, makePine, makeBush, makeFlowers, makeGull, makeCar, makeRock } from '../gfx/world.js';
import { softSprite } from '../gfx/fx.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const PERIOD = 120, CELL = 0.3;

function noise1(u, w, seed = 0) {
  // 주기(120m) 연속 노이즈
  const k = (Math.PI * 2) / PERIOD;
  return (Math.sin(u * k * 1 + w * 0.13 + seed) * 0.5 + Math.sin(u * k * 3 + w * 0.21 + seed * 2.1) * 0.3 + Math.sin(u * k * 6 + w * 0.5 + seed * 3.3) * 0.2);
}

function buildTile() {
  const nx = PERIOD / CELL, nz = Math.round(70 / CELL);
  const Rr = rng(5);
  const hFn = (x, z) => {
    const u = x * CELL, w = z * CELL - 30;
    let h;
    if (w > 9) { const a = w - 9; h = Math.pow(a, 1.15) * 0.4 + noise1(u, w) * 0.9 + Math.max(0, noise1(u, w, 4)) * a * 0.18 + 0.25; }
    else if (w > 3.6) h = 0.04 * (w - 3.6) + noise1(u, w) * 0.12 * (w - 3.6) / 5.4;
    else if (w > -3.6) h = 0;
    else if (w > -6.2) h = -0.25 + (w + 3.6) * 0.1;
    else h = -0.6 + (w + 6.2) * 1.5 + noise1(u, w, 2) * 0.8;
    return Math.max(-17, h) / CELL;
  };
  const colorFn = (x, y, z, depth, top) => {
    const u = x * CELL, w = z * CELL - 30;
    if (w > -3.7 && w < 3.7 && depth === 0 && y * CELL > -0.5) {
      // 아스팔트
      if (Math.abs(w) < 0.12 && (u % 4) < 2.2) return 0xe2b630;
      if (Math.abs(Math.abs(w) - 3.25) < 0.14) return 0xe8e4d8;
      return ((x * 7 + z * 3) % 5 === 0) ? 0x2e2e34 : 0x2a2a30;
    }
    if (w > 3.7) {
      const t = (Math.sin(u * 0.4 + w * 0.3) + Math.sin(u * 0.13 - w * 0.5)) * 0.25 + 0.5;
      if (depth > 3) return 0x5a4638;
      if (depth > 0) return 0x6a5236;
      return lerpColor(lerpColor(0x5f7a2e, 0x9a9a42, t), 0x3f6a34, Math.min(1, (w - 3.7) / 25));
    }
    if (w > -6.3) return depth === 0 ? 0x8a7a55 : 0x6a5a40;
    // 절벽: 지층 줄무늬
    const band = Math.floor((y * CELL + 60) * 1.3) % 3;
    return depth === 0 && y * CELL > -6 ? 0x6e7a40 : [0x7a5e48, 0x8f7258, 0x5e4a3c][band];
  };
  const v = heightfield({ nx, nz, hFn, colorFn, minY: -60 });
  const tile = new THREE.Group();
  const terr = v.build({ scale: CELL, pivot: [0, 0, 30 / CELL], jitter: 0.06 });
  terr.position.y = -CELL; tile.add(terr);
  // 소품
  const trees = [makePine(24, 1), makePine(18, 2), makePine(30, 3, [0x234d2e, 0x376d3d])];
  const tg = trees.map(t => t.build({ scale: 0.22, pivot: [0, 0, 0], jitter: 0.05 }));
  const bushG = [makeBush(4, 1), makeBush(3, 2)].map(b => b.build({ scale: 0.2, pivot: [0, 0, 0], jitter: 0.06 }));
  const R = rng(17);
  const heightAt = (u, w) => { const x = Math.round(u / CELL), z = Math.round((w + 30) / CELL); return hFn(Math.max(0, Math.min(nx - 1, x)), z) * CELL; };
  for (let i = 0; i < 46; i++) {
    const u = R() * PERIOD, w = 6 + R() * 26;
    const g = tg[Math.floor(R() * 3)].clone(); g.position.set(u, heightAt(u, w), w); g.rotation.y = R() * 6; const sc = 0.8 + R() * 0.6; g.scale.setScalar(sc); tile.add(g);
  }
  for (let i = 0; i < 40; i++) {
    const u = R() * PERIOD, w = 4.5 + R() * 20;
    const g = bushG[Math.floor(R() * 2)].clone(); g.position.set(u, heightAt(u, w), w); g.scale.setScalar(0.7 + R()); tile.add(g);
  }
  // 도로변 말뚝 + 가드 로프
  const post = new Vox(); post.box(0, 0, 0, 1, 9, 1, 0x7a5a3a); post.box(-1, 9, -1, 2, 9, 2, 0x8a6a46);
  const pg = post.build({ scale: 0.1, pivot: [1, 0, 1], jitter: 0.05 });
  for (let u = 2; u < PERIOD; u += 6) { const g = pg.clone(); g.position.set(u, 0, -4.4); tile.add(g); }
  const rope = new Vox(); rope.box(0, 0, 0, 60, 0, 0, 0x8a7a60); const rg = rope.build({ scale: 0.1, jitter: 0.02 });
  for (let u = 2; u < PERIOD; u += 6) { const g = rg.clone(); g.position.set(u, 0.62, -4.4); tile.add(g); }
  // 꽃밭
  const fl = makeFlowers(220, 26, 3).build({ scale: 0.14, jitter: 0.05, shadows: false });
  for (let i = 0; i < 9; i++) { const g = fl.clone(); const u = R() * PERIOD, w = 6 + R() * 12; g.position.set(u, heightAt(u, w) + 0.05, w); tile.add(g); }
  tile.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return tile;
}

export function createDrive(envTex) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 500);
  scene.environment = envTex; scene.environmentIntensity = 0.35;
  scene.fog = new THREE.FogExp2(0xe8a070, 0.0075);
  const sun = new THREE.Vector3(-0.3, 0.13, -1).normalize();
  const sky = makeSky({ top: 0x25356e, mid: 0xd45f7e, hor: 0xffb468, sunDir: sun.toArray(), sunCol: 0xffbd70, sunSize: 0.6, cloud: 0.75, cloudLit: 0xffa070, cloudDark: 0x6a4278 });
  scene.add(sky.mesh);
  const ocean = makeOceanGPU({ nx: 250, nz: 180, cell: 0.56, y: -14.2, amp: 0.2, deep: 0x16304e, shallow: 0x3c6a92, spec: 0xffb060, sunXZ: [sun.x, sun.z], glitterW: 60, glitter: 2.2 });
  scene.add(ocean.mesh);

  const tiles = [0, 1, 2].map(() => buildTile());
  tiles.forEach(t => scene.add(t));

  const car = makeCar(); scene.add(car);
  const woman = makeHuman(CAST.womanSit);
  const man = makeHuman(CAST.man);
  for (const h of [woman, man]) { h.sit(); h.root.rotation.y = Math.PI / 2; h.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); car.add(h.root); }
  // 방석(윗면 y≈0.66)에 앉고 등은 등받이에 닿는 자리. 예전엔 방석 위 허공, 등받이도 없는 자리에 떠 있었다
  woman.root.position.set(0.19, -0.07, 0.4);
  man.root.position.set(0.19, -0.07, -0.4);
  // 핸들
  const wheel = new Vox(); for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; wheel.set(Math.round(Math.cos(t) * 5), Math.round(Math.sin(t) * 5), 0, 0xd8d8e0, 1); } wheel.box(-1, -1, 0, 1, 1, 0, 0x222226);
  const wheelM = wheel.build({ scale: 0.06, jitter: 0.02 }); wheelM.position.set(0.67, 0.98, 0.4); wheelM.rotation.y = Math.PI / 2; wheelM.rotation.x = 0.0; wheelM.rotation.z = 0.0; car.add(wheelM);
  wheelM.rotation.set(0, Math.PI / 2, 0); wheelM.rotateX(-0.9);

  // 조명
  scene.add(new THREE.HemisphereLight(0xffc89a, 0x3a3a60, 0.8));
  const sunL = new THREE.DirectionalLight(0xffb070, 3.2);
  sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048);
  const sc = sunL.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 80;
  sunL.shadow.bias = -0.0006; sunL.shadow.normalBias = 0.04;
  scene.add(sunL, sunL.target);
  const fillL = new THREE.DirectionalLight(0xffe0c0, 0.9); fillL.position.set(0.3, 0.5, 1).multiplyScalar(30); scene.add(fillL, fillL.target);

  // 바람결 낙엽/꽃잎 파티클
  const N = 90, petals = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.02, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.4, 0.9), toneMapped: false }), N);
  petals.frustumCulled = false; scene.add(petals);
  const pst = Array.from({ length: N }, (_, i) => ({ x: (Math.random() - 0.3) * 30, y: Math.random() * 3, z: (Math.random() - 0.5) * 12, s: 0.5 + Math.random() }));
  const gulls = [];
  for (let i = 0; i < 4; i++) { const g = makeGull(); g.scale.setScalar(2.2); scene.add(g); gulls.push({ g, ph: Math.random() * 6, r: 18 + Math.random() * 14, y: -2 + Math.random() * 6 }); }

  const anchor = new THREE.Vector3();
  const speed = 11;
  const state = { x0: -60 };
  const dummy = new THREE.Object3D();
  const wheelHoldL = new THREE.Vector3(), wheelHoldR = new THREE.Vector3();

  function update(ctx) {
    const { t, dt, shot } = ctx;
    const tl = shot ? shot.local : 0;
    const x = (shot?.k ?? 0) * 70 + tl * speed;
    anchor.set(x, 0, 0);
    car.position.copy(anchor);
    const bob = Math.sin(t * 3.1) * 0.012 + Math.sin(t * 7.7) * 0.004;
    car.position.y = bob; car.rotation.z = Math.sin(t * 1.3) * 0.004;
    car.userData.wheels.forEach(w => { w.children[0].rotation.z -= speed * dt / 0.42; });
    // 타일 배치
    const base = Math.floor(x / PERIOD) * PERIOD;
    tiles.forEach((tt, i) => { tt.position.set(base + (i - 1) * PERIOD, 0, 0); });
    // 사람
    woman.wind = 1; man.wind = 1;
    const nod = Math.sin(t * 0.9);
    // 시선: 바다를 보던 그가 그녀를 오래 바라보고, 운전하던 그녀가 잠깐 눈을 맞춘 뒤 다시 길을 본다
    const gM = glance(tl, 1.6, 6.0, 1.1, 1.3), gW = glance(tl, 3.3, 4.5, 0.6, 0.8);
    woman.headPivot.rotation.set(0.0, Math.sin(t * 0.55) * 0.12 - 0.08 + gW * 0.7, -0.05 * gW);
    man.headPivot.rotation.set(0.02, (Math.sin(t * 0.55 + 1) * 0.2 + 0.35) * (1 - gM) - 0.8 * gM, 0.05 * gM);
    woman.hips.rotation.set(-0.08, 0, nod * 0.02); man.hips.rotation.set(-0.1, 0, 0);
    car.updateMatrixWorld(true);
    woman.aimArm('L', wheelM.localToWorld(V3(5 * 0.06, 0, 0)), V3(0.6, -1, 0.1));
    woman.aimArm('R', wheelM.localToWorld(V3(-5 * 0.06, 0, 0)), V3(-0.6, -1, 0.1));
    man.aimArm('L', car.localToWorld(V3(0.3, 0.98, -0.86)), V3(0.8, -1, 0.2));   // 문턱 위에 걸친 팔
    man.aimArm('R', car.localToWorld(V3(0.5, 0.9, -0.3)), V3(-0.6, -1, 0.3));     // 무릎 위
    // 바다/하늘/조명
    sky.follow(camera, t);
    ocean.update(t, camera.position.x + 20, camera.position.z - 30, camera.position);
    sunL.position.copy(anchor).addScaledVector(sun, 45); sunL.target.position.copy(anchor);
    // 꽃잎
    for (let i = 0; i < N; i++) {
      const p = pst[i];
      p.x -= (speed * 0.9 + 1) * dt * p.s; p.y += Math.sin(t + i) * 0.004; p.z += Math.sin(t * 0.7 + i * 2) * 0.01;
      if (p.x < -14) p.x += 34;
      dummy.position.set(anchor.x + p.x, 0.5 + Math.abs(p.y), p.z + 1); dummy.rotation.set(t * p.s + i, i, t); dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
    gulls.forEach((o, i) => {
      const a = t * 0.25 + o.ph;
      o.g.position.set(anchor.x + Math.cos(a) * o.r - 4, -4 + o.y + Math.sin(a * 2) * 1.2, Math.sin(a) * o.r * 0.6 - 24);
      o.g.rotation.y = -a + Math.PI; const f = Math.sin(t * 5 + i) * 0.5; o.g.userData.wl.rotation.z = f; o.g.userData.wr.rotation.z = -f;
    });
  }
  return { scene, camera, update, anchor, look: { mem: 1, bloom: 0.8 }, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } };
}
