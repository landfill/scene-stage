// 12번가 재즈바 〈세 사람의 크리스마스〉(#211): 인물 파일이 온전한지, 들어가서 듣고 옮기고 나올 수 있는지 본다.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import notes from '../src/works/christmas-trio/notes.json' with { type: 'json' };
import { CAST } from '../src/works/christmas-trio/cast.js';
import { Reader, Writer } from '../src/works/christmas-trio/pack.js';
import { barAt, CUT_TIMES, SECTIONS, SECTION_TIMES } from '../src/works/christmas-trio/show.js';

const DIR = new URL('../public/christmas-trio/', import.meta.url);
const read = (name) => {
  const all = gunzipSync(readFileSync(new URL(name + '.bin', DIR))), size = all.readUInt32LE(0);
  return { info: JSON.parse(all.subarray(4, 4 + size).toString()), data: new Uint8Array(all.subarray(4 + size)) };
};
const DURATION = 189.8;

test('숫자 묶음은 범위 끝을 오가는 값도 그대로 되돌린다', { tag: '@unit' }, () => {
  const w = new Writer(), a = [0, 65535, 0, 32768, 65535, 1], b = [-128, 127, -1, 127, -128, 0], c = [0, 70000, 3, 69999];
  w.put(a, 2, 2);
  w.put(b, 3, 1);
  w.put(c, 1, 3);
  const r = new Reader(w.done());
  expect([...r.take(6, 2, 2, new Uint16Array(6))]).toEqual(a);
  expect([...r.take(6, 3, 1, new Int8Array(6))]).toEqual(b);
  expect([...r.take(4, 1, 3, new Uint32Array(4))]).toEqual(c);
});

for (const [name, person] of Object.entries(CAST)) {
  test(`${name}: 메시마다 색이 있고, 점 번호와 뼈대 무게가 온전하다`, { tag: '@unit' }, () => {
    const { info, data } = read(name), r = new Reader(data);
    const known = /^(head|hands|body|eyes|cornea|brow|lash|mouth|gum_upper|gum_lower|tongue|teeth_upper|teeth_lower|pearl|pin|ear-?\d*-?\d*|hairshell|bun|wisp|hair|hair_main|hair_strand|braid|scalp)$/;
    expect(info.bones).toHaveLength(76);
    expect(info.pictures).toContain('head');
    let triangles = 0;
    for (const m of info.meshes) {
      expect(known.test(m.name) || !!person.cloth[m.name], m.name).toBe(true);
      const n = m.n, skip = (k, stride, bytes) => r.take(n * k, stride, bytes, new Int32Array(n * k));
      skip(3, 3, 2);
      skip(3, 3, 1);
      if (m.line) skip(3, 3, 1);
      if (m.smooth) skip(3, 3, 1);
      if (m.tng) skip(3, 3, 1);
      if (m.ubox) skip(2, 2, 2);
      const bones = r.take(n * 4, 4, 1, new Uint8Array(n * 4)), weight = r.take(n * 4, 4, 1, new Uint8Array(n * 4));
      if (m.lw) skip(1, 1, 1);
      if (m.cut) skip(1, 1, 1);
      const index = r.take(m.tris * 3, 1, 3, new Uint32Array(m.tris * 3));
      expect(bones.reduce((a, v) => Math.max(a, v), 0), m.name).toBeLessThan(76);
      expect(index.reduce((a, v) => Math.max(a, v), 0), m.name).toBeLessThan(n);
      let off = 0;
      for (let i = 0; i < n; i++) off = Math.max(off, Math.abs(weight[i * 4] + weight[i * 4 + 1] + weight[i * 4 + 2] + weight[i * 4 + 3] - 255));
      expect(off, m.name).toBeLessThanOrEqual(2);
      for (const [count] of Object.values(m.morph)) {
        const ids = r.take(count, 1, 3, new Uint32Array(count));
        if (count) expect(ids.at(-1)).toBeLessThan(n);
        r.take(count * 3, 3, 2, new Int16Array(count * 3));
      }
      triangles += m.tris;
    }
    expect(r.o, '남거나 모자란 숫자가 없다').toBe(data.length);
    // 원본은 한 사람이 21만~29만이다
    expect(triangles).toBeLessThan(100_000);
  });
}

test('구간과 컷의 시각이 마디와 맞고, WebGL이 없을 때 넘길 그림이 컷마다 있다', { tag: '@unit' }, () => {
  SECTIONS.forEach(([bar], i) => expect(barAt(SECTION_TIMES[i])).toBe(bar));
  expect(barAt(0)).toBe(1);
  expect(barAt(DURATION)).toBe(92);
  expect(CUT_TIMES).toHaveLength(48);
  expect(CUT_TIMES).toEqual([...CUT_TIMES].sort((a, b) => a - b));
  expect(readdirSync(new URL('cuts/', DIR))).toEqual(CUT_TIMES.map((_, i) => `${String(i).padStart(2, '0')}.webp`));
});

test('인물과 무대 파일은 원본(23MB)의 4분의 1보다 작고, 녹음 길이는 음표와 맞는다', { tag: '@unit' }, () => {
  // cuts/는 WebGL이 없을 때만 받는다
  const files = readdirSync(DIR).filter((f) => f !== 'cuts'), size = (f) => statSync(new URL(f, DIR)).size;
  expect(files.filter((f) => f !== 'band.mp3').reduce((s, f) => s + size(f), 0)).toBeLessThan(5.5e6);
  // 원본 녹음은 256kbps 고정이라 크기로 길이를 안다
  expect(Math.abs((size('band.mp3') * 8) / 256_000 - DURATION)).toBeLessThan(0.5);
  const index = readFileSync(new URL('../src/works/christmas-trio/index.ts', import.meta.url), 'utf8');
  // 진행률은 인물 파일과 그림의 개수로 센다(네온 간판과 음원은 따로)
  expect(Number(index.match(/const FILES = (\d+)/)[1])).toBe(files.filter((f) => /\.(bin|webp)$/.test(f) && f !== 'neon.webp').length);
  const work = works.find((w) => w.slug === 'christmas-trio');
  expect(work.runtime).toBe(Math.round(DURATION));
  expect(Math.max(...['rh', 'lh', 'vib', 'bass'].flatMap((k) => notes[k].map((n) => n[1])))).toBeLessThan(DURATION);
  expect(work.relatedIds).toContain(works.find((w) => w.slug === 'christmas-for-three').id);
});

test('재즈바에 들어가 듣고, 시점과 구간을 바꾸고, 나온다', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/works/christmas-trio?q=low&npc=0');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue'), canvas = page.locator('canvas.christmas-trio');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
  await expect(canvas).toBeVisible();
  await expect(page).toHaveURL(/\/works\/christmas-trio\/play/);
  const seconds = async () => (await venue.locator('.v-now').textContent()).split(':').reduce((a, v) => a * 60 + Number(v), 0);
  const from = await seconds();
  await expect.poll(seconds, { timeout: 30_000 }).toBeGreaterThan(from);
  // 구간: 피아노 솔로(41마디, 1:20)
  const button = (c, v) => venue.locator(`button[data-c="${c}"][data-v="${v}"]`), press = (c, v) => button(c, v).evaluate((b) => b.click());
  await expect(button('section', '4')).toHaveText('1:20 피아노 솔로');
  await press('section', '4');
  await expect.poll(seconds, { timeout: 30_000 }).toBeGreaterThanOrEqual(80);
  // 시점: 전체. 다시 자동 연출
  await press('camera', 'all');
  await expect(button('camera', 'all')).toHaveAttribute('aria-pressed', 'true');
  await press('camera', 'auto');
  await expect(button('camera', 'auto')).toHaveAttribute('aria-pressed', 'true');
  // 화면이 비어 있지 않다: 벽돌의 붉은색이 어딘가에 있다
  const red = await page.evaluate(async () => {
    const c = document.querySelector('canvas.christmas-trio'), k = document.createElement('canvas');
    k.width = k.height = 32;
    const x = k.getContext('2d');
    for (let i = 0; i < 40; i++) {
      await new Promise(requestAnimationFrame);
      x.drawImage(c, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data;
      let n = 0;
      for (let j = 0; j < d.length; j += 4) if (d[j] > 70 && d[j] > d[j + 2] * 1.4) n++;
      if (n > 30) return n;
    }
    return 0;
  });
  expect(red).toBeGreaterThan(30);
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await page.keyboard.press('Escape');
  await expect(venue).toBeHidden();
  await expect(canvas).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('WebGL이 없으면 컷 그림을 음악에 맞춰 넘기고, 고를 수 없는 시점은 이유를 알린다', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : original.call(this, kind, ...args);
    };
  });
  const cuts = [];
  page.on('request', (r) => r.url().includes('/christmas-trio/cuts/') && cuts.push(r.url().split('/').pop()));
  await page.goto('/works/christmas-trio');
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 60_000 });
  expect(cuts[0]).toBe('00.webp');
  await expect(venue.locator('button[data-c="camera"][data-v="piano"]')).toBeDisabled();
  // 피아노 솔로(1:20)의 첫 컷
  await venue.locator('button[data-c="section"][data-v="4"]').evaluate((b) => b.click());
  await expect.poll(() => cuts.some((c) => Number.parseInt(c) >= 20), { timeout: 20_000 }).toBe(true);
  const colors = await page.locator('canvas.christmas-trio').evaluate((c) => new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size);
  expect(colors).toBeGreaterThan(40);
});
