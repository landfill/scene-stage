import { expect, test } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { CABINET, CABINETS, CABINET_PATH, CABINET_PLAY_PATH, CABINET_POSE, CABINET_POSES, VENUES, walkable } from '../src/street/layout.ts';
import { speechLines } from '../src/street/speech.ts';

const options = '?q=low&npc=0';
const street = (page) => page.locator('#street');
const cabinet = (page) => page.locator('#cabinet');
const arcade = (page) => page.getByRole('dialog', { name: 'StepChase' });
const altitude = (page) => arcade(page).locator('.hud-pill .num').first().textContent();
const pose = (page) => street(page).evaluate(({ dataset }) => [dataset.x, dataset.z, dataset.yaw]);

test.describe.configure({ timeout: 90_000 });

async function open(page, path) {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await expect(page.locator('#loading')).toHaveCount(0);
}

async function traceResources(page) {
  await page.addInitScript(() => {
    const isGame = () => /\/assets\/stepchase-[\w-]+\.js/.test(new Error().stack);
    const frames = new Set();
    const observers = new Set();
    const listeners = [];
    const contexts = [];
    let streetDraws = 0;
    let lastGameGL;
    let work;
    let sfx;
    const streetGains = [];
    const connections = new Map();
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args) {
        const ctx = Reflect.construct(target, args);
        contexts.push(ctx);
        return ctx;
      },
    });
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (this instanceof GainNode && target instanceof AnalyserNode && !work) work = this;
      if (this instanceof GainNode && target instanceof AudioDestinationNode) sfx = this;
      if (target === sfx && streetGains.length < 2) streetGains.push(this);
      if (isGame() && target instanceof AudioNode) connections.set(this, target);
      return connect.call(this, target, ...args);
    };
    const disconnect = AudioNode.prototype.disconnect;
    AudioNode.prototype.disconnect = function (...args) {
      connections.delete(this);
      return disconnect.apply(this, args);
    };
    const raf = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    window.requestAnimationFrame = (callback) => {
      if (!isGame()) return raf(callback);
      const id = raf((now) => {
        frames.delete(id);
        callback(now);
      });
      frames.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      frames.delete(id);
      cancel(id);
    };
    const Observer = window.ResizeObserver;
    window.ResizeObserver = class extends Observer {
      constructor(callback) {
        super(callback);
        if (isGame()) observers.add(this);
      }
      disconnect() {
        observers.delete(this);
        super.disconnect();
      }
    };
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, handler, opts) {
      if (isGame() || (this.closest?.('#arcade') && opts?.signal)) listeners.push({ target: this, type, handler, signal: opts?.signal });
      return add.call(this, type, handler, opts);
    };
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.removeEventListener = function (type, handler, opts) {
      const index = listeners.findIndex((entry) => entry.target === this && entry.type === type && entry.handler === handler);
      if (index >= 0) listeners.splice(index, 1);
      return remove.call(this, type, handler, opts);
    };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = getContext.call(this, type, ...args);
      if (this.id === 'sc-canvas' && type === 'webgl2') lastGameGL = ctx;
      return ctx;
    };
    for (const name of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) {
      const draw = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        if (this.canvas.id === 'view') streetDraws++;
        return draw.apply(this, args);
      };
    }
    window.stepChaseTrace = () => ({
      streetDraws,
      audioContexts: contexts.length,
      sharedRunning: contexts[0]?.state === 'running',
      streetTarget: Math.max(...streetGains.map((node) => node.gain.value)),
      routedToWork: [...connections.values()].includes(work),
      voices: connections.size,
      frames: frames.size,
      observers: observers.size,
      listeners: listeners.filter(({ signal }) => !signal?.aborted).length,
      glReleased: lastGameGL?.isContextLost() ?? false,
    });
  });
}

test('오락기 클릭·터치로 시작하고 거리의 프레임과 공유 소리를 되살린다', async ({ page, isMobile, baseURL }) => {
  const errors = [];
  const external = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith(`${baseURL}/`)) external.push(request.url());
  });
  await traceResources(page);
  const trace = () => page.evaluate(() => window.stepChaseTrace());
  await open(page, CABINET_PATH + options);
  const before = await pose(page);
  const activate = (locator) => isMobile ? locator.tap() : locator.click();
  await activate(cabinet(page));
  await expect(page).toHaveURL(new RegExp(CABINET_PLAY_PATH + '\\?q=low&npc=0$'));
  await expect(arcade(page).locator('[data-action="start-match"]')).toBeVisible();
  await expect(arcade(page).locator('[data-mode]')).toHaveCount(3);
  await expect(arcade(page).locator('[data-mode="versus_2p"]')).toHaveCount(0);
  await expect(street(page)).toHaveAttribute('data-render', 'off');
  await expect(street(page)).toHaveAttribute('inert', '');
  await expect.poll(async () => (await trace()).sharedRunning).toBe(true);
  const stopped = await trace();
  expect(stopped).toMatchObject({ audioContexts: 1, sharedRunning: true, routedToWork: true, frames: 1, observers: 1 });
  await expect.poll(async () => (await trace()).streetTarget).toBe(0);
  const canvas = arcade(page).locator('#sc-canvas');
  const previousWidth = Number(await canvas.getAttribute('width'));
  await arcade(page).locator('.arcade-screen').evaluate((screen) => { screen.style.width = '84%'; });
  await expect.poll(async () => Number(await canvas.getAttribute('width'))).toBeLessThan(previousWidth);
  await arcade(page).locator('.arcade-screen').evaluate((screen) => { screen.style.width = ''; });
  await expect(canvas).toHaveAttribute('width', String(previousWidth));

  await activate(arcade(page).locator('[data-action="start-match"]'));
  const beforeStep = await altitude(page);
  if (isMobile) {
    // HUD는 진행 시간을 갱신할 때 버튼을 다시 그린다. 실제 터치처럼 화면 좌표를 누른다.
    const step = await page.waitForFunction(() =>
      document.querySelector('[data-step-btn].hint-glow')?.getBoundingClientRect().toJSON(),
    ).then((rect) => rect.jsonValue());
    await page.touchscreen.tap(step.x + step.width / 2, step.y + step.height / 2);
  } else await page.keyboard.press('ArrowUp');
  await expect.poll(() => altitude(page)).not.toBe(beforeStep);
  const progressed = await altitude(page);
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', key: 'ArrowUp', bubbles: true })));
  await expect(arcade(page).locator('.hud-pill .num').first()).toHaveText(progressed);
  expect(await pose(page)).toEqual(before);
  expect((await trace()).streetDraws).toBe(stopped.streetDraws);

  if (isMobile) await arcade(page).getByRole('button', { name: '거리로 나가기' }).tap();
  else await page.keyboard.press('Escape');
  await expect(arcade(page)).toHaveCount(0);
  await expect(street(page)).toHaveAttribute('data-render', 'on');
  await expect(cabinet(page)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(CABINET_PATH + '\\?q=low&npc=0$'));
  await expect.poll(async () => (await trace()).streetDraws).toBeGreaterThan(stopped.streetDraws);
  await expect.poll(async () => (await trace()).streetTarget).toBeGreaterThan(0.01);
  await expect.poll(trace).toMatchObject({
    audioContexts: 1, sharedRunning: true, routedToWork: false, frames: 0, observers: 0, listeners: 0, voices: 0, glReleased: true,
  });

  // 다시 들어가면 키보드 초점과 캠페인 선택이 동작하고 Back도 같은 정리 경로를 탄다.
  await page.keyboard.press('Enter');
  await activate(arcade(page).locator('[data-mode="campaign_p1"]'));
  await expect(arcade(page).locator('[data-mode="campaign_p1"]')).toHaveClass(/active/);
  await activate(arcade(page).locator('[data-action="start-match"]'));
  await expect(arcade(page).locator('.tutorial-hud-title')).toBeVisible();
  await page.goBack();
  await expect(arcade(page)).toHaveCount(0);
  await expect.poll(trace).toMatchObject({ audioContexts: 1, frames: 0, observers: 0, listeners: 0, voices: 0, glReleased: true });
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('들머리에서 안내판 뒤의 오락기가 작품 줄의 클릭과 키보드 초점을 가로채지 않는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/' + options);
  await expect(page.locator('.cabinet[data-at="gallery"]')).toBeHidden();
  const line = page.locator('#sign .line[data-go=bar]').first();
  await expect(line).toBeVisible();
  expect(await line.evaluate(el => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width * 0.43, r.top + r.height / 2)?.closest('button') === el;
  })).toBe(true);
});

test('공유 주소와 기준 화면은 거리에서 열리고 안내판·작품·말풍선에 오락기를 싣지 않는다', async ({ page }) => {
  expect(walkable(CABINET.x, CABINET.z)).toBe(false);
  expect(walkable(CABINET_POSE.x, CABINET_POSE.z)).toBe(true);
  expect(VENUES).toHaveLength(5);
  expect(works.some((work) => /stepchase/i.test(work.id + work.slug))).toBe(false);
  expect(speechLines(works, new Set(works.map(({ slug }) => slug)), new Set()).some(({ name }) => /stepchase|오락기/i.test(name))).toBe(false);

  await open(page, '/?q=low&speech=guide');
  await expect(page.locator('#sign')).not.toContainText(/stepchase|오락기/i);
  await expect(page.locator('#street-speech')).toBeVisible();
  await expect(page.locator('#street-speech')).not.toContainText(/stepchase|오락기/i);
  await open(page, CABINET_PLAY_PATH + options);
  await expect(arcade(page)).toHaveCount(0);
  await expect(cabinet(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(CABINET_PATH + '\\?q=low&npc=0$'));
  await open(page, CABINET_PATH + '?shot=cabinet-plaza&q=low&npc=0');
  await expect(street(page)).toHaveAttribute('data-shot', 'ready');
  await expect(cabinet(page)).toBeHidden();
  await expect(page.locator('#street-speech')).toBeHidden();
});

test('다섯 오락기 앞자리는 충돌을 피하고 각 건물 ID로 복귀할 수 있다', { tag: '@unit' }, () => {
  expect(CABINETS.map(({ venue }) => venue).sort()).toEqual(['bar', 'cafe', 'cinema', 'gallery', 'hall']);
  const approach = {
    bar: { x: 0, z: -4 },
    hall: { x: 0, z: -4 },
    cafe: { x: 0, z: -4 },
    gallery: { x: 0.3, z: 22 },
    cinema: { x: 0.3, z: 22 },
  };
  for (const c of CABINETS) {
    expect(walkable(c.x, c.z), `${c.venue} 기계는 막혀 있어야 한다`).toBe(false);
    expect(walkable(CABINET_POSES[c.venue].x, CABINET_POSES[c.venue].z), `${c.venue} 앞 플레이어 자리는 걸을 수 있어야 한다`).toBe(true);
    const p = approach[c.venue];
    const dx = p.x - c.x, dz = p.z - c.z;
    const dot = (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / Math.hypot(dx, dz);
    expect(dot, `${c.venue} 화면은 동선 위 점 (${p.x}, ${p.z})을 향해야 한다`).toBeGreaterThanOrEqual(0.5);
  }
});

test('다른 건물 앞 오락기도 키보드로 게임을 열고 나가면 같은 자리와 초점으로 돌아온다', async ({ page }) => {
  for (const id of ['hall', 'cinema', 'cafe', 'gallery']) {
    await open(page, `${CABINET_PATH}?at=${id}&q=low&npc=0`);
    const button = page.locator(`.cabinet[data-at="${id}"]`);
    await expect(button).toBeVisible();
    for (const input of ['click', 'keyboard']) {
      if (input === 'click') await button.click();
      else {
        await button.focus();
        await page.keyboard.press('Enter');
      }
      await expect(arcade(page).locator('[data-action="start-match"]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(arcade(page)).toHaveCount(0);
      await expect(button).toBeFocused();
      const [x, z] = await pose(page);
      expect(Math.hypot(Number(x) - CABINET_POSES[id].x, Number(z) - CABINET_POSES[id].z)).toBeLessThan(0.1);
      await expect(page).toHaveURL(new RegExp(`${CABINET_PATH}\\?q=low&npc=0&at=${id}$`));
    }
  }
});

test('광장에서 발견한 오락기를 누르면 걸어가 게임을 연다', async ({ page, isMobile }) => {
  // 말풍선 검수 주소의 광장 시작 위치에서 시선을 오락기로 돌린다.
  await open(page, '/?q=low&speech=guide');
  await page.keyboard.down('ArrowLeft');
  try {
    await page.waitForFunction(() => Number(document.querySelector('#street').dataset.yaw) > 0.42, null, { timeout: 15_000 });
  } finally {
    await page.keyboard.up('ArrowLeft');
  }
  await expect(cabinet(page)).toBeVisible();
  if (isMobile) await cabinet(page).tap();
  else await cabinet(page).click();
  await expect(street(page)).toHaveAttribute('data-mode', 'travel');
  await expect(arcade(page).locator('[data-action="start-match"]')).toBeVisible({ timeout: 25_000 });
  await page.goBack();
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  const [x, z] = await pose(page);
  expect(Math.hypot(Number(x) - CABINET_POSE.x, Number(z) - CABINET_POSE.z)).toBeLessThan(0.1);
  await expect(page).toHaveURL(/\/\?q=low&speech=guide$/);
});

async function turnTo(page, targetYaw) {
  for (let i = 0; i < 6; i++) {
    const yaw = Number((await pose(page))[2]);
    const diff = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
    if (Math.abs(diff) < 0.04) break;
    const key = diff > 0 ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(
        ({ ty, sign }) => {
          const y = Number(document.querySelector('#street').dataset.yaw);
          const d = Math.atan2(Math.sin(ty - y), Math.cos(ty - y));
          return Math.abs(d) < 0.04 || Math.sign(d) !== sign;
        },
        { ty: targetYaw, sign: Math.sign(diff) },
        { timeout: 15_000 },
      );
    } finally {
      await page.keyboard.up(key);
    }
  }
}

async function walkTo(page, tx, tz) {
  for (let pass = 0; pass < 3; pass++) {
    const [sx, sz] = (await pose(page)).map(Number);
    const dx = tx - sx, dz = tz - sz;
    if (Math.hypot(dx, dz) < 0.45) break;
    await turnTo(page, Math.atan2(-dx, -dz));
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowUp');
    try {
      await page.waitForFunction(
        ({ tx, tz, sx, sz }) => {
          const el = document.querySelector('#street');
          const x = Number(el.dataset.x), z = Number(el.dataset.z);
          return Math.hypot(tx - x, tz - z) < 0.5 || (tx - x) * (tx - sx) + (tz - z) * (tz - sz) <= 0;
        },
        { tx, tz, sx, sz },
        { timeout: 20_000 },
      );
    } finally {
      await page.keyboard.up('ArrowUp');
      await page.keyboard.up('Shift');
    }
  }
}

test('동선에서 갤러리·극장·카드룸 오락기에 다가가면 버튼이 생기고 눌러서 게임을 연다', async ({ page, isMobile }) => {
  const activate = (locator) => (isMobile ? locator.tap() : locator.click());
  // 들머리에서 출발해 갤러리 → 극장 → 광장 카드룸 오락기 순으로 걸어가며 확인한다.
  await open(page, '/' + options);
  const stops = [
    { id: 'gallery', x: 0.3, z: 22.0 },
    { id: 'cinema', x: 0.3, z: 18.0 },
    { id: 'cafe', x: 1.5, z: -5.0 },
  ];
  for (const { id, x, z } of stops) {
    const spec = CABINETS.find((c) => c.venue === id);
    await walkTo(page, x, z);
    const [cx, cz] = (await pose(page)).map(Number);
    await turnTo(page, Math.atan2(-(spec.x - cx), -(spec.z - cz)));
    const button = page.locator(`.cabinet[data-at="${id}"]`);
    await expect(button, `${id} 오락기 버튼이 동선에서 보여야 한다`).toBeVisible();
    await activate(button);
    await expect(arcade(page).locator('[data-action="start-match"]')).toBeVisible({ timeout: 25_000 });
    await expect(page).toHaveURL(new RegExp(`${CABINET_PLAY_PATH}\\?q=low&npc=0&at=${id}$`));
    if (isMobile) await arcade(page).getByRole('button', { name: '거리로 나가기' }).tap();
    else await page.keyboard.press('Escape');
    await expect(arcade(page)).toHaveCount(0);
    const [rx, rz] = await pose(page);
    expect(Math.hypot(Number(rx) - CABINET_POSES[id].x, Number(rz) - CABINET_POSES[id].z)).toBeLessThan(0.15);
  }
});
