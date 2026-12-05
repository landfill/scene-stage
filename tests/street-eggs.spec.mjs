import { test, expect } from '@playwright/test';

const street = page => page.locator('#street');
async function open(page, query = '') {
  await page.goto('/?q=low' + query);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}
test.describe.configure({ timeout: 150_000 });

test('탈락한 판을 저장하고 나오면 52번가 카드룸 앞에 사람이 앉는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    const key = 'scene-stage:holdem-table';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ n: 6, dealer: 1, handNo: 2, stacks: [1, 11999, 0, 0, 0, 0] }));
    }
  });
  await open(page);
  await expect(street(page)).not.toHaveAttribute('data-busted-player', '');
  await page.getByRole('button', { name: '홀덤 복기 테이블 — 52번가 카드룸에서 하기', exact: true }).click();
  // 마지막 한 칩을 블라인드로 내고, 고정한 덱에서 상대가 이긴다.
  await page.evaluate(() => { Math.random = () => 0.25; });
  await page.locator('#enter').click();
  await expect(page.locator('.whd .result')).toContainText('칩을 모두 잃었습니다', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('scene-stage:holdem-table')));
  expect(save.eliminated).toBe(true);
  expect(save.stacks[0]).toBe(0);
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
  await open(page);
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
});

test('검수 주소에서 판 잃은 사람을 그린다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await open(page, '&egg=cards');
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
  expect(errors).toEqual([]);
});

for (const query of ['&shot=cafe', '&npc=0']) {
  test(query + '에서는 저장된 탈락과 귀신 검수 주소도 무시한다', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
      localStorage.setItem('scene-stage:holdem-table', JSON.stringify({ eliminated: true }));
    });
    const films = [];
    page.on('request', request => { if (request.url().includes('/ghosts/')) films.push(request.url()); });
    await open(page, query + '&egg=ghost');
    await expect(street(page)).not.toHaveAttribute('data-busted-player', '');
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
