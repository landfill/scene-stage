import { expect, test } from '@playwright/test';

test('왈츠의 업라이트는 입장할 때만 한 번 받고 따라 치기와 탐색 중에도 유지된다', async ({ page }) => {
  test.setTimeout(180_000);
  const samples = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/piano/knight.bin' || path.startsWith('/media/piano/')) samples.push(path);
  });

  await page.goto('/works/slow-afternoon-waltz/play?q=low&npc=0&t=44.1');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  const front = page.locator('.front-bar');
  await front.locator('.scene-toggle').click();
  const sound = front.locator('select[aria-label="피아노 음색"]');
  await expect(sound).toHaveValue('grand');
  await sound.selectOption('upright');
  await expect(page).toHaveURL(url => url.searchParams.get('piano') === 'upright');
  await front.locator('.scene-toggle').click();
  await expect(front.locator('.go-from')).toHaveText('0:44 장면부터');
  expect(samples).toEqual([]);

  await page.locator('#enter').click();
  const venue = page.locator('#venue'), recital = venue.locator('.pr');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 90_000 });
  await expect(recital).toHaveAttribute('data-piano', 'upright');
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  for (const [id, value] of [['camera', 'follow'], ['hand', 'left'], ['speed', '0.75']]) {
    const control = venue.locator(`[data-c="${id}"][data-v="${value}"]`);
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed', 'true');
  }
  const seek = venue.locator('.v-seek');
  await seek.fill('47.2');
  await expect(recital).toHaveAttribute('data-shot', 'follow');
  await expect(seek).toHaveValue('47.2');
  await venue.locator('.v-play').click();
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(47.2);
  await expect(recital).toHaveAttribute('data-piano', 'upright');
  expect(samples).toEqual(['/piano/knight.bin']);
  expect(errors).toEqual([]);
});
