import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { takes } from '../frames.mjs';
import { frames } from './timeline.mjs';

const [portrait, look] = takes.face;
const offset = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];
const move = (x, y, amount) => Array.isArray(x) ? x.map((n, i) => move(n, y[i], amount)) : x + (y - x) * amount;
export const cuts = [
  [0, 'profile', [[4.81, -1.17, 1.175], [0, -.128, .954], 11.75, .022],
    [[4.68, -1.026, 1.161], [0, -.098, .958], 11.52, .022]],
  [50, 'hands', [[.334, -.575, 1.198], [.004, .037, .746], 24.35, .0055],
    [[.329, -.511, 1.138], [.060, .041, .741], 21.97, .00545]],
  [92, 'over', [[.482, -.498, 1.62], [.026, .089, .738], 33.17, .009],
    [[.448, -.467, 1.592], [.050, .08, .732], 32.27, .0088]],
  [169, 'pedal', [[.560, .087, .082], [.042, .234, .085], 29.4, .00535],
    [[.541, .118, .100], [.042, .234, .080], 28.6, .00535]],
  [207, 'face', [[...offset(portrait, .047, .006, .015)], offset(look, -.006, .002, .007), 14.48, .0112],
    [offset(portrait, -.022, -.043, -.009), offset(look, -.013, -.002, .003), 13.56, .0112]],
  [296, 'descant', [[.531, -.439, 1.124], [.149, .036, .746], 22.9, .0060],
    [[.468, -.496, 1.159], [.114, .043, .744], 23.3, .0058]],
  [359, 'wide', [[4.709, -1.155, 1.278], [0, .53, .761], 23.56, .0138],
    [[4.86, -1.275, 1.349], [0, .588, .757], 24.13, .0138]],
];
// An open-eyed close-up from the actual performance, 8.1 s into the clip.
export const posterFrame = 243;
export function lens(i) {
  const k = cuts.findLastIndex(([t]) => i >= t);
  const [start, name, a, b] = cuts[k], end = cuts[k + 1]?.[0] ?? frames;
  const u = (i - start) / (end - start - 1);
  const t = u * (.54 + .46 * u * (3 - 2 * u));
  return { name, params: move(a, b, t) };
}
export async function writeCameras(file) {
  const data = Array.from({ length: frames }, (_, i) => lens(i).params.flat()).flat();
  if (data.length !== 8 * frames || !data.every(Number.isFinite)) throw Error('Lens data');
  await writeFile(file, Buffer.from(new Float32Array(data).buffer), { flag: 'wx' });
}
if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) await writeCameras(process.argv[2]);
