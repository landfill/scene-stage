// 피아노 독주회 곡별 연출 대본(#144) 검증:
// 1. 악보 자동 분석과 기본 대본(비가 그친 복도 vs 셈여림·쐐기가 단출한 저녁 종소리)
// 2. 〈비가 그친 복도〉의 마디 단위 컷 정렬(25마디 절정·29마디 코다 57.273초·33마디 감속 65.455초)과 물러남
// 3. 결정성 및 순차 재생 vs 중간 탐색 일치
// 4. 연주자 몸통·고개 표현의 셈여림 반응
// 5. 데스크톱 가로·휴대폰 세로(390×844) 모든 큐에서 연주자와 건반이 화면 안에 드는지
// 6. 브라우저에서 ?q=low 저품질 분기, 순차/탐색 전환, 따라 치기·표지 시점 유지
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  analyzeScore,
  cameraForCue,
  compileDirection,
  cueAt,
  DEFAULT_EXPRESSION,
  defaultDirection,
  handCenterAt,
  legacyShotPose,
} from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { KEY_TOP, keyX, WL, WW } from '../src/works/piano-recital/piano.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const LEAD = 3.2;
const PIANIST_AT = new Vector3(-0.03, 0, 0.44);
const STAGE_CENTER = new Vector3(0, 0.75, 0);

function loadPiece(slug) {
  return readPiece(
    JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url), 'utf8')),
  );
}

/** 3D 점이 카메라 화면 안에 드는지 NDC 좌표로 투영 */
function projectPoint(cam, pt) {
  const v = pt.clone().project(cam);
  return {
    x: v.x,
    y: v.y,
    z: v.z,
    inside: Math.abs(v.x) <= 0.96 && Math.abs(v.y) <= 0.96 && v.z >= -1 && v.z <= 1,
  };
}

/** 뼈의 로컬 +y 방향(척추·머리 축)에서 앞으로 숙인 각(rad) */
function forwardPitch(bone) {
  const dir = new Vector3(0, 1, 0).applyQuaternion(bone.quaternion);
  // 연주자는 -z(건반)를 보므로 -z 성분이 클수록 앞으로 숙인다
  return Math.atan2(-dir.z, dir.y);
}

test.describe('곡별 연출 대본 규칙·구도·표현', { tag: '@unit' }, () => {
  test('비가 그친 복도 자동 분석·큐 병합·29마디 코다(57.273s)·33마디 감속(65.455s) 물러남', ({ isMobile }) => {
    test.skip(isMobile, '순수 데이터·수학 검증은 데스크톱에서 한 번');
    const slug = 'after-the-rain-corridor';
    const piece = loadPiece(slug);
    const stage = STAGING[slug];

    // 원 악보 기준 시각 확인
    expect(piece.bars[24]).toBeCloseTo(49.091, 3); // 25마디 크레셴도
    expect(piece.bars[25]).toBeCloseTo(51.136, 3); // 26마디 mp 최고음
    expect(piece.bars[28]).toBeCloseTo(57.273, 3); // 29마디 코다
    expect(piece.bars[32]).toBeCloseTo(65.455, 3); // 33마디 감속 시작

    // 1) 자동 기본 대본만으로도 절정(25마디)과 감속(33마디)을 찾는다
    const auto = defaultDirection(piece, stage);
    expect(auto.analysis.introEndBar).toBe(4);
    expect(auto.analysis.peakBar).toBe(26);
    expect(auto.analysis.climaxBar).toBe(25);
    expect(auto.analysis.ritardandoBar).toBe(33);
    expect(auto.cues.find((c) => c.bar === 25)?.role).toBe('climax');
    expect(auto.cues.find((c) => c.bar === 33)?.role).toBe('ritardando');

    // 2) 곡별 소수 마디 지정이 병합된 최종 대본 확인
    const dir = compileDirection(piece, stage);
    expect(dir.scripted).toBe(true);
    const byBar = new Map(dir.cues.map((c) => [c.bar, c]));
    expect(byBar.get(1)).toMatchObject({ shot: 'hero', role: 'intro', move: 'push', start: 0 });
    expect(byBar.get(9)).toMatchObject({ shot: 'low', move: 'pan' });
    expect(byBar.get(13)).toMatchObject({ shot: 'overhead', move: 'pan' });
    expect(byBar.get(25)).toMatchObject({ shot: 'hands', role: 'climax', move: 'push' });
    expect(byBar.get(27)).toMatchObject({ shot: 'profile', role: 'climax', move: 'pull' });
    expect(byBar.get(29)).toMatchObject({ shot: 'hero', role: 'coda', move: 'pull' });
    expect(byBar.get(29).start).toBeCloseTo(57.273, 3);
    expect(byBar.get(33)).toMatchObject({ shot: 'hero', role: 'ritardando', move: 'pull' });
    expect(byBar.get(33).start).toBeCloseTo(65.455, 3);

    // 3) 29마디 코다 전환(넓은 구도 + 물러남 시작)과 33마디 감속(이어지며 더 멀리 물러남)
    const distAt = (m, aspect = 16 / 9) => {
      const { cue, u } = cueAt(dir.cues, m);
      return cameraForCue(cue, u, aspect, handCenterAt(piece, m), false).p.distanceTo(STAGE_CENTER);
    };
    const poseAt = (m, aspect = 16 / 9) => {
      const { cue, u } = cueAt(dir.cues, m);
      return cameraForCue(cue, u, aspect, handCenterAt(piece, m), false);
    };

    // 28마디 끝(친밀한 profile) → 29마디 코다 시작(57.273s)에서 넓은 구도로 전환
    expect(distAt(57.273)).toBeGreaterThan(distAt(56.5) + 1.0);
    // 29~32마디 코다 동안 서서히 물러난다
    expect(distAt(65.0)).toBeGreaterThan(distAt(57.5) + 0.35);
    // 32마디 끝 → 33마디 감속 시작(65.455s) 경계는 일반 모드·동작 줄이기 모두 끊김 없이 이어진다
    expect(poseAt(65.454).p.distanceTo(poseAt(65.456).p)).toBeLessThan(0.02);
    const reducedPoseAt = (m, aspect = 1440 / 900) => {
      const { cue, u } = cueAt(dir.cues, m);
      return cameraForCue(cue, u, aspect, handCenterAt(piece, m), true);
    };
    const rBefore = reducedPoseAt(65.454);
    const rAfter = reducedPoseAt(65.456);
    expect(rBefore.p.distanceTo(rAfter.p)).toBeLessThan(1e-6);
    expect(rBefore.t.distanceTo(rAfter.t)).toBeLessThan(1e-6);
    expect(rBefore.fov).toBeCloseTo(rAfter.fov, 6);
    // 33~36마디 감속 동안 확연히 더 물러난다
    expect(distAt(75.0)).toBeGreaterThan(distAt(65.5) + 1.1);
    expect(distAt(71.0)).toBeGreaterThan(distAt(66.0) + 0.4);
    // 마지막 음 뒤(꼬리)에도 기존처럼 u=0.5로 튀지 않고 멀리 물러난 자리에 머문다
    expect(poseAt(75.476).p.distanceTo(poseAt(77.5).p)).toBeLessThan(0.01);

    // 기존 고정 방식과 나란히 비교: 코다·감속 끝에서 새 대본이 확실히 멀리 물러난다
    const legacy = compileDirection(piece, { shots: stage.shots, cutBars: stage.cutBars, cutFrom: stage.cutFrom });
    expect(legacy.scripted).toBe(false);
    const legacyEndDist = cameraForCue(
      cueAt(legacy.cues, 74).cue,
      cueAt(legacy.cues, 74).u,
      16 / 9,
      handCenterAt(piece, 74),
      false,
    ).p.distanceTo(STAGE_CENTER);
    expect(distAt(74)).toBeGreaterThan(legacyEndDist + 1.0);

    // 현재 측면 표지 구도(#155)는 연주 연출과 무관하게 고정한다.
    expect(stage.cover).toEqual({ at: 54, p: [3.8, 1.45, 0.2], t: [0, 0.71, 0.15], fov: 34 });
  });

  test('기억의 거리 자동 분석·큐 병합·41마디 절정(114.577s)·48마디 감속(133.301s)·49마디 코다(136.634s) 물러남', ({ isMobile }) => {
    test.skip(isMobile, '순수 데이터·수학 검증은 데스크톱에서 한 번');
    const slug = 'la-rue-des-souvenirs';
    const piece = loadPiece(slug);
    const stage = STAGING[slug];

    // 원 악보 단락 시작 시각 확인
    expect(piece.bars[4]).toBeCloseTo(11.908, 3); // 5마디 [A]
    expect(piece.bars[16]).toBeCloseTo(46.216, 3); // 17마디 [B]
    expect(piece.bars[40]).toBeCloseTo(114.577, 3); // 41마디 [Climax] f
    expect(piece.bars[47]).toBeCloseTo(133.301, 3); // 48마디 rit.
    expect(piece.bars[48]).toBeCloseTo(136.634, 3); // 49마디 [Coda] Più lento

    // 1) 자동 기본 분석이 48마디 감속과 큰 셈여림 폭을 감지한다
    const auto = defaultDirection(piece, stage);
    expect(auto.analysis.introEndBar).toBe(4);
    expect(auto.analysis.ritardandoBar).toBe(48);
    expect(auto.analysis.dynamicRange).toBeGreaterThan(0.6);

    // 2) 원 악보 단락이 병합된 최종 대본 확인
    const dir = compileDirection(piece, stage);
    expect(dir.scripted).toBe(true);
    const byBar = new Map(dir.cues.map((c) => [c.bar, c]));
    expect(byBar.get(1)).toMatchObject({ shot: 'hero', role: 'intro', move: 'push', start: 0 });
    expect(byBar.get(5)).toMatchObject({ shot: 'low', move: 'pan' });
    expect(byBar.get(17)).toMatchObject({ shot: 'hands', move: 'pan' });
    expect(byBar.get(25)).toMatchObject({ shot: 'overhead', move: 'pan' });
    expect(byBar.get(33)).toMatchObject({ shot: 'lid', move: 'push' });
    expect(byBar.get(37)).toMatchObject({ shot: 'profile', move: 'push' });
    expect(byBar.get(41)).toMatchObject({ shot: 'hands', role: 'climax', move: 'push' });
    expect(byBar.get(41).start).toBeCloseTo(114.577, 3);
    expect(byBar.get(43)).toMatchObject({ shot: 'hero', role: 'climax', move: 'pull' });
    expect(byBar.get(45)).toMatchObject({ shot: 'profile', role: 'climax', move: 'pull' });
    expect(byBar.get(48)).toMatchObject({ shot: 'hero', role: 'ritardando', move: 'pull' });
    expect(byBar.get(48).start).toBeCloseTo(133.301, 3);
    expect(byBar.get(49)).toMatchObject({ shot: 'hero', role: 'coda', move: 'pull' });
    expect(byBar.get(49).start).toBeCloseTo(136.634, 3);

    // 3) 48마디 감속 → 49마디 코다 물러남(일반·동작 줄이기 경계 연속 + 꼬리 유지)
    const distAt = (m, aspect = 16 / 9) => {
      const { cue, u } = cueAt(dir.cues, m);
      return cameraForCue(cue, u, aspect, handCenterAt(piece, m), false).p.distanceTo(STAGE_CENTER);
    };
    const poseAt = (m, aspect = 16 / 9, reducedMotion = false) => {
      const { cue, u } = cueAt(dir.cues, m);
      return cameraForCue(cue, u, aspect, handCenterAt(piece, m), reducedMotion);
    };

    // 47마디 끝(친밀한 profile) → 48마디 감속(133.301s)에서 넓은 구도로 전환
    expect(distAt(133.301)).toBeGreaterThan(distAt(132.5) + 1.0);
    // 48마디 끝 → 49마디 코다(136.634s) 경계는 일반·동작 줄이기 모두 끊김 없이 이어진다
    expect(poseAt(136.633).p.distanceTo(poseAt(136.635).p)).toBeLessThan(0.02);
    const rBefore = poseAt(136.633, 1440 / 900, true);
    const rAfter = poseAt(136.635, 1440 / 900, true);
    expect(rBefore.p.distanceTo(rAfter.p)).toBeLessThan(1e-6);
    expect(rBefore.t.distanceTo(rAfter.t)).toBeLessThan(1e-6);
    expect(rBefore.fov).toBeCloseTo(rAfter.fov, 6);
    // 49~52마디 코다 동안 확연히 더 물러나고, 마지막 화음 뒤 꼬리에서도 튀지 않는다
    expect(distAt(151.5)).toBeGreaterThan(distAt(136.7) + 1.1);
    expect(poseAt(152.355).p.distanceTo(poseAt(154.0).p)).toBeLessThan(0.01);

    // 기존 고정 방식과 비교: 코다 끝에서 새 대본이 확실히 멀리 물러난다
    const legacy = compileDirection(piece, { shots: stage.shots, cutBars: stage.cutBars, cutFrom: stage.cutFrom });
    expect(legacy.scripted).toBe(false);
    const legacyEndDist = cameraForCue(
      cueAt(legacy.cues, 150).cue,
      cueAt(legacy.cues, 150).u,
      16 / 9,
      handCenterAt(piece, 150),
      false,
    ).p.distanceTo(STAGE_CENTER);
    expect(distAt(150)).toBeGreaterThan(legacyEndDist + 1.0);

    // 표지 구도(scripts/piano-covers.mjs)는 기존 고정 시점을 그대로 유지한다
    expect(stage.cover).toEqual({ at: 118, p: [1.65, 1.02, 0.95], t: [0.0, 0.98, 0.3], fov: 40 });
  });

  test('연속 프레임 튐 방지(1440×900, 60Hz): 건반 시점과 같은 컷 안에서 중앙 건반 가로 이동량이 작다', ({ isMobile }) => {
    test.skip(isMobile, '투영 프레임 이동량 검사는 데스크톱에서 한 번');
    const W = 1440,
      H = 900;
    const aspect = W / H;
    const cam = new PerspectiveCamera(40, aspect, 0.05, 80);
    const centerKey = new Vector3(0, KEY_TOP, -0.04);
    const screenX = (pose) => {
      cam.position.copy(pose.p);
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
      cam.lookAt(pose.t);
      cam.updateMatrixWorld(true);
      return ((centerKey.clone().project(cam).x + 1) * 0.5) * W;
    };

    // 1) 느린 오후의 왈츠 '건반' 시점 전 구간(특히 55.250→55.267s)
    const waltz = loadPiece('slow-afternoon-waltz');
    let maxWaltzDx = 0;
    let prevX = null;
    for (let f = 0; f <= Math.ceil(waltz.length * 60); f++) {
      const m = f / 60;
      const x = screenX(legacyShotPose('hands', 0.5, aspect, handCenterAt(waltz, m), false));
      if (prevX !== null) maxWaltzDx = Math.max(maxWaltzDx, Math.abs(x - prevX));
      prevX = x;
    }
    const waltzSpotDx = Math.abs(
      screenX(legacyShotPose('hands', 0.5, aspect, handCenterAt(waltz, 55.267), false)) -
        screenX(legacyShotPose('hands', 0.5, aspect, handCenterAt(waltz, 55.25), false)),
    );
    expect(waltzSpotDx, '느린 오후의 왈츠 55.250→55.267s 중앙 건반 이동(px)').toBeLessThan(8);
    expect(maxWaltzDx, '느린 오후의 왈츠 전 구간 최대 이동(px)').toBeLessThan(8);

    // 2) 모든 곡 연출 모드: 같은 컷 안 + 이어지는 연속 시점 경계(일반·동작 줄이기)
    for (const slug of Object.keys(STAGING)) {
      const piece = loadPiece(slug);
      const dir = compileDirection(piece, STAGING[slug]);
      expect(dir.scripted, slug).toBe(true);
      for (const reducedMotion of [false, true]) {
        let maxDx = 0;
        let prev = null;
        for (let f = 0; f <= Math.ceil(piece.length * 60); f++) {
          const m = f / 60;
          const { cue, u } = cueAt(dir.cues, m);
          const x = screenX(cameraForCue(cue, u, aspect, handCenterAt(piece, m), reducedMotion));
          // 같은 컷 안이거나, 이어지는 같은 시점(코다·감속 hero) 경계는 한 프레임에 튀지 않아야 한다
          if (prev && (prev.bar === cue.bar || prev.shot === cue.shot)) {
            maxDx = Math.max(maxDx, Math.abs(x - prev.x));
          }
          prev = { bar: cue.bar, shot: cue.shot, x };
        }
        expect(maxDx, `${slug}(reducedMotion=${reducedMotion}) 같은 컷/연속 시점 최대 이동(px)`).toBeLessThan(10);
      }
    }

    // 3) 추적이 멈추는 회귀 방지: 음역이 크게 다른 두 타건 사이에서 목표 방향으로 이동하고, 조회 순서가 달라도 위치가 같다
    const leap = readPiece({
      id: 901,
      title: 'hand-follow-leap',
      duration: 8,
      meter: '4/4',
      bars: [0, 2, 4, 6],
      notes: [
        [36, 1.0, 1.0, 0],
        [48, 1.0, 1.0, 1],
        [72, 4.0, 1.0, 0],
        [84, 4.0, 1.0, 1],
      ],
      dyn: [[0, 0.62]],
      wedges: [],
    });
    const lowGoal = (keyX(36) + keyX(48)) / 2;
    const highGoal = (keyX(72) + keyX(84)) / 2;
    const times = [1.5, 2.5, 3.8, 4.2, 5.5];
    const forward = times.map((m) => handCenterAt(leap, m));
    const reversed = [...times].reverse().map((m) => handCenterAt(leap, m)).reverse();
    expect(forward).toEqual(reversed);
    expect(forward[1]).toBeLessThan(lowGoal + 0.08);
    expect(forward[3]).toBeGreaterThan(forward[2] + 0.05);
    expect(forward[4]).toBeGreaterThan(highGoal - 0.08);
    expect(legacyShotPose('hands', 0.5, aspect, forward[4], false).p.x).toBeGreaterThan(
      legacyShotPose('hands', 0.5, aspect, forward[1], false).p.x + 0.3,
    );
  });

  test("'건반' 시점은 반복 반주에서 서 있고, 친 건반을 화면 가장자리 5% 안에 둔다", ({ isMobile }) => {
    test.skip(isMobile, '투영 검사는 데스크톱에서 가로·세로 비율을 함께 잰다');
    const centerKey = new Vector3(0, KEY_TOP, -0.04);
    const corner = new Vector3();
    // main의 세로 '건반' 시점에서 친 건반이 가장자리 5% 띠에 들던 비율. 곡마다 이보다 낮아야 한다(새 곡은 12%).
    const MAIN_PORTRAIT_EDGE = {
      'window-light': 0.0766,
      'sunlight-in-the-fold': 0.0637,
      'la-lampe': 0.089,
      'evening-chorale': 0.0154,
      'slow-afternoon-waltz': 0.0402,
      'la-rue-des-souvenirs': 0.1461,
      'after-the-rain-corridor': 0.0376,
      'valse-en-re-mineur': 0.0802,
      'christmas-for-three': 0.0583, // 601개 타건 중 35개
    };
    // 박자마다 왕복하던 main(2초 창 폭 중앙값 2.5~5.5%, 0.5% 넘는 방향 바뀜 분당 21~76회)과 구별되는 문턱
    const reversals = (xs, h) => {
      let n = 0,
        dir = 0,
        hi = xs[0],
        lo = xs[0];
      for (const x of xs) {
        if (dir === 0) {
          hi = Math.max(hi, x);
          lo = Math.min(lo, x);
          if (hi - x > h) [dir, lo] = [-1, x];
          else if (x - lo > h) [dir, hi] = [1, x];
        } else if (dir === 1) {
          if (x > hi) hi = x;
          else if (hi - x > h) [n, dir, lo] = [n + 1, -1, x];
        } else if (x < lo) lo = x;
        else if (x - lo > h) [n, dir, hi] = [n + 1, 1, x];
      }
      return n;
    };
    for (const slug of Object.keys(STAGING)) {
      const piece = loadPiece(slug);
      const last = Math.max(...piece.notes.map((n) => n.t + n.d));
      for (const [label, aspect] of [
        ['1440x900', 1440 / 900],
        ['390x844', 390 / 844],
      ]) {
        const cam = new PerspectiveCamera(40, aspect, 0.05, 80);
        const place = (m) => {
          const pose = legacyShotPose('hands', 0.5, aspect, handCenterAt(piece, m), false);
          cam.position.copy(pose.p);
          cam.fov = pose.fov;
          cam.updateProjectionMatrix();
          cam.lookAt(pose.t);
          cam.updateMatrixWorld(true);
        };
        const xs = [];
        for (let f = 0; f <= Math.ceil(last * 60); f++) {
          place(f / 60);
          xs.push((centerKey.clone().project(cam).x + 1) / 2);
        }
        const ranges = [];
        for (let i = 0; i + 120 <= xs.length; i += 30) {
          const win = xs.slice(i, i + 120);
          ranges.push(Math.max(...win) - Math.min(...win));
        }
        ranges.sort((a, b) => a - b);
        const median = ranges[Math.floor(ranges.length / 2)];
        const perMinute = reversals(xs, 0.005) / (xs.length / 3600);
        expect(median, `${slug} ${label} 2초 창 화면 x 폭 중앙값`).toBeLessThan(0.015);
        expect(perMinute, `${slug} ${label} 화면 폭 0.5% 넘는 방향 바뀜/분`).toBeLessThan(15);

        // 친 순간 그 건반의 네 모서리가 화면 가장자리 5% 띠에 드는 비율: 가로는 0.5% 이하(main 0~0.8%), 세로는 main보다 낮게
        let out = 0;
        for (const n of piece.notes) {
          place(n.t);
          let edge = 0;
          for (const dx of [-WW / 2, WW / 2])
            for (const z of [-WL, 0]) {
              corner.set(keyX(n.midi) + dx, KEY_TOP, z).project(cam);
              edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y));
            }
          if (edge > 0.9) out++;
        }
        const ceiling = aspect < 1 ? (MAIN_PORTRAIT_EDGE[slug] ?? 0.12) : 0.005;
        expect(out / piece.notes.length, `${slug} ${label} 가장자리 5% 띠의 타건 비율`).toBeLessThanOrEqual(ceiling);
      }
    }

    // 〈느린 오후의 왈츠〉 17~19마디: 베이스와 화음을 오가는 반주에서도 겨누는 자리가 서 있다(main은 10cm를 오갔다)
    const waltz = loadPiece('slow-afternoon-waltz');
    const held = [];
    for (let m = waltz.bars[16]; m < waltz.bars[19]; m += 1 / 60) held.push(handCenterAt(waltz, m));
    expect(Math.max(...held) - Math.min(...held), '왈츠 17~19마디 손 중심 변화(m)').toBeLessThan(0.005);
  });

  test('저녁 종소리처럼 셈여림·쐐기가 단출한 곡은 억지 절정을 만들지 않고, 소수 마디 지정과 기존 호환을 지킨다', ({ isMobile }) => {
    test.skip(isMobile, '순수 데이터 검증은 데스크톱에서 한 번');
    const piece = loadPiece('evening-chorale');
    const stage = STAGING['evening-chorale'];

    // 셈여림 표지 1개·쐐기 없음 → 자동 판별은 절정/리타르단도를 비워 두고 프레이즈 컷만 둔다
    const analysis = analyzeScore(piece, stage);
    expect(analysis.dynamicRange).toBeLessThan(0.05);
    expect(analysis.climaxBar).toBeNull();
    expect(analysis.ritardandoBar).toBeNull();

    const auto = defaultDirection(piece, stage);
    expect(auto.cues.some((c) => c.role === 'climax')).toBe(false);
    expect(auto.cues.some((c) => c.role === 'ritardando')).toBe(false);
    expect(auto.cues.length).toBeGreaterThanOrEqual(4);

    // 자동 분석과 별개로 대본이 지정한 9마디 얼굴과 13마디 코다를 따른다.
    const current = compileDirection(piece, stage);
    expect(current.scripted).toBe(true);
    expect(current.cues.find(c => c.bar === 9)).toMatchObject({ shot: 'profile', role: 'climax', start: piece.bars[8] });
    expect(current.cues.find(c => c.bar === 13)).toMatchObject({ shot: 'hero', role: 'coda', start: piece.bars[12] });
    expect(current.cues.some(c => c.role === 'ritardando')).toBe(false);

    // 대본을 제거한 경우에는 기존 고정 규칙 유지
    const legacy = compileDirection(piece, { ...stage, direction: undefined });
    expect(legacy.scripted).toBe(false);
    expect(legacy.cues.every(c => c.legacy)).toBe(true);

    // 나중에 몇 마디만 지정하면 자동 기본값 위에 그대로 얹힌다
    const withOverride = compileDirection(piece, {
      ...stage,
      direction: { cues: [{ bar: 13, shot: 'hero', move: 'pull', role: 'coda' }] },
    });
    expect(withOverride.scripted).toBe(true);
    expect(withOverride.cues.find((c) => c.bar === 13)).toMatchObject({ shot: 'hero', role: 'coda', move: 'pull' });
  });

  test('결정성: 여러 번 컴파일해도, 순차 재생과 중간 탐색으로 같은 마디에 들어가도 같은 구도·자세가 나온다', ({ isMobile }) => {
    test.skip(isMobile, '순수 결정성 검증은 데스크톱에서 한 번');
    const piece = loadPiece('after-the-rain-corridor');
    const stage = STAGING['after-the-rain-corridor'];
    const dirA = compileDirection(piece, stage);
    const dirB = compileDirection(piece, stage);
    expect(dirA.cues).toEqual(dirB.cues);
    expect(dirA.expression).toEqual(dirB.expression);

    // 임의 시각·단락 시작 시각에서 순차 조회와 즉시 탐색 조회가 비트 단위로 같다
    for (const m of [-1.5, 0, 8.182, 18.5, 28.0, 49.091, 51.5, 57.273, 65.455, 73.0]) {
      const a = cueAt(dirA.cues, m);
      const b = cueAt(dirB.cues, m);
      expect(a).toEqual(b);
      const pa = cameraForCue(a.cue, a.u, 16 / 9, handCenterAt(piece, m), false);
      const pb = cameraForCue(b.cue, b.u, 16 / 9, handCenterAt(piece, m), false);
      expect(pa.p.distanceTo(pb.p)).toBeLessThan(1e-9);
      expect(pa.t.distanceTo(pb.t)).toBeLessThan(1e-9);
      expect(pa.fov).toBe(pb.fov);
    }

    // 연주자 몸통·고개·팔꿈치: 60Hz 순차 재생 후 57.273s(코다)와 즉시 탐색 비교
    const seq = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, dirA.expression);
    const jumped = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, dirA.expression);
    seq.root.position.copy(PIANIST_AT);
    jumped.root.position.copy(PIANIST_AT);
    // 55s → 57.273s 순차 진행
    for (let t = 55; t <= 57.273 + 1e-6; t += 1 / 60) seq.update(t, 1 / 60, 0, 1);
    seq.update(57.273, 1 / 60, 0, 1);
    // 즉시 57.273s로 탐색
    jumped.update(57.273, 1 / 60, 0, 1);
    seq.root.updateMatrixWorld(true);
    jumped.root.updateMatrixWorld(true);
    for (const bone of ['chest', 'head']) {
      const a = seq.root.getObjectByName(bone).getWorldPosition(new Vector3());
      const b = jumped.root.getObjectByName(bone).getWorldPosition(new Vector3());
      expect(a.distanceTo(b), bone).toBeLessThan(1e-6);
    }
    seq.dispose();
    jumped.dispose();
  });

  test('비가 그친 복도 연주자 표현: 크레셴도·절정(mp)과 여린 끝맺음(pp·ppp)에서 몸통 숙임과 고개 각도가 뚜렷이 달라진다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '몸짓 수치 검증은 데스크톱에서 한 번');
    const piece = loadPiece('after-the-rain-corridor');
    const stage = STAGING['after-the-rain-corridor'];
    const expr = compileDirection(piece, stage).expression;

    const measure = (expression) => {
      const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, expression);
      man.root.position.copy(PIANIST_AT);
      const sample = (t) => {
        man.update(t, 1 / 60, 0, 1);
        return {
          chest: forwardPitch(man.root.getObjectByName('chest')),
          head: forwardPitch(man.root.getObjectByName('head')),
          level: piece.level(t),
        };
      };
      // 25마디 크레셴도 한가운데(50.2s), 26마디 mp 절정(51.8s), 33마디 pp 감속(66.5s), 36마디 ppp 끝화음(73.5s)
      const out = {
        cresc: sample(50.2),
        peak: sample(51.8),
        pp: sample(66.5),
        ppp: sample(73.5),
      };
      man.dispose();
      return out;
    };

    const scripted = measure(expr);
    const baseline = measure(DEFAULT_EXPRESSION);

    // 셈여림 확인: 절정(mp) > pp > ppp
    expect(scripted.peak.level).toBeGreaterThan(0.7);
    expect(scripted.ppp.level).toBeLessThan(0.4);

    // 크레셴도·절정에서 상체가 여린 끝맺음(ppp)보다 뚜렷하게 앞으로 기운다
    expect(scripted.cresc.chest - scripted.ppp.chest).toBeGreaterThan(0.035);
    expect(scripted.peak.chest - scripted.ppp.chest).toBeGreaterThan(0.025);
    // 여린 끝맺음(ppp)에서 고개가 절정(mp)보다 깊게 숙여진다
    expect(scripted.ppp.head - scripted.peak.head).toBeGreaterThan(0.08);
    expect(scripted.pp.head - scripted.peak.head).toBeGreaterThan(0.03);

    // 기존 기본 규칙보다 셈여림에 따른 몸짓 대비가 확실히 커졌다
    const scriptedChestSpread = scripted.cresc.chest - scripted.ppp.chest;
    const baselineChestSpread = baseline.cresc.chest - baseline.ppp.chest;
    expect(scriptedChestSpread).toBeGreaterThan(baselineChestSpread * 2);

    const scriptedHeadSpread = scripted.ppp.head - scripted.peak.head;
    const baselineHeadSpread = baseline.ppp.head - baseline.peak.head;
    expect(scriptedHeadSpread).toBeGreaterThan(baselineHeadSpread + 0.06);
  });

  test('기억의 거리 연주자 표현·결정성: 41마디 절정(f)과 51마디 morendo(pp)의 몸통·고개 대비와 순차/탐색 일치', ({
    isMobile,
  }) => {
    test.skip(isMobile, '몸짓·결정성 수치 검증은 데스크톱에서 한 번');
    const piece = loadPiece('la-rue-des-souvenirs');
    const stage = STAGING['la-rue-des-souvenirs'];
    const dir = compileDirection(piece, stage);

    const measure = (expression) => {
      const man = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, expression);
      man.root.position.copy(PIANIST_AT);
      const sample = (t) => {
        man.update(t, 1 / 60, 0, 1);
        return {
          chest: forwardPitch(man.root.getObjectByName('chest')),
          head: forwardPitch(man.root.getObjectByName('head')),
          level: piece.level(t),
        };
      };
      const out = { climax: sample(115.5), coda: sample(145.5) };
      man.dispose();
      return out;
    };

    const scripted = measure(dir.expression);
    const baseline = measure(DEFAULT_EXPRESSION);
    expect(scripted.climax.level).toBeGreaterThan(1.0);
    expect(scripted.coda.level).toBeLessThan(0.55);
    expect(scripted.climax.chest - scripted.coda.chest).toBeGreaterThan(0.05);
    expect(scripted.climax.chest - scripted.coda.chest).toBeGreaterThan((baseline.climax.chest - baseline.coda.chest) * 2);
    expect(scripted.coda.head - scripted.climax.head).toBeGreaterThan(0.05);
    expect(scripted.coda.head - scripted.climax.head).toBeGreaterThan(baseline.coda.head - baseline.climax.head + 0.05);

    // 순차 재생 vs 49마디 코다(136.634s) 즉시 탐색 결정성
    const seq = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, dir.expression);
    const jumped = new Pianist(stage.look, new Materials(), piece, false, undefined, undefined, dir.expression);
    seq.root.position.copy(PIANIST_AT);
    jumped.root.position.copy(PIANIST_AT);
    for (let t = 134; t <= 136.634 + 1e-6; t += 1 / 60) seq.update(t, 1 / 60, 0, 1);
    seq.update(136.634, 1 / 60, 0, 1);
    jumped.update(136.634, 1 / 60, 0, 1);
    seq.root.updateMatrixWorld(true);
    jumped.root.updateMatrixWorld(true);
    for (const bone of ['chest', 'head']) {
      const a = seq.root.getObjectByName(bone).getWorldPosition(new Vector3());
      const b = jumped.root.getObjectByName(bone).getWorldPosition(new Vector3());
      expect(a.distanceTo(b), bone).toBeLessThan(1e-6);
    }
    seq.dispose();
    jumped.dispose();
  });

  test('모든 큐에서 가로(1440×900)와 휴대폰 세로(390×844) 모두 연주자와 건반이 화면 안에 든다', ({ isMobile }) => {
    test.skip(isMobile, '투영 검사는 데스크톱에서 가로·세로 비율을 함께 잰다');
    for (const slug of Object.keys(STAGING)) {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      const dir = compileDirection(piece, stage);
      const mats = new Materials();
      const man = new Pianist(stage.look, mats, piece, false, undefined, undefined, dir.expression, stage.comic);
      man.root.position.copy(PIANIST_AT);

      for (const [label, aspect] of [
        ['desktop 1440x900', 1440 / 900],
        ['mobile 390x844', 390 / 844],
      ]) {
        const cam = new PerspectiveCamera(40, aspect, 0.05, 80);
        for (const cue of dir.cues) {
          for (const u of [0, 0.5, 1]) {
            const m = cue.start + (cue.end - cue.start) * u;
            man.update(m, 1 / 60, 0, 1);
            man.root.updateMatrixWorld(true);
            const hx = handCenterAt(piece, m);
            const pose = cameraForCue(cue, u, aspect, hx, false);
            cam.position.copy(pose.p);
            cam.fov = pose.fov;
            cam.updateProjectionMatrix();
            cam.lookAt(pose.t);
            cam.updateMatrixWorld(true);

            // 연주자 대표 점: 손 클로즈업은 양손·손목, 나머지 구도는 상체·머리까지 확인
            const handL = man.root.getObjectByName('handL').getWorldPosition(new Vector3());
            const handR = man.root.getObjectByName('handR').getWorldPosition(new Vector3());
            const chest = man.root.getObjectByName('chest').getWorldPosition(new Vector3());
            const head = man.root.getObjectByName('head').getWorldPosition(new Vector3());
            const pianistPts = cue.shot === 'hands' ? [handL, handR] : [chest, head];
            const pianistVisible = pianistPts.some((pt) => projectPoint(cam, pt).inside);
            expect(pianistVisible, `${slug} ${label} bar ${cue.bar} (${cue.shot}, u=${u}) 연주자 화면 밖`).toBe(true);
            if (cue.shot !== 'hands') {
              expect(projectPoint(cam, chest).inside, `${slug} ${label} bar ${cue.bar} (${cue.shot}, u=${u}) 상체 화면 밖`).toBe(true);
            }

            // 건반 대표 점: 현재 손 중심 부근 건반과 건반 중앙 중 적어도 하나 이상이 화면 안에 든다
            const keyMid = new Vector3(hx, KEY_TOP, -0.04);
            const keyCenter = new Vector3(0, KEY_TOP, -0.04);
            const keyVisible = projectPoint(cam, keyMid).inside || projectPoint(cam, keyCenter).inside;
            expect(keyVisible, `${slug} ${label} bar ${cue.bar} (${cue.shot}, u=${u}) 건반 화면 밖`).toBe(true);
          }
        }
      }
      man.dispose();
      mats.dispose();
    }
  });
});

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function enterRecital(page, path) {
  await page.goto(path);
  await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  return venue;
}

test('브라우저: ?q=low 저품질 분기·순차/탐색 29마디 코다 일치·따라 치기 유지', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  // 28마디 후반(56.0s + LEAD = 59.2s)으로 들어가 순차 재생하며 29마디 코다(57.273s) 진입 확인
  const venue = await enterRecital(page, '/works/after-the-rain-corridor/play?q=low&npc=0&t=59');
  const pr = venue.locator('.pr');

  // ?q=low가 실제로 저품질 분기를 탄다(데스크톱·모바일 공통)
  await expect(pr).toHaveAttribute('data-quality', 'low');

  // 순차 재생으로 29마디 코다(57.273s + 3.2s = 60.473s)에 들어가면 hero / coda / 29마디로 전환
  await expect(pr).toHaveAttribute('data-cue-bar', '29', { timeout: 15_000 });
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'coda');

  // 일시정지 후 중간 탐색으로 25마디 절정(49.5 + 3.2) → 33마디 감속(66.0 + 3.2) → 다시 29마디 코다(58.0 + 3.2)
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const seekTo = async (songSec) => {
    await page.evaluate((val) => {
      const seek = document.querySelector('#venue .v-seek');
      seek.value = String(val);
      seek.dispatchEvent(new Event('change'));
    }, songSec + LEAD);
  };

  await seekTo(49.5);
  await expect(pr).toHaveAttribute('data-cue-bar', '25');
  await expect(pr).toHaveAttribute('data-shot', 'hands');
  await expect(pr).toHaveAttribute('data-cue-role', 'climax');

  await seekTo(53.72);
  await expect(pr).toHaveAttribute('data-cue-bar', '27');
  await expect(pr).toHaveAttribute('data-shot', 'profile');
  await expect(pr).toHaveAttribute('data-portrait', 'corridor');

  await seekTo(66.5);
  await expect(pr).toHaveAttribute('data-cue-bar', '33');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'ritardando');

  // 중간 탐색으로 29마디 코다에 다시 진입해도 순차 재생과 같은 컷·역할·마디
  await seekTo(58.0);
  await expect(pr).toHaveAttribute('data-cue-bar', '29');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'coda');

  // 따라 치기 시점은 기존대로 동작한다
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await venue.locator('.v-ctrls button[data-c="camera"][data-v="follow"]').click();
  await expect(pr).toHaveAttribute('data-shot', 'follow');
  await expect(venue.locator('.pr-roll')).toBeVisible();

  if (!isMobile) {
    // 수동 '객석' 시점으로 전환 후 오류 없는지 확인
    await venue.locator('.v-ctrls button[data-c="camera"][data-v="wide"]').click();
    await expect(pr).toHaveAttribute('data-shot', 'hero');
  }
  expect(errors).toEqual([]);
});

test('브라우저: 기억의 거리 ?q=low 저품질 분기·순차/탐색 49마디 코다 일치·41마디 절정·따라 치기 유지', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  // 48마디 감속 후반(135.3s + LEAD = 138.5s)으로 들어가 순차 재생하며 49마디 코다(136.634s) 진입 확인
  const venue = await enterRecital(page, '/works/la-rue-des-souvenirs/play?q=low&npc=0&t=138.5');
  const pr = venue.locator('.pr');

  await expect(pr).toHaveAttribute('data-quality', 'low');
  await expect(pr).toHaveAttribute('data-cue-bar', '49', { timeout: 15_000 });
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'coda');

  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const seekTo = async (songSec) => {
    await page.evaluate((val) => {
      const seek = document.querySelector('#venue .v-seek');
      seek.value = String(val);
      seek.dispatchEvent(new Event('change'));
    }, songSec + LEAD);
  };

  await seekTo(115.5);
  await expect(pr).toHaveAttribute('data-cue-bar', '41');
  await expect(pr).toHaveAttribute('data-shot', 'hands');
  await expect(pr).toHaveAttribute('data-cue-role', 'climax');

  await seekTo(121);
  await expect(pr).toHaveAttribute('data-cue-bar', '43');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'climax');

  await seekTo(126.3);
  await expect(pr).toHaveAttribute('data-cue-bar', '45');
  await expect(pr).toHaveAttribute('data-shot', 'profile');
  await expect(pr).toHaveAttribute('data-portrait', 'a');

  await seekTo(134.5);
  await expect(pr).toHaveAttribute('data-cue-bar', '48');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'ritardando');

  await seekTo(138.0);
  await expect(pr).toHaveAttribute('data-cue-bar', '49');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-cue-role', 'coda');

  await seekTo(153.45);
  await expect(pr).toHaveAttribute('data-cue-role', 'ending');
  await expect(pr).toHaveAttribute('data-shot', 'profile');
  await seekTo(154.4);
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await seekTo(153.45);
  await expect(pr).toHaveAttribute('data-shot', 'profile');

  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await venue.locator('.v-ctrls button[data-c="camera"][data-v="follow"]').click();
  await expect(pr).toHaveAttribute('data-shot', 'follow');
  await expect(venue.locator('.pr-roll')).toBeVisible();

  if (!isMobile) {
    await venue.locator('.v-ctrls button[data-c="camera"][data-v="wide"]').click();
    await expect(pr).toHaveAttribute('data-shot', 'hero');
  }
  expect(errors).toEqual([]);
});

test('브라우저: 느린 오후의 왈츠의 창가·나비·최고음·감속과 수동 건반 구도를 확인한다', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const quality = isMobile ? 'low' : 'high';
  const venue = await enterRecital(page, '/works/slow-afternoon-waltz/play?npc=0&q=' + quality);
  const pr = venue.locator('.pr');
  await expect(pr).toHaveAttribute('data-quality', quality);
  await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'paused');
  const seek = async (deckTime) => {
    await venue.locator('.v-seek').evaluate((el, time) => {
      el.value = String(time);
      el.dispatchEvent(new Event('change'));
    }, deckTime);
  };
  await seek(35 + LEAD);
  await expect(pr).toHaveAttribute('data-cue-bar', '21');
  await expect(pr).toHaveAttribute('data-shot', 'hero');
  await expect(pr).toHaveAttribute('data-portrait', 'waltz');
  for (const t of [41.9, 47.8, 42.12]) {
    await seek(t + LEAD);
    await expect(pr).toHaveAttribute('data-cue-bar', '29');
    await expect(pr).toHaveAttribute('data-shot', 'profile');
  }
  for (const [t, bar, shot, role] of [
    [98.35, 65, 'hands', 'climax'],
    [99.6, 69, 'profile', 'climax'],
    [112, 73, 'hero', 'coda'],
    [121, 81, 'hero', 'ritardando'],
  ]) {
    await seek(t + LEAD);
    await expect(pr).toHaveAttribute('data-cue-bar', String(bar));
    await expect(pr).toHaveAttribute('data-shot', shot);
    await expect(pr).toHaveAttribute('data-cue-role', role);
  }
  await seek(134 + LEAD);
  await expect(pr).toHaveAttribute('data-cue-role', 'ending');
  await venue.evaluate((v) => (v.dataset.ui = 'show'));
  await venue.locator('.v-ctrls button[data-c="camera"][data-v="hands"]').click();
  await expect(pr).toHaveAttribute('data-shot', 'hands');
  await seek(47.8 + LEAD);
  await expect(pr).toHaveAttribute('data-shot', 'hands');
  await seek(0.5);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(pr).toHaveAttribute('data-shot', 'hands');
  await expect(pr).not.toHaveAttribute('data-cue-role', 'ending');
  expect(errors).toEqual([]);
});
