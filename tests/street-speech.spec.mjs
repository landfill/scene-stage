import { expect, test } from '@playwright/test';
import * as THREE from 'three';
import works from '../src/data/works.json' with { type: 'json' };
import { particle } from '../src/street/layout.ts';
import { CARD_LINE, SPEECH_DISTANCE, SPEECH_KEEP_DISTANCE, StreetSpeech, pickSpeech, speechLines, speechSeconds } from '../src/street/speech.ts';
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

test('조사는 한글 받침과 숫자의 한자음을 따르고 발음을 모르는 끝에는 붙이지 않는다', { tag: '@unit' }, () => {
  expect(['피아노홀', '재즈바', '1917', '5?', '10', 'A.I.', '〈기억의 거리〉'].map((name) =>
    [particle(name, 'subject'), particle(name, 'object'), particle(name, 'topic')],
  )).toEqual([
    ['이', '을', '은'],
    ['가', '를', '는'],
    ['이', '을', '은'],
    ['가', '를', '는'],
    ['이', '을', '은'],
    [null, null, null],
    ['가', '를', '는'],
  ]);
});

test('다섯 장소 모두 위트 있는 대사를 2개 이상 갖고, 현재 작품과 카드룸 문장을 짓는다', { tag: '@unit' }, () => {
  const lines = speechLines(works, new Set(works.map((work) => work.slug)), new Set());
  const sentence = ({ before, name, after }) => `${before}${name}${after}`;
  const guides = lines.filter((line) => line.kind === 'guide');
  const guidesByVenue = Object.fromEntries(
    ['hall', 'bar', 'cinema', 'gallery', 'cafe'].map((id) => [
      id,
      guides.filter((line) => line.venue.id === id).map(sentence),
    ]),
  );
  for (const list of Object.values(guidesByVenue)) expect(list.length).toBeGreaterThanOrEqual(2);
  expect(guidesByVenue).toEqual({
    hall: [
      '오늘 저녁엔 88번가 피아노홀에서 귀 좀 호강시켜 보세요.',
      '피아노 소리에 쉬어 가려면 88번가 피아노홀 어때요? 광장 북쪽 끝이에요.',
    ],
    bar: [
      '오늘 밤 분위기 잡으려면 12번가 재즈바가 제격이에요.',
      '밤이 좀 심심하다 싶으면 12번가 재즈바 들러 보세요. 광장 서쪽 앞마당이에요.',
    ],
    cinema: [
      '오늘도 괜찮은 작품 걸렸대요. 24번가 극장 상영표 보고 가세요.',
      '불 꺼지기 전에 24번가 극장 자리 잡으세요. 들머리 오른쪽이에요.',
    ],
    gallery: [
      '눈과 마음이 쉴 곳이 필요하면 1번가 갤러리 들어가 보세요. 시간 가는 줄 몰라요.',
      '잠시 걸음을 늦추고 싶다면 1번가 갤러리 들러 보세요. 들머리 왼쪽이에요.',
    ],
    cafe: [
      '52번가 카드룸에서 한몫 땡겨 보실래요? 저는 어제 다 잃었지만.',
      '오늘 운 좀 믿어 보실래요? 52번가 카드룸은 광장 동쪽 화단 끝이에요.',
    ],
  });
  const recommendations = lines.filter((line) => line.kind === 'recommendation');
  expect(Object.fromEntries(recommendations.map((line) => [line.work?.slug ?? line.venue.id, sentence(line)]))).toEqual({
    'kenny-g': '12번가 재즈바, 〈Kenny G〉 나올 때쯤 들어가면 딱이에요.',
    'love-affair': '24번가 극장, 지금 〈Love Affair〉 상영 중이래요. 팝콘은 각자.',
    'claude-artifact': '12번가 재즈바, 〈After the Last Word〉 흐르는 밤엔 그냥 지나치기 아쉽죠.',
    '1917': '지금 24번가 극장에 〈1917〉이 걸렸대요. 막 내리기 전에 보고 가세요.',
    'small-hours': '12번가 재즈바, 〈Who Gets the Last Word?〉 나올 때쯤 들어가면 딱이에요.',
    'ai-popup-book': '24번가 극장, 지금 〈A.I.〉 상영 중이래요. 팝콘은 각자.',
    whitney: '12번가 재즈바, 〈I Will Always Love You〉 흐르는 밤엔 그냥 지나치기 아쉽죠.',
    'parting-stone': '1번가 갤러리에 〈이별하는 돌〉이 걸렸던데, 한참 서 있게 되더라고요.',
    'window-light': '88번가 피아노홀에서 〈창가에 접어 둔 햇살〉을 들어 보세요. 하루 피로가 싹 풀려요.',
    'sunlight-in-the-fold': '〈볕이 접힌 편지〉는 88번가 피아노홀에서 들어야 제맛이에요.',
    'la-lampe': '88번가 피아노홀에서 〈창가의 등불〉을 들어 보세요. 하루 피로가 싹 풀려요.',
    'evening-chorale': '〈저녁 종소리〉는 88번가 피아노홀에서 들어야 제맛이에요.',
    'slow-afternoon-waltz': '88번가 피아노홀에서 〈느린 오후의 왈츠〉를 들어 보세요. 하루 피로가 싹 풀려요.',
    'la-rue-des-souvenirs': '〈기억의 거리〉는 88번가 피아노홀에서 들어야 제맛이에요.',
    'after-the-rain-corridor': '88번가 피아노홀에서 〈비가 그친 복도〉를 들어 보세요. 하루 피로가 싹 풀려요.',
    'valse-en-re-mineur': '〈접어 둔 무도회〉는 88번가 피아노홀에서 들어야 제맛이에요.',
    'christmas-for-three': '88번가 피아노홀에서 〈세 사람의 크리스마스〉를 들어 보세요. 하루 피로가 싹 풀려요.',
    'christmas-trio': '12번가 재즈바, 〈세 사람의 크리스마스 · 두 번째 잔〉이 나올 때쯤 들어가면 딱이에요.',
    cafe: '52번가 카드룸 〈홀덤 복기 테이블〉에 앉아 보실래요? 한 판만 이겨도 본전이에요.',
  });
  for (const line of lines) {
    const sec = speechSeconds(sentence(line));
    expect(sec).toBeGreaterThanOrEqual(6);
    expect(sec).toBeLessThanOrEqual(10);
  }
});

test('영문과 한글 제목 모두 조사 유무에 따라 자연스러운 추천 문장을 짓는다', { tag: '@unit' }, () => {
  const sample = [
    { slug: 'h0', title: 'Nocturne', category: 'music', venue: 'hall', featuredOrder: 1 },
    { slug: 'h1', title: 'Prelude', category: 'music', venue: 'hall', featuredOrder: 2 },
    { slug: 'b0', title: '밤의 스윙', category: 'music', venue: 'bar', featuredOrder: 3 },
    { slug: 'b1', title: '푸른 안개', category: 'music', venue: 'bar', featuredOrder: 4 },
    { slug: 'c0', title: '기생충', category: 'scene', venue: 'cinema', featuredOrder: 5 },
    { slug: 'c1', title: 'Inception', category: 'scene', venue: 'cinema', featuredOrder: 6 },
    { slug: 'g0', title: 'Blue Hour', category: 'scene', venue: 'gallery', featuredOrder: 7 },
    { slug: 'g1', title: '달빛 초상화', category: 'scene', venue: 'gallery', featuredOrder: 8 },
    { slug: 'g2', title: 'Stone', category: 'scene', venue: 'gallery', featuredOrder: 9 },
    { slug: 'g3', title: 'Still Life', category: 'scene', venue: 'gallery', featuredOrder: 10 },
  ];
  const lines = speechLines(sample, new Set(sample.map((work) => work.slug)), new Set());
  const sentence = ({ before, name, after }) => `${before}${name}${after}`;
  const recs = Object.fromEntries(
    lines.filter((line) => line.work).map((line) => [line.work.slug, sentence(line)]),
  );
  expect(recs).toEqual({
    h0: '88번가 피아노홀에서 〈Nocturne〉 한 곡 들어 보세요. 하루 피로가 싹 풀려요.',
    h1: '88번가 피아노홀, 〈Prelude〉 한 곡이면 마음이 차분해져요.',
    b0: '12번가 재즈바, 〈밤의 스윙〉이 나올 때쯤 들어가면 딱이에요.',
    b1: '12번가 재즈바에서 〈푸른 안개〉를 틀어 놓으면 발길이 안 떨어져요.',
    c0: '24번가 극장에서 지금 〈기생충〉을 상영 중이래요. 팝콘은 각자.',
    c1: '지금 24번가 극장에 〈Inception〉 걸렸대요. 막 내리기 전에 보고 가세요.',
    g0: '1번가 갤러리에 〈Blue Hour〉 걸렸던데, 한참 서 있게 되더라고요.',
    g1: '1번가 갤러리에서 〈달빛 초상화〉를 보고 나면 여운이 꽤 오래 남아요.',
    g2: '1번가 갤러리에 〈Stone〉 걸렸던데, 한참 서 있게 되더라고요.',
    g3: '1번가 갤러리, 〈Still Life〉 앞에 서면 여운이 꽤 오래 남아요.',
  });
});

test('작품 배정과 최신 입간판 가중치, 보행자 추천 비중을 반영하고 한 말을 다시 고르지 않는다', { tag: '@unit' }, () => {
  const older = works.find((work) => work.slug === 'kenny-g');
  const recent = works.find((work) => work.slug === 'la-rue-des-souvenirs');
  const lines = speechLines(works, new Set([older.slug, recent.slug]), new Set([recent.slug]));
  const recommendations = lines.filter((line) => line.kind === 'recommendation');
  const guides = lines.filter((line) => line.kind === 'guide');
  expect(recommendations.map((line) => [line.work?.slug, line.venue.id])).toEqual([[older.slug, 'bar'], [recent.slug, 'hall'], [undefined, 'cafe']]);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.15).work).toBe(older);
  expect(pickSpeech(lines, 'recommendation', new Set(), () => 0.18).work).toBe(recent);
  expect(pickSpeech(lines, 'recommendation', new Set(recommendations.slice(1)), () => 0.99).work).toBe(older);
  expect(pickSpeech(lines, 'recommendation', new Set(recommendations))).toBeUndefined();
  expect(pickSpeech(lines, 'walker', new Set(), () => 0.25).kind).toBe('guide');
  expect(pickSpeech(lines, 'walker', new Set(), () => 0.35).kind).toBe('recommendation');
  expect(pickSpeech(lines, 'walker', new Set(guides), () => 0.05).kind).toBe('recommendation');
  expect(pickSpeech(lines, 'walker', new Set(recommendations), () => 0.95).kind).toBe('guide');
});

test('말풍선은 글자 수에 따라 6초에서 10초까지 뜨고, 띄어쓰기는 세지 않는다', { tag: '@unit' }, () => {
  const lines = speechLines(works, new Set(works.map((work) => work.slug)), new Set());
  const sentence = ({ before, name = '', after = '' }) => `${before}${name}${after}`;
  const guide = lines.find((line) => line.kind === 'guide' && line.venue.id === 'bar');
  const recommendation = lines.find((line) => line.work?.slug === 'small-hours');
  expect(speechSeconds(sentence(CARD_LINE))).toBe(6);
  expect(speechSeconds(sentence(guide))).toBeGreaterThan(6);
  expect(speechSeconds(sentence(recommendation))).toBeGreaterThan(speechSeconds(sentence(guide)) + 1);
  expect(speechSeconds('가'.repeat(200))).toBe(10);
  expect(speechSeconds('가 나 다 라')).toBe(speechSeconds('가나다라'));
});

/** 화면 없이 말풍선의 시간 흐름만 본다: 판 잃은 사람(-1)의 한 마디로 */
function speechClock({ reduced = false } = {}) {
  globalThis.innerWidth = 1440;
  globalThis.innerHeight = 900;
  const text = { textContent: '', replaceChildren(s) { this.textContent = s; } };
  const bubble = {
    firstElementChild: text, dataset: {}, hidden: true, offsetWidth: 200, offsetHeight: 40, reading: false,
    style: { transform: '', setProperty() {} },
    matches() { return this.reading; },
  };
  const live = { textContent: '' };
  const speech = new StreetSpeech(bubble, live, [], 'cards', () => '', () => reduced);
  const state = { distance: 2, seen: true, x: 700 };
  const visitors = () => state.distance > SPEECH_KEEP_DISTANCE ? [] : [{
    id: -1, kind: 'cards', distance: state.distance, point: () => ({ x: state.x, y: 400, seen: state.seen }),
  }];
  let now = 0;
  const run = (until) => {
    for (; now < until - 1e-9; now = Math.round((now + 0.05) * 100) / 100) speech.update(now, visitors);
    speech.update(now, visitors);
  };
  return { speech, bubble, live, state, run };
}

test('말을 시작한 뒤에는 멀어지거나 가려져도 최소 3초는 남고, 끝나면 0.5초 흐려진 뒤 사라진다', { tag: '@unit' }, () => {
  const { speech, bubble, live, state, run } = speechClock();
  run(0);
  expect(bubble.hidden).toBe(false);
  expect(live.textContent).toBe(CARD_LINE.before);
  expect(speech.speaker).toBe(-1);
  // 바로 대화 거리 밖으로
  state.distance = SPEECH_KEEP_DISTANCE + 1;
  run(2.9);
  expect(bubble.hidden).toBe(false);
  expect(bubble.dataset.leaving).toBeUndefined();
  run(3.05);
  expect(bubble.dataset.leaving).toBe('');
  expect(bubble.hidden).toBe(false);
  expect(speech.speaker).toBeNull();
  run(3.6);
  expect(bubble.hidden).toBe(true);
  expect(live.textContent).toBe('');
});

test('말하는 동안은 4.6m보다 먼 7m까지, 잠깐 가려져도 끝까지 이어 간다', { tag: '@unit' }, () => {
  const { bubble, state, run } = speechClock();
  run(0);
  state.distance = (SPEECH_DISTANCE + SPEECH_KEEP_DISTANCE) / 2;
  run(4);
  // 누가 앞을 지나간다(1초보다 짧게)
  state.seen = false;
  run(4.7);
  state.seen = true;
  // 고개를 돌려 화면 가장자리에 붙어도 1초 안이면 그대로
  run(5);
  state.seen = false;
  state.x = 1440;
  run(5.8);
  expect(bubble.hidden).toBe(false);
  expect(bubble.dataset.leaving).toBeUndefined();
  expect(bubble.dataset.above).toBe('true');
  state.seen = true;
  state.x = 700;
  run(6.05);
  expect(bubble.dataset.leaving).toBe('');
  run(6.6);
  expect(bubble.hidden).toBe(true);
});

test('사라지는 말풍선에 손을 올리면 다시 붙잡고, 움직임 줄이기에서는 흐려지지 않고 바로 사라진다', { tag: '@unit' }, () => {
  const held = speechClock();
  held.run(6.1);
  expect(held.bubble.dataset.leaving).toBe('');
  held.bubble.reading = true;
  held.run(8);
  expect(held.bubble.hidden).toBe(false);
  expect(held.bubble.dataset.leaving).toBeUndefined();
  held.bubble.reading = false;
  held.run(8.05);
  expect(held.bubble.dataset.leaving).toBe('');
  held.run(8.6);
  expect(held.bubble.hidden).toBe(true);

  const still = speechClock({ reduced: true });
  still.run(5.95);
  expect(still.bubble.hidden).toBe(false);
  still.run(6.05);
  expect(still.bubble.hidden).toBe(true);
  expect(still.bubble.dataset.leaving).toBeUndefined();
});

test('가려진 사람이나 4.6m 밖의 사람은 말을 걸지 않는다', { tag: '@unit' }, () => {
  const { bubble, state, run } = speechClock();
  state.seen = false;
  run(1);
  expect(bubble.hidden).toBe(true);
  state.seen = true;
  state.distance = SPEECH_DISTANCE + 0.2;
  run(2);
  expect(bubble.hidden).toBe(true);
  state.distance = SPEECH_DISTANCE - 0.2;
  run(2.05);
  expect(bubble.hidden).toBe(false);
});

test('카메라와 사람의 머리 사이의 불투명한 기하만 시야를 가린다', { tag: '@unit' }, () => {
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
  await expect(live(page)).toHaveText('오늘 밤 분위기 잡으려면 12번가 재즈바가 제격이에요.');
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
  await expect(live(page)).toHaveText('88번가 피아노홀에서 〈세 사람의 크리스마스〉를 들어 보세요. 하루 피로가 싹 풀려요.');
  await bubble(page).getByRole('link', { name: '〈세 사람의 크리스마스〉' }).click();
  await expect(page).toHaveURL(/\/works\/christmas-for-three\?q=low&speech=recommendation$/);
  await expect(street(page)).toHaveAttribute('data-mode', 'travel');
  await expect(bubble(page)).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front', { timeout: 35_000 });
  await expect(page.locator('.poster[data-work="christmas-for-three"]')).toHaveAttribute('aria-pressed', 'true');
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

test('말을 건 4.6m를 벗어나도 같은 사람을 보고 있으면 말풍선이 이어진다', async ({ page }) => {
  await open(page, '/?q=low&speech=guide');
  await expect(bubble(page)).toBeVisible();
  const yaw = await coord(page, 'yaw');
  // 앉은 사람(-7.47, -2.32)에게서 5m 넘게 물러난다(뒤로는 6m 남짓에서 막힌다). 7m를 넘으면 끝나는 것은 위의 시계 테스트가 본다
  await tapUntil(page, 'ArrowDown', () => expect.poll(() => coord(page, 'x'), { timeout: 15_000 }).toBeLessThan(-12.6));
  expect(await coord(page, 'yaw')).toBe(yaw);
  await expect(bubble(page)).toBeVisible();
  await expect(live(page)).toHaveText('오늘 밤 분위기 잡으려면 12번가 재즈바가 제격이에요.');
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
