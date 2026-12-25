// 프로덕션 빌드의 첫 방문을 같은 환경에서 번갈아 비교한다. 전송량은 첫 화면의 같은 출처 하위 리소스만 센다.
// RUNS=5 PW_EXECUTABLE=/path/to/chrome node scripts/experience-benchmark.mjs http://127.0.0.1:4174 http://127.0.0.1:4173
import { chromium, devices } from '@playwright/test';

const bases = process.argv.slice(2);
if (!bases.length) bases.push('http://127.0.0.1:4173');
const rounds = Number(process.env.RUNS || 3);
const motion = process.env.REDUCE === '1' ? 'reduce' : 'no-preference';
const desktop = { viewport: { width: 1366, height: 768 } };
const mobile = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };
const cases = { street: desktop, phone: mobile, photo: desktop, video: desktop, 'video-phone': mobile };
const modes = process.env.CASES?.split(',') ?? Object.keys(cases);
if (!Number.isInteger(rounds) || rounds < 1) throw new Error('RUNS는 양의 정수로 지정하세요.');
for (const mode of modes) if (!Object.hasOwn(cases, mode)) throw new Error('알 수 없는 화면 ' + mode);

async function sample(base, mode, run) {
  const browser = await chromium.launch(process.env.PW_EXECUTABLE
    ? { executablePath: process.env.PW_EXECUTABLE } : { channel: process.env.PW_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ ...cases[mode], locale: 'ko-KR', reducedMotion: motion });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const video = mode.startsWith('video');
    const selector = video ? '.pv.in' : '#street[data-ready="1"]';
    await page.addInitScript(({ video, selector, photo }) => {
      // 이전 버전도 똑같이 사진 거리로 연다.
      if (photo) {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name === 'webgl2' ? null : get.call(this, name, ...args);
        };
      }
      performance.setResourceTimingBufferSize(1000);
      const observer = new MutationObserver(() => {
        if (!document.querySelector(selector)) return;
        performance.mark('first-visible-state');
        observer.disconnect();
      });
      observer.observe(document, { subtree: true, attributes: true, attributeFilter: [video ? 'class' : 'data-ready'] });
    }, { video, selector, photo: mode === 'photo' });
    await page.goto(new URL(video ? '/video' : '/', base).href, { waitUntil: 'domcontentloaded' });
    await page.locator(selector).waitFor({ timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    const startup = await page.evaluate(() => {
      const files = performance.getEntriesByType('resource').filter(e => new URL(e.name).origin === location.origin);
      const bytes = list => list.reduce((sum, f) => sum + f.encodedBodySize, 0);
      const groups = Object.groupBy(files, f => new URL(f.name).pathname.split('.').at(-1));
      const ready = performance.getEntriesByName('first-visible-state')[0]?.startTime;
      if (!ready) throw new Error('첫 화면 시각을 읽을 수 없습니다.');
      return {
        quality: document.querySelector('#street')?.dataset.quality ?? 'video',
        ready: Math.round(ready), requests: files.length, bytes: bytes(files),
        byType: Object.fromEntries(Object.entries(groups).map(([ext, list]) => [ext, bytes(list)])),
      };
    });
    if (mode === 'photo' && startup.quality !== '2d') throw new Error('2D 모드가 아닙니다.');
    const frames = () => page.evaluate(() => new Promise(resolve => {
      // rAF는 화면이 그대로여도 돈다. 실제 거리 캔버스를 그린 프레임을 따로 센다.
      const gl = document.querySelector('#view').getContext('webgl2');
      const clear = gl.clear;
      let start, last, changes = 0, draws = 0, drew = false;
      gl.clear = function (mask) { drew = true; return clear.call(this, mask); };
      const intervals = [];
      const sign = document.querySelector('#sign-plane') ?? document.querySelector('#sign');
      const observer = new MutationObserver(records => { changes += records.length; });
      observer.observe(sign, { subtree: true, attributes: true });
      function step(now) {
        start ??= now;
        if (last !== undefined) {
          intervals.push(now - last);
          if (drew) draws++;
        }
        drew = false;
        last = now;
        if (now - start < 2000) return requestAnimationFrame(step);
        observer.disconnect();
        gl.clear = clear;
        intervals.sort((a, b) => a - b);
        const seconds = (now - start) / 1000;
        resolve({
          rafHz: +(intervals.length / seconds).toFixed(1),
          drawsPerSecond: +(draws / seconds).toFixed(1),
          p95Ms: +intervals[Math.floor(intervals.length * .95)].toFixed(1),
          signWritesPerSecond: Math.round(changes / seconds),
        });
      }
      requestAnimationFrame(step);
    }));
    if (mode === 'street' || mode === 'phone') {
      const root = page.locator('#street');
      if (startup.quality === '2d') throw new Error('3D 모드가 아닙니다.');
      startup.idle = await frames();
      const before = await root.getAttribute('data-yaw');
      await page.keyboard.down('ArrowLeft');
      startup.turn = await frames();
      await page.keyboard.up('ArrowLeft');
      if (before === await root.getAttribute('data-yaw')) throw new Error('시점이 돌지 않았습니다.');
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(JSON.stringify({ base, mode, run, motion, ...startup }));
  } finally { await browser.close(); }
}

for (let run = 1; run <= rounds; run++) {
  for (const mode of modes) {
    for (const base of run % 2 ? bases : [...bases].reverse()) await sample(base, mode, run);
  }
}
