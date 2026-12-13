// 얼굴과 가슴 동작은 이전에 렌더링한 프레임과 관계없이 악보 시각만으로 재현된다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { compileDirection, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

function player(slug, high = false, comic = true) {
  const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
  const stage = STAGING[slug];
  const expression = compileDirection(piece, stage).expression;
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, high, undefined, undefined, expression, comic ? stage.comic : undefined);
  man.root.position.set(-0.03, 0, 0.44);
  const bone = name => man.root.getObjectByName(name);
  const at = (t, reducedMotion = false) => {
    man.update(t, 1 / 60, restAt(t, last, expression), visualPedalAt(piece, t, last), { reducedMotion });
    return new Vector3(0, 0, 1).applyQuaternion(bone('head').quaternion);
  };
  return { piece, last, bone, at, dispose() { man.dispose(); mats.dispose(); } };
}

test('기억의 거리에서 멀리 뻗는 손 쪽을 보며 첫 박을 미리 준비하고 탐색 후에도 자세가 같다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  const { piece, last, bone, at, dispose } = player('la-rue-des-souvenirs');
  let count = 0;
  for (let frame = 1; frame < last * 4; frame++) {
    const face = at(frame / 4);
    const reach = 0.4 * bone('handL').position.x + 0.6 * bone('handR').position.x - bone('head').position.x;
    if (Math.abs(reach) < 0.08) continue;
    expect(face.x * reach, '손과 얼굴이 같은 방향을 향해야 한다').toBeGreaterThan(0);
    count++;
  }
  expect(count).toBeGreaterThan(250);
  const beat = piece.bars[45];
  const pitch = Array.from({ length: 37 }, (_, k) => Math.asin(-at(beat + (k - 15) / 60).y) * 180 / Math.PI);
  expect(pitch[15] - pitch[0]).toBeGreaterThan(1);
  expect(Math.max(...pitch.slice(1).map((x, i) => Math.abs(x - pitch[i])))).toBeLessThan(0.5);
  const face = at(beat);
  at(2);
  expect(at(beat).distanceTo(face)).toBeLessThan(1e-7);
  dispose();
});

test('눈을 깜박일 때 아래쪽 홍채를 고정하고, 동작 줄이기에서는 준비 호흡과 깜박임을 생략한다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  // 기억의 거리 시안은 홍채 전체가 감기며 다른 인물은 아래쪽을 고정한다.
  for (const slug of Object.keys(STAGING).filter(key => key !== 'la-rue-des-souvenirs')) {
    const { at, last, bone, dispose } = player(slug);
    const eyes = bone('pianist-eyes').geometry.getAttribute('position');
    const height = t => { at(t); return bone('chest').position.y; };
    const peak = height(-1.62);
    at(-1.62, true);
    expect(peak - bone('chest').position.y, slug).toBeGreaterThan(0.007);
    at(-0.84, true);
    const open = eyes.array.slice();
    at(-0.84);
    const closed = eyes.array.slice();
    at(-0.875);
    let fixed = 0, moving = 0;
    for (let i = 1; i < open.length; i += 3) {
      if (open[i] - closed[i] < 0.0001) continue;
      if (eyes.array[i] === open[i]) fixed++;
      else moving++;
    }
    expect(fixed, slug).toBeGreaterThan(0);
    expect(moving, slug).toBeGreaterThan(0);
    at(last + 6);
    expect(eyes.array, slug).toEqual(closed);
    at(0);
    expect(eyes.array, slug).toEqual(open);
    dispose();
  }
});

test('일반 화풍의 머리카락은 헤어라인만 열리고 가는 가닥 끝까지 닫힌다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  for (const high of [false, true]) {
    const { bone, dispose } = player('window-light', high, false);
    const pos = bone('hair').geometry.getAttribute('position');
    // 비인덱스 메시에서 같은 위치의 변을 짝지으면 두피 덮개의 아래 테두리만 남는다.
    const edges = new Map();
    const id = i => [pos.getX(i), pos.getY(i), pos.getZ(i)].map(x => Math.round(x * 1e7)).join(',');
    for (let i = 0; i < pos.count; i += 3) {
      const v = [id(i), id(i + 1), id(i + 2)];
      for (let j = 0; j < 3; j++) {
        const edge = [v[j], v[(j + 1) % 3]].sort().join('/');
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
    expect([...edges.values()].filter(n => n !== 2)).toHaveLength(high ? 28 : 22);
    dispose();
  }
});
