import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshot } from './pose.mjs';

test('24마디의 흰 건반 세 개와 검은 건반 한 개를 같은 연주 시각에서 읽는다', async () => {
  const frame = await snapshot(68.1);
  assert.equal(frame.slug, 'la-rue-des-souvenirs');
  assert.equal(frame.playerTime, 71.3);
  assert.equal(frame.bar, 24);
  assert.equal(frame.notes, 794);
  assert.equal(frame.lifts, 53);
  assert.equal(frame.duration, 161.055);
  assert.equal(frame.pedal, 1);
  assert.equal(frame.face.blink, 0);
  assert.equal(frame.face.focus, 1);
  assert.ok(frame.face.look > 0 && frame.face.look < 0.2);
  assert.ok(frame.face.breath > 0 && frame.face.breath < 1);
  assert.deepEqual(frame.keys.map(k => k.midi), Array.from({ length: 88 }, (_, i) => i + 21));
  assert.deepEqual(frame.keys.filter(k => k.depth > 0).map(k => k.midi), [59, 62, 71, 80]);
  assert.deepEqual(frame.held.map(n => [n.midi, n.hand, n.finger + 1]).sort(), [
    [59, 0, 4], [62, 0, 3], [71, 1, 1], [80, 1, 5],
  ]);
  const { vertices, indices, uv, thumbs, fingertip } = frame.hands;
  assert.equal(fingertip.length, vertices.length);
  assert.deepEqual([...new Set(fingertip)].sort((a, b) => a - b), [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(uv.length, 2 * vertices.length);
  assert.equal(thumbs.R.length, vertices.length);
  assert.equal(thumbs.L.length, vertices.length);
  assert.ok(indices.length > 0 && indices.every(i => i >= 0 && i < vertices.length));
  // 손끝과 발은 재생기와 같은 미터 단위, 촬영 좌표계의 Z가 높이다.
  for (const n of frame.held) {
    const key = frame.keys[n.midi - 21];
    assert.equal(key.depth, 1);
    const gaps = vertices
      .filter(([x, y]) => y >= (key.black ? frame.keyboard.blackFront : 0) && y < frame.keyboard.length &&
        Math.abs(x - key.x) < (key.black ? frame.keyboard.blackTop : frame.keyboard.white) / 2)
      .map(([, y, z]) => z - key.front - (key.back - key.front) * y / frame.keyboard.length);
    assert.ok(Math.abs(Math.min(...gaps)) < 0.0002);
  }
});

test('같은 마디의 페달을 갈면 오른발과 댐퍼가 함께 올라간다', async () => {
  const held = await snapshot(68.1);
  const open = await snapshot(68.666);
  assert.equal(open.pedal, 0);
  assert.ok(open.damper[2] > held.damper[2]);
  assert.ok(open.bones.footR.basis[1][2] > held.bones.footR.basis[1][2]);
});

test('촬영용 양손의 모든 면을 검사해 소리 나는 네 건반 외에는 건드리지 않는다', async () => {
  const { compareSurfaces } = await import('./contact.mjs');
  const { geometry } = await import('./layout.mjs');
  const frame = await snapshot(68.1);
  const original = JSON.stringify([frame.hands, frame.bones, frame.held]);
  const { scene } = geometry(frame);
  // Each layer stays within a quarter millimetre of the heel contour.
  // A spline crossing the front corners used to leave strands in midair.
  const { Vector3 } = await import('three');
  for (const side of ['L', 'R']) {
    const width = scene.getObjectByName('heel' + side).geometry.attributes.position.count;
    const ring = scene.getObjectByName('heel wall ' + side).geometry.attributes.position;
    assert.ok(ring.count > 2 * width && ring.count % width === 0);
    const point = i => new Vector3().fromBufferAttribute(ring, i);
    const axis = point(ring.count - width).sub(point(0)).normalize();
    for (let i = width; i < ring.count; i++) {
      assert.ok(point(i).sub(point(i % width)).cross(axis).length() < .00025);
    }
  }
  const hand = scene.getObjectByName('playing hands');
  const measure = compareSurfaces(hand);
  const gaps = new Map(frame.keys.map(k => [k.midi, measure(scene.getObjectByName('key' + k.midi))]));
  for (const note of frame.held) {
    const distance = gaps.get(note.midi);
    const pad = compareSurfaces(hand, note.hand * 5 + note.finger);
    assert.equal(pad(scene.getObjectByName('key' + note.midi)), distance);
    assert.ok(Math.abs(distance) <= .00003, 'MIDI ' + note.midi + ' gap ' + distance);
  }
  const held = new Set(frame.held.map(n => n.midi));
  for (const [midi, distance] of gaps) {
    if (!held.has(midi)) assert.ok(distance > .0002, 'Unplayed MIDI ' + midi + ' gap ' + distance);
  }
  assert.ok(gaps.get(72) > .0008);
  const { contacts } = await import('./frames.mjs');
  const wrong = frame.held.map(note => note.midi === 71 ? { ...note, finger: 2 } : note);
  assert.throws(() => contacts({ ...frame, held: wrong }, scene), /Wrong finger on MIDI 71/);
  assert.equal(JSON.stringify([frame.hands, frame.bones, frame.held]), original);
});

test('검은건반 앞 경사와 둥근 페달 주물의 실측 너비와 높이를 확인한다', async () => {
  const { blackTop, brassPaddle } = await import('./layout.mjs');
  const { keyboard } = await snapshot(68.1);
  const sharp = blackTop(keyboard), pedal = brassPaddle();
  const p = sharp.attributes.position, n = sharp.attributes.normal;
  let maxTop = 0, minFront = 1, maxBottom = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > -.000001) {
      maxTop = Math.max(maxTop, p.getX(i));
      minFront = Math.min(minFront, p.getY(i));
      assert.ok(n.getZ(i) > .9999);
    }
    if (p.getZ(i) < -.01799) maxBottom = Math.max(maxBottom, p.getX(i));
  }
  const taper = keyboard.blackTop / keyboard.black;
  const radius = .00168;
  assert.ok(Math.abs(maxTop - (keyboard.black / 2 - radius) * taper) < 1e-7);
  assert.ok(Math.abs(minFront - radius - keyboard.blackFront) < .0001);
  assert.ok(Math.abs(maxBottom + radius - keyboard.black / 2) < .0001);
  pedal.computeBoundingBox();
  assert.ok(Math.abs(pedal.boundingBox.max.x - .0195) < .0002);
  assert.ok(Math.abs(pedal.boundingBox.min.y + .04) < .0001);
  assert.ok(Math.abs(pedal.boundingBox.max.z - .006) < .00001);
});

test('페달을 놓고 다시 밟는 중에도 구두는 오른쪽 페달과 바닥에만 닿는다', async () => {
  const { checkPedal } = await import('./layout.mjs');
  const depths = [];
  for (const t of [68.1, 68.58, 68.666, 68.81]) {
    const frame = await snapshot(t);
    const { heels, soles, levers } = checkPedal(frame);
    assert.ok(Math.abs(soles.L) < .000001 && soles.R > .001);
    assert.ok(levers.L.every(gap => gap > .001));
    assert.ok(Math.abs(heels.L) < .000001 && Math.abs(heels.R) < .000001);
    assert.ok(levers.R[0] > .001 && levers.R[1] > .001);
    assert.ok(Math.abs(levers.R[2]) < .000005);
    depths.push(frame.pedal);
  }
  assert.equal(depths[0], 1);
  assert.equal(depths[2], 0);
  assert.ok(depths[1] > 0 && depths[1] < 1 && depths[3] > 0 && depths[3] < 1);
});

test('삼각형 꼭짓점이 겹치지 않아도 모서리에서 손과 건반이 교차하는지 찾는다', async () => {
  const { BufferGeometry, Mesh, Vector3 } = await import('three');
  const { compareSurfaces } = await import('./contact.mjs');
  const triangle = (...v) => new Mesh(new BufferGeometry().setFromPoints(v.map(p => new Vector3(...p))));
  const top = triangle([-2, 0, 1], [2, 0, 1], [0, 3, 1]);
  const bottom = triangle([-2, 2, 0], [2, 2, 0], [0, -1, 0]);
  const gap = compareSurfaces(top);
  assert.equal(gap(bottom), 1);
  bottom.position.z = 1;
  bottom.updateMatrixWorld();
  assert.equal(gap(bottom), 0);
  bottom.position.z += .125;
  bottom.updateMatrixWorld();
  assert.equal(gap(bottom), -.125);
  bottom.position.x = 6;
  bottom.updateMatrixWorld();
  assert.equal(gap(bottom), Infinity);
});

test('댐퍼는 현 묶음과 나란하고 건반이나 오른쪽 페달을 누르면 들린다', async () => {
  const { Vector3 } = await import('three');
  const { stringBed } = await import('./layout.mjs');
  const { keys } = await snapshot(68.1);
  for (const pedal of [0, .5, 1]) {
    const bed = stringBed({ pedal, keys });
    const wires = bed.children.filter(s => s.name.startsWith('wire'));
    assert.equal(wires.length, 10 + 25 * 2 + 53 * 3);
    assert.equal(bed.children.filter(s => s.name.startsWith('damper')).length, 66);
    for (const key of keys) {
      const damper = bed.getObjectByName('damper' + key.midi);
      const set = wires.filter(s => s.name.startsWith('wire' + key.midi + '-'));
      assert.ok(set.length >= 1 && set.length <= 3);
      if (key.midi >= 87) {
        assert.equal(damper, undefined);
        continue;
      }
      // Use the real string meshes to locate the line through their centre.
      const center = new Vector3(), axis = new Vector3();
      for (const wire of set) {
        const tangent = new Vector3(0, 1, 0).applyQuaternion(wire.quaternion);
        center.addScaledVector(wire.position, 1 / set.length);
        axis.addScaledVector(tangent, wire.geometry.parameters.height);
      }
      axis.normalize();
      const along = new Vector3(0, 1, 0).applyQuaternion(damper.quaternion);
      assert.ok(along.distanceTo(axis) < 1e-8);
      assert.ok(center.sub(damper.position).cross(axis).length() < 1e-8);
      const expected = Math.max(pedal, key.depth) * .0085;
      for (const felt of damper.children.slice(0, 2)) {
        felt.geometry.computeBoundingBox();
        const height = felt.position.z + felt.geometry.boundingBox.min.z;
        assert.ok(Math.abs(height - set[0].geometry.parameters.radiusTop - expected) < 1e-7);
      }
    }
  }
});
