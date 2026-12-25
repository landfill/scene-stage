// 거리 진입점: 불 켜는 막(loading.ts)을 먼저 띄우고 거리 번들(three.js와 main.ts)을 받는다.
// 글꼴과 스타일도 여기서 받아, 큰 번들을 받는 동안에도 막이 제 모습으로 보인다.
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import './style.css';
import '../tab-order';
import { recordPageview } from '../pageviews';
import { perf } from './perf';
// 거리가 쓰는 글자만 남긴 부분 글꼴: 불러오면 곧 등록하고 받기 시작한다(#102). 막(loading)보다 먼저
import './fonts';
import { loading } from './loading';

// 거리의 /play 링크도 처음에는 포스터가 열리고, 입장을 눌러야 감상실이 열린다.
recordPageview(location.pathname.replace(/\/play\/?$/, ''));
perf.start('bundle');
// 실제 거리에서 쓸 캔버스로 한 번만 확인한다. WebGL을 쓸 수 없으면 Three.js 없이 시작한다.
export const streetCanvas = document.createElement('canvas');
streetCanvas.id = 'view';
streetCanvas.className = 'view';
streetCanvas.setAttribute('aria-hidden', 'true');
function supportsStreet() {
  if (new URLSearchParams(location.search).get('view') === '2d') return false;
  try {
    return !!streetCanvas.getContext('webgl2', { powerPreference: 'high-performance', alpha: true, stencil: false });
  } catch {
    // 일부 브라우저에서는 그래픽 가속을 차단하면 null 대신 예외가 발생한다.
    return false;
  }
}
const accelerated = supportsStreet();
const hideHelp = () => document.getElementById('entry-help')?.remove();
if (accelerated) {
  hideHelp();
  loading.offerStill();
}
// 2D 들머리 사진은 이 길로 들어올 때만 번들과 함께 받는다. 3D 방문에서는 쓰지 않는다.
if (!accelerated && location.pathname === '/') {
  const photo = new Image();
  photo.fetchPriority = 'high';
  photo.src = matchMedia('(max-aspect-ratio:4/5)').matches ? '/street/opening-tall.webp' : '/street/opening.webp';
}
// 사진 거리에는 별도의 전환 버튼이 없다. 번들이 멈추면 HTML의 복구 링크를 계속 쓸 수 있어야 한다.
(accelerated ? import('./main') : import('./flat').finally(hideHelp)).catch((err) => {
  console.error(err);
  loading.fail('거리를 불러오지 못했습니다.');
});
