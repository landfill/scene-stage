// 거리의 물건과 때: 현실감과 공간감은 '있을 자리에 있는 것'에서 나온다(MengTo의 방법: 실제 등기구 자리의 빛,
// 반복 부재의 마모, 물 흐름). 가로등(깃발·공기 속 빛·그림자), 길 위 줄전구, 극장 차양 전구, 52번가 카드룸의 포커 칩 간판과
// 입간판, 벤치·휴지통, 자전거 거치대, 맨홀·배수로, 주소 판, 그리고 벽·물건 밑동의 접지 그림자와 창 아래 빗물 자국.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, box, glowQuad, groundBlob, groundStrip, quadGeo, rod } from './kit';
import { AFRAME, BAR, BAR_AFRAME, BEDS, BENCHES, BIKES, HILL_BARRICADE, HALL_BANNER, LAMPS, MARQUEE, SCULPTURE, SIGNS, TREES, type VenueId, signNormal } from './layout';
import type { UV } from './labels';
import type { Place, Quad } from './district';
import type { StreetLight } from './wet';

const WARM = new THREE.Color('#ffc078');
const NEON_RED = new THREE.Color('#ff3355');
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 가로등 갓 바로 밑의 발광면 중심 */
export const lampHead = ({ x, z, arm }: (typeof LAMPS)[number]) => V(x + arm * 0.95, 4.868, z);

const HAZE_TOP = 0.12, HAZE_BASE = 1.9;

/** 가로등 빛을 비스듬히 스치는 시선일수록 옅게 한다. 빛은 더해지므로 앞뒷면 순서는 무관하다. */
export function lampHaze(map: THREE.Texture) {
  const mat = new THREE.MeshBasicMaterial({
    map,
    color: new THREE.Color('#ffcf98').multiplyScalar(0.07),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
  mat.onBeforeCompile = (sh) => {
    // 위아래 반지름 차이가 큰 빛기둥에서 삼각형 경계가 드러나지 않도록 반지름을 곱해 보간한다.
    const varyings = 'varying vec3 vHazeNormal, vHazeView;\n';
    sh.vertexShader = varyings + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  vHazeNormal = normalMatrix * normal * mix(${HAZE_BASE}, ${HAZE_TOP}, uv.y);
  vHazeView = mvPosition.xyz;`,
    );
    sh.fragmentShader = varyings + sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
  float facing = dot(normalize(vHazeNormal), normalize(vHazeView));
  diffuseColor.a *= facing * facing;`,
    );
  };
  return mat;
}

/** 위아래는 막대에 고정하고 가운데만 살짝 부푼 천. 양면의 글자가 모두 바로 읽히도록 뒷면 UV를 뒤집는다. */
function lampBanner(height: number) {
  const front = new THREE.PlaneGeometry(0.52, height, 6, 4);
  const back = front.clone().rotateY(Math.PI);
  const g = mergeGeometries([front, back]);
  const pos = g.attributes.position;
  const tint = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / height;
    const tension = 1 - 4 * y * y;
    const fold = 16 * pos.getX(i) + 2 * y;
    pos.setZ(i, tension * (0.038 + 0.014 * Math.sin(fold)));
    const light = 0.62 + 0.08 * y + 0.06 * tension * Math.cos(fold);
    tint.setXYZ(i, light, light, light);
  }
  g.setAttribute('color', tint);
  return g;
}

export interface PropTex {
  banners: THREE.Texture[];
  chalk: THREE.Texture;
  /** 12번가 재즈바 입간판(오늘의 연주 또는 벽 밖 곡 셋 리스트) */
  setList: THREE.Texture;
  /** 12번가 재즈바 셋 리스트 칠판의 선택 가능한 줄(넘친 곡이 있을 때만) */
  chalkRows: { slug: string; uv: UV }[];
  chipFace: THREE.Texture;
  chipEdge: THREE.Texture;
  plates: Map<VenueId, THREE.Texture>;
  /** 88번가 피아노홀 벽의 공연 깃발 둘 */
  concert: THREE.Texture[];
  /** 갤러리 기획전 현수막 */
  exhibition: THREE.Texture;
  /** 갤러리 유리의 흰 글자 */
  vinyl: THREE.Texture;
  /** 언덕 길 들머리 출입금지 바리케이드(사선 경고 띠·철판 표지) */
  hazard: THREE.Texture;
  noEntry: THREE.Texture;
}
export interface PropPlaces {
  hall: Place;
  bar: Place;
  cinema: Place;
  gallery: Place;
  cafe: Place;
}

/** 정면 바닥의 띠(벽에 붙은 w0에서 바깥으로) */
function facadeStrip(P: Place, u0: number, u1: number, w0: number, width: number) {
  return quadGeo([P.p(u0, 0.007, w0), P.p(u1, 0.007, w0), P.p(u1, 0.007, w0 + width), P.p(u0, 0.007, w0 + width)], V(0, 1, 0));
}
/** 정면 벽의 세운 띠(아래 y0에서 위로 h, 벽에서 w만큼 앞) */
function wallStrip(P: Place, u0: number, u1: number, y0: number, h: number, w = 0.012) {
  const out = P.p(0, 0, 1).sub(P.p(0, 0, 0));
  return quadGeo([P.p(u0, y0, w), P.p(u1, y0, w), P.p(u1, y0 + h, w), P.p(u0, y0 + h, w)], out);
}

export function buildProps(b: Batch, scene: THREE.Scene, places: PropPlaces, bollards: [number, number][], tex: PropTex, high: boolean) {
  const lights: THREE.SpotLight[] = [];
  const chalkLines = new Map<string, Quad>();
  /** 입간판: 경첩에서 앞뒤로 기댄 두 판, 앞면(face 쪽)에 칠판 */
  const aFrame = (x: number, z: number, face: number, board: THREE.Texture, rows: PropTex['chalkRows'] = []) => {
    const base = new THREE.Matrix4().makeRotationY(face + Math.PI / 2).setPosition(x, 0, z);
    if (rows.length) base.scale(V(1.65, 1.65, 1.65));
    for (const s of [-1, 1]) {
      const m = base.clone().multiply(new THREE.Matrix4().setPosition(0, 0.95, 0)).multiply(new THREE.Matrix4().makeRotationX(s * 0.2)).multiply(new THREE.Matrix4().setPosition(0, -0.49, 0));
      b.put('wood', box(0.64, 0.98, 0.03, [1, 1]), m);
      // 광장을 보는 다리의 바깥 면에 칠판을 붙인다.
      if (s > 0) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.82), new THREE.MeshBasicMaterial({ map: board, color: new THREE.Color(0.7, 0.7, 0.7) }));
        mesh.applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -0.017)));
        scene.add(mesh);
        const point = (u: number, v: number) => V((u - 0.5) * 0.54, (0.5 - v) * 0.82, 0).applyMatrix4(mesh.matrix);
        for (const { slug, uv } of rows) {
          chalkLines.set(slug, [point(uv.u0, uv.v1), point(uv.u1, uv.v1), point(uv.u1, uv.v0), point(uv.u0, uv.v0)]);
        }
      }
    }
    b.put('aoBlob', groundBlob(x, z, 1.0, 0.8, face));
  };
  const plantLights: { x: number; y: number; z: number; k: number }[] = [];
  const highlights: StreetLight[] = [];
  const glow = (position: THREE.Vector3, reflection: number, halo: number, color = WARM) =>
    highlights.push({ position, reflection, halo, color });
  const bulbs: THREE.Matrix4[] = [];
  const bulb = (x: number, y: number, z: number, s = 1) => {
    bulbs.push(new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y, z));
    if (s === 1) glow(V(x, y, z), 0.27, 0.5);
  };
  for (const [x, z] of bollards) glow(V(x, 0.78, z), 0.41, 0.65);
  const { hall, bar, cinema, gallery, cafe } = places;
  const warmGlass = new THREE.Color('#ffb671'), coolGlass = new THREE.Color('#9cbcff');
  for (const u of [-3.5, -1.8, 0, 1.8, 3.5]) glow(hall.p(u, 3.25, 0.3), 0.30, 0, warmGlass);
  for (const u of [-3.2, 0, 3.2]) glow(hall.p(u, 9, 0.12), 0.46, 0, new THREE.Color('#ffda8f'));
  for (const u of [-6.5, 0, 6.5]) {
    glow(gallery.p(u, 2.8, -0.5), 0.27, 0, coolGlass);
    glow(cinema.p(u, 3.1, 0.9), 0.44, 0, warmGlass);
  }
  glow(cinema.p(-8.55, 6, 0.8), 0.46, 0, warmGlass);
  glow(cafe.p(0, 4.4, 0.1), 0.65, 0, NEON_RED);
  glow(bar.p(-4.3, 5, 0.6), 0.76, 0, new THREE.Color('#6bc8ff'));
  glow(bar.p(0, 4.5, 0.1), 0.57, 0);
  for (const P of [bar, cafe])
    for (const u of [-3, 0, 3]) glow(P.p(u, 1.6, 0), 0.27, 0, warmGlass);

  // ── 가로등 ──────────────────────────────────────────────
  const bottom = 3.06, top = 4.36;
  const banner = lampBanner(top - bottom);
  let hallBanner: Quad | undefined;
  for (const L of LAMPS) {
    const { x, z, arm } = L;
    const head = lampHead(L);
    glow(head, 0.72, 2.35);
    const hx = head.x;
    b.put('steel', new THREE.CylinderGeometry(0.17, 0.21, 0.5, 16), new THREE.Matrix4().setPosition(x, 0.25, z));
    b.put('steel', new THREE.CylinderGeometry(0.055, 0.075, 4.6, 12), new THREE.Matrix4().setPosition(x, 2.8, z));
    b.put('steel', new THREE.CylinderGeometry(0.07, 0.055, 0.12, 12), new THREE.Matrix4().setPosition(x, 5.16, z));
    b.put('steel', rod(V(x, 5.0, z), V(hx, 4.98, z), 0.035));
    b.put('steel', rod(V(x, 4.7, z), V(x + arm * 0.5, 4.99, z), 0.018));
    b.put('steel', box(0.62, 0.11, 0.26), new THREE.Matrix4().setPosition(hx, 4.93, z));
    b.put('lampHot', box(0.52, 0.012, 0.18), new THREE.Matrix4().setPosition(head));
    // 실제 빛을 쓰는 등(그림자 등, 높음)은 빛 무늬 없이 그 빛이 바닥을 밝힌다(둘이 겹치면 바닥이 하얗게 뜨고 그림자가 묻힌다)
    if (!(L.shadow && high)) b.put('pool', glowQuad(5.4, 5.4, WARM, 0.5, true), new THREE.Matrix4().setPosition(hx, 0.011, z));
    b.put('haze', new THREE.CylinderGeometry(HAZE_TOP, HAZE_BASE, 4.75, 24, 1, true), new THREE.Matrix4().setPosition(hx, 4.86 - 2.375, z));
    b.put('aoBlob', groundBlob(x, z, 1.0));
    plantLights.push({ x: hx, y: 1.5, z, k: 2.2 });
    if (L.banner !== undefined) {
      for (const y of [bottom, top]) b.put('steel', rod(V(x, y, z), V(x + arm * 0.64, y, z), 0.016));
      const t = tex.banners[L.banner % tex.banners.length];
      const m = new THREE.Mesh(banner, new THREE.MeshBasicMaterial({ map: t, vertexColors: true }));
      const center = x + arm * 0.36;
      m.position.set(center, (bottom + top) / 2, z);
      if (L.banner === HALL_BANNER) {
        hallBanner = [V(center - 0.26, bottom, z), V(center + 0.26, bottom, z), V(center + 0.26, top, z), V(center - 0.26, top, z)];
      }
      scene.add(m);
    }
    if (L.shadow && high) {
      const s = new THREE.SpotLight('#ffd9a6', 120, 18, 1.05, 0.6, 1.8);
      s.position.set(hx, 4.84, z);
      s.target.position.set(hx, 0, z);
      s.castShadow = true;
      s.shadow.mapSize.set(1024, 1024);
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 17;
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      scene.add(s, s.target);
      lights.push(s);
    }
  }

  // ── 길 위 줄전구(갤러리 위층 벽 ↔ 극장 벽돌 벽) ─────────────
  for (const [za, zb, ya, yb] of [
    [4.0, 5.6, 6.1, 5.85],
    [9.6, 10.6, 4.76, 4.61],
    [15.0, 15.6, 4.45, 4.3],
  ]) {
    const a = V(-5.27, ya, za),
      c = V(5.36, yb, zb);
    const pts: THREE.Vector3[] = [];
    const sag = 0.85;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(a.clone().lerp(c, t).add(V(0, -sag * 4 * t * (1 - t), 0)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    b.put('steel', new THREE.TubeGeometry(curve, 48, 0.008, 4, false));
    const n = Math.round(curve.getLength() / 0.55);
    for (let i = 1; i < n; i++) {
      const p = curve.getPointAt(i / n);
      b.put('steel', box(0.006, 0.07, 0.006), new THREE.Matrix4().setPosition(p.x, p.y - 0.035, p.z));
      bulb(p.x, p.y - 0.1, p.z);
    }
    for (const e of [a, c]) b.put('steel', box(0.1, 0.1, 0.04), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(e.x, e.y, e.z));
  }

  // ── 극장 차양 둘레의 전구 ─────────────────────────────────
  {
    const P = places.cinema;
    const y0 = MARQUEE.y,
      y1 = MARQUEE.y + MARQUEE.h,
      w = MARQUEE.d + 0.03;
    for (let u = -2.1; u <= 2.101; u += 0.21) {
      const t = P.p(u, y1 + 0.025, w),
        btm = P.p(u, y0 - 0.015, w);
      bulb(t.x, t.y, t.z, 0.55);
      bulb(btm.x, btm.y, btm.z, 0.55);
    }
    for (const u of [-2.18, 2.18])
      for (let y = y0 + 0.15; y <= y1 - 0.1 + 1e-3; y += 0.19) {
        const p = P.p(u, y, w);
        bulb(p.x, p.y, p.z, 0.55);
      }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const p = P.p(side * (MARQUEE.w / 2 + 0.028), y0 + 0.55, (i + 0.5) * MARQUEE.d / 6);
        bulb(p.x, p.y, p.z, 0.72);
      }
    }
    // 세로 간판을 벽에 잡아 매는 받침
    for (const y of [8.0, 4.8]) b.put('steel', box(0.05, 0.05, 0.16), P.m(-8.55, y, 0.07));
  }

  // ── 건물마다 성격에 맞는 간판 ───────────────────────────────
  const hang = (P: Place, u: number, yTop: number, w: number, h: number, t: THREE.Texture, k = 0.7) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) }));
    m.applyMatrix4(P.m(u, yTop - h / 2, 0.1));
    scene.add(m);
    // 위 막대와 벽 받침
    b.put('steel', box(w + 0.16, 0.045, 0.045), P.m(u, yTop + 0.03, 0.1));
    for (const s of [-1, 1]) b.put('steel', box(0.04, 0.04, 0.1), P.m(u + s * (w / 2 + 0.04), yTop + 0.03, 0.05));
  };
  // 88번가 피아노홀: 유리 로비 양옆 강판 벽에 길게 드리운 공연 깃발(건반·LIVE)
  hang(places.hall, -12.3, 10.4, 1.3, 4.2, tex.concert[0]);
  hang(places.hall, 12.3, 10.4, 1.3, 4.2, tex.concert[1 % tex.concert.length]);
  // 24번가 극장: 세로 간판 두 면 둘레의 전구(옛 극장식)
  {
    const P = places.cinema;
    for (const s of [-1, 1]) {
      // 간판 상자(두께 0.16)의 면보다 바깥에 걸어 반쯤 묻히지 않게
      const u = -8.55 + s * 0.13;
      for (let w = 0.17; w <= 1.031; w += 0.215) {
        for (const y of [8.17, 4.63]) {
          const p = P.p(u, y, w);
          bulb(p.x, p.y, p.z, 0.8);
        }
      }
      for (let y = 4.83; y <= 8.0; y += 0.2)
        for (const w of [0.17, 1.03]) {
          const p = P.p(u, y, w);
          bulb(p.x, p.y, p.z, 0.8);
        }
    }
  }
  // 1번가 갤러리: 위층 콘크리트 벽의 기획전 현수막과 그 위 그림 조명, 문 옆 유리의 흰 글자
  {
    const P = places.gallery;
    hang(P, -1.6, 9.25, 2.1, 4.2, tex.exhibition, 0.78);
    for (const s of [-1, 1]) {
      b.put('steel', rod(P.p(-1.6 + s * 0.6, 9.62, 0), P.p(-1.6 + s * 0.6, 9.62, 0.45), 0.015));
      b.put('steel', box(0.36, 0.06, 0.1), P.m(-1.6 + s * 0.6, 9.6, 0.48));
      b.put('lamp', box(0.32, 0.012, 0.06), P.m(-1.6 + s * 0.6, 9.565, 0.48));
    }
    b.put('down', glowQuad(2.8, 4.8, new THREE.Color('#ffd9a8'), 0.32, false), P.m(-1.6, 9.55 - 2.4, 0.036));
    const vm = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.53),
      new THREE.MeshBasicMaterial({ map: tex.vinyl, transparent: true, depthWrite: false, color: new THREE.Color(0.85, 0.85, 0.85) }),
    );
    vm.applyMatrix4(P.m(2.3, 1.55, -1.19));
    scene.add(vm);
  }

  // ── 52번가 카드룸: 벽에서 내민 포커 칩 간판, 네온이 벽돌에 번진 붉은빛, 입간판 ────
  {
    const P = places.cafe;
    const chip = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 64, 1), [
      new THREE.MeshBasicMaterial({ map: tex.chipEdge, color: new THREE.Color(0.85, 0.85, 0.85) }),
      new THREE.MeshBasicMaterial({ map: tex.chipFace, color: new THREE.Color(0.9, 0.9, 0.9) }),
      new THREE.MeshBasicMaterial({ map: tex.chipFace, color: new THREE.Color(0.9, 0.9, 0.9) }),
    ]);
    // 칩 앞면이 광장을 보게 벽에서 조금 띄워 단다(두꺼운 옆면은 비스듬히 볼 때 보인다)
    chip.applyMatrix4(P.m(-5.7, 4.25, 0.2).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
    chip.name = 'chip-sign';
    scene.add(chip);
    for (const [du, dy] of [
      [-0.32, 0.32],
      [0.32, -0.32],
    ])
      b.put('steel', rod(P.p(-5.7 + du, 4.25 + dy, 0), P.p(-5.7 + du, 4.25 + dy, 0.15), 0.018));
    b.put('pool', glowQuad(2.6, 2.6, new THREE.Color('#ff6a5a'), 0.22, false), P.m(-5.7, 4.25, 0.03));
    b.put('pool', glowQuad(6.2, 2.4, NEON_RED, 0.2, false), P.m(0, 4.42, 0.03));
    // 입간판: 칠판이 광장 쪽(-x, 조금 남쪽)을 본다. 칠판 면의 방향은 (-cos face, sin face)
    aFrame(AFRAME.x, AFRAME.z, Math.atan2(0.34, 0.94), tex.chalk);
  }
  // 12번가 재즈바 입간판: 칠판이 광장 쪽(+x, 조금 남쪽)을 본다. 칠판 면의 방향은 (-cos face, sin face)
  aFrame(BAR_AFRAME.x, BAR_AFRAME.z, Math.atan2(0.34, -0.94), tex.setList, tex.chalkRows);

  // ── 언덕 길 들머리: A형 출입금지 바리케이드 ──────────────────
  {
    const { x, z, face } = HILL_BARRICADE;
    const fl = Math.hypot(face.x, face.z) || 1;
    const nx = face.x / fl,
      nz = face.z / fl;
    const ry = Math.atan2(nx, nz);
    const base = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
    const localM = (u: number, y: number, w: number, rx = 0, lry = 0) =>
      base.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, lry, 0, 'YXZ')).setPosition(u, y, w));
    const localP = (u: number, y: number, w: number) => V(u, y, w).applyMatrix4(base);

    const legX = 0.52;
    const legTop = 1.02;
    const legSpread = 0.26;
    const topOff = 0.025;
    const tilt = Math.atan2(legSpread - topOff, legTop - 0.025);
    const sinT = Math.sin(tilt),
      cosT = Math.cos(tilt);
    const wf = (y: number) => legSpread - (legSpread - topOff) * ((y - 0.025) / (legTop - 0.025));

    // 양쪽 A형 철제 다리, 경첩, 접이식 버팀대, 고무 발
    for (const s of [-1, 1]) {
      const u = s * legX;
      b.put('steel', rod(localP(u, 0.025, legSpread), localP(u, legTop, topOff), 0.022));
      b.put('steel', rod(localP(u, 0.025, -legSpread), localP(u, legTop, -topOff), 0.022));
      b.put('steel', rod(localP(u, 0.36, -0.175), localP(u, 0.36, 0.175), 0.013));
      b.put('steel', box(0.055, 0.055, 0.09), localM(u, legTop, 0));
      for (const fw of [-legSpread, legSpread]) b.put('rubber', box(0.065, 0.028, 0.075), localM(u, 0.014, fw));
    }
    // 위 가로대
    b.put('steel', box(legX * 2 + 0.06, 0.036, 0.036), localM(0, legTop, 0));

    // 사선 경고 띠 재질·철판 표지 재질(가로등 빛과 그림자·젖은 바닥 반사를 함께 받는다)
    const stripeMat = new THREE.MeshStandardMaterial({
      map: tex.hazard,
      emissive: '#ffcf94',
      emissiveMap: tex.hazard,
      emissiveIntensity: 0.24,
      roughness: 0.62,
      metalness: 0.18,
    });
    const signMat = new THREE.MeshStandardMaterial({
      map: tex.noEntry,
      emissive: '#ffdfb8',
      emissiveMap: tex.noEntry,
      emissiveIntensity: 0.26,
      roughness: 0.58,
      metalness: 0.22,
    });
    const putStripeBar = (y: number, h: number, front: boolean) => {
      const d = 0.028;
      const off = 0.022 + d / 2;
      const wPos = wf(y) + off * cosT;
      const m = localM(0, y + off * sinT, front ? wPos : -wPos, -tilt, front ? 0 : Math.PI);
      b.put('steel', box(1.18, h, d), m);
      const faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, h), stripeMat);
      faceMesh.applyMatrix4(m.clone().multiply(new THREE.Matrix4().setPosition(0, 0, d / 2 + 0.002)));
      faceMesh.name = 'hill-barricade-stripe';
      scene.add(faceMesh);
    };
    putStripeBar(0.9, 0.15, true);
    putStripeBar(0.29, 0.13, true);
    putStripeBar(0.9, 0.15, false);

    // 앞면 세로 고정 띠와 낡은 철판 표지
    const strapOff = 0.022 + 0.007;
    for (const sx of [-0.32, 0.32]) {
      b.put('steel', box(0.032, 0.62, 0.014), localM(sx, 0.6 + strapOff * sinT, wf(0.6) + strapOff * cosT, -tilt));
    }
    const plateD = 0.02;
    const plateOff = 0.022 + 0.014 + plateD / 2;
    const plateM = localM(0, 0.6 + plateOff * sinT, wf(0.6) + plateOff * cosT, -tilt);
    b.put('corten', box(0.88, 0.44, plateD, [1.5, 3]), plateM);
    const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.41), signMat);
    plateMesh.applyMatrix4(plateM.clone().multiply(new THREE.Matrix4().setPosition(0, 0, plateD / 2 + 0.002)));
    plateMesh.name = 'hill-barricade-sign';
    scene.add(plateMesh);
    for (const bx of [-0.38, 0.38])
      for (const by of [-0.17, 0.17])
        b.put('steel', box(0.022, 0.022, 0.012), plateM.clone().multiply(new THREE.Matrix4().setPosition(bx, by, plateD / 2 + 0.004)));

    b.put('aoBlob', groundBlob(x, z, 1.65, 0.95, ry));
  }

  // ── 광장 벤치와 휴지통 ───────────────────────────────────
  for (const B of BENCHES) {
    const m = (x: number, y: number, z: number) => new THREE.Matrix4().setPosition(B.x + x, y, B.z + z);
    b.put('concrete', box(1.7, 0.4, 0.42, [2.4, 1.2]), m(0, 0.2, 0));
    for (let k = -2; k <= 2; k++) b.put('wood', box(2.0, 0.045, 0.085, [1, 1]), m(0, 0.425, k * 0.1));
    for (const y of [0.64, 0.78]) b.put('wood', box(2.0, 0.08, 0.035, [1, 1]), m(0, y, 0.27));
    for (const x of [-0.8, 0.8]) b.put('steel', box(0.04, 0.42, 0.04), m(x, 0.62, 0.27));
    b.put('aoBlob', groundBlob(B.x, B.z + 0.05, 2.7, 1.2));
    b.put('steel', new THREE.CylinderGeometry(0.24, 0.22, 0.82, 20), new THREE.Matrix4().setPosition(B.bin, 0.41, B.z));
    b.put('steel', new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), new THREE.Matrix4().setPosition(B.bin, 0.845, B.z));
    b.put('aoBlob', groundBlob(B.bin, B.z, 0.8));
  }

  // ── 자전거 거치대와 자전거 두 대 ───────────────────────────
  {
    const { x, z } = BIKES;
    const rx = x - 0.3; // 거치대는 길가 쪽
    for (const zc of [-0.45, 0.45]) {
      b.put('steel', rod(V(rx, 0, zc + z - 0.35), V(rx, 0.75, zc + z - 0.35), 0.022));
      b.put('steel', rod(V(rx, 0.75, zc + z - 0.35), V(rx, 0.75, zc + z + 0.35), 0.022));
      b.put('steel', rod(V(rx, 0.75, zc + z + 0.35), V(rx, 0, zc + z + 0.35), 0.022));
    }
    bicycle(b, x - 0.05, z - 0.15, 0, 'paintA', 0.07);
    bicycle(b, x + 0.55, z + 0.2, Math.PI, 'paintB', -0.06);
    b.put('aoBlob', groundBlob(x + 0.2, z, 1.6, 2.4));
  }

  // ── 바닥: 맨홀, 길 양쪽의 배수로 ───────────────────────────
  for (const [mx, mz, ry] of [
    [-1.6, 19.5, 0.3],
    [1.9, 4.5, 1.1],
    [-4.6, -17.6, 2.0],
    [5.4, -6.8, 0.7],
  ])
    b.put('iron', new THREE.CircleGeometry(0.36, 32).rotateX(-Math.PI / 2).applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(mx, 0.004, mz)));
  for (const x of [-3.30, 2.92]) {
    const g = new THREE.PlaneGeometry(0.13, 28.5).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * (28.5 / 0.25));
    b.put('grate', g.applyMatrix4(new THREE.Matrix4().setPosition(x, 0.004, 15.6)));
  }

  // ── 주소 판(파란 법랑) ────────────────────────────────────
  const plate = (P: Place, u: number, id: VenueId, y = 2.7) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.2), new THREE.MeshBasicMaterial({ map: tex.plates.get(id)!, color: new THREE.Color(0.55, 0.55, 0.55) }));
    m.applyMatrix4(P.m(u, y, 0.02));
    scene.add(m);
  };
  plate(places.hall, -13.4, 'hall');
  plate(places.cinema, 8.55, 'cinema');
  plate(places.gallery, -8.5, 'gallery');
  plate(places.cafe, 6.0, 'cafe');
  plate(places.bar, -7.2, 'bar', 2.4);

  // ── 접지 그림자: 벽·단·화단 밑동, 물건 아래 ─────────────────
  {
    b.put('aoLine', facadeStrip(hall, -9, 9, 1.2, 0.6));
    b.put('aoLine', facadeStrip(bar, -4.4, 4.4, 0, 0.6));
    for (const s of [-1, 1]) {
      b.put('aoLine', facadeStrip(hall, s * 9, s * 14, 0, 0.75));
      b.put('stain', facadeStrip(hall, s * 4.6, s * 14, 0, 0.55)); // 내후성 강판의 녹물
    }
    b.put('aoLine', facadeStrip(cinema, -4.95, 4.95, 0, 0.6));
    for (const s of [-1, 1]) b.put('aoLine', facadeStrip(cinema, s * 4.95, s * 9, 1.9, 0.5));
    b.put('aoLine', facadeStrip(gallery, -9, 9, 1.0, 0.55));
    b.put('aoLine', facadeStrip(cafe, -6.5, 6.5, 0, 0.6));
    // 벽돌 밑동의 때(문 앞은 비운다)
    for (const [P, ranges] of [
      [cinema, [[-4.95, -1.25], [1.25, 4.95]]],
      [cafe, [[-6.5, -1.15], [1.15, 6.5]]],
      [bar, [[-4.4, -1.15], [1.15, 4.4]]],
    ] as const)
      for (const [u0, u1] of ranges) b.put('aoLine', wallStrip(P, u0, u1, 0, 0.7));
    // 화단 둘레
    for (const { x0, x1, z0, z1 } of BEDS) {
      b.put('aoLine', groundStrip(x0, z0, x1, z0, 0, -1, 0.5));
      b.put('aoLine', groundStrip(x0, z1, x1, z1, 0, 1, 0.5));
      b.put('aoLine', groundStrip(x0, z0, x0, z1, -1, 0, 0.5));
      b.put('aoLine', groundStrip(x1, z0, x1, z1, 1, 0, 0.5));
    }
    for (const [x, z] of bollards) b.put('aoBlob', groundBlob(x, z, 0.6));
    b.put('aoBlob', groundBlob(SCULPTURE.x, SCULPTURE.z, 5.9));
    b.put('aoBlob', groundBlob(TREES[0].x, TREES[0].z, 5.6));
    b.put('aoBlob', groundBlob(TREES[1].x, TREES[1].z, 2.7));
    for (const sg of SIGNS) {
      const n = signNormal(sg);
      b.put('aoBlob', groundBlob(sg.x, sg.z, 2.2, 0.9, Math.atan2(n.x, n.z)));
    }
  }

  // ── 창 아래·지붕 테두리 아래로 흘러내린 빗물 자국 ───────────
  {
    for (const u of [-6.9, 6.9]) b.put('streak', wallStrip(cinema, u - 1.45, u + 1.45, 2.9, 1.6));
    // 12번가 재즈바: 처마 띠 아래와 아치 창 둘레
    for (const [u0, u1] of [
      [-7.3, -5.9],
      [-2.9, -1.6],
      [5.2, 7.2],
    ])
      b.put('streak', wallStrip(bar, u0, u1, 4.85, 1.2));
    for (const s of [-1, 1]) b.put('streak', wallStrip(bar, s * BAR.window.u - 1.5, s * BAR.window.u + 1.5, 4.25, 0.9));
    for (const [u0, u1] of [
      [-4.9, -3.2],
      [3.2, 4.9],
    ])
      b.put('streak', wallStrip(cafe, u0 - 0.1, u1 + 0.1, 3.5, 1.5));
    for (const u of [-13, -11, -8.6, -6.2, 6.2, 8.6, 11, 13]) b.put('streak', wallStrip(hall, u - 1.0, u + 1.0, 7.6, 3.4, 0.006));
    b.put('streak', wallStrip(gallery, -5.7, -4.4, 3.8, 1.2));
    b.put('streak', wallStrip(gallery, 1.1, 3.9, 4.4, 1.2));
  }

  // 전구들: 하나의 인스턴스(블룸으로 번진다)
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd398').multiplyScalar(2.25) }), bulbs.length);
  bulbs.forEach((m, i) => bm.setMatrixAt(i, m));
  bm.instanceMatrix.needsUpdate = true;
  bm.computeBoundingSphere();
  bm.name = 'bulbs';
  scene.add(bm);
  return { lights, plantLights, chalkLines, highlights, hallBanner };
}

/** 자전거: 바퀴 둘, 다이아몬드 뼈대, 핸들, 안장. (x,z)가 가운데, ry로 방향, lean만큼 거치대 쪽으로 기운다 */
function bicycle(b: Batch, x: number, z: number, ry: number, paint: string, lean: number) {
  const M = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationZ(lean)).setPosition(x, 0, z);
  const put = (key: string, g: THREE.BufferGeometry) => b.put(key, g.applyMatrix4(M));
  for (const wz of [-0.52, 0.52]) {
    put('rubber', new THREE.TorusGeometry(0.33, 0.022, 8, 32).rotateY(Math.PI / 2).translate(0, 0.35, wz));
    put('steel', new THREE.TorusGeometry(0.3, 0.008, 4, 32).rotateY(Math.PI / 2).translate(0, 0.35, wz));
    put('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.1, 8).rotateZ(Math.PI / 2).translate(0, 0.35, wz));
  }
  const R = V(0, 0.35, -0.52),
    F = V(0, 0.35, 0.52),
    B = V(0, 0.3, -0.05),
    S = V(0, 0.84, -0.22),
    H = V(0, 0.86, 0.36),
    Hb = V(0, 0.7, 0.41);
  for (const [a, c, r] of [
    [B, S, 0.016],
    [S, H, 0.015],
    [B, Hb, 0.018],
    [B, R, 0.011],
    [S, R, 0.01],
    [H, Hb, 0.017],
  ] as const)
    put(paint, rod(a, c, r));
  put('steel', rod(Hb, F, 0.012));
  put('steel', rod(H, V(0, 0.98, 0.32), 0.012));
  put('steel', box(0.5, 0.022, 0.022).translate(0, 0.98, 0.32));
  put('rubber', box(0.09, 0.04, 0.24).translate(0, 0.9, -0.25));
}
