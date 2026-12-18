// I Will Always Love You · 오늘의 무대
// 원본: landfill/whitney @ 1b1627a (비공개 저장소)의 src/main.ts(진입점)
// 아카이브 이식
// · 복셀 무대(stage.ts), 픽셀 장면(pixel.ts), 컷 편집표와 샷(timeline.ts), 합성 악기(audio.ts)는
//   원본 그대로이고, 진입점만 주어진 화면(host) 하나에 공연을 올리는 모듈로 다시 썼다.
//   캡션 배치(autoPos)·캡션 DOM·장면 전환(renderAt)은 main.ts에서 그대로 옮겼다.
// · 음악: 원본 사이트의 기본 재생과 같이, 노래방 MIDI(song.mid)의 모든 트랙을 이 앱의 합성음으로 다시 연주한다
//   (midi.ts·midiscore.ts 그대로, 도입부 박자는 채보 melody.json). song.mid 는 원본에서 가사 메타 이벤트만 뺀 사본이라
//   연주는 원본과 같다.
// · 자막: 원곡 가사 자막(lyrics.local.ts)은 옮기지 않았다. 대신 노래 줄의 시각에 맞춰 새로 쓴 자막(captions.ts)을 쓴다.
//   원본 기본 캡션(lyrics.ts)의 제목 문구와 간주 장면 문구는 그 안에 남겼다.
//   원본의 ?midi=off(내장 자작 악보)·?melody·?sing 주소 옵션은 두지 않는다.
// · 시작·엔딩 화면, 재생 막대, 음량, 전체화면, 단축키는 데크·공연장이 맡는다.
//   아직 재생하지 않았을 때는 원본 대기 화면처럼 3초 지점의 무대를 어둡게 보여 준다.
import '@fontsource/noto-serif-kr/400.css';
import './style.css';
import { Player } from './audio';
import { PixelScenes } from './pixel';
import { Stage } from './stage';
import { LightStage } from './light-stage';
import { BAR, BARS, DURATION, END, intensityAt, sectionAt, vocalAt } from './score';
import { SEGS, SHOTS, segIndexAt, type Cap } from './timeline';
import { CAPTIONS } from './captions';
import { disposeScene } from '../dispose';
import type { Mount, WorkInstance } from '../../player/types';

const LABEL: Record<string, string> = { intro: '도입', chorus1: '후렴', verseB: '벌스', inst: '간주', chorus2: '전조된 후렴', outro: '끝맺음' };
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const DISSOLVE = 1.5;
/** 아직 재생하지 않았을 때 보여 줄 시각과 그 위를 덮는 어둠 */
const IDLE_T = 3.0;
const IDLE_SHADE = 0.45;

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  root.className = 'wh';
  root.innerHTML = `
    <canvas class="wh-stage" aria-label="복셀 무대에서 한 가수가 노래하는 공연 장면"></canvas>
    <canvas class="wh-pixel" aria-hidden="true"></canvas>
    <div class="wh-caps" aria-live="polite"></div>
    <div class="wh-bars"><div class="b t"></div><div class="b bt"></div></div>
    <div class="wh-fade"></div>`;
  host.append(root);
  const stageCanvas = root.querySelector<HTMLCanvasElement>('.wh-stage')!;
  const pixelCanvas = root.querySelector<HTMLCanvasElement>('.wh-pixel')!;
  const capsEl = root.querySelector<HTMLElement>('.wh-caps')!;
  const fadeEl = root.querySelector<HTMLElement>('.wh-fade')!;

  // ─── 캡션 배치: 장면(3D 컷/픽셀 장면)에 따라 위치를 바꾼다 (원본 main.ts) ──────────
  type Pos = 'tl' | 'tr' | 'ml' | 'mr' | 'bl' | 'br' | 'bc' | 'tc';
  const STAGE_POS: Pos[] = ['bl', 'tr', 'mr', 'br', 'tl', 'ml', 'bc', 'tr', 'bl', 'mr'];
  const PIXEL_POS: Record<string, Pos[]> = { sea: ['tl', 'tr'], meadow: ['tl', 'tr'], piano: ['tl', 'tr'], city: ['bl', 'br'], lanterns: ['tl', 'tr'] };
  let stageN = 0, pixelN = 0;
  function autoPos(c: Cap): Pos {
    const seg = SEGS[segIndexAt(c.a * BAR + 0.2)];
    if (seg.kind === 'pixel') { const l = PIXEL_POS[seg.id] ?? ['tl', 'tr']; return l[pixelN++ % l.length]; }
    return STAGE_POS[stageN++ % STAGE_POS.length];
  }

  // ─── 캡션 DOM (원본 main.ts) ───────────────────────
  const capNodes = CAPTIONS.map((c) => {
    const el = document.createElement('div');
    if (c.style === 'low') {
      const long = Math.max(c.en?.length ?? 0, c.ko?.length ?? 0) > 46;
      el.className = `cap pos pos-${autoPos(c)}${long ? ' long' : ''}`;
    } else el.className = `cap ${c.style}`;
    // 긴 문장도 약 0.9초 안에 다 나타나도록 글자당 지연을 제한
    el.style.setProperty('--step', `${Math.min(55, 900 / Math.max(1, Math.max(c.en?.length ?? 0, c.ko?.length ?? 0)))}ms`);
    if (c.en) {
      const en = document.createElement('div'); en.className = 'en';
      if (c.style === 'words') {
        c.en.split(' ').forEach((w, i) => {
          const s = document.createElement('span'); s.className = 'w'; s.style.setProperty('--i', String(i)); s.textContent = w; en.appendChild(s);
        });
      } else {
        [...c.en].forEach((ch, i) => {
          const s = document.createElement('span'); s.className = 'ch'; s.style.setProperty('--i', String(i)); s.textContent = ch; en.appendChild(s);
        });
      }
      el.appendChild(en);
    }
    if (c.ko) {
      const ko = document.createElement('div'); ko.className = 'ko';
      [...c.ko].forEach((ch, i) => {
        const s = document.createElement('span'); s.className = 'ch'; s.style.setProperty('--i', String(i)); s.textContent = ch; ko.appendChild(s);
      });
      el.appendChild(ko);
    }
    capsEl.appendChild(el);
    return { c, el, on: false };
  });
  function updateCaptions(t: number) {
    for (const n of capNodes) {
      const on = t >= n.c.a * BAR && t < n.c.b * BAR;
      if (on !== n.on) { n.on = on; n.el.classList.toggle('on', on); }
    }
  }

  let stage: Stage | LightStage | null = null;
  let pixel: PixelScenes | null = null;
  const player = new Player(ctx.audio, ctx.output);

  // ─── 한 장면 그리기 (원본 renderAt) ────────────────
  function renderAt(t: number, level: number, idle: boolean) {
    if (!stage || !pixel) return;
    const inten = intensityAt(t);
    const vocal = vocalAt(t);
    const si = segIndexAt(t);
    const seg = SEGS[si];
    const dur = seg.b - seg.a;
    const lt = t - seg.a;

    let pixelAlpha = 0;
    let stageSeg = si;
    let stageU = 0;
    if (seg.kind === 'pixel') {
      pixelAlpha = smooth(0, 1, Math.min(lt / DISSOLVE, (dur - lt) / DISSOLVE));
      stageSeg = lt < dur / 2 ? si - 1 : si + 1;
      stageSeg = Math.min(SEGS.length - 1, Math.max(0, stageSeg));
      stageU = lt < dur / 2 ? 1 : 0;
      pixel.draw(seg.id, lt, dur, t);
    } else {
      stageU = lt / dur;
    }
    pixelCanvas.style.opacity = String(pixelAlpha);
    if (pixelAlpha < 0.999) {
      const ss = SEGS[stageSeg];
      if (stage instanceof LightStage) stage.draw(t, level + vocal.env * .08 + inten * .05, vocal.pitch, stageSeg, stageU);
      else stage.render({ t, shot: SHOTS[ss.id] ?? SHOTS.frontMed, u: stageU, vocal, inten, level, fade: 1 });
    }

    // 전체 페이드 (시작/끝). 대기 화면은 아카이브에서 검게 덮지 않고 어둡게만 둔다
    const fade = idle ? 1 - IDLE_SHADE : smooth(0, 1.6, t) * (1 - smooth(DURATION - 4, END - 0.6, t));
    fadeEl.style.opacity = String(1 - fade);
    updateCaptions(idle ? -1 : t);
  }

  const size = () => stage?.resize(Math.max(2, root.clientWidth), Math.max(2, root.clientHeight));
  let disposed = false;
  let dirty = true;
  let raf = 0;
  const ro = new ResizeObserver(() => {
    size();
    dirty = true;
  });
  ro.observe(root);

  const frame = () => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!stage) return;
    if (!player.playing && !dirty) return;
    const t = player.now();
    renderAt(t, player.playing ? player.level() : 0, !player.started && t === 0);
    dirty = false;
  };

  ctx.onProgress(0.2);
  const ready = new Promise<void>((resolve, reject) => {
    // 무대(복셀 가수·객석·LED)는 만드는 데 시간이 걸려, 데크가 불러오는 화면을 먼저 그리게 한 박자 뒤에 짓는다
    setTimeout(() => {
      if (disposed) return resolve();
      try {
        stage = stageCanvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' })
          ? new Stage(stageCanvas) : new LightStage(stageCanvas, false, ctx.reducedMotion);
        pixel = new PixelScenes(pixelCanvas);
        size();
        renderAt(IDLE_T, 0, true);
        ctx.onProgress(1);
        raf = requestAnimationFrame(frame);
        resolve();
      } catch (err) {
        reject(err);
      }
    }, 16);
  });
  ready.catch(() => {});

  const instance: WorkInstance = {
    duration: END,
    ready,
    async play() {
      await ready;
      if (disposed || player.playing) return;
      if (player.ended || player.now() >= END - 0.05) player.start(0);
      else if (!player.started) player.start(player.now());
      else player.resume();
      dirty = true;
    },
    pause() {
      player.pause();
      dirty = true;
    },
    seek(t: number) {
      player.seek(t);
      dirty = true;
    },
    time: () => player.now(),
    isPlaying: () => player.playing,
    isEnded: () => player.ended,
    status() {
      const t = player.now();
      const bar = Math.min(BARS, Math.floor(t / BAR) + 1);
      return `${LABEL[sectionAt(t).name] ?? ''} · ${bar} / ${BARS}마디`;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      player.dispose();
      if (stage instanceof Stage) {
        disposeScene(stage.scene);
        stage.composer.dispose();
        stage.renderer.dispose();
        stage.renderer.forceContextLoss();
      }
      root.remove();
    },
  };
  return instance;
};
