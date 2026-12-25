import type { UV } from './labels';
import { SIGN } from './layout';
import type { StreetWorld } from './world';

type Corners = NonNullable<ReturnType<StreetWorld['projectPts']>>;

/**
 * 건물 이름과 작품 줄은 어느 안내판에서나 같은 자리에 인쇄된다.
 * 한 번만 글자판과 같은 비율로 배치하고, 이동할 때 판 전체의 원근만 바꾼다.
 */
export function prepareSignPlane(plane: HTMLElement, world: StreetWorld) {
  const width = 240, height = width * SIGN.h / SIGN.w;
  plane.style.width = width + 'px';
  plane.style.height = height + 'px';
  const rows: (UV & { button: HTMLButtonElement; line: boolean })[] = [];
  for (const button of plane.querySelectorAll<HTMLButtonElement>('#sign button')) {
    const uv = world.signUV(button.dataset.line ?? button.dataset.go!);
    if (!uv) {
      button.hidden = true;
      continue;
    }
    const { u0, u1, v0, v1 } = uv;
    button.style.left = u0 * 100 + '%';
    button.style.top = v0 * 100 + '%';
    button.style.width = (u1 - u0) * 100 + '%';
    button.style.height = (v1 - v0) * 100 + '%';
    rows.push({ ...uv, button, line: !!button.dataset.line });
  }
  plane.querySelector<HTMLElement>('#sign-zoom')!.style.height = Math.min(...rows.map(row => row.v0)) * 100 + '%';

  return ([bl, , tr, tl]: Corners, W: number, H: number) => {
    // 투영 전의 판은 직사각형이다. 왼쪽 위 깊이를 1로 맞추고 두 변의 깊이 차를
    // CSS의 w 성분에 보존해야 제목 아래쪽이 첫 줄을 덮지 않는다.
    const right = tr.depth / tl.depth, down = bl.depth / tl.depth;
    const ux = tr.x * right - tl.x, uy = tr.y * right - tl.y, uw = right - 1;
    const vx = bl.x * down - tl.x, vy = bl.y * down - tl.y, vw = down - 1;
    plane.style.transform = `matrix3d(${ux / width},${uy / width},0,${uw / width},${vx / height},${vy / height},0,${vw / height},0,0,1,0,${tl.x},${tl.y},0,1)`;

    // 화면 밖으로 넘어간 줄은 초점을 받지 않는다. DOM을 읽지 않고 같은 투영으로 판정한다.
    const point = (u: number, v: number) => {
      const w = 1 + uw * u + vw * v;
      return { x: (tl.x + ux * u + vx * v) / w, y: (tl.y + uy * u + vy * v) / w };
    };
    let smallest = Infinity;
    for (const { button, line, u0, u1, v0, v1 } of rows) {
      const a = point(u0, v0), b = point(u1, v0), c = point(u0, v1), d = point(u1, v1);
      const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      const hidden = area < 60 || Math.max(a.x, b.x, c.x, d.x) < 0 || Math.min(a.x, b.x, c.x, d.x) > W
        || Math.max(a.y, b.y, c.y, d.y) < 0 || Math.min(a.y, b.y, c.y, d.y) > H;
      if (button.hidden !== hidden) button.hidden = hidden;
      if (!hidden && line) smallest = Math.min(smallest, area / Math.hypot(b.x - a.x, b.y - a.y));
    }
    return smallest;
  };
}
