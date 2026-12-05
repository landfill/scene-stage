import { MathUtils, Vector3 } from 'three';
import { digits } from './hand-mesh';
import { yawLimits } from './hand-path';
import { BW, WW, KEY_TOP, keyX, isBlack } from './piano';
type V3 = Vector3;
const V = () => new Vector3();
const clamp = MathUtils.clamp;
const blackKeys = Array.from({ length: 88 }, (_, index) => index + 21)
  .filter(isBlack)
  .map(keyX);
export const blackCenters = Array.from({ length: 53 }, (_, column) =>
  blackKeys.filter((x) => Math.abs(x - (column - 26) * WW) < WW * 1.6),
);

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
  const neighbors = black ? [] : [midi - 1, midi + 1].filter(isBlack).map(keyX);
  const wantX = clamp(target.x, center - half, center + half);
  const wantZ = clamp(target.z, -0.139, black ? -0.066 : -0.008);
  const rc = Math.cos(roll),
    rs = Math.sin(roll);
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
    let score = 0;
    for (let pass = 0; pass < 2; pass++) {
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
      for (const pt of pad) {
        const tx = pt.x * rc + pt.z * rs,
          tz = pt.z * rc - pt.x * rs;
        const along = pt.y * cs + tz * sn,
          down = pt.y * sn - tz * cs;
        const px = x + dx * along - u.x * down + lx * tx,
          py = y + dy * along - u.y * down + ly * tx,
          pz = z + dz * along - u.z * down + lz * tx;
        let outside = Math.max(
          Math.abs(px - center) - (black ? BW * 0.41 : WW / 2 - 0.0006),
          -0.15 - pz,
          pz - (black ? -0.059 : 0),
        );
        if (!black && pz < -0.055) for (const n of neighbors) outside = Math.max(outside, BW / 2 - Math.abs(px - n));
        closest = Math.min(closest, outside);
        if (outside <= 0) gap = Math.min(gap, py - target.y);
        allGap = Math.min(allGap, py - target.y);
        if (!black && pz >= -0.151 && pz <= 0.001 && py < KEY_TOP + 0.001) {
          neighbor = Math.max(neighbor, Math.abs(px - center) - WW / 2 - 0.0003);
          for (const n of neighbors)
            neighbor = Math.max(neighbor, Math.min(-0.053 - pz, BW / 2 + 0.0003 - Math.abs(px - n)));
        }
      }
      if (!Number.isFinite(gap)) gap = allGap;
      score =
        100 * Math.max(0, closest + 0.001) ** 2 +
        25 * neighbor ** 2 +
        45 * gap ** 2 +
        0.12 * (x - wantX) ** 2 +
        0.04 * (z - wantZ) ** 2;
      if (pass === 0) phi = clamp(phi + gap / Math.max(0.012, reach * u.y + drop * dy), minPhi, maxPhi);
    }
    return score + 0.0000002 * ((yaw - tip.yaw) ** 2 + (bend - tip.bend) ** 2);
  }
  let yaw = tip.yaw,
    bend = tip.bend,
    score = error(yaw, bend);
  for (const start of [0, 0.68, 1.35]) {
    if (score < 0.000001) break;
    let y = yaw,
      t = start === 0 ? bend : Math.min(start, maxBend),
      v = error(y, t);
    for (let step = 0.32; step > 0.002; step *= 0.5) {
      for (let pass = 0; pass < 4; pass++) {
        const before = v;
        for (const sign of [-1, 1]) {
          const q = clamp(y + sign * step, lo, hi),
            e = error(q, t);
          if (e < v) {
            y = q;
            v = e;
          }
          const k = clamp(t + sign * step, 0, maxBend),
            p = error(y, k);
          if (p < v) {
            t = k;
            v = p;
          }
        }
        if (before === v) break;
      }
    }
    if (v < score) {
      score = v;
      yaw = y;
      bend = t;
    }
  }
  return [yaw, bend];
}

export type PlacedFinger = { side: number; finger: number; joints: V3[] };
export type FingerTarget = {
  destination?: number;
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
  const { side, f, u, l } = H;
  const { segments, contactLength: c } = digits[side > 0 ? 'R' : 'L'][i];
  const a = segments[0].length,
    b = segments[1].length;
  const minYaw = -Math.PI / 30,
    maxYaw = Math.PI / 30;
  const initial = angles.slice();
  const minBend = i && (!tip || tip.weight < 0.00001) ? (Math.PI * 40) / 180 : 0;
  const limits = i
    ? [
        [minYaw, maxYaw],
        [minPhi, 1.12],
        [minBend, ((tip ? 85 : 55) * Math.PI) / 180],
        [((tip ? 0 : 20) * Math.PI) / 180, ((tip ? 65 : 30) * Math.PI) / 180],
      ]
    : [
        [-2.65, 0.15],
        [minPhi, 0.95],
        [0, 1.08],
        [0, 0.75],
      ];
  const evaluate = (values: number[]) => {
    const [yaw, first, pip, dip] = values;
    const front = f
      .clone()
      .multiplyScalar(Math.cos(yaw))
      .addScaledVector(l, side * Math.sin(yaw));
    const direction = (x: number) => front.clone().multiplyScalar(Math.cos(x)).addScaledVector(u, -Math.sin(x));
    const p1 = base.clone().addScaledVector(direction(first), a);
    const p2 = p1.clone().addScaledVector(direction(first + pip), b);
    const distal = first + pip + dip,
      axis = direction(distal);
    const normal = u
      .clone()
      .multiplyScalar(Math.cos(distal))
      .addScaledVector(front, Math.sin(distal))
      .applyAxisAngle(axis, segments[2].roll);
    const tx = V().crossVectors(axis, normal);
    const p3 = p2.clone().addScaledVector(axis, segments[2].length);
    const joints = [p1, p2, p3];
    const displacement = previous ? p3.distanceTo(previous) : 0;
    let violation = Math.max(0, displacement - maxTravel);
    for (const other of placed) {
      const adjacent = side === other.side && i && other.finger && Math.abs(i - other.finger) === 1;
      for (let j = adjacent ? 0 : 2; j < 3; j++) {
        const delta = joints[j].clone().sub(other.joints[j]);
        violation = Math.max(violation, (j === 2 ? 0.0164 : 0.0144) - delta.length());
        if (adjacent) violation = Math.max(violation, 0.001 - (i - other.finger) * side * delta.dot(l));
      }
    }
    const keyGap = (x: number, y: number, z: number) => {
      if (z < -0.151 || z > 0.001) return;
      violation = Math.max(violation, Math.min(KEY_TOP + 0.0002 - y, z + 0.151, 0.001 - z));
      if (z > -0.054) return;
      for (const k of blackCenters[Math.round(x / WW) + 26] ?? [])
        violation = Math.max(
          violation,
          Math.min(BW / 2 + 0.00045 - Math.abs(k - x), KEY_TOP + 0.0185 - y, z + 0.151, -0.054 - z),
        );
    };

    for (const p of [p1.clone().lerp(p2, 0.5), p2]) keyGap(p.x + o.x, p.y + o.y, p.z + o.z);
    const pt = p2.clone().addScaledVector(axis, c).add(o);
    for (const v of pad)
      keyGap(
        pt.x + tx.x * v.x + axis.x * v.y + normal.x * v.z,
        pt.y + tx.y * v.x + axis.y * v.y + normal.y * v.z,
        pt.z + tx.z * v.x + axis.z * v.y + normal.z * v.z,
      );
    // Prefer an easier return to the arch when several clear poses fit.
    return violation + 0.005 * Math.max(0, displacement - 0.60 * maxTravel);
  };
  let best = evaluate(angles);
  if (best > 0) {
    const ideal = angles.slice();
    const penalty = (v: number[]) =>
      v.reduce((sum, x, j) => sum + (x - initial[j]) ** 2 * (j === 0 ? 4 : 1), 0) * 0.00001;
    for (const seed of [0, 1, 2, 3, 4]) {
      const trial = ideal.slice();
      if (seed === 4) {
        trial[1] = 0.83;
        trial[2] = limits[2][0];
        trial[3] = limits[3][0];
      } else if (seed) {
        trial[0] = seed === 1 ? 0 : limits[0][seed === 2 ? 0 : 1];
        trial[1] = limits[1][0];
        trial[2] = limits[2][0];
        trial[3] = limits[3][0];
      }
      let score = evaluate(trial) + penalty(trial);
      for (let step = 0.36; step > 0.002; step *= 0.5) {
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
      if (score < best) {
        best = score;
        angles.splice(0, 4, ...trial);
      }
      if (best < 0.00000001) break;
    }
  }
  return angles;
}
