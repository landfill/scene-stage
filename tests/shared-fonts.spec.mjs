import { test, expect } from '@playwright/test';

test('거리와 비디오 가게는 같은 한글 글꼴 세 벌을 쓴다', async ({ page }) => {
  const urls = new Set();
  page.on('request', request => {
    if (request.resourceType() === 'font' && /gowun-/.test(request.url())) urls.add(request.url());
  });
  await page.goto('/video');
  await expect(page.locator('.pv.in')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(urls.size).toBe(3);
  for (const url of urls) expect(url).toMatch(/gowun-(batang|dodum)-street-(400|700)/);
  await page.goto('/?view=2d');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1');
  await page.evaluate(() => document.fonts.ready);
  expect(urls.size).toBe(3);
});

test('부분 글꼴을 못 받으면 같은 계열의 한글 글꼴 조각으로 돌아간다', async ({ page }) => {
  const errors = [];
  const chunks = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.ok() && /gowun-dodum-\d+-400-normal/.test(response.url())) chunks.push(response.url());
  });
  await page.route(/gowun-dodum-street-400/, route =>
    route.request().resourceType() === 'font' ? route.abort() : route.continue());
  await page.goto('/video');
  await expect(page.locator('.pv.in')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const faces = [...document.fonts].filter(face => face.family.includes('Gowun Dodum'));
    return faces.some(face => face.status === 'loaded') && !faces.some(face => face.status === 'error');
  })).toBe(true);
  expect(chunks.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('자막과 리모컨의 글자도 공용 글꼴 범위에 들어간다', async ({ page }) => {
  await page.goto('/video');
  await expect(page.locator('.pv.in')).toBeVisible();
  const missing = await page.evaluate(async () => {
    const result = [];
    for (const [font, letters] of [['700 16px "Gowun Batang"', '낡곁잦'], ['16px "Gowun Dodum"', '빠양국']]) {
      for (const letter of letters) {
        if (!(await document.fonts.load(font, letter)).length) result.push(letter);
      }
    }
    return result;
  });
  expect(missing).toEqual([]);
});
