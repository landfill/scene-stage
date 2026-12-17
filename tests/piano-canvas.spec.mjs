import { test, expect } from '@playwright/test';

test('WebGL2 없이도 연주·탐색·손 선택과 따라 치기가 이어진다', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl2') return null;
      return original.call(this, kind, ...args);
    };
  });
  await page.goto('/works/after-the-rain-corridor/play?q=low&npc=0&t=10');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 90_000 });
  const stage = venue.locator('.pr');
  await expect(stage).toHaveAttribute('data-style', 'score');
  await venue.locator('.v-play').evaluate(b => b.click());
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  await venue.locator('.v-seek').evaluate(el => {
    el.value = '14';
    el.dispatchEvent(new Event('change'));
  });
  // 이 마디의 흰 건반 윗부분에는 왼손, 검은 건반에는 오른손이 놓인다.
  const colors = () => stage.locator('.pr-canvas').evaluate(canvas => {
    const y = Math.round(canvas.height * .71);
    const pixels = canvas.getContext('2d').getImageData(0, y, canvas.width, 1).data;
    let left = false, right = false;
    for (let i = 0; i < pixels.length; i += 4) {
      left ||= pixels[i + 2] - pixels[i] > 75;
      right ||= pixels[i] - pixels[i + 2] > 75;
    }
    return [left, right];
  });
  await expect.poll(colors).toEqual([true, true]);
  const choose = (id, value) => venue.locator('button[data-c="' + id + '"][data-v="' + value + '"]').evaluate(b => b.click());
  await choose('hand', 'left');
  await expect.poll(colors).toEqual([true, false]);
  await choose('camera', 'follow');
  await expect(stage.locator('.pr-roll')).toBeVisible();
  await venue.locator('.v-play').evaluate(b => b.click());
  await expect(venue).toHaveAttribute('data-phase', 'playing');
  expect(errors).toEqual([]);
});
