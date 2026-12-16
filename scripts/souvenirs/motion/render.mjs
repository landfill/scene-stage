// Render one version in a new, local work directory. No server delivery
// assets or original exposures are touched by this command.
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audio } from './audio.mjs';
import { build } from './build.mjs';
import { writeCameras } from './cameras.mjs';
import { audit, auditArcs, requireContacts } from './check.mjs';
import { encode, extractPoster } from './encode.mjs';
import { play } from './playing.mjs';
import { animate } from './rig.mjs';
import { writeArcs } from './sweep.mjs';
import { clip, frames, proof, master } from './timeline.mjs';
import { prepare } from './touch.mjs';
import { verify, writeManifest } from './verify.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = async path => JSON.parse(await readFile(path, 'utf8'));

export async function finalize(folder, source, destination, mode = 'master') {
  if (!['proof', 'master'].includes(mode)) throw Error('Unknown exposure type');
  const exposure = mode === 'proof' ? proof : master;
  const measurements = await read(join(folder, 'sequence', 'measures-0000.json'));
  const contacts = await read(join(folder, 'contacts.json'));
  requireContacts(contacts, exposure);
  await mkdir(destination);
  const output = join(destination, clip);
  await encode(folder, source, exposure.width, output, mode);
  extractPoster(output, join(destination, 'poster.jpg'));
  await copyFile(join(root, 'docs/souvenirs-179/motion/index.html'), join(destination, 'index.html'), constants.COPYFILE_EXCL);
  await writeManifest(destination, join(folder, 'grand.f32le'), measurements, contacts, exposure);
  return verify(destination);
}

export async function render(folder, mode = 'master') {
  if (!folder || !['proof', 'master'].includes(mode))
    throw Error('Usage: node scripts/souvenirs/motion/render.mjs <new directory> [proof|master]');
  const path = resolve(folder);
  const target = mode === 'proof' ? proof : master;
  const native = join(path, 'native'), seq = join(path, 'sequence');
  const cams = join(path, 'cameras.bin'), source = join(path, 'frames');
  await access(join(root, 'public/media/piano/21.mp3')).catch(() => {
    throw Error('Run npm run prebuild to extract the existing piano samples.');
  });
  await mkdir(path);
  await mkdir(source);
  await build(native);
  await writeCameras(cams);
  await audio(join(path, 'grand.f32le'));
  await play(path);
  await prepare(path, join(path, 'gesture'));
  const contacts = await audit(path, 'gesture');
  if (target.shutter) contacts.between = await auditArcs(join(path, 'gesture'), target.shutter);
  await writeFile(join(path, 'contacts.json'), JSON.stringify(contacts, null, 2), { flag: 'wx' });
  requireContacts(contacts, target);
  await animate(path, seq, Array.from({ length: frames }, (_, i) => i), 'gesture');
  await writeArcs(join(path, 'gesture'), join(seq, 'arcs.bin'));
  for (const [i, [start, samples]] of target.samples.entries()) {
    const end = (target.samples[i + 1]?.[0] ?? frames) - 1;
    execFileSync(join(native, 'film'), [
      seq, cams, source, String(target.width), String(samples), String(target.shutter), start + '-' + end,
    ], { stdio: 'inherit', env: { ...process.env, OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '4' } });
  }
  return finalize(path, source, join(path, 'review'), mode);
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  console.log(await render(...process.argv.slice(2)));
}
