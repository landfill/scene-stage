// Solve in the physical keyboard coordinate system. Distances are metres.
// A correction to a finger pad must not drag a neighbouring note or split
// a triangle. Extend the correction towards the palm by distance on the hand.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handGeometry } from '../contact.mjs';
import { withPerformance } from '../pose.mjs';
import { baseTime, scoreAt, start, frames } from './timeline.mjs';
import { number, decay, initial, passes } from './playing.mjs';

const { min, max, abs, hypot } = Math;
const clamp = (x, a, b) => max(a, min(b, x));
const curve = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
export function padWeights(g) {
  const p = g.attributes.position, idx = g.index.array, tags = g.userData.pads;
  const count = p.count, owner = new Int8Array(count).fill(-1);
  const dist = new Float64Array(count).fill(Infinity);
  for (let i = 0; i < idx.length; i++) {
    const f = tags[Math.floor(i / 3)];
    if (f >= 0) { owner[idx[i]] = f; dist[idx[i]] = 0; }
  }
  const edges = [];
  for (let i = 0; i < idx.length; ++i) {
    const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1];
    if (a > b) continue;
    const d = hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b));
    edges.push([a, b, d]);
  }
  for (let pass = 0; pass < 90; pass++) {
    let changes = 0;
    for (const [a, b, cost] of edges) {
      if (dist[a] + cost < dist[b]) {
        dist[b] = dist[a] + cost; owner[b] = owner[a]; changes++;
      } else if (dist[b] + cost < dist[a]) {
        dist[a] = dist[b] + cost; owner[a] = owner[b]; changes++;
      }
    }
    if (!changes) break;
  }
  const groups = Array.from({ length: 10 }, () => ({ tips: [], members: [], weights: [] }));
  for (let i = 0; i < count; i++) {
    if (owner[i] < 0) continue;
    const group = groups[owner[i]], extent = owner[i] % 5 === 0 ? .042 : .046;
    const w = 1 - curve((dist[i] - .007) / (extent - .007));
    if (w > 0) {
      group.members.push(i * 3);
      group.weights.push(w);
      if (dist[i] === 0) group.tips.push(i * 3);
    }
  }
  return groups;
}

const top = (key, y) => key.front + (key.back - key.front) * y / .15;
function translate(p, group, dx, dy, dz) {
  for (let j = 0; j < group.members.length; j++) {
    const k = group.members[j], w = group.weights[j];
    p[k] += dx * w; p[k + 1] += dy * w; p[k + 2] += dz * w;
  }
}
function lowest(p, group) {
  let id = group.tips[0];
  for (const i of group.tips) if (p[i + 2] < p[id + 2]) id = i;
  return id;
}

function place(p, group, key, finger) {
  const thumb = finger % 5 === 0;
  const low = lowest(p, group);
  let dx = key.x - p[low], dy = 0;
  if (!key.black) {
    const safe = thumb ? .0015 : .0019;
    dx -= clamp(dx, -safe, safe);
    // Stay ahead of the rising front edges of the sharps. The long side
    // of the thumb rests nearer the lip, the other fingers further in.
    let rear = 0;
    for (const k of group.tips) {
      if (p[k + 2] < p[low + 2] + .027) rear = max(rear, p[k + 1]);
    }
    dy = clamp(p[low + 1], thumb ? .007 : .012, max(.010, p[low + 1] - .0005 + (.0545 - rear))) - p[low + 1];
    dy = clamp(dy, -.012, .012);
    let lo = -.020, hi = .020;
    for (const k of group.members) if (p[k + 1] + dy > -.002 && p[k + 2] < p[low + 2] + .01155) {
      lo = max(lo, key.x - .0117 - p[k]);
      hi = min(hi, key.x + .0117 - p[k]);
    }
    if (lo <= hi) dx = clamp(dx, lo, hi);
  } else {
    dx -= clamp(dx, -.0017, .0017);
    dy = clamp(p[low + 1], .063, .123) - p[low + 1];
  }
  translate(p, group, dx, dy, 0);
  // Rotate the thumb around the long axis of the key. Keep the base of
  // the thumb above the neighbouring white key while the tip stays seated.
  if (thumb && !key.black) {
    const sign = finger < 5 ? 1 : -1;
    for (let j = 0; j < group.members.length; j++) {
      const k = group.members[j], w = group.weights[j], a = .188 * sign * w;
      const x = p[k] - p[low], z = p[k + 2] - p[low + 2];
      p[k] = p[low] + x * Math.cos(a) + z * Math.sin(a);
      p[k + 2] = p[low + 2] - x * Math.sin(a) + z * Math.cos(a);
    }
  }
  // The pad compresses slightly as it takes the key's weight.
  let gap = Infinity;
  for (const k of group.tips) {
    if (abs(p[k] - key.x) < (key.black ? .0048 : .0106) && p[k + 1] > (key.black ? .061 : 0))
      gap = min(gap, p[k + 2] - top(key, p[k + 1]));
  }
  if (!Number.isFinite(gap)) throw Error('Off target: ' + key.midi);
  translate(p, group, 0, 0, -gap);
  if (!key.black) {
    for (const k of group.members) {
      if (p[k + 2] > .725 || p[k + 1] < -.007) continue;
      // Model the pad rolling onto the cap instead of through the lip.
      const w = curve((p[k + 1] + .007) / .004) * curve((.725 - p[k + 2]) / .004);
      const r = p[k] - key.x, extent = abs(r);
      const soft = .0085 + .00285 * Math.tanh((extent - .0085) / .00285);
      if (extent > .0085) p[k] += Math.sign(r) * (soft - extent) * w;
    }
  }
  for (const k of group.tips) {
    const h = top(key, p[k + 1]), d = p[k + 2] - h;
    if (d < .0007) p[k + 2] = h + max(0, d) ** 2 / .0007;
  }
}

// Clearance of a free digit, including the sloping front of a black key.
function lift(p, group, keys) {
  const low = lowest(p, group);
  if (p[low + 2] > .744) return 0;
  let raise = 0;
  const near = keys.filter(k => abs(k.x - p[low]) < .044);
  for (let j = 0; j < group.members.length; j++) {
    const k = group.members[j], w = group.weights[j];
    const x = p[k], y = p[k + 1], z = p[k + 2];
    if (y < -.0027 || y > .16 || z > .74 || w < .28) continue;
    for (const key of near) {
      if (key.black && y < .0548) continue;
      if (abs(x - key.x) > (key.black ? .00668 : .01166)) continue;
      if (key.black && y < .0589 && y < .0548 + clamp((z - .72) / .018, 0, 1) * .003) continue;
      const h = top(key, y);
      raise = max(raise, (h + .00065 - z) / w);
    }
  }
  return min(.03, raise);
}

// Diffuse velocity across the approach and release without ever filtering
// a pressed pad off its key. A released digit can stay close to the surface
// for a repetition instead of jumping to its relaxed pose for a single field.
export function easeMotion(plan, groups) {
  const { length } = plan[0].p;
  const free = new Float32Array(length / 3);
  for (let pass = 0; pass < passes; pass++) {
    let previous = plan[0].p;
    for (let i = 0; i < plan.length; i++) {
      const { p, digits } = plan[i];
      const next = plan[i + 1]?.p ?? p;
      const result = new Float32Array(length);
      free.fill(decay);
      for (const [f, group] of groups.entries()) {
        if (!digits[f][0]) continue;
        for (let j = 0; j < group.members.length; j++) {
          free[group.members[j] / 3] *= 1 - group.weights[j];
        }
      }
      for (let k = 0; k < length; k += 3) {
        const w = free[k / 3];
        for (let l = k; l < k + 3; l++) {
          result[l] = p[l] + w * (previous[l] + next[l] - 2 * p[l]);
        }
      }
      plan[i].p = result;
      previous = p;
    }
  }
  for (const { p, digits, keys } of plan) {
    for (let f = 0; f < groups.length; ++f) {
      if (!digits[f][0]) {
        const dz = lift(p, groups[f], keys);
        if (dz) translate(p, groups[f], 0, 0, dz);
      }
    }
  }
}

export async function prepare(folder, dest) {
  await mkdir(dest);
  const input = join(folder, 'hands');
  const load = async i => {
    const b = await readFile(join(input, number(clamp(i, 0, frames - 1)) + '.bin'));
    return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  };
  await withPerformance(async (sample, piece) => {
    const { geometry } = handGeometry(sample(baseTime));
    const groups = padWeights(geometry);
    const arr = await Promise.all([-2, -1, 0, 1].map(load));
    const plan = [];
    const stats = { contacts: 0, notes: new Set(), air: 0, follow: 0 };
    for (let i = 0; i < frames; i++) {
      const pose = sample(scoreAt(i));
      arr.push(await load(i + 2));
      const [a, b, c, d, e] = arr, p = new Float32Array(c.length);
      for (let j = 0; j < c.length; j++) p[j] = initial[0] * (a[j] + e[j]) + initial[1] * (b[j] + d[j]) + initial[2] * c[j];
      arr.shift();
      const digits = groups.map((group, f) => {
        const notes = piece.notes.filter(n => 5 * n.hand + n.finger === f && n.t - .03 < pose.scoreTime && pose.scoreTime < n.up + .04);
        const held = pose.held.find(n => 5 * n.hand + n.finger === f);
        let n = held;
        if (!n && notes.length) {
          const nearest = notes.find(n => pose.keys[n.midi - 21].depth > .04);
          if (nearest) {
            const key = pose.keys[nearest.midi - 21], tip = lowest(c, group);
            if (abs(c[tip] - key.x) < .014 && c[tip + 2] - top(key, c[tip + 1]) < .006) n = nearest;
          }
        }
        if (n) {
          const key = pose.keys[n.midi - 21];
          // Keep an attached pad from inheriting the velocity of the next leap.
          for (let j = 0; j < group.members.length; j++) {
            const k = group.members[j], w = group.weights[j] * .83;
            for (let dim = 0; dim < 3; dim++) p[k + dim] += w * (c[k + dim] - p[k + dim]);
          }
          place(p, group, key, f);
          if (held) {
            stats.contacts++;
            if (n.t >= start) stats.notes.add(n);
          } else stats.follow++;
          return [n.midi, 0];
        }
        const dz = lift(p, group, pose.keys);
        if (dz > 0) stats.air++;
        return [0, dz];
      });
      plan.push({ p, digits, keys: pose.keys });
    }
    for (let i = 0; i < frames; i++) {
      const { p, digits } = plan[i];
      for (let f = 0; f < 10; f++) {
        if (digits[f][0]) continue;
        let h = digits[f][1];
        // Prepare clearance before moving laterally, keep a light arch after.
        for (let offset of [-2, -1, 1, 2]) h = max(h, (plan[i + offset]?.digits[f][1] ?? 0) * (abs(offset) === 1 ? .58 : .14));
        if (h) translate(p, groups[f], 0, 0, h);
      }
    }
    easeMotion(plan, groups);
    for (const [i, { p }] of plan.entries()) {
      await writeFile(join(dest, number(i) + '.bin'), Buffer.from(p.buffer), { flag: 'wx' });
    }
    console.log({ ...stats, notes: stats.notes.size });
  });
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) await prepare(...process.argv.slice(2));
