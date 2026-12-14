import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Crowd } from '../src/street/people.ts';
import { venueById, walkable } from '../src/street/layout.ts';

test('근접 인물 네 종류에 얼굴과 머리카락이 있고 기존 메시·뼈·삼각형 예산을 지킨다', async () => {
  const file = await readFile(new URL('../public/street/npcs.glb', import.meta.url));
  expect(file.length).toBeLessThanOrEqual(620060);
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
  scene.updateMatrixWorld(true);
  const limits = { suit: 6564, casual: 6206, dress: 6124, blouse: 6396 };
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  expect(meshes).toHaveLength(4);
  for (const [id, limit] of Object.entries(limits)) {
    const mesh = scene.getObjectByName(`${id}-mesh`);
    expect(mesh.isSkinnedMesh, id).toBe(true);
    expect(mesh.skeleton.bones, id).toHaveLength(20);
    expect(mesh.geometry.index.count / 3, id).toBeLessThanOrEqual(limit);
    expect(mesh.userData.headTop, id).toBeCloseTo(1.72, 3);
    const hip = mesh.skeleton.bones[14].matrixWorld.elements[13];
    expect(hip / mesh.userData.headTop, id).toBeGreaterThan(0.56);
    const { _role, uv } = mesh.geometry.attributes;
    const roles = mesh.userData.roles;
    const face = [], hair = [];
    for (let i = 0; i < _role.count; i++) {
      const role = roles[_role.getW(i)];
      if (role === 'face') face.push(uv.getX(i), uv.getY(i));
      if (role === 'hair') hair.push(uv.getX(i));
    }
    // 얼굴 그림은 한 칸 안에 머물고 머리카락에는 밝고 어두운 결이 모두 있다.
    expect(Math.min(...face), id).toBeGreaterThan(0);
    expect(Math.max(...face), id).toBeLessThan(1);
    expect(Math.max(...face) - Math.min(...face), id).toBeGreaterThan(0.8);
    expect(Math.max(...hair) - Math.min(...hair), id).toBeGreaterThan(0.1);
  }
});

test('카드룸 문 앞에서 재즈바로 갈 때 시야 안에 남는 출구 후보를 건너뛴다', () => {
  // 직접 진입 첫 프레임의 실제 입력. 카메라만 이동하고 시야는 아직 원점에서 잰 값이었다.
  // 렌더러와 인물 메시 없이 보행자 35의 경로 계산만 실행한다.
  const stand = { x: 18.2 - 7.4, z: -12 };
  const crowd = Object.assign(Object.create(Crowd.prototype), {
    focus: venueById('cafe'),
    cam: stand,
    // 비켜 둘 세모의 꼭짓점: 건물 앞에 선 나(카메라 자리)
    apex: stand,
    wedge: { cu: 12, cw: 18.2, S: 6.1 },
  });
  const x = 17.3, z = -12;
  const sideX = crowd.cam.x - 0.5;
  expect(walkable(sideX, -10.3)).toBe(true);
  expect(crowd.inWedge(sideX, -10.3)).toBe(true);

  const legs = crowd.legsTo(x, z, -17, -12);
  expect(legs).toContainEqual({ x: sideX, z: -13.7 });
  expect(legs.at(-1)).toEqual({ x: -17, z: -12 });
  expect(crowd.crosses(x, z, legs)).toBe(false);
  // 시야 안쪽이 목적지면 빠져나갔다가 다시 들어가지 않고 다른 목표를 고르게 한다.
  expect(crowd.legsTo(x, z, sideX, -10.3)).toBeNull();
});
