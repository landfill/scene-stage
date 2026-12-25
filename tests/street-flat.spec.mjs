import { expect, test } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl2') return null;
      return original.call(this, kind, ...args);
    };
  });
});

test('2D 거리에서 모든 작품과 두 게임의 나가기는 한 번에 거리로 돌아온다', async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto('/');
  const root = page.locator('#street');
  await expect(root).toHaveAttribute('data-quality', '2d');
  await expect(root).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.st-dock')).toBeHidden();
  await page.locator('.st-find').click();
  await page.locator('.st-dock [data-place=hall]').click();
  await page.locator('.st-visit').click();
  await expect(root).toHaveAttribute('data-at', 'hall');
  await expect(root).toHaveAttribute('data-mode', 'street');
  await page.locator('[data-spot=door]').click();
  await expect(root).toHaveAttribute('data-mode', 'front');
  await page.locator('#back').click();
  await expect(root).toHaveAttribute('data-mode', 'street');
  await expect(root).toHaveAttribute('data-at', 'hall');
  for (const slug of [...works.map(w => w.slug), 'holdem', 'stepchase']) {
    await test.step(slug, async () => {
      await page.locator('.st-find').click();
      await page.locator('[data-play="' + slug + '"]').click();
      if (slug === 'stepchase') {
        await expect(page.locator('#arcade .stepchase canvas')).toBeVisible({ timeout: 30_000 });
        await page.locator('.arcade-top button').click();
      } else {
        const room = page.locator('#venue');
        await expect(room).toBeVisible();
        await expect(room).toHaveAttribute('data-phase', 'playing', { timeout: 40_000 });
        if (slug === 'holdem') await expect(room.locator('.whd')).toBeVisible();
        else await expect(page).toHaveURL('/works/' + slug + '/play');
        await room.locator('.v-exit').click();
      }
      await expect(page.locator('#back')).toBeHidden();
      await expect(root).toHaveAttribute('data-mode', 'street');
      const place = works.find(w => w.slug === slug)?.venue ?? 'cafe';
      await expect(root).toHaveAttribute('data-at', place);
      await expect(page).toHaveURL('/');
      await expect(page.locator('.still-scene')).toBeFocused();
      await expect(page.locator('.st-dock')).toBeHidden();
      await page.keyboard.press('ArrowRight');
      await expect(root).not.toHaveAttribute('data-at', place);
    });
  }
  expect(errors).toEqual([]);
});

test('작품 링크로 입장하면 뒤로가기는 포스터로, 나가기는 거리로 돌아온다', async ({ page }) => {
  await page.goto('/works/parting-stone/play?t=7');
  const street = page.locator('#street');
  await page.locator('#enter').click();
  await expect(street).toHaveAttribute('data-mode', 'venue');
  await page.goBack();
  await expect(street).toHaveAttribute('data-mode', 'front');
  await expect(page).toHaveURL('/works/parting-stone');
  await page.locator('#enter').click();
  await page.locator('.v-exit').click();
  await expect(street).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL('/');
  await expect(street).toHaveAttribute('data-at', 'gallery');
  await expect(page.locator('.still-images [data-view=gallery]')).toBeVisible();
  await expect(page.locator('.still-scene')).toBeFocused();
  await page.locator('[data-step="1"]').click();
  await expect(street).toHaveAttribute('data-at', 'bar');
  await expect(street).toHaveAttribute('data-mode', 'street');
  await expect(page.locator('#loading')).toHaveCount(0);
});

test('이별하는 돌에 직접 들어가도 제목 아래에 시 · 손택수가 보이고 첫 시행 전에 사라진다', async ({ page }) => {
  const credit = '시 · 손택수';
  await page.goto('/works/parting-stone/play');
  await expect(page.locator('.still-info h1 + .still-byline')).toHaveText(credit);
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 30_000 });
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const stage = venue.locator('.wps');
  const byline = stage.locator('h1 + .wps-byline');
  await expect(byline).toHaveText(credit);
  await expect(byline).toHaveCSS('opacity', '1');
  await page.evaluate(() => document.fonts.ready);
  const frame = await stage.boundingBox();
  const title = await stage.locator('h1').boundingBox();
  const line = await byline.boundingBox();
  expect(line.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(line.y + line.height).toBeLessThanOrEqual(frame.y + frame.height);

  const toggle = venue.locator('button[data-c="full"]');
  await toggle.click();
  const full = stage.locator('.wps-full');
  await expect(full.locator('h2 + .wps-byline')).toHaveText(credit);
  await expect(byline).toBeHidden();
  const author = await full.locator('.wps-byline').boundingBox();
  expect((await full.locator('p').boundingBox()).y).toBeGreaterThan(author.y + author.height);
  await toggle.click();
  await venue.locator('.v-play').click();
  await expect(stage.locator('.line.on').first()).toBeVisible({ timeout: 10_000 });
  expect(await byline.evaluate(el => getComputedStyle(el).opacity)).toBe('0');

  await venue.locator('.v-exit').click();
  await page.locator('.st-find').click();
  await page.locator('.st-program input[type=search]').fill('손택수');
  await expect(page.locator('[data-play=parting-stone] strong + span')).toHaveText(credit);
});

test('빠르게 준비되는 2D 거리에서도 불이 켜지고 도중에 작품을 고를 수 있다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ld-town')).toBeVisible();
  await expect(page.locator('.ld-lt.on').first()).toBeAttached();
  await expect(page.locator('.ld-lt:not(.on)').first()).toBeAttached();
  await page.locator('.st-find').click();
  await page.locator('.st-dock [data-place=gallery]').click();
  await expect(page.locator('.st-program')).toBeVisible();
  await expect(page.locator('#loading')).toHaveCount(0);
  await page.locator('[data-play=parting-stone]').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'venue');
  await page.keyboard.press('Escape');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
});

test('다음 곡까지 감상한 뒤 나가기 한 번으로 두 곡의 기록을 남기고 거리로 돌아온다', async ({ page }) => {
  test.setTimeout(100_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/works/after-the-rain-corridor');
  await page.locator('#enter').click();
  const room = page.locator('#venue');
  const finish = async () => {
    await expect(room).toHaveAttribute('data-phase', 'playing', { timeout: 35_000 });
    await room.locator('.v-seek').evaluate(slider => {
      slider.value = String(Number(slider.max) - 1);
      slider.dispatchEvent(new Event('input'));
      slider.dispatchEvent(new Event('change'));
    });
    await expect(room).toHaveAttribute('data-phase', 'ended', { timeout: 10_000 });
  };
  await finish();
  await room.locator('.v-next').click();
  await expect(page).toHaveURL('/works/la-rue-des-souvenirs/play');
  await finish();
  await room.locator('.v-exit').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL('/');
  await expect(page.locator('#back')).toBeHidden();
  await expect(page.locator('#street')).toHaveAttribute('data-at', 'hall');
  await page.locator('[data-spot=door]').click();
  await expect(page).toHaveURL('/works/la-rue-des-souvenirs');
  await page.keyboard.press('Escape');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'street');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#street')).toHaveAttribute('data-at', 'bar');
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(records['after-the-rain-corridor']).toHaveLength(1);
  expect(records['la-rue-des-souvenirs']).toHaveLength(1);
});

test('들머리에서 직접 걸어 들어가고, 나간 자리에서 끌어 이동한 뒤 다시 입장한다', async ({ page, isMobile }) => {
  await page.goto('/');
  const street = page.locator('#street');
  await expect(street).toHaveAttribute('data-ready', '1');
  const tap = locator => isMobile ? locator.tap() : locator.click();
  const door = page.locator('[data-spot=door]');
  await tap(page.locator('[data-spot=hall]'));
  await expect(street).toHaveAttribute('data-at', 'hall');
  await expect(street).toHaveAttribute('data-mode', 'street');
  for (const at of ['hall', 'cafe']) {
    await tap(door);
    await expect(street).toHaveAttribute('data-mode', 'front');
    await tap(page.locator('#enter'));
    await expect(street).toHaveAttribute('data-mode', 'venue');
    await tap(page.locator('.v-exit'));
    await expect(street).toHaveAttribute('data-mode', 'street');
    await expect(street).toHaveAttribute('data-at', at);
    await expect(page).toHaveURL('/');
    await expect(page.locator('.still-front')).toBeHidden();
    const { width, height } = page.viewportSize();
    if (isMobile) {
      const touch = await page.context().newCDPSession(page);
      for (const [type, x] of [['touchStart', .5], ['touchMove', .34], ['touchMove', .15], ['touchEnd', 0]]) {
        const touchPoints = x ? [{ x: width * x, y: height * .5 }] : [];
        await touch.send('Input.dispatchTouchEvent', { type, touchPoints });
      }
      await touch.detach();
    } else {
      await page.mouse.move(width * .5, height * .5);
      await page.mouse.down();
      await page.mouse.move(width * .15, height * .5, { steps: 5 });
      await page.mouse.up();
    }
    await expect(street).toHaveAttribute('data-at', at === 'hall' ? 'cafe' : 'cinema');
    await expect(street).toHaveAttribute('data-mode', 'street');
  }
  await tap(page.locator('[data-step="1"]'));
  await expect(street).toHaveAttribute('data-at', 'gallery');
  await page.keyboard.press('ArrowRight');
  await expect(street).toHaveAttribute('data-at', 'bar');
  await page.keyboard.press('ArrowRight');
  await expect(street).toHaveAttribute('data-at', 'hall');
  // 새 사진이 도착하기 전에도 이전 사진 한 장만 남아 있다. 전환이 끝났는지 한 번에 검사한다.
  const photos = page.locator('.still-images img');
  await expect.poll(() => photos.evaluateAll(images => images.map(img => img.dataset.view))).toEqual(['hall']);
});

test('사진이 끊기면 다른 장소의 문을 누르게 하지 않고 그 자리에서 다시 불러온다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  // 첫 사진은 2D 번들과 함께 미리 받아 두므로 예비 요청과 표시 요청을 모두 막는다.
  const opening = /\/street\/opening(-tall)?\.webp$/;
  await page.route(opening, route => route.abort());
  await page.goto('/');
  const retry = page.getByRole('button', { name: '사진 다시 불러오기' });
  const front = page.locator('.still-targets');
  await expect(retry).toBeVisible();
  await expect(front).toBeHidden();
  await page.unroute(opening);
  await retry.click();
  await expect(page.locator('[data-spot=hall]')).toBeVisible();
  await page.route('**/street/hall.webp', route => route.abort(), { times: 1 });
  await page.keyboard.press('ArrowUp');
  await expect(retry).toBeVisible();
  await expect(front).toBeHidden();
  await expect(page.locator('.still-images img')).toHaveAttribute('data-view', /^opening/);
  await retry.click();
  await expect(retry).toBeHidden();
  await expect(page.locator('.still-images img')).toHaveAttribute('data-view', 'hall');
  await page.locator('[data-spot=door]').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#street')).toHaveAttribute('data-at', 'hall');
  expect(errors).toEqual([]);
});

test('사진 디코딩이 멈춰도 문이 열리고 응답 없는 다음 사진은 다시 요청할 수 있다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (this.src.includes('/street/opening')) return new Promise(() => {});
      return decode.call(this);
    };
  });
  await page.goto('/');
  await expect(page.locator('[data-spot=hall]')).toBeVisible();
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/street/hall.webp', async route => {
    await waiting;
    await route.continue();
  });
  try {
    await page.keyboard.press('ArrowUp');
    const retry = page.getByRole('button', { name: '사진 다시 불러오기' });
    await expect(retry).toBeVisible({ timeout: 12_000 });
    await expect(page.locator('.still-targets')).toBeHidden();
    await expect(page.locator('.still-images img')).toHaveAttribute('data-view', /^opening/);
    await retry.click();
    await expect(page.locator('[data-spot=door]')).toBeVisible();
    await expect(page.locator('.still-images img')).toHaveAttribute('data-view', 'hall');
  } finally {
    release();
  }
  await expect(page.locator('.still-missing')).toBeHidden();
});

test('극장 앞 오락기 주소와 벽 포스터는 실제 위치로 돌아온다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/games/stepchase?at=cinema');
  const street = page.locator('#street');
  await page.locator('#enter').click();
  await expect(page).toHaveURL('/games/stepchase/play?at=cinema');
  await page.locator('.arcade-top button').click();
  await expect(street).toHaveAttribute('data-mode', 'street');
  await expect(street).toHaveAttribute('data-at', 'cinema');
  await page.locator('[data-spot=love-affair]').click();
  await expect(page).toHaveURL('/works/love-affair');
  await page.goBack();
  await expect(street).toHaveAttribute('data-mode', 'street');
  await expect(street).toHaveAttribute('data-at', 'cinema');
  const { width, height } = page.viewportSize();
  await page.mouse.click(width * .25, height * .83);
  await expect(street).toHaveAttribute('data-at', 'cafe');
});
