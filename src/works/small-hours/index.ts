// Who Gets the Last Word? — Small Hours Jazz Club
// 원본: https://small-hours-last-word.surroundyou.chatgpt.site/ (HTML 한 장, 녹음 내장)
// 아카이브 이식
// · 그리기는 poster.js(원본 그리는 코드를 함수로 감싼 것), 여기서는 재생기만 둔다.
// · 원본처럼 녹음(MP3)의 currentTime이 기준 시계다. 녹음은 원본 HTML 안의 data URI를 빌드 때
//   풀어 /media/small-hours.mp3로 서빙한다(scripts/prepare-media.mjs). 소리는 공통 출력단으로.
// · 원본 아래쪽 막대(구간·마디·시계·음소거·재생·탐색)는 데크·공연장이 맡고,
//   구간 이동은 리모컨의 '구간'으로, 구간과 마디는 상태 표시로 옮겼다.
import { createPoster } from './poster.js';
import type { Mount, WorkInstance } from '../../player/types';

const AUDIO_URL = '/media/small-hours.mp3';
const stamp = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  Object.assign(root.style, { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', background: '#202a29', overflow: 'hidden' });
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '빈티지 클럽 포스터. 왼쪽 피아노, 가운데 업라이트 베이스, 오른쪽 드럼이 프레이즈를 주고받는다.');
  canvas.style.display = 'block';
  root.append(canvas);
  host.append(root);

  const poster = createPoster(canvas, () => ctx.reducedMotion);
  const DUR = poster.duration;

  const audio = new Audio();
  audio.preload = 'auto';
  audio.src = AUDIO_URL;
  const source = ctx.audio.createMediaElementSource(audio);
  source.connect(ctx.output);

  // 녹음의 currentTime이 기준 시계. 갱신이 거친 브라우저를 위해 프레임 사이 최대 0.12초만 보간한다.
  let lastAT = -1,
    lastAW = 0,
    ended = false,
    disposed = false,
    raf = 0,
    lastDrawn = -1,
    needDraw = true,
    where = { label: 'Intro', bar: 1, ph: 0 };
  const now = () => performance.now() / 1000;
  const currentT = () => {
    const at = audio.currentTime;
    if (!audio.paused && at === lastAT) return Math.min(at + (now() - lastAW) * audio.playbackRate, at + 0.12);
    lastAT = at;
    lastAW = now();
    return at;
  };

  // 포스터는 1000:585. 화면 영역 안에 꼭 맞게, 실제 픽셀로(최대 2배)
  const resize = () => {
    const w = root.clientWidth,
      h = root.clientHeight;
    const cssW = Math.max(1, Math.min(w, h / 0.585));
    const px = Math.round(cssW * Math.min(devicePixelRatio || 1, 2));
    canvas.width = px;
    canvas.height = Math.round(px * 0.585);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssW * 0.585 + 'px';
    needDraw = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(root);
  resize();

  const onProgress = () => {
    if (audio.duration > 0 && audio.buffered.length) ctx.onProgress(Math.min(1, audio.buffered.end(audio.buffered.length - 1) / audio.duration));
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
    const t = Math.min(DUR, currentT());
    if (needDraw || Math.abs(t - lastDrawn) > 1e-4) {
      where = poster.show(t);
      lastDrawn = t;
      needDraw = false;
    }
  };
  raf = requestAnimationFrame(frame);

  let unlocked = false;
  const instance: WorkInstance = {
    duration: DUR,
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
      if (ended || audio.currentTime >= DUR - 0.05) {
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
      audio.currentTime = Math.max(0, Math.min(t, DUR - 0.05));
      lastAT = -1;
      needDraw = true;
    },
    time: () => Math.min(currentT(), DUR),
    isPlaying: () => !audio.paused && !audio.muted,
    isEnded: () => ended,
    status: () => `${where.label} · ${where.bar} / 208마디`,
    controls: [
      {
        kind: 'choice',
        id: 'section',
        label: '구간',
        options: poster.sections.map(([at, name]) => ({ value: String(at), label: `${stamp(at)} ${name}` })),
        // 그리기 루프가 고치는 where.ph는 탐색한 다음 프레임에야 바뀐다: 누른 그 순간에 맞도록 지금 시간에서 바로 구한다
        // (구간 시작으로 탐색한 시간이 아주 조금 모자라게 읽혀도 그 구간이 되도록 1/100초 여유)
        value: () => {
          const t = instance.time() + 0.01;
          return String(poster.sections.reduce((at, [s0]) => (t >= s0 ? s0 : at), poster.sections[0][0]));
        },
        set: (v) => instance.seek(Number(v)),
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
      root.remove();
    },
  };
  return instance;
};
