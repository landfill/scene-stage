// macOS WebKit은 기본 설정에서 Tab으로 버튼과 링크, 재생 위치 막대를 건너뛴다.
// 첫 Tab과 목록·포스터가 바뀐 뒤의 Tab에 새 조작만 문서 순서에 포함한다.
// 브라우저가 초점을 옮긴다. 선반 등에서 직접 정한 -1/0은 그대로 둔다.
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Tab' || ev.isComposing || ev.altKey || ev.metaKey || ev.ctrlKey) return;
  const controls = ':is(button, a[href], input[type="range"]):not([tabindex], [aria-hidden="true"])';
  for (const el of document.querySelectorAll<HTMLElement>(controls)) {
    el.tabIndex = 0;
  }
}, true);
