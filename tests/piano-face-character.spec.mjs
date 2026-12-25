// 두상과 표정의 실제 정점 좌표를 검사한다. 브라우저나 GPU가 필요하지 않다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { compileDirection, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

function fixture(slug, high = false) {
  const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
  const stage = STAGING[slug];
  const expression = compileDirection(piece, stage).expression;
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const mats = new Materials();
  const man = new Pianist(stage.look, mats, piece, high, undefined, undefined, expression, stage.comic);
  man.root.position.set(-0.03, 0, 0.44);
  const geometry = name => man.root.getObjectByName(name).geometry;
  const vertices = name => geometry(name).getAttribute('position').array.slice();
  const at = (t, opts) => {
    man.update(t, 1 / 60, restAt(t, last, expression), visualPedalAt(piece, t, last), opts);
    return { eyes: vertices('pianist-eyes'), details: vertices('pianist-expression') };
  };
  return { piece, last, geometry, vertices, at, dispose() { man.dispose(); mats.dispose(); } };
}

// 얼굴 중심 아래 14~66mm를 2mm 간격으로 자르고 정면과 사선에서 보이는 외곽을 구한다.
function cheekProfile(face, angle) {
  const pos = face.attributes.position, index = face.index.array;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const project = i => 1000 * (cos * pos.getX(i) - sin * pos.getZ(i));
  const profile = Array(27).fill(-Infinity);
  for (let k = 0; k < index.length; k++) {
    const a = index[k], b = index[k % 3 === 2 ? k - 2 : k + 1];
    const top = -1000 * pos.getY(a), bottom = -1000 * pos.getY(b);
    // 인접한 삼각형에서 같은 변이 반대 방향으로 한 번 더 나온다.
    if (top >= bottom || bottom < 14 || top > 66) continue;
    const x = project(a), slope = (project(b) - x) / (bottom - top);
    for (let i = Math.max(0, Math.ceil((top - 14) / 2)); i < profile.length && 14 + 2*i <= bottom; i++) {
      profile[i] = Math.max(profile[i], x + slope * (14 + 2*i - top));
    }
  }
  return profile;
}

test('여덟 연주자의 볼이 광대와 턱 사이에서 움푹 꺼지지 않고 목과 하관의 비율이 유지된다', ({ isMobile }) => {
  test.skip(isMobile, '두 품질의 모델 좌표 검사');
  for (const [slug, { look }] of Object.entries(STAGING)) {
    for (const high of [false, true]) {
      const { geometry, dispose } = fixture(slug, high);
      try {
        const face = geometry('pianist-face'), neck = geometry('portrait-neck');
        const at = `${slug} high=${high}`;
        for (const degrees of [0, 22.5, 45]) {
          const edge = cheekProfile(face, degrees * Math.PI / 180);
          expect(edge.every(Number.isFinite), at).toBe(true);
          // 위아래 12mm 지점을 이은 선보다 가운데가 안으로 들어가면 오목한 볼이 된다.
          const dips = edge.slice(6, -6).map((x, i) => (edge[i] + edge[i + 12]) / 2 - x);
          expect(Math.max(...dips), at + ' ' + degrees + '°').toBeLessThan(0.1);
        }
        const slim = ['lamp', 'waltz', 'window', 'valse'].includes(look.portrait);
        // 표정 변형의 최대 변위까지 포함하는 경계 상자 대신 중립 자세의 턱끝을 잰다.
        const skin = face.attributes.position;
        let chin = -Infinity;
        for (let i = 0; i < skin.count; i++) chin = Math.max(chin, -1000 * skin.getY(i));
        expect(chin, at).toBeGreaterThan(slim ? 81 : 97);
        expect(chin, at).toBeLessThan(slim ? 91 : 106);
        // 목의 각 단면에서 UV의 시작점은 옆면의 가장 바깥쪽이다.
        const { position, uv } = neck.attributes;
        let width = Infinity;
        for (let i = 0; i < uv.count; i++) {
          if (uv.getX(i) === 0) width = Math.min(width, 2000 * Math.abs(position.getX(i)));
        }
        expect(width, at).toBeGreaterThan(slim ? 63 : 90);
        expect(width, at).toBeLessThan(slim ? 75 : 100);
      } finally {
        dispose();
      }
    }
  }
});

function motion(a, b, minY, maxY) {
  let max = 0;
  for (let i = 1; i < a.length; i += 3) {
    if (a[i] < minY || a[i] > maxY) continue;
    max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}

test('여덟 연주자의 얼굴과 머리카락이 구별되고 눈썹·입술은 악구와 들숨에 따라 움직인다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  const jaws = new Set(), fringes = new Set(), hairstyles = new Set();
  for (const slug of Object.keys(STAGING)) {
    const { piece, vertices, at, dispose } = fixture(slug);
    const face = vertices('pianist-face');
    const hair = vertices('hair');
    expect(face.every(Number.isFinite) && hair.every(Number.isFinite), slug).toBe(true);
    // 얼굴 너비와 턱 높이, 앞머리 좌표를 색과 무관하게 비교한다.
    let chin = Infinity, width = 0, fringe = Infinity, crown = -Infinity, hem = Infinity;
    for (let i = 1; i < face.length; i += 3) {
      chin = Math.min(chin, face[i]);
      if (face[i] < -0.07) width = Math.max(width, face[i - 1]);
    }
    for (let i = 2; i < hair.length; i += 3) {
      fringe = Math.min(fringe, hair[i]);
      crown = Math.max(crown, hair[i - 1]);
      hem = Math.min(hem, hair[i - 1]);
    }
    jaws.add([chin.toFixed(4), width.toFixed(4)].join('/'));
    fringes.add(fringe.toFixed(5));
    hairstyles.add([fringe, crown, hem].map(x => x.toFixed(5)).join('/'));
    const calm = at(0);
    const inhale = at(-1.14);
    const middle = at(piece.bars[3] + 0.1);
    expect(motion(calm.details, inhale.details, 0.015, 0.04), slug).toBeGreaterThan(0.002);
    expect(motion(calm.details, inhale.details, -0.08, -0.04), slug).toBeGreaterThan(0.001);
    expect(middle.eyes.every(Number.isFinite) && middle.details.every(Number.isFinite), slug).toBe(true);
    at(0);
    const seek = at(piece.bars[3] + 0.1);
    expect(middle.details.every((x, i) => x === seek.details[i]), slug).toBe(true);
    expect(middle.eyes.every((x, i) => x === seek.eyes[i]), slug).toBe(true);
    dispose();
  }
  expect(jaws.size).toBe(8);
  expect(hairstyles.size).toBe(8);
  expect(fringes.size).toBeGreaterThanOrEqual(7);
});

test('절정과 여운의 표정을 구분하고 입퇴장·동작 줄이기·따라 치기에서 눈꺼풀을 복원한다', ({ isMobile }) => {
  test.skip(isMobile, '모델 좌표 검사');
  const { last, at, dispose } = fixture('after-the-rain-corridor');
  const neutral = at(0);
  const closed = at(-0.84);
  const effort = at(50.5);
  const bow = at(last + 3.6, { ceremony: true });
  expect(motion(effort.details, bow.details, 0.015, 0.04)).toBeGreaterThan(0.003);
  expect(motion(effort.details, bow.details, -0.08, -0.04)).toBeGreaterThan(0.001);
  expect(motion(closed.eyes, bow.eyes, 0, 0.03)).toBeGreaterThan(0.003);
  expect(at(-2.95, { ceremony: true }).eyes).toEqual(neutral.eyes);
  for (const opts of [{ plain: true }, { reducedMotion: true }]) {
    expect(at(50.5, opts)).toEqual(neutral);
    expect(at(last + 1.5, { ...opts, ceremony: true })).toEqual(neutral);
    expect(at(-2.95, opts)).toEqual(neutral);
  }
  dispose();
});
