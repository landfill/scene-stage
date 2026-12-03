// 시험: 거리 장면에서 갤러리 메시를 뽑아 블렌더로 넘긴다(세계 좌표, 재질별 한 덩어리).
//   npm run dev 뒤 node scripts/bake/export-gallery.mjs [주소] [저장 파일]
//   예) node scripts/bake/export-gallery.mjs http://localhost:5173 bake/gallery.json
// 그다음: python scripts/bake/gallery.py bake/gallery.json bake 1024 256
//         python scripts/bake/combine.py bake public/street/bake sky=0.55,0.38,0.5 wash=0.55 steps=0.5
// ?bake=split은 갤러리만 따로 묶을 뿐 화면은 그대로다. 개발 서버에서만 장면(__street)을 읽을 수 있다.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const [base = 'http://localhost:5173', out = 'bake/gallery.json'] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.PW_EXECUTABLE || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
await page.goto(`${base}/street?shot=gallery&q=high&bake=split`);
await page.waitForFunction(() => document.querySelector('#street')?.dataset.shot === 'ready', null, { timeout: 300_000 });
const meshes = await page.evaluate(() => {
  const list = [];
  window.__street.world.scene.traverse((o) => {
    if (!o.isMesh || !o.name.startsWith('gallery/')) return;
    const a = (n) => (o.geometry.attributes[n] ? Array.from(o.geometry.attributes[n].array, (v) => +v.toFixed(5)) : null);
    list.push({ name: o.name, pos: a('position'), nrm: a('normal'), uv: a('uv') });
  });
  return list;
});
await browser.close();
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(meshes));
for (const m of meshes) console.log(m.name, m.pos.length / 3, '꼭짓점');
