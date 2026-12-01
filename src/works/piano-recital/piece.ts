// 한 곡의 연주 데이터: Clairkeys 음표(음높이·시작·길이·손)와 악보의 마디·셈여림을 읽어
// 소리(세기·페달)와 연주자의 몸(손 위치·손가락·건반)이 같은 판단을 쓰도록 미리 풀어 둔다.

export interface RawPiece {
  id: number;
  title: string;
  duration: number;
  meter: string | null;
  /** 마디 시작(초) */
  bars: number[];
  /** [midi, 시작, 길이, 손(0 왼손·1 오른손)] */
  notes: [number, number, number, number][];
  /** [시각, 세기(f=1)] 악보의 셈여림 기호 */
  dyn: [number, number][];
  /** [시각, crescendo | diminuendo | stop] */
  wedges: [number, string][];
}

export interface Note {
  midi: number;
  t: number;
  d: number;
  /** 0 왼손, 1 오른손 */
  hand: 0 | 1;
  /** 세기 0…1.3 */
  v: number;
  /** 손가락 0(엄지)…4(새끼) */
  finger: number;
  /** 페달이 잡아 두어 소리가 이어지는 끝(초) */
  ring: number;
}

export interface Piece {
  title: string;
  /** 음악 길이(초, 첫 음 = 0) */
  length: number;
  bars: number[];
  notes: Note[];
  /** 페달을 뗐다 밟는 순간(초) */
  lifts: number[];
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

export function readPiece(raw: RawPiece): Piece {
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

  const notes: Note[] = raw.notes.map(([midi, t, d, h]) => ({ midi, t, d: Math.max(0.06, d), hand: h ? 1 : 0, v: 0.6, finger: 2, ring: t + d }));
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
  const lifts: number[] = [];
  let lastBass = -1,
    lastLift = -9;
  for (const n of notes) {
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
  // 페달이 잡아 두는 끝: 다음 페달 갈이까지(최대 4초), 마지막 음들은 끝까지 울린다
  const length = Math.max(raw.duration, ...notes.map((n) => n.t + n.d));
  for (const n of notes) {
    const end = n.t + n.d;
    const nxt = lifts.find((l) => l > end - 0.02 && l > n.t + 0.05);
    n.ring = Math.max(end, Math.min(nxt ?? length + 3, end + 4));
  }

  // ── 손가락: 동시에 누르는 음을 낮은 음부터 늘어놓고 손 모양(엄지가 안쪽)에 맞춘다 ───────
  for (const hand of [0, 1] as const) {
    const hs = notes.filter((n) => n.hand === hand);
    let center = hand ? 67 : 50;
    for (let i = 0; i < hs.length; ) {
      let j = i;
      while (j < hs.length && hs[j].t - hs[i].t < 0.03) j++;
      const g = hs.slice(i, j).sort((a, b) => a.midi - b.midi);
      const k = g.length;
      if (k >= 2) {
        // 화음: 양 끝을 엄지·새끼로, 가운데는 사이를 고르게
        g.forEach((n, x) => {
          const f = k === 1 ? 2 : Math.round((x / (k - 1)) * 4);
          n.finger = hand ? f : 4 - f;
        });
      } else {
        // 한 음: 손 가운데에서 떨어진 만큼(온음 하나당 손가락 하나)
        const n = g[0];
        const off = clamp(Math.round((n.midi - center) / 2.2), -2, 2);
        n.finger = hand ? 2 + off : 2 - off;
        // 손이 따라간다
        center += (n.midi - center) * 0.5;
      }
      if (k >= 2) center = (g[0].midi + g[k - 1].midi) / 2;
      i = j;
    }
  }
  // 같은 손가락이 이어진 두 음을 겹쳐 누르지 않게(앞 음이 아직 눌려 있으면 옆 손가락으로)
  for (const hand of [0, 1] as const) {
    const hs = notes.filter((n) => n.hand === hand);
    for (let i = 0; i < hs.length; i++) {
      const n = hs[i];
      for (let j = i - 1; j >= 0 && hs[j].t > n.t - 4; j--) {
        const p = hs[j];
        if (p.finger !== n.finger || p.midi === n.midi || p.t + p.d <= n.t + 0.01) continue;
        const up = (n.midi > p.midi) === (hand === 1) ? 1 : -1;
        n.finger = clamp(n.finger + up, 0, 4);
      }
    }
  }

  return { title: raw.title, length, bars, notes, lifts, level, barAt };
}

/** 셈여림 이름 */
export function dynName(v: number) {
  // 악보의 소리 세기(MusicXML sound dynamics ÷ 90): ppp 0.38, pp 0.5, p 0.62, mp 0.74, mf 0.99, f 1.11, ff 1.3
  return v < 0.44 ? 'ppp' : v < 0.56 ? 'pp' : v < 0.68 ? 'p' : v < 0.86 ? 'mp' : v < 1.05 ? 'mf' : v < 1.2 ? 'f' : 'ff';
}
