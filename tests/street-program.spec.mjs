import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

function streetPose(page) {
  return page.evaluate(() => {
    const { x, z, yaw } = document.querySelector('#street').dataset;
    return { x: +x, z: +z, yaw: +yaw };
  });
}

// 거리의 글꼴을 기다리는 동안에도 프로그램이 독립적으로 작동해야 한다.
async function firstVisit(page) {
  await page.addInitScript(() => {
    const load = FontFaceSet.prototype.load;
    const gate = new Promise(resolve => { window.openStreet = resolve; });
    FontFaceSet.prototype.load = async function (...args) {
      await gate;
      return load.apply(this, args);
    };
    localStorage.setItem('ss-resume', JSON.stringify({ 'after-the-rain-corridor': 24 }));
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.st-find')).toBeVisible();
  await expect(page.locator('.st-dock button')).toHaveCount(5);
  for (const selector of ['.st-dock', '.st-input', '.st-shop', '.st-welcome']) {
    await expect(page.locator(selector)).toBeHidden();
  }
  await expect(page.locator('.st-skip')).toBeHidden();
}

test('거리 준비 중에도 장소와 작품을 찾고, 저장하고, 이어 볼 수 있다', async ({ page }) => {
  await firstVisit(page);
  await expect(page.locator('#loading .ld-town')).toBeVisible();
  await expect(page.locator('#loading .ld-mark')).toContainText('아트스트리트');
  const list = page.locator('.st-program');
  await page.keyboard.press('/');
  await expect(list).toBeVisible();
  await expect(list.locator('[data-play]')).toHaveCount(works.length + 3);
  const search = list.getByRole('searchbox');
  await search.fill('없는 작품');
  await expect(list.locator('[data-clear]')).toBeVisible();
  await list.locator('[data-clear]').click();
  await search.fill('비 가 그친복도');
  await expect(list.locator('[data-play]')).toHaveCount(1);
  await list.locator('[data-save]').click();
  await expect(list.locator('[data-save]')).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(list).toBeHidden();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.st-find').click();
  await list.locator('[data-filter=saved]').click();
  await expect(list.locator('[data-play]')).toHaveAttribute('data-play', 'after-the-rain-corridor');
  await list.locator('[data-save]').click();
  await expect(list.locator('[data-play]')).toHaveCount(0);
  await list.locator('[data-filter=resume]').click();
  await expect(list.locator('.st-continue')).toContainText('0:24');
  await list.locator('[data-play]').click();
  await expect(page.locator('.st-wait')).toContainText('비가 그친 복도');
  await page.locator('.st-wait button').click();
  await expect(page.locator('.st-wait')).toBeHidden();
  await page.locator('.st-find').click();
  await page.locator('.st-dock [data-place=cafe]').click();
  await expect(list.locator('[data-play]')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'loading');
});

test('나가기 한 번으로 입장한 자리에 서서 곧바로 걷고 돌 수 있다', async ({ page, isMobile }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date(2026, 11, 19, 18));
  await firstVisit(page);
  await page.locator('.st-find').click();
  await page.locator('.st-dock [data-place=gallery]').click();
  await page.locator('[data-play=parting-stone]').click();
  await expect(page.locator('.st-wait')).toBeVisible();
  await page.evaluate(() => window.openStreet());
  await expect(page.locator('#venue')).toHaveAttribute('data-phase', 'playing', { timeout: 180_000 });
  await expect(page).toHaveURL(/\/works\/parting-stone\/play/);
  await expect(page.locator('#night-guide')).toBeHidden();
  await page.clock.setFixedTime(new Date(2026, 11, 19, 22, 17));
  await expect(page.locator('#venue')).toHaveAttribute('data-phase', 'playing');
  await page.keyboard.press('Escape');
  await expect(page.locator('#back')).toBeVisible({ timeout: 25_000 });
  await expect(page).toHaveURL(/\/works\/parting-stone$/);
  const root = page.locator('#street');
  await expect(root).toHaveAttribute('data-local-time', '22:17', { timeout: 25_000 });
  await expect(root).toHaveAttribute('data-period', '밤');
  const before = await streetPose(page);
  await page.locator('#enter').click({ timeout: 60_000 });
  await page.locator('.v-exit').click({ timeout: 60_000 });
  await expect(page).toHaveURL('/');
  await expect(page.locator('#back')).toBeHidden();
  await expect(root).toHaveAttribute('data-mode', 'street', { timeout: 25_000 });
  await expect(root).toBeFocused();
  await expect(page.locator('.st-dock')).toBeHidden();
  await expect(page.locator('#loading')).toBeHidden();
  expect(await streetPose(page)).toEqual(before);

  const moved = () => expect.poll(async () => {
    const now = await streetPose(page);
    return Math.hypot(now.x - before.x, now.z - before.z);
  }, { timeout: 35_000 }).toBeGreaterThan(0.13);
  if (isMobile) {
    const stick = page.locator('.walk-stick');
    await expect(stick).toBeVisible();
    const box = await stick.boundingBox();
    const session = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ x: box.x + box.width / 2, y: box.y + box.height * .83 }]);
    await moved();
    await touch('touchEnd', []);
    await expect(stick).not.toHaveClass(/held/);
    await touch('touchStart', [{ x: 160, y: 420 }]);
    await touch('touchMove', [{ x: 300, y: 420 }]);
    await touch('touchEnd', []);
  } else {
    await page.keyboard.down('ArrowDown');
    await moved();
    await page.keyboard.up('ArrowDown');
    await page.keyboard.down('ArrowLeft');
  }
  await expect.poll(async () => Math.abs((await streetPose(page)).yaw - before.yaw), { timeout: 25_000 }).toBeGreaterThan(.04);
  if (!isMobile) await page.keyboard.up('ArrowLeft');
  await expect(root).toHaveAttribute('data-mode', 'street');
});

test('재즈바에서 나와 포스터 위에 마우스를 둔 채 휠로 물러설 수 있다', async ({ page, isMobile }) => {
  test.skip(isMobile, '마우스 휠 조작');
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 820, height: 526 });
  await page.goto('/works/claude-artifact', { waitUntil: 'domcontentloaded' });
  const root = page.locator('#street');
  await expect(root).toHaveAttribute('data-mode', 'front', { timeout: 90_000 });
  const before = await streetPose(page);
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
  await page.mouse.move(330, 250);
  await page.locator('.v-exit').click();
  await expect(root).toHaveAttribute('data-mode', 'street', { timeout: 25_000 });
  expect(await streetPose(page)).toEqual(before);
  const poster = page.locator('.poster[data-work=claude-artifact]');
  await expect(poster).toBeVisible();
  await poster.hover();
  await page.mouse.wheel(0, 350);
  await expect.poll(async () => {
    const now = await streetPose(page);
    return (now.x - before.x) * Math.sin(before.yaw) + (now.z - before.z) * Math.cos(before.yaw);
  }, { timeout: 35_000 }).toBeGreaterThan(.06);
  await expect(root).toHaveAttribute('data-mode', 'street');
});
