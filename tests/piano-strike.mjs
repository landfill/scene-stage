/**
 * from~to(초) 사이에 가장 빠르게 내려온 속도(m/s). height(t)는 그 시각의 높이(m)를 직접 계산해 돌려준다.
 * 프레임 사이를 보간하면 타건 뒤에 내려간 거리가 타건 전으로 새므로, 구간 밖의 시각은 묻지 않는다.
 */
export function fallSpeed(height, from, to, step = 0.01) {
  const count = Math.max(1, Math.ceil((to - from) / step - 1e-6));
  let speed = 0, before = height(from), last = from;
  for (let i = 1; i <= count; i++) {
    const t = i === count ? to : from + i * step;
    const y = height(t);
    speed = Math.max(speed, (before - y) / (t - last));
    before = y;
    last = t;
  }
  return speed;
}
