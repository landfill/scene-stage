import type { Cap } from './timeline';

// 기본 캡션: 제목 문구와 곡 분위기에 맞춘 짧은 자작 문구. a/b 는 0부터 시작하는 "마디" 번호(한 마디 ≈ 3.64초).
// 아카이브에서는 이 자작 캡션만 쓴다(원곡 가사 파일은 옮기지 않았다).
export const CAPTIONS: Cap[] = [
  { a: 1.1, b: 3.6, en: 'I WILL ALWAYS LOVE YOU', ko: '코드로만 그린 뮤직비디오', style: 'title' },
  { a: 4.3, b: 5.9, ko: '한 줄기 빛, 그리고 한 사람의 목소리', style: 'low' },
  { a: 6.4, b: 8.2, ko: '조용히 시작되는 이야기', en: 'a quiet beginning', style: 'left' },
  { a: 8.7, b: 10.4, ko: '숨을 죽인 채, 모두가 귀를 기울인다', en: 'a room holding its breath', style: 'low' },
  { a: 12.3, b: 15.8, en: 'I will always love you', ko: '언제나, 당신을', style: 'hero' },
  { a: 16.5, b: 19.5, ko: '어떤 시간이 흘러도', en: 'whatever time may take', style: 'low' },
  { a: 20.4, b: 23.5, ko: '말하지 못한 마음은 노래가 되고', style: 'left' },
  { a: 24.3, b: 28.7, ko: '새벽이 오면 모든 이별은 조금 더 가벼워진다', en: 'dawn makes every goodbye lighter', style: 'left' },
  { a: 29.3, b: 34, en: 'I will always love you', style: 'words' },
  { a: 36.4, b: 39.7, ko: '건반 위에 남겨진 온기', en: 'the warmth left on the keys', style: 'left' },
  { a: 40.2, b: 42.8, ko: '비 내리는 도시의 불빛 아래', style: 'left' },
  { a: 43.5, b: 47.5, ko: '서로의 행복을 빌며', en: 'wishing each other well', style: 'low' },
  { a: 48.4, b: 51.7, ko: '멀리 밤바다에 마음을 띄워 보내며', en: 'some things are carried by the sea', style: 'left' },
  { a: 52.6, b: 57, en: 'I will always love you', style: 'words' },
  { a: 58, b: 62, ko: '언제까지나, 언제까지나', en: 'always, always', style: 'low' },
  { a: 67.3, b: 70.8, en: 'you', ko: '당신을', style: 'giant' },
  { a: 72.4, b: 74.4, ko: '이 노래가 끝나도', en: 'when the song ends', style: 'left' },
  { a: 74.6, b: 77, en: 'I WILL ALWAYS LOVE YOU', style: 'small' },
];
