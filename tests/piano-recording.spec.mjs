import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { LEAD } from '../src/works/piano-recital/stage-score.ts';

test('세 사람의 크리스마스 · 녹음과 연습용 표본은 같은 시각에 하나만 재생한다', async ({ page, isMobile }) => {
  test.skip(isMobile, '녹음 디코딩과 재생 시계는 데스크톱에서 한 번 확인');
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/works/piano-recital/audio.ts', import.meta.url))],
    bundle: true, format: 'iife', globalName: 'PianoAudio', write: false,
  });
  await page.route('**/__recording', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/__recording');
  await page.addScriptTag({ content: outputFiles[0].text });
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
    fallback.start(lead);
    fallback.dispose();
    return starts;
  }, { lead: LEAD, recording: STAGING['christmas-for-three'].recording });

  expect(result.map(s => s.long)).toEqual([true, true, false, true, false, true, true, false]);
  expect(result[0].at).toBeCloseTo(.05 + LEAD - .35, 5);
  for (const i of [1, 3, 5]) expect(result[i].offset).toBeCloseTo(2.05, 5);
  expect(result[6].offset).toBeCloseTo(6.35, 5);
});
