import { test, expect } from '@playwright/test';

const street = page => page.locator('#street');
async function open(page, query = '') {
  await page.goto('/?q=low' + query);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}
test.describe.configure({ timeout: 150_000 });

test('홀덤 기록이 없는 첫 방문에서도 52번가 카드룸 앞에 판 잃은 사람이 늘 앉아 있다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });
  await open(page);
  expect(await page.evaluate(() => localStorage.getItem('scene-stage:holdem-table'))).toBeNull();
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
  await page.goto('/card-room?q=low');
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
  expect(errors).toEqual([]);
});

for (const [query, busted] of [
  ['&shot=cafe', true],
  ['&npc=0', false],
]) {
  test(query + '에서는 귀신 검수 주소를 무시하고 판 잃은 사람은 거리 사람 규칙을 따른다', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });
    const films = [];
    page.on('request', request => { if (request.url().includes('/ghosts/')) films.push(request.url()); });
    await open(page, query + '&egg=ghost');
    if (busted) await expect(street(page)).toHaveAttribute('data-busted-player', '');
    else await expect(street(page)).not.toHaveAttribute('data-busted-player', '');
    await expect(street(page)).not.toHaveAttribute('data-ghost', /.+/);
    expect(films).toEqual([]);
  });
}

test('8m 밖에서는 웅크린 귀신의 첫 프레임에 머문다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '&egg=ghost');
  // 영상은 DOM에 붙이지 않고 텍스처로만 쓰므로 생성될 때 참조를 받는다.
  const videos = await page.evaluateHandle(() => {
    const created = [];
    const create = document.createElement.bind(document);
    document.createElement = (...args) => {
      const element = create(...args);
      if (element instanceof HTMLVideoElement) created.push(element);
      return element;
    };
    return created;
  });

  await page.keyboard.down('ArrowUp');
  await expect.poll(() => street(page).getAttribute('data-x').then(Number), { intervals: [40], timeout: 30_000 }).toBeLessThan(-7.2);
  await page.keyboard.up('ArrowUp');
  await expect(street(page)).toHaveAttribute('data-ghost', 'crouched', { timeout: 15_000 });
  const frame = await videos.evaluate(items => {
    const clip = items.find(v => v.src.endsWith('/ghosts/crouched.mp4'));
    return { paused: clip.paused, time: clip.currentTime };
  });
  expect(frame.paused).toBe(true);
  expect(frame.time).toBeLessThanOrEqual(0.05);
});

for (const reduced of [false, true]) {
  test('구석에 가까워졌다가 돌아본다 · 동작 줄이기 ' + (reduced ? '켬' : '끔'), async ({ page }) => {
    const errors = [], films = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    page.on('request', r => { if (r.url().includes('/ghosts/')) films.push(new URL(r.url()).pathname); });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await open(page, '&egg=ghost');
    await expect(street(page)).toHaveAttribute('data-ghost', 'hidden');
    expect(films).toEqual([]);

    await page.keyboard.down('ArrowUp');
    await expect.poll(async () => Number(await street(page).getAttribute('data-x')), { timeout: 30_000 }).toBeLessThan(-10);
    await page.keyboard.up('ArrowUp');
    const visible = reduced ? 'crouched' : 'watching';
    await expect(street(page)).toHaveAttribute('data-ghost', visible, { timeout: 15_000 });
    expect(films).toContain('/ghosts/crouched.mp4');
    expect(films).not.toContain('/ghosts/approach.mp4');

    const yaw = () => street(page).getAttribute('data-yaw').then(Number);
    const initialYaw = await yaw();
    await page.keyboard.down('ArrowRight');
    await expect(street(page)).toHaveAttribute('data-ghost', 'hidden');
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft');
    await expect.poll(yaw, { intervals: [40] }).toBeGreaterThan(initialYaw - .12);
    await page.keyboard.up('ArrowLeft');
    await expect(street(page)).toHaveAttribute('data-ghost', reduced ? 'crouched' : 'approach', { timeout: 15_000 });
    if (reduced) expect(films).not.toContain('/ghosts/approach.mp4');
    else {
      expect(films).toContain('/ghosts/approach.mp4');
      await expect(street(page)).toHaveAttribute('data-ghost', 'gone', { timeout: 15_000 });
    }
    expect(errors).toEqual([]);
  });
}

test('언덕 길 들머리 출입금지 표지 옆 틈으로 지나가 귀신 앞까지 걸어 들어갈 수 있다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '&egg=ghost');

  // 출입금지 표지(x=-14.7, z=-24.4) 남쪽 틈으로 지나가 안쪽 통로로 들어선 자리에서도 귀신이 가리지 않고 보인다.
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => Number(await street(page).getAttribute('data-x')), { intervals: [40], timeout: 30_000 }).toBeLessThan(-14.9);
  await page.keyboard.up('ArrowUp');
  await expect(street(page)).toHaveAttribute('data-ghost', 'crouched', { timeout: 15_000 });

  // 표지 뒤 구석(귀신 자리 근처)까지 막히지 않고 더 걸어 들어갈 수 있다.
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => Number(await street(page).getAttribute('data-x')), { intervals: [40], timeout: 30_000 }).toBeLessThan(-15.6);
  await page.keyboard.up('ArrowUp');
  const z = Number(await street(page).getAttribute('data-z'));
  expect(z).toBeGreaterThan(-24.9);
  expect(z).toBeLessThan(-21.2);
  expect(errors).toEqual([]);
});
