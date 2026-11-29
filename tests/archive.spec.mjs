import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

for (const work of works) {
  test(work.title + ' 직접 접속과 새로고침', async ({ page, request }) => {
    const path = '/works/' + work.slug;
    const html = await request.get(path);
    expect(html.status()).toBe(200);
    const markup = await html.text();
    expect(markup).toContain('<title>' + work.title + ' ·');
    expect(markup).toContain('content="'+work.description+'"');
    expect(markup).toContain('content="'+work.cover+'"');
    for (const nav of [() => page.goto(path), () => page.reload()]) {
      await nav();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(work.title);
      await expect(page.getByRole('link', { name: '새 탭에서 감상' })).toHaveAttribute(
        'href',
        work.experienceUrl,
      );
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
        'content',
        work.description,
      );
    }
    await page.getByRole('link', { name: '아카이브로 돌아가기' }).click();
    await expect(page.locator('.info-copy h2')).toHaveText(work.title);
  });
  test(work.title + ' 분류 → 목록 → 감상 → 복원', async ({ page, context }) => {
    const category = { jazz: '재즈 연주', music: '오늘의 음악', scene: '오늘의 장면' }[work.category];
    // The destination is checked here without depending on a third-party network.
    // The original public players are exercised separately in the live check.
    await context.route(work.experienceUrl, (route) =>
      route.fulfill({ status: 200, body: '<title>원본 목적지</title>' }),
    );
    await page.goto('/');
    await page.getByRole('button', { name: category, exact: true }).click();
    await expect(page.locator('.case')).toHaveCount(1);
    await expect(page.locator('.case.open')).toHaveAttribute('href', '/works/' + work.slug);
    await page.getByRole('button', { name: '목록', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: category, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('.list .index-item')).toHaveCount(1);
    await page.locator('.list .index-item').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(work.title);
    await page.reload();
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('link', { name: '새 탭에서 감상' }).click(),
    ]);
    await popup.waitForURL(work.experienceUrl, { waitUntil: 'domcontentloaded' });
    expect(popup.url()).toBe(work.experienceUrl);
    expect(await popup.evaluate(() => window.opener === null)).toBe(true);
    await popup.close();
    await page.goBack();
    await expect(page.getByRole('button', { name: '목록', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: category, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('#index-' + work.slug)).toBeFocused();
    await page.getByRole('button', { name: '선반', exact: true }).click();
    await expect(page.locator('.info-copy h2')).toHaveText(work.title);
  });
}

test('키보드만으로 선택, 상세, 원본 링크, 복원', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '본문으로 이동' })).toBeFocused();
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    if (await page.locator('#case-kenny-g').evaluate((el) => el === document.activeElement)) break;
  }
  await expect(page.locator('#case-kenny-g')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#case-love-affair')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '새 탭에서 감상' })).toBeFocused();
  await page.goBack();
  await expect(page.locator('#case-love-affair')).toBeFocused();
  await expect(page.locator('.info-copy h2')).toHaveText('Love Affair');
});

test('선반 드래그와 상세 진입', async ({ page, context, isMobile }) => {
  await page.goto('/');
  const area = await page.locator('.stage').boundingBox();
  const x = area.x + area.width * 0.6,
    y = area.y + area.height * 0.55;
  if (isMobile) {
    const session = await context.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let d = 10; d <= 80; d += 10)
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x - d, y }],
      });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(page.locator('.info-copy h2')).toHaveText('Love Affair');
  const link = page.getByRole('link', { name: '작품 상세 보기', exact: true });
  if (isMobile) await link.tap();
  else await link.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Love Affair');
});

test('화면 너비, 동작 줄이기, 안내 닫기', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: '이용 안내' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '이용 안내' })).toBeFocused();
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/?tape=claude-artifact');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('link', { name: '작품 상세 보기', exact: true }).click();
    await expect(page.getByRole('link', { name: '새 탭에서 감상' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
