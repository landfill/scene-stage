// 별이 쏟아지는 밤, 절벽 끝의 등대
import * as THREE from 'three';
import { Vox, rng, lerpColor } from '../gfx/voxel.js';
import { makeHuman, CAST, S, HIP, glance } from '../gfx/human.js';
import { makeSky, makeOceanGPU, heightfield, makeRock, makeCypress, makeBush, makeLighthouse } from '../gfx/world.js';
import { makeBeam, softSprite } from '../gfx/fx.js';
import { END } from '../audio.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CELL = 0.25, OX = -50, OZ = -40;

export function createNight(envTex) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 700);
  scene.environment = envTex; scene.environmentIntensity = 0.12;
  scene.fog = new THREE.FogExp2(0x101c44, 0.004);
  const moonDir = new THREE.Vector3(-0.35, 0.42, -0.84).normalize();
  const sky = makeSky({ top: 0x03051a, mid: 0x0b1840, hor: 0x2a3e74, sunDir: moonDir.toArray(), sunCol: 0x6a80c0, sunSize: 0.15, stars: 1.5, moon: 1.0, cloud: 0.25, cloudLit: 0x6a7ab0, cloudDark: 0x10183a });
  scene.add(sky.mesh);
  const ocean = makeOceanGPU({ nx: 280, nz: 230, cell: 0.62, y: 0, amp: 0.16, deep: 0x0a1a40, shallow: 0x24508a, spec: 0xd0e0ff, sunXZ: [moonDir.x, moonDir.z], glitterW: 36, glitter: 3.4, roughness: 0.9 }); // 거친 수면: 달빛 정반사가 한 덩어리로 하얗게 뜨지 않고 잔물결로 흩어진다
  scene.add(ocean.mesh);

  // 지형: z>0 은 풀밭, z=0 이 절벽 끝, 등대 갑(岬)이 오른쪽에
  const R = rng(41);
  const base = 8;
  const hFn = (xv, zv) => {
    const x = xv * CELL + OX, z = zv * CELL + OZ;
    let h = z > 0 ? base + Math.max(0, Math.sin(x * 0.2) * Math.sin(z * 0.17)) * 0.4 : base - (-z) * 3.2 + Math.sin(x * 1.1 + z) * 0.4;
    // 곶
    const cdx = (x - 18) / 7, cdz = (z + 6) / 9;
    const cd = cdx * cdx + cdz * cdz;
    if (cd < 1) h = Math.max(h, base + 3.5 - cd * 3 + (z < -2 ? 0 : 1));
    else if (cd < 1.8) h = Math.max(h, base + 3.5 - (cd - 1) * 14);
    if (x > 8 && z > -6 && z < 4) h = Math.max(h, base + 0.3);
    return Math.max(-6, h);
  };
  // 두 사람이 서는 자리는 10cm 복셀로 따로 깐다 (25cm 지형은 그 아래로 살짝 내린다)
  const FC = 0.1, FX0 = -8, FZ0 = -1.2, FNX = 160, FNZ = 112;
  const inFine = (x, z) => x > FX0 + 0.3 && x < FX0 + FNX * FC - 0.3 && z > FZ0 + 0.3 && z < FZ0 + FNZ * FC - 0.3;
  const hCoarse = (xv, zv) => { const x = xv * CELL + OX, z = zv * CELL + OZ; return (hFn(xv, zv) - (inFine(x, z) ? 0.3 : 0)) / CELL; };
  const colorFn = (xv, y, zv, depth) => {
    const x = xv * CELL + OX, z = zv * CELL + OZ, yy = y * CELL;
    if (depth === 0 && yy > base - 0.4) return z > 0 && (Math.abs(x - 18) > 9 || z > 4) ? lerpColor(0x1c3a2a, 0x2c5238, ((xv * 3 + zv) % 7) / 7) : 0x4a4a56;
    const b = Math.floor((yy + 20) * 1.6) % 3;
    return [0x2c3040, 0x383c4e, 0x242838][b];
  };
  const terrain = heightfield({ nx: 400, nz: 256, hFn: hCoarse, colorFn, minY: -16 }).build({ scale: CELL, pivot: [-OX / CELL, 0, -OZ / CELL], jitter: 0.06 });
  terrain.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  terrain.position.y = -CELL; scene.add(terrain);
  {
    const fh = (xv, zv) => hFn((xv * FC + FX0 - OX) / CELL, (zv * FC + FZ0 - OZ) / CELL) / FC;
    const fcol = (xv, y, zv, depth) => {
      const z = zv * FC + FZ0;
      if (depth === 0 && z > 0) { const n = Math.sin(xv * 12.9898 + zv * 78.233) * 43758.5453; return lerpColor(0x1c3a2a, 0x2c5238, (n - Math.floor(n)) * 0.8 + 0.2 * (((xv >> 2) * 3 + (zv >> 2)) % 7) / 7); }
      return depth === 0 ? 0x4a4a56 : [0x2c3040, 0x383c4e, 0x242838][Math.floor((y * FC + 20) * 1.6) % 3];
    };
    const fine = heightfield({ nx: FNX, nz: FNZ, hFn: fh, colorFn: fcol, minY: 0 }).build({ scale: FC, pivot: [-FX0 / FC, 0, -FZ0 / FC], jitter: 0.05 });
    fine.traverse(o => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
    fine.position.y = -FC + 0.012; scene.add(fine); // 경계에서 거친 지형과 겹쳐 깜빡이지 않게 살짝 위로
  }

  const lh = makeLighthouse(0.24); lh.position.set(18, base + 3.2, -6); scene.add(lh);
  const lampWorld = V3(18, base + 3.2 + lh.userData.lampY, -6);
  const pivot = new THREE.Group(); pivot.position.copy(lampWorld); scene.add(pivot);
  const b1 = makeBeam(160, 9, 0xfff2c8, 0.55), b2 = makeBeam(160, 9, 0xfff2c8, 0.55); b2.rotation.y = Math.PI; pivot.add(b1, b2);
  const lampLight = new THREE.PointLight(0xffe8a8, 30, 40, 1.4); lampLight.position.copy(lampWorld); scene.add(lampLight);
  const glowSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite(), color: 0xffe0a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
  glowSp.scale.set(5, 5, 1); glowSp.position.copy(lampWorld); scene.add(glowSp);

  // 나무 / 덤불 / 바위
  const cy = makeCypress(30, 6).build({ scale: 0.24, jitter: 0.05 });
  for (const [x, z] of [[-9, 6], [-14, 3], [10, 8], [-4, 10]]) { const g = cy.clone(); g.position.set(x, base, z); g.scale.setScalar(0.9 + R() * 0.5); scene.add(g); }
  const bs = makeBush(4, 4, [0x1c3a2a, 0x244a34, 0x2e5a3c]).build({ scale: 0.18, jitter: 0.06 });
  for (let i = 0; i < 18; i++) { const g = bs.clone(); g.position.set(-22 + R() * 40, base, 2 + R() * 14); g.scale.setScalar(0.8 + R() * 0.8); if (Math.abs(g.position.x) < 7 && g.position.z < 12) continue; scene.add(g); } // 카메라 바로 앞의 덤불은 큰 블록으로 보여서 뺀다
  const rk = makeRock(9, 3, 0x3a3c4a, 0x555868).build({ scale: 0.4, jitter: 0.05 });
  for (const [x, z, s] of [[-26, -26, 1.1], [-8, -40, 1.6], [34, -30, 1.2], [-48, -56, 1.8]]) { const g = rk.clone(); g.position.set(x, -1, z); g.scale.setScalar(s); scene.add(g); }

  // 사람
  const woman = makeHuman(CAST.woman);
  woman.root.position.set(-0.3, base, 1.3); woman.root.rotation.y = Math.PI;
  const man = makeHuman(CAST.man);
  man.root.rotation.y = Math.PI;
  [woman, man].forEach(h => { h.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(h.root); });

  // 반딧불
  const NFF = 90, ffp = new Float32Array(NFF * 3), ffs = Array.from({ length: NFF }, () => ({ x: -16 + Math.random() * 30, y: base + 0.2 + Math.random() * 2.4, z: 0.5 + Math.random() * 10, p: Math.random() * 6 }));
  const ffc = new Float32Array(NFF * 3);
  const ffg = new THREE.BufferGeometry(); ffg.setAttribute('position', new THREE.BufferAttribute(ffp, 3)); ffg.setAttribute('color', new THREE.BufferAttribute(ffc, 3));
  const ff = new THREE.Points(ffg, new THREE.PointsMaterial({ size: 0.14, map: softSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xd8ff90, opacity: 0.9, vertexColors: true })); ff.frustumCulled = false; scene.add(ff);
  // 유성: 머리는 밝고 꼬리는 가늘게 사라지는 띠. 진행 방향으로 길게 눕혀서 날린다
  const starTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'), im = g.createImageData(256, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 256; x++) {
      const u = x / 255, v = Math.abs(y - 15.5) / 15.5, w = 0.12 + 0.88 * u;            // u=1 이 머리, 꼬리로 갈수록 가늘다
      const a = Math.pow(u, 2.2) * Math.max(0, 1 - v / w) ** 2 * (u > 0.97 ? (1 - u) / 0.03 : 1);
      const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a * 1.4));
    }
    g.putImageData(im, 0, 0); return new THREE.CanvasTexture(c);
  })();
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: starTex, color: new THREE.Color(2.6, 2.8, 3.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }));
  star.frustumCulled = false; scene.add(star);
  const _s0 = new THREE.Vector3(), _s1 = new THREE.Vector3(), _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3(), _sm = new THREE.Matrix4();

  // 조명
  scene.add(new THREE.HemisphereLight(0x5a78c8, 0x202c44, 1.25));
  const moonL = new THREE.DirectionalLight(0xa8c0ff, 3.0); moonL.position.copy(moonDir).multiplyScalar(60).add(V3(0, base, 0)); moonL.target.position.set(0, base, 0);
  moonL.castShadow = true; moonL.shadow.mapSize.set(2048, 2048); const sc = moonL.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 14; sc.bottom = -14; sc.near = 5; sc.far = 130; moonL.shadow.bias = -0.0006; moonL.shadow.normalBias = 0.04;
  scene.add(moonL, moonL.target);
  const rimL = new THREE.SpotLight(0xffd8a0, 60, 30, 0.8, 0.9, 1.3); rimL.position.set(4, base + 4, 6); rimL.target.position.set(-0.3, base + 1.4, 1.3); scene.add(rimL, rimL.target);

  const anchor = V3(-0.3, base + 1.4, 1.3);
  const STARS = [171.9, 258.4]; // 유성이 지나가는 곡 시각 (첫 번째는 그가 곁에 선 뒤 둘이 함께, 마지막은 혼자 남은 그녀 위로 끝 음이 이어지는 동안)
  const dummy = new THREE.Object3D(), _sd = new THREE.Vector3();
  function update(ctx) {
    const { t, dt, shot } = ctx;
    const tl = shot ? shot.local : t, alone = !!(shot && shot.alone);
    man.root.visible = !alone;
    sky.follow(camera, t);
    ocean.update(t, camera.position.x, camera.position.z - 30, camera.position);
    // 엔딩: 마지막 음이 사라지며 등대와 반딧불이 잦아든다
    const du = Math.min(1, Math.max(0, (t - (END - 9)) / 6)), dim = 1 - 0.85 * du * du * (3 - 2 * du);
    pivot.rotation.y = t * 0.5; lampLight.intensity = (26 + Math.sin(t * 2) * 3) * dim;
    b1.material.uniforms.intensity.value = b2.material.uniforms.intensity.value = 0.55 * dim; glowSp.material.opacity = 0.9 * dim;
    // 여자: 바다를 바라보며 서 있음, 바람에 흔들림
    const br = Math.sin(t * 1.1);
    woman.hips.rotation.set(0.0 + br * 0.01, Math.sin(t * 0.3) * 0.03, Math.sin(t * 0.5) * 0.03);
    const rest = alone ? 0 : glance(tl, 5.9, 999, 2.2), up = alone ? glance(tl, 9.2, 12.4, 1.2, 2.0) : 0; // 함께: 그가 곁에 선 뒤 어깨에 기댄다 / 혼자: 유성을 올려다본다
    woman.headPivot.rotation.set(-0.12 + br * 0.015 + 0.06 * rest - 0.22 * up, Math.sin(t * 0.25) * 0.12 * (1 - rest) - 0.12 * rest, 0.26 * rest);
    woman.wind = 0.1 + 0.06 * Math.sin(t * 0.6); // 서 있는 장면이라 아주 약한 바람만
    woman.root.updateMatrixWorld(true);
    const eR = woman.hips.localToWorld(V3(8 * S, 8 * S, 3 * S)), eL = woman.hips.localToWorld(V3(-8 * S, 8 * S, 3 * S));
    woman.aimArm('L', woman.hips.localToWorld(V3(-6 * S, 10 * S, 5 * S)), V3(0.3, -1, 0.5));
    woman.aimArm('R', woman.hips.localToWorld(V3(6 * S, 9 * S, 5 * S)), V3(-0.3, -1, 0.5));
    // 남자: 뒤에서 걸어와 곁에 선다 (샷 로컬 시간 기준)
    const u = Math.min(1, Math.max(0, (tl - 0.4) / 5.2));
    const e = u * u * (3 - 2 * u);
    man.root.position.set(THREE.MathUtils.lerp(-9, 0.47, e), base - (u > 0 && u < 1 ? HIP * (1 - Math.cos(0.5 * Math.abs(Math.sin(tl * 3.4)))) : 0), THREE.MathUtils.lerp(9, 1.15, e));
    man.root.rotation.y = Math.PI + THREE.MathUtils.lerp(-0.7, 0.0, e) + (u < 1 ? 0 : 0);
    const walking = u > 0 && u < 1;
    const ph = tl * 3.4;
    const s = walking ? Math.sin(ph) : 0;
    man.legs.R.thigh.rotation.x = s * 0.5; man.legs.L.thigh.rotation.x = -s * 0.5;
    man.legs.R.shin.rotation.x = Math.max(0, -s) * 0.7; man.legs.L.shin.rotation.x = Math.max(0, s) * 0.7;
    man.hips.rotation.set(0.0, 0, 0); man.hips.position.y = HIP;
    man.headPivot.rotation.set(-0.08, (1 - e) * 0.5 - 0.3 * e, 0);
    man.root.updateMatrixWorld(true);
    if (walking) {
      man.aimArm('L', man.root.localToWorld(V3(0.32, 0.84, s * 0.3)), V3(0.4, -1, 0)); man.aimArm('R', man.root.localToWorld(V3(-0.32, 0.84, -s * 0.3)), V3(-0.4, -1, 0));
    } else {
      // 그녀는 그의 왼쪽에 서 있다: 가까운 왼팔로 등 뒤를 둘러 먼 쪽 어깨뼈에 손을 얹는다
      man.aimArm('L', woman.hips.localToWorld(V3(2 * S, 11.5 * S, -3 * S)), V3(0.4, -1, -0.3));
      man.aimArm('R', man.root.localToWorld(V3(-0.33, 0.84, 0.02)), V3(0, -0.3, -1));
    }
    anchor.set(-0.15, base + 1.4, 1.3);
    // 반딧불
    for (let i = 0; i < NFF; i++) { const f = ffs[i]; ffp[i * 3] = f.x + Math.sin(t * 0.4 + f.p) * 0.9; ffp[i * 3 + 1] = f.y + Math.sin(t * 0.7 + f.p * 2) * 0.4; ffp[i * 3 + 2] = f.z + Math.cos(t * 0.35 + f.p) * 0.9; }
    // 한 마리씩 제 박자로 켜졌다 꺼진다
    for (let i = 0; i < NFF; i++) { const f = ffs[i], b = Math.pow(Math.max(0, Math.sin(t * (0.5 + (f.p % 1) * 0.6) + f.p * 7)), 3) * dim; ffc[i * 3] = ffc[i * 3 + 1] = ffc[i * 3 + 2] = b; }
    ffg.attributes.position.needsUpdate = true; ffg.attributes.color.needsUpdate = true;
    // 유성
    let k = -1; for (const ts of STARS) { const kk = (t - ts) / 0.85; if (kk >= 0 && kk <= 1) k = kk; }
    star.material.opacity = 0;
    if (k >= 0) {
      // 화면 오른쪽 위에서 왼쪽 아래로, 카메라가 보는 높이에 맞춘 하늘을 비스듬히 가른다
      const pitch = Math.asin(camera.getWorldDirection(_sd).y), D = 120, rad = Math.PI / 180;
      _s0.set(camera.position.x + 30, camera.position.y + D * Math.tan(pitch + 12 * rad), camera.position.z - D);
      _s1.set(camera.position.x - 6, camera.position.y + D * Math.tan(pitch + 2.5 * rad), camera.position.z - D);
      const kk = 1 - (1 - k) * (1 - k);                         // 빠르게 나타나 끝에서 느려지며 꺼진다
      star.position.lerpVectors(_s0, _s1, kk);
      _sx.subVectors(_s1, _s0).normalize(); _sz.subVectors(camera.position, star.position).normalize(); _sy.crossVectors(_sz, _sx).normalize(); _sz.crossVectors(_sx, _sy);
      star.quaternion.setFromRotationMatrix(_sm.makeBasis(_sx, _sy, _sz));
      const len = 3 + 9 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2);   // 꼬리가 자라났다가
      star.scale.set(len, 0.55, 1); star.translateX(-len / 2);            // 머리(+x 끝)가 궤도 위에 오도록
      star.material.opacity = Math.min(1, k * 8) * Math.pow(1 - k, 0.7);
    }
  }
  return { scene, camera, update, anchor, look: { mem: 1, bloom: 0.8 }, setAspect(a) { camera.aspect = a; camera.updateProjectionMatrix(); } };
}
