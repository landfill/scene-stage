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
