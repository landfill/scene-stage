import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { compileDirection, handCenterAt, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { concertCamera } from '../src/works/piano-recital/stage-score.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const slug = 'la-rue-des-souvenirs';
const piece = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
const stage = STAGING[slug], dir = compileDirection(piece, stage);
const last = Math.max(...piece.notes.map(n => n.t + n.d));

function fixture(portrait, high, comic = true) {
  const mats = new Materials();
  const man = new Pianist({ ...stage.look, portrait }, mats, piece, high, undefined, undefined,
    dir.expression, comic ? stage.comic : undefined);
  man.root.position.set(-0.03, 0, 0.44);
  const mesh = name => man.root.getObjectByName(name);
  const face = mesh('pianist-face'), eyes = mesh('pianist-eyes'), hair = mesh('hair');
  function update(t, opts) {
    man.update(t, 1 / 60, restAt(t, last, dir.expression), visualPedalAt(piece, t, last), opts);
    man.root.updateMatrixWorld(true);
  }
  return { update, mesh, face, eyes, hair, dispose() { man.dispose(); mats.dispose(); } };
}

test('기억의 거리에서 움직이는 목이 턱과 셔츠 깃 안으로 이어진다', () => {
  for (const high of [false, true]) {
    const { update, face, mesh, dispose } = fixture(stage.look.portrait, high);
    const neck = mesh('portrait-neck'), shirt = mesh('portrait-shirt');
    try {
      for (const t of [-1.14, 114.63, 126.3, last + 1.5]) {
        update(t);
        neck.computeBoundingSphere();
        // 목뼈 위 34mm(옷깃 안)부터 두상 중심 아래 45mm(턱 안)까지 양옆에서 잰다.
        // 중심선 앞뒤 20mm에서 현재 표정과 스키닝이 적용된 삼각형을 검사한다.
        for (const z of [-0.02, 0.02]) {
          const base = mesh('neck').localToWorld(new Vector3(0, 0.034, -z));
          const jaw = face.localToWorld(new Vector3(0, -0.045, z));
          for (const side of [-1, 1]) {
            const inward = new Vector3(-side, 0, 0).transformDirection(face.matrixWorld);
            const ray = new Raycaster(undefined, inward, 0, 0.15);
            for (let i = 0; i <= 10; i++) {
              ray.ray.origin.lerpVectors(base, jaw, i / 10).addScaledVector(inward, -0.15);
              const at = `t=${t}, z=${z}, side=${side}, section=${i}`;
              const skin = ray.intersectObject(neck, false)[0];
              expect(skin, at).toBeDefined();
              if (i === 0 || i === 10) {
                // 양 끝에서 피부가 바깥 표면보다 최소 1mm 안에 들어가야 절단면이 보이지 않는다.
                const outer = ray.intersectObject(i === 0 ? shirt : face, false)[0];
                expect(outer, at).toBeDefined();
                expect(skin.distance - outer.distance, at).toBeGreaterThan(0.001);
              }
            }
          }
        }
      }
    } finally {
      dispose();
    }
  }
});

test('기억의 거리만 새 얼굴을 사용하고 코믹 모드를 끄면 기존 모델로 돌아간다', () => {
  expect(Object.keys(STAGING).filter(k => STAGING[k].look.portrait !== undefined)).toEqual([slug]);
  expect(stage.look.portrait).toBe(0);
  const normal = fixture(0, false, false);
  expect(normal.face.geometry.morphAttributes.position).toBeUndefined();
  normal.dispose();
});

test('세 시안의 두상과 시선, 눈 감기, 중간 탐색과 동작 줄이기를 두 품질에서 재현한다', () => {
  for (const high of [false, true]) {
    for (const variant of [0, 1, 2]) {
      const { update, face, eyes, hair, dispose } = fixture(variant, high);
      const state = (t, opts) => {
        update(t, opts);
        return { pose: [...face.morphTargetInfluences], gaze: eyes.material.uniforms.gaze.value.toArray() };
      };
      for (const mesh of [face, hair, eyes]) {
        expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBeTruthy();
      }
      expect(state(-1.14).pose[2]).toBeCloseTo(1);
      const strong = state(114.63);
      expect(strong.pose[0]).toBeGreaterThan(0.1);
      expect(state(last + 1.5).pose[1]).toBeCloseTo(1);
      expect(state(0).gaze).not.toEqual(strong.gaze);
      expect(state(114.63)).toEqual(strong);
      for (const opts of [{ plain: true }, { reducedMotion: true }]) {
        expect(state(114.63, opts)).toEqual({ pose: [0, 0, 0], gaze: [0, -0.85] });
      }
      // 눈이 감기는 지점에서 홍채를 그리는 삼각형은 모두 한 선으로 접힌다.
      update(-0.84);
      const { position, uv } = eyes.geometry.attributes;
      let gap = 0;
      for (let i = 1; i < position.count; i++) {
        if (uv.getX(i) === uv.getX(i - 1)) gap = Math.max(gap, Math.abs(position.getY(i) - position.getY(i - 1)));
      }
      expect(gap).toBeLessThan(1e-7);
      dispose();
    }
  }
});

test('45마디 클로즈업에서 카메라가 물러나는 동안 가로와 세로 모두 얼굴이 프레임 안에 남는다', () => {
  const { update, face, dispose } = fixture(0, true);
  for (const aspect of [390 / 844, 16 / 9]) {
    const camera = new PerspectiveCamera(36, aspect, 0.02, 80);
    for (const t of [125.3, 126.3, 128.5, 130, 133.1]) {
      update(t);
      const { pose, cue } = concertCamera(dir, stage.prop, t, last, aspect, handCenterAt(piece, t), false);
      expect(cue.bar).toBe(45);
      camera.position.copy(pose.p);
      camera.lookAt(pose.t);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      for (const pt of [[0, .135, 0], [0, -.107, -.067], [.08, 0, 0], [-.08, 0, 0], [0, -.021, -.112]]) {
        const { x, y, z } = face.localToWorld(new Vector3(...pt)).project(camera);
        expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), aspect + ' @ ' + t + ' / ' + pt).toBeLessThan(1);
      }
    }
  }
  dispose();
});
