import { test, expect } from '@playwright/test';

const moduleUrl = /\/(?:assets\/after-the-last-word-[\w-]+\.js|src\/works\/after-the-last-word\/index\.ts)(?:\?.*)?$/;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('작품 모듈을 받지 못해도 같은 사진 거리와 장면으로 돌아와 재생할 수 있다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(moduleUrl, route => route.abort());
  await page.goto('/works/claude-artifact?view=2d&t=21');
  const enter = page.locator('#enter');
  await enter.click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'error');
  await expect(venue.locator('.v-seek')).toBeDisabled();
  await expect(venue.locator('.v-exit')).toBeVisible();
  await page.unroute(moduleUrl);
  await venue.getByRole('button', { name: '작품 다시 불러오기' }).click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#street')).toHaveAttribute('data-quality', '2d');
  await expect(enter).toContainText('0:21');
  await enter.click();
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect(venue.locator('.v-restart')).toHaveAttribute('title', /0:21 장면부터/);
  expect(errors).toEqual([]);
});

test('테이프 전송 실패 시 재시도와 꺼내기를 남기고 새로 읽은 뒤에만 탐색을 허용한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(moduleUrl, route => route.abort());
  await page.goto('/video/works/claude-artifact/play');
  const deck = page.locator('#deck');
  const button = page.locator('#screen-play');
  await expect(deck).toHaveAttribute('data-state', 'error');
  await expect(button).toBeFocused();
  await expect(page.locator('#k-seek')).toBeDisabled();
  await expect(page.locator('#k-eject')).toBeEnabled();
  await expect(button).toContainText('다시 시도');
  await expect(page.locator('#work-host > *')).toHaveCount(0);
  await page.unroute(moduleUrl);
  await button.click();
  await expect(button).toHaveText('▶ PLAY', { timeout: 20_000 });
  await button.click();
  await expect(deck).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await page.locator('#k-play').click();
  await expect(deck).toHaveAttribute('data-state', 'paused');
  await expect(page.locator('#k-seek')).toHaveAttribute('aria-valuetext', /초 \/ 6분/);
  // 일시정지 중 같은 시각과 릴을 계속 쓰지 않는다.
  const count = await page.evaluate(async () => {
    const next = () => new Promise(requestAnimationFrame);
    await next();
    await next();
    let n = 0;
    const observer = new MutationObserver(entries => n += entries.length);
    for (const id of ['vfd-count', 'track-now', 'k-seek', 'reel-a', 'reel-b']) {
      observer.observe(document.getElementById(id), { attributes: true, childList: true, subtree: true });
    }
    for (let i = 0; i < 12; i++) await next();
    observer.disconnect();
    return n;
  });
  expect(count).toBe(0);
  expect(errors).toEqual([]);
});

test('작품 초기화가 도중에 실패해도 빈 화면으로 멈추지 않고 데크에서 직접 다시 시도한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(moduleUrl, route => route.fulfill({
    contentType: 'application/javascript',
    body: "let n = 0; export function mount(host) { host.append(document.createElement('canvas')); document.body.dataset.tries = ++n; throw new Error('mount failed'); }",
  }));
  await page.goto('/video/works/claude-artifact/play');
  await expect(page.locator('#deck')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('#work-host > *')).toHaveCount(0);
  await page.locator('#k-play').click();
  await expect(page.locator('body')).toHaveAttribute('data-tries', '2');
  await expect(page.locator('#work-host > *')).toHaveCount(0);
  await page.locator('#k-eject').click();
  await expect(page.locator('#deck')).toHaveAttribute('data-state', 'empty');
  expect(errors).toEqual([]);
});
