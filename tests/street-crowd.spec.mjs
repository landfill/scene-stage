import { test, expect } from '@playwright/test';
import { Crowd } from '../src/street/people.ts';
import { venueById, walkable } from '../src/street/layout.ts';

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
