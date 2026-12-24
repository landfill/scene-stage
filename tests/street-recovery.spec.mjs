import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('그래픽 가속 접근이 예외로 막힌 환경에서도 2D 거리가 열린다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      if (kind === 'webgl2') throw new DOMException('Unavailable', 'NotSupportedError');
      return get.call(this, kind, ...rest);
    };
  });
  await page.goto('/');
  await expect(page.locator('#street')).toHaveAttribute('data-quality', '2d');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.st-find')).toBeVisible();
  expect(errors).toEqual([]);
});

test('3D 번들을 못 받으면 사진 거리로 같은 작품과 재생 시각을 이어 간다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const module = /\/(?:assets\/three-[\w-]+\.js|src\/street\/main\.ts)(?:\?.*)?$/;
  await page.route(module, route => route.abort());
  await page.goto('/works/evening-chorale?t=21');
  const failed = page.locator('#loading.fail');
  await expect(failed.getByRole('button', { name: '다시 시도' })).toBeVisible();
  await expect(failed.getByRole('link', { name: '비디오 가게' })).toHaveAttribute('href', '/video');
  await page.unroute(module);
  await failed.getByRole('link', { name: '사진 거리로 열기' }).click();
  await expect(page.locator('#street')).toHaveAttribute('data-quality', '2d');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#enter')).toContainText('0:21');
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toHaveAttribute('data-phase', 'playing', { timeout: 30_000 });
  await expect(page.locator('.v-restart')).toHaveAttribute('title', /0:21 장면부터/);
  await page.locator('.v-exit').click();
  await expect(page).toHaveURL('/?view=2d');
  await page.reload();
  await expect(page.locator('#street')).toHaveAttribute('data-quality', '2d');
  expect(errors).toEqual([]);
});
