import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { caps } from '../src/street/keycaps.ts';

test('네 캐릭터와 공통 부품은 회전할 때도 카메라 안에 들어온다', { tag: '@unit' }, () => {
  for (const name of ['switch-v2', ...caps.map(cap => cap.id)]) {
    const file = new URL('../public/street/dots/' + name + '.mesh', import.meta.url);
    const mesh = gunzipSync(readFileSync(file));
    const weighted = name === 'switch-v2';
    expect(mesh.toString('ascii', 0, 4)).toBe(weighted ? 'DOT2' : 'DOT1');
    const count = mesh.readUInt32LE(4);
    const solid = mesh.readUInt32LE(8), glass = mesh.readUInt32LE(12);
    expect(glass > 0).toBe(weighted);
    expect(solid).toBeGreaterThan(0);
    const start = 16 + (weighted ? 16 * count : 15 * count + count % 2);
    expect(mesh.length).toBe(start + 2 * (solid + glass));
    if (weighted) {
      const weights = mesh.subarray(start - count, start);
      // The housing stays fixed, the skirt and clip move, and coils shorten gradually.
      const housing = mesh.subarray(start + solid * 2);
      const fixed = new Set(), moving = new Set();
      for (let i = 0; i < housing.length; i += 2)
        fixed.add(weights[housing.readUInt16LE(i)]);
      expect(new Set(weights).size).toBeGreaterThan(50);
      for (let i = 0; i < count; i++) {
        const y = mesh.readInt16LE(18 + 6 * i);
        if (y > -4700) moving.add(weights[i]);
        if (y < -15000) fixed.add(weights[i]);
      }
      expect([...fixed]).toEqual([0]);
      expect([...moving]).toEqual([255]);
    }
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

// Use native touch on the mobile project, including cancellation and leaving a button.
async function checkPress(page, isMobile, stage, snapshot) {
  const key = page.getByRole('button', { name: '키캡 누르기' });
  const session = isMobile && await page.context().newCDPSession(page);
  const touch = (type, x, y) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }],
  });
  const down = async target => {
    const box = await target.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (isMobile) await touch('touchStart', x, y);
    else { await page.mouse.move(x, y); await page.mouse.down(); }
    await expect(key).toHaveAttribute('data-down', '1');
  };
  const up = () => isMobile ? touch('touchEnd') : page.mouse.up();
  const settled = () => page.waitForFunction(() => !document.querySelector('.dots-press[data-down]')
    && window.stroke === 0);
  const pulses = () => page.evaluate(() => window.pulses);
  const sounds = () => page.evaluate(() => window.strikes);
  await expect(key).toBeVisible();
  await expect(key).toHaveText('');
  await expect(page.locator('.dots-note')).toBeHidden();
  const box = await key.boundingBox();
  expect([box.width, box.height]).toEqual([44, 44]);
  expect(await sounds()).toBe(0);
  expect(await pulses()).toEqual([]);

  // Reduced motion keeps the visible depression without the spring oscillation.
  await page.locator('.dots-right').click();
  const turned = await snapshot();
  await down(key);
  await page.waitForFunction(() => window.stroke > 0);
  expect((await snapshot()).equals(turned)).toBe(false);
  if (isMobile) await touch('touchMove', 5, 5);
  else await page.mouse.move(5, 5);
  await up();
  await settled();
  expect((await snapshot()).equals(turned)).toBe(true);
  expect(await pulses()).toEqual([]);
  expect(await sounds()).toBe(2);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await rotate(page, isMobile, stage);
  expect(await pulses()).toEqual([]);
  expect(await sounds()).toBe(2);
  await page.locator('.dots-reset').click();
  for (const target of [stage, key, key]) {
    if (isMobile) await target.tap();
    else await target.click();
    await settled();
  }
  expect(await sounds()).toBe(8);
  expect((await pulses()).length).toBe(isMobile ? 3 : 0);
  await down(stage);
  if (isMobile) await touch('touchCancel');
  else await up();
  await settled();
  await key.focus();
  for (const k of ['Enter', 'Space']) {
    const before = await sounds();
    await page.keyboard.down(k);
    await page.keyboard.down(k);
    await expect(key).toHaveAttribute('data-down', '1');
    await page.keyboard.up(k);
    await settled();
    expect(await sounds()).toBe(before + 2);
  }
  const count = await sounds();
  await page.keyboard.down('Space');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('Space');
  await settled();
  expect(await sounds()).toBe(count + 1);
  if (session) await session.detach();
}

test('거리에서 내 키캡 회전·타건·복귀·교체와 정지, 로딩 실패 시 정면과 사선 보기', async ({ page, isMobile }) => {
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
    window.pulses = [];
    window.strikes = 0;
    navigator.vibrate = ms => { window.pulses.push(ms); return true; };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (document.querySelector('.dots-stage[data-view="3d"]') && !this.loop) window.strikes++;
      return start.apply(this, args);
    };
    const gl = WebGL2RenderingContext.prototype;
    const names = new WeakMap();
    const uniform = gl.getUniformLocation;
    gl.getUniformLocation = function (program, name) {
      const location = uniform.call(this, program, name);
      if (location && this.canvas.className === 'dots-model') names.set(location, name);
      return location;
    };
    const set = gl.uniform1f;
    gl.uniform1f = function (loc, x) {
      if (names.get(loc) === 'stroke') window.stroke = x;
      return set.call(this, loc, x);
    };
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
  const open = () => page.locator('.st-collection').click({ timeout: 30000 });
  // Freeze loading both on first open and on a switch so even a fast local
  // response cannot hide a jump from the poster to the interactive model.
  async function checkPreview(id, select) {
    let resume;
    const paused = new Promise(resolve => { resume = resolve; });
    await page.route('**/' + id + '.mesh', async route => { await paused; await route.continue(); }, { times: 1 });
    const preview = stage.locator('.dots-prize');
    let bounds;
    try {
      await select();
      await expect(stage).toHaveAttribute('data-view', 'loading');
      await expect(preview).toHaveAttribute('src', '/street/dots/' + id + '-preview.webp');
      await expect(preview).toHaveAttribute('alt', caps.find(c => c.id === id).name + ' 키캡 사선');
      await expect(preview).toBeVisible();
      await expect(preview).toHaveJSProperty('naturalWidth', 560);
      await expect(canvas).toHaveCSS('opacity', '0');
      bounds = await preview.boundingBox();
    } finally { resume(); }
    await expect(stage).toHaveAttribute('data-view', '3d', { timeout: 15000 });
    await expect(preview).toBeHidden();
    await expect(canvas).toHaveCSS('opacity', '1');
    expect(await canvas.boundingBox()).toEqual(bounds);
  }
  await checkPreview('jojo', open);
  expect(requests.sort()).toEqual(['jojo.mesh', 'switch-v2.mesh']);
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
  await checkPress(page, isMobile, stage, snapshot);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await checkPreview('alfred', () => page.locator('[data-cap=alfred]').click());
  for (const id of ['jojo', 'alfred']) {
    await page.locator('[data-cap=' + id + ']').click();
    await expect(stage).toHaveAttribute('data-view', '3d');
    await expect(canvas).toHaveCount(1);
  }
  expect(requests).toEqual(['jojo.mesh', 'switch-v2.mesh', 'alfred.mesh']);
  expect(await state()).toEqual(before);
  const press = page.locator('.dots-press');
  await press.focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('Escape');
  await expect(canvas).toHaveCount(0);
  await page.keyboard.up('Space');
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false');
  // A 176px stage at the desktop 1.7x minimum requests exactly 300px, the
  // default width of a newly created (non-square) HTML canvas.
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 641 });
  // A missing preview must not prevent the real model from opening.
  await page.route('**/jojo-preview.webp', route => route.abort());
  await open();
  await expect(stage).toHaveAttribute('data-view', '3d', { timeout: 15000 });
  if (!isMobile) expect(await canvas.evaluate(c => [c.width, c.height])).toEqual([300, 300]);
  await expect(press).not.toHaveAttribute('data-down', '1');
  const muted = await page.evaluate(() => window.strikes);
  await press.focus();
  await page.keyboard.down('Enter');
  await page.waitForFunction(() => window.stroke > 0);
  await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.stroke === 0);
  expect(await page.evaluate(() => window.strikes)).toBe(muted);
  await page.route('**/todd.mesh', route => route.abort());
  await page.locator('[data-cap=todd]').click();
  await expect(stage).toHaveAttribute('data-view', 'still');
  await expect(canvas).toHaveCount(0);
  await expect(page.locator('.dots-press')).toBeHidden();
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
