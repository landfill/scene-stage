import { MathUtils, Vector3 } from 'three';
import { digits } from './hand-mesh';
import { yawLimits } from './hand-path';
import { BW, WW, KEY_TOP, keySurface, keyX, isBlack } from './piano';
type V3 = Vector3;
const V = () => new Vector3();
const clamp = MathUtils.clamp;
const blackKeys = Array.from({ length: 88 }, (_, index) => index + 21)
  .filter(isBlack)
  .map(keyX);
export const blackCenters = Array.from({ length: 53 }, (_, column) =>
  blackKeys.filter((x) => Math.abs(x - (column - 26) * WW) < WW * 1.6),
);

// 마지막 뼈에 고정된 손끝 정점은 각도 탐색 중에도 같은 비틀림을 쓴다.
// 원본과 같은 배정밀도로 한 번만 회전하고, 연주자가 사라지면 함께 해제한다.
const rolledPads = new WeakMap<V3[], { roll: number; xyz: Float64Array }>();
function rolledPad(pad: V3[], roll: number) {
  const cached = rolledPads.get(pad);
  if (cached && cached.roll === roll) return cached.xyz;
  const rc = Math.cos(roll), rs = Math.sin(roll);
  const xyz = new Float64Array(3 * pad.length);
  let k = 0;
  for (const p of pad) {
    xyz[k++] = p.x * rc + p.z * rs;
    xyz[k++] = p.y;
    xyz[k++] = p.z * rc - p.x * rs;
  }
  rolledPads.set(pad, { roll, xyz });
  return xyz;
}

// ── 손가락 평면 IK ─────────────────────────────────────────
// Fit the yaw and interphalangeal flexion while solving the downward MCP angle
// from key height. A pad may shift in depth as the key pivots beneath it.
export function contactAngles(
  base: V3,
  f: V3,
  l: V3,
  u: V3,
  side: number,
  i: number,
  a: number,
  b: number,
  c: number,
  tip: FingerTarget,
  pad: V3[],
  roll: number,
  minPhi = 0,
) {
  const midi = tip.midi!,
    black = isBlack(midi),
    center = keyX(midi),
    target = tip.point;
  const [lo, hi] = i ? yawLimits[i] : [-Math.PI, Math.PI / 3];
  const maxBend = ((i ? 85 : 62) * Math.PI) / 180;
  const maxPhi = i ? 1.12 : 0.95;
  const half = black ? 0.003 : 0.005;
  // 두 흑건반 중 가까운 쪽이 충돌 한계를 정한다. 없는 쪽은 거리 무한대.
  const left = !black && isBlack(midi - 1) ? keyX(midi - 1) : -Infinity;
  const right = !black && isBlack(midi + 1) ? keyX(midi + 1) : Infinity;
  const wantX = clamp(target.x, center - half, center + half);
  const wantZ = clamp(target.z, -0.139, black ? -0.066 : -0.008);
  const xyz = rolledPad(pad, roll);
  let lastHard = 0;
  function error(yaw: number, bend: number) {
    const cy = Math.cos(yaw),
      sy = side * Math.sin(yaw);
    const dx = f.x * cy + l.x * sy,
      dy = f.y * cy + l.y * sy,
      dz = f.z * cy + l.z * sy;
    const span = a + b * Math.cos(bend) + c * Math.cos(1.7 * bend),
      fall = b * Math.sin(bend) + c * Math.sin(1.7 * bend);
    let phi = clamp(
      Math.atan2(dy, u.y) +
        Math.asin(clamp((base.y - target.y - 0.005) / (Math.hypot(span, fall) * Math.hypot(dy, u.y)), -1, 1)) -
        Math.atan2(fall, span),
      minPhi,
      maxPhi,
    );
    const lx = dy * u.z - dz * u.y,
      ly = dz * u.x - dx * u.z,
      lz = dx * u.y - dy * u.x;
    let score = 0,
      hard = 0;
    for (let pass = 0; pass < 5; pass++) {
      const cp = Math.cos(phi),
        sp = Math.sin(phi),
        reach = cp * span - sp * fall,
        drop = sp * span + cp * fall;
      const x = base.x + dx * reach - u.x * drop,
        y = base.y + dy * reach - u.y * drop,
        z = base.z + dz * reach - u.z * drop;
      const distal = phi + 1.7 * bend,
        cs = Math.cos(distal),
        sn = Math.sin(distal);
      let closest = Infinity,
        gap = Infinity,
        allGap = Infinity,
        neighbor = 0;
      for (let k = 0; k < xyz.length; k += 3) {
        const tx = xyz[k], ty = xyz[k + 1], tz = xyz[k + 2];
        const along = ty * cs + tz * sn,
          down = ty * sn - tz * cs;
        const px = x + dx * along - u.x * down + lx * tx,
          py = y + dy * along - u.y * down + ly * tx,
          pz = z + dz * along - u.z * down + lz * tx;
        let outside = Math.max(
          Math.abs(px - center) - (black ? BW * 0.41 : WW / 2 - 0.0006),
          -0.15 - pz,
          pz - (black ? -0.059 : 0),
        );
        const distance = Math.min(Math.abs(px - left), Math.abs(px - right));
        if (!black && pz < -0.055) outside = Math.max(outside, BW / 2 - distance);
        closest = Math.min(closest, outside);
        if (outside <= 0) gap = Math.min(gap, py - target.y);
        allGap = Math.min(allGap, py - target.y);
        if (!black && pz >= -0.151 && pz <= 0.001 && py < KEY_TOP + 0.001) {
          neighbor = Math.max(neighbor, Math.abs(px - center) - WW / 2 - 0.0003);
          neighbor = Math.max(neighbor, Math.min(-0.053 - pz, BW / 2 + 0.0003 - distance));
        }
      }
      if (!Number.isFinite(gap)) gap = allGap;
      score =
        100 * Math.max(0, closest + 0.001) ** 2 +
        25 * neighbor ** 2 +
        45 * gap ** 2 +
        0.12 * (x - wantX) ** 2 +
        0.1 * (z - wantZ) ** 2;
      hard = Math.max(0, closest) + neighbor + Math.max(0, Math.abs(gap) - 0.00018);
      if (Math.abs(gap) < 0.00004 || pass === 4) break;
      phi = clamp(phi + gap / Math.max(0.012, reach * u.y + drop * dy), minPhi, maxPhi);
    }
    lastHard = hard;
    return score + 0.00002 * ((yaw - tip.yaw) ** 2 + (bend - tip.bend) ** 2);
  }
  let yaw = tip.yaw,
    bend = tip.bend,
    score = error(yaw, bend),
    bestHard = lastHard;
  const search = (startYaw: number, startBend: number, firstStep: number, minStep: number) => {
    let y = startYaw,
      t = startBend,
      v = error(y, t),
      h = lastHard;
    for (let step = firstStep; step > minStep; step *= 0.5) {
      for (let pass = 0; pass < 4; pass++) {
        const before = v;
        for (const sign of [-1, 1]) {
          const q = clamp(y + sign * step, lo, hi),
            e = error(q, t);
          if (e < v) {
            y = q;
            v = e;
            h = lastHard;
          }
          const k = clamp(t + sign * step, 0, maxBend),
            p = error(y, k);
          if (p < v) {
            t = k;
            v = p;
            h = lastHard;
          }
        }
        // 축 방향이 능선에 걸렸을 때 대각선((±step, ±step))으로 부드럽게 내려간다.
        if (v === before) {
          for (const sy of [-1, 1]) {
            for (const st of [-1, 1]) {
              const q = clamp(y + sy * step, lo, hi),
                k = clamp(t + st * step, 0, maxBend),
                e = error(q, k);
              if (e < v) {
                y = q;
                t = k;
                v = e;
                h = lastHard;
              }
            }
          }
        }
        if (before === v) break;
      }
    }
    if (v < score) {
      score = v;
      yaw = y;
      bend = t;
      bestHard = h;
    }
  };
  // 항상 (tip.yaw, tip.bend) 근방에서 연속적으로 미세 조정해 임계치 경계 튐(cliff)을 없앤다.
  search(yaw, bend, 0.12, 0.001);
  // 실제 건반 이탈·이웃 충돌·접촉 오차(hard > 0)가 남을 때만 넓은 멀티스타트 탐색으로 넘어간다.
  if (bestHard > 0) {
    for (const start of [0, 0.68, 1.35]) {
      if (bestHard <= 0) break;
      search(yaw, start === 0 ? bend : Math.min(start, maxBend), 0.32, 0.002);
    }
  }
  return [yaw, bend];
}

export type PlacedFinger = { side: number; finger: number; joints: V3[] };
export type FingerTarget = {
  destination?: number;
  thumbLift?: number;
  yaw: number;
  bend: number;
  point: V3;
  weight: number;
  midi?: number;
  pressure: number;
};

export interface HandRig {
  side: 1 | -1;
  wrist: V3;
  f: V3;
  u: V3;
  l: V3;
}

/** 자유 손가락의 [벌림, 첫 관절, 둘째 관절, 끝 관절]이 건반·옆 손가락을 얼마나 침범하는지(m) 잰다. */
export function archClearance(
  H: HandRig,
  i: number,
  base: V3,
  tip: FingerTarget | undefined,
  placed: PlacedFinger[],
  pad: V3[],
  o: V3,
  previous: V3 | undefined,
  maxTravel: number,
) {
  const { side, f, u, l } = H;
  const { segments, contactLength: c } = digits[side > 0 ? 'R' : 'L'][i];
  const a = segments[0].length,
    b = segments[1].length;
  // 마지막 평가에서 흰건반·흑건반을 각각 침범한 깊이
  const hit = { white: 0, black: 0 };
  // 같은 손가락의 후보를 반복 평가할 때 이전 후보의 임시 벡터를 재사용한다.
  const front = V(), axis = V(), normal = V(), tx = V(), tmp = V();
  const p1 = V(), p2 = V(), p3 = V(), joints = [p1, p2, p3];
  const direction = (x: number) => axis.copy(front).multiplyScalar(Math.cos(x)).addScaledVector(u, -Math.sin(x));
  const dst = tip?.destination;
  const dstPressure = tip && dst !== undefined ? tip.pressure : 0;
  const dstBlack = dst !== undefined && isBlack(dst);
  const dstX = dst !== undefined ? keyX(dst) : 0;
  const evaluate = (values: number[]) => {
    hit.white = hit.black = 0;
    const [yaw, first, pip, dip] = values;
    front.copy(f)
      .multiplyScalar(Math.cos(yaw))
      .addScaledVector(l, side * Math.sin(yaw));
    p1.copy(base).addScaledVector(direction(first), a);
    p2.copy(p1).addScaledVector(direction(first + pip), b);
    const distal = first + pip + dip;
    direction(distal);
    normal.copy(u)
      .multiplyScalar(Math.cos(distal))
      .addScaledVector(front, Math.sin(distal))
      .applyAxisAngle(axis, segments[2].roll);
    tx.crossVectors(axis, normal);
    p3.copy(p2).addScaledVector(axis, segments[2].length);
    const displacement = previous ? p3.distanceTo(previous) : 0;
    let violation = Math.max(0, displacement - maxTravel);
    for (const other of placed) {
      const adjacent = side === other.side && i && other.finger && Math.abs(i - other.finger) === 1;
      for (let j = adjacent ? 0 : 2; j < 3; j++) {
        const delta = tmp.subVectors(joints[j], other.joints[j]);
        violation = Math.max(violation, (j === 2 ? 0.0164 : 0.0144) - delta.length());
        if (adjacent) violation = Math.max(violation, 0.001 - (i - other.finger) * side * delta.dot(l));
      }
    }
    const keyGap = (x: number, y: number, z: number) => {
      if (z < -0.151) return;
      if (z > 0.001) {
        // 건반 앞쪽 나무 레일(key slip) 아래로 자유 손가락이 꺾여 떨어지는 단일 프레임 튐 방지
        if (z < 0.08) violation = Math.max(violation, KEY_TOP - 0.008 - y);
        return;
      }
      // 자동 운지 타건 직전·해제 직후에는 자신의 대상 건반(dst)이 실제로 눌려 움직이는 높이를 따라 부드럽게 내려가고 올라온다.
      const onDstWhite = dst !== undefined && !dstBlack && dstPressure > 0 && Math.abs(x - dstX) <= WW / 2 + 0.0008;
      const whiteTop = onDstWhite ? keySurface(dst!, z, dstPressure) - 0.0004 : KEY_TOP + 0.0002;
      const wv = Math.min(whiteTop - y, z + 0.151, 0.001 - z);
      if (wv > hit.white) hit.white = wv;
      violation = Math.max(violation, wv);
      if (z > (dstPressure > 0 ? -0.0548 : -0.054)) return;
      const blackPad = dstPressure > 0 ? 0.00005 : 0.00045;
      const blackZEdge = dstPressure > 0 ? -0.0548 : -0.054;
      for (const k of blackCenters[Math.round(x / WW) + 26] ?? []) {
        const isDstKey = dst !== undefined && dstBlack && dstPressure > 0 && Math.abs(k - dstX) < 0.0001;
        const blackTop = isDstKey
          ? keySurface(dst!, z, dstPressure) + 0.00005
          : KEY_TOP + (dstPressure > 0 ? 0.01805 : 0.0185);
        const bv = Math.min(BW / 2 + blackPad - Math.abs(k - x), blackTop - y, z + 0.151, blackZEdge - z);
        if (bv > hit.black) hit.black = bv;
        violation = Math.max(violation, bv);
      }
    };

    tmp.copy(p1).lerp(p2, 0.5).add(o);
    keyGap(tmp.x, tmp.y, tmp.z);
    keyGap(p2.x + o.x, p2.y + o.y, p2.z + o.z);
    const pt = tmp.copy(p2).addScaledVector(axis, c).add(o);
    for (const v of pad)
      keyGap(
        pt.x + tx.x * v.x + axis.x * v.y + normal.x * v.z,
        pt.y + tx.y * v.x + axis.y * v.y + normal.y * v.z,
        pt.z + tx.z * v.x + axis.z * v.y + normal.z * v.z,
      );
    // Prefer an easier return to the arch when several clear poses fit.
    return violation + 0.005 * Math.max(0, displacement - 0.60 * maxTravel);
  };
  return { evaluate, hit };
}

// Find the closest lifted arch that clears the keyboard and neighbouring
// phalanges. The wrist stays fixed while the free digit changes its flexion.
export function freeArch(
  H: HandRig,
  i: number,
  base: V3,
  tip: FingerTarget | undefined,
  angles: number[],
  minPhi: number,
  placed: PlacedFinger[],
  pad: V3[],
  o: V3,
  previous: V3 | undefined,
  maxTravel: number,
) {
  const minYaw = -Math.PI / 30,
    maxYaw = Math.PI / 30;
  const initial = angles.slice();
  const minBend = i && (!tip || tip.weight < 0.00001) ? (Math.PI * 40) / 180 : 0;
  const maxPip = tip ? Math.min((85 * Math.PI) / 180, Math.max(initial[2] + (10 * Math.PI) / 180, (55 * Math.PI) / 180)) : (55 * Math.PI) / 180;
  const limits = i
    ? [
        [minYaw, maxYaw],
        [minPhi, 1.12],
        [minBend, maxPip],
        [((tip ? 0 : 20) * Math.PI) / 180, ((tip ? 65 : 30) * Math.PI) / 180],
      ]
    : [
        [-2.65, 0.15],
        [minPhi, 0.95],
        [0, 1.08],
        [0, 0.75],
      ];
  const { evaluate, hit } = archClearance(H, i, base, tip, placed, pad, o, previous, maxTravel);
  let best = evaluate(angles);
  const initWhiteViol = hit.white,
    initBlackViol = hit.black;
  if (best > 0) {
    const ideal = angles.slice();
    const penalty = (v: number[]) =>
      v.reduce((sum, x, j) => sum + (x - initial[j]) ** 2 * (j === 0 ? 4 : 1), 0) * 0.0001;
    const refineSeed = (trial: number[], firstStep: number, minStep: number) => {
      let score = evaluate(trial) + penalty(trial);
      for (let step = firstStep; step > minStep; step *= 0.5) {
        for (let pass = 0; pass < 3; pass++) {
          const before = score;
          for (const j of [1, 2, 3, 0]) {
            const old = trial[j];
            let pick = old;
            for (const sign of [-1, 1]) {
              trial[j] = clamp(old + step * sign, limits[j][0], limits[j][1]);
              const e = evaluate(trial) + penalty(trial);
              if (e < score) {
                score = e;
                pick = trial[j];
              }
            }
            trial[j] = pick;
          }
          if (score === before) break;
        }
      }
      return { trial, score, viol: evaluate(trial) };
    };
    let bestViol = best;
    const accept = (res: { trial: number[]; score: number; viol: number }) => {
      if (res.score < best || (bestViol >= 0.000001 && res.viol < bestViol)) {
        best = res.score;
        bestViol = res.viol;
        angles.splice(0, 4, ...res.trial);
      }
    };
    // 1~3단계: 항상 현재 아치(ideal)에서 보폭을 단계적으로 넓혀 가며 풀어 급격한 시드 점프·엄지 100° 튐을 막는다.
    // 자유 엄지가 건반과 충돌해 큰 변형(best > 5e-6)이 남으면 0.06 조기 종료로 갇히지 않도록 0.18 보폭까지 함께 비교한다.
    const thumbKeyHit = !i && (initWhiteViol > 0 || initBlackViol > 0);
    for (const [firstStep, minStep] of [
      [0.06, 0.001],
      [0.18, 0.001],
      [0.36, 0.002],
    ]) {
      accept(refineSeed(ideal.slice(), firstStep, minStep));
      if (bestViol < 0.000001 && !(thumbKeyHit && best > 0.000005 && firstStep < 0.18)) break;
    }
    // 건반과 충돌한 자유 엄지가 큰 변형을 남길 때는 상향 굽힘 완화 시드(건반 면·앞끝 이탈 방지)와,
    // 흑건반 충돌 시 좌우 요 이웃 시드(±0.12 rad)를 함께 비교해 변형이 가장 작은 해를 일관되게 고른다.
    if (thumbKeyHit && best > 0.000005) {
      accept(refineSeed([ideal[0], limits[1][0], Math.max(limits[2][0], ideal[2] - 0.25), ideal[3]], 0.12, 0.001));
      if (initBlackViol > 0) {
        accept(
          refineSeed([clamp(ideal[0] - 0.12, limits[0][0], limits[0][1]), ideal[1], ideal[2], ideal[3]], 0.12, 0.001),
        );
        accept(
          refineSeed([clamp(ideal[0] + 0.12, limits[0][0], limits[0][1]), ideal[1], ideal[2], ideal[3]], 0.12, 0.001),
        );
      }
    }
    // 3.5단계: 움직이는 건반(dstPressure > 0) 위의 비엄지 손가락이 흑건반 회피로 크게 펴지며(angles[2] < ideal[2] - 0.1) 들릴 때는,
    // 자연스럽게 한 단계 더 굽힌 아치 시드도 비교해 변형이 작은 쪽을 선택해 해제 직후 상하 왕복을 막는다.
    if (i && tip && tip.destination !== undefined && tip.pressure > 0 && best > 0.000015 && angles[2] < ideal[2] - 0.1 && ideal[2] < limits[2][1] - 0.05) {
      const curled = [
        ideal[0],
        ideal[1],
        clamp(Math.max(ideal[2] + 0.25, (50 * Math.PI) / 180), limits[2][0], limits[2][1]),
        clamp(Math.max(ideal[3] + 0.12, (30 * Math.PI) / 180), limits[3][0], limits[3][1]),
      ];
      accept(refineSeed(curled, 0.18, 0.001));
    }
    if (bestViol >= 0.000001) {
      // 4단계: ideal에서 갇힐 때만 인접한 대체 시드(엄지는 현재 각도 근방 우선, 극단 각도는 최후)를 시도한다.
      const fallbackSeeds: number[][] = i
        ? [
            [ideal[0], limits[1][0], ideal[2], ideal[3]],
            [0, limits[1][0], limits[2][0], limits[3][0]],
            [limits[0][0], limits[1][0], limits[2][0], limits[3][0]],
            [limits[0][1], limits[1][0], limits[2][0], limits[3][0]],
            [ideal[0], 0.83, limits[2][0], limits[3][0]],
          ]
        : [
            [clamp(ideal[0] + 0.45, limits[0][0], limits[0][1]), limits[1][0], limits[2][0], limits[3][0]],
            [clamp(ideal[0] - 0.45, limits[0][0], limits[0][1]), limits[1][0], limits[2][0], limits[3][0]],
            [0, limits[1][0], limits[2][0], limits[3][0]],
            [limits[0][0], limits[1][0], limits[2][0], limits[3][0]],
            [limits[0][1], limits[1][0], limits[2][0], limits[3][0]],
          ];
      for (const trial of fallbackSeeds) {
        accept(refineSeed(trial, 0.36, 0.002));
        if (bestViol < 0.000001) break;
      }
    }
  }
  return angles;
}
