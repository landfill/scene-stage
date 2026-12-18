import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { compileDirection, handCenterAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { keyX, KEY_TOP, WL, WW } from '../src/works/piano-recital/piano.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { concertCamera } from '../src/works/piano-recital/stage-score.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const loadPiece = slug => readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));

test('고음·저음·부감 시점에서 타건과 해제 순간의 건반이 모두 화면 안에 들어온다', { tag: '@unit' }, () => {
  for (const [slug, stage] of Object.entries(STAGING)) {
    const piece = loadPiece(slug);
    const last = Math.max(...piece.notes.map(n => n.t + n.d));
    const direction = compileDirection(piece, stage);
    for (const aspect of [16 / 9, 1.6, 1, 390 / 844, 9 / 21]) {
      const camera = new PerspectiveCamera(40, aspect, .05, 80);
      const corner = new Vector3();
      let edge = 0;
      for (const n of piece.notes) {
        for (const t of [n.t, n.up - 1e-5]) {
          const { pose, cue } = concertCamera(direction, stage.prop, t, last, aspect, handCenterAt(piece, t), false);
          if (cue.shot !== 'hands' && cue.shot !== 'overhead') continue;
          camera.position.copy(pose.p);
          camera.lookAt(pose.t);
          camera.fov = pose.fov;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld(true);
          // 검은 건반에도 흰 건반만큼의 여백을 잡는다.
          for (const dx of [-WW / 2, WW / 2]) for (const z of [-WL, 0]) {
            corner.set(keyX(n.midi) + dx, KEY_TOP, z).project(camera);
            edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y));
          }
        }
      }
      expect(edge, slug + ' ' + aspect).toBeGreaterThan(0);
      expect(edge, slug + ' ' + aspect).toBeLessThan(1);
    }
  }
});

test('연출 시점에서 악구에 따라 어깨를 옮겨도 손목과 손가락, 발은 건반과 페달을 그대로 짚는다', { tag: '@unit' }, () => {
  for (const [slug, stage] of Object.entries(STAGING)) {
    const piece = loadPiece(slug);
    const mats = new Materials();
    const man = new Pianist(stage.look, mats, piece, false, undefined, undefined,
      compileDirection(piece, stage).expression, stage.comic);
    man.root.position.set(-.03, 0, .44);
    const joints = man.root.children.filter(b => b.isBone && /^(hand|t[012]|f[1-4][012]|foot)[LR]$/.test(b.name));
    function sample(t, opts) {
      man.update(t, 1 / 60, 0, .5, opts);
      man.root.updateMatrixWorld(true);
      return {
        shoulders: ['upperL', 'upperR'].map(name => man.root.getObjectByName(name).position.clone()),
        joints: joints.flatMap(b => b.matrixWorld.toArray()),
      };
    }
    try {
      expect(joints, slug).toHaveLength(34);
      const t = piece.bars[4] + .28;
      const before = sample(t, {});
      const playing = sample(t, { directed: true });
      expect(playing.joints, slug).toEqual(before.joints);
      const shift = Math.max(...playing.shoulders.map((p, i) => p.distanceTo(before.shoulders[i])));
      expect(shift, slug).toBeGreaterThan(.004);
      expect(shift, slug).toBeLessThan(.045);
      const next = piece.bars[6] + .4;
      expect(sample(next, { directed: true }).joints, slug).toEqual(sample(next, {}).joints);
      expect(sample(t, { directed: true }), slug).toEqual(playing);
      for (const mode of [{ plain: true }, { reducedMotion: true }]) {
        expect(sample(t, { ...mode, directed: true }), slug).toEqual(sample(t, mode));
      }
    } finally {
      man.dispose();
      mats.dispose();
    }
  }
});
