import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { HandPath } from '../src/works/piano-recital/hand-path.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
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

// Bounds for rendered joints: [speed, accel, p99, tip, over15, over25, elbow, elbowOver4].
const reviewed = {
  'window-light': [1.43, 53, 18.3, 42, 2650, 165, 24, 135],
  'sunlight-in-the-fold': [1.75, 58, 20, 51, 3000, 407, 26, 215],
  'la-lampe': [1.87, 34, 24.8, 41, 4250, 1500, 28, 455],
  'evening-chorale': [1.52, 54, 10, 41, 172, 32, 19, 12],
};
const automatic = {
  'slow-afternoon-waltz': [19.85, 1192, 498, 342, 2550, 1510, 32, 260],
  'la-rue-des-souvenirs': [12.91, 775, 68, 207, 4950, 1850, 48, 150],
};

for (const [slug, stage] of Object.entries(STAGING)) {
  test(slug + ' hand motion at 60 Hz', () => {
    test.setTimeout(240000);
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const man = new Pianist(stage.look, new Materials(), piece, false);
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
      man.update(t, 1 / 60, 0, 1);
      man.root.updateMatrixWorld(true);
      const points = [
        ...wrists.map((b) => b.getWorldPosition(new Vector3())),
        ...pads.map((p) => new Vector3(0, p.length, 0).applyMatrix4(p.bone.matrixWorld)),
      ];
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
    for (const [i, metric] of ['speed', 'accel', 'p99', 'tip', 'over15', 'over25', 'elbow', 'elbowOver4'].entries()) {
      expect(m[metric], slug + ' ' + metric).toBeLessThanOrEqual(bounds[i]);
    }
    expect(m.elbow, slug + ' elbow < 100 mm').toBeLessThan(100);
  });
}
