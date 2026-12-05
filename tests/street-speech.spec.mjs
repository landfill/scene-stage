import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import works from '../src/data/works.json' with { type: 'json' };
import { pickSpeech, speechLines } from '../src/street/speech.ts';
import { SpeechVisibility } from '../src/street/speech-visibility.ts';

const street = (page) => page.locator('#street');
const bubble = (page) => page.locator('#street-speech');
const live = (page) => page.locator('#speech-live');
const coord = (page, axis) => street(page).getAttribute(`data-${axis}`).then(Number);

async function open(page, path, reducedMotion = 'reduce') {
  await page.emulateMedia({ reducedMotion });
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await expect(page.locator('#loading')).toHaveCount(0);
}

async function tapUntil(page, key, predicate) {
  await page.keyboard.down(key);
  try {
    await predicate();
  } finally {
    await page.keyboard.up(key);
  }
}

test.describe.configure({ timeout: 90_000 });

test('작품 배정과 최신 입간판 가중치를 반영하고 한 말을 다시 고르지 않는다', () => {
  const older = works.find((work) => work.slug === 'kenny-g');
  const recent = works.find((work) => work.slug === 'la-rue-des-souvenirs');
  const lines = speechLines(works, new Set([older.slug, recent.slug]), new Set([recent.slug]));
  const recommendations = lines.filter((line) => line.kind === 'recommendation');
  expect(recommendations.map((line) => [line.work.slug, line.venue.id])).toEqual([[older.slug, 'bar'], [recent.slug, 'hall']]);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.19).work).toBe(older);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.21).work).toBe(recent);
  expect(pickSpeech(lines, 'recommendation', new Set([recommendations[1]]), () => 0.99).work).toBe(older);
  expect(pickSpeech(lines, 'recommendation', new Set(recommendations))).toBeUndefined();
});

test('카메라와 사람의 머리 사이의 불투명한 기하만 시야를 가린다', () => {
  const visibility = new SpeechVisibility();
  const eye = new THREE.Vector3(0, 1.62, 0);
  const head = new THREE.Vector3(0, 1.5, -4);
  const g = new THREE.BoxGeometry(1, 2, 0.1);
  const glass = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true }));
  glass.position.set(0, 1.2, -1);
  visibility.add(glass);
  const board = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  board.position.set(0, 1.2, -5);
  visibility.add(board);
  expect(visibility.blocked(eye, head)).toBe(false);
  const closer = board.clone();
  closer.position.z = -2;
  visibility.add(closer);
  expect(visibility.blocked(eye, head)).toBe(true);
});

test('키보드로 안내를 선택하면 감상실을 열지 않고 건물 앞에 선다', async ({ page }) => {
  await open(page, '/?q=low&speech=guide');
  const link = bubble(page).getByRole('link', { name: '12번가 재즈바' });
  await expect(link).toBeVisible();
  await expect(page.locator('.street-speech:visible')).toHaveCount(1);
  await expect(bubble(page).locator('p')).toHaveCSS('animation-name', 'none');
  for (let i = 0; i < 30 && !(await link.evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/jazz-bar\?q=low&speech=guide$/);
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(street(page)).toHaveAttribute('data-at', 'bar');
  await expect(bubble(page)).toBeHidden();
  await expect(page.locator('#venue')).toBeHidden();
});

test('추천 작품을 눌러 포스터 앞으로 걸어간 뒤 감상실에 들어가도 말풍선은 없다', async ({ page }) => {
  await open(page, '/?q=low&speech=recommendation', 'no-preference');
  await expect(bubble(page).locator('p')).toHaveCSS('animation-name', 'speech-rise');
  await bubble(page).getByRole('link', { name: '〈기억의 거리〉' }).click();
  await expect(page).toHaveURL(/\/works\/la-rue-des-souvenirs\?q=low&speech=recommendation$/);
  await expect(street(page)).toHaveAttribute('data-mode', 'travel');
  await expect(bubble(page)).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 35_000 });
  await expect(page.locator('.poster[data-work="la-rue-des-souvenirs"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(bubble(page)).toBeHidden();
  await page.locator('#enter').click();
  await expect(street(page)).toHaveAttribute('data-mode', 'venue');
  await expect(bubble(page)).toBeHidden();
  await expect(live(page)).toBeEmpty();
});

test('판을 잃은 사람의 한 마디를 한 번 알리고, 고개를 돌렸다 돌아와도 되풀이하지 않는다', async ({ page }) => {
  await page.addInitScript(() => {
    window.spoken = [];
    new MutationObserver((records) => {
      if (!records.some((record) => record.target.id === 'speech-live')) return;
      const content = document.querySelector('#speech-live')?.textContent;
      if (content) window.spoken.push(content);
    }).observe(document, { childList: true, subtree: true });
  });
  await open(page, '/?q=low&egg=cards&speech=1');
  await expect(street(page)).toHaveAttribute('data-busted-player', '');
  await expect(bubble(page)).toHaveText('…거기서 콜만 안 했어도.');
  await expect(bubble(page)).toBeVisible();
  await expect(live(page)).toHaveAttribute('aria-live', 'polite');
  await expect(live(page)).toHaveText('…거기서 콜만 안 했어도.');
  const yaw = await coord(page, 'yaw');
  await tapUntil(page, 'ArrowRight', () => expect.poll(() => coord(page, 'yaw'), { timeout: 15_000 }).toBeLessThan(yaw - 0.94));
  await expect(bubble(page)).toBeHidden();
  await expect(live(page)).toBeEmpty();
  await page.waitForTimeout(12_200);
  await tapUntil(page, 'ArrowLeft', () => expect.poll(() => coord(page, 'yaw'), { timeout: 15_000 }).toBeGreaterThan(yaw - 0.12));
  await expect(bubble(page).locator('a')).toHaveCount(0);
  await expect(bubble(page)).toBeHidden();
  expect(await page.evaluate(() => window.spoken)).toEqual(['…거기서 콜만 안 했어도.']);
});

test('걷다가 대화 거리 밖으로 나가면 같은 사람을 보고 있어도 사라진다', async ({ page }) => {
  await open(page, '/?q=low&speech=guide');
  await expect(bubble(page)).toBeVisible();
  const yaw = await coord(page, 'yaw');
  await tapUntil(page, 'ArrowDown', () => expect.poll(() => coord(page, 'x'), { timeout: 15_000 }).toBeLessThan(-12.2));
  expect(await coord(page, 'yaw')).toBe(yaw);
  await expect(bubble(page)).toBeHidden();
  await expect(live(page)).toBeEmpty();
});

for (const [name, url] of [
  ['기본 자동화', '/?q=low&egg=cards'],
  ['사람 끄기', '/?q=low&npc=0&egg=cards&speech=1'],
  ['기준 화면', '/?q=low&shot=cafe&egg=cards&speech=1'],
  ['건물 앞 주소', '/card-room?q=low&egg=cards&speech=1'],
]) {
  test(`${name}에서 말풍선과 낭독이 없다`, async ({ page }) => {
    await open(page, url);
    if (name === '기본 자동화' || name === '건물 앞 주소') await expect(street(page)).toHaveAttribute('data-busted-player', '');
    await expect(bubble(page)).toBeHidden();
    await expect(live(page)).toBeEmpty();
  });
}
