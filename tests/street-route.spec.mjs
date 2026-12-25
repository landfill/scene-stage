import { test, expect } from '@playwright/test';
import { build } from 'esbuild';
import { portals, spots } from '../src/street/people.ts';
import { findRoute, walkable } from '../src/street/layout.ts';

// #141: 걷는 사람의 길이 건물을 뚫지 않고, 처음부터 건물 안에서 걷는 사람이 없다.
// 길 찾기가 이을 수 없는 길을 곧은 선으로 대신 내면 그 선 위(건물 안)에 사람을 놓거나 그리로 걷게 했다.
// 움직임은 걸을 수 있는 곳에 선 동안만 벽에 막히므로, 한 번 건물 안에 들면 그대로 벽을 뚫고 걷는다.

/** a에서 legs를 따라 걸을 때 처음 걸을 수 없는 곳(step m마다 찍어 본다). 다 걸을 수 있으면 null */
function firstBad(a, legs, step = 0.02) {
  let at = a;
  for (const L of legs) {
    const n = Math.max(1, Math.ceil(Math.hypot(L.x - at.x, L.z - at.z) / step));
    for (let i = 0; i <= n; i++) {
      const x = at.x + ((L.x - at.x) * i) / n,
        z = at.z + ((L.z - at.z) * i) / n;
      if (!walkable(x, z)) return `(${x.toFixed(2)}, ${z.toFixed(2)})`;
    }
    at = L;
  }
  return null;
}

test('드나드는 곳·머무는 곳은 걸을 수 있는 곳이고, 어느 두 곳 사이에도 건물·장애물을 뚫지 않는 길이 난다(#141)', { tag: '@unit' }, () => {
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

test('이을 수 없는 곳으로는 길을 내지 않는다(곧은 선으로 대신하지 않는다)', { tag: '@unit' }, () => {
  // 극장 데크 위(걸을 수 있는 곳 밖)와 갤러리 1층 안
  expect(findRoute(0, 2, 6, 6)).toBeNull();
  expect(findRoute(-17, -12, -8.7, 5.35)).toBeNull();
  // 장애물 안의 목적지: 갤러리 자리에서 자전거 거치대 안(#141의 옛 자리)으로(#143 리뷰)
  expect(findRoute(-3.75, 18, -3.75, 15.7)).toBeNull();
  // 장애물 바로 곁(0.2m 여유 안)에 밀려나 선 자리에서도 멀어지는 쪽으로는 길이 난다: 광장 조각 받침 둘레
  const r = 2.05 + 0.35 + 0.05;
  expect(findRoute(0, -11 + r, 0, 2)).toEqual([{ x: 0, z: 2 }]);
});

test('걸을 수 있는 어느 자리에서 다시 낸 길도 걸을 수 없는 곳을 지나지 않는다(모퉁이를 깎지 않는다)', { tag: '@unit' }, ({ isMobile }) => {
  test.skip(isMobile, '데스크톱 프로젝트에서 한 번');
  const places = [...portals().map((p) => ({ name: `${p.id} 들머리`, ...p.out })), ...spots().map((s, i) => ({ name: `자리 ${i}`, x: s.x, z: s.z }))];
  // 극장 문 앞에서 재즈바 앞마당으로: 곧은 선이 입구 길과 광장 사이 모퉁이 밖을 0.23m 지났다(#143 리뷰)
  const corner = findRoute(3.74, 8.485, -15.7, -14.5);
  expect(corner).not.toBeNull();
  expect(firstBad({ x: 3.74, z: 8.485 }, corner, 0.005)).toBeNull();
  // 남쪽 안내판에 밀려 그 둘레에 붙어 선 사람: 더 다가가지 않고는 어디로도 못 가 제자리에 섰다. 둘레를 돌아 나간다
  const pressed = { x: -2.07, z: 23.266 };
  for (const b of places) {
    const legs = findRoute(pressed.x, pressed.z, b.x, b.z);
    expect(legs, `안내판에 붙어 선 자리 → ${b.name}`).not.toBeNull();
    expect(firstBad(pressed, legs, 0.02)).toBeNull();
  }
  // 걷다가 길을 다시 내는 자리: 걸을 수 있는 곳을 1m 간격으로 훑는다
  const bad = [];
  for (let x = -17.7; x <= 17.7; x += 1)
    for (let z = -24.9; z <= 31; z += 1) {
      if (!walkable(x, z)) continue;
      for (const b of places) {
        const legs = findRoute(x, z, b.x, b.z);
        const at = legs && firstBad({ x, z }, legs, 0.05);
        if (at) bad.push(`(${x.toFixed(1)}, ${z.toFixed(1)}) → ${b.name}: ${at}에서 걸을 수 없는 곳을 지난다`);
      }
    }
  expect(bad).toEqual([]);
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
          "export { loadCloseAssets } from './src/street/npc-close.ts';",
          "export { VENUES, EYE, START, SCULPTURE, overviewPose, walkable } from './src/street/layout.ts';",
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

async function openCrowdLab(page) {
  // GLB만 실제 주소에서 받고 거리 전체를 그리지 않는다.
  await page.route('**/walk-lab', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/walk-lab');
  await page.addScriptTag({ content: await bundle() });
}

test('보행자는 딛는 발을 바닥에 두고 반대쪽 발만 넘긴다. 조각에 막히면 걸음을 멈춘다', async ({ page, isMobile }) => {
  await openCrowdLab(page);
  const results = await page.evaluate(async (high) => {
    const { THREE, Crowd, EYE, SCULPTURE, loadCloseAssets } = Lab;
    const assets = await loadCloseAssets();
    if (!assets) throw Error('근접 인물 모델을 읽지 못했다');
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.08, 1400);
    cam.position.set(0, EYE, 22);
    cam.updateMatrixWorld();
    const out = [];
    for (const close of [null, assets]) {
      const crowd = new Crowd({ high, close, blob: new THREE.MeshBasicMaterial() });
      const dt = high ? 1 / 30 : 1 / 20;
      const tick = () => crowd.update(dt, 0, cam, null, () => 1);
      tick();
      const [w, ...others] = crowd.walkers;
      for (const other of others) other.p.on = false;
      crowd.walkers = [w];
      Object.assign(w.p, { x: 0, y: 0, z: 17, yaw: 0, on: true });
      Object.assign(w, { state: 'walk', legs: [{ x: 0, z: 2 }], li: 0, v: w.speed, best: Infinity });
      const m = new THREE.Matrix4();
      const heel = (side) => {
        if (close) {
          const rig = crowd.closePool.getRig(w.p.i);
          const foot = rig.bones[side ? 19 : 16]; // Foot.R / Foot.L
          return (side ? rig.tpl.heelR : rig.tpl.heelL).clone().applyMatrix4(foot.matrixWorld);
        }
        crowd.parts.sole.getMatrixAt(2 * w.p.i + side, m);
        return new THREE.Vector3(0, -0.08, 0.04).applyMatrix4(m);
      };
      let previous = -1, start = 0, slip = 0, lift = 0, steps = 0, widest = 0, narrowest = Infinity;
      for (let t = 0; t < 3; t += dt) {
        tick();
        const feet = [heel(0), heel(1)];
        const width = (feet[1].x - feet[0].x) / w.p.look.s;
        widest = Math.max(widest, width);
        narrowest = Math.min(narrowest, width);
        const side = feet[0].y < feet[1].y ? 0 : 1;
        if (side !== previous) {
          previous = side;
          start = feet[side].z;
          steps++;
        }
        slip = Math.max(slip, Math.abs(feet[side].z - start));
        lift = Math.max(lift, feet[1 - side].y);
      }
      // 광장 조각 받침 바로 앞에서 받침 안쪽을 향해 걸으려 한다.
      const edge = SCULPTURE.z + SCULPTURE.plinth + 0.35 + 0.01;
      w.p.x = SCULPTURE.x;
      w.p.z = edge;
      w.legs = [SCULPTURE];
      const phase = w.phase;
      for (let t = 0; t < 1; t += dt) tick();
      const stopped = w.p.z === edge && w.phase === phase && w.stride === 0;
      w.legs = [{ x: w.p.x, z: 2 }];
      for (let t = 0; t < 1; t += dt) tick();
      const resumed = w.p.z > edge && w.phase !== phase && w.stride > 0;
      out.push({ close: !!close, slip, lift, steps, stopped, resumed, widest, narrowest });
    }
    return out;
  }, !isMobile);
  for (const r of results) {
    const label = r.close ? '근거리' : '원거리';
    expect(r.steps, label).toBeGreaterThanOrEqual(5);
    expect(r.slip, label).toBeLessThan(0.035);
    expect(r.lift, label).toBeGreaterThan(0.035);
    expect(r.lift, label).toBeLessThan(0.14);
    expect(r.widest, label).toBeLessThan(0.16);
    expect(r.narrowest, label).toBeGreaterThan(0.07);
    expect(r.stopped, label).toBe(true);
    expect(r.resumed, label).toBe(true);
  }
});

test('뒤에서 불러 세운 뒤 다시 걸을 때 얼굴이 이동 방향을 따른다', async ({ page, isMobile }) => {
  await openCrowdLab(page);
  const results = await page.evaluate(async (dt) => {
    const { THREE, Crowd, EYE, loadCloseAssets } = Lab;
    const assets = await loadCloseAssets();
    if (!assets) throw Error('근접 인물 모델을 읽지 못했다');
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.08, 1400);
    cam.position.set(0, EYE, 22);
    cam.updateMatrixWorld();
    return [null, assets].map((close) => {
      const crowd = new Crowd({ high: true, close, blob: new THREE.MeshBasicMaterial() });
      const tick = () => crowd.update(dt, 0, cam, null, () => 1);
      tick();
      const [w] = crowd.walkers;
      const p = w.p;
      for (const other of crowd.people) other.on = other === p;
      crowd.walkers = [w];
      Object.assign(p, { x: 0, y: 0, z: 17, yaw: 0 });
      Object.assign(w, { state: 'walk', legs: [{ x: 0, z: 2 }], li: 0, v: w.speed, best: Infinity, blend: 0 });
      const m = new THREE.Matrix4();
      const gaze = () => {
        if (close) m.copy(crowd.closePool.getRig(p.i).bones[5].matrixWorld);
        else crowd.parts.head.getMatrixAt(p.i, m);
        return new THREE.Vector3(0, 0, -1).transformDirection(m);
      };
      tick();
      const stop = p.z;
      crowd.hold(p.i);
      for (let t = 0; t < 1; t += dt) tick();
      const stationary = p.z === stop && gaze().z > 0.95;
      crowd.hold(null);
      let minDot = 1, maxTurn = 0;
      for (let t = 0; t < 1.5; t += dt) {
        const { x, z, yaw } = p;
        tick();
        maxTurn = Math.max(maxTurn, Math.abs(p.yaw - yaw) / dt);
        const move = new THREE.Vector3(p.x - x, 0, p.z - z);
        if (move.length() > 1e-5) minDot = Math.min(minDot, move.normalize().dot(gaze()));
      }
      return { stationary, distance: stop - p.z, maxTurn, minDot };
    });
  }, isMobile ? 1 / 20 : 1 / 30);
  for (const r of results) {
    expect(r.stationary).toBe(true);
    expect(r.distance).toBeGreaterThan(0.5);
    expect(r.maxTurn).toBeLessThan(5.1);
    expect(r.minDot).toBeGreaterThan(0.89);
  }
});

test('카드룸 앞에 앉은 인물은 거리가 바뀌어도 같은 얼굴과 머리 위치를 유지한다', async ({ page, isMobile }) => {
  await openCrowdLab(page);
  const results = await page.evaluate(async (high) => {
    const { THREE, Crowd, loadCloseAssets } = Lab;
    const assets = await loadCloseAssets();
    if (!assets) throw Error('근접 인물 모델을 읽지 못했다');
    const source = assets.templates.suit.holder.getObjectByName('suit-mesh');
    return ['ready', 'missing', 'late'].map(mode => {
      const crowd = new Crowd({ high, close: mode === 'ready' ? assets : null, blob: new THREE.MeshBasicMaterial() });
      const player = crowd.bustedPlayer();
      const sample = (distance) => {
        const cam = player.group.position.clone();
        cam.z += distance;
        player.update(2.1, cam);
        const meshes = [];
        player.group.traverse((o) => { if (o.isMesh && o.material.map) meshes.push(o); });
        if (meshes.length !== 1) throw Error('얼굴 그림이 하나여야 한다');
        return { face: meshes[0], anchor: player.head(new THREE.Vector3()) };
      };
      let previous, disposed = 0;
      if (mode === 'late') {
        previous = sample(9);
        previous.face.material.addEventListener('dispose', () => disposed++);
        crowd.setCloseAssets(assets);
      }
      const far = sample(12), near = sample(9), again = sample(12);
      const g = near.face.geometry;
      return {
        mode, disposed, shift: previous?.anchor.distanceTo(near.anchor) ?? 0,
        sharesHead: far.face.geometry === g && far.face.material === near.face.material && far.face === again.face,
        pianist: !!close && g.index === source.geometry.index && g.drawRange.start === source.userData.headStart
          && g.drawRange.start > 0 && g.drawRange.start + g.drawRange.count === g.index.count,
        jump: near.anchor.distanceTo(far.anchor),
        rigs: crowd.closePool?.activeCount ?? 0,
      };
    });
  }, !isMobile);
  for (const r of results) {
    expect(r.sharesHead).toBe(true);
    expect(r.pianist).toBe(r.mode !== 'missing');
    expect(r.disposed).toBe(r.mode === 'late' ? 1 : 0);
    expect(r.shift).toBeLessThan(1e-5);
    expect(r.jump).toBeLessThan(1e-5);
    expect(r.rigs).toBe(0);
  }
});

test('시야 밖 인물은 바닥 반사와 말풍선에 필요할 때만 그리고 다시 보이면 복원한다', async ({ page, isMobile }) => {
  await openCrowdLab(page);
  const result = await page.evaluate((high) => {
    const { THREE, Crowd, EYE } = Lab;
    const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
    const cam = new THREE.PerspectiveCamera(2, 1, 0.08, 1400);
    cam.position.set(0, EYE, 0);
    const look = (y, z) => {
      cam.lookAt(0, y, z);
      cam.updateMatrixWorld();
      crowd.update(0, 0, cam, null, () => 1);
      return [crowd.parts.head.count, crowd.parts.shoe.count];
    };
    look(0, -10);
    const p = crowd.people.at(-1);
    for (const o of crowd.people) o.on = o === p;
    crowd.walkers = [];
    Object.assign(p, { x: 0, y: 0, z: -10 });
    const hidden = look(0, 10);
    const reflection = look(-1.9, -10);
    const front = look(0.9, -10);
    p.z = -5;
    const nearby = look(0, 10);
    return { hidden, reflection, front, nearby, n: p.i + 1 };
  }, !isMobile);
  const slots = [result.n, 2 * result.n];
  expect(result.hidden).toEqual([0, 0]);
  expect(result.reflection).toEqual(isMobile ? [0, 0] : slots);
  expect(result.front).toEqual(slots);
  expect(result.nearby).toEqual(slots);
});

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

/**
 * 어디로도 길을 못 내는 자리(갤러리 오락기·남쪽 안내판과 길 가장자리 사이 틈)에 갇힌 사람.
 * 16m 밖에서 그 사람을 바라보는 동안은 사라지지 않고(멀어도 화면에 그린다, #143 리뷰), 고개를 돌리면 사라졌다가 다시 나온다
 */
function pocket({ high }) {
  const { THREE, Crowd, EYE, walkable } = Lab;
  const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
  const cam = new THREE.PerspectiveCamera(50, 1280 / 800, 0.08, 1400);
  const at = { x: -4.2, z: 21.6 },
    me = { x: -3.65, z: 4.0 };
  const look = (yaw) => {
    cam.position.set(me.x, EYE, me.z);
    cam.rotation.set(0, yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
  };
  // 갤러리 앞 길에서 남쪽 그 틈을 본다(17.6m)
  look(Math.atan2(-(at.x - me.x), -(at.z - me.z)));
  const dt = 1 / 30;
  let t = 0;
  crowd.update(dt, t, cam, null, () => 1);
  const w = crowd.walkers[0],
    p = w.p;
  p.x = at.x;
  p.z = at.z;
  p.on = true;
  w.state = 'walk';
  if (crowd.go(w, null)) return ['그 틈에서 길이 났다(시험할 자리가 아니다)'];
  const ndc = new THREE.Vector3(p.x, p.y + 0.9, p.z).project(cam);
  if (Math.abs(ndc.x) > 0.5 || Math.abs(ndc.y) > 0.5 || ndc.z > 1) return [`그 사람이 화면 가운데에 있지 않다(${ndc.x.toFixed(2)}, ${ndc.y.toFixed(2)})`];
  for (const end = t + 15; t < end; t += dt) {
    crowd.update(dt, t, cam, null, () => 1);
    if (w.state === 'gone' || !p.on) return [`${t.toFixed(1)}초: 16m 밖에서 바라보던 갇힌 사람이 화면 가운데서 사라졌다`];
  }
  // 북쪽으로 고개를 돌린다: 그 틈은 등 뒤
  look(0);
  let gone = null,
    back = null;
  for (const end = t + 30; t < end && back === null; t += dt) {
    crowd.update(dt, t, cam, null, () => 1);
    if (gone === null && w.state === 'gone') gone = t;
    if (gone !== null && p.on && w.state !== 'gone') back = t;
  }
  if (gone === null) return [`고개를 돌린 뒤 30초 동안 그 틈에 갇혀 있다(${w.state}, ${p.x.toFixed(2)}, ${p.z.toFixed(2)})`];
  if (back === null) return [`${gone.toFixed(1)}초에 사라진 뒤 다시 나오지 않았다`];
  if (!walkable(p.x, p.z) && !w.legs[w.li]?.free) return [`다시 나온 자리가 걸을 수 없는 곳이다(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`];
  return [];
}

test('길을 못 내는 자리에 갇힌 사람은 멀리서 바라보는 동안은 그대로 있고, 화면 밖이 되면 사라졌다가 다른 들머리에서 다시 나온다', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 프로젝트에서 한 번');
  await page.setContent('<!doctype html><meta charset="utf-8"><title>pocket lab</title>');
  await page.addScriptTag({ content: await bundle() });
  const all = [];
  for (const high of [true, false]) all.push(...(await page.evaluate(pocket, { high })).map((r) => `${high ? '' : '(낮음) '}${r}`));
  expect(all).toEqual([]);
});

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
