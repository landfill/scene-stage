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

// 한 쌍의 손가락 중심선 사이에서 피부로 덮이지 않은 폭만 합산한다.
export function fingerWidth(triangles, { base, pip }) {
  const x = (base.x + pip.x) / 2;
  const covered = coveredAt(triangles, (base.y + pip.y) / 2);
  const [left, right] = covered.find(([lo, hi]) => lo <= x && x <= hi);
  return right - left;
}

export function webWidths(triangles, a, b) {
  return [0, 0.5, 1, 2].map(t => {
    const line = d => ({
      x: d.base.x + t * (d.pip.x - d.base.x),
      y: d.base.y + t * (d.pip.y - d.base.y),
    });
    const left = line(a), right = line(b);
    // 짧은 손가락 끝 2.5mm 안쪽에서 두 끝마디가 실제로 겹치는 깊이를 자른다.
    // 둥근 끝 바로 바깥의 빈 배경을 손가락 사이 폭으로 더하지 않는다.
    const y = t === 2 ? Math.min(a.cap.y, b.cap.y) - 0.0025 : (left.y + right.y) / 2;
    const min = t === 2 ? Math.min(a.dip.x, a.cap.x) : left.x;
    const max = t === 2 ? Math.max(b.dip.x, b.cap.x) : right.x;
    const segments = coveredAt(triangles, y);
    let width = 0;
    for (let i = 1; i < segments.length; i++) {
      const lo = Math.max(segments[i - 1][1], min);
      const hi = Math.min(segments[i][0], max);
      width += Math.max(0, hi - lo);
    }
    return width;
  });
}

export function thumbOpening(triangles, a, b) {
  const xAt = ({ base, cap }, y) => {
    const t = Math.max(0, Math.min(1, (y - base.y) / (cap.y - base.y)));
    return base.x + (cap.x - base.x) * t;
  };
  for (let y = Math.min(a.base.y, b.base.y) - 0.020; y < Math.min(a.cap.y, b.cap.y); y += 0.00025) {
    const segments = coveredAt(triangles, y);
    for (let j = 1; j < segments.length; j++) {
      const lo = segments[j - 1][1], hi = segments[j][0], x = (lo + hi) / 2;
      if (hi - lo >= 0.00075 && x > xAt(a, y) && x < xAt(b, y)) return { x, y };
    }
  }
  throw new Error('엄지·검지 사이에서 건반이 보이는 틈을 찾을 수 없음');
}
