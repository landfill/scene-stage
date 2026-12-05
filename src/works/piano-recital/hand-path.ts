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
  [-8, 25],
].map((pair) => pair.map(degToRad));
type Target = { note: Note; x: number; z: number };
type Frame = { t: number; wrist: Vector3; yaw: number; targets: (Target | undefined)[] };

// 탐색 변수는 손바닥 회전 중심(x,z), 회전각, 높이와 각 건반의 접촉점이다. 길이는 mm다.
function plan(chord: Note[], hand: 0 | 1, unisons: Set<Note>, wide = false): Frame {
  const side = hand ? 1 : -1,
    model = digits[hand ? 'R' : 'L'];
  const notes = chord.map((note) => {
    const d = model[note.finger],
      black = isBlack(note.midi);
    const shared = unisons.has(note) && !black;
    const depth = shared ? (hand ? -43 : -11) : black ? -82 : note.finger ? -29 : -19;
    return {
      shared,
      depth,
      note,
      black,
      x: keyX(note.midi) * 1000,
      d,
      blackNeighbors: [note.midi - 1, note.midi + 1].filter(isBlack).map((k) => keyX(k) * 1000),
      radius: (d.segments[0].length + d.segments[1].length + d.contactLength) * 1000,
    };
  });
  const center = notes.reduce((s, n) => s + n.x - n.d.root.x * 1000 + (n.note.finger ? 0 : side * 40), 0) / notes.length;
  function cost(v: number[]) {
    const [pivotX, pivotZ, angle, h] = v,
      co = Math.cos(angle),
      si = Math.sin(angle);
    const x = pivotX - 115 * si,
      z = pivotZ + 115 * (co - 1);
    let err = 0.009 * (angle * 40) ** 2 + 0.004 * (h - 49) ** 2;
    const knuckles: number[] = [];
    for (let j = 0; j < notes.length; j++) {
      const { note, d, radius, black } = notes[j],
        i = note.finger;
      const offset = v[4 + j * 2],
        depth = v[5 + j * 2];
      const root = d.root;
      // A deeply placed white-key pad needs a clear lane beside the raised keys.
      if (!black && depth < -44)
        for (const neighbor of notes[j].blackNeighbors) {
          const overlap = 15 - Math.abs(notes[j].x + offset - neighbor);
          err += 75 * Math.min(-44 - depth, Math.max(0, overlap)) ** 2;
        }
      const dx = notes[j].x + offset - x,
        dz = z - depth;
      const forward = dx * si + dz * co - root.y * 1000;
      const lateral = side * (dx * co - dz * si - root.x * 1000);
      const vertical = h + d.root.z * 1000 - (black ? 18 : 0);
      const dist = Math.hypot(forward, lateral, vertical + 5);
      if (i)
        knuckles[i] = side * root.x * 1000 + clamp(lateral / Math.max(15, forward), -0.45, 0.45) * d.segments[0].length * 940;
      const yaw = yawLimits[i];
      const excess = i
        ? Math.max(0, 15 - forward, forward * Math.tan(yaw[0]) - lateral, lateral - forward * Math.tan(yaw[1]))
        : 0;
      err += 12 * (excess ** 2 + Math.max(0, dist - radius + 1.5) ** 2) + Math.max(0, 33 - dist) ** 2;
      err += 0.001 * ((forward - (i ? 52 : 40)) ** 2 + (lateral - (i ? 0 : -45)) ** 2 + offset ** 2 * 32);
      if (!i) err += 0.8 * Math.max(0, lateral + 12) ** 2 + 8 * Math.max(0, 40 - Math.hypot(forward, lateral, vertical - 7)) ** 2;
      err += 0.006 * (depth - notes[j].depth) ** 2;
    }
    for (let i = 2; i <= 4; i++)
      if (knuckles[i] !== undefined && knuckles[i - 1] !== undefined)
        err += 5 * Math.max(0, 16 - knuckles[i] + knuckles[i - 1]) ** 2;
    return err;
  }
  const initial = [center, 82, 0, 49, ...notes.flatMap((n) => [0, n.depth])];
  const bounds = [
    [center - 100, center + 100],
    [-110, 155],
    [-1.5, 1.5],
    [28, 58],
    ...notes.flatMap((n) => {
      const half = (n.black ? BW * 0.22 : WW * (wide ? 0.16 : 0.12)) * 1000;
      // 두 손이 같은 흰 건반의 유니즌을 칠 때 손끝이 앞뒤로 자리를 나눈다.
      if (n.shared) return [[-half, half], hand ? [-47, -43] : [-12, -9]];
      return [[-half, half], n.black ? [-137, -65] : [wide ? (n.blackNeighbors.length > 1 ? -44 : -130) : -34, -9]];
    }),
  ];
  let best = initial,
    score = Infinity;
  for (const heading of [0, -0.45, 0.45, -0.9, 0.9, -1.35, 1.35, ...(wide ? [-1, 1, -0.5, 0.5] : [])]) {
    const v = initial.slice();
    v[2] = heading;
    if (wide && [1, 0.5].includes(Math.abs(heading))) {
      v[1] = 45;
      for (let j = 0; j < notes.length; j++) {
        const k = 5 + j * 2;
        v[k] = clamp(notes[j].depth + (notes[j].x - center) * Math.sin(heading), bounds[k][0], bounds[k][1]);
      }
    }

    let c = cost(v);
    for (let step = 12; step >= 0.18; step *= 0.5) {
      for (let pass = 0; pass < 18; pass++) {
        const before = c;
        for (let k = 0; k < v.length; k++) {
          const old = v[k],
            delta = k === 2 ? step / 90 : step;
          let pick = old;
          for (const sign of [-1, 1]) {
            v[k] = clamp(old + sign * delta, bounds[k][0], bounds[k][1]);
            const trial = cost(v);
            if (trial < c) {
              c = trial;
              pick = v[k];
            }
          }
          v[k] = pick;
        }
        if (c === before) break;
      }
    }
    if (c < score) {
      best = v;
      score = c;
    }
    if (score < 1.0) break;
  }
  if (score > 25 && !wide) return plan(chord, hand, unisons, true);
  const targets: Frame['targets'] = Array(5);
  notes.forEach(({ note, x }, j) => {
    targets[note.finger] = { note, x: (x + best[4 + 2 * j]) / 1000, z: best[5 + 2 * j] / 1000 };
  });
  return {
    t: Math.max(...chord.map((n) => n.t)),
    wrist: new Vector3(
      (best[0] - 115 * Math.sin(best[2])) / 1000,
      KEY_TOP + best[3] / 1000,
      (best[1] + 115 * (Math.cos(best[2]) - 1)) / 1000,
    ),
    yaw: best[2],
    targets,
  };
}

export class HandPath {
  private frames: Frame[] = [];
  private byKey = new Map<number, Note[]>();
  constructor(
    notes: Note[],
    hand: 0 | 1,
    private reviewed: boolean,
  ) {
    for (const n of notes) {
      const group = this.byKey.get(n.midi) ?? [];
      group.push(n);
      this.byKey.set(n.midi, group);
    }
    const hs = notes.filter((n) => n.hand === hand);
    const unisons = new Set(hs.filter((n) => this.byKey.get(n.midi)!.some((q) => q.hand !== hand && q.t < n.up && n.t < q.up)));
    const shapes = new Map<string, Frame>();
    // Rounded MIDI timings can overlap by a millisecond. Replan when that brief overlap ends.
    const changes = new Set(hs.map((n) => n.t));
    if (!this.reviewed)
      for (const n of hs) {
        if (hs.some((q) => q.t > n.t && q.t < n.up && n.up - q.t < 0.01)) changes.add(n.up);
      }
    for (const t of [...changes].sort((a, b) => a - b)) {
      const chord = hs.filter((n) => n.t <= t && n.up > t);
      if (!chord.length) continue;
      const key = chord
        .map((n) => n.finger + '/' + n.midi + (unisons.has(n) ? 'u' : ''))
        .sort()
        .join(',');
      let shape = shapes.get(key);
      if (!shape) {
        shape = plan(chord, hand, unisons);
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
        const v = new Vector3(target.x, keySurface(target.note.midi, target.z, this.pressure(target.note, t)), target.z);
        if (p?.note !== q?.note && (t < target.note.t || t >= target.note.up)) v.add(wrist).sub(frame.wrist);
        point.addScaledVector(v, w / weight);
      }
      const active = [p, q].find((target) => target && target.note.t <= t && t < target.note.up);
      return { point, weight, midi: active?.note.midi, pressure: active ? this.pressure(active.note, t) : 0 };
    });
    return { wrist, travel: k, yaw, tips };
  }
}
