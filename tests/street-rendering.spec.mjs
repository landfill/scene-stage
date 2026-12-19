import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GEN, valueNoise } from '../src/street/texgen.ts';
import { fromPixels } from '../src/street/textures.ts';
import { Room } from '../src/street/rooms.ts';

// 7ea1c8a의 48px 재질별 색·노멀·거칠기(G). 캔버스와 GPU에 올리기 전의 바이트다.
const original = {
  pavers: 'dcf6f480caaa778b98c0514235815281dc0f99066478c714e3fbd044c6095479',
  ring: 'a05f0031657af8b1ae3b453bbe5252c67962f3554f861847d592d56173b9d048',
  brick: '05108e3db879e32b758724f6399288416dd06511d928efa6f674ff10da918566',
  concrete: '4485420fa357e12dd5cedf7c2558955419f169885f2929e05d4a5774863cca1f',
  corten: 'ffc403db65f1ecd099a031ec948be689403830de7796196168aabd74166d1d4b',
  stone: '29846f3b7a292c0f87d920832748e0265fb440e0d99ea7b88e4c75c9e0d36b1c',
  wood: 'd1073165daa3fc3d323af2f880ed265539a44cdd05ff06cf60554e2b8377c07f',
  bark: 'fe5e554d61891add0d93ed63ac0c9663b784685f472719555e06328755d654d9',
};

test('@unit 재질 8종의 픽셀과 필터·방향이 기존 거리와 같다', () => {
  for (const [name, generate] of Object.entries(GEN)) {
    const pixels = generate(48);
    const { map, normalMap, roughnessMap } = fromPixels(pixels);
    expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(normalMap.colorSpace).toBe(THREE.NoColorSpace);
    expect(roughnessMap.format).toBe(THREE.RGFormat);
    expect(roughnessMap.image.data.length).toBe(pixels.w * pixels.h * 2);
    for (const t of [map, normalMap, roughnessMap]) {
      expect(t).toMatchObject({
        flipY: true, generateMipmaps: true, anisotropy: 8, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter,
      });
    }
    const digest = createHash('sha256').update(map.image.data).update(normalMap.image.data)
      .update(roughnessMap.image.data.filter((_, i) => i % 2 === 1)).digest('hex');
    expect(digest, name).toBe(original[name]);
  }
  const noise = valueNoise(3, 5);
  expect(noise(-0.25, 5.5)).toBe(noise(4.75, 0.5));
});

test('@unit 감상실이 정지해도 마지막 움직임·화면 빛·크기·시간대 변화를 놓치지 않는다', async () => {
  const room = new Room('hall', {
    scene: new THREE.Scene(), entry: { pos: new THREE.Vector3(), yaw: 0 },
    S: { w: 4, h: 2, cx: 0, cy: 1, z: 0 }, eyeAt: () => 1, zMax: 12, fill: [0.8, 0.9],
    levels: { staged: 0.3, playing: 0.1, paused: 0.5 }, house: [], stage: [], beams: [],
    screenMat: new THREE.MeshBasicMaterial(), screenLight: new THREE.RectAreaLight(), screenK: 2,
  });
  const noon = { day: 1, dawn: 0, dusk: 0 };
  room.setDaylight(noon);
  room.resize(1.5);
  await room.arrive(true);
  await room.stage(true);
  room.setPhase('paused');
  expect(room.update(1)).toBe(true);
  room.needsRender = false;
  expect(room.update(1)).toBe(false);
  expect(room.needsRender).toBe(true);
  // GPU 대기로 이 프레임을 못 그려도 다음 프레임까지 유지한다.
  room.update(0.016);
  expect(room.needsRender).toBe(true);
  room.needsRender = false;
  room.setDaylight(noon);
  room.update(0.016);
  expect(room.needsRender).toBe(false);
  room.setScreen({ r: 0.6, g: 0.7, b: 0.1 }, 0.5);
  room.update(0.016);
  expect(room.needsRender).toBe(true);
  for (let i = 0; i < 360; i++) {
    room.needsRender = false;
    room.update(1 / 60);
  }
  expect(room.needsRender).toBe(false);
  room.setScreen(null, 0);
  room.update(0.25);
  expect(room.needsRender).toBe(true);
  room.needsRender = false;
  room.resize(0.65);
  expect(room.needsRender).toBe(true);
  room.needsRender = false;
  room.setDaylight({ ...noon, day: 0.5 });
  expect(room.needsRender).toBe(true);
});

test('@unit 꺼진 TV에는 그리지 않고 소프트웨어 WebGL에 프레임을 쌓지 않는다', async () => {
  const { stageFrames } = await import('../src/player/stage-frames.ts');
  const queue = new Map();
  let next = 0, draws = 0, pending = true, released = 0;
  const gl = {
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
    getParameter: () => 'ANGLE (SwiftShader)',
    fenceSync: () => ({}),
    TIMEOUT_EXPIRED: 1,
    clientWaitSync: () => pending ? 1 : 0,
    deleteSync: () => released++,
  };
  const tick = () => {
    const callbacks = [...queue.values()];
    queue.clear();
    for (const cb of callbacks) cb(10);
  };
  const oldRequest = globalThis.requestAnimationFrame;
  const oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = cb => { queue.set(++next, cb); return next; };
  globalThis.cancelAnimationFrame = id => queue.delete(id);
  try {
    const gate = Promise.resolve();
    const cancel = stageFrames(gate, gl, () => draws++);
    cancel(); // 전원을 켜기 전에 꺼낸 테이프
    const stop = stageFrames(gate, gl, () => draws++);
    tick();
    expect(draws).toBe(0);
    await gate;
    tick();
    tick();
    expect(draws).toBe(1);
    pending = false;
    tick();
    expect([draws, released]).toEqual([2, 1]);
    stop();
    expect([queue.size, released]).toEqual([0, 2]);
    gl.getParameter = () => 'Apple M2';
    const stopGPU = stageFrames(undefined, gl, () => draws++);
    pending = true;
    tick();
    tick();
    stopGPU();
    expect([draws, released, queue.size]).toEqual([4, 2, 0]);
  } finally {
    if (oldRequest) globalThis.requestAnimationFrame = oldRequest;
    else delete globalThis.requestAnimationFrame;
    if (oldCancel) globalThis.cancelAnimationFrame = oldCancel;
    else delete globalThis.cancelAnimationFrame;
  }
});
