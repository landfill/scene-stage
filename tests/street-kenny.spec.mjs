import { test, expect } from '@playwright/test';
import { SHOTS, nextStage, shotIndexAt } from '../src/works/kenny-g/director.js';

test('@unit Kenny G 첫 장면은 홀만 준비하고 다음 무대는 첫 등장 전에 한 번씩 준비한다', () => {
  const stages = { hall: true };
  expect(nextStage(0, 0, stages)).toBeUndefined();
  expect(nextStage(shotIndexAt(15), 15, stages)).toBe('drive');
  for (let t = 0; t < SHOTS.at(-1).t1; t += 0.25) {
    const idx = shotIndexAt(t);
    expect(stages[SHOTS[idx].stage], String(t)).toBe(true);
    const name = nextStage(idx, t, stages);
    if (name) {
      expect(stages[name]).toBeUndefined();
      stages[name] = true;
    }
  }
  expect(Object.keys(stages)).toHaveLength(8);
});

test('Kenny G 재입장은 같은 표본율의 완성된 소리만 재사용한다', async ({ page }) => {
  // 실제 합성 Worker와 Web Audio를 쓰되 브라우저가 검사 중 버퍼를 회수하지 않도록
  // 첫 번째 결과를 재진입이 끝날 때까지 보관한다.
  await page.route('**/kenny-probe', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.route(/\/kenny-probe\/(audio|song|synth|synth\.worker)\.js$/, route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ contentType: 'text/javascript', path: 'src/works/kenny-g/' + file });
  });
  await page.goto('/kenny-probe');
  const result = await page.evaluate(async () => {
    const { renderSong } = await import('/kenny-probe/audio.js');
    const first = renderSong();
    const head = await first.head;
    const { buffer } = await first.full;
    first.cancel();
    const again = renderSong();
    const reused = await again.head === buffer && (await again.full).buffer === buffer;
    const other = renderSong({ rate: 24000 });
    const otherHead = await other.head;
    other.cancel();
    return { reused, head: head.duration, length: buffer.duration, other: otherHead.sampleRate };
  });
  expect(result.reused).toBe(true);
  expect(result.head).toBe(24);
  expect(result.length).toBeGreaterThan(264);
  expect(result.other).toBe(24000);
});
