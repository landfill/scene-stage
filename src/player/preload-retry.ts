// WebKit은 modulepreload의 실패도 다음 문서까지 기억한다. 거리와 감상실 양쪽에서 쓰는
// 파일이 한 번 끊기면 사진 거리로 옮겨도 작품을 열 때 네트워크 요청을 생략하는 경우가 있다.
const failed = new Set<string>();
window.addEventListener('error', event => {
  const link = event.target;
  if (link instanceof HTMLLinkElement && link.rel === 'modulepreload'
    && link.href.startsWith(location.origin + '/assets/') && link.href.endsWith('.js')) {
    failed.add(link.href);
  }
}, true);

/** 직접 복구를 고른 경우에만 앞서 실패한 응답을 갱신한다. 새 문서로 넘어가는 동안 본문은 받지 않는다. */
export function refreshFailedPreloads() {
  for (const url of failed) {
    void fetch(url, { method: 'HEAD', mode: 'same-origin', cache: 'reload', keepalive: true }).catch(() => {});
  }
  failed.clear();
}
