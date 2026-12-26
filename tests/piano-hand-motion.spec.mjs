import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { HandPath } from '../src/works/piano-recital/hand-path.ts';
import { autoKeyPressure } from '../src/works/piano-recital/piano.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import keyPoses from '../src/works/piano-recital/data/hands/key-poses.json' with { type: 'json' };
import { fingertipPads } from './piano-fingertips.mjs';

test('a held pad pivots through release and the wrist carries velocity through a scale', () => {
  const notes = [60, 62, 64, 65].map((midi, i) => ({
    midi,
    hand: 1,
    finger: i + 1,
    t: i * 0.24,
    up: i * 0.24 + 0.2,
    v: 1,
  }));
  const library = Object.fromEntries(
    notes.map((n, i) => [
      '1:' + n.finger + '/' + n.midi,
      [0.03 * i, 0.77, 0.09, 0.02 * i, 0.03, 0, 0.03 * i, -0.03, 0, 0.6],
    ]),
  );
  const path = new HandPath(
    notes,
    1,
    true,
    () => {
      throw Error('missing fixture');
    },
    library,
  );
  const position = (t) => path.sample(t).wrist;
  expect(position(0.19).x).toBeGreaterThan(0.001);
  expect(path.sample(0.19).tips[1].point.x).toBe(0);
  const delta = 1e-6;
  const release = notes[0].up;
  const pad = (t) => path.sample(t).tips[1];
  expect(pad(release - delta).point.distanceTo(pad(release + delta).point)).toBeLessThan(1e-6);
  expect(Math.abs(pad(release - delta).weight - pad(release + delta).weight)).toBeLessThan(1e-6);
  for (const { t } of notes.slice(1, -1)) {
    const left = (position(t).x - position(t - delta).x) / delta;
    const right = (position(t + delta).x - position(t).x) / delta;
    expect(left).toBeGreaterThan(0.005);
    expect(Math.abs(left - right)).toBeLessThan(0.002);
  }
  const drop = position(0).y - position(0.072).y;
  expect(drop).toBeGreaterThan(0.002);
  expect(drop).toBeLessThan(0.004);
});

test('automatic hand paths avoid coincident release/attack teleports and elbow smoothing resets on seek', () => {
  // 같은 시각에 떠남(up)과 다음 타건(t)이 맞물려도 0초 순간이동 매듭이 생기지 않아야 한다.
  const notes = [
    { midi: 37, hand: 0, finger: 3, t: 0, up: 0.48, v: 0.8 },
    { midi: 61, hand: 0, finger: 0, t: 0.48, up: 0.96, v: 0.8 },
  ];
  const library = {
    '0:3/37': [-0.36, 0.77, 0.06, 0, 0.03, 0, -0.36, -0.03, 0, 0.6],
    '0:0/61': [-0.1, 0.77, 0.06, -0.15, 0.03, 0, -0.1, -0.03, 0, 0.6],
  };
  const path = new HandPath(
    notes,
    0,
    false,
    () => {
      throw Error('missing fixture');
    },
    library,
  );
  const before = path.sample(0.48 - 1 / 60).wrist;
  const at = path.sample(0.48).wrist;
  expect(at.distanceTo(before) * 1000).toBeLessThan(100);

  // 자연스러운 간격이 있는 같은 건반 반복 타건은 이탈 시각을 유지한다.
  const repeatedPiece = readPiece({
    id: 999,
    title: 'repeated-key-test',
    duration: 2,
    meter: '3/8',
    bars: [0, 1],
    notes: [
      [70, 0.0, 0.242, 1],
      [70, 0.484, 0.242, 1],
      [70, 0.968, 0.484, 1],
      [70, 1.452, 0.242, 1],
    ],
    dyn: [[0, 0.62]],
    wedges: [],
  });
  const [r0, , r2] = repeatedPiece.notes;
  expect(r0.up).toBeCloseTo(0.242, 5);
  expect(autoKeyPressure(r0, 0.14)).toBe(1);
  // 0ms로 맞물린 반복 타건은 건반 복귀에 필요한 최소 간격만 확보한다.
  expect(r2.up).toBeCloseTo(1.452 - 0.07, 5);
  expect(autoKeyPressure(r2, r2.up + 0.04)).toBe(0);

  // 실제 〈느린 오후의 왈츠〉 24.460초 MIDI 70도 이탈 시각(24.702초)을 유지한다.
  const waltz = readPiece(
    JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/slow-afternoon-waltz.json', import.meta.url))),
  );
  const waltzRepeat = waltz.notes.find((n) => n.hand === 1 && n.midi === 70 && Math.abs(n.t - 24.46) < 0.002);
  expect(waltzRepeat).toBeDefined();
  expect(waltzRepeat.up).toBeCloseTo(24.702, 3);
  expect(autoKeyPressure(waltzRepeat, 24.6)).toBe(1);

  // 이탈·타건이 겹치는 큰 도약은 이동 시간을 확보해 건반 표시와 손 이탈이 함께 앞당겨진다.
  const leapPiece = readPiece({
    id: 998,
    title: 'overlapping-leap-test',
    duration: 2,
    meter: '3/8',
    bars: [0, 1],
    notes: [
      [37, 0.0, 0.484, 0],
      [53, 0.484, 0.484, 0],
      [61, 0.484, 0.484, 0],
    ],
    dyn: [[0, 0.62]],
    wedges: [],
  });
  const leapFrom = leapPiece.notes[0];
  expect(leapFrom.up).toBeLessThan(0.484 - 0.25);
  expect(leapFrom.up).toBeGreaterThanOrEqual(0.06);
  expect(autoKeyPressure(leapFrom, leapFrom.up - 0.02)).toBeGreaterThan(0.9);
  expect(autoKeyPressure(leapFrom, 0.484 - 0.05)).toBe(0);

  // 뒤로 가기 및 큰 건너뜀(탐색)에서는 팔꿈치 수평 평활이 즉시 초기화되어야 한다.
  const piece = readPiece(
    JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/evening-chorale.json', import.meta.url))),
  );
  const seeked = new Pianist(STAGING['evening-chorale'].look, new Materials(), piece, false);
  const fresh = new Pianist(STAGING['evening-chorale'].look, new Materials(), piece, false);
  seeked.root.position.set(-0.03, 0, 0.44);
  fresh.root.position.set(-0.03, 0, 0.44);
  for (let f = 0; f <= 300; f++) seeked.update(f / 60, 1 / 60, 0, 1);
  // 큰 건너뜀(5s -> 22s) 후 비교
  seeked.update(22, 1 / 60, 0, 1);
  fresh.update(22, 1 / 60, 0, 1);
  seeked.root.updateMatrixWorld(true);
  fresh.root.updateMatrixWorld(true);
  for (const name of ['foreL', 'foreR']) {
    const a = seeked.root.getObjectByName(name).getWorldPosition(new Vector3());
    const b = fresh.root.getObjectByName(name).getWorldPosition(new Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1e-6);
  }
  // 뒤로 가기(22s -> 10s) 후 비교
  const freshBack = new Pianist(STAGING['evening-chorale'].look, new Materials(), piece, false);
  freshBack.root.position.set(-0.03, 0, 0.44);
  seeked.update(10, 1 / 60, 0, 1);
  freshBack.update(10, 1 / 60, 0, 1);
  seeked.root.updateMatrixWorld(true);
  freshBack.root.updateMatrixWorld(true);
  for (const name of ['foreL', 'foreR']) {
    const a = seeked.root.getObjectByName(name).getWorldPosition(new Vector3());
    const b = freshBack.root.getObjectByName(name).getWorldPosition(new Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1e-6);
  }
  seeked.dispose();
  fresh.dispose();
  freshBack.dispose();
});

test('christmas-for-three prepares one right-hand shape but sounds the final roll one key at a time', () => {
  const raw = JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/christmas-for-three.json', import.meta.url)));
  const piece = readPiece(raw);
  const notes = piece.notes.filter(n => n.hand === 1 && n.t >= piece.bars[54]);
  expect(notes.map(n => n.t)).toEqual([207.353, 207.431, 207.52]);
  const path = new HandPath(piece.notes, 1, piece.reviewed, () => { throw Error('missing baked chord'); }, keyPoses);
  const x = path.wristX(notes[0].t);
  for (const [i, note] of notes.entries()) {
    const t = note.t + 0.005;
    const { tips } = path.sample(t);
    expect(path.wristX(t)).toBeCloseTo(x, 4);
    expect(tips.flatMap(tip => tip?.midi === undefined ? [] : [tip.midi])).toEqual(notes.slice(0, i + 1).map(n => n.midi));
    expect(notes.map(n => autoKeyPressure(n, t))).toEqual(notes.map((_, j) => Number(j <= i)));
  }
});

// Bounds for rendered joints: [speed, accel, p99, tip, over15, over25, elbow, elbowD2, elbowOver4].
const reviewed = {
  'window-light': [1.43, 53, 18.3, 42, 2650, 165, 24, 11, 135],
  'sunlight-in-the-fold': [1.75, 58, 20, 51, 3000, 407, 26, 15, 215],
  'la-lampe': [1.87, 34, 24.8, 41, 4250, 1500, 28, 11, 455],
  'evening-chorale': [1.52, 54, 10, 41, 172, 32, 19, 13, 12],
};
const automatic = {
  'slow-afternoon-waltz': [1.67, 47, 20, 44, 2100, 145, 28, 14, 205],
  'la-rue-des-souvenirs': [1.6, 53, 16, 61, 1600, 300, 23, 13, 132],
  'after-the-rain-corridor': [1.52, 44, 19, 46, 470, 90, 26, 14, 155],
  'valse-en-re-mineur': [1.82, 67, 19, 52, 1500, 310, 34.5, 21, 205],
  'christmas-for-three': [1.43, 50, 19.2, 49, 1850, 220, 27, 13, 280],
};
// 15 Hz elbow bounds: [maxStepMm, maxSecondDiffMm].
const elbow15Hz = {
  'window-light': [86, 74],
  'sunlight-in-the-fold': [92, 78],
  'la-lampe': [99, 80],
  'evening-chorale': [60, 50],
  'slow-afternoon-waltz': [86, 85],
  'la-rue-des-souvenirs': [76, 75],
  'after-the-rain-corridor': [78, 73],
  'valse-en-re-mineur': [77, 71],
  'christmas-for-three': [88, 82],
};

for (const [slug, stage] of Object.entries(STAGING)) {
  // 재즈의 체중 이동은 공연 연출에서만 적용된다. 이때의 어깨 위치로 팔꿈치 이동량을 잰다.
  const mode = stage.direction?.expression?.seatedJazz ? { directed: true, ceremony: true } : undefined;
  test(slug + ' hand motion at 60 Hz', () => {
    test.setTimeout(240000);
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const man = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression ?? stage.expression,
      stage.comic,
    );
    man.root.position.set(-0.03, 0, 0.44);
    const pads = fingertipPads(man);
    const wrists = ['handL', 'handR'].map((name) => man.root.getObjectByName(name));
    const elbows = ['foreL', 'foreR'].map((name) => man.root.getObjectByName(name));
    const legato = wrists.map((_, hand) => {
      const notes = piece.notes.filter((n) => n.hand === hand);
      const starts = [...new Set(notes.map((n) => n.t))];
      return notes.flatMap((n) => {
        const on = starts.find((start) => start > n.t && start >= n.up - 1e-9);
        return on !== undefined && on - n.up <= 0.100001 ? [[n.up - 1 / 60, on + 1 / 60]] : [];
      });
    });
    let previous = [],
      velocity = [],
      acceleration = [],
      prevElbows = [],
      prevElbowStep = [];
    const acc = [];
    const heights = pads.map(() => []);
    const m = {
      speed: 0,
      accel: 0,
      jerk: 0,
      p99: 0,
      tip: 0,
      over15: 0,
      over25: 0,
      elbow: 0,
      elbowD2: 0,
      elbowOver4: 0,
      legato: 0,
      time: 0,
      hand: 0,
    };
    for (let frame = 0; frame <= piece.length * 60; frame++) {
      const t = frame / 60;
      man.update(t, 1 / 60, 0, 1, mode);
      man.root.updateMatrixWorld(true);
      const points = [
        ...wrists.map((b) => b.getWorldPosition(new Vector3())),
        ...pads.map((p) => new Vector3(0, p.length, 0).applyMatrix4(p.bone.matrixWorld)),
      ];
      pads.forEach((_, i) => heights[i].push(points[i + 2].y));
      const elbowPoints = elbows.map((b) => b.getWorldPosition(new Vector3()));
      const elbowStep = [];
      for (let i = 0; prevElbows.length && i < elbowPoints.length; i++) {
        const step = elbowPoints[i].clone().sub(prevElbows[i]);
        elbowStep[i] = step;
        m.elbow = Math.max(m.elbow, step.length() * 1000);
        if (prevElbowStep[i]) {
          const d2 = step.clone().sub(prevElbowStep[i]).length() * 1000;
          m.elbowD2 = Math.max(m.elbowD2, d2);
          if (d2 > 4) m.elbowOver4++;
        }
      }
      prevElbows = elbowPoints;
      prevElbowStep = elbowStep;
      const v = [],
        a = [];
      for (let i = 0; previous.length && i < points.length; i++) {
        const step = points[i].clone().sub(previous[i]);
        if (i >= 2) {
          const mm = step.length() * 1000;
          m.tip = Math.max(m.tip, mm);
          if (mm > 15) m.over15++;
          if (mm > 25) m.over25++;
          continue;
        }
        v[i] = step.multiplyScalar(60);
        m.speed = Math.max(m.speed, v[i].length());
        if (!velocity[i]) continue;
        a[i] = v[i].clone().sub(velocity[i]).multiplyScalar(60);
        const magnitude = a[i].length();
        acc.push(magnitude);
        if (magnitude > m.accel) {
          m.accel = magnitude;
          m.accelTime = t;
          m.accelHand = i;
        }
        if (acceleration[i]) m.jerk = Math.max(m.jerk, a[i].clone().sub(acceleration[i]).length() * 60);
        if (magnitude > m.legato && legato[i].some(([lo, hi]) => lo <= t && t <= hi)) {
          Object.assign(m, { legato: magnitude, time: t, hand: i });
        }
      }
      previous = points;
      velocity = v;
      acceleration = a;
    }
    man.dispose();
    acc.sort((a, b) => a - b);
    m.p99 = acc[Math.ceil(acc.length * 0.99) - 1];
    console.log('MOTION', slug, JSON.stringify(m));
    const bounds = (piece.reviewed ? reviewed : automatic)[slug];
    for (const [i, metric] of ['speed', 'accel', 'p99', 'tip', 'over15', 'over25', 'elbow', 'elbowD2', 'elbowOver4'].entries()) {
      expect(m[metric], slug + ' ' + metric).toBeLessThanOrEqual(bounds[i]);
    }
    expect(m.elbow, slug + ' elbow < 100 mm').toBeLessThan(100);

    // 센 음이 약한 음보다 빠르게 내려온다(#209). 세기 상·하위 25%에서 손끝 최대 하강 속도(m/s)의 중앙값을 견준다.
    // 판정은 닿기 전 100ms로 한다. 이슈의 구간(닿은 뒤 25ms 포함)에는 세기와 무관한 건반의 눌림이 섞여 함께 출력만 한다.
    const sorted = piece.notes.map((n) => n.v).sort((x, y) => x - y);
    const [weak, strong] = [0.25, 0.75].map((p) => sorted[Math.floor(p * sorted.length)]);
    const fall = (pick, until) => {
      const list = piece.notes.filter((n) => n.t > 0.3 && pick(n.v)).map((n) => {
        const y = heights[pads.findIndex((p) => p.hand === n.hand && p.finger === n.finger)];
        const at = (t) => { const k = Math.floor(t * 60); return y[k] + (y[k + 1] - y[k]) * (t * 60 - k); };
        let speed = 0;
        for (let s = -0.09; s <= until + 1e-9; s += 0.01) speed = Math.max(speed, (at(n.t + s - 0.01) - at(n.t + s)) / 0.01);
        return speed;
      }).sort((x, y) => x - y);
      return list[Math.floor(list.length / 2)];
    };
    const [soft, loud] = [(v) => v <= weak, (v) => v >= strong];
    const before = { soft: fall(soft, 0), loud: fall(loud, 0) };
    console.log('FALL', slug, JSON.stringify({ before, withKey: { soft: fall(soft, 0.025), loud: fall(loud, 0.025) } }));
    expect(before.loud, slug + ' 닿기 전 하강 속도').toBeGreaterThan(before.soft);
  });

  test(slug + ' elbow motion at 15 Hz', () => {
    test.setTimeout(120000);
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const man = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression ?? stage.expression,
      stage.comic,
    );
    man.root.position.set(-0.03, 0, 0.44);
    const elbows = ['foreL', 'foreR'].map((name) => man.root.getObjectByName(name));
    let prevElbows = [],
      prevStep = [];
    let elbow = 0,
      elbowD2 = 0;
    for (let frame = 0; frame <= piece.length * 15; frame++) {
      const t = frame / 15;
      man.update(t, 1 / 15, 0, 1, mode);
      man.root.updateMatrixWorld(true);
      const cur = elbows.map((b) => b.getWorldPosition(new Vector3()));
      const step = [];
      for (let i = 0; prevElbows.length && i < cur.length; i++) {
        step[i] = cur[i].clone().sub(prevElbows[i]);
        elbow = Math.max(elbow, step[i].length() * 1000);
        if (prevStep[i]) elbowD2 = Math.max(elbowD2, step[i].clone().sub(prevStep[i]).length() * 1000);
      }
      prevElbows = cur;
      prevStep = step;
    }
    man.dispose();
    console.log('ELBOW15', slug, JSON.stringify({ elbow, elbowD2 }));
    const [maxStep, maxD2] = elbow15Hz[slug];
    expect(elbow, slug + ' 15Hz elbow').toBeLessThanOrEqual(maxStep);
    expect(elbow, slug + ' 15Hz elbow < 100 mm').toBeLessThan(100);
    expect(elbowD2, slug + ' 15Hz elbowD2').toBeLessThanOrEqual(maxD2);
  });
}
