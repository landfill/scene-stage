// 작품 화면 위에 떠서 저절로 숨는 조작(비디오 가게 데크의 전체 화면, 거리 감상실의 조작 줄)이 함께 쓰는 손 입력 도우미.
// · 마지막 입력이 터치인지를 <html data-input>에 적는다. CSS는 터치로 다룰 때만 숨은 조작을 눌리지 않게 한다
//   (마우스는 움직이기만 해도 조작이 보이므로 그대로 둔다).
// · 숨은 조작을 손가락으로 눌러 보이게 했으면 그 클릭은 버린다(안 보이는 나가기·꺼내기를 누르지 않게).
//   터치의 클릭은 손을 뗄 때 그 자리를 다시 짚어 정해지므로, 그 사이 나타난 버튼이 눌리지 않게 한 번 더 막는다.
// · 저절로 숨기기는 키보드 초점이 조작 안에 있을 때만 미룬다. 터치로 누른 버튼에 남은 초점은 셈하지 않는다.

/** 마지막으로 쓴 입력이 터치인가를 문서에 적는다(한 번만 건다) */
export function trackInput() {
  const de = document.documentElement;
  if (de.dataset.inputTracked) return;
  de.dataset.inputTracked = '1';
  document.addEventListener('pointerdown', (ev) => (de.dataset.input = ev.pointerType === 'mouse' ? 'mouse' : 'touch'), true);
}

/** 조작이 숨어 있을 때 시작한 터치(at, performance.now)의 클릭이 조작(box) 안에 떨어지면 버린다 */
export function swallow(ev: Event, at: number, box: Element | null) {
  if (performance.now() - at > 700 || !box?.contains(ev.target as Node)) return;
  ev.preventDefault();
  ev.stopPropagation();
}

/** 키보드로 옮긴 초점이 이 안에 있는가 */
export function keyFocusIn(box: Element | null) {
  const a = document.activeElement;
  if (!box || !a || !box.contains(a)) return false;
  try {
    return a.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** 한 줄을 넘기는 동안에만 세로 휠을 받아 쓴다. 양 끝, 트랙패드 가로 입력, 확대 동작은 브라우저가 처리한다. */
export function horizontalWheel(el: HTMLElement) {
  el.addEventListener('wheel', ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 2 || (ev.deltaY > 0 ? el.scrollLeft >= max - 1 : el.scrollLeft <= 1)) return;
    const unit = ev.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : ev.deltaMode === WheelEvent.DOM_DELTA_PAGE ? el.clientWidth : 1;
    const before = el.scrollLeft;
    el.scrollLeft += ev.deltaY * unit;
    if (el.scrollLeft !== before) ev.preventDefault();
  }, { passive: false });
}
