// 오디오 합성을 별도 스레드에서 — 장면 빌드와 병렬로 돈다
import song from './song.js';
import { renderAll, dyn } from './synth.js';
self.onmessage = async (e) => {
  const r = await renderAll(song, e.data.rate, dyn, (h) => self.postMessage({ head: true, L: h.L, R: h.R }, [h.L.buffer, h.R.buffer]));
  self.postMessage({ L: r.L, R: r.R, peak: r.peak }, [r.L.buffer, r.R.buffer]);
};
