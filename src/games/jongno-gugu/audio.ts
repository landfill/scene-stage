// 음악과 비둘기 울음은 sound/ 에서 합성해 mp3 로 구운 음원, 짧은 효과음은 실시간 합성
import { CUE, SONG } from './sounds';
import type { Env } from './env';
type Src = AudioBufferSourceNode;
const MUS = .40;
export class Snd {
  c: AudioContext | null = null; out!: GainNode; private cp!: DynamicsCompressorNode; mus!: GainNode; nb!: AudioBuffer; on = true; buf: Record<string, AudioBuffer> = {};
  private lp!: BiquadFilterNode; private hot!: GainNode; private src: Src[] = []; private pos = 0; private last = 0; private rate = 1; private dip = 0; private h = -1; private want = false; private ready = false;
  private caf: { s: Src; g: GainNode } | null = null; private wantCaf = false; private cues = new Set<Src>(); private coos = 0; private lastCoo = '';
  constructor(private io: Env) {
    const get = (k: string) => fetch(`${io.base}${k}.mp3`, { signal: io.signal }).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(b => this.decode(b)).then(b => { this.buf[k] = b; });
    Promise.allSettled([get('music'), get('heat')]).then(() => { this.ready = true; this.run(); }); get('extra').then(() => this.cafe(this.wantCaf), () => 0);
    // 거리와 함께 쓰는 컨텍스트라 멈추지 않고 게임 소리만 줄인다
    document.addEventListener('visibilitychange', () => this.level(), { signal: io.signal });
  }
  /** 32kHz 로 풀어 휴대폰 메모리를 아낀다 */
  private decode(b: ArrayBuffer) { return new OfflineAudioContext(1, 1, 32000).decodeAudioData(b); }
  start() { if (this.io.signal.aborted) return; if (!this.c) { this.c = this.io.audio; this.wire(this.c); } void this.c.resume(); this.run(); if (this.wantCaf && !this.caf) this.cafe(true); }
  wire(c: BaseAudioContext) {
    const cp = this.cp = c.createDynamicsCompressor(); cp.threshold.value = -9; cp.ratio.value = 7; cp.knee.value = 8; cp.attack.value = .003; cp.release.value = .16; cp.connect(this.io.output); this.out = c.createGain(); this.out.gain.value = this.on ? 1.5 : 0; this.out.connect(cp);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 15000; this.lp.Q.value = .5; this.lp.connect(this.out); this.mus = c.createGain(); this.mus.gain.value = MUS; this.mus.connect(this.lp); this.hot = c.createGain(); this.hot.gain.value = 0; this.hot.connect(this.mus);
    const n = c.sampleRate; this.nb = c.createBuffer(1, n, n); const d = this.nb.getChannelData(0); let s = 1234567; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
  }
  mute(m: boolean) { this.on = !m; this.level(); }
  private level() { if (this.c) this.out.gain.setTargetAtTime(this.on && !document.hidden ? 1.5 : 0, this.c.currentTime, .02); }
  dispose() { this.want = this.wantCaf = false; for (const s of [...this.src, ...this.cues, ...(this.caf ? [this.caf.s] : [])]) try { s.stop(); } catch { /* 이미 끝난 소리 */ } this.src = []; this.cues.clear(); this.caf = null; if (this.c) { this.out.disconnect(); this.cp.disconnect(); this.c = null; } this.buf = {}; }
  private env(t: number, a: number, d: number, g: number, to: AudioNode) { const e = this.c!.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0008, t + a + d); e.connect(to); return e; }
  private osc(ty: OscillatorType, f0: number, f1: number, t: number, a: number, d: number, g: number, to: AudioNode = this.out) { const o = this.c!.createOscillator(); o.type = ty; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d); o.connect(this.env(t, a, d, g, to)); o.start(t); o.stop(t + a + d + .05); return o; }
  private noise(ty: BiquadFilterType, f0: number, f1: number, q: number, t: number, a: number, d: number, g: number, to: AudioNode = this.out) { const s = this.c!.createBufferSource(); s.buffer = this.nb; s.loop = true; const f = this.c!.createBiquadFilter(); f.type = ty; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d); s.connect(f); f.connect(this.env(t, a, d, g, to)); s.start(t, Math.random() * .8); s.stop(t + a + d + .05); }
  // ---------- 음원
  /** 음원 한 토막 재생. 음원이 아직 없으면 false */
  cue(k: string, g = 1, pan = 0, rate = 1): Src | false {
    const q = CUE[k], c = this.c; if (!c || !this.on || !this.buf.extra || !q) return false; const s = c.createBufferSource(); s.buffer = this.buf.extra; s.playbackRate.value = rate; const v = c.createGain(); v.gain.value = g; s.connect(v);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-.9, Math.min(.9, pan)); v.connect(p); p.connect(this.out); } else v.connect(this.out);
    s.start(c.currentTime + .005, q.t - .004, q.d + .06); this.cues.add(s); s.addEventListener('ended', () => this.cues.delete(s)); return s;
  }
  /** 비둘기 울음. gu: 구구구, ru: 구루루루, at: 덤벼들 때 */
  coo(k: 'gu' | 'ru' | 'at', g = 1, pan = 0, rate = 1) {
    if (this.coos > 2) return; const n = k === 'gu' ? 4 : 3; let i = Math.floor(Math.random() * n); if (k + i === this.lastCoo) i = (i + 1) % n; this.lastCoo = k + i; const s = this.cue(k + i, g * (k === 'at' ? .78 : .60), pan, rate * (.93 + Math.random() * .14)); if (s) { if (k === 'at' && g > 1 && this.src.length) { const t = this.c!.currentTime; this.mus.gain.setTargetAtTime(MUS * .5, t, .03); this.mus.gain.setTargetAtTime(MUS, t + .6, .12); } this.coos++; s.addEventListener('ended', () => this.coos--); }
  }
  // ---------- 배경음악
  music(on: boolean, fresh = false) { this.want = on; if (fresh) { this.halt(.02); this.pos = 0; this.dip = 0; this.cafe(false); for (const s of this.cues) try { s.stop(); } catch { /* */ } } if (on) this.run(); else this.halt(.05); }
  private run() {
    const c = this.c; if (!c || !this.want || !this.ready || this.src.length || !this.buf.music) return; const t = c.currentTime + .03; this.rate = 1; this.h = -1; this.mus.gain.cancelScheduledValues(t); this.mus.gain.setValueAtTime(MUS, t);
    for (const k of ['music', 'heat']) { if (!this.buf[k]) continue; const s = c.createBufferSource(); s.buffer = this.buf[k]; s.loop = true; s.loopStart = SONG.loop0; s.loopEnd = SONG.loop1; s.connect(k === 'heat' ? this.hot : this.mus); s.start(t, this.pos); this.src.push(s); } this.last = t;
  }
  private track() { const t = this.c!.currentTime, d = Math.max(0, t - this.last); if (d && this.src.length) { this.pos += d * this.src[0].playbackRate.value; this.last = t; while (this.pos >= SONG.loop1) this.pos -= SONG.loop1 - SONG.loop0; } return d; }
  private halt(f: number) { if (!this.c || !this.src.length) return; this.track(); const t = this.c.currentTime; this.mus.gain.cancelScheduledValues(t); this.mus.gain.setTargetAtTime(0, t, f / 3); for (const s of this.src) s.stop(t + f); this.src = []; }
  /** 도착: 음악이 테이프 늘어지듯 멈춘다 */
  cut() { const c = this.c; this.want = false; if (!c || !this.src.length) return; const t = c.currentTime; for (const s of this.src) { s.playbackRate.cancelScheduledValues(t); s.playbackRate.setValueAtTime(this.rate, t); s.playbackRate.linearRampToValueAtTime(.12, t + .42); s.stop(t + .5); } this.mus.gain.cancelScheduledValues(t); this.mus.gain.setTargetAtTime(0, t + .30, .05); this.src = []; if (this.on) { this.noise('bandpass', 700, 3400, 3, t + .02, .02, .09, .55); this.noise('bandpass', 3200, 500, 3, t + .15, .02, .16, .6); } }
  /** 맞았을 때 음악이 휘청한다 */
  hit(k = 1) { this.dip = Math.max(this.dip, k); }
  /** slow: 위를 볼 때 느려짐, combo: 연속으로 피한 수, hurry: 막판 빠르기 */
  tick(slow = 1, combo = 0, hurry = 1) {
    if (!this.c || !this.src.length) return; const d = this.track(), t = this.c.currentTime; this.dip *= Math.exp(-d * 5.5); const r = slow * hurry * (1 - .42 * this.dip); if (Math.abs(r - this.rate) > .004) { this.rate = r; for (const s of this.src) s.playbackRate.setTargetAtTime(r, t, .03); this.lp.frequency.setTargetAtTime(slow > .97 ? 15000 : 15000 * Math.pow(.09, (1 - slow) / .3), t, .05); }
    const h = Math.max(0, Math.min(1, (combo - 1) / 6)); if (h !== this.h) { this.h = h; this.hot.gain.setTargetAtTime(h, t, h ? .12 : .3); }
  }
  /** 다방 음악 (고르기 화면, 만남 장면) */
  cafe(on: boolean, g = .42, wait = 0) {
    this.wantCaf = on; const c = this.c; if (!c) return; if (!on) { if (this.caf) { this.caf.g.gain.cancelScheduledValues(c.currentTime); this.caf.g.gain.setTargetAtTime(0, c.currentTime, .06); this.caf.s.stop(c.currentTime + .4); this.caf = null; } return; }
    if (this.caf || !this.buf.extra) return; const q = CUE.cafe, s = c.createBufferSource(), v = c.createGain(); s.buffer = this.buf.extra; s.loop = true; s.loopStart = q.t + q.a!; s.loopEnd = q.t + q.a! + q.l!; const t = c.currentTime + wait; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + (wait ? 1.2 : .25)); s.connect(v); v.connect(this.out); s.start(t + .02, q.t); this.caf = { s, g: v };
  }
  /** 결말 음악 */
  end(k: 'win' | 'meh' | 'lose' | 'dirty') { this.cafe(false); if (this.cue(k, k === 'win' ? .62 : .7)) { this.cafe(true, .2, k === 'win' ? 4 : 3); return; } if (!this.c || !this.on) return; const t = this.c.currentTime; (k === 'win' ? [523, 659, 784, 1047] : [392, 370, 349, 294]).forEach((f, i) => this.osc('triangle', f, f * (k === 'win' ? 1 : .97), t + i * .2, .01, i === 3 ? .7 : .2, .2)); }
  // ---------- 짧은 효과음
  play(k: string, g = 1, n = 0) {
    if (!this.c || !this.on) return; const t = this.c.currentTime + .005;
    if (k === 'flap') for (let i = 0; i < 7; i++) this.noise('bandpass', 900 - i * 40, 320, 1.1, t + i * .062, .008, .045, .95 * g * (1 - i * .09));
    if (k === 'fall') this.osc('sine', 1500, 420, t, .02, 1.05, .11 * g);
    if (k === 'splat') { this.noise('lowpass', 2400, 220, .8, t, .002, .16, .9 * g); this.osc('sine', 190, 60, t, .003, .13, .5 * g); this.noise('bandpass', 3000, 900, 2, t + .05, .004, .09, .3 * g); if (g > .5) for (let i = 0; i < 4; i++) this.osc('sawtooth', 150 - i * 17, 78 - i * 9, t + .07 + i * .042, .004, .04, .16 * g); }
    if (k === 'dodge') this.noise('bandpass', 500, 2600, 1.6, t, .03, .15, .7 * g);
    // 연속으로 피할수록 한 계단씩 올라간다
    if (k === 'near') { const up = [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, Math.max(0, n - 1))]; [76, 81, 86].forEach((m, i) => { const f = 440 * Math.pow(2, (m + up - 69) / 12); this.osc('triangle', f, f, t + i * .05, .004, .15, .20 * g); this.osc('sine', f * 2, f * 2, t + i * .05, .002, .07, .06 * g); }); }
    if (k === 'bump') { this.osc('triangle', 180, 70, t, .003, .16, .55 * g); this.noise('lowpass', 900, 200, 1, t, .002, .08, .35 * g); }
    if (k === 'item') [784, 988, 1319, 1568].forEach((f, i) => this.osc('sine', f, f, t + i * .06, .004, .2, .18 * g));
    if (k === 'step') this.noise('lowpass', 520, 160, 1, t, .001, .04, .30 * g);
    if (k === 'bell') [[1568, 0], [1319, .22]].forEach(([f, a]) => { this.osc('sine', f, f, t + a, .003, .7, .16 * g); this.osc('sine', f * 2.76, f * 2.76, t + a, .002, .25, .05 * g); });
    // 웅얼웅얼 말소리: n>0 낮은 목소리, 글자 수만큼 길어진다
    if (k === 'talk') { const lo = n > 0, N = Math.min(15, Math.max(4, Math.round(Math.abs(n) * .5))); for (let i = 0; i < N; i++) { const b = (lo ? 165 : 300) * (1 + .22 * Math.sin(i * 2.3) + (i === N - 1 ? .18 : 0)), a = t + i * .078; this.osc('triangle', b, b * .9, a, .008, .055, .20 * g); this.osc('square', b * (i % 3 ? 3 : 4), b * 3, a, .006, .035, .030 * g); } }
    if (k === 'heel') for (let i = 0; i < 9; i++) { this.osc('triangle', 1500, 620, t + .1 + i * .33, .001, .035, .16 * (1 - i * .085)); this.noise('bandpass', 2600, 1400, 3, t + .1 + i * .33, .001, .02, .22 * (1 - i * .085)); }
    if (k === 'tick') this.osc('square', 1050, 1050, t, .001, .03, .07 * g);
  }
}
