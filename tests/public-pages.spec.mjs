import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { VENUES, CABINET_PATH } from '../src/street/layout.ts';

test('검색용 안내 파일은 공개 페이지의 정식 주소만 한 번씩 가리킨다', async ({ request, page, isMobile }) => {
  test.skip(isMobile, '화면 크기와 무관한 빌드 결과');
  const robots = await request.get('/robots.txt');
  expect(robots.headers()['content-type']).toContain('text/plain');
  const text = await robots.text();
  expect(text).toMatch(/^User-agent: \*$/m);
  const sitemap = new URL(text.match(/^Sitemap: (.+)$/m)[1]);
  expect(sitemap.pathname).toBe('/sitemap.xml');
  const response = await request.get(sitemap.pathname);
  expect(response.headers()['content-type']).toContain('xml');
  const urls = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [...doc.querySelectorAll('urlset > url > loc')].map(loc => loc.textContent);
  }, await response.text());
  const paths = [
    '/', '/video', CABINET_PATH, ...VENUES.map(v => '/' + v.path),
    ...works.flatMap(w => ['/works/' + w.slug, '/video/works/' + w.slug]),
  ];
  expect(urls.sort()).toEqual(paths.map(path => sitemap.origin + path).sort());
  for (const url of urls) {
    const html = await (await request.get(new URL(url).pathname)).text();
    expect(html).toContain(`<link rel="canonical" href="${url}"`);
  }
});

for (const path of ['/', '/video']) {
  test(`${path} 초기 스크립트가 도착하기 전에 첫 화면이 보이고, 준비된 뒤 조작할 수 있다`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release, before, spine;
    const waiting = new Promise(resolve => { release = resolve; });
    await page.route('**/*.{js,css}', async route => { await waiting; await route.continue(); });
    try {
      await page.goto(path, { waitUntil: 'commit' });
      if (path === '/') {
        // WebKit의 IntersectionObserver는 지연시킨 모듈이 도착해야 첫 결과를 줄 수 있다.
        for (const selector of ['.ld-mark', '.ld-town']) {
          const element = page.locator('#loading ' + selector);
          await expect(element).toBeVisible();
          const rect = await element.boundingBox();
          expect(rect.y).toBeGreaterThanOrEqual(0);
          expect(rect.y + rect.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
        }
        expect(await page.locator('#night-guide').count()).toBe(0);
      } else {
        await expect(page.locator('#app[inert][aria-busy=true] #room')).toBeVisible();
        await expect(page.locator('#screen')).toBeInViewport();
        await expect(page.locator('#rows .spine')).toHaveCount(works.length);
        spine = await page.locator('#rows .spine').first().elementHandle();
        before = await page.locator('#screen').boundingBox();
        await expect.poll(() => page.locator('#screen').evaluate(el => getComputedStyle(el, '::before').content)).toContain('테이프 준비 중');
      }
      await expect(page.locator('#entry-help')).toHaveCSS('visibility', 'hidden');
    } finally {
      release();
    }
    await expect(page.locator(path === '/' ? '#street[data-ready="1"]' : '.pv.in')).toBeVisible({ timeout: 35_000 });
    await expect(page.locator('#loading, #app[inert], #app[aria-busy], #entry-help')).toHaveCount(0);
    await expect(page.locator(path === '/' ? '.st-find' : '#preview-open')).toBeEnabled();
    if (path === '/video') {
      await page.evaluate(() => document.fonts.ready);
      const after = await page.locator('#screen').boundingBox();
      expect(Math.abs(after.y - before.y)).toBeLessThan(5);
      expect(await spine.evaluate(el => el.isConnected)).toBe(true);
    }
  });
}

test('바로 재생 주소는 첫 HTML부터 재생 위치에 TV를 놓는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release, before;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/*.js', async route => { await waiting; await route.continue(); });
  try {
    await page.goto('/video/works/1917/play', { waitUntil: 'commit' });
    await expect(page.locator('#app[inert] #room[data-mode="play"] #screen')).toBeVisible();
    await expect(page.locator('.rack')).toBeHidden();
    before = await page.locator('#screen').boundingBox();
  } finally {
    release();
  }
  await expect(page.locator('#screen-play')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  const after = await page.locator('#screen').boundingBox();
  expect(Math.abs(after.y - before.y)).toBeLessThan(5);
  expect(Math.abs(after.width - before.width)).toBeLessThan(2);
});

test('거리의 외부 스타일이 늦어도 첫 풍경과 안내 문구는 먼저 그린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/*.css', async route => { await waiting; await route.continue(); });
  try {
    const style = page.waitForRequest('**/*.css');
    await page.goto('/works/1917?view=2d', { waitUntil: 'commit' });
    await style;
    const loading = page.locator('#loading');
    await expect(loading).toHaveCSS('position', 'fixed');
    await expect(loading.locator('.ld-mark')).toBeVisible();
    await expect(loading.locator('.ld-town')).toBeVisible();
    await expect(page.locator('#entry-help')).toHaveCSS('visibility', 'hidden');
  } finally {
    release();
  }
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('#enter')).toBeVisible();
});

test('사진 거리 번들만 지연되면 복구 링크가 남고 준비되면 사라진다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const flat = /\/flat(?:-[\w-]+\.js|\.ts)(?:\?|$)/;
  await page.route(flat, async route => { await waiting; await route.continue(); });
  const help = page.locator('#entry-help');
  try {
    const request = page.waitForRequest(flat);
    await page.goto('/?view=2d', { waitUntil: 'commit' });
    await request;
    await expect(help).toBeVisible({ timeout: 12_000 });
    const retry = help.getByRole('link', { name: '다시 불러오기' });
    expect(await retry.evaluate(el => el.href)).toBe(page.url());
    await expect(help.locator('a').last()).toHaveAttribute('href', '/video');
  } finally {
    release();
  }
  await expect(page.locator('#street[data-quality="2d"]')).toHaveAttribute('data-ready', '1');
  await expect(help).toHaveCount(0);
});

test.describe('초기 모듈을 실행할 수 없을 때', () => {
  test.use({ javaScriptEnabled: false });
  test('거리와 가게 양쪽에 복구 링크가 남는다', async ({ page }) => {
    for (const path of ['/', '/video']) {
      await page.goto(path);
      const help = page.locator('#entry-help');
      await expect(help).toBeInViewport({ timeout: 10_000 });
      await expect(help).toBeVisible({ timeout: 10_000 });
      await expect(help).toContainText('JavaScript', { useInnerText: true });
      await expect(help.getByRole('link', { name: '다시 불러오기' })).toBeVisible();
      await expect(help.locator('a').last()).toHaveAttribute('href', path === '/' ? '/video' : '/');
    }
  });
});

test('첫 모듈이 끊기면 현재 작품 주소와 장면을 유지한 채 다시 불러올 수 있다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*.js', route => route.abort());
  await page.goto('/works/after-the-rain-corridor?t=8');
  const help = page.locator('#entry-help');
  await expect(help).toBeHidden();
  await expect(help).toBeVisible({ timeout: 12_000 });
  await expect(help).toContainText('화면이 열리지 않나요?', { useInnerText: true });
  const reload = help.getByRole('link', { name: '다시 불러오기' });
  expect(await reload.evaluate(a => a.href)).toBe(page.url());
  await page.unroute('**/*.js');
  await reload.click();
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 35_000 });
  await expect(page.locator('#entry-help')).toHaveCount(0);
  await expect(page).toHaveURL(/\/works\/after-the-rain-corridor$/);
  await expect(page.locator('#enter')).toContainText('0:08 장면부터');
});

test('가게는 첫 표지만 미리 받고 검색·선택·바로 재생 주소에 다른 표지를 끼우지 않는다', async ({ page }) => {
  const seen = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/covers/')) seen.push(path);
  });
  await page.route('**/*.js', route => route.abort());
  const sorted = [...works].sort((a, b) => a.featuredOrder - b.featuredOrder);
  const first = sorted.find(w => w.category === 'music') ?? sorted[0];
  const other = works.find(w => w.category === 'scene');
  const webp = w => w.cover.replace(/\.jpg$/, '.webp');
  for (const [path, expected] of [
    ['/video', [webp(first)]],
    ['/video/works/' + other.slug, [webp(other)]],
    ['/video/works/' + other.slug + '/play', []],
    ['/video?q=1917', []],
    ['/video?tape=' + other.slug, []],
  ]) {
    seen.length = 0;
    await page.goto(path);
    expect(seen, path).toEqual(expected);
  }
});
