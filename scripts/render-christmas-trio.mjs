// 〈세 사람의 크리스마스〉 재즈 공연의 연주 음원을 만든다: node scripts/render-christmas-trio.mjs
// 원본 공연의 음표 데이터를 그대로 연주해 public/christmas-trio/band.mp3에 둔다(Chromium과 ffmpeg 필요, 결과를 커밋한다).
// 원본 녹음을 쓰게 되면 band.mp3를 그 파일로 바꾸면 된다. 음표의 시각이 같아 화면은 고칠 것이 없다.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), tmp = await mkdtemp(path.join(tmpdir(), 'christmas-trio-'));
execFileSync('node', [path.join(root, 'scripts/prepare-media.mjs')], { cwd: root });
const dir = path.join(root, 'public/media/piano'), samples = {};
for (const f of await readdir(dir)) if (f.endsWith('.mp3')) samples[f.slice(0, -4)] = (await readFile(path.join(dir, f))).toString('base64');
const { outputFiles } = await build({ entryPoints: [path.join(root, 'scripts/christmas-trio/band.js')], bundle: true, format: 'iife', write: false, logLevel: 'error' });
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.stack));
  await page.addScriptTag({ content: outputFiles[0].text });
  const pcm = Buffer.from(await page.evaluate((s) => window.renderBand(s), samples), 'base64');
  await writeFile(path.join(tmp, 'band.pcm'), pcm);
  // 셈여림은 그대로 두고 전체 크기만 다른 작품과 비슷하게(-17 LUFS) 맞춘다
  const raw = ['-f', 's16le', '-ar', '44100', '-ac', '2', '-i', path.join(tmp, 'band.pcm')];
  const level = spawnSync('ffmpeg', ['-hide_banner', ...raw, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, loud = Number(level.slice(level.lastIndexOf('I:')).match(/-?[\d.]+/)[0]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...raw, '-af', `volume=${(-17 - loud).toFixed(2)}dB,alimiter=limit=0.89:level=false`, '-c:a', 'libmp3lame', '-b:a', '160k', '-metadata', 'title=세 사람의 크리스마스', path.join(root, 'public/christmas-trio/band.mp3')]);
  console.log(`${loud} LUFS → -17 LUFS`);
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
