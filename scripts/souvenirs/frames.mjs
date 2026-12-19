// Five views share the same score sample, vertex buffer, textures and light rig.
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { availableParallelism, tmpdir } from 'node:os';
import { PNG } from 'playwright-core/lib/utilsBundle';
import { Vector3, Matrix3 } from 'three';
import { geometry, cameras, measurePedals } from './layout.mjs';
import { portraitLens } from './actor.mjs';
import { snapshot } from './pose.mjs';
import { compareSurfaces } from './contact.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scoreTime = 68.1;
const data = join(here, 'textures');

export const takes = {
  face: portraitLens(),
  wide: [[4.84, -1.222, 1.346], [0, .595, .753], 23.93, .0136],
  hands: [[.344, -.526, 1.15], [.065, .038, .741], 21.67, .0053],
  over: [[.354, -.485, 1.602], [.061, .096, .716], 33.3, .0084],
  pedal: [[.549, .11, .083], [.044, .24, .078], 29.6, .0054],
};
export const materials = ['hands', 'over', 'pedal', 'room', 'face', 'bust', 'profile', 'parquet', 'recital'];
const sha = buffer => createHash('sha256').update(buffer).digest('hex');

function launch(cmd, args, stdio = 'inherit') {
  const env = { OMP_NUM_THREADS: String(Math.min(availableParallelism(), 4)), ...process.env };
  const child = spawn(cmd, args, { stdio, env });
  const done = once(child, 'close').then(([status, signal]) => {
    if (status !== 0) throw Error(cmd + ' failed (' + (signal || status) + ')');
  });
  return { child, done };
}

export function encodeScene(scene, palette, textures) {
  const chunks = [];
  const u32 = (...v) => chunks.push(Buffer.from(new Uint32Array(v).buffer));
  const f32 = (...v) => chunks.push(Buffer.from(new Float32Array(v).buffer));
  for (const id of ['hands', 'over', 'pedal']) {
    const [eye, at, angle] = cameras[id];
    f32(...eye, ...at, angle, 0);
  }
  for (const texture of textures) {
    const { width, height, data } = PNG.sync.read(texture);
    u32(width, height);
    chunks.push(data);
  }
  const objects = [];
  scene.traverse(o => { if (o.isMesh) objects.push(o); });
  u32(objects.length);
  const p = new Vector3(), n = new Vector3();
  for (const o of objects) {
    const g = o.geometry;
    const { position, normal, reference, lateral } = g.attributes;
    const mat = palette.indexOf(o.material);
    if (mat < 0) throw Error('Unregistered material on ' + o.name);
    const index = g.index?.array ?? Array.from({ length: position.count }, (_, i) => i);
    const normals = new Matrix3().getNormalMatrix(o.matrixWorld);
    u32(mat, position.count, index.length);
    const vertices = new Float32Array(position.count * 11);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      n.fromBufferAttribute(normal, i).applyMatrix3(normals).normalize();
      p.toArray(vertices, i * 11);
      n.toArray(vertices, i * 11 + 3);
      if (reference) p.fromBufferAttribute(reference, i);
      p.toArray(vertices, i * 11 + 6);
      if (lateral) {
        vertices[i * 11 + 9] = lateral.getX(i);
        vertices[i * 11 + 10] = lateral.getY(i);
      }
    }
    if (!vertices.every(Number.isFinite)) throw Error('Invalid geometry in ' + o.name);
    chunks.push(Buffer.from(vertices.buffer), Buffer.from(new Uint32Array(index).buffer));
  }
  return Buffer.concat(chunks);
}

function checkExposure({ lens, width, samples, path }) {
  if (!Number.isSafeInteger(width) || width < 64 || width > 4096 || width % 16
    || !Number.isSafeInteger(samples) || samples < 1 || samples > 4096 || !path || !lens)
    throw Error('Expected a 16:9 exposure, width from 64 to 4096 and 1 to 4096 samples');
  const [from, at, fov, aperture] = lens;
  if (!Array.isArray(from) || !Array.isArray(at) || from.length !== 3 || at.length !== 3
    || ![...from, ...at, fov, aperture].every(Number.isFinite)
    || Math.hypot(at[0] - from[0], at[1] - from[1]) < 1e-6
    || fov <= 0 || fov >= 175 || aperture < 0) throw Error('Invalid camera');
}

async function mustBeNew(path) {
  try { await access(path); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw Error('Use a new output path. Already exists: ' + path);
}

function encodeCameras(jobs) {
  const block = Buffer.alloc(4 + 44 * jobs.length);
  block.writeUInt32LE(jobs.length);
  jobs.forEach(({ width, samples, lens }, i) => {
    const offset = 4 + 44 * i;
    const [from, at, fov, aperture] = lens;
    block.writeUInt32LE(width, offset);
    block.writeUInt32LE(width * 9 / 16, offset + 4);
    block.writeUInt32LE(samples, offset + 8);
    [...from, ...at, fov, aperture].forEach((x, j) => block.writeFloatLE(x, offset + 12 + 4 * j));
  });
  return block;
}

export function contacts(pose, scene) {
  const find = name => scene.getObjectByName(name);
  const hands = find('playing hands');
  const handGap = compareSurfaces(hands);
  const { heels, soles, levers } = measurePedals(scene);
  const gaps = new Map(pose.keys.map(k => [k.midi, 1000 * handGap(find('key' + k.midi))]));
  const held = pose.held.map(({ midi, hand, finger }) => {
    const padGap = compareSurfaces(hands, hand * 5 + finger);
    const gapMM = 1000 * padGap(find('key' + midi));
    if (!Number.isFinite(gapMM) || Math.abs(gapMM - gaps.get(midi)) > .001)
      throw Error('Wrong finger on MIDI ' + midi);
    return { midi, hand: hand ? 'R' : 'L', finger: finger + 1, gapMM };
  });
  const [midi, gapMM] = Array.from(gaps)
    .filter(([midi]) => !held.some(k => k.midi === midi)).sort((a, b) => a[1] - b[1])[0];
  const pedals = levers.R.map(d => d * 1000);
  const supportMM = { leftHeel: heels.L * 1000, rightHeel: heels.R * 1000, leftSole: soles.L * 1000 };
  if (!held.length || held.some(k => Math.abs(k.gapMM) > .03)
    || !Number.isFinite(gapMM) || gapMM < .2
    || !Object.values(supportMM).every(mm => Math.abs(mm) < .001)
    || soles.R < .001 || !levers.L.every(gap => gap > .001)
    || pedals[0] < 1 || pedals[1] < 1 || !Number.isFinite(pedals[2]) || Math.abs(pedals[2]) > .005) {
    throw Error('Contact verification failed');
  }
  return { held, nearestUnplayed: { midi, gapMM }, damperGapMM: pedals[2], supportMM, pedal: pose.pedal };
}

// One immutable binary describes the whole stage. Verification can rebuild it
// from the score without tracing any rays or running a compiler.
export async function prepareScene({ verify = true } = {}) {
  const [pose, textures, renderer] = await Promise.all([
    snapshot(scoreTime),
    Promise.all(materials.map(id => readFile(join(data, id + '.png')))),
    readFile(join(here, 'expose.cpp')),
  ]);
  const { scene, materials: palette } = geometry(pose);
  const contact = verify ? contacts(pose, scene) : undefined;
  const sceneBuffer = encodeScene(scene, palette, textures);
  const details = {
    piece: pose.slug, bar: pose.bar, scoreTime: pose.scoreTime, playerTime: pose.playerTime,
    notes: pose.notes, lifts: pose.lifts, duration: pose.duration, contact,
    sceneSHA256: sha(sceneBuffer), rendererSHA256: sha(renderer),
    textures: Object.fromEntries(materials.map((id, i) => [id, sha(textures[i])])),
  };
  return { sceneBuffer, details };
}

export async function expose(jobs, { verify = true } = {}) {
  for (const job of jobs) checkExposure(job);
  if (!jobs.length || jobs.length > 16 || new Set(jobs.map(x => resolve(x.path))).size !== jobs.length)
    throw Error('Use one to sixteen distinct output files');
  for (const job of jobs) await mustBeNew(job.path);
  const dir = await mkdtemp(join(tmpdir(), 'souvenirs-'));
  const exe = join(dir, 'expose'), file = join(dir, 'scene.bin');
  try {
    const compiler = process.env.CXX || 'c++';
    const flags = ['-std=c++17', '-O3', '-fopenmp', '-march=native'];
    const [{ sceneBuffer, details }] = await Promise.all([
      prepareScene({ verify }),
      launch(compiler, [...flags, '-o', exe, join(here, 'expose.cpp')]).done,
    ]);
    await writeFile(file, Buffer.concat([sceneBuffer, encodeCameras(jobs)]), { flag: 'wx' });
    const manifest = { ...details, frames: [] };
    const { child, done } = launch(exe, [file, dir], ['ignore', 'pipe', 'inherit']);
    const collect = async () => {
      for await (const line of createInterface({ input: child.stdout })) {
        const [index, seconds] = line.split(' ').map(Number);
        if (index !== manifest.frames.length || !jobs[index]) throw Error('Unexpected frame number');
        const { view, lens, path, width, samples } = jobs[index];
        const height = width * 9 / 16;
        const rgba = await readFile(join(dir, index + '.rgba'));
        if (rgba.length !== width * height * 4) throw Error('Incomplete frame');
        const png = PNG.sync.write({ width, height, data: rgba }, { colorType: 2 });
        await writeFile(path, png, { flag: 'wx' });
        manifest.frames.push({ view, file: basename(path), width, height, samples, lens, seconds, sha256: sha(png) });
        console.log(path, width + '×' + height, samples + ' spp', seconds + 's');
      }
    };
    try { await Promise.all([collect(), done]); }
    catch (error) {
      child.kill();
      await done.catch(() => { });
      throw error;
    }
    if (manifest.frames.length !== jobs.length) throw Error('Missing frame');
    return manifest;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main() {
  const [view, path, w = '1920', s = '256'] = process.argv.slice(2);
  const width = Number(w), samples = Number(s);
  if (!path || !(view === 'all' || Object.hasOwn(takes, view)))
    throw Error('node scripts/souvenirs/frames.mjs all|hands|over|pedal|face|wide output [width] [samples]');
  if (view !== 'all') {
    await expose([{ view, path, width, samples, lens: takes[view] }]);
    return;
  }
  const jobs = Object.entries(takes).map(([view, lens], i) => ({
    view, lens, width, samples, path: join(path, '0' + (i + 1) + '-' + view + '.png'),
  }));
  jobs.forEach(checkExposure);
  await mustBeNew(path);
  await mkdir(dirname(path), { recursive: true });
  await mkdir(path);
  const report = await expose(jobs);
  await writeFile(join(path, 'manifest.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) await main();
