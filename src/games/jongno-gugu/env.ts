/** 원본은 문서 전체를 혼자 썼다. 거리 안에서는 이 범위 안에서만 그리고 듣는다 */
export interface Env {
  /** 키 입력과 초점을 받는 바깥 요소 */
  host: HTMLElement;
  root: ShadowRoot;
  /** 원본의 <body> 자리. 크기·상태 클래스·data-m을 여기에 둔다 */
  body: HTMLElement;
  /** 오락기를 끄면 끊긴다: 리스너와 내려받기 */
  signal: AbortSignal;
  audio: AudioContext;
  output: AudioNode;
  high: boolean;
  /** 모델·그림·음원 폴더 */
  base: string;
  /** 결과 카드에 적고 나눌 주소 */
  link: string;
  /** 누른 단추가 사라져도 키 입력이 끊기지 않게 초점을 게임으로 되돌린다 */
  focus: () => void;
}
