import { expect, test } from '@playwright/test';

async function enterWork(page, path) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', /playing|paused/, { timeout: 60_000 });
  if ((await venue.getAttribute('data-phase')) === 'playing') await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  return venue;
}

test('탐색 막대 진행 표시, aria-valuetext, 장면 마커, 호버·드래그 시각 미리보기와 전체 화면 폴백·Esc를 지킨다', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const errors = [];
  const sceneImgs = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (req) => {
    if (req.url().includes('/recital-scenes/')) sceneImgs.push(req.url());
  });

  const venue = await enterWork(page, '/works/evening-chorale?q=low&npc=0');
  // 피아노홀 장면 마커는 이미지 요청 없이 recitalScenes 데이터만으로 표시된다
  await expect(venue.locator('.v-markers i')).toHaveCount(3);
  expect(sceneImgs).toHaveLength(0);

  const seek = venue.locator('.v-seek');
  await expect(seek).toHaveAttribute('aria-valuetext', /\d+초 \/ 48초|\d+분.* \/ /);

  // 드래그(input) 중 진행률(--p)·미리보기 말풍선(.v-tip)·aria-valuetext가 갱신되고, change로 실제 이동한다
  const tip = venue.locator('.v-tip');
  await seek.evaluate((s) => {
    s.value = '23.5';
    s.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('0:23');
  await expect(tip).toContainText('고개를 들며');
  await expect(seek).toHaveAttribute('aria-valuetext', /23초 \/ /);
  const progress = await seek.evaluate((s) => parseFloat(s.style.getPropertyValue('--p')));
  expect(progress).toBeGreaterThan(0.4);
  expect(progress).toBeLessThan(0.6);

  await seek.evaluate((s) => s.dispatchEvent(new Event('change', { bubbles: true })));
  await expect(tip).toBeHidden();
  await expect(venue.locator('.v-now')).toHaveText('0:23');
  // 모바일에서 탐색을 중단하면 미리 보는 값이 실제 재생 위치를 덮지 않는다.
  await seek.evaluate((s) => {
    s.value = '5';
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
  });
  await expect(tip).toBeHidden();
  await expect.poll(() => seek.evaluate(s => +s.value)).toBeGreaterThanOrEqual(23);

  if (!isMobile) {
    // 마우스 호버 시 탐색 막대 위에 미리보기 말풍선(장면 이름 포함)이 나타난다
    const box = await seek.boundingBox();
    const max = Number(await seek.getAttribute('max'));
    await page.mouse.move(box.x + box.width * (33.5 / max), box.y + box.height / 2);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('0:33 · 세 종의 울림');
    await page.mouse.move(10, 10);
    await expect(tip).toBeHidden();
  }

  // requestFullscreen이 거부돼도 창 가득(.maxed) 폴백과 aria-pressed가 동기화되고, Esc는 전체 화면만 먼저 끈다
  await page.evaluate(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  const fullBtn = venue.getByRole('button', { name: '전체 화면', exact: true });
  await fullBtn.click();
  await expect(venue).toHaveClass(/maxed/);
  await expect(fullBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(fullBtn).toHaveAttribute('title', '전체 화면 끄기 (F)');

  await page.keyboard.press('Escape');
  await expect(venue).not.toHaveClass(/maxed/);
  await expect(fullBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'venue');

  // 일반 상태에서 Esc를 누르면 건물 앞으로 나온다
  await page.keyboard.press('Escape');
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  expect(errors).toEqual([]);
});

test('320×568 모바일과 2D 감상실에서도 작품 조작 스크롤 안내·장면 패널·한 줄 정렬이 유지된다', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  // 2D 감상실(WebGL2 미지원) + 가장 좁은 320×568 화면 확인
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl2') return null;
      return orig.call(this, kind, ...args);
    };
  });
  await page.setViewportSize({ width: 320, height: 568 });
  const venue = await enterWork(page, '/works/evening-chorale');
  await expect(venue).not.toHaveAttribute('data-d3', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  // 넘치는 작품 조작 줄에는 오른쪽 넘김 버튼이 보이고, 누르면 왼쪽 버튼과 함께 숨겨진 옵션이 드러난다
  const nextNav = venue.locator('.v-ctrls-nav.next');
  const prevNav = venue.locator('.v-ctrls-nav.prev');
  await expect(nextNav).toBeVisible();
  await expect(prevNav).toBeHidden();
  await nextNav.click();
  await expect(prevNav).toBeVisible();
  const speed = venue.getByRole('group', { name: '빠르기', exact: true });
  await expect(speed.locator('.v-label')).toBeInViewport({ ratio: 1 });
  await expect(speed.locator('button').first()).toBeInViewport({ ratio: 1 });

  // .scene-toggle과 .v-exit가 320px에서도 같은 줄에 있고 .scene-panel이 완전히 보인다
  const toggle = venue.getByRole('button', { name: '장면 선택', exact: true });
  const exit = venue.locator('.v-exit');
  const [tBox, eBox] = await Promise.all([toggle.boundingBox(), exit.boundingBox()]);
  expect(Math.abs(tBox.y - eBox.y)).toBeLessThan(3);

  await toggle.click();
  const panel = venue.locator('.scene-panel');
  await expect(panel).toBeVisible();
  const pBox = await panel.boundingBox();
  expect(pBox.x).toBeGreaterThanOrEqual(0);
  expect(pBox.x + pBox.width).toBeLessThanOrEqual(320);
  expect(pBox.y).toBeGreaterThanOrEqual(0);
  expect(pBox.y + pBox.height).toBeLessThan(tBox.y);

  // 가로 568×320에서도 가로 넘침 없이 조작 줄이 화면 안에 든다
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 568, height: 320 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(568);
  const barBox = await venue.locator('.v-bar').boundingBox();
  expect(barBox.x + barBox.width).toBeLessThanOrEqual(568);
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(320);
  // 2D에서도 창 가득 보기는 액자와 객석을 걷어 내고 실제 작품 영역을 넓힌다.
  await page.evaluate(() => {
    Element.prototype.requestFullscreen = undefined;
  });
  await venue.locator('.v-full').click();
  await expect(venue.locator('.v-frame')).toHaveCSS('width', '568px');
  await expect(venue.locator('.v-frame')).toHaveCSS('height', '320px');
  await page.keyboard.press('Escape');
  await expect(venue).not.toHaveClass(/maxed/);

  if (isMobile) {
    // 재생 중 자동 숨김이 동작한다
    await venue.locator('.v-play').click();
    await expect(venue).toHaveAttribute('data-phase', 'playing');
    await expect(venue).toHaveAttribute('data-ui', 'hide', { timeout: 6_000 });
  }
  expect(errors).toEqual([]);
});
