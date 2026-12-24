import { test, expect } from '@playwright/test';
import records from '../src/data/works.json' with { type: 'json' };

const titles = [...records].sort((a, b) => a.featuredOrder - b.featuredOrder);

test('표지 코너 키보드 이동과 선반 동기화', async ({ page, isMobile }) => {
  test.skip(isMobile, '키보드 탐색은 데스크톱에서 확인');
  await page.goto('/video');
  await page.locator(`#face-${titles[0].slug}`).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(`#face-${titles[1].slug}`)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(`#face-${titles[2].slug}`)).toBeFocused();
  // 마지막 표지에서 → 누르면 다음 페이지 첫 표지로 넘어간다
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(`#face-${titles[3].slug}`)).toBeFocused();
  // 첫 표지에서 ← 누르면 이전 페이지 마지막 표지로 돌아간다
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator(`#face-${titles[2].slug}`)).toBeFocused();
  // ↓ 로 아래 선반의 같은 테이프 옆면으로 이동하고, ↑ 로 다시 올라온다
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(`#tape-${titles[2].slug}`)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator(`#face-${titles[2].slug}`)).toBeFocused();
});

test('검색 지우기, Esc 복귀, 빈 결과 추천 검색어와 VFD 표시', async ({ page }) => {
  await page.goto('/video');
  const ask = page.locator('#ask');
  const clear = page.locator('#ask-clear');
  await expect(clear).toBeHidden();
  await expect(page.locator('#vfd-pos')).toHaveText(`01/${String(titles.length).padStart(2, '0')}`);

  await ask.fill('없는테이프');
  await expect(clear).toBeVisible();
  await expect(page.locator('#vfd-channel')).toHaveText('CH --');
  await expect(page.locator('#vfd-pos')).toHaveText('NO SIG');
  await expect(page.locator('#rack-empty')).toBeVisible();

  // 빈 결과 추천 검색어로 바로 복구
  await page.locator('.suggest-chip[data-suggest="피아노"]').click();
  await expect(ask).toHaveValue('피아노');
  await expect(page.locator('#rack-empty')).toBeHidden();
  await expect(page.locator('#vfd-channel')).toHaveText(/^CH \d\d$/);
  await expect(page.locator('#vfd-pos')).toHaveText(/^\d\d\/\d\d$/);

  // 지우기 버튼으로 검색어만 비운다
  await clear.click();
  await expect(ask).toHaveValue('');
  await expect(clear).toBeHidden();
  await expect(ask).toBeFocused();

  // Esc 한 번은 입력 지우기, 빈 상태에서 한 번 더 누르면 선반으로 초점 복귀
  await ask.fill('1917');
  await ask.press('Escape');
  await expect(ask).toHaveValue('');
  await ask.press('Escape');
  await expect(ask).not.toBeFocused();
});

test('직접 테이프 주소 진입 시 옆면 노출과 TV 반납 표시', async ({ page }) => {
  const slug = 'after-the-rain-corridor';
  await page.addInitScript((s) => localStorage.setItem('ss-rental', JSON.stringify({ [s]: ['2026-12-24'] })), slug);
  await page.goto(`/video?tape=${slug}`);
  await expect(page.locator('#vfd-channel')).toHaveText('CH 16');
  await expect(page.locator('#preview .pv.in .pv-watched').last()).toHaveText('반납');

  // 가로 스크롤 끝쪽에 있는 테이프도 선반 영역 안에 보이게 스크롤된다
  await expect.poll(async () => {
    const listBox = await page.locator('#row-music .spines').boundingBox();
    const tapeBox = await page.locator(`#tape-${slug}`).boundingBox();
    if (!listBox || !tapeBox) return false;
    return tapeBox.x >= listBox.x - 2 && tapeBox.x + tapeBox.width <= listBox.x + listBox.width + 2;
  }).toBe(true);
});

test('이용 안내 닫기 버튼은 카드 안에 머물고 닫으면 초점이 돌아온다', async ({ page }) => {
  await page.goto('/video');
  await page.locator('#help').click();
  await expect(page.locator('#guide')).toBeVisible();
  const card = await page.locator('.guide-card').boundingBox();
  const close = await page.locator('#close-guide').boundingBox();
  expect(close.x).toBeGreaterThanOrEqual(card.x);
  expect(close.y).toBeGreaterThanOrEqual(card.y);
  expect(close.x + close.width).toBeLessThanOrEqual(card.x + card.width + 1);
  expect(close.y + close.height).toBeLessThanOrEqual(card.y + card.height + 1);

  await page.locator('#close-guide').click();
  await expect(page.locator('#guide')).toBeHidden();
  await expect(page.locator('#help')).toBeFocused();
});

test('모바일 터치 크기와 가로 재생 OSD 겹침 방지', async ({ page, isMobile }) => {
  test.skip(!isMobile, '모바일 터치 레이아웃 확인');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/video?tape=after-the-rain-corridor');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, `${width}px overflow`).toBeLessThanOrEqual(0);
    for (const btn of await page.locator('.sort').all()) {
      const box = await btn.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    for (const id of ['#preview-prev', '#preview-next']) {
      const box = await page.locator(id).boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const subBox = await page.locator('#preview .pv.in .pv-card span').last().boundingBox();
    const openBox = await page.locator('#preview-open span').boundingBox();
    // 긴 부제와 꺼내 보기 버튼이 서로 겹치지 않는다
    const overlap = subBox.x < openBox.x + openBox.width && subBox.x + subBox.width > openBox.x
      && subBox.y < openBox.y + openBox.height && subBox.y + subBox.height > openBox.y;
    expect(overlap, `${width}px preview overlap`).toBe(false);
    // 좁은 화면에서도 VFD 채널 글자가 두 줄로 깨지지 않는다
    const vfdCh = await page.locator('#vfd-channel').boundingBox();
    expect(vfdCh.height, `${width}px vfd channel single-line`).toBeLessThanOrEqual(30);
  }

  // 가로 감상 모드에서 하단 OSD가 데크 조작부와 겹치지 않는다
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/video/works/claude-artifact/play');
  await expect(page.locator('#room')).toHaveClass(/maxed/);
  const osdBox = await page.locator('#osd-bl').boundingBox();
  const deckBox = await page.locator('#deck').boundingBox();
  if (osdBox && osdBox.height > 0 && deckBox) {
    expect(osdBox.y + osdBox.height).toBeLessThanOrEqual(deckBox.y + 32);
  }
});
