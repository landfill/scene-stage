// 이어 보기와 장면 시각 링크(#123): 감상실에서 나갔다 와도 그 자리부터, /works/{slug}/play?t=95는 그 시각부터 튼다.
// 이어 볼 자리는 이 브라우저(ss-resume)에만 작품마다 적고, 시작 15초 안·끝 10초 안은 적지 않는다.
// ?t=가 0보다 작거나 숫자가 아니거나 작품 길이를 넘으면 처음부터 튼다. 저장소를 쓸 수 없어도 감상은 그대로 된다.
import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { RESUME_HEAD, RESUME_TAIL, clearResume, parseSceneTime, resumable, resumeAt, saveResume, sceneStart } from '../src/player/resume.ts';

const street = (page) => page.locator('#street');
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const list = works.works ?? works;

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function open(page, path) {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}

/** 재생이 시작되는 순간의 시각(초)을 페이지 안에서 잡는다: 무거운 장면에서는 Playwright가 늦게 알아채 몇 초가 흘러 있다 */
async function watchStart(page) {
  await page.evaluate(() => {
    const v = document.querySelector('#venue');
    window.__start = null;
    const mo = new MutationObserver(() => {
      if (v.dataset.phase !== 'playing' || window.__start !== null) return;
      window.__start = { now: v.querySelector('.v-now')?.textContent ?? '', from: v.dataset.from ?? null };
      mo.disconnect();
    });
    mo.observe(v, { attributes: true, attributeFilter: ['data-phase'] });
  });
}
async function startedAt(page) {
  await expect(page.locator('#venue')).toHaveAttribute('data-phase', 'playing', { timeout: 240_000 });
  const s = await page.evaluate(() => window.__start);
  return { t: seconds(s.now), from: s.from };
}
/** 재생 중 시각이 앞으로 간다 */
async function expectAdvancing(page) {
  const now = page.locator('#venue .v-now');
  const a = seconds(await now.textContent());
  await expect.poll(async () => seconds(await now.textContent()), { timeout: 20_000 }).toBeGreaterThan(a);
}
async function enter(page) {
  await watchStart(page);
  await page.locator('#enter').click();
  return startedAt(page);
}
async function exitVenue(page) {
  const venue = page.locator('#venue');
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ss-resume') || '{}'));

test.describe.configure({ timeout: 300_000 });

test('이어 보기 규칙: 시작 15초·끝 10초 안은 적지 않고, ?t= 값은 초·1m35s를 읽고 그 밖은 처음부터', { tag: '@unit' }, async ({ isMobile }) => {
  test.skip(isMobile, '브라우저 없이 규칙만: 한 번');
  // 장면 시각 읽기
  expect(parseSceneTime('95')).toBe(95);
  expect(parseSceneTime('95.5')).toBe(95.5);
  expect(parseSceneTime('95s')).toBe(95);
  expect(parseSceneTime('1m35s')).toBe(95);
  expect(parseSceneTime('1h2m3s')).toBe(3723);
  for (const bad of ['-5', 'abc', '', ' ', '1e3', '3:12', null, undefined]) expect(parseSceneTime(bad)).toBeNaN();
  // 작품 길이에 맞추기: 0 이상, 길이보다 앞
  expect(sceneStart(95, 120)).toBe(95);
  expect(sceneStart(0, 120)).toBe(0);
  for (const bad of [-1, NaN, 120, 121]) expect(sceneStart(bad, 120)).toBe(0);
  // 이어 볼 만한 자리
  expect(RESUME_HEAD).toBe(15);
  expect(RESUME_TAIL).toBe(10);
  expect(resumable(14.9, 120)).toBe(false);
  expect(resumable(15, 120)).toBe(true);
  expect(resumable(110, 120)).toBe(true);
  expect(resumable(110.1, 120)).toBe(false);

  // 저장소: 메모리 저장소로 바꿔 끼워 적기·지우기를 본다
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    saveResume('a', 10, 120);
    expect(store.has('ss-resume')).toBe(false);
    saveResume('a', 60.04, 120);
    saveResume('b', 30, 300);
    expect(JSON.parse(store.get('ss-resume'))).toEqual({ a: 60, b: 30 });
    expect(resumeAt('a')).toBe(60);
    expect(resumeAt('a', 120)).toBe(60);
    expect(resumeAt('a', 65)).toBeNull(); // 작품이 짧아졌으면 끝 10초 안이 된다
    expect(resumeAt('none')).toBeNull();
    // 처음 15초 안으로 돌아가거나 끝 10초 안에서 나가면 적어 둔 자리를 지운다
    saveResume('a', 5, 120);
    expect(resumeAt('a')).toBeNull();
    saveResume('b', 295, 300);
    expect(resumeAt('b')).toBeNull();
    expect(store.has('ss-resume')).toBe(false);
    saveResume('c', 40, 100);
    clearResume('c');
    expect(resumeAt('c')).toBeNull();
    // 망가진 기록은 빈 것으로
    store.set('ss-resume', '{oops');
    expect(resumeAt('a')).toBeNull();
    store.set('ss-resume', JSON.stringify({ a: 'x', b: [1], c: 50 }));
    expect(resumeAt('a')).toBeNull();
    expect(resumeAt('b')).toBeNull();
    expect(resumeAt('c')).toBe(50);
    // 저장소를 쓸 수 없으면 아무것도 적지 않고 예외도 내지 않는다
    globalThis.localStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('SecurityError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    expect(() => saveResume('a', 60, 120)).not.toThrow();
    expect(() => clearResume('a')).not.toThrow();
    expect(resumeAt('a')).toBeNull();
  } finally {
    delete globalThis.localStorage;
  }
});

test('장면 링크(?t=)로 들어와 그 시각부터 보고, 나가면 이어 볼 자리를 적어 다시 들어오면 이어서, 처음부터·링크 복사', async ({ page, context, isMobile, baseURL }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
  await open(page, '/works/parting-stone/play?t=40&q=low&npc=0');

  // 주소에서 ?t=는 지우고(보기 옵션은 남긴다) 입장 버튼에 그 시각을 보인다
  await expect(page).toHaveURL(/\/works\/parting-stone\?q=low&npc=0$/);
  const door = page.locator('#enter');
  await expect(page.locator('#bill h3 + p')).toHaveText('시 · 손택수');
  await expect(door.locator('.go-title small')).toHaveText('시 · 손택수');
  await expect(door.locator('.go-title small')).toBeVisible();
  await expect(door.locator('.go-from')).toHaveText('0:40 장면부터');
  await expect(door.locator('.sr')).toHaveText('1번가 갤러리에 들어가 이별하는 돌 0:40 장면부터 보기');

  const first = await enter(page);
  expect(first).toEqual({ t: 40, from: 'link' });
  await expectAdvancing(page);
  const venue = page.locator('#venue');
  await expect(page).toHaveURL(/\/works\/parting-stone\/play\?q=low&npc=0$/);
  await expect(venue.locator('.v-live')).toHaveText('이별하는 돌, 0:40 장면부터 시작');
  // 이어서 트는 동안 재생 버튼 옆에 처음부터
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  const restart = venue.locator('.v-restart');
  await expect(restart).toBeVisible();
  await expect(restart).toHaveText('처음부터');
  if (isMobile) {
    // 휴대폰: 처음부터는 재생과 같은 첫 줄, 링크 복사는 나가기와 같은 둘째 줄
    const [p, r, l, x] = await Promise.all(['.v-play', '.v-restart', '.v-link', '.v-bar .v-exit'].map((s) => venue.locator(s).boundingBox()));
    await expect.poll(async () => Math.abs((await venue.locator('.v-restart').boundingBox()).y - (await venue.locator('.v-play').boundingBox()).y)).toBeLessThan(2);
    expect(r.x).toBeGreaterThan(p.x + p.width);
    expect(l.y).toBeGreaterThan(p.y + p.height - 1);
    expect(Math.abs(l.y - x.y)).toBeLessThan(2);
  }

  // 지금 장면의 링크를 복사한다
  await venue.locator('.v-link').click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const m = copied.match(/^(https?:\/\/[^/]+)\/works\/parting-stone\/play\?t=(\d+)$/);
  expect(m, copied).not.toBeNull();
  expect(m[1]).toBe(new URL(baseURL).origin);
  expect(Number(m[2])).toBeGreaterThanOrEqual(40);
  await expect(venue.locator('.v-status')).toHaveText(`${clock(Number(m[2]))} 장면 링크를 복사했습니다`);

  // 나가면 그 자리를 적고, 입장 버튼이 이어 보기를 알린다
  await exitVenue(page);
  const at1 = (await saved(page))['parting-stone'];
  expect(at1).toBeGreaterThanOrEqual(41);
  await expect(door.locator('.go-from')).toHaveText(`${clock(at1)}부터 이어서`);

  // 다시 들어오면 링크가 아니라 적어 둔 자리부터
  const second = await enter(page);
  expect(second.from).toBe('resume');
  expect(second.t).toBe(Math.floor(at1));
  await expectAdvancing(page);
  await expect(venue.locator('.v-live')).toHaveText(`이별하는 돌, ${clock(at1)}부터 이어서 시작`);

  // 처음부터: 0으로 돌아가고 적어 둔 자리를 지운다. 버튼은 사라지고 초점은 재생 버튼으로
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await restart.click();
  await expect(restart).toBeHidden();
  await expect(venue).not.toHaveAttribute('data-from', /./);
  await expect(venue.locator('.v-play')).toBeFocused();
  expect(seconds(await venue.locator('.v-now').textContent())).toBeLessThan(3);
  expect(await saved(page)).toEqual({});
  // 첫 장면(0초)에서 복사해도 t=0을 붙인다(받은 사람의 이어 보기 자리보다 링크가 앞서게)
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  await venue.locator('.v-seek').evaluate((s) => {
    s.value = '0';
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await venue.locator('.v-link').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/works\/parting-stone\/play\?t=0$/);
  await expect(venue.locator('.v-status')).toHaveText('0:00 장면 링크를 복사했습니다');
  await exitVenue(page);
  // 15초 전에 나왔으니 적지 않는다
  expect(await saved(page)).toEqual({});
  await expect(door.locator('.go-from')).toBeHidden();
  expect(errors).toEqual([]);
});

test('끝까지 보면 이어 볼 자리를 지우고, ?t=가 0·음수·숫자 아님·작품 길이 넘음이면 적어 둔 자리가 있어도 처음부터', async ({ page, isMobile }) => {
  test.skip(isMobile, '잘못된 ?t=와 끝까지 보기: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('ss-resume', JSON.stringify({ 'parting-stone': 50 }));
    }
  });
  const venue = page.locator('#venue');
  for (const t of ['0', '-5', 'abc', '9999', '85', '']) {
    await open(page, `/works/parting-stone/play?t=${encodeURIComponent(t)}&q=low&npc=0`);
    await expect(page.locator('#enter .go-from')).toBeHidden();
    const s = await enter(page);
    expect(s, `t=${t}`).toEqual({ t: 0, from: null });
    await expect(venue.locator('.v-restart')).toBeHidden();
    await expectAdvancing(page);
    // 15초 전에 나오면 적어 둔 자리는 지운다(처음부터 본 것이 가장 최근 감상)
    await exitVenue(page);
    expect(await saved(page)).toEqual({});
    await page.evaluate(() => localStorage.setItem('ss-resume', JSON.stringify({ 'parting-stone': 50 })));
  }

  // 링크 없이 들어오면 적어 둔 자리부터, 끝까지 보면 지운다
  await open(page, '/works/parting-stone?q=low&npc=0');
  await expect(page.locator('#enter .go-from')).toHaveText('0:50부터 이어서');
  expect(await enter(page)).toEqual({ t: 50, from: 'resume' });
  await venue.locator('.v-seek').evaluate((s) => {
    s.value = String(Number(s.max) - 1);
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
  expect(await saved(page)).toEqual({});
  await expect(venue.locator('.v-restart')).toBeHidden();
  await exitVenue(page);
  expect(await saved(page)).toEqual({});
  await expect(page.locator('#enter .go-from')).toBeHidden();
  expect(errors).toEqual([]);
});

test('저장소를 쓸 수 없어도 감상은 그대로: 링크 시각부터 보고, 다시 들어오면 처음부터', async ({ page, isMobile }) => {
  test.skip(isMobile, '저장소 막힘: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    for (const k of ['getItem', 'setItem', 'removeItem'])
      Storage.prototype[k] = function () {
        throw new DOMException('막힘', 'SecurityError');
      };
  });
  await open(page, '/works/parting-stone/play?t=30&q=low&npc=0');
  await expect(page.locator('#enter .go-from')).toHaveText('0:30 장면부터');
  expect(await enter(page)).toEqual({ t: 30, from: 'link' });
  await expectAdvancing(page);
  await exitVenue(page);
  await expect(page.locator('#enter .go-from')).toBeHidden();
  expect(await enter(page)).toEqual({ t: 0, from: null });
  await expectAdvancing(page);
  expect(errors).toEqual([]);
});

test('극장: 이어 보기로 들어가면 카운트다운 없이 그 자리부터 상영한다', async ({ page, isMobile }) => {
  test.skip(isMobile, '극장 카운트다운: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.setItem('ss-resume', JSON.stringify({ 'love-affair': 40 })));
  await open(page, '/works/love-affair?q=low&npc=0');
  await expect(page.locator('#enter .go-from')).toHaveText('0:40부터 이어서');
  // 들어서는 동안 카운트다운이 한 번이라도 보이는지 기록한다
  await page.evaluate(() => {
    window.__leader = false;
    const tick = () => {
      const l = document.querySelector('#venue .v-leader');
      if (l && getComputedStyle(l).display !== 'none' && getComputedStyle(l).visibility === 'visible') window.__leader = true;
      if (document.querySelector('#venue')?.dataset.phase !== 'playing') requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  expect(await enter(page)).toEqual({ t: 40, from: 'resume' });
  expect(await page.evaluate(() => window.__leader)).toBe(false);
  await expectAdvancing(page);
  expect(errors).toEqual([]);
});

// 모든 작품: 링크의 시각(작품 길이의 40%)부터 재생되고, 나가면 그 자리를 적는다.
// 이어 보기는 같은 길(준비된 뒤 재생 전에 seek)로 트므로 작품마다 재생 전 seek이 맞는지를 여기서 본다
for (const w of list) {
  test(`모든 작품 ?t=: ${w.title}(${w.slug})`, async ({ page, isMobile }) => {
    test.skip(isMobile, '작품마다 한 번: 데스크톱');
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const T = Math.round(w.runtime * 0.4);
    await open(page, `/works/${w.slug}/play?t=${T}&q=low&npc=0`);
    await expect(page.locator('#enter .go-from')).toHaveText(`${clock(T)} 장면부터`);
    const s = await enter(page);
    expect(s.from).toBe('link');
    expect(Math.abs(s.t - T)).toBeLessThanOrEqual(1);
    await expectAdvancing(page);
    await exitVenue(page);
    const at = (await saved(page))[w.slug];
    expect(at).toBeGreaterThan(T);
    await expect(page.locator('#enter .go-from')).toHaveText(`${clock(at)}부터 이어서`);
    expect(errors).toEqual([]);
  });
}
