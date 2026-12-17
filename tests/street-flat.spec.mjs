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
  await page.locator('[data-place=hall]').first().click();
  await page.locator('.st-visit').click();
  await expect(root).toHaveAttribute('data-at', 'hall');
  await page.locator('#back').click();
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
      await expect(page).toHaveURL('/');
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
  await expect(page.locator('.st-dock [data-place=gallery]')).toBeFocused();
  await expect(page.locator('#loading')).toHaveCount(0);
});

test('빠르게 준비되는 2D 거리에서도 불이 켜지고 도중에 작품을 고를 수 있다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ld-town')).toBeVisible();
  await expect(page.locator('.ld-lt.on').first()).toBeAttached();
  await expect(page.locator('.ld-lt:not(.on)').first()).toBeAttached();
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
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(records['after-the-rain-corridor']).toHaveLength(1);
  expect(records['la-rue-des-souvenirs']).toHaveLength(1);
});
