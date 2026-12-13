// 〈기억의 거리〉에서 나온 직후만 가로등 빛이 포스터 벽까지 닿는다.
import * as THREE from 'three';
import type { DistrictOut } from './district';
import { Batch, glowQuad } from './kit';
import { HALL_WALL, LAMPS, venueById } from './layout';
import { lampHead } from './props';

// 포스터 옆 벽에 비친 무대 가로등. 바닥 반사와 같은 텍스처의 중심을 선에 사용해 한 번에 그린다.
function lantern(spill: Batch, x: number, y: number, z: number) {
  const gold = new THREE.Color('#ffb664');
  const stroke = (a: number, b: number, c: number, d: number, width: number, power: number) => {
    const line = glowQuad(Math.hypot(c - a, d - b) + width, width, gold, power, false);
    line.attributes.uv.array.fill(0.5);
    line.rotateZ(Math.atan2(d - b, c - a)).translate(x + (a + c) / 2, y + (b + d) / 2, z);
    spill.put('memoryLamp', line);
  };
  const glow = (dx: number, dy: number, size: number, strength: number) =>
    spill.put('memoryLamp', glowQuad(size, size, gold, strength, false).translate(x + dx, y + dy, z));
  glow(0, 0, 1.65, .46);
  glow(0, 0, .59, 1.55);
  stroke(0, -.13, 0, -1.38, .021, .76);
  stroke(-.17, .14, .17, .14, .016, 1.3);
  stroke(-.11, -.13, .11, -.13, .014, 1);
  stroke(0, .24, 0, .31, .022, 1);
  for (const side of [-1, 1]) {
    stroke(.16 * side, .14, 0, .25, .018, 1);
    stroke(.135 * side, .14, .091 * side, -.13, .014, 1.3);
    stroke(.091 * side, -.13, 0, -.20, .013, .9);
    stroke(.015 * side, -1.13, .052 * side, -1.38, .026, .72);
    stroke(0, -1.39, .09 * side, -1.39, .025, .8);
  }
  for (const [dx, dy, r] of [[-.36,.21,.036],[.34,.51,.043],[.39,-.15,.025],[-.25,-.48,.024],[.18,-.64,.019]]) {
    glow(dx, dy, r * 6, .43);
    stroke(dx, dy - r, dx, dy + r, .011, 1.15);
    stroke(dx - r * .7, dy, dx + r * .7, dy, .009, 1);
  }
}

export function memoryLamp(
  slug: string | undefined,
  motion: boolean,
  scene: THREE.Scene,
  district: Pick<DistrictOut, 'posters' | 'shadowLights'>,
  pool: THREE.MeshBasicMaterial,
  start: number,
) {
  if (!motion || slug !== 'la-rue-des-souvenirs') return null;
  const poster = district.posters.get(slug);
  if (poster?.venue !== 'hall' || !LAMPS.length) return null;

  // 포스터 배치가 바뀌어도 가장 가까운 등 하나만 쓴다. 높음에서는 기존 조명의 색도 함께 물들인다.
  const p = poster.lightbox.position;
  const head = LAMPS.map(lampHead).reduce((a, b) => a.distanceToSquared(p) < b.distanceToSquared(p) ? a : b);
  const light = district.shadowLights.find(s => s.position.x === head.x && s.position.z === head.z);
  const original = light?.color.clone();
  const amber = new THREE.Color('#ffa248');
  const lit = amber.clone().multiplyScalar(1.8);
  const mat = pool.clone(); // 거리의 둥근 빛 텍스처만 공유하고 투명도는 따로 바꾼다.
  mat.opacity = 0;
  const halo = new THREE.Mesh(glowQuad(2.2, 2.2, amber, 0.85, false), mat);
  halo.position.copy(head);
  halo.position.y -= 0.045;
  scene.add(halo);

  // 복귀하면 가로등이 시야 뒤에 있다. 이웃 곡 쪽으로 번지는 빛은 포스터와 명판 뒤에만 그린다.
  const hall = venueById('hall')!;
  const x = p.x + Math.sign(hall.x - p.x) * 0.61;
  const z = hall.z + 0.012;
  const spill = new Batch({ memoryLamp: mat });
  spill.put('memoryLamp', glowQuad(4.4, 4.1, amber, 0.22, false).translate(x, p.y - 0.54, z));
  // 빈 벽에만 남긴다. 이 자리에 다음 포스터가 들어오면 빛만 비춘다.
  const lx = p.x + Math.sign(p.x - hall.x) * HALL_WALL.gap;
  const empty = !Array.from(district.posters.values()).some(({ lightbox }) => {
    const q = lightbox.position;
    return Math.abs(q.x - lx) < 1 && Math.abs(q.y - p.y) < 1.5 && Math.abs(q.z - p.z) < .5;
  });
  if (empty) lantern(spill, lx, p.y + .05, z + .018);
  // 실제 조명이 있는 등은 바로 밑에 빛을 더하면 그림자가 묻힌다.
  if (!light) spill.put('memoryLamp', glowQuad(5.6, 5.6, amber, 0.24, true).translate(head.x, 0.014, head.z));
  const dx = x - head.x, dz = z - head.z;
  spill.put('memoryLamp', glowQuad(4, Math.hypot(dx, dz) + 4, amber, 0.14, true)
    .rotateY(Math.atan2(dx, dz)).translate(head.x + dx / 2, 0.014, head.z + dz / 2));
  const [reflection] = spill.build(scene);
  reflection.layers.set(1); // 젖은 바닥 거울에 바닥 빛을 두 번 그리지 않는다.

  return {
    update(now: number, camera: THREE.Camera) {
      const t = now - start;
      if (t >= 10) return false;
      const k = THREE.MathUtils.smoothstep(t, 0, 1.8) * (1 - THREE.MathUtils.smoothstep(t, 5.5, 10));
      halo.quaternion.copy(camera.quaternion);
      mat.opacity = k;
      if (light && original) light.color.lerpColors(original, lit, 0.68 * k);
      return true;
    },
    dispose() {
      if (light && original) light.color.copy(original);
      scene.remove(halo, reflection);
      halo.geometry.dispose();
      reflection.geometry.dispose();
      mat.dispose();
    },
  };
}
