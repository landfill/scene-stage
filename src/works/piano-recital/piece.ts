// 한 곡의 연주 데이터: Clairkeys 음표(음높이·시작·길이·손)와 악보의 마디·셈여림을 읽어
// 소리(세기·페달)와 연주자의 몸(손 위치·손가락·건반)이 같은 판단을 쓰도록 미리 풀어 둔다.
import { fingeringEdits } from './data/fingering-edits';
import { eveningChoraleFingering } from './data/evening-chorale-fingering';
import { laLampeFingering } from './data/la-lampe-fingering';
import { sunlightInTheFoldFingering } from './data/sunlight-in-the-fold-fingering';
import { windowLightFingering } from './data/window-light-fingering';

export interface RawPiece {
  id: number;
  title: string;
  duration: number;
  meter: string | null;
  /** 마디 시작(초) */
  bars: number[];
  /** [midi, 시작, 길이, 손(0 왼손·1 오른손)] */
  notes: [number, number, number, number][];
  /** 같은 손으로 나눠 치는 화음을 한 자세로 준비할 최대 시간 폭(초). */
  chordWindow?: number;
  /** [시각, 세기(f=1)] 악보의 셈여림 기호 */
  dyn: [number, number][];
  /** [시각, crescendo | diminuendo | stop] */
  wedges: [number, string][];
  /** 페달을 뗐다 밟는 순간(초). MIDI에 페달이 있는 곡만. 없으면 왼손 베이스에서 정한다 */
  lifts?: number[];
  /**
   * 페달을 뗀 채 두는 구간 [뗀 시각, 다시 밟는 시각(null이면 곡 끝까지)]. 이 사이에 건반을 놓은 음은 바로 사그라든다.
   * 다시 밟는 시각에 놓은 음도 페달 밖이다(MIDI에서 같은 틱이면 놓기가 밟기보다 먼저 온다. 원본 MIDI의 순서와 맞는지 tests/piano-pedal.spec.mjs가 확인한다)
   */
  pedalUp?: [number, number | null][];
}

export interface Note {
  midi: number;
  /** 실제 타건 시각. 굴려 치면 악보에 적힌 시각은 scoreT에 남긴다. */
  t: number;
  /** 나눠 치는 화음의 준비 기준. 타건·소리·건반은 각 음의 t를 그대로 따른다. */
  chordT?: number;
  scoreT?: number;
  d: number;
  /** 같은 시각·건반의 여러 성부를 한 번에 칠 때의 원래 보표와 각 기보 길이. */
  unison?: { staff: 1 | 2; d: number }[];
  /** 0 왼손, 1 오른손 */
  hand: 0 | 1;
  /** 세기 0…1.3 */
  v: number;
  /** 손가락 0(엄지)…4(새끼) */
  finger: number;
  /** 손가락이 건반에서 떠나는 시각(초). 손이 다음 자리로 가야 하면 악보 길이보다 일찍 떼고 소리는 페달이 잇는다 */
  up: number;
  /** 페달이 잡아 두어 소리가 이어지는 끝(초) */
  ring: number;
}

/** 듣고 보는 손(따라 치기 연습): 고르지 않은 손은 소리를 내지 않고 따라 치기 화면에서 흐리게 그린다. 무대의 피아니스트는 늘 양손으로 친다 */
export type Hands = 'both' | 'right' | 'left';
export const hears = (hands: Hands, hand: 0 | 1) => hands === 'both' || (hands === 'right') === (hand === 1);
/** 한 손만 고를 때 상태 줄과 따라 치기 머리글에 붙이는 말 */
export const HANDS_ONLY: Record<Hands, string> = { both: '', right: '오른손만', left: '왼손만' };

export interface Piece {
  title: string;
  reviewed: boolean;
  /** 흰 건반 중심에서 엄지 끝을 새끼 쪽으로 옮길 거리(m). */
  whiteThumbOffset?: number;
  /** 음악 길이(초, 첫 음 = 0) */
  length: number;
  bars: number[];
  notes: Note[];
  /** 페달을 뗐다 밟는 순간(초) */
  lifts: number[];
  /** 페달을 뗀 채 두는 구간 [시작, 끝)(초) */
  pedalUp: [number, number][];
  /** 악보의 셈여림 기호 [시각, 세기] */
  dyn: [number, number][];
  /** 악보의 크레셴도·디미누엔도 구간 [시각, 종류] */
  wedges: [number, string][];
  /** 시각 → 셈여림(0.35…1.3) */
  level(t: number): number;
  /** 시각 → 마디 번호(0부터) */
  barAt(t: number): number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** 결정적 난수(같은 곡은 늘 같은 연주) */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

interface ReviewedFingering {
  fingering: number[][][];
  whiteThumbOffset?: number;
}

const reviewedFingerings: Partial<Record<number, ReviewedFingering>> = {
  107: { fingering: eveningChoraleFingering },
  108: { fingering: laLampeFingering, whiteThumbOffset: 0 },
  109: { fingering: sunlightInTheFoldFingering, whiteThumbOffset: 0 },
  110: { fingering: windowLightFingering, whiteThumbOffset: 0 },
};

export function readPiece(raw: RawPiece, fingeringOverride?: number[][][]): Piece {
  const review = reviewedFingerings[raw.id];
  const fingering = fingeringOverride ?? review?.fingering;
  const bars = raw.bars;
  const barAt = (t: number) => {
    let lo = 0,
      hi = bars.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (bars[m] <= t + 1e-6) lo = m;
      else hi = m - 1;
    }
    return lo;
  };

  // ── 셈여림: 기호 사이는 계단, 크레셴도·디미누엔도 구간은 다음 기호까지 이어서 ─────────
  const marks = raw.dyn.length ? raw.dyn : [[0, 0.62] as [number, number]];
  const ramps: [number, number][] = [];
  let open: number | null = null;
  for (const [t, k] of raw.wedges) {
    if (k === 'crescendo' || k === 'diminuendo') open = t;
    else if (k === 'stop' && open !== null) {
      ramps.push([open, t]);
      open = null;
    }
  }
  const stepAt = (t: number) => {
    let v = marks[0][1];
    for (const [mt, mv] of marks) if (mt <= t + 1e-6) v = mv;
    return v;
  };
  const nextMark = (t: number) => marks.find(([mt]) => mt > t + 1e-6);
  const level = (t: number) => {
    for (const [a, b] of ramps) {
      if (t < a || t > b + 1.5) continue;
      const from = stepAt(a);
      const nx = nextMark(a);
      // 표시가 없는 쐐기: 반 단계(약 ±15%)
      const wedge = raw.wedges.find((w) => w[0] === a)?.[1];
      const to = nx && nx[0] <= b + 3 ? nx[1] : from * (wedge === 'diminuendo' ? 0.85 : 1.15);
      const k = clamp((t - a) / Math.max(0.2, b - a), 0, 1);
      return from + (to - from) * k * k * (3 - 2 * k);
    }
    return stepAt(t);
  };

  let notes: Note[] = raw.notes.map(([midi, t, d, h]) => ({ midi, t, d: Math.max(0.06, d), hand: h ? 1 : 0, v: 0.6, finger: 2, up: t + Math.max(0.06, d), ring: t + d }));
  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);

  // ── 세기: 셈여림 × 성부(오른손 맨 윗음이 선율) × 프레이즈 안의 숨 ────────────
  const r = rng(raw.id * 7919);
  for (let i = 0; i < notes.length; ) {
    let j = i;
    while (j < notes.length && notes[j].t - notes[i].t < 0.03) j++;
    const group = notes.slice(i, j);
    const topR = Math.max(-1, ...group.filter((n) => n.hand === 1).map((n) => n.midi));
    const lowL = Math.min(999, ...group.filter((n) => n.hand === 0).map((n) => n.midi));
    for (const n of group) {
      const bar = barAt(n.t);
      const bt = bars[bar],
        bl = (bars[bar + 1] ?? bt + 3) - bt;
      // 마디 첫 박을 조금 무겁게
      const down = n.t - bt < 0.04 ? 1.06 : 1;
      let role = n.hand === 1 ? (n.midi === topR ? 1.12 : 0.8) : n.midi === lowL ? 0.9 : 0.7;
      // 빠른 반주형(짧은 왼손 음)은 더 가볍게
      if (n.hand === 0 && n.d < 0.5 && n.midi !== lowL) role *= 0.9;
      const breath = 1 + 0.05 * Math.sin(((n.t - bt) / bl) * Math.PI);
      n.v = clamp(level(n.t) * role * down * breath * (0.95 + r() * 0.1), 0.12, 1.3);
    }
    i = j;
  }

  // ── 페달: 왼손 베이스가 새로 들어오는 곳(마디 첫 박, 화음이 바뀌는 곳)에서 뗐다 밟는다 ───────
  const lifts: number[] = raw.lifts ? [...raw.lifts] : [];
  let lastBass = -1,
    lastLift = -9;
  for (const n of raw.lifts ? [] : notes) {
    if (n.hand !== 0) continue;
    const bar = barAt(n.t);
    const onBar = Math.abs(n.t - bars[bar]) < 0.05;
    const lowest = !notes.some((m) => m !== n && m.hand === 0 && Math.abs(m.t - n.t) < 0.03 && m.midi < n.midi);
    if (!lowest) continue;
    const change = lastBass < 0 || Math.abs(n.midi - lastBass) % 12 !== 0;
    if ((onBar || (change && n.t - lastLift > 0.9)) && n.t - lastLift > 0.45) {
      lifts.push(n.t);
      lastLift = n.t;
    }
    lastBass = n.midi;
  }
  const length = Math.max(raw.duration, ...notes.map((n) => n.t + n.d));
  const pedalUp: [number, number][] = (raw.pedalUp ?? []).map(([a, b]) => [a, b ?? Infinity]);
  if (fingering) {
    notes = applyFingering(notes, bars, fingering);
    planReleases(notes);
    planPedal(notes, lifts, length, pedalUp);
  } else {
    const spread = raw.chordWindow && raw.chordWindow > 0 ? raw.chordWindow : undefined;
    const hands = [0, 1].map(hand => groupsOf(notes.filter(n => n.hand === hand), spread));
    if (spread) for (const chord of hands.flat()) {
      if (chord.length > 1) for (const n of chord) n.chordT = chord[0].t;
    }
    assignFingers(hands[0], 0);
    assignFingers(hands[1], 1);
    // 악보가 바뀌어 번호가 어긋나면 그 곡은 자동 운지만 사용한다.
    const edits = fingeringEdits[raw.id];
    if (edits?.every(([i, t, midi, digit]) => notes[i]?.t === t && notes[i].midi === midi && notes[i].hand === Number(digit > 0))) {
      for (const [i, , , digit] of edits) notes[i].finger = Math.abs(digit) - 1;
    }
    releaseForReach(hands[0], 0);
    releaseForReach(hands[1], 1);
    for (const n of notes) {
      const end = n.t + n.d;
      if (releasedUp(pedalUp, end)) {
        n.ring = end;
        continue;
      }
      const nxt = Math.min(lifts.find((l) => l > end - 0.02 && l > n.t + 0.05) ?? Infinity, pedalUpFrom(pedalUp, end));
      n.ring = Math.max(end, Math.min(nxt === Infinity ? length + 3 : nxt, end + 4));
    }
  }
  const piece: Piece = {
    title: raw.title,
    reviewed: !!fingering,
    length,
    bars,
    notes,
    lifts,
    pedalUp,
    dyn: raw.dyn.map(([t, v]) => [t, v]),
    wedges: raw.wedges.map(([t, k]) => [t, k]),
    level,
    barAt,
  };
  if (review?.whiteThumbOffset !== undefined) piece.whiteThumbOffset = review.whiteThumbOffset;
  return piece;
}

function applyFingering(notes: Note[], bars: number[], fingering: number[][][]) {
  const mergedVoices = new Set<Note>();
  if (fingering.length !== bars.length) throw Error('운지와 악보의 마디 수가 다릅니다');
  for (const [bar, start] of bars.entries()) {
    const groups = groupsOf(notes.filter((n) => n.t >= start && n.t < (bars[bar + 1] ?? Infinity)), 1e-6);
    if (groups.length !== fingering[bar]?.length) throw Error(`운지와 악보의 박 수가 다릅니다: ${bar + 1}마디`);
    groups.forEach((written, beat) => {
      const digits = fingering[bar][beat];
      if (digits.length !== written.length) throw Error(`운지와 악보의 음 수가 다릅니다: ${bar + 1}마디`);
      const group: Note[] = [];
      for (let i = 0; i < written.length; ) {
        const n = written[i];
        const digit = digits[i];
        if (!Number.isInteger(digit) || !digit || Math.abs(digit) > 5) throw Error('운지 번호 오류');
        let end = i + 1;
        while (end < written.length && written[end].t === n.t && written[end].midi === n.midi) {
          mergedVoices.add(written[end]);
          end++;
        }
        if (end > i + 1) {
          const voices = written.slice(i, end);
          if (digits.slice(i, end).some(d => d !== digit)) throw Error(`동시 유니슨의 운지가 다릅니다: ${bar + 1}마디`);
          n.unison = voices.map(v => ({ staff: v.hand ? 1 : 2, d: v.d }));
          n.d = Math.max(...voices.map(v => v.d));
          n.up = n.t + n.d;
          n.v = Math.max(...voices.map(v => v.v));
        }
        n.hand = digit > 0 ? 1 : 0;
        n.finger = Math.abs(digit) - 1;
        group.push(n);
        i = end;
      }
      // 어느 쪽 손으로 내성을 옮겨도 양손 폭을 지킬 수 없는 화음만 저음부터 굴린다.
      if (!group.some((_, split) => withinHandSpan(group.slice(0, split)) && withinHandSpan(group.slice(split)))) {
        const bass = group[0];
        if (![0, 1].every((hand) => withinHandSpan(group.slice(1).filter((n) => n.hand === hand)))) {
          throw Error(`한 번에 굴릴 수 없는 화음: ${bar + 1}마디`);
        }
        bass.scoreT = bass.t;
        bass.t -= 0.12;
        bass.up = bass.t + 0.043;
      }
    });
  }
  return notes.filter(n => !mergedVoices.has(n)).sort((a, b) => a.t - b.t || a.midi - b.midi);
}

function withinHandSpan(chord: Note[]) {
  return chord.length < 2 || (chord.length <= 5 && chord.at(-1)!.midi - chord[0].midi <= SPAN['04'][5]);
}

/** 페달을 뗀 뒤 60ms에 다시 밟는다. 먼저 손을 뗀 성부가 이어지는 중에는 페달 갈이를 건너뛴다. */
export const PEDAL_CHANGE = 0.06;
/** t에 페달을 뗀 채 두고 있는가 */
export const pedalUpAt = (up: [number, number][], t: number) => up.some(([a, b]) => a <= t && t < b);
/** t에 건반을 놓으면 페달 밖인가: 떼어 두는 구간 안이거나, 다시 밟는 바로 그 순간(같은 틱, 반올림 2ms까지)에 놓았다 */
const releasedUp = (up: [number, number][], t: number) => up.some(([a, b]) => a <= t && t <= b + 0.002);
/** t 뒤(t 포함)에 페달을 떼어 두기 시작하는 첫 시각 */
const pedalUpFrom = (up: [number, number][], t: number) => Math.min(Infinity, ...up.filter(([a]) => a >= t).map(([a]) => a));
/** 페달 갈이 시각을 기준으로 발이 완전히 떨어진 구간의 시작과 끝을 정한다. */
const liftStart = (P: Piece, l: number) => P.reviewed ? l : l - 0.06;
const liftEnd = (P: Piece, l: number) => l + (P.reviewed ? PEDAL_CHANGE : 0.09);
/** 페달의 논리 상태. 1 밟음, 0 뗌. */
export function pedalAt(P: Piece, m: number, lastNote: number) {
  if (m <= 0 || m >= lastNote + 1.5 || pedalUpAt(P.pedalUp, m)) return 0;
  for (const l of P.lifts) if ((P.reviewed ? m >= l : m > liftStart(P, l)) && m < liftEnd(P, l)) return 0;
  return 1;
}

/** 재생 준비 때 한 번만 계산한다. 겹치는 해제 구간에서 페달 소리를 두 번 내지 않는다. */
export function pedalTransitions(p: Piece) {
  const last = Math.max(...p.notes.map(n => n.t + n.d));
  const edges = new Set([0, last + 1.5, ...p.pedalUp.flat(), ...p.lifts.flatMap(t => [liftStart(p, t), liftEnd(p, t)])]);
  return [...edges].filter(t => Number.isFinite(t) && t >= 0).sort((a, b) => a - b).flatMap(t => {
    const down = !!pedalAt(p, t + 1e-6, last);
    return down === !!pedalAt(p, t - 1e-6, last) ? [] : [{ t, down }];
  });
}

/** 발과 페달의 공통 이동량. 음표의 울림은 건드리지 않고 곡 시각만으로 풀어 탐색해도 자세가 같다. */
export function visualPedalAt(P: Piece, m: number, lastNote: number) {
  // 완전히 떼기 65ms 전부터 들어 올리고 다시 밟을 때 85ms에 걸쳐 내린다.
  const travel = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const around = (a: number, b: number) => travel(m < a ? (a - m) / 0.065 : (m - b) / 0.085);
  let depth = Math.min(travel(m / 0.12), travel((lastNote + 1.5 - m) / 0.15));
  for (const [a, b] of P.pedalUp) depth = Math.min(depth, around(a, b));
  for (const l of P.lifts) depth = Math.min(depth, around(liftStart(P, l), liftEnd(P, l)));
  return depth;
}
function planPedal(notes: Note[], lifts: number[], length: number, up: [number, number][]) {
  for (let i = lifts.length - 1; i >= 0; i--) {
    const rolled = notes.find((n) => n.scoreT === lifts[i]);
    const lift = rolled ? rolled.t - PEDAL_CHANGE : lifts[i];
    const sustaining = notes.some((n) => n.t < lift + PEDAL_CHANGE && n.up < lift + PEDAL_CHANGE
      && (n.scoreT ?? n.t) + n.d > Math.max(lift, n.up) + 0.001);
    if (sustaining) lifts.splice(i, 1);
    else lifts[i] = lift;
  }
  for (const n of notes) {
    const open = lifts.some((l) => l <= n.up && n.up < l + PEDAL_CHANGE) || releasedUp(up, n.up);
    n.ring = open ? n.up : Math.min(lifts.find((l) => l >= n.up) ?? length + 1.5, pedalUpFrom(up, n.up));
  }
}

/** 이동 중 계속 누를 수 있는 성부는 유지하고, 다음 위치가 필요한 손가락만 일찍 뗀다. */
function planReleases(notes: Note[]) {
  for (const hand of [0, 1] as const) {
    const groups = groupsOf(notes.filter((n) => n.hand === hand), 1e-6);
    let previous: Note[] = [];
    for (let i = 1; i < groups.length; i++) {
      const group = groups[i], t = group[0].t;
      const travel = moveDuration(t - groups[i - 1][0].t);
      previous = [...previous, ...groups[i - 1]].filter((n) => n.up >= t - travel);
      for (const a of previous) {
        const needsMove = a.up <= t + 0.002 || group.some((b) => {
          if (a.finger === b.finger || a.midi === b.midi) return true;
          const [lo, hi] = a.finger < b.finger ? [a, b] : [b, a];
          const span = (hi.midi - lo.midi) * (hand ? 1 : -1);
          return span < 1 || span > SPAN[`${lo.finger}${hi.finger}`][5];
        });
        if (needsMove) a.up = Math.min(a.up, t - travel);
      }
    }
  }
  // 같은 건반은 어느 손에서든 다음 타건 전에 중립 위치를 거친다.
  const previous = new Map<number, Note>();
  for (const n of notes) {
    const a = previous.get(n.midi);
    if (a) a.up = Math.min(a.up, n.t - 0.045);
    previous.set(n.midi, n);
  }
}

export const moveDuration = (gap: number) => Math.min(0.19, gap * 0.60);
/** 해제 끝(up)에서 건반이 완전히 올라온다. 타건·손끝·건반 칠이 같은 포락선을 쓴다. */
export function keyPressure(n: Note, t: number) {
  if (t <= n.t || t >= n.up) return 0;
  const k = Math.min(1, (t - n.t) / 0.016, (n.up - t) / 0.025);
  return k * k * (3 - 2 * k);
}

// ── 손가락 배치 ─────────────────────────────────────────────
// 오른손 기준 손가락 쌍(낮은 번호 → 높은 번호)의 폭(반음): [최소 가능, 최소 편함, 최소 느긋, 최대 느긋, 최대 편함, 최대 가능]
// (Parncutt 외 1997의 손가락 폭 표). 왼손은 음높이를 뒤집어(-midi) 같은 표를 쓴다.
const SPAN: Record<string, [number, number, number, number, number, number]> = {
  '01': [-5, -3, 1, 5, 8, 10],
  '02': [-4, -2, 3, 7, 10, 12],
  '03': [-3, -1, 5, 9, 12, 14],
  '04': [-1, 1, 7, 10, 13, 15],
  '12': [1, 1, 1, 2, 3, 5],
  '13': [1, 1, 3, 4, 5, 7],
  '14': [2, 2, 5, 6, 8, 10],
  '23': [1, 1, 1, 2, 2, 4],
  '24': [1, 1, 3, 4, 5, 7],
  '34': [1, 1, 1, 2, 3, 5],
};
const black = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
/** 손가락 쌍 fa→fb가 (손 방향으로 맞춘) 음 거리 d를 짚는 비용 */
function spanCost(fa: number, fb: number, d: number) {
  if (fa === fb) return d === 0 ? 0 : 9 + Math.abs(d);
  if (fa > fb) [fa, fb, d] = [fb, fa, -d];
  const [minP, minC, minR, maxR, maxC, maxP] = SPAN[`${fa}${fb}`];
  const w = fa === 0 ? 1 : 2;
  let c = 0;
  if (d > maxC) c += 2 * (d - maxC);
  if (d < minC) c += 2 * (minC - d);
  if (d > maxR) c += w * (d - maxR);
  if (d < minR) c += w * (minR - d);
  if (d > maxP || d < minP) c += 10;
  return c;
}
/** 이어지는 두 음(앞 음 a, 손가락 fa → 다음 음 b, 손가락 fb). p는 손 방향으로 맞춘 음높이 */
function stepCost(pa: number, fa: number, ma: number, pb: number, fb: number, mb: number, held: boolean) {
  if (fa === fb && pa === pb) return 0;
  // 손 폭이 아예 닿지 않는 도약은 손 자리를 옮기는 비용 하나로 본다. 도약의 양 끝은 바깥쪽 손가락으로
  // (떠나는 음은 뛰는 쪽 반대 끝, 내려앉는 음은 뛰는 쪽 끝: 왼손 베이스에서 위 화음으로 가면 베이스는 새끼, 화음 위는 엄지)
  const lo = Math.min(fa, fb),
    hi = Math.max(fa, fb);
  const d = (pb - pa) * (fa <= fb ? 1 : -1);
  const [minP, , , , , maxP] = fa === fb ? [-4, 0, 0, 0, 0, 4] : SPAN[`${lo}${hi}`];
  if (d > maxP + 2 || d < minP - 2) return 12 + 0.4 * (pb > pa ? 4 - fb + fa : fb + 4 - fa);
  // 같은 손가락으로 가까운 다른 건반: 이어 치면 매우 어색하고, 떼고 옮기면 조금
  if (fa === fb) return held ? 9 + Math.abs(pb - pa) : 2 + Math.abs(pb - pa) * 0.25;
  let c = Math.min(spanCost(fa, fb, pb - pa), 12);
  // 가운데 손가락 다음 약손가락
  if (fa === 2 && fb === 3) c += 1;
  // 엄지 넘기기·엄지 위로 건너기(손 방향과 거꾸로 가는 엄지 쌍)
  if (lo === 0 && (pb - pa) * (fb - fa) < 0) {
    const thumbKey = fa === 0 ? ma : mb,
      otherKey = fa === 0 ? mb : ma;
    c += black(thumbKey) && !black(otherKey) ? 3 : 1;
  }
  return c;
}
/** 한 음에 한 손가락: 약한 손가락, 검은 건반의 엄지·새끼 */
function fingerCost(f: number, m: number) {
  let c = f === 3 ? 0.6 : f === 4 ? 0.4 : 0;
  if (black(m) && f === 0) c += 2.5;
  if (black(m) && f === 4) c += 1;
  return c;
}
/** k개에서 손가락 고르기(손 방향으로 낮은 음 → 낮은 번호) */
function combos(k: number): number[][] {
  const out: number[][] = [];
  const go = (from: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let f = from; f <= 4 - (k - acc.length - 1); f++) go(f + 1, [...acc, f]);
  };
  go(0, []);
  return out;
}

function groupsOf(hs: Note[], window = 0.03) {
  const gs: Note[][] = [];
  for (let i = 0; i < hs.length; ) {
    let j = i + 1;
    while (j < hs.length && hs[j].t - hs[i].t < window) j++;
    gs.push(hs.slice(i, j));
    i = j;
  }
  return gs;
}

/** 손 하나의 손가락을 곡 전체에서 비용이 가장 작게(묶음마다 가능한 배치를 상태로 둔 동적 계획법) */
function assignFingers(groups: Note[][], hand: 0 | 1) {
  const dir = hand ? 1 : -1;
  // 다섯 음이 넘는 묶음은 손 방향 끝 다섯 음만 고르고 나머지는 이웃 손가락을 함께 쓴다
  const gs = groups.map((g) => [...g].sort((a, b) => (a.midi - b.midi) * dir));
  if (!gs.length) return;
  const opts = gs.map((g) => combos(Math.min(5, g.length)));
  const own = gs.map((g, i) => opts[i].map((fs) => chordCost(g, fs, dir)));
  const cost: number[][] = [own[0]];
  const from: number[][] = [own[0].map(() => -1)];
  for (let i = 1; i < gs.length; i++) {
    const A = gs[i - 1],
      B = gs[i];
    // 앞 묶음이 아직 눌린 채(레가토)인지
    const held = A.some((a) => a.t + a.d > B[0].t - 0.02);
    // 쉼이 길면 손을 옮길 시간이 있다
    const gap = B[0].t - Math.max(...A.map((a) => a.t + a.d));
    const w = gap > 0.25 ? 0.5 : 1;
    const row: number[] = [],
      back: number[] = [];
    opts[i].forEach((fb, bi) => {
      let best = Infinity,
        arg = 0;
      opts[i - 1].forEach((fa, ai) => {
        let c = cost[i - 1][ai];
        if (c >= best) return;
        let t = 0;
        for (let x = 0; x < fa.length; x++)
          for (let y = 0; y < fb.length; y++) t += stepCost(A[x].midi * dir, fa[x], A[x].midi, B[y].midi * dir, fb[y], B[y].midi, held);
        c += (w * t) / (fa.length * fb.length);
        if (c < best) {
          best = c;
          arg = ai;
        }
      });
      row.push(best + own[i][bi]);
      back.push(arg);
    });
    cost.push(row);
    from.push(back);
  }
  let k = cost[cost.length - 1].indexOf(Math.min(...cost[cost.length - 1]));
  for (let i = gs.length - 1; i >= 0; i--) {
    const fs = opts[i][k];
    gs[i].forEach((n, x) => (n.finger = fs[Math.min(x, fs.length - 1)]));
    k = from[i][k];
  }
}
/** 한 묶음(화음) 안의 손가락 폭과 손가락마다의 비용 */
function chordCost(g: Note[], fs: number[], dir: number) {
  let c = 0;
  for (let x = 0; x < fs.length; x++) {
    c += fingerCost(fs[x], g[x].midi);
    for (let y = x + 1; y < fs.length; y++) c += spanCost(fs[x], fs[y], (g[y].midi - g[x].midi) * dir);
  }
  return c;
}

/** 누른 음을 뗄 때: 같은 손의 다음 묶음이 그 음을 누른 채로는 닿지 않거나, 같은 건반 반복·맞물린 음이면 그 직전에 */
function releaseForReach(gs: Note[][], hand: 0 | 1) {
  const dir = hand ? 1 : -1;
  for (let i = 0; i < gs.length; i++)
    for (const a of gs[i]) {
      for (let j = i + 1; j < gs.length; j++) {
        const nextT = gs[j][0].t;
        const gap = nextT - gs[j - 1][0].t;
        const maxTravel = Math.min(0.4, gap * 0.8);
        if (nextT - maxTravel >= a.up) break;
        const moveClash = gs[j].some((b) => {
          if (b.finger === a.finger) return b.midi !== a.midi;
          const [fa, fb, d] = a.finger < b.finger ? [a.finger, b.finger, (b.midi - a.midi) * dir] : [b.finger, a.finger, (a.midi - b.midi) * dir];
          const [minP, , , , , maxP] = SPAN[`${fa}${fb}`];
          return d > maxP || d < minP;
        });
        const sameKey = gs[j].some((b) => b.midi === a.midi);
        if (moveClash) {
          // 이미 충분한 쉼표가 있으면 이탈 시각을 유지하고, 짧으면 도약에 필요한 이동 시간을 확보한다.
          if (nextT - a.up < 0.22) a.up = Math.min(a.up, Math.max(a.t + 0.06, nextT - maxTravel));
          break;
        }
        if (sameKey) {
          // 손목을 옮기지 않는 반복 타건은 건반이 복귀할 최소 간격(autoKeyPressure 0.04 + 0.03)만 보장한다.
          const depart = nextT - Math.min(0.07, gap * 0.4);
          if (depart < a.up) a.up = Math.min(a.up, Math.max(a.t + 0.06, depart));
          break;
        }
        // 손 폭 안의 이어지는 음은 타건과 맞물려 끝날 때만 직전에 떼어 건반 표시와 손 이동이 일치하게 한다.
        // 나눠 치는 화음은 앞 음의 MIDI 해제가 첫 타건보다 최대 60ms 늦어도
        // 손을 먼저 옮겨 둔다. 실제 소리와 발은 악보의 길이·페달을 따른다.
        const overlap = gs[j][0].chordT === undefined ? 0.01 : 0.06;
        if (a.up <= nextT + overlap && nextT - a.up < 0.07) {
          const depart = nextT - Math.min(0.1, gap * 0.4);
          if (depart < a.up) a.up = Math.min(a.up, Math.max(a.t + 0.06, depart));
          break;
        }
      }
    }
}

/** 셈여림 이름 */
export function dynName(v: number) {
  // 악보의 소리 세기(MusicXML sound dynamics ÷ 90): ppp 0.38, pp 0.5, p 0.62, mp 0.74, mf 0.99, f 1.11, ff 1.3
  return v < 0.44 ? 'ppp' : v < 0.56 ? 'pp' : v < 0.68 ? 'p' : v < 0.86 ? 'mp' : v < 1.05 ? 'mf' : v < 1.2 ? 'f' : 'ff';
}
