// 1917 — 픽셀 · 오늘의 장면
// 원본: landfill/1917 @ 58e3214 의 src/main.ts(연출가).
// 아카이브 이식
// · 장면·전환·자막·후처리·그림·합성기는 원본 그대로이고, 연출가만 화면 하나(host)에 올리는 모듈로 다시 썼다.
// · 시간표: 프롤로그(봉인이 뜯기고 명령서가 타이핑된다)는 저절로 흐른다. 이야기 장면은 원본의 장면 길이와
//   전환 시간을 이어 붙인 시간표가 되어 재생·정지·탐색이 된다. 클릭하면 원본처럼 다음 자막으로 넘어간다.
// · 질주(XIII): 시간표에서 GAME초를 차지한다. 가만히 두면 스코필드가 스스로 달리고(자동 질주),
//   방향키·끌기·스틱을 쓰면 그때부터 직접 달린다. 직접 달리다 실패하면 원본의 실패 창이 뜬다.
// · 소리는 아카이브의 공유 컨텍스트와 공통 출력단으로. 위쪽 버튼(처음으로·건너뛰기·소리)과 장면 선택 창은 데크가 맡는다.
import './style.css';
import { W, H, makeCanvas, R, clamp, ease, text, hash } from './core/gfx';
import { AudioEngine } from './core/audio';
import { title } from './scenes/title';
import { sceneTree, sceneOrders, sceneTrenches, sceneNoMansLand, sceneGermanTrench, sceneFarm, sceneBlake } from './scenes/story1';
import { sceneBridge, sceneEcoust, sceneCellar, sceneRiver, sceneForest, sceneDelivery, sceneEnding } from './scenes/story2';
import { sceneRun, autopilot } from './scenes/run';
import type { Scene, Transition, FxApi, InputState, StoryScene } from './scenes/types';
import type { Mount, WorkInstance } from '../../player/types';

const SCENES: Scene[] = [
  sceneTree, sceneOrders, sceneTrenches, sceneNoMansLand, sceneGermanTrench,
  sceneFarm, sceneBlake, sceneBridge, sceneEcoust, sceneCellar,
  sceneRiver, sceneForest, sceneRun, sceneDelivery, sceneEnding,
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
const LETTER = '내일 새벽으로 예정된 공격을 즉시 중지할 것.\n적은 퇴각한 것이 아니다. 우리를 기다리고 있다.\n이 명령이 새벽 전에 닿지 않으면 1,600명을 잃는다.';

const DUR: Record<Transition, number> = { pan: 1.5, tilt: 1.8, flash: 1.3, cut: 2.6, drain: 3.0, flare: 1.6, water: 2.0, iris: 1.8, fade: 1.8 };
/** 새 장면의 시간이 흐르기 시작하는 전환 진행도 */
const START: Record<Transition, number> = { pan: 0, tilt: 0, flash: 0.5, cut: 0.94, drain: 0.6, flare: 0.5, water: 0.3, iris: 0.5, fade: 0.5 };

// ── 시간표 ──────────────────────────────────────────────────
/** 프롤로그: 봉인을 누르기 시작 → 봉인이 뜯김(원본의 1.8초 누르기) → 명령서 → 타이핑 → 읽는 시간 */
const P_HOLD = 1.4;
const P_BREAK = P_HOLD + 1.8;
const P_LETTER = P_BREAK + 1.5;
const TYPE = 0.042;
const PRO = P_LETTER + LETTER.length * TYPE + 3.4;
/** 질주가 시간표에서 차지하는 길이(실제로는 이기거나 넘어갈 때까지) */
const GAME = 60;
const leadOf = (i: number) => (i === 0 ? 2.2 * 0.2 : DUR[SCENES[i].enter] * START[SCENES[i].enter]);
const LEN = SCENES.map((s) => (s.kind === 'story' ? s.duration : GAME));
const OFF: number[] = [];
let acc = PRO;
SCENES.forEach((_, i) => {
  OFF.push(acc);
  acc += leadOf(i) + LEN[i];
});
const TOTAL = acc;
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space']);

const TEMPLATE = `
  <canvas class="w-screen" width="320" height="180" aria-label="1917 픽셀 장면"></canvas>
  <div class="w-hud" hidden>
    <div class="chapter"><span class="num"></span><span class="names"><b></b><i></i><span class="clock"></span></span></div>
    <div class="rail">${'<span></span>'.repeat(15)}</div>
  </div>
  <div class="w-caption" aria-live="polite"><span class="who"></span><span class="txt"></span></div>
  <div class="w-title"><p class="kicker">1917년 4월 6일 · 프랑스 북부, 서부 전선</p><p class="hint">봉인된 명령서가 뜯깁니다</p></div>
  <div class="w-intro" hidden>
    <p class="big">데번셔 연대 2대대의 참호. 1차 공격이 이미 시작되었다.</p>
    <p>포탄과 돌격하는 병사들을 피해 <b>오른쪽 끝의 매켄지 대령</b>에게 달려라.</p>
    <p class="keys"><kbd>←↑↓→</kbd>/<kbd>WASD</kbd> 이동 · <kbd>Shift</kbd>/<kbd>Space</kbd> 전력 질주</p>
    <p class="keys touchOnly">왼쪽을 끌어 이동 · 오른쪽을 누르고 있으면 전력 질주</p>
    <p class="auto">가만히 두면 스코필드가 스스로 달립니다. 조작하면 직접 달립니다.</p>
  </div>
  <p class="w-pilot" hidden>자동 질주</p>
  <div class="w-joy" hidden><div class="w-knob"></div><span>이동</span></div>
  <div class="w-sprint" hidden>질주</div>
  <div class="panel paper w-letter" hidden>
    <p class="stamp">긴급 · URGENT</p>
    <p class="to">데번셔 연대 2대대장 매켄지 대령 귀하</p>
    <p class="body"></p>
    <p class="sign">— 에린모어 장군</p>
    <p class="bearer">전달자: 블레이크 상병, 스코필드 상병</p>
  </div>
  <div class="panel dark w-fail" hidden>
    <p class="eyebrow">XIII · 질주</p>
    <p class="big w-reason"></p>
    <div class="row"><button type="button" class="primary" data-act="retry">다시 달린다</button><button type="button" data-act="skip">결말로 건너뛰기</button></div>
    <p class="note w-failnote"></p>
  </div>
  <div class="panel dark w-end" hidden>
    <p class="eyebrow">끝</p>
    <p class="big">명령은 전해졌다.</p>
    <p class="note">모든 그림과 음악은 외부 파일 없이 코드로만 생성되었습니다.<br />영화 〈1917〉(2019)의 주요 장면을 바탕으로 한 팬 메이드 재구성입니다.</p>
  </div>`;

type Mode = 'title' | 'letter' | 'play' | 'gameover' | 'end';
interface Playing {
  idx: number;
  t: number;
  cue: number;
  line: number;
  lineAt: number;
}
interface Trans {
  kind: Transition | 'fromTitle';
  p: number;
  dur: number;
  prev: Playing | null;
  startAt: number;
}

export const mount: Mount = (host, actx) => {
  const touchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const root = document.createElement('div');
  root.className = 'w1917' + (touchDevice ? ' touch' : '');
  root.innerHTML = TEMPLATE;
  host.append(root);
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const screen = q<HTMLCanvasElement>('.w-screen');
  const sg = screen.getContext('2d')!;
  sg.imageSmoothingEnabled = false;
  const ui = {
    hud: q('.w-hud'),
    hudNum: q('.chapter .num'),
    hudTitle: q('.chapter b'),
    hudEn: q('.chapter i'),
    hudClock: q('.chapter .clock'),
    hudRail: q('.rail'),
    caption: q('.w-caption'),
    capWho: q('.w-caption .who'),
    capText: q('.w-caption .txt'),
    titleUi: q('.w-title'),
    letter: q('.w-letter'),
    letterBody: q('.w-letter .body'),
    fail: q('.w-fail'),
    failReason: q('.w-reason'),
    failNote: q('.w-failnote'),
    end: q('.w-end'),
    intro: q('.w-intro'),
    pilot: q('.w-pilot'),
    joy: q('.w-joy'),
    knob: q('.w-knob'),
    sprint: q('.w-sprint'),
  };

  const audio = new AudioEngine();
  audio.attach(actx.audio, actx.output);
  audio.setPaused(true);

  // ── 버퍼 ──
  const bufA = makeCanvas();
  const bufB = makeCanvas();
  const bufC = makeCanvas();
  const vignette = (() => {
    const m = makeCanvas();
    const grd = m.g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,0.55)');
    m.g.fillStyle = grd;
    m.g.fillRect(0, 0, W, H);
    return m.c;
  })();

  // ── 상태 ──
  let mode: Mode = 'title';
  let cur: Playing = { idx: 0, t: 0, cue: 0, line: -1, lineAt: 0 };
  let trans: Trans | null = null;
  let clock = 0;
  let pro = 0; // 프롤로그 시계
  let fails = 0;
  let shake = 0;
  let flash = 0;
  let flashColor = '#ffffff';
  let gameResult: 'play' | 'win' | 'lose' = 'play';
  let playing = false;
  let disposed = false;
  let manual = false; // 질주를 직접 하는 중
  let loseAt = -1; // 자동 질주가 실패한 시각
  let typed = -1;

  const fx: FxApi = {
    audio,
    shake: (n) => {
      shake = Math.max(shake, n);
    },
    flash: (n, c = '#ffffff') => {
      flash = Math.max(flash, n);
      flashColor = c;
    },
  };

  // ── 입력 ──
  const keys = new Set<string>();
  const touch = { id: '', ax: 0, ay: 0, x: 0, y: 0, sprintId: '' };
  const inGame = () => (mode === 'play' || mode === 'gameover') && SCENES[cur.idx].kind === 'game';
  const isStory = () => SCENES[cur.idx].kind === 'story';

  function input(): InputState {
    if (!manual) return autopilot();
    let x = 0,
      y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
    if (touch.id) {
      const dx = touch.x - touch.ax,
        dy = touch.y - touch.ay;
      const len = Math.hypot(dx, dy);
      if (len > 6) {
        const k = Math.min(1, len / 40);
        x = (dx / len) * k;
        y = (dy / len) * k;
      }
    }
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space') || touch.sprintId !== '';
    return { x, y, sprint };
  }
  const takeOver = () => {
    if (manual) return;
    manual = true;
    ui.pilot.hidden = true;
  };

  // 질주 중에는 방향키·WASD·Shift·Space를 작품이 먼저 가져간다(데크의 탐색·재생 단축키보다 앞서)
  const onKeyDown = (e: KeyboardEvent) => {
    if (!inGame() || mode !== 'play' || !playing || !GAME_KEYS.has(e.code)) return;
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    keys.add(e.code);
    takeOver();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (!keys.has(e.code)) return;
    keys.delete(e.code);
    e.stopImmediatePropagation();
  };
  const onBlur = () => {
    keys.clear();
    releaseAll();
  };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);

  const box = () => root.getBoundingClientRect();
  const joyHome = () => {
    const b = box();
    return { x: 64, y: b.height - 70 };
  };
  function placeJoy(x: number, y: number, dx = 0, dy = 0) {
    ui.joy.style.left = x + 'px';
    ui.joy.style.top = y + 'px';
    ui.knob.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
  }
  function showTouchControls(on: boolean) {
    const show = on && touchDevice;
    ui.joy.hidden = !show;
    ui.sprint.hidden = !show;
    if (show && !touch.id) {
      const h = joyHome();
      placeJoy(h.x, h.y);
      ui.joy.classList.add('idle');
    }
  }
  function pressGame(id: string, cx: number, cy: number) {
    const b = box();
    const x = cx - b.left,
      y = cy - b.top;
    takeOver();
    if (x < b.width * 0.55) {
      if (touch.id) return;
      touch.id = id;
      touch.ax = touch.x = x;
      touch.ay = touch.y = y;
      ui.joy.classList.remove('idle');
      placeJoy(x, y);
    } else if (!touch.sprintId) {
      touch.sprintId = id;
      ui.sprint.classList.add('on');
    }
  }
  function moveGame(id: string, cx: number, cy: number) {
    if (id !== touch.id) return;
    const b = box();
    touch.x = cx - b.left;
    touch.y = cy - b.top;
    let dx = touch.x - touch.ax,
      dy = touch.y - touch.ay;
    const len = Math.hypot(dx, dy);
    if (len > 40) {
      dx = (dx / len) * 40;
      dy = (dy / len) * 40;
    }
    placeJoy(touch.ax, touch.ay, dx, dy);
  }
  function releaseGame(id: string) {
    if (id === touch.id) {
      touch.id = '';
      const h = joyHome();
      placeJoy(h.x, h.y);
      ui.joy.classList.add('idle');
    }
    if (id === touch.sprintId) {
      touch.sprintId = '';
      ui.sprint.classList.remove('on');
    }
  }
  function releaseAll() {
    if (touch.id) releaseGame(touch.id);
    if (touch.sprintId) releaseGame(touch.sprintId);
  }
  const isUi = (t: EventTarget | null) => t instanceof Element && t.closest('button, .w-fail') !== null;
  const onTouchStart = (e: TouchEvent) => {
    if (!inGame() || mode !== 'play' || isUi(e.target)) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) pressGame('t' + t.identifier, t.clientX, t.clientY);
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!inGame()) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) moveGame('t' + t.identifier, t.clientX, t.clientY);
  };
  const onTouchEnd = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) releaseGame('t' + t.identifier);
  };
  root.addEventListener('touchstart', onTouchStart, { passive: false });
  root.addEventListener('touchmove', onTouchMove, { passive: false });
  root.addEventListener('touchend', onTouchEnd);
  root.addEventListener('touchcancel', onTouchEnd);
  root.addEventListener('pointerdown', (e) => {
    if (isUi(e.target) || !playing) return;
    if (mode === 'letter') {
      beginJourney();
      return;
    }
    if (mode !== 'play') return;
    if (isStory()) {
      advance();
      return;
    }
    if (e.pointerType === 'mouse') pressGame('p' + e.pointerId, e.clientX, e.clientY);
  });
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') moveGame('p' + e.pointerId, e.clientX, e.clientY);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') releaseGame('p' + e.pointerId);
  };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-act]');
    if (!b) return;
    if (b.dataset.act === 'retry') retry();
    else {
      ui.fail.hidden = true;
      mode = 'play';
      skipScene();
    }
  });

  // ── 흐름 ──
  function hidePanels() {
    ui.letter.hidden = true;
    ui.fail.hidden = true;
    ui.end.hidden = true;
    ui.intro.hidden = true;
    ui.pilot.hidden = true;
  }
  /** 프롤로그의 t초 지점으로 */
  function toPrologue(t: number) {
    mode = 'title';
    trans = null;
    pro = t;
    typed = -1;
    title.reset();
    if (t > P_HOLD) title.hold = Math.min(1, (t - P_HOLD) / 1.8);
    if (t >= P_BREAK) title.broken = clock - (t - P_BREAK);
    releaseAll();
    showTouchControls(false);
    hidePanels();
    ui.titleUi.hidden = t >= P_LETTER;
    ui.hud.hidden = true;
    setCaption(null);
    audio.setMood('title', 0.6);
    if (t >= P_LETTER) showLetter();
  }
  function showLetter() {
    mode = 'letter';
    ui.titleUi.hidden = true;
    ui.letter.hidden = false;
  }
  function beginJourney() {
    if (mode !== 'letter' && mode !== 'title') return;
    ui.letter.hidden = true;
    ui.titleUi.hidden = true;
    pro = PRO;
    audio.whistle(1.1, 0.1);
    startScene(0, 'fromTitle');
  }
  function jumpTo(i: number) {
    hidePanels();
    ui.titleUi.hidden = true;
    mode = 'play';
    startScene(i, 'fade', true);
    trans = null;
  }
  function startScene(i: number, kindOverride?: Transition | 'fromTitle', fresh = false) {
    const prev = fresh ? null : mode === 'play' && trans === null ? { ...cur } : (trans?.prev ?? null);
    const s = SCENES[i];
    const kind = kindOverride ?? s.enter;
    cur = { idx: i, t: 0, cue: 0, line: -1, lineAt: 0 };
    mode = 'play';
    trans = { kind, p: 0, dur: kind === 'fromTitle' ? 2.2 : DUR[kind], prev: kind === 'fromTitle' ? null : prev, startAt: kind === 'fromTitle' ? 0.2 : START[kind] };
    setCaption(null);
    if (kind === 'cut') audio.setMood('none', 0.05);
    else audio.setMood(s.mood);
    if (s.kind === 'game') {
      fails = 0;
      manual = false;
      loseAt = -1;
      s.reset(fx, fails);
      gameResult = 'play';
    }
    releaseAll();
    showTouchControls(s.kind === 'game');
    ui.hud.classList.toggle('dim', s.kind === 'game');
    updateHud();
  }
  function nextScene() {
    if (trans) return;
    if (cur.idx + 1 >= SCENES.length) {
      finish();
      return;
    }
    startScene(cur.idx + 1);
  }
  function skipScene() {
    if (mode !== 'play') return;
    trans = null;
    releaseAll();
    nextScene();
  }
  function finish() {
    mode = 'end';
    setCaption(null);
    showTouchControls(false);
    hidePanels();
    ui.hud.hidden = true;
    ui.end.hidden = false;
    audio.setMood('title', 4);
  }
  /** 클릭: 다음 자막으로, 자막이 끝났으면 다음 장면으로 */
  function advance() {
    if (trans) {
      if (trans.p < trans.startAt) trans.p = trans.startAt;
      return;
    }
    const s = SCENES[cur.idx] as StoryScene;
    const nextLine = s.lines.find((l) => l.t > cur.t + 0.05);
    if (nextLine) {
      cur.t = nextLine.t;
      while (cur.cue < s.cues.length && s.cues[cur.cue].t < cur.t) cur.cue++;
    } else nextScene();
  }
  function retry() {
    if (mode !== 'gameover') return;
    ui.fail.hidden = true;
    fails++;
    sceneRun.reset(fx, fails);
    showTouchControls(true);
    gameResult = 'play';
    loseAt = -1;
    cur.t = 0;
    mode = 'play';
    ui.pilot.hidden = manual;
    audio.setMood('none', 0.3);
    setTimeout(() => !disposed && audio.setMood('run'), 400);
  }
  function updateHud() {
    const s = SCENES[cur.idx];
    ui.hud.hidden = false;
    ui.hudNum.textContent = ROMAN[cur.idx];
    ui.hudTitle.textContent = s.title;
    ui.hudEn.textContent = s.en;
    ui.hudClock.textContent = s.clock;
    [...ui.hudRail.children].forEach((el, i) => (el.className = i < cur.idx ? 'done' : i === cur.idx ? 'now' : ''));
  }
  function setCaption(line: { who?: string; text: string } | null) {
    if (!line) {
      ui.caption.classList.remove('on');
      return;
    }
    ui.capWho.textContent = line.who ?? '';
    ui.capText.textContent = '';
    ui.caption.classList.add('on');
  }

  // ── 갱신 ──
  function update(dt: number) {
    clock += dt;
    shake = Math.max(0, shake - dt * 18);
    flash = Math.max(0, flash - dt * 2.2);

    if (mode === 'title' || mode === 'letter') {
      pro += dt;
      if (mode === 'title') {
        title.update(dt, clock, pro >= P_HOLD, audio);
        if (title.broken >= 0 && pro >= P_LETTER) showLetter();
      }
      if (mode === 'letter') {
        const n = clamp(Math.floor((pro - P_LETTER) / TYPE), 0, LETTER.length);
        if (n !== typed) {
          if (n > typed && n % 3 === 0 && LETTER[n] !== ' ') audio.clockTick();
          typed = n;
          ui.letterBody.textContent = LETTER.slice(0, n);
        }
        if (pro >= PRO) beginJourney();
      }
      return;
    }
    if (mode !== 'play' && mode !== 'gameover') return;

    if (trans) {
      trans.p += dt / trans.dur;
      if (trans.prev) trans.prev.t += dt;
      if (trans.kind === 'cut' && trans.p >= START.cut) audio.setMood(SCENES[cur.idx].mood, 0.3);
      if (trans.p >= 1) trans = null;
    }
    const s = SCENES[cur.idx];
    const running = !trans || trans.p >= trans.startAt;

    if (s.kind === 'story') {
      if (!running) return;
      cur.t += dt;
      while (cur.cue < s.cues.length && s.cues[cur.cue].t <= cur.t) {
        s.cues[cur.cue].fn(fx);
        cur.cue++;
      }
      let li = -1;
      for (let i = 0; i < s.lines.length; i++) if (s.lines[i].t <= cur.t) li = i;
      if (li !== cur.line) {
        cur.line = li;
        cur.lineAt = cur.t;
        setCaption(li >= 0 ? s.lines[li] : null);
      }
      if (li >= 0) {
        const full = s.lines[li].text;
        const n = Math.min(full.length, Math.floor((cur.t - cur.lineAt) * 34) + 1);
        if (ui.capText.textContent!.length !== n) ui.capText.textContent = full.slice(0, n);
      }
      if (cur.t > s.duration - 0.6) ui.caption.classList.remove('on');
      if (cur.t >= s.duration) nextScene();
      ui.hud.classList.remove('dim');
    } else {
      if (!running) return;
      cur.t += dt;
      const st = s.status();
      ui.intro.hidden = st.started || mode !== 'play';
      ui.pilot.hidden = manual || !st.started || mode !== 'play';
      if (mode === 'gameover') {
        // 자동 질주가 쓰러지면 한 번 더 달리고, 또 쓰러지면 결말로 넘어간다
        if (!manual && loseAt >= 0 && clock - loseAt > 2.2) {
          if (fails < 1) retry();
          else {
            ui.fail.hidden = true;
            mode = 'play';
            skipScene();
          }
        }
        return;
      }
      if (gameResult === 'play') {
        gameResult = s.update(dt, input(), fx);
        if (gameResult === 'lose') {
          mode = 'gameover';
          loseAt = clock;
          audio.setMood('grief', 1.2);
          releaseAll();
          showTouchControls(false);
          if (manual) {
            ui.fail.hidden = false;
            ui.failReason.textContent = st.reason || s.status().reason;
            ui.failNote.textContent =
              fails >= 1 ? '다시 달릴 때마다 시간이 조금 더 주어지고 포격이 약해집니다.' : 'Shift(모바일은 오른쪽)로 전력 질주할 수 있습니다. 포탄이 떨어질 자리에 붉은 표시가 깜박입니다.';
          }
        } else if (gameResult === 'win') {
          audio.whistle(1.5, 0.12);
          releaseAll();
          ui.hud.classList.remove('dim');
          nextScene();
        }
      }
    }
  }

  // ── 그리기(원본 그대로) ──
  function drawScene(p: Playing, g: CanvasRenderingContext2D) {
    const s = SCENES[p.idx];
    g.save();
    s.draw(g, Math.max(0, p.t));
    g.restore();
  }
  function desaturate(g: CanvasRenderingContext2D, a: number, darken = 0) {
    if (a <= 0) return;
    g.globalCompositeOperation = 'saturation';
    g.globalAlpha = clamp(a, 0, 1);
    R(g, 0, 0, W, H, '#808080');
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = clamp(darken, 0, 1);
    R(g, 0, 0, W, H, '#000');
    g.globalAlpha = 1;
  }
  function compose(out: CanvasRenderingContext2D, kind: Trans['kind'], p: number, A: HTMLCanvasElement | null, B: HTMLCanvasElement) {
    R(out, 0, 0, W, H, '#000');
    const e = ease(p);
    switch (kind) {
      case 'fromTitle': {
        out.drawImage(B, 0, Math.round((1 - e) * -40));
        out.globalAlpha = 1 - e;
        R(out, 0, 0, W, H, '#000');
        out.globalAlpha = 1;
        return;
      }
      case 'pan':
      case 'tilt': {
        const horiz = kind === 'pan';
        const d = (horiz ? W : H) * e;
        const blur = Math.sin(p * Math.PI);
        const draw = (img: HTMLCanvasElement | null, off: number) => {
          if (!img) return;
          const x = horiz ? off : 0,
            y = horiz ? 0 : off;
          out.drawImage(img, Math.round(x), Math.round(y));
          if (blur > 0.1) {
            out.globalAlpha = 0.35 * blur;
            out.drawImage(img, Math.round(x + (horiz ? 6 : 0)), Math.round(y + (horiz ? 0 : 6)));
            out.drawImage(img, Math.round(x + (horiz ? 12 : 0)), Math.round(y + (horiz ? 0 : 12)));
            out.globalAlpha = 1;
          }
        };
        draw(A, -d);
        draw(B, (horiz ? W : H) - d);
        return;
      }
      case 'flash': {
        if (p < 0.5) {
          if (A) out.drawImage(A, 0, 0);
          out.globalAlpha = p * 2;
        } else {
          out.drawImage(B, 0, 0);
          out.globalAlpha = (1 - p) * 2;
        }
        R(out, 0, 0, W, H, '#fffaf0');
        out.globalAlpha = 1;
        return;
      }
      case 'cut': {
        if (p >= START.cut) out.drawImage(B, 0, 0);
        return;
      }
      case 'drain': {
        if (A) {
          out.drawImage(A, 0, 0);
          desaturate(out, p / 0.6, (p / 0.6) * 0.5);
        }
        if (p > 0.6) {
          out.globalAlpha = (p - 0.6) / 0.4;
          out.drawImage(B, 0, 0);
          out.globalAlpha = 1;
        }
        return;
      }
      case 'flare': {
        if (p < 0.5 && A) out.drawImage(A, 0, 0);
        else out.drawImage(B, 0, 0);
        const a = Math.sin(p * Math.PI);
        const grd = out.createRadialGradient(W * 0.6, H * 0.3, 0, W * 0.6, H * 0.3, W);
        grd.addColorStop(0, `rgba(255,220,150,${a})`);
        grd.addColorStop(0.5, `rgba(230,110,40,${a * 0.8})`);
        grd.addColorStop(1, `rgba(90,20,5,${a * 0.6})`);
        out.fillStyle = grd;
        out.fillRect(0, 0, W, H);
        return;
      }
      case 'water': {
        const amp = Math.sin(p * Math.PI) * 10;
        const src = p < 0.5 && A ? A : B;
        for (let y = 0; y < H; y++) {
          const dx = Math.round(Math.sin(y * 0.18 + p * 20) * amp);
          out.drawImage(src, 0, y, W, 1, dx, y, W, 1);
        }
        out.globalAlpha = Math.sin(p * Math.PI) * 0.35;
        R(out, 0, 0, W, H, '#8fb0c0');
        out.globalAlpha = 1;
        return;
      }
      case 'iris': {
        const img = p < 0.5 ? A : B;
        const r = p < 0.5 ? (1 - p * 2) * 200 : (p - 0.5) * 2 * 200;
        if (img) {
          out.save();
          out.beginPath();
          out.arc(W / 2, H / 2, Math.max(0.1, r), 0, Math.PI * 2);
          out.clip();
          out.drawImage(img, 0, 0);
          out.restore();
        }
        return;
      }
      case 'fade': {
        if (p < 0.5) {
          if (A) out.drawImage(A, 0, 0);
          out.globalAlpha = p * 2;
        } else {
          out.drawImage(B, 0, 0);
          out.globalAlpha = (1 - p) * 2;
        }
        R(out, 0, 0, W, H, '#000');
        out.globalAlpha = 1;
        return;
      }
    }
  }
  function render() {
    const g = bufC.g;
    R(g, 0, 0, W, H, '#000');
    if (mode === 'title' || mode === 'letter') {
      title.draw(g, clock);
      if (mode === 'letter') {
        g.globalAlpha = 0.55;
        R(g, 0, 0, W, H, '#000');
        g.globalAlpha = 1;
      }
    } else if (mode === 'end') {
      drawScene({ idx: SCENES.length - 1, t: 17.5, cue: 0, line: 0, lineAt: 0 }, g);
      g.globalAlpha = 0.55;
      R(g, 0, 0, W, H, '#000');
      g.globalAlpha = 1;
      text(g, '1917', W / 2 + 1, 25, '#000', 4, 0.5);
      text(g, '1917', W / 2, 24, '#eadcbc', 4, 0.5);
    } else {
      drawScene(cur, bufB.g);
      if (trans) {
        let A: HTMLCanvasElement | null = null;
        if (trans.prev) {
          drawScene(trans.prev, bufA.g);
          A = bufA.c;
        }
        compose(g, trans.kind, clamp(trans.p, 0, 1), A, bufB.c);
      } else g.drawImage(bufB.c, 0, 0);
    }
    R(sg, 0, 0, W, H, '#000');
    const sx = shake > 0 ? Math.round((Math.random() - 0.5) * shake) : 0;
    const sy = shake > 0 ? Math.round((Math.random() - 0.5) * shake) : 0;
    sg.drawImage(bufC.c, sx, sy);
    if (flash > 0) {
      sg.globalAlpha = clamp(flash, 0, 1);
      R(sg, 0, 0, W, H, flashColor);
      sg.globalAlpha = 1;
    }
    sg.drawImage(vignette, 0, 0);
    // 필름 그레인(동작 줄이기에서는 멈춘 그레인)
    const seed = actx.reducedMotion ? 1 : Math.floor(clock * 30);
    for (let i = 0; i < 140; i++) {
      const h1 = hash(seed * 131 + i);
      const h2 = hash(seed * 17 + i * 7);
      sg.globalAlpha = 0.05 + hash(i + seed) * 0.07;
      sg.fillStyle = i % 2 ? '#fff' : '#000';
      sg.fillRect(Math.floor(h1 * W), Math.floor(h2 * H), 1, 1);
    }
    sg.globalAlpha = 1;
    if (mode === 'play' && SCENES[cur.idx].kind === 'story') {
      R(sg, 0, 0, W, 10, '#000');
      R(sg, 0, H - 16, W, 16, '#000');
    }
  }

  // ── 루프 ──
  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (playing) update(dt);
    render();
  };
  toPrologue(0);
  render();
  raf = requestAnimationFrame(frame);

  // ── 시간표 ──
  function time() {
    if (mode === 'title' || mode === 'letter') return Math.min(pro, PRO);
    if (mode === 'end') return TOTAL;
    const i = cur.idx;
    const L = leadOf(i);
    const local = trans && trans.p < trans.startAt ? trans.p * trans.dur : L + Math.min(cur.t, LEN[i]);
    return Math.min(TOTAL, OFF[i] + local);
  }
  function seek(t: number) {
    t = clamp(t, 0, TOTAL - 0.05);
    keys.clear();
    releaseAll();
    if (t < PRO) {
      toPrologue(t);
      return;
    }
    let i = SCENES.length - 1;
    while (i > 0 && OFF[i] > t) i--;
    jumpTo(i);
    const s = SCENES[i];
    if (s.kind === 'story') {
      cur.t = Math.max(0, t - OFF[i] - leadOf(i));
      while (cur.cue < s.cues.length && s.cues[cur.cue].t < cur.t) cur.cue++;
    }
    audio.setMood(s.mood, 0.3);
  }

  const inst: WorkInstance = {
    duration: TOTAL,
    ready: Promise.resolve(),
    async play() {
      if (mode === 'end') seek(0);
      playing = true;
      last = performance.now();
      audio.setPaused(false);
    },
    pause() {
      playing = false;
      keys.clear();
      releaseAll();
      audio.setPaused(true);
    },
    seek,
    time,
    isPlaying: () => playing && mode !== 'end',
    isEnded: () => mode === 'end',
    status() {
      if (mode === 'title' || mode === 'letter') return '프롤로그 · 봉인된 명령서';
      if (mode === 'end') return '끝 · 명령은 전해졌다';
      const s = SCENES[cur.idx];
      if (s.kind === 'game') {
        const st = s.status();
        const left = Math.max(0, st.limit - st.time);
        return `XIII · 질주 · ${manual ? '직접' : '자동'} · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      }
      return `${ROMAN[cur.idx]} · ${s.title} · ${s.clock}`;
    },
    controls: [
      {
        kind: 'toggle',
        id: 'pilot',
        label: '질주 자동',
        value: () => !manual,
        set: (on) => {
          manual = !on;
          if (manual) ui.pilot.hidden = true;
        },
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      audio.dispose();
      title.reset();
      root.remove();
    },
  };
  return inst;
};
