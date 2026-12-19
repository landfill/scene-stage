import * as THREE from 'three';
import { at, Batch, box, glowQuad, groundBlob } from './kit';
import { CLOCK_TOWER, SIGN, SIGNS, signNormal } from './layout';
import type { StreetTime } from './local-time';
import { imageTex } from './textures';

const turn = Math.PI * 2;
function dial(g: CanvasRenderingContext2D, w: number) {
  const r = w / 2;
  g.translate(r, r);
  g.fillStyle = '#fff0bd';
  g.fillRect(-r, -r, w, w);
  g.strokeStyle = '#8b663b';
  for (const k of [0.98, 0.95, 0.56]) {
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, k * r, 0, turn);
    g.stroke();
  }
  g.fillStyle = '#101f26';
  g.font = 'bold 78px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 60; i++) {
    const a = i * turn / 60;
    if (i % 5 === 0) g.fillText(String(i / 5 || 12), Math.sin(a) * r * 0.738, -Math.cos(a) * r * 0.738 + 3);
    g.save();
    g.rotate(a);
    if (i % 5 === 0) g.fillRect(-6, -r * 0.94, 12, 27);
    else g.fillRect(-2, -r * 0.94, 4, 14);
    g.restore();
  }
  g.font = 'bold 21px Georgia, serif';
  g.fillStyle = '#865e36';
  g.fillText('ART STREET', 0, 81);
}

export function buildClocks(batch: Batch, scene: THREE.Scene, mats: Record<string, THREE.Material>) {
  const { x, z } = CLOCK_TOWER;
  const h = 6.15;
  // 네 면 모두 하나의 시계판 텍스처와 두 바늘의 기하를 공유한다.
  const face = new THREE.MeshBasicMaterial({ map: imageTex(dial, 768, 768) });
  mats.dial = face;
  mats.patina = new THREE.MeshStandardMaterial({ color: '#32726f', metalness: 0.38, roughness: 0.51 });
  const hands = new THREE.MeshBasicMaterial({ color: '#10212b' });
  const hand = (w: number, length: number) => new THREE.PlaneGeometry(w, length + 0.13).translate(0, (length - 0.13) / 2, 0);
  const hour = hand(0.091, 0.47), minute = hand(0.05, 0.715);
  const pairs: [THREE.Mesh, THREE.Mesh][] = [];
  const square = (key: string, y: number, width: number, height: number) =>
    batch.put(key, box(width, height, width, [1.5, 2]), at(x, y, z));
  batch.put('aoBlob', groundBlob(x, z, 3.6));
  square('stone', 0.16, 1.68, 0.32);
  square('steel', 0.38, 1.5, 0.14);
  square('brick', 2.62, 1.13, 4.36);
  square('patina', 4.85, 1.65, 0.24);
  square('bronze', 5.04, 2.19, 0.15);
  square('patina', h, 2, 2.12);
  square('bronze', 7.23, 2.21, 0.12);
  square('steel', 7.35, 2.33, 0.14);
  batch.put('patina', new THREE.CylinderGeometry(0.35, 1.6, 1.17, 4).rotateY(Math.PI / 4), at(x, 8, z));
  batch.put('bronze', new THREE.SphereGeometry(0.23, 12, 8), at(x, 8.71, z));
  batch.put('bronze', new THREE.ConeGeometry(0.045, 0.7, 8), at(x, 9.1, z));
  for (let i = 0; i < 4; i++) {
    const placement = at(x, 0, z, i * turn / 4);
    const point = (u: number, y: number, d: number) => placement.clone().multiply(at(u, y, d));
    batch.put('steel', box(0.145, 4.38, 0.145), point(-0.56, 2.62, 0.56));
    for (const u of [-0.33, 0, 0.33]) {
      batch.put('bronze', box(0.042, 3.56, 0.05), point(u, 2.74, 0.57));
      batch.put('lamp', box(0.017, 3.35, 0.012), point(u, 2.74, 0.6));
    }
    batch.put('bronze', new THREE.TorusGeometry(0.91, 0.072, 8, 48), point(0, h, 1.02));
    batch.put('dial', new THREE.CircleGeometry(0.88, 56), point(0, h, 1.04));
    batch.put('bronze', new THREE.CircleGeometry(0.079, 16), point(0, h, 1.073));
    const a = new THREE.Mesh(hour, hands), b = new THREE.Mesh(minute, hands);
    const axis = new THREE.Group();
    axis.applyMatrix4(point(0, h, 1.055));
    b.position.z = 0.008;
    axis.add(a, b);
    scene.add(axis);
    pairs.push([a, b]);
    batch.put('pool', glowQuad(2.2, 1.7, new THREE.Color('#fbb571'), 0.35, true), point(0, 0.014, 0.9));
  }

  // 기존 광장 안내판의 지주를 연장한다. 보도에 별도 받침대가 필요 없다.
  const sign = SIGNS.find(s => s.id === 'plaza')!;
  const normal = signNormal(sign);
  const mount = at(sign.x, SIGN.bottom + SIGN.h + 0.53, sign.z, Math.atan2(normal.x, normal.z));
  for (const dx of [-0.58, 0.58])
    batch.put('steel', box(0.06, 0.34, 0.06), mount.clone().multiply(at(dx, -0.36, -0.07)));
  batch.put('bronze', box(1.74, 0.69, 0.17), mount.clone().multiply(at(0, 0, -0.07)));
  const led = imageTex(() => {}, 640, 240);
  const g = (led.image as HTMLCanvasElement).getContext('2d')!;
  const digits = new THREE.MeshBasicMaterial({ map: led });
  mats.digits = digits;
  batch.put('digits', new THREE.PlaneGeometry(1.64, 0.59), mount.clone().multiply(at(0, 0, 0.02)));
  let shown = '';
  return (time: StreetTime) => {
    for (const [a, b] of pairs) {
      a.rotation.z = time.hourAngle;
      b.rotation.z = time.minuteAngle;
    }
    face.color.setScalar(0.8 + time.lamps * 0.19);
    digits.color.setScalar(1.0 + time.lamps * 0.34);
    if (shown === time.display) return;
    shown = time.display;
    g.fillStyle = '#09171d';
    g.fillRect(0, 0, 640, 240);
    g.fillStyle = '#ffbf58';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 196px monospace';
    g.fillText(shown, 320, 129);
    led.needsUpdate = true;
  };
}
