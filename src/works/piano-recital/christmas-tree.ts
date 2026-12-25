// 전나무의 층마다 가지 끝을 엇갈리게 하고, 가지 사이에 전구 줄이 살짝 처지게 한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = Math.PI * 2;

function tint(geo: THREE.BufferGeometry, color: THREE.Color) {
  const count = geo.getAttribute('position').count;
  const rgb = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  for (let i = 0; i < count; i++) rgb.setXYZ(i, color.r, color.g, color.b);
  return geo.setAttribute('color', rgb);
}

function join(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

function star(radius: number, x: number, y: number, z: number) {
  const outline = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * tau / 10, r = i % 2 ? radius * .42 : radius;
    if (!i) outline.moveTo(0, r);
    else outline.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  outline.closePath();
  const bevel = radius * .065;
  return new THREE.ExtrudeGeometry(outline, {
    depth: bevel, bevelSize: bevel, bevelThickness: bevel * 2, bevelSegments: 1,
  }).rotateY(1.48).translate(x, y, z);
}

export function christmasTree(high: boolean) {
  const fir: THREE.BufferGeometry[] = [];
  const brass = new THREE.Color('#edb959'), red = new THREE.Color('#c3263e');
  const ornaments = [
    tint(new THREE.CylinderGeometry(.22, .16, .28, 16).translate(0, .14, 0), new THREE.Color('#743d23')),
    tint(new THREE.CylinderGeometry(.226, .226, .027, 16).translate(0, .264, 0), brass),
    tint(new THREE.CylinderGeometry(.06, .08, .25, 8).translate(0, .4, 0), new THREE.Color('#46261b')),
  ];
  const dots: THREE.Vector3[] = [];
  for (let tier = 0; tier < 8; tier++) {
    const y = .37 + tier * .22, radius = .66 - tier * .071, height = .72 - tier * .054;
    const n = 16 - tier, offset = tier * 2.4;
    const layer = new THREE.ConeGeometry(radius, height, n * 4, 3);
    const pos = layer.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), angle = Math.atan2(x, z);
      const u = Math.hypot(x, z) / radius;
      const notch = (1 - Math.cos(n * angle)) / 2;
      const s = 1 - .20 * notch * u - .23 * (1 - u);
      const tip = .09 * notch + .025 * Math.sin(angle * 5 + tier);
      pos.setXYZ(i, x * s, pos.getY(i) + height / 2 + tip * u * u, z * s);
    }
    layer.rotateY(offset).translate(0, y, 0);
    fir.push(tint(layer, new THREE.Color('#25624d').multiplyScalar(.72 + .06 * tier)));
    for (let i = 0; i < n; i++) {
      const a = tau * i / n + offset;
      if (i % 2 === 0) {
        const r = .049 - .002 * tier;
        const ball = new THREE.SphereGeometry(r, high ? 12 : 8, high ? 8 : 5);
        ball.translate(radius * Math.sin(a), y - .017 + .025 * Math.sin((a - offset) * 5 + tier), radius * Math.cos(a));
        ornaments.push(tint(ball, (i / 2 + tier) % 2 ? red : brass));
      }
      const phase = a + Math.PI / n;
      const drop = .043 * Math.cos(phase * 4 + tier);
      const distance = radius * (1 - (.088 + drop) / height);
      dots.push(new THREE.Vector3(distance * Math.sin(phase), y + .088 + drop, distance * Math.cos(phase)));
    }
  }
  return {
    fir: join(fir),
    ornaments: join(ornaments),
    stars: join([star(.15, 0, 2.35, 0), star(.085, .25, 1.65, .16), star(.08, .33, 1.22, -.25)]),
    bulbs: new THREE.BufferGeometry().setFromPoints(dots),
  };
}
