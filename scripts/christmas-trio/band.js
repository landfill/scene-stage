// 음표 데이터(notes.json)를 그대로 연주해 녹음 한 벌을 만든다(브라우저의 OfflineAudioContext에서 돈다).
// 피아노는 Salamander 표본, 나머지 악기는 소리를 계산해 만든다. 실행은 scripts/render-christmas-trio.mjs
import notes from '../../src/works/christmas-trio/notes.json';

const RATE = 44100, LENGTH = 189.8, hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 20261225;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const CHUNK = 19, TAIL = 5;
/** t0초부터 CHUNK초 동안 시작하는 음을 연주한다. 채널 넷: 마른 소리 좌·우, 울림으로 보낼 소리 좌·우 */
async function chunk(t0, sound) {
  const ac = new OfflineAudioContext(4, Math.ceil((CHUNK + TAIL) * RATE), RATE), merge = ac.createChannelMerger(4);
  ac.destination.channelInterpretation = 'discrete';
  merge.connect(ac.destination);
  const into = (node, first) => { const split = ac.createChannelSplitter(2); node.connect(split); split.connect(merge, 0, first); split.connect(merge, 1, first + 1); };
  const held = (list) => list.filter((x) => x[0] >= t0 && x[0] < t0 + CHUNK).map(([on, off, ...rest]) => [on - t0, off - t0, ...rest]);
  const from = (list) => list.filter((x) => x[0] >= t0 && x[0] < t0 + CHUNK).map((x) => [x[0] - t0, ...x.slice(1)]);
  const bus = (gain, pan, send) => { const g = ac.createGain(), p = ac.createStereoPanner(), s = ac.createGain(); g.gain.value = gain; p.pan.value = pan; s.gain.value = send; g.connect(p); into(p, 0); into(p.connect(s), 2); return g; };
  const play = (buffer, at, to, gain, rate = 1) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(to); s.start(Math.max(0, at)); return [s, g]; };
  const mono = (seconds, f) => { const b = ac.createBuffer(1, Math.ceil(seconds * RATE), RATE), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f(i / RATE, i); return b; };

  // 피아노
  const piano = bus(1.85, -0.28, 0.3), keys = Object.keys(sound).map(Number);
  for (const [on, off, m, v] of held([...notes.rh, ...notes.lh])) {
    const near = keys.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)), tone = ac.createBiquadFilter();
    tone.type = 'lowpass'; tone.frequency.value = 900 + 9000 * (v / 127) ** 1.6 + hz(m); tone.connect(piano);
    const [s, g] = play(sound[near], on, tone, 0.12 + 1.05 * (v / 127) ** 1.5, 2 ** ((m - near) / 12));
    g.gain.setValueAtTime(g.gain.value, Math.max(0, off)); g.gain.setTargetAtTime(0, Math.max(0, off), 0.09); s.stop(off + 0.7);
  }
  // 비브라폰: 기음과 4배음, 두드리는 순간의 높은 배음, 회전판의 떨림
  const vibes = bus(0.29, 0.3, 0.42), fan = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
  fan.gain.value = 0.82; lfo.frequency.value = 4.6; depth.gain.value = 0.18; lfo.connect(depth).connect(fan.gain); lfo.start(); fan.connect(vibes);
  for (const [on, off, m, v] of held(notes.vib)) {
    const f = hz(m), a = (v / 100) ** 1.4, d = 2.6 * (349 / f) ** 0.5;
    for (const [k, amp, fall] of [[1, 1, d], [4, 0.2 * a + 0.05, d * 0.22], [10.1, 0.07 * a, 0.05]]) {
      if (f * k > 16000) continue;
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * k; g.gain.setValueAtTime(0, on); g.gain.linearRampToValueAtTime(a * amp, on + 0.003); g.gain.setTargetAtTime(0, on + 0.003, fall / 2.2); g.gain.setTargetAtTime(0, off + 0.12, 0.09); o.connect(g).connect(fan); o.start(on); o.stop(off + 0.9);
    }
    play(mono(0.02, (t) => (rnd() * 2 - 1) * Math.exp(-t / 0.003)), on, vibes, 0.05 * a);
  }
  // 더블베이스: 뜯은 줄(카플러스-스트롱)과 몸통의 울림
  const bass = bus(0.68, 0, 0.12), body = ac.createBiquadFilter(), top = ac.createBiquadFilter(), low = ac.createBiquadFilter();
  body.type = 'peaking'; body.frequency.value = 110; body.gain.value = 5; body.Q.value = 0.9; top.type = 'lowpass'; top.frequency.value = 1500; low.type = 'highpass'; low.frequency.value = 34; body.connect(top).connect(low).connect(bass);
  for (const [on, off, m, v] of held(notes.bass)) {
    const f = hz(m), n = RATE / f, len = off - on + 0.28, line = new Float32Array(Math.ceil(n) + 2), a = (v / 100) ** 1.2; let lp = 0;
    for (let i = 0; i < line.length; i++) { lp += (rnd() * 2 - 1 - lp) * (0.10 + 0.13 * a); line[i] = lp; } { const s = line.reduce((x, y) => x + y, 0) / line.length; let p = 0; for (let i = 0; i < line.length; i++) { line[i] -= s; p = Math.max(p, Math.abs(line[i])); } for (let i = 0; i < line.length; i++) line[i] /= p; }
    const L = Math.floor(n - 0.5), frac = n - 0.5 - L, C = (1 - frac) / (1 + frac), delay = new Float32Array(L); for (let i = 0; i < L; i++) delay[i] = line[i]; let w = 0, last = 0, x1 = 0, y1 = 0;
    const b = mono(len, (t) => { const x = delay[w], loss = 0.9972 * (t > off - on ? 0.93 : 1), y = loss * (0.5 * x + 0.5 * last); last = x; const ap = C * y + x1 - C * y1; x1 = y; y1 = ap; delay[w] = ap; w = (w + 1) % L; return x * Math.min(1, t / 0.004) * Math.min(1, (len - t) / 0.05); });
    play(b, on, body, 0.62 * a); play(mono(0.03, (t) => (rnd() * 2 - 1) * Math.exp(-t / 0.006)), on, body, 0.10 * a);
  }
  // 드럼
  const kit = bus(0.68, 0.16, 0.2), filt = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const noise = (fall, seconds) => mono(seconds, (t) => (rnd() * 2 - 1) * Math.exp(-t / fall)), metal = [1, 1.483, 1.932, 2.546, 2.63, 3.897, 4.61, 5.37];
  const ring = (base, fall, seconds) => mono(seconds, (t) => metal.reduce((s, k, i) => s + Math.sin(2 * Math.PI * base * k * t + i * 1.7) * Math.exp(-t / (fall / (1 + i * 0.22))), 0) / metal.length);
  const S = { ride: [noise(0.42, 1.6), ring(561, 0.75, 1.8)], crash: [noise(0.85, 3), ring(398, 1.2, 3)], hat: noise(0.028, 0.16), snare: noise(0.07, 0.34), tone: mono(0.2, (t) => Math.sin(2 * Math.PI * 186 * t) * Math.exp(-t / 0.045)), kick: mono(0.42, (t) => Math.sin(2 * Math.PI * (47 * t + 1.5 * (1 - Math.exp(-t / 0.028)))) * Math.exp(-t / 0.11)), rim: mono(0.08, (t) => (Math.sin(2 * Math.PI * 1720 * t) + 0.6 * Math.sin(2 * Math.PI * 2650 * t)) * Math.exp(-t / 0.011)) };
  const high = filt('highpass', 5200, 0.6, kit), air = filt('highpass', 7600, 0.7, kit), brush = filt('bandpass', 2600, 0.55, kit);
  for (const [on, m, v] of from(notes.drums)) {
    const a = (v / 100) ** 1.5;
    if (m === 51) { play(S.ride[0], on, high, 0.22 * a); play(S.ride[1], on, high, 0.42 * a); }
    else if (m === 49) { play(S.crash[0], on, high, 0.5 * a); play(S.crash[1], on, high, 0.4 * a); }
    else if (m === 44) play(S.hat, on, air, 0.55 * a);
    else if (m === 36) play(S.kick, on, kit, 0.95 * a);
    else if (m === 37) play(S.rim, on, kit, 0.30 * a);
    else { play(S.snare, on, brush, 1.1 * a); play(S.tone, on, kit, 0.22 * a); }
  }
  // 썰매방울: 작은 방울 여럿이 조금씩 어긋나게 울린다
  const sleigh = bus(0.58, -0.12, 0.35), jingles = Array.from({ length: 5 }, () => { const b = Array.from({ length: 14 }, () => [3600 + rnd() * 5600, rnd() * 0.045, 0.03 + rnd() * 0.07]); return mono(0.32, (t) => b.reduce((s, [f, d, k]) => s + (t > d ? Math.sin(2 * Math.PI * f * (t - d)) * Math.exp(-(t - d) / k) : 0), 0) / 7); });
  from(notes.sleigh).forEach(([on, v], i) => play(jingles[i % 5], on - 0.004, sleigh, 0.5 * (v / 80) ** 1.6));

  return ac.startRendering();
}

export async function render(samples) {
  const probe = new OfflineAudioContext(2, 1, RATE), sound = {};
  for (const k in samples) sound[k] = await probe.decodeAudioData(samples[k]);
  // 짧게 나눠 한꺼번에 연주하고 겹치는 꼬리를 더한다(한 번에 다 걸면 음이 많아 몇 분이 걸린다)
  const starts = Array.from({ length: Math.ceil(LENGTH / CHUNK) }, (_, i) => i * CHUNK), parts = await Promise.all(starts.map((t0) => chunk(t0, sound)));
  const n = Math.ceil(LENGTH * RATE), ac = new OfflineAudioContext(2, n, RATE), dry = ac.createBuffer(2, n, RATE), send = ac.createBuffer(2, n, RATE);
  parts.forEach((p, i) => { const at = Math.round(starts[i] * RATE); [dry, dry, send, send].forEach((b, c) => { const d = b.getChannelData(c % 2), x = p.getChannelData(c); for (let j = 0; j < x.length && at + j < n; j++) d[at + j] += x[j]; }); });
  const out = ac.createDynamicsCompressor();
  out.threshold.value = -14; out.ratio.value = 1.8; out.attack.value = 0.015; out.release.value = 0.25;
  out.connect(ac.destination);
  // 작은 방의 울림
  const ir = ac.createBuffer(2, RATE * 1.9, RATE);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / RATE, a = 0.18 + 0.5 * Math.min(1, t / 0.9); lp += (rnd() * 2 - 1 - lp) * (1 - a * 0.8); d[i] = t < 0.012 ? 0 : lp * Math.exp(-t / 0.36); } }
  const room = ac.createConvolver(), wet = ac.createGain(), a = ac.createBufferSource(), b = ac.createBufferSource();
  room.buffer = ir; wet.gain.value = 0.5; a.buffer = dry; b.buffer = send;
  a.connect(out); b.connect(room).connect(wet).connect(out); a.start(); b.start();
  const done = await ac.startRendering(), L = done.getChannelData(0), R = done.getChannelData(1), wav = new Int16Array(L.length * 2);
  let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const tail = RATE * 2.6; for (let i = 0; i < L.length; i++) { const g = (0.92 / peak) * Math.min(1, (L.length - i) / tail) * 32767; wav[i * 2] = L[i] * g; wav[i * 2 + 1] = R[i] * g; }
  return new Uint8Array(wav.buffer);
}
window.renderBand = async (samples) => { const bytes = await render(Object.fromEntries(Object.entries(samples).map(([k, b]) => [k, Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer]))); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
window.ready = true;
