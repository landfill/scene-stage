// 문화예술 거리(시제품): 거리 → 표지판 → 건물 앞 → 입장 → 감상 → 나오기
import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

const venueOf = (w) => (w.category === 'scene' ? 'cinema' : 'hall');
const sign = { hall: '공연장', cinema: '극장' };
/** 표지판 작품 판의 이름(src/street/main.ts의 plateLabel과 같다) */
const plate = (w) => (w.artist ? `${w.title} · ${w.subtitle}` : w.spine);

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
const street = (page) => page.locator('#street');
async function open(page, path = '/street') {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);
// GPU 없는 헤드리스 환경에서는 Kenny G 무대를 준비하는 데 1~2분이 걸릴 수 있다
async function expectPlaying(page) {
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 180_000 });
  const now = venue.locator('.v-now');
  const a = seconds(await now.textContent());
  await expect.poll(async () => seconds(await now.textContent()), { timeout: 20_000 }).toBeGreaterThan(a);
}

test.describe.configure({ timeout: 300_000 });

test('첫 화면은 거리와 표지판이다(머리·바닥글 없이)', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(street(page)).toHaveAttribute('data-render', 'on');
  const nav = page.getByRole('navigation', { name: '표지판' });
  await expect(nav.getByRole('button')).toHaveCount(2 + works.length);
  await expect(nav.getByRole('button', { name: /오늘의 무대 · 공연장/ })).toBeVisible();
  await expect(nav.getByRole('button', { name: /오늘의 장면 · 극장/ })).toBeVisible();
  for (const w of works) await expect(nav.getByRole('button', { name: `${plate(w)} — ${sign[venueOf(w)]}에서 보기`, exact: true })).toBeVisible();
  await expect(page.locator('header, footer')).toHaveCount(0);
  // 거리 그림과 붓질 재료
  for (const f of ['/street/flow.png', '/street/strokes.png']) expect((await page.request.get(f)).status()).toBe(200);
  expect(errors).toEqual([]);
});

test('방향키로 거리를 따라 걷는다', async ({ page }) => {
  await open(page);
  const z = async () => Number(await street(page).getAttribute('data-z'));
  const z0 = await z();
  await page.keyboard.down('ArrowUp');
  await expect.poll(z, { timeout: 15_000 }).toBeLessThan(z0 - 2);
  await page.keyboard.up('ArrowUp');
});

for (const work of works) {
  test(`${work.title}: 표지판 → ${sign[venueOf(work)]} 앞 → 입장 → 감상 → 나오기`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: `${plate(work)} — ${sign[venueOf(work)]}에서 보기`, exact: true }).click();
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(street(page)).toHaveAttribute('data-at', venueOf(work));
    await expect(page).toHaveURL(new RegExp(`/street\\?at=${venueOf(work)}&work=${work.slug}$`));
    const bill = page.locator('#bill');
    await expect(bill.getByRole('heading', { level: 3 })).toHaveText(work.title);
    await expect(bill.getByRole('link', { name: /원본 서비스/ })).toHaveAttribute('href', work.originalUrl);
    await expect(page.getByRole('group', { name: '포스터' }).getByRole('button', { pressed: true })).toHaveCount(1);
    await page.locator('#enter').click();
    const venue = page.locator('#venue');
    await expect(venue).toBeVisible();
    await expect(venue).toHaveAttribute('data-venue', venueOf(work));
    await expect(street(page)).toHaveAttribute('data-render', 'off');
    await expectPlaying(page);
    // 일시정지하면 시계가 멈춘다
    await page.keyboard.press('Space');
    await expect(venue).toHaveAttribute('data-phase', 'paused');
    const t = await venue.locator('.v-now').textContent();
    await page.waitForTimeout(1500);
    await expect(venue.locator('.v-now')).toHaveText(t);
    // 나가면 같은 건물 앞, 같은 포스터에 초점
    await page.keyboard.press('Escape');
    await expect(venue).toBeHidden();
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(street(page)).toHaveAttribute('data-render', 'on');
    await expect(page).toHaveURL(new RegExp(`at=${venueOf(work)}&work=${work.slug}$`));
    await expect(page.locator(`.poster[data-work="${work.slug}"]`)).toBeFocused();
    await expect(venue.locator('canvas, audio, video')).toHaveCount(0);
    // 거리로 돌아간다
    await page.getByRole('button', { name: /거리로/ }).click();
    await expect(street(page)).toHaveAttribute('data-mode', 'street');
    await expect(page).toHaveURL(/\/street$/);
    expect(errors).toEqual([]);
  });
}

test('공연장에서는 포스터 두 장 가운데 고른다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/street?at=hall');
  const hall = works.filter((w) => venueOf(w) === 'hall');
  await expect(page.locator('#bill h3')).toHaveText(hall[0].title);
  await page.locator(`.poster[data-work="${hall[1].slug}"]`).click();
  await expect(page.locator('#bill h3')).toHaveText(hall[1].title);
  await expect(page).toHaveURL(new RegExp(`at=hall&work=${hall[1].slug}$`));
  // 방향키로도 바꾼다
  await page.locator(`.poster[data-work="${hall[1].slug}"]`).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#bill h3')).not.toHaveText(hall[1].title);
});

test('주소로 바로 들어오면 그 건물 앞에서 시작하고, 뒤로가기로 감상 → 건물 앞 → 거리', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: /오늘의 장면 · 극장/ }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#venue')).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(/\/street$/);
  // 새로고침해도 같은 건물 앞
  await page.goto('/street?at=cinema&work=love-affair');
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 60_000 });
  await page.reload();
  await expect(street(page)).toHaveAttribute('data-at', 'cinema', { timeout: 60_000 });
  await expect(page.locator('#bill h3')).toHaveText('Love Affair');
});

test('같은 건물에 세 번 들어갔다 나와도 남는 것이 없다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/street?at=cinema');
  for (let i = 0; i < 3; i++) {
    await page.locator('#enter').click();
    await expect(page.locator('#venue')).toHaveAttribute('data-phase', /loading|playing/, { timeout: 60_000 });
    await page.locator('#venue [data-act="exit"]').first().click();
    await expect(page.locator('#venue')).toBeHidden();
    await expect(street(page)).toHaveAttribute('data-render', 'on');
  }
  await expect(page.locator('#venue *')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('키보드만으로 표지판에서 첫 재생까지', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 키보드');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('.spot.arm[data-go="hall"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('.poster[aria-pressed="true"]')).toBeFocused();
  for (let i = 0; i < 8 && !(await page.locator('#enter').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(page.locator('#enter')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectPlaying(page);
});

test('화면 너비마다 가로 넘침이 없다', async ({ page }) => {
  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await open(page, '/street?at=hall');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over, `${w}px`).toBeLessThanOrEqual(0);
    // 프로그램 카드의 입장 버튼은 화면 안에 있다
    const box = await page.locator('#enter').boundingBox();
    expect(box && box.y + box.height <= h && box.x >= 0 && box.x + box.width <= w, `${w}px 입장 버튼`).toBeTruthy();
  }
});
