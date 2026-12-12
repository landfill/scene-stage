// #154. 곡 시각 기준. 60Hz의 프레임 경계와 그 중간에서 모두 공중 엄지 해제를 확인한다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { digits } from '../src/works/piano-recital/hand-mesh.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

for (const [slug, side, start, end] of [
  ['after-the-rain-corridor', 'L', 1573, 1579],
  ['slow-afternoon-waltz', 'L', 6456, 6461],
  ['la-rue-des-souvenirs', 'R', 6960, 6964],
]) {
  test(`${slug} 엄지 해제 경로는 반 프레임 표본에서도 튀지 않고 탐색과 일치한다`, ({ isMobile }) => {
    test.skip(isMobile, '모델 검증은 한 번만 한다');
    const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
    const stage = STAGING[slug];
    const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, stage.direction?.expression ?? stage.expression, stage.comic);
    man.root.position.set(-0.03, 0, 0.44);
    const seg = digits[side][0].segments[2];
    const bone = man.root.getObjectByName(seg.name);
    const tip = (frame) => {
      man.update(frame / 60, 1 / 60, 0, 1);
      man.root.updateMatrixWorld(true);
      return new Vector3(0, seg.length, 0).applyMatrix4(bone.matrixWorld).multiplyScalar(1000);
    };
    for (const phase of [0, 0.5]) {
      const points = Array.from({ length: end - start + 1 }, (_, k) => tip(start + k + phase));
      for (let i = 1; i < points.length; i++) {
        const d = points[i].clone().sub(points[i - 1]);
        expect(d.length(), '한 프레임 이동량(mm)').toBeLessThan(24);
        if (side === 'R') expect(points[i].z, 'B4에서 앞쪽 레일로 빠지지 않는다').toBeLessThan(0);
        if (i < 2) continue;
        const prev = points[i - 1].clone().sub(points[i - 2]);
        if (d.dot(prev) < 0) expect(Math.min(d.length(), prev.length()), '왕복량(mm)').toBeLessThan(10);
      }
      for (let i = 0; i < points.length; i++) {
        tip(start - 60);
        expect(tip(start + i + phase).distanceTo(points[i]), '순차 재생과 탐색의 차이(mm)').toBeLessThan(1e-6);
      }
    }
    man.dispose();
  });
}
