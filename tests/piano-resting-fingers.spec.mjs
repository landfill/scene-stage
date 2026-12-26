import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Matrix4 } from 'three';
import { digits } from '../src/works/piano-recital/hand-mesh.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { RestingFingers } from '../src/works/piano-recital/resting-fingers.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const load = (slug) =>
  readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
const seat = (stage, piece, restingFingers) => {
  const expression = { ...(stage.direction?.expression ?? stage.expression), restingFingers };
  const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, expression, stage.comic);
  man.root.position.set(-0.03, 0, 0.44);
  return man;
};
const play = (man, t, dt) => {
  man.update(t, dt, 0, 1);
  man.root.updateMatrixWorld(true);
};
const bones = (man) => {
  const found = new Map();
  man.root.traverse((o) => o.isBone && found.set(o.name, o));
  return found;
};

test('쉬는 손가락은 옆 손가락을 따라 굽고, 다음 음 앞에서 들리며, 긴 음에서 풀린다', { tag: '@unit' }, () => {
  const note = (finger, t, up, v = 0.8) => ({ midi: 60 + finger, hand: 1, finger, t, up, v });
  const at = (notes, t, i) => new RestingFingers(notes, 1).sample(t)[i].mcp;
  // 가운뎃손가락이 칠 때 약손가락이 새끼손가락과 검지보다 더 끌려간다.
  const middle = [note(2, 1, 1.6)];
  expect(at(middle, 1.15, 3)).toBeGreaterThan(at(middle, 1.15, 4));
  expect(at(middle, 1.15, 3)).toBeGreaterThan(at(middle, 1.15, 1));
  expect(at(middle, 1.15, 1)).toBeGreaterThan(0);
  // 세게 칠수록 많이 끌려간다.
  expect(at([note(2, 1, 1.6, 1.2)], 1.15, 3)).toBeGreaterThan(at([note(2, 1, 1.6, 0.35)], 1.15, 3));
  // 자기 음이 다가오면 든다.
  expect(at([note(0, 0, 0.2), note(4, 2, 2.4)], 1.85, 4)).toBeLessThan(0);
  // 긴 음을 누르는 동안 천천히 내려온다.
  const long = [note(0, 0, 4), note(0, 6, 7)];
  expect(at(long, 2.4, 4)).toBeGreaterThan(at(long, 0.8, 4));
});

for (const [slug, stage] of Object.entries(STAGING)) {
  const amount = (stage.direction?.expression ?? stage.expression)?.restingFingers;
  if (!amount) continue;

  test(slug + ' 쉬는 손가락만 움직이고 타건·손목·팔은 그대로 둔다', { tag: '@unit' }, () => {
    test.setTimeout(120_000);
    const piece = load(slug);
    const still = seat(stage, piece, 0);
    const alive = seat(stage, piece, amount);
    const [a, b] = [bones(still), bones(alive)];
    const F = 60;
    const names = ['L', 'R'].map((s) => digits[s].map((d) => d.segments.map((j) => j.name)));
    const finger = new Set(names.flat(2));
    const angles = { still: {}, alive: {} };
    let touched = 0;
    for (let frame = 0; frame <= piece.length * F; frame++) {
      const t = frame / F;
      play(still, t, 1 / F);
      play(alive, t, 1 / F);
      const held = piece.notes.filter((n) => n.t <= t && t < n.up).flatMap((n) => names[n.hand][n.finger]);
      const fixed = [...a.keys()].filter((name) => !finger.has(name) || held.includes(name));
      for (const name of fixed) {
        if (!a.get(name).matrixWorld.equals(b.get(name).matrixWorld)) touched++;
      }
      for (const [key, set] of [['still', a], ['alive', b]]) {
        for (const [hand, s] of ['L', 'R'].entries()) {
          const inverse = new Matrix4().copy(set.get('hand' + s).matrixWorld).invert();
          for (let i = 1; i < 5; i++) {
            const e = inverse.clone().multiply(set.get(names[hand][i][0]).matrixWorld).elements;
            (angles[key][hand + '/' + i] ??= []).push((Math.atan2(e[6], e[5]) * 180) / Math.PI);
          }
        }
      }
    }
    expect(touched, '누르는 손가락과 나머지 뼈').toBe(0);

    // 앞뒤로 칠 음이 없는 손가락의 첫 관절이 100ms 동안 0.1°도 움직이지 않은 비율(#209)
    const frozen = (tracks) => {
      let idle = 0, stuck = 0;
      for (const [id, track] of Object.entries(tracks)) {
        const [hand, i] = id.split('/').map(Number);
        const own = piece.notes.filter((n) => n.hand === hand && n.finger === i);
        for (let k = 6; k < track.length; k += 6) {
          const t = k / F;
          if (own.some((n) => n.t - 0.2 < t && n.up + 0.15 > t)) continue;
          const part = track.slice(k - 6, k + 1);
          idle++;
          if (Math.max(...part) - Math.min(...part) < 0.1) stuck++;
        }
      }
      return stuck / idle;
    };
    const share = { still: frozen(angles.still), alive: frozen(angles.alive) };
    console.log('RESTING', slug, JSON.stringify(share));
    expect(share.alive).toBeLessThan(0.2);
    expect(share.alive).toBeLessThan(share.still / 3);

    // 순차 재생과 바로 탐색한 자세가 같다.
    const jump = seat(stage, piece, amount);
    for (const t of [12.35, 47.1, 88.6, piece.length - 9.25]) {
      for (let k = 30; k >= 0; k--) play(alive, t - k / F, 1 / F);
      play(jump, t, 1 / F);
      const c = bones(jump);
      for (const name of finger) expect(c.get(name).matrixWorld.elements, `${name} ${t}s`).toEqual(b.get(name).matrixWorld.elements);
    }
    for (const man of [still, alive, jump]) man.dispose();
  });
}
