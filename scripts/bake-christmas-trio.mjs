// 〈세 사람의 크리스마스〉 재즈 공연의 인물 파일을 만든다: node scripts/bake-christmas-trio.mjs
// 원본(integration/sources/christmas-trio.tar.gz)의 인물 메시를 2D용으로 다시 구워 public/christmas-trio/에 둔다.
// 하는 일: 얼굴 비율 다듬기, 얼굴·손 그림 그리기, 외곽선용 법선, 보이지 않는 메시 빼기, 점 줄이기, 묶기.
// Chromium(Playwright)과 cwebp가 필요하다. 배포 빌드에서는 돌리지 않고 결과를 커밋한다.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'public/christmas-trio');
const tmp = await mkdtemp(path.join(tmpdir(), 'christmas-trio-'));
execFileSync('tar', ['-xzf', path.join(root, 'integration/sources/christmas-trio.tar.gz'), '-C', tmp]);
await build({ entryPoints: [path.join(root, 'scripts/christmas-trio/page.js')], bundle: true, format: 'esm', outfile: path.join(tmp, 'page.js'), logLevel: 'error' });
await writeFile(path.join(tmp, 'index.html'), '<!doctype html><script type="module" src="page.js"></script>');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg' };
const server = createServer(async (q, s) => {
  const file = path.join(tmp, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace('/source/', '/christmas-trio/'));
  try { const d = await readFile(file); s.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); s.end(d); } catch { s.writeHead(404); s.end(); }
}).listen(0);
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.stack));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.ready);
  await mkdir(out, { recursive: true });
  const webp = async (name, png, lossless) => { const p = path.join(tmp, name + '.png'); await writeFile(p, png); execFileSync('cwebp', ['-quiet', ...(lossless ? ['-lossless', '-z', '9'] : ['-q', '82']), p, '-o', path.join(out, name + '.webp')]); };
  for (const name of ['pianist', 'bassist', 'vibist', 'drummer', 'bells']) {
    const p = await page.evaluate((n) => window.bake(n), name), bin = gzipSync(Buffer.from(p.bin, 'base64'), { level: 9 });
    await writeFile(path.join(out, name + '.bin'), bin);
    for (const k in p.pictures) await webp(`${name}-${k}`, Buffer.from(p.pictures[k], 'base64'), true);
    console.log(name, `삼각형 ${p.before | 0} → ${p.after | 0}, ${(bin.length / 1024) | 0}KB`);
  }
  execFileSync('cwebp', ['-quiet', '-q', '80', '-resize', '512', '512', path.join(tmp, 'christmas-trio/assets/nordic.jpg'), '-o', path.join(out, 'nordic.webp')]);
  execFileSync('cp', [path.join(tmp, 'christmas-trio/assets/neon.webp'), path.join(out, 'neon.webp')]);
} finally {
  await browser.close();
  server.close();
  await rm(tmp, { recursive: true, force: true });
}
