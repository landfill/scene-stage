import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { keyPressure, readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { autoKeyPressure } from '../src/works/piano-recital/piano.ts';
import { LEAD, TAIL } from '../src/works/piano-recital/stage-score.ts';

// 34e5286의 연주 이벤트와 60fps 건반·페달 트랙. 손가락 번호와 관절 자세는 바뀌어도 된다.
// 악보를 의도적으로 개정할 때만 해당 곡의 기준을 원본과 다시 대조한다.
const baseline = {
  'after-the-rain-corridor': ['03a7a4f88de542d94b52d17c', 'e691fd515c83684263241dfe'],
  'evening-chorale': ['46350d4de78d79513f7abd82', 'ea66cbd35d0805a06b3b9b6c'],
  'la-lampe': ['18a5677a4679595e8b31220e', '122de7f4233f0730fc2c60de'],
  'la-rue-des-souvenirs': ['5efc39f1c6e8bde3688e4f50', 'd402500385d1143c4e0667cd'],
  'slow-afternoon-waltz': ['1652a7856c6d152afe6f1e26', '378c86e7aa7b6d5f875592f5'],
  'sunlight-in-the-fold': ['09ee6617e1e07b81a14ef273', 'd35b160fc6bb0f9d1feac189'],
  'window-light': ['583a42b8128883c52c8569ca', 'ea49d03d016f4f856c1bbb74'],
};

const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 24);
const micro = x => Math.round(x * 1e6);

function performanceTrack(p) {
  // 굴린 화음의 실제 타건, 손을 뗀 순간, 페달로 이어진 음의 끝은 서로 다를 수 있다.
  const notes = p.notes.map(n => [n.midi, n.hand, ...[n.scoreT ?? n.t, n.t, n.d, n.up, n.ring, n.v].map(micro)]);
  return digest(JSON.stringify([LEAD, TAIL, p.length, p.bars, p.lifts, p.pedalUp, notes]));
}

function keyboardTrack(p) {
  const pressure = p.reviewed ? keyPressure : autoKeyPressure;
  const last = Math.max(...p.notes.map(n => n.t + n.d));
  const frames = Math.ceil((LEAD + p.length + TAIL) * 60);
  // 화면 순서로 88건반과 오른쪽 페달의 눌림을 0.01% 단위로 기록한다.
  const stride = 89 * 2;
  const track = Buffer.alloc(frames * stride);
  for (const n of p.notes) {
    assert.ok(n.midi >= 21 && n.midi <= 108);
    assert.ok(pressure(n, n.t + .016) > .95, `MIDI ${n.midi}, ${n.t}s 타건 후 16ms 안에 눌리지 않음`);
    const end = Math.ceil((LEAD + n.up + .04) * 60);
    for (let f = Math.floor((LEAD + n.t - .03) * 60); f <= end; f++) {
      const i = f * stride + (n.midi - 21) * 2;
      const value = Math.round(pressure(n, f / 60 - LEAD) * 10000);
      if (value > track.readUInt16LE(i)) track.writeUInt16LE(value, i);
    }
  }
  for (let f = 0; f < frames; f++) {
    const depth = visualPedalAt(p, f / 60 - LEAD, last);
    track.writeUInt16LE(Math.round(depth * 10000), f * stride + 88 * 2);
  }
  return digest(track);
}

for (const [slug, [events, keys]] of Object.entries(baseline)) {
  test(slug + ' 운지 변경 후에도 타건·해제·셈여림과 건반·페달 영상 시각을 유지한다', () => {
    const url = new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url);
    const p = readPiece(JSON.parse(readFileSync(url, 'utf8')));
    assert.equal(performanceTrack(p), events, '음높이·손·타건·해제·울림·셈여림·페달 변경');
    assert.equal(keyboardTrack(p), keys, '60fps 건반 또는 페달 눌림 변경');
  });
}
