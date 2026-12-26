// 곡별 연출 대본: 곡 데이터(마디 시각·셈여림·쐐기·템포 변화)에서 기본 대본을 만들고,
// 곡마다 지정한 소수의 마디 큐·연주자 표현 강도·무대 분위기 조정을 덧붙여
// 곡을 열 때 한 번 큐 표를 컴파일해 둔다. 재생 중에는 곡 시각(m)으로 O(log N) 조회만 한다.
import * as THREE from 'three';
import { keyX } from './piano';
import type { Note, Piece } from './piece';

export type ShotId = 'hero' | 'hands' | 'profile' | 'lid' | 'overhead' | 'low';
export type CameraMove = 'drift' | 'push' | 'pull' | 'pan' | 'hold';
export type CueRole = 'intro' | 'body' | 'climax' | 'coda' | 'ritardando' | 'ending';
export type CueEase = 'linear' | 'smooth' | 'out' | 'in';

export interface CameraCueOverride {
  /** 악보 마디 번호(1부터) */
  bar: number;
  shot: ShotId;
  move?: CameraMove;
  role?: CueRole;
  /** 시작·끝 구도 거리 배율(기본 1; >1이면 멀리 물러남, <1이면 가까이 다가감) */
  zoomFrom?: number;
  zoomTo?: number;
  /** 화각 보정(도, 기본 0) */
  fovDelta?: number;
  /** 진행 곡선(기본 'smooth') */
  ease?: CueEase;
}

export interface ExpressionProfile {
  /** 무대에 앉은 채 시작하고 악구에 체중을 실은 뒤 손인사를 건넨다. */
  seatedJazz?: boolean;
  /** 몸 좌우 흔들림(기울임·돌림) 강도 배율(기본 1) */
  sway: number;
  /** 프레이즈 숨(앞뒤 호흡) 진폭 배율(기본 1) */
  breath: number;
  /** 프레이즈 호흡 주기(마디 수, 기본 2) */
  phraseBars: number;
  /** 셈여림에 맞춰 상체를 앞으로 기울이는 강도 배율(기본 1) */
  lean: number;
  /** 크레셴도에서 상체를 추가로 앞으로 기울이는 크기(rad, 기본 0) */
  crescendoLean: number;
  /** 프레이즈 끝에서 숨을 고르며 상체를 살짝 세우는 크기(rad, 기본 0) */
  phraseLift: number;
  /** 마디 첫 박 고갯짓 강도 배율(기본 1) */
  nod: number;
  /** 여린 대목(pp·ppp)에서 고개를 더 숙이는 크기(rad, 기본 0) */
  softHeadBow: number;
  /** 고개 좌우 기울임 강도 배율(기본 1) */
  headTilt: number;
  /** 끝맺음에서 손을 무릎으로 거두는 시간 배율(기본 1; 클수록 천천히 거둔다) */
  releaseScale: number;
  /** 치지 않는 손가락이 옆 손가락과 다음 음에 반응하는 크기 배율(기본 0: 정해진 자세로 고정) */
  restingFingers?: number;
  /** 셈여림을 치기 전에 손을 드는 높이와 내려오는 빠르기로 드러내는 크기 배율(기본 0: 세기와 무관) */
  touch?: number;
}

export interface StageAtmosphere {
  /** 고품질 마루 반사의 멀티샘플링(기본 켬). 본 화면과 그림자에는 영향이 없다. */
  floorReflectionMSAA?: boolean;
  /** 기존 scene.fog의 색·거리만 조정(추가 렌더 패스 없음) */
  fog?: { color?: string; near?: number; far?: number };
  /** 먼지 밝기(기본 0.55) */
  dustOpacity?: number;
  /** 비네팅 강도(기본 0.62, 따라 치기에서는 무시) */
  vignette?: number;
  /** 블룸 강도(기본 0.3, 따라 치기에서는 무시) */
  bloom?: number;
}

export interface DirectionScript {
  /** 자동 기본 대본 위에 덧쓸 마디별 카메라 큐(곡마다 중요한 몇 마디만 지정) */
  cues?: CameraCueOverride[];
  /** 곡 전체를 직접 연출하면 악구 사이에 자동 컷을 끼우지 않는다. */
  cueMode?: 'overlay' | 'manual';
  /** 곡별 연주자 표현 강도(생략 항목은 기본값) */
  expression?: Partial<ExpressionProfile>;
  /** 무대·후처리 기존 효과 미세 조정 */
  atmosphere?: StageAtmosphere;
}

export interface CompiledCue {
  /** 시작 마디(1부터) */
  bar: number;
  /** 끝 마디(포함, 1부터) */
  endBar: number;
  /** 큐 시작 곡 시각(초) */
  start: number;
  /** 큐 끝 곡 시각(초) */
  end: number;
  shot: ShotId;
  move: CameraMove;
  role: CueRole;
  zoomFrom: number;
  zoomTo: number;
  fovDelta: number;
  ease: CueEase;
  /** 동작 줄이기(reducedMotion)용 고정 줌·화각(이어지는 같은 시점 큐가 같은 구도를 공유한다) */
  staticZoom?: number;
  staticFovDelta?: number;
  /** direction을 쓰지 않는 곡의 기존 고정 컷 호환 */
  legacy?: boolean;
}

export interface ScoreAnalysis {
  barCount: number;
  medianBar: number;
  introEndBar: number;
  /** 자동 판별한 절정 시작 마디(1부터, 판별 불가 시 null) */
  climaxBar: number | null;
  /** 절정 최고 셈여림 마디(1부터, 판별 불가 시 null) */
  peakBar: number | null;
  /** 자동 판별한 리타르단도 시작 마디(1부터, 없으면 null) */
  ritardandoBar: number | null;
  /** 곡 안의 셈여림 폭(max - min) */
  dynamicRange: number;
}

export interface CompiledDirection {
  /** 시각순 큐 표 */
  cues: CompiledCue[];
  /** 연주자 표현 프로필 */
  expression: ExpressionProfile;
  /** 무대·후처리 조정 */
  atmosphere?: StageAtmosphere;
  /** 악보 자동 분석 결과 */
  analysis: ScoreAnalysis;
  /** 곡별 연출 대본이 활성화됐는지(false면 기존 고정 컷 호환) */
  scripted: boolean;
}

export interface CameraPose {
  p: THREE.Vector3;
  t: THREE.Vector3;
  fov: number;
}

export interface DirectionStagingInput {
  shots: ShotId[];
  cutBars: number;
  cutFrom?: number;
  expression?: Partial<ExpressionProfile>;
  direction?: DirectionScript;
}

export const DEFAULT_EXPRESSION: ExpressionProfile = {
  sway: 1,
  breath: 1,
  phraseBars: 2,
  lean: 1,
  crescendoLean: 0,
  phraseLift: 0,
  nod: 1,
  softHeadBow: 0,
  headTilt: 1,
  releaseScale: 1,
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const ss = THREE.MathUtils.smoothstep;

/** 표현 프로필의 누락 항목을 기본값으로 채운다 */
export function resolveExpression(override?: Partial<ExpressionProfile>): ExpressionProfile {
  return override ? { ...DEFAULT_EXPRESSION, ...override } : { ...DEFAULT_EXPRESSION };
}

/** 시작 전·끝난 뒤 손을 무릎으로 내리는 곡선(0 연주 … 1 무릎) */
export function restAt(m: number, lastNote: number, expression: ExpressionProfile = DEFAULT_EXPRESSION): number {
  const scale = clamp(expression.releaseScale, 0.5, 2.2);
  const start = lastNote + 1.0 + (scale - 1) * 0.35;
  const end = start + 1.8 * scale;
  return Math.max(1 - ss(m, -1.6, -0.25), ss(m, start, end));
}

/** 악보의 마디 길이·셈여림·쐐기에서 도입·절정·리타르단도를 뽑는다 */
export function analyzeScore(
  piece: Pick<Piece, 'bars' | 'length' | 'dyn' | 'wedges' | 'level' | 'barAt'>,
  staging: Pick<DirectionStagingInput, 'cutBars' | 'cutFrom'>,
): ScoreAnalysis {
  const barCount = Math.max(1, piece.bars.length);
  const barDurs = Array.from({ length: barCount }, (_, i) => {
    const a = piece.bars[i];
    const b = i + 1 < barCount ? piece.bars[i + 1] : piece.length;
    return Math.max(0.2, b - a);
  });
  const sortedDurs = [...barDurs].sort((a, b) => a - b);
  const medianBar = sortedDurs[Math.floor(sortedDurs.length / 2)];
  const introEndBar =
    staging.cutFrom && staging.cutFrom > 0
      ? Math.min(staging.cutFrom, barCount)
      : barCount >= 16
        ? Math.min(4, Math.max(2, staging.cutBars))
        : Math.min(2, barCount);

  // 끝마디부터 거슬러 올라가며 마디 길이가 기준보다 4% 이상 길어지는 연속 감속 구간(2마디 이상)을 리타르단도로 본다
  let ritIdx = barCount;
  for (let i = barCount - 1; i >= 1; i--) {
    const slower = barDurs[i] > medianBar * 1.04;
    const monotonic = i === barCount - 1 || barDurs[i] <= barDurs[i + 1] + 0.05;
    if (slower && monotonic) ritIdx = i;
    else break;
  }
  const ritardandoBar = barCount - ritIdx >= 2 ? ritIdx + 1 : null;

  // 마디별 최고 셈여림과 전체 동적 폭
  let minLvl = Infinity,
    maxLvl = -Infinity;
  const barMax = new Array<number>(barCount);
  for (let i = 0; i < barCount; i++) {
    const a = piece.bars[i];
    const d = barDurs[i];
    let hi = -Infinity;
    for (const frac of [0.05, 0.45, 0.85]) {
      const v = piece.level(Math.min(piece.length, a + d * frac));
      if (v > hi) hi = v;
      if (v < minLvl) minLvl = v;
      if (v > maxLvl) maxLvl = v;
    }
    barMax[i] = hi;
  }
  const dynamicRange = Number.isFinite(maxLvl - minLvl) ? maxLvl - minLvl : 0;

  let peakBar: number | null = null;
  let climaxBar: number | null = null;
  if (dynamicRange >= 0.1) {
    const searchStart = Math.min(introEndBar, barCount - 1);
    const searchEnd = ritardandoBar ? Math.max(searchStart, ritardandoBar - 2) : barCount - 1;
    let bestVal = -Infinity;
    let bestIdx = -1;
    for (let i = searchStart; i <= searchEnd; i++) {
      if (barMax[i] > bestVal + 1e-4) {
        bestVal = barMax[i];
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestVal >= minLvl + 0.1) {
      peakBar = bestIdx + 1;
      climaxBar = peakBar;
      // 최고점 바로 앞(2마디 이내)에 크레셴도가 시작하면 거기서부터 절정으로 들어간다
      for (const [wt, kind] of piece.wedges ?? []) {
        if (kind !== 'crescendo') continue;
        const wb = piece.barAt(wt) + 1;
        if (wb <= peakBar && peakBar - wb <= 2 && wb > introEndBar) {
          climaxBar = Math.min(climaxBar, wb);
        }
      }
    }
  }

  return { barCount, medianBar, introEndBar, climaxBar, peakBar, ritardandoBar, dynamicRange };
}

function defaultMoveFor(shot: ShotId): CameraMove {
  switch (shot) {
    case 'hands':
    case 'overhead':
    case 'low':
      return 'pan';
    case 'lid':
      return 'push';
    case 'hero':
    case 'profile':
      return 'drift';
  }
}

function defaultZoomFor(move: CameraMove): [number, number] {
  switch (move) {
    case 'push':
      return [1.06, 0.94];
    case 'pull':
      return [1.0, 1.24];
    case 'pan':
      return [1.02, 0.99];
    case 'drift':
      return [1.0, 0.98];
    case 'hold':
      return [1.0, 1.0];
  }
}

function finalizeCues(
  rawCues: CameraCueOverride[],
  piece: Pick<Piece, 'bars' | 'length'>,
  legacy = false,
): CompiledCue[] {
  const barCount = Math.max(1, piece.bars.length);
  const byBar = new Map<number, CameraCueOverride>();
  for (const c of rawCues) {
    const bar = clamp(Math.round(c.bar), 1, barCount);
    byBar.set(bar, { ...c, bar });
  }
  if (!byBar.has(1)) {
    byBar.set(1, { bar: 1, shot: 'hero', move: 'drift', role: 'intro' });
  }
  const sorted = [...byBar.values()].sort((a, b) => a.bar - b.bar);
  const compiled: CompiledCue[] = sorted.map((c, i) => {
    const nextBar = i + 1 < sorted.length ? sorted[i + 1].bar : barCount + 1;
    const move = c.move ?? defaultMoveFor(c.shot);
    const [dzFrom, dzTo] = defaultZoomFor(move);
    const start = i === 0 && c.bar === 1 ? 0 : (piece.bars[c.bar - 1] ?? 0);
    const end = i + 1 < sorted.length ? (piece.bars[nextBar - 1] ?? piece.length) : piece.length;
    const zoomFrom = c.zoomFrom ?? dzFrom;
    const zoomTo = c.zoomTo ?? dzTo;
    const fovDelta = c.fovDelta ?? 0;
    return {
      bar: c.bar,
      endBar: Math.max(c.bar, nextBar - 1),
      start,
      end: Math.max(start + 0.1, end),
      shot: c.shot,
      move,
      role: c.role ?? 'body',
      zoomFrom,
      zoomTo,
      fovDelta,
      ease: c.ease ?? (move === 'pull' ? 'out' : 'smooth'),
      staticZoom: (zoomFrom + zoomTo) / 2,
      staticFovDelta: fovDelta,
      ...(legacy ? { legacy: true } : {}),
    };
  });
  // 동작 줄이기에서는 이어지는 같은 시점 큐(예: 29마디 코다→33마디 감속 hero)가 한 번에 튀지 않도록 같은 고정 구도를 공유한다
  for (let i = 0; i < compiled.length; ) {
    let j = i + 1;
    while (j < compiled.length && !compiled[j].legacy && !compiled[i].legacy && compiled[j].shot === compiled[i].shot) {
      j++;
    }
    if (j - i > 1) {
      const sharedZoom = (compiled[i].zoomFrom + compiled[j - 1].zoomTo) / 2;
      const sharedFovDelta = (compiled[i].fovDelta + compiled[j - 1].fovDelta) / 2;
      for (let k = i; k < j; k++) {
        compiled[k].staticZoom = sharedZoom;
        compiled[k].staticFovDelta = sharedFovDelta;
      }
    }
    i = j;
  }
  return compiled;
}

/** 곡 데이터에서 자동 기본 연출 대본을 만든다(셈여림·쐐기가 없는 곡도 무리 없이 프레이즈 단위로 구성) */
export function defaultDirection(
  piece: Pick<Piece, 'bars' | 'length' | 'dyn' | 'wedges' | 'level' | 'barAt'>,
  staging: Pick<DirectionStagingInput, 'shots' | 'cutBars' | 'cutFrom'>,
): CompiledDirection {
  const analysis = analyzeScore(piece, staging);
  const step = Math.max(2, staging.cutBars || 4);
  const raw: CameraCueOverride[] = [
    { bar: 1, shot: 'hero', move: 'push', role: 'intro', zoomFrom: 1.06, zoomTo: 0.98, ease: 'smooth' },
  ];

  // 본문 프레이즈 컷: 도입 다음 마디부터 cutBars 간격으로 배치
  const palette: ShotId[] = staging.shots.length ? staging.shots : ['profile', 'hero', 'hands', 'lid'];
  let prevShot: ShotId = 'hero';
  let k = 0;
  const bodyLimit = analysis.ritardandoBar ? analysis.ritardandoBar - 1 : analysis.barCount;
  for (let bar = analysis.introEndBar + 1; bar <= bodyLimit; bar += step, k++) {
    // 자동 절정이나 리타르단도와 1마디 차이면 짧은 조각 컷을 만들지 않는다
    if (analysis.climaxBar && Math.abs(bar - analysis.climaxBar) <= 1) continue;
    if (analysis.ritardandoBar && bar >= analysis.ritardandoBar - 1) continue;
    let shot = palette[k % palette.length];
    if (shot === prevShot && palette.length > 1) {
      shot = palette[(k + 1) % palette.length];
    }
    raw.push({ bar, shot, move: defaultMoveFor(shot), role: 'body' });
    prevShot = shot;
  }

  // 절정 자동 배치(뚜렷한 셈여림 대비가 있는 곡에서만)
  if (analysis.climaxBar) {
    raw.push({
      bar: analysis.climaxBar,
      shot: 'hands',
      move: 'push',
      role: 'climax',
      zoomFrom: 1.04,
      zoomTo: 0.92,
      ease: 'smooth',
    });
  }

  // 끝 감속(리타르단도) 자동 배치
  if (analysis.ritardandoBar) {
    raw.push({
      bar: analysis.ritardandoBar,
      shot: 'hero',
      move: 'pull',
      role: 'ritardando',
      zoomFrom: 1.08,
      zoomTo: 1.44,
      ease: 'out',
    });
  } else if (analysis.dynamicRange >= 0.1 && analysis.barCount >= 16) {
    // 템포 감속은 없지만 마지막 25%에서 여리게 끝나는 곡은 끝맺음 물러남을 넣는다
    const tailStartBar = Math.ceil(analysis.barCount * 0.75);
    const quietMark = [...(piece.dyn ?? [])]
      .reverse()
      .find(([t, v]) => piece.barAt(t) + 1 >= tailStartBar && v <= 0.52);
    if (quietMark) {
      const endBar = piece.barAt(quietMark[0]) + 1;
      raw.push({
        bar: endBar,
        shot: 'hero',
        move: 'pull',
        role: 'ending',
        zoomFrom: 1.04,
        zoomTo: 1.28,
        ease: 'out',
      });
    }
  }

  return {
    cues: finalizeCues(raw, piece),
    expression: resolveExpression(),
    analysis,
    scripted: true,
  };
}

/** direction이 없는 기존 곡의 고정 컷 규칙을 같은 큐 표 형식으로 옮긴다 */
function legacyDirection(
  piece: Pick<Piece, 'bars' | 'length' | 'dyn' | 'wedges' | 'level' | 'barAt'>,
  staging: Pick<DirectionStagingInput, 'shots' | 'cutBars' | 'cutFrom' | 'expression'>,
): CompiledDirection {
  const analysis = analyzeScore(piece, staging);
  const from = staging.cutFrom ?? 0;
  const raw: CameraCueOverride[] = [];
  if (from > 0) {
    raw.push({ bar: 1, shot: 'hero', move: 'drift', role: 'intro', zoomFrom: 1, zoomTo: 1, ease: 'linear' });
  }
  const step = Math.max(1, staging.cutBars);
  for (let idx = from, k = 0; idx < piece.bars.length; idx += step, k++) {
    raw.push({
      bar: idx + 1,
      shot: staging.shots[k % staging.shots.length],
      move: 'drift',
      role: 'body',
      zoomFrom: 1,
      zoomTo: 1,
      ease: 'linear',
    });
  }
  return {
    cues: finalizeCues(raw, piece, true),
    expression: resolveExpression(staging.expression),
    analysis,
    scripted: false,
  };
}

/** 곡을 열 때 한 번 호출해 자동 기본값 + 곡별 지정 마디를 합친 최종 큐 표를 만든다 */
export function compileDirection(
  piece: Pick<Piece, 'bars' | 'length' | 'dyn' | 'wedges' | 'level' | 'barAt'>,
  staging: DirectionStagingInput,
): CompiledDirection {
  if (!staging.direction) return legacyDirection(piece, staging);
  const base = defaultDirection(piece, staging);
  const manual = staging.direction.cues ?? [];
  const manualBars = new Set(manual.map((c) => clamp(Math.round(c.bar), 1, base.analysis.barCount)));
  const structuralManualBars = manual
    .filter((c) => c.role && c.role !== 'body')
    .map((c) => clamp(Math.round(c.bar), 1, base.analysis.barCount));

  // 자동 큐 중 수동 지정 마디와 겹치거나 구조 큐 바로 앞뒤(1마디)에 걸리는 본문 큐를 정리한다
  const merged: CameraCueOverride[] = staging.direction.cueMode === 'manual' ? [] : base.cues
    .filter((c) => {
      if (manualBars.has(c.bar)) return false;
      if (c.role === 'body' && structuralManualBars.some((mb) => Math.abs(c.bar - mb) <= 1)) return false;
      return true;
    })
    .map((c) => ({
      bar: c.bar,
      shot: c.shot,
      move: c.move,
      role: c.role,
      zoomFrom: c.zoomFrom,
      zoomTo: c.zoomTo,
      fovDelta: c.fovDelta,
      ease: c.ease,
    }));

  for (const m of manual) merged.push(m);

  return {
    cues: finalizeCues(merged, piece),
    expression: resolveExpression(staging.direction.expression),
    atmosphere: staging.direction.atmosphere,
    analysis: base.analysis,
    scripted: true,
  };
}

/** 현재 곡 시각(m)에 해당하는 큐와 진행률(0…1)을 O(log N)으로 찾는다 */
export function cueAt(cues: readonly CompiledCue[], m: number): { cue: CompiledCue; u: number } {
  if (m < cues[0].start) return { cue: cues[0], u: 0 };
  let lo = 0,
    hi = cues.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cues[mid].start <= m + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  const cue = cues[lo];
  const u = clamp((m - cue.start) / Math.max(0.5, cue.end - cue.start), 0, 1);
  return { cue, u };
}

function easeProgress(u: number, ease: CueEase): number {
  const x = clamp(u, 0, 1);
  switch (ease) {
    case 'linear':
      return x;
    case 'smooth':
      return x * x * (3 - 2 * x);
    case 'out':
      return 1 - (1 - x) * (1 - x);
    case 'in':
      return x * x;
  }
}

// ── 손 중심(hx): '건반' 시점과 손 클로즈업 컷이 겨누는 건반 x ─────────────
// 박자마다 바뀌는 마지막 타건이 아니라 손이 머무는 자리를 겨눈다. 왈츠처럼 베이스와 화음을
// 오가는 반주에서도 카메라가 서 있고, 음역이 실제로 바뀔 때만 옮겨 간다.
// 곡을 열 때 곡 전체를 30Hz 표로 풀어 두고 보간하므로 순차 재생과 탐색 결과가 같다.

/** 표 해상도(Hz) */
const HAND_RATE = 30;
/** 손이 머무는 자리: 손마다 지난 2초부터 0.6초 뒤까지 누르는 건반의 최저·최고 가운데 */
const HAND_REST_BACK = 2;
const HAND_REST_AHEAD = 0.6;
/** 두 손 자리의 평균에서 이만큼(m) 벗어나기 전에는 카메라가 서 있다 */
const HAND_DEAD_ZONE = 0.05;
/**
 * 가장자리 보호: 앞뒤 0.7·0.6초 안에 칠 건반이 고음 쪽 22cm, 저음 쪽 34cm 안에 들도록 민다.
 * '건반' 시점 카메라는 고음 쪽에 서서 비스듬히 보므로 가까운 고음 건반이 먼저 화면 아래로 빠진다.
 * 저음 쪽 34cm는 저음 쪽에서 보는 손 컷 기준이다. 두 조건을 함께 못 지키면 이 비율로 나눠 넘친다.
 */
const HAND_GUARD_BACK = 0.7;
const HAND_GUARD_AHEAD = 0.6;
const HAND_TREBLE_ROOM = 0.22;
const HAND_BASS_ROOM = 0.34;
/** 마지막 평활(가우시안 σ, 초): 옮겨 갈 때 천천히 출발해 천천히 선다 */
const HAND_SMOOTH = 0.32;
const HAND_INIT_X = (keyX(50) + keyX(67)) / 2;

interface HandTrack {
  len: number;
  /** 표의 첫 시각(초) */
  t0: number;
  vals: Float64Array;
}

const handTrackCache = new WeakMap<readonly Note[], HandTrack>();

/** 한 손이 [a, b] 동안 누르는 건반 x의 최저·최고. 창 안에 친 음이 없으면 직전(없으면 다음) 음 자리 */
function handSpan(
  notes: readonly Note[],
  xs: readonly number[],
  idx: readonly number[],
  maxHold: number,
  a: number,
  b: number,
): [number, number] | null {
  // a - maxHold보다 앞에서 시작한 음은 a까지 이어질 수 없다
  let lo = 0,
    hi = idx.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[idx[mid]].t < a - maxHold) lo = mid + 1;
    else hi = mid;
  }
  let min = Infinity,
    max = -Infinity;
  let before = lo - 1;
  let k = lo;
  for (; k < idx.length; k++) {
    const n = notes[idx[k]];
    if (n.t > b) break;
    if (Math.max(n.t, n.up) >= a) {
      min = Math.min(min, xs[idx[k]]);
      max = Math.max(max, xs[idx[k]]);
    } else before = k;
  }
  if (min <= max) return [min, max];
  // 창 안에 친 음이 없으면 손은 직전 화음 자리에 있다(곡 첫 음 전이면 첫 화음 자리)
  const at = before >= 0 ? before : k < idx.length ? k : -1;
  if (at < 0) return null;
  const t = notes[idx[at]].t;
  for (let j = at; j >= 0 && Math.abs(notes[idx[j]].t - t) < 1e-6; j--) {
    min = Math.min(min, xs[idx[j]]);
    max = Math.max(max, xs[idx[j]]);
  }
  for (let j = at + 1; j < idx.length && Math.abs(notes[idx[j]].t - t) < 1e-6; j++) {
    min = Math.min(min, xs[idx[j]]);
    max = Math.max(max, xs[idx[j]]);
  }
  return [min, max];
}

function buildHandTrack(notes: readonly Note[]): HandTrack {
  if (!notes.length) return { len: 0, t0: 0, vals: Float64Array.of(HAND_INIT_X) };
  const xs = notes.map((n) => keyX(n.midi));
  const byHand: number[][] = [[], []];
  let maxHold = 0;
  let end = 0;
  notes.forEach((n, i) => {
    byHand[n.hand].push(i);
    maxHold = Math.max(maxHold, n.up - n.t);
    end = Math.max(end, n.t, n.up);
  });
  const t0 = Math.min(0, notes[0].t) - 1;
  const count = Math.ceil((end + 2 - t0) * HAND_RATE) + 1;
  const raw = new Float64Array(count);
  let c = NaN;
  for (let i = 0; i < count; i++) {
    const t = t0 + i / HAND_RATE;
    // 1) 두 손이 머무는 자리의 평균
    let rest = 0,
      hands = 0;
    for (const idx of byHand) {
      const span = handSpan(notes, xs, idx, maxHold, t - HAND_REST_BACK, t + HAND_REST_AHEAD);
      if (span) {
        rest += (span[0] + span[1]) / 2;
        hands++;
      }
    }
    rest /= hands;
    // 2) 죽은 구역: 그 자리에서 HAND_DEAD_ZONE 넘게 벗어날 때만 최소로 따라간다
    if (Number.isNaN(c)) c = rest;
    else if (rest - c > HAND_DEAD_ZONE) c = rest - HAND_DEAD_ZONE;
    else if (c - rest > HAND_DEAD_ZONE) c = rest + HAND_DEAD_ZONE;
    // 3) 가장자리 보호: 곧 칠 건반과 아직 누르는 건반이 화면 가장자리로 밀리지 않게
    let lo = Infinity,
      hi = -Infinity;
    for (const idx of byHand) {
      const span = handSpan(notes, xs, idx, maxHold, t - HAND_GUARD_BACK, t + HAND_GUARD_AHEAD);
      if (span) {
        lo = Math.min(lo, span[0]);
        hi = Math.max(hi, span[1]);
      }
    }
    const minC = hi - HAND_TREBLE_ROOM;
    const maxC = lo + HAND_BASS_ROOM;
    if (minC > maxC) c = (HAND_BASS_ROOM * hi + HAND_TREBLE_ROOM * lo) / (HAND_TREBLE_ROOM + HAND_BASS_ROOM);
    else c = clamp(c, minC, maxC);
    raw[i] = c;
  }
  // 4) 가우시안 평활(앞뒤 대칭, 곡 끝에서는 끝값을 잇는다)
  const sigma = HAND_SMOOTH * HAND_RATE;
  const r = Math.ceil(sigma * 3);
  const kernel = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let j = -r; j <= r; j++) sum += kernel[j + r] = Math.exp(-0.5 * (j / sigma) ** 2);
  const vals = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let acc = 0;
    for (let j = -r; j <= r; j++) acc += raw[clamp(i + j, 0, count - 1)] * kernel[j + r];
    vals[i] = acc / sum;
  }
  return { len: notes.length, t0, vals };
}

function getHandTrack(notes: readonly Note[]): HandTrack {
  let track = handTrackCache.get(notes);
  if (!track || track.len !== notes.length) {
    track = buildHandTrack(notes);
    handTrackCache.set(notes, track);
  }
  return track;
}

/** 결정적·연속 손 가운데 x(m): 곡을 열 때 풀어 둔 표를 곡 시각으로 보간하므로 순차 재생과 탐색이 완전히 일치한다 */
export function handCenterAt(piece: Pick<Piece, 'notes'>, m: number): number {
  const { t0, vals } = getHandTrack(piece.notes);
  const f = (m - t0) * HAND_RATE;
  if (!(f > 0)) return vals[0];
  const last = vals.length - 1;
  if (f >= last) return vals[last];
  const i = Math.floor(f);
  return lerp(vals[i], vals[i + 1], f - i);
}

/** 기존 4개 시점의 고정 구도(direction 미적용 곡 및 '객석'·'건반' 수동 시점용) */
export function legacyShotPose(
  id: ShotId,
  u: number,
  aspect: number,
  hx: number,
  reducedMotion: boolean,
): CameraPose {
  const d = reducedMotion ? 0.5 : clamp(u, 0, 1);
  const k = clamp((1.6 - aspect) / 0.95, 0, 1);
  switch (id) {
    case 'hero':
      return {
        p: V(3.05 - d * 0.1, 1.85, 1.15 - d * 0.05).lerp(V(3.3, 2.5, 2.6), k),
        t: V(-0.3, 0.74, -0.78).lerp(V(-0.12, 0.66, -0.42), k),
        fov: 42 + 10 * k,
      };
    case 'hands':
      // 세로 화면은 고음 쪽에서 비스듬히 보므로 가까운 고음 건반이 먼저 오른쪽 가장자리로 빠진다.
      // 연주자 머리가 왼쪽 가장자리에 남도록 고음 쪽으로 3cm만 평행 이동한다.
      return {
        p: V(hx + 0.62, 1.24, 0.36).lerp(V(hx * 0.45 + 1.18, 1.56, 1.05), k),
        t: V(hx - 0.02, 0.76, -0.05).lerp(V(hx * 0.45 + 0.01, 0.78, 0.08), k),
        fov: 34 + 13 * k,
      };
    case 'profile':
      return {
        p: V(1.5, 1.15, 0.66 - d * 0.06).lerp(V(2.25, 1.38, 1.15), k),
        t: V(0.0, 0.98, 0.35).lerp(V(-0.02, 0.86, 0.16), k),
        fov: 33 + 15 * k,
      };
    case 'lid':
      return {
        p: V(0.5, 1.62, -2.0 + d * 0.06).lerp(V(0.72, 1.92, -2.42), k),
        t: V(-0.05, 1.08, 0.4).lerp(V(-0.04, 0.9, 0.18), k),
        fov: 36 + 12 * k,
      };
    case 'overhead':
      return {
        p: V(1.15 + hx * 0.35, 2.52, 1.28).lerp(V(1.32 + hx * 0.25, 3.12, 1.72), k),
        t: V(hx * 0.3 - 0.04, 0.72, 0.04).lerp(V(hx * 0.2 - 0.03, 0.74, 0.12), k),
        fov: 38 + 11 * k,
      };
    case 'low':
      return {
        p: V(2.48, 0.92, 1.74).lerp(V(2.82, 1.08, 2.4), k),
        t: V(-0.08, 0.86, 0.06).lerp(V(-0.06, 0.84, 0.04), k),
        fov: 38 + 11 * k,
      };
  }
}

/** 연출 큐와 진행률(u)에서 카메라 자리·바라보는 곳·화각을 계산한다(가로·휴대폰 세로 모두 연주자와 건반을 담는다) */
export function cameraForCue(
  cue: CompiledCue,
  u: number,
  aspect: number,
  hx: number,
  reducedMotion: boolean,
): CameraPose {
  if (cue.legacy) return legacyShotPose(cue.shot, u, aspect, hx, reducedMotion);

  const d = reducedMotion ? 0.5 : easeProgress(u, cue.ease);
  const k = clamp((1.6 - aspect) / 0.95, 0, 1);

  let p: THREE.Vector3;
  let t: THREE.Vector3;
  let fov: number;

  switch (cue.shot) {
    case 'hero':
      p = V(3.05, 1.85, 1.15).lerp(V(3.3, 2.5, 2.6), k);
      t = V(-0.3, 0.74, -0.78).lerp(V(-0.12, 0.66, -0.42), k);
      fov = 42 + 10 * k;
      break;
    case 'hands':
      p = V(hx + 0.62, 1.24, 0.36).lerp(V(hx * 0.45 + 1.15, 1.56, 1.05), k);
      t = V(hx - 0.02, 0.76, -0.05).lerp(V(hx * 0.45 - 0.02, 0.78, 0.08), k);
      fov = 34 + 13 * k;
      break;
    case 'profile':
      p = V(1.56, 1.16, 0.66).lerp(V(2.25, 1.38, 1.15), k);
      t = V(0.0, 0.94, 0.24).lerp(V(-0.02, 0.86, 0.16), k);
      fov = 35 + 13 * k;
      break;
    case 'lid':
      // 열린 뚜껑 안쪽 금빛 철골·줄 너머 사선에서 연주자 얼굴·손·건반이 함께 보이게(보면대·받침대가 가리지 않도록)
      p = V(2.05, 1.82, -0.78).lerp(V(2.45, 2.05, -0.68), k);
      t = V(-0.08, 0.84, 0.14).lerp(V(-0.06, 0.82, 0.14), k);
      fov = 38 + 11 * k;
      break;
    case 'overhead':
      p = V(1.15 + hx * 0.35, 2.52, 1.28).lerp(V(1.32 + hx * 0.25, 3.12, 1.72), k);
      t = V(hx * 0.3 - 0.04, 0.72, 0.04).lerp(V(hx * 0.2 - 0.03, 0.74, 0.12), k);
      fov = 38 + 11 * k;
      break;
    case 'low':
      p = V(2.48, 0.92, 1.74).lerp(V(2.82, 1.08, 2.4), k);
      t = V(-0.08, 0.86, 0.06).lerp(V(-0.06, 0.84, 0.04), k);
      fov = 38 + 11 * k;
      break;
  }

  // 거리 이동(다가가기·물러나기): 세로 화면에서는 연주자가 너무 작아지지 않게 배율 폭을 살짝 다듬는다
  // 동작 줄이기에서는 이어지는 같은 시점 큐가 공유하는 고정 줌을 써서 경계에서 갑자기 멀어지지 않게 한다
  const zoom = reducedMotion ? (cue.staticZoom ?? (cue.zoomFrom + cue.zoomTo) / 2) : lerp(cue.zoomFrom, cue.zoomTo, d);
  const zEff = 1 + (zoom - 1) * lerp(1, 0.72, k);
  const offset = p.clone().sub(t);
  p.copy(t).addScaledVector(offset, zEff);

  // 물러나는 컷(코다·감속)에서는 무대 전체와 바닥 소품이 균형 있게 들어오도록 시선을 중앙 쪽으로 아주 조금 당긴다
  if (zEff > 1.05 && cue.shot === 'hero') {
    const pullK = clamp((zEff - 1.05) / 0.45, 0, 1);
    t.lerp(V(-0.14, 0.72, -0.35), pullK * 0.35);
    p.y += pullK * 0.12;
  }

  // 움직임 종류별 수평 흐름(동작 줄이기에서는 정지 구도 유지)
  if (!reducedMotion && cue.move === 'drift') {
    const amt = lerp(1, 0.45, k);
    p.x -= d * 0.08 * amt;
    p.z -= d * 0.05 * amt;
  } else if (!reducedMotion && cue.move === 'pan') {
    const forward = t.clone().sub(p).setY(0).normalize();
    const right = V(-forward.z, 0, forward.x);
    const sweep = (d - 0.5) * 0.4 * lerp(1, 0.5, k);
    p.addScaledVector(right, sweep);
  }

  const fovDelta = reducedMotion ? (cue.staticFovDelta ?? cue.fovDelta) : cue.fovDelta;
  const finalFov = clamp(fov + fovDelta + (zEff - 1) * 4, 24, 62);
  return { p, t, fov: finalFov };
}
