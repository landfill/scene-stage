// 거리의 소리: 저녁 공기, 발소리, 문 여는 소리, 그리고 건물에서 새어 나오는 소리.
// 아카이브의 공유 오디오(src/room/sound.ts) 위에서 효과음 줄(sfx)로만 낸다. 소리 스위치는 그 줄을 켜고 끈다.
// 공연장에서는 녹음된 재즈가 벽 너머처럼 낮게, 극장에서는 영사기 돌아가는 소리가 난다. 가까울수록 커진다.
import { current, setSfx, sfxEnabled, wake } from '../room/sound';
import { VENUES, onFacade } from './layout';

type V3 = { x: number; y: number; z: number };

export class StreetSound {
  private started = false;
  private bed: GainNode | null = null;
  private hallGain: GainNode | null = null;
  private cinemaGain: GainNode | null = null;
  private hallAudio: HTMLAudioElement | null = null;
  private noise: AudioBuffer | null = null;
  private foot = 0;
  private inside = false;

  get enabled() {
    return sfxEnabled();
  }
  toggle() {
    setSfx(!sfxEnabled());
  }

  /** 사용자 제스처 안에서 부른다. 처음 한 번 거리 소리를 깐다. */
  wake() {
    const b = wake();
    if (this.started) {
      if (this.hallAudio?.paused && !this.inside) void this.hallAudio.play().catch(() => {});
      return;
    }
    this.started = true;
    const ctx = b.ctx;
    const out = b.sfx;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    // 분홍빛 잡음(낮은 소리가 더 많은)
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029591;
      b1 = 0.985 * b1 + w * 0.032534;
      b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9;
    }
    // 저녁 공기: 아주 낮게 깔린 바람과 먼 도시의 웅웅거림
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(out);
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const airG = ctx.createGain();
    airG.gain.value = 0.16;
    air.connect(lp).connect(airG).connect(this.bed);
    // 바람이 천천히 오간다
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.07;
    lfo.connect(lfoG).connect(airG.gain);
    air.start();
    lfo.start();
    this.bed.gain.setTargetAtTime(0.5, ctx.currentTime, 1.2);

    // 공연장: 녹음된 재즈가 벽 너머로
    this.hallGain = ctx.createGain();
    this.hallGain.gain.value = 0;
    this.hallGain.connect(out);
    try {
      const a = new Audio('/media/after-the-last-word.mp3');
      a.loop = true;
      a.preload = 'auto';
      a.crossOrigin = 'anonymous';
      const src = ctx.createMediaElementSource(a);
      const wall = ctx.createBiquadFilter();
      wall.type = 'lowpass';
      wall.frequency.value = 480;
      wall.Q.value = 0.4;
      src.connect(wall).connect(this.hallGain);
      a.currentTime = 37;
      void a.play().catch(() => {});
      this.hallAudio = a;
    } catch {
      /* 녹음을 못 받으면 공연장은 조용하다 */
    }
    // 극장: 영사기 돌아가는 소리(띠잡음이 초당 18번 떨린다)와 낮은 웅
    this.cinemaGain = ctx.createGain();
    this.cinemaGain.gain.value = 0;
    this.cinemaGain.connect(out);
    const pr = ctx.createBufferSource();
    pr.buffer = this.noise;
    pr.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 3;
    const flutter = ctx.createGain();
    flutter.gain.value = 0.5;
    const f = ctx.createOscillator();
    f.frequency.value = 18;
    const fg = ctx.createGain();
    fg.gain.value = 0.45;
    f.connect(fg).connect(flutter.gain);
    pr.connect(bp).connect(flutter).connect(this.cinemaGain);
    const hum = ctx.createOscillator();
    hum.frequency.value = 58;
    const hg = ctx.createGain();
    hg.gain.value = 0.25;
    hum.connect(hg).connect(this.cinemaGain);
    pr.start();
    f.start();
    hum.start();
  }

  /** 걸음 하나: 젖은 돌 위의 짧은 발소리 */
  step(speed: number) {
    const b = current();
    if (!b || !this.noise || !sfxEnabled() || b.ctx.state !== 'running') return;
    const ctx = b.ctx;
    const t = ctx.currentTime;
    const g = Math.min(1, 0.35 + speed / 8) * 0.22;
    this.foot ^= 1;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = this.foot ? 820 : 700;
    f.Q.value = 1.2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(g, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(f).connect(env).connect(b.sfx);
    src.start(t, Math.random() * 2);
    src.stop(t + 0.14);
  }

  /** 문을 밀고 들어간다: 묵직한 문과 안쪽의 웅성거림 */
  door() {
    const b = current();
    if (!b || !this.noise || !sfxEnabled()) return;
    const ctx = b.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.25);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.5, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(og).connect(b.sfx);
    o.start(t);
    o.stop(t + 0.4);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    src.connect(f).connect(g).connect(b.sfx);
    src.start(t);
    src.stop(t + 1.2);
  }

  /** 건물 안에 들어가면 거리 소리를 걷는다 */
  pause(on: boolean) {
    this.inside = on;
    const b = current();
    if (!b || !this.bed) return;
    const t = b.ctx.currentTime;
    this.bed.gain.setTargetAtTime(on ? 0 : 0.5, t, on ? 0.15 : 0.8);
    if (on) {
      this.hallGain?.gain.setTargetAtTime(0, t, 0.1);
      this.cinemaGain?.gain.setTargetAtTime(0, t, 0.1);
      setTimeout(() => this.inside && this.hallAudio?.pause(), 400);
    } else if (this.hallAudio?.paused) void this.hallAudio.play().catch(() => {});
  }

  /** 감상실의 기다림. 공연장은 오케스트라 조율(오보에 A에 현이 하나둘 맞춰 들어온다), 극장은 영사기.
   *  돌려준 함수를 부르면 잦아들며 멈춘다. 소리 스위치(효과음 줄)를 따른다. */
  roomWait(kind: 'hall' | 'cinema') {
    const b = wake();
    const ctx = b.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(b.sfx);
    const t0 = ctx.currentTime;
    out.gain.setTargetAtTime(1, t0, 0.6);
    const nodes: AudioScheduledSourceNode[] = [];
    let timer = 0;
    let live = true;
    if (kind === 'hall') {
      // 방 울림: 짧은 되먹임 지연
      const dly = ctx.createDelay(1);
      dly.delayTime.value = 0.13;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 1800;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      dly.connect(damp).connect(fb).connect(dly);
      damp.connect(wet).connect(out);
      const voice = (f: number, at: number, dur: number, vol: number, reed = false) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        // 음을 찾아 들어간다(조금 낮게 시작해 미끄러져 맞는다)
        o.frequency.setValueAtTime(f * (0.982 + Math.random() * 0.01), at);
        o.frequency.exponentialRampToValueAtTime(f, at + 0.35 + Math.random() * 0.3);
        const vib = ctx.createOscillator();
        vib.frequency.value = 4.8 + Math.random();
        const vg = ctx.createGain();
        vg.gain.value = f * 0.004;
        vib.connect(vg).connect(o.frequency);
        const bp = ctx.createBiquadFilter();
        bp.type = reed ? 'bandpass' : 'lowpass';
        bp.frequency.value = reed ? 1100 : 1900;
        bp.Q.value = reed ? 1.4 : 0.7;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(vol, at + 0.25);
        g.gain.setValueAtTime(vol, at + dur - 0.4);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(bp).connect(g);
        g.connect(out);
        g.connect(dly);
        o.start(at);
        vib.start(at);
        o.stop(at + dur + 0.05);
        vib.stop(at + dur + 0.05);
        nodes.push(o, vib);
      };
      // 오보에가 A를 길게 낸다(되풀이)
      const oboe = () => {
        if (!live) return;
        voice(440, ctx.currentTime + 0.05, 3.2, 0.028, true);
        timer = window.setTimeout(oboe, 3400);
        // 현과 관이 하나둘 A·E·D·G에 맞춘다
        for (let k = 0; k < 3; k++) {
          const f = [220, 440, 659.25, 293.66, 196, 110, 329.63][Math.floor(Math.random() * 7)];
          voice(f, ctx.currentTime + 0.4 + Math.random() * 2.4, 1.2 + Math.random() * 1.4, 0.012 + Math.random() * 0.01);
        }
      };
      oboe();
    } else {
      // 영사기: 걸러 낸 잡음이 24번씩 떨고, 그 밑에 모터가 웅웅
      if (this.noise) {
        const n = ctx.createBufferSource();
        n.buffer = this.noise;
        n.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1500;
        bp.Q.value = 0.8;
        const am = ctx.createGain();
        am.gain.value = 0.05;
        const flut = ctx.createOscillator();
        flut.type = 'square';
        flut.frequency.value = 24;
        const fg = ctx.createGain();
        fg.gain.value = 0.025;
        flut.connect(fg).connect(am.gain);
        n.connect(bp).connect(am).connect(out);
        n.start();
        flut.start();
        nodes.push(n, flut);
      }
      const hum = ctx.createOscillator();
      hum.frequency.value = 118;
      const hg = ctx.createGain();
      hg.gain.value = 0.012;
      hum.connect(hg).connect(out);
      hum.start();
      nodes.push(hum);
    }
    return () => {
      if (!live) return;
      live = false;
      clearTimeout(timer);
      const t = ctx.currentTime;
      out.gain.setTargetAtTime(0, t, 0.35);
      setTimeout(() => {
        for (const n of nodes)
          try {
            n.stop();
          } catch {
            /* 이미 멈춤 */
          }
        out.disconnect();
      }, 1600);
    };
  }

  /** 매 프레임: 건물과의 거리로 새어 나오는 소리의 크기를 정한다 */
  update(cam: V3, _yaw: number, _speed: number) {
    const b = current();
    if (!b || this.inside || !this.hallGain || !this.cinemaGain) return;
    const t = b.ctx.currentTime;
    for (const v of VENUES) {
      if (v.id !== 'hall' && v.id !== 'cinema') continue; // 갤러리와 홀덤카페는 조용하다
      const door = onFacade(v, v.door.u, 1);
      const d = Math.hypot(cam.x - door.x, cam.z - door.z);
      const k = Math.max(0, 1 - d / 42) ** 2;
      const g = v.id === 'hall' ? this.hallGain : this.cinemaGain;
      g.gain.setTargetAtTime(k * (v.id === 'hall' ? 0.9 : 0.35), t, 0.25);
    }
  }
}
