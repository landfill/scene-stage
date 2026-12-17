// 홀덤 복기 테이블 — 52번가 카드룸 Fifty-Two(아트스트리트)의 게임 테이블
// 원본: Claude Artifact 11cd5MiBS7hYTxDSrqCyhw. HTML 한 장: 타원 테이블, 6·9인 토너먼트(봇 5·8명),
// 내 선택마다 승률·팟 오즈로 채점하는 복기 노트, 169칸 레인지 표, 용어집, Web Audio로 합성한 효과음.
// 원본의 경기·채점 방식에 거리용 반응형 테이블과 복기 노트를 얹었다. 소리는 공유 출력단으로 보낸다.
// 원본의 hot 저장(Artifact 새로고침 뒤 이어 하기) 대신, 카페를 나갈 때 판 상태를 이 브라우저에 적어 두고 다시 들어오면 이어 한다.
import '@fontsource/do-hyeon/400.css';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/500.css';
import '@fontsource/ibm-plex-sans-kr/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import './table.css';
import markup from './markup.html?raw';
import { createHoldem } from './table.js';
import { HOLDEM_SAVE_KEY, readHoldemSave } from './save';

export { HOLDEM } from './meta';


export interface GameInstance {
  /** 게임이 Esc를 쓰는 중인가(Esc는 열린 용어집이나 복기 노트를 먼저 닫는다) */
  busy(): boolean;
  dispose(): void;
}

export function mountGame(host: HTMLElement, ctx: { audio: AudioContext; output: AudioNode; reducedMotion: boolean }): GameInstance {
  const root = document.createElement('div');
  root.className = 'whd';
  root.innerHTML = markup;
  host.append(root);
  const saved = readHoldemSave();
  const table = createHoldem(root, { audio: ctx.audio, output: ctx.output, reducedMotion: ctx.reducedMotion, saved });
  let gone = false;
  return {
    busy: () => table.glossOpen(),
    dispose() {
      if (gone) return;
      gone = true;
      try {
        localStorage.setItem(HOLDEM_SAVE_KEY, JSON.stringify(table.snapshot()));
      } catch {
        /* 저장할 수 없으면 다음에 새 토너먼트로 */
      }
      table.dispose();
      root.remove();
    },
  };
}
