// 이별하는 돌 — 시행, 장면, 시간표
// 시행·장면 묶음·시각 상수·쉼(GAPS)·이어 읽기(TIED)는 원본 그대로다.
// 원본은 낭송이 한 행을 다 읽을 때까지 시계를 붙잡아 두는 구조라 길이가 그때그때 정해진다.
// 여기서는 원본의 프레임 진행을 녹음 길이로 한 번 미리 돌려 고정된 시간표(벽시계 τ → 이야기 시계)를 만든다.
// 그래서 원본과 같은 흐름으로 흐르면서도 데크에서 멈춤·탐색이 된다.

/** [글, 조각 클래스] */
export type Seg = [string, string?];
/** c: 행 클래스, s: 조각들, fade: 끝으로 갈수록 옅어짐 */
export interface Line {
  c?: string;
  s: Seg[];
  fade?: boolean;
}

export const SCENES: Line[][] = [
  [{ s: [['돌을 쥔다 '], ['차가울 줄 알았는데 ', 'cold'], ['온기가 있다', 'warm']] }, { s: [['나의 체온이 건너간 것이다']] }],
  [
    { c: 'indent', s: [['건너간 것이 체온만은 아니어서']] },
    { s: [['떠나는 거 서운치 않게, 지는 해를 따라가서']] },
    { s: [['민박집에 '], ['주저앉았던', 'sat'], [' 옛일도 떠오른다']] },
  ],
  [
    { c: 'islands', s: [['입파도였나'], ['국화도였나']] },
    { c: 'slow', s: [['찬찬히 낙조에 물든 밀물을 몰고 오는 시간']] },
  ],
  [
    { s: [['돌을 만지던 손을 코끝으로 당겨본다']] },
    { c: 'faint', s: [['희미한 물 냄새가 있다']] },
    { c: 'indent', s: [['비가 지나간 걸 기억하고 있는가']] },
  ],
  [
    { c: 'return', s: [['가서는 되돌아오고 되돌아오길 왼종일']] },
    { c: 'wind', s: [['보리밭을 불어가는 바람처럼']] },
  ],
  [
    { s: [['떨어지질 않는 걸음으로 저만치']] },
    { c: 'right far', s: [['가고 있는 사람이 있다']] },
    { c: 'corner', s: [['모퉁이를 돌아'], ['갈 때까지', 'turn']] },
    { c: 'muff', fade: true, s: [['매어준 머플러 끝이 보이지 않을 때까지']] },
  ],
  [{ s: [['돌을 쥔다 '], ['누구의 체온인지', 'blend'], [' 영']] }, { c: 'indent', s: [['구분할 수 없게']] }],
];
/** 장면마다 깔리는 풍경(원본 주석의 순서) */
export const LANDS = ['돌', '낙조', '밀물', '비', '보리밭', '멀어지는 사람', '돌'];
/** 전문 보기용 한 행의 글 */
export const lineText = (L: Line) => L.s.map((g) => g[0]).join(L.c === 'islands' ? ' ' : '');

const TITLE_END = 3.6,
  FIRST = 4.4,
  STEP = 3.1,
  HOLDS = [4, 4, 4, 4, 3, 4, 4],
  GAP = 1.1;
// 행을 읽고 난 뒤의 쉼(초). 다음 행으로 문장이 이어지면 짧게, 문장이 끝나면 길게.
const GAPS: Record<number, number> = { 0: 0.8, 1: 0.9, 3: 0.45, 4: 0.4, 6: 0.8, 8: 0.7, 9: 0.8, 13: 0.35, 14: 0.9, 15: 0.45 };
// 앞 행과 한 호흡으로 녹음한 행: 앞 행의 녹음이 at초에 이르면 떠오른다.
const TIED: Record<number, { from: number; at: number }> = { 12: { from: 11, at: 2.35 }, 18: { from: 17, at: 2.2 } };
/** 낭송 녹음 길이(초, 원본 audio/m/NN.mp3를 잰 값). 0은 제목, 12·18은 앞 행과 한 녹음이라 없다. */
export const CLIP_LEN: Record<number, number> = {
  0: 0.993, 1: 3.631, 2: 1.802, 3: 2.534, 4: 3.657, 5: 2.978, 6: 2.534, 7: 3.709, 8: 3.082,
  9: 1.541, 10: 2.194, 11: 5.695, 13: 2.377, 14: 1.437, 15: 1.672, 16: 2.9, 17: 3.918,
};

export type Ev =
  | { t: number; kind: 'in' | 'out'; k: number }
  | { t: number; kind: 'line'; k: number; j: number; no: number }
  | { t: number; kind: 'title' }
  | { t: number; kind: 'say'; no: number };

export interface Schedule {
  /** 장면 시작·끝(이야기 시계) */
  S: number[];
  E: number[];
  /** 이야기 시계의 끝 */
  total: number;
  events: Ev[];
  /** 사건이 일어나는 벽시계 시각(events와 같은 순서) */
  fire: number[];
  /** 낭송 녹음이 시작하는 벽시계 시각 */
  clips: { n: number; at: number; len: number }[];
  /** 벽시계 τ에서의 이야기 시계 */
  storyAt(tau: number): number;
  /** 이야기 시계가 끝나는 벽시계 시각 */
  end: number;
}

export function schedule(): Schedule {
  const S: number[] = [],
    E: number[] = [],
    events: Ev[] = [];
  const LAST = SCENES.length - 1;
  let t0 = FIRST,
    no = 0;
  SCENES.forEach((lines, k) => {
    S[k] = t0;
    events.push({ t: t0, kind: 'in', k });
    lines.forEach((_, j) => events.push({ t: t0 + 0.9 + j * STEP, kind: 'line', k, j, no: ++no }));
    E[k] = t0 + 0.9 + (lines.length - 1) * STEP + HOLDS[k];
    if (k < LAST) events.push({ t: E[k], kind: 'out', k });
    t0 = E[k] + GAP;
  });
  events.push({ t: TITLE_END, kind: 'title' });
  events.push({ t: 1.8, kind: 'say', no: 0 });
  events.sort((a, b) => a.t - b.t);
  const total = E[LAST] + 2;

  // 원본 frame()을 낭송이 켜진 채로 그대로 돌린다(dt = 1/120초).
  const DT = 1 / 120;
  const fire = events.map(() => Infinity);
  const clips: Schedule['clips'] = [];
  const story: number[] = [];
  let clock = 0,
    idx = 0,
    amb = 0,
    busy = false,
    releaseAt = 0,
    curGap = 0.7,
    curN = -1,
    clipAt = 0;
  const say = (n: number) => {
    if (TIED[n]) return;
    busy = true;
    releaseAt = 0;
    curGap = GAPS[n] ?? 0.7;
    curN = n;
    clipAt = amb;
    clips.push({ n, at: amb, len: CLIP_LEN[n] });
  };
  const isLine = (e: Ev | undefined): e is Extract<Ev, { kind: 'line' }> => e?.kind === 'line';
  while (clock < total || busy) {
    // 녹음이 끝나면(ended) 쉼을 두고 놓아 준다
    if (busy && !releaseAt && amb - clipAt >= CLIP_LEN[curN]) releaseAt = clipAt + CLIP_LEN[curN] + curGap;
    if (busy && releaseAt && amb >= releaseAt) {
      busy = false;
      releaseAt = 0;
      const ev = events[idx];
      if (isLine(ev) && ev.t > clock) clock = ev.t;
    }
    const next = events[idx];
    if (busy && !releaseAt && isLine(next)) {
      const tie = TIED[next.no];
      if (tie && tie.from === curN && amb - clipAt >= tie.at && next.t > clock) clock = next.t;
    }
    const wait = busy && idx < events.length && clock + DT >= events[idx].t;
    if (clock < total && !wait) clock += DT;
    while (idx < events.length && events[idx].t <= clock) {
      const ev = events[idx];
      fire[idx] = amb;
      if (ev.kind === 'line' || ev.kind === 'say') say(ev.no);
      idx++;
    }
    story.push(Math.min(clock, total));
    amb += DT;
  }
  const track = Float32Array.from(story);
  const end = amb;
  return {
    S,
    E,
    total,
    events,
    fire,
    clips,
    end,
    storyAt(tau) {
      const x = Math.max(0, tau) / DT,
        i = Math.floor(x);
      if (i >= track.length - 1) return total;
      return track[i] + (track[i + 1] - track[i]) * (x - i);
    },
  };
}
