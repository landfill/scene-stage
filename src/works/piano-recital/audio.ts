// 피아노 소리: Clairkeys와 같은 Salamander 그랜드 피아노 표본(단삼도마다 하나, 30개)을 음높이만큼 빠르게·느리게 재생한다.
// · 세기는 소리 크기와 밝기(저역 통과 필터)를 함께 바꾼다. 표본에는 타건과 감쇠가 이미 들어 있어 엔벨로프는 댐퍼(끝)만 둔다.
// · 페달: 음이 끝나도 페달이 밟혀 있으면 다음 페달 갈이까지 울리되 반쯤 줄인다(악보의 "con mezzo pedale").
// · 공연장 잔향은 만든 임펄스(2.6초, 앞쪽 반사 몇 개 + 지수 감쇠 잡음)로 컨볼루션한다.
// · 스케줄러는 지금부터 0.35초 앞까지를 미리 예약한다. 멈춤·탐색은 울리는 소리를 모두 짧게 거둔다.
// · 빠르기(따라 치기): 작품 시각이 오디오 시계보다 느리게(0.5배 등) 흐를 수 있다. 음높이는 그대로, 음 사이와 길이만 늘어난다.
// · 손(따라 치기): 한 손만 고르면 다른 손의 음은 예약하지 않는다. 재생 중에 바꾸면 끄는 손의 소리만 거두고(아직 시작 전인 음은 바로 지운다),
//   켜는 손은 지금 울리고 있어야 할 음(누르고 있거나 페달이 잡은 것)을 모두 그 자리에서 잇는다.
import { hears, pedalTransitions, type Hands, type Note, type Piece } from './piece';
import type { PianoSound } from './sound-choice';

const SAMPLES = [21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 87, 90, 93, 96, 99, 102, 105, 108];
const BASE = '/media/piano/';
const AHEAD = 0.35;
/** 표본 하나의 기준 크기(Clairkeys의 측정값으로 맞춘 재생 이득과 비슷하게) */
const GAIN = 0.95;

const nearest = (m: number) => {
  const c = Math.min(108, Math.max(21, m));
  let best = SAMPLES[0];
  for (const s of SAMPLES) if (Math.abs(s - c) < Math.abs(best - c)) best = s;
  return best;
};
/** 댐퍼가 줄에 내려앉아 소리가 그치는 시간: 낮은 줄일수록 길다 */
const damper = (m: number) => 0.35 - 0.23 * Math.min(1, Math.max(0, (m - 21) / 87));

function hallImpulse(ac: BaseAudioContext, secs = 2.6) {
  const rate = ac.sampleRate,
    len = Math.floor(rate * secs);
  const buf = ac.createBuffer(2, len, rate);
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2147483648 - 1);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // 앞쪽 반사(무대 벽·천장)
    for (const [ms, g] of [
      [11, 0.5],
      [19, 0.38],
      [27, 0.3],
      [41, 0.22],
      [57, 0.16],
    ] as const) {
      const i = Math.floor(((ms + ch * 3.7) / 1000) * rate);
      if (i < len) d[i] += g * (ch ? -1 : 1);
    }
    // 잔향 꼬리: 높은 소리가 먼저 사라지도록 한 번 다듬은 잡음
    let lp = 0;
    for (let i = Math.floor(0.03 * rate); i < len; i++) {
      const t = i / rate;
      const k = 0.35 + 0.6 * Math.min(1, t / 1.2);
      lp += (rnd() - lp) * (1 - k * 0.85);
      d[i] += lp * Math.exp(-t * (6.9 / secs)) * 0.55;
    }
  }
  return buf;
}

interface Voice {
  src: AudioBufferSourceNode;
  amp: GainNode;
  /** 오디오 시계로 소리가 시작하는 때와 끝나는 때 */
  start: number;
  end: number;
  hand?: 0 | 1; // 페달은 손을 바꿔도 유지한다
}

interface Recording {
  url: string;
  /** 파일 시작부터 악보의 0초까지 걸리는 시간 */
  leadIn: number;
}

export class Piano {
  readonly ready: Promise<void>;
  private recording?: { buffer: AudioBuffer; begin: number; only: boolean };
  get recordingOnly() { return this.recording?.only === true; }
  private knight?: { bank: Map<string, AudioBuffer>; keys: typeof import('./knight') };
  private pedals: ReturnType<typeof pedalTransitions> = [];
  private nextPedal = 0;
  get upright() { return !!this.knight; }
  private buffers = new Map<number, AudioBuffer>();
  private bus: GainNode;
  private dry: GainNode;
  private wet: GainNode;
  private verb: ConvolverNode;
  private comp: DynamicsCompressorNode;
  private voices = new Set<Voice>();
  private next = 0; // 다음에 예약할 음의 번호
  private abort = new AbortController();
  private disposed = false;

  /** 재생을 시작한 오디오 시계와 그때의 작품 시각(at) */
  private wall0 = 0;
  private at = 0;
  /** 작품 시각이 흐르는 빠르기(1 = 악보대로) */
  private speed = 1;
  /** 소리를 내는 손 */
  private heard: Hands = 'both';
  playing = false;

  constructor(
    private ac: AudioContext,
    private out: AudioNode,
    private piece: Piece,
    /** 첫 음 앞의 여유(초): 작품 시각 = 곡 시각 + lead */
    private lead: number,
    onProgress: (p: number) => void,
    sound: PianoSound = 'grand',
    private readonly recordingSource?: Recording,
  ) {
    this.bus = ac.createGain();
    this.dry = ac.createGain();
    this.wet = ac.createGain();
    this.verb = ac.createConvolver();
    const upright = sound === 'upright' || sound === 'upright-dry';
    const dry = sound.endsWith('-dry');
    this.dry.gain.value = 0.82;
    this.wet.gain.value = dry ? 0 : upright ? 0.12 : 0.34;
    // 큰 화음이 깨지지 않게 끝에 부드러운 압축
    this.comp = ac.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.knee.value = 8;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.2;
    this.comp.connect(out);
    this.bus.connect(this.dry).connect(this.comp);
    if (!dry) {
      this.verb.buffer = hallImpulse(ac, upright ? .39 : 2.6);
      this.bus.connect(this.verb).connect(this.wet).connect(this.comp);
    }
    const samples = this.load(upright, dry, recordingSource ? p => onProgress(p * .4) : onProgress);
    this.ready = recordingSource ? this.prepareRecording(recordingSource, samples, onProgress) : samples;
  }

  // 녹음과 표본은 독립적으로 준비한다. 양쪽 모두 실패한 경우에만 입장을 막는다.
  private async prepareRecording(source: Recording, samples: Promise<void>, onProgress: (p: number) => void) {
    const [mp3, bank] = await Promise.allSettled([this.decode(source.url), samples]);
    if (this.disposed) return;
    if (mp3.status === 'fulfilled') {
      this.recording = { buffer: mp3.value, begin: this.lead - source.leadIn, only: bank.status === 'rejected' };
    }
    if (bank.status === 'rejected') {
      // 일부 표본만으로 연주하면 음이 빠진다. 아직 진행 중인 표본 요청도 정리한다.
      this.abort.abort();
      this.buffers.clear();
      if (!this.recording) throw bank.reason;
      this.speed = 1;
      this.heard = 'both';
    }
    onProgress(1);
  }

  private async decode(url: string) {
    const res = await fetch(url, { signal: this.abort.signal });
    if (!res.ok) throw Error(`piano ${url}: HTTP ${res.status}`);
    return this.ac.decodeAudioData(await res.arrayBuffer());
  }

  private async load(upright: boolean, dry: boolean, onProgress: (p: number) => void) {
    const { ac, piece } = this;
    if (upright) {
      try {
        const keys = await import('./knight');
        const bank = await keys.loadKnight(ac, piece.notes, this.abort.signal, onProgress);
        if (this.disposed) return;
        this.knight = { bank, keys };
        this.pedals = pedalTransitions(piece);
        return;
      } catch {
        // 선택 음원을 불러오지 못해도 원래의 그랜드로 공연을 계속한다.
        if (this.disposed) return;
        if (!dry) {
          this.verb.buffer = hallImpulse(ac);
          this.wet.gain.value = .34;
        }
      }
    }
    let done = 0;
    // 이 곡이 쓰는 표본만 받는다
    const need = [...new Set(piece.notes.map((n) => nearest(n.midi)))];
    await Promise.all(
      need.map(async (m) => {
        const buf = await this.decode(BASE + m + '.mp3');
        if (this.abort.signal.aborted) return;
        this.buffers.set(m, buf);
        onProgress(++done / need.length);
      }),
    );
  }

  /** 작품 시각(초) */
  now() {
    return this.playing ? this.at + (this.ac.currentTime - this.wall0) * this.speed : this.at;
  }
  /** 작품 시각 → 오디오 시계 */
  private wallOf(t: number) {
    return this.wall0 + (t - this.at) / this.speed;
  }
  get rate() {
    return this.speed;
  }
  /** 빠르기를 바꾼다. 재생 중이면 지금 자리에서 새 빠르기로 다시 예약한다 */
  setRate(s: number) {
    if (this.recordingOnly || s === this.speed) return;
    if (!this.playing) return void (this.speed = s);
    const t = this.scheduleTime();
    this.speed = s;
    this.start(t);
  }

  /** 소리를 낼 손을 바꾼다. 재생 중이면 남는 손은 끊지 않는다 */
  setHands(h: Hands) {
    const was = this.heard;
    if (this.recordingOnly || h === was) return;
    this.heard = h;
    if (!this.playing) return;
    if (this.recording && this.speed === 1 && (was === 'both' || h === 'both')) {
      this.start(this.scheduleTime());
      return;
    }
    this.silence(0.08, (v) => v.hand !== undefined && !hears(h, v.hand));
    // 다시 켠 손: 이미 예약을 지나친 음 가운데 지금도 울리는 것(누르고 있거나 페달이 잡은 것)을 모두 그 자리에서 잇는다.
    // 탐색(start)의 '1.5초 안에 시작한 음' 기준을 쓰면 길게 누른 화음이 빠진다. 손을 바꾸는 순간 한 번이라 처음부터 훑는다
    const t = this.scheduleTime();
    const ns = this.piece.notes;
    for (let i = 0; i < this.next; i++) {
      const n = ns[i];
      if (hears(h, n.hand) && !hears(was, n.hand) && n.ring + this.lead > t) this.voice(n, t);
    }
  }

  /** 녹음이 있는 곡은 디코딩 실패로 표본만 쓰더라도 악보상 아직 울리는 음을 모두 잇는다. */
  private firstAt(t: number) {
    const useRing = this.piece.reviewed || this.knight || this.recordingSource;
    const i = this.piece.notes.findIndex(n => useRing ? n.ring + this.lead > t : n.t + this.lead >= t - 1.5);
    return i < 0 ? this.piece.notes.length : i;
  }

  start(t: number) {
    this.silence(0.03);
    this.at = t;
    this.wall0 = this.ac.currentTime + 0.05;
    this.playing = true;
    if (this.recording && this.heard === 'both' && this.speed === 1) {
      // 녹음도 같은 오디오 시계에 예약한다. 손인사 중 녹음이 먼저 끝나도 표본을 덧붙이지 않는다.
      this.next = this.piece.notes.length;
      this.nextPedal = this.pedals.length;
      const { buffer, begin } = this.recording;
      const offset = Math.max(0, t - begin);
      if (offset >= buffer.duration) return;
      const start = this.wallOf(Math.max(t, begin));
      const src = this.ac.createBufferSource();
      src.buffer = buffer;
      const amp = this.ac.createGain();
      // 녹음에 이미 들어 있는 잔향과 강약을 유지한다.
      src.connect(amp).connect(this.out);
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(1, start + .008);
      src.start(start, offset);
      this.track({ src, amp, start, end: start + buffer.duration - offset });
      return;
    }
    this.next = this.firstAt(t);
    if (this.knight) {
      this.nextPedal = this.pedals.findIndex(e => this.lead + e.t >= t);
      if (this.nextPedal < 0) this.nextPedal = this.pedals.length;
    }
    this.pump();
  }
  /** 멈춘 채 자리만 옮긴다 */
  park(t: number) {
    if (this.playing) this.start(t);
    else this.at = t;
  }
  pause() {
    if (!this.playing) return;
    this.at = this.scheduleTime();
    this.playing = false;
    this.silence(0.12);
  }

  // 시작 전 50ms의 여유 때문에 탐색 직전에 끝난 건반 해제음이 다시 나지 않게 한다.
  private scheduleTime() {
    return this.knight || this.recordingSource ? Math.max(this.at, this.now()) : this.now();
  }

  /** 앞으로 AHEAD초 안의 음을 예약한다(매 프레임 부른다) */
  pump() {
    if (!this.playing || this.disposed) return;
    const t = this.scheduleTime();
    const ns = this.piece.notes;
    while (this.next < ns.length && ns[this.next].t + this.lead < t + AHEAD * this.speed) {
      const n = ns[this.next++];
      if (n.ring + this.lead <= t || !hears(this.heard, n.hand)) continue;
      this.voice(n, t);
    }
    if (this.knight) {
      while (this.nextPedal < this.pedals.length && this.pedals[this.nextPedal].t + this.lead < t + AHEAD * this.speed) {
        const e = this.pedals[this.nextPedal++];
        this.mechanical(this.knight.bank.get(e.down ? 'pedal-on' : 'pedal-off')!, e.t, .26, 1);
      }
    }
    // 끝난 목소리 정리
    for (const v of this.voices) if (v.end < this.ac.currentTime - 0.1) this.voices.delete(v);
  }

  private voice(n: Note, t: number) {
    const kit = this.knight;
    const sm = kit ? kit.keys.root(n.midi) : nearest(n.midi);
    const buf = kit ? kit.bank.get(kit.keys.strike(n)) : this.buffers.get(sm);
    if (!buf) return;
    const ac = this.ac;
    const L = this.lead;
    const when = this.wallOf(L + n.t); // 오디오 시계
    const offset = Math.max(0, t - L - n.t) / this.speed; // 이미 지나간 만큼(오디오 시계로)
    // 탐색으로 이어지는 업라이트 잔향도 다른 타건과 같은 시계에서 시작한다.
    const startAt = Math.max(ac.currentTime + 0.005, when, kit || this.recordingSource ? this.wall0 : 0);
    const rate = Math.pow(2, (n.midi - sm) / 12);
    if (kit && L + n.up >= t) {
      const base = kit.keys.root(n.midi, 8);
      this.mechanical(kit.bank.get(kit.keys.release(n))!, n.up, .22 * n.v, 2 ** ((n.midi - base) / 12), n.hand);
    }
    const bufLeft = (buf.duration - offset * rate) / rate;
    if (bufLeft <= 0.05) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    // 세기: 크기는 대략 제곱으로, 밝기는 세기에 따라 필터를 연다
    const v = n.v;
    // 업라이트는 실제로 약하게 친 녹음의 시작과 밝기를 보존한다.
    const lp = kit ? null : ac.createBiquadFilter();
    if (lp) {
      lp.type = 'lowpass';
      lp.frequency.value = 900 + 9000 * Math.min(1, v * v) + n.midi * 20;
      lp.Q.value = 0.4;
    }
    const amp = ac.createGain();
    const g = GAIN * Math.pow(Math.min(1.3, v), 1.6) * (n.midi < 40 ? 0.85 : 1);
    const keyUp = this.wallOf(L + (this.piece.reviewed || kit ? n.up : n.t + n.d));
    const ringEnd = this.wallOf(L + n.ring);
    const dmp = damper(n.midi);
    amp.gain.setValueAtTime(g, startAt);
    if (ringEnd > keyUp + 0.05) {
      // 페달이 잡은 동안은 조금씩 줄다가, 페달 갈이에서 댐퍼
      amp.gain.setValueAtTime(g, Math.max(startAt, keyUp));
      amp.gain.linearRampToValueAtTime(g * 0.5, Math.max(startAt + 0.01, ringEnd));
    } else amp.gain.setValueAtTime(g, Math.max(startAt, keyUp));
    const off = Math.max(startAt + 0.02, ringEnd);
    amp.gain.setTargetAtTime(0, off, dmp / 3);
    (lp ? src.connect(lp) : src).connect(amp).connect(this.bus);
    src.start(startAt, offset * rate);
    const end = Math.min(off + dmp * 2, startAt + bufLeft);
    src.stop(end + 0.05);
    this.track({ src, amp, start: startAt, end, hand: n.hand }, lp);
  }

  /** 실제 건반을 놓거나 페달을 바꾸는 시각에 녹음된 기계음를 한 번만 더한다. */
  private mechanical(buf: AudioBuffer, time: number, gain: number, rate: number, hand?: 0 | 1) {
    const start = Math.max(this.ac.currentTime + .005, this.wallOf(this.lead + time));
    const src = this.ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const amp = this.ac.createGain();
    amp.gain.value = gain;
    src.connect(amp).connect(this.bus);
    src.start(start);
    this.track({ src, amp, start, end: start + buf.duration / rate, hand });
  }

  private track(vo: Voice, lp?: BiquadFilterNode | null) {
    const { src, amp } = vo;
    src.onended = () => {
      src.disconnect();
      lp?.disconnect();
      amp.disconnect();
      this.voices.delete(vo);
    };
    this.voices.add(vo);
  }

  /** 울리는 소리를 모두(which가 있으면 고른 것만) 짧게 거둔다. 예약만 하고 아직 시작하지 않은 음은 페이드 없이 지운다 */
  private silence(fade: number, which?: (v: Voice) => boolean) {
    const now = this.ac.currentTime;
    for (const v of this.voices) {
      if (which && !which(v)) continue;
      this.voices.delete(v);
      try {
        v.amp.gain.cancelScheduledValues(now);
        if (v.start > now) {
          // 페이드를 걸면 그 사이에 시작해 짧게 울린다: 크기를 0으로 두고 시작 전에 멈춘다(시작 전 멈춤은 소리를 내지 않는다)
          v.amp.gain.setValueAtTime(0, now);
          v.src.stop(now);
          continue;
        }
        v.amp.gain.setValueAtTime(v.amp.gain.value, now);
        v.amp.gain.linearRampToValueAtTime(0, now + fade);
        v.src.stop(now + fade + 0.02);
      } catch {
        /* 이미 멈춘 소리 */
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    this.playing = false;
    this.silence(0.05);
    setTimeout(() => {
      this.bus.disconnect();
      this.dry.disconnect();
      this.wet.disconnect();
      this.verb.disconnect();
      this.comp.disconnect();
    }, 120);
    this.buffers.clear();
    this.recording = undefined;
    this.knight?.bank.clear();
  }
}
