import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import { createComicUniforms } from '../src/works/piano-recital/comic-shader.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { resolveExpression, restAt } from '../src/works/piano-recital/direction.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

for (const fallback of [false, true]) {
  test('christmas-for-three 앉은 채 시작하고 여운에 오른손으로 인사한다' + (fallback ? ' (?comic=0)' : ''), () => {
    const stage = STAGING['christmas-for-three'];
    const score = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/christmas-for-three.json', import.meta.url))));
    const last = Math.max(...score.notes.map(n => n.t + n.d));
    const exp = resolveExpression(stage.direction.expression);
    const mats = new Materials();
    const man = new Pianist(stage.look, mats, score, false, undefined, undefined, exp, fallback ? undefined : stage.comic);
    man.root.position.set(-.03, 0, .44);
    const bone = name => man.root.getObjectByName(name);
    const draw = (time, opts = {}) => {
      man.update(time, 1 / 60, restAt(time, last, exp), 0, { ceremony: true, directed: true, ...opts });
      man.root.updateMatrixWorld(true);
    };
    try {
      draw(-3.2);
      const seated = () => ['pelvis', 'head', 'handL', 'handR', 'footL', 'footR'].flatMap(name => bone(name).matrix.elements);
      const initial = seated();
      expect(bone('pelvis').position.toArray()).toEqual([0, .555, 0]);
      const lap = bone('handR').position.clone();
      expect(lap.y).toBeLessThan(.7);
      draw(-1.62);
      expect(bone('pelvis').position.toArray()).toEqual([0, .555, 0]);
      draw(0);
      expect(bone('handR').position.y).toBeGreaterThan(.73);
      const weightRange = start => {
        const xs = Array.from({ length: 80 }, (_, i) => {
          draw(start + i / 10);
          return bone('pelvis').position.x;
        });
        return Math.max(...xs) - Math.min(...xs);
      };
      const soft = weightRange(2), peak = weightRange(score.bars[40]);
      expect(soft).toBeGreaterThan(.003);
      expect(peak).toBeGreaterThan(soft * 1.5);
      const swing = [];
      let prev, max = 0;
      for (let frame = 0; frame <= 330; frame++) {
        draw(last + frame / 60);
        const joints = ['handR', 'foreR', 'f22R', 'head'].map(name => bone(name).position.clone());
        if (prev) joints.forEach((p, i) => max = Math.max(max, p.distanceTo(prev[i])));
        prev = joints;
        if (frame >= 207 && frame <= 267) {
          swing.push(joints[2].z);
          expect(joints[0].y).toBeGreaterThan(1);
          expect(bone('handL').position.y).toBeLessThan(.7);
        }
      }
      expect(max).toBeLessThan(.035);
      expect(Math.max(...swing) - Math.min(...swing)).toBeGreaterThan(.09);
      expect(bone('handR').position.distanceTo(lap)).toBeLessThan(.001);
      draw(last + 3.6);
      const facing = new Vector3(0, 0, 1).applyQuaternion(bone('head').quaternion);
      expect(facing.x).toBeGreaterThan(.9);
      if (!fallback) expect(bone('pianist-face').morphTargetInfluences[1]).toBeGreaterThan(.75);
      for (const opts of [{ plain: true }, { reducedMotion: true }]) {
        draw(last + 3.6, opts);
        expect(bone('handR').position.distanceTo(lap)).toBeLessThan(.001);
      }
      draw(-3.2);
      expect(seated()).toEqual(initial);
    } finally {
      man.dispose();
      mats.dispose();
    }
  });
}

const casts = Object.keys(STAGING).filter(slug => slug !== 'christmas-for-three')
  .flatMap(slug => [{ slug, fallback: false }, { slug, fallback: true }]);
for (const { slug, fallback } of casts) {
  test(slug + (fallback ? ' (?comic=0)' : '') + ' steps, settles, keeps the score intact and bows from the bench', () => {
    const stage = STAGING[slug];
    const score = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
    const last = Math.max(...score.notes.map(n => n.t + n.d));
    const expression = resolveExpression(stage.direction?.expression ?? stage.expression);
    const mats = new Materials();
    const comic = !fallback && stage.comic?.enabled
      ? { config: stage.comic, uniforms: createComicUniforms(stage.comic, stage.mood.rim) }
      : undefined;
    const pianist = new Pianist(stage.look, mats, score, slug === 'slow-afternoon-waltz', undefined, undefined, expression, comic);
    pianist.root.position.set(-0.03, 0, 0.44);
    const bone = name => pianist.root.getObjectByName(name);
    expect(!!bone('portrait-neck')).toBe(!fallback);
    const draw = (time, opts = { ceremony: true }) => {
      pianist.update(time, 1 / 60, restAt(time, last, expression), 0, opts);
      pianist.root.updateMatrixWorld(true);
    };
    const snapshot = () => pianist.root.children.filter(o => o.isBone).flatMap(o => o.matrix.elements);
    const skins = pianist.root.children.filter(o => o.isSkinnedMesh);
    const skirt = skins.find(o => o.morphTargetInfluences?.length);
    draw(-3.2);
    if (stage.look.skirt) expect(skirt?.morphTargetInfluences[0]).toBe(1);
    expect(bone('pelvis').position.x).toBeGreaterThan(0.4);
    expect(bone('pelvis').position.y).toBeGreaterThan(0.85);
    draw(-2.97);
    expect(bone('footL').position.y).toBeGreaterThan(bone('footR').position.y + 0.03);
    draw(-2.51);
    expect(bone('footR').position.y).toBeGreaterThan(bone('footL').position.y + 0.03);
    let prev = [], step = 0, clearance = 1, stretch = 0;
    const ids = ['pelvis','handL','handR','head','shinL','shinR','footL','footR','foreL','foreR'];
    let pianoDepth = 0, benchDepth = 0, lowestSkin = Infinity;
    const bareSkin = comic
      ? mats.getComic(stage.look.skin, 'skin', 'skin', comic.uniforms)
      : mats.get(stage.look.skin, 'skin');
    const v = new Vector3();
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
      expect(skirt.morphTargetInfluences[0]).toBe(0);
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
