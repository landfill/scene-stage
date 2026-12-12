import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { resolveExpression, restAt } from '../src/works/piano-recital/direction.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

for (const slug of Object.keys(STAGING)) {
  test(slug + ' steps, settles, keeps the score intact and bows from the bench', () => {
    const stage = STAGING[slug];
    const score = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
    const last = Math.max(...score.notes.map(n => n.t + n.d));
    const expression = resolveExpression(stage.direction?.expression ?? stage.expression);
    const mats = new Materials();
    const pianist = new Pianist(stage.look, mats, score, slug === 'slow-afternoon-waltz', undefined, undefined, expression, stage.comic);
    pianist.root.position.set(-0.03, 0, 0.44);
    const bone = name => pianist.root.getObjectByName(name);
    const draw = (time, opts = { ceremony: true }) => {
      pianist.update(time, 1 / 60, restAt(time, last, expression), 0, opts);
      pianist.root.updateMatrixWorld(true);
    };
    const snapshot = () => pianist.root.children.filter(o => o.isBone).flatMap(o => o.matrix.elements);
    draw(-3.2);
    expect(bone('pelvis').position.x).toBeGreaterThan(0.4);
    expect(bone('pelvis').position.y).toBeGreaterThan(0.85);
    draw(-2.97);
    expect(bone('footL').position.y).toBeGreaterThan(bone('footR').position.y + 0.03);
    draw(-2.51);
    expect(bone('footR').position.y).toBeGreaterThan(bone('footL').position.y + 0.03);
    let prev = [], step = 0, clearance = 1, stretch = 0;
    const ids = ['pelvis','handL','handR','head','shinL','shinR','footL','footR','foreL','foreR'];
    let pianoDepth = 0, benchDepth = 0, lowestSkin = Infinity;
    const bareSkin = mats.get(stage.look.skin, 'skin');
    const v = new Vector3();
    const skins = pianist.root.children.filter(o => o.isSkinnedMesh);
    for (let i = 0; i <= 96; i++) {
      draw(-3.2 + i / 60);
      const positions = ids.map(n => bone(n).position.clone());
      positions.forEach((p, j) => {
        if (prev[j]) step = Math.max(step, p.distanceTo(prev[j]));
        if (p.y > 0.6 && p.y < 0.8) clearance = Math.min(clearance, p.z + 0.44);
      });
      for (const side of ['L','R']) {
        stretch = Math.max(stretch, bone('fore' + side).position.distanceTo(bone('upper' + side).position));
      }
      // Check skinned vertices, including the dress, against the piano and the front of the bench.
      for (const mesh of skins) {
        mesh.skeleton.update();
        for (let k = 0; k < mesh.geometry.attributes.position.count; k++) {
          mesh.getVertexPosition(k, v);
          v.applyMatrix4(mesh.matrixWorld);
          if (mesh.material === bareSkin) lowestSkin = Math.min(lowestSkin, v.y);
          pianoDepth = Math.max(pianoDepth, Math.min(v.y - 0.64, 0.74 - v.y, 0.03 - v.z));
          if (i < 60) {
            // Once the pianist sits, the coat and skirt are intentionally resting on the cushion.
            benchDepth = Math.max(benchDepth, Math.min(
              v.y - 0.33, 0.48 - v.y, 0.31 - Math.abs(v.x + 0.03), 0.19 - Math.abs(v.z - 0.48),
            ));
          }
        }
      }
      prev = positions;
    }
    // The ankle-length dresses cover the legs throughout both steps and sitting down.
    if (stage.look.skirt) {
      expect(lowestSkin).toBeGreaterThan(0.55);
      expect(Number.isFinite(lowestSkin)).toBe(true);
    }
    expect(pianoDepth).toBe(0);
    expect(benchDepth).toBe(0);
    expect(step).toBeLessThan(0.04);
    expect(clearance).toBeGreaterThan(0.03);
    expect(stretch).toBeLessThan(0.30);
    expect(bone('pelvis').position.toArray()).toEqual([0, 0.555, 0]);
    for (const opts of [{ceremony: true, plain: true}, {ceremony: true, reducedMotion: true}, {}]) {
      draw(-3.1, opts);
      expect(bone('pelvis').position.toArray()).toEqual([0, 0.555, 0]);
    }
    for (const time of [-1.6, 0, 6, last]) {
      draw(time, {});
      const expected = snapshot();
      draw(time);
      expect(snapshot()).toEqual(expected);
    }
    const bowed = last + 1 + (expression.releaseScale - 1) * 0.35 + 1.8 * expression.releaseScale + 1;
    draw(bowed);
    const hands = bone('handR').position.clone();
    const facing = () => new Vector3(0, 0, 1).applyQuaternion(bone('head').quaternion);
    expect(facing().x).toBeGreaterThan(0.6);
    expect(facing().y).toBeLessThan(-0.45);
    draw(score.length + 5.5);
    expect(facing().y).toBeGreaterThan(-0.15);
    expect(bone('handR').position.distanceTo(hands)).toBeLessThan(1e-6);
    draw(-2.23);
    const entrance = snapshot();
    draw(0);
    draw(-2.23);
    expect(snapshot()).toEqual(entrance);
    pianist.dispose();
    mats.dispose();
  });
}
