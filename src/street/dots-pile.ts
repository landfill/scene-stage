import { ballRadius } from './dots-motion';
import { rng } from './layout';

// 유리통 안에 작은 캡슐을 차례로 떨어뜨린다. 매 프레임 물리 계산 없이,
// 몇 군데를 시도해 바닥이나 이미 놓인 구에 닿는 가장 낮은 자리에 놓는다.
export function capsulePile() {
  const random = rng(185);
  const radius = .665 - ballRadius;
  const diameter2 = (2 * ballRadius) ** 2;
  const pile: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < 120; i++) {
    let best = null;
    for (let j = 0; j < 18; j++) {
      const angle = random() * Math.PI * 2;
      const d = radius * (j % 3 ? Math.sqrt(random()) : 1);
      const x = d * Math.sin(angle), z = d * Math.cos(angle);
      let y = 1.22 + ballRadius;
      for (const p of pile) {
        const dy2 = diameter2 - (x - p.x) ** 2 - (z - p.z) ** 2;
        if (dy2 > 0) y = Math.max(y, p.y + Math.sqrt(dy2));
      }
      if (y < (best?.y ?? 2.34 - ballRadius)) best = { x, y, z };
    }
    if (!best) break;
    pile.push(best);
  }
  return pile;
}
