// Each pad follows a short arch between consecutive exposures. Delay a
// lateral leap until the digit has lifted, and approach the next key from
// above. The two half segments meet at a common midpoint in either direction.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot } from '../pose.mjs';
import { geometry } from '../layout.mjs';
import { baseTime, frames } from './timeline.mjs';
import { number } from './playing.mjs';
import { padWeights } from './touch.mjs';

export async function readHands(folder, frame) {
  const b = await readFile(join(folder, number(frame) + '.bin'));
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

export function paths(start, end, groups) {
  const paths = new Float32Array(2 * groups.length);
  for (const [f, { tips }] of groups.entries()) {
    let x = 0, y = 0, z = 0;
    for (const k of tips) {
      x += end[k] - start[k];
      y += end[k + 1] - start[k + 1];
      z += end[k + 2] - start[k + 2];
    }
    const travel = Math.hypot(x, y) / tips.length;
    const rise = z / tips.length;
    paths[f * 2] = Math.max(-1, Math.min(1, rise / .0075)) * Math.min(1, travel / .008);
    paths[f * 2 + 1] = Math.max(0, travel - .002) * .12;
  }
  return paths;
}

export function along(start, end, groups, paths, t) {
  const p = new Float32Array(start.length);
  for (let i = 0; i < p.length; i++) p[i] = start[i] + (end[i] - start[i]) * t;
  for (const [f, group] of groups.entries()) {
    const shift = paths[f * 2], lift = paths[f * 2 + 1];
    for (let j = 0; j < group.members.length; ++j) {
      const k = group.members[j], w = Math.min(t, 1 - t) * group.weights[j];
      p[k] -= (end[k] - start[k]) * shift * w;
      p[k + 1] -= (end[k + 1] - start[k + 1]) * shift * w;
      p[k + 2] += ((end[k + 2] - start[k + 2]) * shift + 2 * lift) * w;
    }
  }
  return p;
}

export async function writeArcs(hands, output, scene) {
  if (!scene) scene = geometry(await snapshot(baseTime)).scene;
  const groups = padWeights(scene.getObjectByName('playing hands').geometry);
  const bindings = [];
  let base = 0, nails = 0;
  // Vertex offsets follow the same traversal as encodeScene.
  scene.traverse(o => {
    if (!o.isMesh) return;
    const n = o.geometry.attributes.position.count;
    if (o.name === 'playing hands') {
      for (const [f, group] of groups.entries()) {
        for (let j = 0; j < group.members.length; j++)
          bindings.push([base + group.members[j] / 3, f, group.weights[j]]);
      }
    }
    const nail = o.name.match(/^nail(?:t|f([1-4]))2([LR])$/);
    if (nail) {
      nails++;
      const f = Number(nail[1] || 0) + (nail[2] === 'R' ? 5 : 0);
      for (let j = 0; j < n; j++) bindings.push([base + j, f, 1]);
    }
    base += n;
  });
  if (nails !== 10) throw Error('Missing fingernail bindings');
  const refs = Buffer.alloc(4 + 12 * bindings.length);
  refs.writeUInt32LE(bindings.length);
  for (const [j, [vertex, f, weight]] of bindings.entries()) {
    refs.writeUInt32LE(vertex, 4 + j * 12);
    refs.writeUInt32LE(f, 8 + j * 12);
    refs.writeFloatLE(weight, 12 + j * 12);
  }
  const data = [refs];
  let previous = await readHands(hands, 0);
  for (let i = 1; i < frames; i++) {
    const p = await readHands(hands, i);
    data.push(Buffer.from(paths(previous, p, groups).buffer));
    previous = p;
  }
  await writeFile(output, Buffer.concat(data), { flag: 'wx' });
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url))
  await writeArcs(...process.argv.slice(2));
