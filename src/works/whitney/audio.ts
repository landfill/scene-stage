import { END, MELODY_ON, MIDI_ON, SCORE, type Ev } from './score';
import type { Syl } from './score';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ─── 공유 리소스 (컨텍스트별 캐시) ───────────────────
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuf(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i] = (s / 4294967296) * 2 - 1;
    }
    noiseCache.set(ctx, b);
  }
  return b;
}
const irCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function impulse(ctx: BaseAudioContext): AudioBuffer {
  let b = irCache.get(ctx);
  if (b) return b;
  const len = Math.floor(ctx.sampleRate * 3.8);
  b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let s = 777 + c * 91;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const x = (s / 4294967296) * 2 - 1;
      const k = i / len;
      const a = 0.62 - 0.55 * Math.min(1, k * 1.6); // 꼬리로 갈수록 어두워짐
      lp += a * (x - lp);
      d[i] = lp * Math.pow(1 - k, 2.4) * (i < 900 ? i / 900 : 1);
    }
  }
  irCache.set(ctx, b);
  return b;
}

export interface Bus {
  piano: GainNode; strings: GainNode; voice: GainNode; bass: GainNode; perc: GainNode; fx: GainNode;
  out: GainNode;
  /** 도입부용: 리버브 전송을 거의 끈(건조한) 버스. 같은 컴프레서/리미터를 공유한다 */
  dry?: Bus;
  stopAmbient(fade: number): void;
}

export function createBus(ctx: BaseAudioContext, dest: AudioNode): Bus {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 20; comp.ratio.value = 3.2;
  comp.attack.value = 0.012; comp.release.value = 0.4;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.12;
  const out = ctx.createGain();
  out.gain.value = 0.8;
  comp.connect(limiter); limiter.connect(out); out.connect(dest);

  const pre = ctx.createDelay(0.2); pre.delayTime.value = 0.028;
  const conv = ctx.createConvolver(); conv.buffer = impulse(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.85;
  pre.connect(conv); conv.connect(wet); wet.connect(comp);

  const inst = (dry: number, send: number) => {
    const g = ctx.createGain();
    const d = ctx.createGain(); d.gain.value = dry; g.connect(d); d.connect(comp);
    const s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(pre);
    return g;
  };

  // 공기(룸톤): 아주 작은 필터드 노이즈
  const air = ctx.createBufferSource(); air.buffer = noiseBuf(ctx); air.loop = true;
  const airF = ctx.createBiquadFilter(); airF.type = 'lowpass'; airF.frequency.value = 380;
  const airG = ctx.createGain(); airG.gain.value = 0.014;
  air.connect(airF); airF.connect(airG); airG.connect(comp);
  air.start();

  // 도입부(INTRO_DRY_END 이전)는 울림을 거의 없앤다 (MIDI 모드 전용). 리버브 전송 0.02~, 건조음은 조금 올려 음량을 맞춘다.
  const dry: Bus | undefined = MIDI_ON ? {
    piano: inst(0.95, 0.015), strings: inst(0.6, 0.02), voice: inst(1.1, 0.02),
    bass: inst(0.8, 0), perc: inst(0.65, 0.01), fx: inst(0.5, 0.03),
    out, stopAmbient() {},
  } : undefined;

  return {
    dry,
    // 보컬이 주인공: 반주는 낮추고 보컬은 키운다 (측정: 밴드가 들어오면 보컬/반주 = 0.2~0.6 이라 묻혔음)
    // (채보 멜로디 ON 일 때만 적용. OFF 는 처음 튜닝한 자작 음악 밸런스)
    // (MIDI 모드는 멜로디가 피아노라 반주 균형이 다르다)
    piano: MIDI_ON ? inst(0.85, 0.32) : MELODY_ON ? inst(0.5, 0.28) : inst(0.9, 0.32),
    strings: MIDI_ON ? inst(0.5, 0.5) : MELODY_ON ? inst(0.3, 0.45) : inst(0.55, 0.5),
    voice: MIDI_ON ? inst(1.0, 0.6) : MELODY_ON ? inst(1.6, 0.6) : inst(0.75, 0.55),
    bass: MIDI_ON ? inst(0.8, 0.05) : MELODY_ON ? inst(0.5, 0.05) : inst(0.9, 0.05),
    perc: MIDI_ON ? inst(0.6, 0.22) : MELODY_ON ? inst(0.5, 0.22) : inst(0.9, 0.25),
    fx: MIDI_ON ? inst(0.4, 0.8) : MELODY_ON ? inst(0.3, 0.8) : inst(0.5, 0.9),
    out,
    stopAmbient(fade: number) {
      airG.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
      air.stop(ctx.currentTime + fade + 0.2);
    },
  };
}

// ─── 악기들 ────────────────────────────────────────
function env(ctx: BaseAudioContext, g: GainNode, t: number, peak: number, a: number, hold: number, rel: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.setTargetAtTime(0.0001, t + a + hold, rel / 3.2);
}

const pianoWaves = new WeakMap<BaseAudioContext, PeriodicWave>();
function pianoWave(ctx: BaseAudioContext) {
  let w = pianoWaves.get(ctx);
  if (!w) {
    const n = 14;
    const re = new Float32Array(n); const im = new Float32Array(n);
    const amps = [0, 1, 0.5, 0.34, 0.18, 0.12, 0.07, 0.05, 0.03, 0.02, 0.015, 0.01, 0.006, 0.004];
    for (let i = 1; i < n; i++) im[i] = amps[i];
    w = ctx.createPeriodicWave(re, im);
    pianoWaves.set(ctx, w);
  }
  return w;
}

function piano(ctx: BaseAudioContext, bus: Bus, t: number, midi: number, dur: number, vel: number) {
  const f = mtof(midi);
  const decay = Math.max(1.3, Math.min(6.5, 7.5 - (midi - 36) * 0.07)) * (0.7 + Math.min(dur, 3) * 0.15);
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
  const top = Math.min(9000, f * (4 + vel * 7));
  lp.frequency.setValueAtTime(top, t);
  lp.frequency.setTargetAtTime(Math.max(f * 1.6, 500), t + 0.02, 0.5 + decay * 0.12);
  for (const det of [-3, 3.5]) {
    const o = ctx.createOscillator();
    o.setPeriodicWave(pianoWave(ctx));
    o.frequency.value = f; o.detune.value = det;
    o.connect(lp);
    o.start(t); o.stop(t + decay + 0.6);
  }
  lp.connect(g);
  const peak = 0.34 * vel;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.004);
  g.gain.setTargetAtTime(peak * 0.42, t + 0.01, 0.16 + decay * 0.03);
  g.gain.setTargetAtTime(0.0001, t + Math.max(dur, 0.35), decay * 0.32);
  g.connect(bus.piano);
  // 해머 소리
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(5000, f * 3); nf.Q.value = 0.9;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.05 * vel, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  n.connect(nf); nf.connect(ng); ng.connect(bus.piano);
  n.start(t, Math.random() * 1.5, 0.08);
}

function strings(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, midis: number[], vel: number, att = 1.2) {
  const lfo = ctx.createOscillator(); lfo.frequency.value = 5.1;
  const lfoG = ctx.createGain(); lfoG.gain.value = 5;
  lfo.connect(lfoG);
  lfo.start(t); lfo.stop(t + dur + 2.5);
  for (const m of midis) {
    const f = mtof(m);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.linearRampToValueAtTime(1500 + vel * 900, t + Math.max(att, dur * 0.5));
    lp.Q.value = 0.5;
    const g = ctx.createGain();
    env(ctx, g, t, 0.05 * vel, att, Math.max(0, dur - att), Math.min(1.7, 0.4 + att));
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = f; o.detune.value = det;
      lfoG.connect(o.detune);
      o.connect(lp); o.start(t); o.stop(t + dur + 2.5);
    }
    lp.connect(g); g.connect(bus.strings);
  }
}

function bass(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, midi: number, vel: number) {
  const f = mtof(midi);
  const g = ctx.createGain();
  env(ctx, g, t, 0.34 * vel, 0.04, dur * 0.7, 0.6);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
  const g2 = ctx.createGain(); g2.gain.value = 0.18;
  o.connect(g); o2.connect(g2); g2.connect(g);
  if (midi < 40) {
    // 아주 낮은 음은 작은 스피커에서 안 들리므로 배음(톱니 → 저역통과)을 얹는다
    const o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = f * 2;
    const lp3 = ctx.createBiquadFilter(); lp3.type = 'lowpass'; lp3.frequency.value = 420;
    const g3 = ctx.createGain(); g3.gain.value = 0.16;
    o3.connect(lp3); lp3.connect(g3); g3.connect(g);
    o3.start(t); o3.stop(t + dur + 1);
  }
  g.connect(bus.bass);
  o.start(t); o2.start(t); o.stop(t + dur + 1); o2.stop(t + dur + 1);
}

function drone(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, midis: number[], vel: number) {
  for (const m of midis) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(m);
    const g = ctx.createGain(); env(ctx, g, t, 0.05 * vel, 2.5, dur - 2, 3);
    o.connect(g); g.connect(bus.strings);
    o.start(t); o.stop(t + dur + 4);
  }
}

// 워드리스 보컬: 톱니파 + 포먼트 밴드패스 + 비브라토 + 숨소리
const VOWELS = [
  [800, 1200, 2800], // a
  [520, 950, 2600],  // o
  [600, 1750, 2600], // e
  [380, 850, 2500],  // u
];
function voiceLegacy(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, midi: number, vel: number, vowel: number, prev?: number) {
  const f = mtof(midi);
  const g = ctx.createGain();
  const a = Math.min(0.14, dur * 0.3);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16 * vel, t + a);
  g.gain.setTargetAtTime(0.13 * vel, t + a, 0.5);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.14);

  const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2 + Math.random() * 0.4;
  const lfoG = ctx.createGain();
  lfoG.gain.setValueAtTime(0, t);
  lfoG.gain.setValueAtTime(0, t + 0.3);
  lfoG.gain.linearRampToValueAtTime(20, t + Math.min(1.2, dur));
  lfo.connect(lfoG);
  lfo.start(t); lfo.stop(t + dur + 0.8);

  const src = ctx.createGain(); src.gain.value = 1;
  for (const det of [-5, 6]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    if (prev !== undefined && Math.abs(prev - midi) < 12) {
      o.frequency.setValueAtTime(mtof(prev + (midi > prev ? 0.3 : -0.3)), t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
    } else {
      o.frequency.setValueAtTime(f * 0.97, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    }
    o.detune.value = det;
    lfoG.connect(o.detune);
    o.connect(src);
    o.start(t); o.stop(t + dur + 0.8);
  }
  const v0 = VOWELS[vowel % 4];
  const v1 = VOWELS[(vowel + 1) % 4];
  const gains = [1, 0.55, 0.28];
  const qs = [7, 10, 12];
  v0.forEach((F, i) => {
    const f0 = i === 0 ? Math.min(1300, Math.max(F, f * 1.02)) : F;
    const f1 = i === 0 ? Math.min(1300, Math.max(v1[i], f * 1.02)) : v1[i];
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = qs[i];
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.setTargetAtTime(f1, t + dur * 0.55, 0.25);
    const bg = ctx.createGain(); bg.gain.value = gains[i] * 1.6;
    src.connect(bp); bp.connect(bg); bg.connect(g);
  });
  // 숨소리
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3200; nf.Q.value = 0.6;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.05 * vel, t); ng.gain.setTargetAtTime(0.012 * vel, t + 0.1, 0.2);
  ng.gain.setTargetAtTime(0.0001, t + dur, 0.1);
  n.connect(nf); nf.connect(ng); ng.connect(g);
  n.start(t, Math.random() * 1.2, dur + 0.5);
  g.connect(bus.voice);
}

// ─── 가사를 발음하는 합성 보컬 (성문 파형 + 포먼트 + 자음 소음) ───────────────────
// 모음: 여성 가창 평균 포먼트(F1~F3). 이중모음은 음 끝 무렵에 두 번째 모음으로 전이한다.
const FVOW: Record<string, number[]> = {
  i: [310, 2790, 3310], I: [430, 2480, 3070], E: [610, 2330, 2990], ae: [860, 2050, 2850], A: [850, 1220, 2810],
  O: [590, 880, 2540], U: [470, 1160, 2680], u: [370, 950, 2670], V: [760, 1400, 2780], '@': [500, 1500, 2700],
  hum: [300, 1100, 2500],
};
const DIPH: Record<string, [string, string]> = { ei: ['E', 'I'], ai: ['A', 'I'], ou: ['O', 'u'], au: ['ae', 'U'], oi: ['O', 'I'] };
interface Cons { k: 'stop' | 'fric' | 'aff' | 'nasal' | 'liq'; v: boolean; f: number; q: number; d: number; F?: number[] }
const CONS: Record<string, Cons> = {
  p: { k: 'stop', v: false, f: 1200, q: 0.8, d: 0.05 }, b: { k: 'stop', v: true, f: 900, q: 0.8, d: 0.04 },
  t: { k: 'stop', v: false, f: 4500, q: 0.9, d: 0.05 }, d: { k: 'stop', v: true, f: 3200, q: 0.9, d: 0.04 },
  k: { k: 'stop', v: false, f: 2300, q: 0.9, d: 0.055 }, g: { k: 'stop', v: true, f: 1700, q: 0.9, d: 0.045 },
  f: { k: 'fric', v: false, f: 5500, q: 0.5, d: 0.08 }, v: { k: 'fric', v: true, f: 5000, q: 0.5, d: 0.06 },
  s: { k: 'fric', v: false, f: 7000, q: 1.6, d: 0.09 }, z: { k: 'fric', v: true, f: 6500, q: 1.4, d: 0.07 },
  sh: { k: 'fric', v: false, f: 3300, q: 1.1, d: 0.09 }, zh: { k: 'fric', v: true, f: 3000, q: 1.1, d: 0.07 },
  th: { k: 'fric', v: false, f: 6500, q: 0.4, d: 0.06 }, dh: { k: 'fric', v: true, f: 5000, q: 0.5, d: 0.04 },
  h: { k: 'fric', v: false, f: 1800, q: 0.5, d: 0.06 },
  ch: { k: 'aff', v: false, f: 3300, q: 1.1, d: 0.08 }, j: { k: 'aff', v: true, f: 3000, q: 1.1, d: 0.07 },
  m: { k: 'nasal', v: true, f: 0, q: 0, d: 0.07, F: [260, 1100, 2400] }, n: { k: 'nasal', v: true, f: 0, q: 0, d: 0.07, F: [260, 1600, 2600] },
  ng: { k: 'nasal', v: true, f: 0, q: 0, d: 0.07, F: [260, 2000, 2700] },
  l: { k: 'liq', v: true, f: 0, q: 0, d: 0.06, F: [400, 1000, 2600] }, r: { k: 'liq', v: true, f: 0, q: 0, d: 0.06, F: [420, 1300, 1650] },
  w: { k: 'liq', v: true, f: 0, q: 0, d: 0.06, F: [300, 700, 2500] }, y: { k: 'liq', v: true, f: 0, q: 0, d: 0.06, F: [290, 2250, 3050] },
};
// 모음별 음량 보정 (오프라인 렌더로 측정한 차이를 상쇄)
const VGAIN: Record<string, number> = { ei: 1.8, V: 1.8, i: 0.6, u: 0.6, hum: 0.6, E: 1.2 };
const glottalWaves = new WeakMap<BaseAudioContext, PeriodicWave>();
function glottal(ctx: BaseAudioContext): PeriodicWave {
  let w = glottalWaves.get(ctx);
  if (!w) {
    const n = 48;
    const re = new Float32Array(n); const im = new Float32Array(n);
    for (let i = 1; i < n; i++) im[i] = 1 / Math.pow(i, 1.5); // 톱니파(1/n)보다 부드러운 성문 스펙트럼
    w = ctx.createPeriodicWave(re, im);
    glottalWaves.set(ctx, w);
  }
  return w;
}
function noiseHit(ctx: BaseAudioContext, dest: AudioNode, t: number, dur: number, f: number, q: number, peak: number) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.min(0.012, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(fl); fl.connect(g); g.connect(dest);
  n.start(t, Math.random() * 1.5, dur + 0.05);
}
/** 무성/유성 자음의 소음 성분. 파열음은 폐쇄 후 버스트 + 기식. */
function consonantNoise(ctx: BaseAudioContext, bus: Bus, t: number, c: Cons, vel: number) {
  if (c.k === 'stop') {
    noiseHit(ctx, bus.voice, t + c.d * 0.45, c.d * 0.55, c.f, c.q, 0.26 * vel);
    if (!c.v) noiseHit(ctx, bus.voice, t + c.d * 0.6, c.d * 0.9, c.f * 0.6, 0.5, 0.08 * vel);
  } else if (c.k === 'aff') {
    noiseHit(ctx, bus.voice, t, c.d, c.f, c.q, 0.22 * vel);
  } else if (c.k === 'fric') {
    noiseHit(ctx, bus.voice, t, c.d, c.f, c.q, (c.v ? 0.12 : 0.2) * vel);
  }
}

function voice(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, midi: number, vel: number, vowel: number, prev?: number, syl?: Syl) {
  if (!syl) return voiceLegacy(ctx, bus, t, dur, midi, vel, vowel, prev);
  const f = mtof(midi);
  const e = t + dur;
  const [va, vb] = DIPH[syl.v] ?? [syl.v, syl.v];
  const Fa = FVOW[va] ?? FVOW['@'];
  const Fb = FVOW[vb] ?? Fa;
  const tune = (F: number[]) => [Math.min(1300, Math.max(F[0], f * 1.02)), F[1], F[2]];
  const A = tune(Fa), B = tune(Fb);

  // 온셋 자음 타이밍 (박자 앞에 놓인다)
  const on = syl.on.map((k) => CONS[k]).filter(Boolean);
  const scale = Math.min(1, 0.17 / Math.max(0.001, on.reduce((s, c) => s + c.d, 0)));
  const onT: number[] = new Array(on.length);
  let cur = t;
  for (let i = on.length - 1; i >= 0; i--) { cur -= on[i].d * scale; onT[i] = cur; }
  let vs = t; // 유성음 시작 시각
  let startF: number[] | null = null;
  for (let i = 0; i < on.length; i++) {
    const c = on[i];
    if (c.k === 'nasal' || c.k === 'liq') { if (onT[i] < vs) vs = onT[i]; startF = c.F!; break; }
    if (c.v && onT[i] < vs) vs = onT[i];
  }
  const sonorantLead = startF !== null;

  const peak = 0.18 * vel * (VGAIN[syl.v] ?? 1);
  const g = ctx.createGain();
  const codas = syl.co.map((k) => CONS[k]).filter(Boolean);
  const codaSon = codas.length && (codas[0].k === 'nasal' || codas[0].k === 'liq') ? codas[0] : null;
  g.gain.setValueAtTime(0.0001, vs - 0.01);
  if (vs < t) g.gain.linearRampToValueAtTime(peak * (sonorantLead ? 0.55 : 0.25), vs + 0.015);
  g.gain.linearRampToValueAtTime(peak, t + 0.05);
  g.gain.setTargetAtTime(peak * 0.82, t + 0.05, 0.4);
  if (codaSon) g.gain.setTargetAtTime(peak * 0.5, e - 0.1, 0.03);
  g.gain.setTargetAtTime(0.0001, codaSon ? e - 0.01 : codas.length ? e - 0.02 : e, codaSon ? 0.06 : 0.1);

  // 비브라토 (지연 후 서서히)
  const lfo = ctx.createOscillator(); lfo.frequency.value = 5.3 + Math.random() * 0.3;
  const lfoG = ctx.createGain();
  lfoG.gain.setValueAtTime(0, vs);
  lfoG.gain.setValueAtTime(0, t + 0.28);
  lfoG.gain.linearRampToValueAtTime(22, t + Math.min(1.1, Math.max(0.4, dur)));
  lfo.connect(lfoG);
  lfo.start(vs); lfo.stop(e + 0.6);

  // 성문 음원
  const src = ctx.createGain();
  for (const det of [-4, 5]) {
    const o = ctx.createOscillator();
    o.setPeriodicWave(glottal(ctx));
    if (prev !== undefined && Math.abs(prev - midi) < 12) {
      o.frequency.setValueAtTime(mtof(prev + (midi > prev ? 0.3 : -0.3)), vs);
      o.frequency.exponentialRampToValueAtTime(f, Math.max(vs + 0.02, t + 0.08));
    } else {
      o.frequency.setValueAtTime(f * 0.97, vs);
      o.frequency.exponentialRampToValueAtTime(f, Math.max(vs + 0.02, t + 0.06));
    }
    o.detune.value = det;
    lfoG.connect(o.detune);
    o.connect(src);
    o.start(vs); o.stop(e + 0.6);
  }

  // 포먼트 필터 (F1~F3) + 고정 F4 + 가수의 포먼트(2.9kHz 부근)
  const gains = [1, 0.6, 0.3];
  const qs = [7, 10, 12];
  const diph = va !== vb;
  A.forEach((F, i) => {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = qs[i];
    if (startF) { bp.frequency.setValueAtTime(startF[i], vs); bp.frequency.linearRampToValueAtTime(F, t + 0.07); }
    else bp.frequency.setValueAtTime(F, vs);
    if (diph) {
      const hold = t + dur * 0.62;
      bp.frequency.setValueAtTime(F, Math.max(hold, t + 0.08));
      bp.frequency.linearRampToValueAtTime(B[i], Math.max(hold + 0.05, e - 0.03));
    }
    if (codaSon) {
      const from = diph ? B[i] : F;
      bp.frequency.setValueAtTime(from, Math.max(e - 0.12, t + 0.09));
      bp.frequency.linearRampToValueAtTime(codaSon.F![i], e - 0.03);
    }
    const bg = ctx.createGain(); bg.gain.value = gains[i] * 1.6;
    src.connect(bp); bp.connect(bg); bg.connect(g);
  });
  const f4 = ctx.createBiquadFilter(); f4.type = 'bandpass'; f4.frequency.value = 3600; f4.Q.value = 12;
  const f4g = ctx.createGain(); f4g.gain.value = 0.16; src.connect(f4); f4.connect(f4g); f4g.connect(g);
  const sf = ctx.createBiquadFilter(); sf.type = 'peaking'; sf.frequency.value = 2900; sf.Q.value = 4; sf.gain.value = 6;
  g.connect(sf);

  // 숨소리
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3200; nf.Q.value = 0.6;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.045 * vel, vs); ng.gain.setTargetAtTime(0.01 * vel, t + 0.1, 0.2);
  ng.gain.setTargetAtTime(0.0001, e, 0.1);
  n.connect(nf); nf.connect(ng); ng.connect(g);
  n.start(vs, Math.random() * 1.2, dur + 0.7);
  sf.connect(bus.voice);

  // 자음 소음 (온셋 → 코다)
  on.forEach((c, i) => consonantNoise(ctx, bus, onT[i], c, vel));
  let ct = e - 0.015;
  for (const c of codas) {
    if (c.k === 'nasal' || c.k === 'liq') continue;
    consonantNoise(ctx, bus, ct, c, vel);
    ct += c.d * 0.85;
  }
}

function kick(ctx: BaseAudioContext, bus: Bus, t: number, vel: number) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.7 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  o.connect(g); g.connect(bus.perc);
  o.start(t); o.stop(t + 0.5);
}
function snare(ctx: BaseAudioContext, bus: Bus, t: number, vel: number) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.32 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  n.connect(f); f.connect(g); g.connect(bus.perc); n.start(t, Math.random(), 0.4);
  const o = ctx.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.12);
  const og = ctx.createGain(); og.gain.setValueAtTime(0.18 * vel, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(og); og.connect(bus.perc); o.start(t); o.stop(t + 0.25);
}
function shaker(ctx: BaseAudioContext, bus: Bus, t: number, vel: number) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.07 * vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  n.connect(f); f.connect(g); g.connect(bus.perc); n.start(t, Math.random(), 0.12);
}
function crash(ctx: BaseAudioContext, bus: Bus, t: number, dur: number, vel: number) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx); n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.5;
  const g = ctx.createGain();
  if (dur < 4.5) {
    // 스웰 (상승)
    f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(9000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * vel, t + dur * 0.97);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
  } else {
    f.frequency.setValueAtTime(7000, t); f.frequency.exponentialRampToValueAtTime(3200, t + dur);
    g.gain.setValueAtTime(0.13 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  n.connect(f); f.connect(g); g.connect(bus.fx);
  n.start(t, 0); n.stop(t + dur + 0.4);
}
function tom(ctx: BaseAudioContext, bus: Bus, t: number, vel: number, pitch = 1) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(110 * pitch, t); o.frequency.exponentialRampToValueAtTime(70 * pitch, t + 0.25);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.4 * vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(g); g.connect(bus.perc); o.start(t); o.stop(t + 0.6);
}

// ─── 풍부한 편곡용 악기 (MIDI 다른 트랙) ─────────────
/** 기타류: 톱니+삼각 → 저역통과가 빠르게 닫히는 플럭 */
function pluck(ctx: BaseAudioContext, bus: Bus, t: number, midi: number, dur: number, vel: number, tim: number) {
  const f = mtof(midi);
  const life = Math.min(2.6, Math.max(0.5, dur * 0.9 + 0.35));
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.1;
  lp.frequency.setValueAtTime(Math.min(7000, f * (tim === 0 ? 9 : 5) * (0.6 + vel)), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.8), t + life * 0.6);
  const g = ctx.createGain();
  const peak = 0.17 * vel;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004);
  g.gain.setTargetAtTime(peak * 0.25, t + 0.01, life * 0.22);
  g.gain.setTargetAtTime(0.0001, t + Math.max(dur, 0.25), 0.12);
  for (const [type, det, a] of [['sawtooth', -4, 0.6], ['triangle', 5, 0.7]] as const) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
    const og = ctx.createGain(); og.gain.value = a;
    o.connect(og); og.connect(lp); o.start(t); o.stop(t + life + dur + 0.6);
  }
  lp.connect(g); g.connect(bus.piano);
}

/** 전기 피아노: 사인 + 종소리 같은 배음(빨리 사라짐) + 트레몰로 */
function epiano(ctx: BaseAudioContext, bus: Bus, t: number, midi: number, dur: number, vel: number) {
  const f = mtof(midi);
  const g = ctx.createGain();
  const peak = 0.2 * vel;
  const rel = Math.max(dur, 0.3);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.006);
  g.gain.setTargetAtTime(peak * 0.5, t + 0.01, 0.35 + Math.min(1.5, dur) * 0.3);
  g.gain.setTargetAtTime(0.0001, t + rel, 0.22);
  const trem = ctx.createGain(); trem.gain.value = 0.9;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 4.6;
  const lfg = ctx.createGain(); lfg.gain.value = 0.1;
  lfo.connect(lfg); lfg.connect(trem.gain); lfo.start(t); lfo.stop(t + rel + 1.5);
  for (const [r, a, d] of [[1, 1, 3], [2, 0.22, 1.2], [7.1, 0.16 * vel, 0.14]] as const) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const og = ctx.createGain(); og.gain.setValueAtTime(a, t);
    if (r > 3) og.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(og); og.connect(g); o.start(t); o.stop(t + rel + 1.5);
  }
  g.connect(trem); trem.connect(bus.piano);
}

/** 리드 (0 바이올린, 1 색소폰, 2 찬앵/오버드라이브 기타): 톱니파 + 비브라토 + 포먼트 */
function lead(ctx: BaseAudioContext, bus: Bus, t: number, midi: number, dur: number, vel: number, tim: number) {
  const f = mtof(midi);
  const g = ctx.createGain();
  const att = tim === 1 ? 0.06 : tim === 0 ? 0.09 : 0.03;
  const peak = (tim === 1 ? 0.13 : tim === 0 ? 0.09 : 0.08) * vel;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + att);
  g.gain.setTargetAtTime(peak * 0.8, t + att, 0.4);
  g.gain.setTargetAtTime(0.0001, t + Math.max(dur, att + 0.05), 0.13);
  const lfo = ctx.createOscillator(); lfo.frequency.value = tim === 1 ? 5.0 : 5.6;
  const lg = ctx.createGain();
  lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(tim === 2 ? 4 : 14, t + Math.min(0.8, dur * 0.7 + 0.1));
  lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + 0.8);
  const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.Q.value = tim === 1 ? 1.6 : 0.8;
  sf.frequency.value = tim === 1 ? Math.min(2200, Math.max(700, f * 2.5)) : Math.min(3800, f * 4);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = tim === 2 ? 2600 : 4200;
  for (const det of tim === 1 ? [0] : [-6, 6]) {
    const o = ctx.createOscillator(); o.type = tim === 1 ? 'square' : 'sawtooth';
    o.frequency.value = f; o.detune.value = det; lg.connect(o.detune);
    o.connect(sf); o.start(t); o.stop(t + dur + 0.8);
  }
  // 소량의 바디(필터 없는 톱니) 로 음정감 유지
  const b = ctx.createOscillator(); b.type = 'triangle'; b.frequency.value = f; lg.connect(b.detune);
  const bg = ctx.createGain(); bg.gain.value = 0.5; b.connect(bg); bg.connect(lp);
  b.start(t); b.stop(t + dur + 0.8);
  sf.connect(lp); lp.connect(g); g.connect(bus.strings);
  // 숨소리 (색소폰)
  if (tim === 1) {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3000; nf.Q.value = 0.7;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.03 * vel, t); ng.gain.setTargetAtTime(0.008 * vel, t + 0.05, 0.2);
    ng.gain.setTargetAtTime(0.0001, t + dur, 0.1);
    n.connect(nf); nf.connect(ng); ng.connect(bus.strings);
    n.start(t, Math.random() * 1.2, dur + 0.5);
  }
}

function hat(ctx: BaseAudioContext, bus: Bus, t: number, vel: number, open: boolean) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7200;
  const g = ctx.createGain(); const d = open ? 0.28 : 0.05;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.08 * vel, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  n.connect(f); f.connect(g); g.connect(bus.perc); n.start(t, Math.random(), d + 0.05);
}
function ride(ctx: BaseAudioContext, bus: Bus, t: number, vel: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06 * vel, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  g.connect(bus.fx);
  for (const r of [1, 1.47, 1.98, 2.53]) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 5200 * r;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 8000; bp.Q.value = 0.8;
    const og = ctx.createGain(); og.gain.value = 0.25;
    o.connect(bp); bp.connect(og); og.connect(g); o.start(t); o.stop(t + 1.5);
  }
  const n = ctx.createBufferSource(); n.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  n.connect(f); f.connect(ng); ng.connect(g); n.start(t, Math.random(), 0.6);
}
function chime(ctx: BaseAudioContext, bus: Bus, t: number, midi: number, vel: number) {
  const f = mtof(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09 * vel, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  g.connect(bus.fx);
  for (const [r, a] of [[1, 1], [2.76, 0.28], [5.4, 0.1]] as const) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(g);
    o.start(t); o.stop(t + 3.4);
  }
}

/** 이 시각(영상 초) 이전의 소리는 울림 없이 건조하게 연주한다 */
export const INTRO_DRY_END = 44.5; // 채보(melody.json) 도입부가 끝나고 MIDI 멜로디가 시작되기 직전

export function playEvent(ctx: BaseAudioContext, busFull: Bus, ev: Ev, when: number, dur = ev.dur) {
  const bus = busFull.dry && ev.t < INTRO_DRY_END ? busFull.dry : busFull;
  const m = ev.midi ?? [];
  switch (ev.kind) {
    case 'piano': piano(ctx, bus, when, m[0], dur, ev.vel); break;
    case 'strings': strings(ctx, bus, when, dur, m, ev.vel, ev.att); break;
    case 'bass': bass(ctx, bus, when, dur, m[0], ev.vel); break;
    case 'drone': drone(ctx, bus, when, dur, m, ev.vel); break;
    case 'voice': voice(ctx, bus, when, dur, m[0], ev.vel, ev.vowel ?? 0, ev.prev, ev.syl); break;
    case 'kick': kick(ctx, bus, when, ev.vel); break;
    case 'snare': snare(ctx, bus, when, ev.vel); break;
    case 'shaker': shaker(ctx, bus, when, ev.vel); break;
    case 'crash': crash(ctx, bus, when, dur, ev.vel); break;
    case 'tom': tom(ctx, bus, when, ev.vel, m[0] ? mtof(m[0]) / 110 : 1); break;
    case 'pluck': pluck(ctx, bus, when, m[0], dur, ev.vel, ev.tim ?? 0); break;
    case 'epiano': epiano(ctx, bus, when, m[0], dur, ev.vel); break;
    case 'lead': lead(ctx, bus, when, m[0], dur, ev.vel, ev.tim ?? 0); break;
    case 'hat': hat(ctx, bus, when, ev.vel, ev.tim === 1); break;
    case 'ride': ride(ctx, bus, when, ev.vel); break;
    case 'chime': chime(ctx, bus, when, m[0], ev.vel); break;
  }
}

// ─── 플레이어 (실시간 룩어헤드 스케줄러) ─────────────
// 아카이브: 새 AudioContext 대신 아카이브의 공유 컨텍스트(ctx)를 쓰고 공통 출력단(output)으로 내보낸다.
// 공유 컨텍스트를 suspend 하면 아카이브의 다른 소리까지 멈추므로, 일시정지는 버스를 끊고 위치를 기억했다가
// 이어 볼 때 그 위치에서 다시 짠다(원본의 seek 과 같은 방식). 음량 조절은 데크가 맡는다.
export class Player {
  ctx: AudioContext;
  private bus: Bus | null = null;
  private master: GainNode;
  private analyser: AnalyserNode;
  private buf: Uint8Array<ArrayBuffer>;
  private idx = 0;
  private startAt = 0;
  private pausedAt = 0;
  private timer = 0;
  private _level = 0;
  playing = false;
  started = false;
  ended = false;

  constructor(ctx: AudioContext, output: AudioNode) {
    this.ctx = ctx;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.buf = new Uint8Array(this.analyser.fftSize) as Uint8Array<ArrayBuffer>;
    this.master.connect(this.analyser);
    this.master.connect(output);
  }

  now(): number {
    if (!this.started) return this.pausedAt;
    if (!this.playing) return this.pausedAt;
    return Math.min(END, Math.max(0, this.ctx.currentTime - this.startAt));
  }

  level(): number {
    this.analyser.getByteTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) { const x = (this.buf[i] - 128) / 128; s += x * x; }
    const rms = Math.sqrt(s / this.buf.length);
    this._level += (Math.min(1, rms * 5) - this._level) * 0.2;
    return this._level;
  }

  start(from = 0) {
    this.started = true; this.ended = false; this.playing = true;
    this.seekInternal(from);
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 90);
  }

  /** 지금 버스를 줄이며 끊는다(이미 예약된 음도 함께 사라진다) */
  private release() {
    if (!this.bus) return;
    const old = this.bus;
    this.bus = null;
    old.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    setTimeout(() => { try { old.out.disconnect(); } catch { /* noop */ } }, 400);
    old.stopAmbient(0.1);
  }

  private seekInternal(t: number) {
    this.release();
    this.bus = createBus(this.ctx, this.master);
    this.startAt = this.ctx.currentTime - t;
    const ev = SCORE.events;
    let lo = 0, hi = ev.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ev[mid].t < t) lo = mid + 1; else hi = mid; }
    this.idx = lo;
    // 이미 시작됐지만 아직 울리고 있는 패드 이어붙이기
    for (const e of ev) {
      if (e.t >= t) break;
      if ((e.kind === 'strings' || e.kind === 'drone') && e.t + e.dur > t + 0.3) {
        playEvent(this.ctx, this.bus, e, this.ctx.currentTime + 0.02, e.t + e.dur - t);
      }
    }
  }

  seek(t: number) {
    const c = Math.max(0, Math.min(END - 0.1, t));
    this.ended = false;
    if (this.playing) this.seekInternal(c);
    else this.pausedAt = c;
  }

  private tick() {
    if (!this.bus || !this.playing) return;
    const horizon = this.ctx.currentTime + 0.9;
    const ev = SCORE.events;
    while (this.idx < ev.length && this.startAt + ev[this.idx].t < horizon) {
      const e = ev[this.idx++];
      playEvent(this.ctx, this.bus, e, Math.max(this.startAt + e.t, this.ctx.currentTime + 0.005));
    }
    if (this.now() >= END - 0.05 && !this.ended) {
      this.ended = true; this.playing = false; this.pausedAt = END;
      this.bus.stopAmbient(1);
    }
  }

  pause() {
    if (!this.playing) return;
    this.pausedAt = this.now();
    this.playing = false;
    this.release();
  }
  resume() {
    if (this.playing || !this.started || this.ended) return;
    this.playing = true;
    this.seekInternal(this.pausedAt);
  }
  dispose() {
    window.clearInterval(this.timer);
    this.playing = false;
    this.release();
    this.master.disconnect();
    this.analyser.disconnect();
  }
}
