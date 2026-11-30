// book.js(원본 스크립트를 감싼 것)의 바깥 모양
export interface Book {
  /** 글꼴을 기다리고 첫 장면(덮인 표지)을 그리면 풀린다 */
  ready: Promise<void>;
  tick(dt: number, silent?: boolean): void;
  render(): void;
  resize(): void;
  /** 넘기기(-1은 표지로). 넘기는 중이거나 같은 장이면 false */
  go(to: number): boolean;
  /** 넘기는 동작 없이 그 장이 다 펼쳐진 모습(-1은 덮인 표지)으로 바로 놓는다 */
  snap(to: number): void;
  busy(): boolean;
  current(): number;
  lang(): 'ko' | 'en';
  pendingLang(): 'ko' | 'en' | null;
  setLang(l: 'ko' | 'en'): void;
  line(ch: number, k: number): string;
  title(ch: number): string;
  caption(text: string): void;
  /** 한 줄 읽기. 목소리가 없거나 낭독을 껐으면 false */
  say(line: string, done: () => void): boolean;
  stopVoice(): void;
  prime(): void;
  voiceCheck(): void;
  voice(): boolean;
  setVoice(on: boolean): void;
  music(): boolean;
  setMusic(on: boolean): void;
  resumeMusic(): void;
  haltMusic(): void;
  dispose(): void;
}
export function createBook(
  root: HTMLElement,
  opt: { audio: AudioContext; output: AudioNode; lang: 'ko' | 'en'; onSwipe?: (dir: 1 | -1) => void },
): Book;
