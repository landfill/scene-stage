import { expect, test } from '@playwright/test';

const site = 'https://artstreet.life';
const preview = 'https://scene-stage-preview.vercel.app';
const detail = '/works/la-rue-des-souvenirs';
const play = detail + '/play';

// 배포 도메인만 흉내 내고 모든 요청은 로컬 빌드로 돌린다.
// 수집 스크립트를 내려받지 않아도 공식 SDK의 대기열에 남은 전송 내용을 확인할 수 있다.
test.beforeEach(async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (pathname.startsWith('/_vercel/')) return route.fulfill({ contentType: 'text/javascript', body: '' });
    if (origin === baseURL) return route.continue();
    if (origin !== site && origin !== preview) return route.abort();
    const file = route.request().isNavigationRequest() ? pathname.replace(/\/$/, '') + '/index.html' : pathname;
    return route.fulfill({ path: 'dist' + file });
  });
});

const views = page => page.evaluate(() => window.vaq?.filter(([type]) => type === 'pageview').map(([, data]) => data.path));
const ready = page => expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });

test('거리에서 기억의 거리 상세 → 입장 → 뒤로 가기까지 정확히 4 PV', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto(site + '/?q=low&npc=0');
  await ready(page);
  await expect(page.locator('script[data-disable-auto-track="1"]')).toHaveCount(1);
  await page.locator('#sign [data-work="la-rue-des-souvenirs"]').click();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#street')).toHaveAttribute('data-mode', 'front');
  expect(await views(page)).toEqual(['/', detail, play, detail]);
  await page.goBack();
  await expect.poll(() => views(page)).toEqual(['/', detail, play, detail, '/']);
  await page.goForward();
  await expect.poll(() => views(page)).toEqual(['/', detail, play, detail, '/', detail]);
});

test('2D 거리의 공간·새로고침·바로 감상·뒤로 가기와 장면 링크를 구분한다', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : original.call(this, kind, ...args);
    };
  });
  await page.goto(site + '/piano-hall/');
  await ready(page);
  expect(await views(page)).toEqual(['/piano-hall']);
  await page.reload();
  await ready(page);
  expect(await views(page)).toEqual(['/piano-hall']);
  await page.locator('.still-list').click();
  await page.locator('[data-play="la-rue-des-souvenirs"]').click();
  await expect(page.locator('#venue')).toBeVisible();
  expect(await views(page)).toEqual(['/piano-hall', play]);
  await page.goBack();
  await expect.poll(() => views(page)).toEqual(['/piano-hall', play, detail]);

  await page.goto(site + play + '?t=55');
  await ready(page);
  expect(await views(page)).toEqual([detail]);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  expect(await views(page)).toEqual([detail, detail]);
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toBeVisible();
  expect(await views(page)).toEqual([detail, detail, play]);
});

test('비디오 가게는 검색·정렬·선택·테이프 뒤집기를 제외하고 화면별로 기록한다', async ({ page }) => {
  await page.goto(site + '/video');
  await page.locator('[data-sort="runtime"]').click();
  await page.locator('#ask').fill('After the Last Word');
  await page.locator('#ask').press('Enter');
  await page.locator('#face-claude-artifact').click();
  await page.locator('#ins-flip').click();
  await page.locator('#ins-play').click();
  await expect(page.locator('#vfd-mode')).toHaveText('PLAY ▶', { timeout: 20_000 });
  await page.locator('#k-play').click();
  await expect(page.locator('#vfd-mode')).toHaveText('PAUSE');
  await page.locator('#k-seek').evaluate(slider => {
    slider.value = '35';
    slider.dispatchEvent(new Event('change'));
  });
  await page.locator('#k-play').click();
  await expect(page.locator('#vfd-mode')).toHaveText('PLAY ▶');
  await page.goBack();
  const tape = '/video/works/claude-artifact';
  await expect.poll(() => views(page)).toEqual(['/video', tape, tape + '/play', tape]);
  await page.goForward();
  await expect.poll(() => views(page)).toEqual(['/video', tape, tape + '/play', tape, tape + '/play']);
  const url = await page.evaluate(() => {
    const [, beforeSend] = window.vaq.find(([type]) => type === 'beforeSend');
    return beforeSend({ type: 'pageview', url: location.origin + '/video?q=private#test' }).url;
  });
  expect(url).toBe(site + '/video');
});

test('로컬과 미리보기에서는 수집 스크립트를 넣지 않는다', async ({ page, baseURL }) => {
  for (const origin of [baseURL, preview]) {
    await page.goto(origin + '/video');
    await page.locator('#preview-open').click();
    await expect(page.locator('#inspect')).toBeVisible();
    await expect(page.locator('script[src*="/_vercel/insights/"]')).toHaveCount(0);
    expect(await views(page)).toBeUndefined();
  }
});
