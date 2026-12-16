import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handGeometry } from '../contact.mjs';
import { withPerformance } from '../pose.mjs';
import { scoreAt, frames } from './timeline.mjs';
import { restPose } from './rest.mjs';

export const number = i => String(i).padStart(4, '0');

export const decay = .23;
export const passes = 4;
export const initial = [.026, .216, .516, .216, .026];
// The wrist and sleeve continue the same trajectory as the heel of the hand.
export function wristFilter() {
  let kernel = initial;
  for (let i = 0; i < passes; ++i) {
    const next = new Array(kernel.length + 2).fill(0);
    for (const [j, v] of kernel.entries()) {
      next[j] += v * decay;
      next[j + 1] += v * (1 - 2 * decay);
      next[j + 2] += v * decay;
    }
    kernel = next;
  }
  return kernel;
}

// The original single-frame fit can settle on different thumb rotations
// for the same attack. Fit a smooth guide, then solve contact a second time
// with a small penalty for leaving that trajectory.
export function guide(fits, frame) {
  const guides = {};
  for (const side of ['L', 'R']) {
    const average = [0, 0, 0, 0, 0];
    let total = 0, distance = Infinity;
    for (let i = -4; i <= 4; i++) {
      const a = fits[frame + i]?.angles?.['t2' + side];
      if (!a) continue;
      const w = Math.exp(-.5 * (i / 1.65) ** 2);
      total += w;
      distance = Math.min(distance, Math.abs(i));
      for (let j = 0; j < 5; j++) average[j] += w * a[j];
    }
    if (total) {
      const weight = .5 + .5 * Math.cos(Math.PI * distance / 5);
      guides[side] = average.map(v => v * weight / total);
    }
  }
  return guides;
}

export async function play(folder, first = 0, stop = frames) {
  const file = join(folder, 'ang.json');
  await mkdir(folder, { recursive: true });
  await withPerformance(async (sample, piece, mesh) => {
    const rest = restPose(mesh, piece);
    let fits;
    try { fits = JSON.parse(await readFile(file, 'utf8')); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      fits = [];
      for (let i = 0; i < frames; ++i) {
        if (i % 30 === 0) console.log('Thumb guide', i, scoreAt(i));
        const { tips } = handGeometry(sample(scoreAt(i)));
        fits.push({ angles: Object.fromEntries(Object.entries(tips).map(([name, tip]) => [name, tip.angles])) });
      }
      await writeFile(file, JSON.stringify(fits), { flag: 'wx' });
    }
    const dir = join(folder, 'hands');
    await mkdir(dir, { recursive: true });
    for (let i = first; i < stop; ++i) {
      const data = rest(sample(scoreAt(i)));
      const { geometry } = handGeometry(data, guide(fits, i));
      const positions = geometry.attributes.position.array;
      if (!positions.every(Number.isFinite)) throw Error('Invalid hand coordinates on frame ' + i);
      await writeFile(join(dir, number(i) + '.bin'), Buffer.from(positions.buffer), { flag: 'wx' });
      if (i % 30 === 0) console.log('Reconstructed hand surfaces at', i, scoreAt(i));
    }
  });
}
if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const [folder, first, stop] = process.argv.slice(2);
  await play(folder, Number(first || 0), Number(stop || frames));
}
