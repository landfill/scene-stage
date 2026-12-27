import { MathUtils, Vector3 } from 'three';
import { autoKeyPressure, isBlack, keySurface, keyX, KEY_TOP } from './piano';
import { keyPressure, moveDuration, type Note } from './piece';
import { digits } from './hand-mesh';

const { clamp, lerp, smootherstep, degToRad } = MathUtils;
export const yawLimits = [
  [0, 0],
  [-20, 8],
  [-10, 10],
  [-10, 12],
  [-8, 22],
].map((pair) => pair.map(degToRad));

/** 센 음 앞에서 손목을 더 드는 높이(m), 드는 데 쓰는 최대 시간과 내려놓는 최대 시간(초), 약한 음 앞에서 덜 드는 비율 */
const LOUD_LIFT = 0.016, LOUD_AIR = 0.36, LOUD_FALL = 0.13, SOFT_CUT = 0.8;

/** 음의 세기를 그 곡 안에서의 상대 세기 0(여림) … 1(셈)로 바꾼다. 조용한 곡도 강약의 차이가 손에 보이게 한다. */
export function forceIn(notes: Note[]) {
  const sorted = notes.map((n) => n.v).sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  const soft = at(0.1), loud = Math.max(soft + 0.12, at(0.9));
  return (v: number) => smootherstep(v, soft, loud);
}

type Target = { note: Note; x: number; z: number; yaw: number; bend: number };
export type HandFrame = {
  t: number;
  wrist: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  targets: (Target | undefined)[];
};

// Refine a coupled wrist/finger solution without pinning each joint while its
// neighbours are moving. Directions are rescaled to comparable physical units.
function refine(v: number[], bounds: number[][], cost: (v: number[]) => number) {
  const n = v.length;
  const eye = (): number[][] => v.map((_, i) => v.map((_, j) => (i === j ? 1 : 0)));
  let H = eye(),
    x = v.slice(),
    value = cost(x);
  const gradient = (p: number[]) =>
    p.map((a, i) => {
      const lo = Math.max(bounds[i][0], a - 0.05),
        hi = Math.min(bounds[i][1], a + 0.05);
      const q = p.slice();
      q[i] = lo;
      const left = cost(q);
      q[i] = hi;
      return (cost(q) - left) / (hi - lo);
    });
  let g = gradient(x);
  for (let pass = 0; pass < 90; pass++) {
    const pg = g.map((a, i) => ((x[i] <= bounds[i][0] && a > 0) || (x[i] >= bounds[i][1] && a < 0) ? 0 : a));
    let step = H.map((row) => -row.reduce((sum, a, i) => sum + a * pg[i], 0));
    if (step.reduce((sum, a, i) => sum + a * pg[i], 0) >= 0) {
      H = eye();
      step = pg.map((a) => -a);
    }
    let q = x,
      next = value;
    for (let scale = Math.min(1, 8 / Math.max(1, ...step.map(Math.abs))); scale > 1e-6; scale *= 0.5) {
      q = x.map((a, i) => clamp(a + scale * step[i], bounds[i][0], bounds[i][1]));
      next = cost(q);
      if (next < value - 1e-8) break;
    }
    if (next >= value - 1e-8) break;
    const ng = gradient(q),
      d = q.map((a, i) => a - x[i]),
      dg = ng.map((a, i) => a - g[i]);
    const dot = d.reduce((sum, a, i) => sum + a * dg[i], 0);
    if (dot > 1e-8) {
      const hd = H.map((row) => row.reduce((sum, a, i) => sum + a * dg[i], 0));
      const factor = (dot + dg.reduce((sum, a, i) => sum + a * hd[i], 0)) / (dot * dot);
      H = H.map((row, i) => row.map((a, j) => a + factor * d[i] * d[j] - (hd[i] * d[j] + d[i] * hd[j]) / dot));
    }
    x = q;
    g = ng;
    value = next;
  }
  return { x, value };
}
/** 손가락 뿌리부터 손끝 패드까지 앞으로 뻗는 길이(mm). 손을 둥글게 쥐면 긴 손가락일수록 건반 안쪽에 닿는다. */
const fingerReach = (['L', 'R'] as const).map((s) =>
  digits[s].map((d) => 1000 * (d.root.y + d.segments[0].length + d.segments[1].length + d.contactLength)),
);
/** 누르는 깊이: 손가락 길이 차이 1mm당 건반 안쪽으로 들어가는 거리, 화음에 검은건반이 섞일 때 흰건반 손가락이 더 들어가는 거리(mm) */
const REACH_GAIN = 0.2, BLACK_PULL = 5, THUMB_BLACK_PULL = 3;
/** 흰건반 앞쪽 접촉의 가장 안쪽(mm). 그보다 깊으면 옆 검은건반과 닿는 구역이다. */
const WHITE_FRONT_LIMIT = 42;

/**
 * 손끝이 건반 앞끝에서 얼마나 안쪽을 누를지(mm, 음수가 안쪽) 정한다.
 * 가운뎃손가락은 깊게, 새끼손가락은 얕게 누른다. 흰건반을 누르는 동안 같은 손이 검은건반도 누르면
 * 손 전체가 안으로 들어가므로 그 흰건반도 더 깊이 누른다(`nearBlack`).
 */
export function pressDepth(note: Note, hand: 0 | 1, nearBlack: boolean) {
  const i = note.finger;
  const reach = fingerReach[hand];
  const mean = (reach[1] + reach[2] + reach[3] + reach[4]) / 4;
  const longer = i ? REACH_GAIN * (reach[i] - mean) : 0;
  if (isBlack(note.midi)) return -(83 + longer);
  const pull = nearBlack ? (i ? BLACK_PULL : THUMB_BLACK_PULL) : 0;
  return i ? -Math.min(WHITE_FRONT_LIMIT, 31 + longer + pull) : -(19 + pull);
}

/**
 * 누르는 동안 같은 손이 검은건반을 함께 누르는 흰건반. 한 음을 누르는 내내 깊이가 같아야
 * 화음이 바뀔 때 건반 위에서 손끝이 미끄러지지 않으므로, 그 순간의 화음이 아니라 음 전체를 본다.
 * 엄지가 누르는 검은건반은 세지 않는다. 엄지가 검은건반을 떠나며 드는 길이 안으로 들어온 옆 손가락과
 * 엇갈려 손끝이 프레임마다 20mm씩 오갔다(〈저녁 종소리〉 0.83초).
 */
export function nearBlackKeys(notes: Note[]) {
  return new Set(notes.filter((n) => !isBlack(n.midi) &&
    notes.some((q) => q.hand === n.hand && q.finger > 0 && isBlack(q.midi) && q.t < n.up && n.t < q.up)));
}

// Work in millimetres and degrees while fitting one chord. Each candidate is already
// an articulated hand. One shared translation places its pads on the keyboard.
function plan(chord: Note[], hand: 0 | 1, unisons: Set<Note>, nearBlack: Set<Note>): HandFrame {
  const side = hand ? 1 : -1;
  const notes = chord.map((note) => {
    const d = digits[hand ? 'R' : 'L'][note.finger],
      i = note.finger,
      black = isBlack(note.midi);
    const shared = !black && unisons.has(note);
    return {
      note,
      i,
      black,
      shared,
      key: keyX(note.midi) * 1000,
      neighbors: [note.midi - 1, note.midi + 1].filter(isBlack).map((m) => keyX(m) * 1000),
      root: d.root.clone().multiplyScalar(1000),
      a: d.segments[0].length * 1000,
      b: d.segments[1].length * 1000,
      c: d.contactLength * 1000,
      depth: shared ? (hand ? -44 : -10) : pressDepth(note, hand, nearBlack.has(note)),
    };
  });
  const bounds = [
    [30, 80],
    [-10, 10],
    [0, 23],
    [-20, 20],
    ...notes.flatMap((n) => [n.i ? yawLimits[n.i].map(MathUtils.radToDeg) : [-165, 10], [0, n.i ? 85 : 62]]),
  ];
  const base = [50, 0, 9, 0, ...notes.flatMap((n) => [n.i ? 0 : -55, n.i ? 43 : 25])];
  const pos = notes.map(() => ({ x: 0, y: 0, z: 0 }));
  let wristX = 0,
    wristZ = 0;
  function cost(v: number[], deep: boolean) {
    const [h] = v,
      heading = degToRad(v[1]),
      pitch = degToRad(v[2]),
      roll = degToRad(v[3]);
    const ch = Math.cos(heading),
      sh = Math.sin(heading),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    const fx = sh * cp,
      fy = sp,
      fz = -ch * cp;
    const lx = ch * cr - sh * sp * sr,
      ly = cp * sr,
      lz = sh * cr + ch * sp * sr;
    const ux = -sh * sp * cr - ch * sr,
      uy = cp * cr,
      uz = ch * sp * cr - sh * sr;
    let err = 0.014 * (h - 53) ** 2 + 0.035 * v[1] ** 2 + 0.028 * (v[2] - 9) ** 2 + 0.035 * v[3] ** 2;
    let xLo = -Infinity,
      xHi = Infinity,
      zLo = -Infinity,
      zHi = Infinity,
      centerX = 0,
      centerZ = 0;
    for (let j = 0; j < notes.length; j++) {
      const n = notes[j],
        p = n.root,
        yaw = degToRad(v[4 + j * 2]) * side,
        bend = degToRad(v[5 + j * 2]);
      const cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      const dx = fx * cy + lx * sy,
        dy = fy * cy + ly * sy,
        dz = fz * cy + lz * sy;
      const along = n.a + n.b * Math.cos(bend) + n.c * Math.cos(1.7 * bend);
      const down = n.b * Math.sin(bend) + n.c * Math.sin(1.7 * bend);
      const length = Math.hypot(along, down),
        elevation = Math.atan2(dy, uy);
      const y0 = h + fy * p.y + ly * p.x + uy * p.z;
      const keyHeight = (n.black ? 18 : 0) + 1;
      const targetPhi =
        elevation + Math.asin(clamp((y0 - keyHeight) / (length * Math.hypot(dy, uy)), -1, 1)) - Math.atan2(down, along);
      const phi = clamp(targetPhi, degToRad(4), degToRad(n.i ? 55 : 46));
      const c = Math.cos(phi),
        s = Math.sin(phi),
        reach = along * c - down * s,
        drop = along * s + down * c;
      const end = pos[j];
      end.x = fx * p.y + lx * p.x + ux * p.z + dx * reach - ux * drop;
      end.y = y0 + dy * reach - uy * drop;
      end.z = fz * p.y + lz * p.x + uz * p.z + dz * reach - uz * drop;
      err += 45 * (end.y - keyHeight) ** 2 + 8 * Math.max(0, 17 - reach) ** 2;
      err += 4 * Math.max(0, 25 - (uy * reach + dy * drop)) ** 2;
      const half = n.black ? 2.0 : 4;
      xLo = Math.max(xLo, n.key - end.x - half);
      xHi = Math.min(xHi, n.key - end.x + half);
      const back = n.shared ? (hand ? -46 : -12) : n.black ? -140 : deep ? -132 : -45;
      const front = n.shared ? (hand ? -43 : -9) : n.black ? -66 : -9;
      zLo = Math.max(zLo, back - end.z);
      zHi = Math.min(zHi, front - end.z);
      centerX += n.key - end.x;
      centerZ += n.depth - end.z;
      err += 0.0015 * (v[5 + 2 * j] - (n.i ? 42 : 24)) ** 2 + 0.008 * (v[4 + 2 * j] - (n.i ? 0 : -55)) ** 2;
    }
    wristZ = zLo > zHi ? (zLo + zHi) / 2 : clamp(centerZ / notes.length, zLo, zHi);
    for (let j = 0; j < notes.length; j++) {
      const n = notes[j];
      if (n.black || wristZ + pos[j].z >= -47) continue;
      for (const k of n.neighbors) {
        if (k < n.key) xLo = Math.max(xLo, k + 13.5 - pos[j].x);
        else xHi = Math.min(xHi, k - 13.5 - pos[j].x);
      }
    }
    wristX = xLo > xHi ? (xLo + xHi) / 2 : clamp(centerX / notes.length, xLo, xHi);
    err += 18 * (Math.max(0, xLo - xHi) ** 2 + Math.max(0, zLo - zHi) ** 2);
    for (const [i, d] of digits[hand ? 'R' : 'L'].entries()) {
      if (notes.some((n) => n.i === i)) continue;
      const root = d.root,
        bend = degToRad(i ? 40 : 20);
      const first = d.segments[0].length,
        second = d.segments[1].length,
        last = d.contactLength;
      const ahead = 1000 * (first + second * Math.cos(bend) + last * Math.cos(1.7 * bend)),
        down = 1000 * (second * Math.sin(bend) + last * Math.sin(1.7 * bend));
      const outward = i ? 0 : -0.7 * side,
        front = i ? 1 : Math.sqrt(1 - outward ** 2);
      const x =
        wristX + 1000 * (fx * root.y + lx * root.x + ux * root.z) + (fx * front + lx * outward) * ahead - ux * down;
      const z =
        wristZ + 1000 * (fz * root.y + lz * root.x + uz * root.z) + (fz * front + lz * outward) * ahead - uz * down;
      const y = h + 1000 * (fy * root.y + ly * root.x + uy * root.z) + (fy * front + ly * outward) * ahead - uy * down;
      const black = z < -48 && z > -157;
      const safety = black ? 25 : 9;
      err += 14 * Math.max(0, safety - y) ** 2;
    }
    for (let j = 0; j < notes.length; j++) {
      const n = notes[j],
        x = wristX + pos[j].x,
        z = wristZ + pos[j].z;
      err += 0.04 * (x - n.key) ** 2 + 0.01 * (z - n.depth) ** 2;
      if (!n.black && z < -45)
        for (const k of n.neighbors) err += 30 * Math.max(0, Math.min(-45 - z, 14 - Math.abs(x - k))) ** 2;
    }
    return err;
  }
  let solution = base,
    best = Infinity,
    deepSolution = false;
  for (const seed of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const deep = Math.abs(seed) >= 2;
    const v = base.slice();
    if (seed) {
      v[0] = Math.abs(seed) === 3 ? 36 : 52;
      v[1] = Math.sign(seed) * 8;
      v[2] = Math.abs(seed) === 3 ? 18 : 8;
      v[3] = Math.sign(seed) * 12;
      for (let j = 0; j < notes.length; j++) {
        const n = notes[j];
        v[4 + 2 * j] = n.i ? bounds[4 + j * 2][n.i < 2 ? 0 : 1] : -85;
        v[5 + 2 * j] = Math.abs(seed) === 3 ? 5 : 34;
      }
    }
    let value = cost(v, deep);
    for (let step = 12; step >= 0.12; step *= 0.5) {
      for (let pass = 0; pass < 22; pass++) {
        const before = value,
          origin = v.slice();
        for (let k = 0; k < v.length; k++) {
          const old = v[k],
            d = step * (k === 0 ? 0.7 : k === 1 ? 0.5 : 1);
          let pick = old;
          for (const sign of [-1, 1]) {
            v[k] = clamp(old + sign * d, bounds[k][0], bounds[k][1]);
            const c = cost(v, deep);
            if (c < value) {
              value = c;
              pick = v[k];
            }
          }
          v[k] = pick;
        }
        const shift = v.map((x, k) => x - origin[k]);
        if (value < before)
          for (const scale of [0.7, 1.5]) {
            const next = v.map((x, k) => clamp(x + shift[k] * scale, bounds[k][0], bounds[k][1]));
            const c = cost(next, deep);
            if (c < value) {
              value = c;
              v.splice(0, v.length, ...next);
            } else break;
          }
        if (value === before) break;
      }
    }
    if (value > 24 && (value < best * 1.6 || Math.abs(seed) === 2)) {
      const result = refine(v, bounds, (q) => cost(q, deep));
      if (result.value < value) {
        value = result.value;
        v.splice(0, v.length, ...result.x);
      }
    }
    if (value < best) {
      best = value;
      solution = v;
      deepSolution = deep;
    }
    if (best < 9) break;
  }
  cost(solution, deepSolution);
  const targets: HandFrame['targets'] = Array(5);
  notes.forEach((n, j) => {
    targets[n.i] = {
      note: n.note,
      yaw: degToRad(solution[4 + 2 * j]),
      bend: degToRad(solution[5 + 2 * j]),
      x: (wristX + pos[j].x) / 1000,
      z: (wristZ + pos[j].z) / 1000,
    };
  });
  return {
    t: Math.max(...chord.map((n) => n.t)),
    wrist: new Vector3(wristX / 1000, KEY_TOP + solution[0] / 1000, wristZ / 1000),
    yaw: degToRad(solution[1]),
    pitch: degToRad(solution[2]),
    roll: degToRad(solution[3]),
    targets,
  };
}

export type ChordLibrary = Record<string, number[]>;

// Each entry starts with the wrist's XYZ, yaw, pitch and roll. The four
// fingertip values follow in finger order for the notes present in the chord.
function decodeChord(data: number[], chord: Note[]): HandFrame {
  const notes = chord.slice().sort((a, b) => a.finger - b.finger);
  const targets: HandFrame['targets'] = Array(5);
  notes.forEach((note, i) => {
    const j = 6 + i * 4;
    targets[note.finger] = { note, x: data[j], z: data[j + 1], yaw: data[j + 2], bend: data[j + 3] };
  });
  return { t: 0, wrist: new Vector3().fromArray(data), yaw: data[3], pitch: data[4], roll: data[5], targets };
}

// The harmonic mean gives adjacent Hermite segments the same velocity at a
// knot, and flattens a component only where it reverses direction.
type Knot = { t: number; pose: number[]; slope: number[] };
// A nearly straight finger has no remaining extension to absorb wrist travel.
function extendedChord(frame: HandFrame) {
  return frame.targets.filter(p => p && p.bend < degToRad(5)).length >= 2;
}

function motionKnots(frames: HandFrame[], reviewed: boolean) {
  const knots: Knot[] = [];
  const pose = (f: HandFrame) => [...f.wrist.toArray(), f.yaw, f.pitch, f.roll];
  const add = (t: number, values: number[]) => knots.push({ t, pose: values, slope: values.map(() => 0) });
  frames.forEach((a, i) => {
    const av = pose(a);
    const b = frames[i + 1];
    const prev = frames[i - 1];
    // During a long sustain finish the last few millimetres after landing.
    // This leaves an incoming tangent even when the next phrase has a rest.
    if (prev && b && b.t - a.t > 0.44 && a.targets.filter(Boolean).length === 1) {
      const scale = Math.min(0.15, 0.004 / Math.max(1e-6, prev.wrist.distanceTo(a.wrist)));
      const from = pose(prev);
      add(a.t, av.map((v, j) => lerp(v, from[j], scale)));
      add(a.t + 0.10, av);
    } else add(a.t, av);
    if (!b) return;
    const departing = a.targets.flatMap((p, i) => p && p.note !== b.targets[i]?.note ? [p.note.up] : []);
    const floor = knots[knots.length - 1].t;
    const start = Math.max(floor, b.t - (reviewed ? 0.32 : 0.4));
    const minMove = reviewed ? 0 : Math.min(0.05, (b.t - start) * 0.5);
    const release = Math.min(b.t - minMove, Math.max(a.t, ...departing));
    const bv = pose(b);
    // Keep long sustains close to the calibrated chord. The pad IK stays
    // anchored while the wrist takes up the available reach before release.
    if (start > floor) add(start, av);
    // Leave at least minMove before the next attack so coincident release/attack
    // knots never produce a single-frame teleport.
    if (release > start) {
      const distance = a.wrist.distanceTo(b.wrist);
      const reach = extendedChord(a) ? 0 : 0.018 / Math.max(1, departing.length ** 2);
      const fraction = Math.min(0.75, reach / Math.max(distance, 1e-6)) * (release - start) / (b.t - start);
      add(release, av.map((v, j) => lerp(v, bv[j], fraction)));
    }
  });
  for (let i = 1; i + 1 < knots.length; i++) {
    const [p, a, b] = knots.slice(i - 1, i + 2);
    if (a.t <= p.t || b.t <= a.t) continue;
    a.slope = a.pose.map((v, j) => {
      const left = (v - p.pose[j]) / (a.t - p.t);
      const right = (b.pose[j] - v) / (b.t - a.t);
      return left * right > 0 ? 2 / (1 / left + 1 / right) : 0;
    });
  }
  return knots;
}

// Upper bound also selects the arriving chord at coincident release/attack knots.
function after<T extends { t: number }>(points: T[], t: number) {
  let lo = 0, hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class HandPath {
  private frames: HandFrame[] = [];
  private knots: Knot[];
  private attacks: { t: number; strength: number; load: number }[] = [];
  private byKey = new Map<number, Note[]>();
  private force: (v: number) => number;
  constructor(
    notes: Note[],
    hand: 0 | 1,
    private reviewed: boolean,
    calibrate: (frame: HandFrame) => void,
    library: ChordLibrary,
    private touch = 0,
  ) {
    this.force = forceIn(notes);
    for (const n of notes) {
      const group = this.byKey.get(n.midi) ?? [];
      group.push(n);
      this.byKey.set(n.midi, group);
    }
    const hs = notes.filter((n) => n.hand === hand);
    const unisons = new Set(
      hs.filter((n) => this.byKey.get(n.midi)!.some((q) => q.hand !== hand && q.t < n.up && n.t < q.up)),
    );
    const nearBlack = nearBlackKeys(hs);
    const shapes = new Map<string, HandFrame>();
    // Rounded MIDI timings can overlap by a millisecond. Replan when that brief overlap ends.
    const changes = new Set(hs.map((n) => n.t));
    if (!this.reviewed)
      for (const n of hs) {
        if (hs.some((q) => q.t > n.t && q.t < n.up && n.up - q.t < 0.01)) changes.add(n.up);
      }
    for (const t of [...changes].sort((a, b) => a - b)) {
      const chord = hs.filter((n) => (n.chordT ?? n.t) <= t && n.up > t);
      if (!chord.length) continue;
      const key =
        hand +
        ':' +
        chord
          .map((n) => n.finger + '/' + n.midi + (unisons.has(n) ? 'u' : nearBlack.has(n) ? 'd' : ''))
          .sort()
          .join(',');
      let shape = shapes.get(key);
      if (!shape) {
        if (library[key]) shape = decodeChord(library[key], chord);
        else {
          shape = plan(chord, hand, unisons, nearBlack);
          calibrate(shape);
          library[key] = [
            ...shape.wrist.toArray(),
            shape.yaw,
            shape.pitch,
            shape.roll,
            ...shape.targets.flatMap((p) => (p ? [p.x, p.z, p.yaw, p.bend] : [])),
          ];
        }
        shapes.set(key, shape);
      }
      const targets = shape.targets.map((p, i) => p && { ...p, note: chord.find((n) => n.finger === i)! });
      // 살짝 나눠 치는 화음은 첫 음 전에 손을 모두 펼쳐 둔다. 먼저 누른 건반을
      // 계속 잡고 있을 때만 자세를 합친다. 손가락별 타건 시각과 팔의 강세는 그대로다.
      const prev = this.frames[this.frames.length - 1];
      if (!this.reviewed && prev && t - prev.t < .03 &&
          prev.targets.every((p, i) => !p || p.note === targets[i]?.note)) {
        this.frames[this.frames.length - 1] = { ...shape, t: prev.t, targets };
      }
      // 자세가 같아도 두 번째 타건의 시각과 강세 인덱스는 따로 유지한다.
      this.frames.push({ ...shape, t, targets });
      // 동시에 누르는 음은 팔에 한 번만 실린다. 계속 누르는 성부는 새 타건에서 뺀다.
      const struck = chord.filter(n => n.t === t);
      const strength = Math.max(0, ...struck.map(n => n.v));
      this.attacks.push({ t, strength, load: strength * (1 + 0.12 * (struck.length - 1)) });
    }
    this.knots = motionKnots(this.frames, this.reviewed);
  }

  /** 머리와 어깨가 다음 자리를 미리 볼 수 있도록 손가락을 풀지 않고 손목 경로의 x만 읽는다. */
  wristX(t: number) {
    if (!this.knots.length) return 0;
    const i = after(this.knots, t);
    const a = this.knots[Math.max(0, i - 1)], b = this.knots[i] ?? a;
    const dt = b.t - a.t;
    const u = dt ? clamp((t - a.t) / dt, 0, 1) : 0;
    return lerp(a.pose[0], b.pose[0], u * u * (3 - 2 * u)) +
      dt * u * (1 - u) * ((1 - u) * a.slope[0] - u * b.slope[0]);
  }

  private pressure(n: Note, t: number) {
    if (this.reviewed) return keyPressure(n, t);
    // 한 건반을 두 손이 겹쳐 누를 때 건반 렌더러도 더 큰 값을 사용한다.
    let value = 0;
    for (const note of this.byKey.get(n.midi)!) {
      if (note.t > t + 0.03) break;
      if (t < note.up + 0.04) value = Math.max(value, autoKeyPressure(note, t));
    }
    return value;
  }

  sample(t: number) {
    const next = after(this.frames, t);
    const a = this.frames[Math.max(0, next - 1)];
    if (!a) return;
    const b = this.frames[next] ?? a;
    const j = after(this.knots, t);
    const lo = this.knots[Math.max(0, j - 1)];
    const hi = this.knots[j] ?? lo;
    const dt = hi.t - lo.t;
    const u = dt ? clamp((t - lo.t) / dt, 0, 1) : 0;
    const [x, y, z, yaw, pitch, roll] = lo.pose.map((v, i) =>
      lerp(v, hi.pose[i], u * u * (3 - 2 * u)) +
      dt * u * (1 - u) * ((1 - u) * lo.slope[i] - u * hi.slope[i]));
    const wrist = new Vector3(x, y, z);
    // 실제 손목 Hermite 곡선의 해석적 미분 속도(m/s, 추가 sample 호출 없음·결정적)
    const velocity = new Vector3();
    if (dt > 0 && t > lo.t && t < hi.t) {
      const h0 = 1 - 4 * u + 3 * u * u;
      const h1 = 3 * u * u - 2 * u;
      const dp = (6 * u * (1 - u)) / dt;
      velocity.set(
        dp * (hi.pose[0] - lo.pose[0]) + h0 * lo.slope[0] + h1 * hi.slope[0],
        dp * (hi.pose[1] - lo.pose[1]) + h0 * lo.slope[1] + h1 * hi.slope[1],
        dp * (hi.pose[2] - lo.pose[2]) + h0 * lo.slope[2] + h1 * hi.slope[2],
      );
    }
    const start = Math.max(a.t, b.t - 0.32);
    const locked = extendedChord(a);
    const releaseStart = locked ? Math.min(b.t, Math.max(start, ...a.targets.flatMap((p, i) =>
      p && p.note !== b.targets[i]?.note ? [p.note.up] : []))) : start;
    const k = b === a || t <= releaseStart ? 0 : smootherstep(t, releaseStart, b.t);
    // 화음 일부만 떼는 자리에는 새로 치는 음이 없다(strength 0). 그때는 세기를 따지지 않는다.
    const coming = this.touch ? this.attacks[next]?.strength : 0;
    const force = coming ? this.force(coming) : 0;
    const release = Math.max(b.t - moveDuration(b.t - a.t), ...a.targets.flatMap(p => p ? [p.note.up] : []));
    if (release < b.t) {
      const airSpan = b.t - release;
      const air = clamp((t - release) / airSpan, 0, 1);
      const liftAmp = Math.min(0.016, airSpan ** 2 * 0.55, a.wrist.distanceTo(b.wrist) * 0.16);
      // 약한 음 앞에서는 손을 낮게 옮긴다. 건반을 막 떠나는 손가락이 걸리지 않게 처음에는 원래 높이로 든다.
      const cut = coming ? this.touch * SOFT_CUT * (1 - force) : 0;
      const c = clamp((air - 0.1) / 0.4, 0, 1);
      const lower = 1 - cut * smootherstep(c, 0, 1);
      wrist.y += 16 * (air * (1 - air)) ** 2 * liftAmp * lower;
      if (t > release && t < b.t) {
        velocity.y += (32 * air * (1 - air) * (1 - 2 * air) * lower -
          16 * (air * (1 - air)) ** 2 * cut * 30 * (c * (1 - c)) ** 2 / 0.4) * liftAmp / airSpan;
      }
    }
    // 센 음 앞에서는 손을 더 들었다가 빠르게 내려놓는다. 가장 센 음에서 두드러지게 제곱으로 키운다.
    // 손이 건반에서 일찍 떨어졌으면 그만큼 여유 있게 든다. 닿는 순간에는 원래 높이로 돌아와 있다.
    if (force) {
      // 떨어진 손가락이 다 풀리기(100ms) 전에 들면 엄지가 다른 자세로 튄다. 틈이 짧을 때만 떼자마자 든다.
      // 그 손의 첫 음 앞에는 떼어야 할 화음이 없다(a와 b가 같은 첫 화음이다).
      const up = next ? Math.max(a.t, ...a.targets.flatMap(p => p ? [p.note.up] : [])) : -Infinity;
      const free = Math.max(up, Math.min(b.t - 0.19, Math.max(up + 0.1, b.t - LOUD_AIR)));
      const span = b.t - free;
      const fall = Math.min(span / 2, LOUD_FALL), rise = span - fall;
      if (t > free && t < b.t) {
        const height = this.touch * LOUD_LIFT * force ** 2 * Math.min(1, (span / 0.19) ** 3);
        const u = clamp((t - free) / rise, 0, 1), d = clamp((t - b.t + fall) / fall, 0, 1);
        wrist.y += height * (smootherstep(u, 0, 1) - smootherstep(d, 0, 1));
        velocity.y += height * 30 * ((u * (1 - u)) ** 2 / rise - (d * (1 - d)) ** 2 / fall);
      }
    }
    // 팔은 타건 전에 조금 열고, 손목이 내려온 뒤에 무게를 받아 다시 풀어 준다.
    // 빠른 경과구는 이웃한 음의 힘을 겹치되, 팔이 음마다 크게 펄럭이지 않게 한다.
    let sweep = 0;
    for (let i = after(this.attacks, t - 0.37); i < this.attacks.length; i++) {
      const attack = this.attacks[i];
      const s = t - attack.t;
      if (s < -0.22) break;
      const prepare = smootherstep(s, -0.22, -0.09);
      const press = smootherstep(s, -0.09, 0.065);
      const recover = smootherstep(s, 0.065, 0.215);
      const settle = smootherstep(s, 0.215, 0.37);
      sweep += attack.load ** 2 * (0.44 * prepare - 1.04 * press + 0.95 * recover - 0.35 * settle);
    }
    const armSweep = Math.tanh(sweep);
    // 눌렀다 풀 때 매 구간 끝의 속도와 가속도가 0이 되도록 한다.
    const age = t - a.t;
    const span = Math.min(0.31, b === a ? 0.31 : b.t - a.t);
    const strength = this.attacks[Math.max(0, next - 1)].strength;
    if (!locked && strength && age >= 0 && age < span) {
      // 엄지·흑건반·벌린 화음은 손가락이 펴질 여유가 적어 기존 손목 깊이를 유지한다.
      const held = a.targets.filter(p => p !== undefined);
      const free = held.length === 1 && held[0].note.finger > 0 && !isBlack(held[0].note.midi) &&
        held[0].bend > 0.45 && held[0].note.up - a.t >= span && span >= 0.26;
      const force = smootherstep(strength, 0.38, 1.22);
      const depth = free ? lerp(0.0009, 0.0052, force) : (0.002 + 0.002 * strength / 1.3) * Math.min(1, (span / 0.16) ** 2);
      const bounce = free ? 0.0018 * force : 0;
      const peak = span * (free ? lerp(0.34, 0.23, force) : 0.3);
      const release = free ? span * 0.65 : span;
      const stroke = (from: number, to: number, h: number) => {
        const u = clamp((age - from) / (to - from), 0, 1);
        wrist.y += h * smootherstep(u, 0, 1);
        velocity.y += h * 30 * (u * (1 - u)) ** 2 / (to - from);
      };
      stroke(0, peak, -depth);
      stroke(peak, release, depth + bounce);
      if (bounce) stroke(release, span, -bounce);
    }
    const tips = Array.from({ length: 5 }, (_, i) => {
      const p = a.targets[i],
        q = b.targets[i];
      if (!p && !q) return;

      const changing = p?.note !== q?.note;
      const releaseEnd = p ? Math.min(p.note.up + 0.07, b.t) : b.t;
      const departing = p && changing
        ? (t <= p.note.up ? 0 : smootherstep(t, p.note.up, releaseEnd))
        : k;
      const mix = p && changing ? k * departing : k;
      const envelope = (target: Target | undefined) => target
        ? smootherstep(t, target.note.t - 0.14, target.note.t) *
          (1 - smootherstep(t, target.note.up, target.note.up + 0.1))
        : 0;
      const wp = envelope(p) * (1 - mix), wq = envelope(q) * mix, weight = wp + wq;
      if (weight <= 0) return;
      const point = new Vector3();
      for (const [target, w, frame] of [
        [p, wp, a],
        [q, wq, b],
      ] as const) {
        if (!target || !w) continue;
        const v = new Vector3(
          target.x,
          keySurface(target.note.midi, target.z, this.pressure(target.note, t)),
          target.z,
        );
        if (p?.note !== q?.note && (t < target.note.t || t >= target.note.up)) v.addScaledVector(wrist.clone().sub(frame.wrist), target === p ? departing : 1);
        point.addScaledVector(v, w / weight);
      }
      const active = [p, q].find((target) => target && target.note.t <= t && t < target.note.up);
      if (!active && p && q && p.note !== q.note && p.note.midi === q.note.midi && q.note.t > p.note.up) {
        const lift = clamp((t - p.note.up) / (q.note.t - p.note.up), 0, 1);
        point.y += 0.014 * 16 * (lift * (1 - lift)) ** 2;
      }
      const primary = (active ?? (wp >= wq ? p : q))!;
      const angle = (k: 'yaw' | 'bend') => ((p?.[k] ?? 0) * wp + (q?.[k] ?? 0) * wq) / weight;
      // 거의 편 엄지가 흑건반이나 앞 레일을 떠날 때는 옆으로 움직이기 전에 먼저 들어 준다.
      // 다음 타건 준비(140ms)가 곧 시작되는 이음·반복 타건은 기존 경로를 보존한다.
      // 자동 운지 건반의 복귀(40ms)까지 들어 두고 목표가 사라질 때(100ms) 아치로 돌아온다.
      const thumbLift =
        !this.reviewed && i === 0 && !active && p && t > p.note.up &&
        p.bend < 0.15 && b.t - p.note.up > 0.14 && (isBlack(p.note.midi) || p.z > -0.012)
          ? 1 - smootherstep(t - p.note.up, 0.04, 0.1)
          : 0;
      return {
        point,
        weight,
        thumbLift,
        destination: (wp >= wq ? p : q)!.note.midi,
        yaw: angle('yaw'),
        bend: angle('bend'),
        midi: active?.note.midi,
        pressure: this.pressure(primary.note, t),
      };
    });
    return { wrist, velocity, armSweep, seated: a, travel: k, yaw, pitch, roll, tips };
  }
}
