// 피아노 독주회 3D 코믹 잉크선·하프톤 표현(#147) 검증:
// 1. 가변 굵기(taper) 3D 잉크선과 스킨드 주름선 지오메트리·UV 보존·재질 격리
// 2. 손끝-건반 접촉 그림자와 빠른 구절 손 동작선(차분한 구절·따라 치기·동작 줄이기에서 숨김, 건반 비침범)
// 3. 결정성(순차 재생 vs 중간 탐색)과 〈비가 그친 복도〉 단독 활성화
// 4. 브라우저(데스크톱·모바일 ?q=low)에서 ?comic=1/?comic=0 전환, WebGL 오류 없음, 따라 치기 유지
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { CatmullRomCurve3, Vector3 } from 'three';
import {
  ComicKeyShadows,
  ComicMotionLines,
  HandVelocityTrack,
  skinnedTaperedTube,
  taperedTube,
} from '../src/works/piano-recital/comic-lines.ts';
import {
  createComicUniforms,
  makeOutlineMaterial,
  updateComicCellSize,
} from '../src/works/piano-recital/comic-shader.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { KEY_TOP, keyX } from '../src/works/piano-recital/piano.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

const PIANIST_AT = new Vector3(-0.03, 0, 0.44);

function loadPiece(slug) {
  return readPiece(
    JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url), 'utf8')),
  );
}

test.describe('3D 코믹 잉크선·하프톤 단위·구조 검증', () => {
  test('taperedTube와 skinnedTaperedTube는 끝이 가늘어지고 유효한 법선·UV·스킨 가중치를 만든다', ({ isMobile }) => {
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
    // 시작(u=0)과 끝(u=1) 링은 반지름 0으로 모이고, 가운데(u=0.5)는 부풀어 있다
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

    const sg = skinnedTaperedTube(
      [
        { p: new Vector3(0, 0, 0), w: [0, 1, 0.2] },
        { p: new Vector3(0, 0.1, 0), w: [0, 1, 0.6] },
        { p: new Vector3(0, 0.2, 0), w: [0, 1, 1.0] },
      ],
      0.0018,
      5,
    );
    expect(sg.attributes.uv).toBeDefined();
    expect(sg.attributes.skinIndex).toBeDefined();
    expect(sg.attributes.skinWeight).toBeDefined();
    const sw = sg.attributes.skinWeight;
    for (let i = 0; i < sw.count; i++) {
      expect(sw.getX(i) + sw.getY(i)).toBeCloseTo(1, 5);
    }
    sg.dispose();
  });

  test('비가 그친 복도만 코믹 표현이 활성화되고, 모든 스킨드 메시에 UV가 보존되며 재질이 피아노·다른 곡과 격리된다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '구조 검증은 데스크톱에서 한 번');
    const enabledSlugs = Object.entries(STAGING)
      .filter(([, s]) => s.comic?.enabled)
      .map(([slug]) => slug);
    expect(enabledSlugs).toEqual(['after-the-rain-corridor']);

    const stage = STAGING['after-the-rain-corridor'];
    expect(stage.look.hairStyle).toBe('afro');
    expect(stage.look.topKind).toBe('tuxedo');
    expect(stage.look.skirt).toBe(false);

    const piece = loadPiece('after-the-rain-corridor');
    const mats = new Materials();
    const uniforms = createComicUniforms(stage.comic, stage.mood.rim);
    // 저해상도(scale=0.4)에서도 셀 최소 픽셀 하한을 지켜 깜빡임을 억제한다
    updateComicCellSize(uniforms, 0.4);
    expect(uniforms.uCellPx.value).toBeGreaterThanOrEqual(4.5);

    const plainMat = mats.get('#383452', 'cloth');
    const comicMat = mats.getComic('#383452', 'cloth', 'cloth', uniforms);
    expect(comicMat).not.toBe(plainMat);
    // 코믹 재질은 무거운 MeshPhysicalMaterial 대신 경량 MeshLambertMaterial을 쓴다
    expect(comicMat.type).toBe('MeshLambertMaterial');

    const outlineMat = makeOutlineMaterial('#0c0812', 0.0026);
    expect(outlineMat.type).toBe('MeshBasicMaterial');
    outlineMat.dispose();

    // HandVelocityTrack은 추가 HandPath.sample 호출 없이 결정적 수평 속도를 반환한다
    const track = new HandVelocityTrack(piece.notes);
    expect(track.vxAt(0, 51.4)).toBe(track.vxAt(0, 51.4));
    expect(track.vxAt(1, -10)).toBe(0);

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

    // 순차 재생 vs 중간 탐색 결정성(코믹 모션 유니폼 포함)
    const fresh = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression,
      { config: stage.comic, uniforms: createComicUniforms(stage.comic, stage.mood.rim) },
    );
    fresh.root.position.copy(PIANIST_AT);
    for (let t = 49; t <= 51.4 + 1e-6; t += 1 / 60) man.update(t, 1 / 60, 0, 1);
    man.update(51.4, 1 / 60, 0, 1);
    fresh.update(51.4, 1 / 60, 0, 1);
    expect(man.root.getObjectByName('handR').position.distanceTo(fresh.root.getObjectByName('handR').position)).toBeLessThan(1e-6);

    man.dispose();
    fresh.dispose();
    mats.dispose();
  });

  test('접촉 그림자와 빠른 손 동작선: 차분한 구절·따라 치기·동작 줄이기에서 숨고, 빠른 도약에서도 건반을 가리지 않는다', ({
    isMobile,
  }) => {
    test.skip(isMobile, '효과 경계 검증은 데스크톱에서 한 번');
    // 1) 건반 접촉 그림자
    const shadows = new ComicKeyShadows();
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 0, false);
    expect(shadows.mesh.visible).toBe(true);
    // 따라 치기(plain)나 무릎 휴식(rest=1)에서는 숨긴다
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 0, true);
    expect(shadows.mesh.visible).toBe(false);
    shadows.update([{ midi: 60, x: keyX(60), z: -0.04, pressure: 0.9 }], 1, false);
    expect(shadows.mesh.visible).toBe(false);
    shadows.dispose();

    // 2) 빠른 구절 손 동작선
    const lines = new ComicMotionLines('#a8cce8');
    const calmHands = [
      { wrist: new Vector3(-0.2, 0.77, 0.08), velocity: new Vector3(0.2, 0, 0) },
      { wrist: new Vector3(0.2, 0.77, 0.08), velocity: new Vector3(-0.15, 0, 0) },
    ];
    lines.update(calmHands, true, 0);
    expect(lines.group.children.some((c) => c.visible)).toBe(false);

    const fastHands = [
      { wrist: new Vector3(-0.2, 0.77, 0.05), velocity: new Vector3(1.1, 0, 0) },
      { wrist: new Vector3(0.2, 0.77, 0.05), velocity: new Vector3(0.1, 0, 0) },
    ];
    // 따라 치기·동작 줄이기(enabled=false)에서는 빠른 도약에도 완전히 숨긴다
    lines.update(fastHands, false, 0);
    expect(lines.group.children.some((c) => c.visible)).toBe(false);

    // 빠른 왼손 이동에서만 3가닥이 켜지고, 모두 건반 윗면(KEY_TOP) 위·건반 앞끝(+z) 바깥에 놓인다
    lines.update(fastHands, true, 0);
    const visible = lines.group.children.filter((c) => c.visible);
    expect(visible.length).toBe(3);
    for (const m of visible) {
      expect(m.position.y).toBeGreaterThan(KEY_TOP + 0.03);
      expect(m.position.z).toBeGreaterThanOrEqual(0.015);
    }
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

test('브라우저: 비가 그친 복도 코믹 표현 기본 활성화, ?comic=0 비교 토글, ?q=low·따라 치기 무오류', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(180_000);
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

  if (!isMobile) {
    // 2) ?comic=0 비교 토글: 같은 곡을 기존 표현(default)으로 나란히 비교할 수 있다
    const venueDefault = await enterRecital(page, '/works/after-the-rain-corridor/play?q=low&npc=0&comic=0&t=54');
    await expect(venueDefault.locator('.pr')).toHaveAttribute('data-style', 'default');
  }
  expect(errors).toEqual([]);
});
