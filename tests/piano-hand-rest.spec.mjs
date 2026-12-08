import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { MathUtils, Vector3 } from 'three';
import { Pianist, HIP_Y } from '../src/works/piano-recital/pianist.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { KEY_TOP } from '../src/works/piano-recital/piano.ts';

const ss = MathUtils.smoothstep;
const AT = new Vector3(-0.03, 0, 0.44);
const HAND = /^(hand|t\d|f\d\d)[LR]$/;

/** 건반(윗면 KEY_TOP)·앞 키 슬립(앞끝 z 0.022)·건반 받침(앞끝 z 0.03, 바닥 0.64) 안으로 들어간 깊이(piano.ts) */
function depth(v) {
  if (Math.abs(v.x) > 0.75 || v.z > 0.03 || v.z < -0.17 || v.y < 0.64) return -Infinity;
  const top = v.z > 0.022 ? KEY_TOP - 0.02 : v.z > 0 ? KEY_TOP - 0.01 : KEY_TOP;
  return Math.min(top - v.y, 0.03 - v.z, v.y - 0.64);
}

/** 손등·손가락 뼈에 붙은 살 정점을 세계 좌표로 */
function handVertices(man) {
  const meshes = man.root.children.filter((c) => c.isSkinnedMesh);
  const list = meshes.flatMap((mesh) => {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const ids = [];
    for (let i = 0; i < position.count; i++)
      if (skinWeight.getX(i) >= 0.5 && HAND.test(mesh.skeleton.bones[skinIndex.getX(i)].name)) ids.push(i);
    return [{ mesh, ids }];
  });
  const v = new Vector3();
  return function* () {
    for (const { mesh, ids } of list) {
      mesh.skeleton.update();
      for (const i of ids) {
        v.fromBufferAttribute(mesh.geometry.attributes.position, i);
        mesh.applyBoneTransform(i, v);
        yield v.applyMatrix4(mesh.matrixWorld);
      }
    }
  };
}

for (const [slug, stage] of Object.entries(STAGING)) {
  test(slug + ' lifts both hands over the key slip between the lap and the keys at 60 Hz', () => {
    test.setTimeout(120000);
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const man = new Pianist(stage.look, new Materials(), piece, false);
    man.root.position.copy(AT);
    const vertices = handVertices(man);
    const wrists = ['handL', 'handR'].map((name) => man.root.getObjectByName(name));
    // index.ts와 같은 rest 곡선
    const lastNote = Math.max(...piece.notes.map((n) => n.t + n.d));
    const rest = (m) => Math.max(1 - ss(m, -1.6, -0.25), ss(m, lastNote + 1.0, lastNote + 2.8));
    const worst = { depth: -Infinity };
    for (const [from, to] of [
      [-1.7, 0],
      [lastNote + 0.9, lastNote + 2.9],
    ])
      for (let frame = 0; from + frame / 60 <= to; frame++) {
        const m = from + frame / 60,
          r = rest(m);
        man.update(m, 1 / 60, r, 1);
        man.root.updateMatrixWorld(true);
        // 건반을 막 떠나는 순간(누르던 건반은 아직 내려가 있다)은 연주 자세 검사의 몫
        if (r < 0.05) continue;
        for (const v of vertices()) {
          const d = depth(v);
          if (d > worst.depth) worst.depth = d, worst.m = m, worst.rest = r, worst.at = v.toArray();
        }
      }
    expect(worst.depth, JSON.stringify(worst)).toBeLessThan(0.0005);

    // 끝난 뒤에는 두 손이 무릎 위에 놓인다
    man.update(lastNote + 3.5, 1 / 60, 1, 0);
    man.root.updateMatrixWorld(true);
    for (const [hand, wrist] of wrists.entries()) {
      const p = man.root.worldToLocal(new Vector3().setFromMatrixPosition(wrist.matrixWorld));
      expect(p.distanceTo(new Vector3((hand ? 1 : -1) * 0.12, HIP_Y + 0.09, -0.3))).toBeLessThan(0.03);
    }
  });
}
