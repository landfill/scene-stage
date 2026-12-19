// 손잡이 한 바퀴 뒤에 반환구를 지나 보도에서 두 번 튀는 캡슐. 단위는 초와 미터.
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const revealAt = 2.04;
export const finishAt = 2.52;
export const ballRadius = 0.11;

export function dispenseAt(t: number) {
  const close = smooth(t / .52) * (1 - smooth((t - revealAt) / (finishAt - revealAt)));
  const turn = smooth((t - .25) / .93);
  // 걸쇠를 넘을 때마다 살짝 감속하고 마지막에 손잡이가 제자리에 걸린다.
  const angle = turn * Math.PI * 2 - .035 * Math.sin(turn * 20 * Math.PI)
    + .09 * Math.sin(clamp((t - 1.08) / .21) * Math.PI);
  const roll = clamp((t - 1.14) / .86);
  const depth = .62 + .73 * (1 - (1 - roll) ** 2);
  const fall = Math.max(0, t - 1.30);
  const height = .30;
  const drop = Math.sqrt(2 * height / 9.81);
  const bounce = (age: number, duration: number) => 4.905 * age * (duration - age);
  const y = ballRadius + (fall < drop ? height - 4.905 * fall * fall
    : fall < drop + .22 ? bounce(fall - drop, .22)
    : fall < drop + .32 ? bounce(fall - drop - .22, .10) : 0);
  return { close, angle, depth, y, visible: t > 1.14 && t < revealAt, turn };
}
export type DispenseFrame = ReturnType<typeof dispenseAt>;
