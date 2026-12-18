import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { scoreLayout } from '../src/works/piano-recital/score-book.ts';

test('보면대는 일곱 곡의 모든 마디를 한 번씩 싣고 탐색해도 같은 두 쪽을 펼친다', { tag: '@unit' }, () => {
  for (const slug of Object.keys(STAGING)) {
    const raw = JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url)));
    const { starts, spreadAt } = scoreLayout(raw.bars.length);
    expect(starts[0], slug).toBe(0);
    expect(starts.at(-1), slug).toBe(raw.bars.length);
    expect((starts.length - 1) % 8, slug).toBe(0);
    for (let row = starts.length - 2; row >= 0; --row) {
      const end = starts[row + 1];
      expect([2, 3], slug).toContain(end - starts[row]);
      for (let bar = starts[row]; bar < end; bar++) expect(spreadAt(bar), slug).toBe(Math.floor(row / 8));
    }
    expect(spreadAt(0), slug).toBe(0);
  }
});
