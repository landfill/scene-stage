// 거리 그림을 그려 public/street/ 에 남긴다: npm run paint
// 화가 코드(scripts/street-painter.js)는 브라우저 캔버스에서 돌아가므로 헤드리스 Chromium을 빌려 쓴다.
// 같은 seed로 다시 그리면 같은 그림이 나온다. 결과 이미지는 저장소에 커밋한다(빌드는 이 스크립트를 부르지 않는다).
//
//   SEED=7 npm run paint
//   PW_EXECUTABLE=/path/to/chrome npm run paint   (Playwright 기본 브라우저가 없을 때)
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const seed = Number(process.env.SEED || 7);
const out = 'public/street';
const painter = await readFile(new URL('./street-painter.js', import.meta.url), 'utf8');

const browser = await chromium.launch(process.env.PW_EXECUTABLE ? { executablePath: process.env.PW_EXECUTABLE } : {});
const page = await browser.newPage();
await page.setContent('<!doctype html><meta charset="utf-8"><body></body>');
await page.addScriptTag({ content: painter });
const t0 = Date.now();
const files = await page.evaluate((seed) => {
  const P = window.StreetPainter;
  const sky = P.paintSky({ width: 4096, height: 1024, seed });
  const small = document.createElement('canvas');
  small.width = 2048;
  small.height = 512;
  const sctx = small.getContext('2d');
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(sky, 0, 0, 2048, 512);
  return {
    'sky.webp': sky.toDataURL('image/webp', 0.84),
    'sky-s.webp': small.toDataURL('image/webp', 0.82),
    'flow.png': P.flowMap({ seed }).toDataURL('image/png'),
    'strokes.png': P.surfaceStrokes({ seed }).toDataURL('image/png'),
  };
}, seed);
await browser.close();

await mkdir(out, { recursive: true });
for (const [name, url] of Object.entries(files)) {
  const buf = Buffer.from(url.split(',')[1], 'base64');
  await writeFile(`${out}/${name}`, buf);
  console.log(`street: ${out}/${name} ${(buf.length / 1024).toFixed(0)} KB`);
}
console.log(`street: seed ${seed}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
