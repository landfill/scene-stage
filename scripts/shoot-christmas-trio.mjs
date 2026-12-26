// 〈세 사람의 크리스마스〉 재즈 공연의 그림을 찍는다: node scripts/shoot-christmas-trio.mjs
// · 자동 연출 48컷의 한가운데 → public/christmas-trio/cuts/{순서}.webp (WebGL을 못 쓰는 기기에서 음악에 맞춰 넘겨 보여 준다)
// · 표지 → public/covers/christmas-trio.jpg (이어서 node scripts/covers-webp.mjs)
// 인물 파일이나 그림체(cast.js, flat.js, art.js)를 고치면 다시 찍어 커밋한다. Chromium, cwebp, ffmpeg가 필요하다.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = await mkdtemp(path.join(tmpdir(), 'christmas-trio-')), out = path.join(root, 'public/christmas-trio/cuts');
const { outputFiles } = await build({ entryPoints: [path.join(root, 'scripts/christmas-trio/shoot-page.js')], bundle: true, format: 'esm', write: false, logLevel: 'error' });
const server = createServer(async (q, s) => {
  const { pathname } = new URL(q.url, 'http://x');
  if (pathname === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body><script type="module" src="/page.js"></script>');
  if (pathname === '/page.js') return s.writeHead(200, { 'content-type': 'text/javascript' }).end(outputFiles[0].text);
  try { const d = await readFile(path.join(root, 'public', path.normalize(pathname))); s.writeHead(200).end(d); } catch { s.writeHead(404).end(); }
}).listen(0);
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.stack));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.ready);
  await mkdir(out, { recursive: true });
  const png = path.join(tmp, 'shot.png'), shoot = async (...a) => writeFile(png, Buffer.from(await page.evaluate((v) => window.shoot(...v), a), 'base64'));
  const cuts = await page.evaluate(() => window.cuts);
  for (const [i, t] of cuts.entries()) {
    await shoot(t, 960, 540);
    execFileSync('cwebp', ['-quiet', '-q', '78', '-m', '6', png, '-o', path.join(out, String(i).padStart(2, '0') + '.webp')]);
  }
  await shoot(131.05, 1440, 2160, { from: [2.72, 1.46, 2.75], at: [1.09, 1.33, -0.8], fov: 45 });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=720:1080:flags=lanczos', '-q:v', '3', path.join(root, 'public/covers/christmas-trio.jpg')]);
  console.log(`${cuts.length}컷과 표지`);
} finally {
  await browser.close();
  server.close();
  await rm(tmp, { recursive: true, force: true });
}
