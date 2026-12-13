// 반 마디 간격으로 지나가는 위치. 악보 시각으로 계산해 탐색·일시정지 때도 같은 자세를 얻는다.
import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { deskTop, DESK_TILT } from './piano';
import type { Beat } from './sets';
import { buildButterfly } from './waltz-butterfly';

const { lerp, smoothstep: ss } = MathUtils;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const perch = deskTop(.31);
const approach = new CatmullRomCurve3([
  V(-2.77, 1.77, -.87), V(-2.08, 1.41, -.57), V(-1.32, 1.56, -.11), V(-.62, 1.29, .095),
  V(-.104, 1.07, .119), V(-.013, 1.164, .116), V(.034, 1.177, .12), V(.075, 1.112, .065),
  V(.21, 1.064, -.053), V(.324, 1.16, -.094), V(.415, 1.26, -.165), V(.375, 1.32, -.256),
  V(.315, 1.284, -.34), perch,
]);
const depart = new CatmullRomCurve3([
  perch, V(.19, 1.375, -.352), V(-.27, 1.438, -.276),
  V(-1.02, 1.66, -.39), V(-1.89, 1.48, -.58), V(-2.8, 1.83, -.87),
]);

export function buildWaltzFlight() {
  const { root, flap, dispose } = buildButterfly();
  root.visible = false;
  return {
    root, dispose,
    update(b: Beat) {
      const m = b.bar + b.phase;
      root.visible = !!b.butterfly && b.motion && m > 27 && m < 37;
      if (!root.visible) return;
      const land = ss(m, 33, 33.5), rise = ss(m, 34.5, 35);
      const air = 1 - land + rise;
      // 끝 반 마디만 감속하고 이륙할 때 역순으로 가속한다.
      if (m < 33.5) {
        const k = Math.max(0, (m - 33) * 2);
        approach.getPoint((m - 27 + .5*k*k*(1-k)) / 6.5, root.position);
      } else if (m <= 34.5) root.position.copy(perch);
      else {
        const k = Math.min(1, (m - 34.5) * 2);
        depart.getPoint((m - 34.5 - .5*k*(1-k)*(1-k)) / 2.5, root.position);
      }
      root.scale.setScalar(ss(m, 27, 27.48) * (1 - ss(m, 36.52, 37)));
      const phase = b.t * Math.PI * 2;
      const beat = Math.sin(phase * 4.6 + 1.35 * Math.sin(phase * .79));
      root.position.y += air * (.013 * Math.sin(phase * 1.32) + .004 * beat);
      const yaw = -1.72 + 1.11 * ss(m, 29.62, 31) + 1.28 * ss(m, 31.8, 32.92) + .62 * rise;
      root.rotation.set(
        lerp(DESK_TILT, .31 + .12 * Math.cos(phase * .68), air),
        lerp(Math.PI / 2, yaw, air), air * .34 * Math.sin(phase * .73), 'XYZ',
      );
      flap(lerp(.65 + .46 * Math.sin(phase * .72), .48 + .73 * beat, air));
    },
  };
}
