import { test, expect } from '@playwright/test';

function koreanKey(page, key, code, isComposing = false) {
  return page.evaluate(options => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true }));
  }, { key, code, isComposing });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('목록에서 장소와 이어 볼 자리를 읽고 감상실 영역을 제목으로 찾을 수 있다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ss-resume', JSON.stringify({ 'after-the-rain-corridor': 24 })));
  await page.goto('/?view=2d');
  await page.locator('.st-find').click();
  await page.locator('[data-filter=resume]').click();
  const item = page.locator('[data-play=after-the-rain-corridor]');
  await expect(item).toHaveAccessibleName(/88번가 피아노홀.*1:24.*비가 그친 복도.*0:24부터 이어서.*이어 보기/);
  await item.click();
  const room = page.getByRole('region', { name: /88번가 피아노홀.*비가 그친 복도/ });
  await expect(room).toHaveAttribute('data-phase', /playing|paused/, { timeout: 30_000 });
  const mute = room.locator('.v-mute');
  await expect(mute).toHaveAttribute('aria-keyshortcuts', 'M');
  await koreanKey(page, 'ㅡ', 'KeyM', true);
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  await koreanKey(page, 'ㅡ', 'KeyM');
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
});

test('데크의 작품 제목, 인쇄된 버튼 이름과 한글 자판의 재생·음소거 단축키', async ({ page }) => {
  await page.goto('/video/works/claude-artifact/play');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('After the Last Word 감상');
  const play = page.locator('#k-play');
  await expect(play).toHaveAccessibleName('재생 Play');
  await page.locator('#screen-play').click();
  await expect(play).toHaveAccessibleName('일시정지 Pause');
  await play.focus();
  await koreanKey(page, 'ㅏ', 'KeyK');
  await expect(play).toHaveAccessibleName('재생 Play');
  await koreanKey(page, 'ㅡ', 'KeyM');
  await expect(page.locator('#k-mute')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#k-eject').click();
  await expect(page.locator('#deck-title')).toBeHidden();
});
