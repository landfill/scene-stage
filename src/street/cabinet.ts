import * as THREE from 'three';
import { Batch, groundBlob } from './kit';
import { CABINET, CABINETS } from './layout';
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

// 모든 기계의 같은 부품을 한 번에 합쳐 재질별 8회 그리기로 유지한다.
const cabinetMaterials = {
  enamel: new THREE.MeshStandardMaterial({ color: '#315e63', emissive: '#397179', emissiveIntensity: 0.25, roughness: 0.57, metalness: 0.3 }),
  trim: new THREE.MeshStandardMaterial({ color: '#181e26', emissive: '#26343f', emissiveIntensity: 0.25, roughness: 0.55, metalness: 0.3 }),
  metal: new THREE.MeshStandardMaterial({ color: '#888079', emissive: '#6e6056', emissiveIntensity: 0.23, roughness: 0.46, metalness: 0.68 }),
  decal: new THREE.MeshStandardMaterial({ color: '#c78b53', emissive: '#b86c35', emissiveIntensity: 0.24, roughness: 0.8 }),
  red: new THREE.MeshStandardMaterial({ color: '#b54344', emissive: '#9f3539', emissiveIntensity: 0.28, roughness: 0.36 }),
  amber: new THREE.MeshStandardMaterial({ color: '#d49b41', emissive: '#bb772b', emissiveIntensity: 0.28, roughness: 0.4 }),
  led: new THREE.MeshBasicMaterial({ color: '#e69d58' }),
  crt: new THREE.MeshBasicMaterial({ map: attractScreen() }),
};
let cabinetShell = new Batch(cabinetMaterials);
export function finishCabinets(scene: THREE.Scene) {
  cabinetShell.build(scene);
  cabinetShell = new Batch(cabinetMaterials);
}

/** 측판, 브라운관, 조작판과 동전 투입구를 거리 안에 직접 짓는다. */
export function buildCabinet(batch: Batch, scene: THREE.Scene, spec: (typeof CABINETS)[number] = CABINET): { face: Quad; screen: THREE.Vector3 } {
  const { x, z, yaw, width, height } = spec;
  const cabinet = new THREE.Group();
  cabinet.position.set(x, 0, z);
  cabinet.rotation.y = yaw;
  batch.put('aoBlob', groundBlob(x, z, 1.27, 1.17, yaw));
  cabinet.updateMatrix();
  const add = (geometry: THREE.BufferGeometry, material: keyof typeof cabinetMaterials, x: number, y: number, z: number) =>
    cabinetShell.put(material, geometry.translate(x, y, z), cabinet.matrix);
  const box = (w: number, h: number, d: number, material: keyof typeof cabinetMaterials, x: number, y: number, z: number, tilt = 0) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(tilt), material, x, y, z);

  const profile = new THREE.Shape();
  profile.moveTo(-0.40, 0.035);
  for (const [depth, y] of [
    [0.34, 0.035], [0.34, 0.93], [0.45, 1.00], [0.47, 1.12], [0.29, 1.29],
    [0.12, 1.70], [0.17, 1.78], [0.12, height], [-0.34, height], [-0.40, 1.77],
  ]) profile.lineTo(depth, y);
  profile.closePath();
  const body = new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false });
  add(body.rotateY(-Math.PI / 2), 'enamel', width / 2, 0, 0);
  box(0.85, 0.09, 0.78, 'trim', 0, 0.06, -0.02);
  box(0.72, 0.105, 0.025, 'trim', 0, 1.75, 0.16);
  for (let i = -3; i <= 3; i++) box(0.04, 0.012, 0.014, 'metal', i * 0.063, 1.754, 0.177);
  box(0.72, 0.46, 0.023, 'trim', 0, 1.49, 0.228, -0.39);
  const screen = new THREE.Vector3(0, 1.496, 0.245);
  add(new THREE.PlaneGeometry(0.62, 0.385).rotateX(-0.39), 'crt', screen.x, screen.y, screen.z);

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
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) box(0.004, 0.045, 0.098, 'decal', side * (width / 2 + 0.003), 0.67 + i * 0.087, 0.20 - i * 0.099);
  }
  // 판 자체에 버튼을 겹칠 수 있도록 몸통 앞면 네 모서리를 넘긴다.
  cabinet.updateMatrixWorld(true);
  const point = (x: number, y: number) => cabinet.localToWorld(new THREE.Vector3(x, y, 0.32));
  return {
    face: [point(-width / 2, 0.035), point(width / 2, 0.035), point(width / 2, height), point(-width / 2, height)],
    screen: cabinet.localToWorld(screen),
  };
}
