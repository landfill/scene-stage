import { test, expect } from '@playwright/test';
import { build } from 'esbuild';

// #125: 건물 앞(포스터를 고르는 자리)에 섰을 때 거리의 사람이 포스터·명판·입간판·문을 가리지 않는다.
// 실제 거리 사람(Crowd)을 빈 쪽에 싣고, 정해진 프레임 간격으로 움직이며 매 프레임 사람의 화면 사각형과
// 가려선 안 될 것들의 화면 사각형이 겹치는지 잰다. 사람은 시드가 고정이라 매번 같은 길을 걷는다.
const root = new URL('..', import.meta.url).pathname;
let lab = null;
async function bundle() {
  lab ??= (
    await build({
      stdin: {
        contents: [
          "export * as THREE from 'three';",
          "export { Crowd } from './src/street/people.ts';",
          "export { VENUES, HALL_STANDS, BAR_STANDS, STAND, BILLBOARD, EYE, OBSTACLES, onFacade, overviewPose, inspectPose } from './src/street/layout.ts';",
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

/** 빈 쪽에서 한 건물 앞의 장면을 dt초 프레임으로 흉내 낸다. 가린 사람(처음 가린 프레임)을 돌려준다 */
function simulate({ venue, W, H, high, scene, dt }) {
  const { THREE, Crowd, VENUES, HALL_STANDS, BAR_STANDS, STAND, BILLBOARD, EYE, onFacade, overviewPose, inspectPose } = Lab;
  const v = VENUES.find((x) => x.id === venue);
  const aspect = W / H;
  // 카메라는 거리 화면과 같게(world.ts의 화면비별 세로 시야각)
  const cam = new THREE.PerspectiveCamera(aspect < 0.8 ? 68 : aspect < 1.25 ? 58 : 50, aspect, 0.08, 1400);
  const tv = Math.tan((cam.fov * Math.PI) / 360);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  // 건물 앞의 자리(거리 화면과 같은 셈): 정면 전체, 그리고 포스터마다 그 앞(오른쪽 끝부터 왼쪽 끝까지)
  const overview = overviewPose(v);
  const slots = [...v.posters].sort((a, b) => b.u - a.u).map((s) => ({ name: `포스터 ${v.posters.indexOf(s)} 앞`, pose: inspectPose(v, s, cam.fov, aspect) }));
  const setCam = (x, z, yaw, lift) => {
    cam.position.set(x, EYE, z);
    cam.rotation.set(0, yaw, 0, 'YXZ');
    const shift = (lift ?? 0) / tv;
    if (shift) cam.setViewOffset(aspect, 1, 0, -shift / 2, aspect, 1);
    else cam.clearViewOffset();
    cam.updateMatrixWorld();
  };

  // 가려선 안 될 것: 포스터와 그 아래 명판, 문, 입간판 판, 극장 차양 위 큰 포스터
  const wOf = (x, z) => (x - v.x) * v.nx + (z - v.z) * v.nz;
  const targets = [];
  const onWall = (name, u, y, w, h) => {
    const a = onFacade(v, u - w / 2, 0),
      b = onFacade(v, u + w / 2, 0);
    targets.push({ name, w: 0, pts: [[a.x, y - h / 2, a.z], [b.x, y - h / 2, b.z], [b.x, y + h / 2, b.z], [a.x, y + h / 2, a.z]] });
  };
  v.posters.forEach((s, i) => {
    onWall(`포스터 ${i}`, s.u, s.y, s.w, s.h);
    onWall(`명판 ${i}`, s.u, s.ly ?? v.label.y, v.label.w, v.label.h);
  });
  onWall('문', v.door.u, v.door.y, v.door.w, v.door.h);
  targets.at(-1).door = true;
  if (v.id === 'cinema') BILLBOARD.u.forEach((u, i) => onWall(`큰 포스터 ${i}`, u, BILLBOARD.y, BILLBOARD.w, BILLBOARD.h));
  const stands = v.id === 'hall' ? HALL_STANDS : v.id === 'bar' ? BAR_STANDS : [];
  stands.forEach((s, i) => {
    const f = Math.hypot(s.face.x, s.face.z),
      rx = s.face.z / f,
      rz = -s.face.x / f;
    const y0 = STAND.bottom,
      y1 = STAND.bottom + STAND.h;
    const a = [s.x - (rx * STAND.w) / 2, s.z - (rz * STAND.w) / 2],
      b = [s.x + (rx * STAND.w) / 2, s.z + (rz * STAND.w) / 2];
    targets.push({ name: `입간판 ${i}`, w: wOf(s.x, s.z), pts: [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]] });
  });

  const p3 = new THREE.Vector3();
  /** 화면 사각형(화면 밖으로 나간 부분은 자른다). 카메라 뒤의 점은 빼고 잰다. 다 뒤면 null */
  const rect = (pts) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      behind = 0;
    for (const [x, y, z] of pts) {
      p3.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
      if (p3.z > -cam.near) {
        behind++;
        continue;
      }
      p3.applyMatrix4(cam.projectionMatrix);
      const sx = ((p3.x + 1) / 2) * W,
        sy = ((1 - p3.y) / 2) * H;
      x0 = Math.min(x0, sx);
      y0 = Math.min(y0, sy);
      x1 = Math.max(x1, sx);
      y1 = Math.max(y1, sy);
    }
    if (behind === pts.length) return null;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(W, x1);
    y1 = Math.min(H, y1);
    return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
  };
  /** 사람이 차지하는 상자: 발밑에서 정수리까지, 어깨 너비 */
  const body = (p) => {
    const top = p.seat !== null ? p.seat + 0.92 * p.look.s : p.y + 1.74 * p.look.s;
    const pts = [];
    for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) for (const y of [p.y, top]) pts.push([p.x + dx, y, p.z + dz]);
    return pts;
  };

  const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
  const hits = new Map();
  const check = (t, where) => {
    const boxes = targets.map((g) => ({ g, r: rect(g.pts) })).filter((o) => o.r);
    for (const p of crowd.people) {
      if (!p.on) continue;
      const w = wOf(p.x, p.z);
      // 카메라가 사람 몸 안에 들면(코앞) 화면 전체를 가린다
      const r = Math.hypot(p.x - cam.position.x, p.z - cam.position.z) < 0.45 ? { x0: 0, y0: 0, x1: W, y1: H } : rect(body(p));
      if (!r) continue;
      // 그 문으로 드나드는 사람(문 앞까지 와서 들어가거나, 막 나오다 도로 들어가는 사람)은 잠깐 문 앞을 지난다
      const through = p.walker?.goal?.kind === 'exit' && p.walker.goal.portal.venue === v.id;
      for (const { g, r: q } of boxes) {
        // 가리는 것은 그것보다 내 쪽(정면 바깥)에 선 사람뿐이다
        if (w <= g.w + 0.05 || (g.door && through)) continue;
        const ix = Math.min(r.x1, q.x1) - Math.max(r.x0, q.x0),
          iy = Math.min(r.y1, q.y1) - Math.max(r.y0, q.y0);
        if (ix <= 0 || iy <= 0) continue;
        const share = (ix * iy) / ((q.x1 - q.x0) * (q.y1 - q.y0));
        const key = `${p.i}:${g.name}`;
        if (share > 0.02 && !hits.has(key))
          hits.set(key, `${where} ${t.toFixed(2)}초: ${p.walker ? `걷는 사람(${p.walker.state})` : `머무는 사람(${p.act})`} #${p.i} (${p.x.toFixed(2)}, ${p.z.toFixed(2)})가 ${g.name}의 ${(share * 100).toFixed(0)}%를 가림`);
      }
    }
  };

  let t = 0;
  const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (b.yaw - a.yaw) * k, lift: (a.lift ?? 0) + ((b.lift ?? 0) - (a.lift ?? 0)) * k });
  /** 서 있기: 카메라 자리가 곧 비켜 둘 세모의 꼭짓점 */
  const stay = (at, secs, where) => {
    for (const end = t + secs; t < end; t += dt) {
      setCam(at.x, at.z, at.yaw, at.lift);
      crowd.update(dt, t, cam, v.id, () => 1);
      check(t, where);
    }
  };
  /** 건물 앞의 to로 가기(거리 화면처럼 가는 동안 그 건물과 도착할 자리를 알린다). 가는 동안은 재지 않는다 */
  const travel = (from, to, secs) => {
    for (const end = t + secs, t0 = t; t < end; t += dt) {
      const k = Math.min(1, (t - t0) / secs);
      const at = lerp(from, to, k * k * (3 - 2 * k));
      setCam(at.x, at.z, at.yaw, at.lift);
      crowd.update(dt, t, cam, v.id, () => 1, to);
    }
  };
  if (scene === 'direct') {
    // 주소로 바로 들어와 정면 앞에 선다 → 포스터마다 옮겨 서며 읽는다 → 왼쪽 끝에서 오른쪽 끝으로 한 번에 옮겨 선다.
    // 거리 화면은 무거운 첫 프레임(셰이더 미리 컴파일) 다음 프레임에 시간이 거꾸로(-4초쯤) 올 수 있었다: 그 프레임도 넣는다
    setCam(overview.x, overview.z, overview.yaw, overview.lift);
    crowd.update(dt, t, cam, v.id, () => 1);
    check(t, '정면 첫 프레임');
    crowd.update(-4.1, t, cam, v.id, () => 1);
    check(t, '정면 거꾸로 온 프레임');
    stay(overview, 12, '정면');
    let here = overview;
    for (const s of slots) {
      travel(here, s.pose, 1.2);
      stay(s.pose, 4, s.name);
      here = s.pose;
    }
    if (slots.length > 1) {
      travel(here, slots[0].pose, 3.4);
      stay(slots[0].pose, 8, `다시 ${slots[0].name}`);
    }
  } else {
    // 광장에서 걷다가(그 건물 앞에 서지 않은 채) 안내판으로 그 건물 앞까지 간다
    const plaza = { x: 0, z: -6, yaw: overview.yaw, lift: 0 };
    for (const end = t + 6; t < end; t += dt) {
      setCam(plaza.x, plaza.z, plaza.yaw, 0);
      crowd.update(dt, t, cam, null, () => 1);
    }
    const far = Math.hypot(overview.x - plaza.x, overview.z - plaza.z);
    travel(plaza, overview, clamp(far / 4.5, 1.5, 4));
    stay(overview, 20, '걸어 와 선 정면');
  }
  return [...hits.values()];
}

/**
 * 그 건물 문을 막 나온 사람이 있을 때 건물 앞에 서서 카메라를 그대로 둔다(PR #140 리뷰).
 * 그 사람은 도로 문으로 들어가는데, 들어간 뒤 사라지고 다른 들머리에서 다시 나와야 한다.
 * 문 안쪽(유리문 너머)에 선 채로 남으면 카메라가 정면을 보는 동안 시야를 벗어나지 않아 거리로 돌아오지 못한다.
 */
function doorway({ venue, high, dt }) {
  const { THREE, Crowd, VENUES, EYE, overviewPose } = Lab;
  const v = VENUES.find((x) => x.id === venue);
  const cam = new THREE.PerspectiveCamera(50, 1280 / 800, 0.08, 1400);
  const at = overviewPose(v);
  cam.position.set(at.x, EYE, at.z);
  cam.rotation.set(0, at.yaw, 0, 'YXZ');
  cam.updateMatrixWorld();
  const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
  // 문: 걷는 사람이 드나들 때 열린다(world.ts와 같은 셈)
  const door = new Map(VENUES.map((x) => [x.id, 0]));
  const open = (id) => door.get(id);
  let t = 0;
  const tick = (focus) => {
    crowd.update(dt, t, cam, focus, open);
    for (const [id, cur] of door) door.set(id, cur + ((crowd.wantsDoor(id) ? 1 : 0) - cur) * Math.min(1, dt * 2.6));
    t += dt;
  };
  tick(null);
  // 한 사람을 그 건물 문 안쪽에서 나오게 한다(spawn과 같은 차림)
  const P = crowd.portals.find((o) => o.venue === venue);
  const w = crowd.walkers[0];
  const p = w.p;
  p.x = P.in.x;
  p.z = P.in.z;
  p.on = true;
  w.from = P;
  w.plan = crowd.makePlan(w);
  w.v = 0;
  if (!crowd.go(w, w.plan.shift() ?? crowd.exitGoal(w), [{ x: P.out.x, z: P.out.z, free: true, door: venue }])) return [`${venue}: 나올 길을 못 냈다`];
  const wOf = () => (p.x - v.x) * v.nx + (p.z - v.z) * v.nz;
  // 문밖으로 막 나온 순간(아직 문 앞 첫 걸음 위)
  for (let k = 0; k < 400 && !(wOf() > v.doorInset + 0.25 && w.legs[w.li]?.free); k++) tick(null);
  if (!(wOf() > v.doorInset + 0.25 && w.legs[w.li]?.free)) return [`${venue}: 문밖으로 나오지 않았다(${w.state}, w=${wOf().toFixed(2)})`];
  // 건물 앞에 서서 30초: 카메라는 정면 전체를 보는 자리에 그대로
  let gone = null,
    back = null;
  for (const end = t + 30; t < end; ) {
    tick(venue);
    if (gone === null && w.state === 'gone') gone = t;
    if (gone !== null && back === null && w.state !== 'gone' && p.on) back = t;
  }
  const out = [];
  if (gone === null) out.push(`${venue}: 문으로 되돌아간 사람이 30초 동안 사라지지 않았다(${w.state}, w=${wOf().toFixed(2)})`);
  else if (back === null) out.push(`${venue}: 문으로 되돌아간 사람이 ${gone.toFixed(1)}초에 사라진 뒤 거리로 돌아오지 않았다`);
  return out;
}

test.describe.configure({ timeout: 180_000 });
const VENUE_IDS = ['hall', 'bar', 'cinema', 'gallery', 'cafe'];
for (const [view, W, H] of [
  ['데스크톱', 1280, 800],
  ['휴대폰 세로', 390, 844],
]) {
  for (const scene of ['direct', 'walk']) {
    test(`${view}: 건물 앞에 서면 거리의 사람이 포스터·명판·입간판·문을 가리지 않는다(${scene === 'direct' ? '주소로 바로' : '광장에서 걸어 와'})`, async ({ page, isMobile }) => {
      test.skip(isMobile, '화면 크기를 직접 정해 데스크톱 프로젝트에서 한 번');
      await page.setContent('<!doctype html><meta charset="utf-8"><title>cover lab</title>');
      await page.addScriptTag({ content: await bundle() });
      const all = [];
      // 높음·낮음(사람 수가 다르다), 그리고 빠른 기기(30fps)와 느린 기기(20fps, 거리 화면의 dt 상한 0.05초)
      for (const venue of VENUE_IDS)
        for (const high of [true, false])
          for (const dt of [1 / 30, 0.05]) {
            const hits = await page.evaluate(simulate, { venue, W, H, high, scene, dt });
            all.push(...hits.map((h) => `${venue}${high ? '' : '(낮음)'} ${Math.round(1 / dt)}fps ${h}`));
          }
      expect(all).toEqual([]);
    });
  }
}

test('건물 앞에 섰을 때 그 문을 막 나오던 사람은 도로 들어가 사라지고, 카메라를 그대로 두어도 다른 들머리에서 다시 나온다(#140 리뷰)', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 프로젝트에서 한 번');
  await page.setContent('<!doctype html><meta charset="utf-8"><title>doorway lab</title>');
  await page.addScriptTag({ content: await bundle() });
  const all = [];
  for (const venue of VENUE_IDS)
    for (const high of [true, false])
      for (const dt of [1 / 30, 0.05]) {
        const res = await page.evaluate(doorway, { venue, high, dt });
        all.push(...res.map((r) => `${high ? '' : '(낮음) '}${Math.round(1 / dt)}fps ${r}`));
      }
  expect(all).toEqual([]);
});

test('서 있는 머무는 사람은 오락기·안내판·가로등 같은 것 안에 서지 않는다(#140 리뷰)', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 프로젝트에서 한 번');
  await page.setContent('<!doctype html><meta charset="utf-8"><title>stay lab</title>');
  await page.addScriptTag({ content: await bundle() });
  const bad = await page.evaluate(() => {
    const { THREE, Crowd, OBSTACLES } = Lab;
    const out = [];
    for (const high of [true, false]) {
      const crowd = new Crowd({ high, blob: new THREE.MeshBasicMaterial() });
      for (const p of crowd.people) {
        // 벤치·나무 둘레 벤치에 앉은 사람은 그 위에 앉는 자리다
        if (p.walker || !p.on || p.seat !== null) continue;
        for (const o of OBSTACLES) {
          const d = Math.hypot(p.x - o.x, p.z - o.z);
          if (d < o.r) out.push(`${high ? '' : '(낮음) '}#${p.i} ${p.act} (${p.x.toFixed(2)}, ${p.z.toFixed(2)})가 (${o.x.toFixed(2)}, ${o.z.toFixed(2)}) 반지름 ${o.r} 안(${d.toFixed(2)}m)`);
        }
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
});
