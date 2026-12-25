import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { LEAD } from '../src/works/piano-recital/stage-score.ts';

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, '녹음 디코딩과 재생 시계는 데스크톱에서 한 번 확인');
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/works/piano-recital/audio.ts', import.meta.url))],
    bundle: true, format: 'iife', globalName: 'PianoAudio', write: false,
  });
  await page.route('**/__recording', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/__recording');
  await page.addScriptTag({ content: outputFiles[0].text });
});

test('세 사람의 크리스마스 · 녹음과 표본은 탐색한 시각부터 이어 재생한다', async ({ page }) => {
  const result = await page.evaluate(async ({ lead, recording }) => {
    const ac = new OfflineAudioContext(2, 48000, 48000);
    const starts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at, offset = 0) {
      starts.push({ at, offset, long: this.buffer.duration > 220 });
      return start.call(this, at, offset);
    };
    const piece = { notes: [{ midi: 60, t: 0, d: 4, hand: 0, v: .8, up: 4, ring: 4 }] };
    const load = async source => {
      const piano = new PianoAudio.Piano(ac, ac.destination, piece, lead, () => {}, 'grand', source);
      await piano.ready;
      return piano;
    };
    const piano = await load(recording);
    piano.start(0);
    piano.park(lead + 1.7);
    piano.pump();
    piano.setHands('left');
    piano.setHands('both');
    piano.setRate(.5);
    piano.setRate(1);
    piano.pause();
    piano.park(lead + 6);
    piano.start(piano.now());
    piano.dispose();
    const fallback = await load({ ...recording, url: 'data:audio/mpeg,invalid' });
    fallback.start(lead + 1.7);
    fallback.dispose();
    return starts;
  }, { lead: LEAD, recording: STAGING['christmas-for-three'].recording });

  expect(result.map(s => s.long)).toEqual([true, true, false, true, false, true, true, false]);
  expect(result[0].at).toBeCloseTo(.05 + LEAD - .35, 5);
  for (const i of [1, 3, 5]) expect(result[i].offset).toBeCloseTo(2.05, 5);
  expect(result[6].offset).toBeCloseTo(6.35, 5);
  expect(result[7].offset).toBeCloseTo(1.7, 5);
});

test('손과 빠르기를 바꾸면 페이드가 끝난 뒤 새 음원만 들린다', async ({ page }) => {
  const peaks = await page.evaluate(async () => {
    const rate = 48000;
    const ac = new OfflineAudioContext(2, rate * 1.25, rate);
    // 녹음은 왼쪽 채널, 표본은 오른쪽 채널에만 신호를 넣는다. 전환 동작과 출력 경로는 그대로 쓴다.
    const recording = { url: '/recording', leadIn: 0 };
    window.fetch = async url => new Response(Uint8Array.of(url === recording.url ? 0 : 1));
    ac.decodeAudioData = async bytes => {
      const buffer = ac.createBuffer(2, rate * 4, rate);
      buffer.getChannelData(new Uint8Array(bytes)[0]).fill(.1);
      return buffer;
    };
    const piece = { notes: [{ midi: 60, t: 0, d: 4, hand: 0, v: .8, up: 4, ring: 4 }] };
    const piano = new PianoAudio.Piano(ac, ac.destination, piece, 0, () => {}, 'grand-dry', recording);
    await piano.ready;
    piano.start(0);
    const changes = [
      () => piano.setHands('left'), () => piano.setHands('both'),
      () => piano.setRate(.5), () => piano.setRate(1),
    ];
    const stops = changes.map((change, i) => ac.suspend((i + 1) * .25).then(() => {
      change();
      return ac.resume();
    }));
    const [output] = await Promise.all([ac.startRendering(), ...stops]);
    piano.dispose();
    // 잔향을 끈 상태에서 전환 120~220ms 뒤의 두 채널을 각각 측정한다.
    return Array.from({ length: 5 }, (_, i) => [0, 1].map(channel => {
      const start = i * .25 + .12;
      const signal = output.getChannelData(channel).subarray(start * rate, (start + .1) * rate);
      return Math.max(...signal.map(Math.abs));
    }));
  });
  for (const [i, channels] of peaks.entries()) {
    expect(channels[i % 2], `${i}번째 구간 재생 음원`).toBeGreaterThan(.01);
    expect(channels[1 - i % 2], `${i}번째 구간 중복 음원`).toBeLessThan(1e-5);
  }
});
