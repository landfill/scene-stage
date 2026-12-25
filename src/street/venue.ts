import { pianoSound } from '../works/piano-recital/sound-choice';
// 건물 안: 공연장은 막이 열리는 무대에서, 극장은 카운트다운 뒤 스크린에서 작품을 본다.
// 3D 감상실(stage를 받으면): 방은 거리 렌더러가 3D로 그리고, 이 층은 투명해진다. 작품 화면(.v-frame)은
// 방의 스크린 자리에 정확히 겹쳐 둔다(placeFrame). 막·객석·빛은 3D가 맡고, 여기는 작품과 조작만.
// 홀덤카페는 작품 대신 카드 테이블(게임)에 앉는다: 재생 막대 없이 나가기만 있다.
// 작품은 공통 플레이어 계약(src/player/types.ts)대로 마운트하고, 소리는 아카이브의 공유 출력단으로 낸다.
// 조작은 평소에 보이지 않고, 포인터를 움직이거나 초점이 들어오면 아래 한 줄로 나타난다.
// 위층 감상실(#46): 24번가 극장은 1층 로비에서 계단으로 2층 상영관에 올라간다. 걷는 동안에는 조작 줄 대신 '자리로 바로 가기'와 나가기만 둔다(startWalk).
// 곁방(#46): 상영관과 영사실은 조작 줄에서 오간다. 작품은 그대로 두고 방만 바뀐다(main.ts의 changeSpot).
// 이어 보기(#123): 재생 중 몇 초마다와 나갈 때 작품별 자리를 적고, 다시 들어오면 그 자리(또는 링크의 ?t=)부터 튼다.
import { clock, escape as e, type Work } from '../catalog';
import type { WorkInstance } from '../player/types';
import { bindControls, speakTime } from '../player/controls';
import { refreshFailedPreloads } from '../player/preload-retry';
import { horizontalWheel, keyFocusIn, swallow, trackInput } from '../player/touch';
import { loadWork, peekWork } from '../works';
import { setMuted, wake } from '../room/sound';
import { watchAudioClock } from '../player/audio-clock';
import { stamp } from '../room/rental';
import { clearResume, resumable, saveResume, sceneStart } from '../player/resume';
import { recitalScenes } from './recital-scenes';
import { ScenePicker } from './scene-picker';
import { observePlayback, perf } from './perf';
import { placeUrl, ro, spotName, type SpotId, type Venue } from './layout';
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
/** 처음이 아닌 자리에서 시작하기: 장면 시각 링크(?t=) 또는 적어 둔 이어 보기 자리 */
export type StartAt = { t: number; from: 'link' | 'resume' };
/** 재생 중 이어 보기 자리를 적는 간격(ms) */
const SAVE_EVERY = 5000;

/** 클립보드에 글을 넣는다. 클립보드 API를 쓸 수 없으면(보안 문맥·권한) 숨은 입력 칸으로 복사를 시도한다 */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* 아래 방법으로 */
  }
  const prev = document.activeElement as HTMLElement | null;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0', opacity: '0' });
  document.body.append(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  prev?.focus({ preventScroll: true });
  return ok;
}

/** 조작 줄 아이콘(글자 대신). 소리·전체 화면은 눌림 표시(aria-pressed)에 따라 CSS가 두 모양 가운데 하나를 보인다 */
const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const ICON = {
  back: svg('<path d="M5.2 13.5A7 7 0 1 0 7 6.6"/><path d="M7.4 2.8 6.6 6.9l4.1.8"/><text x="12.4" y="15.6">10</text>'),
  fwd: svg('<path d="M18.8 13.5A7 7 0 1 1 17 6.6"/><path d="m16.6 2.8.8 4.1-4.1.8"/><text x="11.6" y="15.6">10</text>'),
  mute: svg('<path class="fill" d="M4 9h3.5L12 5v14l-4.5-4H4z"/><path class="on" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="off" d="m15.5 9.5 5 5m0-5-5 5"/>'),
  full: svg('<path class="on" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path class="off" d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>'),
};

export class VenueRoom {
  private scenes = new ScenePicker('venue-scenes', t => this.jumpToScene(t));
  private inst: WorkInstance | null = null;
  private stopClockWatch?: () => void;
  private work: Work | null = null;
  private venue: Venue | null = null;
  private nextWork: Work | null = null;
  private frameRect: { x: number; y: number; w: number; h: number } | null = null;
  private introTimer = 0;
  private token = 0;
  private raf = 0;
  private ctrlsRaf = 0;
  private muted = false;
  private phase: Phase = 'enter';
  private playback?: ReturnType<typeof observePlayback>;
  private hideAt = 0;
  private swallowAt = -1e9;
  private seeking = false;
  private stamped = false;
  /** 처음이 아닌 자리에서 시작했으면 그 시각(그동안 재생 버튼 옆에 '처음부터'를 둔다). 처음부터 보면 0 */
  private from = 0;
  private fromKind: StartAt['from'] = 'resume';
  /** 첫 재생을 알릴 때 이어 본다는 말을 붙인다 */
  private greet = false;
  private savedAt = 0;
  /** 상태 글줄(.v-status)에 잠깐 띄운 알림이 사라질 때 */
  private noteUntil = 0;
  /** 조작 줄 높이를 끝 화면 글줄의 자리(--bar-h)로 넘긴다: 좁은 화면에서 줄이 세 줄로 늘어도 겹치지 않게 */
  private barSize: ResizeObserver | null = null;
  private barRaf = 0;
  private statusAt = 0;
  /** 지금 있는 자리와, 곁방으로 옮겨 가는 중인지, 로비에서 감상실로 걸어가는 중인지 */
  private spot: SpotId = 'seat';
  private moving = false;
  private walking = false;
  /** 조작 줄이 막 바뀐 때(로비 → 감상실)에는 이 시각까지 누름을 받지 않는다: 사라진 단추를 누르려던 손이 그 자리의 다른 단추를 누르지 않게 */
  private deafUntil = 0;
  private keyHandler = (ev: KeyboardEvent) => this.onKey(ev);
  private game: GameInstance | null = null;
  // 게임이 먼저 키를 받기 전에(잡는 단계) 본다: 용어집이 열려 있으면 Esc는 게임이 서랍을 닫는 데 쓴다
  private gameKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !this.game || this.game.busy() || document.fullscreenElement) return;
    ev.preventDefault();
    // 거리의 Esc(건물 앞에서 물러서기)까지 이어지지 않게
    ev.stopPropagation();
    this.hooks.onExit('front');
  };

  constructor(
    private el: HTMLElement,
    private hooks: {
      reduced(): boolean;
      preferCanvas2D?(): boolean;
      onExit(destination: 'street' | 'front'): void;
      onPhase?(p: Phase): void;
      onNext?(work: Work): void;
      onStamped?(work: Work, iso: string): void;
      onSpot?(): void;
      onSkip?(): void;
      onMute?(): void;
    },
  ) {
    // 위임: 안의 내용은 열 때마다 새로 그리지만 듣는 곳은 하나
    el.addEventListener('click', (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-act], .v-start');
      // 로비를 걷는 동안에는 화면 어디를 눌러도 자리로 바로 간다
      if (!b) return void (this.walking && this.hooks.onSkip?.());
      const act = b.classList.contains('v-start') ? 'play' : b.dataset.act;
      if (act === 'play') this.toggle();
      else if (act === 'next') this.goNext();
      else if (act === 'restart') this.restart();
      else if (act === 'link') void this.copyLink();
      else if (act === 'back') this.skip(-10);
      else if (act === 'fwd') this.skip(10);
      else if (act === 'mute') this.toggleMute();
      else if (act === 'full') this.fullscreen();
      else if (act === 'spot') this.goSpot();
      else if (act === 'skip') this.hooks.onSkip?.();
      else if (act === 'exit') this.hooks.onExit('street');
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
    el.addEventListener(
      'click',
      (ev) => {
        // detail 0은 키보드로 누른 것: 그대로 둔다
        if (ev.detail > 0 && performance.now() < this.deafUntil) {
          ev.preventDefault();
          ev.stopPropagation();
        } else swallow(ev, this.swallowAt, this.el.querySelector('.v-bar'));
      },
      true,
    );
    el.addEventListener('focusin', show);
    document.addEventListener('fullscreenchange', () => this.syncFull());
    document.addEventListener('fullscreenerror', () => this.syncFull());
    // 탭을 닫거나 다른 창으로 넘어가도 이어 볼 자리를 남긴다
    addEventListener('pagehide', () => this.persist());
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.persist());
  }

  get playing() {
    return this.phase === 'playing';
  }
  get state() {
    return this.phase;
  }
  get silent() {
    return this.muted;
  }
  /** 상영한 몫(0..1): 영사실의 릴이 그만큼 감긴다 */
  get progress() {
    if (this.phase === 'ended') return 1;
    const inst = this.inst;
    if (!inst || !(inst.duration > 0) || (this.phase !== 'playing' && this.phase !== 'paused')) return 0;
    return Math.min(1, inst.time() / inst.duration);
  }
  /** 지금 끝 화면에서 나가는 작품만 해당한다. 다시 보기·탐색·다음 작품으로 넘어가면 끝 기록을 물려주지 않는다. */
  get endedSlug() {
    return this.phase === 'ended' && this.stamped ? this.work?.slug : undefined;
  }
  get failed() {
    return this.phase === 'error';
  }
  /** 처음이 아닌 자리에서 시작하는가(극장은 카운트다운 없이 바로 상영한다) */
  get midway() {
    return this.from > 0;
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
    // 스크린이 화면 가운데에 있지 않은 방(영사실)에서는 글줄도 스크린을 따라간다
    const x = `${Math.round(f.left + f.width / 2 - el.clientWidth / 2)}px`;
    if (el.style.getPropertyValue('--over-x') !== x) el.style.setProperty('--over-x', x);
  }
  private probe: CanvasRenderingContext2D | null = null;
  /** 작품 화면의 평균색(0..1). 읽을 캔버스가 없거나 비었으면 null */
  sample() {
    // 끝 화면에서는 작품이 가려진다. 마지막 조명 색을 두고 캔버스를 다시 읽지 않는다.
    if (this.phase === 'ended') return null;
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
  open(work: Work, venue: Venue, opts?: { stage?: Promise<void>; nextWork?: Work | null; switching?: boolean; start?: StartAt; spot?: SpotId }) {
    const start = perf.enabled ? performance.now() : 0;
    this.playback?.stop();
    // 같은 방에서 작품을 바꾸면 앞 작품의 자리를 먼저 적는다
    this.persist();
    const token = ++this.token;
    clearTimeout(this.introTimer);
    this.introTimer = 0;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    cancelAnimationFrame(this.ctrlsRaf);
    this.ctrlsRaf = 0;
    cancelAnimationFrame(this.barRaf);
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
    this.from = 0;
    this.greet = true;
    this.noteUntil = 0;
    this.work = work;
    this.venue = venue;
    this.nextWork = opts?.nextWork ?? null;
    this.spot = opts?.spot ?? 'seat';
    this.moving = this.walking = false;
    const el = this.el;
    delete el.dataset.moving;
    delete el.dataset.walk;
    el.hidden = false;
    el.dataset.venue = venue.id;
    delete el.dataset.kind;
    delete el.dataset.from;
    const d3 = !!opts?.stage;
    if (d3) el.dataset.d3 = '1';
    else delete el.dataset.d3;
    el.classList.remove('staged', 'lit');
    if (opts?.switching && !d3) el.classList.remove('dim');
    el.innerHTML = this.template(work, venue, d3, this.nextWork);
    this.renderMarkers(work, work.runtime);
    const reduced = this.hooks.reduced();
    this.scenes.setWork(work, reduced);
    if (!this.scenes.el.hidden) el.querySelector('.v-link')!.after(this.scenes.el);
    if (d3 && this.frameRect) this.placeFrame(this.frameRect);
    this.syncMute();
    this.syncFull();
    this.syncSpot();
    this.setPhase('enter');
    this.bind();
    removeEventListener('keydown', this.gameKey, true);
    addEventListener('keydown', this.keyHandler);
    const bus = wake();
    this.playback = perf.enabled && d3 ? observePlayback(work.slug, bus.ctx, start) : undefined;
    this.readyP = new Promise<void>((ok) => (this.readyRes = ok));
    // 들어서는 시간: 3D 방이면 자리에 앉고 조명이 낮아질 때까지(극장은 그 뒤 카운트다운),
    // 아니면 공연장은 객석 조명이 꺼지고 막이 열린다, 극장은 카운트다운
    const intro = d3
      ? opts!.stage!.then(
          () =>
            new Promise<void>((ok) => {
              if (token !== this.token) return ok();
              el.classList.add('staged');
              // 중간부터 트는 상영은 카운트다운(필름 머리) 없이 바로 시작한다
              if (reduced || venue.id !== 'cinema' || this.from > 0) return ok();
              this.introTimer = window.setTimeout(ok, 3200);
            }),
        )
      : new Promise<void>((ok) => {
          if (reduced) return ok();
          const midway = (opts?.start?.t ?? 0) > 0;
          this.introTimer = window.setTimeout(ok, venue.id === 'cinema' && !midway ? 3200 : venue.id === 'gallery' ? 1400 : 2000);
        });
    requestAnimationFrame(() => token === this.token && el.classList.add('dim'));
    const go = async () => {
      let mod = peekWork(work.slug);
      try {
        mod ??= await loadWork(work.slug);
      } catch {
        if (token === this.token) this.fail(opts?.start);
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
          preferCanvas2D: this.hooks.preferCanvas2D?.(),
          onProgress: () => {},
        });
        this.inst = inst;
        inst.unlock?.();
        // 준비되면 시작 자리로 먼저 옮기고 나서 알린다(방이 조명을 낮추고 작품 화면을 보일 때 이미 그 장면이게)
        inst.ready
          .then(() => {
            if (token !== this.token) return;
            this.playback?.ready();
            this.applyStart(inst!, opts?.start);
            this.readyRes();
          })
          .catch(() => {});
        this.loop(this.renderControls());
        await Promise.all([inst.ready, intro]);
      } catch {
        if (token === this.token) {
          this.cleanupWork(host);
          this.fail(opts?.start);
        }
        return;
      }
      if (token !== this.token) return;
      el.querySelector<HTMLElement>('.v-end-time')!.textContent = clock(inst.duration, false);
      const seek = el.querySelector<HTMLInputElement>('.v-seek')!;
      seek.max = String(inst.duration);
      this.renderMarkers(work, inst.duration);
      this.syncSeekVisual(seek, inst.time(), inst.duration);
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
      <h2 id="venue-title" class="v-title" tabindex="-1"><small>${e(venue.en)} · ${e(venue.name)}</small><span class="sr">${e(HOLDEM.title)}</span></h2>
      <a class="v-btn v-origin" href="${e(HOLDEM.originalUrl)}" target="_blank" rel="noopener noreferrer">원본 ↗</a>
      <button class="v-btn v-exit" data-act="exit" aria-keyshortcuts="Escape" title="거리로 나가기">나가기</button>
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
    this.stopClockWatch?.();
    this.stopClockWatch = undefined;
    this.playback?.stop();
    this.playback = undefined;
    this.scenes.setWork(null);
    this.persist();
    this.token++;
    clearTimeout(this.introTimer);
    this.introTimer = 0;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    cancelAnimationFrame(this.ctrlsRaf);
    this.ctrlsRaf = 0;
    cancelAnimationFrame(this.barRaf);
    removeEventListener('keydown', this.keyHandler);
    removeEventListener('keydown', this.gameKey, true);
    this.barSize?.disconnect();
    this.barSize = null;
    this.el.style.removeProperty('--bar-h');
    this.el.style.removeProperty('--over-pad');
    this.el.style.removeProperty('--over-x');
    this.spot = 'seat';
    this.moving = this.walking = false;
    this.deafUntil = 0;
    delete this.el.dataset.spot;
    delete this.el.dataset.moving;
    delete this.el.dataset.walk;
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
    this.from = 0;
    this.greet = false;
    this.noteUntil = 0;
    delete this.el.dataset.from;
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
    // 곁방은 3D 방에서만 오간다. 글은 syncSpot이 지금 자리에 맞춰 적는다
    const spotBtn = d3 && v.sideRooms ? '<button class="v-btn v-side" data-act="spot" disabled></button>' : '';
    const skipBtn = d3 && v.upstairs ? '<button class="v-btn v-skip" data-act="skip">자리로 바로 가기</button>' : '';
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
    <h2 id="venue-title" class="v-title" tabindex="-1"><small>${e(v.name)}</small>${e(w.title)}</h2>
    <div class="v-bar" role="group" aria-label="감상 조작">
      <button class="v-btn v-play" data-act="play" aria-keyshortcuts="Space" aria-label="재생" disabled>재생</button>
      <button class="v-btn v-restart" data-act="restart" aria-label="처음부터 보기" title="처음부터 보기" hidden>처음부터</button>
      ${nextBtn}
      <span class="v-time"><span class="v-now">0:00</span><span aria-hidden="true"> / </span><span class="v-end-time">${clock(w.runtime, false)}</span></span>
      <div class="v-seek-wrap">
        <span class="v-markers" aria-hidden="true"></span>
        <input class="v-seek" type="range" min="0" max="${w.runtime}" step="0.1" value="0" aria-label="재생 위치" aria-valuetext="${e(`${speakTime(0)} / ${speakTime(w.runtime)}`)}" disabled>
        <span class="v-tip" aria-hidden="true" hidden></span>
      </div>
      <button class="v-btn v-icon" data-act="back" aria-keyshortcuts="ArrowLeft" title="10초 뒤로 (←)">${ICON.back}<span class="sr">10초 뒤로</span></button>
      <button class="v-btn v-icon" data-act="fwd" aria-keyshortcuts="ArrowRight" title="10초 앞으로 (→)">${ICON.fwd}<span class="sr">10초 앞으로</span></button>
      <button class="v-btn v-icon v-mute" data-act="mute" aria-keyshortcuts="M" aria-label="소리 끄기" aria-pressed="false" title="소리 끄기 (M)">${ICON.mute}</button>
      <button class="v-btn v-icon v-full" data-act="full" aria-keyshortcuts="F" aria-label="전체 화면" aria-pressed="false" title="전체 화면 (F)">${ICON.full}</button>
      <button class="v-btn v-icon v-link" data-act="link" aria-label="이 장면 링크 복사" title="이 장면 링크 복사" disabled>${ICON.link}</button>
      ${spotBtn}
      ${skipBtn}
      <div class="v-ctrls-row" hidden>
        <button class="v-btn v-ctrls-nav prev" type="button" data-cnav="-1" aria-label="작품 조작 왼쪽 보기" tabindex="-1" hidden>‹</button>
        <div class="v-ctrls" role="group" aria-label="작품 조작" hidden></div>
        <button class="v-btn v-ctrls-nav next" type="button" data-cnav="1" aria-label="작품 조작 오른쪽 보기" tabindex="-1" hidden>›</button>
      </div>
      <button class="v-btn v-exit" data-act="exit" aria-keyshortcuts="Escape" title="거리로 나가기">나가기</button>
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
    const tip = el.querySelector<HTMLElement>('.v-tip')!;
    const showTip = (t: number, dur: number, ratio: number) => {
      if (!(dur > 0)) return;
      const pct = Math.max(0, Math.min(1, ratio));
      const scene = this.work && recitalScenes.get(this.work.slug)?.find(([at]) => Math.abs(at - t) <= Math.max(2.5, dur * 0.032));
      tip.textContent = scene ? `${clock(t, false)} · ${scene[1]}` : clock(t, false);
      tip.style.setProperty('--x', `${(pct * 100).toFixed(2)}%`);
      tip.hidden = false;
    };
    const hideTip = () => {
      tip.hidden = true;
    };
    seek.addEventListener('input', () => {
      this.seeking = true;
      const val = +seek.value;
      const dur = +seek.max || this.inst?.duration || this.work?.runtime || 0;
      el.querySelector('.v-now')!.textContent = clock(val, false);
      this.syncSeekVisual(seek, val, dur);
      if (dur > 0) showTip(val, dur, val / dur);
      this.showBar();
    });
    seek.addEventListener('change', () => {
      this.seeking = false;
      hideTip();
      const val = +seek.value;
      const dur = +seek.max || this.inst?.duration || this.work?.runtime || 0;
      this.syncSeekVisual(seek, val, dur);
      void this.inst?.seek(val);
      if (this.phase === 'ended') this.setPhase('paused');
      if (this.phase === 'paused') this.persist(val);
    });
    seek.addEventListener('pointermove', (ev) => {
      if (seek.disabled || ev.pointerType !== 'mouse') return;
      const dur = +seek.max || this.inst?.duration || this.work?.runtime || 0;
      if (!(dur > 0)) return;
      const r = seek.getBoundingClientRect();
      if (!(r.width > 0)) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      showTip(ratio * dur, dur, ratio);
    });
    seek.addEventListener('pointerleave', () => {
      if (!this.seeking) hideTip();
    });
    const cancelSeek = () => {
      hideTip();
      if (!this.seeking) return;
      this.seeking = false;
      const t = this.inst?.time() ?? 0;
      seek.value = String(t);
      el.querySelector('.v-now')!.textContent = clock(t, false);
      this.syncSeekVisual(seek, t, +seek.max);
    };
    seek.addEventListener('pointercancel', cancelSeek);
    seek.addEventListener('blur', cancelSeek);

    const ctrlsRow = el.querySelector<HTMLElement>('.v-ctrls-row')!;
    const ctrls = el.querySelector<HTMLElement>('.v-ctrls')!;
    ctrls.addEventListener('scroll', () => this.scheduleCtrlsScroll(), { passive: true });
    horizontalWheel(ctrls);
    ctrls.addEventListener('focusin', (ev) => {
      const target = (ev.target as Element).closest<HTMLElement>('.v-opt');
      if (!target || ctrls.scrollWidth <= ctrls.clientWidth) return;
      target.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: this.hooks.reduced() ? 'instant' : 'smooth' });
    });
    ctrlsRow.addEventListener('click', (ev) => {
      const nav = (ev.target as Element).closest<HTMLButtonElement>('.v-ctrls-nav[data-cnav]');
      if (!nav) return;
      const dir = Number(nav.dataset.cnav);
      ctrls.scrollBy({
        left: dir * Math.max(120, ctrls.clientWidth * 0.9),
        behavior: this.hooks.reduced() ? 'instant' : 'smooth',
      });
      this.showBar();
    });

    const bar = el.querySelector<HTMLElement>('.v-bar')!;
    this.barSize?.disconnect();
    this.barSize = new ResizeObserver(() => {
      // 관찰 중 조상의 스타일을 바꾸면 WebKit에서 같은 줄을 다시 측정한다.
      // 줄을 바꾸거나 감상실을 떠난 뒤 이전 크기가 적용되지 않게 한다.
      cancelAnimationFrame(this.barRaf);
      this.barRaf = requestAnimationFrame(() => {
        const height = bar.offsetHeight + 'px';
        if (el.style.getPropertyValue('--bar-h') !== height) el.style.setProperty('--bar-h', height);
        if (this.phase === 'ended') this.placeOver();
      });
      this.scheduleCtrlsScroll();
    });
    this.barSize.observe(bar);
    this.showBar();
  }

  private renderMarkers(work: Work, dur: number) {
    const box = this.el.querySelector<HTMLElement>('.v-markers');
    if (!box) return;
    const list = recitalScenes.get(work.slug);
    if (!list?.length || !(dur > 0)) {
      box.replaceChildren();
      return;
    }
    box.innerHTML = list
      .filter(([at]) => at > 0 && at < dur)
      .map(([at]) => `<i style="left:${((at / dur) * 100).toFixed(2)}%"></i>`)
      .join('');
  }

  private syncSeekVisual(seek: HTMLInputElement, t: number, dur: number) {
    const p = dur > 0 ? Math.max(0, Math.min(1, t / dur)) : 0;
    seek.style.setProperty('--p', String(p));
    const v = `${speakTime(t)} / ${speakTime(dur)}`;
    if (seek.getAttribute('aria-valuetext') !== v) seek.setAttribute('aria-valuetext', v);
  }

  private scheduleCtrlsScroll() {
    if (this.ctrlsRaf) return;
    this.ctrlsRaf = requestAnimationFrame(() => {
      this.ctrlsRaf = 0;
      const row = this.el.querySelector<HTMLElement>('.v-ctrls-row');
      const ctrls = this.el.querySelector<HTMLElement>('.v-ctrls');
      if (!row || !ctrls || row.hidden) return;
      const left = ctrls.scrollLeft;
      const max = ctrls.scrollWidth - ctrls.clientWidth;
      const hasL = max > 2 && left > 2;
      const hasR = max > 2 && left < max - 2;
      const prev = row.querySelector<HTMLButtonElement>('.v-ctrls-nav.prev');
      const next = row.querySelector<HTMLButtonElement>('.v-ctrls-nav.next');
      if (prev) prev.hidden = !hasL;
      if (next) next.hidden = !hasR;
      const mode = hasL && hasR ? 'lr' : hasL ? 'l' : hasR ? 'r' : '';
      if (ctrls.dataset.scroll !== mode) ctrls.dataset.scroll = mode;
    });
  }

  private showBar(ms = 2600) {
    this.el.dataset.ui = 'show';
    this.hideAt = Math.max(this.hideAt, performance.now() + ms);
  }

  private onKey(ev: KeyboardEvent) {
    if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey || ev.defaultPrevented) return;
    if (ev.target instanceof HTMLInputElement && ev.key !== 'Escape') {
      this.showBar();
      return;
    }
    if (this.walking && (ev.key === ' ' || ev.key === 'Enter') && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      this.hooks.onSkip?.();
      return;
    }
    if (this.walking && ev.key !== 'Escape') return;
    if (ev.key === ' ' && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      this.toggle();
    } else if (ev.key === 'ArrowLeft') this.skip(-10);
    else if (ev.key === 'ArrowRight') this.skip(10);
    else if (ev.key.toLowerCase() === 'm' || ev.code === 'KeyM') this.toggleMute();
    else if (ev.key.toLowerCase() === 'f' || ev.code === 'KeyF') this.fullscreen();
    else if (ev.key.toLowerCase() === 'u' || ev.code === 'KeyU') this.goSpot();
    else if (ev.key === 'Escape') {
      if (document.fullscreenElement) return;
      ev.preventDefault();
      if (this.el.classList.contains('maxed')) {
        this.el.classList.remove('maxed');
        this.syncFull();
        this.showBar();
        return;
      }
      this.hooks.onExit('front');
      return;
    }
    this.showBar();
  }

  private offerPlay(text: string) {
    this.setPhase('paused');
    this.showBar();
    const start = this.el.querySelector<HTMLButtonElement>('.v-start')!;
    start.textContent = text;
    start.hidden = false;
    start.focus({ preventScroll: true });
  }
  private async play() {
    const inst = this.inst;
    const token = this.token;
    if (!inst) return;
    const { ctx } = wake();
    inst.unlock?.();
    try {
      await inst.play();
    } catch {
      if (token !== this.token) return;
      // 소리를 막는 브라우저: 한 번 더 눌러 시작한다
      this.offerPlay('▶ 시작');
      return;
    }
    if (token !== this.token) return;
    this.el.querySelector<HTMLButtonElement>('.v-start')!.hidden = true;
    this.setPhase('playing');
    this.stopClockWatch?.();
    this.stopClockWatch = watchAudioClock(ctx, inst, () => {
      inst.pause();
      this.persist();
      this.offerPlay('▶ 오디오 확인 후 다시 재생');
      this.say('재생이 멈췄습니다. 소리 출력 장치를 확인하고 다시 재생해 주세요.');
    });
    this.savedAt = performance.now();
    if (this.greet && this.from > 0) {
      // 이어서 트는 것을 알리고, 처음부터 볼 수 있는 버튼이 눈에 띄게 조작 줄을 조금 더 오래 둔다
      const t = this.fromText();
      this.say(`${this.work?.title}, ${t} 시작`);
      this.note(t, 4500);
      this.showBar(5000);
    } else this.say(`${this.work?.title} 시작`);
    this.greet = false;
  }
  private fromText() {
    return this.fromKind === 'link' ? `${clock(this.from, false)} 장면부터` : `${clock(this.from, false)}부터 이어서`;
  }
  /** 준비된 작품을 시작 자리로 옮긴다. 링크의 시각은 작품 길이 안이어야 하고, 이어 보기 자리는 시작 15초 뒤·끝 10초 앞이어야 한다 */
  private applyStart(inst: WorkInstance, start?: StartAt) {
    this.from = 0;
    delete this.el.dataset.from;
    if (!start) return;
    const d = inst.duration;
    const t = start.from === 'link' ? sceneStart(start.t, d) : resumable(start.t, d) ? start.t : 0;
    if (!(t > 0)) return;
    try {
      const p = inst.seek(t);
      if (p) p.catch(() => {});
    } catch {
      return;
    }
    this.from = t;
    this.fromKind = start.from;
    this.el.dataset.from = start.from;
    this.el.querySelector('.v-now')!.textContent = clock(t, false);
    const seek = this.el.querySelector<HTMLInputElement>('.v-seek');
    if (seek) {
      seek.value = String(t);
      this.syncSeekVisual(seek, t, d);
    }
  }
  /** 연출 시점으로 옮기되 빠르기·연주 손·일시정지는 유지한다. 끝 화면에서는 다시 시작한다. */
  private jumpToScene(t: number) {
    const inst = this.inst;
    if (!inst || !sceneStart(t, inst.duration)) return;
    const camera = inst.controls?.find(c => c.id === 'camera');
    if (camera?.kind === 'choice') camera.set('auto');
    this.seeking = false;
    this.stamped = false;
    this.applyStart(inst, { t, from: 'link' });
    this.el.classList.add('lit');
    this.showBar();
    if (this.phase === 'ended') {
      void this.play();
      return;
    }
    this.setPhase(this.phase);
    this.persist(t);
    this.note(this.fromText(), 2200);
    this.say(this.fromText());
  }

  /** 이어 볼 자리를 적는다(재생 중·멈춤만. 들어서는 중·끝난 뒤·실패는 적지 않는다) */
  private persist(t?: number) {
    const inst = this.inst,
      w = this.work;
    if (!inst || !w || (this.phase !== 'playing' && this.phase !== 'paused')) return;
    try {
      saveResume(w.slug, t ?? inst.time(), inst.duration);
    } catch {
      /* 작품이 이미 정리된 경우 등: 감상에는 영향이 없다 */
    }
  }
  /** 이어서 트는 중에 처음부터 본다 */
  private restart() {
    const inst = this.inst;
    if (!inst || this.from <= 0 || (this.phase !== 'playing' && this.phase !== 'paused')) return;
    this.from = 0;
    delete this.el.dataset.from;
    if (this.work) clearResume(this.work.slug);
    void inst.seek(0);
    this.el.querySelector('.v-now')!.textContent = clock(0, false);
    const seek = this.el.querySelector<HTMLInputElement>('.v-seek');
    if (seek) {
      seek.value = '0';
      this.syncSeekVisual(seek, 0, inst.duration);
    }
    this.noteUntil = 0;
    this.setPhase(this.phase);
    this.el.querySelector<HTMLButtonElement>('.v-play')?.focus({ preventScroll: true });
    this.say('처음부터 재생합니다');
  }
  /** 지금 장면의 공유 링크(/works/{slug}/play?t=초)를 복사한다 */
  private async copyLink() {
    const inst = this.inst,
      w = this.work;
    if (!inst || !w) return;
    const now = inst.time();
    // 장면이 바뀐 직후에 링크를 복사하면 초 단위 내림으로 이전 장면에 걸리지 않도록 한다.
    const second = Math.floor(now);
    const t = recitalScenes.get(w.slug)?.find(([at]) => second < at && at <= now)?.[0] ?? second;
    const url = new URL(placeUrl(null, w.slug, true), location.origin);
    // 첫 장면도 t=0을 붙인다: 받은 사람에게 이어 보기 자리가 있어도 링크가 앞서 처음부터 튼다
    url.searchParams.set('t', String(t));
    const sound = pianoSound(w.slug, new URLSearchParams(location.search));
    if (sound !== 'grand') url.searchParams.set('piano', sound);
    if (this.spot !== 'seat') url.searchParams.set('room', this.spot);
    const ok = await copyText(url.href);
    if (inst !== this.inst) return;
    const at = clock(t, false);
    this.note(ok ? `${at} 장면 링크를 복사했습니다` : '링크를 복사하지 못했습니다', 2600);
    this.say(ok ? `${at} 장면 링크를 복사했습니다` : `링크를 복사하지 못했습니다. ${url.href}`);
    this.showBar(2600);
  }
  /** 상태 글줄에 잠깐 알림을 띄운다(작품 상태 표시는 그동안 쉰다) */
  private note(text: string, ms: number) {
    const s = this.el.querySelector('.v-status');
    if (!s) return;
    s.textContent = text;
    this.noteUntil = performance.now() + ms;
  }
  private goNext() {
    if (this.phase !== 'ended' || !this.nextWork || this.moving) return;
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
      this.persist();
      this.say('일시정지');
    } else if (this.phase === 'ended') this.again();
    else if (this.phase === 'paused') void this.play();
  }
  private skip(d: number) {
    const inst = this.inst;
    if (!inst || this.phase === 'enter' || this.phase === 'loading') return;
    const next = Math.max(0, Math.min(inst.duration - 0.5, inst.time() + d));
    void inst.seek(next);
    this.el.querySelector('.v-now')!.textContent = clock(next, false);
    const seek = this.el.querySelector<HTMLInputElement>('.v-seek');
    if (seek) {
      seek.value = String(next);
      this.syncSeekVisual(seek, next, inst.duration);
    }
    if (this.phase === 'ended') this.setPhase('paused');
  }
  private toggleMute() {
    this.muted = !this.muted;
    setMuted(this.muted);
    this.syncMute();
    this.hooks.onMute?.();
  }
  private syncMute() {
    // 이름은 그대로 두고 눌림 표시로 꺼짐을 알린다(아이콘은 눌림 표시를 따라 스피커 ↔ 스피커에 ×)
    const b = this.el.querySelector<HTMLButtonElement>('[data-act="mute"]');
    if (!b) return;
    b.setAttribute('aria-pressed', String(this.muted));
    b.title = this.muted ? '소리 켜기 (M)' : '소리 끄기 (M)';
  }
  /** 곁방으로(또는 상영관으로 다시). 전체 화면이면 방이 보이지 않으니 먼저 접는다 */
  private goSpot() {
    const b = this.el.querySelector<HTMLButtonElement>('.v-side');
    if (!b || b.disabled) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    this.el.classList.remove('maxed');
    this.syncFull();
    this.hooks.onSpot?.();
  }
  /** 제목 위의 자리 이름. 좁은 화면에서는 건물 이름을 접고 자리만 보인다(오른쪽 위 상태 글과 겹치지 않게) */
  private nameSpot(name: string) {
    const small = this.el.querySelector('.v-title small');
    if (small && this.venue) small.innerHTML = name ? `<span class="v-place">${e(this.venue.name)} · </span>${e(name)}` : e(this.venue.name);
  }
  private syncSpot() {
    const { el, spot, venue } = this;
    if (spot === 'seat') delete el.dataset.spot;
    else el.dataset.spot = spot;
    if (!venue) return;
    this.nameSpot(venue.upstairs || spot !== 'seat' ? spotName(venue, spot) : '');
    const b = el.querySelector<HTMLButtonElement>('.v-side');
    if (!b) return;
    const up = spot === 'seat';
    const goal = spotName(venue, up ? venue.sideRooms![0].id : 'seat');
    b.innerHTML = `${e(up ? goal : (venue.upstairs?.name ?? goal))}<span aria-hidden="true"> ${up ? '↑' : '↓'}</span>`;
    const name = `${goal}${ro(goal)} ${up ? '올라' : '내려'}가기`;
    b.setAttribute('aria-label', name);
    b.title = `${name} (U)`;
  }
  /** 로비에서 계단을 올라 감상실로 걸어가는 동안. 작품은 그 사이 준비된다 */
  startWalk() {
    const v = this.venue;
    if (!v) return;
    this.walking = true;
    this.el.dataset.walk = '1';
    this.nameSpot('1층 로비');
    const goal = spotName(v, this.spot);
    this.say(`1층 로비입니다. 계단을 올라 ${goal}${ro(goal)} 갑니다.`);
  }
  endWalk() {
    this.walking = false;
    this.deafUntil = performance.now() + 400;
    delete this.el.dataset.walk;
    this.syncSpot();
    // 누른 '자리로 바로 가기'가 사라지며 초점을 잃었으면 제목으로 돌린다
    if (!this.el.contains(document.activeElement) || document.activeElement?.classList.contains('v-skip')) this.el.querySelector<HTMLElement>('.v-title')?.focus({ preventScroll: true });
  }
  /** 곁방으로 옮겨 가는 동안: 작품은 계속 돌고, 화면에서 스크린이 비스듬해지는 사이 작품 화면만 감춘다 */
  startMove(text: string) {
    this.moving = true;
    this.el.dataset.moving = '1';
    this.syncReady();
    this.say(text);
  }
  /** 방이 바뀌었다(어두운 사이) */
  setSpot(spot: SpotId) {
    this.spot = spot;
    this.syncSpot();
  }
  endMove(text: string) {
    this.moving = false;
    delete this.el.dataset.moving;
    this.syncReady();
    // 버튼이 잠긴 사이 초점을 잃었으면 돌려준다
    if (!this.el.contains(document.activeElement)) this.el.querySelector<HTMLButtonElement>('.v-side')?.focus({ preventScroll: true });
    if (this.phase === 'ended') this.placeOver();
    this.say(text);
    this.showBar();
  }
  private syncReady() {
    const b = this.el.querySelector<HTMLButtonElement>('.v-side');
    if (b) b.disabled = this.moving || (this.phase !== 'playing' && this.phase !== 'paused' && this.phase !== 'ended');
  }
  private again() {
    if (!this.inst) return;
    this.stamped = false;
    this.from = 0;
    delete this.el.dataset.from;
    void this.inst.seek(0);
    this.el.classList.add('lit');
    void this.play();
  }
  /** 전체 화면: 작품 화면만 화면 가득(조작 줄은 그대로 뜬다). 요소 전체 화면이 없거나 거부된 기기는 창 가득으로 */
  private fullscreen() {
    const token = this.token;
    if (document.fullscreenElement) {
      void document
        .exitFullscreen()
        .catch(() => {})
        .finally(() => {
          if (token === this.token) this.syncFull();
        });
    } else if (this.el.classList.contains('maxed')) {
      this.el.classList.remove('maxed');
      this.syncFull();
    } else if (this.el.requestFullscreen) {
      void this.el.requestFullscreen().then(
        () => {
          if (token === this.token) this.syncFull();
        },
        () => {
          if (token !== this.token) return;
          this.el.classList.add('maxed');
          this.syncFull();
        },
      );
    } else {
      this.el.classList.add('maxed');
      this.syncFull();
    }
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
    const ctrlsRow = this.el.querySelector<HTMLElement>('.v-ctrls-row');
    if (ctrlsRow) ctrlsRow.hidden = true;
    const ctrls = this.el.querySelector<HTMLElement>('.v-ctrls');
    if (ctrls) {
      ctrls.hidden = true;
      ctrls.onclick = null;
      ctrls.replaceChildren();
    }
  }
  private fail(start?: StartAt) {
    this.nextWork = null;
    this.el.querySelector('.v-next')?.remove();
    this.setPhase('error');
    this.readyRes();
    const over = this.el.querySelector<HTMLElement>('.v-over')!;
    over.hidden = false;
    over.querySelector('.v-over-line')!.textContent = '작품을 불러오지 못했습니다';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'v-retry';
    retry.textContent = '작품 다시 불러오기';
    retry.onclick = () => {
      // 실패한 모듈 요청도 문서 안에 캐시된다. 새 문서에서 같은 장면의 입장 버튼을 보여 준다.
      if (start) {
        const url = new URL(location.href);
        url.searchParams.set('t', String(start.t));
        history.replaceState(history.state, '', url);
      }
      refreshFailedPreloads();
      location.reload();
    };
    over.append(retry);
    this.say('작품을 불러오지 못했습니다. 다시 불러오거나 나갈 수 있습니다.');
    if (!this.walking && document.activeElement?.classList.contains('v-title')) retry.focus({ preventScroll: true });
    this.showBar();
  }

  private setPhase(p: Phase) {
    if (p !== 'playing') {
      this.stopClockWatch?.();
      this.stopClockWatch = undefined;
    }
    this.phase = p;
    this.el.dataset.phase = p;
    this.hooks.onPhase?.(p);
    const playBtn = this.el.querySelector<HTMLButtonElement>('.v-play');
    if (playBtn) {
      const ready = p === 'playing' || p === 'paused' || p === 'ended';
      playBtn.disabled = !ready;
      this.scenes.toggle.disabled = !ready;
      // 끝나면 재생 자리가 다시 보기가 된다(처음부터 다시). 탐색·10초 이동으로 끝을 벗어나면 다시 재생
      const name = p === 'playing' ? '일시정지' : p === 'ended' ? '다시 보기' : '재생';
      playBtn.textContent = name;
      playBtn.setAttribute('aria-label', name);
      this.el.querySelector<HTMLInputElement>('.v-seek')!.disabled = !ready;
      this.el.querySelector<HTMLButtonElement>('.v-link')!.disabled = !ready;
    }
    this.syncReady();
    // 이어서 트는 동안 재생 버튼 옆에 '처음부터'(끝나면 다시 보기가 그 일을 한다)
    const restartBtn = this.el.querySelector<HTMLButtonElement>('.v-restart');
    if (restartBtn) {
      const on = this.from > 0 && (p === 'playing' || p === 'paused');
      restartBtn.hidden = !on;
      if (on) restartBtn.title = `${this.fromText()} 보는 중 · 처음부터 보기`;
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
    const row = this.el.querySelector<HTMLElement>('.v-ctrls-row');
    const box = this.el.querySelector<HTMLElement>('.v-ctrls')!;
    const ctrls = this.inst?.controls ?? [];
    box.hidden = !ctrls.length;
    if (row) row.hidden = !ctrls.length;
    box.innerHTML = ctrls
      .map((c) =>
        c.kind === 'choice'
          ? `<span class="v-group" role="group" aria-label="${e(c.label)}"><span class="v-label">${e(c.label)}</span>${c.options
              .map((o) => `<button class="v-btn v-opt" data-c="${e(c.id)}" data-v="${e(o.value)}" aria-pressed="${c.value() === o.value}">${e(o.label)}</button>`)
              .join('')}</span>`
          : `<button class="v-btn v-opt" data-c="${e(c.id)}" aria-pressed="${c.value()}">${e(c.label)}</button>`,
      )
      .join('');
    this.scheduleCtrlsScroll();
    return bindControls(box, ctrls);
  }

  private loop(sync: () => void) {
    if (this.raf) return;
    const counter = this.el.querySelector('.v-now')!;
    const seek = this.el.querySelector<HTMLInputElement>('.v-seek')!;
    const status = this.el.querySelector('.v-status')!;
    const bar = this.el.querySelector('.v-bar');
    let lastTime = -1;
    let lastSec = -1;
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      const inst = this.inst;
      if (!inst) return;
      this.playback?.frame(now, this.phase === 'playing');
      const t = inst.time();
      if (this.seeking) {
        lastTime = -1;
        lastSec = -1;
      } else if (lastTime !== t) {
        lastTime = t;
        const sec = Math.floor(t);
        if (lastSec !== sec) {
          lastSec = sec;
          const text = clock(t, false);
          if (counter.textContent !== text) counter.textContent = text;
          const v = `${speakTime(t)} / ${speakTime(inst.duration)}`;
          if (seek.getAttribute('aria-valuetext') !== v) seek.setAttribute('aria-valuetext', v);
        }
        seek.value = String(t);
        seek.style.setProperty('--p', String(inst.duration ? Math.min(1, t / inst.duration) : 0));
      }
      if (now - this.statusAt > 300 && now > this.noteUntil) {
        this.statusAt = now;
        const text = inst.status?.() ?? '';
        if (status.textContent !== text) status.textContent = text;
      }
      // 재생 중 몇 초마다 이어 볼 자리를 적는다
      if (this.phase === 'playing' && now - this.savedAt > SAVE_EVERY) {
        this.savedAt = now;
        this.persist();
      }
      // 구간·장면 표시가 재생과 탐색을 따라간다(작품이 스스로 바꾼 값까지)
      sync();
      // 재생 중 잠시 손을 놓으면 조작 줄이 사라진다(키보드 초점이 줄에 있거나 탐색 중이면 둔다. 터치로 누른 뒤 남은 초점은 셈하지 않는다)
      const focusIn = keyFocusIn(bar);
      if (this.phase === 'playing' && now > this.hideAt && !this.seeking && !focusIn && !this.scenes.open && this.el.dataset.ui !== 'hide') this.el.dataset.ui = 'hide';
      const ended = inst.isEnded();
      if (!ended) this.stamped = false;
      if (this.phase === 'playing' && ended) {
        // 끝까지 보았으니 이어 볼 자리는 지운다(다시 보기는 처음부터)
        this.from = 0;
        delete this.el.dataset.from;
        if (this.work) clearResume(this.work.slug);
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
        if (!this.scenes.open) this.el.querySelector<HTMLButtonElement>('.v-play')?.focus({ preventScroll: true });
        this.showBar();
      }
    };
    this.raf = requestAnimationFrame(step);
  }
}
