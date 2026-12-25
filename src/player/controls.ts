// 작품 조작 버튼(구간·장면·시점·켜고 끄기)의 눌림 표시를 작품의 지금 값에 맞춘다.
// 데크(비디오 가게)와 감상실(거리)이 함께 쓴다. 버튼은 한 번만 그리고, 누른 뒤와 매 프레임 이것으로 표시만 고친다.
// 누를 때만 다시 그리면 값이 한 프레임 늦게 바뀌는 작품에서는 직전 값이 켜지고(두 번 눌러야 맞음),
// 재생이 다음 구간으로 넘어가거나 탐색 막대로 옮기거나 작품이 스스로 값을 바꿔도(1917 질주를 직접 달리면 자동이 꺼짐) 표시가 따라가지 않는다.
import type { WorkControl } from './types';

/** 버튼은 data-c(조작 id)와 data-v(고르는 값, 켜고 끄기는 없음)를 단다. 바뀐 버튼만 고친다 */
export function syncControls(box: ParentNode, ctrls: readonly WorkControl[]) {
  for (const c of ctrls) {
    const v = c.value();
    for (const b of box.querySelectorAll<HTMLButtonElement>(`button[data-c="${CSS.escape(c.id)}"]`)) {
      const on = String(c.kind === 'choice' ? b.dataset.v === v : v);
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
      if (c.kind === 'choice' && c.disabledReason) {
        const reason = c.disabledReason(b.dataset.v!);
        if (b.disabled !== !!reason) b.disabled = !!reason;
        if (b.title !== (reason ?? '')) b.title = reason ?? '';
      }
    }
  }
}
