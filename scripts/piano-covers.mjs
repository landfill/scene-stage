// 피아노 독주회 표지를 다시 찍는다(#112): 곡마다 연출표(src/works/piano-recital/pieces.ts)의 cover 시각·시점으로
// 공연 장면을 720×1080으로 그려 작품 목록의 JPG 경로에 쓴다. 찍은 뒤 node scripts/covers-webp.mjs로 거리용 WebP도 만든다.
//   npm run dev 뒤  node scripts/piano-covers.mjs [주소] [곡 ...]
//   예) node scripts/piano-covers.mjs http://localhost:5173 la-lampe
// 높은 품질(바닥 반사·큰 그림자 지도)로 그리도록 코어 수를 넉넉히 알린다. 2배로 그려 줄여 담는다(가장자리 계단 줄이기).
// 크롬 실행 파일을 따로 쓰려면 PW_EXECUTABLE=/path/to/chrome
import { chromium } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };

const covers = new Map(works.filter((w) => w.venue === 'hall').map((w) => [w.slug, w.cover]));
const [base = 'http://localhost:5173', ...only] = process.argv.slice(2);
const slugs = only.length ? only : [...covers.keys()];
for (const slug of slugs) {
  if (!covers.get(slug)?.endsWith('.jpg')) throw Error('피아노 표지 JPG 경로 확인: ' + slug);
}
const browser = await chromium.launch({
  executablePath: process.env.PW_EXECUTABLE || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 720, height: 1080 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }));
let failed = false;
for (const slug of slugs) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // 개발 서버와 같은 출처의 빈 문서에서 작품만 올린다(Vite가 TS를 풀어 준다)
  await page.goto(`${base}/src/works/piano-recital/style.css`);
  await page.setContent('<!doctype html><html><body style="margin:0;background:#000"><div id="host" style="position:fixed;inset:0"></div></body></html>');
  await page.evaluate(
    async ({ base, slug }) => {
      const { recital } = await import(`${base}/src/works/piano-recital/index.ts`);
      const { STAGING } = await import(`${base}/src/works/piano-recital/pieces.ts`);
      const audio = new AudioContext();
      const w = recital(slug)(document.getElementById('host'), { audio, output: audio.destination, reducedMotion: true, onProgress() {} });
      await w.ready;
      w.controls.find((c) => c.id === 'camera').set('cover');
      // 손·몸이 그 자리에 자리 잡도록 1초 앞에서부터 한 장씩 넘겨 온다
      const at = STAGING[slug].cover.at;
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      for (let t = at - 1; t <= at + 1e-6; t += 1 / 30) {
        w.seek(t);
        await frame();
      }
      await frame();
      await frame();
    },
    { base, slug },
  );
  const out = 'public' + covers.get(slug);
  await page.screenshot({ path: out, type: 'jpeg', quality: 88, scale: 'css' });
  console.log(out, errors.length ? errors.join(' / ') : '');
  if (errors.length) failed = true;
  await page.close();
}
await browser.close();
if (failed) process.exitCode = 1;
