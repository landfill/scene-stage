import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pianoSound } from '../src/works/piano-recital/sound-choice.ts';
import { Piano } from '../src/works/piano-recital/audio.ts';
import { readPiece, pedalAt, pedalTransitions } from '../src/works/piano-recital/piece.ts';
import { LEAD, TAIL } from '../src/works/piano-recital/stage-score.ts';

const piece = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/slow-afternoon-waltz.json', import.meta.url))));
const bankPath = '/piano/knight.bin';
const digest = bytes => createHash('sha256').update(new Uint8Array(bytes)).digest('hex');

// 계산 검사는 빌드 전에 실행되므로 그랜드 표본은 원본 묶음에서 한 번씩 읽는다.
const samples = new Map();
function asset(path) {
  if (path === bankPath) return readFileSync(new URL('../public' + bankPath, import.meta.url));
  const match = /^\/media\/piano\/(\d+\.mp3)$/.exec(path);
  assert.ok(match, `예상하지 못한 음원 요청: ${path}`);
  if (!samples.has(path)) {
    samples.set(path, execFileSync('tar', ['-xOf', 'integration/sources/clairkeys-piano.tar.gz',
      `clairkeys-piano/samples/${match[1]}`]));
  }
  return samples.get(path);
}

// 실제 묶음에서 표본을 식별한다. 재생기가 어떤 순서로 디코딩하는지는 관계없다.
function sampleNames() {
  const bank = asset(bankPath);
  let offset = 4 + bank.readUInt32LE();
  const names = new Map();
  for (const [name, size] of JSON.parse(bank.toString('utf8', 4, offset))) {
    names.set(digest(bank.subarray(offset, offset + size)), name);
    offset += size;
  }
  assert.equal(offset, bank.length);
  assert.equal(names.size, 37);
  return names;
}

// 디코더와 오디오 시계만 대신하고 실제 Piano의 예약·취소를 표본별로 기록한다.
async function setup(voice, missing = false) {
  const names = sampleNames(), requests = [], sources = [];
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect: next => next, disconnect() {} });
  let wet;
  const ac = {
    currentTime: 0, sampleRate: 48000,
    createGain: () => ({ ...node(), gain: param() }),
    createConvolver: () => ({ ...node(), connect(channel) { wet = channel.gain; return channel; } }),
    createDynamicsCompressor: () => ({ ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createBuffer: (_, length) => ({ getChannelData: () => new Float32Array(length) }),
    decodeAudioData: async bytes => ({ name: names.get(digest(bytes)) ?? 'grand', duration: 8 }),
    createBufferSource: () => ({
      ...node(), playbackRate: param(),
      start(when, offset = 0) { this.when = when; this.offset = offset; sources.push(this); },
      stop(end) { this.end = end; },
    }),
  };
  const fetch = globalThis.fetch;
  try {
    globalThis.fetch = async path => {
      requests.push(path);
      if (missing && path === bankPath) return new Response('', { status: 404 });
      return new Response(asset(path));
    };
    const piano = new Piano(ac, node(), piece, LEAD, () => {}, voice);
    await piano.ready;
    return { ac, piano, sources, requests, reverb: wet?.value ?? 0 };
  } finally {
    globalThis.fetch = fetch;
  }
}

const event = (t, name, rate = 1) => [Math.round(t * 1e6), name, Math.round(rate * 1e6)];
function expected(notes) {
  const events = [];
  for (const n of notes) {
    const pitch = step => 29 + step * Math.round((n.midi - 29) / step);
    const rate = root => 2 ** ((n.midi - root) / 12);
    events.push(event(n.t, `v${n.v < .60 ? 1 : 2}-${pitch(4)}`, rate(pitch(4))));
    events.push(event(n.up, 'r-' + pitch(8), rate(pitch(8))));
  }
  for (const e of pedalTransitions(piece)) events.push(event(e.t, e.down ? 'pedal-on' : 'pedal-off'));
  return events;
}

function collect({ piano, ac, sources }, until) {
  const start = piano.now() - LEAD, wall = ac.currentTime;
  while (piano.now() < LEAD + until) {
    ac.currentTime += .1;
    piano.pump();
  }
  return sources.filter(s => !(s.end <= s.when) && !s.offset)
    .map(s => event(start + (s.when - wall) * piano.rate, s.buffer.name, s.playbackRate.value));
}

test('Knight 묶음 하나로 왈츠 671음의 녹음 강약·음높이·타건·건반 복귀·페달 시각을 유지한다', async () => {
  const rig = await setup('upright');
  assert.deepEqual(rig.requests, [bankPath]);
  assert.ok(rig.reverb > 0);
  assert.equal(piece.notes.length, 671);
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const pedals = pedalTransitions(piece);
  assert.equal(pedals.length, piece.lifts.length * 2);
  for (const { t, down } of pedals) {
    assert.equal(pedalAt(piece, t - .0001, last), Number(!down));
    assert.equal(pedalAt(piece, t + .0001, last), Number(down));
  }
  rig.piano.start(0);
  assert.deepEqual(collect(rig, piece.length + TAIL).sort(), expected(piece.notes).sort());
  rig.piano.dispose();
});

test('탐색 후 반속으로 왼손만 들으면 예약된 오른손과 건반 해제음도 사라지고 페달은 이어진다', async () => {
  const rig = await setup('upright-dry');
  assert.equal(rig.reverb, 0);
  const { piano, ac } = rig;
  // 첫 음을 뗀 지 20ms 된 자리로 옮기면 시작 대기 50ms 안에서도 지난 해제음을 되풀이하지 않는다.
  const afterLift = LEAD + piece.notes[0].up + .02;
  piano.start(afterLift);
  assert.ok(rig.sources.every(s => s.when >= .05), '탐색 후 잔향이 오디오 시계보다 앞서지 않는다');
  piano.setHands('right');
  piano.setHands('both');
  piano.setRate(.75);
  piano.pause();
  assert.equal(piano.now(), afterLift, '시작 대기 중 속도를 바꾸거나 멈춰도 위치가 되돌아가면 안 된다');
  assert.ok(rig.sources.some(s => s.offset > 0), '페달이 잡고 있는 첫 음은 이어야 한다');
  assert.ok(!rig.sources.some(s => s.buffer.name.startsWith('r-')), '이미 뗀 건반 소리가 다시 예약됨');
  piano.setRate(1);
  piano.start(LEAD + 41.85);
  const beforeSeek = rig.sources.filter(s => s.when > .05);
  assert.ok(beforeSeek.length);
  piano.park(LEAD + 43.99);
  assert.ok(beforeSeek.every(s => s.end <= s.when), '탐색 전 예약이 남음');
  ac.currentTime = .05;
  piano.setRate(.5);
  piano.setHands('left');
  const span = ([us]) => us >= 44e6 && us < 46e6;
  assert.deepEqual(collect(rig, 46).filter(span).sort(), expected(piece.notes.filter(n => !n.hand)).filter(span).sort());
  piano.dispose();
});

test('기본 그랜드의 요청을 늘리지 않고 Knight가 없으면 같은 그랜드로 재생한다', async () => {
  const grand = await setup();
  const fallback = await setup('upright', true);
  assert.equal(grand.requests.length, 19);
  assert.ok(grand.requests.every(s => /^\/media\/piano\/\d+\.mp3$/.test(s)));
  assert.deepEqual(fallback.requests, [bankPath, ...grand.requests]);
  assert.equal(fallback.reverb, grand.reverb);
  for (const rig of [grand, fallback]) rig.piano.start(0);
  assert.deepEqual(collect(fallback, 5), collect(grand, 5));
  assert.ok(grand.sources.length > 0);
  assert.ok(asset(bankPath).length <= grand.requests.reduce((size, path) => size + asset(path).length, 0));
  grand.piano.dispose();
  fallback.piano.dispose();
});

test('업라이트는 왈츠에 명시적으로 고를 때만 사용한다', () => {
  const options = new URLSearchParams('piano=upright');
  assert.equal(pianoSound('la-rue-des-souvenirs', options), 'grand');
  assert.equal(pianoSound('slow-afternoon-waltz', options), 'upright');
  assert.equal(pianoSound('slow-afternoon-waltz', new URLSearchParams()), 'grand');
  options.set('piano', 'other');
  assert.equal(pianoSound('slow-afternoon-waltz', options), 'grand');
});
