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

test('센 음 앞에서는 손을 높이 들었다가 빠르게 내리고, 닿는 순간의 손목은 세기와 무관하다', () => {
  // 곡의 세기 분포를 정하는 앞쪽 음들 뒤에서 마지막 한 음의 세기만 바꾼다.
  const path = (v, touch) => {
    const notes = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, v].map((v, i) => ({ t: i, up: i + 0.6, hand: 1, midi: 60 + (i % 2) * 4, finger: 1 + (i % 2) * 2, v }));
    const pose = (x) => [x, 0.77, 0.09, 0, 0.03, 0, x, -0.03, 0, 0.73];
    return new HandPath(notes, 1, true, () => { throw Error('missing fixture'); }, { '1:1/60': pose(0), '1:3/64': pose(0.09) }, touch);
  };
  const y = (p, t) => p.sample(t).wrist.y * 1000;
  const [plain, soft, loud] = [path(1.1, 0), path(0.4, 1), path(1.1, 1)];
  // 건반을 7.6초에 떼고 8초에 다음 음을 친다. 손은 손가락이 풀린 7.7초부터 들려 7.87초에 가장 높다.
  const middle = 7.87;
  expect(y(loud, middle) - y(plain, middle)).toBeGreaterThan(12);
  expect(y(soft, 7.905)).toBeLessThan(y(path(0.4, 0), 7.905) - 2);
  for (const p of [soft, loud]) for (const t of [7.3, 7.6, 7.69, 8]) expect(y(p, t)).toBeCloseTo(y(plain, t), 6);
  for (const t of [7.75, 7.84, 7.92, 7.97]) {
    const h = 1e-5;
    expect(loud.sample(t).velocity.y).toBeCloseTo((loud.sample(t + h).wrist.y - loud.sample(t - h).wrist.y) / (2 * h), 5);
  }
});

test('한 손이 뒤늦게 센 음으로 들어올 때도 첫 음 앞에서 손을 든다', () => {
  // 왼손이 먼저 치고 오른손은 6초에 처음 들어온다.
  const notes = [0.4, 0.5, 0.6, 0.7, 0.8].map((v, i) => ({ t: i, up: i + 0.6, hand: 0, midi: 48, finger: 2, v }));
  notes.push({ t: 6, up: 6.6, hand: 1, midi: 60, finger: 2, v: 1.2 });
  const library = { '0:2/48': [-0.3, 0.77, 0.09, 0, 0.03, 0, -0.3, -0.03, 0, 0.73], '1:2/60': [0, 0.77, 0.09, 0, 0.03, 0, 0, -0.03, 0, 0.73] };
  const [plain, shaped] = [0, 1].map((touch) => new HandPath(notes, 1, true, () => { throw Error('missing fixture'); }, library, touch));
  const lift = (t) => (shaped.sample(t).wrist.y - plain.sample(t).wrist.y) * 1000;
  expect(lift(5.9)).toBeGreaterThan(8);
  for (const t of [5.5, 6, 6.1, 6.5]) expect(lift(t)).toBeCloseTo(0, 6);
  for (const t of [5.7, 5.8, 5.9, 5.97]) {
    const h = 1e-5;
    expect(shaped.sample(t).velocity.y).toBeCloseTo((shaped.sample(t + h).wrist.y - shaped.sample(t - h).wrist.y) / (2 * h), 5);
  }
});
