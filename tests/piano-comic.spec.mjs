// 피아노 독주회 3D 코믹 잉크선·하프톤 표현(#147) 검증:
// 1. 가변 굵기(taper) 3D 잉크선과 스킨드 주름선 지오메트리·바깥쪽 삼각형 방향·UV 보존·재질 격리
// 2. GLSL ES smoothstep(edge0 < edge1) 사양 준수 검증
// 3. 실제 곡 프레임(느린 프레임 vs 빠른 도약 프레임)에서 손목 속도·접촉 그림자·동작선 검증 + 결정성
// 4. 브라우저(데스크톱·모바일 ?q=low)에서 ?comic=0 비교 토글, 직접 진입·다음 곡 전환 시 연주자 교체
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { CatmullRomCurve3, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import {
  ComicKeyShadows,
  ComicMotionLines,
  skinnedTaperedTube,
  taperedTube,
} from '../src/works/piano-recital/comic-lines.ts';
import {
  createComicUniforms,
  makeOutlineMaterial,
  updateComicCellSize,
} from '../src/works/piano-recital/comic-shader.ts';
import { handCenterAt, legacyShotPose } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { BW, KEY_TOP, WW, autoKeyPressure, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
import { keyPressure, readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const PIANIST_AT = new Vector3(-0.03, 0, 0.44);
const CAST = {
  'window-light': { portrait: 'window', topKind: 'dress', skirt: true },
  'sunlight-in-the-fold': { portrait: 'letter', topKind: 'tuxedo', skirt: false },
  'la-lampe': { portrait: 'lamp', topKind: 'dress', skirt: true },
  'evening-chorale': { portrait: 'bells', topKind: 'tuxedo', skirt: false },
  'slow-afternoon-waltz': { portrait: 'waltz', topKind: 'dress', skirt: true },
  'la-rue-des-souvenirs': { portrait: 0, topKind: 'tuxedo', skirt: false },
  'after-the-rain-corridor': { portrait: 'corridor', topKind: 'tuxedo', skirt: false },
  'valse-en-re-mineur': { portrait: 'valse', topKind: 'dress', skirt: true },
  'christmas-for-three': { portrait: 'bells', topKind: 'tuxedo', skirt: false },
};

function loadPiece(slug) {
  return readPiece(
    JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url), 'utf8')),
  );
}

/** +Z 직선 튜브의 모든 비퇴화 삼각형 면 법선과 정점 법선이 바깥쪽 반지름 방향(+radial)을 향하는지 검사 */
function assertOutwardStraightZTube(g, label) {
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const idx = g.index;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    e1 = new Vector3(),
    e2 = new Vector3(),
    fn = new Vector3(),
    cen = new Vector3(),
    rad = new Vector3();
  let outward = 0;
  let inward = 0;
  for (let k = 0; k < idx.count; k += 3) {
    a.fromBufferAttribute(pos, idx.getX(k));
    b.fromBufferAttribute(pos, idx.getX(k + 1));
    c.fromBufferAttribute(pos, idx.getX(k + 2));
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    fn.crossVectors(e1, e2);
    if (fn.lengthSq() < 1e-18) continue;
    cen.copy(a).add(b).add(c).divideScalar(3);
    rad.set(cen.x, cen.y, 0);
    if (fn.dot(rad) > 0) outward++;
    else inward++;
  }
  expect(outward, `${label} 바깥쪽 삼각형 수`).toBeGreaterThan(0);
  expect(inward, `${label} 안쪽(뒤집힌) 삼각형 수`).toBe(0);

  // 끝점(반지름 0)을 제외한 모든 정점 법선도 바깥쪽(+radial) 방향이어야 한다
  let checkedVerts = 0;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i),
      py = pos.getY(i);
    const r = Math.hypot(px, py);
    if (r < 1e-6) continue;
    const dot = (norm.getX(i) * px + norm.getY(i) * py) / r;
    expect(dot, `${label} 정점 ${i} 법선 바깥 방향`).toBeGreaterThan(0.95);
    checkedVerts++;
  }
  expect(checkedVerts).toBeGreaterThan(0);
}

test.describe('3D 코믹 잉크선·하프톤 단위·구조 검증', { tag: '@unit' }, () => {
  test('taperedTube와 skinnedTaperedTube는 끝이 가늘어지고 바깥쪽 감기 방향·유효 법선·UV·스킨 가중치를 만든다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '지오메트리 단위 검증은 데스크톱에서 한 번');
    const curve = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.05, 0.04, 0), new Vector3(0.1, 0, 0)]);
    const radial = 5;
    const tubular = 12;
    const g = taperedTube(curve, tubular, 0.002, radial);
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    expect(pos.count).toBe((tubular + 1) * radial);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(norm.getY(i))).toBe(true);
    }
    const ringSpread = (ringIdx) => {
      const c = new Vector3();
      for (let j = 0; j < radial; j++) c.add(new Vector3().fromBufferAttribute(pos, ringIdx * radial + j));
      c.divideScalar(radial);
      let maxD = 0;
      for (let j = 0; j < radial; j++) {
        maxD = Math.max(maxD, c.distanceTo(new Vector3().fromBufferAttribute(pos, ringIdx * radial + j)));
      }
      return maxD;
    };
    expect(ringSpread(0)).toBeLessThan(1e-7);
    expect(ringSpread(tubular)).toBeLessThan(1e-7);
    expect(ringSpread(tubular / 2)).toBeCloseTo(0.002, 4);
    g.dispose();

    // 직선 +Z 튜브로 삼각형 감기 방향과 정점 법선이 모두 바깥쪽인지 검증(FrontSide 컬링 방지)
    const straight = taperedTube(
      new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0, 0, 0.5), new Vector3(0, 0, 1)]),
      12,
      0.01,
      5,
    );
    assertOutwardStraightZTube(straight, 'taperedTube');
    straight.dispose();

    const sg = skinnedTaperedTube(
      [
        { p: new Vector3(0, 0, 0), w: [0, 1, 0.2] },
        { p: new Vector3(0, 0, 0.5), w: [0, 1, 0.6] },
        { p: new Vector3(0, 0, 1), w: [0, 1, 1.0] },
      ],
      0.01,
      5,
    );
    assertOutwardStraightZTube(sg, 'skinnedTaperedTube');
    expect(sg.attributes.uv).toBeDefined();
    expect(sg.attributes.skinIndex).toBeDefined();
    expect(sg.attributes.skinWeight).toBeDefined();
    const sw = sg.attributes.skinWeight;
    for (let i = 0; i < sw.count; i++) {
      expect(sw.getX(i) + sw.getY(i)).toBeCloseTo(1, 5);
    }
    sg.dispose();
  });

  test('여덟 곡의 코믹 헤어(저/고품질) 바탕 셸은 바깥쪽 법선·감기 방향을 갖고 역면 외곽선에 포함된다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '헤어 메시 방향·외곽선 검증은 데스크톱에서 한 번');
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3(),
      e1 = new Vector3(),
      e2 = new Vector3(),
      fn = new Vector3(),
      cen = new Vector3(),
      vn = new Vector3();

    for (const [slug, { portrait }] of Object.entries(CAST)) {
      const piece = loadPiece(slug);
      const stage = STAGING[slug];
      for (const high of [false, true]) {
        const mats = new Materials();
        const man = new Pianist(
          stage.look,
          mats,
          piece,
          high,
          undefined,
          undefined,
          stage.direction?.expression ?? stage.expression,
          stage.comic,
        );
        const head = man.root.getObjectByName('head');
        const hair = head.getObjectByName('hair');
        const headOut = head.getObjectByName('comic-head-outline');
        expect(hair, `${slug} high=${high} hair mesh`).toBeDefined();
        expect(headOut, `${slug} high=${high} comic-head-outline mesh`).toBeDefined();
        expect(headOut.material.side).toBe(1); // THREE.BackSide

        const seg = high ? 14 : 11;
        // 기억의 거리와 복도를 제외한 다섯 머리는 정수리 한 점에 모이는 마지막 줄에 열당 삼각형 하나만 만든다.
        const singleTip = portrait !== 0 && portrait !== 'corridor';
        const baseTris = seg * 2 * (Math.round(seg * 0.9) * 2 - (singleTip ? 1 : 0));
        // 정점을 공유할 때도 실제 삼각형을 그리는 순서로 검사한다.
        const triangles = hair.geometry.index ? hair.geometry.toNonIndexed() : hair.geometry;
        const { position: pos, normal: norm } = triangles.attributes;
        let outwardFaces = 0,
          inwardFaces = 0,
          outwardVerts = 0,
          inwardVerts = 0,
          nonFiniteNorms = 0;
        for (let t = 0; t < baseTris; t++) {
          const i = t * 3;
          a.fromBufferAttribute(pos, i);
          b.fromBufferAttribute(pos, i + 1);
          c.fromBufferAttribute(pos, i + 2);
          e1.subVectors(b, a);
          e2.subVectors(c, a);
          fn.crossVectors(e1, e2);
          if (fn.lengthSq() < 1e-18) continue;
          cen.copy(a).add(b).add(c).divideScalar(3);
          if (fn.dot(cen) > 0) outwardFaces++;
          else inwardFaces++;
          for (let k = 0; k < 3; k++) {
            a.fromBufferAttribute(pos, i + k);
            vn.fromBufferAttribute(norm, i + k);
            if (!Number.isFinite(vn.x) || !Number.isFinite(vn.y) || !Number.isFinite(vn.z)) nonFiniteNorms++;
            if (vn.dot(a) > 0) outwardVerts++;
            else inwardVerts++;
          }
        }
        expect(nonFiniteNorms, `${slug} high=${high} 비유한 법선 수`).toBe(0);
        expect(outwardFaces, `${slug} high=${high} 바탕 헤어 바깥쪽 삼각형`).toBeGreaterThan(400);
        expect(inwardFaces, `${slug} high=${high} 바탕 헤어 안쪽(뒤집힌) 삼각형`).toBe(0);
        expect(outwardVerts, `${slug} high=${high} 바탕 헤어 바깥쪽 정점 법선`).toBeGreaterThan(1200);
        expect(inwardVerts, `${slug} high=${high} 바탕 헤어 안쪽 정점 법선`).toBe(0);

        // 인물별 헤어는 바탕 셸과 큰 머리 다발만 같은 순서로 외곽선에 제출한다.
        const outPos = headOut.geometry.attributes.position;
        const outNorm = headOut.geometry.attributes.normal;
        const same = (i, j) => pos.getX(i) === outPos.getX(j) && pos.getY(i) === outPos.getY(j) && pos.getZ(i) === outPos.getZ(j);
        let offset = 0;
        while (offset < outPos.count && !same(0, offset)) offset += 3;
        expect(outPos.count - offset).toBeGreaterThan(baseTris * 3);
        expect(outPos.count - offset).toBeLessThan(pos.count * 0.6);
        expect(hair.userData.noShadow && headOut.castShadow).toBe(true);
        expect(offset, `${slug} high=${high} 머리카락 외곽선 시작`).toBeGreaterThan(0);
        let j = offset;
        let maxPosDiff = 0,
          maxNormDiff = 0;
        for (let i = 0; i < pos.count && j < outPos.count; i++) {
          // 첫 셸의 모든 삼각형은 필수. 이후 생략한 낱가닥은 삼각형 단위로 건너뛴다.
          if (i >= baseTris * 3 && i % 3 === 0 && (!same(i, j) || !same(i + 1, j + 1) || !same(i + 2, j + 2))) {
            i += 2;
            continue;
          }
          maxPosDiff = Math.max(
            maxPosDiff,
            Math.abs(outPos.getX(j) - pos.getX(i)),
            Math.abs(outPos.getY(j) - pos.getY(i)),
            Math.abs(outPos.getZ(j) - pos.getZ(i)),
          );
          maxNormDiff = Math.max(
            maxNormDiff,
            Math.abs(outNorm.getX(j) - norm.getX(i)),
            Math.abs(outNorm.getY(j) - norm.getY(i)),
            Math.abs(outNorm.getZ(j) - norm.getZ(i)),
          );
          j++;
        }
        expect(j).toBe(outPos.count);
        if (triangles !== hair.geometry) triangles.dispose();
        expect(maxPosDiff, `${slug} high=${high} 외곽선 정점 일치`).toBeLessThan(1e-6);
        expect(maxNormDiff, `${slug} high=${high} 외곽선 법선 일치`).toBeLessThan(1e-6);

        man.dispose();
        mats.dispose();
      }
    }
  });

  test('저해상도에서 망점만 서서히 약해지고 해상도가 회복되면 원래 무늬로 돌아온다', () => {
    const uniforms = createComicUniforms(STAGING['after-the-rain-corridor'].comic);
    const strength = uniforms.uHalftone.value;
    for (const dpr of [1.75, 1, 0.75, 0.5, 0.4, 1]) {
      updateComicCellSize(uniforms, dpr);
      expect(uniforms.uCellPx.value).toBeCloseTo(Math.max(4.5, 5.6 * dpr));
      expect(uniforms.uHalftone.value).toBe(strength);
      if (dpr >= 1) expect(uniforms.uPrintDetail.value).toBe(1);
      else if (dpr <= 0.5) expect(uniforms.uPrintDetail.value).toBe(0);
      else {
        expect(uniforms.uPrintDetail.value).toBeGreaterThan(0);
        expect(uniforms.uPrintDetail.value).toBeLessThan(1);
      }
    }
  });

  test('서로 다른 속도로 도약하는 양손의 잉크와 동작선은 각 손의 속도만 따른다', () => {
    const u = createComicUniforms({ enabled: true });
    const lines = new ComicMotionLines('#ffaa4a', u);
    const hands = [
      { wrist: new Vector3(), velocity: new Vector3(-1.2, 0, 0) },
      { wrist: new Vector3(), velocity: new Vector3(0, 0, -0.6) },
    ];
    lines.update(hands, true, 0);
    expect(u.uMotionL.value).toBeCloseTo(1);
    expect(u.uMotionR.value).toBeCloseTo(0.2);
    expect(u.uMotionDirL.value.x).toBe(-1);
    expect(u.uMotionDirR.value.z).toBe(-1);
    const strokes = lines.group.children;
    expect(strokes[0].material.opacity).toBeCloseTo(0.62);
    expect(strokes[3].material.opacity).toBeCloseTo(0.124);
    hands[0].velocity.set(0, 0, 0);
    lines.update(hands, true, 0);
    expect(u.uMotionL.value).toBe(0);
    expect(strokes[0].visible).toBe(false);
    expect(strokes[3].material.opacity).toBeCloseTo(0.124);
    lines.update(hands, false, 0);
    expect(u.uMotionR.value).toBe(0);
    expect(strokes.some((m) => m.visible)).toBe(false);
    lines.dispose();
  });

  test('모서리 타건 그림자는 흑·백건반 윗면 안에 머물고 뗀 손가락은 그리지 않는다', () => {
    const shadows = new ComicKeyShadows();
    const { mesh } = shadows;
    // 도입에서 면적 0인 인스턴스 한 개만 먼저 제출하고 이후에는 쉬는 동안 그리지 않는다.
    shadows.update([], 0.6, true);
    expect(mesh.visible).toBe(false);
    shadows.update([], 0.6, false);
    expect(mesh.count).toBe(1);
    const warmup = new Matrix4();
    mesh.getMatrixAt(0, warmup);
    expect(warmup.getMaxScaleOnAxis()).toBe(0);
    shadows.update([], 0.5, false);
    expect(mesh.visible).toBe(false);
    const contacts = [
      { midi: 60, x: keyX(60) - 0.009, z: -0.01, pressure: 1 },
      { midi: 61, x: keyX(61) + 0.004, z: -0.062, pressure: 0.75 },
    ];
    shadows.update(contacts, 0, false);
    expect(mesh.count).toBe(2);
    const matrix = new Matrix4();
    for (const [i, { midi, pressure }] of contacts.entries()) {
      mesh.getMatrixAt(i, matrix);
      const pos = mesh.geometry.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const v = new Vector3().fromBufferAttribute(pos, j).applyMatrix4(matrix);
        expect(Math.abs(v.x - keyX(midi))).toBeLessThanOrEqual((isBlack(midi) ? BW * 0.41 : WW / 2 - 0.0006) + 1e-7);
        expect(v.z).toBeLessThanOrEqual(isBlack(midi) ? -0.059 : 0);
        expect(v.y).toBeCloseTo(keySurface(midi, v.z, pressure) + 0.0007, 6);
      }
    }
    shadows.update(contacts, 0, false, 1);
    expect(mesh.count).toBe(1);
    const version = mesh.instanceMatrix.version;
    shadows.update([], 0, false);
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBe(false);
    expect(mesh.instanceMatrix.version).toBe(version);
    shadows.dispose();
  });

  test('comic-shader.ts의 모든 smoothstep 호출이 GLSL ES 사양(edge0 < edge1)을 지킨다', ({ isMobile }) => {
    test.skip(isMobile, '셰이더 정적 검증은 데스크톱에서 한 번');
    const src = readFileSync(new URL('../src/works/piano-recital/comic-shader.ts', import.meta.url), 'utf8');
    // 리터럴 숫자 쌍(또는 템플릿 분기 안의 숫자 쌍)이 뒤집히지 않았는지 확인
    const literalPairs = [...src.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g)];
    expect(literalPairs.length).toBeGreaterThanOrEqual(8);
    for (const [match, a, b] of literalPairs) {
      expect(Number(a), `${match} 에서 edge0 < edge1 이어야 함`).toBeLessThan(Number(b));
    }
    const quotedPairs = [...src.matchAll(/'(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)'/g)];
    for (const [match, a, b] of quotedPairs) {
      expect(Number(a), `${match} 에서 edge0 < edge1 이어야 함`).toBeLessThan(Number(b));
    }
  });

  test('곡별 코믹 인물과 의상을 쓰며, 비가 그친 복도의 스킨드 메시 UV·외곽선 격리·실제 곡 속도 연동·결정성이 보장된다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '구조 검증은 데스크톱에서 한 번');
    const enabledSlugs = Object.entries(STAGING)
      .filter(([, s]) => s.comic?.enabled)
      .map(([slug]) => slug);
    expect(enabledSlugs).toEqual(Object.keys(CAST));
    for (const [slug, look] of Object.entries(CAST)) {
      expect(STAGING[slug].look, slug).toMatchObject(look);
    }

    const stage = STAGING['after-the-rain-corridor'];
    expect(stage.by).toBe('Surroundyou');
    expect(stage.look.hairStyle).toBe('afro');
    expect(stage.look.topKind).toBe('tuxedo');
    expect(stage.look.skirt).toBe(false);

    const piece = loadPiece('after-the-rain-corridor');
    const mats = new Materials();
    const uniforms = createComicUniforms(stage.comic, stage.mood.rim);
    updateComicCellSize(uniforms, 0.4);
    expect(uniforms.uCellPx.value).toBeGreaterThanOrEqual(4.5);

    const plainMat = mats.get('#383452', 'cloth');
    const comicMat = mats.getComic('#383452', 'cloth', 'cloth', uniforms);
    expect(comicMat).not.toBe(plainMat);
    expect(comicMat.type).toBe('MeshLambertMaterial');

    const outlineMat = makeOutlineMaterial('#0c0812', 0.0026);
    expect(outlineMat.type).toBe('MeshBasicMaterial');
    outlineMat.dispose();

    const man = new Pianist(
      stage.look,
      mats,
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression,
      { config: stage.comic, uniforms },
    );
    man.root.position.copy(PIANIST_AT);
    const skinnedMeshes = man.root.children.filter((c) => c.isSkinnedMesh);
    expect(skinnedMeshes.length).toBeGreaterThan(0);
    for (const mesh of skinnedMeshes) {
      expect(mesh.geometry.attributes.uv, '스킨드 메시 UV 보존').toBeDefined();
      expect(mesh.geometry.attributes.uv.count).toBe(mesh.geometry.attributes.position.count);
    }
    // 역면 헐 외곽선 스킨드 메시는 별도 comic-outlines 그룹에 격리되어 기존 손·무릎 검사와 섞이지 않는다
    const outlineGroup = man.root.getObjectByName('comic-outlines');
    expect(outlineGroup).toBeDefined();
    expect(outlineGroup.children.filter((c) => c.isSkinnedMesh).length).toBe(2);

    const motionGroup = man.root.getObjectByName('comic-motion-lines');
    expect(motionGroup).toBeDefined();

    // 1) 실제 곡의 느린 프레임(26.467초: 왼손 손목 속도 ≈ 0.02 m/s): 동작선·색 어긋남이 켜지지 않아야 한다
    man.update(26.467, 1 / 60, 0, 1);
    expect(uniforms.uMotionL.value).toBe(0);
    expect(uniforms.uMotionR.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);

    // 2) 실제 곡의 빠른 도약 프레임(27.9초: 오른손 도약 ≈ 1.28 m/s): 동작선 3가닥·색 어긋남이 켜지고 모든 선 정점이 건반 앞에 남는다
    man.update(27.9, 1 / 60, 0, 1);
    man.root.updateMatrixWorld(true);
    expect(uniforms.uMotionR.value).toBeGreaterThan(0.5);
    const visibleLeap = motionGroup.children.filter((c) => c.visible);
    expect(visibleLeap.length).toBe(3);
    for (const m of visibleLeap) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        expect(v.y).toBeGreaterThan(KEY_TOP + 0.02);
        expect(v.z).toBeGreaterThanOrEqual(0.05);
      }
    }

    // 2-b) 곡 전체(60Hz, 33.350초·42.250초 포함)에서 동작선 정점이 건반 앞끝(z=0) 안으로 들어가지 않고,
    //      390×844 세로 '건반' 시점 투영에서도 눌린 음 타건점과 겹치지 않는다
    const cam = new PerspectiveCamera(40, 390 / 844, 0.05, 80);
    const segDist = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax,
        dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
    };
    const vTmp = new Vector3();
    let minVertexZ = Infinity;
    let minPortraitStrikePx = Infinity;
    let sawActiveMotion = 0;
    for (let f = 0; f <= Math.ceil(piece.length * 60); f++) {
      const t = f / 60;
      man.update(t, 1 / 60, 0, 1);
      const vis = motionGroup.children.filter((c) => c.visible);
      if (!vis.length) continue;
      sawActiveMotion++;
      man.root.updateMatrixWorld(true);
      for (const m of vis) {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (vTmp.z < minVertexZ) minVertexZ = vTmp.z;
        }
      }
      const active = piece.notes.filter((n) => n.t <= t && t < n.up);
      if (!active.length) continue;
      const hx = handCenterAt(piece, t);
      const pose = legacyShotPose('hands', 0.5, 390 / 844, hx, false);
      cam.position.copy(pose.p);
      cam.fov = pose.fov;
      cam.lookAt(pose.t);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      for (const n of active) {
        const kz = isBlack(n.midi) ? -0.083 : -0.031;
        const pressure = piece.reviewed ? keyPressure(n, t) : autoKeyPressure(n, t);
        const q = new Vector3(keyX(n.midi), keySurface(n.midi, kz, pressure), kz).project(cam);
        const sx = (q.x * 0.5 + 0.5) * 390;
        const sy = (-q.y * 0.5 + 0.5) * 844;
        for (const m of vis) {
          const p0 = new Vector3(0, 0, 0).applyMatrix4(m.matrixWorld).project(cam);
          const p1 = new Vector3(0, 0, -1).applyMatrix4(m.matrixWorld).project(cam);
          const d = segDist(
            sx,
            sy,
            (p0.x * 0.5 + 0.5) * 390,
            (-p0.y * 0.5 + 0.5) * 844,
            (p1.x * 0.5 + 0.5) * 390,
            (-p1.y * 0.5 + 0.5) * 844,
          );
          if (d < minPortraitStrikePx) minPortraitStrikePx = d;
        }
      }
    }
    expect(sawActiveMotion).toBeGreaterThan(20);
    expect(minVertexZ, '모든 동작선 정점이 건반 앞끝(z=0) 밖(+z)에 머물러야 함').toBeGreaterThanOrEqual(0.05);
    expect(minPortraitStrikePx, '390×844 건반 시점에서 동작선이 타건점과 겹치지 않아야 함').toBeGreaterThan(10);

    // 따라 치기(plain)나 동작 줄이기(reducedMotion)에서는 실제 도약 프레임에서도 동작선·색 어긋남이 완전히 꺼진다
    man.update(27.9, 1 / 60, 0, 1, { plain: true });
    expect(uniforms.uMotionR.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);
    man.update(27.9, 1 / 60, 0, 1, { reducedMotion: true });
    expect(uniforms.uMotionR.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);

    // 3) 순차 재생 vs 중간 탐색 결정성(손 위치와 모션 유니폼이 동일)
    const freshUniforms = createComicUniforms(stage.comic, stage.mood.rim);
    const fresh = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression,
      { config: stage.comic, uniforms: freshUniforms },
    );
    fresh.root.position.copy(PIANIST_AT);
    for (let t = 26.5; t <= 27.9 + 1e-6; t += 1 / 60) man.update(t, 1 / 60, 0, 1);
    man.update(27.9, 1 / 60, 0, 1);
    fresh.update(27.9, 1 / 60, 0, 1);
    expect(man.root.getObjectByName('handR').position.distanceTo(fresh.root.getObjectByName('handR').position)).toBeLessThan(1e-6);
    expect(uniforms.uMotionR.value).toBeCloseTo(freshUniforms.uMotionR.value, 6);
    expect(uniforms.uMotionL.value).toBeCloseTo(freshUniforms.uMotionL.value, 6);

    man.dispose();
    fresh.dispose();
    mats.dispose();
  });

  test('기억의 거리 코믹 물결 머리·턱시도 격리, 60Hz 전 구간 동작선 건반 앞 유지·세로 타건점 비겹침·결정성이 보장된다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '구조·60Hz 검증은 데스크톱에서 한 번');
    const stage = STAGING['la-rue-des-souvenirs'];
    expect(stage.by).toBe('Surroundyou');
    expect(stage.look.hairStyle).toBe('wavy');
    expect(stage.look.topKind).toBe('tuxedo');
    expect(stage.look.skirt).toBe(false);
    // 〈볕이 접힌 편지〉와 인물·코믹 설정 객체를 공유하지 않는다.
    expect(stage.look).not.toBe(STAGING['sunlight-in-the-fold'].look);
    expect(stage.comic).not.toBe(STAGING['sunlight-in-the-fold'].comic);

    const piece = loadPiece('la-rue-des-souvenirs');
    const mats = new Materials();
    const uniforms = createComicUniforms(stage.comic, stage.mood.rim);
    const man = new Pianist(
      stage.look,
      mats,
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression,
      { config: stage.comic, uniforms },
    );
    man.root.position.copy(PIANIST_AT);

    const skinnedMeshes = man.root.children.filter((c) => c.isSkinnedMesh);
    expect(skinnedMeshes.length).toBeGreaterThan(0);
    for (const mesh of skinnedMeshes) {
      expect(mesh.geometry.attributes.uv, '스킨드 메시 UV 보존').toBeDefined();
      expect(mesh.geometry.attributes.uv.count).toBe(mesh.geometry.attributes.position.count);
    }
    const outlineGroup = man.root.getObjectByName('comic-outlines');
    expect(outlineGroup).toBeDefined();
    expect(outlineGroup.children.filter((c) => c.isSkinnedMesh).length).toBe(2);

    const motionGroup = man.root.getObjectByName('comic-motion-lines');
    expect(motionGroup).toBeDefined();

    // 1) 느린 프레임(17.1초): 동작선과 색 어긋남이 꺼진다
    man.update(17.1, 1 / 60, 0, 1);
    expect(uniforms.uMotionL.value).toBe(0);
    expect(uniforms.uMotionR.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);

    // 2) 빠른 도약 프레임(10.3초): 왼손 동작선 3가닥·색 어긋남이 켜지고 모든 선 정점이 건반 앞에 남는다
    man.update(10.3, 1 / 60, 0, 1);
    man.root.updateMatrixWorld(true);
    expect(uniforms.uMotionL.value).toBeGreaterThan(0.5);
    const visibleLeap = motionGroup.children.filter((c) => c.visible);
    expect(visibleLeap.length).toBe(3);
    for (const m of visibleLeap) {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        expect(v.y).toBeGreaterThan(KEY_TOP + 0.02);
        expect(v.z).toBeGreaterThanOrEqual(0.05);
      }
    }

    // 3) 60Hz 전 구간(52마디 전체)에서 동작선이 건반 안으로 들어가지 않고 390×844 건반 시점 타건점과 겹치지 않는다
    const cam = new PerspectiveCamera(40, 390 / 844, 0.05, 80);
    const segDist = (px, py, ax, ay, bx, by) => {
      const dx = bx - ax,
        dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
    };
    const vTmp = new Vector3();
    let minVertexZ = Infinity;
    let minPortraitStrikePx = Infinity;
    let sawActiveMotion = 0;
    for (let f = 0; f <= Math.ceil(piece.length * 60); f++) {
      const t = f / 60;
      man.update(t, 1 / 60, 0, 1);
      const vis = motionGroup.children.filter((c) => c.visible);
      if (!vis.length) continue;
      sawActiveMotion++;
      man.root.updateMatrixWorld(true);
      for (const m of vis) {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (vTmp.z < minVertexZ) minVertexZ = vTmp.z;
        }
      }
      const active = piece.notes.filter((n) => n.t <= t && t < n.up);
      if (!active.length) continue;
      const hx = handCenterAt(piece, t);
      const pose = legacyShotPose('hands', 0.5, 390 / 844, hx, false);
      cam.position.copy(pose.p);
      cam.fov = pose.fov;
      cam.lookAt(pose.t);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      for (const n of active) {
        const kz = isBlack(n.midi) ? -0.083 : -0.031;
        const pressure = piece.reviewed ? keyPressure(n, t) : autoKeyPressure(n, t);
        const q = new Vector3(keyX(n.midi), keySurface(n.midi, kz, pressure), kz).project(cam);
        const sx = (q.x * 0.5 + 0.5) * 390;
        const sy = (-q.y * 0.5 + 0.5) * 844;
        for (const m of vis) {
          const p0 = new Vector3(0, 0, 0).applyMatrix4(m.matrixWorld).project(cam);
          const p1 = new Vector3(0, 0, -1).applyMatrix4(m.matrixWorld).project(cam);
          const d = segDist(
            sx,
            sy,
            (p0.x * 0.5 + 0.5) * 390,
            (-p0.y * 0.5 + 0.5) * 844,
            (p1.x * 0.5 + 0.5) * 390,
            (-p1.y * 0.5 + 0.5) * 844,
          );
          if (d < minPortraitStrikePx) minPortraitStrikePx = d;
        }
      }
    }
    expect(sawActiveMotion).toBeGreaterThan(100);
    expect(minVertexZ, '기억의 거리 모든 동작선 정점이 건반 앞(+z)에 머물러야 함').toBeGreaterThanOrEqual(0.05);
    expect(minPortraitStrikePx, '기억의 거리 390×844 건반 시점 타건점 비겹침').toBeGreaterThan(10);

    // 4) plain / reducedMotion에서는 도약 프레임에서도 동작선·색 어긋남이 꺼지고, 순차 재생과 탐색 결과가 일치한다
    man.update(10.3, 1 / 60, 0, 1, { plain: true });
    expect(uniforms.uMotionL.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);
    man.update(10.3, 1 / 60, 0, 1, { reducedMotion: true });
    expect(uniforms.uMotionL.value).toBe(0);
    expect(motionGroup.children.filter((c) => c.visible).length).toBe(0);

    const freshUniforms = createComicUniforms(stage.comic, stage.mood.rim);
    const fresh = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression,
      { config: stage.comic, uniforms: freshUniforms },
    );
    fresh.root.position.copy(PIANIST_AT);
    for (let t = 9.0; t <= 10.3 + 1e-6; t += 1 / 60) man.update(t, 1 / 60, 0, 1);
    man.update(10.3, 1 / 60, 0, 1);
    fresh.update(10.3, 1 / 60, 0, 1);
    expect(man.root.getObjectByName('handL').position.distanceTo(fresh.root.getObjectByName('handL').position)).toBeLessThan(1e-6);
    expect(uniforms.uMotionL.value).toBeCloseTo(freshUniforms.uMotionL.value, 6);
    expect(uniforms.uMotionR.value).toBeCloseTo(freshUniforms.uMotionR.value, 6);

    man.dispose();
    fresh.dispose();
    mats.dispose();
  });

  test('접촉 그림자와 동작선 단위 경계: 차분한 구절·따라 치기·무릎 휴식에서 숨고 건반을 가리지 않는다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '효과 경계 검증은 데스크톱에서 한 번');
    const shadows = new ComicKeyShadows();
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 0, false);
    expect(shadows.mesh.visible).toBe(true);
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 0, true);
    expect(shadows.mesh.visible).toBe(false);
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 1, false);
    expect(shadows.mesh.visible).toBe(false);
    shadows.dispose();

    const lines = new ComicMotionLines('#ffaa4a');
    lines.update(
      [
        { wrist: new Vector3(-0.2, 0.77, 0.08), velocity: new Vector3(0.2, 0, 0) },
        { wrist: new Vector3(0.2, 0.77, 0.08), velocity: new Vector3(-0.15, 0, 0) },
      ],
      true,
      0,
    );
    expect(lines.group.children.some((c) => c.visible)).toBe(false);
    lines.dispose();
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

test('브라우저: 비가 그친 복도·기억의 거리 코믹 활성화, ?comic=0 토글, 다른 곡 직접 진입·다음 곡 전환 격리, ?q=low·따라 치기 무오류', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);

  // 1) 기본 진입(?q=low): 비가 그친 복도는 data-style="comic" + data-quality="low"
  const venue = await enterRecital(page, '/works/after-the-rain-corridor/play?q=low&npc=0&t=54');
  const pr = venue.locator('.pr');
  await expect(pr).toHaveAttribute('data-style', 'comic');
  await expect(pr).toHaveAttribute('data-quality', 'low');
  await expect(pr).toHaveAttribute('data-shot', 'hands');

  // 따라 치기 전환 시 오류 없이 건반 판독 화면이 열린다
  await venue.locator('.v-ctrls button[data-c="camera"][data-v="follow"]').click();
  await expect(pr).toHaveAttribute('data-shot', 'follow');
  await expect(venue.locator('.pr-roll')).toBeVisible();

  // 1-b) 기억의 거리 기본 진입(?q=low): data-style="comic" + 41마디 절정 hands 시점 + 따라 치기 무오류
  const venueSouvenirs = await enterRecital(page, '/works/la-rue-des-souvenirs/play?q=low&npc=0&t=119');
  const prSouvenirs = venueSouvenirs.locator('.pr');
  await expect(prSouvenirs).toHaveAttribute('data-style', 'comic');
  await expect(prSouvenirs).toHaveAttribute('data-quality', 'low');
  await expect(prSouvenirs).toHaveAttribute('data-shot', 'hands');
  await venueSouvenirs.locator('.v-ctrls button[data-c="camera"][data-v="follow"]').click();
  await expect(prSouvenirs).toHaveAttribute('data-shot', 'follow');
  await expect(venueSouvenirs.locator('.pr-roll')).toBeVisible();

  if (!isMobile) {
    // 2) ?comic=0 비교 토글: 두 시범 곡 모두 기존 표현(default)으로 비교할 수 있다
    const venueDefault = await enterRecital(page, '/works/after-the-rain-corridor/play?q=low&npc=0&comic=0&t=54');
    await expect(venueDefault.locator('.pr')).toHaveAttribute('data-style', 'default');
    const venueSouvenirsDefault = await enterRecital(page, '/works/la-rue-des-souvenirs/play?q=low&npc=0&comic=0&t=119');
    await expect(venueSouvenirsDefault.locator('.pr')).toHaveAttribute('data-style', 'default');

    // 3) ?comic=1로 직접 진입하면 이 곡에 배정한 연주자가 등장한다.
    const venueOther = await enterRecital(page, '/works/window-light/play?q=low&npc=0&comic=1&t=24');
    await expect(venueOther.locator('.pr')).toHaveAttribute('data-style', 'comic');
    await expect(venueOther.locator('.pr')).toHaveAttribute('data-portrait', 'window');
    const windowDefault = await enterRecital(page, '/works/window-light/play?q=low&npc=0&comic=0&t=24');
    await expect(windowDefault.locator('.pr')).toHaveAttribute('data-style', 'default');
    await expect(windowDefault.locator('.pr')).not.toHaveAttribute('data-portrait', /.+/);
  }
  expect(errors).toEqual([]);
});

test('브라우저: 왈츠에서 창가의 등불로 넘어가면 연주자가 바뀌고 ?comic=0에서 기존 모델로 돌아간다', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  // 모바일은 기본 설정, 데스크톱은 ?comic=1이 남아 있어도 다음 곡의 인물로 교체되는지 본다.
  const query = isMobile ? 't=28' : 'comic=1&t=133';
  const venue = await enterRecital(page, '/works/slow-afternoon-waltz/play?q=low&npc=0&' + query);
  const pr = venue.locator('.pr');
  await expect(pr).toHaveAttribute('data-style', 'comic');
  await expect(pr).toHaveAttribute('data-portrait', 'waltz');
  await expect(pr).toHaveAttribute('data-quality', 'low');
  if (!isMobile) {
    await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 15_000 });
    await venue.locator('.v-next').click();
    await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
    await expect(page).toHaveURL(/\/works\/la-lampe\/play/);
    await expect(pr).toHaveAttribute('data-style', 'comic');
    await expect(pr).toHaveAttribute('data-portrait', 'lamp');

    const fallback = await enterRecital(page, '/works/slow-afternoon-waltz/play?q=low&npc=0&comic=0&t=28');
    await expect(fallback.locator('.pr')).toHaveAttribute('data-style', 'default');
    await expect(fallback.locator('.pr')).not.toHaveAttribute('data-portrait', /.+/);
  }
  expect(errors).toEqual([]);
});

test('브라우저: 복도에서 왈츠로 넘어가면 새 연주자가 등장한다', async ({ page, isMobile }) => {
  test.skip(isMobile, '다음 곡 연속 재생은 데스크톱에서 검사');
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const venueEnd = await enterRecital(page, '/works/after-the-rain-corridor/play?q=low&npc=0&comic=1&t=79');
  await expect(venueEnd.locator('.pr')).toHaveAttribute('data-style', 'comic');
  await expect(venueEnd.locator('.pr')).toHaveAttribute('data-portrait', 'corridor');
  await expect(venueEnd).toHaveAttribute('data-phase', 'ended', { timeout: 15_000 });
  await venueEnd.locator('.v-next').click();
  await expect(venueEnd).toHaveAttribute('data-phase', 'playing', { timeout: 120_000 });
  await expect(page).toHaveURL(/\/works\/slow-afternoon-waltz\/play/);
  await expect(venueEnd.locator('.pr')).toHaveAttribute('data-style', 'comic');
  await expect(venueEnd.locator('.pr')).toHaveAttribute('data-portrait', 'waltz');
  expect(errors).toEqual([]);
});
