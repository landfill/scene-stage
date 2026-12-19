// 피아노 따라 치기의 손 고르기(#122): 리모컨 '손'에서 오른손·왼손을 고르면 그 손의 음만 소리 나고, 따라 치기 화면은 다른 손을 흐리게 그린다.
// 재생 중에 바꾸면 끄는 손의 울림만 거두고(남는 손은 끊지 않는다), 다시 켠 손은 지금 울려야 할 음부터 잇는다. 피아니스트는 그대로 양손으로 친다.
// 소리는 페이지 안에서 표본 버퍼(/media/piano/{n}.mp3)와 재생 빠르기로 음높이를 되짚어, 시작·멈춤마다 MIDI 번호를 적어 악보의 손과 맞춘다.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { test, expect } from '@playwright/test';
import { hears, readPiece } from '../src/works/piano-recital/piece.ts';

/** 작품 시각 = 곡 시각 + LEAD(index.ts) */
const LEAD = 3.2;
/** 곡마다 손을 바꿔 볼 작품 시각: 두 손이 함께 이어 치는 곳(저녁 성가는 곡이 40초라 앞쪽에서) */
const PIECES = {
  'window-light': 40,
  'sunlight-in-the-fold': 40,
  'la-lampe': 40,
  'evening-chorale': 13,
  'slow-afternoon-waltz': 40,
  'la-rue-des-souvenirs': 40,
  'after-the-rain-corridor': 40,
  'valse-en-re-mineur': 40,
};
const pieceOf = (slug) => readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);

/** 표본 버퍼마다 받은 주소를 붙여 두고, 소리를 시작·멈출 때 음높이를 적는다. 손 버튼을 누르는 앞뒤로 그때까지의 개수를 적는다 */
function instrument() {
  const tags = new WeakMap(),
    urls = new WeakMap();
  window.__starts = [];
  window.__stops = [];
  window.__marks = [];
  const fetch0 = window.fetch;
  window.fetch = async (u, o) => {
    const r = await fetch0(u, o);
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes('/media/piano/')) {
      const ab0 = r.arrayBuffer.bind(r);
      r.arrayBuffer = async () => {
        const ab = await ab0();
        tags.set(ab, url);
        return ab;
      };
    }
    return r;
  };
  const decode0 = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (ab, ...rest) {
    const url = tags.get(ab);
    const buf = await decode0.call(this, ab, ...rest);
    if (url) urls.set(buf, url);
    return buf;
  };
  const midiOf = (node) => {
    const url = node.buffer && urls.get(node.buffer);
    if (!url) return null;
    return Math.round(Number(url.match(/(\d+)\.mp3/)[1]) + 12 * Math.log2(node.playbackRate.value));
  };
  const start0 = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const midi = midiOf(this);
    if (midi !== null) window.__starts.push(midi);
    return start0.apply(this, a);
  };
  const stop0 = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (when = 0) {
    const midi = midiOf(this);
    // 바로(0.2초 안에) 거두는 멈춤만: 음을 예약할 때 함께 적는 끝 시각은 빼고
    if (midi !== null && when - this.context.currentTime < 0.2) window.__stops.push(midi);
    return stop0.call(this, when);
  };
  const count = () => ({ starts: window.__starts.length, stops: window.__stops.length });
  const hand = (e) => e.target.closest?.('button[data-c="hand"]');
  // 누르기 앞(잡기 단계)과 뒤(감상실 조작 상자가 처리한 다음, 문서까지 올라온 때)
  document.addEventListener('click', (e) => {
    if (hand(e)) window.__marks.push({ v: hand(e).dataset.v, before: count(), now: document.querySelector('#venue .v-now')?.textContent ?? '' });
  }, true);
  document.addEventListener('click', (e) => {
    if (hand(e)) window.__marks.at(-1).after = count();
  });
}

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function enterVenue(page, slug, t) {
  await page.addInitScript(instrument);
  await page.goto(`/works/${slug}/play?t=${t}`);
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 240_000 });
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  return venue;
}

/** 곡 시각 a~b에 이 손만(다른 손은 치지 않는) 치는 음높이 */
function onlyPitches(P, hand, a, b) {
  const win = P.notes.filter((n) => n.t > a && n.t < b);
  const other = new Set(win.filter((n) => n.hand !== hand).map((n) => n.midi));
  return new Set(win.filter((n) => n.hand === hand && !other.has(n.midi)).map((n) => n.midi));
}

test.describe.configure({ timeout: 300_000 });

test('손 규칙: 양손은 모두, 오른손·왼손은 그 손만', { tag: '@unit' }, async ({ isMobile }) => {
  test.skip(isMobile, '브라우저 없이 규칙만: 한 번');
  expect([hears('both', 0), hears('both', 1)]).toEqual([true, true]);
  expect([hears('right', 0), hears('right', 1)]).toEqual([false, true]);
  expect([hears('left', 0), hears('left', 1)]).toEqual([true, false]);
});

for (const [slug, at] of Object.entries(PIECES)) {
  test(`${slug}: 재생 중 양손→오른손→왼손→양손, 고른 손만 소리 나고 남는 손은 끊기지 않는다`, async ({ page, isMobile }) => {
    test.skip(isMobile, '소리 검사는 데스크톱에서 곡마다 한 번');
    const errors = collectErrors(page);
    const P = pieceOf(slug);
    const venue = await enterVenue(page, slug, at);
    const btn = (v) => venue.locator(`.v-ctrls button[data-c="hand"][data-v="${v}"]`);
    await expect(btn('both')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(2500);
    for (const v of ['right', 'left', 'both']) {
      await btn(v).click();
      await expect(btn(v)).toHaveAttribute('aria-pressed', 'true');
      if (v !== 'both') await expect(venue.locator('.v-status')).toContainText(v === 'right' ? '오른손만' : '왼손만');
      await page.waitForTimeout(4000);
    }
    await expect(venue.locator('.v-status')).not.toContainText('손만');
    const { starts, stops, marks } = await page.evaluate(() => ({ starts: window.__starts, stops: window.__stops, marks: window.__marks }));
    expect(marks.map((m) => m.v)).toEqual(['right', 'left', 'both']);
    expect(starts.slice(0, marks[0].before.starts).length, '양손으로 울린 음').toBeGreaterThan(0);

    // 구간마다 곡 시각 범위(초 단위 표시라 앞뒤로 넉넉히)
    const song = marks.map((m) => seconds(m.now) - LEAD);
    const span = (i) => [song[i] - 2, (song[i + 1] ?? song[i] + 4) + 2];
    const leftOnly = (i) => onlyPitches(P, 0, ...span(i));
    const rightOnly = (i) => onlyPitches(P, 1, ...span(i));
    const between = (list, a, b) => list.slice(a, b);

    // 양손→오른손: 새로 켜는 손이 없으니 시작은 없고, 거두는 소리는 왼손 음뿐(오른손 울림은 그대로)
    const [toR, toL, toB] = marks;
    expect(between(starts, toR.before.starts, toR.after.starts)).toEqual([]);
    for (const m of between(stops, toR.before.stops, toR.after.stops)) expect(rightOnly(0).has(m), `오른손 음 ${m}을 거뒀다`).toBe(false);
    // 오른손만 듣는 동안 왼손만 치는 음은 시작되지 않는다
    const rStarts = between(starts, toR.after.starts, toL.before.starts);
    expect(rStarts.length, '오른손만: 울린 음').toBeGreaterThan(0);
    for (const m of rStarts) expect(leftOnly(0).has(m), `오른손만인데 왼손 음 ${m}`).toBe(false);

    // 오른손→왼손: 거두는 건 오른손 음, 그 자리에서 잇는 건 왼손 음
    for (const m of between(stops, toL.before.stops, toL.after.stops)) expect(leftOnly(1).has(m), `왼손 음 ${m}을 거뒀다`).toBe(false);
    for (const m of between(starts, toL.before.starts, toL.after.starts)) expect(rightOnly(1).has(m), `왼손으로 바꾸며 오른손 음 ${m}`).toBe(false);
    const lStarts = between(starts, toL.after.starts, toB.before.starts);
    expect(lStarts.length, '왼손만: 울린 음').toBeGreaterThan(0);
    for (const m of lStarts) expect(rightOnly(1).has(m), `왼손만인데 오른손 음 ${m}`).toBe(false);

    // 왼손→양손: 아무것도 거두지 않고(왼손 울림은 그대로), 잇는 건 오른손 음뿐
    expect(between(stops, toB.before.stops, toB.after.stops)).toEqual([]);
    for (const m of between(starts, toB.before.starts, toB.after.starts)) expect(leftOnly(2).has(m), `양손으로 바꾸며 왼손 음 ${m}을 다시 냈다`).toBe(false);
    // 양손으로 돌아오면 오른손만 치는 음도 다시 울린다
    const bStarts = starts.slice(toB.after.starts);
    const rOnly = rightOnly(2);
    if (rOnly.size) expect(bStarts.some((m) => rOnly.has(m)), '양손: 오른손 음이 다시 울린다').toBe(true);
    expect(errors).toEqual([]);
  });
}

test('손을 끄면 예약만 하고 아직 시작하지 않은 그 손의 음은 실제로 소리 나지 않는다(오프라인 렌더링)', async ({ page, isMobile }) => {
  test.skip(isMobile, '소리 렌더링은 데스크톱에서 한 번');
  // 작품의 소리 엔진(audio.ts)을 그대로 묶어 빈 쪽에 싣고, OfflineAudioContext로 실제 출력 표본을 만든다
  const { outputFiles } = await build({
    entryPoints: [new URL('../src/works/piano-recital/audio.ts', import.meta.url).pathname],
    bundle: true,
    format: 'iife',
    globalName: 'PianoAudio',
    write: false,
    platform: 'browser',
  });
  await page.route('**/__piano-audio', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>piano audio</title>' }));
  await page.goto('/__piano-audio');
  await page.addScriptTag({ content: outputFiles[0].text });
  const peaks = await page.evaluate(async () => {
    const RATE = 48000;
    // 왼손 음 하나(곡 시각 0.25초). start(0)은 오디오 시계 0.05초를 곡 0초로 삼고 0.35초 앞까지 바로 예약하므로, 소리는 0.30초에 시작한다
    const piece = { reviewed: true, notes: [{ midi: 60, t: 0.25, d: 0.5, hand: 0, v: 0.9, finger: 0, up: 0.75, ring: 0.75 }] };
    async function render(offAt) {
      const ac = new OfflineAudioContext(2, Math.round(RATE * 1.2), RATE);
      const piano = new PianoAudio.Piano(ac, ac.destination, piece, 0, () => {});
      await piano.ready;
      piano.start(0);
      // 시작 39ms 전(예약은 끝났고 아직 울리기 전, 렌더 단위 128표본의 98번째 끝)에 오른손만으로 바꾼다
      if (offAt !== null) ac.suspend(offAt).then(() => (piano.setHands('right'), ac.resume()));
      const buf = await ac.startRendering();
      let peak = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) for (const x of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(x));
      return peak;
    }
    return { kept: await render(null), off: await render((98 * 128) / RATE) };
  });
  expect(peaks.kept, '그대로 두면 들리는 음').toBeGreaterThan(0.01);
  expect(peaks.off, '끈 손의 예약된 음').toBeLessThan(1e-4);
});

test('길게 누른 화음 위에서 손을 다시 켜면 그 화음이 이어 울린다(느린 오후의 왈츠 124.3초 오른손 68·72·75)', async ({ page, isMobile }) => {
  test.skip(isMobile, '소리 검사는 데스크톱에서 한 번');
  const errors = collectErrors(page);
  const P = pieceOf('slow-afternoon-waltz');
  const chord = P.notes.filter((n) => n.hand === 1 && Math.abs(n.t - 124.345) < 0.01).map((n) => n.midi);
  expect(chord).toEqual([68, 72, 75]);
  // 곡 126.4초로 옮기자마자 왼손만으로 바꾸고, 1.2초 뒤 양손으로: 화음은 3초쯤 전에 시작해 130.06초까지 누르고 있다.
  // 재생이 시작된 걸 Playwright가 늦게 알아채 몇 초가 흘러 있을 수 있어, 자리 옮기기와 손 바꾸기를 페이지 안에서 한 번에 한다
  await enterVenue(page, 'slow-afternoon-waltz', 120);
  await page.evaluate((at) => new Promise((done) => {
    const seek = document.querySelector('#venue .v-seek');
    seek.value = String(at);
    seek.dispatchEvent(new Event('change'));
    const b = (v) => document.querySelector(`#venue .v-ctrls button[data-c="hand"][data-v="${v}"]`);
    b('left').click();
    setTimeout(() => (b('both').click(), done()), 1200);
  }), 126.4 + LEAD);
  const { starts, marks } = await page.evaluate(() => ({ starts: window.__starts, marks: window.__marks }));
  expect(marks.map((m) => m.v)).toEqual(['left', 'both']);
  const song = seconds(marks[1].now) - LEAD;
  expect(song).toBeGreaterThan(124.345 + 1.5);
  expect(song).toBeLessThan(130);
  expect(starts.slice(marks[1].before.starts, marks[1].after.starts)).toEqual(expect.arrayContaining(chord));
  expect(errors).toEqual([]);
});

// 따라 치기 캔버스에서 각 손 이름 바로 앞에 칠한 색상표와 글자의 실제 위치를 기록한다.
function trackLegend(canvas) {
  const g = canvas.getContext('2d');
  const { clearRect, fill, fillText } = g;
  let swatch;
  g.clearRect = function (...args) {
    canvas.legend = [];
    clearRect.apply(this, args);
  };
  g.fill = function (...args) {
    swatch = { color: this.fillStyle, alpha: this.globalAlpha };
    fill.apply(this, args);
  };
  g.fillText = function (label, x, ...args) {
    if (label === '왼손' || label === '오른손') {
      canvas.legend.push({ label, x, ...swatch });
    }
    fillText.call(this, label, x, ...args);
  };
}

async function expectLegend(roll, hand) {
  await expect(async () => {
    const entries = await roll.evaluate((c) => c.legend.slice().sort((a, b) => a.x - b.x));
    expect(entries).toEqual([
      { label: '왼손', x: expect.any(Number), color: '#4fb3e8', alpha: expect.closeTo(hand === 'right' ? 0.35 : 1) },
      { label: '오른손', x: expect.any(Number), color: '#f2a94e', alpha: expect.closeTo(hand === 'left' ? 0.35 : 1) },
    ]);
    expect(entries[0].x).toBeLessThan(entries[1].x);
  }).toPass({ timeout: 5000 });
}

test('일시정지 중 손을 바꾸면 따라 치기 카메라와 범례가 선택한 손에 맞게 바뀐다', async ({ page, isMobile }) => {
  test.skip(isMobile, '데스크톱에서 한 번');
  const errors = collectErrors(page);
  const venue = await enterVenue(page, 'la-lampe', 40);
  await expect(venue.locator('.v-ctrls button[data-c="hand"]')).toHaveText(['양손', '왼손', '오른손']);
  const b = (c, v) => venue.locator(`.v-ctrls button[data-c="${c}"][data-v="${v}"]`);
  const roll = page.locator('#venue .pr-roll');
  await roll.evaluate(trackLegend);
  const shot = () => roll.evaluate((c) => c.toDataURL());
  await b('camera', 'follow').click();
  await page.waitForTimeout(1500);
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  await page.waitForTimeout(300);
  const before = await shot();
  await expectLegend(roll, 'both');
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await b('hand', 'left').click();
  await page.waitForTimeout(600);
  const switched = await shot();
  await expectLegend(roll, 'left');
  expect(switched, '손을 바꾼 그림').not.toBe(before);
  // 다른 시점에 갔다가 돌아오면 따라 치기가 지금 손에 맞춰 처음부터 자리를 잡는다: 멈춘 채 바꾼 뒤의 그림이 그것과 같아야 한다
  await b('camera', 'auto').click();
  await page.waitForTimeout(300);
  await b('camera', 'follow').click();
  await page.waitForTimeout(600);
  expect(await shot(), '새로 자리 잡은 구도').toBe(switched);
  await b('hand', 'right').click();
  await expectLegend(roll, 'right');
  expect(errors).toEqual([]);
});

test('휴대폰: 옆으로 넘기는 리모컨 줄에서 손을 고르면 따라 치기가 그 손만 또렷이', async ({ page, isMobile }) => {
  test.skip(!isMobile, '좁은 화면에서 한 번');
  const errors = collectErrors(page);
  const venue = await enterVenue(page, 'la-lampe', 40);
  await expect(venue.locator('.v-ctrls button[data-c="hand"]')).toHaveText(['양손', '왼손', '오른손']);
  const btn = (c, v) => venue.locator(`.v-ctrls button[data-c="${c}"][data-v="${v}"]`);
  await btn('camera', 'follow').click();
  await btn('hand', 'left').click();
  await expect(btn('hand', 'left')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn('hand', 'both')).toHaveAttribute('aria-pressed', 'false');
  // 고른 버튼은 줄을 넘겨 화면 안에 들어와 있다
  const vw = page.viewportSize().width;
  const box = await btn('hand', 'left').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);
  await expect(venue.locator('.v-status')).toContainText('왼손만');
  // 따라 치기 화면(음표 캔버스)이 보인다
  await expect(page.locator('#venue .pr-roll')).toBeVisible();
  expect(errors).toEqual([]);
});
