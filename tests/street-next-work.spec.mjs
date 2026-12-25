// 감상실 다음 작품 넘어가기(#121): 한 편이 끝나면 같은 건물의 다음 작품으로 방을 나가지 않고 바로 넘어간다.
// 자동 전환하지 않고 사용자가 버튼을 눌렀을 때만 넘어가며, 마지막 작품·갤러리에서는 버튼을 숨긴다.
// 주소는 replaceState로 갱신하고, Esc로 돌아가면 마지막에 본 작품의 포스터 앞에 선다.
import { test, expect } from '@playwright/test';

const HOME = /^https?:\/\/[^/]+\/$/;
const street = (page) => page.locator('#street');

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function open(page, path = '/') {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}

const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);

async function expectPlaying(page) {
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 180_000 });
  const now = venue.locator('.v-now');
  const a = seconds(await now.textContent());
  await expect.poll(async () => seconds(await now.textContent()), { timeout: 20_000 }).toBeGreaterThan(a);
}

async function seekToEnd(page) {
  const venue = page.locator('#venue');
  await venue.locator('.v-seek').evaluate((s) => {
    s.value = String(Number(s.max) - 1);
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if ((await venue.getAttribute('data-phase')) === 'paused') await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
}

test.describe.configure({ timeout: 300_000 });

test('피아노홀: 끝나도 자동 전환되지 않고 다음 곡 버튼으로 방을 유지한 채 넘어가며, 마지막 곡에서는 숨기고 Esc로 돌아가면 마지막 본 작품 앞에 선다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const nav = page.getByRole('navigation', { name: '표지판' });
  await nav.getByRole('button', { name: /^88번가 피아노홀\(/ }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  // 휴대폰 화면에서는 벽 오른쪽 끝 포스터가 화면 밖이라, 보이는 〈저녁 종소리〉에서 다음 작품 버튼으로 끝에서 두 번째 곡 앞에 선다
  await page.locator('.poster[data-work="evening-chorale"]').click();
  await expect(page).toHaveURL(/\/works\/evening-chorale$/);
  await page.locator('#poster-next').click();
  await expect(page).toHaveURL(/\/works\/la-rue-des-souvenirs$/);
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 30_000 });
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await expect(street(page)).toHaveAttribute('data-render', 'room');
  await expect(venue.locator('.v-next')).toBeHidden();

  await seekToEnd(page);
  await expect(venue.locator('.v-over-line')).toHaveText('막이 내렸습니다');
  const nextBtn = venue.locator('.v-next');
  await expect(nextBtn).toBeVisible();
  await expect(nextBtn).toHaveText('다음 곡 ›');
  await expect(nextBtn).toHaveAttribute('aria-label', '다음 곡: 접어 둔 무도회');

  // 자동 전환 금지: 기다려도 끝난 상태와 현재 작품이 유지된다
  await page.waitForTimeout(1200);
  await expect(venue).toHaveAttribute('data-phase', 'ended');
  await expect(page).toHaveURL(/\/works\/la-rue-des-souvenirs\/play$/);
  await expect(venue.locator('.v-title')).toContainText('기억의 거리');

  const historyLen = await page.evaluate(() => history.length);
  await nextBtn.click();

  // 방을 나가지 않고 같은 감상실에서 주소만 replaceState로 바꾼다
  await expect(street(page)).toHaveAttribute('data-mode', 'venue');
  await expect(street(page)).toHaveAttribute('data-render', 'room');
  await expect(page).toHaveURL(/\/works\/valse-en-re-mineur\/play$/);
  expect(await page.evaluate(() => history.length)).toBe(historyLen);
  await expect(venue.locator('.v-title')).toContainText('접어 둔 무도회');
  await expectPlaying(page);
  await expect(venue.locator('.v-host > *')).toHaveCount(1);

  // 마지막 곡이 끝나면 다음 곡 버튼이 나타나지 않는다(처음으로 순환하지 않음)
  await seekToEnd(page);
  await expect(venue.locator('.v-over-line')).toHaveText('막이 내렸습니다');
  await expect(venue.locator('.v-next')).toHaveCount(0);
  await expect(venue.locator('.v-live')).toHaveText('끝났습니다. 다시 보거나 나갈 수 있습니다.');

  // Esc로 돌아가면 마지막에 본 작품의 포스터 앞에 서고, 뒤로 가기 한 번으로 거리로 돌아간다
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'hall');
  await expect(page).toHaveURL(/\/works\/valse-en-re-mineur$/);
  await expect(page.locator('#bill h3')).toHaveText('접어 둔 무도회');
  await expect(page.locator('.poster[data-work="valse-en-re-mineur"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.poster[data-work="valse-en-re-mineur"]')).toBeFocused();

  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  expect(errors).toEqual([]);
});

test('재즈바: 끝난 뒤 다음 곡 버튼으로 넘어가고, 뒤로 가기 한 번으로 마지막 본 작품 포스터 앞에 선다', async ({ page, isMobile }) => {
  test.skip(isMobile, '건물별 다음 작품 전환 흐름: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: 'I Will Always Love You — 12번가 재즈바에서 보기', exact: true }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  const nextBtn = venue.locator('.v-next');
  await expect(nextBtn).toBeVisible();
  await expect(nextBtn).toHaveText('다음 곡 ›');
  await expect(nextBtn).toHaveAttribute('aria-label', '다음 곡: Who Gets the Last Word?');

  const historyLen = await page.evaluate(() => history.length);
  await nextBtn.click();
  await expect(street(page)).toHaveAttribute('data-mode', 'venue');
  await expect(street(page)).toHaveAttribute('data-render', 'room');
  await expect(page).toHaveURL(/\/works\/small-hours\/play$/);
  expect(await page.evaluate(() => history.length)).toBe(historyLen);
  await expect(venue.locator('.v-title')).toContainText('Who Gets the Last Word?');
  await expectPlaying(page);

  // 브라우저 뒤로 가기 한 번으로 감상실을 나오면 마지막에 본 작품 앞에 선다
  await page.goBack();
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'bar');
  await expect(page).toHaveURL(/\/works\/small-hours$/);
  await expect(page.locator('#bill h3')).toHaveText('Who Gets the Last Word?');
  await expect(page.locator('.poster[data-work="small-hours"]')).toBeFocused();

  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  expect(errors).toEqual([]);
});

test('극장: 끝난 뒤 다음 상영 버튼으로 카운트다운부터 다음 작품을 시작하고, 마지막 작품에서는 숨긴다', async ({ page, isMobile }) => {
  test.skip(isMobile, '극장 카운트다운 전환 흐름: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '/works/love-affair');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);
  await expect(venue.locator('.v-over-line')).toHaveText('상영이 끝났습니다');
  await expect(venue.locator('.v-live')).toHaveText('끝났습니다. 다시 보거나 다음 상영으로 넘어가거나 나갈 수 있습니다.');

  const nextBtn = venue.locator('.v-next');
  await expect(nextBtn).toBeVisible();
  await expect(nextBtn).toHaveText('다음 상영 ›');
  await expect(nextBtn).toHaveAttribute('aria-label', '다음 상영: 1917');

  await nextBtn.click();
  await expect(street(page)).toHaveAttribute('data-mode', 'venue');
  await expect(street(page)).toHaveAttribute('data-render', 'room');
  await expect(page).toHaveURL(/\/works\/1917\/play$/);
  // 극장은 카운트다운(.v-leader)부터 다시 시작한다
  await expect(venue.locator('.v-leader')).toBeVisible({ timeout: 30_000 });
  await expect(venue).toHaveClass(/staged/);
  await expectPlaying(page);
  await expect(venue.locator('.v-title')).toContainText('1917');

  // 1917은 극장의 마지막 작품이므로 다음 상영 버튼이 없다
  await seekToEnd(page);
  await expect(venue.locator('.v-next')).toHaveCount(0);
  await expect(venue.locator('.v-live')).toHaveText('끝났습니다. 다시 보거나 나갈 수 있습니다.');

  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page).toHaveURL(/\/works\/1917$/);
  await expect(page.locator('.poster[data-work="1917"]')).toBeFocused();
  expect(errors).toEqual([]);
});

test('갤러리: 작품이 한 편뿐이라 끝나도 다음 작품 버튼이 나타나지 않는다', async ({ page, isMobile }) => {
  test.skip(isMobile, '갤러리 단일 작품 확인: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/parting-stone');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);
  await expect(venue.locator('.v-over-line')).toHaveText('전시를 다 보았습니다');
  await expect(venue.locator('.v-next')).toHaveCount(0);
  await expect(venue.locator('.v-live')).toHaveText('끝났습니다. 다시 보거나 나갈 수 있습니다.');
  expect(errors).toEqual([]);
});

test('키보드 접근성: 끝난 뒤 Tab으로 다음 곡 버튼에 닿아 Enter·Space로 넘어가고, 전환 중 Esc로 나가도 안전하다', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 키보드');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/sunlight-in-the-fold');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  // 끝나면 다시 보기에 초점 → Tab 한 번으로 다음 곡 버튼 → Enter로 다음 곡 시작
  await expect(venue.locator('.v-play')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(venue.locator('.v-next')).toBeFocused();
  await expect(venue.locator('.v-next')).toHaveAttribute('aria-label', '다음 곡: 저녁 종소리');
  await page.keyboard.press('Enter');

  await expect(venue.locator('.v-title')).toBeFocused();
  await expect(page).toHaveURL(/\/works\/evening-chorale\/play$/);
  await expectPlaying(page);

  // 한 번 더 끝낸 뒤 Tab → Space로 전환 시작 직후 Esc 이탈: 이전 로딩이 덮어쓰지 않고 정리된다
  await seekToEnd(page);
  await expect(venue.locator('.v-play')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(venue.locator('.v-next')).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');

  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-render', 'on');
  await page.waitForTimeout(800);
  await expect(venue).toBeHidden();
  await expect(venue.locator('*')).toHaveCount(0);
  await expect(page.locator('.poster[data-work="la-rue-des-souvenirs"]')).toBeFocused();
  expect(errors).toEqual([]);
});

/** StreetSound.roomWait의 fade-in(0.6s) / fade-out(0.35s)을 AudioParam 단위로 기록한다 */
async function installRoomWaitTracker(page) {
  await page.addInitScript(() => {
    const map = new WeakMap();
    const list = (window.__roomWaits = []);
    const orig = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (target, startTime, timeConstant) {
      if (target === 1 && Math.abs(timeConstant - 0.6) < 1e-6) {
        const rec = { id: list.length + 1, startedAt: performance.now(), stoppedAt: null };
        map.set(this, rec);
        list.push(rec);
      } else if (target === 0 && Math.abs(timeConstant - 0.35) < 1e-6) {
        const rec = map.get(this);
        if (rec && rec.stoppedAt === null) rec.stoppedAt = performance.now();
      }
      return orig.call(this, target, startTime, timeConstant);
    };
  });
}

async function interruptNextContext(page, throws) {
  await page.evaluate(throws => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if ((type === 'webgl2' || type === 'webgl') && this.closest('#venue .v-host')) {
        if (throws) throw new DOMException('Context creation failed', 'InvalidStateError');
        return null;
      }
      return orig.call(this, type, ...args);
    };
  }, throws);
}

test('다음 곡의 WebGL 컨텍스트가 없으면 악보와 건반으로 전환해 재생한다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/evening-chorale');
  await page.locator('#enter').click();
  await expectPlaying(page);
  await seekToEnd(page);
  await interruptNextContext(page, false);
  const venue = page.locator('#venue');
  await venue.locator('.v-next').click();
  await expectPlaying(page);
  await expect(venue.locator('.pr[data-style=score] .pr-canvas')).toBeVisible();
  await expect(venue.locator('.v-over')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(venue.locator('*')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('회귀(P2): 다음 작품 mount()가 동기 예외를 던져도 로딩에 멈추지 않고 오류 상태로 전환되며 대기와 자원이 정리된다', async ({ page, isMobile }) => {
  test.skip(isMobile, '오류 처리 회귀 검증: 데스크톱 한 번');
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await installRoomWaitTracker(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '/works/evening-chorale');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  // null은 2D 악보로 재생할 수 있다. mount 자체가 실패하는 경우는 동기 예외로 구분한다.
  await interruptNextContext(page, true);

  await venue.locator('.v-next').click();
  await expect(venue).toHaveAttribute('data-phase', 'error', { timeout: 20_000 });
  await expect(venue.locator('.v-over')).toBeVisible();
  await expect(venue.locator('.v-over-line')).toHaveText('작품을 불러오지 못했습니다');
  await expect(venue.locator('.v-host > *')).toHaveCount(0);
  await expect(venue.locator('.v-next')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => window.__roomWaits.filter((w) => w.stoppedAt === null).length), { timeout: 10_000 })
    .toBe(0);
  expect(pageErrors).toEqual([]);

  await venue.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL('/');
});

test('회귀(P2): 일반 모션에서 다음 곡 전환 막간 중 Esc로 나갔다가 같은 방에 재입장해도 새 입장 대기음이 끊기지 않는다', async ({ page, isMobile }) => {
  test.skip(isMobile, '막간 중 이탈·재입장 대기음 회귀 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await installRoomWaitTracker(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '/works/evening-chorale');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  const before = await page.evaluate(() => window.__roomWaits.length);
  expect(before).toBeGreaterThanOrEqual(1);

  // 다음 곡 전환 시작 → 막간 대기음이 켜진 직후 Esc로 이탈
  await venue.locator('.v-next').click();
  await expect.poll(() => page.evaluate(() => window.__roomWaits.length), { timeout: 10_000 }).toBe(before + 1);
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__roomWaits.at(-1)?.stoppedAt !== null), { timeout: 5_000 }).toBe(true);

  // 같은 공연장에 바로 재입장: 캐시된 방의 arrive()가 이전 막간을 취소해도 새 입장 대기음은 유지돼야 한다
  await page.locator('#enter').click();
  await expect.poll(() => page.evaluate(() => window.__roomWaits.length), { timeout: 10_000 }).toBe(before + 2);
  await page.waitForTimeout(700);
  const reenterWait = await page.evaluate(() => window.__roomWaits.at(-1));
  expect(reenterWait.stoppedAt, '이전 전환 토큰이 새 입장 대기음을 끄지 않아야 한다').toBeNull();

  // 입장 연출이 끝나고 재생이 시작되면 새 입장 대기음도 정상 종료된다
  await expectPlaying(page);
  await expect.poll(() => page.evaluate(() => window.__roomWaits.at(-1)?.stoppedAt !== null), { timeout: 10_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('회귀(P3): 720px 이하에서 다음 곡 버튼이 다시 보기와 같은 줄·시각 순서·Tab 순서로 놓이고 끝 화면 글줄과 겹치지 않는다', async ({ page, isMobile }) => {
  test.skip(isMobile, '좁은 화면 뷰포트 순회·키보드 Tab 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/evening-chorale');
  await page.locator('#enter').click();

  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  for (const [w, h] of [
    [390, 664],
    [320, 640],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    const bar = venue.locator('.v-bar');
    const play = venue.locator('.v-play');
    const next = venue.locator('.v-next');
    const seek = venue.locator('.v-seek');
    await expect
      .poll(async () => {
        const [b, l] = await Promise.all([bar.boundingBox(), venue.locator('.v-over-line').boundingBox()]);
        return !!b && !!l && l.y + l.height <= b.y;
      }, { message: `${w}×${h} 끝 화면 글줄이 조작 줄 위에` })
      .toBe(true);

    const [pBox, nBox, sBox] = await Promise.all([play.boundingBox(), next.boundingBox(), seek.boundingBox()]);
    expect(Math.abs(pBox.y - nBox.y), `${w}×${h} 다시 보기와 다음 곡이 같은 줄`).toBeLessThan(4);
    expect(nBox.x, `${w}×${h} 다음 곡이 다시 보기 오른쪽`).toBeGreaterThanOrEqual(pBox.x + pBox.width - 1);
    expect(sBox.y + 4, `${w}×${h} 탐색 슬라이더가 다음 곡보다 위로 올라가지 않는다`).toBeGreaterThanOrEqual(nBox.y);

    // Tab 순서가 시각 순서(다시 보기 → 다음 곡 → 탐색 슬라이더)와 일치한다
    await play.focus();
    await expect(play).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(seek).toBeFocused();
  }
  expect(errors).toEqual([]);
});
