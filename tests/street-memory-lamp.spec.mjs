import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import works from '../src/data/works.json' with { type: 'json' };
import { additive } from '../src/street/kit.ts';
import { HALL_WALL, LAMPS, onFacade, venueById } from '../src/street/layout.ts';
import { memoryLamp } from '../src/street/memory-lamp.ts';
import { lampHead } from '../src/street/props.ts';

const memory = 'la-rue-des-souvenirs';
const camera = new THREE.PerspectiveCamera();
function fixture(high) {
  const scene = new THREE.Scene();
  const pool = additive(new THREE.Texture());
  const hall = venueById('hall');
  const songs = works.filter(w => w.venue === hall.id).sort((a, b) => a.featuredOrder - b.featuredOrder);
  const slot = hall.posters[songs.findIndex(w => w.slug === memory)];
  const { x, z } = onFacade(hall, slot.u, 0.135);
  const position = new THREE.Vector3(x, slot.y, z);
  const posters = new Map([[memory, { venue: 'hall', lightbox: { position } }]]);
  const shadowLights = high ? LAMPS.filter(l => l.shadow).map(l => {
    const light = new THREE.SpotLight('#ffd9a6', 120);
    light.position.copy(lampHead(l)).setY(4.84);
    return light;
  }) : [];
  const leave = (ended, motion = true) => memoryLamp(ended, motion, scene, { posters, shadowLights }, pool, 100);
  return { scene, pool, posters, position, shadowLights, leave };
}

test('중도 퇴장·다른 곡·동작 줄이기에는 거리에 아무것도 붙이지 않는다', () => {
  const { scene, leave } = fixture(true);
  expect(leave(undefined)).toBeNull();
  expect(leave('evening-chorale')).toBeNull();
  expect(leave(memory, false)).toBeNull();
  expect(scene.children).toHaveLength(0);
});

for (const high of [false, true]) {
  test(`기억의 거리 · ${high ? '높음' : '낮음'} · 가장 가까운 한 등에서만 10초 동안 빛나고 원상 복구된다`, () => {
    const { scene, pool, position, shadowLights, leave } = fixture(high);
    const colors = shadowLights.map(l => l.color.clone());
    const lamp = leave(memory);
    const [halo, spill] = scene.children;
    expect(scene.children).toHaveLength(2);
    const nearest = LAMPS.map(lampHead).sort((a, b) => a.distanceTo(position) - b.distanceTo(position))[0];
    expect(halo.position.distanceTo(nearest)).toBeLessThan(0.06);
    expect(spill.material).toBe(halo.material);
    expect(halo.material).not.toBe(pool);
    expect(halo.material.map).toBe(pool.map);
    const levels = [0, 0.9, 2, 5, 7.75, 9.99].map(t => {
      expect(lamp.update(100 + t, camera)).toBe(true);
      if (high && t === 2) {
        const changed = shadowLights.filter((l, i) => !l.color.equals(colors[i]));
        expect(changed).toHaveLength(1);
        expect(changed[0].position.distanceTo(nearest)).toBeLessThan(0.05);
      }
      return halo.material.opacity;
    });
    expect(levels.slice(0, 5)).toEqual([0, 0.5, 1, 1, 0.5].map(n => expect.closeTo(n, 5)));
    expect(levels[5]).toBeLessThan(0.001);
    expect(lamp.update(110, camera)).toBe(false);
    lamp.dispose();
    expect(scene.children).toHaveLength(0);
    expect(shadowLights.map(l => l.color)).toEqual(colors);
  });
}

test('재입장·동작 줄이기로 중간에 끊어도 빌려 온 텍스처와 조명은 보존한다', () => {
  const { scene, pool, shadowLights, leave } = fixture(true);
  const colors = shadowLights.map(l => l.color.clone());
  let released = 0;
  pool.map.addEventListener('dispose', () => { throw new Error('공유 텍스처 해제'); });
  for (let i = 0; i < 2; i++) {
    const lamp = leave(memory);
    for (const mesh of scene.children) mesh.geometry.addEventListener('dispose', () => released++);
    scene.children[0].material.addEventListener('dispose', () => released++);
    lamp.update(103, camera);
    lamp.dispose();
    expect(scene.children).toHaveLength(0);
    expect(shadowLights.map(l => l.color)).toEqual(colors);
  }
  expect(released).toBe(6);
});

test('가로등 윤곽은 포스터 옆 빈 벽에만 남고 이웃 포스터가 들어오면 사라진다', () => {
  const { scene, posters, position, leave } = fixture(false);
  const points = () => scene.children[1].geometry.attributes.position.count;
  const first = leave(memory);
  const withLamp = points();
  first.dispose();
  const adjacent = position.clone();
  adjacent.x += Math.sign(adjacent.x) * HALL_WALL.gap;
  posters.set('next', { venue: 'hall', lightbox: { position: adjacent } });
  const next = leave(memory);
  expect(points()).toBeLessThan(withLamp);
  next.dispose();
});
