// 거리 첫 로딩 계측(?perf=1) 검사:
// 일반 방문에서는 표와 콘솔 출력이 없고, ?perf=1에서는 모든 단계·환경 값이 채워지며 기준 화면(?shot=)과 섞이지 않는다.
import { test, expect } from '@playwright/test';

const EXPECTED_STEPS = [
  'entry',
  'mask-mount',
  'bundle',
  'fonts',
  'world-init',
  'tex:pavers',
  'tex:ring',
  'tex:brick',
  'tex:concrete',
  'tex:corten',
  'tex:stone',
  'tex:wood',
  'tex:bark',
  'pmrem',
  'materials',
  'signs',
  'covers',
  'district',
  'shadow',
  'npc-glb',
  'npc-build',
  'postfx',
  'shaders',
  'uploads',
  'first-frame',
  'first-frame-gpu',
  'first-frame-raf',
  'loading-done',
  'before-fade',
  'total',
];

const EXPECTED_ENV = ['gpu', 'quality', 'dpr', 'viewport', 'parallel', 'programs-before', 'programs', 'ua'];

test.describe.configure({ timeout: 120_000 });

for (const mode of ['하나만 준비', '시작 중 멈춤', '계산 중 멈춤']) {
  test(`재질 Worker가 늦어도 거리가 열린다 · ${mode}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(mode => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 });
      const stats = window.bakers = { count: 0, stopped: 0, jobs: [] };
      const Native = window.Worker;
      window.Worker = class {
        constructor(url, options) {
          if (!String(url).includes('texture.worker')) return new Native(url, options);
          if (++stats.count === 1 && mode === '하나만 준비') {
            const w = new Native(url, options);
            w.postMessage = msg => {
              stats.jobs.push(msg.name);
              Native.prototype.postMessage.call(w, msg);
            };
            w.terminate = () => { stats.stopped++; Native.prototype.terminate.call(w); };
            return w;
          }
          if (mode === '계산 중 멈춤') queueMicrotask(() => this.onmessage({ data: 'ready' }));
        }
        postMessage(msg) { stats.jobs.push(msg.name); }
        terminate() { stats.stopped++; }
      };
    }, mode);
    await page.goto('/?npc=0');
    await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    const { count, stopped, jobs } = await page.evaluate(() => window.bakers);
    expect(count).toBe(3);
    expect(stopped).toBe(count);
    expect(jobs.length).toBe(mode === '하나만 준비' ? 8 : mode === '계산 중 멈춤' ? 3 : 0);
    expect(new Set(jobs).size).toBe(jobs.length);
  });
}

test('멈춘 거리의 안내판을 다시 배치하지 않고 회전·화면 크기 변경은 바로 반영한다', async ({ page }) => {
  const photos = [];
  page.on('request', req => { if (/\/street\/opening(-tall)?\.webp$/.test(req.url())) photos.push(req.url()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?npc=0');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  expect(photos).toEqual([]);
  const sign = page.locator('#sign .head').first();
  await expect(sign).toBeVisible();
  const x = async () => (await sign.boundingBox())?.x;
  const before = await x();
  expect(await page.locator('#sign-plane').evaluate(async nav => {
    let writes = 0;
    const observer = new MutationObserver(changes => { writes += changes.length; });
    observer.observe(nav, { subtree: true, attributes: true });
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
    observer.disconnect();
    return writes;
  })).toBe(0);
  await page.setViewportSize({ width: 850, height: 580 });
  await expect.poll(x).not.toBe(before);
  await expect(sign).toBeInViewport();
  const resized = await x();
  await page.keyboard.down('ArrowRight');
  await expect.poll(x).not.toBe(resized);
  await page.keyboard.up('ArrowRight');
  await expect(sign).toBeInViewport();
});

test('움직임을 줄이면 정지한 거리는 쉬고 시계·초점·조작·모션 변경에 다시 그린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const time = new Date(2026, 1, 1, 12);
  await page.clock.setFixedTime(time);
  await page.addInitScript(() => {
    window.streetClears = 0;
    const gl = WebGL2RenderingContext.prototype;
    const clear = gl.clear;
    gl.clear = function (mask) {
      if (this.canvas.id === 'view') window.streetClears++;
      return clear.call(this, mask);
    };
  });
  await page.goto('/?q=low');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  const clears = () => page.evaluate(() => window.streetClears);
  const idle = () => page.evaluate(async () => {
    const before = window.streetClears;
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
    return window.streetClears - before;
  });
  await expect.poll(clears).toBeGreaterThan(0);
  await expect.poll(idle).toBe(0);
  const before = await clears();
  await page.clock.setFixedTime(new Date(time.getTime() + 1000));
  await expect.poll(clears).toBeGreaterThan(before);
  const tick = await clears();
  await page.locator('#sign .head').first().focus();
  await expect.poll(clears).toBeGreaterThan(tick);
  await expect.poll(idle).toBe(0);
  const focused = await clears();
  await page.keyboard.down('ArrowRight');
  await expect.poll(clears).toBeGreaterThan(focused);
  await page.keyboard.up('ArrowRight');
  await expect.poll(idle).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(idle).toBeGreaterThan(0);
});

test('가까운 사람의 모델을 기다리지 않고 안내판을 열고 도착한 모델을 다시 그린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let release, requests = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/street/npcs.glb*', async route => {
    requests++;
    await gate;
    await route.continue();
  });
  await page.addInitScript(() => {
    // 계측 표가 쓰는 performance.mark/measure는 브라우저에 맡기고 거리 시계만 멈춘다.
    const now = Date.now();
    Date.now = () => now;
    const gl = WebGL2RenderingContext.prototype;
    const { shaderSource, clear } = gl;
    let skin = false;
    window.peopleDrawn = false;
    gl.shaderSource = function (shader, source) {
      if (this.canvas.id === 'view' && source.includes('#define USE_SKINNING')) skin = true;
      return shaderSource.call(this, shader, source);
    };
    gl.clear = function (mask) {
      if (skin && this.canvas.id === 'view') window.peopleDrawn = true;
      return clear.call(this, mask);
    };
  });
  await page.goto('/?q=low&perf=1', { waitUntil: 'domcontentloaded' });
  try {
    await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 20_000 });
    await expect(page.locator('#sign .head').first()).toBeVisible();
    await expect(page.locator('#street')).toHaveAttribute('data-busted-player', '');
    expect(requests).toBe(1);
    expect(await page.evaluate(() => window.peopleDrawn)).toBe(false);
  } finally { release(); }
  await expect.poll(() => page.evaluate(() => window.peopleDrawn), { timeout: 20_000 }).toBe(true);
  await expect(page.locator('#street-perf [data-step="npc-glb"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('일반 방문(?perf 없음)에서는 계측 표와 콘솔 출력이 없고 동기 GPU 대기를 건너뛴다', async ({ page }) => {
  const logs = [];
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    else logs.push({ type: m.type(), text: m.text() });
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });

  await expect(page.locator('#street-perf')).toHaveCount(0);
  expect(logs.filter((l) => l.text.includes('[street:perf]') || l.type === 'table')).toEqual([]);

  const measures = await page.evaluate(() => performance.getEntriesByType('measure').map((e) => e.name));
  expect(measures).toContain('street:entry');
  expect(measures).toContain('street:first-frame');
  expect(measures).toContain('street:total');
  expect(measures).not.toContain('street:first-frame-gpu');
  expect(errors).toEqual([]);
});

test('?perf=1에서는 계측 표·콘솔 출력·환경 값·모든 단계 값이 채워지고 건물 앞으로 걸어가도 주소에 남는다', async ({ page }) => {
  const logs = [];
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    else logs.push({ type: m.type(), text: m.text() });
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?perf=1');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });

  const panel = page.locator('#street-perf');
  await expect(panel).toBeVisible();
  expect(logs.some((l) => l.text.includes('[street:perf]'))).toBe(true);
  expect(logs.some((l) => l.type === 'table')).toBe(true);

  // 계측 표는 완성된 채로 붙는다. 행마다 다음 프레임을 기다리지 않고 한 번에 읽는다.
  const { env, rows } = await panel.evaluate(el => ({
    env: Object.fromEntries([...el.querySelectorAll('[data-env]')].map(n => [n.dataset.env, n.textContent.trim()])),
    rows: [...el.querySelectorAll('tr[data-step]')].map(row => ({
      key: row.dataset.step, nums: [...row.querySelectorAll('td.num')].map(cell => cell.textContent),
    })),
  }));
  for (const key of EXPECTED_ENV) expect(env[key], `환경 값 ${key}가 비어 있다`).toBeTruthy();
  const programs = Number(env.programs), before = Number(env['programs-before']);
  expect(before).toBeGreaterThan(0);
  expect(before).toBeLessThanOrEqual(programs);
  expect(Number.isFinite(programs) && programs > 0, `programs=${programs}`).toBe(true);

  for (const step of EXPECTED_STEPS) {
    const matches = rows.filter(row => row.key === step);
    expect(matches, `단계 ${step} 행은 하나여야 한다`).toHaveLength(1);
    const { nums } = matches[0];
    expect(nums).toHaveLength(2);
    for (const raw of nums) {
      expect(raw.trim()).not.toBe('');
      const v = Number(raw.trim());
      expect(Number.isFinite(v) && v >= 0, `단계 ${step} 값 이상: ${raw}`).toBe(true);
    }
  }

  // 접기 동작과 건물 앞으로 걸어가도 ?perf=1이 주소에 남는지 확인
  await panel.getByRole('button', { name: '접기' }).click();
  await expect(panel).toHaveAttribute('data-collapsed', '1');
  await page.getByRole('button', { name: '24번가 극장(영화)로 가기' }).click();
  await expect(page).toHaveURL(/\/cinema\?.*perf=1/);
  expect(errors).toEqual([]);
});

test('기준 화면(?shot=)에서는 ?perf=1을 함께 붙여도 계측 표가 뜨지 않는다', async ({ page }) => {
  const logs = [];
  page.on('console', (m) => logs.push({ type: m.type(), text: m.text() }));

  await page.goto('/?shot=entry&perf=1');
  await expect(page.locator('#street')).toHaveAttribute('data-shot', 'ready', { timeout: 60_000 });

  await expect(page.locator('#street-perf')).toHaveCount(0);
  expect(logs.filter((l) => l.text.includes('[street:perf]') || l.type === 'table')).toEqual([]);
});

test('?perf=1 감상실에서 준비·재생·프레임·오디오 진행을 기록하고 나와도 남긴다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/works/kenny-g?perf=1');
  const panel = page.locator('#street-perf');
  const playback = panel.locator('[data-env="playback"]');
  await panel.getByRole('button', { name: '접기' }).click();
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 60_000 });
  await expect(playback).toHaveText(/kenny-g · ready \d+ ms · play [1-9]\d* ms · rAF [\d.]+\/s · max \d+ ms · audio [\d.]+ \/ [\d.]+ s \(running, \d+ Hz\)/, { timeout: 20_000 });
  await page.keyboard.press('Space');
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const before = await playback.textContent();
  await page.waitForTimeout(1300);
  await expect(playback).toHaveText(before);
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(playback).toContainText('kenny-g');
});

test('작품 주소로 들어가면 해당 표지를 가장 먼저 한 번만 요청한다', async ({ page }) => {
  const covers = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/covers/') && path.endsWith('.webp')) covers.push(path);
  });
  await page.goto('/works/after-the-rain-corridor');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  expect(covers.length).toBeGreaterThan(1);
  expect(covers[0]).toMatch(/^\/covers\/after-the-rain-corridor/);
  expect(covers.filter(c => c === covers[0])).toHaveLength(1);
});

for (const hidden of [false, true]) {
  test(`표지 디코딩이 응답하지 않아도 기준 화면이 준비된다 · ${hidden ? '숨은 탭' : '보이는 탭'}`, async ({ page }) => {
    await page.addInitScript(hidden => {
      // 브라우저의 실제 렌더링은 유지한 채 숨은 탭에 적용하는 경로만 검사한다.
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      const stats = window.coverWaits = { decode: 0, channels: 0, closed: 0 };
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = function () {
        if (!this.src.includes('/covers/')) return decode.call(this);
        stats.decode++;
        return new Promise(() => {});
      };
      if (hidden) {
        window.MessageChannel = class extends MessageChannel {
          constructor() {
            super();
            stats.channels++;
            for (const port of [this.port1, this.port2]) {
              const close = port.close.bind(port);
              port.close = () => { stats.closed++; close(); };
            }
          }
        };
      }
    }, hidden);
    await page.goto('/?shot=stands&npc=0');
    await expect(page.locator('#street')).toHaveAttribute('data-shot', 'ready', { timeout: 30_000 });
    const { decode, channels, closed } = await page.evaluate(() => window.coverWaits);
    if (hidden) {
      expect(decode).toBe(0);
      expect(channels).toBeGreaterThan(0);
      expect(closed).toBe(2 * channels);
    } else expect(decode).toBeGreaterThan(0);
  });
}

test('늦게 온 표지도 고개를 돌리기 전에 GPU에 올라간다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const uploads = window.coverUploads = [];
    for (const name of ['texImage2D', 'texSubImage2D']) {
      const proto = WebGL2RenderingContext.prototype;
      const upload = proto[name];
      proto[name] = function (...args) {
        const img = args.at(-1);
        const result = upload.apply(this, args);
        if (img instanceof HTMLImageElement && img.src.includes('/covers/')) uploads.push(new URL(img.src).pathname);
        return result;
      };
    }
  });
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/covers/*', async route => { await waiting; await route.continue(); });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    expect(await page.evaluate(() => window.coverUploads)).toEqual([]);
  } finally {
    release();
  }
  // 들머리에서 보이지 않는 재즈바와 갤러리의 원본 포스터도 첫 회전에서 한꺼번에 올리지 않는다.
  const covers = ['/covers/whitney.webp', '/covers/small-hours.webp', '/covers/parting-stone.webp'];
  await expect.poll(() => page.evaluate(() => window.coverUploads), { timeout: 15_000 })
    .toEqual(expect.arrayContaining(covers));
});
