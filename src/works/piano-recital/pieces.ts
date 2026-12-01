// 네 곡의 연출표: 화풍·무대·연주자·카메라 순서·제목 글꼴
import type { Look } from './pianist';
import type { StyleId } from './styles';
import { DUSK_PALETTE } from './sets';

export type ShotId = 'set' | 'wide' | 'profile' | 'hands' | 'lid' | 'face' | 'over' | 'side';

export interface Staging {
  sheet: number; // Clairkeys 악보 번호
  title: string;
  en: string;
  style: StyleId;
  set: 'salon' | 'loggia' | 'cozy' | 'rooftop';
  finish: 'black' | 'walnut';
  look: Look;
  /** 컷 순서(마디 묶음마다 하나씩, 되풀이) */
  shots: ShotId[];
  /** 몇 마디마다 컷 */
  cutBars: number;
  exposure: number;
  env: number;
  palette: string[];
  font: string;
}

export const STAGING: Record<string, Staging> = {
  'window-light': {
    sheet: 110,
    title: '창가에 접어 둔 햇살',
    en: 'Window Light',
    style: 'impressionist',
    set: 'salon',
    finish: 'black',
    look: {
      skin: '#f2d4c0',
      lip: '#c86a66',
      hair: '#9a5228',
      hairStyle: 'bun',
      top: '#f6f1e6',
      topKind: 'dress',
      accent: '#5a82c0',
      shirt: '#ffffff',
      bottom: '#f1ebdf',
      skirt: true,
      shoe: '#5a3a2a',
    },
    shots: ['set', 'wide', 'hands', 'profile', 'over', 'lid', 'hands', 'face', 'wide', 'over', 'profile', 'hands'],
    cutBars: 3,
    exposure: 0.72,
    env: 0.4,
    palette: [],
    font: "'Cormorant Garamond', 'Gowun Batang', serif",
  },
  'sunlight-in-the-fold': {
    sheet: 109,
    title: '볕이 접힌 편지',
    en: 'Sunlight in the Fold',
    style: 'renaissance',
    set: 'loggia',
    finish: 'walnut',
    look: {
      skin: '#e6c2a0',
      lip: '#a8605a',
      hair: '#4a2e1c',
      hairStyle: 'long-cap',
      top: '#4a1820',
      topKind: 'doublet',
      accent: '#c9a050',
      shirt: '#efe4cc',
      bottom: '#24160f',
      skirt: false,
      shoe: '#1a1210',
      cap: '#141012',
    },
    shots: ['set', 'wide', 'profile', 'face', 'wide', 'hands', 'lid', 'profile', 'set', 'face', 'over', 'wide'],
    cutBars: 4,
    exposure: 1.0,
    env: 0.12,
    palette: [],
    font: "'Cormorant Garamond', 'Gowun Batang', serif",
  },
  'la-lampe': {
    sheet: 108,
    title: '창가의 등불',
    en: 'La lampe à la fenêtre',
    style: 'clay',
    set: 'cozy',
    finish: 'black',
    look: {
      skin: '#f0c6a4',
      lip: '#c0584e',
      hair: '#2a1810',
      hairStyle: 'bob',
      top: '#c9a23a',
      topKind: 'sweater',
      accent: '#6a3a1e',
      shirt: '#f4ecdc',
      bottom: '#6a2e26',
      skirt: true,
      shoe: '#2a1a12',
      clay: true,
    },
    shots: ['set', 'wide', 'hands', 'over', 'profile', 'face', 'lid', 'hands', 'wide', 'profile', 'over', 'face'],
    cutBars: 3,
    exposure: 1.1,
    env: 0.3,
    palette: [],
    font: "'Gowun Dodum', sans-serif",
  },
  'evening-chorale': {
    sheet: 107,
    title: '저녁 종소리',
    en: 'Evening Chorale',
    style: 'arcade',
    set: 'rooftop',
    finish: 'black',
    look: {
      skin: '#f0c8a0',
      lip: '#b85a50',
      hair: '#c8c4c0',
      hairStyle: 'short',
      top: '#141018',
      topKind: 'tailcoat',
      accent: '#141018',
      shirt: '#f6f0e6',
      bottom: '#141018',
      skirt: false,
      shoe: '#0d0b10',
    },
    shots: ['side', 'set', 'hands', 'side', 'profile', 'side'],
    cutBars: 2,
    exposure: 1.0,
    env: 0.0,
    palette: DUSK_PALETTE,
    font: "'VT323', monospace",
  },
};
