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

test('들머리에서 발소리만 나고 광장과 세 건물 앞의 효과음은 조용하다', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    let analyser;
    AudioNode.prototype.connect = function (target, ...args) {
      // 작품 버스는 별도 분석기를 거친다. 출력에 바로 물리는 효과음 게인만 읽는다.
      if (this instanceof GainNode && target instanceof AudioDestinationNode && !analyser) {
        analyser = this.context.createAnalyser();
        analyser.fftSize = 2048;
        connect.call(this, analyser);
      }
      return connect.call(this, target, ...args);
    };
    window.measureStreetSfx = (duration) => new Promise((resolve) => {
      if (!analyser || analyser.context.state !== 'running') return resolve(null);
      const started = performance.now();
      const samples = new Float32Array(analyser.fftSize);
      let minRms = Infinity;
      let peakRms = 0;
      const db = (rms) => 20 * Math.log10(Math.max(rms, 1e-8));
      const sample = (time) => {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length);
        minRms = Math.min(minRms, rms);
        peakRms = Math.max(peakRms, rms);
        if (time < started + duration) requestAnimationFrame(sample);
        else resolve({ min: db(minRms), peak: db(peakRms) });
      };
      requestAnimationFrame(sample);
    });
  });

  const measure = (duration = 500) => page.evaluate((ms) => window.measureStreetSfx(ms), duration);
  const street = page.locator('#street');
  const levels = {};
  await page.goto('/?q=low&speech=0');
  await expect(street).toHaveAttribute('data-ready', '1');
  // 진짜 걷기 입력으로 버스를 깨우고 발소리에 반응하는 계측임을 먼저 확인한다.
  await page.keyboard.down('ArrowUp');
  try {
    await expect.poll(async () => {
      const value = await measure(650);
      if (value !== null) levels.walking = value;
      return value?.peak ?? -160;
    }).toBeGreaterThan(-60);
    expect(levels.walking.min).toBeLessThanOrEqual(-70);
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  const quiet = async (label) => {
    await expect.poll(async () => {
      const value = await measure();
      if (value !== null) levels[label] = value.peak;
      return value?.peak ?? Infinity;
    }).toBeLessThanOrEqual(-70);
  };
  await quiet('entry-after-walking');
  for (const [label, url] of [
    ['plaza', '/?shot=plaza&q=low&speech=0'],
    ['piano-hall', '/piano-hall?q=low&speech=0'],
    ['gallery', '/gallery?q=low&speech=0'],
    ['card-room', '/card-room?q=low&speech=0'],
  ]) {
    await page.goto(url);
    await expect(street).toHaveAttribute('data-ready', '1');
    await page.keyboard.press('Shift');
    await quiet(label);
  }
  await testInfo.attach('거리 효과음 최대 RMS (dBFS)', { body: JSON.stringify(levels), contentType: 'application/json' });
});

test('극장에는 58Hz·118Hz 모터음이 없고 극장과 재즈바에서 멀어지면 출력이 0이 된다', async ({ page }) => {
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
      if (stem === 'front') street.update({ x: 4.4, z: 7 });
      else if (stem === 'bar') street.update({ x: -17.2, z: -12 });
      else street.roomWait('cinema');
      const movedAway = offline.suspend(3).then(() => {
        street.update({ x: 0, z: -2 });
        return OfflineAudioContext.prototype.resume.call(offline);
      });
      const [rendered] = await Promise.all([offline.startRendering(), movedAway]);
      const samples = rendered.getChannelData(0);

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
      const silent = !samples.subarray(rate * 3.1).some((sample) => sample !== 0);
      return { total, silent, hum58: power(58), hum118: power(118) };
    }, stem);
  };

  for (const stem of ['front', 'room']) {
    const { total, silent, hum58, hum118 } = await render(stem);
    expect(total).toBeGreaterThan(1e-8);
    expect(hum58 / total).toBeLessThan(1e-4);
    expect(hum118 / total).toBeLessThan(1e-4);
    if (stem === 'front') expect(silent).toBe(true);
  }
  const bar = await render('bar');
  expect(bar.total).toBeGreaterThan(1e-8);
  expect(bar.silent).toBe(true);
});
