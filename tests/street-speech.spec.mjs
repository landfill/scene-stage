import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import works from '../src/data/works.json' with { type: 'json' };
import { particle } from '../src/street/layout.ts';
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

test('조사는 한글 받침과 숫자의 한자음을 따르고 발음을 모르는 끝에는 붙이지 않는다', () => {
  expect(['피아노홀', '재즈바', '1917', '5?', '10', 'A.I.', '〈기억의 거리〉'].map((name) =>
    [particle(name, 'subject'), particle(name, 'object')],
  )).toEqual([['이', '을'], ['가', '를'], ['이', '을'], ['가', '를'], ['이', '을'], [null, null], ['가', '를']]);
});

test('다섯 건물과 현재 작품 전체 및 카드룸 게임의 문장을 짓는다', () => {
  const lines = speechLines(works, new Set(works.map((work) => work.slug)), new Set());
  const sentence = ({ before, name, after }) => `${before}${name}${after}`;
  const guides = lines.filter((line) => line.kind === 'guide');
  expect(Object.fromEntries(guides.map((line) => [line.venue.id, sentence(line)]))).toEqual({
    hall: '광장 북쪽 끝에 88번가 피아노홀이 있어요.',
    bar: '광장 서쪽 앞마당 너머에 12번가 재즈바가 있어요.',
    cinema: '들머리에서 광장으로 오는 길 오른쪽에 24번가 극장이 있어요.',
    gallery: '들머리에서 광장으로 오는 길 왼쪽에 1번가 갤러리가 있어요.',
    cafe: '광장 동쪽 화단 사이 길 끝에 52번가 카드룸이 있어요.',
  });
  const recommendations = lines.filter((line) => line.kind === 'recommendation');
  expect(Object.fromEntries(recommendations.map((line) => [line.work?.slug ?? line.venue.id, sentence(line)]))).toEqual({
    'kenny-g': '〈Kenny G〉, 12번가 재즈바에서 들어 보세요.',
    'love-affair': '〈Love Affair〉, 24번가 극장에서 보고 가세요.',
    'claude-artifact': '〈After the Last Word〉, 12번가 재즈바에서 들어 보세요.',
    '1917': '24번가 극장에서 〈1917〉을 보고 가세요.',
    'small-hours': '〈Who Gets the Last Word?〉, 12번가 재즈바에서 들어 보세요.',
    'ai-popup-book': '〈A.I.〉, 24번가 극장에서 보고 가세요.',
    whitney: '〈I Will Always Love You〉, 12번가 재즈바에서 들어 보세요.',
    'parting-stone': '1번가 갤러리에서 〈이별하는 돌〉을 만나 보세요.',
    'window-light': '88번가 피아노홀에서 〈창가에 접어 둔 햇살〉을 들어 보세요.',
    'sunlight-in-the-fold': '88번가 피아노홀에서 〈볕이 접힌 편지〉를 들어 보세요.',
    'la-lampe': '88번가 피아노홀에서 〈창가의 등불〉을 들어 보세요.',
    'evening-chorale': '88번가 피아노홀에서 〈저녁 종소리〉를 들어 보세요.',
    'slow-afternoon-waltz': '88번가 피아노홀에서 〈느린 오후의 왈츠〉를 들어 보세요.',
    'la-rue-des-souvenirs': '88번가 피아노홀에서 〈기억의 거리〉를 들어 보세요.',
    cafe: '52번가 카드룸에서 〈홀덤 복기 테이블〉에 앉아 보세요.',
  });
});

test('작품 배정과 최신 입간판 가중치를 반영하고 한 말을 다시 고르지 않는다', () => {
  const older = works.find((work) => work.slug === 'kenny-g');
  const recent = works.find((work) => work.slug === 'la-rue-des-souvenirs');
  const lines = speechLines(works, new Set([older.slug, recent.slug]), new Set([recent.slug]));
  const recommendations = lines.filter((line) => line.kind === 'recommendation');
  expect(recommendations.map((line) => [line.work?.slug, line.venue.id])).toEqual([[older.slug, 'bar'], [recent.slug, 'hall'], [undefined, 'cafe']]);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.15).work).toBe(older);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.18).work).toBe(recent);
  expect(pickSpeech(lines, 'recommendation', new Set(recommendations.slice(1)), () => 0.99).work).toBe(older);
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
  await expect(live(page)).toHaveText('광장 서쪽 앞마당 너머에 12번가 재즈바가 있어요.');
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
  await expect(live(page)).toHaveText('88번가 피아노홀에서 〈기억의 거리〉를 들어 보세요.');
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
  await open(page, '/?q=low&speech=cards');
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

for (const [name, url, busted] of [
  ['기본 자동화', '/?q=low', true],
  ['사람 끄기', '/?q=low&npc=0&speech=cards', false],
  ['기준 화면', '/?q=low&shot=cafe&speech=1', true],
  ['건물 앞 주소', '/card-room?q=low&speech=1', true],
]) {
  test(`${name}에서 말풍선과 낭독이 없다`, async ({ page }) => {
    await open(page, url);
    if (busted) await expect(street(page)).toHaveAttribute('data-busted-player', '');
    else await expect(street(page)).not.toHaveAttribute('data-busted-player', '');
    await expect(bubble(page)).toBeHidden();
    await expect(live(page)).toBeEmpty();
  });
}
