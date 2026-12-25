import { test, expect } from '@playwright/test';

test('Tab으로 이용 안내를 열고 닫아도 선반의 방향키 탐색 순서는 바뀌지 않는다', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 키보드');
  await page.goto('/video');
  const spines = page.locator('.spine');
  const order = () => spines.evaluateAll(list => list.map(tape => tape.tabIndex));
  const before = await order();
  expect(before).toContain(-1);
  await page.locator('#sfx').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#help')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#close-guide')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#sfx')).toBeFocused();
  expect(await order()).toEqual(before);
});

test('좁은 선반에서 분류와 좌우 넘김이 테이프를 덮지 않고 따로 눌린다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '터치 선반 검사');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/video');
  const music = page.locator('#row-music');
  const spines = music.locator('.spines');
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await music.scrollIntoViewIfNeeded();
    await expect(music.locator('.next')).toBeVisible();
    const tag = await music.locator('.filter').boundingBox();
    const next = await music.locator('.next').boundingBox();
    const tape = await spines.locator('.spine').first().boundingBox();
    expect(next.y + next.height).toBeLessThanOrEqual(tape.y);
    expect(tag.x + tag.width).toBeLessThanOrEqual(next.x);
    await music.locator('.next').tap();
    await expect.poll(() => spines.evaluate(el => el.scrollLeft)).toBeGreaterThan(20);
    await music.locator('.prev').tap();
    await expect.poll(() => spines.evaluate(el => el.scrollLeft)).toBeLessThan(2);
    await expect(page).toHaveURL('/video');
  }
  await page.locator('#filter-scene').tap();
  await expect(page.locator('#row-scene')).toHaveClass(/focused/);
  await expect(music).toBeHidden();
});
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

test('데크 전용 글꼴이 없어도 검색 결과 표시와 투입구는 서로의 영역을 침범하지 않는다', async ({ page }) => {
  await page.route(/\/(?:barlow-condensed|vt323)-[^/]*\.woff2?$/, route => route.abort());
  await page.goto('/video');
  await page.locator('#ask').fill('없는테이프-987654');
  await expect(page.locator('#vfd-pos')).toHaveText('NO SIG');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [300, 320, 362, 390, 396, 430, 514, 520, 800, 840]) {
    await page.setViewportSize({ width, height: 844 });
    const vfd = await page.locator('.vfd').boundingBox();
    for (const selector of ['#vfd-channel', '#vfd-pos']) {
      const r = await page.locator(selector).boundingBox();
      expect(r.x, width + selector).toBeGreaterThanOrEqual(vfd.x);
      expect(r.x + r.width, width + selector).toBeLessThanOrEqual(vfd.x + vfd.width);
    }
    const slot = await page.locator('#deck-slot').boundingBox();
    if (slot) expect(slot.width, width + 'px VHS').toBeGreaterThanOrEqual(34);
  }
});

test('가로 전체 화면에서 피아노 리모컨과 탐색 막대가 제목·재생 버튼을 가리지 않는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/video/works/after-the-rain-corridor/play');
  await expect(page.locator('#screen-play')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#remote')).toContainText('빠르기');
  for (const [width, height] of [[568, 320], [600, 320], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const title = await page.locator('#osd-bl').boundingBox();
    const play = await page.locator('#screen-play').boundingBox();
    const track = await page.locator('#track').boundingBox();
    expect(title.x + title.width).toBeLessThanOrEqual(width);
    expect(title.y + title.height).toBeLessThan(play.y);
    expect(play.y + play.height).toBeLessThan(track.y);
    for (const key of await page.locator('#deck .deck-keys .key').all()) {
      const box = await key.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.x).toBeGreaterThanOrEqual(track.x + track.width);
    }
  }
});

test('팝업북 리모컨에서 장 번호를 모두 누를 수 있고 화면을 돌려도 재생 단추가 가려지지 않는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    HTMLElement.prototype.requestFullscreen = () => Promise.reject(new Error('fullscreen unavailable'));
  });
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/video/works/ai-popup-book/play');
  const play = page.locator('#screen-play');
  await expect(play).toBeVisible({ timeout: 30_000 });
  await page.locator('#k-full').click();
  const chapters = page.locator('#remote [data-c="chapter"]');
  await expect(chapters).toHaveCount(15);
  for (const [width, height] of [[320, 480], [390, 844], [530, 300], [568, 320], [667, 375]]) {
    await page.setViewportSize({ width, height });
    const keys = await page.locator('#deck .deck-keys .key').evaluateAll(list => list.map(el => el.getBoundingClientRect().toJSON()));
    expect(keys.every(key => key.width >= 44 && key.height >= 44), width + 'px').toBe(true);
    const rows = await chapters.evaluateAll(list => new Set(list.map(el => el.getBoundingClientRect().top)).size);
    expect(rows, width + 'px').toBeLessThanOrEqual(width > height ? 1 : 2);
    await expect(chapters.last()).toBeInViewport({ ratio: 1 });
    const box = await play.boundingBox();
    const deck = await page.locator('#deck').boundingBox();
    expect(box.y + box.height, width + 'px').toBeLessThan(deck.y);
    await play.click({ trial: true });
  }
});

test('선반 끝에 일부만 보이는 테이프를 가리켜도 같은 작품을 누를 수 있고, 세로 휠도 막히지 않는다', async ({ page, isMobile }) => {
  test.skip(isMobile, '마우스와 트랙패드 검사');
  await page.setViewportSize({ width: 1100, height: 670 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/video');
  await page.evaluate(() => document.fonts.ready);
  const row = page.locator('#row-music .spines');
  await row.scrollIntoViewIfNeeded();
  const point = await row.evaluate(list => {
    const right = list.getBoundingClientRect().right;
    for (const tape of list.querySelectorAll('button')) {
      const rect = tape.getBoundingClientRect();
      if (rect.left < right && rect.right > right) {
        return { slug: tape.dataset.tape, x: (rect.left + right) / 2, y: rect.y + 34 };
      }
    }
  });
  expect(point).toBeTruthy();
  await page.mouse.move(point.x, point.y);
  await expect(page.locator('#tape-' + point.slug)).toHaveClass(/current/);
  expect(await row.evaluate(el => el.scrollLeft)).toBe(0);
  // 작은 휠 입력이 선반의 스냅 위치에 붙어 사라져서는 안 된다.
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 4);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  await page.mouse.click(point.x, point.y);
  await expect(page).toHaveURL('/video/works/' + point.slug);
});

test('빈 결과에서 제안하는 검색어는 고른 분류에 있는 작품을 찾는다', async ({ page }) => {
  for (const [category, missing] of [['scene', '재즈'], ['music', '시 낭송']]) {
    await page.goto('/video?category=' + category);
    const ask = page.locator('#ask');
    await ask.fill('없는테이프');
    await expect(page.locator('#rack-empty')).toBeVisible();
    await expect(page.locator('[data-suggest="' + missing + '"]')).toBeHidden();
    const choices = await page.locator('.suggest-chip:visible').allTextContents();
    expect(choices.length).toBeGreaterThan(1);
    for (const term of choices) {
      await ask.fill('없는테이프');
      await page.locator('[data-suggest="' + term + '"]').click();
      await expect(page.locator('#rack-empty')).toBeHidden();
      await expect(page.locator('#filter-' + category)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.faceout').first()).toBeVisible();
    }
  }
});
