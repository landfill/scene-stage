// Check the delivered originals against one reconstruction of the locked pose.
// This does not claim that a digest proves visual or temporal realism.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'playwright-core/lib/utilsBundle';
import { prepareScene, takes } from './frames.mjs';

const originals = fileURLToPath(new URL('../../docs/souvenirs-179/originals/', import.meta.url));

export async function checkFrames(dir, frames) {
  const cameras = Object.entries(takes);
  assert.equal(frames.length, cameras.length, 'Expected five exposures');
  assert.equal(new Set(frames.map(frame => frame.sha256)).size, cameras.length, 'Repeated image');
  for (const [index, [view, lens]] of cameras.entries()) {
    const frame = frames[index];
    const filename = String(index + 1).padStart(2, '0') + '-' + view + '.png';
    assert.equal(frame.view, view);
    assert.equal(frame.file, filename);
    assert.deepEqual(frame.lens, lens, 'Camera mismatch in ' + filename);
    assert.ok(frame.width >= 1920 && frame.height >= 1080 && frame.width * 9 === frame.height * 16,
      'Expected at least 1920 × 1080 in ' + filename);
    assert.ok(Number.isSafeInteger(frame.samples) && frame.samples > 0);
    const bytes = await readFile(join(dir, filename));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), frame.sha256, filename);
    const image = PNG.sync.read(bytes);
    assert.equal(image.width, frame.width, filename);
    assert.equal(image.height, frame.height, filename);
  }
}

export async function verify(dir = originals) {
  const { frames, ...recorded } = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  await checkFrames(dir, frames);
  const { details } = await prepareScene();
  assert.deepEqual(recorded, details, 'The score, contact measurements, geometry or materials changed');
  return details;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const proof = await verify(process.argv[2]);
  console.log(proof.piece, proof.bar, proof.playerTime, proof.sceneSHA256);
  console.log('Verified five full-resolution PNGs and the shared score pose.');
}
