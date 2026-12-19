import { expect, test } from '@playwright/test';

const hall = 'https://www.youtube.com/@88thStPianoHall';
const shorts = 'https://www.youtube.com/@SmallSceneBigHistory/shorts';
const youtube = 'a[href^="https://www.youtube.com/"]';

test.use({ timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });

// 재생 전과 마지막 잔향 뒤에도 안내는 거리의 간판에만 남는다.
test('피아노홀의 공연 목록·입장 화면·연주·종료 화면에 채널 버튼이 없다', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...args);
    };
  });
  await page.goto('/works/evening-chorale/play');
  await expect(page.locator('#enter')).toBeVisible();
  await expect(page.locator(youtube)).toHaveCount(0);
  await page.locator('.st-find').click();
  await page.locator('.st-dock [data-place=hall]').click();
  await expect(page.locator('[data-play=evening-chorale]')).toBeVisible();
  await expect(page.locator(youtube)).toHaveCount(0);
  await page.locator('.st-close').click();
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 45_000 });
  await expect(venue.locator(youtube)).toHaveCount(0);
  await venue.locator('.v-seek').evaluate(s => {
    s.value = String(+s.max - 1);
    for (const event of ['input', 'change']) s.dispatchEvent(new Event(event, { bubbles: true }));
  });
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 20_000 });
  await expect(venue.locator(youtube)).toHaveCount(0);
  await expect(venue.locator('.v-play')).toHaveText('다시 보기');
});

for (const [shot, selector, url] of [
  ['hall-banner', '#hall-banner', hall],
  ['hall-channel', '#hall-channel', hall],
  ['shorts-cinema', '[data-shorts=cinema]', shorts],
  ['shorts-plaza', '[data-shorts=plaza]', shorts],
]) {
  test(`${shot} 간판을 누르면 새 탭만 열리고 거리 위치가 유지된다`, async ({ page, context, isMobile }, info) => {
    test.setTimeout(240_000);
    await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/plain', body: 'YouTube' }));
    await page.clock.setFixedTime(new Date('2026-12-19T21:15:00+09:00'));
    await page.goto('/?q=low&npc=0&shot=' + shot);
    const root = page.locator('#street');
    await expect(root).toHaveAttribute('data-shot', 'ready', { timeout: 150_000 });
    await expect(page.locator(youtube + ':not(.street-channel)')).toHaveCount(0);
    const sign = page.locator(selector);
    for (const period of ['밤', '낮']) {
      if (period === '낮') await page.clock.setFixedTime(new Date('2026-12-19T12:15:00+09:00'));
      await expect(root).toHaveAttribute('data-period', period, { timeout: 30_000 });
      await expect(sign).toHaveJSProperty('hidden', false);
      if (process.env.CHANNEL_SHOTS) await page.screenshot({ path: info.outputPath(period === '낮' ? 'day.png' : 'night.png') });
    }
    // 기준 사진을 찍은 뒤 안내판·포스터의 터치 영역을 복원한 상태에서 누른다.
    await root.evaluate(el => el.classList.remove('shot'));
    await expect(sign).toBeInViewport({ ratio: 0.95 });
    const state = () => root.evaluate(el => [location.href, el.dataset.mode, el.dataset.x, el.dataset.z, el.dataset.yaw]);
    const before = await state();
    const [tab] = await Promise.all([page.waitForEvent('popup'), isMobile ? sign.tap() : sign.click()]);
    await expect(tab).toHaveURL(url);
    expect(await tab.evaluate(() => window.opener === null)).toBe(true);
    await tab.close();
    expect(await state()).toEqual(before);

    if (shot === 'shorts-plaza') {
      const { x, y, width, height } = await sign.boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + 55, y + height / 2, { steps: 3 });
      await page.mouse.up();
      await expect(root).not.toHaveAttribute('data-yaw', before[4], { timeout: 20_000 });
      expect(context.pages()).toHaveLength(1);
    }
  });
}
