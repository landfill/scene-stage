import { expect, test } from '@playwright/test';

test('피아노홀 장면 선택은 입장 전과 연주 중에 같은 시각을 가리키고 연습 설정을 지킨다', async ({ page, context, baseURL, isMobile }) => {
  test.setTimeout(180_000);
  const errors = [], pictures = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', req => { if (req.url().includes('/recital-scenes/')) pictures.push(req.url()); });
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
  }
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await page.goto('/works/evening-chorale/play?q=low&npc=0&t=7');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  const front = page.locator('.front-bar'), venue = page.locator('#venue');
  const picker = area => area.getByRole('button', { name: '장면 선택', exact: true });
  expect(pictures).toHaveLength(0);
  await picker(front).click();
  await expect(front.locator('.scene-card time')).toHaveText(['0:13', '0:23', '0:33']);
  await expect.poll(() => front.locator('img').evaluateAll(imgs => imgs.filter(img => img.naturalWidth === 320).length)).toBe(3);
  await page.keyboard.press('Escape');
  await expect(picker(front)).toBeFocused();
  await expect(front.locator('.go-from')).toHaveText('0:07 장면부터');
  await picker(front).click();
  await front.locator('.scene-card').nth(1).click();
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 90_000 });
  await venue.locator('.v-play').evaluate(b => b.click());
  await expect(venue.locator('.v-restart')).toHaveAttribute('title', /0:23 장면부터/);
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const opt = (id, v) => venue.locator(`[data-c="${id}"][data-v="${v}"]`);
  for (const [id, v] of [['camera', 'follow'], ['speed', '0.75'], ['hand', 'left']]) await opt(id, v).click();
  await picker(venue).click();
  const panel = venue.locator('.scene-panel');
  await expect(panel).toBeVisible();
  if (isMobile) {
    await expect(panel).toContainText('동작 줄이기');
    const [box, exit, toggle] = await Promise.all([panel, venue.locator('.v-exit'), picker(venue)].map(x => x.boundingBox()));
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThan(toggle.y);
    expect(Math.abs(exit.y - toggle.y)).toBeLessThan(3);
  }
  await venue.locator('.v-title').click();
  await expect(panel).toBeHidden();
  await picker(venue).click();
  await page.keyboard.press('Escape');
  await expect(picker(venue)).toBeFocused();
  await picker(venue).click();
  await panel.locator('.scene-card').last().click();
  await expect(venue.locator('.v-seek')).toHaveValue('33.5');
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  for (const [id, v] of [['camera', 'auto'], ['speed', '0.75'], ['hand', 'left']]) {
    await expect(opt(id, v)).toHaveAttribute('aria-pressed', 'true');
  }
  await venue.locator('.v-link').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(baseURL + '/works/evening-chorale/play?t=33.5');
  await venue.locator('.v-restart').click();
  await expect(venue.locator('.v-seek')).toHaveValue('0');
  await venue.locator('.v-seek').evaluate(s => {
    s.value = s.max - 2;
    s.dispatchEvent(new Event('change'));
  });
  await venue.locator('.v-play').click();
  await picker(venue).click();
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
  await expect(panel).toBeVisible();
  await panel.locator('.scene-card').first().click();
  await expect(venue).toHaveAttribute('data-phase', 'playing');
  await expect(venue).toHaveClass(/lit/);
  await expect(venue.locator('.v-restart')).toHaveAttribute('title', /0:13 장면부터/);
  expect(new Set(pictures).size).toBe(3);
  // 곡을 바꾸고 바로 열어도 새 포스터 앞에 도착할 때 닫히지 않는다.
  await venue.locator('.v-exit').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await front.evaluate(bar => {
    bar.querySelector('#poster-next').click();
    bar.querySelector('.scene-toggle').click();
  });
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front', { timeout: 15_000 });
  await expect(front.locator('.scene-panel')).toBeVisible();
  await expect(front.locator('.scene-head b')).toHaveText('기억의 거리');
  await expect(front.locator('.scene-card time')).toHaveText(['1:12', '2:03', '2:30']);
  expect(errors).toEqual([]);
});
