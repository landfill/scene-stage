// 곡마다의 연출표: 같은 로우폴리 공연장, 곡마다 빛의 색과 연주자가 다르다.
import type { Look } from './pianist';
import type { Mood } from './sets';
import { eveningChoraleFingering } from './data/evening-chorale-fingering';

export type ShotId = 'hero' | 'hands' | 'profile' | 'lid';

export interface Staging {
  /** Clairkeys 악보 번호(Clairkeys에 올리지 않고 악보 파일로 받은 곡은 없다) */
  sheet?: number;
  fingering?: number[][][];
  title: string;
  en: string;
  /** en 제목의 언어(기본 영어) */
  lang?: string;
  /** 제목 카드의 작곡 표기 */
  by: string;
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
}

const CLAIRKEYS = 'Codex & ByoungKwangKim';
const TUX = { top: '#0c0c10', topKind: 'tuxedo', accent: '#0c0c0e', shirt: '#f3efe8', bottom: '#0c0c10', skirt: false, shoe: '#0b0b0d' } as const;
/** 볕이 접힌 편지의 피아니스트: 물결 진 짙은 갈색 머리에 턱시도를 입은 남자(기억의 거리도 같은 사람이 친다) */
const LETTER_MAN: Look = { skin: '#e8c2a2', lip: '#a65a52', hair: '#3a2418', hairStyle: 'wavy', ...TUX };

export const STAGING: Record<string, Staging> = {
  'window-light': {
    sheet: 110,
    title: '창가에 접어 둔 햇살',
    en: 'Window Light',
    by: CLAIRKEYS,
    look: { skin: '#efcdb4', lip: '#b8605a', hair: '#7a3e1e', hairStyle: 'bun', top: '#e9dcc0', topKind: 'dress', accent: '#b08a46', shirt: '#d8b26a', bottom: '#e6d8ba', skirt: true, shoe: '#2a1e18' },
    mood: { key: '#ffe2b0', keyI: 85, up: '#ffb060', fill: '#ffcf9a', fillI: 0.7, rim: '#ffc890', floor: '#7a4024', wall: '#6a3a20' },
    tint: '#ffe8c8',
    exposure: 1.0,
    shots: ['hero', 'hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero'],
    cutBars: 6,
  },
  'sunlight-in-the-fold': {
    sheet: 109,
    title: '볕이 접힌 편지',
    en: 'Sunlight in the Fold',
    by: CLAIRKEYS,
    look: LETTER_MAN,
    mood: { key: '#ffd49c', keyI: 85, up: '#ff9a48', fill: '#ffb070', fillI: 0.6, rim: '#ffb070', floor: '#5a2c16', wall: '#6a3a1e' },
    tint: '#ffe0b8',
    exposure: 1.0,
    shots: ['hero', 'hero', 'profile', 'hero', 'hands', 'hero', 'lid', 'hero'],
    cutBars: 6,
  },
  'la-lampe': {
    sheet: 108,
    title: '창가의 등불',
    en: 'La lampe à la fenêtre',
    lang: 'fr',
    by: CLAIRKEYS,
    look: { skin: '#f0caa8', lip: '#b0504a', hair: '#1e120c', hairStyle: 'bob', top: '#1e3a2e', topKind: 'dress', accent: '#c9a050', shirt: '#c9a050', bottom: '#1c3428', skirt: true, shoe: '#120c0a' },
    mood: { key: '#ffd09a', keyI: 70, up: '#ff8a40', fill: '#6a7ab8', fillI: 0.55, rim: '#8aa0e0', floor: '#5e301a', wall: '#4e2a18' },
    tint: '#f0e4d8',
    exposure: 0.95,
    shots: ['hero', 'hero', 'hands', 'hero', 'lid', 'hero', 'profile', 'hero'],
    cutBars: 6,
  },
  'evening-chorale': {
    sheet: 107,
    fingering: eveningChoraleFingering,
    title: '저녁 종소리',
    en: 'Evening Chorale',
    by: CLAIRKEYS,
    look: { skin: '#eac4a0', lip: '#a85a50', hair: '#b8b2ac', hairStyle: 'wavy', ...TUX },
    mood: { key: '#ffc08a', keyI: 78, up: '#ff7a48', fill: '#a070c0', fillI: 0.55, rim: '#c890ff', floor: '#6a341c', wall: '#56301c' },
    tint: '#ffd8c0',
    exposure: 1.0,
    shots: ['hero', 'hands', 'hero', 'profile'],
    cutBars: 4,
  },
  // 악보(LilyPond)·MIDI로 받은 새 곡. 3/8 Andante dolce, 4마디 도입 뒤 8마디 프레이즈
  'slow-afternoon-waltz': {
    title: '느린 오후의 왈츠',
    en: 'Slow Afternoon Waltz',
    by: 'ByoungKwangKim',
    look: { skin: '#f2cfb4', lip: '#b46058', hair: '#3a2418', hairStyle: 'short', top: '#56708c', topKind: 'dress', accent: '#e8dcc4', shirt: '#e8dcc4', bottom: '#4e6680', skirt: true, shoe: '#1c1612' },
    mood: { key: '#ffe6bc', keyI: 82, up: '#ffbc74', fill: '#b4cbe8', fillI: 0.62, rim: '#ffe2b4', floor: '#7a4426', wall: '#6a3c22' },
    tint: '#fff0dc',
    exposure: 1.0,
    shots: ['hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero', 'hands', 'hero', 'profile'],
    cutBars: 8,
    cutFrom: 4,
  },
  // 악보(LilyPond PDF)·MIDI로 받은 새 곡. 3/4 Andante nostalgico, 4마디 도입 뒤 A·B·A'·B'·절정·코다(52마디).
  // 볕이 접힌 편지의 피아니스트가 다시 앉는다. 빛은 골목의 저녁: 가로등 호박빛 스포트라이트에 푸른 황혼의 채움빛, 장밋빛 테두리
  'la-rue-des-souvenirs': {
    title: '기억의 거리',
    en: 'La rue des souvenirs',
    lang: 'fr',
    by: 'ByoungKwangKim',
    look: LETTER_MAN,
    mood: { key: '#ffd8ae', keyI: 80, up: '#f2887a', fill: '#8094d4', fillI: 0.72, rim: '#f2aac4', floor: '#5a3022', wall: '#4a2a2e' },
    tint: '#f6e0da',
    exposure: 0.98,
    shots: ['hero', 'hands', 'hero', 'profile', 'hero', 'lid', 'hero', 'hands'],
    cutBars: 4,
    cutFrom: 4,
  },
};
