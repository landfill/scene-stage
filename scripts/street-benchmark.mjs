// node scripts/street-benchmark.mjs [빌드 주소 ...] > runs.jsonl
// 한 쌍마다 새 브라우저에서 첫 방문과 같은 탭 새로고침을 잰다. 두 빌드는 순서를 번갈아 잰다.
import { chromium } from '@playwright/test';

const urls = process.argv.slice(2);
if (!urls.length) urls.push('http://127.0.0.1:4173');
const rounds = Number(process.env.RUNS || 3);
for (const quality of ['high', 'low']) {
  for (let run = 1; run <= rounds; run++) {
    for (const base of run % 2 ? urls : [...urls].reverse()) {
      const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE || undefined });
      try {
        const page = await browser.newPage({
          viewport: { width: 840, height: 560 }, deviceScaleFactor: 1, locale: 'ko-KR', reducedMotion: 'reduce',
        });
        for (const visit of ['first', 'reload']) {
          const report = page.waitForEvent('console', {
            predicate: msg => msg.type() === 'info' && msg.text().startsWith('[street:perf]'),
            timeout: 120_000,
          });
          if (visit === 'first') await page.goto(new URL('/?perf=1&q=' + quality, base).href, { waitUntil: 'domcontentloaded' });
          else await page.reload({ waitUntil: 'domcontentloaded' });
          const env = await (await report).args()[1].jsonValue();
          const times = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType('measure')
            .filter(entry => entry.name.startsWith('street:')).map(entry => [entry.name.slice(7), Math.round(entry.duration)])));
          if (env.quality !== quality || !times.total) throw new Error('계측 실패 ' + page.url());
          console.log(JSON.stringify({ base, run, visit, env, times }));
        }
      } finally {
        await browser.close();
      }
    }
  }
}
