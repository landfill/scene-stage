import { BAR } from './score';

// 컷 편집표. 단위: 마디(bar). 한 마디 ≈ 3.64초
export interface Seg { a: number; b: number; kind: 'stage' | 'pixel'; id: string }
const B = (bars: number) => bars * BAR;
const raw: [number, number, 'stage' | 'pixel', string][] = [
  [0, 2, 'stage', 'openWide'],
  [2, 4, 'stage', 'micLow'],
  [4, 6, 'stage', 'faceSide'],
  [6, 8.5, 'stage', 'frontMed'],
  [8.5, 10.5, 'stage', 'audiencePOV'],
  [10.5, 12, 'stage', 'handMic'],
  [12, 14, 'stage', 'craneDown'],
  [14, 16, 'stage', 'frontClose'],
  [16, 18, 'stage', 'sideOrbit'],
  [18, 20, 'stage', 'audienceWide'],
  [20, 22, 'stage', 'overShoulder'],
  [22, 24, 'stage', 'lowHero'],
  [24, 29, 'pixel', 'meadow'],
  [29, 31.5, 'stage', 'frontClose2'],
  [31.5, 33.5, 'stage', 'sideOrbit'],
  [33.5, 36, 'stage', 'audiencePOV2'],
  [36, 40, 'pixel', 'piano'],
  [40, 43, 'pixel', 'city'],
  [43, 45.5, 'stage', 'lowHero2'],
  [45.5, 48, 'stage', 'sideOrbit2'],
  [48, 52, 'pixel', 'sea'],
  [52, 54.5, 'stage', 'craneDown'],
  [54.5, 57, 'stage', 'frontClose'],
  [57, 59.5, 'stage', 'sideOrbit'],
  [59.5, 62, 'stage', 'audienceWide'],
  [62, 64.5, 'stage', 'craneUp'],
  [64.5, 67, 'stage', 'audiencePOV2'],
  [67, 69.5, 'stage', 'closeUp'],
  [69.5, 72, 'stage', 'wideBack'],
  [72, 74.5, 'pixel', 'lanterns'],
  [74.5, 80, 'stage', 'finalSpot'],
];
export const SEGS: Seg[] = raw.map(([a, b, kind, id]) => ({ a: B(a), b: B(b), kind, id }));

export function segIndexAt(t: number): number {
  for (let i = 0; i < SEGS.length; i++) if (t < SEGS[i].b) return i;
  return SEGS.length - 1;
}

// ─── 카메라 샷 ───────────────────────────────────────
type V3 = [number, number, number];
export interface Shot {
  p0: V3; p1: V3; l0: V3; l1: V3; f0: number; f1: number;
  orbit?: { a0: number; a1: number; r0: number; r1: number; y0: number; y1: number; ly: number };
  shake: number;
}
const S = (p0: V3, p1: V3, l0: V3, l1: V3, f0: number, f1 = f0, shake = 0.004): Shot => ({ p0, p1, l0, l1, f0, f1, shake });
const O = (a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, ly: number, f: number): Shot => ({
  p0: [0, 0, 0], p1: [0, 0, 0], l0: [0, ly, 0], l1: [0, ly, 0], f0: f, f1: f, shake: 0.003,
  orbit: { a0: (a0 * Math.PI) / 180, a1: (a1 * Math.PI) / 180, r0, r1, y0, y1, ly },
});

export const SHOTS: Record<string, Shot> = {
  // 카메라는 객석 사람들(머리 높이 최대 ~2.4m)보다 높은 곳에 둔다 — 낮으면 검은 블록이 화면을 가린다
  openWide: S([0, 3.0, 15], [0, 2.8, 12], [0, 2.2, 0], [0, 1.7, 0], 36, 34),
  micLow: S([-0.7, 0.45, 4.6], [0.15, 0.7, 3.1], [0, 1.3, 0], [0, 1.5, 0], 34, 30),
  faceSide: S([2.3, 1.62, 1.7], [1.95, 1.56, 1.15], [0, 1.52, 0.1], [0, 1.52, 0.15], 28, 23),
  frontMed: S([0.5, 1.5, 6.8], [0, 1.4, 4.6], [0, 1.2, 0], [0, 1.25, 0], 32, 30),
  audiencePOV: S([-1.6, 2.1, 9.6], [-0.6, 2.0, 8.7], [0, 1.4, 0], [0, 1.45, 0], 38, 34, 0.008),
  handMic: S([-1.25, 1.5, 1.7], [-0.95, 1.5, 1.35], [-0.2, 1.45, 0.35], [-0.15, 1.5, 0.3], 26, 20),
  overShoulder: S([0.7, 1.62, -2.1], [1.0, 1.66, -1.3], [-0.4, 1.5, 10], [-0.3, 1.5, 10], 42, 38),
  lowHero: S([0.55, 0.22, 3.3], [-0.3, 0.38, 2.6], [0, 1.9, 0], [0, 1.85, 0], 42, 38),
  craneDown: S([2.6, 6.5, 7.2], [0.6, 1.7, 3.5], [0, 1.0, 0], [0, 1.5, 0], 42, 30),
  frontClose: S([0, 1.55, 2.9], [0, 1.55, 1.75], [0, 1.5, 0], [0, 1.52, 0], 26, 22),
  sideOrbit: O(55, 105, 3.4, 2.7, 1.4, 1.55, 1.4, 30),
  audienceWide: S([4.5, 3.4, 10.2], [-2.2, 3.4, 11.4], [0, 1.4, 1], [0, 1.4, 1], 46, 44),
  sideOrbit2: O(-60, -115, 4.2, 3.2, 1.25, 1.5, 1.5, 32),
  frontClose2: S([0, 1.45, 3.5], [0.1, 1.6, 1.45], [0, 1.55, 0], [0, 1.58, 0], 28, 22),
  lowHero2: S([-0.9, 0.3, 3.8], [0.9, 0.55, 3.0], [0, 1.9, 0], [0, 1.9, 0], 44, 40),
  craneUp: S([0.3, 1.2, 3.7], [2.2, 7.6, 8.2], [0, 1.5, 0], [0, 3.2, 0], 34, 44),
  audiencePOV2: S([1.3, 2.0, 9.6], [0.3, 2.15, 8.6], [0, 1.85, 0], [0, 1.85, 0], 36, 32, 0.008),
  closeUp: S([0.45, 1.6, 2.1], [0.2, 1.58, 1.6], [0, 1.56, 0], [0, 1.57, 0], 22, 18),
  wideBack: S([0, 1.45, -3.6], [0, 2.5, -6.2], [0, 1.7, 8], [0, 1.9, 8], 52, 50),
  finalSpot: S([0, 3.0, 10.2], [0, 4.2, 18], [0, 1.4, 0], [0, 1.5, 0], 34, 28, 0.002),
};

// ─── 캡션 ───────────────────────────────────────────
// 원곡 가사를 그대로 옮기지 않고, 곡의 분위기에 맞춘 짧은 자작 문구 + 제목만 사용했다.
// 라이선스가 있는 가사를 직접 넣고 싶다면 src/lyrics.ts 를 수정하면 된다.
export type CapStyle = 'title' | 'low' | 'left' | 'hero' | 'words' | 'giant' | 'small';
export interface Cap { a: number; b: number; ko?: string; en?: string; style: CapStyle }
