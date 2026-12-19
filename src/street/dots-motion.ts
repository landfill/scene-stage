// 코인 투입, 손잡이 한 바퀴, 캡슐 배출을 한 시계로 움직인다. 단위는 초와 미터.
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const coinContactAt = .74;
export const turnAt = .95;
const rollAt = turnAt + .89;
export const dropAt = turnAt + 1.05;
export const revealAt = turnAt + 1.79;
export const finishAt = revealAt + .48;
export const ballRadius = 0.11;

// 투입구에 닿기 전에 동전을 세우고 마지막에는 홈을 따라 직선으로 밀어 넣는다.
function coinAt(t: number) {
  if (t <= .06 || t >= .89) return null;
  const approach = smooth((t - .33) / .29);
  return {
    approach,
    lift: .34 * (smooth((t - .06) / .30) - 1) - .08 * (1 - approach),
    twist: .65 * (1 - smooth((t - .16) / .35)),
    tilt: smooth((t - .45) / .17),
    insert: smooth((t - .62) / .27),
    size: smooth((t - .06) / .14),
  };
}

export function dispenseAt(t: number) {
  const close = smooth(t / .52) * (1 - smooth((t - revealAt) / (finishAt - revealAt)));
  const turn = smooth((t - turnAt) / .93);
  // 걸쇠를 넘을 때마다 살짝 감속하고 마지막에 손잡이가 제자리에 걸린다.
  const angle = turn * Math.PI * 2 - .035 * Math.sin(turn * 20 * Math.PI)
    + .09 * Math.sin(clamp((t - turnAt - .83) / .21) * Math.PI);
  const roll = clamp((t - rollAt) / .86);
  const depth = .62 + .73 * (1 - (1 - roll) ** 2);
  const fall = Math.max(0, t - dropAt);
  const height = .30;
  const drop = Math.sqrt(2 * height / 9.81);
  const bounce = (age: number, duration: number) => 4.905 * age * (duration - age);
  const y = ballRadius + (fall < drop ? height - 4.905 * fall * fall
    : fall < drop + .22 ? bounce(fall - drop, .22)
    : fall < drop + .32 ? bounce(fall - drop - .22, .10) : 0);
  const phase = t < turnAt ? 'coin'
    : t < rollAt ? 'turn'
    : fall < drop ? 'roll'
    : t < revealAt ? 'bounce' : 'reveal';
  return { close, coin: coinAt(t), phase, angle, depth, y, visible: t > rollAt && t < revealAt, turn };
}
export type DispenseFrame = ReturnType<typeof dispenseAt>;
