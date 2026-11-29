// After the Last Word — 재즈 5중주 포스터 애니메이션
// 원본: Claude Artifact 제작본(poster.template.html). 렌더러는 engine.js에 원본 블록 그대로 두고,
// 여기서는 녹음(MP3)을 기준 시계로 삼는 재생기만 아카이브 규격에 맞춰 다시 썼다.
import score from './score.json';
import { createPoster } from './engine.js';
import type { Mount, WorkInstance } from '../../player/types';

const AUDIO_URL = '/media/after-the-last-word.mp3';

export const mount: Mount = (host, ctx) => {
  host.classList.add('atlw-host');
  Object.assign(host.style, { display: 'grid', placeItems: 'center', background: '#1C211F' });
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'After the Last Word 공연 포스터 애니메이션');
  canvas.style.display = 'block';
  host.append(canvas);

  const poster = createPoster(canvas, score);
  poster.setCamFixed(ctx.reducedMotion);
  let camFixed = ctx.reducedMotion;

  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = AUDIO_URL;
  const source = ctx.audio.createMediaElementSource(audio);
  source.connect(ctx.output);

  // 녹음의 currentTime이 유일한 기준 시계. 갱신이 거친 브라우저를 위해 프레임 사이 최대 0.12초만 보간한다(원본과 같다).
  let lastAT = -1,
    lastAW = 0,
    ended = false,
    disposed = false,
    raf = 0,
    lastDrawn = -1,
    needDraw = true;
  const now = () => performance.now() / 1000;
  const currentT = () => {
    const at = audio.currentTime;
    if (!audio.paused && at === lastAT) return Math.min(at + (now() - lastAW) * audio.playbackRate, at + 0.12);
    lastAT = at;
    lastAW = now();
    return at;
  };

  const resize = () => {
    poster.resize(host.clientWidth, host.clientHeight, devicePixelRatio);
    needDraw = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const onProgress = () => {
    if (audio.duration > 0 && audio.buffered.length)
      ctx.onProgress(Math.min(1, audio.buffered.end(audio.buffered.length - 1) / audio.duration));
  };
  const onEnded = () => (ended = true);
  audio.addEventListener('progress', onProgress);
  audio.addEventListener('ended', onEnded);
  const ready = new Promise<void>((resolve, reject) => {
    if (audio.readyState >= 3) return resolve();
    audio.addEventListener('canplay', () => resolve(), { once: true });
    audio.addEventListener('error', () => reject(new Error('녹음을 불러오지 못했습니다.')), { once: true });
  });

  const frame = () => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const t = currentT();
    if (needDraw || Math.abs(t - lastDrawn) > 1e-4) {
      poster.render(t);
      lastDrawn = t;
      needDraw = false;
    }
  };
  raf = requestAnimationFrame(frame);

  let unlocked = false;
  const instance: WorkInstance = {
    duration: poster.duration,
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
      if (ended || audio.currentTime >= poster.duration - 0.05) {
        audio.currentTime = 0;
        ended = false;
      }
      await audio.play();
    },
    pause() {
      audio.pause();
    },
    seek(t: number) {
      ended = false;
      audio.currentTime = Math.max(0, Math.min(t, poster.duration - 0.05));
      lastAT = -1;
      needDraw = true;
    },
    time: () => Math.min(currentT(), poster.duration),
    isPlaying: () => !audio.paused && !audio.muted,
    isEnded: () => ended,
    status: () => poster.whereText(currentT()),
    controls: [
      {
        kind: 'toggle',
        id: 'cam',
        label: '카메라 고정',
        value: () => camFixed,
        set: (on) => {
          camFixed = on;
          poster.setCamFixed(on);
          needDraw = true;
        },
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      audio.pause();
      audio.removeEventListener('progress', onProgress);
      audio.removeEventListener('ended', onEnded);
      source.disconnect();
      audio.removeAttribute('src');
      audio.load();
      poster.dispose();
      host.replaceChildren();
      host.removeAttribute('style');
      host.classList.remove('atlw-host');
    },
  };
  return instance;
};
