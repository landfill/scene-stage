import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import recital from '../src/works/piano-recital/data/evening-chorale.json' with { type: 'json' };
import baked from '../src/works/piano-recital/data/hands/mesh.json' with { type: 'json' };

test('both bound hands retain all WebXR 1.0.20 vertex positions at unit scale', () => {
  // 두 원본 GLB의 POSITION 접근자를 Float32 순서 그대로 해시한 값.
  const hashes = {
    L: '060a186ff0d89c43d85c33bd0cd225f1e50dbeaac3e143f0d8936c76a8350f6e',
    R: '3cf40267d34bf4a0f42411e15cf196195b4e395215e464a024c2eafc71c50b7e',
  };
  const man = new Pianist(STAGING['evening-chorale'].look, new Materials(), readPiece(recital), false);
  const hand = man.root.children.find(c => c.isSkinnedMesh && c.geometry.attributes.uv1);
  const bytes = Buffer.from(baked.position, 'base64');
  const positions = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  assert.equal(hand.geometry.attributes.position.count, 2720);
  for (const [side, { firstVertex, count, origin }] of Object.entries(baked.hands)) {
    const wrist = hand.skeleton.getBoneByName('hand' + side);
    const offset = new Vector3().fromArray(origin);
    const sign = side === 'R' ? 1 : -1;
    const original = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) {
      const index = firstVertex + i;
      const p = new Vector3().fromArray(positions, 3 * index);
      original.set([sign * p.z, -p.y, sign * p.x], 3 * i);
      p.sub(offset).applyMatrix4(wrist.matrixWorld);
      const actual = new Vector3().fromBufferAttribute(hand.geometry.attributes.position, index);
      // The motion ink shader identifies each hand before skinning, even when a wrist crosses the keyboard centre.
      assert.ok(sign * actual.x > 0, side + ' bind vertex ' + index);
      assert.deepEqual(actual.toArray(), p.toArray().map(Math.fround));
      assert.ok(hand.applyBoneTransform(index, actual).distanceTo(p) < 1e-7);
    }
    assert.equal(createHash('sha256').update(new Uint8Array(original.buffer)).digest('hex'), hashes[side]);
  }
  man.dispose();
});

test('the dress forearms meet the WebXR wrist perimeter throughout a moving phrase', () => {
  checkDressWrist('slow-afternoon-waltz');
});

for (const slug of ['slow-afternoon-waltz', 'la-lampe', 'window-light']) {
  test(slug + ' comic forearms meet the WebXR wrist perimeter throughout a moving phrase', () => {
    const comic = STAGING[slug].comic;
    assert.ok(comic?.enabled);
    checkDressWrist(slug, comic);
  });
}

function checkDressWrist(slug, comic) {
  const stage = STAGING[slug];
  const piece = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, false, undefined, undefined, stage.direction?.expression ?? stage.expression, comic);
  assert.equal(!!man.root.getObjectByName('comic-outlines'), !!comic);
  const meshes = man.root.children.filter(c => c.isSkinnedMesh);
  const hands = meshes.find(c => c.geometry.attributes.uv1);
  const joins = [];
  for (const { firstVertex, count } of Object.values(baked.hands)) {
    for (let i = firstVertex + count - 20; i < firstVertex + count; i++) {
      const bind = new Vector3().fromBufferAttribute(hands.geometry.attributes.position, i);
      const v = new Vector3();
      let match;
      for (const mesh of meshes) {
        if (mesh === hands) continue;
        const positions = mesh.geometry.attributes.position;
        for (let j = 0; j < positions.count; j++) {
          if (v.fromBufferAttribute(positions, j).distanceToSquared(bind) < 1e-14) {
            match = { mesh, j, i };
            break;
          }
        }
        if (match) break;
      }
      assert.ok(match, 'forearm must share every vertex on the wrist seam');
      joins.push(match);
    }
  }
  for (const t of [0, 15.06, 101.0667]) {
    man.update(t, 1 / 60, 0, 1);
    man.root.updateMatrixWorld(true);
    for (const { mesh, j, i } of joins)
      assert.ok(mesh.getVertexPosition(j, new Vector3()).distanceTo(hands.getVertexPosition(i, new Vector3())) < 1e-6);
  }
  man.dispose();
  mats.dispose();
}
