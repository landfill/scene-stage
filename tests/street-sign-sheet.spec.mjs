// 크게 펼친 안내판(#120): 휴대폰 첫 화면의 안내판은 줄이 7~11px라 손가락으로 고르기 어렵다.
// 손가락으로 판을 누르면 같은 판의 글이 화면 아래에서 크게 올라오고, 줄을 누르면 그 건물·작품 앞으로 걷는다.
// 마우스·키보드는 지금처럼 판의 줄로 바로 간다.
import { test, expect } from '@playwright/test';

const HOME = /^https?:\/\/[^/]+\/$/;
const street = (page) => page.locator('#street');
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
async function open(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
}
const sheet = (page) => page.getByRole('dialog', { name: '아트스트리트 안내판' });
/** 판의 줄 하나를 손가락으로 눌러 펼친다 */
async function openSheet(page) {
  await page.locator('#sign .line').first().tap();
  await expect(sheet(page)).toBeVisible();
}

test.describe.configure({ timeout: 180_000 });

test('들머리에서 안내판 제목이 첫 건물 이름을 덮지 않고 각 줄을 양쪽에서 누를 수 있다', async ({ page }) => {
  await open(page);
  const missed = await page.locator('#sign button').evaluateAll(buttons => buttons.flatMap(button => {
    const r = button.getBoundingClientRect();
    // 첫 건물 오른쪽 거리 숫자도 제목·지도의 크게 보기 버튼을 누르지 않아야 한다.
    const samples = button === buttons[0] ? [0.25, 0.5, 0.75, 0.9] : [0.25, 0.5, 0.75];
    return samples.flatMap(t => {
      const hit = document.elementFromPoint(r.left + r.width * t, r.top + r.height / 2)?.closest('button');
      return hit === button ? [] : [{ row: button.textContent, t, hit: hit?.textContent }];
    });
  }));
  expect(missed).toEqual([]);
});

test('휴대폰: 손가락으로 누른 안내판이 크게 펼쳐지고, 모든 줄을 44px 넘는 자리로 눌러 그 작품 앞으로 간다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '손가락으로 누르는 휴대폰');
  const errors = collectErrors(page);
  await open(page);
  const nav = page.getByRole('navigation', { name: '표지판' });
  const buttons = nav.getByRole('button');
  const names = await buttons.evaluateAll((bs) => bs.map((b) => b.textContent));
  // 판 위의 줄은 손가락으로 고르기에 작다(이 화면에서 펼치는 까닭)
  const heights = await page.locator('#sign .line').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThan(44);

  await page.locator('#sign .line').nth(2).tap();
  const dialog = sheet(page);
  await expect(dialog).toBeVisible();
  // 판을 눌러도 아직 걷지 않고, 주소도 그대로다
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  await expect(dialog.getByText('지금 여기')).toBeVisible();
  await expect(dialog.locator('.sheet-here')).toContainText('남쪽 들머리');
  // 판의 줄(건물 이름 5, 작품 줄)이 같은 이름으로 다 있고, 모두 손가락으로 누를 만하다
  const inSheet = dialog.locator('.sheet-list').getByRole('button');
  await expect(inSheet).toHaveCount(names.length);
  for (const name of names) await expect(dialog.getByRole('button', { name, exact: true })).toHaveCount(1);
  const vp = page.viewportSize();
  for (const b of await dialog.getByRole('button').all()) {
    await b.scrollIntoViewIfNeeded();
    const box = await b.boundingBox();
    expect(box.height, `${await b.textContent()} 높이`).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x >= 0 && box.x + box.width <= vp.width, '화면 안').toBeTruthy();
  }
  const fontPx = await dialog.locator('.sheet-line').evaluateAll((bs) => Math.min(...bs.map((b) => parseFloat(getComputedStyle(b).fontSize))));
  expect(fontPx).toBeGreaterThanOrEqual(15);
  // 작은 지도도 판과 같은 그림으로 다시 그린다
  const map = dialog.locator('canvas.sheet-map');
  await expect(map).toBeVisible();
  expect(await map.evaluate((c) => c.width)).toBeGreaterThan(100);

  // 작품 줄을 누르면 판의 줄을 누른 것과 같이 그 작품 앞으로 걷는다
  const line = dialog.locator('.sheet-line[data-work]').first();
  const slug = await line.getAttribute('data-work');
  const venue = await line.getAttribute('data-go');
  await line.tap();
  await expect(dialog).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', venue);
  await expect(page).toHaveURL(new RegExp(`/works/${slug}$`));
  // 뒤로 가기는 안내판을 연 거리로 돌아간다(펼친 기록은 고른 곳의 주소로 고쳐 썼다)
  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test('휴대폰: 펼친 안내판은 닫기·Esc·바깥·뒤로 가기로 닫히고, 판의 글자 자리를 눌러도 펼쳐진다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '손가락으로 누르는 휴대폰');
  const errors = collectErrors(page);
  await open(page);
  const dialog = sheet(page);

  // 닫기 → 그 줄에 초점이 돌아온다
  await openSheet(page);
  await dialog.getByRole('button', { name: '안내판 닫기' }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#sign .line').first()).toBeFocused();
  await expect(page).toHaveURL(HOME);
  await expect.poll(() => page.evaluate(() => history.state?.street ?? null)).not.toBe('sign');

  // Esc
  await openSheet(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // 판 바깥(위쪽 어두운 거리)
  await openSheet(page);
  const panel = await dialog.locator('.sheet-panel').boundingBox();
  expect(panel.y).toBeGreaterThan(20);
  await page.touchscreen.tap(page.viewportSize().width / 2, panel.y / 2);
  await expect(dialog).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');

  // 뒤로 가기는 안내판만 닫는다
  await openSheet(page);
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);

  // 줄이 없는 판 위쪽(제목·지도 자리)을 눌러도 펼친다
  const head = await page.locator('#sign .head').first().boundingBox();
  const at = { x: head.x + head.width / 2, y: head.y - 20 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, at)).toBe('sign-open');
  await page.touchscreen.tap(at.x, at.y);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(HOME);
  expect(errors).toEqual([]);
});

test('휴대폰: 건물 앞에서 펼친 안내판으로 고르면 처음 건물 앞 기록이 뒤에 남지 않아, 뒤로 가기와 Esc가 모두 거리로 돌아간다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '손가락으로 누르는 휴대폰');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const pressed = page.getByRole('group', { name: '포스터' }).getByRole('button', { pressed: true });
  /** 88번가 피아노홀 건물 주소로 들어와(건물 앞에 서면 휴대폰 화면에 안내판이 함께 보인다) 펼친 안내판에서 같은 건물의 다른 작품을 고른다 */
  async function pickAtHall() {
    await page.goto('/piano-hall');
    await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    const first = await pressed.getAttribute('data-work');
    await openSheet(page);
    const other = sheet(page).locator(`.sheet-line[data-go="hall"][data-work]:not([data-work="${first}"])`).first();
    const slug = await other.getAttribute('data-work');
    await other.tap();
    await expect(sheet(page)).toBeHidden();
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(page).toHaveURL(new RegExp(`/works/${slug}$`));
    await expect(pressed).toHaveAttribute('data-work', slug);
  }
  // 브라우저 뒤로 가기: 판의 줄을 바로 누른 것과 같이 거리(/)로
  await pickAtHall();
  await page.goBack();
  await expect(page).toHaveURL(HOME);
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  // 화면의 ‘거리로 돌아가기’(Esc): 주소와 화면이 함께 거리로
  await pickAtHall();
  await page.keyboard.press('Escape');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(HOME);
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  expect(errors).toEqual([]);
});

test('데스크톱: 마우스로 누른 안내판의 줄은 펼치지 않고 그대로 그 건물로 간다', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 마우스');
  await open(page);
  await expect(page.locator('#sign-open')).toBeHidden();
  const line = page.locator('#sign .line[data-work]').first();
  const venue = await line.getAttribute('data-go');
  await line.click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', venue);
  await expect(sheet(page)).toBeHidden();
});
