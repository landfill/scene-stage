import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 240_000 });

async function visit(page, path, button) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path + '?q=low&npc=0');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 160_000 });
  await expect(page.locator('#loading')).toHaveCount(0);
  await page.locator(button).click();
}

test('StepChase 훈련에서 진행 중 초점을 잃지 않고, 무기를 고르고 일시정지한다', async ({ page }) => {
  await visit(page, '/games/stepchase', '#cabinet');
  const game = page.locator('.stepchase');
  const start = game.locator('[data-action="start-match"]');
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  const altitude = game.locator('.altitude .num');
  const before = await altitude.textContent();
  const step = game.locator('[data-step-btn].hint-glow');
  await expect(step).toBeInViewport({ ratio: 1 });
  const focused = await step.elementHandle();
  await focused.focus();
  await page.keyboard.press('Space');
  await expect(altitude).not.toHaveText(before);
  expect(await focused.evaluate(button => button === document.activeElement)).toBe(true);
  const incorrect = game.locator('[data-step-btn]:not(.hint-glow)');
  // 직전 한 칸의 짧은 재입력 대기 시간이 지날 때까지 시도한다.
  await expect.poll(async () => {
    await incorrect.click();
    return game.locator('.tutorial-hud-desc[role="status"]').count();
  }).toBe(1);
  await expect(game.locator('.tutorial-hud-desc')).toContainText('눌러 보세요');
  await expect(game.locator('.tutorial-progress-pill')).toContainText('1 / 6');
  const arrow = game.locator('[data-weapon="piercing"]');
  await arrow.click();
  await expect(arrow).toHaveAttribute('aria-pressed', 'true');
  await arrow.click();
  await expect(arrow).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('p');
  await expect(game.locator('[data-action="resume"]')).toBeVisible();
  await page.keyboard.press('p');
  await expect(game.locator('[data-action="resume"]')).toHaveCount(0);
});

test('홀덤에서 공용 카드와 액션을 함께 보고, 용어집을 열어도 베팅하지 않는다', async ({ page, isMobile }) => {
  await visit(page, '/card-room', '#enter');
  const table = page.locator('.whd');
  const call = table.locator('[data-a="call"]');
  await expect(call).toBeVisible({ timeout: 45_000 });
  for (const selector of ['.boardrow', '.me .hole', '.btns', '.sizes']) {
    await expect(table.locator(selector)).toBeInViewport({ ratio: 1 });
  }
  await table.locator('#glossBtn').click();
  await table.locator('#glossClose').focus();
  await page.keyboard.press('f');
  await expect(call).toBeVisible();
  await page.keyboard.press('Escape');
  await table.locator('[data-f="0.5"]').click();
  await expect(table.locator('[data-f="0.5"]')).toHaveAttribute('aria-pressed', 'true');
  await call.click();
  if (isMobile) {
    await table.locator('#reviewBtn').click();
    await expect(table.locator('#reviewClose')).toBeVisible();
  }
  await expect(table.locator('.verdict')).toBeVisible();
  await expect(table.locator('.assumption')).toContainText('남은 상대');
  await expect(table.locator('.grid button')).toHaveCount(169);
  await table.locator('[data-cell="0"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(table.locator('[data-cell="1"]')).toBeFocused();
  await expect(table.locator('.rinfo')).toContainText('AKs');
  if (isMobile) {
    await page.keyboard.press('Escape');
    await expect(table.locator('#reviewClose')).toBeHidden();
    await expect(table.locator('#reviewBtn')).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(table).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('scene-stage:holdem-table')));
  expect(saved.log).toHaveLength(1);
  expect(saved.log[0].choice).toBe('call');
});
