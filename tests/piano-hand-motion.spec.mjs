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

// Bounds for rendered joints. Automatic fingering includes score-mandated
// same-finger leaps with no release interval, so it has separate envelopes.
const reviewed = {
  'window-light': [1.43, 53, 18.3, 42, 2650, 165],
  'sunlight-in-the-fold': [1.75, 58, 20, 51, 3000, 407],
  'la-lampe': [1.87, 34, 24.8, 41, 4250, 1500],
  'evening-chorale': [1.52, 54, 10, 41, 172, 32],
};
const automatic = {
  'slow-afternoon-waltz': [19.85, 1192, 498, 342, 2550, 1510],
  'la-rue-des-souvenirs': [12.91, 775, 68, 207, 4950, 1850],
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
      acceleration = [];
    const acc = [];
    const m = { speed: 0, accel: 0, jerk: 0, p99: 0, tip: 0, over15: 0, over25: 0, legato: 0, time: 0, hand: 0 };
    for (let frame = 0; frame <= piece.length * 60; frame++) {
      const t = frame / 60;
      man.update(t, 1 / 60, 0, 1);
      man.root.updateMatrixWorld(true);
      const points = [
        ...wrists.map((b) => b.getWorldPosition(new Vector3())),
        ...pads.map((p) => new Vector3(0, p.length, 0).applyMatrix4(p.bone.matrixWorld)),
      ];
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
    for (const [i, metric] of ['speed', 'accel', 'p99', 'tip', 'over15', 'over25'].entries()) {
      expect(m[metric], slug + ' ' + metric).toBeLessThanOrEqual(bounds[i]);
    }
  });
}
