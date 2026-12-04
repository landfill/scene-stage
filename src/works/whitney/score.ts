// 악보 / 타임라인 데이터. 모든 음악은 여기서 "코드"로 정의된다.
// 멜로디는 원곡을 옮긴 것이 아니라, 발라드의 분위기(무반주 인트로 → 잔잔한 벌스 → 전조되는 클라이맥스)를
// 참고해 새로 작곡한 워드리스 선율이다.
// (아카이브: 위 내장 자작 악보(buildScore)는 원본의 ?midi=off 에 해당한다. 기본 재생은 원본처럼 아래 MIDI 모드다)

import { buildMidiScore } from './midiscore';
// 원본 song.mid 에서 가사 메타 이벤트(FF 05)만 뺀 사본. 음표·템포·화음 기호는 그대로라 연주는 원본과 같다
import songMid from './song.mid?inline';
// 원본 채보. 도입부(MIDI 에 없는 원곡 벌스 1절)의 음 시작 시각(박자)을 여기서 가져온다
import melody from './melody.json';

// 아카이브: 음절 형식만 남긴다(원본은 singing.ts). 가사 음절 합성(?sing=on)은 옮기지 않았다.
export interface Syl { on: string[]; v: string; co: string[] }

// 모음별 입 벌림 정도 (가수 입 모양에 쓰인다)
const VOWEL_OPEN: Record<string, number> = { i: 0.35, I: 0.45, E: 0.6, ae: 0.95, A: 1, O: 0.85, U: 0.4, u: 0.3, V: 0.75, '@': 0.6, hum: 0.15, ei: 0.6, ai: 1, ou: 0.85, au: 0.95, oi: 0.85 };

export const BPM = 66;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;
export const BARS = 75;
export const DURATION = BARS * BAR; // 마지막 마디 끝
export const END = DURATION + 5; // 여운까지

export type Kind =
  | 'piano' | 'strings' | 'bass' | 'voice' | 'kick' | 'snare'
  | 'shaker' | 'crash' | 'chime' | 'tom' | 'drone'
  | 'pluck' | 'epiano' | 'lead' | 'hat' | 'ride';

export interface Ev {
  t: number;
  kind: Kind;
  midi?: number[];
  dur: number;
  vel: number;
  vowel?: number;
  prev?: number;
  syl?: Syl;
  /** 음색 변형 (lead: 0 바이올린 1 색소폰 2 찬앵기타 / pluck: 0 스틸 1 클린 / hat: 0 닫힘 1 열림) */
  tim?: number;
  /** 스트링 어택(초) */
  att?: number;
}
export interface VNote { t: number; dur: number; midi: number; vel: number; layer: number; shape?: number }
export interface PNote { t: number; dur: number; midi: number; vel: number }

export interface Section { name: string; a: number; b: number; shift: number; inten: number }
export const SECTIONS: Section[] = [
  { name: 'intro', a: 0, b: 12, shift: 0, inten: 0.2 }, // 무반주 벌스
  { name: 'chorus1', a: 12, b: 20, shift: 0, inten: 0.75 },
  { name: 'verseB', a: 20, b: 29, shift: 0, inten: 0.5 },
  { name: 'chorus1', a: 29, b: 36, shift: 0, inten: 0.8 },
  { name: 'inst', a: 36, b: 43, shift: 0, inten: 0.5 },
  { name: 'verseB', a: 43, b: 52, shift: 0, inten: 0.55 },
  { name: 'chorus2', a: 52, b: 72, shift: 2, inten: 1.0 }, // 전조 후렴
  { name: 'outro', a: 72, b: 75, shift: 2, inten: 0.22 },
];

const KEY_ROOT = 57; // A3
const HUM_END = 36.0; // 무반주 도입부의 허밍이 끝나는 시각(초)
const INTRO_BAND_BAR = 10; // 이 마디(≈36.4초)부터 허밍 없이 반주가 들어온다

// 아카이브: 채보를 합성 보컬이 부르는 실험 옵션(?melody=on)·가사 음절 합성(?sing=on)·원곡 가사(lyrics.local.ts)는 옮기지 않았다.
// (채보 melody.json 은 아래 MIDI 모드의 도입부 박자에만 쓴다)
export const MELODY_ON = false;
const OVERRIDE = null as number[][] | null;

type Q = 'maj' | 'min';
interface Chord { r: number; q: Q; bass?: number }
const I: Chord = { r: 0, q: 'maj' };
const vi: Chord = { r: 9, q: 'min' };
const IV: Chord = { r: 5, q: 'maj' };
const V: Chord = { r: 7, q: 'maj' };
const I3: Chord = { r: 0, q: 'maj', bass: 4 };
const V3: Chord = { r: 7, q: 'maj', bass: 11 };
const VofNew: Chord = { r: 9, q: 'maj' }; // 전조 직전 (F#)

const P1 = [I, vi, IV, V];
const P2 = [I3, IV, V, I];
const CH = [I, V3, vi, IV, I, IV, V, I];
const BRIDGE = [vi, IV, I3, V];

function chordForBar(b: number): Chord | null {
  const sec = sectionOfBar(b);
  const l = b - sec.a;
  switch (sec.name) {
    case 'intro': return b < 3 ? null : I;
    case 'chorus1': return CH[l % 8];
    case 'verseB': return l >= 8 ? (b === 51 ? VofNew : V) : (l < 4 ? P1 : P2)[l % 4];
    case 'inst': return (l < 4 ? P1 : P2)[l % 4];
    case 'chorus2': return l < 16 ? CH[l % 8] : [IV, V, I, I][l - 16];
    default: return [I, IV, I][l] ?? I;
  }
}

type M = [number, number, number]; // [박, A4(69)+shift 기준 반음, 길이(박)]
const INTRO: Record<number, M[]> = {
  1: [[0, 0, 3], [3, 2, 1]],
  2: [[0, 4, 4]],
  3: [[0, 2, 2], [2, 0, 2]],
  4: [[0, -3, 4]],
  5: [[0, 0, 4]],
};
const VERSE: M[][] = [
  [[0, 0, 2], [2, 4, 1], [3, 2, 1]],
  [[0, 0, 2], [2, -3, 1], [3, -1, 1]],
  [[0, -3, 1.5], [1.5, 0, 0.5], [2, 2, 2]],
  [[0, -1, 2], [2, 4, 1], [3, 2, 1]],
  [[0, 0, 2], [2, 4, 1.5], [3.5, 7, 0.5]],
  [[0, 5, 3], [3, 4, 1]],
  [[0, 2, 2], [2, 4, 1], [3, 2, 1]],
  [[0, 0, 4]],
];
const CHORUS: M[][] = [
  [[0, 4, 2], [2, 7, 2]],
  [[0, 7, 3], [3, 9, 1]],
  [[0, 9, 2], [2, 12, 2]],
  [[0, 12, 3], [3, 9, 1]],
  [[0, 14, 2], [2, 12, 1], [3, 9, 1]],
  [[0, 9, 2], [2, 12, 2]],
  [[0, 11, 2], [2, 14, 2]],
  [[0, 12, 4]],
];
const TAG: M[][] = [
  [[0, 14, 4]],
  [[0, 14, 3], [3, 16, 1]],
  [[0, 16, 3], [3, 14, 1]],
  [[0, 12, 4]],
];
const OUTRO: M[][] = [[[0, 12, 4]], [[0, 9, 4]], [[0, 7, 4]], [[0, 5, 4]], [[0, 4, 4]], [[0, 0, 4]]];
const INST_END: M[] = [[0, 4, 2], [2, 1, 2]];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
function thirdAbove(off: number): number {
  const o = ((off % 12) + 12) % 12;
  const base = off - o;
  let i = MAJOR.indexOf(o);
  if (i < 0) i = MAJOR.findIndex((m) => m > o) - 1;
  const j = i + 2;
  return base + MAJOR[j % 7] + Math.floor(j / 7) * 12;
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sectionOfBar(b: number): Section {
  return SECTIONS.find((s) => b >= s.a && b < s.b) ?? SECTIONS[SECTIONS.length - 1];
}
export function sectionAt(t: number): Section {
  return sectionOfBar(Math.min(BARS - 1, Math.max(0, Math.floor(t / BAR))));
}

// 시간에 따른 "감정의 세기" (0~1) — 조명/카메라/가수의 몸짓을 이끈다.
const INTEN_KEYS: [number, number][] = [
  [0, 0.05], [2, 0.12], [6, 0.2], [11.5, 0.3], [12, 0.7], [19.5, 0.75], [20, 0.45], [28.5, 0.6],
  [29, 0.82], [35.5, 0.85], [36, 0.45], [42, 0.55], [43, 0.5], [50, 0.6], [51.9, 0.9], [52, 1],
  [71.5, 1], [72, 0.35], [74, 0.2], [75, 0.1], [77, 0],
];
export function intensityAt(t: number): number {
  const b = t / BAR;
  for (let i = 1; i < INTEN_KEYS.length; i++) {
    if (b <= INTEN_KEYS[i][0]) {
      const [b0, v0] = INTEN_KEYS[i - 1];
      const [b1, v1] = INTEN_KEYS[i];
      const k = (b - b0) / (b1 - b0);
      const s = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * s;
    }
  }
  return 0;
}

export interface Score {
  events: Ev[];
  voice: VNote[];
  piano: PNote[];
}

export function buildScore(): Score {
  const events: Ev[] = [];
  const voice: VNote[] = [];
  const piano: PNote[] = [];
  const rng = mulberry32(1994);

  const addPiano = (t: number, midi: number, dur: number, vel: number) => {
    events.push({ t, kind: 'piano', midi: [midi], dur, vel });
    piano.push({ t, dur, midi, vel });
  };
  const addVoice = (b: number, m: M, shift: number, vel: number, layers: boolean, idx: number, prev?: number, syl?: Syl) => {
    const t = b * BAR + m[0] * BEAT;
    const dur = m[2] * BEAT * 0.97;
    const midi = 69 + shift + m[1];
    voice.push({ t, dur, midi, vel, layer: 0, shape: syl ? VOWEL_OPEN[syl.v.slice(0, 2)] ?? VOWEL_OPEN[syl.v[0]] ?? 0.7 : 0.7 });
    events.push({ t, kind: 'voice', midi: [midi], dur, vel, vowel: idx % 4, prev, syl });
    if (layers) {
      // 화음 성부는 자음 없이 같은 모음만 부른다
      const vowelOnly: Syl | undefined = syl ? { on: [], v: syl.v, co: [] } : undefined;
      const h = 69 + shift + thirdAbove(m[1]);
      voice.push({ t, dur, midi: h, vel: vel * 0.5, layer: 1, shape: 0.7 });
      events.push({ t, kind: 'voice', midi: [h], dur, vel: vel * 0.42, vowel: (idx + 1) % 4, syl: vowelOnly });
      const lo = midi - 12;
      voice.push({ t, dur, midi: lo, vel: vel * 0.4, layer: 2, shape: 0.7 });
      events.push({ t, kind: 'voice', midi: [lo], dur, vel: vel * 0.38, vowel: (idx + 2) % 4, syl: vowelOnly });
    }
  };

  let vIdx = 0;
  let prevMidi: number | undefined;
  const sing = (b: number, notes: M[], shift: number, vel: number, layers = false, maxT = Infinity) => {
    if (OVERRIDE) return;
    for (const n of notes) {
      if (b * BAR + (n[0] + n[2]) * BEAT > maxT) continue; // maxT(초) 를 넘기는 노트는 부르지 않는다
      addVoice(b, n, shift, vel, layers, vIdx++, prevMidi);
      prevMidi = 69 + shift + n[1];
    }
  };

  for (let b = 0; b < BARS; b++) {
    const sec = sectionOfBar(b);
    const shift = sec.shift;
    const chord = chordForBar(b);
    const t0 = b * BAR;
    const local = b - sec.a;

    // ── 보컬 ─────────────────────────────────────
    // 무반주 벌스(0~12마디)가 끝까지 비지 않도록: 1~5마디는 인트로 선율, 6~11마디는 벌스 선율로 이어 부른다 (소리도 키움)
    if (sec.name === 'intro' && INTRO[b]) sing(b, INTRO[b], shift, 1.7);
    // 허밍은 36초까지만. 37초부터는 허밍 없이 반주가 이어진다 (아래 intro 반주 참고)
    if (sec.name === 'intro' && b >= 6 && b < 10) sing(b, VERSE[b - 6], shift, 1.5, false, HUM_END);
    if (sec.name === 'verseB') sing(b, VERSE[local % 8], shift, 0.5);
    if (sec.name === 'chorus1') sing(b, CHORUS[local % 8], shift, 0.8);
    if (sec.name === 'chorus2') sing(b, local < 16 ? CHORUS[local % 8] : TAG[local - 16], shift, 0.95, true);
    if (sec.name === 'outro') sing(b, OUTRO[local] ?? [], shift, 0.5);

    if (!chord) continue;
    const rootM = KEY_ROOT + shift + chord.r;
    const third = chord.q === 'maj' ? 4 : 3;
    const bassM = KEY_ROOT + shift + (chord.bass ?? chord.r) - 12;
    // 채보가 있으면 반주 화음을 선율 아래 음역(≤64)으로 내린다
    const tones = [rootM, rootM + third, rootM + 7].map((n) => (OVERRIDE && n > 64 ? n - 12 : n));

    // ── 드론 (무반주 인트로의 공기) ──────────────
    if (sec.name === 'intro' && b < INTRO_BAND_BAR) {
      events.push({ t: t0, kind: 'drone', midi: [45, 52], dur: BAR, vel: 1.1 });
      // 채보 멜로디를 쓰지 않을 때는 얇은 스트링 패드로 도입부에 몸통을 준다
      if (!OVERRIDE) events.push({ t: t0, kind: 'strings', midi: [rootM, rootM + 7, rootM + 12], dur: BAR * 1.02, vel: 0.3 });
      continue;
    }

    // ── 피아노 ───────────────────────────────────
    const big = sec.name === 'chorus1' || sec.name === 'chorus2';
    const instMelody = sec.name === 'inst' && !OVERRIDE; // 채보가 있으면 내장(자작) 멜로디는 쓰지 않는다
    const boost = sec.name === 'intro' ? 1.7 : 1; // 무반주 벌스 끝(37초~)의 반주는 크게
    const lead = OVERRIDE ? (sec.name === 'verseB' ? 0.4 : 0.6) : 1; // 채보의 보컬선율이 묻히지 않도록 반주를 낮춘다 (벌스는 더 낮게)
    if (big) {
      const vels = [1, 0.5, 0.75, 0.5];
      for (let k = 0; k < 4; k++) {
        const v = vels[k] * (sec.name === 'chorus2' ? 0.95 : 0.8) * (OVERRIDE ? 0.75 : 1);
        const tt = t0 + k * BEAT;
        for (const n of tones) addPiano(tt, n, BEAT * 1.6, v * 0.55);
        if (sec.name === 'chorus2' && !OVERRIDE) addPiano(tt, tones[0] + 12, BEAT * 1.4, v * 0.35);
        if (k === 0 || k === 2) addPiano(tt, bassM, BEAT * 3, v * 0.75);
        if (k === 0) addPiano(tt, bassM - 12 < 33 ? bassM : bassM - 12, BEAT * 3.5, v * 0.5);
      }
    } else {
      const pat = OVERRIDE ? [-12, 0, 7, third, 7, 0, 7, third] : [-12, 7, 12, third + 12, 12, 7, 12, third + 12];
      const arpRoot = OVERRIDE && rootM > 62 ? rootM - 12 : rootM;
      const soft = sec.name === 'outro' ? 0.6 : sec.name === 'bridge' ? 0.75 : 1;
      for (let k = 0; k < 8; k++) {
        const n = k === 0 ? bassM : arpRoot + pat[k];
        const v = (k === 0 ? 0.7 : k % 2 === 0 ? 0.42 : 0.32) * soft * (k === 0 ? 1 : lead) * boost;
        addPiano(t0 + k * BEAT * 0.5, n, k === 0 ? BEAT * 3.5 : BEAT * 1.8, v);
      }
      if (instMelody) {
        const mel = VERSE[local % 8];
        for (const m of mel) addPiano(t0 + m[0] * BEAT, 69 + 12 + shift + m[1], m[2] * BEAT * 1.4, 0.62);
      }
    }

    // ── 스트링 패드 ──────────────────────────────
    {
      const oct = sec.name === 'chorus2' && !OVERRIDE ? [0, 12] : [0];
      const notes = oct.flatMap((o) => [rootM + o, rootM + third + o, rootM + 7 + o]).map((n) => (OVERRIDE && n > 64 ? n - 12 : n));
      const vel = ({ intro: 0.7, verseB: OVERRIDE ? 0.32 : 0.5, bridge: 0.6, chorus1: 0.75, inst: 0.55, chorus2: 0.95, outro: 0.5 } as Record<string, number>)[sec.name] ?? 0.5;
      events.push({ t: t0, kind: 'strings', midi: notes, dur: BAR * 1.02, vel });
    }

    // ── 베이스 ───────────────────────────────────
    if (sec.name !== 'outro') {
      events.push({ t: t0, kind: 'bass', midi: [bassM], dur: BAR * 0.96, vel: big ? 0.9 : sec.name === 'intro' ? 0.9 : 0.6 });
    }

    // ── 타악 ─────────────────────────────────────
    if (sec.name === 'chorus1') {
      events.push({ t: t0, kind: 'kick', dur: 0.3, vel: 0.55 });
      events.push({ t: t0 + 2 * BEAT, kind: 'kick', dur: 0.3, vel: 0.45 });
      for (let k = 0; k < 8; k++) events.push({ t: t0 + k * BEAT * 0.5, kind: 'shaker', dur: 0.06, vel: k % 2 ? 0.25 : 0.4 });
    }
    if (sec.name === 'chorus2') {
      events.push({ t: t0, kind: 'kick', dur: 0.3, vel: 0.8 });
      events.push({ t: t0 + 1.5 * BEAT, kind: 'kick', dur: 0.3, vel: 0.5 });
      events.push({ t: t0 + 2 * BEAT, kind: 'kick', dur: 0.3, vel: 0.7 });
      events.push({ t: t0 + 1 * BEAT, kind: 'snare', dur: 0.4, vel: 0.6 });
      events.push({ t: t0 + 3 * BEAT, kind: 'snare', dur: 0.4, vel: 0.65 });
      for (let k = 0; k < 8; k++) events.push({ t: t0 + k * BEAT * 0.5, kind: 'shaker', dur: 0.06, vel: k % 2 ? 0.3 : 0.5 });
      if (local === 0 || local === 8 || local === 16) events.push({ t: t0, kind: 'crash', dur: 5, vel: 0.9 });
    }
    if (sec.name === 'inst' && local >= 3) {
      for (let k = 0; k < 4; k++) events.push({ t: t0 + k * BEAT, kind: 'shaker', dur: 0.06, vel: 0.2 });
    }
    if (b === INTRO_BAND_BAR + 1) events.push({ t: t0, kind: 'crash', dur: BAR, vel: 0.5 }); // 첫 후렴을 향한 스웰
    if (b === 51) {
      events.push({ t: t0, kind: 'crash', dur: BAR, vel: 0.55 }); // 스웰
      for (let k = 0; k < 8; k++) events.push({ t: t0 + BAR - BEAT + k * BEAT * 0.125, kind: 'tom', dur: 0.5, vel: 0.2 + k * 0.05 });
    }

    // ── 반짝이는 차임 ────────────────────────────
    if (!OVERRIDE && (sec.name === 'inst' || sec.name === 'outro' || (sec.name === 'verseB' && local >= 6))) {
      const pent = [0, 2, 4, 7, 9];
      const count = sec.name === 'outro' ? 3 : 4;
      for (let k = 0; k < count; k++) {
        const bt = (k + rng() * 0.8) * (4 / count);
        const n = 69 + 12 + shift + pent[Math.floor(rng() * 5)] + (rng() < 0.3 ? 12 : 0);
        events.push({ t: t0 + bt * BEAT, kind: 'chime', midi: [n], dur: 3, vel: 0.28 + rng() * 0.18 });
      }
    }
  }

  // 마지막 여운: 아주 부드러운 A add9
  const endT = (BARS - 1) * BAR + BEAT * 0.2;
  [45 + 12 + 2, 57 + 2 + 2, 61 + 2 + 2, 64 + 2 + 2, 71 + 2 + 2].forEach((n, i) =>
    events.push({ t: endT + i * 0.09, kind: 'piano', midi: [n], dur: 6, vel: 0.3 }),
  );

  events.sort((a, b) => a.t - b.t);
  voice.sort((a, b) => a.t - b.t);
  piano.sort((a, b) => a.t - b.t);
  return { events, voice, piano };
}

// MIDI 모드(원본 기본값): 사용자가 준 MIDI(song.mid)에서 멜로디 라인과 모든 반주 트랙을 가져오고, 소리는 이 앱의 합성음으로 연주한다.
// 아카이브에서는 원본 사이트의 기본 재생과 같게 늘 MIDI 모드로 연주한다(원본의 ?midi=off 선택지는 두지 않는다).
export const MIDI_ON = true;
function midiBytes(): Uint8Array {
  const bin = atob(songMid.split(',')[1]);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
// 시간 정렬 앵커 [MIDI 초, 영상 초]. 앵커 사이는 구간별로 속도를 다르게 늘리고 줄인다.
// 근거: 원곡 캡션의 시작 시각 ↔ 같은 가사가 시작되는 MIDI 가사 이벤트 시각(원본에서 잡은 값 그대로).
// 이 MIDI 는 원곡 벌스(영상 0~약 44초)가 없고 후렴으로 시작하므로, MIDI 의 첫 음이 영상 약 45초에 놓인다.
//  - MIDI 3.1초   ↔ 44.9초  (본격적인 시작)
//  - MIDI 28.4초  ↔ 70.5초
//  - MIDI 42.3초  ↔ 83.2초
//  - MIDI 64.0초  ↔ 105.3초 (후렴 반복)
//  - MIDI 76.6초  ↔ 116.8초
//  - MIDI 113.7초 ↔ 156.2초 (간주 끝)
//  - MIDI 147.6초 ↔ 191.0초 (마지막 후렴)
//  - MIDI 200.9초 ↔ 243.5초
//  - MIDI 227.5초 ↔ 261.8초 (마지막 음)
export const MIDI_ANCHORS: [number, number][] = [[3.1, 44.9], [28.4, 70.5], [42.3, 83.2], [64.0, 105.3], [76.6, 116.8], [113.7, 156.2], [147.6, 191.0], [200.9, 243.5], [227.5, 261.8]];
// 도입부(영상 0~약 44초)는 원곡 벌스 1절. MIDI 에는 같은 선율이 벌스 2절(MIDI 34.9~63.5초, 영상 약 80~105초)에 있으므로 그 멜로디를 느리게 늘려 쓴다.
//  - MIDI 34.9초  ↔ 영상 2.6초  (1절 첫 구절 시작)
//  - MIDI 49.7초  ↔ 영상 20.4초 (1절 둘째 구절 시작)
//  - MIDI 63.5초  ↔ 영상 36.2초 (1절 끝)
export const INTRO_ANCHORS: [number, number][] = [[34.9, 2.6], [49.7, 20.4], [63.5, 36.2]];
const midiBuilt = buildMidiScore(midiBytes(), { intensityAt, anchors: MIDI_ANCHORS, verse: melody.notes, introAnchors: INTRO_ANCHORS, barSec: BAR });
// MIDI 에서 멜로디를 읽지 못하면(그럴 일은 없지만) 원본의 ?midi=off 와 같은 내장 자작 악보로 연주한다
export const SCORE: Score = midiBuilt.events.length ? midiBuilt : buildScore();
/** MIDI 모드에서 적용된 구간별 속도(디버그/확인용) */
export const MIDI_WARP = midiBuilt.warp;

// ── 시각화용: 시간 t의 보컬 상태 ────────────────────
export interface Vocal { on: number; pitch: number; env: number; shape: number }
let vHint = 0;
export function vocalAt(t: number): Vocal {
  const v = SCORE.voice;
  if (vHint >= v.length || v[vHint].t > t) vHint = 0;
  let best: VNote | null = null;
  for (let i = vHint; i < v.length && v[i].t <= t + 0.001; i++) {
    if (v[i].layer === 0 && t < v[i].t + v[i].dur + 0.15) best = v[i];
    if (v[i].t + v[i].dur < t - 2) vHint = i;
  }
  if (!best) return { on: 0, pitch: 0.4, env: 0, shape: 0.7 };
  const lt = t - best.t;
  const att = Math.min(1, lt / 0.12);
  const rel = t > best.t + best.dur ? Math.max(0, 1 - (t - best.t - best.dur) / 0.15) : 1;
  return {
    on: 1,
    shape: best.shape ?? 0.7,
    pitch: Math.max(0, Math.min(1, (best.midi - 60) / 28)),
    env: att * rel * (0.75 + 0.25 * Math.sin(lt * 5.4 * Math.PI * 2 * 0.5)),
  };
}
