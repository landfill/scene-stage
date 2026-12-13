// 두상과 표정의 실제 정점 좌표를 검사한다. 브라우저나 GPU가 필요하지 않다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { compileDirection, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

function fixture(slug) {
  const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
  const stage = STAGING[slug];
  const expression = compileDirection(piece, stage).expression;
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, false, undefined, undefined, expression, stage.comic);
  man.root.position.set(-0.03, 0, 0.44);
  const vertices = name => man.root.getObjectByName(name).geometry.getAttribute('position').array.slice();
  const at = (t, opts) => {
    man.update(t, 1 / 60, restAt(t, last, expression), visualPedalAt(piece, t, last), opts);
    return { eyes: vertices('pianist-eyes'), details: vertices('pianist-expression') };
  };
  return { piece, last, vertices, at, dispose() { man.dispose(); mats.dispose(); } };
}

function motion(a, b, minY, maxY) {
  let max = 0;
  for (let i = 1; i < a.length; i += 3) {
    if (a[i] < minY || a[i] > maxY) continue;
    max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}

test('일곱 곡의 얼굴과 머리카락이 구별되고 눈썹·입술은 악구와 들숨에 따라 움직인다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  const jaws = new Set(), fringes = new Set(), hairstyles = new Set();
  for (const slug of Object.keys(STAGING)) {
    const { piece, vertices, at, dispose } = fixture(slug);
    const face = vertices('pianist-face');
    const hair = vertices('hair');
    expect(face.every(Number.isFinite) && hair.every(Number.isFinite), slug).toBe(true);
    // 얼굴 너비와 턱 높이, 앞머리 좌표를 색과 무관하게 비교한다.
    let chin = Infinity, width = 0, fringe = Infinity, crown = -Infinity, hem = Infinity;
    for (let i = 1; i < face.length; i += 3) {
      chin = Math.min(chin, face[i]);
      if (face[i] < -0.07) width = Math.max(width, face[i - 1]);
    }
    for (let i = 2; i < hair.length; i += 3) {
      fringe = Math.min(fringe, hair[i]);
      crown = Math.max(crown, hair[i - 1]);
      hem = Math.min(hem, hair[i - 1]);
    }
    jaws.add([chin.toFixed(4), width.toFixed(4)].join('/'));
    fringes.add(fringe.toFixed(5));
    hairstyles.add([fringe, crown, hem].map(x => x.toFixed(5)).join('/'));
    const calm = at(0);
    const inhale = at(-1.14);
    const middle = at(piece.bars[3] + 0.1);
    expect(motion(calm.details, inhale.details, 0.015, 0.04), slug).toBeGreaterThan(0.002);
    expect(motion(calm.details, inhale.details, -0.08, -0.04), slug).toBeGreaterThan(0.001);
    expect(middle.eyes.every(Number.isFinite) && middle.details.every(Number.isFinite), slug).toBe(true);
    at(0);
    const seek = at(piece.bars[3] + 0.1);
    expect(middle.details.every((x, i) => x === seek.details[i]), slug).toBe(true);
    expect(middle.eyes.every((x, i) => x === seek.eyes[i]), slug).toBe(true);
    dispose();
  }
  expect(jaws.size).toBe(7);
  expect(hairstyles.size).toBe(7);
  expect(fringes.size).toBeGreaterThanOrEqual(6);
});

test('절정과 여운의 표정을 구분하고 입퇴장·동작 줄이기·따라 치기에서 눈꺼풀을 복원한다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  const { last, at, dispose } = fixture('after-the-rain-corridor');
  const neutral = at(0);
  const closed = at(-0.84);
  const effort = at(50.5);
  const bow = at(last + 3.6, { ceremony: true });
  expect(motion(effort.details, bow.details, 0.015, 0.04)).toBeGreaterThan(0.003);
  expect(motion(effort.details, bow.details, -0.08, -0.04)).toBeGreaterThan(0.001);
  expect(motion(closed.eyes, bow.eyes, 0, 0.03)).toBeGreaterThan(0.003);
  expect(at(-2.95, { ceremony: true }).eyes).toEqual(neutral.eyes);
  for (const opts of [{ plain: true }, { reducedMotion: true }]) {
    expect(at(50.5, opts)).toEqual(neutral);
    expect(at(last + 1.5, { ...opts, ceremony: true })).toEqual(neutral);
    expect(at(-2.95, opts)).toEqual(neutral);
  }
  dispose();
});
