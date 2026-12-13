import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { compileDirection, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { DESK_TILT, deskTop } from '../src/works/piano-recital/piano.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { concertCamera, stageBeat } from '../src/works/piano-recital/stage-score.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { buildWaltzFlight } from '../src/works/piano-recital/waltz-flight.ts';

const stage = STAGING['slow-afternoon-waltz'];
const piece = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/slow-afternoon-waltz.json', import.meta.url))));
const dir = compileDirection(piece, stage);
const last = Math.max(...piece.notes.map(n => n.t + n.d));
const beat = t => ({ ...stageBeat(piece, t, last, true), butterfly: true });

test('나비는 보면대 위에 한 마디 동안 착지하고, 탐색과 카메라 전환 뒤에 같은 자세를 되찾는다', () => {
  const scene = new Scene();
  const { root, update, dispose } = buildWaltzFlight();
  scene.add(root);
  const draw = t => {
    update(beat(t));
    root.updateMatrixWorld(true);
    return root.children.flatMap(o => o.matrixWorld.toArray());
  };
  const pose = draw(41.9);
  for (const t of [47.31, 47.9, 48.65]) {
    draw(t);
    expect(root.position.distanceTo(deskTop(.31))).toBeLessThan(1e-6);
    expect(root.rotation.x).toBeCloseTo(DESK_TILT);
    const [, left, right] = root.children;
    expect(right.rotation.z).toBeGreaterThan(0);
    expect(left.rotation.z).toBe(-right.rotation.z);
  }
  for (const b of [beat(35), beat(53), { ...beat(42), butterfly: false }, { ...beat(42), motion: false }]) {
    update(b);
    expect(root.visible).toBe(false);
  }
  expect(draw(41.9)).toEqual(pose);
  expect(root.visible).toBe(true);
  dispose();
  expect(scene.children).toHaveLength(0);
});

test('눈이 먼저 나비를 향하고 건반으로 돌아온다. 두 손은 원래 연주를 유지한다', () => {
  const flight = buildWaltzFlight();
  for (const high of [false, true]) {
    const mats = new Materials();
    const man = new Pianist(stage.look, mats, piece, high, undefined, undefined, dir.expression, stage.comic);
    man.root.position.set(-.03, 0, .44);
    const get = name => man.root.getObjectByName(name);
    const draw = (t, opts) => {
      man.update(t, 1/60, restAt(t, last, dir.expression), visualPedalAt(piece, t, last), opts);
      man.root.updateMatrixWorld(true);
      return {
        gaze: get('pianist-eyes').material.uniforms.gaze.value.clone(),
        facing: new Vector3(0, 0, 1).transformDirection(get('head').matrixWorld),
        hands: ['handL', 'handR'].flatMap(name => get(name).matrixWorld.toArray()),
      };
    };
    try {
      const auto = { butterfly: true };
      const early = draw(41.35, auto);
      const at = draw(42, auto);
      expect(early.gaze.y).toBeGreaterThan(0);
      expect(early.facing.y).toBeLessThan(at.facing.y);
      flight.update(beat(42));
      const target = flight.root.position.clone().sub(get('pianist-face').getWorldPosition(new Vector3())).normalize();
      expect(at.facing.dot(target)).toBeGreaterThan(.96);
      expect(draw(44, auto).gaze.y).toBeLessThan(0);
      expect(draw(42, {}).hands).toEqual(at.hands);
      for (const opts of [{ reducedMotion: true }, { plain: true }, {}]) {
        const baseline = draw(42, opts);
        if (opts.plain || opts.reducedMotion) expect(draw(42, { ...opts, ...auto })).toEqual(baseline);
        expect(baseline.facing.y).toBeLessThan(at.facing.y);
      }
      expect(draw(42, auto)).toEqual(at);
    } finally {
      man.dispose();
      mats.dispose();
    }
  }
  flight.dispose();
});

test('29마디부터 착지할 때까지 세로와 가로 화면 가장자리에서 날개가 잘리지 않는다', () => {
  const { root, update, dispose } = buildWaltzFlight();
  const point = new Vector3();
  for (const aspect of [390/844, 16/9, 1]) {
    const camera = new PerspectiveCamera(40, aspect, .02, 80);
    let edge = 0, worst = '';
    for (let i = 0; i <= 242; i++) {
      const t = piece.bars[28] + i/30;
      update(beat(t));
      root.updateMatrixWorld(true);
      const { pose } = concertCamera(dir, stage.prop, t, last, aspect, 0, false);
      camera.position.copy(pose.p);
      camera.lookAt(pose.t);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      for (const wing of root.children.slice(1)) {
        const pos = wing.geometry.attributes.position;
        for (let n = 0; n < pos.count; n++) {
          point.fromBufferAttribute(pos,n).applyMatrix4(wing.matrixWorld).project(camera);
          const distance = Math.max(Math.abs(point.x), Math.abs(point.y));
          if (distance > edge) {
            edge = distance;
            worst = aspect + ' @ ' + t + ' / ' + point.toArray();
          }
        }
      }
    }
    expect(edge, worst).toBeLessThan(1);
  }
  dispose();
});
