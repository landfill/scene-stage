import { BAR } from './score';
import type { Cap, CapStyle } from './timeline';

// 노래 줄에 맞춘 자막(아카이브에서 새로 씀).
// 원곡 가사를 옮기거나 번역한 것이 아니라, 화면(무대·객석·픽셀 장면)과 공연의 흐름을 따라 새로 쓴 문장이다.
// 제목 문구(곡 이름)와 간주의 두 장면 문구는 원본의 자작 캡션(lyrics.ts)에서 가져왔다.
//
// 시각(영상 초)
// · 노래 구간(약 45초부터): 원본 song.mid 의 가사 이벤트를 줄 단위로 묶은 시작·끝을 원본과 같은 시간 정렬(MIDI_ANCHORS)로 옮긴 값.
//   가사 글자는 쓰지 않고 시각만 옮겼다. 가까운 줄 몇 개는 한 자막으로 묶었다.
// · 도입부(MIDI 에 없는 구간): 도입부 선율을 1초 넘는 쉼으로 끊은 구절(긴 두 구절은 가장 긴 쉼에서 한 번 더 끊음).
// · 노래가 없는 곳(제목, 간주의 픽셀 장면, 끝)은 시각을 직접 정했다.
// 표시는 원본 main.ts 의 retimeByMidi 처럼 줄 시작 0.15초 전부터 끝 0.7초 뒤까지, 다음 자막이 나오기 직전까지.

type Sung = [from: number, to: number, ko: string | undefined, en: string | undefined, style?: CapStyle];
type Fixed = [a: number, b: number, ko: string | undefined, en: string | undefined, style: CapStyle];

/** 노래 줄(또는 도입부 구절)에 걸리는 자막 */
const SUNG: Sung[] = [
  // ── 도입부: 피아노가 선율을 먼저 친다 ──
  [7.26, 10.76, '불 꺼진 객석, 무대 위에 한 줄기 빛', 'one beam of light on a darkened stage'],
  [11.94, 15.68, '피아노가 먼저 첫 숨을 고른다', 'the piano draws the first breath'],
  [17.22, 20.65, '가수는 아직 눈을 감고 있다', 'the singer waits, eyes closed'],
  [21.17, 27.35, '객석의 작은 불빛들이 하나둘 켜진다', 'small lights wake across the seats'],
  [28.8, 31.17, '오늘 밤을 위해 아껴 둔 노래', 'a song kept for this night'],
  [31.67, 36.54, '조명이 모이고, 곧 첫 소절', 'the light gathers; the first line is near'],
  // ── 첫 후렴 ──
  [44.93, 50.1, '언제나, 당신을', 'I will always love you', 'hero'],
  [50.37, 53.79, '높은 천장에서 빛이 천천히 내려앉는다', 'light settles down from the rafters'],
  [57.62, 64.12, '한 음 한 음, 숨을 고르며', 'note by note, breath by breath'],
  [67.14, 71.73, '객석은 숨소리조차 아낀다', 'the room holds perfectly still'],
  [76.46, 79.11, '무대 뒤에서 보면, 모든 얼굴이 빛을 향해 있다', 'from backstage, every face turns toward the light'],
  [79.73, 82.57, '목소리는 조금 떨리지만 멈추지 않는다', 'the voice trembles, and carries on'],
  [83.21, 87.64, '높이 오를수록 더 부드럽게', 'softer, the higher it climbs'],
  [90.74, 94.95, '바람이 지나가는 들판', 'a meadow where the wind passes'],
  [97.81, 102.29, '키 큰 풀 사이로 기우는 오후의 해', 'late sun through the tall grass'],
  [105.33, 108.57, undefined, 'I will always love you', 'words'],
  [110.23, 113.37, '두 번째는 조금 더 깊게', 'deeper, the second time'],
  [116.77, 124.49, '마지막 음이 객석 끝까지 길게 번진다', 'the last note reaches the back row'],
  // ── 간주 뒤 ──
  [156.23, 162.71, '현이 물러나고, 다시 한 사람의 목소리', 'the strings fall away; one voice again'],
  [163.59, 168.26, '조명은 낮아지고 이야기는 가까워진다', 'the lights dim, the story draws closer'],
  [171.17, 175.63, '어디선가 파도 소리가 밀려오는 듯', 'as if the sea were somewhere near'],
  [178.07, 188.22, '밤바다 위로 길게 이어지는 달빛', 'a long road of moonlight on the water'],
  // ── 전조된 마지막 후렴 ──
  [191.0, 194.55, undefined, 'I will always love you', 'words'],
  [196.3, 199.64, '한 음 높아진 노래, 한층 밝아진 무대', 'a key higher, a stage brighter'],
  [201.59, 204.43, '모든 조명이 한 사람에게 모인다', 'every light finds the one voice'],
  [204.9, 211.87, '목소리가 지붕까지 차오른다', 'the voice fills the hall to the roof'],
  [211.95, 217.95, '객석 어딘가에서 누군가 조용히 눈을 감는다', 'somewhere in the seats, someone closes their eyes'],
  [218.79, 226.17, '손을 흔드는 대신, 노래 한 곡으로', 'not with a wave, but with a song'],
  [226.29, 230.57, '긴 세월이 숨 한 번에 담긴다', 'years, held in a single breath'],
  [231.78, 239.2, '카메라가 물러서면, 무대는 작은 빛의 섬', 'from above, the stage is an island of light'],
  [243.51, 248.94, '언제까지나', 'always', 'giant'],
  [249.3, 253.62, '마지막 소절은 가장 작은 목소리로', 'the last line, in the smallest voice'],
];

/** 노래가 없는 곳의 자막(시각을 직접 정함) */
const FIXED: Fixed[] = [
  [1.0, 6.6, '코드로만 그린 뮤직비디오', 'I WILL ALWAYS LOVE YOU', 'title'],
  [132.4, 144.4, '건반 위에 남겨진 온기', 'the warmth left on the keys', 'left'],
  [146.2, 155.6, '비 내리는 도시의 불빛 아래', 'under the lights of a city in the rain', 'left'],
  [263.3, 270.5, '풍등이 하나둘 밤하늘로 오른다', 'lanterns rise, one by one', 'left'],
  [271.3, 280.0, undefined, 'I WILL ALWAYS LOVE YOU', 'small'],
];

function build(): Cap[] {
  const out: { a: number; b: number; ko?: string; en?: string; style: CapStyle; sung: boolean }[] = [
    ...SUNG.map(([a, b, ko, en, style]) => ({ a: Math.max(0, a - 0.15), b: b + 0.7, ko, en, style: style ?? 'low', sung: true })),
    ...FIXED.map(([a, b, ko, en, style]) => ({ a, b, ko, en, style, sung: false })),
  ].sort((x, y) => x.a - y.a);
  // 겹침 방지: 노래 자막은 다음 자막이 나오기 직전에 끝낸다
  for (let k = 0; k + 1 < out.length; k++) if (out[k].sung && out[k].b > out[k + 1].a - 0.05) out[k].b = Math.max(out[k].a + 0.5, out[k + 1].a - 0.05);
  return out.map(({ a, b, ko, en, style }) => ({ a: a / BAR, b: b / BAR, ko, en, style }));
}

export const CAPTIONS: Cap[] = build();
