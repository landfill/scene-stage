// 위에서 본 스킨 삼각형을 수평선으로 자른다. 겹치는 구간을 합쳐야 손바닥
// 아래쪽 피부나 굽은 마디가 실제로 가리는 부분을 배경으로 세지 않는다.
function coveredAt(triangles, y) {
  const intervals = [];
  for (const triangle of triangles) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 3; i++) {
      const a = triangle[i], b = triangle[(i + 1) % 3];
      if ((a.y > y) === (b.y > y)) continue;
      const x = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    if (lo < hi) intervals.push([lo, hi]);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  const covered = [];
  for (const interval of intervals) {
    const last = covered.at(-1);
    if (!last || interval[0] > last[1] + 1e-8) covered.push(interval);
    else last[1] = Math.max(last[1], interval[1]);
  }
  return covered;
}

export function webOpenings(triangles, digits) {
  const xAt = ({ base, cap }, y) => {
    const t = Math.max(0, Math.min(1, (y - base.y) / (cap.y - base.y)));
    return base.x + (cap.x - base.x) * t;
  };
  return digits.slice(1).map((b, i) => {
    const a = digits[i], knuckle = (a.base.y + b.base.y) / 2;
    for (let y = Math.min(a.base.y, b.base.y) - 0.020; y < Math.min(a.cap.y, b.cap.y); y += 0.00025) {
      const segments = coveredAt(triangles, y);
      for (let j = 1; j < segments.length; j++) {
        const lo = segments[j - 1][1], hi = segments[j][0], x = (lo + hi) / 2;
        if (hi - lo < 0.00075 || x <= xAt(a, y) || x >= xAt(b, y)) continue;
        return { x, y, offset: (y - knuckle) / ((a.width + b.width) / 2) };
      }
    }
    throw new Error(`${i + 1}·${i + 2}번 손가락 사이에서 건반이 보이는 틈을 찾을 수 없음`);
  });
}
