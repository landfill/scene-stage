// 거리의 사람들(NPC). 가까운 사람은 리깅 모델로, 나머지는 부위별 인스턴스로 그린다. 표정은 같은 그림을 쓴다.
// · 생김새(머리·얼굴·머리카락·옷·손)는 figure.ts. 여기서는 부위마다 InstancedMesh 하나로 그린다(사람이 몇이든 그리기 호출 수는 같다).
//   머리 모양·모자·코트 자락·옷깃·후드·가방은 그것을 가진 사람만큼만 그린다. 작은 부위(손·밑창·옷깃·후드·가방·휴대폰)는 바닥 반사에서 뺀다.
//   젖은 포장에 비치고, 가로등 그림자를 받는다.
import * as THREE from 'three';
import { hillY } from './district';
import { detailedCardPlayer } from './card-player';
import { crouchedPose, tiredFace } from './figure';
import { FACES, FACE_INK, HAIR_STYLES, HEAD, beretGeometry, bucketGeometry, collarGeometry, faceAtlas, faceCell, flowerGeometry, hairGeometries, hairTexture, handGeometry, hatGeometries, headGeometry, hoodGeometry, limbGeometries, scarfGeometry, shoeGeometries, skirtGeometry, toteGeometry } from './figure';
import { AFRAME, BAR, BENCHES, DECK_STOOL, SCULPTURE, STAND, TREES, VENUES, findRoute, onFacade, rng, slide, standsOf, walkable, yawToward, type Venue, type VenueId } from './layout';
import { ClosePool, type CloseAssets, type CloseModelId, type ClosePalette } from './npc-close';
import { SPEECH_STAYS, type Speaker } from './speech';

// ── 몸의 치수(키 1.72m 기준, 사람마다 키·체격 배율) ─────────────────
const HIP = 0.93; // 엉덩관절 높이(바로 섰을 때)
const THIGH = 0.43,
  SHIN = 0.42,
  ANKLE = 0.08,
  HIP_W = 0.09;
const SHO_Y = 0.44, // 골반에서 어깨까지
  SHO_W = 0.178,
  UPPER = 0.28,
  FORE = 0.25,
  NECK_Y = 0.5;

// ── 관절 값: 한 줄 배열(왼쪽 +0, 오른쪽 +1) ───────────────────────
// 앞으로 굽히기·흔들기는 +(X축), 몸 돌리기는 왼쪽으로 +(Y축), 팔다리 벌리기와 팔 안쪽으로 모으기는 바깥·안쪽 크기
const LEAN = 0,
  TWIST = 1,
  HYAW = 2,
  ROLL = 3,
  HP = 4,
  HY = 5,
  TH = 6,
  TO = 8,
  KN = 10,
  FT = 12,
  UP = 14,
  UO = 16,
  UY = 18,
  EL = 20,
  NQ = 22;

type Act = 'stand' | 'pocket' | 'clasp' | 'phone' | 'photo' | 'talk' | 'listen' | 'sit' | 'sitPhone' | 'sitTalk' | 'cards' | 'table';
const SEATED = new Set<Act>(['sit', 'sitPhone', 'sitTalk', 'cards', 'table']);
/** 휴대폰: 1 가슴 앞(읽기), 2 눈앞(사진) */
const PHONE: Partial<Record<Act, number>> = { phone: 1, sitPhone: 1, photo: 2 };

// ── 생김새 ───────────────────────────────────────────────────
// 밤에도 읽히는 맑은 옷 색(코발트·겨자·벽돌·숲·청록·크림·자두…). 가로등 아래서 실루엣이 배경에 묻히지 않게
const hex = (a: string[]) => a.map((c) => new THREE.Color(c));
const TOPS = hex(['#2f4f9a', '#c08a2a', '#9a3a2a', '#2f5a3e', '#2b6c70', '#d9ccb0', '#a7804f', '#5a3a6a', '#6e2434', '#a2522c', '#5a86b8', '#b0606c', '#3a3a44', '#7a8a3a']);
const COATS = hex(['#a7804f', '#2a3550', '#6e2434', '#3d4a32', '#c9b896', '#3a3a44', '#8a4a2a']);
const BOTTOMS = hex(['#23315a', '#34343a', '#3a5578', '#a7804f', '#5d6232', '#1c1c20', '#d6ccb4', '#5a2a24']);
const DENIM = hex(['#3a5578', '#2c4060', '#56708e']);
const TIGHTS = hex(['#1a1a1e', '#2a2236', '#d8d0c0']);
const SKIN = hex(['#efcfb6', '#e0b494', '#c99872', '#a87452', '#7a5038', '#5a3a28']);
const HAIR = hex(['#151110', '#241a14', '#3f2c1f', '#6b4c30', '#a88a62', '#1c1c22', '#7a3a1e', '#4a2a1e']);
const GREY = hex(['#7a7a78', '#9a958e', '#bdb8b0', '#5e5a56']);
const HATS = hex(['#1d2436', '#7a2622', '#c9a24a', '#2e4a3a', '#d8cbb0', '#3a3a44', '#b8572e']);
const SCARVES = hex(['#b8322e', '#d9a03a', '#2f6a8a', '#e3d6bc', '#6a3a7a', '#3f6a3a']);
const FLOWERS = hex(['#d23a4a', '#f2c84a', '#f0eee6', '#e2708a']);
const SNEAKERS = hex(['#d4d0c8', '#2b2b30', '#5a6470', '#8a3a2e']);
const LEATHER = hex(['#121212', '#2e2219', '#4a3a2c']);
// 운동화 밑창은 흰 고무지만 가로등 아래서 판처럼 빛나지 않게 조금 누른다
const SOLE_LIGHT = new THREE.Color('#cdc6b9'),
  SOLE_DARK = new THREE.Color('#15110e');
const BAGS = hex(['#6a4126', '#161616', '#c9b896', '#2b3a4a', '#8a3a2e']);
// 근접 리깅 모델용 셔츠·포인트(넥타이/벨트)(밤거리 팔레트에 맞춘 채도)
const SHIRTS = hex(['#d8d2c6', '#cfd6e0', '#e0d5c2', '#c8ccd4', '#dfd8cc']);
const ACCENTS = hex(['#8a2c32', '#b88b3a', '#2c6068', '#9c7a48', '#485872', '#6e3a52']);
const CLOSE_ENTER2 = 14 * 14;
const CLOSE_EXIT2 = 16 * 16;

/** 웃옷: 스웨터·재킷·코트·후드·원피스, 아래옷: 바지·청바지·치마·반바지 */
type Top = 'sweater' | 'jacket' | 'coat' | 'hoodie' | 'dress';
type Bottom = 'trousers' | 'jeans' | 'skirt' | 'shorts';
interface Look {
  s: number; // 키 배율
  bx: number; // 체격(가로·두께)
  topKind: Top;
  bottomKind: Bottom;
  top: THREE.Color;
  pants: THREE.Color;
  /** 치마·반바지 아래로 보이는 다리(맨살·스타킹) */
  legs: THREE.Color;
  skin: THREE.Color;
  hair: THREE.Color;
  shoe: THREE.Color;
  sole: THREE.Color;
  bag: THREE.Color;
  /** 가방: 없음·옆으로 멘 가방·배낭·토트백 */
  bagKind: 0 | 1 | 2 | 3;
  bagSide: 1 | -1;
  /** 자락(코트·원피스·치마)이 있다 */
  coat: boolean;
  /** 자락의 길이·퍼짐 */
  skirtLen: number;
  skirtFlare: number;
  skirtColor: THREE.Color;
  /** 옷깃: 없음·목폴라·코트 깃 */
  collar: 0 | 1 | 2;
  hood: boolean;
  scarf: THREE.Color | null;
  /** 머리 모양(figure.ts 순서): 짧게 깎은·옆 가르마·단발·긴 생머리·포니테일·올림머리·곱슬·벗어진 */
  style: number;
  /** 모자: 없음·야구모자·털모자·베레모·버킷햇 */
  hat: 0 | 1 | 2 | 3 | 4;
  hatColor: THREE.Color;
  flower: THREE.Color | null;
  /** 얼굴 그림 칸 */
  face: number;
  /** 서 있을 때 팔: 굽혀 내림·주머니·앞에서 모음 */
  arms: 0 | 1 | 2;
}
// 머리 모양이 나오는 비율. 모자 아래에는 짧은 머리·단발·긴 생머리·포니테일만
const STYLE_W = [0.18, 0.14, 0.14, 0.17, 0.11, 0.1, 0.09, 0.07];
const UNDER_HAT = [0, 2, 3, 4];
function newLook(r: () => number): Look {
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const roll = <T>(w: [T, number][]) => {
    let x = r();
    for (const [v, p] of w) if ((x -= p) <= 0) return v;
    return w[w.length - 1][0];
  };
  const topKind = roll<Top>([
    ['sweater', 0.28],
    ['jacket', 0.24],
    ['coat', 0.2],
    ['hoodie', 0.13],
    ['dress', 0.15],
  ]);
  const bottomKind = topKind === 'dress' ? 'skirt' : roll<Bottom>([
    ['trousers', 0.34],
    ['jeans', 0.32],
    ['skirt', 0.2],
    ['shorts', 0.14],
  ]);
  const hat = roll<0 | 1 | 2 | 3 | 4>([
    [1, 0.07],
    [2, 0.07],
    [3, 0.06],
    [4, 0.05],
    [0, 1],
  ]);
  let style = roll(STYLE_W.map((p, k) => [k, p] as [number, number]));
  const old = r() < 0.18;
  if (old && !hat && r() < 0.45) style = 7;
  if (hat && !UNDER_HAT.includes(style)) style = pick(UNDER_HAT);
  const top = topKind === 'coat' ? pick(COATS) : pick(TOPS);
  const pants = bottomKind === 'jeans' ? pick(DENIM) : pick(BOTTOMS);
  const skin = pick(SKIN);
  const bare = bottomKind === 'shorts' || r() < 0.45;
  const legs = bare ? skin : pick(TIGHTS);
  // 자락: 코트는 길고 덜 퍼지게, 원피스는 무릎 아래로 퍼지게, 치마는 무릎까지
  const coat = topKind === 'coat' || topKind === 'dress' || bottomKind === 'skirt';
  const skirtLen = topKind === 'coat' ? 1.18 : topKind === 'dress' ? 1.02 + r() * 0.12 : 0.78 + r() * 0.16;
  const skirtFlare = topKind === 'coat' ? 0.94 : 1.0 + r() * 0.14;
  const collar: 0 | 1 | 2 = topKind === 'coat' || topKind === 'jacket' ? 2 : topKind === 'sweater' && r() < 0.25 ? 1 : 0;
  const hood = topKind === 'hoodie';
  const sneaker = r() < 0.55;
  const b = r();
  const bagKind: 0 | 1 | 2 | 3 = b < 0.2 ? 1 : b < 0.34 && !hood ? 2 : b < 0.54 ? 3 : 0;
  return {
    s: 0.91 + r() * 0.15,
    bx: 0.94 + r() * 0.16,
    topKind,
    bottomKind,
    top,
    pants,
    legs,
    skin,
    hair: old || style === 7 ? pick(GREY) : pick(HAIR),
    shoe: sneaker ? pick(SNEAKERS) : pick(LEATHER),
    sole: sneaker ? SOLE_LIGHT : SOLE_DARK,
    bag: pick(BAGS),
    bagKind,
    bagSide: r() < 0.5 ? 1 : -1,
    coat,
    skirtLen,
    skirtFlare,
    skirtColor: topKind === 'coat' || topKind === 'dress' ? top : pants,
    collar,
    hood,
    scarf: r() < (topKind === 'coat' ? 0.45 : 0.15) && !hood ? pick(SCARVES) : null,
    style,
    hat,
    hatColor: pick(HATS),
    flower: (style === 4 || style === 5 || style === 2) && !hat && r() < 0.45 ? pick(FLOWERS) : null,
    face: Math.floor(r() * FACES),
    arms: r() < 0.5 ? 0 : r() < 0.55 ? 1 : 2,
  };
}
/** 다리 색: 바지는 바지 색, 반바지는 넓적다리만 바지 색, 치마·원피스 아래는 다리(맨살·스타킹) */
const thighColor = (L: Look) => (L.bottomKind === 'skirt' ? L.legs : L.pants);
const shinColor = (L: Look) => (L.bottomKind === 'skirt' || L.bottomKind === 'shorts' ? L.legs : L.pants);

/** 원거리 Look과 실루엣·색이 이어지도록 4종 근접 모델 중 하나를 고른다 */
function closeModelFor(L: Look): CloseModelId {
  if (L.topKind === 'dress' || L.bottomKind === 'skirt') return 'dress';
  if (L.bottomKind === 'shorts') return 'casual';
  if (L.style >= 2 && L.style <= 5) return 'blouse';
  return 'suit';
}
const _closeInner = new THREE.Color();
const _closeAccent = new THREE.Color();
const _closePal: ClosePalette = {
  top: new THREE.Color(),
  inner: _closeInner,
  accent: _closeAccent,
  skin: new THREE.Color(),
  bottom: new THREE.Color(),
  legs: new THREE.Color(),
  shoe: new THREE.Color(),
  sole: new THREE.Color(),
  hair: new THREE.Color(),
  face: 0,
};
function closePaletteFor(p: Person, model: CloseModelId): ClosePalette {
  const L = p.look;
  const idx = Math.floor(p.k * 100);
  const casualSuit = model === 'suit' && (L.topKind === 'sweater' || L.topKind === 'hoodie');
  if (casualSuit) {
    _closeInner.copy(L.top).lerp(SHIRTS[idx % SHIRTS.length], 0.35);
    _closeAccent.copy(L.top).multiplyScalar(0.82);
  } else {
    _closeInner.copy(SHIRTS[idx % SHIRTS.length]);
    _closeAccent.copy(L.scarf ?? ACCENTS[idx % ACCENTS.length]);
  }
  _closePal.face = L.face;
  _closePal.top = L.top;
  _closePal.skin = L.skin;
  _closePal.bottom = L.topKind === 'dress' ? L.top : L.pants;
  _closePal.legs = L.legs;
  _closePal.shoe = L.shoe;
  _closePal.sole = L.sole;
  _closePal.hair = L.hair;
  return _closePal;
}

// ── 모양(figure.ts) ───────────────────────────────────────────
function shapes(high: boolean) {
  // 몸통: 골반에서 목까지(엉덩이·허리·가슴·어깨 기울기), 가로로 넓고 앞뒤로 얇게
  const lathe = (prof: [number, number][], seg: number) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg);
  const seg = high ? 12 : 8;
  const torso = lathe(
    [
      [0, -0.07],
      [0.12, -0.065],
      [0.15, -0.02],
      [0.152, 0.06],
      [0.138, 0.17],
      [0.142, 0.26],
      [0.158, 0.35],
      [0.168, 0.4],
      [0.164, 0.44],
      [0.146, 0.478],
      [0.11, 0.505],
      [0.055, 0.524],
      [0, 0.53],
    ],
    seg,
  ).scale(1.12, 1, 0.64);
  // 자락: 코트·원피스·치마(사람마다 길이·퍼짐 배율)
  const skirt = skirtGeometry(high);
  const limbs = limbGeometries(high, UPPER, FORE, THIGH, SHIN);
  const shoe = shoeGeometries(ANKLE, high);
  const hats = hatGeometries(high);
  return {
    torso,
    skirt,
    collar: collarGeometry(high),
    hood: hoodGeometry(high),
    head: headGeometry(high),
    hair: hairGeometries(high),
    cap: hats.cap,
    beanie: hats.beanie,
    beret: beretGeometry(high),
    bucket: bucketGeometry(high),
    flower: flowerGeometry(),
    scarf: scarfGeometry(high),
    tote: toteGeometry(),
    ...limbs,
    hand: handGeometry(high),
    shoe: shoe.upper,
    sole: shoe.sole,
    bag: new THREE.BoxGeometry(1, 1, 1),
    phone: new THREE.BoxGeometry(0.07, 0.14, 0.012),
    blob: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  };
}

// ── 자세 ─────────────────────────────────────────────────────
/** 바로 서거나 걸을 때의 엉덩관절 높이: 더 길게 뻗은 다리의 발이 땅에 닿게 */
function legHeight(q: Float32Array) {
  let h = 0;
  for (let k = 0; k < 2; k++) {
    const t = q[TH + k],
      kn = t + q[KN + k];
    h = Math.max(h, (THIGH * Math.cos(t) + SHIN * Math.cos(kn) + ANKLE * Math.cos(kn + q[FT + k])) * Math.cos(q[TO + k]));
  }
  return h;
}
// 한 걸음의 길이(m, 키 배율 적용 전). 빨리 걸을수록 보폭과 분당 걸음 수를 함께 늘린다.
const stepLen = (speed: number) => speed / (1.52 + 0.4 * speed);

/** 무릎을 굽힌 채 발목을 골반 앞뒤의 d에 놓는다. 허벅지와 종아리 길이는 절반씩으로 근사한다. */
function walkLeg(q: Float32Array, side: number, length: number, d: number, bend: number, pitch: number) {
  const angle = Math.asin(d / (length * Math.cos(bend)));
  q[TH + side] = angle + bend;
  q[KN + side] = -2 * bend;
  q[FT + side] = pitch - angle + bend;
}

/** phase 0~1은 왼발, 1~2는 오른발로 몸을 받친다. 팔은 다리와 반대로, 어깨와 골반은 서로 엇갈리게. */
function walkPose(q: Float32Array, stride: number, phase: number, length: number) {
  q.fill(0);
  const planted = Math.floor(phase);
  const u = phase - planted;
  const A = stride / 0.65;
  const s = Math.cos(phase * Math.PI);
  const lift = 4 * u * (1 - u);
  const bend = 0.04 + A * (0.04 + 0.12 * lift);
  // 지지하는 발은 몸이 나아간 만큼 뒤로, 드는 발은 지면에 닿는 순간 속도가 이어지게 두 보 앞으로.
  walkLeg(q, planted, length, stride * (0.5 - u), bend, 0);
  const swing = 2 * u * u * (3 - 2 * u) - 0.5 - u;
  walkLeg(q, 1 - planted, length, stride * swing, bend + A * lift * (0.32 - 0.16 * u), -0.18 * A * lift * (1 - u));
  q[TO] = q[TO + 1] = 0.02;
  q[UP] = -0.34 * A * s;
  q[UP + 1] = 0.34 * A * s;
  // 팔꿈치는 늘 조금 굽히고, 앞으로 흔들 때 조금 더 굽힌다(많이 굽히면 손이 들려 행진하듯 보인다)
  q[EL] = 0.3 + 0.24 * A * Math.max(0, -s);
  q[EL + 1] = 0.3 + 0.24 * A * Math.max(0, s);
  // 팔은 몸에 붙여 흔들고, 손바닥이 허벅지 쪽(조금 뒤)을 보게 안으로 돌린다
  q[UO] = q[UO + 1] = 0.04;
  q[UY] = q[UY + 1] = 0.12;
  q[TWIST] = 0.1 * A * s;
  q[HYAW] = -0.08 * A * s;
  q[ROLL] = 0.035 * A * Math.sin(phase * Math.PI);
  q[LEAN] = 0.05 * A;
  q[HY] = -q[TWIST] * 0.9;
}

/** 서 있기: 무게를 한쪽 다리에 싣고 천천히 옮긴다, 가끔 둘레를 본다 */
function idle(q: Float32Array, t: number, k: number, look: number) {
  q.fill(0);
  const s = Math.sin(t * 0.37 + k * 6.3);
  q[ROLL] = 0.03 * s;
  // 무게를 옮겨 무릎을 굽혀도 발목은 앞뒤로 끌리지 않게 한다.
  q[TH] = 0.025 + 0.05 * Math.max(0, s);
  q[TH + 1] = -0.02 + 0.05 * Math.max(0, -s);
  q[KN] = -0.04 - 0.1 * Math.max(0, s);
  q[KN + 1] = -0.04 - 0.1 * Math.max(0, -s);
  q[FT] = -(q[TH] + q[KN]);
  q[FT + 1] = -(q[TH + 1] + q[KN + 1]);
  q[TO] = q[TO + 1] = 0.035;
  // 팔은 곧게 늘어뜨리지 않고 팔꿈치를 조금 굽혀 손이 허벅지 앞에 온다
  q[UP] = q[UP + 1] = 0.08;
  q[UO] = q[UO + 1] = 0.05;
  q[UY] = q[UY + 1] = 0.16;
  q[EL] = 0.36;
  q[EL + 1] = 0.42;
  q[LEAN] = 0.01 * Math.sin(t * 1.3 + k * 3); // 숨
  q[HY] = look * (Math.sin(t * 0.21 + k * 11) * 0.7 + Math.sin(t * 0.13 + k * 5) * 0.3);
  q[HP] = 0.04;
}
/** 앉기: 앉은 높이에서 발이 바닥에 닿도록 넓적다리 각도를 정한다(낮은 계단이면 무릎이 올라온다) */
function sitLegs(q: Float32Array, hipH: number) {
  const reach = (SHIN + ANKLE) * Math.cos(0.12);
  const a = Math.acos(THREE.MathUtils.clamp((hipH - reach) / THIGH, -0.75, 0.3));
  for (let k = 0; k < 2; k++) {
    q[TH + k] = a;
    q[KN + k] = 0.12 - a + (k ? 0.06 : -0.04);
    q[FT + k] = -0.12;
    q[TO + k] = 0.07;
  }
  q[LEAN] = -0.04;
  // 손은 무릎 위(무릎이 높으면 무릎에 팔을 걸친다)
  const high = a > 1.9;
  // 손은 허벅지 위에 얹는다(팔을 안으로 모아)
  q[UP] = q[UP + 1] = high ? 0.85 : 0.3;
  q[UO] = q[UO + 1] = high ? 0.12 : 0.04;
  q[UY] = q[UY + 1] = high ? 0.22 : 0.34;
  q[EL] = q[EL + 1] = high ? 0.55 : 0.85;
  return a;
}
/** 그냥 서 있을 때의 팔 버릇: 굽혀 내림·주머니·앞에서 모음 */
const habit = (act: Act, L: Look): Act => (act !== 'stand' ? act : L.arms === 1 ? 'pocket' : L.arms === 2 ? 'clasp' : 'stand');
const gest = (t: number, k: number) => Math.max(0, Math.sin(t * 0.9 + k * 17)) ** 2;
function actPose(q: Float32Array, act: Act, t: number, k: number, hipH: number, look: number) {
  if (SEATED.has(act)) {
    q.fill(0);
    sitLegs(q, hipH);
    q[HY] = 0.15 * Math.sin(t * 0.17 + k * 9);
  } else idle(q, t, k, act === 'stand' || act === 'pocket' ? 0.45 : 0.12);
  switch (act) {
    case 'clasp':
      // 두 손을 앞에서 모은다
      q[UP] = q[UP + 1] = 0.22;
      q[UY] = q[UY + 1] = 0.52;
      q[UO] = q[UO + 1] = 0;
      q[EL] = q[EL + 1] = 1.05;
      q[HP] += 0.04;
      break;
    case 'pocket':
      q[UP] = q[UP + 1] = -0.12;
      q[UO] = q[UO + 1] = 0.2;
      q[EL] = q[EL + 1] = 0.5;
      break;
    case 'phone':
    case 'sitPhone':
      q[UP] = q[UP + 1] = 0.3;
      q[UY] = q[UY + 1] = 0.28;
      q[UO] = q[UO + 1] = 0;
      q[EL] = q[EL + 1] = 1.2;
      q[HP] = 0.55;
      q[HY] = 0.04 * Math.sin(t * 0.3 + k);
      if (act === 'sitPhone') q[LEAN] = 0.14;
      break;
    case 'photo':
      q[UP] = q[UP + 1] = 1.5 + 0.03 * Math.sin(t * 0.8 + k);
      q[UY] = q[UY + 1] = 0.34;
      q[UO] = q[UO + 1] = 0;
      q[EL] = q[EL + 1] = 0.5;
      q[HP] = 0.06;
      q[HY] = 0;
      break;
    case 'sit':
      q[LEAN] += 0.012 * Math.sin(t * 1.35 + k * 3);
      q[HP] = 0.06 + 0.04 * Math.sin(t * 0.63 + k);
      break;
    case 'sitTalk': {
      // 한 벤치의 두 사람. 번갈아 상대 쪽 손으로 이야기하고, 듣는 쪽은 가끔 고개를 끄덕인다.
      const arm = look < 0 ? 1 : 0;
      const turn = (arm ? 1 : -1) * Math.sin(0.92 * t + 0.65 * Math.sin(0.37 * t) + 0.8);
      const g = Math.max(0, turn) ** 2;
      q[TWIST] = look * (0.46 + 0.14 * g);
      q[LEAN] = 0.03 + 0.06 * g;
      q[HY] = look + 0.09 * Math.sin(0.7 * t + k * 5);
      q[HP] = 0.025 + 0.11 * Math.max(0, -turn) * Math.max(0, Math.sin(4.1 * t + k));
      q[UP + arm] += 0.36 * g;
      q[EL + arm] += 0.52 * g;
      q[UY + arm] -= 0.28 * g;
      break;
    }
    case 'talk': {
      // 말하며 한 손을 든다(가끔), 고개를 끄덕인다
      const g = gest(t, k);
      q[UP + 1] = 0.2 + 0.25 * g;
      q[EL + 1] = 0.4 + 0.8 * g + 0.15 * g * Math.sin(t * 4.2);
      q[UY + 1] = 0.25 * g;
      q[HP] = 0.05 * Math.sin(t * 2.3 + k);
      q[HY] = look + 0.08 * Math.sin(t * 0.7 + k);
      q[UP] = -0.1;
      q[UO] = 0.2;
      q[EL] = 0.5;
      break;
    }
    case 'listen':
      // 팔짱
      q[UP] = q[UP + 1] = 0.38;
      q[UY] = q[UY + 1] = 0.55;
      q[UO] = q[UO + 1] = 0.05;
      q[EL] = q[EL + 1] = 1.7;
      q[HP] = 0.06 + 0.05 * Math.max(0, Math.sin(t * 1.6 + k * 4));
      q[HY] = 0.06 * Math.sin(t * 0.5 + k);
      break;
    case 'cards':
    case 'table': {
      // 탁자에 팔을 올린다. 카드는 손끝만 조금씩, 탁자에서는 마주 보고 이야기한다
      const g = act === 'table' ? gest(t, k) : 0;
      q[LEAN] = act === 'cards' ? 0.2 : 0.1;
      q[UP] = q[UP + 1] = 0.62;
      // 두 손은 어깨너비쯤 벌려 탁자에 얹는다(더 모으면 손목이 탁자 가운데에서 엇갈린다)
      q[UY] = q[UY + 1] = act === 'table' ? 0.2 : 0.32;
      q[UO] = q[UO + 1] = 0.08;
      q[EL] = 0.95 + 0.05 * Math.sin(t * 2.7 + k * 5);
      q[EL + 1] = 0.95 + 0.04 * Math.sin(t * 3.1 + k * 3) + 0.5 * g;
      q[UP + 1] += 0.2 * g;
      q[HP] = act === 'cards' ? 0.32 : 0.04 + 0.04 * Math.sin(t * 2.1 + k);
      q[HY] = act === 'cards' ? 0.2 * Math.sin(t * 0.23 + k * 7) : 0;
      break;
    }
  }
}

// ── 머무는 사람의 자리 ────────────────────────────────────────
interface Stay {
  x: number;
  z: number;
  yaw: number;
  act: Act;
  /** 앉은 높이(앉는 사람) */
  seat?: number;
  /** 발이 닿는 높이 */
  floor?: number;
  /** 고개를 돌린 쪽(이야기 상대) */
  look?: number;
  /** 낮음에서도 둔다 */
  lo?: boolean;
  speech?: Speaker;
}
const CAFE = VENUES.find((v) => v.id === 'cafe')!;
const BAR_V = VENUES.find((v) => v.id === 'bar')!;
const CINEMA = VENUES.find((v) => v.id === 'cinema')!;
function stays(high: boolean): Stay[] {
  const [B0, B1] = BENCHES;
  const T0 = TREES[0];
  const tree = (a: number, act: Act, lo?: boolean): Stay => ({
    x: T0.x + Math.cos(a) * 1.98,
    z: T0.z + Math.sin(a) * 1.98,
    yaw: yawToward(Math.cos(a), Math.sin(a)),
    act,
    seat: 0.49,
    lo,
  });
  // 카페 카드 테이블(정면에서 2.05m 안, 좌우 ±3.7m) 둘레 의자에서 테이블 가운데를 본다
  const card = (tu: number, du: number, dw: number, lo?: boolean): Stay => {
    const c = onFacade(CAFE, tu, -2.05),
      p = onFacade(CAFE, tu + du, -2.05 + dw);
    return { x: p.x, z: p.z, yaw: yawToward(c.x - p.x, c.z - p.z), act: 'cards', seat: 0.49, floor: 0.01, lo };
  };
  const toward = (a: { x: number; z: number }, b: { x: number; z: number }) => yawToward(b.x - a.x, b.z - a.z);
  // 극장 앞 둘은 남쪽 데크 옆 길가, 오락기(2.6, 12.5)보다 남쪽: 오른쪽 끝 포스터를 읽으려 다가서도 시야 밖이다(#125).
  // 오락기 몸체·데크 기둥·안내판에서 떨어지고, 들머리 길 (0.3, 22)에서 오락기 화면을 보는 시선도 비운다
  const pairA = { x: 3.2, z: 14.6 },
    pairB = { x: 2.75, z: 15.2 };
  const lobA = { x: -1.7, z: -28.6 },
    lobB = { x: -0.95, z: -29.1 };
  const westA = { x: -8.9, z: -6.9 },
    westB = { x: -8.3, z: -7.42 };
  // 12번가 재즈바: 정면 좌표(u, w)의 자리. 안쪽을 보는 고개
  const inBar = (u: number, w: number) => onFacade(BAR_V, u, w);
  const intoBar = yawToward(-BAR_V.nx, -BAR_V.nz);
  // 앞마당 남쪽 끝: 정면 전체를 보는 자리에서 남쪽 입간판 판 바깥으로 비켜 선다(#125)
  const barA = { x: -14.2, z: -15.75 },
    barB = { x: -13.7, z: -16.2 };
  return [
    // 광장 남쪽 벤치(북쪽을 본다): 둘이 앉아 이야기, 맞은편에는 휴대폰을 보는 사람
    { ...SPEECH_STAYS.guide, yaw: high ? -0.2 : 0, act: high ? 'sitTalk' : 'sit', seat: 0.45, look: -0.65, lo: true, speech: 'guide' },
    { x: B0.x + 0.45, z: B0.z + 0.08, yaw: 0.2, act: 'sitTalk', seat: 0.45, look: 0.65 },
    { x: B1.x + 0.35, z: B1.z + 0.08, yaw: 0, act: 'sitPhone', seat: 0.45, lo: true },
    // 조각을 찍는 사람
    { ...SPEECH_STAYS.recommendation, yaw: yawToward(SCULPTURE.x + 3.1, SCULPTURE.z + 6.7), act: 'photo', lo: true, speech: 'recommendation' },
    // 큰 나무 둘레 벤치: 광장 쪽을 보고 앉는다
    tree(0.86 * Math.PI, 'sitPhone', true),
    tree(0.58 * Math.PI, 'sit'),
    // 극장 데크 탁자: 북쪽 데크에 마주 앉은 둘, 남쪽 데크에 혼자
    { x: 4.4, z: 1.15 - DECK_STOOL, yaw: Math.PI, act: 'table', seat: 0.775, floor: 0.3, lo: true },
    { x: 4.4, z: 1.15 + DECK_STOOL, yaw: 0, act: 'table', seat: 0.775, floor: 0.3, lo: true },
    { x: 4.4, z: 12.85 + DECK_STOOL, yaw: 0, act: 'sitPhone', seat: 0.775, floor: 0.3 },
    // 극장 앞 길가에서 이야기하는 둘(포스터 옆이 아니라 데크 쪽)
    { ...pairA, yaw: toward(pairA, pairB), act: 'talk' },
    { ...pairB, yaw: toward(pairB, pairA), act: 'listen' },
    // 갤러리 테라스 북쪽 끝에서 진열창 너머를 보는 사람, 남쪽 계단 끝에 앉은 사람.
    // 포스터 사이(1.25m)에 서면 옆 포스터 앞에 다가선 자리에서 그 포스터를 가린다: 끝 포스터 바깥에 선다(#125).
    // 그 바깥 0.45m(z 3~3.45) 너머는 1층 끝 콘크리트 기둥(z 2~3)이라, 기둥 앞 모서리에서 조금 떨어져 계단 쪽으로 나와 선다
    { x: -5.5, z: 3.3, yaw: yawToward(-1, 0.5), act: 'pocket', floor: 0.45, lo: true },
    { x: -5.0, z: 19.4, yaw: yawToward(1, 0), act: 'sitPhone', seat: 0.3, floor: 0.15 },
    // 88번가 피아노홀 로비 안(유리 너머)과 앞에서 누군가를 기다리는 사람
    { ...lobA, yaw: toward(lobA, lobB), act: 'talk' },
    { ...lobB, yaw: toward(lobB, lobA), act: 'listen' },
    { x: 2.4, z: -29.8, yaw: 0.3, act: 'pocket' },
    // 문 오른쪽 앞은 입간판 자리라 왼쪽(문과 안내판 사이)에서 기다린다
    { x: -1.95, z: -23.4, yaw: Math.PI * 0.92, act: 'phone', lo: true },
    // 12번가 재즈바: 바 카운터의 손님 둘(남쪽 아치 창 너머), 무대 마이크 앞 가수(북쪽 아치 창 너머), 앞마당에서 이야기하는 둘
    { ...inBar(-BAR.window.u - 0.95, -2.25), yaw: intoBar, act: 'table', seat: 0.79, floor: 0.01, lo: true },
    { ...inBar(-BAR.window.u + 0.05, -2.25), yaw: intoBar, act: 'table', seat: 0.79, floor: 0.01 },
    { ...inBar(BAR.window.u - 0.6, -2.4), yaw: yawToward(BAR_V.nx, BAR_V.nz), act: 'clasp', floor: 0.42, lo: true },
    { ...barA, yaw: toward(barA, barB), act: 'talk' },
    { ...barB, yaw: toward(barB, barA), act: 'listen' },
    // 위층 창 너머: 극장 영사실의 영사 기사(안쪽 영사기를 본다), 극장 사무실에서 창밖을 내다보는 사람, 52번가 카드룸 주인의 방
    { ...onFacade(CINEMA, -7.5, -3.0), yaw: yawToward(-CINEMA.nx, -CINEMA.nz), act: 'clasp', floor: 4.3 },
    { ...onFacade(CINEMA, 7.3, -1.7), yaw: yawToward(CINEMA.nx, CINEMA.nz) + 0.3, act: 'phone', floor: 4.3 },
    { ...onFacade(CAFE, 4.4, -1.5), yaw: yawToward(CAFE.nx, CAFE.nz) - 0.25, act: 'pocket', floor: 4.4 },
    // 광장 서쪽 화분 옆
    { ...westA, yaw: toward(westA, westB), act: 'talk' },
    { ...westB, yaw: toward(westB, westA), act: 'listen' },
    // 52번가 카드룸 카드 테이블(진열창 너머)
    card(-3.7, -1.25, 0),
    card(-3.7, 1.25, 0, true),
    card(-3.7, -0.6, -0.72),
    card(-3.7, 0.6, 0.72),
    card(3.7, 1.25, 0, true),
    card(3.7, -0.6, -0.72),
    card(3.7, 0.6, -0.72),
  ];
}

// ── 걷는 사람이 드나드는 곳과 머무는 곳 ─────────────────────────
interface Pt {
  x: number;
  z: number;
}
interface Portal {
  id: string;
  /** 문으로 드나들면 그 건물 */
  venue?: VenueId;
  /** 거리 쪽(걸을 수 있는 곳) */
  out: Pt;
  /** 안쪽·거리 밖(여기서 생기고 사라진다) */
  in: Pt;
  door?: Pt;
  /**
   * 문 안 방(로비) 안쪽 끝 너머: 문으로 들어간 사람은 여기까지 걸어 들어가 사라진다.
   * 문이 유리라 문 안쪽에 선 사람은 정면에서 보인다. 거기 서 있으면 건물 앞에 선 동안 시야를 벗어나지 않아 거리로 돌아오지 못한다
   */
  deep?: Pt;
}
export function portals(): Portal[] {
  const via = (v: Venue, outW: number, inW: number, deepW: number): Portal => ({
    id: v.id,
    venue: v.id,
    out: onFacade(v, v.door.u, outW),
    in: onFacade(v, v.door.u, inW),
    door: onFacade(v, v.door.u, v.doorInset),
    deep: onFacade(v, v.door.u, deepW),
  });
  const V = (id: VenueId) => VENUES.find((v) => v.id === id)!;
  return [
    // 남쪽 들머리: 뒤편 건물 사이 길로 나간다
    { id: 'south', out: { x: -0.4, z: 30.4 }, in: { x: -0.8, z: 47 } },
    // 광장 북서쪽 언덕 길 들머리는 비워 둔다.
    // 안쪽 끝(district.ts): 공연장 로비 뒷벽 9.98m, 재즈바·카드룸 1층 방 3.6m, 극장 문 안 로비 0.99m, 갤러리 1층 뒷벽 4.38m.
    // 그 벽 0.4m 너머(몸 두께보다 깊이)까지 걸어 들어가면 어느 쪽에서 보아도 벽에 가린다
    via(V('hall'), 2.2, -2.4, -10.4),
    via(V('bar'), 1.2, -1.3, -4.0),
    via(V('cinema'), 1.1, -0.75, -1.4),
    // 갤러리 문 앞 계단 아래에는 가로등이 있어 조금 비켜 내려온다
    { ...via(V('gallery'), 2.85, -0.6, -4.8), out: { x: -3.85, z: 12.1 } },
    via(V('cafe'), 0.9, -1.1, -4.0),
  ];
}
interface Spot extends Pt {
  yaw: number;
  acts: Act[];
  venue?: VenueId;
}
export function spots(): Spot[] {
  const at = (x: number, z: number, to: Pt, acts: Act[], venue?: VenueId): Spot => ({ x, z, yaw: yawToward(to.x - x, to.z - z), acts, venue });
  const sc = { x: SCULPTURE.x, z: SCULPTURE.z };
  return [
    at(-1.2, -7.2, sc, ['stand', 'photo', 'pocket']),
    at(-3.6, -10.4, sc, ['stand', 'pocket']),
    at(2.6, -14.4, sc, ['phone', 'stand']),
    { x: -5.7, z: -23.3, yaw: 0, acts: ['stand', 'pocket'], venue: 'hall' },
    { x: 7.9, z: -23.3, yaw: 0, acts: ['stand', 'phone'], venue: 'hall' },
    { x: 3.05, z: 3.15, yaw: yawToward(1, 0), acts: ['stand', 'pocket'], venue: 'cinema' },
    { x: -3.75, z: 6.3, yaw: yawToward(-1, 0), acts: ['stand', 'pocket'], venue: 'gallery' },
    // 남쪽 포스터(u -4.7) 앞은 자전거 거치대(BIKES) 자리라 그 남쪽, 맨 끝 포스터(u -7.0) 앞에 선다
    { x: -3.75, z: 18.0, yaw: yawToward(-1, 0), acts: ['stand', 'phone'], venue: 'gallery' },
    at(15.85, -12.65, AFRAME, ['stand', 'pocket'], 'cafe'),
    // 12번가 재즈바 포스터 앞
    at(-15.9, -9.6, onFacade(BAR_V, -2.15, 0), ['stand', 'pocket'], 'bar'),
    at(-15.7, -14.5, onFacade(BAR_V, 2.15, 0), ['stand', 'phone'], 'bar'),
  ];
}

/** 발이 닿는 높이: 갤러리 테라스·계단과 그 안 1층(문으로 들어가 안쪽 끝까지 걷는다), 88번가 피아노홀 앞 단, 언덕 길 */
function groundAt(x: number, z: number) {
  if (z > 2 && z < 20 && x < -4.3 && x > -12) return x < -5.2 ? 0.45 : x < -4.75 ? 0.3 : 0.15;
  if (z < -24.8 && z > -26 && Math.abs(x) < 9) return 0.16;
  if (x < -14 && z < -25) return hillY(z);
  return 0;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ── 한 사람 ──────────────────────────────────────────────────
interface Person {
  i: number;
  look: Look;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 앉은 높이 */
  seat: number | null;
  act: Act;
  k: number;
  lookAt: number;
  q: Float32Array;
  on: boolean;
  walker: Walker | null;
  /** 가진 사람만 그리는 부위에서 이 사람의 자리(-1: 없음) */
  slot: Record<string, number>;
}
interface Leg extends Pt {
  /** 문·거리 밖으로 곧장(길 찾기·벽 밀기 없이) */
  free?: boolean;
  door?: VenueId;
}
type Goal = { kind: 'spot'; spot: Spot } | { kind: 'exit'; portal: Portal };
interface Walker {
  p: Person;
  state: 'walk' | 'linger' | 'exit' | 'gone';
  goal: Goal | null;
  plan: Goal[];
  legs: Leg[];
  li: number;
  from: Portal | null;
  speed: number;
  v: number;
  stride: number;
  phase: number;
  blend: number;
  timer: number;
  best: number;
  stuck: number;
  tries: number;
  act: Act;
  face: number;
  /** 갈 길이 없어 잠깐 서 있다(다시 정한다) */
  retry: boolean;
}

type Part = string;
/** 왼·오 둘씩 있는 부위(사람 번호 × 2 + 쪽) */
const PAIRS = ['upper', 'fore', 'hand', 'thigh', 'shin', 'shoe', 'sole'];
/** 가진 사람만큼만 그리는 부위: 누가 가졌는지, 무슨 색인지 */
const OPTIONAL: Record<string, { uses: (L: Look) => boolean; color: (L: Look) => THREE.Color }> = {
  skirt: { uses: (L) => L.coat, color: (L) => L.skirtColor },
  collar: { uses: (L) => L.collar > 0, color: (L) => L.top },
  hood: { uses: (L) => L.hood, color: (L) => L.top },
  scarf: { uses: (L) => !!L.scarf, color: (L) => L.scarf! },
  cap: { uses: (L) => L.hat === 1, color: (L) => L.hatColor },
  beanie: { uses: (L) => L.hat === 2, color: (L) => L.hatColor },
  beret: { uses: (L) => L.hat === 3, color: (L) => L.hatColor },
  bucket: { uses: (L) => L.hat === 4, color: (L) => L.hatColor },
  flower: { uses: (L) => !!L.flower, color: (L) => L.flower! },
  bag: { uses: (L) => L.bagKind === 1 || L.bagKind === 2, color: (L) => L.bag },
  tote: { uses: (L) => L.bagKind === 3, color: (L) => L.bag },
  ...Object.fromEntries(Array.from({ length: HAIR_STYLES }, (_, k) => [`hair${k}`, { uses: (L: Look) => L.style === k, color: (L: Look) => L.hair }])),
};
/** 바닥 반사에 그리지 않는 작은 부위(레이어 1: 거리 카메라만 본다) */
const HAT_PART = ['', 'cap', 'beanie', 'beret', 'bucket'];
/** 그림책 비율: 머리와 손을 조금 크게 */
const HEAD_K = 1.12,
  HAND_K = 1.08;
const SMALL = new Set(['collar', 'hood', 'hand', 'sole', 'bag', 'tote', 'phone', 'flower', 'scarf']);
const WHITE = new THREE.Color('#ffffff');
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _E = new THREE.Euler(0, 0, 0, 'YZX');
const _L = new THREE.Matrix4();
const _X = new THREE.Matrix4();
const _S = new THREE.Vector3();
const _R = new THREE.Matrix4(),
  _P = new THREE.Matrix4(),
  _C = new THREE.Matrix4(),
  _H = new THREE.Matrix4(),
  _A = new THREE.Matrix4(),
  _B = new THREE.Matrix4(),
  _D = new THREE.Matrix4(),
  _K = new THREE.Matrix4();
/** out = parent · T(x,y,z) · Ry·Rz·Rx */
function link(out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  _L.makeRotationFromEuler(_E.set(rx, ry, rz, 'YZX'));
  _L.setPosition(x, y, z);
  return out.multiplyMatrices(parent, _L);
}

export type CrowdMode = 'live' | 'still' | 'photo';

/** 그림책처럼: 빛을 비스듬히 받는 가장자리를 어둡게 눌러 테두리처럼 읽히게 하고, 밤에도 옷 색이 살도록 조금 밝힌다 */
function stylize(m: THREE.MeshStandardMaterial, key: string, fill: number, more?: (sh: Parameters<THREE.Material['onBeforeCompile']>[0]) => void) {
  m.onBeforeCompile = (sh) => {
    more?.(sh);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
        float edge = smoothstep(0.06, 0.42, ndv);
        outgoingLight = outgoingLight * mix(0.28, 1.0, edge) + diffuseColor.rgb * ${fill.toFixed(3)} * edge;
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'npc-' + key;
  return m;
}

export class Crowd {
  readonly group = new THREE.Group();
  /** 거울(젖은 포장)에 그리지 않을 것: 접지 그림자 */
  readonly blob: THREE.InstancedMesh;
  private parts = {} as Record<Part, THREE.InstancedMesh>;
  private faces: THREE.Texture;
  private faceAttr: THREE.InstancedBufferAttribute;
  /** 생김새가 바뀌었다: 가진 사람만 그리는 부위의 자리를 다시 나눈다 */
  private dirty = true;
  private people: Person[] = [];
  private walkers: Walker[] = [];
  private speakers: { p: Person; kind: Speaker }[] = [];
  private headMatrix = new THREE.Matrix4();
  private otherHead = new THREE.Vector3();
  private portals = portals();
  private spots = spots();
  private r = rng(4242);
  private mode: CrowdMode = 'live';
  private t = 0;
  private qa = new Float32Array(NQ);
  private qb = new Float32Array(NQ);
  private cam = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private focus: Venue | null = null;
  private wedge: { cu: number; cw: number; S: number } | null = null;
  /** 세모(나와 건물 정면 사이)의 꼭짓점: 건물 앞에 선 나. 그리로 걸어가는 중이면 도착할 자리(그동안 미리 비켜 서게) */
  private apex = { x: 0, z: 0 };
  /** 걷는 사람의 길을 마지막으로 다시 낸 꼭짓점. 옆 포스터로 옮겨 서면 세모가 바뀌니 다시 낸다 */
  private planned = { x: 0, z: 0 };
  private doorOpen: (id: VenueId) => number = () => 1;
  private started = false;
  private closePool: ClosePool | null = null;
  private closeHigh = true;
  private hasCam = false;
  private closeOrder: { p: Person; inView: boolean; score: number }[] = [];
  /** 말을 거는 중인 사람: 걷던 길에 멈춰 서서 이쪽을 본다 */
  private held = -1;

  constructor(opts: { high: boolean; blob: THREE.Material; close?: CloseAssets | null }) {
    this.closeHigh = opts.high;
    const g = shapes(opts.high);
    const list = stays(opts.high).filter((s) => opts.high || s.lo);
    // 걷는 사람은 몇만: 거리가 붐비지 않게
    const nWalk = opts.high ? 5 : 3;
    const n = list.length + nWalk;
    // 옷은 무광 단색, 머리카락은 결. 가장자리는 어둡게 눌러 테두리처럼(stylize)
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ color: '#ffffff', envMapIntensity: 0.5, ...o });
    const cloth = stylize(std({ roughness: 0.9 }), 'cloth', 0.07);
    const clothDS = stylize(std({ roughness: 0.9, side: THREE.DoubleSide }), 'cloth-ds', 0.07);
    const skin = stylize(std({ roughness: 0.65 }), 'skin', 0.08);
    const sheen = stylize(std({ roughness: 0.55, envMapIntensity: 0.8, side: THREE.DoubleSide }), 'sheen', 0.04);
    const hairMat = stylize(std({ map: hairTexture(), roughness: 0.6, envMapIntensity: 0.6, side: THREE.DoubleSide }), 'hair', 0.06);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d2e4ff').multiplyScalar(1.05), toneMapped: false });
    // 얼굴: 한 장에 모은 16가지 중 사람마다 한 칸(인스턴스 속성 aFace = 칸의 왼쪽 아래 UV)
    this.faces = faceAtlas(opts.high);
    const faceMat = stylize(std({ map: this.faces, roughness: 0.65 }), 'face', 0.16, (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '').replace('#include <color_fragment>', '#include <color_fragment>\n' + FACE_INK);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aFace;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = aFace + clamp(vMapUv, 0.004, 0.996) * 0.25;');
    });
    this.faceAttr = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    g.head.setAttribute('aFace', this.faceAttr);
    const mk = (name: Part, geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.name = name === 'blob' ? 'aoBlob' : 'people';
      m.frustumCulled = false;
      m.receiveShadow = opts.high && name !== 'blob' && name !== 'phone';
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (SMALL.has(name)) m.layers.set(1);
      this.group.add(m);
      this.parts[name] = m;
      return m;
    };
    mk('torso', g.torso, cloth, n);
    mk('skirt', g.skirt, clothDS, n);
    mk('collar', g.collar, cloth, n);
    mk('hood', g.hood, cloth, n);
    mk('scarf', g.scarf, cloth, n);
    mk('head', g.head, faceMat, n);
    g.hair.forEach((h, k) => mk(`hair${k}`, h, hairMat, n));
    mk('cap', g.cap, clothDS, n);
    mk('beanie', g.beanie, hairMat, n);
    mk('beret', g.beret, clothDS, n);
    mk('bucket', g.bucket, clothDS, n);
    mk('flower', g.flower, sheen, n);
    mk('upper', g.upper, cloth, n * 2);
    mk('fore', g.fore, cloth, n * 2);
    mk('hand', g.hand, skin, n * 2);
    mk('thigh', g.thigh, cloth, n * 2);
    mk('shin', g.shin, cloth, n * 2);
    mk('shoe', g.shoe, sheen, n * 2);
    mk('sole', g.sole, cloth, n * 2);
    mk('bag', g.bag, sheen, n);
    mk('tote', g.tote, sheen, n);
    mk('phone', g.phone, glow, n);
    this.blob = mk('blob', g.blob, opts.blob, n);
    this.blob.renderOrder = 1;
    // 인스턴스 색 버퍼는 처음부터(나중에 생기면 재질을 다시 컴파일한다)
    for (const [k, m] of Object.entries(this.parts)) if (k !== 'phone' && k !== 'blob') m.setColorAt(0, WHITE);

    const r = this.r;
    for (const s of list) {
      const p = this.person(newLook(r));
      p.x = s.x;
      p.z = s.z;
      p.yaw = s.yaw;
      p.act = s.act;
      p.seat = s.seat ?? null;
      p.y = s.floor ?? groundAt(s.x, s.z);
      p.lookAt = s.look ?? 0;
      if (s.speech) this.speakers.push({ p, kind: s.speech });
      // 앉은 사람의 가방은 내려놓았다
      if (p.seat !== null) p.look.bagKind = 0;
      this.paint(p);
    }
    for (let i = 0; i < nWalk; i++) {
      const p = this.person(newLook(r));
      const w: Walker = { p, state: 'gone', goal: null, plan: [], legs: [], li: 0, from: null, speed: 1.15 + r() * 0.3, v: 0, stride: 0, phase: r() * 2, blend: 0, timer: 0, best: Infinity, stuck: 0, tries: 0, act: 'stand', face: 0, retry: false };
      p.walker = w;
      this.walkers.push(w);
      if (i < (opts.high ? 2 : 1)) this.speakers.push({ p, kind: 'walker' });
      this.place(w);
    }
    if (opts.close) this.setCloseAssets(opts.close);
    this.pose();
  }

  /** 근접 리깅 GLB 에셋을 연결한다(준비 전·실패 시에는 기존 원거리 인스턴스만 유지) */
  setCloseAssets(assets: CloseAssets | null) {
    if (!assets || this.closePool) return;
    this.closePool = new ClosePool(assets, this.closeHigh, this.faces);
    this.group.add(this.closePool.group);
  }

  /** 52번가 카드룸 앞의 판 잃은 사람. 가까이 가면 얼굴·옷·손끝까지 그린다. */
  bustedPlayer() {
    const group = new THREE.Group(), distant = new THREE.Group();
    group.name = 'busted-player';
    group.position.set(15.18, 0, -13.77);
    group.rotation.y = 2.16;
    group.add(distant);
    const pose = crouchedPose();
    const cloth = (color: string) => stylize(new THREE.MeshStandardMaterial({ color, roughness: .85 }), 'busted-cloth', .08);
    const navy = cloth('#36425b'), fold = cloth('#515b73'), white = cloth('#e3d8ce'), red = cloth('#b43e49');
    const skin = cloth('#d9ac91'), shoe = cloth('#29282c'), hair = cloth('#211e23');
    const face = cloth('#ffffff');
    face.map = tiredFace();
    const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material) => {
      const m = new THREE.Mesh(geo, material);
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const bone = (parent: THREE.Object3D, part: Part, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, length: number) => {
      const m = mesh(parent, this.parts[part].geometry, mat);
      m.position.copy(a);
      const direction = b.clone().sub(a);
      m.scale.y = direction.length() / length;
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), direction.normalize());
      return m;
    };
    for (const leg of pose.legs) {
      bone(distant, 'thigh', navy, leg.hip, leg.knee, THIGH);
      bone(distant, 'shin', navy, leg.knee, leg.ankle, SHIN);
      mesh(distant, this.parts.shoe.geometry, shoe).position.copy(leg.ankle);
      mesh(distant, this.parts.sole.geometry, fold).position.copy(leg.ankle);
    }
    const chest = mesh(distant, this.parts.torso.geometry, navy);
    chest.position.copy(pose.hip);
    const head = mesh(chest, this.parts.head.geometry, face);
    head.position.set(0, NECK_Y, -.012);
    head.rotation.x = -.24;
    mesh(head, this.parts.hair6.geometry, hair);

    // 셔츠의 열린 V, 재킷의 양쪽 접힌 깃과 넥타이를 가슴 곡면 바로 앞에 놓는다.
    const patch = (mat: THREE.Material, pts: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.setIndex(pts.length === 9 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      mat.side = THREE.DoubleSide;
      return mesh(chest, geo, mat);
    };
    patch(white, [-.069,.50,-.065, .069,.50,-.065, .025,.16,-.099, -.018,.16,-.099]);
    for (const s of [-1, 1]) {
      patch(fold, [s*.067,.50,-.071, s*.122,.425,-.085, s*.082,.399,-.099, s*.008,.20,-.113]);
      patch(fold, [s*.096,.287,-.073, s*.14,.30,-.056, s*.103,.281,-.073]);
    }
    patch(red, [-.032,.43,-.104, .003,.415,-.108, -.003,.384,-.113, -.024,.382,-.113]);
    patch(red, [-.022,.39,-.114, -.002,.39,-.114, .039,.19,-.122, .009,.164,-.122]);
    for (const t of [.24, .49, .74]) {
      const y = .38 - .19 * t, x = -.018 + .034 * t, z = -.117 - t * .009;
      patch(white, [x,y,z, x+.021,y+.008,z, x+.022,y+.004,z, x+.001,y-.004,z]);
    }
    const hands = pose.arms.map((arm, i) => {
      bone(chest, 'upper', navy, arm.shoulder, arm.elbow, UPPER);
      bone(chest, 'fore', navy, arm.elbow, arm.wrist, FORE);
      const hand = mesh(chest, this.parts.hand.geometry, skin);
      hand.position.copy(arm.wrist);
      hand.rotation.x = i === 0 ? -2.68 : .25;
      return hand;
    });
    const chip = mesh(hands[1], new THREE.CylinderGeometry(.027, .027, .008, 16), red);
    chip.position.set(.009, -.095, -.014);
    chip.rotation.z = 1.1;
    const rim = mesh(chip, new THREE.TorusGeometry(.019, .002, 4, 16), white);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = .0045;
    const shadow = mesh(group, this.parts.blob.geometry, this.blob.material as THREE.Material);
    shadow.position.set(0, .018, -.06);
    shadow.scale.set(.76, 1, .64);
    shadow.layers.set(1);
    // 경계에서 한 걸음 오갈 때마다 모형이 바뀌지 않도록 10m에서 들어와 11m에서 나간다.
    let detailed: ReturnType<typeof detailedCardPlayer> | undefined;
    return { group, head(out: THREE.Vector3, top = false) {
      const anchor = detailed?.group.parent ? detailed.head : head;
      return anchor.localToWorld(out.set(0, HEAD.cy + (top ? HEAD.ry + 0.04 : 0), 0));
    }, update(t: number, camera: THREE.Vector3) {
      const distance = group.position.distanceToSquared(camera);
      if (distant.parent && distance < 10 * 10) {
        if (!detailed) {
          const paint = stylize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, side: THREE.DoubleSide }), 'card-close', .27);
          const face = stylize(new THREE.MeshStandardMaterial({ roughness: .85 }), 'card-face', .20);
          detailed = detailedCardPlayer(paint, face);
        }
        group.remove(distant).add(detailed.group);
      } else if (detailed?.group.parent && distance >= 11 * 11) {
        group.remove(detailed.group).add(distant);
      }
      if (detailed?.group.parent) return detailed.update(t);

      chest.rotation.x = -.48 + .014 * Math.sin(t * 1.8);
      const rub = .019 * Math.max(0, Math.sin(t * .47)) ** 8 * Math.sin(t * 5);
      hands[0].position.x = pose.arms[0].wrist.x + rub;
      chip.rotation.x = .65 * Math.max(0, Math.sin(t * .38)) ** 6 * Math.sin(t * 4.2);
    } };
  }

  hold(id: number | null) {
    this.held = id ?? -1;
  }

  nearbySpeakers(camera: THREE.Vector3, radius: number) {
    return this.speakers.flatMap(({ p, kind }) => {
      if (!p.on || (p.walker && p.walker.legs[p.walker.li]?.free)) return [];
      const distance = Math.hypot(p.x - camera.x, p.z - camera.z);
      return distance <= radius ? [{ id: p.i, kind, distance }] : [];
    });
  }

  speechHead(id: number, out: THREE.Vector3, top = false) {
    const rig = this.closePool?.getRig(id);
    if (rig) {
      if (rig.posed) return rig.headWorld(out, top);
      const p = this.people[id];
      const h = p.seat !== null ? p.seat + (top ? 0.8 : 0.62) * p.look.s : p.y + (top ? 1.76 : 1.56) * p.look.s;
      return out.set(p.x, h, p.z);
    }
    this.parts.head.getMatrixAt(id, this.headMatrix);
    return out.set(0, HEAD.cy + (top ? HEAD.ry + 0.04 : 0), 0).applyMatrix4(this.headMatrix);
  }

  /** 머리로 향하는 시선을 다른 사람의 몸이나 머리가 가리는가 */
  coversSpeaker(id: number, eye: THREE.Vector3, head: THREE.Vector3) {
    const dx = head.x - eye.x, dz = head.z - eye.z;
    const length2 = dx * dx + dz * dz;
    for (const p of this.people) {
      if (!p.on || p.i === id) continue;
      const t = ((p.x - eye.x) * dx + (p.z - eye.z) * dz) / length2;
      if (t <= 0 || t >= 0.96) continue;
      const x = eye.x + t * dx, y = eye.y + t * (head.y - eye.y), z = eye.z + t * dz;
      if (Math.hypot(p.x - x, p.z - z) > 0.35) continue;
      const center = this.speechHead(p.i, this.otherHead);
      const radius = y > center.y - 0.19 ? 0.14 : 0.24;
      if (y > (p.seat ?? p.y) && y < center.y + 0.13 && Math.hypot(center.x - x, center.z - z) < radius) return true;
    }
    return false;
  }

  private person(look: Look): Person {
    const p: Person = { i: this.people.length, look, x: 0, y: 0, z: 0, yaw: 0, seat: null, act: 'stand', k: this.r(), lookAt: 0, q: new Float32Array(NQ), on: true, walker: null, slot: {} };
    for (const k in OPTIONAL) p.slot[k] = -1;
    this.people.push(p);
    return p;
  }
  private paint(p: Person) {
    const L = p.look,
      i = p.i,
      P = this.parts;
    P.torso.setColorAt(i, L.top);
    P.head.setColorAt(i, L.skin);
    for (let k = 0; k < 2; k++) {
      P.upper.setColorAt(i * 2 + k, L.top);
      P.fore.setColorAt(i * 2 + k, L.top);
      P.hand.setColorAt(i * 2 + k, L.skin);
      P.thigh.setColorAt(i * 2 + k, thighColor(L));
      P.shin.setColorAt(i * 2 + k, shinColor(L));
      P.shoe.setColorAt(i * 2 + k, L.shoe);
      P.sole.setColorAt(i * 2 + k, L.sole);
    }
    const [u, v] = faceCell(L.face);
    this.faceAttr.setXY(i, u, v);
    this.faceAttr.needsUpdate = true;
    for (const m of Object.values(P)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    const rig = this.closePool?.getRig(i);
    if (rig) {
      if (rig.modelId !== closeModelFor(L)) this.closePool!.release(i);
      else rig.paintedFor = -1;
    }
    this.dirty = true;
  }
  /** 가진 사람만 그리는 부위: 가진 사람을 앞에서부터 채우고 그만큼만 그린다 */
  private relayout() {
    this.dirty = false;
    for (const [name, d] of Object.entries(OPTIONAL)) {
      const m = this.parts[name];
      let j = 0;
      for (const p of this.people) {
        if (d.uses(p.look)) {
          p.slot[name] = j;
          m.setColorAt(j, d.color(p.look));
          j++;
        } else p.slot[name] = -1;
      }
      m.count = j;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // ── 바깥에서 ──────────────────────────────────────────────
  setMode(m: CrowdMode) {
    this.mode = m;
  }
  /** 건물 앞에 선다: 걷는 사람은 그 앞(나와 정면 사이)을 비우고, 그 건물 문으로는 드나들지 않는다.
   *  같은 건물 앞에서 다른 자리로 옮겨 서면(옆 포스터) 바뀐 세모에 맞춰 길을 다시 낸다 */
  private setFocus(id: VenueId | null) {
    if (id === (this.focus?.id ?? null)) {
      this.measure();
      if (!this.focus || Math.hypot(this.apex.x - this.planned.x, this.apex.z - this.planned.z) < 0.75) return;
    } else {
      const v = id ? (VENUES.find((x) => x.id === id) ?? null) : null;
      this.focus = v;
      this.wedge = null;
      if (!v) return;
      // 가리면 안 되는 너비: 포스터·명판, 문, 카페는 진열창까지. 앞에 세운 입간판은 정면 전체를 보는 자리에서 본 너비
      let S = v.door.w / 2 + 0.6;
      for (const s of v.posters) S = Math.max(S, Math.abs(s.u) + s.w / 2);
      for (const s of standsOf(v)) S = Math.max(S, ((Math.abs(s.u) + STAND.w / 2) * v.stand) / (v.stand - s.w));
      if (v.game) S = Math.max(S, 5.8);
      this.wedge = { cu: 0, cw: v.stand, S: S + 0.3 };
      this.measure();
    }
    this.planned.x = this.apex.x;
    this.planned.z = this.apex.z;
    const F = this.focus!;
    for (const w of this.walkers) {
      if (w.state === 'gone' || w.state === 'exit') continue;
      // 그 건물 문 앞까지 다 와서 들어가려던 사람은 그대로 들어간다(돌아서 내 앞을 가로질러 나가는 것보다 빨리 사라진다)
      if (this.entering(w)) continue;
      // 그 건물 문을 막 나오던 사람은 도로 들어간다
      const L = w.legs[w.li];
      if (L?.free && L.door === F.id) {
        const P = this.portals.find((o) => o.venue === F.id)!;
        w.goal = { kind: 'exit', portal: P };
        w.plan = [];
        w.legs = [{ x: P.in.x, z: P.in.z, free: true, door: F.id }];
        w.li = 0;
        continue;
      }
      // 그 건물로 들어가려던 사람은 다른 데로, 그 앞에 머물던 사람은 떠난다
      w.plan = w.plan.filter((g) => this.allowed(g));
      // 문·들머리를 막 드나드는 사람은 길에 들어선 뒤에 다시 정한다
      if (w.legs[w.li]?.free) continue;
      if (w.state === 'linger' && !w.retry && w.goal && this.allowed(w.goal)) continue;
      this.go(w, w.goal && this.allowed(w.goal) ? w.goal : null);
    }
  }
  /** 내가 선 건물의 문 가까이(4m 안)까지 와서 그 문으로 들어가는 사람 */
  private entering(w: Walker) {
    const g = w.goal;
    if (!this.focus || g?.kind !== 'exit' || g.portal.venue !== this.focus.id) return false;
    return w.legs[w.li]?.free || Math.hypot(w.p.x - g.portal.out.x, w.p.z - g.portal.out.z) < 4;
  }
  /** 걷는 사람이 그 문을 열어 달라는가 */
  wantsDoor(id: VenueId) {
    for (const w of this.walkers) {
      if (w.state !== 'walk') continue;
      // 문으로 가는 길이거나, 다음이 문이면(문 두어 걸음 앞에서 미리 연다)
      const L = w.legs[w.li];
      if (!L || (L.door !== id && w.legs[w.li + 1]?.door !== id)) continue;
      const P = this.portals.find((o) => o.venue === id)!;
      if (Math.hypot(w.p.x - P.door!.x, w.p.z - P.door!.z) < 2.4) return true;
    }
    return false;
  }
  /** 나(카메라)를 서 있는 사람 밖으로 민다 */
  repel(x: number, z: number) {
    const R = 0.55;
    for (const p of this.people) {
      if (!p.on || p.seat !== null) continue;
      const dx = x - p.x,
        dz = z - p.z,
        d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-4) x += R;
      else {
        x = p.x + (dx / d) * R;
        z = p.z + (dz / d) * R;
      }
    }
    return { x, z };
  }

  /** stand: 건물 앞으로 걸어가는 중이면 도착할 자리(없으면 지금 카메라 자리에 선 것) */
  update(dt: number, t: number, camera: THREE.PerspectiveCamera, focus: VenueId | null, doorOpen: (id: VenueId) => number, stand: { x: number; z: number } | null = null) {
    this.doorOpen = doorOpen;
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    this.hasCam = true;
    this.apex.x = stand?.x ?? this.cam.x;
    this.apex.z = stand?.z ?? this.cam.z;
    // 첫 배치와 경로 재계산 모두 이번 프레임의 카메라와 시야 영역을 쓴다.
    this.setFocus(focus);
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    if (!this.started) {
      // 처음 자리가 내 코앞이거나, 건물 앞에 선 나와 정면 사이(주소로 바로 들어온 경우)면 길 위 다른 데로 옮긴다.
      // 아직 아무것도 그리지 않았으니 옮겨도 보이지 않는다. 끝내 자리가 없으면 잠깐 거리 밖에 있다가 들머리로 들어온다
      this.started = true;
      const bad = (w: Walker) => w.p.on && (Math.hypot(w.p.x - this.cam.x, w.p.z - this.cam.z) < 3.5 || this.inWedge(w.p.x, w.p.z));
      for (const w of this.walkers) {
        for (let k = 0; k < 6 && bad(w); k++) this.place(w);
        if (bad(w)) {
          w.p.on = false;
          w.state = 'gone';
          w.timer = 1 + this.r() * 3;
        }
      }
    }
    if (this.mode === 'live') {
      this.t = t;
      // 뒤로 가는 시간(음수)은 0으로: 걷던 사람이 몇 초 거꾸로 걸어 건물 앞 세모 안으로 들어선다(#125)
      const h = Math.min(Math.max(dt, 0), 0.05);
      for (const w of this.walkers) this.step(w, h);
    }
    this.pose();
  }

  // ── 걷는 사람 ─────────────────────────────────────────────
  private allowed(g: Goal) {
    const v = this.focus;
    if (!v) return true;
    if (g.kind === 'exit') return g.portal.venue !== v.id;
    return g.spot.venue !== v.id && !this.inWedge(g.spot.x, g.spot.z);
  }
  private measure() {
    const v = this.focus,
      wd = this.wedge;
    if (!v || !wd) return;
    const cx = this.apex.x - v.x,
      cz = this.apex.z - v.z;
    wd.cw = cx * v.nx + cz * v.nz;
    wd.cu = cx * v.nz - cz * v.nx;
  }
  /** 나와 건물 정면(가리면 안 되는 너비) 사이의 세모 안인가. 내 옆과 등 뒤는 보이지 않으니 뺀다 */
  private inWedge(x: number, z: number) {
    const v = this.focus,
      wd = this.wedge;
    if (!v || !wd) return false;
    const px = x - v.x,
      pz = z - v.z;
    const w = px * v.nx + pz * v.nz;
    if (w < -0.2 || w > wd.cw - 0.3) return false;
    const u = px * v.nz - pz * v.nx;
    const f = THREE.MathUtils.clamp(w / Math.max(wd.cw, 0.5), 0, 1);
    return u >= THREE.MathUtils.lerp(-wd.S - 0.5, wd.cu - 0.8, f) && u <= THREE.MathUtils.lerp(wd.S + 0.5, wd.cu + 0.8, f);
  }
  /** 이 길이 세모를 지나는가. 지금 세모 안에 있다면 빠져나가는 동안은 셈하지 않는다 */
  private crosses(x: number, z: number, legs: Leg[]) {
    let px = x,
      pz = z,
      out = !this.inWedge(x, z);
    for (const L of legs) {
      if (L.free) break;
      const n = Math.max(1, Math.ceil(Math.hypot(L.x - px, L.z - pz) / 0.5));
      for (let i = 1; i <= n; i++) {
        if (!this.inWedge(px + ((L.x - px) * i) / n, pz + ((L.z - pz) * i) / n)) out = true;
        else if (out) return true;
      }
      px = L.x;
      pz = L.z;
    }
    return false;
  }
  /** (x,z)에서 그곳까지. 건물 앞에 선 나를 가로지르게 되면 내 옆·등 뒤로 돌아가고, 그것도 안 되면 null */
  private legsTo(x: number, z: number, tx: number, tz: number): Leg[] | null {
    const v = this.focus,
      wd = this.wedge;
    if (!v || !wd) return findRoute(x, z, tx, tz);
    const rx = v.nz,
      rz = -v.nx;
    // 세모 안에서 출발하면 가까운 옆으로 먼저 빠져나간다(더 안쪽으로 들어가는 길을 고르지 않게)
    if (this.inWedge(x, z)) {
      const px = x - v.x,
        pz = z - v.z;
      const w = px * v.nx + pz * v.nz;
      const f = THREE.MathUtils.clamp(w / Math.max(wd.cw, 0.5), 0, 1);
      const at = (uu: number) => ({ x: v.x + rx * uu + v.nx * w, z: v.z + rz * uu + v.nz * w });
      // 옆으로 나가기(포스터 앞을 따라 걷게 되니 조금 더 멀게 친다), 또는 내 옆으로 나오기
      const side = (s: number) => ({ x: this.apex.x + rx * s * 1.7 + v.nx * 0.5, z: this.apex.z + rz * s * 1.7 + v.nz * 0.5 });
      const exits = [
        { ...at(THREE.MathUtils.lerp(-wd.S - 0.5, wd.cu - 0.8, f) - 0.8), k: 1.3 },
        { ...at(THREE.MathUtils.lerp(wd.S + 0.5, wd.cu + 0.8, f) + 0.8), k: 1.3 },
        { ...side(1), k: 1 },
        { ...side(-1), k: 1 },
      ];
      exits.sort((a, b) => Math.hypot(a.x - x, a.z - z) * a.k - Math.hypot(b.x - x, b.z - z) * b.k);
      for (const E of exits) {
        if (!walkable(E.x, E.z) || this.inWedge(E.x, E.z)) continue;
        const exit = findRoute(x, z, E.x, E.z);
        if (!exit || this.crosses(x, z, exit)) continue;
        const rest = this.legsOutsideWedge(E.x, E.z, tx, tz, v, wd.cu);
        if (rest) return [...exit, ...rest];
      }
      return null;
    }
    return this.legsOutsideWedge(x, z, tx, tz, v, wd.cu);
  }
  /** 이미 시야 밖에 있다. 곧은 길과 카메라 뒤를 도는 길만 차례로 검사한다. */
  private legsOutsideWedge(x: number, z: number, tx: number, tz: number, v: Venue, cu: number): Leg[] | null {
    const legs = findRoute(x, z, tx, tz);
    if (legs && !this.crosses(x, z, legs)) return legs;
    // 들를 곳(via)을 차례로 거쳐 가는 길. 한 토막이라도 이을 수 없으면 null
    const through = (...via: Pt[]) => {
      const out: Leg[] = [];
      let at: Pt = { x, z };
      for (const q of [...via, { x: tx, z: tz }]) {
        const r = findRoute(at.x, at.z, q.x, q.z);
        if (!r) return null;
        out.push(...r);
        at = q;
      }
      return out;
    };
    const rx = v.nz, rz = -v.nx;
    const side = Math.sign((x - v.x) * rx + (z - v.z) * rz - cu) || 1;
    for (const back of [1.2, 0.5])
      for (const off of [2.4, 1.7, 3.2]) {
        const at = (s: number) => ({ x: this.apex.x + rx * s * off + v.nx * back, z: this.apex.z + rz * s * off + v.nz * back });
        const a = at(side),
          b = at(-side);
        if (!walkable(a.x, a.z)) continue;
        const one = through(a);
        if (one && !this.crosses(x, z, one)) return one;
        if (!walkable(b.x, b.z)) continue;
        const two = through(a, b);
        if (two && !this.crosses(x, z, two)) return two;
      }
    return null;
  }
  private legsFor(x: number, z: number, g: Goal): Leg[] | null {
    if (g.kind === 'spot') return this.legsTo(x, z, g.spot.x, g.spot.z);
    const P = g.portal;
    const legs = this.legsTo(x, z, P.out.x, P.out.z);
    return legs && [...legs, { x: P.in.x, z: P.in.z, free: true, door: P.venue }];
  }
  /** 갈 곳을 정하고 길을 낸다: 먼저 want, 다음은 계획한 곳, 아니면 다른 나갈 곳.
   *  pre(문·들머리를 나오는 길)가 있으면 그 끝에서부터. 갈 데가 없으면 false(제자리에 잠깐 선다) */
  private go(w: Walker, want: Goal | null, pre: Leg[] = []) {
    const from = pre.length ? pre[pre.length - 1] : w.p;
    const cands: Goal[] = [];
    if (want && this.allowed(want)) cands.push(want);
    cands.push(...w.plan.filter((g) => g !== want && this.allowed(g)));
    const planned = cands.length;
    for (let k = 0; k < 4; k++) cands.push(this.exitGoal(w));
    for (let c = 0; c < cands.length; c++) {
      const g = cands[c];
      const legs = this.legsFor(from.x, from.z, g);
      if (!legs) continue;
      const i = w.plan.indexOf(g);
      if (i >= 0) w.plan.splice(0, i + 1);
      else if (c >= planned) w.plan.length = 0;
      w.goal = g;
      w.legs = [...pre, ...legs];
      w.li = 0;
      w.state = 'walk';
      w.retry = false;
      w.best = Infinity;
      w.stuck = 0;
      return true;
    }
    if (!pre.length) {
      // 내가 길목을 막고 섰다: 잠깐 서서 둘러보고 다시 정한다
      w.goal = want ?? w.goal;
      w.legs = [];
      w.li = 0;
      w.state = 'linger';
      w.retry = true;
      w.act = 'stand';
      w.face = w.p.yaw;
      w.timer = 2.5;
    }
    return false;
  }
  private exitGoal(w: Walker): Goal {
    const ok = this.portals.filter((o) => o !== w.from && this.allowed({ kind: 'exit', portal: o }));
    const list = ok.length ? ok : this.portals.filter((o) => this.allowed({ kind: 'exit', portal: o }));
    return { kind: 'exit', portal: list[Math.floor(this.r() * list.length)] ?? this.portals[0] };
  }
  /** 들어와서 들를 곳(0~2곳)과 나갈 곳 */
  private makePlan(w: Walker): Goal[] {
    const plan: Goal[] = [];
    const n = this.r() < 0.25 ? 0 : this.r() < 0.7 ? 1 : 2;
    const taken = new Set(this.walkers.map((o) => (o.goal?.kind === 'spot' ? o.goal.spot : null)));
    for (let i = 0; i < n; i++) {
      const free = this.spots.filter((s) => !taken.has(s) && this.allowed({ kind: 'spot', spot: s }));
      if (!free.length) break;
      const s = free[Math.floor(this.r() * free.length)];
      taken.add(s);
      plan.push({ kind: 'spot', spot: s });
    }
    plan.push(this.exitGoal(w));
    return plan;
  }
  /** 처음: 길 위 어딘가에 이미 걷고 있다(시드 고정이라 기준 화면이 늘 같다) */
  private place(w: Walker) {
    const r = this.r;
    const P = this.portals[Math.floor(r() * this.portals.length)];
    w.from = P;
    w.plan = this.makePlan(w);
    w.goal = w.plan.shift()!;
    const legs = (this.legsFor(P.out.x, P.out.z, w.goal) ?? []).filter((L) => !L.free);
    const pts = [P.out, ...legs];
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    let d = total * (0.1 + r() * 0.8),
      seg = 1;
    while (seg < pts.length - 1 && d > Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].z - pts[seg - 1].z)) {
      d -= Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].z - pts[seg - 1].z);
      seg++;
    }
    const a = pts[seg - 1],
      b = pts[seg] ?? a;
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const p = w.p;
    p.x = a.x + ((b.x - a.x) * Math.min(d, L)) / L;
    p.z = a.z + ((b.z - a.z) * Math.min(d, L)) / L;
    // 그 점이 걸을 수 없는 곳이면 들머리에서 시작한다. 걸을 수 없는 곳에 놓으면 벽에 막히지 않아(움직임은 걸을 수 있는 곳에서만 막힌다) 건물 안을 걷는다
    if (!walkable(p.x, p.z)) [p.x, p.z] = [P.out.x, P.out.z];
    p.y = groundAt(p.x, p.z);
    p.yaw = yawToward(b.x - a.x, b.z - a.z);
    p.on = true;
    w.v = w.speed;
    w.stride = stepLen(w.v);
    this.paint(p);
    this.go(w, w.goal);
  }
  /** 보이지 않는 곳: 시야 밖이거나 멀다 */
  private hidden(x: number, y: number, z: number) {
    return Math.hypot(x - this.cam.x, z - this.cam.z) > 16 || this.offScreen(x, y, z);
  }
  /** 화면 밖: 거리와 상관없이 시야에 들지 않는다(16m 밖도 그리므로 보이는 사람이 있다) */
  private offScreen(x: number, y: number, z: number) {
    this.sphere.center.set(x, y + 0.9, z);
    this.sphere.radius = 1.2;
    return !this.frustum.intersectsSphere(this.sphere);
  }
  private spawn(w: Walker) {
    const ok = this.portals.filter((o) => this.allowed({ kind: 'exit', portal: o }) && this.hidden(o.in.x, groundAt(o.in.x, o.in.z), o.in.z));
    if (!ok.length) {
      w.timer = 1;
      return;
    }
    const P = ok[Math.floor(this.r() * ok.length)];
    const p = w.p;
    p.look = newLook(this.r);
    this.paint(p);
    p.x = P.in.x;
    p.z = P.in.z;
    p.y = groundAt(p.x, p.z);
    p.yaw = yawToward(P.out.x - P.in.x, P.out.z - P.in.z);
    p.on = true;
    w.from = P;
    w.plan = this.makePlan(w);
    w.v = 0;
    w.stride = 0;
    w.blend = 0;
    w.tries = 0;
    if (!this.go(w, w.plan.shift()!, [{ x: P.out.x, z: P.out.z, free: true, door: P.venue }])) {
      p.on = false;
      w.state = 'gone';
      w.timer = 1;
    }
  }
  private next(w: Walker) {
    w.tries = 0;
    this.go(w, w.plan.shift() ?? this.exitGoal(w));
  }
  private step(w: Walker, dt: number) {
    const p = w.p;
    if (w.state === 'gone') {
      w.timer -= dt;
      if (w.timer <= 0) this.spawn(w);
      return;
    }
    if (w.state === 'linger' || w.state === 'exit') {
      w.v = Math.max(0, w.v - dt * 3);
      w.stride = Math.min(w.stride, stepLen(w.v));
      w.blend = Math.min(1, w.blend + dt * 2);
      if (w.state === 'exit') {
        if (this.hidden(p.x, p.y, p.z)) {
          p.on = false;
          w.state = 'gone';
          w.timer = 2 + this.r() * 6;
        }
        return;
      }
      p.yaw += wrap(w.face - p.yaw) * Math.min(1, dt * 2.5);
      w.timer -= dt;
      const g = w.goal;
      // 머물던 곳 앞에 내가 섰으면 일찍 떠난다
      const leave = !w.retry && g?.kind === 'spot' && !this.allowed(g);
      if (w.timer <= 0 || leave) {
        if (!w.retry) this.next(w);
        // 어디로도 길을 못 내는 자리(장애물 뒤 틈 같은 곳)에 갇혔으면 화면 밖일 때 사라졌다가 다른 들머리에서 다시 나온다.
        // 멀어도(hidden의 16m) 화면에 그리고 있으면 사라지지 않는다
        else if (!this.go(w, g) && this.offScreen(p.x, p.y, p.z)) {
          p.on = false;
          w.state = 'gone';
          w.timer = 2 + this.r() * 6;
        }
      }
      return;
    }
    w.blend = Math.max(0, w.blend - dt * 2.5);
    let L = w.legs[w.li];
    while (L && Math.hypot(L.x - p.x, L.z - p.z) < (L.free ? 0.1 : 0.35)) {
      const wasFree = L.free;
      L = w.legs[++w.li];
      w.best = Infinity;
      // 문·들머리를 나와 길에 들어섰는데, 그 사이 내가 건물 앞에 섰다면 길을 다시 찾는다
      if (wasFree && L && !L.free && this.focus && w.goal && this.crosses(p.x, p.z, w.legs.slice(w.li))) {
        if (!this.go(w, w.goal)) return;
        L = w.legs[0];
      }
    }
    if (!L) {
      const g = w.goal!;
      if (g.kind === 'spot') {
        w.state = 'linger';
        w.act = g.spot.acts[Math.floor(this.r() * g.spot.acts.length)];
        w.face = g.spot.yaw;
        w.timer = 5 + this.r() * 8;
      } else {
        // 문으로 들어간 사람은 방(로비) 안쪽 끝 너머까지 걸어 들어가 벽에 가린 뒤 사라진다(Portal.deep)
        const deep = g.portal.deep;
        if (deep && Math.hypot(deep.x - p.x, deep.z - p.z) > 0.1) {
          w.legs.push({ x: deep.x, z: deep.z, free: true });
          return;
        }
        if (deep) {
          p.on = false;
          w.state = 'gone';
          w.timer = 2 + this.r() * 6;
          return;
        }
        w.state = 'exit';
        w.act = 'stand';
      }
      return;
    }
    const dx = L.x - p.x,
      dz = L.z - p.z,
      d = Math.hypot(dx, dz);
    const fx = dx / d,
      fz = dz / d;
    let ax = 0,
      az = 0;
    if (!L.free) {
      // 나: 가까우면 비켜서 돌아간다
      const ux = p.x - this.cam.x,
        uz = p.z - this.cam.z,
        ud = Math.hypot(ux, uz);
      if (ud < 2.2 && ud > 1e-3) {
        const k = (2.2 - ud) / 2.2;
        ax += (ux / ud) * k * 1.2;
        az += (uz / ud) * k * 1.2;
        if (-ux * fx - uz * fz > 0) {
          let tx = -uz / ud,
            tz = ux / ud;
          // 건물 앞에 선 나는 등 뒤로 돌아서 지나간다(앞으로 돌면 포스터를 가린다)
          const F = this.focus;
          if (F ? tx * F.nx + tz * F.nz < 0 : tx * fx + tz * fz < 0) {
            tx = -tx;
            tz = -tz;
          }
          ax += tx * k * 1.6;
          az += tz * k * 1.6;
        }
      }
      // 다른 사람: 너무 가까우면 떨어지고, 마주 오면 오른쪽으로
      for (const o of this.people) {
        if (o === p || !o.on) continue;
        const ox = p.x - o.x,
          oz = p.z - o.z;
        if (Math.abs(ox) > 1.6 || Math.abs(oz) > 1.6) continue;
        const od = Math.hypot(ox, oz);
        if (od > 1.6 || od < 1e-3) continue;
        if (od < 0.8) {
          ax += (ox / od) * (0.8 - od) * 2.2;
          az += (oz / od) * (0.8 - od) * 2.2;
        }
        const ow = o.walker;
        if (ow && ow.state === 'walk' && -ox * fx - oz * fz > 0) {
          const k = ((1.6 - od) / 1.6) * 0.7;
          ax += -fz * k;
          az += fx * k;
        }
      }
      if (this.inWedge(p.x, p.z) && this.focus && !this.entering(w)) {
        ax += this.focus.nx * 1.8;
        az += this.focus.nz * 1.8;
      }
    }
    let mx = fx + ax,
      mz = fz + az;
    const m = Math.hypot(mx, mz) || 1;
    mx /= m;
    mz /= m;
    let want = w.speed * (L.free ? 0.75 : 1);
    let waiting = false;
    if (L.door) {
      // 문이 열릴 때까지 문 앞에서 기다린다
      const P = this.portals.find((o) => o.venue === L.door)!;
      if (this.doorOpen(L.door) < 0.6 && Math.hypot(P.door!.x - p.x, P.door!.z - p.z) < 0.9) {
        want = 0;
        waiting = true;
      }
    }
    if (w.li === w.legs.length - 1 && w.goal?.kind === 'spot') want *= THREE.MathUtils.clamp(d / 1.2, 0.35, 1);
    const held = p.i === this.held;
    if (held) {
      want = 0;
      waiting = true;
    }
    // 말을 거는 사람은 조금 더 빨리 멈춘다
    w.v += (want - w.v) * Math.min(1, dt * (held ? 4 : 3));
    if (held) p.yaw += wrap(yawToward(this.cam.x - p.x, this.cam.z - p.z) - p.yaw) * Math.min(1, dt * 3);
    else if (w.v > 0.05) p.yaw += wrap(yawToward(mx, mz) - p.yaw) * Math.min(1, dt * 5);
    let nx = p.x + mx * w.v * dt,
      nz = p.z + mz * w.v * dt;
    if (!L.free && walkable(p.x, p.z)) {
      const s = slide(p.x, p.z, nx, nz);
      nx = s.x;
      nz = s.z;
    }
    // 벽을 따라 미끄러지거나 막혔으면 실제로 옮긴 거리만큼만 걷는다. 길 찾기용 속도는 그대로 둔다.
    if (dt > 0) {
      const moved = Math.hypot(nx - p.x, nz - p.z);
      const stride = stepLen(Math.min(w.v, moved / dt));
      w.stride += THREE.MathUtils.clamp(stride - w.stride, -2 * dt, 2 * dt);
      w.phase = (w.phase + moved / (Math.max(0.16, w.stride) * p.look.s)) % 2;
    }
    p.x = nx;
    p.z = nz;
    p.y += (groundAt(p.x, p.z) - p.y) * Math.min(1, dt * 12);
    // 막혔으면 길을 다시 찾고, 그래도 안 되면 다른 데로
    if (d < w.best - 0.15) {
      w.best = d;
      w.stuck = 0;
    } else if (!waiting && (w.stuck += dt) > 3) {
      w.stuck = 0;
      w.best = Infinity;
      if (++w.tries > 3) {
        if (this.hidden(p.x, p.y, p.z)) {
          p.on = false;
          w.state = 'gone';
          w.timer = 3;
          return;
        }
        w.tries = 0;
        this.go(w, this.exitGoal(w));
        return;
      }
      this.go(w, w.goal);
    }
  }

  // ── 근접 LOD 풀(0~14m 진입 / 16m 해제 히스테리시스, 동시 최대 6~8명) ──
  private inView(p: Person) {
    this.sphere.center.set(p.x, p.y + 0.9, p.z);
    this.sphere.radius = 2.2;
    return this.frustum.intersectsSphere(this.sphere);
  }
  private updateClosePool() {
    const pool = this.closePool;
    if (!pool || !this.hasCam) return;
    const cx = this.cam.x,
      cy = this.cam.y,
      cz = this.cam.z;
    const list = this.closeOrder;
    list.length = 0;
    for (const p of this.people) {
      const had = pool.has(p.i);
      if (!p.on) {
        if (had) pool.release(p.i);
        continue;
      }
      const dx = p.x - cx,
        dy = p.y + 0.9 - cy,
        dz = p.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (had && d2 > CLOSE_EXIT2) {
        pool.release(p.i);
        continue;
      }
      const vis = this.inView(p);
      if (had || (d2 <= CLOSE_ENTER2 && vis)) {
        const d = Math.sqrt(d2);
        // 시야 안을 우선하고, 이미 근접인 사람에 1.5m 히스테리시스 가산을 줘 경계 깜박임을 막는다
        const score = (vis ? d : d + 100) - (had ? 1.5 : 0);
        list.push({ p, inView: vis, score });
      }
    }
    if (list.length > pool.maxActive) list.sort((a, b) => a.score - b.score);
    const limit = Math.min(list.length, pool.maxActive);
    // 밀려난 기존 슬롯을 먼저 비워야 새 근접 인원이 슬롯을 받는다
    for (let i = limit; i < list.length; i++) if (pool.has(list[i].p.i)) pool.release(list[i].p.i);
    for (let i = 0; i < limit; i++) {
      const { p, inView } = list[i];
      const model = closeModelFor(p.look);
      const rig = pool.acquire(p.i, model);
      if (!rig) continue;
      rig.group.visible = inView;
      if (inView && rig.paintedFor !== p.i) {
        rig.paint(closePaletteFor(p, model));
        rig.paintedFor = p.i;
      }
    }
  }

  // ── 자세를 그린다 ───────────────────────────────────────────
  private pose() {
    if (this.dirty) this.relayout();
    this.updateClosePool();
    const t = this.t;
    const pool = this.closePool;
    for (const p of this.people) {
      if (!p.on) {
        this.hide(p);
        continue;
      }
      const rig = pool?.getRig(p.i) ?? null;
      if (rig && !rig.group.visible) {
        // 시야 밖 근접 NPC: 스켈레톤 본 업데이트와 원거리 인스턴스 쓰기를 모두 생략한다
        this.hide(p);
        continue;
      }
      const w = p.walker;
      const sitH = p.seat !== null ? (p.seat + 0.075 - p.y) / p.look.s : HIP;
      if (w) {
        // 걷는 자세와 머무는 자세를 섞는다(멈춰 서면 팔이 천천히 자리를 잡는다)
        const length = rig ? rig.legReach(p.look.bx) : THIGH + SHIN;
        walkPose(this.qa, this.mode === 'still' ? 0 : w.stride, w.phase, length);
        const b = w.blend * w.blend * (3 - 2 * w.blend);
        if (b > 0.001) {
          actPose(this.qb, habit(w.act, p.look), t, p.k, sitH, 0);
          for (let j = 0; j < NQ; j++) p.q[j] = this.qa[j] + (this.qb[j] - this.qa[j]) * b;
        } else p.q.set(this.qa);
        p.act = b > 0.5 ? habit(w.act, p.look) : 'stand';
      } else {
        p.act = habit(p.act, p.look);
        actPose(p.q, p.act, t, p.k, sitH, p.lookAt);
      }
      if (rig) {
        this.hideBody(p);
        rig.applyPose({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, s: p.look.s, bx: p.look.bx, seat: p.seat, act: p.act, q: p.q });
        const ph = PHONE[p.act] ?? 0;
        if (ph) this.put('phone', p.i, rig.phoneMatrix(_K, ph === 2));
        else this.put('phone', p.i, null);
        if (p.seat !== null) this.put('blob', p.i, null);
        else {
          _K.makeRotationY(p.yaw).setPosition(p.x, p.y + 0.012, p.z);
          this.put('blob', p.i, _K, 0.62 * p.look.s, 1, 0.82 * p.look.s);
        }
      } else {
        this.write(p, sitH);
      }
    }
    for (const m of Object.values(this.parts)) m.instanceMatrix.needsUpdate = true;
  }
  private hideBody(p: Person) {
    const P = this.parts,
      i = p.i;
    P.torso.setMatrixAt(i, ZERO);
    P.head.setMatrixAt(i, ZERO);
    for (const k of PAIRS) {
      P[k].setMatrixAt(i * 2, ZERO);
      P[k].setMatrixAt(i * 2 + 1, ZERO);
    }
    for (const k in OPTIONAL) if (p.slot[k] >= 0) P[k].setMatrixAt(p.slot[k], ZERO);
  }
  private hide(p: Person) {
    this.hideBody(p);
    this.parts.phone.setMatrixAt(p.i, ZERO);
    this.parts.blob.setMatrixAt(p.i, ZERO);
  }
  private put(part: Part, i: number, m: THREE.Matrix4 | null, sx = 1, sy = 1, sz = 1) {
    if (i < 0) return;
    if (!m) return this.parts[part].setMatrixAt(i, ZERO);
    _X.copy(m);
    if (sx !== 1 || sy !== 1 || sz !== 1) _X.scale(_S.set(sx, sy, sz));
    this.parts[part].setMatrixAt(i, _X);
  }
  private write(p: Person, sitH: number) {
    const q = p.q,
      L = p.look,
      i = p.i,
      s = L.s,
      bx = L.bx;
    const seated = p.seat !== null;
    const hipH = seated ? sitH : legHeight(q);
    _R.makeRotationY(p.yaw).scale(_S.set(s, s, s)).setPosition(p.x, p.y, p.z);
    link(_P, _R, 0, hipH, 0, 0, q[HYAW], q[ROLL]);
    link(_C, _P, 0, 0, 0, q[LEAN], q[TWIST] - q[HYAW], -q[ROLL] * 0.6);
    this.put('torso', i, _C, bx, 1, bx);
    const sl = p.slot;
    // 자락(코트·원피스·치마)은 두 넓적다리의 평균을 따라 앞뒤로, 걸음에 따라 좌우로 흔들린다(앉으면 무릎 위로 덮는다)
    if (L.coat) {
      const fl = bx * L.skirtFlare;
      this.put('skirt', sl.skirt, link(_K, _P, 0, 0.02, 0, (q[TH] + q[TH + 1]) * 0.42, 0, -q[ROLL] * 1.6), fl, (seated ? 0.78 : 1) * L.skirtLen, fl);
    }
    // 옷깃: 목폴라는 목에 붙고, 코트 깃은 크게 벌어진다. 후드는 등에 내려앉았다
    if (L.collar) this.put('collar', sl.collar, _C, L.collar === 2 ? bx * 1.18 : bx, L.collar === 2 ? 0.92 : 1, L.collar === 2 ? bx * 1.12 : bx);
    if (L.hood) this.put('hood', sl.hood, _C, bx, 1, bx);
    if (L.scarf) this.put('scarf', sl.scarf, _C, bx, 1, bx);
    // 머리는 실제보다 조금 크게(그림책 비율). 머리카락·모자·꽃핀이 같은 틀을 따른다
    link(_H, _C, 0, NECK_Y, 0, q[HP] - q[LEAN] * 0.6, q[HY], 0).scale(_S.set(HEAD_K, HEAD_K, HEAD_K));
    this.put('head', i, _H);
    this.put(`hair${L.style}`, sl[`hair${L.style}`], _H);
    if (L.hat) this.put(HAT_PART[L.hat], sl[HAT_PART[L.hat]], _H);
    if (L.flower) this.put('flower', sl.flower, _H);
    const pocket = p.act === 'pocket';
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      const j = i * 2 + k;
      link(_A, _C, side * SHO_W * bx, SHO_Y, 0, q[UP + k], side * q[UY + k], side * q[UO + k]);
      this.put('upper', j, _A, bx, 1, bx);
      link(_B, _A, 0, -UPPER, 0, q[EL + k], 0, 0);
      this.put('fore', j, _B, bx, 1, bx);
      this.put('hand', j, pocket ? null : link(_D, _B, 0, -FORE, 0, 0, 0, 0), HAND_K, HAND_K, HAND_K);
      link(_A, _P, side * HIP_W * bx, 0, 0, q[TH + k], 0, side * q[TO + k]);
      this.put('thigh', j, _A, bx, 1, bx);
      link(_B, _A, 0, -THIGH, 0, q[KN + k], 0, 0);
      this.put('shin', j, _B, bx, 1, bx);
      this.put('shoe', j, link(_D, _B, 0, -SHIN, 0, q[FT + k], 0, 0));
      this.put('sole', j, _D);
    }
    // 가방: 옆으로 멘 가방(골반 옆), 배낭(등)
    if (L.bagKind === 1) this.put('bag', sl.bag, link(_K, _P, L.bagSide * 0.235 * bx, -0.03, 0.03, 0, 0, L.bagSide * 0.06), 0.075, 0.24, 0.3);
    else if (L.bagKind === 2) this.put('bag', sl.bag, link(_K, _C, 0, 0.3, 0.075 * bx + 0.065, 0, 0, 0), 0.3 * bx, 0.36, 0.13);
    // 토트백: 어깨에 건 끈과 옆구리의 가방(왼쪽은 돌려서)
    else if (L.bagKind === 3) this.put('tote', sl.tote, L.bagSide > 0 ? _C : link(_K, _C, 0, 0, 0, 0, Math.PI, 0), bx, 1, 1);
    const ph = PHONE[p.act] ?? 0;
    if (ph === 1) this.put('phone', i, link(_K, _C, 0, 0.185, -0.36, -0.8, 0, 0));
    else if (ph === 2) this.put('phone', i, link(_K, _C, 0, 0.6, -0.5, 0.15, 0, 0));
    else this.put('phone', i, null);
    // 접지 그림자(앉은 사람은 의자·벤치가 이미 그늘을 진다)
    if (seated) this.put('blob', i, null);
    else {
      _K.makeRotationY(p.yaw).setPosition(p.x, p.y + 0.012, p.z);
      this.put('blob', i, _K, 0.62 * s, 1, 0.82 * s);
    }
  }
}
