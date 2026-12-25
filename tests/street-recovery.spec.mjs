import { test, expect } from '@playwright/test';

const streetModule = /\/(?:assets\/three-[\w-]+\.js|src\/street\/main\.ts)(?:\?.*)?$/;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('글꼴을 받기 전에 창 크기나 동작 설정이 달라져도 새 화면에 안내판을 배치한다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const load = FontFaceSet.prototype.load;
    const gate = new Promise(resolve => { window.releaseFonts = resolve; });
    FontFaceSet.prototype.load = async function (...args) {
      await gate;
      return load.apply(this, args);
    };
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const street = page.locator('#street');
  await expect(street).toHaveAttribute('data-quality', /high|low/);
  await page.setViewportSize({ width: 760, height: 534 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(street).toHaveAttribute('data-mode', 'loading');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.releaseFonts());
  await expect(street).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
  await expect(page.locator('#sign .head[data-go=hall]')).toBeInViewport();
  expect(errors).toEqual([]);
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

async function loseStreet(page) {
  await page.locator('#view').evaluate(canvas => {
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    // 확장이 없는 브라우저에서도 두 DOM 이벤트 사이에 보이는 복구 동작을 확인한다.
    window.restoreStreet = () => ext ? ext.restoreContext() : canvas.dispatchEvent(new Event('webglcontextrestored'));
    if (ext) ext.loseContext();
    else canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  });
}

test('3D 화면이 끊긴 동안 문과 포스터를 가리고, 복원되면 선택한 장면과 초점을 지킨다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/works/after-the-rain-corridor?t=37');
  const enter = page.locator('#enter');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
  await enter.focus();
  await loseStreet(page);
  const recovery = page.locator('.street-recovery');
  await expect(recovery).toBeVisible();
  await expect(enter).toBeHidden();
  await expect(page.locator('.spot:visible')).toHaveCount(0);
  await expect(recovery.getByRole('button', { name: '사진 거리로 열기' })).toBeFocused();
  await page.evaluate(() => window.restoreStreet());
  await expect(recovery).toBeHidden({ timeout: 15_000 });
  await expect(enter).toBeFocused();
  await expect(enter).toContainText('0:37');
  await expect(page.locator('.poster[data-work="after-the-rain-corridor"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('3D 화면이 복원되지 않을 때 사진 거리로 작품과 링크의 장면을 가져간다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/works/after-the-rain-corridor?t=37');
  const root = page.locator('#street');
  await expect(root).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
  await loseStreet(page);
  const recovery = page.locator('.street-recovery');
  await expect(recovery.getByRole('button', { name: '3D 다시 열기' })).toBeInViewport({ ratio: 1 });
  await recovery.getByRole('button', { name: '사진 거리로 열기' }).click();
  await expect(root).toHaveAttribute('data-quality', '2d');
  await expect(root).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#enter')).toContainText('0:37');
  await expect(page).toHaveURL(/\/works\/after-the-rain-corridor\?view=2d$/);
});

test('3D 번들을 못 받으면 사진 거리로 같은 작품과 재생 시각을 이어 간다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(streetModule, route => route.abort());
  await page.goto('/works/evening-chorale?t=21');
  const failed = page.locator('#loading.fail');
  await expect(failed.getByRole('button', { name: '다시 시도' })).toBeVisible();
  await expect(failed.getByRole('link', { name: '비디오 가게' })).toHaveAttribute('href', '/video');
  await page.unroute(streetModule);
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

test('기다리다 취소한 선택은 지우고, 새로 고른 장면은 3D 연결이 끊겨도 유지한다', async ({ page }) => {
  let fail;
  const gate = new Promise(resolve => { fail = resolve; });
  await page.route(streetModule, async route => {
    await gate;
    await route.abort();
  }, { times: 1 });
  const photo = page.getByRole('link', { name: '사진 거리로 열기' });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('.st-find').click();
    await page.locator('[data-play=parting-stone]').click();
    await expect(photo).toHaveAttribute('href', /\/works\/parting-stone\?view=2d$/, { timeout: 12_000 });
    await photo.click({ trial: true });
    await page.locator('.st-wait button').click();
    await expect(photo).toHaveAttribute('href', /\/\?view=2d$/);
    await page.locator('.st-find').click();
    await page.locator('[data-note=after-the-rain-corridor]').click();
    await page.locator('.st-moments button').last().click();
    await expect(page.locator('.st-wait')).toContainText('비가 그친 복도');
  } finally { fail(); }
  await expect(page.locator('#loading.fail')).toBeVisible();
  await photo.click();
  await expect(page.locator('#street')).toHaveAttribute('data-quality', '2d');
  await expect(page.locator('#enter')).toContainText('0:56');
  await expect(page).toHaveURL(/\/works\/after-the-rain-corridor\?/);
});
