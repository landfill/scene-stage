// RUNS=5 node scripts/street-gpu-benchmark.mjs http://127.0.0.1:4174 http://127.0.0.1:4173 > frames.jsonl
// 같은 시각·해상도·시점에서 프로덕션 빌드를 번갈아 그린다. GPU 시간 질의 확장이 필요하다.
import { chromium } from '@playwright/test';

const bases = process.argv.slice(2);
if (!bases.length) bases.push('http://127.0.0.1:4173');
const rounds = Number(process.env.RUNS || 3), frames = Number(process.env.FRAMES || 48);
const views = (process.env.VIEWS || 'entry,road,plaza,cafe').split(',');
const qualities = (process.env.QUALITY || 'high,low').split(',');
if (!Number.isInteger(rounds) || rounds < 1) throw new Error('RUNS는 양의 정수로 지정하세요.');
if (!Number.isInteger(frames) || frames < 2) throw new Error('FRAMES는 2 이상의 정수로 지정하세요.');

async function readFrames(frames) {
  const warmup = 8;
  const targetCount = warmup + frames;
  const canvas = document.querySelector('canvas#view');
  const gl = canvas.getContext('webgl2');
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) throw Error('EXT_disjoint_timer_query_webgl2 unavailable');
  const raf = window.requestAnimationFrame, clear = gl.clear;
  let draws = 0;
  const pending = [], samples = [];
  const deadline = performance.now() + Math.max(30_000, targetCount * 250);
  // 앞서 일어난 시간 불연속을 지운다. 측정 도중 다시 생기면 대기 중인 질의를 전부 버린다.
  gl.getParameter(ext.GPU_DISJOINT_EXT);
  gl.clear = function (mask) { draws++; return clear.call(this, mask); };
  // 다른 UI의 콜백은 제외한다. GPU에 동기 대기를 걸지 않고, 완료된 프레임부터 읽는다.
  window.requestAnimationFrame = fn => raf.call(window, now => {
    if (samples.length + pending.length >= targetCount) return fn(now);
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    draws = 0;
    const t = performance.now();
    try { fn(now); }
    finally {
      const cpuMs = performance.now() - t;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      if (draws) pending.push({ q, now, cpuMs });
      else gl.deleteQuery(q);
    }
  });
  try {
    while (samples.length < targetCount) {
      await new Promise(r => raf.call(window, r));
      if (performance.now() > deadline) throw Error('GPU timeout ' + samples.length);
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        for (const { q } of pending) gl.deleteQuery(q);
        pending.length = 0;
        continue;
      }
      while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { q, now, cpuMs } = pending.shift();
        const gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(q);
        if (gpuMs > 0) samples.push({ gpuMs, cpuMs, now });
      }
    }
  } finally {
    window.requestAnimationFrame = raf;
    gl.clear = clear;
    for (const { q } of pending) gl.deleteQuery(q);
  }
  const steady = samples.slice(warmup);
  function metrics(key) {
    const values = steady.map(data => data[key]).sort((a, b) => a - b);
    const percentile = p => {
      const n = p * (values.length - 1);
      const left = Math.floor(n), right = Math.ceil(n);
      return +(values[left] + (values[right] - values[left]) * (n - left)).toFixed(3);
    };
    return { p25: percentile(.25), median: percentile(.5), p95: percentile(.95) };
  }
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL), dimensions: [canvas.width, canvas.height],
    gpuMs: metrics('gpuMs'), cpuMs: metrics('cpuMs'), count: steady.length,
    fps: +((steady.length - 1) * 1000 / (steady.at(-1).now - steady[0].now)).toFixed(2),
  };
}

for (let run = 1; run <= rounds; run++) for (const quality of qualities) {
  for (const view of views) for (const base of run % 2 ? bases : [...bases].reverse()) {
    const browser = await chromium.launch(process.env.PW_EXECUTABLE
      ? { executablePath: process.env.PW_EXECUTABLE } : { channel: process.env.PW_CHANNEL || 'chrome' });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR',
        timezoneId: 'Asia/Seoul', reducedMotion: 'no-preference',
      });
      // 거리의 햇빛과 시계만 맞춘다. 브라우저의 rAF와 performance.now는 실제 시각으로 잰다.
      await page.addInitScript(time => { Date.now = () => time; }, Date.parse('2026-12-20T21:36:00+09:00'));
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(new URL('/?' + new URLSearchParams({ shot: view, q: quality }), base).href);
      await page.locator('#street[data-shot=ready]').waitFor({ timeout: 60000 });
      await page.waitForTimeout(650);
      if (await page.locator('#street').getAttribute('data-quality') !== quality) throw Error('quality mismatch');
      const result = await page.evaluate(readFrames, frames);
      if (errors.length) throw Error(errors.join('\n'));
      console.log(JSON.stringify({ base, view, quality, run, ...result }));
    } finally { await browser.close(); }
  }
}
