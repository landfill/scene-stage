// 거리 진입점: 불 켜는 막(loading.ts)을 먼저 띄우고 거리 번들(three.js와 main.ts)을 받는다.
// 글꼴과 스타일도 여기서 받아, 큰 번들을 받는 동안에도 막이 제 모습으로 보인다.
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/gowun-dodum/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import './style.css';
import { perf } from './perf';
import { loading } from './loading';

perf.start('bundle');
import('./main').catch((err) => {
  console.error(err);
  loading.fail('거리를 불러오지 못했습니다. 새로고침해 주세요.');
});
