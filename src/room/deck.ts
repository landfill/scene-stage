// 비디오 데크: 테이프 한 개의 재생 세션.
// 작품 모듈을 TV 화면에 올리고, 데크 버튼·카운터·릴·탐색 막대·작품별 리모컨을 묶는다.
// 전체 화면(SCREEN, 또는 낮은 가로 화면에서 감상할 때 저절로): 작품 화면이 창을 채우고, 데크는 그 아래쪽에 얇게 떠서
// 손을 대면 나타나고 재생 중 잠시 두면 사라진다(화면을 다시 누르면 바로 숨는다). 멈춰 있을 때는 늘 보인다.
import { clock, type Work } from '../catalog';
import type { WorkInstance } from '../player/types';
import { syncControls } from '../player/controls';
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
  private raf = 0;
  private muted = false;
  private state: 'empty' | 'loading' | 'ready' | 'playing' | 'paused' | 'rewinding' | 'ended' = 'empty';
  private rot = 0;
  private last = 0;
  private statusAt = 0;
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
      el.now.textContent = clock(val, false);
      el.seek.style.setProperty('--p', String(Math.min(1, val / max)));
    });
    el.seek.addEventListener('change', () => {
      this.seeking = false;
      void this.inst?.seek(+el.seek.value);
      this.tv.static(0.5, true);
      this.showUi();
    });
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
    let mod = peekWork(work.slug);
    try {
      mod ??= await loadWork(work.slug);
    } catch {
      if (token === this.token) this.fail('테이프를 읽지 못했습니다');
      return;
    }
    if (token !== this.token) return;
    const host = this.tv.host;
    const inst = mod.mount(host, {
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
    this.renderRemote();
    this.el.seek.max = String(inst.duration || work.runtime);
    this.loop();
    try {
      await Promise.all([inst.ready, gate]);
    } catch {
      if (token === this.token) this.fail('테이프를 읽지 못했습니다');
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
    wake();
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
    if (this.state === 'playing') this.pause();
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
  }
  toggleMute() {
    sfx.click();
    this.muted = !this.muted;
    setMuted(this.muted);
    this.el.mute.setAttribute('aria-pressed', String(this.muted));
    this.el.mute.querySelector('.cap')!.innerHTML = icon(this.muted ? 'muted' : 'sound');
    this.el.mute.setAttribute('aria-label', this.muted ? '작품 소리 켜기' : '작품 소리 끄기');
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
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.inst?.dispose();
    this.inst = null;
    this.work = null;
    this.wantPlay = false;
    this.manualFull = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    this.syncFull();
    this.el.screenPlay.hidden = true;
    this.el.track.hidden = true;
    this.el.remote.hidden = true;
    this.el.remote.replaceChildren();
    this.el.status.textContent = '';
    delete this.tv.screen.dataset.stamp;
    this.el.light.style.removeProperty('--level');
    this.tv.clearOsd();
    this.tv.static(0);
    this.setState('empty');
    this.idleClock();
  }

  private fail(msg: string) {
    this.tv.static(0.9);
    this.tv.set('blue');
    this.tv.osd('c', msg);
    this.tv.osd('tl', 'NO SIGNAL');
    this.setState('ready');
  }

  private setState(s: Deck['state']) {
    this.state = s;
    const loaded = s !== 'empty';
    const { el } = this;
    for (const b of [el.rew, el.ff, el.mute, el.full, el.eject]) b.disabled = !loaded;
    el.play.disabled = !loaded;
    el.seek.disabled = s === 'loading' || s === 'rewinding' || !loaded;
    el.play.querySelector('.cap')!.innerHTML = icon(s === 'playing' ? 'pause' : 'play');
    el.play.querySelector('small')!.textContent = s === 'playing' ? 'Pause' : 'Play';
    el.play.setAttribute('aria-label', s === 'playing' ? '일시정지' : '재생');
    el.mode.textContent = {
      empty: 'NO TAPE',
      loading: 'LOAD',
      ready: 'STOP',
      playing: 'PLAY ▶',
      paused: 'PAUSE',
      rewinding: '◀◀ REW',
      ended: 'END ■',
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
    r.onclick = (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button.rc');
      if (!b) return;
      const c = ctrls.find((x) => x.id === b.dataset.c);
      if (!c) return;
      sfx.click();
      if (c.kind === 'choice') c.set(b.dataset.v!);
      else c.set(!c.value());
      // 다시 그리지 않고 눌림 표시만 고친다(초점도 그대로). 재생을 따라가는 표시는 tick()에서
      syncControls(r, ctrls);
    };
  }

  private loop() {
    if (this.raf) return;
    this.last = performance.now();
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt, now);
    };
    this.raf = requestAnimationFrame(step);
  }

  private tick(dt: number, now: number) {
    const inst = this.inst;
    if (!inst) return;
    const { el } = this;
    const dur = inst.duration || this.work!.runtime;
    const t = this.state === 'rewinding' ? this.rewindT : inst.time();
    el.count.classList.remove('blink');
    el.count.textContent = clock(t);
    if (!this.seeking) {
      el.seek.value = String(t);
      el.now.textContent = clock(t, false);
    }
    const shown = this.seeking ? +el.seek.value : t;
    const p = dur ? Math.min(1, shown / dur) : 0;
    el.seek.style.setProperty('--p', String(p));
    // 릴: 재생 중엔 천천히, 되감을 땐 거꾸로 빠르게. 테이프 양은 진행률을 따라 옮겨 간다.
    const speed = this.state === 'playing' ? 90 : this.state === 'rewinding' ? -1100 : 0;
    if (!this.hooks.reduced()) this.rot += speed * dt;
    for (const [reel, pack] of [
      [el.reelA, 1 - p],
      [el.reelB, p],
    ] as const) {
      reel.style.setProperty('--rot', this.rot.toFixed(1) + 'deg');
      reel.style.setProperty('--pack', pack.toFixed(3));
    }
    // TV 빛이 방에 번진다: 작품 소리의 크기를 따라 숨 쉰다
    el.light.style.setProperty('--level', this.state === 'playing' ? level().toFixed(3) : '0');
    if (now - this.statusAt > 250) {
      this.statusAt = now;
      el.status.textContent = inst.status?.() ?? '';
    }
    // 리모컨의 구간·장면 표시가 재생과 탐색을 따라간다(작품이 스스로 바꾼 값까지)
    if (inst.controls?.length) syncControls(el.remote, inst.controls);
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
