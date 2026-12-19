// 코드로만 만든 사운드 — Web Audio 합성 + OfflineAudioContext 선렌더
import song from './song.js';
import { dyn, renderAll } from './synth.js';
export { dyn };

export const SONG = song;
export const END = song.end;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ── 선렌더: 워커 하나가 곡 전체를 합성 → 마스터(리버브·정규화) ──
// head: 앞머리만 담긴 버퍼(이것만 있으면 재생을 시작할 수 있다), full: 곡 전체. 워커를 못 쓰면 메인 스레드에서 만든다
// 아카이브: cancel()로 합성 도중 꺼내도 워커를 끝낸다
// 곡 전체가 약 65 MiB다. 마지막으로 완성한 버퍼가 아직 살아 있을 때만
// 재입장에 쓴다. 합성 때마다 위상이 달라질 수 있어 다른 합성의 앞머리와 섞지 않는다.
let previous;
export function renderSong({ rate = 32000 } = {}) {
  const buffer = previous?.ref.deref();
  if (buffer?.sampleRate === rate) {
    return {
      head: Promise.resolve(buffer),
      full: Promise.resolve({ buffer, peak: previous.peak, synthMs: 0 }),
      cancel() {},
    };
  }
  let worker = null, cancelled = false;
  const t0 = performance.now();
  const mk = (L, R) => { const b = new AudioBuffer({ length: L.length, numberOfChannels: 2, sampleRate: rate }); b.copyToChannel(L, 0); b.copyToChannel(R, 1); return b; };
  let onHead, onFull, fail;
  const head = new Promise((r) => { onHead = r; });
  const full = new Promise((r, j) => { onFull = r; fail = j; });
  const done = (o) => {
    if (cancelled) return;
    const buffer = mk(o.L, o.R);
    if (typeof WeakRef !== 'undefined') previous = { ref: new WeakRef(buffer), peak: o.peak };
    onFull({ buffer, peak: o.peak, synthMs: Math.round(performance.now() - t0) });
  };
  const local = () => { if (!cancelled) renderAll(song, rate, dyn, (h) => !cancelled && onHead(mk(h.L, h.R))).then(done, fail); };
  try {
    const w = new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' });
    worker = w;
    w.onmessage = (e) => { const d = e.data; if (d.head) onHead(mk(d.L, d.R)); else { w.terminate(); done(d); } };
    w.onerror = () => { w.terminate(); local(); };
    w.postMessage({ rate });
  } catch (e) { local(); }
  const cancel = () => { cancelled = true; if (worker) worker.terminate(); };
  return { head, full, cancel };
}

// ── 재생기 ───────────────────────────────────────────────────
// 아카이브: 오디오 컨텍스트는 아카이브가 공유하는 것을 받고, 출력은 공통 출력단(output)으로 보낸다
export class Player {
  constructor(ctx, output) {
    this.shared = ctx; this.output = output;
    this.ctx = null; this.buffer = null; this.src = null; this.gain = null; this.full = false;
    this.t0 = 0; this.offset = 0; this.playing = false;
    this.analyser = null; this.fft = null; this.rms = 0;
  }
  setBuffer(b) { this.buffer = b; }
  // 곡 전체가 준비되면 앞머리 버퍼를 넘겨받는다. 재생 중이면 같은 위치에서 짧게 겹쳐 바꾼다(같은 소리라 이음매가 없다)
  upgrade(b) {
    this.buffer = b; this.full = true;
    if (!this.playing || !this.ctx) return;
    const old = this.src, og = this.gain, X = 0.06;
    const when = Math.max(this.ctx.currentTime + 0.12, this.t0);
    const g = this.source(when, when - this.t0);
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + X);
    if (old) {
      og.gain.setValueAtTime(1, when); og.gain.linearRampToValueAtTime(0, when + X);
      try { old.onended = null; old.stop(when + X + 0.02); } catch (e) { /* noop */ }
    }
  }
  source(when, from) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.buffer; s.connect(g); g.connect(this.analyser);
    s.start(when, from);
    this.src = s; this.gain = g;
    // 앞머리가 다 돌았는데 전체가 아직이면 시계는 계속 간다(전체가 오면 그 자리에서 이어진다)
    s.onended = () => { if (this.src === s && this.full) this.playing = false; };
    return g;
  }
  ensure() {
    if (this.ctx) return;
    this.ctx = this.shared;
    this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 512;
    this.fft = new Uint8Array(this.analyser.fftSize);
    this.analyser.connect(this.output);
  }
  unlock() {
    this.ensure();
    try { this.ctx.resume(); const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0); } catch (e) { /* noop */ }
  }
  async play(from = 0) {
    this.ensure();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.stop();
    this.t0 = this.ctx.currentTime + 0.06 - from;
    this.source(this.ctx.currentTime + 0.06, from);
    this.playing = true;
  }
  // 멈출 때 위치를 기억해 둔다(공유 컨텍스트라 suspend로 일시정지하지 않는다)
  stop() {
    if (this.playing) this.offset = this.time();
    if (this.src) { try { this.src.onended = null; this.src.stop(); } catch (e) { /* noop */ } this.src = null; }
    this.playing = false;
  }
  dispose() {
    this.stop();
    if (this.gain) this.gain.disconnect();
    if (this.analyser) this.analyser.disconnect();
    this.buffer = null;
  }
  time() {
    if (!this.ctx || !this.playing) return this.offset;
    const lat = (this.ctx.outputLatency || 0);
    return Math.max(0, this.ctx.currentTime - this.t0 - lat);
  }
  level() {
    if (!this.analyser || !this.playing) return 0;
    this.analyser.getByteTimeDomainData(this.fft);
    let s = 0;
    for (let i = 0; i < this.fft.length; i++) { const v = (this.fft[i] - 128) / 128; s += v * v; }
    const r = Math.sqrt(s / this.fft.length);
    this.rms += (r - this.rms) * 0.3;
    return this.rms;
  }
}

// ── 시각화용 악보 질의 ─────────────────────────────────────────
const sax = song.sax;
export function saxAt(t) {
  let lo = 0, hi = sax.length - 1, idx = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (sax[mid][0] <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
  if (idx < 0) return { on: false, idx: -1, next: sax[0], dyn: dyn(t), age: 99, dur: 0, pitch: 70, start: 0 };
  const n = sax[idx];
  const age = t - n[0];
  const on = age < n[1] + 0.05;
  return { on, idx, pitch: n[2], start: n[0], dur: n[1], age, prog: Math.min(1, age / n[1]), next: sax[idx + 1], prev: sax[idx - 1], dyn: dyn(t) };
}
export function saxActive(t) {
  const s = saxAt(t);
  return s.on;
}
export function rhodesAt(t) {
  const r = song.rhodes;
  for (let i = r.length - 1; i >= 0; i--) if (r[i][0] <= t) return t - r[i][0] < 1.2 ? { pitch: r[i][2], age: t - r[i][0] } : null;
  return null;
}
