import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { resolveExpression, restAt } from '../src/works/piano-recital/direction.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { KEY_TOP } from '../src/works/piano-recital/piano.ts';

const AT = new Vector3(-0.03, 0, 0.44);
const HAND = /^(hand|t\d|f\d\d)[LR]$/;
/** 무릎: 골반·허벅지·정강이 뼈에만 붙은 살(바지 다리, 치마 무릎판과 자락) */
const LAP = /^(pelvis|thigh[LR]|shin[LR])$/;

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

/** 무릎 살(지금 자세)과, 손 정점마다 그 무릎 속으로 들어간 깊이(위로 쏜 광선이 면을 홀수 번 지나면 속)·무릎 위 틈 */
function lapCheck(man) {
  man.root.updateMatrixWorld(true);
  const tri = [],
    hand = [];
  const v = new Vector3();
  for (const mesh of man.root.children.filter((c) => c.isSkinnedMesh)) {
    mesh.skeleton.update();
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const bone = (i) => mesh.skeleton.bones[skinIndex.getX(i)].name;
    const at = (i) => {
      v.fromBufferAttribute(position, i);
      mesh.applyBoneTransform(i, v);
      return v.applyMatrix4(mesh.matrixWorld);
    };
    for (let i = 0; i < position.count; i++) if (skinWeight.getX(i) >= 0.5 && HAND.test(bone(i))) hand.push(at(i).clone());
    const index = mesh.geometry.index;
    const count = index ? index.count : position.count;
    for (let k = 0; k < count; k += 3) {
      const ids = [0, 1, 2].map((j) => (index ? index.getX(k + j) : k + j));
      if (ids.every((i) => LAP.test(bone(i)))) for (const i of ids) tri.push(...at(i).toArray());
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(tri, 3));
  const lap = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  const up = new Raycaster(),
    down = new Raycaster();
  up.ray.direction.set(0, 1, 0);
  down.ray.direction.set(0, -1, 0);
  const out = { depth: 0, gap: Infinity };
  for (const p of hand) {
    up.ray.origin.copy(p);
    const hits = up.intersectObject(lap);
    if (hits.length % 2 && hits[0].distance > out.depth) Object.assign(out, { depth: hits[0].distance, at: p.toArray() });
    down.ray.origin.copy(p);
    const below = down.intersectObject(lap);
    if (below.length) out.gap = Math.min(out.gap, below[0].distance);
  }
  g.dispose();
  return out;
}

for (const [slug, stage] of Object.entries(STAGING)) {
  test(slug + ' lifts both hands over the key slip between the lap and the keys at 60 Hz', () => {
    test.setTimeout(120000);
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const expression = resolveExpression(stage.direction?.expression ?? stage.expression);
    const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, expression, stage.comic);
    man.root.position.copy(AT);
    const vertices = handVertices(man);
    const wrists = ['handL', 'handR'].map((name) => man.root.getObjectByName(name));
    // index.ts와 같은 rest 곡선
    const lastNote = Math.max(...piece.notes.map((n) => n.t + n.d));
    const rest = (m) => restAt(m, lastNote, expression);
    const releaseEnd = lastNote + 1.0 + (expression.releaseScale - 1) * 0.35 + 1.8 * expression.releaseScale;
    const worst = { depth: -Infinity },
      sunk = { depth: 0 };
    for (const [from, to] of [
      [-1.7, 0],
      [lastNote + 0.9, releaseEnd + 0.1],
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
        // 내려가고 올라오는 길에서도 손이 허벅지·치마 속을 지나지 않는다(#130)
        if (frame % 6 === 0) {
          const lap = lapCheck(man);
          if (lap.depth > sunk.depth) Object.assign(sunk, lap, { m, rest: r });
        }
      }
    expect(worst.depth, JSON.stringify(worst)).toBeLessThan(0.0005);
    expect(sunk.depth, JSON.stringify(sunk)).toBeLessThan(0.001);

    // 끝난 뒤와 시작 전에는 두 손이 무릎(허벅지, 치마) 위에 얹힌다: 속에 파묻히지도, 뜨지도 않는다(#130)
    for (const m of [lastNote + 3.5, -2]) {
      man.update(m, 1 / 60, 1, 0);
      const lap = lapCheck(man);
      expect(lap.depth, JSON.stringify(lap)).toBeLessThan(0.001);
      expect(lap.gap, JSON.stringify(lap)).toBeLessThan(0.012);
      // 두 손이 저마다 제 쪽 무릎에 있다
      for (const [hand, wrist] of wrists.entries()) {
        const p = man.root.worldToLocal(new Vector3().setFromMatrixPosition(wrist.matrixWorld));
        expect(p.x * (hand ? 1 : -1), p.toArray().join()).toBeGreaterThan(0.06);
        expect(p.z, p.toArray().join()).toBeLessThan(-0.15);
      }
    }
  });
}
