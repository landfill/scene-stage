// 세 사람의 크리스마스 — 재즈바 공연(피아노·더블베이스·비브라폰, 드럼과 썰매방울)
// 원본: Claude Artifact 제작본(3D). 음표에 맞춘 연주 동작과 카메라 연출은 그대로 두고, 화면은 2D 그림으로 다시 그렸다(#211).
// · engine.js: 원본의 연주·무대 계산  · flat.js/art.js: 2D 재질과 무대 그림  · people.js: 연주자  · show.js: 한 장면으로 모으기
// · stills.ts: WebGL을 못 쓰거나 GPU가 없는 기기에서 48컷의 그림을 넘긴다
// · 녹음의 currentTime이 유일한 기준 시계다. 원본의 시작 화면과 조작 막대는 데크·공연장이 맡는다.
import { WebGLRenderer } from 'three';
import type { Mount, WorkInstance } from '../../player/types';
import { barAt, createShow, DURATION, SECTIONS, SECTION_TIMES, VIEWS, type Show, type ViewName } from './show.js';
import { Stills } from './stills';

const BASE = '/christmas-trio/';
/** 인물 파일 5개와 그림 15장(얼굴·손·몸·스웨터) */
const FILES = 20;
const stamp = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  Object.assign(root.style, { position: 'absolute', inset: '0', background: '#1a0f22', overflow: 'hidden' });
  const canvas = document.createElement('canvas');
  canvas.className = 'christmas-trio';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '눈 오는 밤의 재즈바. 피아노, 더블베이스, 비브라폰이 주제를 주고받고 드럼과 썰매방울이 곁을 지킨다.');
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'pan-y' });
  root.append(canvas);
  host.append(root);

  const coarse = matchMedia('(pointer: coarse)').matches;
  let renderer: WebGLRenderer | null = null, show: Show | null = null;
  // GPU 없이 CPU로 그리는 기기(preferCanvas2D)에서는 3D 계산이 감상실 화면까지 늦추므로 그림으로 보여 준다
  const gl = ctx.preferCanvas2D ? null : canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  const stills = gl ? null : new Stills(canvas, BASE, ctx.reducedMotion, () => (dirty = true));
  let disposed = false, ended = false, dirty = true, raf = 0, lastDrawn = -1;
  let view: 'auto' | ViewName = 'auto', yaw = 0, pitch = 0;
  // 느린 기기에서는 그림이 밀리는 만큼 해상도를 낮춘다
  let scale = 1, slow = 0, count = 0, lastFrame = 0;

  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = BASE + 'band.mp3';
  const source = ctx.audio.createMediaElementSource(audio);
  source.connect(ctx.output);

  // 갱신이 거친 브라우저를 위해 프레임 사이 최대 0.12초만 보간한다
  let lastAT = -1, lastAW = 0;
  const now = () => performance.now() / 1000;
  const currentT = () => {
    const at = audio.currentTime;
    if (!audio.paused && at === lastAT) return Math.min(at + (now() - lastAW) * audio.playbackRate, at + 0.12, DURATION);
    lastAT = at;
    lastAW = now();
    return Math.min(at, DURATION);
  };

  const resize = () => {
    const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight);
    dirty = true;
    if (stills) return stills.size(w, h);
    if (!renderer || !show) return;
    const ratio = Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2) * scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    show.size(Math.round(w * ratio), Math.round(h * ratio));
  };
  const ro = new ResizeObserver(resize);
  ro.observe(root);

  const draw = () => {
    const t = currentT();
    lastDrawn = t;
    dirty = false;
    if (stills) return stills.draw(t);
    if (!show) return;
    const aspect = Math.max(0.2, root.clientWidth / Math.max(1, root.clientHeight));
    show.update(t);
    if (view === 'auto') show.direct(t, aspect);
    else show.look(view, aspect, yaw, pitch);
    show.render(t);
  };
  let loaded = 0, recorded = 0;
  const progress = () => ctx.onProgress(Math.min(1, (loaded / (stills ? 1 : FILES)) * 0.7 + recorded * 0.3));
  const onBuffer = () => {
    if (audio.duration > 0 && audio.buffered.length) recorded = Math.min(1, audio.buffered.end(audio.buffered.length - 1) / audio.duration);
    progress();
  };
  const onEnded = () => (ended = true);
  audio.addEventListener('progress', onBuffer);
  audio.addEventListener('ended', onEnded);
  const sound = new Promise<void>((resolve, reject) => {
    if (audio.readyState >= 3) return resolve();
    audio.addEventListener('canplay', () => resolve(), { once: true });
    audio.addEventListener('error', () => reject(new Error('녹음을 불러오지 못했습니다.')), { once: true });
  });
  const stage = (async () => {
    if (stills) {
      await stills.load(0);
      loaded = 1;
      return progress();
    }
    renderer = new WebGLRenderer({ canvas, context: gl!, antialias: false });
    const made = await createShow(renderer, BASE, { samples: coarse ? 2 : 4, still: ctx.reducedMotion, onLoad: () => (loaded++, progress()) });
    if (disposed) return made.dispose();
    show = made;
    resize();
    draw();
    show.warm();
    dirty = true;
  })();
  const ready = Promise.all([sound, stage]).then(() => ctx.onProgress(1));

  const frame = (stampMs: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if ((!show && !stills) || (!dirty && Math.abs(currentT() - lastDrawn) < 1e-4)) return void (lastFrame = 0);
    draw();
    if (lastFrame && document.visibilityState === 'visible') {
      slow += Math.min(0.2, (stampMs - lastFrame) / 1000);
      if (++count >= 45) {
        if (slow / count > 0.03 && scale > 0.5) { scale = Math.max(0.5, scale * 0.8); resize(); }
        slow = count = 0;
      }
    }
    lastFrame = stampMs;
  };
  raf = requestAnimationFrame(frame);

  // 악기별 시점에서는 끌어서 둘러본다
  let grab: { id: number; x: number; y: number } | null = null;
  const drop = (e: PointerEvent) => { if (grab?.id === e.pointerId) grab = null; };
  canvas.addEventListener('pointerdown', (e) => {
    if (view === 'auto' || !e.isPrimary) return;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (grab?.id !== e.pointerId) return;
    yaw -= (e.clientX - grab.x) * 0.005;
    pitch += (e.clientY - grab.y) * 0.004;
    pitch = Math.min(1, Math.max(-0.6, pitch));
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY };
    dirty = true;
  });
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  const sectionAt = (bar: number) => SECTIONS.reduce((at, s, i) => (bar >= s[0] ? i : at), 0);
  let unlocked = false;
  const instance: WorkInstance = {
    duration: DURATION,
    ready,
    // Safari는 사용자 제스처 안에서 한 번 재생을 시도한 미디어 요소만 나중에 재생을 허락한다
    unlock() {
      if (unlocked) return;
      unlocked = true;
      audio.muted = true;
      audio
        .play()
        .then(() => {
          if (!instance.isPlaying() || audio.muted) audio.pause();
        })
        .catch(() => {})
        .finally(() => (audio.muted = false));
    },
    async play() {
      await ready;
      if (disposed) return;
      audio.muted = false;
      if (ended || audio.currentTime >= DURATION - 0.05) {
        audio.currentTime = 0;
        ended = false;
      }
      // 링크나 이어 보기로 옮긴 자리의 장면을 먼저 그리고 소리를 낸다
      if (dirty) draw();
      await audio.play();
    },
    pause() {
      audio.pause();
    },
    seek(t: number) {
      ended = false;
      audio.currentTime = Math.max(0, Math.min(t, DURATION - 0.05));
      lastAT = -1;
      dirty = true;
    },
    time: currentT,
    isPlaying: () => !audio.paused && !audio.muted,
    isEnded: () => ended,
    status: () => {
      const bar = barAt(currentT());
      return `${SECTIONS[sectionAt(bar)][1]} · ${bar} / 92마디`;
    },
    controls: [
      {
        kind: 'choice',
        id: 'camera',
        label: '시점',
        options: [{ value: 'auto', label: '자동 연출' }, ...Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.name }))],
        disabledReason: (v) => (stills && v !== 'auto' ? '이 기기에서는 자동 연출만 볼 수 있습니다' : undefined),
        value: () => view,
        set: (v) => {
          if (stills) return;
          view = v as typeof view;
          yaw = pitch = 0;
          dirty = true;
        },
      },
      {
        kind: 'choice',
        id: 'section',
        label: '구간',
        options: SECTIONS.map(([bar, name], i) => ({ value: String(i), label: `${stamp(SECTION_TIMES[i])} ${name}` })),
        value: () => String(SECTION_TIMES.reduce((at, t0, i) => (instance.time() + 0.01 >= t0 ? i : at), 0)),
        set: (v) => instance.seek(SECTION_TIMES[Number(v)]),
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      audio.pause();
      audio.removeEventListener('progress', onBuffer);
      audio.removeEventListener('ended', onEnded);
      source.disconnect();
      audio.removeAttribute('src');
      audio.load();
      stills?.dispose();
      show?.dispose();
      show = null;
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
      root.remove();
    },
  };
  return instance;
};
