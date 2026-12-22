// 아카이브 전체가 쓰는 소리: 하나의 AudioContext, 작품 출력단(음소거·레벨 측정), 효과음.
// 효과음은 파일 없이 합성한다 — 버튼 딸깍, 테이프가 물리는 소리, 모터, 브라운관 켜짐, 채널 노이즈, 도장.

type Bus = { ctx: AudioContext; work: GainNode; sfx: GainNode; analyser: AnalyserNode };
let bus: Bus | null = null;
let sfxOn = readPref();
const listeners = new Set<(on: boolean) => void>();

function readPref() {
  try {
    return localStorage.getItem('ss-sfx') !== 'off';
  } catch {
    return true;
  }
}

/** 사용자 제스처 안에서 부른다. 컨텍스트를 만들거나 깨운다. */
export function wake(): Bus {
  if (!bus) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC({ latencyHint: 'interactive' });
    const work = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    const sfx = ctx.createGain();
    sfx.gain.value = sfxOn ? 0.55 : 0;
    work.connect(analyser);
    analyser.connect(ctx.destination);
    sfx.connect(ctx.destination);
    bus = { ctx, work, sfx, analyser };
  }
  if (bus.ctx.state !== 'running') void bus.ctx.resume().catch(() => {});
  return bus;
}
export const current = () => bus;

let tone: BiquadFilterNode | null = null;
/** 유리창 너머로 듣는 소리(극장 영사실): 작품 출력의 높은 소리를 조금 눌러 둔다. 처음 쓸 때만 출력 사이에 끼운다 */
export function setBehindGlass(on: boolean) {
  if (!bus || (!tone && !on)) return;
  if (!tone) {
    tone = bus.ctx.createBiquadFilter();
    tone.type = 'highshelf';
    tone.frequency.value = 2400;
    tone.gain.value = 0;
    bus.work.disconnect(bus.analyser);
    bus.work.connect(tone).connect(bus.analyser);
  }
  tone.gain.setTargetAtTime(on ? -9 : 0, bus.ctx.currentTime, 0.25);
}

export function setMuted(muted: boolean) {
  if (!bus) return;
  bus.work.gain.setTargetAtTime(muted ? 0 : 1, bus.ctx.currentTime, 0.03);
}

const levelBuf = new Uint8Array(512);
let smooth = 0;
/** 작품 출력의 순간 크기(0…1). TV 빛 번짐에 쓴다. */
export function level() {
  if (!bus) return 0;
  bus.analyser.getByteTimeDomainData(levelBuf);
  let s = 0;
  for (let i = 0; i < levelBuf.length; i++) {
    const v = (levelBuf[i] - 128) / 128;
    s += v * v;
  }
  smooth += (Math.sqrt(s / levelBuf.length) - smooth) * 0.25;
  return Math.min(1, smooth * 3.2);
}

export const sfxEnabled = () => sfxOn;
export function setSfx(on: boolean) {
  sfxOn = on;
  try {
    localStorage.setItem('ss-sfx', on ? 'on' : 'off');
  } catch {
    /* 저장할 수 없어도 이번 방문에는 적용된다 */
  }
  if (bus) bus.sfx.gain.setTargetAtTime(on ? 0.55 : 0, bus.ctx.currentTime, 0.02);
  listeners.forEach((f) => f(on));
}
export const onSfxChange = (f: (on: boolean) => void) => listeners.add(f);

// ── 합성 재료 ───────────────────────────────────────────────
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function ready() {
  if (!sfxOn || !bus || bus.ctx.state !== 'running') return null;
  return bus;
}
function burst(b: Bus, at: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const { ctx } = b;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(b.sfx);
  src.start(at, Math.random());
  src.stop(at + dur + 0.02);
}
function thump(b: Bus, at: number, freq: number, dur: number, gain: number) {
  const { ctx } = b;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq * 1.8, at);
  o.frequency.exponentialRampToValueAtTime(freq, at + 0.04);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(b.sfx);
  o.start(at);
  o.stop(at + dur + 0.02);
}
function motor(b: Bus, at: number, dur: number, from: number, to: number, gain: number) {
  const { ctx } = b;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(from, at);
  o.frequency.linearRampToValueAtTime(to, at + dur * 0.7);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.06);
  g.gain.setValueAtTime(gain, at + dur - 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(lp).connect(g).connect(b.sfx);
  o.start(at);
  o.stop(at + dur + 0.02);
  burst(b, at, dur, 2400, 0.6, gain * 0.25, 'highpass');
}

// ── 효과음 ─────────────────────────────────────────────────
export const sfx = {
  /** 금속 홈에 닿는 맑은 울림과 안쪽 걸쇠에 떨어지는 소리 */
  coin() {
    const b = ready();
    if (!b) return;
    const { ctx } = b;
    const t = ctx.currentTime;
    burst(b, t, .035, 4600, 2, .26);
    for (const [hz, level, duration] of [[1640, .14, .22], [2610, .072, .15], [3970, .04, .09]]) {
      const ring = ctx.createOscillator();
      const gain = ctx.createGain();
      ring.frequency.value = hz;
      gain.gain.setValueAtTime(level, t);
      gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
      ring.connect(gain).connect(b.sfx);
      ring.start(t);
      ring.stop(t + duration);
    }
    burst(b, t + .105, .06, 2850, 3, .32);
    thump(b, t + .11, 430, .09, .19);
  },
  /** 플라스틱 캡슐이 보도에 닿는 소리 */
  capsule(strength: number) {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    burst(b, t, .04, 2400, 3, .48 * strength);
    thump(b, t, 325, .085, .34 * strength);
  },
  /** 데크 버튼 */
  click() {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    burst(b, t, 0.035, 3800, 2, 0.5);
    thump(b, t, 140, 0.05, 0.25);
  },
  /** 테이프를 선반에서 빼거나 케이스를 뒤집을 때: 플라스틱 마찰 */
  slide() {
    const b = ready();
    if (!b) return;
    burst(b, b.ctx.currentTime, 0.18, 1600, 0.8, 0.12);
  },
  /** 채널이 바뀔 때의 짧은 노이즈 */
  channel() {
    const b = ready();
    if (!b) return;
    burst(b, b.ctx.currentTime, 0.16, 3000, 0.4, 0.09, 'highpass');
  },
  /** 테이프가 데크에 물리고 로딩 모터가 돈다 */
  insert() {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    thump(b, t, 70, 0.22, 0.7);
    burst(b, t, 0.06, 900, 1.5, 0.5);
    motor(b, t + 0.12, 0.9, 55, 80, 0.12);
    thump(b, t + 1.0, 90, 0.12, 0.4);
    burst(b, t + 1.0, 0.05, 2200, 2, 0.35);
  },
  /** 꺼내기 */
  eject() {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    burst(b, t, 0.05, 2200, 2, 0.35);
    motor(b, t + 0.05, 0.6, 80, 50, 0.1);
    thump(b, t + 0.62, 80, 0.18, 0.55);
  },
  /** 브라운관이 켜지는 소리: 정전기 + 고음 + 낮은 웅 */
  power(on = true) {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    if (on) {
      burst(b, t, 0.5, 5200, 0.5, 0.08, 'highpass');
      thump(b, t, 52, 0.45, 0.35);
      const o = b.ctx.createOscillator();
      o.frequency.value = 7600;
      const g = b.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.012, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
      o.connect(g).connect(b.sfx);
      o.start(t);
      o.stop(t + 1.5);
    } else {
      thump(b, t, 60, 0.25, 0.3);
      burst(b, t, 0.2, 4000, 0.5, 0.05, 'highpass');
    }
  },
  /** 되감기 모터: dur초 동안 점점 빨라진다 */
  rewind(dur: number) {
    const b = ready();
    if (!b) return;
    motor(b, b.ctx.currentTime, dur, 90, 260, 0.09);
  },
  /** 반납 도장 */
  stamp() {
    const b = ready();
    if (!b) return;
    const t = b.ctx.currentTime;
    thump(b, t, 110, 0.16, 0.6);
    burst(b, t, 0.08, 600, 0.8, 0.4, 'lowpass');
  },
};
