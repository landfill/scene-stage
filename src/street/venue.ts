// 건물 안: 공연장은 막이 열리는 무대에서, 극장은 카운트다운 뒤 스크린에서 작품을 본다.
// 홀덤카페는 작품 대신 카드 테이블(게임)에 앉는다: 재생 막대 없이 나가기만 있다.
// 작품은 공통 플레이어 계약(src/player/types.ts)대로 마운트하고, 소리는 아카이브의 공유 출력단으로 낸다.
// 조작은 평소에 보이지 않고, 포인터를 움직이거나 초점이 들어오면 아래 한 줄로 나타난다.
import { clock, escape as e, type Work } from '../catalog';
import type { WorkInstance } from '../player/types';
import { loadWork, peekWork } from '../works';
import { setMuted, wake } from '../room/sound';
import type { Venue } from './layout';
import { HOLDEM } from '../games/holdem/meta';
import type { GameInstance } from '../games/holdem/index';

const loadGame = () => import('../games/holdem/index');
let gameMod: ReturnType<typeof loadGame> | null = null;
/** 카페 앞에 서면 미리 받아 둔다 */
export function preloadGame() {
  gameMod ??= loadGame();
  gameMod.catch(() => (gameMod = null));
  return gameMod;
}

type Phase = 'enter' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export class VenueRoom {
  private inst: WorkInstance | null = null;
  private work: Work | null = null;
  private token = 0;
  private raf = 0;
  private muted = false;
  private phase: Phase = 'enter';
  private hideAt = 0;
  private seeking = false;
  private statusAt = 0;
  private keyHandler = (ev: KeyboardEvent) => this.onKey(ev);
  private game: GameInstance | null = null;
  // 게임이 먼저 키를 받기 전에(잡는 단계) 본다: 용어집이 열려 있으면 Esc는 게임이 서랍을 닫는 데 쓴다
  private gameKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !this.game || this.game.busy() || document.fullscreenElement) return;
    ev.preventDefault();
    // 거리의 Esc(건물 앞에서 물러서기)까지 이어지지 않게
    ev.stopPropagation();
    this.hooks.onExit();
  };

  constructor(
    private el: HTMLElement,
    private hooks: { reduced(): boolean; onExit(): void },
  ) {
    // 위임: 안의 내용은 열 때마다 새로 그리지만 듣는 곳은 하나
    el.addEventListener('click', (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-act], .v-start');
      if (!b) return;
      const act = b.classList.contains('v-start') ? 'play' : b.dataset.act;
      if (act === 'play') this.toggle();
      else if (act === 'back') this.skip(-10);
      else if (act === 'fwd') this.skip(10);
      else if (act === 'mute') this.toggleMute();
      else if (act === 'again') this.again();
      else if (act === 'exit') this.hooks.onExit();
    });
    const show = () => this.showBar();
    el.addEventListener('pointermove', show);
    el.addEventListener('pointerdown', show);
    el.addEventListener('focusin', show);
  }

  get playing() {
    return this.phase === 'playing';
  }

  /** 제스처 안에서 부른다: 오디오를 깨우고, 받아 둔 작품이면 바로 올린다 */
  open(work: Work, venue: Venue) {
    const token = ++this.token;
    this.work = work;
    const el = this.el;
    el.hidden = false;
    el.dataset.venue = venue.id;
    el.innerHTML = this.template(work, venue);
    this.setPhase('enter');
    this.bind();
    addEventListener('keydown', this.keyHandler);
    const bus = wake();
    const reduced = this.hooks.reduced();
    // 들어서는 시간: 공연장은 객석 조명이 꺼지고 막이 열린다, 극장은 카운트다운
    const intro = new Promise<void>((ok) => {
      if (reduced) return ok();
      setTimeout(ok, venue.id === 'cinema' ? 3200 : venue.id === 'gallery' ? 1400 : 2000);
    });
    requestAnimationFrame(() => el.classList.add('dim'));
    const go = async () => {
      let mod = peekWork(work.slug);
      try {
        mod ??= await loadWork(work.slug);
      } catch {
        if (token === this.token) this.fail();
        return;
      }
      if (token !== this.token) return;
      this.setPhase('loading');
      const host = el.querySelector<HTMLElement>('.v-host')!;
      const inst = mod.mount(host, {
        audio: bus.ctx,
        output: bus.work,
        reducedMotion: reduced,
        onProgress: () => {},
      });
      this.inst = inst;
      inst.unlock?.();
      this.renderControls();
      this.loop();
      try {
        await Promise.all([inst.ready, intro]);
      } catch {
        if (token === this.token) this.fail();
        return;
      }
      if (token !== this.token) return;
      el.querySelector<HTMLElement>('.v-end-time')!.textContent = clock(inst.duration, false);
      el.querySelector<HTMLInputElement>('.v-seek')!.max = String(inst.duration);
      el.classList.add('lit');
      await this.play();
    };
    void go();
    el.querySelector<HTMLElement>('.v-title')?.focus({ preventScroll: true });
  }

  /** 홀덤카페: 테이블에 앉는다. 제스처 안에서 부른다(공유 오디오를 깨운다) */
  openGame(venue: Venue) {
    const token = ++this.token;
    this.work = null;
    const el = this.el;
    el.hidden = false;
    el.dataset.venue = venue.id;
    el.dataset.kind = 'game';
    el.dataset.ui = 'show';
    el.innerHTML = `
    <div class="v-house" aria-hidden="true"></div>
    <div class="v-lamp" aria-hidden="true"></div>
    <div class="v-table"><div class="v-host"></div></div>
    <div class="v-top">
      <h2 class="v-title" tabindex="-1"><small>${e(venue.en)} · ${e(venue.name)}</small><span class="sr">${e(HOLDEM.title)}</span></h2>
      <a class="v-btn v-origin" href="${e(HOLDEM.originalUrl)}" target="_blank" rel="noopener noreferrer">원본 ↗</a>
      <button class="v-btn v-exit" data-act="exit">나가기</button>
    </div>
    <p class="v-over-line v-fail" hidden>테이블을 펴지 못했습니다</p>
    <p class="sr v-live" aria-live="polite"></p>`;
    addEventListener('keydown', this.gameKey, true);
    const bus = wake();
    requestAnimationFrame(() => el.classList.add('dim'));
    preloadGame()
      .then((m) => {
        if (token !== this.token) return;
        this.game = m.mountGame(el.querySelector<HTMLElement>('.v-host')!, { audio: bus.ctx, output: bus.work, reducedMotion: this.hooks.reduced() });
        el.classList.add('lit');
        this.say(`${venue.name} ${venue.en}, ${HOLDEM.title}에 앉았습니다`);
      })
      .catch(() => {
        if (token === this.token) el.querySelector<HTMLElement>('.v-fail')!.hidden = false;
      });
    el.querySelector<HTMLElement>('.v-title')?.focus({ preventScroll: true });
  }

  close() {
    this.token++;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    removeEventListener('keydown', this.keyHandler);
    removeEventListener('keydown', this.gameKey, true);
    this.game?.dispose();
    this.game = null;
    delete this.el.dataset.kind;
    this.inst?.dispose();
    this.inst = null;
    this.work = null;
    if (this.muted) setMuted(false);
    this.muted = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    this.el.classList.remove('dim', 'lit');
    this.el.replaceChildren();
    this.el.hidden = true;
  }

  private template(w: Work, v: Venue) {
    const cinema = v.id === 'cinema',
      gallery = v.id === 'gallery';
    return `
    <div class="v-house" aria-hidden="true"></div>
    <div class="v-stage">
      <div class="v-frame">
        <div class="v-host"></div>
        ${cinema ? '<div class="v-leader" aria-hidden="true"><i></i><span class="n3">3</span><span class="n2">2</span><span class="n1">1</span></div>' : gallery ? '' : '<div class="v-drape l" aria-hidden="true"></div><div class="v-drape r" aria-hidden="true"></div>'}
        <button class="v-start" hidden>▶ 시작</button>
      </div>
    </div>
    ${cinema ? '<div class="v-seats" aria-hidden="true"></div><div class="v-beam" aria-hidden="true"></div>' : gallery ? '<div class="v-spot" aria-hidden="true"></div>' : '<div class="v-footlights" aria-hidden="true"></div>'}
    <h2 class="v-title" tabindex="-1"><small>${e(v.name)}</small>${e(w.title)}</h2>
    <div class="v-bar" role="group" aria-label="감상 조작">
      <button class="v-btn v-play" data-act="play" aria-label="재생" disabled>재생</button>
      <span class="v-time"><span class="v-now">0:00</span><span aria-hidden="true"> / </span><span class="v-end-time">${clock(w.runtime, false)}</span></span>
      <input class="v-seek" type="range" min="0" max="${w.runtime}" step="0.1" value="0" aria-label="재생 위치" disabled>
      <button class="v-btn" data-act="back" aria-label="10초 뒤로">−10초</button>
      <button class="v-btn" data-act="fwd" aria-label="10초 앞으로">+10초</button>
      <button class="v-btn" data-act="mute" aria-pressed="false">소리 끄기</button>
      <div class="v-ctrls" role="group" aria-label="작품 조작"></div>
      <button class="v-btn v-exit" data-act="exit">나가기</button>
    </div>
    <p class="v-status" aria-hidden="true"></p>
    <div class="v-over" hidden>
      <p class="v-over-line"></p>
      <div class="v-over-acts"><button class="v-btn" data-act="again">다시 보기</button><button class="v-btn v-exit" data-act="exit">나가기</button></div>
    </div>
    <p class="sr v-live" aria-live="polite"></p>`;
  }

  private bind() {
    const el = this.el;
    const seek = el.querySelector<HTMLInputElement>('.v-seek')!;
    seek.addEventListener('input', () => {
      this.seeking = true;
      el.querySelector('.v-now')!.textContent = clock(+seek.value, false);
    });
    seek.addEventListener('change', () => {
      this.seeking = false;
      void this.inst?.seek(+seek.value);
      if (this.phase === 'ended') this.setPhase('paused');
    });
    this.showBar();
  }

  private showBar() {
    this.el.dataset.ui = 'show';
    this.hideAt = performance.now() + 2600;
  }

  private onKey(ev: KeyboardEvent) {
    if (ev.target instanceof HTMLInputElement && ev.key !== 'Escape') return;
    if (ev.key === ' ' && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      this.toggle();
    } else if (ev.key === 'ArrowLeft') this.skip(-10);
    else if (ev.key === 'ArrowRight') this.skip(10);
    else if (ev.key === 'm' || ev.key === 'M') this.toggleMute();
    else if (ev.key === 'f' || ev.key === 'F') this.fullscreen();
    else if (ev.key === 'Escape' && !document.fullscreenElement) {
      ev.preventDefault();
      this.hooks.onExit();
      return;
    }
    this.showBar();
  }

  private async play() {
    const inst = this.inst;
    if (!inst) return;
    wake();
    inst.unlock?.();
    try {
      await inst.play();
    } catch {
      // 소리를 막는 브라우저: 한 번 더 눌러 시작한다
      const s = this.el.querySelector<HTMLButtonElement>('.v-start');
      if (s) {
        s.hidden = false;
        s.focus({ preventScroll: true });
      }
      this.setPhase('paused');
      return;
    }
    this.el.querySelector<HTMLButtonElement>('.v-start')!.hidden = true;
    this.setPhase('playing');
    this.say(`${this.work?.title} 시작`);
  }
  private toggle() {
    if (!this.inst) return;
    if (this.phase === 'playing') {
      this.inst.pause();
      // 멈춘 시각을 바로 적는다(느린 기기에서는 다음 프레임까지 이전 시각이 남아 있다)
      this.el.querySelector('.v-now')!.textContent = clock(this.inst.time(), false);
      this.setPhase('paused');
      this.say('일시정지');
    } else if (this.phase === 'paused' || this.phase === 'ended') void this.play();
  }
  private skip(d: number) {
    const inst = this.inst;
    if (!inst || this.phase === 'enter' || this.phase === 'loading') return;
    void inst.seek(Math.max(0, Math.min(inst.duration - 0.5, inst.time() + d)));
    if (this.phase === 'ended') this.setPhase('paused');
  }
  private toggleMute() {
    this.muted = !this.muted;
    setMuted(this.muted);
    const b = this.el.querySelector<HTMLButtonElement>('[data-act="mute"]')!;
    b.setAttribute('aria-pressed', String(this.muted));
    b.textContent = this.muted ? '소리 켜기' : '소리 끄기';
  }
  private again() {
    if (!this.inst) return;
    void this.inst.seek(0);
    this.el.classList.add('lit');
    void this.play();
  }
  private fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.el.requestFullscreen?.().catch(() => {});
  }
  private fail() {
    this.setPhase('error');
    const over = this.el.querySelector<HTMLElement>('.v-over')!;
    over.hidden = false;
    over.querySelector('.v-over-line')!.textContent = '작품을 불러오지 못했습니다';
    over.querySelector<HTMLButtonElement>('[data-act="again"]')!.hidden = true;
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.el.dataset.phase = p;
    const playBtn = this.el.querySelector<HTMLButtonElement>('.v-play');
    if (playBtn) {
      const ready = p === 'playing' || p === 'paused' || p === 'ended';
      playBtn.disabled = !ready;
      playBtn.textContent = p === 'playing' ? '일시정지' : '재생';
      playBtn.setAttribute('aria-label', p === 'playing' ? '일시정지' : '재생');
      this.el.querySelector<HTMLInputElement>('.v-seek')!.disabled = !ready;
    }
    const over = this.el.querySelector<HTMLElement>('.v-over');
    if (over && p !== 'error') over.hidden = p !== 'ended';
  }
  private say(t: string) {
    const l = this.el.querySelector('.v-live');
    if (!l) return;
    l.textContent = '';
    requestAnimationFrame(() => (l.textContent = t));
  }

  private renderControls() {
    const box = this.el.querySelector<HTMLElement>('.v-ctrls')!;
    const ctrls = this.inst?.controls ?? [];
    box.hidden = !ctrls.length;
    const draw = () => {
      box.innerHTML = ctrls
        .map((c) =>
          c.kind === 'choice'
            ? `<span class="v-group" role="group" aria-label="${e(c.label)}"><span class="v-label">${e(c.label)}</span>${c.options
                .map((o) => `<button class="v-btn v-opt" data-c="${e(c.id)}" data-v="${e(o.value)}" aria-pressed="${c.value() === o.value}">${e(o.label)}</button>`)
                .join('')}</span>`
            : `<button class="v-btn v-opt" data-c="${e(c.id)}" aria-pressed="${c.value()}">${e(c.label)}</button>`,
        )
        .join('');
    };
    draw();
    box.onclick = (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-c]');
      const c = b && ctrls.find((x) => x.id === b.dataset.c);
      if (!b || !c) return;
      if (c.kind === 'choice') c.set(b.dataset.v!);
      else c.set(!c.value());
      draw();
      box.querySelector<HTMLButtonElement>(`button[data-c="${b.dataset.c}"]${b.dataset.v ? `[data-v="${b.dataset.v}"]` : ''}`)?.focus();
    };
  }

  private loop() {
    if (this.raf) return;
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      const inst = this.inst;
      if (!inst) return;
      const t = inst.time();
      if (!this.seeking) {
        this.el.querySelector('.v-now')!.textContent = clock(t, false);
        const s = this.el.querySelector<HTMLInputElement>('.v-seek')!;
        s.value = String(t);
        s.style.setProperty('--p', String(inst.duration ? t / inst.duration : 0));
      }
      if (now - this.statusAt > 300) {
        this.statusAt = now;
        this.el.querySelector('.v-status')!.textContent = inst.status?.() ?? '';
      }
      // 재생 중 잠시 손을 놓으면 조작 줄이 사라진다
      const focusIn = this.el.querySelector('.v-bar')?.contains(document.activeElement);
      if (this.phase === 'playing' && now > this.hideAt && !focusIn && this.el.dataset.ui !== 'hide') this.el.dataset.ui = 'hide';
      if (this.phase === 'playing' && inst.isEnded()) {
        this.setPhase('ended');
        this.el.classList.remove('lit');
        this.el.querySelector('.v-over-line')!.textContent = ({ cinema: '상영이 끝났습니다', gallery: '전시를 다 보았습니다' } as Record<string, string>)[this.el.dataset.venue ?? ''] ?? '막이 내렸습니다';
        this.say('끝났습니다. 다시 보거나 나갈 수 있습니다.');
        this.el.querySelector<HTMLButtonElement>('.v-over [data-act="again"]')?.focus({ preventScroll: true });
        this.showBar();
      }
    };
    this.raf = requestAnimationFrame(step);
  }
}
