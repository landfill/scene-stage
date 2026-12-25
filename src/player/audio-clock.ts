import type { WorkInstance } from './types';

// 출력 장치가 응답하지 않으면 running 상태에서도 오디오 시계가 첫 버퍼에서 멎을 수 있다.
// 재생 시작·출력 상태 변경·탭 복귀 때 한 번씩 확인한다. 독립적으로 진행 중인 영상은 멈추지 않는다.
export function watchAudioClock(audio: AudioContext, work: WorkInstance, stalled: () => void) {
  let timer = 0;
  const check = () => {
    clearTimeout(timer);
    if (document.hidden) return;
    const clock = audio.currentTime;
    const position = work.time();
    timer = window.setTimeout(() => {
      if (document.hidden || audio.currentTime - clock >= 0.05 || work.isEnded()) return;
      if (Math.abs(work.time() - position) < 0.05) stalled();
    }, 2500);
  };
  audio.addEventListener('statechange', check);
  document.addEventListener('visibilitychange', check);
  check();
  return () => {
    clearTimeout(timer);
    audio.removeEventListener('statechange', check);
    document.removeEventListener('visibilitychange', check);
  };
}
