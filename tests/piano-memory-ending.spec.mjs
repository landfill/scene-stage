import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import { resolveExpression, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const memory = 'la-rue-des-souvenirs';
const lamp = new Vector3(-2.2, 2.136, -1.4);
const auto = { ceremony: true, memoryEnding: true };

function withPianist(slug, high, check) {
  const stage = STAGING[slug];
  const url = new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url);
  const piece = readPiece(JSON.parse(readFileSync(url)));
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const expression = resolveExpression(stage.direction?.expression ?? stage.expression);
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, high, undefined, undefined, expression, stage.comic);
  man.root.position.set(-0.03, 0, 0.44);
  const bone = name => man.root.getObjectByName(name);
  const bones = man.root.children.filter(node => node.isBone);
  const snapshot = () => bones.flatMap(node => node.matrix.elements);
  const draw = (tail, opts = auto) => {
    const t = last + tail;
    man.update(t, 1 / 60, restAt(t, last, expression), visualPedalAt(piece, t, last), opts);
    man.root.updateMatrixWorld(true);
    return new Vector3(0, 0, 1).transformDirection(bone('head').matrixWorld);
  };
  const unchanged = (tail, opts) => {
    draw(tail, opts);
    const baseline = snapshot();
    draw(tail, { ...opts, memoryEnding: true });
    expect(snapshot(), `${slug} 마지막 음 + ${tail}s ${JSON.stringify(opts)}`).toEqual(baseline);
  };
  try {
    check({ last, bone, draw, unchanged });
  } finally {
    man.dispose();
    mats.dispose();
  }
}

test('기억의 거리 마지막 울림에서 왼쪽 위 가로등을 바라보고 탐색해도 같은 자세를 취한다', () => {
  for (const high of [false, true]) {
    withPianist(memory, high, ({ last, bone, draw }) => {
      const pose = () => ['chest', 'neck', 'head'].flatMap(name => bone(name).matrixWorld.elements);
      const sequential = new Map();
      let previous = draw(0), maxStep = 0;
      for (let frame = 1; frame <= 210; frame++) {
        const facing = draw(frame / 60);
        maxStep = Math.max(maxStep, facing.angleTo(previous));
        previous = facing;
        if (frame >= 108 && frame <= 132) {
          const target = lamp.clone().sub(bone('pianist-face').getWorldPosition(new Vector3())).normalize();
          expect(facing.x).toBeLessThan(0);
          expect(facing.y).toBeGreaterThan(0);
          // 시선을 눈으로도 옮길 수 있으므로 머리 정면에는 약 16°의 여유를 둔다.
          expect(facing.dot(target), `가로등 방향, 마지막 음 + ${frame / 60}s`).toBeGreaterThan(0.96);
        }
        if ([60, 108, 120, 132, 177].includes(frame)) sequential.set(frame, pose());
      }
      expect(maxStep, '60Hz에서 한 프레임 사이 고개가 3° 넘게 튀지 않는다').toBeLessThan(Math.PI / 60);
      const gaze = bone('pianist-eyes').material.uniforms.gaze.value;
      draw(2);
      expect(gaze.x).toBeLessThan(0);
      expect(gaze.y).toBeGreaterThan(0);
      draw(2, { ceremony: true });
      expect(gaze.y).toBeLessThan(0);
      for (const frame of [132, 60, 120, 177, 108]) {
        draw(6 - last);
        draw(frame / 60);
        expect(pose()).toEqual(sequential.get(frame));
      }
    });
  }
});

test('기억의 거리의 입장과 연주, 마지막 음 종료 시점, 객석 인사를 그대로 유지한다', () => {
  withPianist(memory, false, ({ last, draw, unchanged }) => {
    for (const tail of [-3.1 - last, -last, 114.63 - last, -0.1, 0, 3.5, 3.9, 4.66, 5.5]) {
      unchanged(tail, { ceremony: true });
    }
    const bow = draw(4.66);
    expect(bow.x).toBeGreaterThan(0.6);
    expect(bow.y).toBeLessThan(-0.45);
  });
});

test('일반 연주와 동작 줄이기, 따라 치기 및 다른 곡에서는 가로등 동작을 생략한다', () => {
  withPianist(memory, false, ({ unchanged }) => {
    for (const opts of [{}, { ceremony: true, reducedMotion: true }, { ceremony: true, plain: true }]) {
      for (const tail of [1, 2, 3]) unchanged(tail, opts);
    }
  });
  for (const slug of Object.keys(STAGING).filter(key => key !== memory)) {
    withPianist(slug, false, ({ unchanged }) => unchanged(2, { ceremony: true }));
  }
});
