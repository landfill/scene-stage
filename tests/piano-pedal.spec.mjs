// 피아노 독주회의 페달 상태(#146 리뷰): MIDI가 페달을 뗀 채 두는 구간(pedalUp)에서 건반을 놓은 음은 바로 사그라들고,
// 무대 연주자의 오른발도 그 구간에서 뗀 채 있다. 브라우저 없이 곡 데이터만 읽어 확인한다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { pedalAt, pedalUpAt, readPiece } from '../src/works/piano-recital/piece.ts';

const raw = (slug) => JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url)));

test('비가 그친 복도: 페달을 뗀 구간에서 놓은 음은 놓을 때 끝나고, 마지막 화음 앞의 음이 그 화음으로 번지지 않는다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const data = raw('after-the-rain-corridor');
  const P = readPiece(data);
  // 원본 MIDI: CC64가 69.136초에 꺼진 뒤 곡 끝까지 다시 켜지지 않는다
  expect(data.pedalUp.at(-1)).toEqual([69.136, null]);
  expect(pedalUpAt(P.pedalUp, 75)).toBe(true);

  for (const n of P.notes) {
    const end = n.t + n.d;
    if (pedalUpAt(P.pedalUp, end)) expect(n.ring, `${n.midi} @${n.t}`).toBeCloseTo(end, 6);
  }
  // 리뷰의 재현: 35마디 오른손 F(65)는 72.476초에 놓고, 그 뒤로 울리지 않는다
  const f = P.notes.find((n) => n.midi === 65 && n.hand === 1 && n.t > 69 && n.t < 72.4);
  expect(f).toBeTruthy();
  expect(f.ring).toBeLessThanOrEqual(72.476 + 1e-6);
  // 마지막 화음(72.476초)보다 먼저 친 음은 모두 그 화음 전에 사그라든다
  const last = Math.max(...P.notes.map((n) => n.t));
  for (const n of P.notes.filter((n) => n.t < last - 1e-6)) expect(n.ring, `${n.midi} @${n.t}`).toBeLessThanOrEqual(last + 1e-6);
});

test('비가 그친 복도: 연주자의 오른발은 페달을 떼어 두는 구간에서 뗀 채, 그 밖에서는 밟고 있다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const P = readPiece(raw('after-the-rain-corridor'));
  const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
  for (const [a, b] of P.pedalUp) {
    const end = Math.min(b, lastNote + 1.5);
    for (let m = a + 0.01; m < end; m += 0.05) expect(pedalAt(P, m, lastNote), `${m.toFixed(2)}초`).toBe(0);
  }
  // 19마디(36.136~38.864초 뗀 채)의 앞뒤는 밟고 있다
  expect(pedalAt(P, 35.5, lastNote)).toBe(1);
  expect(pedalAt(P, 39.5, lastNote)).toBe(1);
});

test('페달 구간이 없는 곡은 그대로: 떼어 두는 구간이 비어 있고 발은 갈이 순간에만 뗀다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const P = readPiece(raw('la-rue-des-souvenirs'));
  expect(P.pedalUp).toEqual([]);
  const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
  const l = P.lifts[3];
  expect(pedalAt(P, l, lastNote)).toBe(0);
  expect(pedalAt(P, l + 0.5, lastNote)).toBe(1);
});
