// 치지 않는 손가락의 움직임. 악보와 시각만으로 계산하므로 순차 재생과 탐색의 결과가 같다.
// 여기서는 관절각에 더할 값만 정한다. 건반·옆 손가락과의 충돌은 연주자가 손가락을 놓을 때 다시 확인한다.
// · 옆 손가락이 칠 때 함께 조금 굽는다. 약손가락이 가장 많이, 검지와 엄지가 가장 적게 끌려간다.
// · 옆 손가락이 치려고 들릴 때는 같이 살짝 들린다.
// · 자기 차례가 다가오면 먼저 들어 준비한다.
// · 다음 타건까지 여유가 있으면 힘이 풀리면서 건반 쪽으로 내려온다.
import { MathUtils } from 'three';
import { forceIn } from './hand-path';
import type { Note } from './piece';

const { clamp, degToRad, smootherstep: ss } = MathUtils;

/** 손가락 i(행)가 손가락 j(열)의 타건에 끌려가는 정도. 0 엄지 … 4 새끼 */
const FOLLOW = [
  [0, 0.2, 0.1, 0.06, 0.04],
  [0.12, 0, 0.5, 0.22, 0.1],
  [0.08, 0.5, 0, 0.75, 0.3],
  [0.05, 0.25, 0.85, 0, 0.8],
  [0.04, 0.12, 0.4, 0.95, 0],
];
/** 엄지는 옆으로 누르는 관절이라 같은 각도에도 손끝이 크게 움직인다 */
const RANGE = [0.45, 0.85, 1, 1, 1];
/** 첫 관절이 중립에서 벗어나는 한도(도). 위로 들 여유는 굽힐 여유보다 작다. */
const DOWN = 10, UP = 4.2;

/** near: 약한 음을 치기 전에 손끝과 건반 사이를 좁히는 비율(0~1). midi: 이 손가락이 다음에 칠 건반 */
export type FingerOffset = { mcp: number; pip: number; near: number; midi?: number };

export class RestingFingers {
  private notes: Note[];
  private byFinger: Note[][];
  private onsets: number[];
  /** 지금 손가락에 영향을 주는 음을 찾을 때 되돌아볼 시간: 가장 오래 누르는 음과 그 뒤에 풀리는 시간 */
  private reach: number;
  private force: (v: number) => number;

  constructor(notes: Note[], hand: 0 | 1) {
    this.force = forceIn(notes);
    this.notes = notes.filter((n) => n.hand === hand).sort((a, b) => a.t - b.t);
    this.byFinger = Array.from({ length: 5 }, (_, i) => this.notes.filter((n) => n.finger === i));
    this.onsets = [...new Set(this.notes.map((n) => n.t))];
    this.reach = Math.max(1.1, ...this.notes.map((n) => n.up - n.t + 0.4));
  }

  /** 다섯 손가락의 첫 관절·둘째 관절에 더할 각(rad). 굽히는 쪽이 +다. */
  sample(t: number): FingerOffset[] {
    const flex = [0, 0, 0, 0, 0];
    let grip = 0;
    for (let k = firstAfter(this.notes, t - this.reach); k < this.notes.length; k++) {
      const n = this.notes[k];
      const s = t - n.t;
      if (s < -0.34) break;
      if (t > n.up + 0.4 && s > 1.1) continue;
      const force = clamp((n.v - 0.3) / 0.9, 0, 1);
      const lift = ss(s, -0.34, -0.12) * (1 - ss(s, -0.12, 0.08));
      // 힘은 치는 손가락보다 조금 늦게 전해지고, 누르는 동안 절반쯤 남았다가 그 손가락이 떨어질 때 함께 풀린다.
      // 떨어진 뒤까지 남으면, 옆 손가락에 막혀 있던 만큼이 비켜나는 순간 한꺼번에 내려간다.
      const press = ss(s, -0.07, 0.15) * (1 - 0.5 * ss(s, 0.15, 0.7)) * (1 - ss(t, n.up - 0.12, n.up + 0.03));
      const pull = (5 + 5.5 * force) * press - (1 + 1.6 * force) * lift;
      for (let i = 0; i < 5; i++) flex[i] += FOLLOW[i][n.finger] * pull;
      grip += (0.3 + 0.7 * force) * ss(s, -0.1, 0.14) * (1 - ss(s, 0.14, 1.1));
    }

    const at = firstAfter(this.onsets, t);
    const since = at ? t - this.onsets[at - 1] : 0;
    const until = at < this.onsets.length ? this.onsets[at] - t : Infinity;
    const ease = at ? ss(since, 0.18, 1.9) * ss(until, 0.04, 0.6) : 0;

    return flex.map((f, i) => {
      const own = this.byFinger[i];
      const k = firstAfter(own, t);
      const next = own[k];
      const wait = next ? next.t - t : Infinity;
      // 같은 손가락으로 곧바로 다시 칠 때는 미리 내려 둘 틈이 없다. 틈이 있어도 건반에서 떨어진 뒤에 시작한다.
      const spare = next && k ? ss(next.t - own[k - 1].up, 0.07, 0.15) * ss(t - own[k - 1].up, 0, 0.09) : 1;
      const ready = wait < 1 ? 1 - ss(wait, 0.12, 0.7) : 0;
      // 손가락마다 풀리는 정도가 조금씩 다르다.
      const angle = f + ease * (3.4 + 0.8 * i) * (1 - ready) - 2.6 * ready;
      // 자기 음에 닿기 직전에는 두 움직임을 모두 끝내고 원래 내려오던 길로 합쳐진다.
      const landing = ss(wait, 0.015, 0.06);
      return {
        mcp: landing * degToRad(angle > 0 ? DOWN * Math.tanh(angle / DOWN) : UP * Math.tanh(angle / UP)) * RANGE[i],
        near: next ? (1 - this.force(next.v)) * (1 - ss(wait, 0.1, 0.34)) * landing * spare : 0,
        midi: next?.midi,
        pip: landing * degToRad(i ? 9 * Math.tanh(0.55 * grip) + 0.35 * Math.max(0, f) + 2 * ready : 0),
      };
    });
  }
}

/** t보다 뒤에 오는 첫 항목의 자리 */
function firstAfter(items: readonly (Note | number)[], t: number) {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const item = items[mid];
    if ((typeof item === 'number' ? item : item.t) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
