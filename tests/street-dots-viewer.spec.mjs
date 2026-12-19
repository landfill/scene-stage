import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { caps } from '../src/street/keycaps.ts';

test('네 캐릭터와 공통 부품은 회전할 때도 카메라 안에 들어온다', { tag: '@unit' }, () => {
  for (const name of ['switch', ...caps.map(cap => cap.id)]) {
    const file = new URL('../public/street/dots/' + name + '.mesh', import.meta.url);
    const mesh = gunzipSync(readFileSync(file));
    expect(mesh.toString('ascii', 0, 4)).toBe('DOT1');
    const count = mesh.readUInt32LE(4);
    const solid = mesh.readUInt32LE(8), glass = mesh.readUInt32LE(12);
    expect(glass > 0).toBe(name === 'switch');
    expect(solid).toBeGreaterThan(0);
    const start = 16 + 15 * count + count % 2;
    expect(mesh.length).toBe(start + 2 * (solid + glass));
    let radius = 0, maxIndex = 0;
    for (let i = 16; i < 16 + count * 6; i += 6)
      radius = Math.max(radius, Math.hypot(mesh.readInt16LE(i), mesh.readInt16LE(i + 2), mesh.readInt16LE(i + 4)));
    for (let i = start; i < mesh.length; i += 2) maxIndex = Math.max(maxIndex, mesh.readUInt16LE(i));
    expect(maxIndex).toBeLessThan(count);
    // Orthographic half-height is 2.2. A sphere around the pivot bounds every orientation.
    expect(radius / 10000).toBeLessThan(2.2);
  }
});

async function rotate(page, isMobile, stage) {
  const { x, y, width, height } = await stage.boundingBox();
  const cx = x + width / 2, cy = y + height / 2;
  if (isMobile) {
    const session = await page.context().newCDPSession(page);
    const touch = (type, dx, dy) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx + dx, y: cy + dy }],
    });
    await touch('touchStart', -60, -28);
    for (let i = 1; i <= 8; i++) await touch('touchMove', -60 + i * 15, -28 + i * 7);
    await touch('touchEnd');
    await session.detach();
  } else {
    await page.mouse.move(cx - 60, cy - 28);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 28, { steps: 8 });
    await page.mouse.up();
  }
}

test('거리에서 내 키캡 회전·복귀·교체와 정지, 로딩 실패 시 정면과 사선 보기', async ({ page, isMobile }) => {
  test.setTimeout(210_000);
  const requests = [];
  page.on('request', req => {
    if (req.url().endsWith('.mesh')) requests.push(req.url().split('/').pop());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('ss-dots-v1', JSON.stringify({
      jojo: 1, alfred: 1, todd: 1, latest: 'jojo', first: { jojo: '2026-12-19' }, lastDay: '2026-12-19',
    }));
    window.modelDraws = 0;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      if (this.canvas.className === 'dots-model') window.modelDraws++;
      return draw.apply(this, args);
    };
  });
  await page.goto('/?npc=0');
  const street = page.locator('#street');
  await expect(street).toHaveAttribute('data-ready', '1', { timeout: 120_000 });
  expect(requests).toEqual([]);
  const state = () => street.evaluate(s => [s.dataset.x, s.dataset.z, s.dataset.yaw, localStorage.getItem('ss-dots-v1')]);
  const before = await state();
  const stage = page.locator('.dots-stage');
  const canvas = stage.locator('canvas');
  const open = async () => {
    await page.locator('.st-collection').click({ timeout: 30000 });
    await expect(stage).toHaveAttribute('data-view', '3d', { timeout: 15000 });
  };
  await open();
  expect(requests.sort()).toEqual(['jojo.mesh', 'switch.mesh']);
  await expect(page.locator('[data-cap=felipe]')).toBeDisabled();
  // The 44px buttons overlap the transparent border on narrow screens.
  // Exclude their hover feedback when comparing the actual model pixels.
  const snapshot = () => canvas.screenshot({ style: '.dots-orbit { opacity:0 !important }' });
  const initial = await snapshot();
  await rotate(page, isMobile, stage);
  await expect(stage).not.toHaveAttribute('data-drag', '1');
  const turned = await snapshot();
  expect(turned.equals(initial)).toBe(false);
  const draws = await page.evaluate(() => window.modelDraws);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => window.modelDraws)).toBe(draws);
  await page.keyboard.press('Home');
  expect((await snapshot()).equals(initial)).toBe(true);
  await page.keyboard.press('ArrowDown');
  expect((await snapshot()).equals(initial)).toBe(false);
  await page.locator('.dots-reset').click();
  expect((await snapshot()).equals(initial)).toBe(true);
  await page.locator('.dots-right').click();
  expect((await snapshot()).equals(initial)).toBe(false);
  await page.locator('.dots-left').click();
  expect((await snapshot()).equals(initial)).toBe(true);
  // A slow response must never show the previous character under the new still.
  let resume;
  const paused = new Promise(resolve => { resume = resolve; });
  await page.route('**/alfred.mesh', async route => { await paused; await route.continue(); }, { times: 1 });
  await page.locator('[data-cap=alfred]').click();
  try {
    await expect(stage).toHaveAttribute('data-view', 'loading');
    await expect(canvas).toHaveCSS('opacity', '0');
    await expect(stage.locator('.dots-prize')).toHaveAttribute('alt', '알프레드 키캡 사선');
  } finally { resume(); }
  await expect(stage).toHaveAttribute('data-view', '3d');
  await expect(canvas).toHaveCSS('opacity', '1');
  for (const id of ['jojo', 'alfred']) {
    await page.locator('[data-cap=' + id + ']').click();
    await expect(stage).toHaveAttribute('data-view', '3d');
    await expect(canvas).toHaveCount(1);
  }
  expect(requests).toEqual(['jojo.mesh', 'switch.mesh', 'alfred.mesh']);
  expect(await state()).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(canvas).toHaveCount(0);
  await open();
  await page.route('**/todd.mesh', route => route.abort());
  await page.locator('[data-cap=todd]').click();
  await expect(stage).toHaveAttribute('data-view', 'still');
  await expect(canvas).toHaveCount(0);
  await expect(stage.locator('.dots-prize')).toHaveAttribute('alt', '토드 키캡 사선');
  await page.getByRole('button', { name: '정면 보기' }).click();
  await expect(stage.locator('.dots-prize')).toHaveAttribute('alt', '토드 키캡 정면');
  await page.locator('[data-cap=jojo]').click();
  await expect(stage).toHaveAttribute('data-view', '3d');
  await page.goBack();
  await expect(canvas).toHaveCount(0);
  await expect(page.locator('.dots')).toBeHidden();
  expect(await state()).toEqual(before);
});
