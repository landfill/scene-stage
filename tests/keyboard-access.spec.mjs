import { test, expect } from '@playwright/test';

function koreanKey(page, key, code, isComposing = false) {
  return page.evaluate(options => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { ...options, bubbles: true, cancelable: true }));
  }, { key, code, isComposing });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('마우스와 한글 자판으로 거리 안내판을 크게 펼치고 같은 줄로 돌아간다', async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, '터치 확대는 street-sign-sheet에서 검사한다');
  await page.goto('/');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 30_000 });
  const head = page.locator('#sign .head[data-go=hall]');
  const zoom = page.getByRole('button', { name: '안내판 크게 보기' });
  const sheet = page.getByRole('dialog', { name: '아트스트리트 안내판' });
  // macOS WebKit 기본 설정에서 버튼까지 차례로 이동하는 키는 Option+Tab이다.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(head).toBeFocused();
  await expect(page.locator('.sign-caption[data-shortcut]')).toBeVisible();
  await page.keyboard.press('Control+z');
  await koreanKey(page, 'ㅋ', 'KeyZ', true);
  await expect(sheet).toBeHidden();
  await koreanKey(page, 'ㅋ', 'KeyZ');
  await expect(sheet).toBeFocused();
  const sizes = await sheet.locator('button').evaluateAll(nodes => nodes.map(b => Math.min(b.offsetWidth, b.offsetHeight)));
  expect(sizes.length).toBeGreaterThan(10);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(head).toBeFocused();
  const box = await zoom.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await zoom.click();
  await expect(sheet).toBeVisible();
  await sheet.locator('.sheet-head[data-go=hall]').click();
  await expect(page.locator('#street')).toHaveAttribute('data-at', 'hall');
  await expect(sheet).toBeHidden();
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
