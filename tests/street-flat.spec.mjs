import { expect, test } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

test('2D 거리에서 모든 작품과 두 게임을 열고 다시 나온다', async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl2') return null;
      return original.call(this, kind, ...args);
    };
  });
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
        await page.keyboard.press('Escape');
      }
      await expect(root).toHaveAttribute('data-mode', 'front');
      await page.locator('#back').click();
      await expect(root).toHaveAttribute('data-mode', 'street');
      await expect(page).toHaveURL('/');
    });
  }
  expect(errors).toEqual([]);
});
