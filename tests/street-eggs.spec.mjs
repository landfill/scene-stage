import { test, expect } from '@playwright/test';

const street = page => page.locator('#street');
async function open(page, query = '') {
  await page.goto('/?q=low' + query);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}
test.describe.configure({ timeout: 150_000 });

test('탈락한 판을 저장하고 나오면 52번가 카드룸 앞에 사람이 앉는다', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    localStorage.setItem('scene-stage:holdem-table', JSON.stringify({ eliminated: true, stacks: [0, 2000] }));
  });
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
  test(query + '에서는 강제로 켜도 판 잃은 사람이 없다', async ({ page }) => {
    await open(page, query + '&egg=cards');
    await expect(street(page)).not.toHaveAttribute('data-busted-player', '');
  });
}
