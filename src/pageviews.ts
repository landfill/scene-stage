import { inject, pageview } from '@vercel/analytics';

// Vite 미리보기와 Vercel Preview도 production 빌드다. 서비스 도메인에서만 수집한다.
const enabled = import.meta.env.PROD && location.origin === 'https://artstreet.life';
let lastPath = '';

export function recordPageview(pathname = location.pathname) {
  if (!enabled) return;
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === lastPath) return;
  lastPath = path;
  pageview({ path });
}

if (enabled) {
  // 라우터가 확정한 경로만 보낸다. 검색어와 장면 시각은 통계에 남기지 않는다.
  inject({
    disableAutoTrack: true,
    beforeSend(event) {
      const url = new URL(event.url, location.origin);
      return { ...event, url: url.origin + url.pathname };
    },
  });
  addEventListener('pageshow', (event) => {
    // 뒤로·앞으로 가기 캐시에서 복원하면 진입점은 다시 실행되지 않는다.
    if (event.persisted && lastPath) pageview({ path: lastPath });
  });
}
