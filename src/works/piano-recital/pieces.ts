// 곡마다의 연출표: 같은 로우폴리 공연장, 곡마다 빛의 색과 연주자가 다르다.
import type { ComicStyleConfig } from './comic-shader';
import type { DirectionScript, ExpressionProfile, ShotId } from './direction';
import type { Look } from './pianist';
import type { PropKind } from './props';
import type { Mood } from './sets';

export type { ComicStyleConfig } from './comic-shader';
export type { CameraCueOverride, CameraMove, CueEase, CueRole, DirectionScript, ExpressionProfile, ShotId, StageAtmosphere } from './direction';

export interface Staging {
  /** Clairkeys 악보 번호(Clairkeys에 올리지 않고 악보 파일로 받은 곡은 없다) */
  sheet?: number;
  title: string;
  en: string;
  /** en 제목의 언어(기본 영어) */
  lang?: string;
  /** 제목 카드의 작곡 표기 */
  by: string;
  /** 녹음의 첫 음 앞 여백(초)을 빼서 악보와 맞춘다. */
  recording?: { url: string; leadIn: number };
  look: Look;
  mood: Mood;
  /** 색 보정의 중간 톤 */
  tint: string;
  exposure: number;
  /** 컷 순서(마디 묶음마다 하나씩, 되풀이). 대부분 객석에서 본 넓은 장면 */
  shots: ShotId[];
  cutBars: number;
  /** 컷을 세기 시작하는 마디(0부터). 그 앞(도입)은 넓은 장면에 머문다 */
  cutFrom?: number;
  /** 표지(720×1080, scripts/piano-covers.mjs): 데크 시각(초, 첫 음 앞 3.2초 포함)과 카메라 자리·바라보는 곳·화각. 곡마다 구도를 달리한다(#112) */
  cover: { at: number; p: [number, number, number]; t: [number, number, number]; fov: number };
  /** 곡마다 무대에 더하는 소품 하나와 그 빛(props.ts, #113) */
  prop: PropKind;
  /** 곡별 연출 대본(카메라 큐·연주자 표현 강도·무대 분위기). 없으면 기존 shots/cutBars 고정 규칙을 쓴다(#144) */
  direction?: DirectionScript;
  /** 고정 컷을 쓰는 곡의 연주 동작 */
  expression?: Partial<ExpressionProfile>;
  /** 연주자 3D 코믹 잉크선·하프톤 표현 설정(#147). 없으면 기존 로우폴리 PBR 표현을 쓴다 */
  comic?: ComicStyleConfig;
}

const COMPOSER = 'Surroundyou';
const TUX = { top: '#0c0c10', topKind: 'tuxedo', accent: '#0c0c0e', shirt: '#f3efe8', bottom: '#0c0c10', skirt: false, shoe: '#0b0b0d' } as const;
/** 볕이 접힌 편지의 피아니스트: 물결 진 짙은 갈색 머리에 재킷을 입은 남자 */
const LETTER_MAN: Look = { skin: '#e8c2a2', lip: '#a65a52', hair: '#3a2418', hairStyle: 'wavy', ...TUX };
const SILVER_PIANIST: Look = { portrait: 'bells', skin: '#eac4a0', lip: '#a85a50', hair: '#b8b2ac', hairStyle: 'wavy', build: 1.1, ...TUX };

export const STAGING: Record<string, Staging> = {
  'window-light': {
    sheet: 110,
    title: '창가에 접어 둔 햇살',
    en: 'Window Light',
    by: COMPOSER,
    look: { portrait: 'window', skin: '#efcdb4', lip: '#b8605a', hair: '#7a3e1e', hairStyle: 'bun', build: 0.96, top: '#e9dcc0', topKind: 'dress', accent: '#b08a46', shirt: '#d8b26a', bottom: '#e6d8ba', skirt: true, shoe: '#2a1e18' },
    // 낮의 창가: 상아빛 스포트라이트, 밝은 채움빛, 옅은 나무
    mood: { key: '#fff2d8', keyI: 88, up: '#ffd8a0', fill: '#fff0dc', fillI: 1.0, rim: '#ffe6c0', floor: '#8a5430', wall: '#7a4e2e' },
    tint: '#ffe8c8',
    exposure: 1.0,
    shots: ['hero', 'hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero'],
    cutBars: 6,
    cover: { at: 102, p: [1.35, 1.28, .127], t: [-.04, 1.04, .233], fov: 37 },
    prop: 'window',
    comic: {
      enabled: true, halftone: 0.34, ink: 0.69, rimColor: '#ffe6ac',
      shadowColor: '#603c46', inkColor: '#321c29', motionFx: false,
    },
    direction: {
      cueMode: 'manual',
      cues: [
        { bar: 5, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 9, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 13, shot: 'hero', move: 'push', role: 'body' },
        { bar: 17, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 21, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 25, shot: 'lid', move: 'push', role: 'body' },
        { bar: 29, shot: 'hero', move: 'push', role: 'body' },
        { bar: 33, shot: 'profile', move: 'pull', role: 'climax' },
        { bar: 35, shot: 'hero', move: 'push', role: 'climax' },
        { bar: 39, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 43, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 45, shot: 'hero', move: 'pull', role: 'coda' },
      ],
      expression: { sway: 0.86, nod: 0.74, breath: 1.18, phraseLift: 0.025, headTilt: 1.15, restingFingers: 1, touch: 0.95 },
    },
  },
  'sunlight-in-the-fold': {
    sheet: 109,
    title: '볕이 접힌 편지',
    en: 'Sunlight in the Fold',
    by: COMPOSER,
    look: { portrait: 'letter', ...LETTER_MAN, top: '#452b2b', bottom: '#38252a', accent: '#c67b46', build: 1.03 },
    // 꿀빛 오후: 짙은 호박색 업라이트와 채움빛
    mood: { key: '#ffcc78', keyI: 85, up: '#ff9030', fill: '#ffa850', fillI: 0.72, rim: '#ffb060', floor: '#6a3818', wall: '#7a4420' },
    tint: '#ffe0b8',
    exposure: 1.0,
    shots: ['hero', 'hero', 'profile', 'hero', 'hands', 'hero', 'lid', 'hero'],
    cutBars: 6,
    cover: { at: 111.3, p: [.86, 1.13, -.30], t: [-.04, 1.026, .236], fov: 47 },
    prop: 'letter',
    comic: {
      enabled: true, halftone: 0.34, ink: 0.69, rimColor: '#ffcc8a',
      shadowColor: '#512d42', inkColor: '#281927', motionFx: false,
    },
    direction: {
      cueMode: 'manual',
      cues: [
        { bar: 5, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 9, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 13, shot: 'hero', move: 'push', role: 'body' },
        { bar: 18, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 23, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 25, shot: 'lid', move: 'push', role: 'body' },
        { bar: 29, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 33, shot: 'lid', move: 'push', role: 'climax' },
        { bar: 35, shot: 'profile', move: 'pull', role: 'climax' },
        { bar: 39, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 41, shot: 'lid', move: 'push', role: 'body' },
        { bar: 45, shot: 'hero', move: 'pull', role: 'coda' },
      ],
      expression: { sway: 1.08, nod: 0.86, lean: 1.14, crescendoLean: 0.032, phraseBars: 4, restingFingers: 1, touch: 1 },
    },
  },
  'la-lampe': {
    sheet: 108,
    title: '창가의 등불',
    en: 'La lampe à la fenêtre',
    lang: 'fr',
    by: COMPOSER,
    look: { portrait: 'lamp', skin: '#f0caa8', lip: '#b0504a', hair: '#1e120c', hairStyle: 'bob', build: 1.02, top: '#126048', topKind: 'dress', accent: '#c9a050', shirt: '#c9a050', bottom: '#104636', skirt: true, shoe: '#120c0a' },
    // 밤의 등불: 남빛 방에 호박빛 등 하나(업라이트·채움빛·테두리빛이 푸르다)
    mood: { key: '#ffb466', keyI: 66, up: '#3a5ad0', fill: '#3a4ea0', fillI: 0.5, rim: '#6a8ae8', floor: '#3e2618', wall: '#2c2640' },
    tint: '#f0e4d8',
    exposure: 0.95,
    shots: ['hero', 'hero', 'hands', 'hero', 'lid', 'hero', 'profile', 'hero'],
    cutBars: 6,
    cover: { at: 109, p: [1.35, 1.07, .01], t: [-.07, 1.039, .20], fov: 44 },
    prop: 'lamp',
    comic: {
      enabled: true, halftone: 0.34, ink: 0.69, rimColor: '#ffca85',
      shadowColor: '#322142', inkColor: '#1c1529', motionFx: false,
    },
    direction: {
      cueMode: 'manual',
      cues: [
        { bar: 5, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 9, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 13, shot: 'hero', move: 'push', role: 'body' },
        { bar: 17, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 21, shot: 'lid', move: 'push', role: 'body' },
        { bar: 25, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 28, shot: 'hero', move: 'push', role: 'body' },
        { bar: 29, shot: 'profile', move: 'pull', role: 'climax' },
        { bar: 31, shot: 'hero', move: 'push', role: 'body' },
        { bar: 37, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 41, shot: 'profile', move: 'pull', role: 'body' },
        { bar: 45, shot: 'hero', move: 'pull', role: 'coda' },
      ],
      expression: { sway: 1.22, lean: 1.15, nod: 1.14, crescendoLean: 0.045, softHeadBow: 0.054, restingFingers: 1, touch: 1 },
    },
  },
  'evening-chorale': {
    sheet: 107,
    title: '저녁 종소리',
    en: 'Evening Chorale',
    by: COMPOSER,
    look: { ...SILVER_PIANIST, top: '#302339', bottom: '#281f31', accent: '#c99463' },
    // 저녁 노을: 보랏빛 벽, 산호빛 채움빛
    mood: { key: '#ffb08a', keyI: 76, up: '#a050e0', fill: '#ff8a70', fillI: 0.6, rim: '#d090ff', floor: '#5a2a30', wall: '#3e2650' },
    tint: '#ffd8c0',
    exposure: 1.0,
    shots: ['hero', 'hands', 'hero', 'profile'],
    cutBars: 4,
    cover: { at: 19.9, p: [1.22, .974, .084], t: [-.055, 1.032, .211], fov: 46 },
    prop: 'bells',
    comic: {
      enabled: true, halftone: 0.34, ink: 0.69, rimColor: '#ffd299',
      shadowColor: '#462642', inkColor: '#201627', motionFx: false,
    },
    direction: {
      cueMode: 'manual',
      cues: [
        { bar: 5, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 9, shot: 'profile', move: 'pull', role: 'climax' },
        { bar: 13, shot: 'hero', move: 'pull', role: 'coda' },
      ],
      expression: { sway: 0.76, breath: 1.26, phraseBars: 4, lean: 0.84, nod: 0.64, phraseLift: 0.038, restingFingers: 1, touch: 0.5 },
    },
  },
  // 악보(LilyPond)·MIDI로 받은 새 곡. 3/8 Andante dolce, 4마디 도입 뒤 8마디 프레이즈
  'slow-afternoon-waltz': {
    title: '느린 오후의 왈츠',
    en: 'Slow Afternoon Waltz',
    by: COMPOSER,
    look: { portrait: 'waltz', skin: '#f2cfb4', lip: '#b46058', hair: '#3a2418', hairStyle: 'short', build: 0.92, top: '#56708c', topKind: 'dress', accent: '#e8dcc4', shirt: '#e8dcc4', bottom: '#4e6680', skirt: true, shoe: '#1c1612' },
    // 맑은 오후: 하늘빛 업라이트와 채움빛, 푸른 잿빛 벽
    mood: { key: '#fff4e2', keyI: 80, up: '#9cc4ff', fill: '#c4dcf8', fillI: 0.9, rim: '#e0eeff', floor: '#7a4a2c', wall: '#4a5a70' },
    tint: '#fff0dc',
    exposure: 1.0,
    shots: ['hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero', 'hands', 'hero', 'profile'],
    cutBars: 8,
    cutFrom: 4,
    cover: { at: 28, p: [1.2, 4.5, 2.1], t: [-0.15, 0.4, -0.45], fov: 42 },
    prop: 'waltz',
    comic: {
      enabled: true, halftone: 0.41, ink: 0.68, rimColor: '#ffd897',
      shadowColor: '#403752', inkColor: '#241d34', motionFx: false,
    },
    direction: {
      cueMode: 'manual',
      cues: [
        // 왼손 반주로 시작해 4마디에 들어오는 오른손을 함께 담는다.
        { bar: 1, shot: 'hands', move: 'pull', role: 'intro', zoomTo: 1.26 },
        { bar: 5, shot: 'profile', move: 'pull', zoomFrom: .97, zoomTo: 1.16 },
        { bar: 13, shot: 'hands', move: 'drift', zoomTo: 1 },
        // 베이스가 내려가는 동안 창을 보여 주고 나비의 비행·착지는 한 악구로 둔다.
        { bar: 21, shot: 'hero', move: 'push' },
        { bar: 29, shot: 'profile', move: 'pull' },
        // 단조로 기우는 중간부. 낮은 시점에서 시작해 D♭m과 poco rit.의 숨을 왼쪽에서 받는다.
        { bar: 37, shot: 'low', move: 'pan' },
        { bar: 45, shot: 'profile', move: 'push', zoomFrom: 1.14, zoomTo: .96 },
        { bar: 49, shot: 'lid', move: 'push' },
        { bar: 53, shot: 'profile', move: 'pull' },
        // 주제 재현의 옥타브 저음과 66~69마디 겹음. C6를 누른 뒤에야 표정으로 자른다.
        { bar: 57, shot: 'hero', move: 'push' },
        { bar: 61, shot: 'hands', move: 'push', zoomFrom: 1.5, zoomTo: 1.3 },
        { bar: 65, shot: 'hands', move: 'push', role: 'climax', zoomFrom: 1.3, zoomTo: 1.04 },
        { bar: 69, shot: 'profile', move: 'pull', role: 'climax' },
        // 코다부터 감속까지 창과 연주자를 같은 축에 두고 물러난다.
        { bar: 73, shot: 'hero', move: 'pull', role: 'coda', zoomFrom: .77, zoomTo: .88, ease: 'smooth' },
        { bar: 81, shot: 'hero', move: 'pull', role: 'ritardando', zoomFrom: .88, zoomTo: 1.13, ease: 'smooth' },
      ],
      expression: { sway: 1.44, breath: 1.12, nod: 1.28, phraseLift: 0.036, headTilt: 1.42, restingFingers: 1, touch: 1 },
      // 건반을 내려다보는 구도에서 마루 아래 반사면의 중복 샘플링을 줄인다.
      atmosphere: { floorReflectionMSAA: false },
    },
  },
  // 악보(LilyPond PDF)·MIDI로 받은 새 곡. 3/4 Andante nostalgico, 4마디 도입 뒤 A·B·A'·B'·절정(41마디 f)·48마디 rit.·코다(49마디 Più lento/morendo, 52마디).
  // 가로등 호박빛 스포트라이트·푸른 황혼 채움빛·장밋빛 테두리광에 곡별 연출 대본(#144)과 뉴 유니버스풍 3D 코믹 표현(#147)을 적용한다
  'la-rue-des-souvenirs': {
    title: '기억의 거리',
    en: 'La rue des souvenirs',
    lang: 'fr',
    by: COMPOSER,
    look: {
      skin: '#e8c2a2',
      lip: '#a65a52',
      hair: '#3e251a',
      hairStyle: 'wavy',
      portrait: 0,
      build: 1.03,
      top: '#282236',
      topKind: 'tuxedo',
      accent: '#ffb468',
      shirt: '#f4eee6',
      bottom: '#201b2c',
      skirt: false,
      shoe: '#0d0b12',
    },
    mood: {
      key: '#ffd2a0',
      keyI: 80,
      up: '#e48a7a',
      fill: '#7a8ad0',
      fillI: 0.66,
      rim: '#f2aac4',
      floor: '#5a3022',
      wall: '#4c2c34',
    },
    tint: '#f6e0da',
    exposure: 0.96,
    shots: ['hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero', 'hands'],
    cutBars: 4,
    cutFrom: 4,
    cover: { at: 118, p: [1.65, 1.02, 0.95], t: [0.0, 0.98, 0.3], fov: 40 },
    prop: 'streetlamp',
    direction: {
      // 원 악보 단락([A] 5마디 · [B] 17마디 · [A'] 25마디 8va · [B'] 33마디 · 37마디 빌드업 · [Climax] 41마디 f · 45마디 여운 · 48마디 rit. · [Coda] 49마디 Più lento/morendo)만 덧쓴다
      cues: [
        { bar: 5, shot: 'low', move: 'pan', role: 'body' },
        { bar: 17, shot: 'hands', move: 'pan', role: 'body' },
        { bar: 25, shot: 'overhead', move: 'pan', role: 'body' },
        { bar: 33, shot: 'lid', move: 'push', role: 'body' },
        { bar: 37, shot: 'profile', move: 'push', role: 'body', zoomFrom: 1.04, zoomTo: 0.94, ease: 'smooth' },
        { bar: 41, shot: 'hands', move: 'push', role: 'climax', zoomFrom: 1.04, zoomTo: 0.9, fovDelta: -2, ease: 'smooth' },
        { bar: 43, shot: 'hero', move: 'pull', role: 'climax', zoomFrom: 0.94, zoomTo: 1.04 },
        { bar: 45, shot: 'profile', move: 'pull', role: 'climax', zoomFrom: 0.95, zoomTo: 1.08, ease: 'smooth' },
        { bar: 48, shot: 'hero', move: 'pull', role: 'ritardando', zoomFrom: 1.02, zoomTo: 1.14, ease: 'linear' },
        { bar: 49, shot: 'hero', move: 'pull', role: 'coda', zoomFrom: 1.14, zoomTo: 1.48, ease: 'out' },
      ],
      // 3/4 Andante nostalgico(pp 0.50 → f 1.14): 4마디 프레이즈 호흡·크레셴도 숙임·절정 몰입·코다 morendo 고개 숙임
      expression: {
        sway: 1.3,
        breath: 1.35,
        phraseBars: 4,
        lean: 1.6,
        crescendoLean: 0.038,
        phraseLift: 0.022,
        nod: 1.05,
        softHeadBow: 0.12,
        headTilt: 1.35,
        releaseScale: 1.4,
        restingFingers: 1, touch: 1,
      },
      // 가로등 호박빛과 푸른 황혼 골목 분위기(기존 안개·먼지·블룸·비네팅만 조정, 추가 렌더 패스 없음)
      atmosphere: {
        fog: { color: '#110b16', near: 7.5, far: 16.5 },
        dustOpacity: 0.5,
        bloom: 0.24,
        vignette: 0.56,
      },
    },
    // 3D 코믹 셀 셰이딩·벤데이 도트·역면 외곽선·장밋빛 황혼 테두리광 적용(#147)
    comic: {
      enabled: true,
      halftone: 0.76,
      ink: 0.84,
      rimColor: '#f4a4c4',
      shadowColor: '#231630',
      inkColor: '#120b1a',
      motionFx: true,
    },
  },
  // 악보(LilyPond)·MIDI로 받은 새 곡(AI 창작곡 017). 3/4 Andante, 4마디 도입 뒤 A·B·A'·코다(36마디), 끝 네 마디는 리타르단도.
  // 3D 코믹 시범 적용(#147): 하이탑 아프로·오픈칼라 정장 남성 연주자, 호박빛 주광·깊은 남보라 그림자 대비
  'after-the-rain-corridor': {
    title: '비가 그친 복도',
    en: 'The Corridor After the Rain',
    by: COMPOSER,
    look: {
      skin: '#c47a4c',
      lip: '#783c2a',
      hair: '#241d36',
      hairStyle: 'afro',
      portrait: 'corridor',
      build: 1.08,
      top: '#383452',
      topKind: 'tuxedo',
      accent: '#18e4ff',
      shirt: '#f2ece4',
      bottom: '#29263e',
      skirt: false,
      shoe: '#0e0c14',
    },
    mood: {
      key: '#ffb464',
      keyI: 82,
      up: '#36488a',
      fill: '#5668ac',
      fillI: 0.66,
      rim: '#ffa242',
      floor: '#5a3622',
      wall: '#20223c',
    },
    tint: '#ffe8d0',
    exposure: 0.96,
    shots: ['hero', 'profile', 'hero', 'hands', 'hero', 'lid', 'hands', 'hero'],
    cutBars: 4,
    cutFrom: 4,
    cover: { at: 54, p: [3.8, 1.45, 0.2], t: [0, 0.71, 0.15], fov: 34 },
    prop: 'puddles',
    direction: {
      // 자동 기본값(1마디 도입·25마디 크레셴도 절정·33마디 리타르단도)에
      // 곡의 단락(주제 A 물웅덩이·대비 B 부감·절정 여운·29마디 코다·33마디 감속 물러남)만 덧쓴다
      cues: [
        { bar: 9, shot: 'low', move: 'pan', role: 'body' },
        { bar: 13, shot: 'overhead', move: 'pan', role: 'body' },
        { bar: 27, shot: 'profile', move: 'pull', role: 'climax', zoomFrom: 0.96, zoomTo: 1.08, ease: 'smooth' },
        { bar: 29, shot: 'hero', move: 'pull', role: 'coda', zoomFrom: 1.02, zoomTo: 1.15, ease: 'linear' },
        { bar: 33, shot: 'hero', move: 'pull', role: 'ritardando', zoomFrom: 1.15, zoomTo: 1.48, ease: 'out' },
      ],
      // 여리고 서정적인 곡(p~ppp, 25~26마디만 mp): 4마디 프레이즈 호흡과 크레셴도 기울기, 여린 끝맺음 고개 숙임에 강도를 준다
      expression: {
        sway: 1.35,
        breath: 1.45,
        phraseBars: 4,
        lean: 2.2,
        crescendoLean: 0.045,
        phraseLift: 0.022,
        nod: 0.85,
        softHeadBow: 0.14,
        headTilt: 1.35,
        releaseScale: 1.4,
        restingFingers: 1, touch: 0.45,
      },
      // 깊은 남보라 밤 무대·따뜻한 호박빛 스포트라이트(기존 안개·먼지·블룸·비네팅만 조정, 추가 렌더 패스 없음)
      atmosphere: {
        fog: { color: '#0b0a18', near: 7.5, far: 16.5 },
        dustOpacity: 0.45,
        bloom: 0.22,
        vignette: 0.56,
      },
    },
    // 3D 코믹 셀 셰이딩·벤데이 도트·역면 외곽선·호박빛 테두리광 시범 적용(#147)
    comic: {
      enabled: true,
      halftone: 0.8,
      ink: 0.85,
      rimColor: '#ffaa4a',
      shadowColor: '#1b112c',
      inkColor: '#0c0812',
      motionFx: true,
    },
  },
  // 악보(LilyPond)·MIDI로 받은 새 곡(AI 창작곡, 악보 ID AI-20261219T074556Z-미배정-LY224, #187). 3/4 Allegretto cantabile ♩=108,
  // 도입(1~4) · A(5~20, 라단조) · B(21~36, 바장조) · A′(37~52) · C(53~68, 라장조, 63마디 D6) · A″(69~80) · 코다(81~88: ♩=100 → 92 → 84).
  // 빛은 접어 두었던 무도회장: 촛불빛 스포트라이트, 포도주빛 업라이트, 보랏빛 채움빛. 무대 위 샹들리에가 C단락에서만 환히 켜진다
  'valse-en-re-mineur': {
    title: '접어 둔 무도회',
    en: 'Valse en ré mineur',
    lang: 'fr',
    by: COMPOSER,
    look: {
      portrait: 'valse',
      skin: '#efc8ac',
      lip: '#9c3848',
      hair: '#1e1216',
      hairStyle: 'bun',
      build: 0.95,
      top: '#5c1626',
      topKind: 'dress',
      accent: '#d8b070',
      shirt: '#d8b070',
      bottom: '#4a121e',
      skirt: true,
      shoe: '#140c0e',
    },
    mood: {
      key: '#ffd8a0',
      keyI: 80,
      up: '#a83a4a',
      fill: '#6a5490',
      fillI: 0.6,
      rim: '#ffcf80',
      floor: '#4e2c1c',
      wall: '#3c1a24',
    },
    tint: '#f8e2d4',
    exposure: 0.96,
    shots: ['hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero', 'hands'],
    cutBars: 4,
    cutFrom: 4,
    cover: { at: 107.4, p: [1.85, 1.0, 0.95], t: [-0.55, 1.36, -0.18], fov: 47 },
    prop: 'ballroom',
    direction: {
      // 악보의 연습번호([A] 5 · [B] 21 · [A′] 37 · [C] 53 · [A″] 69 · Coda 81)와 4마디 악구를 따라 컷을 직접 짠다
      cueMode: 'manual',
      cues: [
        { bar: 1, shot: 'hero', move: 'push', role: 'intro' },
        { bar: 5, shot: 'profile', move: 'pull' },
        { bar: 9, shot: 'hands', move: 'pan' },
        { bar: 13, shot: 'hero', move: 'push' },
        { bar: 17, shot: 'lid', move: 'push' },
        // 바장조 B: 베이스가 F3→G2로 내려가는 동안 부감으로 보고, 초 여덟이 켜진 샹들리에를 낮은 자리에서 올려다본다
        { bar: 21, shot: 'overhead', move: 'pan' },
        { bar: 25, shot: 'low', move: 'pan' },
        { bar: 29, shot: 'profile', move: 'pull' },
        { bar: 33, shot: 'hero', move: 'push' },
        { bar: 37, shot: 'hands', move: 'pan' },
        { bar: 41, shot: 'profile', move: 'pull' },
        { bar: 45, shot: 'lid', move: 'push' },
        { bar: 49, shot: 'profile', move: 'push', role: 'climax', zoomFrom: 1.04, zoomTo: 0.94, ease: 'smooth' },
        // 라장조 C: 샹들리에의 초가 모두 켜지는 첫 박을 낮은 자리에서 받고, 63마디 D6에서 연주자가 고개를 든다
        { bar: 53, shot: 'low', move: 'pan' },
        { bar: 57, shot: 'hero', move: 'push' },
        { bar: 61, shot: 'hands', move: 'push', role: 'climax', zoomFrom: 1.2, zoomTo: 1.02 },
        { bar: 63, shot: 'profile', move: 'pull', role: 'climax', zoomFrom: 0.96, zoomTo: 1.08, ease: 'smooth' },
        { bar: 65, shot: 'hero', move: 'pull' },
        { bar: 69, shot: 'hands', move: 'pan' },
        { bar: 73, shot: 'profile', move: 'pull' },
        { bar: 77, shot: 'overhead', move: 'pan' },
        { bar: 81, shot: 'hero', move: 'pull', role: 'coda', zoomFrom: 1.0, zoomTo: 1.14, ease: 'linear' },
        { bar: 85, shot: 'hero', move: 'pull', role: 'ritardando', zoomFrom: 1.14, zoomTo: 1.46, ease: 'out' },
      ],
      // 3/4 왈츠(pp 0.50 → mf 0.99): 마디 첫 박의 고갯짓과 4마디 악구 숨, 코다 calando의 고개 숙임
      expression: {
        sway: 1.3,
        breath: 1.2,
        phraseBars: 4,
        lean: 1.3,
        crescendoLean: 0.035,
        phraseLift: 0.028,
        nod: 1.2,
        softHeadBow: 0.1,
        headTilt: 1.3,
        releaseScale: 1.3,
        restingFingers: 1, touch: 1,
      },
      // 촛불이 남은 어두운 무도회장(기존 안개·먼지·블룸·비네팅만 조정, 추가 렌더 패스 없음)
      atmosphere: {
        fog: { color: '#140a12', near: 7.5, far: 16.5 },
        dustOpacity: 0.5,
        bloom: 0.26,
        vignette: 0.58,
      },
    },
    comic: {
      enabled: true,
      halftone: 0.5,
      ink: 0.76,
      rimColor: '#ffc878',
      shadowColor: '#2c1226',
      inkColor: '#160a12',
      motionFx: false,
    },
  },
  'christmas-for-three': {
    title: '세 사람의 크리스마스',
    en: 'Three People at Christmas',
    by: '피아노 솔로',
    recording: { url: '/piano/christmas-for-three.mp3', leadIn: .35 },
    look: { ...SILVER_PIANIST, top: '#602734', bottom: '#251d28', accent: '#d9af69' },
    mood: {
      key: '#ffddb0', keyI: 82, up: '#b87854', fill: '#849ab3', fillI: .76,
      rim: '#ffd180', floor: '#563424', wall: '#203937',
    },
    tint: '#ffe8cd',
    exposure: 1,
    shots: ['hero', 'profile', 'hands', 'hero'],
    cutBars: 4,
    cover: { at: 139, p: [1.78, 1.13, .48], t: [-.22, 1.07, .31], fov: 45 },
    prop: 'christmas',
    direction: {
      cueMode: 'manual',
      // A와 A′는 같은 선율을 얼굴과 손으로, 테너가 들어오는 B는 건반 너머에서 받는다.
      cues: [
        { bar: 1, shot: 'hero', move: 'push', role: 'intro' },
        { bar: 5, shot: 'profile', move: 'pull' },
        { bar: 9, shot: 'hands', move: 'pan' },
        { bar: 13, shot: 'hero', move: 'drift' },
        { bar: 17, shot: 'profile', move: 'push' },
        { bar: 21, shot: 'overhead', move: 'pan' },
        { bar: 25, shot: 'hero', move: 'pull' },
        { bar: 29, shot: 'hands', move: 'pan' },
        { bar: 33, shot: 'profile', move: 'pull' },
        { bar: 37, shot: 'hero', move: 'push', role: 'climax' },
        { bar: 41, shot: 'hands', move: 'pan', role: 'climax' },
        { bar: 45, shot: 'profile', move: 'pull' },
        { bar: 49, shot: 'hero', move: 'pull', role: 'coda' },
        { bar: 53, shot: 'hands', move: 'hold', role: 'ritardando' },
        { bar: 55, shot: 'hero', move: 'push', role: 'coda' },
      ],
      expression: {
        seatedJazz: true, sway: 1.08, breath: 1.2, phraseBars: 4, lean: 1.08, phraseLift: .02,
        nod: .42, softHeadBow: .048, headTilt: 1.25, releaseScale: .8,
        restingFingers: 1, touch: 0.9,
      },
      atmosphere: { fog: { color: '#101e21', near: 7, far: 17 }, dustOpacity: .32, bloom: .26, vignette: .5 },
    },
    comic: {
      enabled: true, halftone: .32, ink: .65, rimColor: '#ffdc96',
      shadowColor: '#362335', inkColor: '#20151c', motionFx: false,
    },
  },
};
