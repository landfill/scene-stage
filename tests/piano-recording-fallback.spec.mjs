import { test, expect } from '@playwright/test';
import score from '../src/works/piano-recital/data/christmas-for-three.json' with { type: 'json' };

// 음원 로드가 끝나기 전에 조작 버튼이 만들어지는 실제 피아노홀 입장 경로를 확인한다.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...args);
    };
    window.recitalStarts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at, offset = 0) {
      // 거리의 반복 환경음도 임의 시각에서 시작한다. 피아노 표본의 조율 배율을 되돌려 악보 시각을 비교한다.
      if (this.buffer && !this.loop && offset > 0) {
        window.recitalStarts.push({ duration: this.buffer.duration, offset: offset / this.playbackRate.value });
      }
      return start.call(this, at, offset);
    };
  });
});

async function enter(page, phase = 'playing') {
  await page.goto('/works/christmas-for-three/play?q=low&npc=0&t=213.2');
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 20_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', phase, { timeout: 15_000 });
  return venue;
}

test('표본 한 개가 실패해도 원본으로 입장하고 한 손과 느린 재생만 제한한다', async ({ page }) => {
  await page.route('**/media/piano/60.mp3', r => r.fulfill({ status: 503 }));
  const venue = await enter(page);
  const option = (id, value) => venue.locator(`button[data-c="${id}"][data-v="${value}"]`);
  for (const [id, value] of [['speed', '0.75'], ['speed', '0.5'], ['hand', 'left'], ['hand', 'right']]) {
    await expect(option(id, value)).toBeDisabled();
  }
  for (const [id, value] of [['speed', '1'], ['hand', 'both']]) {
    await expect(option(id, value)).toBeEnabled();
    await expect(option(id, value)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(option('camera', 'follow')).toBeEnabled();
  const recordings = await page.evaluate(() => window.recitalStarts.filter(s => s.duration > 220));
  expect(recordings).toHaveLength(1);
  expect(recordings[0].offset).toBeCloseTo(210.35, 4);
});

test('MP3가 없을 때 3분 33.2초부터 마지막 화음의 다섯 건반이 이어진다', async ({ page }) => {
  await page.route('**/piano/christmas-for-three.mp3', r => r.fulfill({ status: 404 }));
  const venue = await enter(page);
  await expect(venue.locator('button[data-c="hand"][data-v="left"]')).toBeEnabled();
  const offsets = await page.evaluate(() => window.recitalStarts.filter(s => s.offset > 2).map(s => s.offset));
  expect(offsets).toHaveLength(5);
  score.notes.slice(-5).forEach(([, t], i) => expect(offsets[i]).toBeCloseTo(210 - t, 4));
});

test('MP3와 연습 표본이 모두 손상된 경우 무음 재생 대신 입장 오류를 표시한다', async ({ page }) => {
  const corrupt = r => r.fulfill({ contentType: 'audio/mpeg', body: 'invalid' });
  await page.route('**/piano/christmas-for-three.mp3', corrupt);
  await page.route('**/media/piano/60.mp3', corrupt);
  const venue = await enter(page, 'error');
  await expect(venue.locator('.v-over-line')).toHaveText('작품을 불러오지 못했습니다');
});
