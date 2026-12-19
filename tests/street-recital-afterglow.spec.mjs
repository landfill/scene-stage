import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import works from '../src/data/works.json' with { type: 'json' };
import { additive } from '../src/street/kit.ts';
import { EYE, HALL_WALL, inspectPose, onFacade, venueById } from '../src/street/layout.ts';
import { recitalAfterglow } from '../src/street/recital-afterglow.ts';

const songs = ['window-light', 'sunlight-in-the-fold', 'la-lampe', 'evening-chorale', 'slow-afternoon-waltz', 'after-the-rain-corridor', 'valse-en-re-mineur'];
const hall = venueById('hall');
const wall = works.filter(w => w.venue === hall.id).sort((a, b) => a.featuredOrder - b.featuredOrder);

function fixture() {
  const scene = new THREE.Scene();
  const pool = additive(new THREE.Texture());
  const posters = new Map(wall.map(({ slug }, i) => {
    const slot = hall.posters[i];
    const { x, z } = onFacade(hall, slot.u, .135);
    const position = new THREE.Vector3(x, slot.y, z);
    return [slug, { venue: hall.id, lightbox: { position } }];
  }));
  const shadowLights = [new THREE.SpotLight('#ffd9a6', 120)];
  const leave = (slug, motion = true) => recitalAfterglow(slug, motion, scene, { posters, shadowLights }, pool, 100);
  return { scene, pool, posters, shadowLights, leave };
}

function returnCamera(slug, aspect, fov) {
  const slot = hall.posters[wall.findIndex(w => w.slug === slug)];
  const rig = inspectPose(hall, slot, fov, aspect);
  const camera = new THREE.PerspectiveCamera(fov, aspect, .08, 1400);
  camera.layers.enable(1);
  camera.position.set(rig.x, EYE, rig.z);
  camera.rotation.set(rig.pitch, rig.yaw, 0, 'YXZ');
  const shift = rig.lift / Math.tan(fov * Math.PI / 360);
  camera.setViewOffset(aspect, 1, 0, -shift / 2, aspect, 1);
  camera.updateMatrixWorld();
  return camera;
}

// 재사용하는 버퍼에서 이번 프레임에 그리는 정점만 검사한다.
function shapeOf({ attributes, drawRange, index }) {
  const { start, count } = drawRange;
  expect(count).toBeGreaterThan(0);
  expect(start + count).toBeLessThanOrEqual(index.count);
  const n = Math.max(...index.array.subarray(start, start + count)) + 1;
  for (const attr of [attributes.position, attributes.color, attributes.uv]) {
    expect(attr.count).toBeGreaterThanOrEqual(n);
    expect(attr.array.subarray(0, n * attr.itemSize).every(Number.isFinite)).toBe(true);
  }
  expect(attributes.color.array.subarray(0, n * 3).some(value => value > 0)).toBe(true);
  return attributes.position.array.subarray(0, n * 3).join(',');
}

test('중도 퇴장·동작 줄이기·기억의 거리·해당 포스터가 없는 곡은 잔상을 만들지 않는다', () => {
  const { scene, posters, leave } = fixture();
  posters.set('unknown', posters.get(songs[0]));
  expect(leave(undefined)).toBeNull();
  expect(leave('la-rue-des-souvenirs')).toBeNull();
  expect(leave('unknown')).toBeNull();
  for (const slug of songs) expect(leave(slug, false)).toBeNull();
  posters.get(songs[0]).venue = 'bar';
  posters.delete(songs[1]);
  expect(leave(songs[0])).toBeNull();
  expect(leave(songs[1])).toBeNull();
  expect(scene.children).toHaveLength(0);
});

for (const [device, aspect, fov] of [['데스크톱', 1440 / 900, 50], ['모바일', 390 / 844, 68]]) {
  test(`${device} · 일곱 곡의 서로 다른 잔상이 복귀한 포스터 위에서 10초 동안 움직인다`, () => {
    const { scene, posters, leave } = fixture();
    const shapes = new Set();
    for (const slug of songs) {
      const camera = returnCamera(slug, aspect, fov);
      const effect = leave(slug);
      expect(scene.children, slug).toHaveLength(1);
      const [mesh] = scene.children;
      expect(camera.layers.test(mesh.layers)).toBe(true);
      expect(mesh.layers.isEnabled(0)).toBe(false); // 젖은 바닥 거울에는 그리지 않는다.
      expect(mesh.material.forceSinglePass).toBe(true);
      const positions = mesh.geometry.attributes.position;
      const poster = posters.get(slug).lightbox.position;
      expect(mesh.position.x).toBeCloseTo(poster.x);
      expect(mesh.position.y).toBeGreaterThan(poster.y + HALL_WALL.h / 2);
      expect(mesh.position.z).toBeGreaterThan(hall.z);
      const ndc = mesh.position.clone().project(camera);
      expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)), slug).toBeLessThan(1);
      const frame = t => {
        expect(effect.update(100 + t, camera)).toBe(true);
        expect(mesh.geometry.attributes.position).toBe(positions);
        return shapeOf(mesh.geometry);
      };
      expect(effect.update(100, camera)).toBe(true);
      expect(mesh.material.opacity).toBe(0);
      const first = frame(2);
      shapes.add(first);
      expect(mesh.material.opacity).toBe(1);
      expect(frame(4)).not.toBe(first);
      expect(frame(2)).toBe(first);
      frame(7.75);
      expect(mesh.material.opacity).toBeCloseTo(.5);
      expect(effect.update(109.99, camera)).toBe(true);
      expect(mesh.material.opacity).toBeLessThan(.001);
      expect(effect.update(110, camera)).toBe(false);
      effect.dispose();
      expect(scene.children).toHaveLength(0);
    }
    expect(shapes.size).toBe(songs.length);
  });
}

test('재입장으로 연달아 중단해도 개별 자원만 해제하고 거리의 공유 자원은 보존한다', () => {
  const { scene, pool, shadowLights, leave } = fixture();
  const [light] = shadowLights;
  const color = light.color.clone();
  scene.add(light);
  for (const shared of [pool, pool.map]) {
    shared.addEventListener('dispose', () => { throw new Error('거리의 공유 자원 해제'); });
  }
  for (const slug of songs) {
    const effect = leave(slug);
    const mesh = scene.children[1];
    expect(mesh.material).not.toBe(pool);
    expect(mesh.material.map).toBe(pool.map);
    let geometry = 0, material = 0;
    mesh.geometry.addEventListener('dispose', () => geometry++);
    mesh.material.addEventListener('dispose', () => material++);
    effect.update(100.9, returnCamera(slug, 390 / 844, 68));
    expect(mesh.material.opacity).toBeCloseTo(.5);
    expect(pool.opacity).toBe(1);
    expect(light.color).toEqual(color);
    effect.dispose();
    expect([geometry, material]).toEqual([1, 1]);
    expect(scene.children).toEqual([light]);
  }
});
