// Run with the Vite dev server up: node scripts/dots-previews.mjs [origin]
// Save the first WebGL frame before the browser clears the drawing buffer.
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE });
try {
  const page = await browser.newPage();
  const origin = process.argv[2] || 'http://127.0.0.1:5173';
  await page.goto(origin + '/src/street/gacha.css');
  await page.setContent('<!doctype html><body></body>');
  const previews = await page.evaluate(async () => {
    await import('/src/street/gacha.ts');
    const { createViewer } = await import('/src/street/dots-viewer.ts');
    const { caps } = await import('/src/street/keycaps.ts');
    const stage = document.querySelector('.dots-stage');
    stage.closest('dialog').show();
    stage.style.cssText = 'width:560px;height:560px';
    const viewer = createViewer(stage, () => { throw Error('Keyring render failed'); });
    const frames = [];
    for (const { id } of caps) {
      if (!await viewer.show(id)) throw Error(id);
      const url = stage.querySelector('canvas').toDataURL('image/webp', .95);
      if (!url.startsWith('data:image/webp;base64,')) throw Error('WebP unavailable');
      frames.push([id, url.split(',')[1]]);
    }
    viewer.dispose();
    return frames;
  });
  for (const [id, image] of previews) {
    await writeFile('public/street/dots/' + id + '-preview.webp', image, 'base64');
  }
} finally {
  await browser.close();
}
