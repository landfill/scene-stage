import { test, expect } from '@playwright/test';
import records from '../src/data/works.json' with { type: 'json' };

const titles = [...records].sort((a, b) => a.featuredOrder - b.featuredOrder);
const player = 'claude-artifact'; // WebGL 없이 재생하는 녹음 테이프
const coverSlugs = (page) => page.locator('#faces .faceout').evaluateAll((buttons) => buttons.map((b) => b.dataset.tape));
const channel = (page) => page.locator('#preview .pv.in .pv-card b').last();

test('표지를 세 장씩 넘기고 데크에서 같은 순서로 탐색한다', async ({ page }) => {
  await page.goto('/video');
  await expect(page.getByRole('link', { name: '거리로 나가기' })).toHaveAttribute('href', '/');
  await expect(page.locator('#corner-title')).toBeVisible();
  await page.getByRole('button', { name: '다음 표지' }).click();
  expect(await coverSlugs(page)).toEqual(titles.slice(3, 6).map((w) => w.slug));
  await expect(channel(page)).toHaveText(titles[3].title);
  await page.locator('#preview-prev').click();
  await expect(channel(page)).toHaveText(titles[2].title);
  expect(await coverSlugs(page)).toEqual(titles.slice(0, 3).map((w) => w.slug));
  await page.locator('#preview-open').click();
  await expect(page.locator('#ins-title')).toHaveText(titles[2].title);
  await expect(page.locator('#ins-play')).toBeInViewport();
  await page.locator('#ins-close').click();
  await expect(page.locator('#preview-open')).toBeFocused();
});

test('찾기·정렬·대여 기록을 표지와 옆면에 함께 표시한다', async ({ page }) => {
  await page.addInitScript((slug) => localStorage.setItem('ss-rental', JSON.stringify({ [slug]: ['2026-04-21'] })), player);
  await page.goto('/video');
  for (const id of ['face', 'tape']) {
    const button = page.locator(`#${id}-${player}`);
    await expect(button).toHaveAttribute('data-watched', '');
    await expect(button).toHaveAccessibleName(/4월 21일에 봄/);
  }
  await page.locator('[data-sort="runtime"]').click();
  expect(await coverSlugs(page)).toEqual([...titles].sort((a, b) => a.runtime - b.runtime).slice(0, 3).map((w) => w.slug));
  await page.keyboard.press('/');
  await expect(page.locator('#ask')).toBeFocused();
  await page.locator('#ask').fill('After the Last Word');
  await expect(page.locator('#faces .faceout')).toHaveCount(1);
  await expect(page.locator('#preview-next')).toBeDisabled();
  await expect(page.locator('#preview-play')).toBeEnabled();
  await page.locator('#ask').fill('1917');
  await expect(channel(page)).toHaveText('1917');
  await expect(page.locator('#osd-tr')).toBeEmpty();
  await expect(page.locator('#preview .pv.in .pv-time').last()).toHaveText('5:09');
  await expect(page.locator('#rows')).toBeHidden();
  await page.locator('#ask').press('Enter');
  await expect(page.locator('#face-1917')).toBeFocused();
  await page.locator('#ask').fill('없는테이프');
  await expect(page.locator('#preview-play')).toBeDisabled();
  await expect(page.locator('#preview-open')).toBeDisabled();
  await page.locator('#filter-all').click();
  await expect(page.locator('#preview-next')).toBeEnabled();
});

test('모바일에서 표지를 옆으로 밀면 상세 화면을 열지 않고 다음 세 장을 보여 준다', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile, '터치 탐색은 모바일에서만 확인');
  await page.goto('/video');
  const b = await page.locator('#faces').boundingBox();
  const x = Math.round(b.x + b.width * .75);
  const y = Math.round(b.y + b.height / 2);
  if (browserName === 'chromium') {
    const touch = await page.context().newCDPSession(page);
    for (const [type, distance] of [['touchStart', 0], ['touchMove', 50], ['touchMove', 105], ['touchEnd', 105]]) {
      const touchPoints = type === 'touchEnd' ? [] : [{ x: x - distance, y }];
      await touch.send('Input.dispatchTouchEvent', { type, touchPoints });
    }
  } else {
    // WebKit에는 CDP가 없다. 같은 표지에 터치 포인터의 이동과 해제를 보낸다.
    const face = page.locator('#faces .faceout').last();
    for (const [type, distance] of [['pointerdown', 0], ['pointermove', 50], ['pointermove', 105], ['pointerup', 105]]) {
      await face.dispatchEvent(type, { pointerType: 'touch', isPrimary: true, clientX: x - distance, clientY: y });
    }
  }
  await expect(page.locator('#faces .faceout').first()).toHaveAttribute('data-tape', titles[3].slug);
  await expect(page.locator('#inspect')).not.toBeVisible();
  await page.locator('#faces .faceout').first().tap();
  await expect(page.locator('#inspect')).toBeVisible();
});

test('바로 재생에서 꺼내면 TV가 다시 켜지고 찾기와 키보드 초점이 남는다', async ({ page }) => {
  test.skip(!process.env.DECK, '데크 재생 검사는 DECK=1에서만');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/video?q=After+the+Last+Word');
  await page.locator('#preview-play').click();
  await expect(page).toHaveURL(`/video/works/${player}/play`);
  await expect(page.locator('#vfd-mode')).toHaveText('PLAY ▶', { timeout: 30_000 });
  await page.locator('#k-eject').click();
  await expect(page.locator('#screen')).toHaveAttribute('data-state', 'preview');
  await expect(page.locator('#ask')).toHaveValue('After the Last Word');
  await expect(page.locator('#preview-play')).toBeFocused();
  await expect(page.locator('#work-host > *')).toHaveCount(0);
  expect(errors).toEqual([]);
});
