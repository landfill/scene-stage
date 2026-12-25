// 아카이브 공통 플레이어와 작품 사이의 계약.
// 작품은 주어진 화면(host) 안에서만 그리고, 소리는 공유 AudioContext의 공통 출력단(output)으로만 내보낸다.
// 재생·정지·탐색·음소거·종료 연출은 아카이브의 데크가 맡는다.

export interface StageContext {
  /** 아카이브 전체가 공유하는 오디오 컨텍스트. 사용자 제스처 안에서 이미 깨워 둔 상태로 넘겨진다. */
  audio: AudioContext;
  /** 작품 소리의 입구. 음소거·레벨 측정은 이 뒤에서 일어난다. */
  output: AudioNode;
  reducedMotion: boolean;
  /** 거리를 CPU로 그리는 경우 작품이 2D 연출을 고를 수 있다. */
  preferCanvas2D?: boolean;
  /** Resolves when the deck switches on the display. Preparation can run before then. */
  screenReady?: Promise<unknown>;
  /** 준비 진행률(0…1). */
  onProgress(p: number): void;
}

export type WorkControl =
  | {
      kind: 'choice';
      id: string;
      label: string;
      options: { value: string; label: string }[];
      /** 준비 결과에 따라 특정 선택지만 쓸 수 없을 때 버튼에 표시할 이유 */
      disabledReason?(value: string): string | undefined;
      value(): string;
      set(value: string): void;
    }
  | { kind: 'toggle'; id: string; label: string; value(): boolean; set(on: boolean): void };

export interface WorkInstance {
  /** 전체 길이(초). 데크 카운터와 탐색 막대가 쓴다. */
  readonly duration: number;
  /** 재생할 수 있게 되면 풀린다. */
  readonly ready: Promise<void>;
  /** 제스처 안에서 동기적으로 부를 수 있는 준비(미디어 요소 잠금 해제 등). */
  unlock?(): void;
  play(): Promise<void>;
  pause(): void;
  seek(t: number): void | Promise<void>;
  time(): number;
  isPlaying(): boolean;
  isEnded(): boolean;
  /** 지금 장면에 대한 짧은 설명(예: "41마디 · 테너 솔로"). */
  status?(): string;
  /** 작품 고유의 조작(시점 전환, 허밍 끄기 등). */
  controls?: WorkControl[];
  /** 화면, 오디오 노드, 워커, 타이머, GPU 자원까지 모두 놓는다. 두 번 불러도 안전해야 한다. */
  dispose(): void;
}

export type Mount = (host: HTMLElement, ctx: StageContext) => WorkInstance;
