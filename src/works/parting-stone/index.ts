// 이별하는 돌 — 낭송과 피아노가 흐르는 저녁 풍경 위로 시행이 한 줄씩 번지는 시 한 편
// 원본: Claude Artifact 4sJpk27nzk8iKFpjLNZXsP. HTML 한 장, Canvas 2D 풍경, 행마다 녹음한 낭송 17개, 피아노 한 곡.
// 아카이브 이식
// · 풍경은 landscape.js(원본 그리기 코드를 함수로 감싼 것)가, 시행과 시간표는 poem.ts가 맡는다.
// · 원본은 낭송이 한 행을 다 읽을 때까지 시계를 붙잡는다. 이 흐름을 녹음 길이로 미리 돌려 고정된 시간표를 만들었고
//   (poem.ts의 schedule), 그래서 데크에서 멈춤·탐색·장면 이동이 된다. 낭송은 늘 켜져 있고 소리 끄기는 데크가 맡는다.
// · 소리는 <audio> 대신 디코딩한 버퍼로 공통 출력단에 낸다(시간표의 시각에 맞춰 예약).
// · 원본 아래쪽 막대(소리 켜기·멈춤·처음부터·전문 보기)와 화살표·스페이스 키는 데크·감상실이 맡고,
//   장면 이동과 전문 보기는 리모컨으로 옮겼다. 마지막 장면 뒤 4초 동안 피아노가 잦아들며 끝난다.
// · 구글 글꼴(Gowun Batang, Hahmlet) 대신 @fontsource 글꼴을 함께 담았다.
import '@fontsource/gowun-batang/400.css';
import '@fontsource/hahmlet/200.css';
import '@fontsource/hahmlet/500.css';
import './style.css';
import { bySlug, escape as e } from '../../catalog';
import { createLandscape } from './landscape.js';
import { LANDS, SCENES, lineText, schedule } from './poem';
import type { Mount, WorkInstance } from '../../player/types';

const BASE = '/media/parting-stone/';
const PIANO_GAIN = 0.3;
/** 마지막 장면이 멈춘 뒤 피아노가 잦아드는 시간 */
const TAIL = 4;
const plan = schedule();
const DUR = plan.end + TAIL;
const LAST = SCENES.length - 1;
const at = (kind: string, k = -1) => plan.events.findIndex((e) => e.kind === kind && (k < 0 || ('k' in e && e.k === k)));
const TITLE_OUT = plan.fire[at('title')];
const SCENE_IN = SCENES.map((_, k) => plan.fire[at('in', k)]);
const SCENE_OUT = SCENES.map((_, k) => (k < LAST ? plan.fire[at('out', k)] : Infinity));

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  root.className = 'wps' + (ctx.reducedMotion ? ' rm' : '');
  const credit = bySlug('parting-stone')?.byline;
  const byline = credit ? `<span class="wps-byline">${e(credit)}</span>` : '';
  root.innerHTML = `<canvas class="wps-cv" role="img" aria-label="저녁 풍경. 돌, 낙조, 밀물, 비, 보리밭, 멀어지는 사람을 지나 다시 돌로 돌아온다."></canvas>
    <div class="block"><h1>이별하는 <b>돌</b></h1>${byline}</div>
    <div class="wps-scenes" aria-hidden="true"></div>
    <section class="wps-full" hidden aria-label="이별하는 돌 전문"><h2>이별하는 돌</h2>${byline}<p></p></section>`;
  host.append(root);
  const canvas = root.querySelector<HTMLCanvasElement>('.wps-cv')!;
  const title = root.querySelector<HTMLElement>('h1')!;
  const full = root.querySelector<HTMLElement>('.wps-full')!;
  full.querySelector('p')!.innerHTML = SCENES.flat()
    .map((L) => lineText(L).replace(/&/g, '&amp;').replace(/</g, '&lt;'))
    .join('<br>');

  // 시행: 원본처럼 글자 하나하나를 감싸 번지듯 떠오르게 한다
  const lineEls: { el: HTMLElement; fire: number }[] = [];
  const sceneEls = SCENES.map((lines, k) => {
    const el = document.createElement('div');
    el.className = 'block scene out';
    lines.forEach((L, j) => {
      const p = document.createElement('p');
      p.className = 'line ' + (L.c || '');
      const total = L.s.reduce((n, g) => n + Array.from(g[0].replace(/ /g, '')).length, 0);
      let i = 0;
      for (const g of L.s) {
        const seg = document.createElement('span');
        seg.className = 'seg ' + (g[1] || '');
        for (const tok of g[0].split(/( )/)) {
          if (tok === '') continue;
          if (tok === ' ') {
            seg.append(' ');
            continue;
          }
          const w = document.createElement('span');
          w.className = 'w';
          for (const c of Array.from(tok)) {
            const ch = document.createElement('span');
            ch.className = 'ch';
            ch.textContent = c;
            ch.style.setProperty('--i', String(i));
            if (L.fade) ch.style.setProperty('--o', (1 - 0.82 * Math.pow(i / (total - 1), 1.6)).toFixed(2));
            i++;
            w.append(ch);
          }
          seg.append(w);
        }
        p.append(seg);
      }
      el.append(p);
      lineEls.push({ el: p, fire: plan.fire[plan.events.findIndex((e) => e.kind === 'line' && e.k === k && e.j === j)] });
    });
    root.querySelector('.wps-scenes')!.append(el);
    return el;
  });

  const land = createLandscape(canvas, plan.S, plan.E);
  const ro = new ResizeObserver(() => {
    land.resize();
    drawNow = true;
  });
  ro.observe(root);
  land.resize();

  // 소리: 피아노와 낭송을 받아 디코딩해 둔다
  const out = ctx.audio.createGain();
  out.connect(ctx.output);
  const abort = new AbortController();
  let piano: AudioBuffer | null = null;
  const clips = new Map<number, AudioBuffer>();
  const names = [...new Set(plan.clips.map((c) => c.n))];
  let got = 0;
  const load = async (path: string, weight: number) => {
    const r = await fetch(BASE + path, { signal: abort.signal });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    const buf = await ctx.audio.decodeAudioData(await r.arrayBuffer());
    got += weight;
    ctx.onProgress(Math.min(1, got));
    return buf;
  };
  const ready = Promise.all([
    load('piano.mp3', 0.8).then((b) => (piano = b)),
    ...names.map((n) => load(`m/${String(n).padStart(2, '0')}.mp3`, 0.2 / names.length).then((b) => clips.set(n, b))),
  ]).then(() => undefined);
  ready.catch(() => {});

  // 시계: 재생 중에는 시작한 순간부터 흐른 시간, 멈추면 그 자리
  let tau = 0,
    startPerf = 0,
    startTau = 0,
    playing = false,
    ended = false,
    disposed = false,
    raf = 0,
    drawNow = true,
    sources: AudioScheduledSourceNode[] = [],
    pianoGain: GainNode | null = null;
  const born = performance.now();
  const time = () => (playing ? Math.min(DUR, startTau + (performance.now() - startPerf) / 1000) : tau);

  const silence = () => {
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        /* 이미 멈춤 */
      }
      s.disconnect();
    }
    sources = [];
    pianoGain?.disconnect();
    pianoGain = null;
  };
  const sound = (from: number) => {
    silence();
    const now = ctx.audio.currentTime + 0.03;
    if (piano) {
      const g = ctx.audio.createGain();
      const fadeAt = DUR - TAIL;
      const lvl = (x: number) => (x <= fadeAt ? PIANO_GAIN : PIANO_GAIN * Math.max(0, (DUR - x) / TAIL));
      g.gain.setValueAtTime(lvl(from), now);
      if (from < fadeAt) g.gain.setValueAtTime(PIANO_GAIN, now + (fadeAt - from));
      g.gain.linearRampToValueAtTime(0, now + (DUR - from));
      g.connect(out);
      const s = ctx.audio.createBufferSource();
      s.buffer = piano;
      s.loop = true;
      s.connect(g);
      s.start(now, from % piano.duration);
      sources.push(s);
      pianoGain = g;
    }
    for (const c of plan.clips) {
      const buf = clips.get(c.n);
      if (!buf || c.at + buf.duration <= from) continue;
      const s = ctx.audio.createBufferSource();
      s.buffer = buf;
      s.connect(out);
      s.start(now + Math.max(0, c.at - from), Math.max(0, from - c.at));
      sources.push(s);
    }
  };

  const sceneAt = (t: number) => {
    for (let k = LAST; k >= 0; k--) if (t >= SCENE_IN[k]) return k;
    return -1;
  };
  // 그 시각의 화면: 제목, 장면, 떠오른 행
  const apply = (t: number) => {
    title.classList.toggle('out', t >= TITLE_OUT);
    sceneEls.forEach((el, k) => el.classList.toggle('out', !(t >= SCENE_IN[k] && t < SCENE_OUT[k])));
    for (const l of lineEls) l.el.classList.toggle('on', t >= l.fire);
  };

  let lastT = -1;
  const frame = () => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const t = time();
    if (playing && t >= DUR) {
      tau = DUR;
      playing = false;
      ended = true;
      silence();
    }
    // 멈춰도 풍경은 숨 쉰다(움직임을 줄인 환경에서는 가만히)
    const amb = ctx.reducedMotion ? 0 : (performance.now() - born) / 1000;
    if (t !== lastT) apply(t);
    if (t !== lastT || drawNow || !ctx.reducedMotion) land.draw(plan.storyAt(t), amb);
    lastT = t;
    drawNow = false;
  };
  raf = requestAnimationFrame(frame);

  const instance: WorkInstance = {
    duration: DUR,
    ready,
    async play() {
      await ready;
      if (disposed || playing) return;
      if (ended || tau >= DUR - 0.05) {
        tau = 0;
        ended = false;
      }
      startTau = tau;
      startPerf = performance.now();
      playing = true;
      sound(tau);
    },
    pause() {
      if (!playing) return;
      tau = time();
      playing = false;
      silence();
    },
    seek(t: number) {
      const to = Math.max(0, Math.min(t, DUR - 0.05));
      ended = false;
      tau = to;
      if (playing) {
        startTau = to;
        startPerf = performance.now();
        sound(to);
      }
    },
    time,
    isPlaying: () => playing,
    isEnded: () => ended,
    status() {
      const k = sceneAt(time());
      return k < 0 ? '제목' : `${k + 1} / ${SCENES.length} · ${LANDS[k]}`;
    },
    controls: [
      {
        kind: 'choice',
        id: 'scene',
        label: '장면',
        options: LANDS.map((name, k) => ({ value: String(k), label: `${k + 1} ${name}` })),
        value: () => String(Math.max(0, sceneAt(time()))),
        set: (v) => instance.seek(SCENE_IN[Number(v)]),
      },
      {
        kind: 'toggle',
        id: 'full',
        label: '전문 보기',
        value: () => !full.hidden,
        set: (on) => {
          full.hidden = !on;
          if (on) full.scrollTop = 0;
        },
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      abort.abort();
      silence();
      out.disconnect();
      root.remove();
    },
  };
  return instance;
};
