import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cuts, lens, posterFrame, writeCameras } from './motion/cameras.mjs';
import { requireContacts } from './motion/check.mjs';
import { encode } from './motion/encode.mjs';
import { guide, wristFilter } from './motion/playing.mjs';
import { render } from './motion/render.mjs';
import { along, paths } from './motion/sweep.mjs';
import { baseTime, duration, fps, frames, master, proof, sampleRate, scoreAt, start } from './motion/timeline.mjs';
import { easeMotion } from './motion/touch.mjs';
import { pedalError, scoreDetails } from './motion/verify.mjs';

async function temporary(t) {
  const folder = await mkdtemp(join(tmpdir(), 'souvenirs-clip-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('450프레임과 원곡의 시작, 24마디 검토 시점과 마지막 오디오 표본이 맞는다', async () => {
  const score = await scoreDetails();
  assert.equal(score.playerStart, 68.5);
  assert.equal(score.playerEnd, 83.5);
  assert.equal(score.notes, 81);
  assert.deepEqual(score.carried, [76]);
  assert.deepEqual(score.pedalLifts, [65.423, 67.445, 68.666, 71.569, 74.472, 77.375]);
  assert.equal(scoreAt(84), baseTime);
  assert.equal(baseTime, 68.1);
  assert.equal(frames, 450);
  assert.equal(scoreAt(frames), start + duration);
  assert.equal(sampleRate / fps, 1600);
  for (let i = 0; i < frames; i++) {
    assert.equal(Math.round((scoreAt(i) - start) * sampleRate), i * 1600);
  }
});

test('카메라 일곱 대가 같은 시간을 쓰고 컷 경계에서만 렌즈가 불연속으로 이동한다', async t => {
  const dest = join(await temporary(t), 'lens.bin');
  await writeCameras(dest);
  await assert.rejects(writeCameras(dest), { code: 'EEXIST' });
  const data = await readFile(dest);
  assert.equal(data.length, frames * 8 * 4);
  assert.equal(cuts.length, 7);
  for (let i = 0; i < frames; i++) {
    const { params, name } = lens(i);
    assert.equal(name, cuts.findLast(([j]) => j <= i)[1]);
    const values = params.flat();
    for (const [j, v] of values.entries()) assert.equal(data.readFloatLE(i * 32 + 4 * j), Math.fround(v));
    if (!i) continue;
    const previous = lens(i - 1).params;
    const travel = Math.hypot(...params[0].map((v, j) => v - previous[0][j]));
    assert.equal(travel > .025 || Math.abs(params[2] - previous[2]) > .45, cuts.some(([j]) => j === i));
  }
  assert.equal(lens(84).name, 'hands');
  assert.equal(lens(186).name, 'pedal');
  assert.equal(lens(posterFrame).name, 'face');
  assert.equal(lens(263).name, 'face');
});

test('손목 필터가 한쪽으로 밀리지 않으며 엄지는 타건 전후에만 자세를 준비한다', () => {
  const kernel = wristFilter();
  assert.ok(Math.abs(kernel.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  for (let i = 0; i < kernel.length; i++) assert.ok(Math.abs(kernel[i] - kernel.at(-i - 1)) < 1e-12);
  const angles = [.24, .07, -.06, .016, .15];
  const poses = { 8: { angles: { t2R: angles } } };
  assert.deepEqual(guide(poses, 8).R, angles);
  assert.deepEqual(guide(poses, 7), guide(poses, 9));
  assert.equal(guide(poses, 6).L, undefined);
  assert.ok(guide(poses, 7).R[0] < angles[0]);
  assert.deepEqual(guide(poses, 13), {});
});

test('연타에서 손끝이 갑자기 치솟지 않고 누른 지점은 그대로 유지한다', () => {
  const groups = [{ members: [0], tips: [0], weights: [1] }];
  const plan = [1, 1, 0, 1, 1].map(active => ({
    p: Float32Array.of(0, 0, active ? .72 : .75), digits: [[active ? 60 : 0, 0]], keys: [],
  }));
  easeMotion(plan, groups);
  assert.ok(plan[2].p[2] < .73 && plan[2].p[2] > .72);
  for (const i of [0, 1, 3, 4]) assert.equal(plan[i].p[2], Math.fround(.72));
});

test('검은건반을 지날 때 먼저 들어 올리고 다음 위치에서 내려놓는다', () => {
  const start = Float32Array.of(.13, .054, .712, .1, .03, .75);
  const end = Float32Array.of(.14, .075, .741, .2, .03, .75);
  const groups = [{ tips: [0], members: [0], weights: [1] }];
  const fwd = paths(start, end, groups);
  const back = paths(end, start, groups);
  assert.deepEqual(along(start, end, groups, fwd, 0), start);
  assert.deepEqual(along(start, end, groups, fwd, 1), end);
  const up = along(start, end, groups, fwd, .2);
  assert.ok(Math.abs(up[0] - start[0]) < 1e-6 && up[1] < .055 && up[2] > .72);
  assert.ok(Math.abs(up[3] - .12) < 1e-6);
  for (let step = 1; step < 100; step++) {
    const t = step / 100;
    const v = along(start, end, groups, fwd, t);
    const u = along(end, start, groups, back, 1 - t);
    assert.ok(v.every((x, i) => Math.abs(x - u[i]) < 1e-6));
    if (v[1] > .059) assert.ok(v[2] > .738);
  }
});

test('빠진 접촉 또는 옆 건반 침범을 발견하면 인코딩 전에 멈춘다', () => {
  const report = { frames, count: 1072, notes: 81, issues: [], collisions: [], shutter: [] };
  requireContacts(report, proof);
  assert.throws(() => requireContacts(report, master), /between frames/);
  const between = { samples: 3 * (frames - 1), issues: [] };
  requireContacts({ ...report, between }, master);
  assert.throws(() => requireContacts({ ...report, between: { ...between, issues: [{ i: 2 }] } }, master));
  for (const key of ['issues', 'collisions', 'shutter'])
    assert.throws(() => requireContacts({ ...report, [key]: [{ i: 0 }] }));
  assert.throws(() => requireContacts({ ...report, frames: frames - 1 }));
});

test('페달을 밟고 있는 동안에도 접촉을 측정하고 교체 중 빠진 측정값을 거른다', async () => {
  const contact = await pedalError([{ i: 84, pedal: 1 }]);
  assert.ok(contact > 0 && contact < .001);
  await assert.rejects(pedalError([{ i: 186, pedal: .4 }]), /frame 186/);
});

test('렌더를 시작하기 전에 잘못된 모드, 규격, 기존 파일과 짧은 음원을 거른다', async t => {
  const folder = await temporary(t);
  const file = join(folder, 'original.mp4');
  await writeFile(file, 'original');
  await assert.rejects(render(folder, 'unknown'), /Usage/);
  await assert.rejects(encode(folder, folder, 1919, file), /format/);
  await assert.rejects(encode(folder, folder, 1920, file), /exists/);
  assert.equal(await readFile(file, 'utf8'), 'original');
  await writeFile(join(folder, 'grand.f32le'), Buffer.alloc(100));
  await assert.rejects(encode(folder, folder, 1920, join(folder, 'new.mp4')), /Incomplete/);
});
