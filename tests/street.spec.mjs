// 문화예술 거리: 들머리 안내판 → 건물 앞(포스터·명판·문) → 입장 → 감상 → 나오기. 끌어서 둘러보고 바라보는 쪽으로 걷는다
import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { BAR_STANDS, HALL_STANDS, VENUES, slotBlocked, walkable } from '../src/street/layout.ts';

// src/street/layout.ts의 venueOf·directoryEntries와 같다
const ROOMS = ['hall', 'bar', 'cinema', 'gallery'];
const venueOf = (w) => (ROOMS.includes(w.venue) ? w.venue : w.category === 'scene' ? 'cinema' : 'bar');
const sign = { hall: '88번가 피아노홀', bar: '12번가 재즈바', cinema: '24번가 극장', gallery: '1번가 갤러리', cafe: '52번가 카드룸' };
// 52번가 카드룸은 작품 대신 게임 한 줄(src/games/holdem/meta.ts)
const GAME = '홀덤 복기 테이블';
/** 표지판 작품 판의 이름(src/street/main.ts의 plateLabel과 같다) */
const plate = (w) => (w.artist ? `${w.title} · ${w.subtitle}` : w.spine);
/** 안내판 줄 접기: 5곡 이상인 건물만 최신 3곡 + '외 n곡' */
function directoryLinesFor(id, list = works) {
  if (id === 'cafe') return [{ label: `${GAME} — ${sign.cafe}에서 하기` }];
  const here = list.filter((w) => venueOf(w) === id);
  if (here.length >= 5) {
    const top = [...here].sort((a, b) => b.featuredOrder - a.featuredOrder).slice(0, 3);
    return [
      ...top.map((w) => ({ slug: w.slug, label: `${plate(w)} — ${sign[id]}에서 보기` })),
      { more: here.length - 3, label: `외 ${here.length - 3}곡 — ${sign[id]} 앞으로 가기` },
    ];
  }
  return here.map((w) => ({ slug: w.slug, label: `${plate(w)} — ${sign[id]}에서 보기` }));
}
/** 재즈바 벽은 최신 4곡, 나머지는 칠판(셋 리스트)에 적힌다 */
const chalkWorks = works.filter((w) => venueOf(w) === 'bar').sort((a, b) => b.featuredOrder - a.featuredOrder).slice(4);
/** 작품의 벽 포스터 또는 칠판 줄 버튼 */
const spotOf = (work) => `${chalkWorks.includes(work) ? '.chalk-line' : '.poster'}[data-work="${work.slug}"]`;
/** 넘침 테스트용 재즈바 추가 곡 생성 */
function makeExtraBarWorks(count) {
  const base = works.find((w) => venueOf(w) === 'bar');
  const maxOrder = Math.max(...works.map((w) => w.featuredOrder));
  const titles = ['Amber Hour', 'Blue Window', 'Last Tram'];
  return titles.slice(0, count).map((title, i) => ({
    ...base,
    id: `test-extra-${i + 1}`,
    slug: `test-extra-${i + 1}`,
    title,
    spine: title,
    subtitle: 'Twelve Bar Sessions',
    artist: 'Twelve Bar Trio',
    featuredOrder: maxOrder + i + 1,
  }));
}

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
const street = (page) => page.locator('#street');
// 거리 들머리 주소(/). 미리보기 서버의 출처 뒤에 경로가 /뿐이다
const HOME = /^https?:\/\/[^/]+\/$/;
async function open(page, path = '/') {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}
/** ←→를 눌러 바라보는 쪽(yaw)을 target 가까이로 돌린다(헤드리스에서 프레임이 느려도 지나치지 않게 짧게 끊어 누른다) */
async function turnTo(page, target, tol = 0.3) {
  const yaw = async () => Number(await street(page).getAttribute('data-yaw'));
  for (let i = 0; i < 40; i++) {
    const d = Math.atan2(Math.sin(target - (await yaw())), Math.cos(target - (await yaw())));
    if (Math.abs(d) < tol) return;
    const key = d > 0 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    await page.waitForTimeout(Math.min(400, Math.abs(d) * 300));
    await page.keyboard.up(key);
    await page.waitForTimeout(150);
  }
  throw new Error(`yaw ${await yaw()}가 ${target}에 닿지 않았다`);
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
  const lines = Object.keys(sign).flatMap((id) => directoryLinesFor(id));
  await expect(nav.getByRole('button')).toHaveCount(Object.keys(sign).length + lines.length);
  for (const name of Object.values(sign)) await expect(nav.getByRole('button', { name: new RegExp(`^${name}\\(`) })).toBeVisible();
  for (const line of lines) await expect(nav.getByRole('button', { name: line.label, exact: true })).toBeVisible();
  await expect(page.locator('header, footer')).toHaveCount(0);
  // 건물 앞이 아니면 포스터·문 버튼은 없다. 화면 위 카드도 없다
  await expect(page.locator('#enter')).toBeHidden();
  await expect(page.locator('.bill, .tag')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('바라보는 쪽으로 걷고, 돌고, 끌어서 둘러본다', async ({ page, isMobile }) => {
  await open(page);
  const num = (k) => async () => Number(await street(page).getAttribute(k));
  // ↑: 앞(북쪽, -z)으로
  const z0 = await num('data-z')();
  await page.keyboard.down('ArrowUp');
  await expect.poll(num('data-z'), { timeout: 15_000 }).toBeLessThan(z0 - 1.5);
  await page.keyboard.up('ArrowUp');
  // →: 오른쪽으로 돈 뒤 ↑: 이번에는 오른쪽(+x)으로 걷는다(뒷걸음이 아니다)
  const yaw0 = await num('data-yaw')();
  await page.keyboard.down('ArrowRight');
  await expect.poll(num('data-yaw'), { timeout: 15_000 }).toBeLessThan(yaw0 - 0.9);
  await page.keyboard.up('ArrowRight');
  const x0 = await num('data-x')();
  await page.keyboard.down('ArrowUp');
  await expect.poll(num('data-x'), { timeout: 15_000 }).toBeGreaterThan(x0 + 0.8);
  await page.keyboard.up('ArrowUp');
  // 끌기: 시선만 돈다
  if (!isMobile) {
    const yaw1 = await num('data-yaw')();
    const vp = page.viewportSize();
    await page.mouse.move(vp.width * 0.3, vp.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(vp.width * 0.3 + 520, vp.height * 0.2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(num('data-yaw')).toBeGreaterThan(yaw1 + 0.35);
  }
});

for (const work of works) {
  const id = venueOf(work);
  const spot = spotOf(work);
  const directOnSign = directoryLinesFor(id).some((line) => line.slug === work.slug);
  test(`${work.title}: 표지판 → ${sign[id]} 앞 → 입장 → 감상 → 나오기`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const nav = page.getByRole('navigation', { name: '표지판' });
    if (directOnSign) {
      await nav.getByRole('button', { name: `${plate(work)} — ${sign[id]}에서 보기`, exact: true }).click();
    } else {
      const more = directoryLinesFor(id).find((line) => line.more);
      await nav.getByRole('button', { name: more.label, exact: true }).click();
      await expect(street(page)).toHaveAttribute('data-mode', 'front');
      await expect(street(page)).toHaveAttribute('data-at', id);
      if (chalkWorks.includes(work)) await page.locator('#set-list-jump').click();
      await page.locator(spot).click();
    }
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    await expect(street(page)).toHaveAttribute('data-at', id);
    await expect(page).toHaveURL(new RegExp(`/works/${work.slug}$`));
    // 작품 설명은 장면 속 명판에 있고, 화면 낭독기에는 같은 글이 간다. 원본 링크는 명판 위에 겹친다
    const bill = page.locator('#bill');
    await expect(bill.getByRole('heading', { level: 3 })).toHaveText(work.title);
    // 이 서비스가 원본인 작품(Clairkeys를 거치지 않은 피아노곡 등)은 원본 링크가 없다
    if (work.originalUrl) await expect(page.locator('#origin')).toHaveAttribute('href', work.originalUrl);
    else await expect(page.locator('#origin')).toBeHidden();
    await expect(page.getByRole('group', { name: '포스터' }).getByRole('button', { pressed: true })).toHaveCount(1);
    await page.locator('#enter').click();
    const venue = page.locator('#venue');
    await expect(venue).toBeVisible();
    await expect(venue).toHaveAttribute('data-venue', venueOf(work));
    // 건물 안은 3D 방: 거리 렌더러가 방을 그리고, 작품 화면은 방 스크린 자리에 겹친다
    await expect(street(page)).toHaveAttribute('data-render', 'room');
    await expectPlaying(page);
    await expect(venue).toHaveClass(/staged/);
    const vp = page.viewportSize();
    const fr = await venue.locator('.v-frame').boundingBox();
    expect(fr && fr.width > vp.width * 0.3 && fr.x >= 0 && fr.y >= 0 && fr.x + fr.width <= vp.width && fr.y + fr.height <= vp.height, '작품 화면이 스크린 자리에').toBeTruthy();
    expect(Math.abs(fr.width / fr.height - 16 / 9)).toBeLessThan(0.02);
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
    await expect(page).toHaveURL(new RegExp(`/works/${work.slug}$`));
    await expect(page.locator(spot)).toBeFocused();
    await expect(venue.locator('canvas, audio, video')).toHaveCount(0);
    // Esc로 물러서면 거리
    await page.keyboard.press('Escape');
    await expect(street(page)).toHaveAttribute('data-mode', 'street');
    await expect(page).toHaveURL(HOME);
    expect(errors).toEqual([]);
  });
}

test('52번가 카드룸 Fifty-Two: 표지판 → 문 → 카드 테이블 → Esc로 나오면 판이 남는다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: `${GAME} — ${sign.cafe}에서 하기`, exact: true }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'cafe');
  await expect(page).toHaveURL(/\/card-room$/);
  await expect(page.locator('#bill h3')).toHaveText(GAME);
  // 포스터와 원본 링크는 없고 문만 있다
  await expect(page.locator('.poster:not([hidden])')).toHaveCount(0);
  await expect(page.locator('#origin')).toBeHidden();
  await page.getByRole('button', { name: `${sign.cafe}에 들어가 ${GAME} 하기` }).click();
  const venue = page.locator('#venue');
  await expect(venue).toBeVisible();
  await expect(venue).toHaveAttribute('data-kind', 'game');
  await expect(street(page)).toHaveAttribute('data-render', 'off');
  // 9인 테이블: 자리 아홉, 내 패 두 장, 조작은 테이블 안의 폴드·콜·레이즈(재생 막대 없음)
  await expect(venue.locator('.whd .seat')).toHaveCount(9, { timeout: 20_000 });
  await expect(venue.locator('.whd .seat.me .card svg')).toHaveCount(2);
  await expect(venue.locator('.v-bar, .v-seek')).toHaveCount(0);
  await expect(venue.locator('.whd [data-a="fold"]')).toBeVisible({ timeout: 60_000 });
  // 용어집이 열려 있으면 Esc는 서랍만 닫는다
  await venue.getByRole('button', { name: '용어집' }).click();
  await expect(venue.getByRole('dialog', { name: '용어집' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(venue.getByRole('dialog', { name: '용어집' })).toBeHidden();
  await expect(venue).toBeVisible();
  // 한 번 더 Esc: 카페 앞(물러서지 않는다)
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'cafe');
  await expect(page.locator('#enter')).toBeFocused();
  await expect(page.locator('.whd')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('scene-stage:holdem-table') ?? 'null'));
  expect(saved?.stacks).toHaveLength(9);
  expect(errors).toEqual([]);
});

// 안내판을 거치지 않고 걸어서 다가오면(물러서기·바닥 누르기·방향키) 정면 버튼은 13m 안에서 사라진다.
// 포스터가 없는 52번가 카드룸은 그 자리에서 누를 것이 없어 들어갈 수 없었다: 장면 속 문을 누르면 들어간다
test('걸어서 다가온 건물의 문: 52번가 카드룸은 그대로 테이블에 앉고, 다른 건물은 그 앞에 선다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/card-room');
  await page.keyboard.press('Escape');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(street(page)).not.toHaveAttribute('data-at', /./);
  await expect(page.locator('#enter')).toBeHidden();
  await expect(page.locator('.facade[data-go="cafe"]')).toBeHidden();
  await page.locator('#door-spot').click();
  const venue = page.locator('#venue');
  await expect(venue).toBeVisible();
  await expect(venue).toHaveAttribute('data-kind', 'game');
  await expect(page).toHaveURL(/\/card-room\/play$/);
  await expect(venue.locator('.whd .seat')).toHaveCount(9, { timeout: 20_000 });
  await expect(street(page)).toHaveAttribute('data-render', 'off');
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'cafe');
  await expect(page).toHaveURL(/\/card-room$/);
  // 다른 건물의 문은 고를 작품이 있으니 그 앞에 서기만 한다
  await page.goto('/cinema');
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await page.locator('#door-spot').click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'cinema');
  await expect(venue).toBeHidden();
  await expect(page.locator('#enter')).toBeVisible();
  expect(errors).toEqual([]);
});

test('벽면 포스터를 누르면 건물 앞에서 작품을 고르고 입장 버튼이 남는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/piano-hall');
  const channel = page.getByRole('link', { name: '88번가 피아노홀 유튜브 채널 ↗' });
  await expect(channel).toBeVisible();
  await expect(channel).toHaveAttribute('href', 'https://www.youtube.com/@88thStPianoHall');
  const hall = works.filter((w) => venueOf(w) === 'hall');
  await expect(page.locator('#bill h3')).toHaveText(hall[0].title);
  await page.locator(`.poster[data-work="${hall[1].slug}"]`).click();
  await expect(page.locator('#bill h3')).toHaveText(hall[1].title);
  await expect(page).toHaveURL(new RegExp(`/works/${hall[1].slug}$`));
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#venue')).toBeHidden();
  await expect(page.locator('#enter')).toBeVisible();
  // [ ]로도 바꾼다(그 포스터 앞으로 옮겨 서고, 초점은 새 포스터에)
  await page.locator(`.poster[data-work="${hall[1].slug}"]`).focus();
  await page.keyboard.press('[');
  await expect(page.locator('#bill h3')).not.toHaveText(hall[1].title);
  const left = (await page.locator('#bill h3').textContent()).trim();
  await expect(page.locator('.poster[aria-pressed="true"]')).toBeFocused();
  await page.keyboard.press(']');
  await expect(page.locator('#bill h3')).toHaveText(hall[1].title);
  await expect(page).toHaveURL(new RegExp(`/works/${hall[1].slug}$`));
  // 화면의 이전·다음 작품 버튼: 이름이 있고, 누른 뒤에도 초점이 그 버튼에 남는다
  const prev = page.getByRole('button', { name: '이전 작품', exact: true });
  const next = page.getByRole('button', { name: '다음 작품', exact: true });
  await expect(prev).toBeVisible();
  await expect(next).toBeVisible();
  await expect(prev).toHaveAttribute('aria-keyshortcuts', '[');
  await expect(next).toHaveAttribute('aria-keyshortcuts', ']');
  await prev.click();
  await expect(page.locator('#bill h3')).toHaveText(left);
  await expect(prev).toBeFocused();
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bill h3')).toHaveText(hall[1].title);
  await expect(next).toBeFocused();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#enter')).toBeVisible();
});

/** 매 프레임 #street의 x·z·yaw·mode를 모은다. 건물 앞(front)에 다시 서면 멈춘다 */
async function recordSteps(page) {
  await page.evaluate(() => {
    const s = document.querySelector('#street');
    const log = (window.__steps = []);
    const tick = () => {
      log.push({ x: +s.dataset.x, z: +s.dataset.z, yaw: +s.dataset.yaw, mode: s.dataset.mode });
      const moved = log.some((r) => r.mode === 'travel');
      if (!(moved && s.dataset.mode === 'front')) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
async function stepLog(page) {
  await expect.poll(() => page.evaluate(() => window.__steps.at(-1)?.mode), { timeout: 60_000 }).toBe('front');
  return page.evaluate(() => window.__steps);
}
const turned = (log, yaw) => Math.max(...log.map((r) => Math.abs(Math.atan2(Math.sin(r.yaw - yaw), Math.cos(r.yaw - yaw)))));

test('건물 앞에서 옆 포스터로 옮겨 설 때 돌아서 걷지 않고 정면을 본 채 옆으로 미끄러진다(#131)', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, '/piano-hall');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.evaluate(() => window.finishStreetFonts?.());
  const facing = Number(await street(page).getAttribute('data-yaw'));
  // 정면 전체를 보는 자리 → 첫 포스터, 그리고 바로 옆 포스터로 두 번(1.3m)
  for (let i = 0; i < 3; i++) {
    const title = (await page.locator('#bill h3').textContent()).trim();
    await recordSteps(page);
    await page.keyboard.press(']');
    await expect(page.locator('#bill h3')).not.toHaveText(title);
    const log = await stepLog(page);
    const first = log[0],
      last = log.at(-1);
    expect(Math.hypot(last.x - first.x, last.z - first.z)).toBeGreaterThan(1);
    // 예전에는 옆 포스터로 갈 때 90° 가까이 돌아서 걷고 도착해서 다시 돌았다. 이제 가는 쪽으로 15° 안에서만 살짝
    expect(turned(log, facing), JSON.stringify(log.filter((_, k) => k % 5 === 0))).toBeLessThan(0.26);
    expect(Math.abs(last.yaw - facing)).toBeLessThan(0.01);
  }
  // 옮겨 서는 중에 또 누르면 그 자리에서 다음 포스터로 끊김 없이 이어 간다: 고개를 크게 돌리지도, 한 프레임에 튀지도 않는다
  const before = (await page.locator('#bill h3').textContent()).trim();
  await recordSteps(page);
  await page.keyboard.press(']');
  await expect.poll(() => page.evaluate(() => window.__steps.filter((r) => r.mode === 'travel').length)).toBeGreaterThan(2);
  await page.keyboard.press(']');
  const log = await stepLog(page);
  await expect(page.locator('#bill h3')).not.toHaveText(before);
  expect(turned(log, facing)).toBeLessThan(0.26);
  const jumps = log.slice(1).map((r, k) => Math.hypot(r.x - log[k].x, r.z - log[k].z));
  // 한 프레임(dt 최대 0.05초) 사이의 이동은 미끄러지는 최고 속도(약 8m/s) 안
  expect(Math.max(...jumps)).toBeLessThan(0.45);
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  expect(errors).toEqual([]);
});

test('건물 앞에서 고개를 돌려 둘러보다가 옆 포스터를 고르면 그 고개에서 끊김 없이 옮겨 선다(#131 리뷰)', async ({ page }) => {
  await open(page, '/piano-hall');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  const facing = Number(await street(page).getAttribute('data-yaw'));
  // 왼쪽으로 약 37° 돌아본다(미끄러져 옮겨 서는 한계 0.7 rad 안)
  await turnTo(page, facing + 0.62, 0.06);
  await page.waitForTimeout(400);
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  const looked = Number(await street(page).getAttribute('data-yaw'));
  expect(Math.abs(looked - facing)).toBeGreaterThan(0.5);
  await recordSteps(page);
  await page.keyboard.press(']');
  const log = await stepLog(page);
  // 예전에는 첫 프레임에 고개가 약 23° 튀었다(처음 고개까지 GLIDE_LEAN 안으로 눌렀다)
  const spins = log.slice(1).map((r, k) => Math.abs(Math.atan2(Math.sin(r.yaw - log[k].yaw), Math.cos(r.yaw - log[k].yaw))));
  expect(Math.max(...spins), JSON.stringify(log.slice(0, 12))).toBeLessThan(0.1);
  // 돌아서 걷지 않고 미끄러져 와서 정면을 본다
  expect(turned(log, facing)).toBeLessThan(0.7);
  expect(Math.abs(log.at(-1).yaw - facing)).toBeLessThan(0.01);
});

test('옆 포스터로 미끄러지는 중에 반대쪽을 고르면 되돌아오는 곡선이 입간판에 들어가지 않는다(#131 리뷰)', async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 800 });
  await open(page, '/piano-hall');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await recordSteps(page);
  await page.keyboard.press(']');
  // 입간판 바로 앞(x≈3.7m)까지 미끄러졌을 때 되돌아간다. 예전에는 이어받은 속도 때문에 입간판 중심에서 0.36m까지 들어갔다
  await page.waitForFunction(() => +document.querySelector('#street').dataset.x > 3.7, null, { timeout: 30_000, polling: 'raf' });
  await page.keyboard.press('[');
  const log = await stepLog(page);
  expect(log.filter((r) => !walkable(r.x, r.z))).toEqual([]);
  const near = Math.min(...log.map((r) => Math.min(...HALL_STANDS.map((s) => Math.hypot(r.x - s.x, r.z - s.z)))));
  expect(near).toBeGreaterThanOrEqual(0.55);
});

for (const [id, path] of [
  ['hall', '/piano-hall'],
  ['bar', '/jazz-bar'],
  ['cinema', '/cinema'],
]) {
  test(`${id}: 정면 전체와 벽 포스터마다 선 자리에서 입간판이 그 포스터·명판을 가리지 않는다`, async ({ page }) => {
    const v = VENUES.find((x) => x.id === id);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, `${path}?q=low&npc=0`);
    await expect(street(page)).toHaveAttribute('data-mode', 'front');
    const pose = () => page.evaluate(() => ({ x: +document.querySelector('#street').dataset.x, z: +document.querySelector('#street').dataset.z, yaw: +document.querySelector('#street').dataset.yaw }));
    const here = await pose();
    for (const slot of v.posters) expect(slotBlocked(v, slot, here.x, here.z), `정면 전체에서 u=${slot.u}, y=${slot.y}`).toBe(0);
    // ]로 벽 포스터를 한 바퀴 돈다. 바라보는 쪽(가로)에 있는 포스터가 고른 포스터다
    const seen = new Set();
    for (let k = 0; k < v.posters.length + 1; k++) {
      const before = page.url();
      await page.keyboard.press(']');
      await expect.poll(() => page.url()).not.toBe(before);
      await expect(street(page)).toHaveAttribute('data-mode', 'front');
      const slug = page.url().match(/\/works\/([a-z0-9-]+)/)[1];
      if (seen.has(slug)) break;
      seen.add(slug);
      const p = await pose();
      const off = (slot) => {
        const r = { x: v.nz, z: -v.nx };
        const c = { x: v.x + r.x * slot.u, z: v.z + r.z * slot.u };
        const a = Math.atan2(-(c.x - p.x), -(c.z - p.z)) - p.yaw;
        return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      };
      const best = Math.min(...v.posters.map(off));
      const target = v.posters.filter((slot) => off(slot) < best + 0.02);
      for (const slot of target) expect(slotBlocked(v, slot, p.x, p.z), `${slug} 앞(${p.x}, ${p.z}): u=${slot.u}, y=${slot.y}`).toBe(0);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
}

test('건물 앞에서도 방향키는 걷기·돌기다: ←→로 돌고 ↑↓로 걷고, 등지거나 걸어 나가면 거리로 돌아간다', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  // 안내판에서 건물 앞으로(주소 기록이 쌓이는 길)
  await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: /^88번가 피아노홀\(/ }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 30_000 });
  await expect(page).toHaveURL(/\/piano-hall$/);
  const num = (k) => async () => Number(await street(page).getAttribute(k));
  const title = (await page.locator('#bill h3').textContent()).trim();
  // →: 조금 돌면 시선만 돌고 건물 앞에 그대로 선다(포스터를 바꾸지 않는다)
  const yaw0 = await num('data-yaw')();
  await page.keyboard.down('ArrowRight');
  await expect.poll(num('data-yaw'), { timeout: 15_000 }).toBeLessThan(yaw0 - 0.2);
  await page.keyboard.up('ArrowRight');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#bill h3')).toHaveText(title);
  await expect(page).toHaveURL(/\/piano-hall$/);
  // ←: 반대로 돈다
  const yaw1 = await num('data-yaw')();
  await page.keyboard.down('ArrowLeft');
  await expect.poll(num('data-yaw'), { timeout: 15_000 }).toBeGreaterThan(yaw1 + 0.2);
  await page.keyboard.up('ArrowLeft');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  // 정면 전체를 보는 자리 바로 뒤에는 조각이 있어 ↓로는 제자리다: 건물 앞에 그대로 선다
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(600);
  await page.keyboard.up('ArrowDown');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  // ]로 포스터 앞으로 옮겨 선 뒤 ↓: 뒤로 걸으면 건물 앞을 떠나 거리로(주소도 거리로 돌아간다)
  await page.keyboard.press(']');
  await expect(page).toHaveURL(/\/works\/[a-z0-9-]+$/);
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 30_000 });
  const z0 = await num('data-z')();
  await page.keyboard.down('ArrowDown');
  await expect.poll(num('data-z'), { timeout: 15_000 }).toBeGreaterThan(z0 + 1);
  await page.keyboard.up('ArrowDown');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(street(page)).not.toHaveAttribute('data-at', /./);
  await expect(page).toHaveURL(HOME);
  await expect(page.locator('#enter')).toBeHidden();
  await expect(page.locator('#poster-next')).toBeHidden();
  // ↑: 다시 앞으로 걷는다
  const z1 = await num('data-z')();
  await page.keyboard.down('ArrowUp');
  await expect.poll(num('data-z'), { timeout: 15_000 }).toBeLessThan(z1 - 0.5);
  await page.keyboard.up('ArrowUp');
  // 주소로 바로 선 건물 앞에서 Q로 돌아 건물을 등지면 거리로 돌아간다
  await open(page, '/piano-hall');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.keyboard.down('q');
  await expect(street(page)).toHaveAttribute('data-mode', 'street', { timeout: 15_000 });
  await page.keyboard.up('q');
  await expect(page).toHaveURL(HOME);
  expect(errors).toEqual([]);
});

for (const [id, path, kind, label] of [
  ['hall', '/piano-hall', 'stand', '입간판'],
  ['bar', '/jazz-bar', 'bar-stand', '입간판'],
  ['cinema', '/cinema', 'bill', '차양 위 큰 포스터'],
]) {
  // 입간판은 골라 둔 곡(src/street/layout.ts의 HALL_STANDS·BAR_STANDS), 차양 위 큰 포스터는 가장 최근에 오른 두 편
  const picks = { hall: HALL_STANDS, bar: BAR_STANDS }[id]?.map((s) => works.find((w) => w.slug === s.slug));
  const featured = picks ?? works.filter((w) => venueOf(w) === id).sort((a, b) => b.featuredOrder - a.featuredOrder).slice(0, 2);
  for (const [i, work] of featured.entries()) {
    test(`${sign[id]} ${label} ${i + 1}에서 ${work.title} 감상실로 바로 입장한다`, async ({ page, isMobile }) => {
      test.skip(isMobile && id === 'bar', '모바일 좁은 시야에서는 재즈바 정면 가장자리 입간판이 화면 밖에 선다');
      await page.emulateMedia({ reducedMotion: i === 0 ? 'reduce' : 'no-preference' });
      if (i === 0) {
        await open(page);
        await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: new RegExp(`^${sign[id]}\\(`) }).click();
        await expect(street(page)).toHaveAttribute('data-mode', 'front');
      } else {
        await open(page, path);
      }
      const button = page.locator(`[data-feature="${kind}:${i}"]`);
      await expect(button).toHaveAccessibleName(`${work.title} 감상실 입장`);
      await expect(button).toHaveJSProperty('tabIndex', 0);
      if (i === 0) {
        if (isMobile) await button.tap();
        else await button.click();
      } else {
        await button.focus();
        await expect(button).toBeFocused();
        // 건물 정면을 향해 걷는 동안에도 초점을 둔 작품으로 입장한다.
        await page.keyboard.down('ArrowUp');
        await expect(street(page)).toHaveAttribute('data-mode', 'street');
        await page.keyboard.press(id === 'hall' ? 'Enter' : 'Space');
        await page.keyboard.up('ArrowUp');
      }

      const venue = page.locator('#venue');
      await expect(venue).toBeVisible();
      await expect(venue).toHaveAttribute('data-venue', id);
      await expect(venue.locator('.v-title')).toContainText(work.title);
      await expect(page).toHaveURL(new RegExp(`/works/${work.slug}/play$`));
      await expect(street(page)).toHaveAttribute('data-render', 'room');
      await page.goBack();
      await expect(venue).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/works/${work.slug}$`));
      await expect(page.locator(spotOf(work))).toBeFocused();
      await page.goBack();
      await expect(page).toHaveURL(HOME);
      await expect(street(page)).toHaveAttribute('data-mode', 'street', { timeout: 30_000 });
    });
  }
}

test('작품 조작의 눌림 표시는 누른 그 순간에 바뀌고, 탐색과 재생을 따라간다(Small Hours 구간)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/small-hours');
  await page.locator('#enter').click();
  await expectPlaying(page);
  const ctrls = page.getByRole('group', { name: '작품 조작' });
  const section = (name) => ctrls.getByRole('button', { name, exact: true });
  await expect(section('0:00 Intro')).toHaveAttribute('aria-pressed', 'true');
  // 누르면 그 버튼이 켜지고 초점이 그대로 남는다(버튼을 다시 그리지 않는다)
  await section('0:12 Head').click();
  await expect(section('0:12 Head')).toHaveAttribute('aria-pressed', 'true');
  await expect(section('0:12 Head')).toBeFocused();
  // 누른 버튼이 같은 순간에 켜진다(다음 프레임에야 바뀌는 값을 읽으면 직전 구간이 켜진 채 남는다)
  const now = await section('1:00 Piano solo I').evaluate((b) => {
    b.click();
    return [...b.parentElement.querySelectorAll('button[aria-pressed="true"]')].map((x) => x.textContent);
  });
  expect(now).toEqual(['1:00 Piano solo I']);
  // 구간 버튼이 아니라 +10초로 다음 구간(1:48)에 들어서도 표시가 따라간다
  await page.locator('#venue').evaluate((v) => {
    for (let i = 0; i < 5; i++) v.querySelector('[data-act="fwd"]').click();
  });
  await expect(section('1:48 Piano solo II')).toHaveAttribute('aria-pressed', 'true');
  await expect(ctrls.getByRole('button', { pressed: true })).toHaveCount(1);
  expect(errors).toEqual([]);
});

/** 끝까지 1초 남기고 탐색해 끝난 상태로 만든다 */
async function seekToEnd(page) {
  const venue = page.locator('#venue');
  await venue.locator('.v-seek').evaluate((s) => {
    s.value = String(Number(s.max) - 1);
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // 멈춘 채였으면 이어서 재생해 끝까지
  if ((await venue.getAttribute('data-phase')) === 'paused') await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
}
/** 끝난 상태: 글줄과 조작 줄이 겹치지 않고, 보이는 조작 줄 버튼이 모두 눌리며, 나가기·다시 보기가 하나씩 */
async function expectEndedBar(page, label) {
  const venue = page.locator('#venue');
  const bar = venue.locator('.v-bar');
  await expect(bar).toBeVisible();
  // 화면 회전 중에는 같은 프레임의 두 위치를 비교한다. 소프트웨어 렌더링에서도 크기 변경을 기다린다.
  await expect.poll(() => venue.evaluate(el => {
    const bar = el.querySelector('.v-bar').getBoundingClientRect();
    const line = el.querySelector('.v-over-line').getBoundingClientRect();
    return bar.height > 0 && line.height > 0 && line.bottom <= bar.top;
  }), { message: `${label} 끝 화면 글줄이 조작 줄 위에`, timeout: 25_000 }).toBe(true);
  await expect(venue.getByRole('button', { name: '나가기', exact: true })).toHaveCount(1);
  await expect(venue.getByRole('button', { name: '다시 보기', exact: true })).toHaveCount(1);
  await expect(venue.getByRole('button', { name: '재생', exact: true })).toHaveCount(0);
  const missed = await bar.evaluate((b) =>
    [...b.querySelectorAll('button, input')]
      .filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden')
      .filter((x) => {
        const r = x.getBoundingClientRect();
        // 좁은 화면의 작품 조작 줄은 옆으로 밀어 보는 한 줄: 화면 안에 든 것만
        if (r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) return false;
        const box = x.closest('.v-ctrls')?.getBoundingClientRect();
        if (box && (r.left + r.width / 2 < box.left || r.left + r.width / 2 > box.right)) return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(hit && (hit === x || x.contains(hit)));
      })
      .map((x) => x.getAttribute('aria-label') || x.textContent),
  );
  expect(missed, `${label} 눌리지 않는 조작 줄 버튼`).toEqual([]);
}

test('감상이 끝나면 재생 자리가 다시 보기가 되고, 끝 화면은 조작 줄을 덮지 않는다(나가기 하나)', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/evening-chorale');
  const position = () => street(page).evaluate(({ dataset }) => [dataset.x, dataset.z, dataset.yaw]);
  const outside = await position();
  await page.locator('#enter').click();
  await expectPlaying(page);
  const venue = page.locator('#venue');
  await seekToEnd(page);
  await expect(venue.locator('.v-over-line')).toHaveText('막이 내렸습니다');
  const again = venue.getByRole('button', { name: '다시 보기', exact: true });
  await expect(again).toBeFocused();
  await expect(venue.locator('.v-next')).toBeVisible();
  await expect(venue.locator('.v-next')).toHaveText('다음 곡 ›');
  await expect(venue.locator('.v-live')).toHaveText('끝났습니다. 다시 보거나 다음 곡으로 넘어가거나 나갈 수 있습니다.');
  const vp = page.viewportSize();
  for (const [w, h] of isMobile ? [[vp.width, vp.height], [390, 664], [844, 390]] : [[vp.width, vp.height], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    await expectEndedBar(page, `${w}×${h}`);
  }
  await page.setViewportSize(vp);
  // 전체 화면에서도 같다. 헤드리스에서는 요소 전체 화면이 끝나지 않아, 제보된 아이폰 사파리처럼 창 가득으로 연다
  await page.evaluate(() => (Element.prototype.requestFullscreen = undefined));
  await venue.getByRole('button', { name: '전체 화면', exact: true }).click();
  await expect(venue).toHaveClass(/maxed/);
  await expect(venue.getByRole('button', { name: '전체 화면', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expectEndedBar(page, '전체 화면');
  await venue.getByRole('button', { name: '전체 화면', exact: true }).click();
  await expect(venue.getByRole('button', { name: '전체 화면', exact: true })).toHaveAttribute('aria-pressed', 'false');
  // 끝난 상태에서 조작 줄의 −10초를 누르면 끝을 벗어나 다시 재생 이름으로(다음 곡 버튼도 숨긴다)
  await venue.getByRole('button', { name: '10초 뒤로', exact: true }).click();
  await expect(venue).not.toHaveAttribute('data-phase', 'ended');
  await expect(venue.locator('.v-over')).toBeHidden();
  await expect(venue.locator('.v-next')).toBeHidden();
  await expect(venue.locator('.v-play')).toHaveAccessibleName(/^(재생|일시정지)$/);
  // 다시 끝낸 뒤 다시 보기: 처음부터 재생
  await seekToEnd(page);
  await again.click();
  await expect(venue).toHaveAttribute('data-phase', 'playing');
  await expect(venue.locator('.v-over')).toBeHidden();
  await expect.poll(async () => seconds(await venue.locator('.v-now').textContent())).toBeLessThan(10);
  await expect(venue.locator('.v-play')).toHaveAccessibleName('일시정지');
  // 조작 줄의 나가기 하나로 나온다
  await seekToEnd(page);
  await venue.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  await expect(page.locator('#back')).toBeHidden();
  await expect(street(page)).toBeFocused();
  expect(await position()).toEqual(outside);
  expect(errors).toEqual([]);
});

test('극장 작품이 끝나면 조작 줄 시각과 막대가 끝에 멈춰 있고, 다시 보기는 처음부터, −10초는 그 자리부터(#93)', async ({ page, isMobile }) => {
  test.skip(isMobile, '작품 재생기 규칙: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const slug of ['love-affair', '1917', 'ai-popup-book']) {
    await open(page, `/works/${slug}`);
    await page.locator('#enter').click();
    await expectPlaying(page);
    const venue = page.locator('#venue');
    await seekToEnd(page);
    const end = (await venue.locator('.v-end-time').textContent()).trim();
    await expect(venue.locator('.v-now'), `${slug} 끝난 뒤 시각`).toHaveText(end);
    const seek = await venue.locator('.v-seek').evaluate((s) => [Number(s.value), Number(s.max)]);
    expect(seek[0], `${slug} 끝난 뒤 막대`).toBeGreaterThan(seek[1] - 1);
    if (slug === 'love-affair') {
      // −10초: 끝을 벗어나 그 자리부터(처음으로 가지 않는다)
      await venue.getByRole('button', { name: '10초 뒤로', exact: true }).click();
      await venue.locator('.v-play').click();
      await expect(venue).toHaveAttribute('data-phase', 'playing');
      expect(seconds(await venue.locator('.v-now').textContent())).toBeGreaterThan(seconds(end) - 15);
      await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
      await expect(venue.locator('.v-now')).toHaveText(end);
    }
    // 다시 보기: 처음부터
    await venue.getByRole('button', { name: '다시 보기', exact: true }).click();
    await expect(venue).toHaveAttribute('data-phase', 'playing');
    await expect.poll(async () => seconds(await venue.locator('.v-now').textContent())).toBeLessThan(10);
    await page.keyboard.press('Escape');
    await expect(venue).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('주소로 바로 들어오면 그 건물 앞에서 시작하고, 뒤로가기로 감상 → 건물 앞 → 거리', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('navigation', { name: '표지판' }).getByRole('button', { name: /^24번가 극장\(/ }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  // 건물을 고르면 건물 주소, 들어가면 고른 작품의 감상 주소
  await expect(page).toHaveURL(/\/cinema$/);
  await page.locator('#enter').click();
  await expect(page.locator('#venue')).toBeVisible();
  await expect(page).toHaveURL(/\/works\/[a-z0-9-]+\/play$/);
  await page.goBack();
  await expect(page.locator('#venue')).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  // 새로고침해도 같은 건물 앞
  await page.goto('/works/love-affair');
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 60_000 });
  await page.reload();
  await expect(street(page)).toHaveAttribute('data-at', 'cinema', { timeout: 60_000 });
  await expect(page.locator('#bill h3')).toHaveText('Love Affair');
});

// 작품 주소에는 건물이 없다: 작품이 다른 건물로 옮겨도 공유한 주소가 그대로 산다
test('감상 주소와 옛 주소로 들어와도 작품이 걸린 건물 앞에 서고, 주소를 지금 꼴로 고쳐 쓴다', async ({ page, request }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // 경로마다 첫 응답에 공유 제목과 정식 주소가 들어 있다(scripts/detail-pages.mjs)
  const film = works.find((w) => w.slug === 'love-affair');
  for (const [path, title, canonical] of [
    ['/', '<title>', '/'],
    ['/piano-hall', `<title>${sign.hall} ·`, '/piano-hall'],
    ['/card-room/play', `<title>${sign.cafe}`, '/card-room'],
    ['/works/love-affair', `<title>${film.title} · ${sign.cinema} · 아트스트리트</title>`, '/works/love-affair'],
    ['/works/love-affair/play', `<title>${film.title} 감상 · ${sign.cinema} · 아트스트리트</title>`, '/works/love-affair'],
  ]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    expect(html, path).toContain(title);
    expect(html, path).toMatch(new RegExp(`<link rel="canonical" href="https://[^"/]+${canonical}"`));
  }
  // 감상 주소: 소리는 입장 제스처 안에서만 켤 수 있어 건물 앞에 선다
  await open(page, '/works/love-affair/play');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'cinema');
  await expect(page.locator('#bill h3')).toHaveText(film.title);
  await expect(page).toHaveURL(/\/works\/love-affair$/);
  // 옛 주소(/street?at=&work=): 배포에서는 vercel.json이 영구 리다이렉트하고, 여기서는 거리가 고쳐 쓴다. 보기 옵션(q)은 남긴다
  await open(page, '/street?at=cinema&work=love-affair&q=low');
  await expect(street(page)).toHaveAttribute('data-at', 'cinema');
  await expect(page).toHaveURL(/\/works\/love-affair\?q=low$/);
  await open(page, '/street?at=hall');
  await expect(street(page)).toHaveAttribute('data-at', 'hall');
  await expect(page).toHaveURL(/\/piano-hall$/);
  await open(page, '/street');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  expect(errors).toEqual([]);
});

test('같은 건물에 세 번 들어갔다 나와도 남는 것이 없다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/works/love-affair');
  for (let i = 0; i < 3; i++) {
    if (i === 0) await page.locator('#enter').click();
    else {
      await page.locator('.st-find').click();
      await page.locator('.st-dock [data-place=cinema]').click();
      await page.locator('[data-play=love-affair]').click();
    }
    await expect(page.locator('#venue')).toHaveAttribute('data-phase', /loading|playing/, { timeout: 60_000 });
    await page.locator('#venue [data-act="exit"]').first().click();
    await expect(page.locator('#venue')).toBeHidden();
    await expect(street(page)).toHaveAttribute('data-mode', 'street');
    await expect(page).toHaveURL(HOME);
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
  await expect(page.locator('.spot.head[data-go="hall"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('.poster[aria-pressed="true"]')).toBeFocused();
  // 화면에 걸린 포스터를 차례로 지나 입장 버튼까지(88번가 피아노홀 포스터 벽은 모두 한 화면에 든다)
  const tabs = await page.locator('#front button:visible, #front a:visible').count();
  for (let i = 0; i < tabs && !(await page.locator('#enter').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(page.locator('#enter')).toBeFocused();
  await page.keyboard.press('Enter');
  await expectPlaying(page);
});

test('키보드만으로 거리 → 건물 앞 → 작품 고르기 → 입장 → 나오기 → 다른 건물로 걸어가기', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱 키보드');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  // 안내판 → 88번가 피아노홀 앞
  await page.keyboard.press('Tab');
  await expect(page.locator('.spot.head[data-go="hall"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  // ]로 다른 작품
  const first = (await page.locator('#bill h3').textContent()).trim();
  await page.keyboard.press(']');
  await expect(page.locator('#bill h3')).not.toHaveText(first);
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  const picked = (await page.locator('#bill h3').textContent()).trim();
  // Tab으로 입장 버튼까지 가서 들어간다
  const tabs = await page.locator('#front button:visible, #front a:visible').count();
  for (let i = 0; i < tabs + 2 && !(await page.locator('#enter').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(page.locator('#enter')).toBeFocused();
  await page.keyboard.press('Enter');
  const venue = page.locator('#venue');
  await expect(venue).toBeVisible();
  await expect(page).toHaveURL(/\/play$/);
  // Esc로 나오면 고른 작품 앞에 선다
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#bill h3')).toHaveText(picked);
  // ←로 돌아서(건물을 등지면 거리로) ↑로 12번가 재즈바 쪽(서쪽)으로 걷는다
  const num = (k) => async () => Number(await street(page).getAttribute(k));
  // 12번가 재즈바 정면 앞마당(-11, -12) 쪽으로 돌면 피아노홀을 등지게 되어 거리로 돌아간다
  const toward = async (x, z) => Math.atan2(-(x - (await num('data-x')())), -(z - (await num('data-z')())));
  await turnTo(page, await toward(-11, -12));
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  await expect(page).toHaveURL(HOME);
  await page.keyboard.down('ArrowUp');
  await expect.poll(num('data-x'), { timeout: 30_000 }).toBeLessThan(-7);
  await page.keyboard.up('ArrowUp');
  // 재즈바 정면(서쪽)을 바라본다
  await turnTo(page, Math.PI / 2, 0.2);
  // 걸어서 다가온 12번가 재즈바의 포스터를 Tab으로 골라 Enter: 그 건물 앞에 선다
  let onBar = false;
  for (let i = 0; i < 40 && !onBar; i++) {
    await page.keyboard.press('Tab');
    onBar = await page.evaluate(() => document.activeElement?.matches('.poster[data-venue="bar"]') ?? false);
  }
  expect(onBar, '재즈바 포스터에 Tab으로 닿는다').toBe(true);
  await page.keyboard.press('Enter');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'bar');
  await expect(page).toHaveURL(/\/works\/[a-z0-9-]+$/);
  expect(errors).toEqual([]);
});

test('작품 표지를 기다리지 않고 거리가 열리고, 늦게 온 표지가 포스터에 들어간다(#99)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // 거리는 원본 JPG가 아니라 WebP 표지를 받는다. 표지 응답을 붙잡아 둔다
  let release;
  const hold = new Promise((ok) => (release = ok));
  const asked = [];
  await page.route('**/covers/*', async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    await hold;
    await route.continue();
  });
  // 붙잡힌 그림이 문서의 load 이벤트를 늦출 수 있어 load를 기다리지 않는다
  await page.goto('/works/evening-chorale', { waitUntil: 'commit' });
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  // 표지가 하나도 오지 않았는데 거리가 열리고 그 포스터 앞에 선다
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every((p) => p.endsWith('.webp')), asked.join(', ')).toBe(true);
  const poster = page.locator('.poster[data-work="evening-chorale"]');
  await expect(poster).toBeVisible();
  // 피아노홀 벽 포스터는 곡마다 짠 바탕 위에 표지 사진을 넣는다(#109). 바탕은 표지 없이도 밝으므로
  // 사진이 들어가는 자리(저녁 종소리는 왼쪽 긴 띠)만 잰다. 표지는 곡마다 빛깔이 달라(#112) 어두운 표지도 있으니
  // 밝아지는지가 아니라, 표지가 오기 전(고른 어두운 칸)과 화소가 얼마나 달라졌는지 본다
  const shot = async () => {
    const b = await poster.boundingBox();
    const png = await page.screenshot({ clip: { x: b.x + b.width * 0.14, y: b.y + b.height * 0.15, width: b.width * 0.36, height: b.height * 0.7 } });
    return png.toString('base64');
  };
  /** 두 장(같은 크기 PNG)의 화소 차이 평균(0..255). PNG를 풀지 않고 캔버스로 읽는다 */
  const diff = (a, b) =>
    page.evaluate(async ([a, b]) => {
      const read = async (b64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height).data;
      };
      const [x, y] = await Promise.all([read(a), read(b)]);
      const n = Math.min(x.length, y.length);
      let s = 0;
      for (let i = 0; i < n; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
      return s / (n / 4) / 3;
    }, [a, b]);
  const before = await shot();
  // 표지가 오기 전에는 그대로다(움직이는 것이 이 칸을 흔들지 않는다)
  expect(await diff(before, await shot())).toBeLessThan(4);
  release();
  await expect.poll(async () => diff(before, await shot()), { timeout: 20_000 }).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});

test('재질 텍스처는 Worker에서 그리고, Worker를 못 쓰는 브라우저에서도 거리가 같은 모습으로 열린다(#98)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // 1) 보통: 재질 Worker를 받아 그린다
  const workers = [];
  page.on('worker', (w) => workers.push(w.url()));
  await open(page, '/?perf=1');
  expect(workers.some((u) => /texture\.worker/.test(u)), workers.join(', ')).toBe(true);
  const steps = await page.evaluate(() => performance.getEntriesByType('measure').map((m) => m.name));
  expect(steps).toContain('street:textures');
  for (const n of ['pavers', 'ring', 'brick', 'concrete', 'corten', 'stone', 'wood', 'bark']) expect(steps).toContain(`street:tex:${n}`);
  // 2) 같은 기준 화면을 Worker로 그린 것과 Worker 없이(메인 스레드) 그린 것이 같다
  const shot = async () => {
    await page.goto('/?shot=road&npc=0', { waitUntil: 'commit' });
    await expect(street(page)).toHaveAttribute('data-shot', 'ready', { timeout: 60_000 });
    await page.waitForTimeout(300);
    return page.screenshot();
  };
  const withWorker = await shot();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined, configurable: true });
  });
  workers.length = 0;
  const withoutWorker = await shot();
  expect(workers.filter((u) => /texture\.worker/.test(u))).toEqual([]);
  expect(withoutWorker.equals(withWorker), 'Worker 유무로 그림이 달라지지 않는다').toBe(true);
  expect(errors).toEqual([]);
});

test('거리는 한글 글꼴을 부분 글꼴 세 장으로 받고, 간판을 그리기 전에 다 받아 둔다(#102)', async ({ page }) => {
  const errors = collectErrors(page);
  const fonts = [];
  page.on('request', (r) => r.resourceType() === 'font' && fonts.push(new URL(r.url()).pathname));
  await open(page, '/works/kenny-g');
  await page.waitForTimeout(1500);
  // 고운바탕 400·700, 고운돋움 400은 거리용 부분 글꼴 한 장씩. @fontsource의 고운 조각(번호·라틴)은 받지 않는다
  const street = fonts.filter((f) => /gowun-(batang|dodum)-street-\d+/.test(f));
  expect(street.length, fonts.join('\n')).toBe(3);
  expect(fonts.filter((f) => /gowun-(batang|dodum)-(\d+|latin|korean)/.test(f)), fonts.join('\n')).toEqual([]);
  // 막이 걷힐 때 세 장 모두 받아 둔 상태다(간판·명판을 그 글꼴로 그렸다)
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => /Gowun/.test(f.family) && f.status === 'loaded' && f.unicodeRange.split(',').length > 50).length,
  );
  expect(loaded).toBe(3);
  expect(errors).toEqual([]);
});

test('화면 너비마다 가로 넘침이 없다', async ({ page }) => {
  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await open(page, '/piano-hall');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over, `${w}px`).toBeLessThanOrEqual(0);
    // 문(입장)과 이전·다음 작품 버튼은 화면 안에 있고, 손가락으로 누를 만큼 크다
    for (const sel of ['#enter', '#poster-prev', '#poster-next']) {
      const box = await page.locator(sel).boundingBox();
      expect(box && box.y + box.height <= h && box.x >= 0 && box.x + box.width <= w, `${w}px ${sel}`).toBeTruthy();
      expect(box.height, `${w}px ${sel} 높이`).toBeGreaterThanOrEqual(44);
    }
  }
});

test('안내판 줄 접기: 5곡 이상 건물만 최신 3곡과 외 n곡으로 접히고, 누르면 그 건물 앞으로 간다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // 피아노홀과 재즈바(5곡 이상)는 최신 3곡만 보이고, 극장과 갤러리는 그대로
  await open(page);
  const nav = page.getByRole('navigation', { name: '표지판' });
  const more = nav.getByRole('button', { name: directoryLinesFor('hall').at(-1).label, exact: true });
  await expect(more).toBeVisible();
  await expect(nav.locator('[data-work="christmas-for-three"]')).toBeVisible();
  for (const id of ['hall', 'bar', 'cinema', 'gallery']) await expect(nav.locator(`[data-line="more-${id}"]`), id).toHaveCount(works.filter((w) => venueOf(w) === id).length >= 5 ? 1 : 0);
  await expect(nav.locator('[data-line="more-cinema"]')).toHaveCount(0);
  await more.click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'hall');
  await expect(page).toHaveURL(/\/piano-hall$/);
  expect(errors).toEqual([]);
});

test('재즈바 넘침(+2곡): 벽은 최신 4곡, 칠판은 나머지 3곡, 벽 밖 주소·방향키·안내판 접기가 규칙대로 동작한다', async ({ page }) => {
  const errors = collectErrors(page);
  const extra = makeExtraBarWorks(2);
  await page.addInitScript((items) => {
    window.__sceneStageExtraWorks = items;
  }, extra);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // 1) 들머리 안내판: 재즈바(7곡)도 최신 3곡 + 외 4곡으로 접힌다
  await open(page);
  const nav = page.getByRole('navigation', { name: '표지판' });
  await expect(nav.getByRole('button', { name: '외 4곡 — 12번가 재즈바 앞으로 가기', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: '외 4곡 — 12번가 재즈바 앞으로 가기', exact: true }).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'bar');
  await expect(page).toHaveURL(/\/jazz-bar$/);

  // 2) 벽 4자리(최신 4곡)와 칠판 3자리(나머지 3곡) 배정 확인
  const allBar = [...works.filter((w) => venueOf(w) === 'bar'), ...extra].sort((a, b) => b.featuredOrder - a.featuredOrder);
  const wallSlugs = allBar.slice(0, 4).map((w) => w.slug);
  const chalkSlugs = allBar.slice(4).map((w) => w.slug);
  const wallDom = await page.locator('.poster[data-venue="bar"]').evaluateAll((els) => els.map((el) => el.dataset.work));
  const chalkDom = await page.locator('.chalk-line[data-venue="bar"]').evaluateAll((els) => els.map((el) => el.dataset.work));
  expect(wallDom).toEqual(wallSlugs);
  expect(chalkDom).toEqual(chalkSlugs);

  // 3) 정면의 '셋 리스트 · 3곡 ↗' 버튼으로 칠판 앞으로 이동
  const jump = page.locator('#set-list-jump');
  await expect(jump).toBeVisible();
  await expect(jump).toContainText('셋 리스트 · 3곡');
  await jump.click();
  await expect(page.locator(`.chalk-line[data-work="${chalkSlugs[0]}"]`)).toBeVisible();
  await expect(page.locator(`.chalk-line[data-work="${chalkSlugs[0]}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`.chalk-line[data-work="${chalkSlugs[0]}"]`)).toBeFocused();
  await expect(jump).toBeHidden();

  // 4) 벽 밖 곡 주소(/works/kenny-g)로 직접 진입 → 칠판 앞 선택·입장·복귀
  await open(page, '/works/kenny-g');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'bar');
  await expect(page.locator('#bill h3')).toHaveText('Kenny G');
  await expect(page.locator('.chalk-line[data-work="kenny-g"]')).toBeVisible();
  await expect(page.locator('.chalk-line[data-work="kenny-g"]')).toHaveAttribute('aria-pressed', 'true');
  const kenny = works.find((w) => w.slug === 'kenny-g');
  await expect(page.locator('#origin')).toBeVisible();
  await expect(page.locator('#origin')).toHaveAttribute('href', kenny.originalUrl);
  await expect(page.locator('#origin')).toHaveAccessibleName(`원본 서비스 ↗ ${kenny.title}`);
  await expect(page.locator('#enter')).toBeVisible();

  // 칠판에서 다른 곡(Who Gets the Last Word?) 선택 후 실제 감상실 입장 및 복귀
  await page.locator('.chalk-line[data-work="small-hours"]').click();
  await expect(page.locator('#bill h3')).toHaveText('Who Gets the Last Word?');
  await expect(page).toHaveURL(/\/works\/small-hours$/);
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toBeVisible();
  await expect(venue).toHaveAttribute('data-venue', 'bar');
  await expect(page).toHaveURL(/\/works\/small-hours\/play$/);
  await expect(street(page)).toHaveAttribute('data-render', 'room');
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(page.locator('.chalk-line[data-work="small-hours"]')).toBeFocused();

  // 5) ]는 벽 포스터 4장만 순회한다(칠판에서 ]를 누르면 벽 맨 왼쪽으로 복귀)
  const visited = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(']');
    const m = page.url().match(/\/works\/([a-z0-9-]+)$/);
    visited.push(m?.[1]);
  }
  expect(new Set(visited)).toEqual(new Set(wallSlugs));
  expect(visited.every((s) => !chalkSlugs.includes(s))).toBe(true);
  expect(errors).toEqual([]);
});
