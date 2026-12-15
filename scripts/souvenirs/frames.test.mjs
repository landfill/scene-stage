import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { PNG } from 'playwright-core/lib/utilsBundle';
import { expose, takes } from './frames.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'souvenirs-test-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  return dir;
}

test('촬영 원본은 덮어쓰지 않고 잘못된 해상도와 중복 경로를 거른다', async t => {
  const dir = await temporary(t);
  const job = { view: 'face', lens: takes.face, width: 160, samples: 1, path: join(dir, 'proof.png') };
  await assert.rejects(expose([{ ...job, width: 171 }]), /16:9/);
  await assert.rejects(expose([{ ...job, samples: 0 }]), /samples/);
  await assert.rejects(expose([job, { ...job }]), /distinct/);
  await assert.rejects(expose([{ ...job, lens: [[0, 0, 1], [0, 0, 0], 30, .015] }]), /camera/);
  await assert.rejects(expose([{ ...job, lens: [[1, 0, 1], [0, 0, 0], 0, .015] }]), /camera/);
  await writeFile(job.path, 'existing original', { flag: 'wx' });
  await assert.rejects(expose([job]), /Already exists/);
  assert.equal(await readFile(job.path, 'utf8'), 'existing original');
});

test('같은 무대에서 카메라만 바꿔 원본 다섯 장을 렌더하고 첫 시점을 다시 확인한다', async t => {
  const dir = await temporary(t);
  const names = [...Object.keys(takes), 'face'];
  const jobs = names.map((view, i) => ({
    view, lens: takes[view], width: 160, samples: 2, path: join(dir, i + '.png'),
  }));
  const proof = await expose(jobs);
  assert.equal(proof.frames.length, 6);
  assert.equal(proof.playerTime, 71.3);
  assert.equal(proof.scoreTime, 68.1);
  assert.equal(proof.contact.held.length, 4);
  assert.ok(proof.contact.held.every(n => Math.abs(n.gapMM) < .001));
  assert.ok(proof.contact.nearestUnplayed.gapMM > .8);
  assert.ok(Math.abs(proof.contact.damperGapMM) < .001);
  const { leftHeel, rightHeel, leftSole } = proof.contact.supportMM;
  assert.ok([leftHeel, rightHeel, leftSole].every(mm => Math.abs(mm) < .001));
  assert.equal(new Set(proof.frames.map(s => s.sha256)).size, 5);
  assert.equal(proof.frames[0].sha256, proof.frames[5].sha256);
  for (const frame of proof.frames) {
    const png = await readFile(join(dir, frame.file));
    assert.equal(createHash('sha256').update(png).digest('hex'), frame.sha256);
    const { width, height, data } = PNG.sync.read(png);
    assert.equal(width, 160);
    assert.equal(height, 90);
    assert.ok(data.some((v, i) => i % 4 !== 3 && v > 80));
    assert.ok(data.some((v, i) => i % 4 !== 3 && v < 50));
  }
});

test('검토본은 다섯 가지 시점의 원본 해상도, 카메라와 파일을 확인한다', async t => {
  const { checkFrames } = await import('./verify.mjs');
  const dir = await temporary(t);
  const frames = Object.entries(takes).map(([view, lens], i) => ({
    view, lens, file: '0' + (i + 1) + '-' + view + '.png',
    width: 1920, height: 1080, samples: 2, sha256: String(i),
  }));
  const change = delta => [{ ...frames[0], ...delta }, ...frames.slice(1)];
  await assert.rejects(checkFrames(dir, frames.slice(1)), /five exposures/);
  await assert.rejects(checkFrames(dir, change({ width: 1280, height: 720 })), /1920/);
  await assert.rejects(checkFrames(dir, change({ sha256: frames[1].sha256 })), /Repeated image/);
  await assert.rejects(checkFrames(dir, change({ lens: takes.wide })), /Camera mismatch/);
  await writeFile(join(dir, frames[0].file), 'truncated');
  await assert.rejects(checkFrames(dir, frames), /01-face.png/);
});
