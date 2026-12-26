// 공연의 한 장면을 그림으로 찍는다(브라우저에서 돈다). 실행은 scripts/shoot-christmas-trio.mjs
import * as T from 'three';
import { createShow, CUT_TIMES, DURATION } from '../../src/works/christmas-trio/show.js';

const canvas = document.body.appendChild(document.createElement('canvas'));
const renderer = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
createShow(renderer, '/christmas-trio/', { samples: 4 }).then((show) => {
  /** camera가 없으면 그 시각의 자동 연출로 찍는다 */
  window.shoot = (t, w, h, camera) => {
    renderer.setSize(w, h, false);
    show.size(w, h);
    show.update(t);
    if (camera) { const c = show.camera; c.position.set(...camera.from); c.fov = camera.fov; c.aspect = w / h; c.lookAt(...camera.at); c.updateProjectionMatrix(); } else show.direct(t, w / h);
    show.render(t);
    return canvas.toDataURL('image/png').split(',')[1];
  };
  window.cuts = CUT_TIMES.map((a, i) => (a + (CUT_TIMES[i + 1] ?? DURATION - 3)) / 2);
  window.ready = true;
});
