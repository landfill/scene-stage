import { MathUtils, Vector3 } from 'three';
import { autoKeyPressure, BW, isBlack, keySurface, keyX, KEY_TOP, WW } from './piano';
import { keyPressure, moveDuration, type Note } from './piece';
import { digits } from './hand-mesh';

const { clamp, lerp, smoothstep, degToRad } = MathUtils;
export const yawLimits = [
  [0, 0],
  [-20, 8],
  [-10, 10],
  [-10, 12],
  [-8, 22],
].map((pair) => pair.map(degToRad));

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
// Work in millimetres and degrees while fitting one chord. Each candidate is already
// an articulated hand. One shared translation places its pads on the keyboard.
function plan(chord: Note[], hand: 0 | 1, unisons: Set<Note>): HandFrame {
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
      depth: shared ? (hand ? -44 : -10) : black ? -83 : i ? -31 : -19,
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

export class HandPath {
  private frames: HandFrame[] = [];
  private byKey = new Map<number, Note[]>();
  constructor(
    notes: Note[],
    hand: 0 | 1,
    private reviewed: boolean,
    calibrate: (frame: HandFrame) => void,
    library: ChordLibrary,
  ) {
    for (const n of notes) {
      const group = this.byKey.get(n.midi) ?? [];
      group.push(n);
      this.byKey.set(n.midi, group);
    }
    const hs = notes.filter((n) => n.hand === hand);
    const unisons = new Set(
      hs.filter((n) => this.byKey.get(n.midi)!.some((q) => q.hand !== hand && q.t < n.up && n.t < q.up)),
    );
    const shapes = new Map<string, HandFrame>();
    // Rounded MIDI timings can overlap by a millisecond. Replan when that brief overlap ends.
    const changes = new Set(hs.map((n) => n.t));
    if (!this.reviewed)
      for (const n of hs) {
        if (hs.some((q) => q.t > n.t && q.t < n.up && n.up - q.t < 0.01)) changes.add(n.up);
      }
    for (const t of [...changes].sort((a, b) => a - b)) {
      const chord = hs.filter((n) => n.t <= t && n.up > t);
      if (!chord.length) continue;
      const key =
        hand +
        ':' +
        chord
          .map((n) => n.finger + '/' + n.midi + (unisons.has(n) ? 'u' : ''))
          .sort()
          .join(',');
      let shape = shapes.get(key);
      if (!shape) {
        if (library[key]) shape = decodeChord(library[key], chord);
        else {
          shape = plan(chord, hand, unisons);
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
      this.frames.push({ ...shape, t, targets });
    }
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
    const next = this.frames.findIndex((frame) => frame.t > t);
    const a = this.frames[next < 0 ? this.frames.length - 1 : Math.max(0, next - 1)];
    if (!a) return;
    const b = this.frames[next] ?? a;
    const release = Math.max(
      a.t,
      ...a.targets.flatMap((p, i) => (p && p.note !== b.targets[i]?.note ? [Math.min(p.note.up, b.t)] : [])),
    );
    const start = Math.max(b.t - moveDuration(b.t - a.t), release);
    const k = a === b || t <= start ? 0 : smoothstep(t, start, b.t);
    const yaw = lerp(a.yaw, b.yaw, k);
    const wrist = a.wrist.clone().lerp(b.wrist, k);
    const pivot = a.targets.find((p, i) => p && b.targets[i]?.note === p.note && p.note.t <= t && t < p.note.up);
    if (pivot && k > 0 && k < 1) {
      const q = b.targets[pivot.note.finger]!;
      const anchor = new Vector3(lerp(pivot.x, q.x, k), 0, lerp(pivot.z, q.z, k));
      const axis = new Vector3(0, 1, 0);
      wrist
        .copy(a.wrist)
        .sub(new Vector3(pivot.x, 0, pivot.z))
        .applyAxisAngle(axis, a.yaw - yaw)
        .lerp(
          b.wrist
            .clone()
            .sub(new Vector3(q.x, 0, q.z))
            .applyAxisAngle(axis, b.yaw - yaw),
          k,
        )
        .add(anchor);
    }
    if (!a.targets.some((p) => p && p.note.t <= t && t < p.note.up))
      wrist.y += Math.sin(Math.PI * k) * Math.min(0.016, a.wrist.distanceTo(b.wrist) * 0.16);
    const tips = Array.from({ length: 5 }, (_, i) => {
      const p = a.targets[i],
        q = b.targets[i];
      if (!p && !q) return;

      function contribution(target: Target | undefined, mix: number) {
        if (!target) return 0;
        const n = target.note;
        return mix * smoothstep(t, n.t - 0.14, n.t) * (1 - smoothstep(t, n.up, n.up + 0.1));
      }
      if (p && p.note.t <= t && t < p.note.up && p.note !== q?.note) {
        const value = this.pressure(p.note, t);
        return {
          point: new Vector3(p.x, keySurface(p.note.midi, p.z, value), p.z),
          destination: p.note.midi,
          yaw: p.yaw,
          bend: p.bend,
          weight: 1,
          midi: p.note.midi,
          pressure: value,
        };
      }
      const wp = contribution(p, 1 - k),
        wq = contribution(q, k),
        weight = wp + wq;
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
        if (p?.note !== q?.note && (t < target.note.t || t >= target.note.up)) v.add(wrist).sub(frame.wrist);
        point.addScaledVector(v, w / weight);
      }
      const active = [p, q].find((target) => target && target.note.t <= t && t < target.note.up);
      if (!active && p && q && p.note !== q.note && p.note.midi === q.note.midi)
        point.y += 0.014 * Math.sin(Math.PI * k);
      const angle = (k: 'yaw' | 'bend') => ((p?.[k] ?? 0) * wp + (q?.[k] ?? 0) * wq) / weight;
      return {
        point,
        weight,
        destination: (wp >= wq ? p : q)!.note.midi,
        yaw: angle('yaw'),
        bend: angle('bend'),
        midi: active?.note.midi,
        pressure: active ? this.pressure(active.note, t) : 0,
      };
    });
    return { wrist, travel: k, yaw, pitch: lerp(a.pitch, b.pitch, k), roll: lerp(a.roll, b.roll, k), tips };
  }
}
