import { test, expect } from '@playwright/test';
import { build } from 'esbuild';
import { portals, spots } from '../src/street/people.ts';
import { findRoute, walkable } from '../src/street/layout.ts';

// #141: 걷는 사람의 길이 건물을 뚫지 않고, 처음부터 건물 안에서 걷는 사람이 없다.
// 길 찾기가 이을 수 없는 길을 곧은 선으로 대신 내면 그 선 위(건물 안)에 사람을 놓거나 그리로 걷게 했다.
// 움직임은 걸을 수 있는 곳에 선 동안만 벽에 막히므로, 한 번 건물 안에 들면 그대로 벽을 뚫고 걷는다.

/** a에서 legs를 따라 걸을 때 처음 걸을 수 없는 곳(0.1m마다 찍어 본다). 다 걸을 수 있으면 null */
function firstBad(a, legs) {
  let at = a;
  for (const L of legs) {
    const n = Math.max(1, Math.ceil(Math.hypot(L.x - at.x, L.z - at.z) / 0.1));
    for (let i = 0; i <= n; i++) {
      const x = at.x + ((L.x - at.x) * i) / n,
        z = at.z + ((L.z - at.z) * i) / n;
      if (!walkable(x, z)) return `(${x.toFixed(2)}, ${z.toFixed(2)})`;
    }
    at = L;
  }
  return null;
}

test('드나드는 곳·머무는 곳은 걸을 수 있는 곳이고, 어느 두 곳 사이에도 건물·장애물을 뚫지 않는 길이 난다(#141)', () => {
  const places = [
    ...portals().map((p) => ({ name: `${p.id} 들머리`, x: p.out.x, z: p.out.z })),
    ...spots().map((s, i) => ({ name: `자리 ${i}(${s.x}, ${s.z})`, x: s.x, z: s.z })),
  ];
  const bad = [];
  for (const a of places) if (!walkable(a.x, a.z)) bad.push(`${a.name}: 걸을 수 없는 곳`);
  for (const a of places)
    for (const b of places) {
      if (a === b) continue;
      const legs = findRoute(a.x, a.z, b.x, b.z);
      if (!legs) bad.push(`${a.name} → ${b.name}: 길이 없다`);
      else {
        const at = firstBad(a, legs);
        if (at) bad.push(`${a.name} → ${b.name}: ${at}에서 걸을 수 없는 곳을 지난다(꺾는 점 ${legs.length}개)`);
      }
    }
  expect(bad).toEqual([]);
});

test('이을 수 없는 곳으로는 길을 내지 않는다(곧은 선으로 대신하지 않는다)', () => {
  // 극장 데크 위(걸을 수 있는 곳 밖)와 갤러리 1층 안
  expect(findRoute(0, 2, 6, 6)).toBeNull();
  expect(findRoute(-17, -12, -8.7, 5.35)).toBeNull();
  // 장애물 바로 곁(0.2m 여유 안)에 밀려나 선 자리에서도 멀어지는 쪽으로는 길이 난다: 광장 조각 받침 둘레
  const r = 2.05 + 0.35 + 0.05;
  expect(findRoute(0, -11 + r, 0, 2)).toEqual([{ x: 0, z: 2 }]);
});

const root = new URL('..', import.meta.url).pathname;
let lab = null;
async function bundle() {
  lab ??= (
    await build({
      stdin: {
        contents: [
          "export * as THREE from 'three';",
          "export { Crowd } from './src/street/people.ts';",
          "export { VENUES, EYE, START, overviewPose, walkable } from './src/street/layout.ts';",
        ].join('\n'),
        resolveDir: root,
        loader: 'ts',
      },
      bundle: true,
      format: 'iife',
      globalName: 'Lab',
      write: false,
      platform: 'browser',
    })
  ).outputFiles[0].text;
  return lab;
}

/** 걷는 사람이 걸을 수 없는 곳(건물 안·데크 위·장애물 안)에 있는가. 문으로 드나드는 토막(free)은 뺀다 */
function inside({ high, dt }) {
  const { THREE, Crowd, VENUES, EYE, START, overviewPose, walkable } = Lab;
  const out = [];
  const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
  const where = (w) => `#${w.p.i} ${w.state} (${w.p.x.toFixed(2)}, ${w.p.z.toFixed(2)})`;
  // 한 장면에서 한 사람은 처음 한 번만 적는다
  const seen = new Set();
  const check = (label, when) => {
    for (const w of crowd.walkers) {
      if (!w.p.on || w.state === 'gone' || w.state === 'exit') continue;
      // 문 안팎을 잇는 토막 위에서는 건물 안을 지난다
      if (w.state === 'walk' && w.legs[w.li]?.free) continue;
      if (walkable(w.p.x, w.p.z) || seen.has(`${label}:${w.p.i}`)) continue;
      seen.add(`${label}:${w.p.i}`);
      out.push(`${label}${when}: ${where(w)}`);
    }
  };
  // 처음 놓인 자리(시드 고정)
  check('처음', '');
  // 처음 놓기를 여러 번: 어느 들머리·어느 목표를 골라도 걸을 수 있는 곳에 놓인다
  for (let k = 0; k < 120; k++)
    for (const w of crowd.walkers) {
      crowd.place(w);
      if (!walkable(w.p.x, w.p.z)) out.push(`놓기 ${k}: ${where(w)}, ${w.from.id} 들머리에서 ${w.goal?.kind === 'spot' ? `자리(${w.goal.spot.x}, ${w.goal.spot.z})` : `${w.goal?.portal.id} 들머리`}로`);
    }
  // 걷는 동안: 길에서 둘러보다가 건물마다 앞에 서 본다
  const cam = new THREE.PerspectiveCamera(50, 1280 / 800, 0.08, 1400);
  const setCam = (x, z, yaw) => {
    cam.position.set(x, EYE, z);
    cam.rotation.set(0, yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
  };
  let t = 0;
  const run = (secs, focus, label) => {
    for (const end = t + secs; t < end; t += dt) {
      crowd.update(dt, t, cam, focus, () => 1);
      check(label, ` ${t.toFixed(2)}초`);
    }
  };
  setCam(START.x, START.z, START.yaw);
  run(40, null, '들머리');
  setCam(0, -6, Math.PI);
  run(40, null, '광장');
  for (const v of VENUES) {
    const at = overviewPose(v);
    setCam(at.x, at.z, at.yaw);
    run(25, v.id, `${v.id} 앞`);
  }
  return out;
}

test('걷는 사람은 처음부터 걸을 수 있는 곳에 놓이고, 걷는 동안 건물 안으로 들어가지 않는다(#141)', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 프로젝트에서 한 번');
  test.setTimeout(120_000);
  await page.setContent('<!doctype html><meta charset="utf-8"><title>route lab</title>');
  await page.addScriptTag({ content: await bundle() });
  const all = [];
  for (const high of [true, false])
    for (const dt of [1 / 30, 0.05]) {
      const res = await page.evaluate(inside, { high, dt });
      all.push(...res.map((r) => `${high ? '' : '(낮음) '}${Math.round(1 / dt)}fps ${r}`));
    }
  expect(all).toEqual([]);
});
