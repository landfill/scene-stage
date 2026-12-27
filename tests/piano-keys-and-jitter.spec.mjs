// 피아노 독주회 공통 개선(#151 흑건반 단일 테이퍼 프리즘, #152 타건 시 손가락 떨림 제거) 회귀 검증
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { Vector3 } from 'three';
import { digits } from '../src/works/piano-recital/hand-mesh.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import {
  BL,
  BW,
  KEY_TOP,
  WL,
  autoKeyPressure,
  buildBlackKeyGeometry,
  keySurface,
} from '../src/works/piano-recital/piano.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const PIANIST_AT = new Vector3(-0.03, 0, 0.44);

function loadPiece(slug) {
  return readPiece(
    JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url), 'utf8')),
  );
}

test.describe('피아노 독주회 공통: 흑건반 단일 테이퍼 구조(#151) · 타건 떨림 제거(#152)', () => {
  test('#151 흑건반은 2층 계단 단차가 없는 단일 테이퍼 프리즘(12삼각형·바깥쪽 법선·접촉 치수 호환)이다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '지오메트리 단위 검증은 데스크톱에서 한 번');
    const g = buildBlackKeyGeometry();
    g.computeBoundingBox();
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    expect(pos.count).toBe(36);
    expect(norm.count).toBe(36);

    const center = g.boundingBox.getCenter(new Vector3());
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3(),
      e1 = new Vector3(),
      e2 = new Vector3(),
      fn = new Vector3(),
      cen = new Vector3();

    let outward = 0,
      inward = 0,
      midShelf = 0,
      frontSlopes = 0,
      sideSlopes = 0,
      nonFinite = 0;

    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      fn.crossVectors(e1, e2);
      cen.copy(a).add(b).add(c).divideScalar(3);
      if (fn.dot(cen.clone().sub(center)) > 0) outward++;
      else inward++;
      fn.normalize();
      // 옛 2층 박스 구조의 중간 수평 턱(y ≈ 0.012, +Y 법선)이 없어야 한다
      if (fn.y > 0.99 && cen.y > 0.001 && cen.y < 0.017) midShelf++;
      // 앞 경사면(+Z, +Y)과 양 옆 경사면(±X, +Y)이 존재해야 한다
      if (fn.z > 0.9 && fn.y > 0.15) frontSlopes++;
      if (Math.abs(fn.x) > 0.9 && fn.y > 0.04) sideSlopes++;
      for (let k = 0; k < 3; k++) {
        if (
          !Number.isFinite(norm.getX(i + k)) ||
          !Number.isFinite(norm.getY(i + k)) ||
          !Number.isFinite(norm.getZ(i + k))
        ) {
          nonFinite++;
        }
      }
    }
    expect(outward).toBe(12);
    expect(inward).toBe(0);
    expect(midShelf, '중간 수평 계단 턱 면 수').toBe(0);
    expect(frontSlopes, '앞 경사면 삼각형 수').toBe(2);
    expect(sideSlopes, '좌우 테이퍼 옆면 삼각형 수').toBe(4);
    expect(nonFinite).toBe(0);

    // 기존 keySurface(0.018)·손끝 접촉 판정(BW*0.41, z=-0.059..-0.150)·하단 폭(BW)과 정확히 호환
    expect(g.boundingBox.min.x).toBeCloseTo(-BW / 2, 6);
    expect(g.boundingBox.max.x).toBeCloseTo(BW / 2, 6);
    expect(g.boundingBox.min.y).toBeCloseTo(0, 6);
    expect(g.boundingBox.max.y).toBeCloseTo(0.018, 6);
    expect(g.boundingBox.min.z).toBeCloseTo(-WL, 6);
    expect(g.boundingBox.max.z).toBeCloseTo(-(WL - BL), 6);

    let topMaxX = 0,
      topMaxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0.017) {
        topMaxX = Math.max(topMaxX, Math.abs(pos.getX(i)));
        topMaxZ = Math.max(topMaxZ, pos.getZ(i));
      }
    }
    expect(topMaxX).toBeCloseTo(BW * 0.41, 6);
    expect(topMaxZ).toBeCloseTo(-(WL - BL) - 0.004, 6);
    g.dispose();

    // piano.ts가 옛 2층 mergeGeometries 대신 buildBlackKeyGeometry를 사용하는지 확인
    const src = readFileSync(new URL('../src/works/piano-recital/piano.ts', import.meta.url), 'utf8');
    expect(src).toContain('const bGeo = buildBlackKeyGeometry()');
    expect(src).not.toContain('mergeGeometries');
  });

  test('#152 대표 타건 떨림 구간(유지 튐·타건 직전 후퇴·건반 앞 추락·결정성)이 해소됐다', ({ isMobile }) => {
    test.skip(isMobile, '손가락 궤적 정밀 검증은 데스크톱에서 한 번');

    const traceFinger = (slug, hand, finger, t0, t1) => {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      const man = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      man.root.position.copy(PIANIST_AT);
      const seg = digits[hand ? 'R' : 'L'][finger].segments[2];
      const bone = man.root.getObjectByName(seg.name);
      const pts = [];
      for (let t = t0; t <= t1 + 1e-6; t += 1 / 60) {
        man.update(t, 1 / 60, 0, 1);
        man.root.updateMatrixWorld(true);
        pts.push(new Vector3(0, seg.length, 0).applyMatrix4(bone.matrixWorld));
      }
      man.dispose();
      let maxStepMm = 0,
        maxRevMm = 0;
      for (let k = 1; k < pts.length; k++) {
        const v = pts[k].clone().sub(pts[k - 1]);
        maxStepMm = Math.max(maxStepMm, v.length() * 1000);
        if (k >= 2) {
          const pv = pts[k - 1].clone().sub(pts[k - 2]);
          if (v.dot(pv) < 0) maxRevMm = Math.max(maxRevMm, Math.min(v.length(), pv.length()) * 1000);
        }
      }
      return { pts, maxStepMm, maxRevMm };
    };

    // 1) la-lampe 200.76..200.86s 유지 중 단일 프레임 9.5mm 왕복 튐 → 0.5mm 미만
    const lampe = traceFinger('la-lampe', 1, 2, 200.76, 200.86);
    expect(lampe.maxStepMm, 'la-lampe 유지 구간 최대 이동(mm)').toBeLessThan(0.5);
    expect(lampe.maxRevMm, 'la-lampe 유지 구간 왕복 떨림(mm)').toBeLessThan(0.3);

    // 2) sunlight-in-the-fold 45.70..45.88s 유지 중 16.1mm 왕복 튐 → 1.0mm 미만
    const sunlight = traceFinger('sunlight-in-the-fold', 1, 2, 45.7, 45.88);
    expect(sunlight.maxStepMm, 'sunlight 유지 구간 최대 이동(mm)').toBeLessThan(1.0);
    expect(sunlight.maxRevMm, 'sunlight 유지 구간 왕복 떨림(mm)').toBeLessThan(0.5);

    // 3) after-the-rain-corridor 4.78..5.07s & 72.48..72.75s 유지 중 15.5mm·9.3mm 튐 → 1.0mm 미만
    const rainA = traceFinger('after-the-rain-corridor', 0, 1, 4.78, 5.07);
    expect(rainA.maxStepMm, '비가 그친 복도 4.8s 유지 최대 이동(mm)').toBeLessThan(1.0);
    const rainB = traceFinger('after-the-rain-corridor', 1, 3, 72.48, 72.75);
    expect(rainB.maxStepMm, '비가 그친 복도 72.5s 유지 최대 이동(mm)').toBeLessThan(1.0);

    // 4) la-rue-des-souvenirs 47.33..47.42s 타건 직전 38.1mm 후퇴·복귀 튐 해소(건반 앞쪽으로 튕기지 않음)
    const souvStrike = traceFinger('la-rue-des-souvenirs', 1, 2, 47.33, 47.42);
    for (const pt of souvStrike.pts) {
      expect(pt.z, '타건 직전 손끝이 건반 앞끝 쪽으로 튕기지 않아야 함').toBeLessThan(-0.025);
    }
    const souvHold = traceFinger('la-rue-des-souvenirs', 1, 2, 47.367, 47.43);
    expect(souvHold.maxRevMm, '기억의 거리 유지 구간 왕복 떨림(mm)').toBeLessThan(1.5);

    // 5) la-rue-des-souvenirs 65.10..65.20s 자유 소지 건반 앞 레일 아래(y=683.9mm) 추락 해소
    const souvSlip = traceFinger('la-rue-des-souvenirs', 0, 4, 65.1, 65.2);
    for (const pt of souvSlip.pts) {
      expect(pt.y, '자유 손가락이 건반 앞 레일 아래로 떨어지지 않아야 함').toBeGreaterThanOrEqual(KEY_TOP - 0.008);
    }

    // 6) window-light 159.40..159.47s 타건 직전 16.8mm 상하 펄럭임 해소
    const winPre = traceFinger('window-light', 1, 3, 159.4, 159.47);
    expect(winPre.maxRevMm, '창가에 접어 둔 햇살 타건 직전 왕복 펄럭임(mm)').toBeLessThan(3.0);

    // 6-b) slow-afternoon-waltz 28.433~28.533s G#3 타건 준비 중 왼손 엄지 핑퐁(+14/-14mm·-14.8/+17.9mm) 없음
    const waltzThumbPre = traceFinger('slow-afternoon-waltz', 0, 0, 28.433333333333334, 28.5);
    expect(waltzThumbPre.maxStepMm, '느린 오후의 왈츠 28.433~28.500s 엄지 준비 급변 없음(mm)').toBeLessThan(1.0);
    const waltzThumb = traceFinger('slow-afternoon-waltz', 0, 0, 28.433333333333334, 28.533333333333335);
    expect(waltzThumb.maxRevMm, '느린 오후의 왈츠 28.433~28.533s 엄지 준비 왕복 없음(mm)').toBeLessThan(1.0);

    // 6-b1) slow-afternoon-waltz 엄지 해제 연속 구간(해제 직후 → 압력 0 → 목표 소멸 이후까지):
    // 107.600~107.683s 좌우 왕복(-25.7/+19.3mm) 및 86.233~86.333s 상하 반등(-14.4/+13.7mm) 없음
    const waltzRelA = traceFinger('slow-afternoon-waltz', 0, 0, 107.61666666666666, 107.65);
    expect(waltzRelA.pts[1].distanceTo(waltzRelA.pts[0]) * 1000, '느린 오후의 왈츠 107.633s 엄지 해제 이동(mm)').toBeLessThan(
      12.0,
    );
    expect(waltzRelA.maxRevMm, '느린 오후의 왈츠 107.617~107.650s 엄지 해제 방향 반전 없음(mm)').toBeLessThan(1.0);
    const waltzRelAFull = traceFinger('slow-afternoon-waltz', 0, 0, 107.6, 107.68333333333334);
    expect(waltzRelAFull.maxRevMm, '느린 오후의 왈츠 107.600~107.683s 해제 전 구간 왕복(mm)').toBeLessThan(8.0);
    const waltzRelB = traceFinger('slow-afternoon-waltz', 0, 0, 86.25, 86.28333333333333);
    expect(waltzRelB.pts[2].distanceTo(waltzRelB.pts[1]) * 1000, '느린 오후의 왈츠 86.283s 엄지 해제 반등 없음(mm)').toBeLessThan(
      5.0,
    );
    expect((waltzRelB.pts[2].y - waltzRelB.pts[1].y) * 1000, '느린 오후의 왈츠 86.283s 수직 반등 없음(mm)').toBeLessThan(3.0);
    const waltzRelBFull = traceFinger('slow-afternoon-waltz', 0, 0, 86.23333333333333, 86.33333333333333);
    expect(waltzRelBFull.maxStepMm, '느린 오후의 왈츠 86.233~86.333s 해제 전 구간 최대 이동(mm)').toBeLessThan(15.0);
    expect(waltzRelBFull.maxRevMm, '느린 오후의 왈츠 86.233~86.333s 해제 전 구간 왕복 없음(mm)').toBeLessThan(1.0);

    // 6-b2) la-rue-des-souvenirs 122.450~122.517s A4 타건 준비 중 오른손 엄지 53.6mm 왕복(+47/-34mm) 없음
    const souvThumb = traceFinger('la-rue-des-souvenirs', 1, 0, 122.45, 122.51666666666667);
    expect(souvThumb.maxStepMm, '기억의 거리 122.45~122.52s 엄지 준비 최대 이동(mm)').toBeLessThan(12.0);
    expect(souvThumb.maxRevMm, '기억의 거리 122.45~122.52s 엄지 준비 왕복(mm)').toBeLessThan(2.0);
    for (let k = 1; k < souvThumb.pts.length; k++) {
      expect((souvThumb.pts[k].z - souvThumb.pts[k - 1].z) * 1000, '엄지 준비 깊이 방향 후퇴 없음(mm)').toBeGreaterThan(
        -1.0,
      );
    }

    // 6-b2-1) 〈창가의 등불〉: 쉬는 손가락과 셈여림(#210)을 처음 넣었을 때 가장 크게 튀던 자유 손가락 네 구간.
    // 손목이 들리며 엄지가 되돌아오고(8.0mm), 옆 손가락이 떨어지거나 흑건반을 피하는 순간 한꺼번에 내려갔다 올라왔다(5.8~6.8mm).
    for (const [hand, finger, t0, t1] of [
      [1, 0, 52.5, 52.6],
      [1, 2, 102.55, 102.6],
      [1, 2, 109.58333333333333, 109.63333333333334],
      [0, 3, 111.98333333333333, 112.05],
    ]) {
      const lamp = traceFinger('la-lampe', hand, finger, t0, t1);
      expect(lamp.maxRevMm, `창가의 등불 ${'LR'[hand]}${finger} ${t0.toFixed(3)}s 자유 손가락 왕복(mm)`).toBeLessThan(5.0);
    }

    // 6-b3) la-rue-des-souvenirs 엄지 해제 끝(압력 0 → 마지막 해제 프레임 → 목표 소멸) 연속 검증:
    // E4(132.950~133.050s) 33.0/27.9mm 왕복 및 D5(119.017~119.133s) 건반 앞끝 이탈(z=+8.3mm) 후 35.6mm 급복귀 없음
    const souvRelE4 = traceFinger('la-rue-des-souvenirs', 1, 0, 132.95, 133.05);
    expect(souvRelE4.maxStepMm, '기억의 거리 E4 해제 전 구간 최대 이동(mm)').toBeLessThan(15.0);
    expect(souvRelE4.maxRevMm, '기억의 거리 E4 해제 전 구간 왕복(mm)').toBeLessThan(4.0);
    // 133.000(idx=3) → 133.017(idx=4, w=0.0027) → 133.033(idx=5, no-tip)
    expect(souvRelE4.pts[4].distanceTo(souvRelE4.pts[3]) * 1000, '기억의 거리 133.017s 마지막 해제 프레임 이동(mm)').toBeLessThan(
      8.0,
    );
    expect(souvRelE4.pts[5].distanceTo(souvRelE4.pts[4]) * 1000, '기억의 거리 133.033s 해제 목표 소멸 프레임 이동(mm)').toBeLessThan(
      8.0,
    );
    const souvRelD5 = traceFinger('la-rue-des-souvenirs', 1, 0, 119.01666666666667, 119.13333333333334);
    expect(souvRelD5.maxStepMm, '기억의 거리 D5 해제 전 구간 최대 이동(mm)').toBeLessThan(22.0);
    expect(souvRelD5.maxRevMm, '기억의 거리 D5 해제 전 구간 왕복(mm)').toBeLessThan(2.0);
    for (let k = 2; k < souvRelD5.pts.length; k++) {
      expect(souvRelD5.pts[k].z, `기억의 거리 D5 해제 프레임 ${k} 건반 앞끝 이탈 금지`).toBeLessThan(0);
    }

    // 6-c) la-lampe 99.283~99.367s 화음 유지 중 자유 오른손 중지(R2) 15.5mm 반복 왕복 없음
    const lampeIdleR2 = traceFinger('la-lampe', 1, 2, 99.28333333333333, 99.36666666666666);
    expect(lampeIdleR2.maxStepMm, '창가의 등불 99.3s 자유 중지 최대 이동(mm)').toBeLessThan(5.0);
    expect(lampeIdleR2.maxRevMm, '창가의 등불 99.3s 자유 중지 왕복(mm)').toBeLessThan(4.0);

    // 7) 순차 재생 vs 중간 탐색 결정성: 7곡 전체(검수 4곡 + 자동 3곡)에서 순차 경로를 정확히 1프레임 전에 멈춘 뒤
    // 목표 시각을 단 한 번 호출해 양손 손목 + 10개 손끝 전부를 비교한다(〈창가의 등불〉 90.883초·〈기억의 거리〉 111.333초 포함).
    for (const [slug, tJump] of [
      ['la-rue-des-souvenirs', 111.33333333333333],
      ['la-rue-des-souvenirs', 119.08333333333333],
      ['la-rue-des-souvenirs', 133.01666666666668],
      ['la-rue-des-souvenirs', 47.36666666666667],
      ['la-rue-des-souvenirs', 56.63],
      ['after-the-rain-corridor', 22.4],
      ['slow-afternoon-waltz', 101.06666666666667],
      ['la-lampe', 90.88333333333334],
      ['la-lampe', 200.81],
      ['window-light', 87.2],
      ['sunlight-in-the-fold', 45.8],
      ['evening-chorale', 32.6],
    ]) {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      const seq = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      const solo = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      seq.root.position.copy(PIANIST_AT);
      solo.root.position.copy(PIANIST_AT);
      const dt = 1 / 60;
      for (let k = 30; k >= 1; k--) seq.update(tJump - k * dt, dt, 0, 1);
      seq.update(tJump, dt, 0, 1);
      solo.update(tJump, dt, 0, 1);
      seq.root.updateMatrixWorld(true);
      solo.root.updateMatrixWorld(true);
      for (const boneName of ['handL', 'handR']) {
        const a = seq.root.getObjectByName(boneName).getWorldPosition(new Vector3());
        const b = solo.root.getObjectByName(boneName).getWorldPosition(new Vector3());
        expect(a.distanceTo(b), `${slug}@${tJump.toFixed(3)} ${boneName} 결정성`).toBeLessThan(1e-6);
      }
      for (const side of ['L', 'R']) {
        for (let i = 0; i < 5; i++) {
          const seg = digits[side][i].segments[2];
          const a = new Vector3(0, seg.length, 0).applyMatrix4(seq.root.getObjectByName(seg.name).matrixWorld);
          const b = new Vector3(0, seg.length, 0).applyMatrix4(solo.root.getObjectByName(seg.name).matrixWorld);
          expect(a.distanceTo(b), `${slug}@${tJump.toFixed(3)} ${side}${i} 손끝 결정성`).toBeLessThan(1e-6);
        }
      }
      seq.dispose();
      solo.dispose();
    }
  });

  test('#152 자동 운지 타건·해제 경계에서 손끝이 움직이는 건반 표면(autoKeyPressure)을 따라 연속적으로 이동한다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '자동 운지 타건·해제 경계 정밀 검증은 데스크톱에서 한 번');
    const dt = 1 / 60;
    const tipWorld = (man, hand, finger) => {
      const seg = digits[hand ? 'R' : 'L'][finger].segments[2];
      return new Vector3(0, seg.length, 0).applyMatrix4(man.root.getObjectByName(seg.name).matrixWorld);
    };

    // 1) 〈기억의 거리〉 56.630초 A4 해제: 40ms 상승 중인 건반 표면을 따라 부드럽게 올라와야 한다(9.84mm 급상승 금지)
    {
      const piece = loadPiece('la-rue-des-souvenirs');
      const stage = STAGING['la-rue-des-souvenirs'];
      const man = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      man.root.position.copy(PIANIST_AT);
      const a4 = piece.notes.find((n) => n.hand === 1 && n.finger === 1 && n.midi === 69 && Math.abs(n.up - 56.63) < 0.02);
      expect(a4).toBeDefined();
      for (const [t0, t1] of [
        [56.613, 56.63],
        [56.61666666666667, 56.63333333333333],
      ]) {
        man.update(t0, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const p0 = tipWorld(man, 1, 1);
        const k0 = keySurface(a4.midi, p0.z, autoKeyPressure(a4, t0));
        man.update(t1, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const p1 = tipWorld(man, 1, 1);
        const k1 = keySurface(a4.midi, p1.z, autoKeyPressure(a4, t1));
        const dTipY = (p1.y - p0.y) * 1000;
        const dKeyY = (k1 - k0) * 1000;
        expect(dKeyY, `A4 해제 건반 상승(${t1.toFixed(3)}s)`).toBeGreaterThan(0.5);
        expect(dTipY, `A4 해제 손끝 상승(${t1.toFixed(3)}s)`).toBeLessThan(3.0);
        expect(Math.abs(dTipY - dKeyY), `A4 해제 손끝-건반 수직 오차(${t1.toFixed(3)}s)`).toBeLessThan(1.0);
      }

      // 2) 〈기억의 거리〉 47.333→47.350→47.367초 C5 타건 경계: 건반 하강과 함께 단조 하강하며 z 후퇴가 없어야 한다
      const c5 = piece.notes.find((n) => n.hand === 1 && n.finger === 2 && n.midi === 72 && Math.abs(n.t - 47.353) < 0.02);
      expect(c5).toBeDefined();
      const strikePts = [];
      for (const t of [47.333333333333336, 47.35, 47.36666666666667]) {
        man.update(t, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const pt = tipWorld(man, 1, 2);
        const ky = keySurface(c5.midi, pt.z, autoKeyPressure(c5, t));
        expect(pt.y, `C5 타건 경계 손끝이 건반 위(${t.toFixed(3)}s)`).toBeGreaterThan(ky);
        expect(pt.z, `C5 타건 경계 건반 앞쪽 튐 없음(${t.toFixed(3)}s)`).toBeLessThan(-0.025);
        strikePts.push(pt);
      }
      expect(strikePts[1].y).toBeLessThan(strikePts[0].y);
      expect(strikePts[2].y).toBeLessThan(strikePts[1].y);
      expect(strikePts[2].distanceTo(strikePts[1]) * 1000).toBeLessThan(5.0);

      // 2-b) 〈기억의 거리〉 123.883~123.933초 A5(R3) 해제 연속 구간: 해제 직후 상하 왕복(+26/-18/+19mm)과 42.5mm 급이탈이 없어야 한다
      const a5Pts = [];
      for (let f = Math.round(123.88333333333333 * 60); f <= Math.round(123.93333333333333 * 60); f++) {
        man.update(f * dt, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        a5Pts.push(tipWorld(man, 1, 3));
      }
      expect(a5Pts[1].distanceTo(a5Pts[0]) * 1000, 'A5 해제 첫 프레임 3D 이동(mm)').toBeLessThan(15);
      for (let k = 1; k < a5Pts.length; k++) {
        expect((a5Pts[k].y - a5Pts[k - 1].y) * 1000, `A5 해제 연속 프레임 ${k} 단조 상승`).toBeGreaterThanOrEqual(-0.5);
      }
      man.dispose();
    }

    // 3) 〈비가 그친 복도〉 4.750→4.767→4.783초 G3(흑건반 사이) 타건 경계: 50mm 상향 튐 없이 건반과 함께 하강
    {
      const piece = loadPiece('after-the-rain-corridor');
      const stage = STAGING['after-the-rain-corridor'];
      const man = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      man.root.position.copy(PIANIST_AT);
      const pts = [];
      for (const t of [4.75, 4.766666666666667, 4.783333333333333]) {
        man.update(t, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        pts.push(tipWorld(man, 0, 1));
      }
      expect(pts[1].y, 'G3 타건 직전 단조 하강').toBeLessThan(pts[0].y);
      expect(pts[2].y, 'G3 타건 순간 단조 하강').toBeLessThan(pts[1].y);
      expect(pts[1].distanceTo(pts[0]) * 1000, 'G3 타건 직전 이동(mm)').toBeLessThan(15);
      expect(pts[2].distanceTo(pts[1]) * 1000, 'G3 타건 착지 이동(mm)').toBeLessThan(5);
      man.dispose();
    }

    // 4) 자동 운지 3곡 전체 해제 경계 스캔: 건반 표면 상승량 대비 손끝 수직 추종 중앙 오차가 0.5mm 미만이어야 한다
    for (const slug of ['slow-afternoon-waltz', 'la-rue-des-souvenirs', 'after-the-rain-corridor']) {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      const man = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      man.root.position.copy(PIANIST_AT);
      const diffs = [];
      for (const n of piece.notes) {
        if (piece.notes.some((o) => o !== n && o.hand === n.hand && o.finger === n.finger && Math.abs(o.t - n.up) < 0.025))
          continue;
        const t0 = n.up - dt;
        const t1 = n.up + 0.001;
        if (t0 < 0 || t1 > piece.length) continue;
        man.update(t0, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const p0 = tipWorld(man, n.hand, n.finger);
        const k0 = keySurface(n.midi, p0.z, autoKeyPressure(n, t0));
        man.update(t1, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const p1 = tipWorld(man, n.hand, n.finger);
        const k1 = keySurface(n.midi, p1.z, autoKeyPressure(n, t1));
        diffs.push(Math.abs((p1.y - p0.y - (k1 - k0)) * 1000));
      }
      man.dispose();
      diffs.sort((a, b) => a - b);
      const median = diffs[Math.floor(diffs.length * 0.5)];
      expect(diffs.length, `${slug} 해제 표본 수`).toBeGreaterThan(100);
      expect(median, `${slug} 해제 경계 손끝-건반 중앙 오차(mm)`).toBeLessThan(0.5);
    }
  });

  test('#152 9곡 전체 60Hz 타건 유지 손가락·손목 왕복 떨림이 수정 전 대비 대폭 낮게 유지된다', ({ isMobile }) => {
    test.skip(isMobile, '9곡 전체 60Hz 떨림 회귀 검증은 데스크톱에서 한 번');
    test.setTimeout(180_000);
    // [heldRev1mm, heldRev2mm, heldRev4mm, wristRev2mm, freeRev10mm, freeRev5mm] 상한 (수정 전 held 합계: 3021 / 1145 / 307 / 79)
    // freeRev5mm은 쉬는 손가락과 셈여림을 넣은 #210의 값이다. 넘으면 아래에 출력한 시각과 손가락을 먼저 본다.
    // 누르는 깊이(#209 3번)를 넣은 뒤 la-lampe freeRev5mm 14 → 15, slow-afternoon-waltz freeRev5mm 63 → 67,
    // la-rue-des-souvenirs heldRev4mm 12 → 14다. la-rue에서 늘어난 것은 4~5mm이고, 8~20mm였던 세 곳은 5mm 아래로 줄거나 없어졌다.
    const bounds = {
      'window-light': [90, 18, 5, 2, 2, 9],
      'sunlight-in-the-fold': [70, 20, 9, 5, 8, 27],
      'la-lampe': [60, 20, 10, 2, 2, 15],
      'evening-chorale': [25, 10, 6, 1, 5, 11],
      'slow-afternoon-waltz': [40, 22, 15, 2, 20, 67],
      'la-rue-des-souvenirs': [40, 20, 14, 10, 48, 218],
      'after-the-rain-corridor': [20, 12, 6, 1, 6, 13],
      'valse-en-re-mineur': [5, 3, 2, 2, 7, 33],
      'christmas-for-three': [27, 18, 10, 5, 11, 54],
    };
    const dt = 1 / 60;
    const p = new Vector3(),
      v = new Vector3();

    for (const [slug, [maxR1, maxR2, maxR4, maxW2, maxFree10, maxFree5]] of Object.entries(bounds)) {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      const man = new Pianist(
        stage.look,
        new Materials(),
        piece,
        false,
        undefined,
        undefined,
        stage.direction?.expression ?? stage.expression,
        stage.comic,
      );
      man.root.position.copy(PIANIST_AT);
      const wristBones = ['handL', 'handR'].map((n) => man.root.getObjectByName(n));
      const tipBones = ['L', 'R'].map((s) =>
        digits[s].map((d) => ({ bone: man.root.getObjectByName(d.segments[2].name), len: d.segments[2].length })),
      );
      const prevTip = [Array(5).fill(null), Array(5).fill(null)];
      const prevVel = [Array(5).fill(null), Array(5).fill(null)];
      const prevW = [null, null];
      const prevWV = [null, null];
      let r1 = 0,
        r2 = 0,
        r4 = 0,
        w2 = 0,
        free10 = 0;
      const free5 = [];

      for (let f = 0; f <= Math.ceil(piece.length * 60); f++) {
        const t = f * dt;
        man.update(t, dt, 0, 1);
        man.root.updateMatrixWorld(true);
        const held = [new Set(), new Set()];
        for (const n of piece.notes) if (n.t <= t && t < n.up) held[n.hand].add(n.finger);

        for (const h of [0, 1]) {
          const wp = wristBones[h].getWorldPosition(new Vector3());
          if (prevW[h]) {
            const wv = wp.clone().sub(prevW[h]);
            if (prevWV[h] && wv.dot(prevWV[h]) < 0 && Math.min(wv.length(), prevWV[h].length()) * 1000 >= 2) w2++;
            prevWV[h] = wv;
          }
          prevW[h] = wp;

          for (let i = 0; i < 5; i++) {
            const tb = tipBones[h][i];
            p.set(0, tb.len, 0).applyMatrix4(tb.bone.matrixWorld);
            if (prevTip[h][i]) {
              v.copy(p).sub(prevTip[h][i]);
              const pv = prevVel[h][i];
              if (pv && v.dot(pv) < 0) {
                const ampMm = Math.min(v.length(), pv.length()) * 1000;
                if (held[h].has(i)) {
                  if (ampMm >= 1) r1++;
                  if (ampMm >= 2) r2++;
                  if (ampMm >= 4) r4++;
                } else {
                  if (ampMm >= 10) free10++;
                  if (ampMm >= 5) free5.push(`${'LR'[h]}${i}@${t.toFixed(3)}:${ampMm.toFixed(1)}`);
                }
              }
              prevVel[h][i] = v.clone();
            }
            prevTip[h][i] = p.clone();
          }
        }
      }
      man.dispose();
      expect(r1, `${slug} heldRev1mm`).toBeLessThanOrEqual(maxR1);
      expect(r2, `${slug} heldRev2mm`).toBeLessThanOrEqual(maxR2);
      expect(r4, `${slug} heldRev4mm`).toBeLessThanOrEqual(maxR4);
      expect(w2, `${slug} wristRev2mm`).toBeLessThanOrEqual(maxW2);
      expect(free10, `${slug} freeRev10mm`).toBeLessThanOrEqual(maxFree10);
      console.log('FREE5', slug, free5.length, JSON.stringify([r1, r2, r4, w2, free10]), free5.join(' '));
      expect(free5.length, `${slug} freeRev5mm`).toBeLessThanOrEqual(maxFree5);
    }
  });
});
