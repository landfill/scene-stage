// A.I. 팝업북 — 사랑을 배운 아이의 이야기
// 원본: landfill/A.I. @ c619416 (https://landfill.github.io/A.I./)
// 아카이브 이식
// · 무대·책·종이 조각·빛·음악·효과음·낭독은 원본 그대로(core/*)이고, 여기서는 재생기(시간표)만 둔다.
// · 시간표: 덮인 표지(3초) → 장마다 [책장 넘김 → 0.9초 → 낭독 줄들 → 2.6초] → 마지막 장에서 5초 머문 뒤 끝.
//   한 줄의 길이는 원본이 목소리 없이 자막만 보여 줄 때의 길이(2초 + 글자 수 × 한국어 118ms, 영어 62ms)이고,
//   한국어·영어 가운데 긴 쪽을 써서 언어를 바꿔도 시간표가 같다. 줄 사이는 원본처럼 0.95초 쉰다.
// · 낭독(Web Speech API)은 브라우저가 직접 소리 내므로 공통 출력단을 거치지 않는다. 목소리가 그 줄의 길이보다
//   길면 다 읽을 때까지 시계가 기다린다(원본처럼 목소리와 자막이 함께 간다). 정지하면 읽기를 멈추고, 이어 보면 그 줄을 다시 읽는다.
// · 원본 위쪽 버튼(음악·낭독·자동 넘김·다시 듣기·언어)과 아래쪽 넘기기 막대는 데크·극장의 리모컨이 맡는다:
//   '장'(그 장으로 넘기기), '언어', '음악', '낭독'. 책을 좌우로 쓸어 넘기면 이전·다음 장으로 간다.
// · 언어는 아카이브에 맞춰 한국어로 시작한다(원본은 영어). 고른 언어는 원본처럼 기억한다.
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import './style.css';
import { createBook, type Book } from './core/book.js';
import { SC } from './core/scenes.js';
import { EN } from './core/i18n.js';
import { REDUCED } from './core/paper.js';
import type { Mount, WorkInstance } from '../../player/types';

// ── 시간표 ──────────────────────────────────────────────────
const COVER = 3;
const PRE = 0.9;
const GAP = 0.95;
const NEXT = 2.6;
const END_HOLD = 5;
/** 원본 updateTurn의 넘김 길이: 기다림(L0) + 넘김(LD) + 0.25초 */
const LD = REDUCED ? 0.6 : 1.45;
const lineDur = (ko: string, en: string) => Math.max(2000 + ko.length * 118, 2000 + en.length * 62) / 1000;

interface Chapter {
  turn: number;
  open: number;
  lines: { at: number; dur: number }[];
  done: number;
}
const CH: Chapter[] = [];
let acc = COVER;
SC.forEach((s, i) => {
  const turn = acc;
  const open = turn + (i === 0 ? 0.2 : REDUCED ? 0.3 : 0.55) + LD + 0.25;
  let at = open + PRE;
  const lines = s.narr.map((ko, k) => {
    const l = { at, dur: lineDur(ko, EN[i].narr[k] ?? '') };
    at += l.dur + GAP;
    return l;
  });
  CH.push({ turn, open, lines, done: at });
  acc = at + (i === SC.length - 1 ? END_HOLD : NEXT);
});
const TOTAL = acc;

type Ev = { at: number; kind: 'turn' | 'line' | 'done'; ch: number; k: number };
const EVENTS: Ev[] = [];
CH.forEach((c, i) => {
  EVENTS.push({ at: c.turn, kind: 'turn', ch: i, k: -1 });
  c.lines.forEach((l, k) => EVENTS.push({ at: l.at, kind: 'line', ch: i, k }));
  EVENTS.push({ at: c.done, kind: 'done', ch: i, k: -1 });
});

/** 시각 t의 장(-1은 표지)과 그 장에서 마지막으로 시작한 줄(-1은 아직) */
function where(t: number) {
  let ch = -1;
  for (let i = 0; i < CH.length; i++) if (t >= CH[i].turn) ch = i;
  let k = -1;
  if (ch >= 0) CH[ch].lines.forEach((l, j) => t >= l.at && (k = j));
  return { ch, k };
}
const lineEnd = (ch: number, k: number) => CH[ch].lines[k].at + CH[ch].lines[k].dur;

const TEMPLATE = `
  <canvas class="wai-gl" aria-label="A.I. 팝업북: 책장을 넘기면 종이 조각이 일어서는 장면"></canvas>
  <div class="wai-veil"></div>
  <header class="wai-top">
    <div class="wai-mark">A.I.<small data-t="mark"></small></div>
    <div class="wai-chap" aria-live="polite"><span class="no"></span><span class="ti"></span></div>
  </header>
  <div class="wai-note" hidden></div>
  <section class="wai-caption" aria-live="polite"><p class="out"></p></section>
  <div class="wai-cover"><p class="eyebrow" data-t="eyebrow"></p><p class="credit" data-t="credit"></p></div>
  <div class="wai-loading" data-t="loading"></div>`;

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  root.className = 'wai';
  root.innerHTML = TEMPLATE;
  host.append(root);

  let lang: 'ko' | 'en' = 'ko';
  try {
    const s = localStorage.getItem('ai-popup-lang');
    if (s === 'ko' || s === 'en') lang = s;
  } catch {
    /* 저장소를 못 쓰면 한국어로 */
  }

  let t = 0;
  let playing = false;
  let ended = false;
  let disposed = false;
  let dirty = true;
  let raf = 0;
  let last = performance.now();
  let checked = false;
  /** 지금 읽고 있는 줄. 이 줄을 다 읽을 때까지 시계는 그 줄의 끝을 넘지 않는다 */
  let speaking: { ch: number; k: number } | null = null;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  let book: Book;
  try {
    book = createBook(root, { audio: ctx.audio, output: ctx.output, lang, onSwipe: (d) => jump(where(t).ch + d) });
  } catch (err) {
    root.querySelector('.wai-loading')!.textContent = (err as Error).message;
    const failed = Promise.reject(err);
    failed.catch(() => {});
    return {
      duration: TOTAL,
      ready: failed,
      play: async () => {},
      pause() {},
      seek() {},
      time: () => 0,
      isPlaying: () => false,
      isEnded: () => false,
      dispose: () => root.remove(),
    };
  }
  let shown = book.lang();

  const speakLine = (ch: number, k: number) => {
    const me = { ch, k };
    speaking = me;
    const ok = book.say(book.line(ch, k), () => {
      if (speaking === me) speaking = null;
    });
    if (!ok && speaking === me) speaking = null;
  };

  /** 시각 t의 모습으로 바로 놓는다(탐색) */
  const place = () => {
    speaking = null;
    const w = where(t);
    if (w.ch < 0) book.snap(-1);
    else if (t < CH[w.ch].open) {
      book.snap(w.ch - 1);
      book.go(w.ch);
      book.tick(t - CH[w.ch].turn, true);
    } else {
      book.snap(w.ch);
      if (w.k >= 0) {
        book.caption(book.line(w.ch, w.k));
        if (playing && t < lineEnd(w.ch, w.k)) speakLine(w.ch, w.k);
      }
    }
    dirty = true;
  };

  /** 그 장으로 넘긴다. 재생 중이면 지금 펼친 장에서 책장을 넘기고, 정지 중이면 그 장이 펼쳐진 모습으로 놓는다 */
  const jump = (i: number) => {
    if (i < 0 || i >= CH.length) return;
    ended = false;
    if (!playing || book.busy()) {
      t = CH[i].open;
      place();
      return;
    }
    speaking = null;
    t = CH[i].turn;
    if (!book.go(i)) {
      book.snap(i - 1);
      book.go(i);
    }
    dirty = true;
  };

  /** 언어가 바뀌면(넘기는 중이었으면 넘김이 끝난 뒤) 지금 줄의 자막을 바꾸고, 읽던 줄은 새 언어로 다시 읽는다 */
  const syncLang = () => {
    if (book.lang() === shown) return;
    shown = book.lang();
    dirty = true;
    const w = where(t);
    if (w.ch < 0 || w.k < 0 || t < CH[w.ch].open) return;
    book.caption(book.line(w.ch, w.k));
    if (speaking) speakLine(w.ch, w.k);
  };

  const fire = (ev: Ev) => {
    if (ev.kind === 'turn') {
      speaking = null;
      if (!book.go(ev.ch)) {
        book.snap(ev.ch - 1);
        book.go(ev.ch);
      }
    } else if (ev.kind === 'line') {
      book.caption(book.line(ev.ch, ev.k));
      speakLine(ev.ch, ev.k);
    } else {
      speaking = null;
      book.stopVoice();
    }
  };

  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!playing) {
      if (dirty) {
        book.render();
        dirty = false;
      }
      return;
    }
    let nt = Math.min(TOTAL, t + dt);
    if (speaking) nt = Math.min(nt, Math.max(t, lineEnd(speaking.ch, speaking.k)));
    for (const ev of EVENTS) if (ev.at > t && ev.at <= nt) fire(ev);
    t = nt;
    syncLang();
    book.tick(dt);
    book.render();
    dirty = false;
    if (t >= TOTAL) {
      ended = true;
      playing = false;
      speaking = null;
      book.stopVoice();
      book.haltMusic();
    }
  };

  const ro = new ResizeObserver(() => {
    book.resize();
    dirty = true;
  });
  ro.observe(root);

  ctx.onProgress(0.3);
  const ready = book.ready.then(() => {
    if (disposed) return;
    ctx.onProgress(1);
    dirty = true;
    raf = requestAnimationFrame(frame);
  });

  const instance: WorkInstance = {
    duration: TOTAL,
    ready,
    // iOS Safari 등은 사용자 제스처 안에서 한 번 말해 본 뒤에야 나중의 낭독을 허락한다(원본 Narr.prime)
    unlock: () => book.prime(),
    async play() {
      await ready;
      if (disposed) return;
      if (ended || t >= TOTAL - 0.05) {
        t = 0;
        ended = false;
        place();
      }
      if (playing) return;
      playing = true;
      last = performance.now();
      book.resumeMusic();
      const w = where(t);
      if (w.ch >= 0 && w.k >= 0 && t >= CH[w.ch].open && t < lineEnd(w.ch, w.k)) speakLine(w.ch, w.k);
      if (!checked) {
        checked = true;
        later(() => book.voiceCheck(), 1600);
      }
    },
    pause() {
      if (!playing) return;
      playing = false;
      speaking = null;
      book.stopVoice();
      book.haltMusic();
      dirty = true;
    },
    seek(s: number) {
      t = Math.max(0, Math.min(TOTAL, s));
      ended = t >= TOTAL;
      place();
    },
    time: () => t,
    isPlaying: () => playing,
    isEnded: () => ended,
    status() {
      const w = where(t);
      return w.ch < 0 ? '표지' : `${w.ch + 1}장 · ${book.title(w.ch)}`;
    },
    controls: [
      {
        kind: 'choice',
        id: 'chapter',
        label: '장',
        options: [{ value: '-1', label: '표지' }, ...SC.map((_, i) => ({ value: String(i), label: String(i + 1) }))],
        value: () => String(where(t).ch),
        set: (v) => {
          const i = Number(v);
          if (i < 0) instance.seek(0);
          else jump(i);
        },
      },
      {
        kind: 'choice',
        id: 'lang',
        label: '언어',
        options: [
          { value: 'ko', label: '한국어' },
          { value: 'en', label: 'English' },
        ],
        value: () => book.pendingLang() ?? book.lang(),
        set: (v) => {
          book.setLang(v === 'en' ? 'en' : 'ko');
          syncLang();
        },
      },
      { kind: 'toggle', id: 'music', label: '음악', value: () => book.music(), set: (on) => book.setMusic(on) },
      {
        kind: 'toggle',
        id: 'voice',
        label: '낭독',
        value: () => book.voice(),
        set: (on) => {
          book.setVoice(on);
          if (!on) speaking = null;
        },
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      playing = false;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      timers.clear();
      ro.disconnect();
      book.dispose();
      root.remove();
    },
  };
  return instance;
};
