// Audit the actual downloadable video and its source timing. This check
// needs no ray tracer, cached poses or network connection.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'playwright-core/lib/utilsBundle';
import { checkPedal } from '../layout.mjs';
import { snapshot, withPerformance } from '../pose.mjs';
import { requireContacts } from './check.mjs';
import { cuts, posterFrame } from './cameras.mjs';
import { inspect } from './encode.mjs';
import { baseTime, clip, duration, fps, frames, master, proof, sampleRate, scoreAt, start } from './timeline.mjs';

const location = fileURLToPath(new URL('../../../docs/souvenirs-179/motion/', import.meta.url));
const score = fileURLToPath(new URL('../../../src/works/piano-recital/data/la-rue-des-souvenirs.json', import.meta.url));
const hash = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const ffmpeg = args => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', ...args], { maxBuffer: 16 * 1024 * 1024 });

// Decode every video frame, check the sample order, and reject frozen cuts.
export function countImages(file) {
  const rows = ffmpeg(['-i', file, '-map', '0:v:0', '-f', 'framemd5', '-']).toString()
    .split('\n').filter(r => r && !r.startsWith('#')).map(r => r.split(',').map(x => x.trim()));
  assert.equal(rows.length, frames);
  for (const [i, r] of rows.entries()) {
    assert.equal(Number(r[2]), i);
    assert.equal(Number(r[3]), 1);
  }
  assert.equal(new Set(rows.map(r => r[5])).size, frames, 'Repeated video frames');
  return rows.length;
}

function checkSeekPoints(file) {
  const { frames: keyframes } = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-skip_frame', 'nokey',
    '-show_entries', 'frame=pts_time', '-of', 'json', file,
  ], { encoding: 'utf8' }));
  const seek = new Set(keyframes.map(f => Math.round(Number(f.pts_time) * fps)));
  for (const [i, view] of cuts) assert.ok(seek.has(i), 'Cannot seek directly to ' + view);

  // A seekable keyframe alone does not prove that the camera changed there.
  // Detect the six hard cuts in the decoded video, below the resolution of
  // individual hairs, key edges and grain.
  const filter = "scale=240:136:flags=area,select='gt(scene,0.12)',metadata=mode=print:file=-";
  const changes = ffmpeg(['-i', file, '-an', '-vf', filter, '-f', 'null', '-']).toString();
  const actual = Array.from(changes.matchAll(/pts_time:([\d.]+)/g), m => Math.round(Number(m[1]) * fps));
  assert.deepEqual(actual, cuts.slice(1).map(([frame]) => frame), 'Video cuts differ from the camera track');
}

function checkPoster(file, image, media) {
  const poster = PNG.sync.read(ffmpeg(['-i', image, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-']));
  assert.equal(poster.width, media.width);
  assert.equal(poster.height, media.height);
  // Compare small, decoded RGB images to allow for the second JPEG encode.
  const rgb = ['-frames:v', '1', '-vf', 'scale=256:144:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'];
  const cover = ffmpeg(['-i', image, ...rgb]);
  const frame = ffmpeg(['-ss', String(posterFrame / fps), '-i', file, ...rgb]);
  assert.equal(frame.length, 256 * 144 * 3);
  assert.equal(cover.length, frame.length);
  const error = frame.reduce((sum, value, i) => sum + Math.abs(value - cover[i]), 0);
  assert.ok(error / frame.length < 4, 'Poster does not match the video');
}

// All frames of the real Web Audio take and the AAC track use the same
// sample clock. Discount only the two short, intentional boundary fades.
export async function compareAudio(file, recording) {
  const decoded = ffmpeg(['-i', file, '-map', '0:a:0', '-f', 'f32le', '-']);
  const raw = await readFile(recording);
  assert.equal(raw.length, sampleRate * duration * 2 * 4);
  assert.ok(decoded.length >= raw.length && decoded.length < raw.length + 1024 * 8);
  const from = Math.round(.1 * sampleRate), to = (duration - .5) * sampleRate;
  let a = 0, b = 0, c = 0;
  for (let j = from * 2; j < to * 2; j++) {
    const l = raw.readFloatLE(4 * j), r = decoded.readFloatLE(4 * j);
    a += l * l;
    b += r * r;
    c += l * r;
  }
  const correlation = c / Math.sqrt(a * b);
  assert.ok(correlation > .997, 'AAC differs from the source or is out of sync');
  return Number(correlation.toFixed(7));
}

export async function scoreDetails(measures) {
  return withPerformance((sample, piece) => {
    const first = sample(start);
    const inRange = t => t >= start && t < start + duration;
    const notes = piece.notes.filter(n => inRange(n.t));
    const pedalLifts = piece.lifts.filter(inRange);
    const details = {
      sha256: null,
      scoreStart: start, playerStart: first.playerTime, playerEnd: first.playerTime + duration,
      notes: notes.length, carried: first.held.filter(n => n.t < start).map(n => n.midi),
      pedalLifts, frameTimes: cuts.map(([frame, view]) => ({ frame, view, scoreTime: scoreAt(frame) })),
    };
    if (measures) {
      assert.equal(measures.length, frames);
      for (const [i, report] of measures.entries()) {
        const pose = sample(scoreAt(i));
        assert.equal(report.i, i);
        assert.equal(report.time, pose.scoreTime);
        assert.equal(report.bar, pose.bar);
        assert.equal(report.pedal, pose.pedal);
        assert.deepEqual(report.notes, pose.held.map(n => n.midi));
        assert.deepEqual(report.keys, pose.keys.filter(k => k.depth > 0).map(k => [k.midi, k.depth]));
      }
    }
    return details;
  });
}

// Fully depressed pedals share one mesh with the original stage. Measure
// it once and require a separate record for every departure from that pose.
export async function pedalError(measures) {
  const base = await snapshot(baseTime);
  const full = checkPedal(base).levers.R[2] * 1000;
  return Math.max(...measures.map(({ i, pedal, foot }) => {
    if (pedal === base.pedal) return Math.abs(full);
    assert.ok(Number.isFinite(foot?.gap), 'Missing pedal measurement at frame ' + i);
    return Math.abs(foot.gap);
  }));
}

export async function writeManifest(folder, recording, measures, contacts, exposure) {
  requireContacts(contacts, exposure);
  const file = join(folder, clip);
  const timeline = await scoreDetails(measures);
  assert.equal(timeline.notes, contacts.notes);
  timeline.sha256 = await hash(score);
  const media = inspect(file);
  const review = {
    file: clip, sha256: await hash(file), poster: await hash(join(folder, 'poster.jpg')), posterFrame,
    media, exposure, timeline,
    verification: {
      fingertipContacts: contacts.count, largestContactErrorMM: contacts.worst,
      smallestUnplayedClearanceMM: contacts.nearest,
      ...(contacts.between ? {
        betweenFrames: contacts.between.samples,
        smallestIntermediateClearanceMM: contacts.between.nearest,
        largestIntermediatePenetrationMM: Math.abs(contacts.between.pressed),
      } : {}),
      largestPedalErrorMM: await pedalError(measures),
      distinctFrames: countImages(file), originalAudioCorrelation: await compareAudio(file, recording),
    },
  };
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(review, null, 2) + '\n', { flag: 'wx' });
  return review;
}

export async function verify(folder = location) {
  const file = join(folder, clip);
  const entry = await read(join(folder, 'manifest.json'));
  assert.equal(entry.file, clip);
  assert.equal(await hash(file), entry.sha256);
  assert.equal(await hash(join(folder, 'poster.jpg')), entry.poster);
  const media = inspect(file);
  assert.deepEqual(media, entry.media);
  const expected = resolve(folder) === resolve(location) || media.width === master.width ? master : proof;
  assert.deepEqual(entry.exposure, expected);
  assert.equal(media.width, expected.width);
  assert.equal(media.height, media.width * 9 / 16);
  const timeline = await scoreDetails();
  timeline.sha256 = await hash(score);
  assert.deepEqual(entry.timeline, timeline);
  assert.equal(entry.verification.distinctFrames, countImages(file));
  assert.ok(entry.verification.fingertipContacts >= entry.timeline.notes);
  assert.ok(entry.verification.largestContactErrorMM < .08);
  assert.ok(entry.verification.smallestUnplayedClearanceMM >= .02);
  if (entry.exposure.shutter > 0) {
    assert.equal(entry.verification.betweenFrames, 3 * (frames - 1));
    assert.ok(entry.verification.smallestIntermediateClearanceMM >= .01);
    assert.ok(entry.verification.largestIntermediatePenetrationMM <= .08);
  }
  assert.ok(entry.verification.largestPedalErrorMM < .01);
  assert.ok(entry.verification.originalAudioCorrelation > .997);
  const data = await readFile(file);
  assert.ok(data.indexOf('moov') > 0 && data.indexOf('moov') < data.indexOf('mdat'));
  assert.equal(entry.posterFrame, posterFrame);
  checkPoster(file, join(folder, 'poster.jpg'), media);
  checkSeekPoints(file);
  ffmpeg(['-i', file, '-map', '0:a:0', '-f', 'null', '-']);
  return { ...media, sha256: entry.sha256 };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  console.log(await verify(process.argv[2]));
}
