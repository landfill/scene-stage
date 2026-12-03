// 기준 화면: 거리의 고정 시점(?shot=)을 같은 크기로 찍어, 고친 전후를 같은 크롭으로 비교한다.
// node scripts/shots.mjs [주소] [저장 폴더] [high|low]
//   예) npm run dev 뒤 node scripts/shots.mjs http://localhost:5173 shots high
// 크롬 실행 파일을 따로 쓰려면 PW_EXECUTABLE=/path/to/chrome
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const [base = 'http://localhost:5173', out = 'shots', q = 'high'] = process.argv.slice(2);
const SHOTS = ['entry', 'road', 'plaza', 'cafe', 'cinema', 'gallery', 'facade', 'back', 'east'];
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_EXECUTABLE || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
for (const name of SHOTS) {
  await page.goto(`${base}/street?shot=${name}&q=${q}`);
  await page.waitForFunction(() => document.querySelector('#street')?.dataset.shot === 'ready', null, { timeout: 180_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}-${q}.png` });
  console.log(`${out}/${name}-${q}.png`);
}
console.log(errors.length ? errors.join('\n') : '페이지 오류 없음');
await browser.close();
