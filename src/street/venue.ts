// 건물 안: 공연장은 막이 열리는 무대에서, 극장은 카운트다운 뒤 스크린에서 작품을 본다.
// 3D 감상실(stage를 받으면): 방은 거리 렌더러가 3D로 그리고, 이 층은 투명해진다. 작품 화면(.v-frame)은
// 방의 스크린 자리에 정확히 겹쳐 둔다(placeFrame). 막·객석·빛은 3D가 맡고, 여기는 작품과 조작만.
// 홀덤카페는 작품 대신 카드 테이블(게임)에 앉는다: 재생 막대 없이 나가기만 있다.
// 작품은 공통 플레이어 계약(src/player/types.ts)대로 마운트하고, 소리는 아카이브의 공유 출력단으로 낸다.
// 조작은 평소에 보이지 않고, 포인터를 움직이거나 초점이 들어오면 아래 한 줄로 나타난다.
import { clock, escape as e, type Work } from '../catalog';
import type { WorkInstance } from '../player/types';
import { syncControls } from '../player/controls';
import { keyFocusIn, swallow, trackInput } from '../player/touch';
import { loadWork, peekWork } from '../works';
import { setMuted, wake } from '../room/sound';
import { stamp } from '../room/rental';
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

/** 조작 줄 아이콘(글자 대신). 소리·전체 화면은 눌림 표시(aria-pressed)에 따라 CSS가 두 모양 가운데 하나를 보인다 */
const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const ICON = {
  back: svg('<path d="M5.2 13.5A7 7 0 1 0 7 6.6"/><path d="M7.4 2.8 6.6 6.9l4.1.8"/><text x="12.4" y="15.6">10</text>'),
  fwd: svg('<path d="M18.8 13.5A7 7 0 1 1 17 6.6"/><path d="m16.6 2.8.8 4.1-4.1.8"/><text x="11.6" y="15.6">10</text>'),
  mute: svg('<path class="fill" d="M4 9h3.5L12 5v14l-4.5-4H4z"/><path class="on" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="off" d="m15.5 9.5 5 5m0-5-5 5"/>'),
  full: svg('<path class="on" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path class="off" d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/>'),
};

export class VenueRoom {
  private inst: WorkInstance | null = null;
  private work: Work | null = null;
  private venue: Venue | null = null;
  private nextWork: Work | null = null;
  private frameRect: { x: number; y: number; w: number; h: number } | null = null;
  private introTimer = 0;
  private token = 0;
  private raf = 0;
  private muted = false;
  private phase: Phase = 'enter';
  private hideAt = 0;
  private swallowAt = -1e9;
  private seeking = false;
  private stamped = false;
  /** 조작 줄 높이를 끝 화면 글줄의 자리(--bar-h)로 넘긴다: 좁은 화면에서 줄이 세 줄로 늘어도 겹치지 않게 */
  private barSize: ResizeObserver | null = null;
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
    private hooks: { reduced(): boolean; onExit(): void; onPhase?(p: Phase): void; onNext?(work: Work): void; onStamped?(work: Work, iso: string): void },
  ) {
    // 위임: 안의 내용은 열 때마다 새로 그리지만 듣는 곳은 하나
    el.addEventListener('click', (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-act], .v-start');
      if (!b) return;
      const act = b.classList.contains('v-start') ? 'play' : b.dataset.act;
      if (act === 'play') this.toggle();
      else if (act === 'next') this.goNext();
      else if (act === 'back') this.skip(-10);
      else if (act === 'fwd') this.skip(10);
      else if (act === 'mute') this.toggleMute();
      else if (act === 'full') this.fullscreen();
      else if (act === 'exit') this.hooks.onExit();
    });
    const show = () => this.showBar();
    // 마우스는 움직이면 조작 줄이 보인다. 터치는 화면을 누를 때마다 보이기·숨기기를 번갈아(조작 줄 안을 누르면 보이는 채로)
    el.addEventListener('pointermove', (ev) => ev.pointerType === 'mouse' && show());
    trackInput();
    el.addEventListener(
      'pointerdown',
      (ev) => {
        const onBar = (ev.target as Element).closest('.v-bar, .v-start');
        const touch = ev.pointerType !== 'mouse';
        // 줄이 숨은 채 손가락으로 눌렀으면 보이기만 하고 그 자리의 버튼은 누르지 않는다
        this.swallowAt = touch && this.el.dataset.ui === 'hide' ? performance.now() : -1e9;
        if (!onBar && touch && this.el.dataset.ui === 'show' && this.phase === 'playing') this.el.dataset.ui = 'hide';
        else show();
      },
      true,
    );
    el.addEventListener('click', (ev) => swallow(ev, this.swallowAt, this.el.querySelector('.v-bar')), true);
    el.addEventListener('focusin', show);
    document.addEventListener('fullscreenchange', () => this.syncFull());
  }

  get playing() {
    return this.phase === 'playing';
  }
  get failed() {
    return this.phase === 'error';
  }

  private readyP: Promise<void> = Promise.resolve();
  private readyRes: () => void = () => {};
  /** 지금 작품이 재생할 수 있게 되면 풀린다(3D 방은 그때 객석 조명을 낮춘다) */
  whenReady() {
    return this.readyP;
  }
  /** 작품 화면을 방 스크린의 화면 사각형에 맞춘다 */
  placeFrame(r: { x: number; y: number; w: number; h: number } | null) {
    this.frameRect = r;
    const f = this.el.querySelector<HTMLElement>('.v-frame');
    if (!f || !this.el.dataset.d3) return;
    if (!r) {
      f.style.visibility = 'hidden';
      return;
    }
    f.style.visibility = '';
    const px = (n: number) => `${Math.round(n)}px`;
    const s = f.style;
    if (s.left !== px(r.x) || s.top !== px(r.y) || s.width !== px(r.w) || s.height !== px(r.h)) {
      s.left = px(r.x);
      s.top = px(r.y);
      s.width = px(r.w);
      s.height = px(r.h);
    }
    if (this.phase === 'ended') this.placeOver();
  }
  /** 3D 방의 끝 화면 글줄 자리: 스크린 안 아래쪽(스크린이 조작 줄 뒤로 내려가면 조작 줄 바로 위).
   *  스크린 테두리·무대 조명 선·조작 줄에 걸치지 않게 한다(극장은 스크린이 조작 줄 가까이 내려와 테두리에 걸쳤다) */
  private placeOver() {
    const el = this.el;
    const line = el.querySelector<HTMLElement>('.v-over-line');
    const frame = el.querySelector<HTMLElement>('.v-frame');
    const bar = el.querySelector<HTMLElement>('.v-bar');
    if (!el.dataset.d3 || !line || !frame || !bar || frame.style.visibility === 'hidden') return;
    const f = frame.getBoundingClientRect(),
      b = bar.getBoundingClientRect(),
      H = el.clientHeight;
    // 글줄 아랫변의 화면 아래로부터 거리
    const bottom = H - Math.min(f.bottom, b.top) + 18;
    const v = `${Math.round(bottom)}px`;
    if (el.style.getPropertyValue('--over-pad') !== v) el.style.setProperty('--over-pad', v);
  }
  private probe: CanvasRenderingContext2D | null = null;
  /** 작품 화면의 평균색(0..1). 읽을 캔버스가 없거나 비었으면 null */
  sample() {
    const c = this.el.querySelector<HTMLCanvasElement>('.v-host canvas');
    if (!c || !c.width || !c.height) return null;
    this.probe ??= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
    const g = this.probe;
    if (!g) return null;
    try {
      g.clearRect(0, 0, 8, 8);
      g.drawImage(c, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      let r = 0,
        gg = 0,
        b = 0,
        a = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        gg += d[i + 1];
        b += d[i + 2];
        a += d[i + 3];
      }
      if (a < 64 * 8) return null;
      const n = 64 * 255;
      return { r: r / n, g: gg / n, b: b / n };
    } catch {
      return null;
    }
  }
  private wave: Uint8Array<ArrayBuffer> | null = null;
  /** 작품 소리 크기(0..1) */
  level() {
    if (!this.inst || this.phase !== 'playing') return 0;
    const an = wake().analyser;
    this.wave ??= new Uint8Array(an.fftSize);
    an.getByteTimeDomainData(this.wave);
    let s = 0;
    for (const v of this.wave) s += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(s / this.wave.length) * 3.2);
  }

  /** 제스처 안에서 부른다: 오디오를 깨우고, 받아 둔 작품이면 바로 올린다. 같은 방에서 작품을 바꿀 때도 쓴다 */
  open(work: Work, venue: Venue, opts?: { stage?: Promise<void>; nextWork?: Work | null; switching?: boolean }) {
    const token = ++this.token;
    clearTimeout(this.introTimer);
    this.introTimer = 0;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.barSize?.disconnect();
    this.barSize = null;
    // 이전 작품 자원을 확실히 정리한 뒤 다음 작품을 올린다
    this.inst?.dispose();
    this.inst = null;
    this.game?.dispose();
    this.game = null;
    this.seeking = false;
    this.stamped = false;
    this.statusAt = 0;
    this.work = work;
    this.venue = venue;
    this.nextWork = opts?.nextWork ?? null;
    const el = this.el;
    el.hidden = false;
    el.dataset.venue = venue.id;
    delete el.dataset.kind;
    const d3 = !!opts?.stage;
    if (d3) el.dataset.d3 = '1';
    else delete el.dataset.d3;
    el.classList.remove('staged', 'lit');
    if (opts?.switching && !d3) el.classList.remove('dim');
    el.innerHTML = this.template(work, venue, d3, this.nextWork);
    if (d3 && this.frameRect) this.placeFrame(this.frameRect);
    this.syncMute();
    this.syncFull();
    this.setPhase('enter');
    this.bind();
    removeEventListener('keydown', this.gameKey, true);
    addEventListener('keydown', this.keyHandler);
    const bus = wake();
    const reduced = this.hooks.reduced();
    this.readyP = new Promise<void>((ok) => (this.readyRes = ok));
    // 들어서는 시간: 3D 방이면 자리에 앉고 조명이 낮아질 때까지(극장은 그 뒤 카운트다운),
    // 아니면 공연장은 객석 조명이 꺼지고 막이 열린다, 극장은 카운트다운
    const intro = d3
      ? opts!.stage!.then(
          () =>
            new Promise<void>((ok) => {
              if (token !== this.token) return ok();
              el.classList.add('staged');
              if (reduced || venue.id !== 'cinema') return ok();
              this.introTimer = window.setTimeout(ok, 3200);
            }),
        )
      : new Promise<void>((ok) => {
          if (reduced) return ok();
          this.introTimer = window.setTimeout(ok, venue.id === 'cinema' ? 3200 : venue.id === 'gallery' ? 1400 : 2000);
        });
    requestAnimationFrame(() => token === this.token && el.classList.add('dim'));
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
      let inst: WorkInstance | null = null;
      try {
        inst = mod.mount(host, {
          audio: bus.ctx,
          output: bus.work,
          reducedMotion: reduced,
          onProgress: () => {},
        });
        this.inst = inst;
        inst.unlock?.();
        inst.ready.then(() => token === this.token && this.readyRes()).catch(() => {});
        this.renderControls();
        this.loop();
        await Promise.all([inst.ready, intro]);
      } catch {
        if (token === this.token) {
          this.cleanupWork(host);
          this.fail();
        }
        return;
      }
      if (token !== this.token) return;
      el.querySelector<HTMLElement>('.v-end-time')!.textContent = clock(inst.duration, false);
      el.querySelector<HTMLInputElement>('.v-seek')!.max = String(inst.duration);
      el.classList.add('lit');
      await this.play();
    };
    void go();
    if (opts?.switching) this.say(`${this.nextLabel(venue)}, ${work.title} 준비 중`);
    el.querySelector<HTMLElement>('.v-title')?.focus({ preventScroll: true });
  }

  /** 홀덤카페: 테이블에 앉는다. 제스처 안에서 부른다(공유 오디오를 깨운다) */
  openGame(venue: Venue) {
    const token = ++this.token;
    this.work = null;
    this.stamped = false;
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
    clearTimeout(this.introTimer);
    this.introTimer = 0;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    removeEventListener('keydown', this.keyHandler);
    removeEventListener('keydown', this.gameKey, true);
    this.barSize?.disconnect();
    this.barSize = null;
    this.el.style.removeProperty('--bar-h');
    this.el.style.removeProperty('--over-pad');
    this.game?.dispose();
    this.game = null;
    delete this.el.dataset.kind;
    delete this.el.dataset.d3;
    this.el.classList.remove('staged');
    this.inst?.dispose();
    this.inst = null;
    this.work = null;
    this.venue = null;
    this.nextWork = null;
    this.frameRect = null;
    this.seeking = false;
    this.stamped = false;
    this.statusAt = 0;
    this.readyRes();
    if (this.muted) setMuted(false);
    this.muted = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    this.el.classList.remove('dim', 'lit', 'maxed');
    this.el.replaceChildren();
    this.el.hidden = true;
  }

  private nextLabel(v: Venue | null) {
    return v?.id === 'cinema' ? '다음 상영' : v?.id === 'gallery' ? '다음 작품' : '다음 곡';
  }

  private template(w: Work, v: Venue, d3 = false, next: Work | null = null) {
    const cinema = v.id === 'cinema',
      gallery = v.id === 'gallery';
    const nextLbl = this.nextLabel(v);
    const nextBtn = next
      ? `<button class="v-btn v-next" data-act="next" aria-label="${e(`${nextLbl}: ${next.title}`)}" title="${e(`${nextLbl}: ${next.title}`)}" hidden>${e(nextLbl)}<span aria-hidden="true"> ›</span></button>`
      : '';
    // 3D 방에서는 막·객석·빛을 방이 그린다. 극장은 카운트다운(상영 전)과 엔딩 크레딧(끝난 뒤)을 스크린 위에
    const leader = '<div class="v-leader" aria-hidden="true"><i></i><span class="n3">3</span><span class="n2">2</span><span class="n1">1</span></div>';
    const credits = `<div class="v-credits" aria-hidden="true"><div><small>${e(v.name)}</small><b>${e(w.title)}</b><span>${e(w.credits)}</span><span>${e(w.rights)}</span></div></div>`;
    const inFrame = d3 ? (cinema ? leader + credits : '') : cinema ? leader : gallery ? '' : '<div class="v-drape l" aria-hidden="true"></div><div class="v-drape r" aria-hidden="true"></div>';
    const room = d3 ? '' : cinema ? '<div class="v-seats" aria-hidden="true"></div><div class="v-beam" aria-hidden="true"></div>' : gallery ? '<div class="v-spot" aria-hidden="true"></div>' : '<div class="v-footlights" aria-hidden="true"></div>';
    return `
    ${d3 ? '' : '<div class="v-house" aria-hidden="true"></div>'}
    <div class="v-stage">
      <div class="v-frame">
        <div class="v-host"></div>
        ${inFrame}
        <button class="v-start" hidden>▶ 시작</button>
      </div>
    </div>
    ${room}
    <h2 class="v-title" tabindex="-1"><small>${e(v.name)}</small>${e(w.title)}</h2>
    <div class="v-bar" role="group" aria-label="감상 조작">
      <button class="v-btn v-play" data-act="play" aria-label="재생" disabled>재생</button>
      ${nextBtn}
      <span class="v-time"><span class="v-now">0:00</span><span aria-hidden="true"> / </span><span class="v-end-time">${clock(w.runtime, false)}</span></span>
      <input class="v-seek" type="range" min="0" max="${w.runtime}" step="0.1" value="0" aria-label="재생 위치" disabled>
      <button class="v-btn v-icon" data-act="back" aria-label="10초 뒤로" title="10초 뒤로 (←)">${ICON.back}</button>
      <button class="v-btn v-icon" data-act="fwd" aria-label="10초 앞으로" title="10초 앞으로 (→)">${ICON.fwd}</button>
      <button class="v-btn v-icon v-mute" data-act="mute" aria-label="소리 끄기" aria-pressed="false" title="소리 끄기 (M)">${ICON.mute}</button>
      <button class="v-btn v-icon v-full" data-act="full" aria-label="전체 화면" aria-pressed="false" title="전체 화면 (F)">${ICON.full}</button>
      <div class="v-ctrls" role="group" aria-label="작품 조작"></div>
      <button class="v-btn v-exit" data-act="exit">나가기</button>
    </div>
    <p class="v-status" aria-hidden="true"></p>
    <!-- 끝 화면은 글줄만 띄운다. 다시 보기(재생 자리)·다음 곡·나가기는 조작 줄에 -->
    <div class="v-over" hidden>
      <p class="v-over-line"></p>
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
    const bar = el.querySelector<HTMLElement>('.v-bar')!;
    this.barSize?.disconnect();
    this.barSize = new ResizeObserver(() => {
      el.style.setProperty('--bar-h', `${bar.offsetHeight}px`);
      if (this.phase === 'ended') this.placeOver();
    });
    this.barSize.observe(bar);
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
    const token = this.token;
    if (!inst) return;
    wake();
    inst.unlock?.();
    try {
      await inst.play();
    } catch {
      if (token !== this.token) return;
      // 소리를 막는 브라우저: 한 번 더 눌러 시작한다
      const s = this.el.querySelector<HTMLButtonElement>('.v-start');
      if (s) {
        s.hidden = false;
        s.focus({ preventScroll: true });
      }
      this.setPhase('paused');
      return;
    }
    if (token !== this.token) return;
    this.el.querySelector<HTMLButtonElement>('.v-start')!.hidden = true;
    this.setPhase('playing');
    this.say(`${this.work?.title} 시작`);
  }
  private goNext() {
    if (this.phase !== 'ended' || !this.nextWork) return;
    const next = this.nextWork;
    this.nextWork = null;
    this.hooks.onNext?.(next);
  }
  private toggle() {
    if (!this.inst) return;
    if (this.phase === 'playing') {
      this.inst.pause();
      // 멈춘 시각을 바로 적는다(느린 기기에서는 다음 프레임까지 이전 시각이 남아 있다)
      this.el.querySelector('.v-now')!.textContent = clock(this.inst.time(), false);
      this.setPhase('paused');
      this.say('일시정지');
    } else if (this.phase === 'ended') this.again();
    else if (this.phase === 'paused') void this.play();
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
    this.syncMute();
  }
  private syncMute() {
    // 이름은 그대로 두고 눌림 표시로 꺼짐을 알린다(아이콘은 눌림 표시를 따라 스피커 ↔ 스피커에 ×)
    const b = this.el.querySelector<HTMLButtonElement>('[data-act="mute"]');
    if (!b) return;
    b.setAttribute('aria-pressed', String(this.muted));
    b.title = this.muted ? '소리 켜기 (M)' : '소리 끄기 (M)';
  }
  private again() {
    if (!this.inst) return;
    this.stamped = false;
    void this.inst.seek(0);
    this.el.classList.add('lit');
    void this.play();
  }
  /** 전체 화면: 작품 화면만 화면 가득(조작 줄은 그대로 뜬다). 요소 전체 화면이 없는 기기(아이폰 사파리)는 창 가득으로 */
  private fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (this.el.classList.contains('maxed')) this.el.classList.remove('maxed');
    else if (this.el.requestFullscreen) void this.el.requestFullscreen().catch(() => this.el.classList.add('maxed'));
    else this.el.classList.add('maxed');
    this.syncFull();
  }
  private syncFull() {
    const on = !!document.fullscreenElement || this.el.classList.contains('maxed');
    const b = this.el.querySelector<HTMLButtonElement>('[data-act="full"]');
    if (!b) return;
    // 이름은 그대로 두고 눌림 표시로 켜짐을 알린다(아이콘은 펼치기 ↔ 접기)
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? '전체 화면 끄기 (F)' : '전체 화면 (F)';
  }
  private cleanupWork(host?: HTMLElement | null) {
    clearTimeout(this.introTimer);
    this.introTimer = 0;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const prev = this.inst;
    this.inst = null;
    try {
      prev?.dispose();
    } catch {
      /* 정리 중 예외는 무시 */
    }
    host?.replaceChildren();
    const ctrls = this.el.querySelector<HTMLElement>('.v-ctrls');
    if (ctrls) {
      ctrls.hidden = true;
      ctrls.replaceChildren();
    }
  }
  private fail() {
    this.setPhase('error');
    this.readyRes();
    const over = this.el.querySelector<HTMLElement>('.v-over')!;
    over.hidden = false;
    over.querySelector('.v-over-line')!.textContent = '작품을 불러오지 못했습니다';
    this.say('작품을 불러오지 못했습니다. 나갈 수 있습니다.');
    this.showBar();
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.el.dataset.phase = p;
    this.hooks.onPhase?.(p);
    const playBtn = this.el.querySelector<HTMLButtonElement>('.v-play');
    if (playBtn) {
      const ready = p === 'playing' || p === 'paused' || p === 'ended';
      playBtn.disabled = !ready;
      // 끝나면 재생 자리가 다시 보기가 된다(처음부터 다시). 탐색·10초 이동으로 끝을 벗어나면 다시 재생
      const name = p === 'playing' ? '일시정지' : p === 'ended' ? '다시 보기' : '재생';
      playBtn.textContent = name;
      playBtn.setAttribute('aria-label', name);
      this.el.querySelector<HTMLInputElement>('.v-seek')!.disabled = !ready;
    }
    const nextBtn = this.el.querySelector<HTMLButtonElement>('.v-next');
    if (nextBtn) nextBtn.hidden = p !== 'ended' || !this.nextWork;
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
    box.innerHTML = ctrls
      .map((c) =>
        c.kind === 'choice'
          ? `<span class="v-group" role="group" aria-label="${e(c.label)}"><span class="v-label">${e(c.label)}</span>${c.options
              .map((o) => `<button class="v-btn v-opt" data-c="${e(c.id)}" data-v="${e(o.value)}" aria-pressed="${c.value() === o.value}">${e(o.label)}</button>`)
              .join('')}</span>`
          : `<button class="v-btn v-opt" data-c="${e(c.id)}" aria-pressed="${c.value()}">${e(c.label)}</button>`,
      )
      .join('');
    // 누른 뒤에는 다시 그리지 않고 눌림 표시만 고친다(초점도 그대로). 재생을 따라가는 표시는 loop()에서
    box.onclick = (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-c]');
      const c = b && ctrls.find((x) => x.id === b.dataset.c);
      if (!b || !c) return;
      if (c.kind === 'choice') c.set(b.dataset.v!);
      else c.set(!c.value());
      syncControls(box, ctrls);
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
      // 구간·장면 표시가 재생과 탐색을 따라간다(작품이 스스로 바꾼 값까지)
      const ctrlBox = inst.controls?.length ? this.el.querySelector('.v-ctrls') : null;
      if (ctrlBox) syncControls(ctrlBox, inst.controls!);
      // 재생 중 잠시 손을 놓으면 조작 줄이 사라진다(키보드 초점이 줄에 있으면 둔다. 터치로 누른 뒤 남은 초점은 셈하지 않는다)
      const focusIn = keyFocusIn(this.el.querySelector('.v-bar'));
      if (this.phase === 'playing' && now > this.hideAt && !focusIn && this.el.dataset.ui !== 'hide') this.el.dataset.ui = 'hide';
      const ended = inst.isEnded();
      if (!ended) this.stamped = false;
      if (this.phase === 'playing' && ended) {
        this.setPhase('ended');
        if (this.work && !this.stamped) {
          this.stamped = true;
          const iso = stamp(this.work.slug);
          this.hooks.onStamped?.(this.work, iso);
        }
        this.el.classList.remove('lit');
        this.el.querySelector('.v-over-line')!.textContent = ({ cinema: '상영이 끝났습니다', gallery: '전시를 다 보았습니다' } as Record<string, string>)[this.el.dataset.venue ?? ''] ?? '막이 내렸습니다';
        this.placeOver();
        const next = this.nextWork;
        this.say(next ? `끝났습니다. 다시 보거나 ${this.nextLabel(this.venue)}으로 넘어가거나 나갈 수 있습니다.` : '끝났습니다. 다시 보거나 나갈 수 있습니다.');
        this.el.querySelector<HTMLButtonElement>('.v-play')?.focus({ preventScroll: true });
        this.showBar();
      }
    };
    this.raf = requestAnimationFrame(step);
  }
}
