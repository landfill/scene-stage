// 건물 안의 다른 층(#46): 24번가 극장 1층 객석 ↔ 2층 영사실.
// 작품은 멈추거나 다시 올리지 않고 방만 바뀐다. 주소에는 ?floor=2가 붙고, 뒤로 가기·Esc 한 번이면 건물 앞이다.
import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import { BOOTH, filmRadii } from '../src/street/booth.ts';
import { VENUES, floorName, readFloor, venueById } from '../src/street/layout.ts';
import { Room, buildRoom } from '../src/street/rooms.ts';

const street = (page) => page.locator('#street');
const venue = (page) => page.locator('#venue');
const floorButton = (page) => page.locator('#venue .v-floor');

/** 텍스처 없이 방만 짓는다(배치와 움직임 계산용) */
function booth() {
  const names = ['brick', 'concrete', 'corten', 'wood', 'steel', 'bronze', 'glass', 'lamp', 'ceiling', 'haze', 'pool', 'wash', 'down'];
  const mats = Object.fromEntries(names.map((n) => [n, new THREE.MeshBasicMaterial()]));
  return buildRoom('cinema', { mats, env: null, exit: new THREE.Texture() }, 2);
}

test('층 주소와 이름: 있는 층만 읽고, 나머지는 1층', { tag: '@unit' }, () => {
  const cinema = venueById('cinema');
  expect(readFloor(cinema, '?floor=2')).toBe(2);
  expect(readFloor(cinema, '?q=low&floor=2')).toBe(2);
  for (const q of ['', '?floor=', '?floor=1', '?floor=3', '?floor=-1', '?floor=x', '?floor=2.5']) expect(readFloor(cinema, q), q).toBe(1);
  expect(readFloor(venueById('hall'), '?floor=2')).toBe(1);
  expect(readFloor(null, '?floor=2')).toBe(1);
  expect(floorName(cinema.floors[0])).toBe('2층 영사실');
  expect(floorName({ level: -1, name: '클럽' })).toBe('지하 1층 클럽');
  // 적어 둔 층은 모두 방이 있다
  expect(VENUES.flatMap((v) => (v.floors ?? []).map((f) => `${v.id}:${f.level}`))).toEqual(['cinema:2']);
  expect(booth().floor).toBe(2);
  expect(buildRoom('hall', {}, 2)).toBeNull();
});

test('영사실: 어느 화면 비율에서도 스크린이 반듯한 직사각형으로 관람 창 안에 다 들어온다', { tag: '@unit' }, async () => {
  const room = booth();
  await room.arrive(true);
  const { view, floor, front, thick } = BOOTH;
  for (const aspect of [320 / 640, 390 / 844, 820 / 1180, 1, 4 / 3, 1440 / 900, 844 / 390, 21 / 9]) {
    room.resize(aspect);
    room.camera.updateMatrixWorld();
    const at = (p) => p.clone().project(room.camera);
    const [bl, br, tr, tl] = room.screen.map(at);
    for (const [a, b] of [[bl.y, br.y], [tl.y, tr.y], [bl.x, tl.x], [br.x, tr.x]]) expect(a).toBeCloseTo(b, 6);
    expect(((br.x - bl.x) * aspect) / (tl.y - bl.y)).toBeCloseTo(16 / 9, 4);
    // 화면 안에
    for (const v of [bl.x, br.x, bl.y, tl.y]) expect(Math.abs(v), `${aspect}`).toBeLessThan(0.98);
    // 창의 앞뒤 모서리 안에: 작품 화면(DOM)은 늘 맨 위에 그려지므로 벽이나 창턱에 걸치면 떠 보인다
    for (const z of [front, front - thick]) {
      const lo = at(new THREE.Vector3(view.x - view.w / 2, floor + view.y, z));
      const hi = at(new THREE.Vector3(view.x + view.w / 2, floor + view.y + view.h, z));
      expect(lo.x, `${aspect}`).toBeLessThan(bl.x);
      expect(lo.y, `${aspect}`).toBeLessThan(bl.y);
      expect(hi.x, `${aspect}`).toBeGreaterThan(tr.x);
      expect(hi.y, `${aspect}`).toBeGreaterThan(tr.y);
    }
  }
  room.dispose();
});

test('영사기 릴: 필름은 상영한 만큼 옮겨 감기고, 상영할 때만 돌며, 멈추면 잦아들어 선다', { tag: '@unit' }, async () => {
  const { min, max } = BOOTH.reel;
  expect(filmRadii(0)).toEqual({ supply: max, takeup: min });
  expect(filmRadii(1)).toEqual({ supply: min, takeup: max });
  const area = ({ supply, takeup }) => supply ** 2 + takeup ** 2;
  for (const p of [0.1, 0.5, 0.83]) expect(area(filmRadii(p))).toBeCloseTo(area(filmRadii(0)), 10);
  expect(filmRadii(-1)).toEqual(filmRadii(0));
  expect(filmRadii(2)).toEqual(filmRadii(1));

  const spin = (room) => room.scene.children.filter((o) => o.isGroup).map((o) => o.rotation.x);
  const run = (room, seconds) => {
    let busy = false;
    for (let t = 0; t < seconds; t += 0.05) busy = room.update(0.05);
    return busy;
  };
  const moving = booth();
  const from = booth();
  await from.arrive(true);
  void moving.arrive(false, { phase: 'playing', from });
  run(moving, 3);
  const a = spin(moving);
  run(moving, 1);
  const b = spin(moving);
  expect(b[0]).toBeGreaterThan(a[0]);
  // 처음에는 아래 릴이 얇아 더 빨리 돈다
  expect(b[1] - a[1]).toBeGreaterThan(b[0] - a[0]);
  // 상영 중에는 다시 그릴 것이 늘 있지만, 프레임마다 그려야 하는 '움직이는 중'은 아니다
  moving.needsRender = false;
  expect(moving.update(0.05)).toBe(false);
  expect(moving.needsRender).toBe(true);
  moving.setPhase('paused');
  expect(moving.update(0.05)).toBe(true);
  expect(run(moving, 4)).toBe(false);
  const stopped = spin(moving);
  moving.needsRender = false;
  run(moving, 1);
  expect(spin(moving)).toEqual(stopped);
  expect(moving.needsRender).toBe(false);

  // 객석에서 보던 만큼 감긴 채로 올라온다
  const hall = new Room('cinema', {
    scene: new THREE.Scene(), entry: { pos: new THREE.Vector3(), yaw: 0 }, S: { w: 4, h: 2, cx: 0, cy: 1, z: 0 }, eyeAt: () => 1, zMax: 12, fill: [0.8, 0.9],
    levels: { staged: 0.3, playing: 0.1, paused: 0.5 }, house: [], stage: [], beams: [],
    screenMat: new THREE.MeshBasicMaterial(), screenLight: new THREE.RectAreaLight(), screenK: 2,
  });
  hall.needsRender = false;
  hall.setProgress(0.7);
  expect(hall.needsRender).toBe(false);
  const later = booth();
  void later.arrive(true, { phase: 'paused', from: hall });
  const films = later.scene.children.filter((o) => o.isGroup).map((o) => o.children[1].scale.y);
  expect(films[0]).toBeCloseTo(filmRadii(0.7).supply, 6);
  expect(films[1]).toBeCloseTo(filmRadii(0.7).takeup, 6);

  // 상영 도중 움직임 줄이기를 켜면 그 자리에서 서고, 감긴 양은 계속 바뀐다. 다시 끄면 돈다
  const switched = booth();
  void switched.arrive(false, { phase: 'playing', from });
  run(switched, 3);
  switched.setMotion(false);
  const held = spin(switched);
  const wound = () => switched.scene.children.filter((o) => o.isGroup).map((o) => o.children[1].scale.y);
  const thick = wound();
  switched.setProgress(0.4);
  run(switched, 1);
  expect(spin(switched)).toEqual(held);
  expect(wound()[0]).toBeLessThan(thick[0]);
  expect(wound()[1]).toBeGreaterThan(thick[1]);
  switched.setMotion(true);
  run(switched, 1);
  expect(spin(switched)[0]).toBeGreaterThan(held[0]);

  // 움직임 줄이기: 돌지는 않고 감긴 양만 바뀐다
  const calm = booth();
  await calm.arrive(true, { phase: 'playing', from });
  const still = spin(calm);
  run(calm, 2);
  expect(spin(calm)).toEqual(still);
  calm.needsRender = false;
  calm.setProgress(0.5);
  expect(calm.needsRender).toBe(true);
});

async function enter(page, path) {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  await expect(venue(page)).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
}
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const now = async (page) => seconds(await page.locator('#venue .v-now').textContent());

test.describe('극장 층 이동', () => {
  test.describe.configure({ timeout: 240_000 });

  test('상영을 끊지 않고 영사실로 올라갔다 내려오고, 링크에 층이 담기며, Esc 한 번으로 건물 앞에 선다', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => void window.__copied.push(t) } });
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, '/works/1917?q=low&npc=0');
    await expect(floorButton(page)).toHaveAccessibleName('2층 영사실로 올라가기');
    await page.evaluate(() => (window.__film = document.querySelector('#venue .v-host').firstElementChild));
    const entries = await page.evaluate(() => history.length);
    const before = await now(page);

    await floorButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(venue(page)).toHaveAttribute('data-floor', '2');
    await expect(venue(page)).not.toHaveAttribute('data-moving', '1');
    await expect(page).toHaveURL(/\/works\/1917\/play\?.*floor=2$/);
    await expect(page.locator('#venue .v-title')).toContainText('2층 영사실');
    await expect(floorButton(page)).toHaveAccessibleName('1층 객석으로 내려가기');
    await expect(floorButton(page)).toBeFocused();
    // 같은 작품이 멈추지 않고 이어진다
    expect(await page.evaluate(() => window.__film === document.querySelector('#venue .v-host').firstElementChild)).toBe(true);
    await expect(venue(page)).toHaveAttribute('data-phase', 'playing');
    await expect.poll(() => now(page), { timeout: 20_000 }).toBeGreaterThan(before);
    expect(await page.evaluate(() => history.length)).toBe(entries);
    // 작품 화면이 화면 안에 다 보이고 조작 줄과 겹치지 않는다
    const frame = await page.locator('#venue .v-frame').boundingBox();
    const bar = await page.locator('#venue .v-bar').boundingBox();
    const size = page.viewportSize();
    expect(frame.x).toBeGreaterThan(0);
    expect(frame.x + frame.width).toBeLessThan(size.width);
    expect(frame.y).toBeGreaterThan(0);
    expect(frame.y + frame.height).toBeLessThan(bar.y);

    await page.locator('#venue .v-link').click();
    expect(await page.evaluate(() => window.__copied.at(-1))).toMatch(/\/works\/1917\/play\?t=\d+&floor=2$/);

    await page.keyboard.press('u');
    await expect(venue(page)).not.toHaveAttribute('data-floor', '2');
    await expect(page).toHaveURL(/\/works\/1917\/play\?(?!.*floor)/);
    await expect(page.locator('#venue .v-title')).not.toContainText('영사실');
    await page.keyboard.press('u');
    await expect(venue(page)).toHaveAttribute('data-floor', '2');
    await expect(venue(page)).not.toHaveAttribute('data-moving', '1');

    await page.keyboard.press('Escape');
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(page).toHaveURL(/\/works\/1917\?(?!.*floor)/);
    await expect(venue(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('층 링크로 오면 입장 버튼이 그 층을 알리고 바로 영사실로 들어간다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/works/1917/play?floor=2&q=low&npc=0');
    await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    await expect(page).toHaveURL(/\/works\/1917\?(?!.*floor)/);
    await expect(page.locator('#enter')).toContainText('2층 영사실에서');
    await page.locator('#enter').click();
    await expect(venue(page)).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
    await expect(venue(page)).toHaveAttribute('data-floor', '2');
    await expect(page).toHaveURL(/floor=2$/);
    await page.goBack();
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    // 링크의 층은 한 번만 쓴다
    await expect(page.locator('#enter')).not.toContainText('영사실');
  });

  test('계단을 오르는 중에 나가도 안전하고, 다시 들어가면 1층 객석에서 층 버튼이 그대로 듣는다', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await enter(page, '/works/1917?q=low&npc=0');
    await floorButton(page).click();
    await expect(venue(page)).toHaveAttribute('data-moving', '1');
    await expect(floorButton(page)).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(page).toHaveURL(/\/works\/1917\?(?!.*floor)/);
    await page.waitForTimeout(1500);
    await expect(page.locator('#curtain')).not.toHaveClass(/on/);

    await page.locator('#enter').click();
    await expect(venue(page)).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
    await expect(venue(page)).not.toHaveAttribute('data-floor', '2');
    await expect(venue(page)).not.toHaveAttribute('data-moving', '1');
    await floorButton(page).click();
    await expect(venue(page)).toHaveAttribute('data-floor', '2', { timeout: 30_000 });
    await expect(venue(page)).not.toHaveAttribute('data-moving', '1', { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test('일반 모션으로 오르내려도 작품 화면은 두 자리의 크기로만 바뀐다(뒤돌아 걷는 카메라를 따라 커지지 않는다)', async ({ page }) => {
    await enter(page, '/works/love-affair?q=low&npc=0');
    // 놓인 크기를 하나도 빠뜨리지 않고 적는다
    await page.evaluate(() => {
      const frame = document.querySelector('#venue .v-frame');
      const canvas = frame.querySelector('.v-host canvas');
      const log = (window.__sizes = { frame: [], canvas: 0 });
      const note = () => {
        log.frame.push(`${frame.style.width} ${frame.style.height}`);
        log.canvas = Math.max(log.canvas, canvas.width, canvas.height);
      };
      note();
      new MutationObserver(note).observe(frame, { attributes: true, attributeFilter: ['style'] });
      new MutationObserver(note).observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] });
    });
    const before = await page.evaluate(() => window.__sizes.canvas);
    for (const floor of ['2', null]) {
      await floorButton(page).click();
      await expect(venue(page)).toHaveAttribute('data-moving', '1');
      if (floor) await expect(venue(page)).toHaveAttribute('data-floor', floor, { timeout: 60_000 });
      else await expect(venue(page)).not.toHaveAttribute('data-floor', '2', { timeout: 60_000 });
      await expect(venue(page)).not.toHaveAttribute('data-moving', '1', { timeout: 60_000 });
    }
    const { frame, canvas } = await page.evaluate(() => window.__sizes);
    // 왼쪽·위를 고치는 사이의 중간 기록까지 너비·높이는 두 방의 것뿐이다
    const [widths, heights] = [0, 1].map((i) => new Set(frame.map((s) => s.split(' ')[i])));
    expect(widths.size, [...widths].join(', ')).toBe(2);
    expect(heights.size, [...heights].join(', ')).toBe(2);
    expect(canvas).toBeLessThanOrEqual(before);
  });

  test('다른 영화를 먼저 보고 와도 링크의 장면과 층이 함께 남아 있다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/works/1917/play?t=95&floor=2&q=low&npc=0');
    await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    await expect(page.locator('#enter')).toContainText('1:35 장면부터 · 2층 영사실에서');
    const pick = async (slug) => {
      await page.locator(`.poster[data-work="${slug}"]`).evaluate((b) => b.click());
      await expect(page).toHaveURL(new RegExp(`/works/${slug}\\?`));
      await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 30_000 });
    };
    await pick('love-affair');
    await expect(page.locator('#enter')).not.toContainText('영사실');
    await page.locator('#enter').click();
    await expect(venue(page)).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
    await expect(venue(page)).not.toHaveAttribute('data-floor', '2');
    await page.keyboard.press('Escape');
    await expect(street(page)).toHaveAttribute('data-mode', 'front');

    await pick('1917');
    await expect(page.locator('#enter')).toContainText('1:35 장면부터 · 2층 영사실에서');
    await page.locator('#enter').click();
    await expect(venue(page)).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
    await expect(venue(page)).toHaveAttribute('data-floor', '2');
    await expect(venue(page)).toHaveAttribute('data-from', 'link');
  });

  test('다른 건물에는 층 버튼이 없고, 가장 좁은 휴대폰에서도 극장 조작 줄이 넘치지 않는다', async ({ page, isMobile }) => {
    test.skip(!isMobile, '휴대폰 화면 배치');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, '/works/parting-stone?q=low&npc=0&floor=2');
    await expect(floorButton(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(street(page)).toHaveAttribute('data-mode', 'front');

    await page.setViewportSize({ width: 320, height: 640 });
    await enter(page, '/works/love-affair?q=low&npc=0');
    for (let k = 0; k < 2; k++) {
      const rows = await page.locator('#venue .v-bar > .v-icon, #venue .v-bar > .v-floor, #venue .v-bar > .v-exit').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { mid: Math.round(r.top + r.height / 2), left: r.left, right: r.right };
      }));
      expect(rows).toHaveLength(7);
      expect(new Set(rows.map((r) => r.mid)).size).toBe(1);
      rows.slice(1).forEach((r, i) => expect(r.left).toBeGreaterThanOrEqual(rows[i].right - 0.5));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      if (k) break;
      await floorButton(page).click();
      await expect(venue(page)).toHaveAttribute('data-floor', '2');
      await expect(venue(page)).not.toHaveAttribute('data-moving', '1');
    }
  });
});
