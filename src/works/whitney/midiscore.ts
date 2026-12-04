// 원본: landfill/whitney @ 1b1627a 의 src/midiscore.ts (그대로 옮김)
// 사용자가 준 MIDI(풀 편곡 노래방 파일)의 모든 트랙(멜로디·베이스·드럼·스트링·기타·전기피아노·색소폰 등)을
// 음표 그대로 가져오고, 소리(악기/리버브/드럼 등)는 이 앱의 합성음으로 다시 연주한다.
// 멜로디 외 트랙이 없으면 화음 기호로 반주를 만든다(폴백).
//  - 멜로디: 가사 이벤트가 붙은 트랙(멜로디 트랙)을 단선율로 정리해 피아노 리드 + 허밍으로 연주
//  - 화음: 멜로디 트랙의 화음 기호(A, F# min, A Maj7_9 ...)로 베이스/왼손 아르페지오/스트링 패드 생성
//  - 시간: 앵커([MIDI 초, 영상 초])로 구간별 속도를 맞춘다. MIDI 자체의 템포 변화(루바토)는 그대로 반영된다.
//  - 강약: 영상의 감정 세기(intensity)에 따라 옥타브 더블링, 드럼, 심벌을 얹는다.
import { makeTickToSec, parseSmf, type SmfNote } from './midi';
import type { Ev, PNote, VNote } from './score';

export interface MidiScoreParams {
  intensityAt: (t: number) => number;
  /** [MIDI 초, 영상 초] 앵커 (후렴 시작 등). 앵커 사이는 선형으로 늘리고 줄인다. */
  anchors: [number, number][];
  /** MIDI 에 없는 도입부(원곡 벌스)용 채보 노트 [마디(1~), 박(1~), MIDI음, 길이(박)] — 영상 시간에 그대로 놓는다 */
  verse?: number[][];
  /** 도입부(원곡 벌스 1절)를 MIDI 의 벌스 2절 멜로디(같은 선율)로 채우기 위한 앵커 [MIDI 초, 영상 초]. 있으면 verse(채보)보다 우선한다 */
  introAnchors?: [number, number][];
  barSec?: number;
}
export interface WarpInfo {
  segments: { fromSec: number; toSec: number; fromT: number; toT: number; ratio: number }[];
}

// 화음 기호 → 근음(피치클래스) + 구성음(반음 오프셋)
const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7], min: [0, 3, 7], Maj_7th: [0, 4, 7, 11], Maj7_9: [0, 4, 7, 11, 14], '7th': [0, 4, 7, 10], add9: [0, 4, 7, 14],
};
const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function parseChord(sym: string): { root: number; tones: number[]; minor: boolean } | null {
  const m = sym.trim().replace(/\s+/g, ' ').match(/^([A-G])([#b]?)\s*(.*)$/);
  if (!m) return null;
  const root = (NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const q = m[3].trim();
  if (!(q in QUALITY)) return null; // 알 수 없는 표기는 화음으로 취급하지 않는다
  const tones = QUALITY[q];
  return { root, tones, minor: tones[1] === 3 };
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fold = (p: number, lo: number) => { while (p < lo) p += 12; while (p >= lo + 12) p -= 12; return p; };

export interface LyricLine { a: number; b: number; syl: number }

export function buildMidiScore(bytes: Uint8Array, P: MidiScoreParams): { events: Ev[]; voice: VNote[]; piano: PNote[]; warp: WarpInfo; lines: LyricLine[] } {
  const smf = parseSmf(bytes);
  const events: Ev[] = [];
  const voice: VNote[] = [];
  const piano: PNote[] = [];
  const lines: LyricLine[] = [];
  const empty = { events, voice, piano, warp: { segments: [] } as WarpInfo, lines };

  // ── 멜로디 트랙 선택: 가사/텍스트 이벤트가 가장 많은 트랙 ─────────
  const melTrack = smf.tracks.reduce((best, t) => (t.lyrics.length + t.texts.length > best.lyrics.length + best.texts.length ? t : best), smf.tracks[0]);
  if (!melTrack || !melTrack.notes.length) return empty;
  const ppq = smf.ppq;
  const tickSec = makeTickToSec(ppq, smf.tempos);
  const beatSec = (beat: number) => tickSec(beat * ppq);

  // 단선율 정리: 같은 시각에 시작하는 음은 높은 음만, 겹치면 앞 음을 다음 음 시작에서 자른다
  const raw = melTrack.notes.slice().sort((a, b) => a.tick - b.tick || b.pitch - a.pitch);
  const mono: SmfNote[] = [];
  for (const x of raw) {
    const last = mono[mono.length - 1];
    if (last && x.tick - last.tick < 10) { if (x.pitch > last.pitch) mono[mono.length - 1] = { ...x }; continue; }
    if (last && last.tick + last.dur > x.tick) last.dur = x.tick - last.tick;
    mono.push({ ...x });
  }
  const melody = mono.filter((n) => n.dur > 20).map((n) => ({ beat: n.tick / ppq, dur: n.dur / ppq, pitch: n.pitch, vel: n.vel }));
  if (!melody.length) return empty;
  const lastNote = melody[melody.length - 1];
  const endBeat = lastNote.beat + lastNote.dur;

  // ── 시간 워프: MIDI 초 → 영상 초 (앵커 사이 선형, 앵커 밖은 양 끝 구간 속도로 외삽) ──
  const pts = ([[0, 0], ...P.anchors] as [number, number][]).sort((a, b) => a[0] - b[0]);
  const wm: [number, number][] = [];
  for (const q of pts) { const l = wm[wm.length - 1]; if (l && (q[0] <= l[0] + 1e-6 || q[1] <= l[1] + 1e-6)) continue; wm.push(q); }
  const W = (s: number) => {
    let i = 0;
    while (i < wm.length - 2 && s >= wm[i + 1][0]) i++;
    const [s0, t0] = wm[i], [s1, t1] = wm[i + 1];
    return t0 + ((s - s0) / (s1 - s0)) * (t1 - t0);
  };
  const T = (beat: number) => W(beatSec(beat));
  const TD = (beat: number, dur: number) => T(beat + dur) - T(beat);
  const warp: WarpInfo = { segments: wm.slice(0, -1).map(([s0, t0], i) => ({ fromSec: s0, toSec: wm[i + 1][0], fromT: t0, toT: wm[i + 1][1], ratio: (wm[i + 1][1] - t0) / (wm[i + 1][0] - s0) })) };
  const inten = (beat: number) => P.intensityAt(T(beat));

  const addPiano = (t: number, midi: number, dur: number, vel: number) => {
    events.push({ t, kind: 'piano', midi: [midi], dur, vel });
    piano.push({ t, dur, midi, vel });
  };

  // ── 화음 구간: 멜로디 트랙의 화음 기호 ──────────────────
  interface Seg { s: number; e: number; root: number; tones: number[]; minor: boolean }
  const segs: Seg[] = [];
  const symbols = melTrack.texts
    .map(([tick, s]) => ({ beat: tick / ppq, ch: parseChord(s) }))
    .filter((x): x is { beat: number; ch: NonNullable<ReturnType<typeof parseChord>> } => !!x.ch);
  symbols.sort((a, b) => a.beat - b.beat);
  symbols.forEach((c, i) => {
    const e = i + 1 < symbols.length ? symbols[i + 1].beat : endBeat + 1;
    const prev = segs[segs.length - 1];
    if (prev && prev.root === c.ch.root && prev.tones.join() === c.ch.tones.join() && Math.abs(prev.e - c.beat) < 0.01) prev.e = e;
    else segs.push({ s: c.beat, e, root: c.ch.root, tones: c.ch.tones, minor: c.ch.minor });
  });

  // ── 도입부(MIDI 에 없는 원곡 벌스 구간): 첫 화음들을 돌리는 잔잔한 스트링 패드 + 성긴 피아노 아르페지오 ──
  const t0 = T(melody[0].beat);
  let verse: { t: number; dur: number; m: number }[];
  const ia = P.introAnchors;
  if (ia && ia.length > 1) {
    // 같은 선율이 MIDI 의 벌스 2절에 정확히 있으므로 그 음을 앵커로 늘려(느리게) 도입부에 쓴다
    const V = (sec: number) => {
      let i = 0;
      while (i < ia.length - 2 && sec >= ia[i + 1][0]) i++;
      const [s0, v0] = ia[i], [s1, v1] = ia[i + 1];
      return v0 + ((sec - s0) / (s1 - s0)) * (v1 - v0);
    };
    let nts = melody
      .map((n) => ({ s: beatSec(n.beat), e: beatSec(n.beat + n.dur), m: n.pitch }))
      .filter((n) => n.s >= ia[0][0] - 0.3 && n.s <= ia[ia.length - 1][0])
      .map((n) => ({ t: V(n.s), dur: V(n.e) - V(n.s), m: n.m }))
      .filter((n) => n.t < t0 - 0.3);
    // 채보(melody.json)의 박자(음 시작 시각)를 따른다: MIDI 음(정확한 음정)과 채보 음(실제 박자)을 시간순으로 짝지어(DP) 시각만 채보 쪽으로 옮긴다
    const bs = (P.barSec ?? 240 / 66) / 4;
    const tr = (P.verse ?? []).map(([bar, beat]) => ((bar - 1) * 4 + (beat - 1)) * bs).filter((x) => x < t0 - 0.3).sort((a, b) => a - b);
    if (tr.length && nts.length) {
      const n = nts.length, m = tr.length, SKIP = 0.7, MAXD = 1.0, INF = 1e9;
      const D: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
      const B: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)); // 0 짝, 1 MIDI 음 건너뜀, 2 채보 음 건너뜀
      D[0][0] = 0;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
        const c = D[i][j]; if (c >= INF) continue;
        if (i < n && j < m && Math.abs(nts[i].t - tr[j]) <= MAXD && c + Math.abs(nts[i].t - tr[j]) < D[i + 1][j + 1]) { D[i + 1][j + 1] = c + Math.abs(nts[i].t - tr[j]); B[i + 1][j + 1] = 0; }
        if (i < n && c + SKIP < D[i + 1][j]) { D[i + 1][j] = c + SKIP; B[i + 1][j] = 1; }
        if (j < m && c + SKIP * 0.6 < D[i][j + 1]) { D[i][j + 1] = c + SKIP * 0.6; B[i][j + 1] = 2; }
      }
      const shift: (number | null)[] = new Array(n).fill(null);
      for (let i = n, j = m; i > 0 || j > 0;) {
        const b = B[i][j];
        if (i > 0 && j > 0 && b === 0) { shift[i - 1] = tr[j - 1] - nts[i - 1].t; i--; j--; }
        else if (i > 0 && b === 1) i--;
        else if (j > 0) j--;
        else i--;
      }
      // 짝이 없는 음은 이웃 짝의 이동량을 선형으로 이어 받는다
      const idx = shift.map((x, i) => (x === null ? -1 : i)).filter((i) => i >= 0);
      if (idx.length) {
        nts = nts.map((nt, i) => {
          let sh = shift[i];
          if (sh === null) {
            const lo = [...idx].reverse().find((k) => k < i), hi = idx.find((k) => k > i);
            if (lo !== undefined && hi !== undefined) sh = shift[lo]! + ((nts[i].t - nts[lo].t) / Math.max(1e-6, nts[hi].t - nts[lo].t)) * (shift[hi]! - shift[lo]!);
            else sh = shift[(lo ?? hi)!]!;
          }
          return { ...nt, t: nt.t + sh };
        });
        // 시간순 보장 + 앞 음이 다음 음을 넘지 않게
        nts.sort((a, b) => a.t - b.t);
        for (let i = 0; i < nts.length; i++) {
          if (i > 0 && nts[i].t < nts[i - 1].t + 0.06) nts[i].t = nts[i - 1].t + 0.06;
          if (i + 1 < nts.length) nts[i].dur = Math.max(0.1, Math.min(nts[i].dur, nts[i + 1].t - nts[i].t - 0.02));
        }
      }
    }
    verse = nts;
  } else {
    verse = (P.verse ?? []).map(([bar, beat, m, d]) => { const bs = (P.barSec ?? 240 / 66) / 4; return { t: ((bar - 1) * 4 + (beat - 1)) * bs, dur: d * bs, m }; }).filter((n) => n.t < t0 - 0.3 && n.m > 0);
  }
  // 도입부에 사람이 부른 멜로디(verse)가 있으면 악기 음(패드/드론/피아노/심벌)은 넣지 않고 허밍만 둔다.
  if (t0 > 8 && segs.length && !verse.length) {
    const prog = segs.slice(0, 4);
    const STEP = 7.27; // 2마디
    let k = 0;
    for (let t = 0.6; t < t0 - 2.5; t += STEP, k++) {
      const c = prog[k % prog.length];
      const a = 0.35 + 0.65 * P.intensityAt(t);
      const len = Math.min(STEP + 0.4, t0 - 1 - t);
      {
        events.push({ t, kind: 'strings', midi: c.tones.slice(0, 4).map((tn) => fold(c.root + 48 + tn, 52)), dur: len, vel: 0.4 + 0.6 * a, att: 1.8 });
        if (t > 14) events.push({ t, kind: 'bass', midi: [fold(c.root + 24, 36)], dur: len * 0.95, vel: 0.55 * a });
        const arp = [0, 7, 12, 16, 12, 7].map((o) => (o === 16 ? c.tones[1] + 12 : o));
        for (let i = 0; i < 6; i++) {
          const tt = t + 0.9 + i * 1.05;
          if (tt > t0 - 2.5) break;
          addPiano(tt, fold(c.root + 36, 48) + arp[i], 1.6, (0.3 + 0.2 * a) * (i === 0 ? 1.3 : 1));
        }
      }
    }
    events.push({ t: t0 - 4.2, kind: 'crash', dur: 4.0, vel: 0.5 });
  }
  // 도입부 멜로디: 멜로디(허밍과 같은 선율)는 그대로, 음색만 피아노. 짧은 음도 빠짐없이 친다.
  // (voice 는 가수 입 모양 연출용으로만 남기고 소리는 내지 않는다)
  verse.forEach((n) => {
    const a = P.intensityAt(n.t);
    const lead = n.m > 84 ? n.m - 12 : n.m;
    addPiano(n.t, lead, Math.min(Math.max(n.dur * 1.08, 0.25), 5), 0.5);
    voice.push({ t: n.t, dur: Math.min(Math.max(n.dur * 0.97, 0.12), 6), midi: lead, vel: (0.9 + 0.3 * a) * 1.5, layer: 0, shape: 0.7 });
  });

  // 멜로디 외에 음표가 있는 트랙들 (풍부한 편곡)
  const others = smf.tracks.filter((t) => t !== melTrack && t.notes.length > 0);
  const rich = others.length > 0;

  // ── (폴백) 베이스 / 왼손 아르페지오 / 스트링 패드 — 다른 트랙이 없을 때만 ─────
  for (const sg of rich ? [] : segs) {
    const rootLow = fold(sg.root + 24, 36);              // 베이스 36~47
    const arpBase = fold(sg.root + 24, 45);              // 왼손 45~56
    const third = sg.tones[1], ext = sg.tones.find((t) => t === 10 || t === 11 || t === 14);
    for (let b0 = sg.s; b0 < sg.e - 1e-6; b0 += 4) {
      const len = Math.min(4, sg.e - b0);
      const a = 0.45 + 0.55 * inten(b0);
      events.push({ t: T(b0), kind: 'bass', midi: [rootLow], dur: TD(b0, len) * 0.97, vel: 0.7 * a });
      if (len >= 3) events.push({ t: T(b0 + 2), kind: 'bass', midi: [fold(rootLow + 7, 36)], dur: TD(b0 + 2, len - 2) * 0.95, vel: 0.5 * a });
      // 스트링 패드: 3화음 (+7/9음), 52~63 음역
      const padTones = sg.tones.map((tn) => fold(sg.root + 48 + tn, 52));
      events.push({ t: T(b0), kind: 'strings', midi: padTones.slice(0, ext ? 4 : 3), dur: TD(b0, len) * 1.02 + 0.4, vel: 0.2 + 0.4 * inten(b0) });
    }
    for (let k = 0; k < Math.floor((sg.e - sg.s) * 2 + 1e-6); k++) {
      const b0 = sg.s + k * 0.5;
      const pat = [arpBase, arpBase + 7, arpBase + 12, arpBase + 7, arpBase + third + 12, arpBase + 7, arpBase + 12, ext && k % 16 === 5 ? arpBase + ext % 12 + 12 : arpBase + 7];
      const n = pat[k % 8];
      const a = 0.45 + 0.55 * inten(b0);
      addPiano(T(b0), n > 64 ? n - 12 : n, TD(b0, 1.2), (k % 2 === 0 ? 0.28 : 0.2) * a * (k % 8 === 0 ? 1.25 : 1));
    }
  }

  // 전기 피아노가 연주되는 구간(음 사이 간격 2.5초 이내로 이어진 덩어리)에서는 멜로디가 묻히지 않게 키운다
  const epSpans: [number, number][] = [];
  for (const tr of smf.tracks) {
    if (tr === melTrack || tr.drum || !(tr.program === 4 || tr.program === 5)) continue;
    for (const n of tr.notes.slice().sort((a, b) => a.tick - b.tick)) {
      const a = T(n.tick / ppq), b = T((n.tick + n.dur) / ppq), l = epSpans[epSpans.length - 1];
      if (l && a - l[1] < 2.5) l[1] = Math.max(l[1], b); else epSpans.push([a, b]);
    }
  }
  const epBoost = (t: number) => (epSpans.some(([a, b]) => t >= a && t <= b) ? 1.45 : 1);

  // ── 멜로디 (피아노 리드 + 옥타브/스트링 더블링 + 허밍 보컬) ─────
  for (const n of melody) {
    const t = T(n.beat), secDur = TD(n.beat, n.dur), dur = Math.min(secDur * 1.08, 5);
    const a = inten(n.beat);
    const vel = clamp(0.6 + (n.vel / 127) * 0.4, 0.6, 0.98) * 0.72 * epBoost(t); // 멜로디 트랙의 벨로시티가 낮아 하한을 둔다 (멜로디가 주인공)
    const lead = n.pitch > 84 ? n.pitch - 12 : n.pitch; // 피아노 음역 안으로
    addPiano(t, lead, dur, vel);
    if (a > 0.7 && n.dur >= 1 && lead + 12 <= 100) addPiano(t, lead + 12, dur * 0.9, vel * 0.3);
    if (a > 0.85 && lead <= 76) addPiano(t, lead - 12, dur, vel * 0.35);
    if (a > 0.55 && secDur >= 0.9) events.push({ t, kind: 'strings', midi: [lead], dur: dur * 1.05, vel: 0.3 });
    if (secDur >= 0.3) {
      const m = n.pitch > 84 ? n.pitch - 12 : n.pitch;
      const vd = Math.min(secDur * 0.97, 6);
      const hv = (0.9 + 0.3 * a) * 0.75 * epBoost(t);
      voice.push({ t, dur: vd, midi: m, vel: hv, layer: 0, shape: 0.7 });
      events.push({ t, kind: 'voice', midi: [m], dur: vd, vel: hv, vowel: voice.length % 4 });
    }
  }


  // ── 다른 트랙: 원본 음표를 그대로, 앱의 합성 악기로 ───────────
  // 트랙별 역할 (GM 프로그램 번호 기준). gain 은 멜로디가 묻히지 않도록 낮게 잡고, 영상의 감정 세기로 강약을 준다.
  const dyn = (beat: number, lo: number) => lo + (1 - lo) * inten(beat);
  for (const tr of others) {
    const notes = tr.notes.slice().sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
    const prog = tr.program ?? -1;
    const vN = (n: SmfNote) => Math.pow(n.vel / 127, 0.85);
    if (tr.drum) {
      for (const n of notes) {
        const b0 = n.tick / ppq, t = T(b0), v = vN(n) * dyn(b0, 0.7);
        switch (n.pitch) {
          case 35: case 36: events.push({ t, kind: 'kick', dur: 0.3, vel: 3.81 * v }); break;
          case 37: events.push({ t, kind: 'snare', dur: 0.2, vel: 1.12 * v }); break;              // 사이드 스틱
          case 38: case 40: events.push({ t, kind: 'snare', dur: 0.4, vel: 3.21 * v }); break;
          case 41: case 43: case 45: case 47: case 48: case 50:
            events.push({ t, kind: 'tom', midi: [n.pitch + 12], dur: 0.5, vel: 2.02 * v }); break;
          case 42: case 44: events.push({ t, kind: 'hat', dur: 0.05, vel: 6.03 * v, tim: 0 }); break;
          case 46: events.push({ t, kind: 'hat', dur: 0.3, vel: 6.03 * v, tim: 1 }); break;
          case 49: case 57: events.push({ t, kind: 'crash', dur: 5, vel: 0.74 * v }); break;
          case 51: case 53: case 59: events.push({ t, kind: 'ride', dur: 1.4, vel: 3.64 * v }); break;
          case 39: events.push({ t, kind: 'snare', dur: 0.3, vel: 1.21 * v }); break;              // 핸드클랩
          case 54: case 69: case 70: case 82: events.push({ t, kind: 'shaker', dur: 0.06, vel: 0.68 * v }); break;
          case 83: case 95: events.push({ t, kind: 'chime', midi: [96], dur: 2, vel: 0.68 * v }); break; // 벨트리
        }
      }
      continue;
    }
    if (prog === 119) { // 리버스 심벌 → 스웰
      for (const n of notes) {
        const b0 = n.tick / ppq;
        events.push({ t: T(b0), kind: 'crash', dur: Math.min(4.4, Math.max(1.2, TD(b0, n.dur / ppq))), vel: 0.7 });
      }
      continue;
    }
    if (prog >= 32 && prog <= 39) { // 베이스
      for (const n of notes) {
        const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq);
        events.push({ t: T(b0), kind: 'bass', midi: [n.pitch], dur: Math.max(0.15, d * 0.95), vel: 1.2 * vN(n) * dyn(b0, 0.7) });
      }
      continue;
    }
    if (prog >= 40 && prog <= 51) { // 바이올린·스트링: 같은 시각 음을 묶어 화음으로
      const isViolin = prog === 40;
      const groups: SmfNote[][] = [];
      for (const n of notes) {
        const g = groups[groups.length - 1];
        if (g && Math.abs(g[0].tick - n.tick) < 12) g.push(n); else groups.push([n]);
      }
      for (const g of groups) {
        const b0 = g[0].tick / ppq, d = TD(b0, Math.max(...g.map((x) => x.dur)) / ppq);
        const v = vN(g[0]) * dyn(b0, 0.5);
        if (isViolin) {
          for (const n of g) events.push({ t: T(b0), kind: 'lead', midi: [n.pitch], dur: d * 1.02, vel: 2.03 * v, tim: 0 });
        } else {
          const ms = g.map((n) => n.pitch).filter((p) => p >= 36).slice(-4);
          if (ms.length) events.push({ t: T(b0), kind: 'strings', midi: ms, dur: d * 1.04 + 0.2, vel: 2.43 * v, att: Math.min(1.0, Math.max(0.12, d * 0.35)) });
        }
      }
      continue;
    }
    if (prog >= 4 && prog <= 5) { // 전기 피아노
      for (const n of notes) {
        const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq), v = vN(n) * dyn(b0, 0.6);
        events.push({ t: T(b0), kind: 'epiano', midi: [n.pitch], dur: Math.min(d, 4), vel: 3.42 * v });
        piano.push({ t: T(b0), dur: Math.min(d, 2), midi: n.pitch, vel: 0.5 * v });
      }
      continue;
    }
    if (prog >= 24 && prog <= 31) { // 기타 (스틸 / 클린)
      for (const n of notes) {
        const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq), v = vN(n) * dyn(b0, 0.6);
        events.push({ t: T(b0), kind: 'pluck', midi: [n.pitch], dur: d, vel: 2.40 * v, tim: prog === 25 ? 0 : 1 });
      }
      continue;
    }
    if (prog >= 64 && prog <= 71) { // 색소폰
      for (const n of notes) {
        const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq);
        events.push({ t: T(b0), kind: 'lead', midi: [n.pitch], dur: d * 1.02, vel: 1.89 * vN(n) * dyn(b0, 0.7), tim: 1 });
      }
      continue;
    }
    if (prog === 15 || prog === 14 || prog === 13) { // 덜시머·타악 멜로디 → 종/플럭
      for (const n of notes) {
        const b0 = n.tick / ppq;
        events.push({ t: T(b0), kind: 'chime', midi: [n.pitch], dur: 2, vel: 1.22 * vN(n) * dyn(b0, 0.6) });
      }
      continue;
    }
    if (prog >= 80 && prog <= 95) { // 신스 리드/패드(찬앵 등) → 오버드라이브 톤 리드
      for (const n of notes) {
        const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq);
        events.push({ t: T(b0), kind: 'lead', midi: [n.pitch], dur: d, vel: 1.22 * vN(n) * dyn(b0, 0.6), tim: 2 });
      }
      continue;
    }
    // 그 밖의 악기: 스트링 패드로
    for (const n of notes) {
      const b0 = n.tick / ppq, d = TD(b0, n.dur / ppq);
      events.push({ t: T(b0), kind: 'strings', midi: [n.pitch], dur: d + 0.2, vel: 0.81 * vN(n), att: 0.3 });
    }
  }

  // ── 마무리: 마지막 화음을 길게 + 심벌 ─────────────────
  const last = segs[segs.length - 1];
  const tf = T(lastNote.beat);
  if (last && !rich) {
    events.push({ t: tf, kind: 'strings', midi: [fold(last.root + 48, 48), fold(last.root + 55, 48), fold(last.root + 60, 52), fold(last.root + 64, 55)], dur: 9, vel: 0.85 });
    events.push({ t: tf, kind: 'bass', midi: [fold(last.root + 24, 36)], dur: 9, vel: 0.9 });
  }
  events.push({ t: tf, kind: 'crash', dur: 5, vel: 0.5 });

  // ── (폴백) 드럼/심벌: 영상의 감정 세기가 높은 구간에서만 ───────
  let lastCrash = -99;
  for (let b = 0; !rich && b < endBeat; b += 0.5) {
    const t = T(b), a = P.intensityAt(t);
    if (b % 1 === 0 && a > 0.65) {
      if (b % 4 === 0 || b % 4 === 2) events.push({ t, kind: 'kick', dur: 0.3, vel: 0.5 * a });
      if ((b % 4 === 1 || b % 4 === 3) && a > 0.85) events.push({ t, kind: 'snare', dur: 0.4, vel: 0.4 * a });
    }
    if (a > 0.75) events.push({ t, kind: 'shaker', dur: 0.06, vel: b % 1 === 0 ? 0.32 : 0.22 });
    if (b % 1 === 0 && P.intensityAt(t + 1.2) - P.intensityAt(t - 0.4) > 0.25 && t - lastCrash > 8) {
      events.push({ t, kind: 'crash', dur: 5, vel: 0.75 });
      lastCrash = t;
    }
  }

  // 본 곡(도입부 이후)이 도입부보다 작게 들리지 않도록 전체를 키운다 (도입부는 피아노 하나라 상대적으로 크게 들림)
  const MAIN_GAIN = 1.3;
  for (const e of events) if (e.t >= t0 - 0.3) e.vel *= MAIN_GAIN;

  events.sort((a, b) => a.t - b.t);
  voice.sort((a, b) => a.t - b.t);
  piano.sort((a, b) => a.t - b.t);

  // ── 가사 줄 타이밍: MIDI 가사 이벤트(줄바꿈 \r 기준)를 영상 시간으로 변환 ─────
  let cur: { a: number; b: number; syl: number } | null = null;
  for (const [tick, x] of melTrack.lyrics.slice().sort((p, q) => p[0] - q[0])) {
    if (/[\r\n]/.test(x)) { if (cur) { lines.push({ a: T(cur.a), b: T(Math.max(cur.b, tick / ppq)), syl: cur.syl }); cur = null; } continue; }
    const beat = tick / ppq;
    const nx = melody.find((m) => m.beat >= beat - 0.05);
    const end = nx ? nx.beat + nx.dur : beat + 1;
    if (!cur) cur = { a: beat, b: end, syl: 1 }; else { cur.b = Math.max(cur.b, end); cur.syl++; }
  }
  if (cur) lines.push({ a: T(cur.a), b: T(cur.b), syl: cur.syl });
  return { events, voice, piano, warp, lines };
}
