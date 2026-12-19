// 연출: 곡의 시간표에 맞춰 샷(장면+카메라)을 전환한다
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, k) => a + (b - a) * k;
const _p = new THREE.Vector3(), _l = new THREE.Vector3();

// 카메라 리그: 선형 이동 (k는 0..1 이상으로 연장 가능), rel=true면 stage.anchor 기준
function R(p0, p1, l0, l1, fov0 = 38, fov1 = fov0, o = {}) {
  const amp = o.sh ?? 0.008;
  return (k, loc, st, cam) => {
    const A = o.rel && st.anchor ? st.anchor : null;
    const ax = A ? A.x : 0, ay = o.relY && A ? A.y : 0, az = A && o.relZ ? A.z : 0;
    // 감속 이동: 빠르게 출발해 샷 끝에서 차분해진다 (lin 은 등속)
    const kc = Math.min(1.25, Math.max(0, k));
    const kk = o.lin ? kc : kc <= 1 ? kc * (1.6 - 0.6 * kc) : 1 + 0.4 * (kc - 1);
    _p.set(lerp(p0[0], p1[0], kk) + ax, lerp(p0[1], p1[1], kk) + ay, lerp(p0[2], p1[2], kk) + az);
    _l.set(lerp(l0[0], l1[0], kk) + ax, lerp(l0[1], l1[1], kk) + ay, lerp(l0[2], l1[2], kk) + az);
    if (o.lookAnchor && A) _l.add(A);
    if (o.spin && st.spin !== undefined && A) { const c = Math.cos(st.spin), s = Math.sin(st.spin); for (const v of [_p, _l]) { const dx = v.x - A.x, dz = v.z - A.z; v.x = A.x + dx * c + dz * s; v.z = A.z - dx * s + dz * c; } }
    _p.x += Math.sin(loc * 0.83 + 1.3) * amp + Math.sin(loc * 2.1) * amp * 0.4;
    _p.y += Math.sin(loc * 0.71 + 0.2) * amp * 0.7;
    _p.z += Math.sin(loc * 0.57 + 2.6) * amp * 0.6;
    _l.x += Math.sin(loc * 0.9) * amp * 0.5; _l.y += Math.sin(loc * 1.1 + 1) * amp * 0.4;
    cam.position.copy(_p); cam.lookAt(_l);
    return lerp(fov0, fov1, kk);
  };
}

const H = {
  wide: R([0, 3.0, 13.8], [0, 2.7, 10.2], [0, 2.3, 0], [0, 2.4, 0], 36),
  front: R([1.0, 2.3, 5.2], [0.4, 2.45, 3.5], [0, 2.35, 0.4], [0, 2.4, 0.4], 36),
  frontL: R([-1.2, 2.2, 4.6], [-0.5, 2.4, 3.2], [0, 2.3, 0.4], [0, 2.4, 0.4], 36),
  side: R([3.4, 2.6, 2.0], [2.5, 2.65, 2.9], [0, 2.6, 0.5], [0, 2.6, 0.5], 28),
  sideL: R([-3.0, 2.55, 3.0], [-2.2, 2.6, 2.3], [0, 2.55, 0.5], [0, 2.55, 0.6], 28),
  low: R([0.7, 1.3, 2.9], [0.2, 1.5, 2.1], [0, 2.3, 0.8], [0, 2.3, 0.9], 40),
  aud: R([4.0, 2.95, 11.8], [3.0, 2.85, 9.8], [0, 2.3, 0], [0, 2.4, 0.2], 36),
  back: R([-0.9, 2.5, -1.9], [-0.3, 2.45, -1.3], [0.2, 2.2, 8], [0.1, 2.2, 8], 42),
  top: R([0.6, 7.4, 4.6], [0.3, 5.0, 3.2], [0, 1.0, 0.5], [0, 1.9, 0.5], 40),
  hands: R([1.5, 2.4, 3.1], [1.0, 2.3, 2.6], [0.05, 2.25, 0.8], [0.05, 2.2, 0.8], 30),
  piano: R([-6.8, 2.2, -3.6], [-6.7, 2.05, -2.6], [-6.1, 1.9, 0.2], [-6.0, 1.95, 0.2], 34),
  listen: R([0.0, 2.25, 3.9], [0.5, 2.3, 3.0], [0, 2.2, 0.3], [0, 2.3, 0.3], 34),
  pull: R([0, 3.2, 9.0], [0, 4.4, 16.0], [0, 2.2, 0], [0, 2.4, 0], 38),
  truck: R([-6.0, 3.3, 9.5], [6.0, 3.0, 9.5], [0, 2.4, 0], [0, 2.4, 0], 40, 40, { sh: 0.004, lin: true }),
  bass: R([2.2, 2.1, 2.8], [2.9, 2.05, 2.3], [3.7, 1.8, -0.3], [3.7, 1.85, -0.3], 32),
  drum: R([4.0, 2.1, -0.9], [3.6, 2.0, -0.7], [1.9, 1.7, -3.6], [1.9, 1.75, -3.6], 34),
  intro: R([0, 3.3, 12.5], [0, 2.9, 10.0], [0, 2.4, 0], [0, 2.5, 0], 34),
  intro2: R([0.5, 2.4, 3.6], [0.25, 2.5, 2.9], [0, 2.35, 0.3], [0, 2.45, 0.3], 30),
  orbit: (k, loc, st, cam) => { const a = loc * 0.11; cam.position.set(Math.sin(a) * 5.5, 2.5, 5.5 + Math.cos(a) * 2); cam.lookAt(0, 2.3, 0.2); return 36; },
};
const D = {
  side: R([-4.2, 1.5, 5.8], [-0.5, 1.6, 5.2], [0.4, 1.15, 0], [0.4, 1.15, 0], 32, 32, { rel: true }),
  rear: R([-6.0, 1.0, 3.6], [-4.5, 1.3, 3.0], [3, 1.2, -3.5], [4, 1.3, -3.5], 38, 38, { rel: true }),
  front: R([8.0, 1.5, 5.2], [6.6, 1.4, 4.0], [0, 1.2, 0], [0, 1.2, 0], 34, 34, { rel: true }),
  wide: R([-13, 3.0, 12], [-7, 2.2, 9], [6, 0.2, -2], [7, 0.0, -2], 40, 40, { rel: true }),
};
const HO = {
  aerial: R([16, 21, 76], [4, 14.8, 42], [0, 13, -8], [0, 13.5, -8], 36),
  chairs: R([4.2, 13.0, 32.0], [3.0, 13.1, 30.0], [0, 13.1, 23], [0, 13.2, 23], 34),
  // 혼자: 빈 의자를 앞에 크게 두고, 그 너머에 앉은 그녀에게 초점
  empty: R([3.3, 13.3, 27.0], [2.6, 13.22, 26.5], [0.2, 12.95, 24], [0.1, 12.95, 24], 30),
  porch: R([0, 13.3, 9], [-2.0, 13.0, 4], [0, 14.0, -6], [0, 14.5, -6], 38),
  low: R([-6, 9.6, 52], [-2, 12.4, 38], [0, 14.5, -8], [0, 14.2, -8], 34),
};
const DA = {
  a: R([2.8, 1.55, 3.9], [0.6, 1.5, 3.7], [0, 1.4, -1], [0, 1.4, -1], 38),
  // 벽난로를 배경으로 고정: 두 사람이 돌면서 맞잡은 손이 카메라 앞을 지나간다
  hands: R([2.25, 0.05, -0.35], [2.0, 0.05, -0.45], [0, 0.0, -0.1], [0, 0.0, -0.1], 40, 40, { rel: true, relY: true, relZ: true }),
  face: R([0.7, 0.3, 3.5], [0.3, 0.25, 3.0], [0, 0.0, 0], [0, 0.0, 0], 36, 36, { rel: true, relY: true, relZ: true, spin: true }),
  fire: R([-2.5, 0.45, 1.3], [-2.0, 0.55, 1.0], [0, -0.1, 0], [0.2, -0.05, 0], 40, 40, { lookAnchor: true }),
  win: R([2.4, 1.3, 2.4], [1.2, 1.4, 2.1], [-0.3, 1.5, -3], [0, 1.5, -3], 36, 36),
};
const BE = {
  behind: R([-5.5, 1.1, -2.3], [-4.0, 1.2, -2.7], [4, 1.0, -0.7], [4, 1.0, -0.7], 34, 34, { rel: true }),
  side: R([-1.0, 0.95, 4.5], [2.4, 0.95, 4.1], [0.5, 1.0, -2.8], [1.0, 1.0, -2.8], 34, 34, { rel: true }),
  low: R([-4.2, 0.3, -1.8], [-3.2, 0.35, -2.1], [1.6, 0.75, -1.5], [1.8, 0.8, -1.7], 38, 38, { rel: true }),
  // 혼자: 뒤에서 높게, 한 줄로 이어진 발자국 끝에 작게 걷는 모습
  alone: R([-9.5, 3.6, -6.4], [-8.0, 3.2, -5.9], [0.8, 0.7, -2.4], [1.4, 0.7, -2.4], 34, 34, { rel: true }),
  aerial: R([-8, 7, -8], [-4, 5, -6], [3, 0.5, -1.5], [3.5, 0.5, -1.5], 36, 36, { rel: true }),
};
const NI = {
  over: R([1.4, 9.5, 5.2], [0.9, 9.3, 4.2], [0.2, 9.4, -3], [0.1, 9.45, -3], 36),
  side: R([3.2, 9.2, 1.5], [2.4, 9.3, 1.3], [-0.3, 9.3, 1.3], [-0.3, 9.35, 1.3], 30),
  wide: R([-6, 10.5, 10], [-3, 10, 8], [4, 9.5, -5], [4, 9.6, -5], 38),
  // 낮은 눈높이에서 올려다본다: 그녀 뒤로 바다가 아니라 밤하늘이 놓인다 (위에서 내려다보면 파도가 몸에 겹쳐 보인다)
  final: R([0.5, 8.55, 5.0], [1.7, 8.45, 8.4], [-0.25, 9.5, 0.4], [-0.3, 9.9, 0.4], 34),
};
const PX = () => 0;

// 시간표: t0, t1 (초), stage, cam, fade(초; 0 = 하드컷)
// dof: 얕은 심도의 세기(0 = 끔), focus: 초점을 둘 월드 좌표(없으면 장면의 focus/anchor)
// alone: 재현부(ALONE_FROM)부터의 기억 장면은 같은 자리에 그녀 혼자 남는다
const ALONE_FROM = 199;
const S = (t0, t1, stage, cam, fade, dof = 0, focus = null) => ({ t0, t1, stage, cam, fade, dof, focus: focus && V(...focus), alone: stage !== 'hall' && t0 >= ALONE_FROM });
const KEN = [0, 2.35, 0.45], PNO = [-6.0, 1.95, 0.2], BAS = [3.7, 1.85, -0.3];
const CUT = 0.16, DIS = 1.3;

export const SHOTS = [
  // 인트로 : 불 꺼진 홀에서 조명이 오른다
  S(0.0, 7.0, 'hall', H.intro, 0),
  S(7.0, 13.7, 'hall', H.intro2, 1.6, 0.8, KEN),
  // 테마 A
  S(13.7, 22.3, 'hall', H.front, CUT, 0.6, KEN),
  S(22.3, 30.0, 'hall', H.side, CUT, 1, KEN),
  S(30.0, 40.0, 'drive', D.side, DIS),
  S(40.0, 47.0, 'hall', H.low, DIS, 0.7, KEN),
  S(47.0, 56.0, 'house', HO.aerial, DIS),
  S(56.0, 62.0, 'hall', H.aud, DIS),
  S(62.0, 68.6, 'hall', H.back, CUT),
  // 상승부
  S(68.6, 76.0, 'hall', H.top, CUT),
  S(76.0, 86.0, 'beach', BE.behind, DIS),
  S(86.0, 92.0, 'hall', H.hands, DIS, 1, KEN),
  S(92.0, 98.8, 'drive', D.front, DIS), // 서로를 바라보는 얼굴이 보이는 마지막 드라이브
  // 간주 : 케니는 색소폰을 내리고, 로즈가 노래한다
  S(98.8, 106.0, 'hall', H.listen, DIS, 0.8, KEN),
  S(106.0, 110.5, 'dance', DA.a, DIS, 0.5),
  S(110.5, 113.5, 'dance', DA.face, CUT, 1),
  S(113.5, 119.5, 'pixelSunset', PX, 1.6),
  S(119.5, 126.0, 'hall', H.piano, 1.6, 1, PNO),
  S(126.0, 133.3, 'dance', DA.hands, DIS, 1),
  // 솔로
  S(133.3, 141.0, 'hall', H.truck, DIS),
  S(141.0, 149.0, 'hall', H.sideL, CUT, 1, KEN),
  S(149.0, 157.0, 'house', HO.chairs, DIS, 0.7),
  S(157.0, 165.0, 'hall', H.back, DIS),
  S(165.0, 173.5, 'night', NI.over, DIS),
  S(173.5, 180.0, 'hall', H.low, DIS, 0.7, KEN),
  S(180.0, 190.9, 'hall', H.frontL, CUT, 0.7, KEN),
  // 테마 재현
  S(190.9, 199.0, 'hall', H.front, CUT, 0.6, KEN),
  S(199.0, 207.0, 'house', HO.empty, DIS, 1, [-0.9, 13.25, 23.9]), // 같은 의자, 빈 옆자리
  S(207.0, 214.0, 'hall', H.side, DIS, 1, KEN),
  S(214.0, 222.0, 'beach', BE.alone, DIS),
  S(222.0, 229.0, 'hall', H.back, DIS), // 절정: 케니 어깨 너머로 객석의 라이터 불빛
  S(229.0, 236.0, 'pixelDusk', PX, 1.6),
  S(236.0, 243.0, 'hall', H.hands, 1.6, 1, KEN),
  S(243.0, 248.6, 'hall', H.bass, CUT, 1, BAS),
  // 아웃트로
  S(248.6, 275.0, 'night', NI.final, 2.0),
];

// 엔딩은 겹쳐 넘기지 않고 암전을 거쳐 들어간다 (무대 위 연주자 몸에 그녀가 겹쳐 보이지 않게)
SHOTS[SHOTS.length - 1].dip = true;

export const SHOT_COUNT = SHOTS.length;

export function shotIndexAt(t) {
  let lo = 0, hi = SHOTS.length - 1, r = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (SHOTS[m].t0 <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

// 현재 컷은 이미 화면에 있다. 다음 15초 안에 처음 등장할 무대만 준비한다.
export function nextStage(idx, t, stages) {
  for (let i = idx + 1; i < SHOTS.length && SHOTS[i].t0 <= t + 15; i++) {
    const name = SHOTS[i].stage;
    if (!stages[name]) return name;
  }
}

// 장면별 등장 횟수 (샷 오프셋용)
const occ = []; { const c = {}; SHOTS.forEach((s, i) => { occ[i] = c[s.stage] = (c[s.stage] ?? -1) + 1; }); }
export const occurrence = (i) => occ[i];

export const IDLE_CAM = H.orbit;

// 카메라 적용 (세로 화면에서는 가로 시야를 유지)
export function applyShot(shot, T, st, cam, aspect, idx) {
  const k = (T - shot.t0) / (shot.t1 - shot.t0);
  // 길게 끄는 음에서는 장면이 올려 준 push 만큼 살짝 밀고 들어간다
  const fov = shot.cam(k, T - shot.t0, st, cam) - (st.push || 0);
  setFov(cam, fov, aspect);
  return k;
}
export function setFov(cam, fov, aspect) {
  let f = fov;
  if (aspect < 16 / 9) { const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * (16 / 9)); f = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / aspect)); f = Math.min(f, 88); }
  if (Math.abs(cam.fov - f) > 0.01 || cam.aspect !== aspect) { cam.fov = f; cam.aspect = aspect; cam.updateProjectionMatrix(); }
}
