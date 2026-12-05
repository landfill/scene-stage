// 홀덤 복기 테이블 — 52번가 카드룸 Fifty-Two(아트스트리트)의 게임 테이블
// 원본: Claude Artifact 11cd5MiBS7hYTxDSrqCyhw. HTML 한 장: 타원 테이블, 6·9인 토너먼트(봇 5·8명),
// 내 선택마다 승률·팟 오즈로 채점하는 복기 노트, 169칸 레인지 표, 용어집, Web Audio로 합성한 효과음.
// 이식: 마크업(markup.html)·스타일(table.css)·스크립트(table.js)는 원본 그대로이고, 범위를 뿌리 안으로 가두고
// 소리를 공유 출력단으로 보내는 곳만 바꿨다. 구글 글꼴 대신 @fontsource 글꼴을 함께 담았다.
// 원본의 hot 저장(Artifact 새로고침 뒤 이어 하기) 대신, 카페를 나갈 때 판 상태를 이 브라우저에 적어 두고 다시 들어오면 이어 한다.
import '@fontsource/do-hyeon/400.css';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/500.css';
import '@fontsource/ibm-plex-sans-kr/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import './table.css';
import markup from './markup.html?raw';
import { createHoldem, type HoldemSave } from './table.js';

export { HOLDEM } from './meta';
const KEY = 'scene-stage:holdem-table';

export interface GameInstance {
  /** 게임이 Esc를 쓰는 중인가(용어집이 열려 있으면 Esc는 서랍을 닫는다) */
  busy(): boolean;
  dispose(): void;
}

export function mountGame(host: HTMLElement, ctx: { audio: AudioContext; output: AudioNode; reducedMotion: boolean }): GameInstance {
  const root = document.createElement('div');
  root.className = 'whd';
  root.innerHTML = markup;
  root.querySelector('h1')!.prepend('아트스트리트 · ');
  host.append(root);
  let saved: HoldemSave | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    saved = null;
  }
  const table = createHoldem(root, { audio: ctx.audio, output: ctx.output, reducedMotion: ctx.reducedMotion, saved });
  let gone = false;
  return {
    busy: () => table.glossOpen(),
    dispose() {
      if (gone) return;
      gone = true;
      try {
        localStorage.setItem(KEY, JSON.stringify(table.snapshot()));
      } catch {
        /* 저장할 수 없으면 다음에 새 토너먼트로 */
      }
      table.dispose();
      root.remove();
    },
  };
}
