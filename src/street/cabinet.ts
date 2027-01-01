import * as THREE from 'three';
import { Batch, groundBlob } from './kit';
import type { Cabinet } from './layout';
import type { Quad } from './district';

function attractScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, 320);
  sky.addColorStop(0, '#10283c');
  sky.addColorStop(1, '#174d57');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = '#2b6a72';
  for (let i = 0; i < 8; i++) ctx.fillRect(10 + i * 61, 295 - i * 26, 61, 27 + i * 26);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8db9d';
  ctx.font = 'bold 68px monospace';
  ctx.fillText('STEP', 256, 121);
  ctx.fillText('CHASE', 256, 189);
  ctx.font = 'bold 23px monospace';
  ctx.fillStyle = '#b4ede2';
  ctx.fillText('PRESS START', 256, 254);
  ctx.fillStyle = '#05172a36';
  for (let y = 0; y < 320; y += 4) ctx.fillRect(0, y, 512, 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 〈종로 구구주의보〉 기계의 그림 한 장(scripts/gugu-cabinet-art.mjs): 화면, 간판, 옆면 표지, 칠할 색
const ART = { w: 1024, h: 512 };
const art = new THREE.Texture();
art.colorSpace = THREE.SRGBColorSpace;
art.anisotropy = 8;
/** 그림을 받았거나 실패했을 때 풀린다. 거리는 기다리지 않는다 */
export const cabinetArt = new THREE.ImageLoader().loadAsync('/street/gugu-cabinet.webp').then((image) => {
  art.image = image;
  art.needsUpdate = true;
}).catch(() => {});
/** 그림 안의 한 점. 이 점의 색으로만 칠해 멀리서도 이웃 색이 섞이지 않는다 */
const swatch = (x: number, y: number) => [x / ART.w, 1 - y / ART.h] as const;
const PAINT = {
  body: swatch(560, 100), ink: swatch(768, 42),
  feather: swatch(534, 14), wing: swatch(578, 14), neck: swatch(622, 14), chest: swatch(666, 14), leg: swatch(710, 14),
};
function paint(geometry: THREE.BufferGeometry, [u, v]: readonly [number, number]) {
  const uv = new Float32Array(geometry.attributes.position.count * 2);
  for (let i = 0; i < uv.length; i += 2) {
    uv[i] = u;
    uv[i + 1] = v;
  }
  return geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
/** 판의 uv(0~1)를 그림 속 네모(px)로 옮긴다 */
function crop(geometry: THREE.BufferGeometry, x: number, y: number, w: number, h: number) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / ART.w, 1 - (y + (1 - uv.getY(i)) * h) / ART.h);
  return geometry;
}

// 모든 기계의 같은 부품을 한 번에 합쳐 재질별로 한 번씩만 그린다(StepChase 8회, 구구주의보의 도색과 화면 2회).
const cabinetMaterials = {
  enamel: new THREE.MeshStandardMaterial({ color: '#315e63', emissive: '#397179', emissiveIntensity: 0.25, roughness: 0.57, metalness: 0.3 }),
  trim: new THREE.MeshStandardMaterial({ color: '#181e26', emissive: '#26343f', emissiveIntensity: 0.25, roughness: 0.55, metalness: 0.3 }),
  metal: new THREE.MeshStandardMaterial({ color: '#888079', emissive: '#6e6056', emissiveIntensity: 0.23, roughness: 0.46, metalness: 0.68 }),
  decal: new THREE.MeshStandardMaterial({ color: '#c78b53', emissive: '#b86c35', emissiveIntensity: 0.24, roughness: 0.8 }),
  red: new THREE.MeshStandardMaterial({ color: '#b54344', emissive: '#9f3539', emissiveIntensity: 0.28, roughness: 0.36 }),
  amber: new THREE.MeshStandardMaterial({ color: '#d49b41', emissive: '#bb772b', emissiveIntensity: 0.28, roughness: 0.4 }),
  led: new THREE.MeshBasicMaterial({ color: '#e69d58' }),
  crt: new THREE.MeshBasicMaterial({ map: attractScreen() }),
  // 밝은 노랑이 낮 햇빛과 화면 번짐에 하얗게 날지 않게 그림보다 어둡게 칠한다
  guguPaint: new THREE.MeshStandardMaterial({ color: '#8c8c8c', map: art, emissive: '#ffffff', emissiveMap: art, emissiveIntensity: 0.07, roughness: 0.62 }),
  guguScreen: new THREE.MeshBasicMaterial({ color: '#a4a4a4', map: art }),
};
let cabinetShell = new Batch(cabinetMaterials);
export function finishCabinets(scene: THREE.Scene) {
  cabinetShell.build(scene);
  cabinetShell = new Batch(cabinetMaterials);
}

type Add = (geometry: THREE.BufferGeometry, material: keyof typeof cabinetMaterials, x: number, y: number, z: number) => void;
/** 머리 간판, 옆면의 비둘기 주의 표지, 간판 위에 내려앉은 비둘기 */
function guguTrim(add: Add, width: number) {
  add(new THREE.BoxGeometry(0.84, 0.33, 0.17), 'trim', 0, 2.005, 0.03);
  add(crop(new THREE.PlaneGeometry(0.79, 0.3), 0, 318, 512, 194), 'guguScreen', 0, 2.005, 0.118);
  for (const side of [-1, 1]) {
    // 표지의 세모만 오려 붙인다(그림 속 꼭짓점 768,26 · 1021,462 · 515,462)
    const sign = new THREE.BufferGeometry();
    const corners = [[768, 26], [515, 462], [1021, 462]];
    const at = corners.map(([x, y]) => [((x - 768) / 512) * 0.66, ((256 - y) / 512) * 0.66, 0]);
    sign.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3));
    sign.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    sign.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap(([x, y]) => [x / ART.w, 1 - y / ART.h]), 2));
    add(sign.rotateY((side * Math.PI) / 2), 'guguPaint', side * (width / 2 + 0.004), 0.56, -0.03);
  }
  // 비둘기: 왼쪽 앞을 본다. 몸은 x축을 앞으로 짓고 통째로 돌린다
  const bird = new THREE.Matrix4().makeRotationY(-2.5).setPosition(0.2, 2.17, 0.03);
  const part = (geometry: THREE.BufferGeometry, color: keyof typeof PAINT, x: number, y: number, z: number, tilt = 0) =>
    add(paint(geometry, PAINT[color]).rotateZ(tilt).translate(x, y, z).applyMatrix4(bird), 'guguPaint', 0, 0, 0);
  const blob = (x: number, y: number, z: number) => new THREE.SphereGeometry(1, 14, 10).scale(x, y, z);
  part(blob(0.135, 0.088, 0.085), 'feather', 0, 0.15, 0, 0.32);
  part(blob(0.075, 0.078, 0.074), 'chest', 0.075, 0.178, 0);
  part(new THREE.CylinderGeometry(0.036, 0.062, 0.1, 12), 'neck', 0.105, 0.245, 0, -0.12);
  part(blob(0.048, 0.044, 0.04), 'feather', 0.118, 0.308, 0);
  part(new THREE.ConeGeometry(0.014, 0.045, 8), 'ink', 0.178, 0.3, 0, -Math.PI / 2 - 0.15);
  part(new THREE.BoxGeometry(0.15, 0.018, 0.07), 'ink', -0.17, 0.098, 0, 0.3);
  for (const side of [-1, 1]) {
    part(blob(0.12, 0.056, 0.02), 'wing', -0.035, 0.152, side * 0.08, 0.34);
    part(blob(0.012, 0.012, 0.007), 'leg', 0.134, 0.316, side * 0.038);
    part(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 6), 'leg', 0.012, 0.045, side * 0.032);
    part(new THREE.BoxGeometry(0.06, 0.008, 0.03), 'leg', 0.024, 0.004, side * 0.032);
  }
}

/** 측판, 브라운관, 조작판과 동전 투입구를 거리 안에 직접 짓는다. */
export function buildCabinet(batch: Batch, scene: THREE.Scene, spec: Cabinet): Quad {
  const { x, z, yaw, width, height } = spec;
  const gugu = spec.game === 'jongno-gugu';
  const cabinet = new THREE.Group();
  cabinet.position.set(x, 0, z);
  cabinet.rotation.y = yaw;
  batch.put('aoBlob', groundBlob(x, z, 1.27, 1.17, yaw));
  cabinet.updateMatrix();
  const add: Add = (geometry, material, x, y, z) =>
    cabinetShell.put(material, geometry.translate(x, y, z), cabinet.matrix);
  const box = (w: number, h: number, d: number, material: keyof typeof cabinetMaterials, x: number, y: number, z: number, tilt = 0) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(tilt), material, x, y, z);

  const profile = new THREE.Shape();
  profile.moveTo(-0.40, 0.035);
  for (const [depth, y] of [
    [0.34, 0.035], [0.34, 0.93], [0.45, 1.00], [0.47, 1.12], [0.29, 1.29],
    [0.12, 1.70], [0.17, 1.78], [0.12, 1.84], [-0.34, 1.84], [-0.40, 1.77],
  ]) profile.lineTo(depth, y);
  profile.closePath();
  const body = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false });
  if (gugu) paint(body, PAINT.body);
  add(body.rotateY(-Math.PI / 2), gugu ? 'guguPaint' : 'enamel', width / 2, 0, 0);
  box(0.85, 0.09, 0.78, 'trim', 0, 0.06, -0.02);
  box(0.72, 0.105, 0.025, 'trim', 0, 1.75, 0.16);
  for (let i = -3; i <= 3; i++) box(0.04, 0.012, 0.014, 'metal', i * 0.063, 1.754, 0.177);
  box(0.72, 0.46, 0.023, 'trim', 0, 1.49, 0.228, -0.39);
  const screen = new THREE.PlaneGeometry(0.62, 0.385).rotateX(-0.39);
  if (gugu) add(crop(screen, 0, 0, 512, 318), 'guguScreen', 0, 1.496, 0.245);
  else add(screen, 'crt', 0, 1.496, 0.245);

  box(0.78, 0.052, 0.265, 'trim', 0, 1.159, 0.35, 0.22);
  add(new THREE.CylinderGeometry(0.043, 0.043, 0.02, 16), 'metal', -0.24, 1.18, 0.38);
  add(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 10), 'metal', -0.24, 1.233, 0.38);
  add(new THREE.SphereGeometry(0.045, 14, 10), 'red', -0.24, 1.29, 0.38);
  for (const [u, color] of [[0.06, 'red'], [0.17, 'amber'], [0.28, 'red']] as const)
    add(new THREE.CylinderGeometry(0.032, 0.036, 0.025, 16), color, u, 1.18, 0.41);

  box(0.19, 0.25, 0.025, 'trim', 0, 0.76, 0.351);
  box(0.09, 0.1, 0.015, 'metal', 0, 0.809, 0.37);
  box(0.042, 0.009, 0.01, 'trim', 0, 0.818, 0.38);
  box(0.045, 0.019, 0.01, 'led', 0, 0.787, 0.38);
  box(0.075, 0.032, 0.01, 'trim', 0, 0.694, 0.373);
  if (gugu) guguTrim(add, width);
  else for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) box(0.004, 0.045, 0.098, 'decal', side * (width / 2 + 0.003), 0.67 + i * 0.087, 0.20 - i * 0.099);
  }
  // 판 자체에 버튼을 겹칠 수 있도록 몸통 앞면 네 모서리를 넘긴다.
  cabinet.updateMatrixWorld(true);
  const point = (x: number, y: number) => cabinet.localToWorld(new THREE.Vector3(x, y, 0.32));
  return [point(-width / 2, 0.035), point(width / 2, 0.035), point(width / 2, height), point(-width / 2, height)];
}
