import { expect, test } from '@playwright/test';
import { build } from 'vite';

test('로딩 중 클릭·터치·키 입력은 거리 오디오를 시작하지 않는다', async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    const load = FontFaceSet.prototype.load;
    const gate = new Promise((resolve) => (window.finishStreetFonts = resolve));
    FontFaceSet.prototype.load = async function (...args) {
      await gate;
      return load.apply(this, args);
    };
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args) {
        return (window.streetAudio = Reflect.construct(target, args));
      },
    });
    window.streetSoundStarts = [];
    for (const Source of [AudioBufferSourceNode, OscillatorNode]) {
      const start = Source.prototype.start;
      Source.prototype.start = function (...args) {
        window.streetSoundStarts.push({
          mode: document.querySelector('#street')?.dataset.mode,
          loading: !!document.querySelector('#loading'),
        });
        return start.apply(this, args);
      };
    }
  });

  await page.goto('/cinema?q=low&npc=0', { waitUntil: 'commit' });
  const street = page.locator('#street');
  const starts = () => page.evaluate(() => window.streetSoundStarts);
  const point = page.viewportSize();
  const tap = () => isMobile
    ? page.touchscreen.tap(point.width / 2, point.height / 4)
    : page.mouse.click(point.width / 2, point.height / 4);
  await expect(street).toHaveAttribute('data-mode', 'loading');
  await tap();
  // 로딩 막 아래의 거리에 포인터 이벤트가 도착해도 소리를 시작하지 않는다.
  await street.dispatchEvent('pointerdown', { button: 0, pointerType: 'mouse' });
  await page.keyboard.press('ArrowUp');
  expect(await starts()).toEqual([]);

  await page.evaluate(() => window.finishStreetFonts());
  await page.locator('#loading.done').waitFor({ state: 'attached' });
  await expect(street).toHaveAttribute('data-mode', 'loading');
  await tap();
  await page.keyboard.press('ArrowUp');
  expect(await starts()).toEqual([]);

  await expect(street).toHaveAttribute('data-ready', '1');
  expect(await starts()).toEqual([]);
  await tap();
  const opened = await starts();
  expect(opened.length).toBeGreaterThan(0);
  expect(opened.every(({ mode, loading }) => mode === 'front' && !loading)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.streetAudio?.state)).toBe('running');
});

test('거리 바람에 150Hz 미만의 지속 저음이 없고 극장에는 58Hz·118Hz 모터음이 없다', async ({ page }) => {
  const [{ output }] = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'src/street/sound.ts', formats: ['es'] },
    },
  });
  await page.route('**/street-sound-test', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.route('**/street-sound-test.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: output.find(({ type }) => type === 'chunk').code,
  }));

  const render = async (stem) => {
    await page.goto('/street-sound-test');
    return page.evaluate(async (stem) => {
      const rate = 48000;
      const offline = new OfflineAudioContext(1, 5 * rate, rate);
      offline.resume = async () => {};
      window.AudioContext = function () { return offline; };
      let seed = 1923;
      Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
      const { StreetSound } = await import('/street-sound-test.js');
      const street = new StreetSound();
      street.wake();
      // 같은 공유 효과음 출력으로 렌더하되 검사할 소리만 남긴다.
      if (stem !== 'bed') street.bed.disconnect();
      if (stem === 'front') street.cinemaGain.gain.setValueAtTime(0.35, 0);
      if (stem === 'room') street.roomWait('cinema');
      const samples = (await offline.startRendering()).getChannelData(0);

      // 첫 1초의 페이드를 빼고 2초에 걸쳐 잰다. Hann 창을 씌워 0.5Hz 간격으로 검사한다.
      const windowed = samples.slice(rate, rate * 3).map((x, i, a) => x * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / a.length)));
      const power = (hz) => {
        const coefficient = 2 * Math.cos(2 * Math.PI * hz / rate);
        let previous = 0;
        let older = 0;
        for (const sample of windowed) {
          const next = sample + coefficient * previous - older;
          older = previous;
          previous = next;
        }
        return Math.max(0, previous ** 2 + older ** 2 - coefficient * previous * older) * 2 / windowed.length ** 2;
      };
      const total = windowed.reduce((sum, sample) => sum + sample ** 2, 0) / windowed.length;
      const low = stem === 'bed' ? Array.from({ length: 300 }, (_, i) => power(i * 0.5)).reduce((a, b) => a + b, 0) : 0;
      return { total, low, hum58: power(58), hum118: power(118) };
    }, stem);
  };

  const bed = await render('bed');
  expect(bed.total).toBeGreaterThan(1e-8);
  expect(bed.low / bed.total).toBeLessThan(1e-5); // 150Hz 미만은 전체 에너지보다 50dB 이상 낮다.
  for (const stem of ['front', 'room']) {
    const { total, hum58, hum118 } = await render(stem);
    expect(total).toBeGreaterThan(1e-8);
    expect(hum58 / total).toBeLessThan(1e-4);
    expect(hum118 / total).toBeLessThan(1e-4);
  }
});
