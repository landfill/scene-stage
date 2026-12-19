// Verify the exposed geometry, including the lip and the rolled edges of
// black keys. No surface interpolation from a screen capture is involved.
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BufferGeometry, Mesh, Float32BufferAttribute, Matrix4 } from 'three';
import { withPerformance } from '../pose.mjs';
import { geometry } from '../layout.mjs';
import { compareSurfaces } from '../contact.mjs';
import { baseTime, scoreAt, frames, start, duration, master } from './timeline.mjs';
import { readHands, paths, along } from './sweep.mjs';
import { padWeights } from './touch.mjs';

function underside(xyz, triangles) {
  const bottom = [];
  let xmin = Infinity, xmax = -Infinity;
  for (let j = 0; j < triangles.length; j += 3) {
    const a = triangles[j], b = triangles[j + 1], c = triangles[j + 2];
    if (Math.min(xyz[a * 3 + 2], xyz[b * 3 + 2], xyz[c * 3 + 2]) < .740) {
      bottom.push(a, b, c);
      xmin = Math.min(xmin, xyz[a * 3], xyz[b * 3], xyz[c * 3]);
      xmax = Math.max(xmax, xyz[a * 3], xyz[b * 3], xyz[c * 3]);
    }
  }
  return { bottom, xmin, xmax };
}

function keyMatrix(key, pose) {
  const angle = Math.atan2(key.back - key.front, pose.keyboard.length);
  const h = key.front - (key.black ? 0 : .00213 / Math.cos(angle));
  return new Matrix4().makeRotationX(angle).setPosition(key.black ? key.x : 0, 0, h);
}

// The shutter integrates two linear segments. Compare both ends of the
// exposure as well as the common waypoint in the closed part of the shutter.
export async function auditArcs(folder, shutter = master.shutter) {
  const half = shutter / 720;
  const times = [half, .5, 1 - half];
  return withPerformance(async sample => {
    const stage = geometry(sample(baseTime));
    const mesh = stage.scene.getObjectByName('playing hands');
    const groups = padWeights(mesh.geometry);
    const triangles = mesh.geometry.index.array;
    const keys = Array.from({ length: 88 }, (_, i) => stage.scene.getObjectByName('key' + (i + 21)));
    const hand = new Mesh(new BufferGeometry());
    const result = { samples: 0, nearest: 100, pressed: 0, issues: [] };
    let before = sample(scoreAt(0)), a = await readHands(folder, 0);
    for (let i = 1; i < frames; i++) {
      const next = sample(scoreAt(i)), b = await readHands(folder, i);
      const motion = paths(a, b, groups);
      const combined = new Set([...before.held, ...next.held].map(n => n.midi));
      for (const t of times) {
        const xyz = along(a, b, groups, motion, t);
        const { bottom, xmin, xmax } = underside(xyz, triangles);
        result.samples++;
        if (!bottom.length) continue;
        hand.geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3)).setIndex(bottom);
        const compare = compareSurfaces(hand);
        for (const [j, key] of keys.entries()) {
          const k = before.keys[j], q = next.keys[j];
          if (k.x < xmin - .013 || k.x > xmax + .013) continue;
          const from = keyMatrix(k, before).elements, to = keyMatrix(q, next).elements;
          for (let u = 0; u < 16; u++) key.matrixWorld.elements[u] = from[u] + (to[u] - from[u]) * t;
          const d = compare(key) * 1000;
          const idle = k.depth === 0 && q.depth === 0 && !combined.has(k.midi);
          if (idle) result.nearest = Math.min(result.nearest, d);
          else result.pressed = Math.min(result.pressed, d);
          if (d < (idle ? .01 : -.08)) result.issues.push({ i: i - 1, t, midi: k.midi, d, idle });
        }
      }
      before = next;
      a = b;
      if (i % 50 === 0) console.log('Between', i, result.nearest, result.pressed, result.issues.length);
    }
    return result;
  });
}

export async function audit(folder, name = 'gesture', step = 1) {
  if (!Number.isInteger(step) || step < 1) throw Error('Invalid frame step');
  return withPerformance(async (sample, piece) => {
    const stage = geometry(sample(baseTime));
    const mesh = stage.scene.getObjectByName('playing hands');
    const pads = mesh.geometry.userData.pads;
    const triangles = mesh.geometry.index.array;
    const keys = Array.from({ length: 88 }, (_, i) => stage.scene.getObjectByName('key' + (i + 21)));
    const indices = Array.from({ length: 10 }, () => []);
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] < 0) continue;
      indices[pads[i]].push(triangles[i * 3], triangles[i * 3 + 1], triangles[i * 3 + 2]);
    }
    const summary = { count: 0, frames: 0, notes: 0, worst: 0, nearest: 100, issues: [], collisions: [], shutter: [] };
    const seen = new Set();
    const hand = new Mesh(new BufferGeometry());
    const narrow = new Mesh(new BufferGeometry());
    for (let i = 0; i < frames; i += step) {
      const pose = sample(scoreAt(i));
      const xyz = await readHands(join(folder, name), i);
      const attr = new Float32BufferAttribute(xyz, 3);
      const held = new Map(pose.held.map(n => [n.midi, n]));
      const { bottom, xmin, xmax } = underside(xyz, triangles);
      if (!bottom.length && pose.held.length) throw Error('Hand geometry missing');
      hand.geometry.setAttribute('position', attr).setIndex(bottom);
      narrow.geometry.setAttribute('position', attr);
      const compare = compareSurfaces(hand);
      summary.frames++;
      for (const k of pose.keys) {
        const key = keys[k.midi - 21], note = held.get(k.midi);
        if (!note && (k.x < xmin - .013 || k.x > xmax + .013)) continue;
        key.matrixWorld.copy(keyMatrix(k, pose));
        const d = compare(key) * 1000;
        if (note) {
          if (note.t >= start) seen.add(note);
          ++summary.count;
          const f = note.hand * 5 + note.finger;
          narrow.geometry.setIndex(indices[f]);
          const pad = compareSurfaces(narrow)(key) * 1000;
          if (!Number.isFinite(pad) || !Number.isFinite(d)) throw Error('Lost pad on frame ' + i + ', MIDI ' + k.midi);
          summary.worst = Math.max(summary.worst, Math.abs(d), Math.abs(pad));
          if (Math.abs(d) > .08 || Math.abs(pad) > .08 || Math.abs(d - pad) > .07) summary.issues.push({ i, midi: k.midi, d, pad });
        } else if (k.depth === 0) {
          summary.nearest = Math.min(summary.nearest, d);
          if (d < .02) summary.collisions.push({ i, midi: k.midi, d });
        } else if (d < -.1) summary.shutter.push({ i, midi: k.midi, d });
      }
      if (i % 30 === 0) console.log('Frame', i, summary.count, summary.worst, summary.nearest);
    }
    summary.notes = seen.size;
    if (step === 1) assert.equal(seen.size, piece.notes.filter(n => n.t >= start && n.t < start + duration).length);
    return summary;
  });
}

export function requireContacts(summary, exposure) {
  assert.equal(summary.frames, frames);
  assert.ok(summary.count > 0 && summary.notes > 0);
  assert.equal(summary.issues.length, 0, 'Missed scored fingertip');
  assert.equal(summary.collisions.length, 0, 'Touched an unplayed key');
  assert.equal(summary.shutter.length, 0, 'Finger penetrated a moving key');
  if (exposure?.shutter) assert.ok(summary.between, 'Missing contact checks between frames');
  if (summary.between) {
    assert.equal(summary.between.samples, 3 * (frames - 1));
    assert.equal(summary.between.issues.length, 0, 'Contact error between frames');
  }
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const [folder, name, file, step] = process.argv.slice(2);
  const summary = await audit(folder, name, Number(step || 1));
  await writeFile(file, JSON.stringify(summary, null, 2), { flag: 'wx' });
  console.log(summary.count, summary.notes, summary.worst, summary.nearest,
    summary.issues.length, summary.collisions.length, summary.shutter.length);
  if (Number(step || 1) === 1) requireContacts(summary);
}
