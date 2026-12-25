// 비디오 데크: 테이프 한 개의 재생 세션.
// 작품 모듈을 TV 화면에 올리고, 데크 버튼·카운터·릴·탐색 막대·작품별 리모컨을 묶는다.
// 전체 화면(SCREEN, 또는 낮은 가로 화면에서 감상할 때 저절로): 작품 화면이 창을 채우고, 데크는 그 아래쪽에 얇게 떠서
// 손을 대면 나타나고 재생 중 잠시 두면 사라진다(화면을 다시 누르면 바로 숨는다). 멈춰 있을 때는 늘 보인다.
import { clock, type Work } from '../catalog';
import type { WorkInstance } from '../player/types';
import { bindControls, speakTime } from '../player/controls';
import { watchAudioClock } from '../player/audio-clock';
import { refreshFailedPreloads } from '../player/preload-retry';
import { keyFocusIn, swallow, trackInput } from '../player/touch';
import { loadWork, peekWork } from '../works';
import { icon } from './views';
import { level, setMuted, sfx, wake } from './sound';
import { stamp, stampText } from './rental';
import type { TV } from './tv';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface DeckHooks {
  announce(text: string): void;
  reduced(): boolean;
  /** 끝까지 보고 반납 도장을 찍은 뒤 */
  onStamped(work: Work, iso: string): void;
}

export class Deck {
  work: Work | null = null;
  private inst: WorkInstance | null = null;
  private stopClockWatch?: () => void;
  private raf = 0;
  private muted = false;
  private state: 'empty' | 'loading' | 'ready' | 'playing' | 'paused' | 'rewinding' | 'ended' | 'error' = 'empty';
  private rot = 0;
  private last = 0;
  private statusAt = 0;
  private lastSec = -1;
  private shown = -1;
  private duration = -1;
  private seeking = false;
  private token = 0;
  private wantPlay = false;
  private screenReady = false;
  /** 사용자가 SCREEN으로 켠 전체 화면(요소 전체 화면이 없는 아이폰 사파리는 창 가득) */
  private manualFull = false;
  /** 낮은 가로 화면(휴대폰을 눕힌 때): TV와 데크를 한 화면에 둘 수 없어 저절로 전체 화면 */
  private landscape = window.matchMedia('(orientation: landscape) and (max-height: 560px)');
  private hideAt = 0;
  private swallowAt = -1e9;
  private room = document.getElementById('room')!;

  private el = {
    mode: $('vfd-mode'),
    count: $('vfd-count'),
    reelA: $('reel-a'),
    reelB: $('reel-b'),
    play: $<HTMLButtonElement>('k-play'),
    rew: $<HTMLButtonElement>('k-rew'),
    ff: $<HTMLButtonElement>('k-ff'),
    eject: $<HTMLButtonElement>('k-eject'),
    mute: $<HTMLButtonElement>('k-mute'),
    full: $<HTMLButtonElement>('k-full'),
    seek: $<HTMLInputElement>('k-seek'),
    track: $('track'),
    now: $('track-now'),
    end: $('track-end'),
    status: $('deck-status'),
    remote: $('remote'),
    screenPlay: $<HTMLButtonElement>('screen-play'),
    light: $('tv-light'),
  };

  constructor(
    private tv: TV,
    private hooks: DeckHooks,
  ) {
    const { el } = this;
    el.play.onclick = () => this.toggle();
    el.screenPlay.onclick = () => this.toggle();
    el.rew.onclick = () => this.skip(-10);
    el.ff.onclick = () => this.skip(10);
    el.mute.onclick = () => this.toggleMute();
    el.full.onclick = () => this.fullscreen();
    el.seek.addEventListener('input', () => {
      this.seeking = true;
      const val = +el.seek.value;
      const max = +el.seek.max || this.work?.runtime || 1;
      this.showPosition(val, max);
    });
    el.seek.addEventListener('change', () => {
      this.seeking = false;
      void this.inst?.seek(+el.seek.value);
      this.tv.static(0.5, true);
      this.showUi();
    });
    const cancelSeek = () => {
      if (!this.seeking) return;
      this.seeking = false;
      this.shown = -1;
    };
    el.seek.addEventListener('pointercancel', cancelSeek);
    el.seek.addEventListener('blur', cancelSeek);
    this.landscape.addEventListener('change', () => this.syncFull());
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) this.manualFull = false;
      this.syncFull();
    });
    // 전체 화면의 조작 보이기·숨기기: 화면을 누르면 번갈아, 데크를 만지거나 마우스를 움직이거나 키를 누르면 보인다
    trackInput();
    this.room.addEventListener(
      'pointerdown',
      (ev) => {
        if (!this.full) return;
        const onDeck = (ev.target as Element).closest('#deck');
        const touch = ev.pointerType !== 'mouse';
        // 데크가 숨은 채 손가락으로 눌렀으면 보이기만 하고 그 자리의 버튼은 누르지 않는다
        this.swallowAt = touch && this.room.dataset.ui === 'hide' ? performance.now() : -1e9;
        if (!onDeck && touch && this.room.dataset.ui === 'show' && this.state === 'playing') this.hideUi();
        else this.showUi();
      },
      true,
    );
    this.room.addEventListener('click', (ev) => swallow(ev, this.swallowAt, document.getElementById('deck')), true);
    this.room.addEventListener('pointermove', (ev) => ev.pointerType === 'mouse' && this.full && this.showUi());
    document.addEventListener('keydown', () => this.full && this.showUi(), true);
    this.idleClock();
  }

  /** 지금 전체 화면 감상인가 */
  get full() {
    return this.room.classList.contains('maxed');
  }
  private showUi(ms = 3000) {
    this.room.dataset.ui = 'show';
    this.hideAt = performance.now() + ms;
  }
  private hideUi() {
    this.room.dataset.ui = 'hide';
  }
  /** 전체 화면 여부를 다시 정한다(테이프·SCREEN·화면 방향·요소 전체 화면이 바뀔 때) */
  private syncFull() {
    const was = this.full;
    const on = !!this.work && (this.manualFull || this.landscape.matches);
    this.room.classList.toggle('maxed', on);
    // 토글 버튼: 이름은 그대로, 켜짐은 눌림 표시로
    this.el.full.setAttribute('aria-pressed', String(this.manualFull || !!document.fullscreenElement));
    if (on && !was) this.showUi();
    if (!on) delete this.room.dataset.ui;
  }

  get loaded() {
    return !!this.work;
  }
  get playing() {
    return this.state === 'playing';
  }

  /** 테이프를 넣는다. 제스처 안에서 불러야 소리가 바로 난다.
   *  gate가 풀리기 전까지는 TV를 건드리지 않는다(카세트가 데크에 들어가는 연출이 끝날 때까지). */
  async insert(work: Work, autoplay: boolean, gate: Promise<unknown> = Promise.resolve()) {
    if (this.work?.slug === work.slug && this.inst) return;
    this.eject(true);
    const token = ++this.token;
    this.work = work;
    this.wantPlay = autoplay;
    this.syncFull();
    const bus = wake();
    this.setState('loading');
    this.screenReady = false;
    void gate.then(() => {
      if (token !== this.token) return;
      this.screenReady = true;
      if (this.state !== 'loading') return;
      this.tv.set('loading');
      this.tv.static(0.6);
      this.tv.osd('tl', 'TRACKING');
      this.tv.osd('bl', `SS–${work.id}  ${work.title.toUpperCase()}`, 5000);
      this.tv.osd('c', '');
    });
    this.el.end.textContent = clock(work.runtime, false);
    this.el.seek.max = String(work.runtime);
    this.el.track.hidden = false;
    let inst: WorkInstance;
    try {
      const mod = peekWork(work.slug) ?? await loadWork(work.slug);
      if (token !== this.token) return;
      const host = this.tv.host;
      inst = mod.mount(host, {
        audio: bus.ctx,
        output: bus.work,
        screenReady: gate,
        reducedMotion: this.hooks.reduced(),
        onProgress: (p) => {
          if (token === this.token && this.state === 'loading' && this.screenReady) this.tv.osd('tl', 'TRACKING ' + '▮'.repeat(Math.round(p * 8)).padEnd(8, '▯'));
        },
      });
      this.inst = inst;
      if (autoplay) inst.unlock?.();
      this.el.seek.max = String(inst.duration || work.runtime);
      this.loop(this.renderRemote());
      await Promise.all([inst.ready, gate]);
    } catch {
      // 카세트가 들어가고 전원이 켜진 다음에만 실패 안내와 조작을 띄운다.
      await gate;
      if (token === this.token) this.fail();
      return;
    }
    if (token !== this.token) return;
    this.el.seek.max = String(inst.duration);
    this.el.end.textContent = clock(inst.duration, false);
    this.tv.static(0);
    this.tv.set('playing');
    this.tv.osd('tl', '');
    this.setState('ready');
    if (this.wantPlay) await this.play();
    else this.cue();
  }

  private cue() {
    this.tv.set('blue');
    this.tv.osd('c', '');
    this.tv.osd('tl', 'READY');
    this.el.screenPlay.hidden = false;
    this.el.screenPlay.focus({ preventScroll: true });
  }

  async play() {
    const inst = this.inst;
    if (!inst || this.state === 'loading' || this.state === 'rewinding') {
      this.wantPlay = true;
      return;
    }
    const { ctx } = wake();
    inst.unlock?.();
    this.el.screenPlay.hidden = true;
    delete this.tv.screen.dataset.stamp;
    this.tv.set('playing');
    this.tv.osd('c', '');
    try {
      await inst.play();
    } catch {
      if (this.inst === inst) this.cue();
      return;
    }
    if (this.inst !== inst) return;
    this.setState('playing');
    this.stopClockWatch = watchAudioClock(ctx, inst, () => {
      this.pause();
      this.showUi();
      this.tv.osd('tl', '오디오 출력 확인');
      const button = this.el.screenPlay;
      button.textContent = '▶ 다시 재생';
      button.classList.add('retry');
      button.hidden = false;
      button.focus({ preventScroll: true });
      this.hooks.announce('재생이 멈췄습니다. 소리 출력 장치를 확인하고 다시 재생해 주세요.');
    });
    this.tv.osd('tl', '▶ PLAY', 2200);
    this.hooks.announce(`${this.work?.title} 재생`);
  }
  pause() {
    if (!this.inst || this.state !== 'playing') return;
    this.inst.pause();
    this.setState('paused');
    this.tv.osd('tl', '❚❚ PAUSE');
    this.hooks.announce('일시정지');
  }
  toggle() {
    sfx.click();
    if (this.state === 'error' && this.work) {
      // 실패한 모듈은 브라우저가 문서 단위로 캐시한다. 모듈이 있으면 데크만 다시 준비한다.
      if (peekWork(this.work.slug)) void this.insert(this.work, true);
      else {
        refreshFailedPreloads();
        location.reload();
      }
    } else if (this.state === 'playing') this.pause();
    else void this.play();
  }
  skip(d: number) {
    if (!this.inst || this.state === 'loading' || this.state === 'rewinding') return;
    sfx.click();
    const t = Math.max(0, Math.min(this.inst.duration - 0.5, this.inst.time() + d));
    void this.inst.seek(t);
    if (this.state === 'ended') this.setState('paused');
    this.tv.static(0.55, true);
    this.tv.osd('tl', d < 0 ? '◀◀ REW' : '▶▶ FF', 1200);
    this.rot += d * 40;
    this.rotateReels();
  }
  private rotateReels() {
    const angle = this.rot.toFixed(1) + 'deg';
    this.el.reelA.style.setProperty('--rot', angle);
    this.el.reelB.style.setProperty('--rot', angle);
  }
  toggleMute() {
    sfx.click();
    this.muted = !this.muted;
    setMuted(this.muted);
    this.el.mute.setAttribute('aria-pressed', String(this.muted));
    this.el.mute.querySelector('.cap')!.innerHTML = icon(this.muted ? 'muted' : 'sound');
    this.el.mute.setAttribute('aria-label', this.muted ? '작품 소리 켜기 Mute' : '작품 소리 끄기 Mute');
    this.tv.osd('tr', this.muted ? 'MUTE' : 'VOL ▮▮▮▮▮▮', 1600);
  }
  /** SCREEN: 문서 전체를 전체 화면으로(작품 화면과 그 위에 뜬 데크). 요소 전체 화면이 없으면 창 가득으로만 */
  fullscreen() {
    if (!this.work) return;
    sfx.click();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (this.manualFull) this.manualFull = false;
    else {
      this.manualFull = true;
      const de = document.documentElement;
      if (de.requestFullscreen) void de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    this.syncFull();
  }
  /** Esc: 창 가득(요소 전체 화면이 아닌 것)을 끝낸다. 끝냈으면 true */
  exitFull() {
    if (!this.manualFull || document.fullscreenElement) return false;
    this.manualFull = false;
    this.syncFull();
    return true;
  }

  /** 꺼내기. quiet면 효과 없이 정리만 한다. */
  eject(quiet = false) {
    this.token++;
    if (!this.work) return;
    if (!quiet) sfx.eject();
    this.clearPlayback();
    this.work = null;
    this.wantPlay = false;
    this.manualFull = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    this.syncFull();
    this.el.screenPlay.hidden = true;
    delete this.tv.screen.dataset.stamp;
    this.setState('empty');
    this.idleClock();
  }

  private clearPlayback() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.seeking = false;
    const prev = this.inst;
    this.inst = null;
    try {
      prev?.dispose();
    } catch {
      // 초기화 도중에 실패한 작품의 DOM도 아래에서 비운다.
    }
    this.tv.host.replaceChildren();
    this.el.track.hidden = true;
    this.el.remote.hidden = true;
    this.el.remote.onclick = null;
    this.el.remote.replaceChildren();
    this.el.status.textContent = '';
    this.el.light.style.removeProperty('--level');
    this.tv.clearOsd();
    this.tv.static(0);
  }

  private fail() {
    this.clearPlayback();
    this.tv.set('blue');
    this.tv.osd('tl', 'NO SIGNAL');
    this.tv.osd('bl', '테이프를 읽지 못했습니다');
    this.setState('error');
    this.el.count.textContent = '–:––:––';
    this.el.count.classList.remove('blink');
    this.el.screenPlay.hidden = false;
    this.el.screenPlay.focus({ preventScroll: true });
    this.hooks.announce('테이프를 읽지 못했습니다. 다시 시도하거나 꺼낼 수 있습니다.');
  }

  private setState(s: Deck['state']) {
    this.stopClockWatch?.();
    this.stopClockWatch = undefined;
    if (this.state === 'playing' && s !== 'playing') this.el.light.style.removeProperty('--level');
    this.state = s;
    const loaded = s !== 'empty';
    const { el } = this;
    const error = s === 'error';
    for (const b of [el.mute, el.full, el.eject, el.play]) b.disabled = !loaded;
    el.rew.disabled = el.ff.disabled = !loaded || error;
    el.seek.disabled = s === 'loading' || s === 'rewinding' || !loaded || error;
    el.screenPlay.textContent = error ? '↻ 다시 시도' : '▶ PLAY';
    el.screenPlay.classList.toggle('retry', error);
    el.play.querySelector('.cap')!.innerHTML = icon(s === 'playing' ? 'pause' : 'play');
    el.play.querySelector('small')!.textContent = error ? 'Retry' : s === 'playing' ? 'Pause' : 'Play';
    el.play.setAttribute('aria-label', error ? '다시 시도 Retry' : s === 'playing' ? '일시정지 Pause' : '재생 Play');
    el.mode.textContent = {
      empty: 'NO TAPE',
      loading: 'LOAD',
      ready: 'STOP',
      playing: 'PLAY ▶',
      paused: 'PAUSE',
      rewinding: '◀◀ REW',
      ended: 'END ■',
      error: 'ERROR',
    }[s];
    document.getElementById('deck')!.dataset.state = s;
    // 멈추면 조작이 다시 보인다
    if (this.full && s !== 'playing') this.showUi();
  }

  private idleClock() {
    // 테이프가 없을 때 VCR 시계는 12:00에서 깜빡인다
    this.el.count.textContent = '12:00';
    this.el.count.classList.add('blink');
  }

  private renderRemote() {
    const ctrls = this.inst?.controls;
    const r = this.el.remote;
    r.replaceChildren();
    if (!ctrls?.length) {
      r.hidden = true;
      return;
    }
    r.hidden = false;
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', '작품 리모컨');
    r.innerHTML = ctrls
      .map((c) =>
        c.kind === 'choice'
          ? `<div class="rc-group" role="group" aria-label="${c.label}"><span class="rc-label">${c.label}</span>${c.options
              .map((o) => `<button class="rc" data-c="${c.id}" data-v="${o.value}" aria-pressed="${c.value() === o.value}">${o.label}</button>`)
              .join('')}</div>`
          : `<button class="rc rc-toggle" data-c="${c.id}" aria-pressed="${c.value()}">${c.label}</button>`,
      )
      .join('');
    return bindControls(r, ctrls, () => sfx.click());
  }

  private loop(sync?: () => void) {
    if (this.raf) return;
    this.el.count.classList.remove('blink');
    this.lastSec = this.shown = -1;
    this.last = performance.now();
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt, now);
      sync?.();
    };
    this.raf = requestAnimationFrame(step);
  }

  private showPosition(t: number, dur: number) {
    if (t === this.shown && dur === this.duration) return;
    const { el } = this;
    if (Math.floor(t) !== Math.floor(this.shown) || dur !== this.duration) {
      el.now.textContent = clock(t, false);
      el.seek.setAttribute('aria-valuetext', `${speakTime(t)} / ${speakTime(dur)}`);
    }
    this.shown = t;
    this.duration = dur;
    if (!this.seeking) el.seek.value = String(t);
    const p = dur ? Math.min(1, t / dur) : 0;
    el.seek.style.setProperty('--p', String(p));
    el.reelA.style.setProperty('--pack', (1 - p).toFixed(3));
    el.reelB.style.setProperty('--pack', p.toFixed(3));
  }

  private tick(dt: number, now: number) {
    const inst = this.inst;
    if (!inst) return;
    const { el } = this;
    const dur = inst.duration || this.work!.runtime;
    const t = this.state === 'rewinding' ? this.rewindT : inst.time();
    if (Math.floor(t) !== this.lastSec) {
      this.lastSec = Math.floor(t);
      el.count.textContent = clock(t);
    }
    if (!this.seeking) this.showPosition(t, dur);
    // 멈춰 있을 때에는 릴·시계·탐색 막대를 다시 쓰지 않는다.
    const speed = this.state === 'playing' ? 90 : this.state === 'rewinding' ? -1100 : 0;
    if (speed && !this.hooks.reduced()) {
      this.rot += speed * dt;
      this.rotateReels();
    }
    if (this.state === 'playing') el.light.style.setProperty('--level', level().toFixed(3));
    if (now - this.statusAt > 250) {
      this.statusAt = now;
      const status = inst.status?.() ?? '';
      if (el.status.textContent !== status) el.status.textContent = status;
    }
    // 전체 화면에서 재생 중 잠시 손을 놓으면 조작이 사라진다(키보드 초점이 데크에 있거나 탐색 중이면 둔다)
    if (this.full && this.state === 'playing' && this.room.dataset.ui === 'show' && now > this.hideAt && !this.seeking && !keyFocusIn(document.getElementById('deck')!)) this.hideUi();
    if (this.state === 'playing' && inst.isEnded()) void this.finish();
  }

  private rewindT = 0;
  private async finish() {
    const work = this.work!,
      inst = this.inst!,
      token = this.token;
    this.setState('ended');
    this.tv.osd('tl', '■ END');
    this.hooks.announce(`${work.title} 감상을 마쳤습니다. 테이프를 되감습니다.`);
    await new Promise((r) => setTimeout(r, 1400));
    if (token !== this.token) return;
    // 되감기: 카운터가 0으로 돌아가고 릴이 거꾸로 빠르게 돈다
    const from = inst.duration,
      dur = this.hooks.reduced() ? 0 : 2400;
    this.setState('rewinding');
    this.tv.set('blue');
    this.tv.osd('tl', '◀◀ REW');
    this.tv.osd('c', '되감는 중');
    sfx.rewind(dur / 1000);
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const run = () => {
        if (token !== this.token) return done();
        const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1;
        this.rewindT = from * (1 - k * k * (3 - 2 * k));
        if (k < 1) requestAnimationFrame(run);
        else done();
      };
      run();
    });
    if (token !== this.token) return;
    void inst.seek(0);
    this.setState('ended');
    this.tv.osd('tl', '■ STOP');
    const iso = stamp(work.slug);
    sfx.stamp();
    this.tv.screen.dataset.stamp = `반납 ${stampText(iso)}`;
    this.tv.osd('c', '');
    this.hooks.onStamped(work, iso);
    this.hooks.announce(`대여 카드에 ${stampText(iso)} 반납 도장을 찍었습니다. 다시 보려면 재생, 꺼내려면 꺼내기를 누르세요.`);
    this.el.screenPlay.hidden = false;
  }
}
