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
const loadPiece = key => readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + key + '.json', import.meta.url))));
const piece = loadPiece(slug);
const stage = STAGING[slug];
const last = Math.max(...piece.notes.map(n => n.t + n.d));
const portraitSlug = portrait => typeof portrait === 'number' ? slug : ({
  corridor: 'after-the-rain-corridor',
  waltz: 'slow-afternoon-waltz',
  lamp: 'la-lampe',
  bells: 'evening-chorale',
  letter: 'sunlight-in-the-fold',
  window: 'window-light',
  valse: 'valse-en-re-mineur',
})[portrait];

function fixture(portrait, high, comic = true) {
  const key = portraitSlug(portrait);
  const stage = STAGING[key];
  const piece = loadPiece(key);
  const dir = compileDirection(piece, stage);
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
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
  return { update, mesh, face, eyes, hair, stage, piece, dir, last, dispose() { man.dispose(); mats.dispose(); } };
}

for (const [portrait, moments] of [
  [0, [114.63, 126.3]],
  ['corridor', [50.5, 53.72]],
  ['waltz', [28, 41.95, 101.0667]],
  ['lamp', [66, 107.6]],
  ['bells', [22, 33]],
  ['letter', [26, 108.6]],
  ['window', [51, 102, 112]],
]) {
  const key = portraitSlug(portrait);
  const name = STAGING[key].title;
  const hasShirt = STAGING[key].look.topKind === 'tuxedo';
  const samples = [-1.14, ...moments, (portrait === 0 ? last : loadPiece(key).length) + 1.5];
  test(name + '에서 움직이는 목이 턱' + (hasShirt ? '과 셔츠 깃' : '') + ' 안으로 이어진다', () => {
    for (const high of [false, true]) {
      const { update, face, mesh, dispose } = fixture(portrait, high);
      const neck = mesh('portrait-neck'), shirt = mesh('portrait-shirt');
      try {
        expect(neck).toBeDefined();
        expect(!!shirt).toBe(hasShirt);
        // 얼굴과 목에 같은 명암을 적용한다. 창빛에 반점이 보였던 왈츠와 새 네 인물에는 부드러운 명암을 쓴다.
        expect(neck.material.defines).toEqual(face.material.defines);
        if (portrait !== 0 && portrait !== 'corridor') expect(face.material.defines.SOFT_PORTRAIT).toBe(1);
        for (const t of samples) {
          update(t, { directed: true, butterfly: portrait === 'waltz' });
          neck.computeBoundingSphere();
          // 목뼈 위 34mm부터 두상 중심 아래 45mm(턱 안)까지 양옆에서 잰다.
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
                if ((i === 0 && hasShirt) || i === 10) {
                  // 턱과 셔츠 깃이 있는 곳에서는 피부가 겉면보다 최소 1mm 안쪽이어야 한다.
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

  test(name + ' 뒤와 양쪽 사선에서 목덜미와 뒤통수의 겉면이 꺾이거나 다시 돌출되지 않는다', () => {
    for (const high of [false, true]) {
      const { update, mesh, face, dispose } = fixture(portrait, high);
      const neck = mesh('portrait-neck');
      try {
        for (const t of samples) {
          update(t, { directed: true, butterfly: portrait === 'waltz' });
          neck.computeBoundingSphere();
          for (const deg of [-75, -60, -45, -30, 0, 30, 45, 60, 75]) {
            const at = `뒤에서 ${deg}°, ${t}s, high=${high}`;
            const a = deg * Math.PI / 180;
            const outward = new Vector3(Math.sin(a), 0, Math.cos(a)).transformDirection(face.matrixWorld);
            const ray = new Raycaster(undefined, outward.clone().negate(), 0, 0.15);
            const hit = obj => (ray.intersectObject(obj, false)[0]?.distance ?? Infinity) * 1000;
            const radius = [];
            let onHead = false, buried = -Infinity;
            for (let y = -90; y <= -28; y++) {
              // 꼭짓점과 일치하지 않게 중심을 0.02mm 비켜, 드러나는 피부의 깊이를 1mm 간격으로 잰다.
              ray.ray.origin.set(0.00002, y / 1000, 0).applyMatrix4(face.matrixWorld).addScaledVector(outward, 0.15);
              const head = hit(face), nape = hit(neck);
              if (Number.isFinite(nape)) buried = nape - head;
              if (nape < head && onHead) throw Error(at + ' 목이 뒤통수를 뚫고 나옴 ' + y);
              onHead = head < nape;
              radius.push(150 - Math.min(head, nape));
            }
            expect(Math.min(...radius), at).toBeGreaterThan(20);
            expect(buried, at + ' 목 끝단 매입 깊이(mm)').toBeGreaterThan(2);
            // 3mm씩 양쪽에서 잰 기울기 변화. 직선으로 이어 붙인 목과 턱의 경계는 최대 45°였다.
            let bend = 0, step = 0;
            for (let i = 1; i < radius.length; i++) {
              step = Math.max(step, Math.abs(radius[i] - radius[i - 1]));
              if (i < 3 || i + 3 >= radius.length) continue;
              const before = Math.atan2(radius[i] - radius[i - 3], 3);
              const after = Math.atan2(radius[i + 3] - radius[i], 3);
              bend = Math.max(bend, Math.abs(after - before) * 180 / Math.PI);
            }
            expect(step, at + ' 최대 깊이 변화(mm)').toBeLessThan(2);
            expect(bend, at + ' 최대 꺾임(°)').toBeLessThan(25);
          }
        }
      } finally {
        dispose();
      }
    }
  });
}

test('기억의 거리의 세 시안을 다른 인물과 구분하고 코믹 모드를 끄면 여덟 곡 모두 기존 모델로 돌아간다', () => {
  expect(Object.keys(STAGING).filter(k => typeof STAGING[k].look.portrait === 'number')).toEqual([slug]);
  expect(STAGING['after-the-rain-corridor'].look.portrait).toBe('corridor');
  expect(stage.look.portrait).toBe(0);
  for (const { look, title } of Object.values(STAGING)) {
    const normal = fixture(look.portrait, false, false);
    try {
      expect(normal.face.geometry.morphAttributes.position, title).toBeUndefined();
      expect(normal.mesh('portrait-neck'), title).toBeUndefined();
      expect(normal.mesh('portrait-shirt'), title).toBeUndefined();
      expect(normal.mesh('comic-outlines'), title).toBeUndefined();
    } finally {
      normal.dispose();
    }
  }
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

for (const [portrait, bar, times] of [
  [0, 45, [125.3, 126.3, 128.5, 130, 133.1]],
  ['corridor', 27, [53.2, 53.72, 54.5, 55.7, 57.23]],
  ['waltz', 29, [40.74, 41.95, 42.25, 43.64, 44.3, 46.54]],
]) {
  test(bar + '마디 클로즈업에서 카메라가 물러나는 동안 가로와 세로 모두 얼굴이 프레임 안에 남는다', () => {
    const { update, face, stage, piece, dir, last, dispose } = fixture(portrait, true);
    for (const aspect of [390 / 844, 16 / 9]) {
      const camera = new PerspectiveCamera(36, aspect, 0.02, 80);
      for (const t of times) {
        update(t, { directed: true, butterfly: portrait === 'waltz' });
        const { pose, cue } = concertCamera(dir, stage.prop, t, last, aspect, handCenterAt(piece, t), false);
        expect(cue.bar).toBe(bar);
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
}
