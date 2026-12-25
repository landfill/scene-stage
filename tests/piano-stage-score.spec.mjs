import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { cameraForCue, compileDirection, cueAt, handCenterAt } from '../src/works/piano-recital/direction.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { concertCamera, stageBeat, memoryGlow, LEAD, TAIL } from '../src/works/piano-recital/stage-score.ts';

function score(slug) {
  return readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
}

test('무대의 첫 박, 강세와 여운은 탐색 순서·이전 프레임에 의존하지 않는다', () => {
  const p = score('la-rue-des-souvenirs');
  const last = Math.max(...p.notes.map(n => n.t + n.d));
  const beat = t => stageBeat(p, t, last, true);
  expect(beat(-LEAD)).toMatchObject({ bar: 1, phase: 0, stage: 0, accent: 0 });
  expect(beat(p.bars[42])).toMatchObject({ bar: 43, phase: 0, stage: 1 });
  expect(beat((p.bars[42] + p.bars[43]) / 2).phase).toBeCloseTo(0.5);
  const t = p.notes[0].t + 0.055;
  const struck = beat(t);
  expect(struck.accent).toBeGreaterThan(0.1);
  expect(struck.accent).toBeLessThan(1);
  expect(beat(p.length + TAIL)).toMatchObject({ phase: 1, accent: 0 });
  expect(beat(t)).toEqual(struck);
  expect(stageBeat(p, t, last, false)).toMatchObject({ motion: false, accent: 0 });
});

test('곡별 연주 성격과 연출 시점, 가로·세로의 입장과 인사, 동작 줄이기', () => {
  const profiles = new Set();
  for (const [slug, stage] of Object.entries(STAGING)) {
    const p = score(slug);
    const dir = compileDirection(p, stage);
    const last = Math.max(...p.notes.map(n => n.t + n.d));
    profiles.add(JSON.stringify(dir.expression));
    for (const aspect of [390 / 844, 16 / 9]) {
      const camera = new PerspectiveCamera(40, aspect, 0.05, 80);
      const shot = (t, reduced = false) => concertCamera(dir, stage.prop, t, last, aspect, handCenterAt(p, t), reduced);
      const check = (t, points) => {
        const { pose } = shot(t);
        camera.position.copy(pose.p);
        camera.lookAt(pose.t);
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        for (const xyz of points) {
          const { x, y, z } = new Vector3(...xyz).project(camera);
          expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), slug + ' @ ' + t + ' / ' + xyz).toBeLessThan(1);
        }
      };
      if (stage.prop === 'christmas') {
        check(-LEAD, [[-.03, 1.32, .34], [0, .04, .13], [-2.18, 2.52, .78]]);
        check(last + 3.6, [[-.03, 1.32, .34], [.315, 1.24, .7], [.315, 1.24, .50]]);
      } else check(-LEAD, [[0.46, 1.73, 0.24], [0.46, 0.04, 0.24]]);
      check(p.length + TAIL, [[0, 1.26, 0.34], [0.03, 0.65, 0.21]]);
      expect(shot(p.length + TAIL).cue.role).toBe('ending');
      for (const cut of dir.cues) {
        const t = (cut.start + cut.end) / 2;
        const { cue, u } = cueAt(dir.cues, t);
        if (t <= last - 2) {
          expect(shot(t, true).pose).toEqual(cameraForCue(cue, u, aspect, handCenterAt(p, t), true));
        }
        if (cue.shot === 'hands') check(t, [[handCenterAt(p, t), 0.75, -0.04]]);
        else if (stage.prop === 'letter' && cue.bar === 33) {
          // 편지 삽입 컷은 인물 대신 접힘선과 압화 및 봉인을 담는다.
          check(t, [[.535, .94, -.39], [.64, .94, -.365], [.465, .94, -.36]]);
        } else check(t, [[-0.03, 1.22, 0.34], [0, 0.8, 0.32]]);
      }
      // 자동 구도에서 마지막 악구의 소품이 세로 화면 양옆으로 사라지지 않는다.
      if (stage.prop === 'lamp') check(174, [[-3.36, 2.27, -.31], [-1.5, 1.58, .46]]);
      if (stage.prop === 'bells') check(30.2, [[-2.54, 1.72, .40], [-2.45, 2.45, -.48], [-2.33, 1.8, -1.24]]);
      if (stage.prop === 'window') check(109, [[-3.55, 2.3, .01], [-2.54, 2.35, -2.03]]);
      if (stage.prop === 'puddles') check(18, [[-3.88, 1.59, 0.62], [-1.64, 0.02, 1.08]]);
      if (stage.prop === 'waltz') check(35, [[-3.05, 1.7, -1.05]]);
      // 라장조 C(53마디)의 낮은 시점에 다 켜진 샹들리에(가운데와 맨 아래 수정 방울)가 든다.
      if (stage.prop === 'ballroom') check(88, [[-2.1, 2.06, -.75], [-2.1, 1.63, -.75]]);
      if (stage.prop === 'streetlamp') {
        expect(shot(119).cue.shot).toBe('hands');
        expect(shot(121).cue).toMatchObject({ bar: 43, shot: 'hero' });
        expect(shot(125.23).cue.shot).toBe('profile');
        // 마지막 화음을 놓는 얼굴과 어깨 너머의 가로등을 두 화면비에서 모두 확인한다.
        expect(shot(last + 1).cue).toMatchObject({ shot: 'profile', role: 'ending' });
        expect(shot(last + 1, true).cue.role).toBe('coda');
        check(last + 1, [[-.03, 1.28, .32], [-.03, 1.08, .23]]);
        expect(shot(last + 2).cue).toMatchObject({ shot: 'hero', role: 'ending' });
        check(last + 2, [[-.03, 1.23, .32], [-2.2, 2.316, -1.4], [-2.2, 2.04, -1.4]]);
        expect([memoryGlow(-1.4), memoryGlow(2), memoryGlow(3.4)]).toEqual([0, 1, 0]);
      }
    }
  }
  expect(profiles.size).toBe(Object.keys(STAGING).length);
});
