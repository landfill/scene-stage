import { expect, test } from '@playwright/test';
import {
  CABINETS, GUGU_CABINET, MACHINES, OBSTACLES, arcadePath, cabinetPose, inspectPose, onFacade, readCabinet, route, venueById, walkable,
} from '../src/street/layout.ts';

const PATH = arcadePath('jongno-gugu');
const options = '?q=low&npc=0';
const street = (page) => page.locator('#street');
const machine = (page) => page.locator('.cabinet[data-game=jongno-gugu]');
const arcade = (page) => page.getByRole('dialog', { name: '종로 구구주의보' });
const ready = (page) => arcade(page).locator('.gugu.ready');

test.describe.configure({ timeout: 120_000 });

async function open(page, path) {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}

test('광장에서 화면이 보이고, 앞자리로 걸어갈 수 있고, 피아노홀 포스터를 가리지 않는다', { tag: '@unit' }, () => {
  const c = GUGU_CABINET, pose = cabinetPose(c);
  expect(MACHINES).toEqual([...CABINETS, c]);
  expect(walkable(c.x, c.z)).toBe(false);
  expect(walkable(pose.x, pose.z)).toBe(true);
  // 들머리 길 끝에서 광장을 볼 때 화면이 거의 정면이다
  const dx = 0 - c.x, dz = -2 - c.z;
  expect((dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / Math.hypot(dx, dz)).toBeGreaterThan(0.95);
  for (const [x, z] of [[0.3, 29], [0, -2], [-9.8, -12], [10.8, -12], [0, -13.4]]) {
    let from = { x, z };
    for (const to of route(x, z, pose.x, pose.z)) {
      const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.1);
      for (let i = 1; i <= n; i++) {
        const p = { x: from.x + ((to.x - from.x) * i) / n, z: from.z + ((to.z - from.z) * i) / n };
        expect(walkable(p.x, p.z), `(${x}, ${z})에서 오는 길 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`).toBe(true);
      }
      from = to;
    }
  }
  const hall = venueById('hall');
  for (const [fov, aspect] of [[50, 1.6], [50, 1.25], [58, 1], [58, 0.81], [68, 0.75], [68, 390 / 844]]) {
    for (const s of hall.posters) {
      const eye = inspectPose(hall, s, fov, aspect), wall = onFacade(hall, s.u, 0);
      const vx = wall.x - eye.x, vz = wall.z - eye.z;
      const t = Math.max(0, Math.min(1, ((c.x - eye.x) * vx + (c.z - eye.z) * vz) / (vx * vx + vz * vz)));
      expect(Math.hypot(eye.x + vx * t - c.x, eye.z + vz * t - c.z), `포스터 u=${s.u} 화각 ${fov} 비율 ${aspect}`).toBeGreaterThan(s.w / 2 + 0.55);
    }
  }
  for (const o of OBSTACLES) if (o.x !== c.x || o.z !== c.z) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(o.r + 0.55);
});

test('주소는 게임마다 나뉘고 StepChase의 건물 표시는 그대로다', { tag: '@unit' }, () => {
  expect(PATH).toBe('/games/jongno-gugu');
  for (const path of [PATH, PATH + '/', PATH + '/play']) expect(readCabinet(path)).toBe(GUGU_CABINET);
  expect(readCabinet('/games/stepchase')).toBe(CABINETS[0]);
  expect(readCabinet('/games/stepchase/play', '?at=hall')).toMatchObject({ game: 'stepchase', venue: 'hall' });
  expect(readCabinet('/games/stepchase', '?at=없는-건물')).toBe(CABINETS[0]);
  expect(readCabinet('/games/없는-게임')).toBe(null);
  expect(readCabinet('/piano-hall')).toBe(null);
});

test('오락기를 눌러 달리고, 나오면 소리와 화면을 정리하고 같은 자리로 돌아온다', async ({ page, isMobile, baseURL }) => {
  const errors = [], external = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => { if (!/^(data|blob):/.test(request.url()) && !request.url().startsWith(`${baseURL}/`)) external.push(request.url()); });
  await page.addInitScript(() => {
    window.audioContexts = 0;
    window.AudioContext = new Proxy(window.AudioContext, { construct(target, args) { window.audioContexts++; return Reflect.construct(target, args); } });
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = get.call(this, type, ...args);
      if (this.id === 'c' && type === 'webgl2') window.gameGL = ctx;
      return ctx;
    };
  });
  const press = (locator) => (isMobile ? locator.tap() : locator.click());
  await open(page, PATH + options);
  const { x, z } = await street(page).evaluate((el) => ({ x: +el.dataset.x, z: +el.dataset.z }));
  expect(Math.hypot(x - cabinetPose(GUGU_CABINET).x, z - cabinetPose(GUGU_CABINET).z)).toBeLessThan(0.1);
  await press(machine(page));
  await expect(page).toHaveURL(new RegExp(`${PATH}/play\\?q=low&npc=0$`));
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await expect(street(page)).toHaveAttribute('data-render', 'off');

  await press(arcade(page).locator('#go'));
  await press(arcade(page).locator('.pc[data-s=f]'));
  const dist = arcade(page).locator('#dist');
  await expect.poll(async () => parseInt(await dist.textContent()), { timeout: 60_000 }).toBeLessThan(296);
  expect(await page.evaluate(() => window.audioContexts)).toBe(1);
  if (!isMobile) {
    // 고른 단추가 사라진 뒤에도 키가 게임으로 들어간다
    await page.keyboard.press('p');
    await expect(arcade(page).locator('#pop h2')).toHaveText('잠깐 멈춤');
    await expect(arcade(page).locator('#cls')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(arcade(page).locator('#pop')).toBeHidden();
  }

  if (isMobile) await arcade(page).getByRole('button', { name: '거리로 나가기' }).tap();
  else await page.keyboard.press('Escape');
  await expect(arcade(page)).toHaveCount(0);
  await expect(street(page)).toHaveAttribute('data-render', 'on');
  await expect(machine(page)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${PATH}\\?q=low&npc=0$`));
  await expect.poll(() => page.evaluate(() => window.gameGL.isContextLost())).toBe(true);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('안내 창과 인물 고르기에서 Esc는 한 걸음만 물러나고, 받는 도중에 나가도 오류가 없다', async ({ page, isMobile }) => {
  test.skip(isMobile, '키보드 조작');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await open(page, PATH + options);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/jongno-gugu/world.json', async (r) => { await gate; await r.continue().catch(() => {}); });
  await machine(page).click();
  await expect(arcade(page).locator('#load')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(arcade(page)).toHaveCount(0);
  release();
  await page.unroute('**/jongno-gugu/world.json');

  await page.keyboard.press('Enter');
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  await arcade(page).locator('#how').click();
  await expect(arcade(page).locator('#pop h2')).toHaveText('조작법');
  await page.keyboard.press('Escape');
  await expect(arcade(page).locator('#pop')).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(arcade(page).locator('.gugu')).toHaveAttribute('data-m', 'pick');
  await page.keyboard.press('Escape');
  await expect(arcade(page).locator('.gugu')).toHaveAttribute('data-m', 'title');
  await page.keyboard.press('Escape');
  await expect(arcade(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('프로그램에서 찾아 바로 켤 수 있다', async ({ page }) => {
  await open(page, '/' + options);
  await page.locator('.st-find').click();
  const list = page.locator('.st-program');
  await list.getByRole('searchbox').fill('구구');
  await expect(list.locator('[data-play]')).toHaveCount(1);
  await list.locator('[data-play=jongno-gugu]').click();
  await expect(arcade(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${PATH}/play\\?q=low&npc=0$`));
  await page.goBack();
  await expect(arcade(page)).toHaveCount(0);
  const [x, z] = await street(page).evaluate((el) => [+el.dataset.x, +el.dataset.z]);
  expect(Math.hypot(x - cabinetPose(GUGU_CABINET).x, z - cabinetPose(GUGU_CABINET).z)).toBeLessThan(0.1);
});

test('WebGL 2가 없는 거리에서는 프로그램에 내지 않고, 주소로 들어오면 켤 수 없다고 알린다', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) { return kind === 'webgl2' ? null : get.call(this, kind, ...args); };
  });
  await page.goto(PATH + '/play');
  await expect(street(page)).toHaveAttribute('data-quality', '2d');
  await expect(street(page)).toHaveAttribute('data-ready', '1');
  const front = page.locator('.still-front');
  await expect(front.locator('h1')).toHaveText('종로 구구주의보');
  await expect(front.locator('p')).toContainText('이 브라우저에서는 켤 수 없어요');
  await expect(front.locator('#enter')).toBeHidden();
  await front.locator('.still-list').click();
  const list = page.locator('.st-program');
  await expect(list.locator('[data-play=stepchase]')).toBeVisible();
  await expect(list.locator('[data-play=jongno-gugu]')).toHaveCount(0);
  await list.locator('[data-play=stepchase]').click();
  await expect(page.locator('#arcade .stepchase')).toBeVisible();
  await page.goBack();
  await expect(front.locator('#enter')).toBeVisible();
});
