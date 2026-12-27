import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { HandPath, nearBlackKeys, pressDepth } from '../src/works/piano-recital/hand-path.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { isBlack } from '../src/works/piano-recital/piano.ts';
import keyPoses from '../src/works/piano-recital/data/hands/key-poses.json' with { type: 'json' };

// #209 3번: 손끝이 건반 앞끝에서 얼마나 안쪽을 누르는지가 손가락 길이와 화음 모양을 따른다.
const median = (values) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const note = (midi, finger, hand = 1) => ({ t: 0, up: 1, d: 1, v: 0.8, midi, finger, hand });

test('누르는 깊이: 긴 손가락은 깊게, 새끼와 엄지는 얕게, 검은건반이 섞인 화음은 흰건반도 안으로 @unit', () => {
  for (const hand of [0, 1]) {
    const alone = [0, 1, 2, 3, 4].map((finger) => -pressDepth(note(60, finger, hand), hand, false));
    // 가운뎃손가락 > 검지 > 약지 > 새끼 > 엄지 (mm, 건반 앞끝부터)
    expect(alone[2]).toBeGreaterThan(alone[1]);
    expect(alone[1]).toBeGreaterThan(alone[3]);
    expect(alone[3]).toBeGreaterThan(alone[4]);
    expect(alone[4]).toBeGreaterThan(alone[0]);
    expect(alone[2] - alone[4]).toBeGreaterThan(6);
    for (const finger of [0, 1, 2, 3, 4]) {
      const white = note(64, finger, hand);
      const mixed = -pressDepth(white, hand, true);
      expect(mixed).toBeGreaterThan(alone[finger] + 2);
      // 흰건반 앞쪽 접촉 구역(옆 검은건반의 앞끝 48mm)보다 안쪽을 목표로 삼지 않는다.
      expect(mixed).toBeLessThanOrEqual(42);
    }
    // 검은건반도 긴 손가락이 더 깊다.
    const black = [1, 2, 3, 4].map((finger) => -pressDepth(note(61, finger, hand), hand, true));
    expect(black[1]).toBeGreaterThan(black[3]);
    expect(Math.min(...black)).toBeGreaterThan(62);
  }
});

test('누르는 깊이: 흰건반을 누르는 동안 같은 손이 검은건반을 누르면 그 음 전체가 깊은 음이 된다 @unit', () => {
  const held = { ...note(60, 1), t: 0, up: 1 };
  const black = { ...note(63, 3), t: 0.5, up: 0.8 };
  const later = { ...note(64, 4), t: 1, up: 2 };
  const other = { ...note(61, 2, 0), t: 1.2, up: 1.5 };
  const deep = nearBlackKeys([held, black, later, other]);
  expect(deep.has(held)).toBe(true);
  expect(deep.has(black)).toBe(false);
  expect(deep.has(later)).toBe(false);
  // 엄지가 누르는 검은건반은 옆 흰건반을 안으로 끌지 않는다.
  const thumbBlack = { ...note(58, 0), t: 0, up: 1 };
  const index = { ...note(62, 1), t: 0, up: 2 };
  expect(nearBlackKeys([thumbBlack, index]).has(index)).toBe(false);
});

test('누르는 깊이: 아홉 곡의 구운 화음 자세에서 손가락별 깊이가 갈리고 검은건반이 섞이면 흰건반도 깊다 @unit', () => {
  const fingers = [[], [], [], [], []], mixed = [], plain = [];
  for (const slug of Object.keys(STAGING)) {
    const url = new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url);
    const piece = readPiece(JSON.parse(readFileSync(url)));
    for (const hand of [0, 1]) {
      const path = new HandPath(piece.notes, hand, piece.reviewed, () => { throw Error('missing baked chord'); }, keyPoses);
      for (const frame of path.frames) {
        const held = frame.targets.filter(Boolean);
        const withBlack = held.some((p) => isBlack(p.note.midi));
        for (const p of held) {
          if (isBlack(p.note.midi) || p.note.t !== frame.t) continue;
          const depth = -p.z * 1000;
          fingers[p.note.finger].push(depth);
          if (p.note.finger) (withBlack ? mixed : plain).push(depth);
        }
      }
    }
  }
  const m = fingers.map(median);
  console.log('흰건반 누르는 깊이 중앙값(mm, 엄지~새끼)', m.map((v) => v.toFixed(1)).join(' / '),
    '· 검은건반 섞임', median(mixed).toFixed(1), '· 흰건반만', median(plain).toFixed(1));
  expect(m[2]).toBeGreaterThan(m[1]);
  expect(m[1]).toBeGreaterThan(m[3]);
  expect(m[3]).toBeGreaterThan(m[4] + 4);
  expect(m[4]).toBeGreaterThan(m[0] + 3);
  expect(median(mixed)).toBeGreaterThan(median(plain) + 3);
});
