import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { compileDirection, handCenterAt, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { BL, BW, DESK_TILT, WW, WL, autoKeyPressure, deskTop, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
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

function aim(camera, pose) {
  camera.position.copy(pose.p);
  camera.lookAt(pose.t);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

test('왈츠는 첫 타건, 나비, 단조 전환, 최고음과 rit.를 악보에 맞춰 따라가며 탐색해도 같은 구도를 쓴다', () => {
  const peak = piece.notes.find(n => n.midi === 84);
  expect(piece.barAt(peak.t) + 1).toBe(68);
  for (const aspect of [16 / 9, 390 / 844]) {
    const shot = m => concertCamera(dir, stage.prop, m, last, aspect, handCenterAt(piece, m), false);
    const at = bar => shot(piece.bars[bar - 1]);
    const distance = ({ pose }) => pose.p.distanceTo(pose.t);
    expect(shot(-.01).cue.shot).toBe('hero');
    expect(at(1).cue).toMatchObject({ shot: 'hands', role: 'intro' });
    expect(at(13).cue.shot).toBe('hands');
    expect(at(29).cue).toMatchObject({ shot: 'profile', endBar: 36 });
    expect(at(37).cue.shot).toBe('low');
    expect(at(57).cue.shot).toBe('hero');
    const high = shot(peak.t);
    expect(high.cue).toMatchObject({ shot: 'hands', role: 'climax' });
    expect(distance(at(61))).toBeGreaterThan(distance(at(65)));
    expect(distance(at(65))).toBeGreaterThan(distance(high));
    // 절정과 감속으로 넘어갈 때 카메라가 끊기지 않아야 한다.
    for (const bar of [65, 81]) {
      const before = shot(piece.bars[bar - 1] - 1e-5).pose;
      const after = at(bar).pose;
      expect(before.p.distanceTo(after.p)).toBeLessThan(1e-4);
      expect(before.t.distanceTo(after.t)).toBeLessThan(1e-4);
      expect(before.fov).toBeCloseTo(after.fov, 4);
    }
    expect(at(69).cue).toMatchObject({ shot: 'profile', role: 'climax' });
    expect(at(73).cue).toMatchObject({ shot: 'hero', role: 'coda' });
    expect(at(81).cue).toMatchObject({ shot: 'hero', role: 'ritardando' });
    expect(distance(at(86))).toBeGreaterThan(distance(at(81)));
    expect(shot(peak.t)).toEqual(high);
  }
});

test('61~68마디 저음 옥타브와 C6까지 타건·해제 때 건반 끝이 잘리지 않는다', () => {
  const notes = piece.notes.filter(n => n.t >= piece.bars[60] && n.t < piece.bars[68]);
  const point = new Vector3();
  for (const aspect of [16 / 9, 390 / 844, 9 / 21]) {
    const camera = new PerspectiveCamera(40, aspect, .05, 80);
    for (const reduced of [false, true]) {
      let edge = 0;
      for (const n of notes) {
        for (const m of [n.t, n.up - .0001]) {
          const { pose, cue } = concertCamera(dir, stage.prop, m, last, aspect, handCenterAt(piece, m), reduced);
          expect(cue.shot).toBe('hands');
          aim(camera, pose);
          const black = isBlack(n.midi);
          const half = (black ? BW : WW) / 2;
          for (const z of [-WL, black ? BL - WL : 0]) {
            const y = keySurface(n.midi, z, autoKeyPressure(n, m));
            for (const x of [-half, half]) {
              point.set(keyX(n.midi) + x, y, z).project(camera);
              edge = Math.max(edge, Math.abs(point.x), Math.abs(point.y), Math.abs(point.z));
            }
          }
        }
      }
      expect(edge, `aspect=${aspect}, reduced=${reduced}`).toBeLessThan(1);
    }
  }
});

test('73마디 코다로 전환할 때 긴 세로 화면에서도 뒤통수가 잘리지 않는다', () => {
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, false, undefined, undefined, dir.expression, stage.comic);
  man.root.position.set(-.03, 0, .44);
  const hair = man.root.getObjectByName('hair');
  const point = new Vector3();
  const camera = new PerspectiveCamera(40, 9 / 21, .05, 80);
  try {
    let edge = 0;
    for (let m = piece.bars[72]; m < piece.bars[73]; m += 1/30) {
      man.update(m, 1/30, 0, visualPedalAt(piece, m, last), { directed: true, butterfly: true });
      man.root.updateMatrixWorld(true);
      const { pose } = concertCamera(dir, stage.prop, m, last, camera.aspect, handCenterAt(piece, m), false);
      aim(camera, pose);
      for (let i = 0; i < hair.geometry.attributes.position.count; i++) {
        hair.getVertexPosition(i, point).applyMatrix4(hair.matrixWorld).project(camera);
        edge = Math.max(edge, Math.abs(point.x), Math.abs(point.y));
      }
    }
    expect(edge).toBeLessThan(1);
  } finally {
    man.dispose();
    mats.dispose();
  }
});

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
      aim(camera, pose);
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
