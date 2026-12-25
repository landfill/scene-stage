import { expect, test } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { overviewPose, route, venueById } from '../src/street/layout.ts';

test.describe.configure({ timeout: 90_000 });
const rain = 'after-the-rain-corridor';

async function open(page, path = '/') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}

test('거리 지도는 현재 자리에서 실제로 걸을 거리를 보여 주고 그 건물로 안내한다', async ({ page }) => {
  await open(page);
  const root = page.locator('#street');
  const dialog = page.locator('.st-program');
  const here = await root.evaluate(s => ({ x: +s.dataset.x, z: +s.dataset.z }));
  const dest = overviewPose(venueById('hall'));
  const steps = [here, ...route(here.x, here.z, dest.x, dest.z)];
  const distance = steps.slice(1).reduce((m, p, i) => m + Math.hypot(p.x - steps[i].x, p.z - steps[i].z), 0);
  await expect(dialog.locator('.st-plan')).toHaveCount(0);
  await page.keyboard.press('Control+m');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('m');
  await expect(dialog.locator('.plan-here')).toBeVisible();
  await dialog.locator('[data-filter=hall]').click();
  await expect(dialog.locator('.st-location')).toContainText(`약 ${Math.round(distance)} m`);
  await expect(dialog.locator('.plan-path')).toHaveAttribute('visibility', 'visible');
  const firstPosition = await dialog.locator('.plan-here').getAttribute('transform');
  // 경로를 미리 보고 걷다가 이동 연출을 건너뛰는 경우도 같은 자리에 도착한다.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await dialog.locator('.st-visit').click();
  await expect(root).toHaveAttribute('data-mode', 'travel');
  await expect(page.locator('.st-journey')).toContainText(/88번가 피아노홀\d+ m/);
  await page.locator('.st-skip').click();
  await expect(root).toHaveAttribute('data-mode', 'front');
  await expect(root).toHaveAttribute('data-at', 'hall');
  await page.locator('.st-find').click();
  await expect(dialog.locator('.plan-here')).not.toHaveAttribute('transform', firstPosition);
  await dialog.locator('[data-filter=hall]').click();
  await expect(dialog.locator('.st-location')).toContainText('바로 앞');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(root).toHaveAttribute('data-mode', 'front');
});

test('초성·복수어·악센트 검색, 키보드 이동, 소개에서 저장 후 목록으로 복귀', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const get = Storage.prototype.getItem;
    window.resumeReads = 0;
    Storage.prototype.getItem = function (key) {
      if (key === 'ss-resume') window.resumeReads++;
      return get.call(this, key);
    };
  });
  await page.keyboard.press('/');
  const dialog = page.locator('.st-program');
  const search = dialog.getByRole('searchbox');
  const entries = dialog.locator('[data-play]');
  await expect(entries).toHaveCount(works.length + 2);
  expect(await dialog.locator('.st-row').evaluateAll(rows => new Set(rows.slice(0, 5).map(r => r.dataset.place)).size)).toBe(5);
  await dialog.getByRole('combobox').selectOption('short');
  const durations = await entries.evaluateAll(buttons => buttons.map(b => b.dataset.play));
  expect(durations.slice(0, works.length)).toEqual([...works].sort((a, b) => a.runtime - b.runtime || b.featuredOrder - a.featuredOrder).map(w => w.slug));
  await search.fill('ㄱㅇㅇㄱㄹ');
  await expect(entries).toHaveAttribute('data-play', 'la-rue-des-souvenirs');
  await search.fill('Surroundyou 88번가 복도');
  await expect(entries).toHaveAttribute('data-play', rain);
  await search.fill('valse en re mineur');
  await expect(entries).toHaveAttribute('data-play', 'valse-en-re-mineur');
  await search.fill('ㅂㄱㄱㅊㅂㄷ');
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(dialog).toBeVisible();
  await search.press('ArrowDown');
  await expect(entries).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();
  await dialog.locator('[data-note]').click();
  const detail = dialog.locator('.st-note');
  await expect(detail.getByRole('heading', { name: '비가 그친 복도' })).toBeFocused();
  await expect(detail.locator('[data-time]')).toHaveCount(3);
  await detail.locator('[data-save]').click();
  await page.keyboard.press('Escape');
  await expect(dialog.locator('[data-note]')).toBeFocused();
  await expect(search).toHaveValue('ㅂㄱㄱㅊㅂㄷ');
  await expect(dialog.locator('[data-save]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.resumeReads)).toBe(1);
  await dialog.locator('[data-note]').click();
  await dialog.locator('[data-walk]').click();
  await expect(page).toHaveURL('/works/' + rain);
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#bill h3')).toHaveText('비가 그친 복도');
  await page.goBack();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'street');
});

test('건물 앞 작품 소개에서 고른 장면으로 입장하고, 한 번에 거리로 돌아간다', async ({ page, isMobile }) => {
  const errors = [], images = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (req.url().includes('/recital-scenes/')) images.push(req.url()); });
  // 같은 소개가 사진 거리와 3D 거리에서 모두 동작한다.
  if (isMobile) await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...args);
    };
  });
  await open(page, '/works/' + rain + '?t=10');
  expect(images).toHaveLength(0);
  await page.locator('.front-info,.still-note').click();
  await page.locator('.st-moments button').last().click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 60_000 });
  await expect(venue.locator('.v-restart')).toHaveAttribute('title', /0:56 장면부터/);
  await venue.locator('.v-exit').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'street');
  await expect(page.locator('.st-program')).toBeHidden();
  expect(errors).toEqual([]);
});

test('작은 화면에서도 지도와 다섯 장소, 이동 버튼, 포스터가 서로 가리지 않는다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '작은 터치 화면');
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  async function uncovered(selector) {
    const boxes = await page.locator(selector).evaluateAll(buttons => buttons.filter(b => b.offsetWidth).map(b => {
      const r = b.getBoundingClientRect();
      const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const visible = r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && b.contains(target);
      return { visible, name: b.title || b.textContent.trim() };
    }));
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.filter(b => !b.visible)).toEqual([]);
  }
  await uncovered('.night-guide button');
  const [left, right] = await Promise.all(['.st-map', '.st-collection'].map(s => page.locator(s).boundingBox()));
  expect(left.x + left.width).toBeLessThan(right.x);
  await page.locator('.st-map').tap();
  await page.locator('.st-dock [data-filter=hall]').tap();
  for (const [width, height] of [[320, 568], [568, 320], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('.st-view')).toBeVisible();
    await uncovered('.st-dock button, .st-visit, .st-view, .st-close, .st-switch');
  }
  await page.locator('.st-view').tap();
  await page.locator(`[data-note="${rain}"]`).tap();
  await page.locator('[data-walk]').tap();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await page.setViewportSize({ width: 320, height: 568 });
  await expect.poll(async () => {
    const poster = await page.locator('.poster[aria-pressed=true]').boundingBox();
    return Math.round(poster.x + poster.width / 2);
  }).toBe(160);
  await expect(page.locator('.poster.edge').first()).toBeVisible();
  await uncovered('.poster.edge, .front-bar button, #back, .st-actions button');
  const active = await page.locator('.poster[aria-pressed=true]').boundingBox();
  for (const button of await page.locator('.poster.edge').all()) {
    const box = await button.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(active.y);
  }
});

test('소개에서 뒤로 가면 검색·초점과 목록의 자리를 지키고 앞으로 가면 같은 소개를 다시 연다', async ({ page }) => {
  await open(page, '/?view=2d');
  await page.locator('.st-find').click();
  const dialog = page.locator('.st-program');
  const input = dialog.getByRole('searchbox');
  const results = dialog.locator('.st-results');
  await input.fill('ㅍㅇㄴ');
  await dialog.getByRole('button', { name: '검색어 지우기' }).click();
  await expect(input).toHaveValue('');
  await input.fill('피아노');
  const last = dialog.locator('[data-note]').last();
  await last.scrollIntoViewIfNeeded();
  const y = await results.evaluate(el => el.scrollTop);
  const slug = await last.getAttribute('data-note');
  await last.click();
  await expect(dialog.locator('.st-note')).toBeVisible();
  await page.goBack();
  await expect(last).toBeFocused();
  await expect(input).toHaveValue('피아노');
  expect(await results.evaluate(el => el.scrollTop)).toBeCloseTo(y, 0);
  await page.goForward();
  await expect(dialog.locator('.st-note [data-start]').first()).toHaveAttribute('data-start', slug);
  await dialog.locator('.st-close').click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => history.state?.street ?? '')).toBe('');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL('/?view=2d');
});

test('작은 휴대폰에서 화면 키보드 위에 검색 결과와 닫기를 남기고 가로 소개에서는 재생 버튼을 보여 준다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '휴대폰 화면 키보드와 회전');
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, '/?view=2d');
  await page.locator('.st-find').click();
  const dialog = page.locator('.st-program');
  const input = dialog.getByRole('searchbox');
  await input.fill('ㅂㄱㄱㅊㅂㄷ');
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { value: 270, configurable: true });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  const play = dialog.locator('[data-play]');
  await expect(play).toHaveAttribute('data-play', rain);
  const box = await play.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(270);
  await dialog.locator('.st-close').click({ trial: true });
  await input.press('Escape');
  await expect(input).toHaveValue('');
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await input.fill('비가 그친 복도');
  await dialog.locator('[data-note]').click();
  for (const [width, height] of [[568, 320], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await expect(dialog.locator('.st-note-actions [data-start]')).toBeInViewport({ ratio: 1 });
    await expect(dialog.locator('.st-note-actions [data-walk]')).toBeInViewport({ ratio: 1 });
  }
  await dialog.locator('[data-walk]').click();
  await expect(page.locator('.still-cover')).toHaveAttribute('src', /after-the-rain-corridor.*\.webp/);
  await expect(page.locator('.still-list')).toHaveText('다른 작품');
});

// Playwright의 Firefox에서 page.reload()는 같은 URL로 새 기록을 만들기도 한다.
// 브라우저의 새로고침을 호출하고, 기존 기록이 그대로인지 먼저 확인한다.
async function reloadCurrentEntry(page) {
  await page.waitForLoadState('load');
  const length = await page.evaluate(() => history.length);
  const loaded = page.waitForEvent('load');
  await page.evaluate(() => location.reload());
  await loaded;
  expect(await page.evaluate(() => history.length)).toBe(length);
}

test('소개에서 새로고침한 뒤에도 뒤로·앞으로 가기로 검색 결과와 소개를 오간다', async ({ page, isMobile }) => {
  await open(page, isMobile ? '/?view=2d' : '/');
  await page.locator('.st-find').click();
  const dialog = page.locator('.st-program');
  const search = dialog.getByRole('searchbox');
  const sort = dialog.getByRole('combobox');
  await sort.selectOption('short');
  await search.fill('비가 그친');
  const intro = dialog.locator('[data-note="after-the-rain-corridor"]');
  await intro.click();
  const heading = dialog.locator('#st-note-title');
  await expect(heading).toHaveText('비가 그친 복도');
  await reloadCurrentEntry(page);
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(intro).toBeFocused();
  await expect(search).toHaveValue('비가 그친');
  await expect(sort).toHaveValue('short');
  await expect(dialog.locator('[data-play]')).toHaveCount(1);
  await page.goForward();
  await expect(heading).toBeVisible();
  await dialog.locator('.st-close').click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => history.state?.street ?? '')).toBe('');
});

test('포스터에서 바로 연 소개는 새로고침 후에도 한 번에 포스터로 돌아간다', async ({ page, isMobile }) => {
  await open(page, '/works/' + rain + (isMobile ? '?view=2d' : ''));
  await page.locator('.front-info,.still-note').click();
  const dialog = page.locator('.st-program');
  const heading = dialog.locator('#st-note-title');
  await expect(heading).toHaveText('비가 그친 복도');
  await reloadCurrentEntry(page);
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await expect(heading).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await page.goForward();
  await expect(heading).toBeVisible();
  await dialog.locator('[data-return]').click();
  await expect(dialog.locator(`[data-note="${rain}"]`)).toBeFocused();
  await dialog.locator('.st-close').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
});
