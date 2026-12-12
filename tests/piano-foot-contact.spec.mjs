// 발과 페달은 같은 곡 시각을 쓴다. 눈에 보이는 밑창과 굽이 실제로 닿는지 메시에서 확인한다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Box3, Raycaster, Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { damperTip } from '../src/works/piano-recital/piano.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

function load(slug) {
  return readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
}

test('댐퍼와 발을 부드럽게 움직여도 MIDI에서 떼어 둔 구간과 페달 갈이의 최저점은 유지된다', ({ isMobile }) => {
  test.skip(isMobile, '곡 시각 단위 검사');
  const piece = load('after-the-rain-corridor');
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const depth = t => visualPedalAt(piece, t, last);
  expect(depth(35.5)).toBe(1);
  expect(depth(36.105)).toBeGreaterThan(0);
  expect(depth(36.105)).toBeLessThan(1);
  expect(depth(36.136)).toBe(0);
  expect(depth(38.860)).toBe(0);
  expect(depth(38.906)).toBeGreaterThan(0);
  expect(depth(38.906)).toBeLessThan(1);
  expect(depth(39.5)).toBe(1);
  expect(depth(last + 1)).toBe(0);
  for (const slug of Object.keys(STAGING)) {
    const p = load(slug);
    const end = Math.max(...p.notes.map(n => n.t + n.d));
    const at = t => visualPedalAt(p, t, end);
    let largest = 0;
    for (let i = -1; i < (end + 2) * 60; i++) largest = Math.max(largest, Math.abs(at(i / 60) - at((i + 1) / 60)));
    expect(largest, slug).toBeLessThan(0.4);
    for (const lift of p.lifts) expect(at(lift), slug).toBe(0);
  }
});

test('페달 전 구간에서 굽은 마루에 고정되고 발볼이 댐퍼 윗모서리에 닿는다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  for (const slug of ['la-rue-des-souvenirs', 'slow-afternoon-waltz']) {
    const stage = STAGING[slug], mats = new Materials();
    const man = new Pianist(stage.look, mats, load(slug), false, undefined, undefined, stage.direction?.expression ?? stage.expression, stage.comic);
    man.root.position.set(-0.03, 0, 0.44);
    const shoe = man.root.getObjectByName('footR').children[0];
    const left = man.root.getObjectByName('footL').children[0];
    const up = new Vector3(0, 1, 0);
    const heel = new Vector3();
    for (const v of [0, 0.25, 0.5, 0.75, 1, 0.5, 0]) {
      man.update(35.5, 1 / 60, 0, v);
      man.root.updateMatrixWorld(true);
      for (const foot of [left, shoe]) expect(Math.abs(new Box3().setFromObject(foot, true).min.y)).toBeLessThan(0.0001);
      const back = new Vector3(0, -0.031, -0.066).applyMatrix4(shoe.matrixWorld);
      if (v === 0) heel.copy(back);
      expect(back.distanceTo(heel)).toBeLessThan(0.0001);
      const tip = damperTip(v);
      // 이전 검수와 같은 5mm 격자 175곳에서 관통도 검사한다. 가장 바깥쪽 격자는 실제 끝보다 5mm 안쪽이다.
      let minGap = Infinity;
      for (let i = -3; i <= 3; i++) for (let j = 1; j <= 25; j++) {
        const angle = 0.12 * v, d = j * 0.005;
        const y = 0.07 + 0.006 * Math.cos(angle) - d * Math.sin(angle);
        const z = -0.42 + 0.006 * Math.sin(angle) + d * Math.cos(angle);
        const ray = new Raycaster(new Vector3(0.06 + i * 0.005, 0, z), up);
        const hit = ray.intersectObject(shoe, false)[0];
        if (hit) minGap = Math.min(minGap, hit.point.y - y);
      }
      expect(minGap).toBeGreaterThanOrEqual(0);
      expect(minGap).toBeLessThan(0.002);
      for (const dx of [-0.015, 0, 0.015]) {
        const ray = new Raycaster(new Vector3(tip.x + dx, 0, tip.z), up);
        const hit = ray.intersectObject(shoe, false)[0];
        expect(Math.abs(hit.point.y - tip.y), slug).toBeLessThan(0.0001);
      }
    }
    man.dispose();
    mats.dispose();
  }
});
