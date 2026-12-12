import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { HandPath } from '../src/works/piano-recital/hand-path.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

// 손을 옆으로 옮기지 않고 같은 음을 칠 때 무게 이동만 분리해서 검사한다.
function stroke(v) {
  const notes = [{ t: 0, up: 0.72, hand: 1, midi: 60, finger: 2, v }];
  const library = { '1:2/60': [0, 0.77, 0.09, 0, 0.03, 0, 0, -0.03, 0, 0.73] };
  return new HandPath(notes, 1, true, () => { throw Error('missing fixture'); }, library);
}

test('강주에서는 더 일찍 깊이 누르고 반동하되 여린 음과 손끝 접촉점은 같다', () => {
  const soft = stroke(0.4);
  const loud = stroke(1.25);
  const drop = (path, t) => (path.sample(0).wrist.y - path.sample(t).wrist.y) * 1000;
  expect(drop(loud, 0.07)).toBeGreaterThan(4);
  expect(drop(soft, 0.07)).toBeLessThan(1.2);
  expect(drop(loud, 0.2)).toBeLessThan(-1);
  expect(Math.abs(drop(soft, 0.2))).toBeLessThan(0.1);
  expect(loud.sample(0.09).velocity.y).toBeGreaterThan(0);
  expect(soft.sample(0.09).velocity.y).toBeLessThan(0);
  for (const path of [soft, loud]) {
    expect(drop(path, 0.32)).toBeCloseTo(0, 6);
    for (const t of [0.035, 0.09, 0.15, 0.22, 0.29]) {
      const h = 0.00001;
      const dy = (path.sample(t + h).wrist.y - path.sample(t - h).wrist.y) / (2 * h);
      expect(path.sample(t).velocity.y).toBeCloseTo(dy, 6);
      const tip = path.sample(t).tips[2];
      expect(tip.point.x).toBe(0);
      expect(tip.point.z).toBeCloseTo(-0.03, 6);
      expect(tip.midi).toBe(60);
    }
  }
});

test('팔은 손목보다 먼저 준비하고 강주 후 풀린다. 재생 순서에 따라 흔들리지 않는다', () => {
  const soft = stroke(0.4);
  const loud = stroke(1.25);
  const times = [-0.25, -0.09, 0.065, 0.215, 0.4];
  const sweep = times.map(t => loud.sample(t).armSweep);
  expect(sweep[0]).toBe(0);
  expect(sweep[1]).toBeGreaterThan(0);
  expect(sweep[2]).toBeLessThan(soft.sample(0.065).armSweep);
  expect(sweep[3]).toBeGreaterThan(0);
  expect(sweep[4]).toBe(0);
  for (const i of [2, 0, 4, 3, 1]) expect(loud.sample(times[i]).armSweep).toBe(sweep[i]);
});

test('La lampe의 실제 손목과 전완이 강약에 반응하고, 동작 줄이기는 손목을 옮기지 않는다', () => {
  const url = new URL('../src/works/piano-recital/data/la-lampe.json', import.meta.url);
  const piece = readPiece(JSON.parse(readFileSync(url)));
  const stage = STAGING['la-lampe'];
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, false, undefined, undefined, stage.direction?.expression ?? stage.expression);
  man.root.position.set(-0.03, 0, 0.44);
  function measure(t, side) {
    const wrist = man.root.getObjectByName('hand' + side);
    const elbow = man.root.getObjectByName('fore' + side);
    const at = (dt, reducedMotion = false) => {
      man.update(t + dt, 1 / 60, 0, 1, { reducedMotion });
      return wrist.position.clone().multiplyScalar(1000);
    };
    const start = at(0);
    const down = at(0.07);
    const fore = elbow.position.clone();
    expect(at(0.07, true).distanceTo(down)).toBeLessThan(1e-6);
    const sweep = fore.distanceTo(elbow.position) * 1000;
    return { drop: start.y - down.y, rebound: at(0.2).y - down.y, sweep };
  }
  try {
    const loud = measure(109.052, 'L');
    const soft = measure(196.466, 'R');
    expect(loud.drop).toBeGreaterThan(4);
    expect(loud.rebound).toBeGreaterThan(5);
    expect(soft.drop).toBeGreaterThan(0);
    expect(soft.drop).toBeLessThan(1.5);
    expect(loud.sweep).toBeGreaterThan(soft.sweep * 2);
  } finally {
    man.dispose();
    mats.dispose();
  }
});
