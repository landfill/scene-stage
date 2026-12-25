import { test, expect } from '@playwright/test';

// 공유 오디오가 시작되지 않는 기기를 재현한다. 작품이나 화면 시계는 바꾸지 않는다.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(Type, args) {
        const audio = Reflect.construct(Type, args);
        const resume = audio.resume.bind(audio);
        void audio.suspend();
        audio.resume = async () => {};
        window.restoreOutput = () => { audio.resume = resume; };
        return audio;
      },
    });
  });
});

test('오디오가 멈추면 감상실은 선택한 장면에 머물고 다시 재생할 수 있다', async ({ page }) => {
  await page.goto('/works/whitney?t=32');
  await page.locator('#enter').click({ timeout: 60_000 });
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 30_000 });
  await expect(venue).toHaveAttribute('data-phase', 'paused', { timeout: 8000 });
  const retry = venue.locator('.v-start');
  await expect(retry).toContainText('다시 재생');
  await expect(retry).toBeVisible();
  await expect(venue.locator('.v-now')).toHaveText('0:32');
  await page.evaluate(() => window.restoreOutput());
  await retry.click();
  await expect(venue).toHaveAttribute('data-phase', 'playing');
  await expect(retry).toBeHidden();
  await expect(venue.locator('.v-seek')).toBeEnabled();
});

test('비디오 가게에서는 오디오가 시작되지 않아도 같은 테이프를 다시 재생할 수 있다', async ({ page }) => {
  await page.goto('/video/works/whitney/play');
  const play = page.locator('#screen-play');
  await play.click({ timeout: 30_000 });
  const deck = page.locator('#deck');
  await expect(deck).toHaveAttribute('data-state', 'playing');
  await expect(deck).toHaveAttribute('data-state', 'paused', { timeout: 8000 });
  await expect(page.locator('#osd-tl')).toContainText('오디오');
  await expect(play).toContainText('다시 재생');
  await page.evaluate(() => window.restoreOutput());
  await play.click();
  await expect(deck).toHaveAttribute('data-state', 'playing');
  await expect(play).toBeHidden();
  await expect(page).toHaveURL(/\/video\/works\/whitney\/play$/);
});

test('오디오가 멈춰도 독립적으로 진행하는 영상은 계속 재생한다', async ({ page }) => {
  await page.goto('/video/works/1917/play');
  await page.locator('#screen-play').click({ timeout: 30_000 });
  await expect(page.locator('#track-now')).toHaveText(/^0:0[3-9]$/, { timeout: 12_000 });
  await expect(page.locator('#deck')).toHaveAttribute('data-state', 'playing');
  await expect(page.locator('#screen-play')).toBeHidden();
});
