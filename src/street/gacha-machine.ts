import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Quad } from './district';
import { at, Batch, box, groundBlob } from './kit';
import { GACHA, rng } from './layout';
import { caps, charmUrl } from './keycaps';
import { ballRadius, type DispenseFrame } from './dots-motion';
import { coinPixels, paintCoin } from './dots-coin';
import { imageTex } from './textures';

// 들머리 전시용 키캡. 캡슐 한 알마다 메시를 따로 그리지 않고 각 부품을 인스턴싱한다.
export function buildGacha(b: Batch, scene: THREE.Scene, mats: Record<string, THREE.Material>) {
  const { x, z, yaw } = GACHA;
  const origin = at(x, 0, z, yaw);
  const p = (u: number, y: number, d = 0) => origin.clone().multiply(at(u, y, d));
  const enamel = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.26, metalness: 0.12, emissive: color, emissiveIntensity: 0.22 });
  mats.enamel = enamel('#d8dfdf');
  mats.chrome = new THREE.MeshStandardMaterial({ color: '#c4cece', metalness: 0.82, roughness: 0.27, envMapIntensity: 2 });
  mats.gachaGlass = new THREE.MeshStandardMaterial({ color: '#e4fcff', roughness: 0.06, opacity: 0.105, transparent: true, depthWrite: false });
  const rim = (y: number, radius: number, height: number, key = 'enamel') =>
    b.put(key, new THREE.CylinderGeometry(radius, radius, height, 48), p(0, y));
  b.put('aoBlob', groundBlob(x, z, 2.3));
  rim(0.075, 0.665, 0.15, 'rubber');
  rim(0.6, 0.685, 1.04);
  rim(0.17, 0.693, 0.04, 'chrome');
  rim(1.1, 0.71, 0.1, 'chrome');
  rim(1.18, 0.7, 0.08);
  b.put('gachaGlass', new THREE.CylinderGeometry(0.67, 0.67, 1.17, 48, 1, true), p(0, 1.8));
  for (const dx of [-0.67, 0.67]) b.put('chrome', box(0.04, 1.18, 0.08), p(dx, 1.8));
  rim(2.4, 0.695, 0.07, 'chrome');
  rim(2.56, 0.71, 0.28);
  rim(2.715, 0.69, 0.03, 'rubber');

  const print = (key: string, w: number, h: number, y: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const map = imageTex(draw, 768, 192);
    mats[key] = new THREE.MeshBasicMaterial({ map });
    b.put(key, new THREE.PlaneGeometry(w, h), p(0, y, 0.724));
    b.put('rubber', new RoundedBoxGeometry(w + 0.045, h + 0.048, 0.21, 2, 0.02), p(0, y, 0.615));
    return map;
  };
  print('dotsWordmark', 1, 0.25, 2.56, g => {
    g.fillStyle = '#10191a';
    g.fillRect(0, 0, 768, 192);
    g.fillStyle = '#fffdf4';
    g.font = 'bold 162px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('Dots', 384, 150);
    for (const [i, cap] of caps.entries()) {
      g.beginPath();
      g.arc([72, 140, 628, 696][i], 100, 24, 0, Math.PI * 2);
      g.fillStyle = cap.color;
      g.fill();
    }
  });
  const samples = print('dotsSamples', 1.1, 0.275, 1.17, g => {
    g.fillStyle = '#10191a';
    g.fillRect(0, 0, 768, 192);
    caps.forEach((cap, i) => {
      g.fillStyle = cap.color;
      g.beginPath();
      g.roundRect(i * 186 + 25, 12, 160, 168, 20);
      g.fill();
    });
  });
  // Use the same four small textures for the display and the moving capsule.
  // Decode off the critical path. The colour swatches remain if offline.
  // Match the album's same-origin <img> requests so the browser can reuse them.
  const designs = caps.map((cap, i) => {
    const image = new Image();
    const map = new THREE.Texture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    image.onload = () => {
      map.needsUpdate = true;
      const g = (samples.image as HTMLCanvasElement).getContext('2d')!;
      g.fillStyle = '#e6ebee';
      g.beginPath();
      g.roundRect(i * 186 + 25, 12, 160, 168, 20);
      g.fill();
      g.drawImage(image, i * 186 + 21, 12, 168, 168);
      samples.needsUpdate = true;
    };
    image.src = charmUrl(cap);
    return map;
  });
  // 크랭크와 아래쪽 캡슐 반환구
  const disk = (key: string, r: number, depth: number, d: number) =>
    b.put(key, new THREE.CylinderGeometry(r, r, depth, 36).rotateX(Math.PI / 2), p(0, 0.795, d));
  disk('rubber', 0.216, 0.06, 0.68);
  disk('chrome', 0.202, 0.074, 0.71);
  mats.dotsDial = enamel('#949fa9');
  disk('dotsDial', 0.177, 0.07, 0.735);
  // 동전의 마지막 이동 축과 슬롯의 법선을 일치시킨다.
  const slotYaw = .59;
  const slot = at(.388, .795, .581, slotYaw);
  const plate = origin.clone().multiply(slot);
  b.put('chrome', new RoundedBoxGeometry(.15, .222, .05, 2, .012), plate);
  // 밤에도 홈이 검게 뭉개지지 않도록 테두리 안쪽은 밝은 무광으로 마감한다.
  b.put('enamel', box(.116, .195, .01), plate.clone().multiply(at(0, 0, .025)));
  b.put('rubber', box(.032, .17, .006), plate.clone().multiply(at(0, 0, .032)));
  for (const dx of [-.041, .041]) b.put('chrome', new THREE.SphereGeometry(.009, 8, 6), plate.clone().multiply(at(dx, 0, .03)));

  const machine = new THREE.Group();
  machine.position.set(x, 0, z);
  machine.rotation.y = yaw;
  scene.add(machine);
  const guide = new THREE.Group();
  guide.applyMatrix4(slot);
  machine.add(guide);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, .017, 48).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#e5e2da', metalness: .72, roughness: .32, emissive: '#676460' }));
  const stamp = new THREE.Mesh(new THREE.CircleGeometry(.074, 48),
    new THREE.MeshBasicMaterial({ map: imageTex(paintCoin, coinPixels, coinPixels) }));
  stamp.position.z = .009;
  coin.add(stamp);
  coin.visible = false;
  guide.add(coin);

  const crank = new THREE.Group();
  crank.position.set(0, .795, .778);
  machine.add(crank);
  const grip = new THREE.Mesh(new RoundedBoxGeometry(.353, .114, .064, 2, .024), mats.chrome);
  const handle = new THREE.Mesh(new RoundedBoxGeometry(.335, .098, .094, 3, .026),
    new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fffbf6', emissiveIntensity: .62, roughness: .18 }));
  handle.position.z = .05;
  crank.add(grip, handle);
  const mark = new THREE.Mesh(new THREE.SphereGeometry(.015, 12, 8), mats.rubber);
  mark.position.set(.126, 0, .096);
  crank.add(mark);
  crank.rotation.z = .32;
  b.put('chrome', new RoundedBoxGeometry(.57, .33, .09, 3, .043), p(0, .414, .674));
  b.put('rubber', new RoundedBoxGeometry(.505, .276, .06, 2, .03), p(0, .414, .738));
  b.put('chrome', box(.49, .035, .123), p(0, .282, .79));

  const ball = new THREE.Group();
  const shadow = new THREE.Mesh(groundBlob(0, 0, .43), mats.aoBlob);
  machine.add(ball, shadow);
  ball.visible = shadow.visible = false;
  const shell = new THREE.Mesh(new THREE.SphereGeometry(ballRadius, 32, 24),
    new THREE.MeshStandardMaterial({ color: '#d6f3ff', roughness: .07, transparent: true, opacity: .28, depthWrite: false }));
  const seam = new THREE.Mesh(new THREE.TorusGeometry(ballRadius, .005, 8, 40),
    new THREE.MeshBasicMaterial({ color: '#d0e7ee' }));
  seam.rotation.x = Math.PI / 2;
  // The seam spins around the insert. Keep the figure facing the player
  // so its silhouette remains visible even when the capsule turns edge-on.
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.2, .2),
    new THREE.MeshBasicMaterial({ map: designs[0], transparent: true, depthWrite: false }));
  face.renderOrder = 1;
  shell.renderOrder = 2;
  const contents = new THREE.Group();
  contents.add(seam);
  ball.add(shell, contents, face);
  const glint = new THREE.Mesh(new THREE.SphereGeometry(.01, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  glint.position.set(-.05, .073, .067);
  glint.scale.set(2.35, .86, .65);
  glint.rotation.z = .49;
  glint.renderOrder = 3;
  const fleck = glint.clone();
  fleck.position.set(-.077, .052, .063);
  fleck.scale.setScalar(.65);
  ball.add(glint, fleck);
  function move(frame: DispenseFrame, index: number) {
    const token = frame.coin;
    coin.visible = !!token;
    if (token) {
      const { approach, lift, twist, tilt, insert, size } = token;
      const left = 1 - approach;
      coin.scale.setScalar(size);
      // 앞면을 가까이서 보여 준 뒤 슬롯에 맞춰 옆으로 세운다.
      coin.position.set(-1.08 * left, lift, .235 + .82 * left - .29 * insert);
      coin.rotation.set(-.23 * left, -slotYaw - (Math.PI / 2 - slotYaw) * tilt, -twist, 'YXZ');
    }
    crank.rotation.z = .32 - frame.angle;
    ball.visible = shadow.visible = frame.visible;
    if (!frame.visible) return;
    face.material.map = designs[index];
    face.visible = designs[index].image.naturalWidth > 0;
    face.rotation.set(-.22 - frame.depth * .24, 0, .21 * Math.sin(frame.depth / ballRadius));
    ball.position.set(0, frame.y, frame.depth);
    contents.rotation.set((frame.depth - 1.35) / ballRadius - .36, 0, -.2);
    shadow.position.z = frame.depth;
    shadow.scale.setScalar(1 + (frame.y - ballRadius) * 2);
  }

  const rnd = rng(185);
  const poses: THREE.Matrix4[] = [];
  for (let row = 0; row < 6; row++) {
    for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
      const dx = 0.198 * (j + (k % 2) * 0.5), dz = 0.172 * k + (row % 2) * 0.055;
      if (Math.hypot(dx, dz) > 0.56 || (row === 5 && rnd() < 0.5)) continue;
      const m = p(dx, 1.32 + row * 0.179 + rnd() * 0.012, dz);
      poses.push(m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rnd() * 1.16 - 0.35, rnd() * 6, rnd() * 2.5 - 1.25))));
    }
  }
  function shells(geometry: THREE.BufferGeometry, material: THREE.Material, colored: boolean) {
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length);
    poses.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      if (colored) mesh.setColorAt(i, new THREE.Color(caps[i % caps.length].color));
    });
    mesh.name = 'capsules';
    scene.add(mesh);
  }
  const sleeve = new THREE.MeshStandardMaterial({ color: '#e8ebeb', roughness: 0.55, emissive: '#77787a' });
  const clear = new THREE.MeshStandardMaterial({ color: '#e5f6ff', opacity: 0.13, transparent: true, depthWrite: false, roughness: 0.13 });
  shells(new THREE.SphereGeometry(0.098, 14, 10), clear, false);
  // 투명 캡슐 속 흰 종이 상자의 가운데 창으로 색이 보인다.
  const carton = box(0.083, 0.04, 0.076);
  shells(carton.clone().translate(0, 0.044, 0), sleeve, false);
  shells(carton.translate(0, -0.044, 0), sleeve, false);
  shells(box(0.042, 0.049, 0.043), new THREE.MeshBasicMaterial(), true);
  shells(new THREE.TorusGeometry(0.097, 0.004, 4, 14).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#b4c5c9' }), false);
  const bounds = [[-0.67, 0.08], [0.67, 0.08], [0.67, 2.72], [-0.67, 2.72]]
    .map(([u, y]) => new THREE.Vector3(u, y, 0.56).applyMatrix4(origin)) as Quad;
  return { bounds, move, ball };
}
