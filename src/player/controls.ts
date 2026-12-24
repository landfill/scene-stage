// 작품 조작 버튼(구간·장면·시점·켜고 끄기)의 눌림 표시를 작품의 지금 값에 맞춘다.
// 데크(비디오 가게)와 감상실(거리)이 함께 쓴다. 버튼은 한 번만 그리고, 누른 뒤와 매 프레임 이것으로 표시만 고친다.
// 누를 때만 다시 그리면 값이 한 프레임 늦게 바뀌는 작품에서는 직전 값이 켜지고(두 번 눌러야 맞음),
// 재생이 다음 구간으로 넘어가거나 탐색 막대로 옮기거나 작품이 스스로 값을 바꿔도(1917 질주를 직접 달리면 자동이 꺼짐) 표시가 따라가지 않는다.
import type { WorkControl } from './types';

/** 스크린리더용 한국어 시각 표기 */
export function speakTime(sec: number) {
  const t = Math.max(0, Math.floor(sec));
  const m = Math.floor(t / 60),
    s = t % 60;
  return m ? (s ? `${m}분 ${s}초` : `${m}분`) : `${s}초`;
}

/** 렌더할 때 한 번만 단추를 찾는다. 매 프레임에는 바뀐 항목의 눌림만 갱신한다. */
export function bindControls(box: HTMLElement, controls: readonly WorkControl[], clicked?: () => void) {
  const groups = controls.map(c => ({
    control: c,
    buttons: box.querySelectorAll<HTMLButtonElement>(`button[data-c="${CSS.escape(c.id)}"]`),
    last: undefined as string | boolean | undefined,
  }));
  function sync() {
    for (const group of groups) {
      const c = group.control, value = c.value();
      if (group.last === value) continue;
      group.last = value;
      for (const b of group.buttons) {
        const on = String(c.kind === 'choice' ? b.dataset.v === value : value);
        if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
      }
    }
  }
  box.onclick = ev => {
    const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-c]');
    const c = b && controls.find(c => c.id === b.dataset.c);
    if (!b || !c) return;
    clicked?.();
    if (c.kind === 'choice') c.set(b.dataset.v!);
    else c.set(!c.value());
    sync();
  };
  return sync;
}
