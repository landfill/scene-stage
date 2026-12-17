// 의존성을 설치한 저장소에서 node docs/night-tour/measure.mjs 기존주소 개선주소
import { chromium } from '@playwright/test';

const [baseline, candidate] = process.argv.slice(2);
if (!baseline || !candidate) throw new Error('기존 버전과 새 버전의 첫 화면 주소가 필요합니다.');
const sample = async (url) => {
  const browser = await chromium.launch({
    executablePath: process.env.PW_EXECUTABLE,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ko-KR', reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const times = {};
      const monitor = new MutationObserver(() => {
        const root = document.querySelector('#street');
        const ready = root?.dataset.ready === '1';
        const control = document.querySelector('.st-find') ?? (ready ? document.querySelector('#sign .head') : null);
        if (!times.action && control?.getBoundingClientRect().width > 0 && !control.closest('[inert],[hidden]')) {
          times.action = performance.now();
        }
        if (ready) {
          times.full = performance.now();
          times.quality = root.dataset.quality;
          window.timings = times;
          monitor.disconnect();
        }
      });
      monitor.observe(document, { attributes: true, childList: true, subtree: true });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.timings, null, { timeout: 110_000, polling: 100 });
    return page.evaluate(() => window.timings);
  } finally {
    await browser.close();
  }
};
for (const url of [baseline, candidate, candidate, baseline, baseline, candidate]) {
  console.log(url, await sample(url));
}
