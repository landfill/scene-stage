import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Matrix4, Vector3 } from 'three';
import { digits } from '../src/works/piano-recital/hand-mesh.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { RestingFingers } from '../src/works/piano-recital/resting-fingers.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const load = (slug) =>
  readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
const seat = (stage, piece, restingFingers, touch) => {
  const expression = { ...(stage.direction?.expression ?? stage.expression), restingFingers, touch };
  const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, expression, stage.comic);
  man.root.position.set(-0.03, 0, 0.44);
  return man;
};
const names = ['L', 'R'].map((s) => digits[s].map((d) => d.segments.map((j) => j.name)));
const play = (man, t, dt) => {
  man.update(t, dt, 0, 1);
  man.root.updateMatrixWorld(true);
};
const bones = (man) => {
  const found = new Map();
  man.root.traverse((o) => o.isBone && found.set(o.name, o));
  return found;
};

/** from~to 사이에 이 손가락이 타건을 준비하거나(0.2초 전부터) 건반에서 떨어지는 중(0.15초 뒤까지)이 아닌가 */
const rests = (own, from, to) => !own.some((n) => n.t - 0.2 < to && n.up + 0.15 > from);

test('쉰 시간에는 준비와 해제에 조금이라도 걸친 구간을 넣지 않는다', { tag: '@unit' }, () => {
  const own = [{ t: 0.6, up: 1.04 }, { t: 2, up: 2.3 }];
  // 1.04초에 떼면 1.19초까지는 떨어지는 중이다.
  expect(rests(own, 1.1, 1.2)).toBe(false);
  expect(rests(own, 1.18, 1.28)).toBe(false);
  expect(rests(own, 1.2, 1.3)).toBe(true);
  // 2초의 타건은 1.8초부터 준비한다.
  expect(rests(own, 1.7, 1.8)).toBe(true);
  expect(rests(own, 1.75, 1.85)).toBe(false);
});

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
  const { restingFingers, touch } = stage.direction?.expression ?? stage.expression;

  test(slug + ' 쉬는 손가락이 살아 있고, 센 음을 더 높은 곳에서 치며, 누르는 손가락은 그대로다', { tag: '@unit' }, () => {
    test.setTimeout(120_000);
    expect(restingFingers).toBeGreaterThan(0);
    expect(touch).toBeGreaterThan(0);
    const piece = load(slug);
    const still = seat(stage, piece, 0, 0);
    const alive = seat(stage, piece, restingFingers, touch);
    const [a, b] = [bones(still), bones(alive)];
    // 곡 가운데 1분. 접촉·관절·이동 한도는 다른 검사가 전곡에서 본다.
    const F = 60, count = Math.min(60, piece.length - 4) * F;
    const from = Math.floor(((piece.length * F - count) / 2) / 6) * 6;
    const tip = new Vector3();
    const angles = { still: {}, alive: {} };
    const tracks = () => [0, 1].map(() => Array.from({ length: 5 }, () => []));
    const heights = { still: tracks(), alive: tracks() };
    let touched = 0;
    for (let k = 0; k <= count; k++) {
      const t = (from + k) / F;
      play(still, t, 1 / F);
      play(alive, t, 1 / F);
      for (const n of piece.notes) {
        if (n.t > t) break;
        if (t >= n.up) continue;
        for (const name of names[n.hand][n.finger]) if (!a.get(name).matrixWorld.equals(b.get(name).matrixWorld)) touched++;
      }
      for (const [hand, s] of ['L', 'R'].entries()) {
        for (const [key, set] of [['still', a], ['alive', b]]) {
          const inverse = new Matrix4().copy(set.get('hand' + s).matrixWorld).invert();
          for (let i = 1; i < 5; i++) {
            const e = inverse.clone().multiply(set.get(names[hand][i][0]).matrixWorld).elements;
            (angles[key][hand + '/' + i] ??= []).push((Math.atan2(e[6], e[5]) * 180) / Math.PI);
          }
        }
        for (const [key, set] of [['still', a], ['alive', b]]) for (const [i, digit] of digits[s].entries())
          heights[key][hand][i].push(tip.set(0, digit.segments[2].length, 0).applyMatrix4(set.get(digit.segments[2].name).matrixWorld).y * 1000);
      }
    }
    expect(touched, '누르는 손가락').toBe(0);

    // 앞뒤로 칠 음이 없는 손가락의 첫 관절이 100ms 동안 0.1°도 움직이지 않은 비율(#209)
    const frozen = (tracks) => {
      let idle = 0, stuck = 0;
      for (const [id, track] of Object.entries(tracks)) {
        const [hand, i] = id.split('/').map(Number);
        const own = piece.notes.filter((n) => n.hand === hand && n.finger === i);
        for (let k = 6; k < track.length; k += 6) {
          if (!rests(own, (from + k - 6) / F, (from + k) / F)) continue;
          const part = track.slice(k - 6, k + 1);
          idle++;
          if (Math.max(...part) - Math.min(...part) < 0.1) stuck++;
        }
      }
      return stuck / idle;
    };
    const share = { still: frozen(angles.still), alive: frozen(angles.alive) };

    // 닿기 180ms 전부터 닿을 때까지 손끝의 가장 높은 곳. 세기 하위 25%와 상위 25%의 중앙값을 견준다.
    const heard = piece.notes.filter((n) => n.t * F > from + 18 && n.t * F < from + count - 1);
    const sorted = heard.map((n) => n.v).sort((x, y) => x - y);
    const [weak, strong] = [0.25, 0.75].map((p) => sorted[Math.floor(p * sorted.length)]);
    const lift = (key, pick) => {
      const list = heard.filter((n) => pick(n.v)).map((n) => {
        const track = heights[key][n.hand][n.finger];
        const at = (t) => { const x = t * F - from, k = Math.floor(x); return track[k] + (track[k + 1] - track[k]) * (x - k); };
        return Math.max(...Array.from({ length: 19 }, (_, i) => at(n.t - 0.18 + i * 0.01))) - at(n.t);
      }).sort((x, y) => x - y);
      return list[Math.floor(list.length / 2)];
    };
    const height = Object.fromEntries(['still', 'alive'].map((key) => [key, { soft: lift(key, (v) => v <= weak), loud: lift(key, (v) => v >= strong) }]));
    console.log('RESTING', slug, JSON.stringify({ share, height }));
    expect(share.alive).toBeLessThan(0.3);
    expect(share.alive).toBeLessThan(share.still / 2);
    // 연타가 많은 곡은 약한 음을 낮게 준비할 틈이 적다. 그래도 강약의 차이는 이전 손동작보다 커야 한다.
    const contrast = ({ soft, loud }) => loud / soft;
    expect(contrast(height.alive)).toBeGreaterThan(1.1);
    expect(contrast(height.alive)).toBeGreaterThan(contrast(height.still));

    // 순차 재생과 바로 탐색한 자세가 같다.
    const jump = seat(stage, piece, restingFingers, touch);
    for (const part of [0.13, 0.41, 0.77]) {
      const t = piece.length * part;
      for (let k = 20; k >= 0; k--) play(alive, t - k / F, 1 / F);
      play(jump, t, 1 / F);
      const c = bones(jump);
      for (const name of names.flat(2)) expect(c.get(name).matrixWorld.elements, `${name} ${t}s`).toEqual(b.get(name).matrixWorld.elements);
    }
    for (const man of [still, alive, jump]) man.dispose();
  });
}
