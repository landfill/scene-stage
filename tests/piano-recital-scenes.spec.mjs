import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { recitalScenes } from '../src/street/recital-scenes.ts';
import { compileDirection, cueAt } from '../src/works/piano-recital/direction.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { LEAD, TAIL } from '../src/works/piano-recital/stage-score.ts';

// 앞 컷에서 멈추지 않도록 일시정지 상태의 첫 프레임을 악보와 대조한다.
const sceneBars = {
  'christmas-for-three': [2, 29, 56],
  'valse-en-re-mineur': [9, 53, 63],
  'after-the-rain-corridor': [5, 9, 27],
  'slow-afternoon-waltz': [13, 29, 33],
  'la-lampe': [9, 28, 45],
  'evening-chorale': [5, 9, 13],
  'sunlight-in-the-fold': [5, 33, 35],
  'window-light': [9, 33, 35],
  'la-rue-des-souvenirs': [25, 43, 52],
};

test('곡마다 세 장면이 실제 재생 길이 안에서 시간순으로 해당 마디에 도착한다', () => {
  expect([...recitalScenes.keys()].sort()).toEqual(Object.keys(STAGING).sort());
  expect(recitalScenes.size).toBe(Object.keys(sceneBars).length);
  for (const [slug, bars] of Object.entries(sceneBars)) {
    const scenes = recitalScenes.get(slug);
    const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
    const { cues } = compileDirection(piece, STAGING[slug]);
    expect(scenes, slug).toHaveLength(3);
    expect(new Set(scenes.map(([, title]) => title.trim())).size, slug).toBe(3);
    for (const [i, [time, title]] of scenes.entries()) {
      expect(title, slug).toMatch(/[가-힣]/);
      expect(time, slug).toBeGreaterThan(i ? scenes[i - 1][0] : 0);
      expect(time, slug).toBeLessThan(LEAD + piece.length + TAIL);
      const m = time - LEAD;
      expect(piece.barAt(m) + 1, title).toBe(bars[i]);
      // 눈을 감는 얼굴과 나비의 착지는 마디 중간에 시점이 바뀐다.
      if (slug === 'la-lampe' && i === 1) expect(cueAt(cues, m).u, title).toBeGreaterThan(.74);
      if (slug === 'slow-afternoon-waltz' && i === 2) expect(cueAt(cues, m).u, title).toBeGreaterThanOrEqual(.52);
    }
  }
});

test('미리보기의 WebP 헤더와 파일 길이가 맞고 전체 크기가 512 KiB 미만이다', () => {
  let bytes = 0;
  for (const [slug, scenes] of recitalScenes) {
    for (const i of scenes.keys()) {
      const name = `${slug}-${i + 1}.webp`;
      const image = readFileSync(new URL(`../public/recital-scenes/${name}`, import.meta.url));
      expect(image.toString('ascii', 0, 4), name).toBe('RIFF');
      expect(image.readUInt32LE(4) + 8, name).toBe(image.length);
      expect(image.toString('ascii', 8, 16), name).toMatch(/^WEBPVP8[ LX]$/);
      bytes += image.length;
    }
  }
  expect(bytes).toBeLessThan(512 * 1024);
});
