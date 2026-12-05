// 거리의 소리: 저녁 공기, 발소리, 문 여는 소리, 그리고 건물에서 새어 나오는 소리.
// 아카이브의 공유 오디오(src/room/sound.ts) 위에서 효과음 줄(sfx)로만 낸다. 소리 스위치는 그 줄을 켜고 끈다.
// 극장에서는 영사기 돌아가는 소리, 12번가 재즈바 앞에서는 손님들 웅성거림과 잔 부딪는 소리가 난다(음악은 새지 않는다).
// 가까울수록 커진다.
import { current, setSfx, sfxEnabled, wake } from '../room/sound';
import { VENUES, onFacade } from './layout';

type V3 = { x: number; y: number; z: number };

export class StreetSound {
  private started = false;
  private bed: GainNode | null = null;
  private hallGain: GainNode | null = null;
  private cinemaGain: GainNode | null = null;
  private barGain: GainNode | null = null;
  private barK = 0;
  private nextClink = 0;
  private nextSigh = 0;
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

    // 공연장은 밖에서 조용하다(벽 너머로 음악을 흘리면, 공연장에서 나온 뒤에도 공연이 이어지는 것처럼 들린다)
    this.hallGain = ctx.createGain();
    this.hallGain.gain.value = 0;
    this.hallGain.connect(out);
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
    // 12번가 재즈바: 문틈으로 새는 웅성거림(잔 소리는 update에서 가끔)
    this.barGain = ctx.createGain();
    this.barGain.gain.value = 0;
    this.barGain.connect(out);
    this.murmur(ctx, this.barGain, 1);
  }

  /** 사람들 웅성거림: 말소리 높이의 띠잡음 둘이 제각기 천천히 오르내린다. 돌려준 것은 멈출 소리들 */
  private murmur(ctx: BaseAudioContext, out: AudioNode, vol: number) {
    const nodes: AudioScheduledSourceNode[] = [];
    if (!this.noise) return nodes;
    for (const [freq, q, g0, rate] of [
      [520, 1.1, 0.22, 0.31],
      [1250, 1.6, 0.1, 0.47],
      [300, 0.9, 0.12, 0.23],
    ]) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = g0 * vol;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const lg = ctx.createGain();
      lg.gain.value = g0 * vol * 0.45;
      lfo.connect(lg).connect(g.gain);
      n.connect(bp).connect(g).connect(out);
      n.start(0, Math.random() * 2.5);
      lfo.start();
      nodes.push(n, lfo);
    }
    return nodes;
  }
  /** 잔 부딪는 소리: 높은 사인 둘이 짧게 울린다 */
  private clink(ctx: BaseAudioContext, out: AudioNode, at: number, vol: number) {
    const f0 = 2300 + Math.random() * 1500;
    for (const [mul, k] of [
      [1, 1],
      [2.76, 0.4],
    ]) {
      const o = ctx.createOscillator();
      o.frequency.value = f0 * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol * k, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + 0.4);
    }
  }

  /** 52번가 카드룸 앞, 곁에 섰을 때만 짧게 새는 숨. */
  sigh(now: number) {
    const b = current();
    if (now < this.nextSigh || !b || !this.noise || !sfxEnabled() || b.ctx.state !== 'running') return;
    this.nextSigh = now + 18 + Math.random() * 9;
    const t = b.ctx.currentTime;
    const breath = b.ctx.createBufferSource();
    breath.buffer = this.noise;
    const filter = b.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(890, t);
    filter.frequency.exponentialRampToValueAtTime(470, t + .75);
    const gain = b.ctx.createGain();
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(.07, t + .19);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .85);
    breath.connect(filter).connect(gain).connect(b.sfx);
    breath.start(t);
    breath.stop(t + .86);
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
      this.barGain?.gain.setTargetAtTime(0, t, 0.1);
    }
  }

  /** 감상실의 기다림. 88번가 피아노홀(피아노 독주회)은 객석의 낮은 웅성거림과 시작을 알리는 차임,
   *  12번가 재즈바는 손님들 웅성거림과 잔 소리 사이로 베이스 주자가 줄을 고른다, 극장은 영사기.
   *  돌려준 함수를 부르면 잦아들며 멈춘다. 소리 스위치(효과음 줄)를 따른다. */
  roomWait(kind: 'hall' | 'bar' | 'cinema') {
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
    // 방 울림: 짧은 되먹임 지연(88번가 피아노홀은 길고 넓게, 12번가 재즈바는 짧게)
    const room = (time: number, fbk: number, wetK: number) => {
      const dly = ctx.createDelay(1);
      dly.delayTime.value = time;
      const fb = ctx.createGain();
      fb.gain.value = fbk;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 1800;
      const wet = ctx.createGain();
      wet.gain.value = wetK;
      dly.connect(damp).connect(fb).connect(dly);
      damp.connect(wet).connect(out);
      return dly;
    };
    if (kind === 'hall') {
      const dly = room(0.17, 0.45, 0.4);
      const hush = ctx.createGain();
      hush.gain.value = 0.5;
      hush.connect(out);
      hush.connect(dly);
      nodes.push(...this.murmur(ctx, hush, 0.55));
      // 시작을 알리는 차임: 내려가는 세 음(솔·미·도), 맑은 종소리(배음 둘)
      const bell = (f: number, at: number) => {
        for (const [mul, k] of [
          [1, 0.05],
          [2.0, 0.018],
          [3.01, 0.008],
        ]) {
          const o = ctx.createOscillator();
          o.frequency.value = f * mul;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, at);
          g.gain.exponentialRampToValueAtTime(k, at + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, at + 2.4);
          o.connect(g);
          g.connect(out);
          g.connect(dly);
          o.start(at);
          o.stop(at + 2.5);
          nodes.push(o);
        }
      };
      const chime = () => {
        if (!live) return;
        const t = ctx.currentTime + 0.3;
        [783.99, 659.25, 523.25].forEach((f, i) => bell(f, t + i * 0.55));
        timer = window.setTimeout(chime, 9000);
      };
      chime();
    } else if (kind === 'bar') {
      const dly = room(0.09, 0.3, 0.25);
      const crowd = ctx.createGain();
      crowd.gain.value = 0.7;
      crowd.connect(out);
      nodes.push(...this.murmur(ctx, crowd, 0.8));
      // 콘트라베이스 줄 고르기: 손가락으로 뜯은 낮은 음(배음 셋, 빠르게 줄어든다), 하모닉스 한 번씩
      const pluck = (f: number, at: number, vol: number) => {
        for (const [mul, k] of [
          [1, 1],
          [2, 0.45],
          [3, 0.18],
        ]) {
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.value = f * mul;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, at);
          g.gain.exponentialRampToValueAtTime(vol * k, at + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, at + 1.3 / mul);
          o.connect(g);
          g.connect(out);
          g.connect(dly);
          o.start(at);
          o.stop(at + 1.4);
          nodes.push(o);
        }
      };
      const strings = [41.2, 55, 73.42, 98];
      const tune = () => {
        if (!live) return;
        const t = ctx.currentTime + 0.1;
        const s = Math.floor(Math.random() * strings.length);
        // 같은 줄을 두 번(두 번째는 조금 높게 고쳐), 가끔 옆 줄과 하모닉스로 맞춘다
        pluck(strings[s] * 0.985, t, 0.09);
        pluck(strings[s], t + 0.7, 0.09);
        if (Math.random() < 0.5 && s < strings.length - 1) {
          pluck(strings[s] * 4, t + 1.5, 0.03);
          pluck(strings[s + 1] * 3, t + 1.55, 0.03);
        }
        for (let k = 0; k < 2; k++) if (Math.random() < 0.6) this.clink(ctx, out, t + Math.random() * 2.4, 0.012);
        timer = window.setTimeout(tune, 2600 + Math.random() * 1400);
      };
      tune();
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
    if (!b || this.inside || !this.hallGain || !this.cinemaGain || !this.barGain) return;
    const t = b.ctx.currentTime;
    for (const v of VENUES) {
      if (v.id !== 'hall' && v.id !== 'cinema' && v.id !== 'bar') continue; // 갤러리와 52번가 카드룸은 조용하다
      const door = onFacade(v, v.door.u, 1);
      const d = Math.hypot(cam.x - door.x, cam.z - door.z);
      if (v.id === 'bar') {
        // 웅성거림은 앞마당 가까이에서만 들린다
        this.barK = Math.max(0, 1 - d / 24) ** 2;
        this.barGain.gain.setTargetAtTime(this.barK * 0.32, t, 0.25);
        continue;
      }
      const k = Math.max(0, 1 - d / 42) ** 2;
      const g = v.id === 'hall' ? this.hallGain : this.cinemaGain;
      g.gain.setTargetAtTime(k * (v.id === 'hall' ? 0.9 : 0.35), t, 0.25);
    }
    // 가까우면 가끔 잔 부딪는 소리
    if (this.barK > 0.08 && sfxEnabled() && b.ctx.state === 'running' && t > this.nextClink) {
      this.clink(b.ctx, this.barGain, t + 0.02, 0.05);
      this.nextClink = t + 1.6 + Math.random() * 4.5;
    }
  }
}
