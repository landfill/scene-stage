// Dying Young · 오늘의 무대 — 소개 모션
// 원본: Claude Artifact QRGxJgzwZGjiUTJtToZzPm. 20초짜리 캔버스 모션이고 소리는 없다.
// 아카이브 이식
// · 그리기는 motion.js(원본 스크립트를 함수로 감싼 것)가 맡고, 여기서는 재생기만 둔다.
//   render(t)가 시각만으로 한 장면을 그리므로 재생·정지·탐색이 그대로 된다.
// · 글꼴(Cormorant Garamond, Noto Sans KR, Noto Serif KR)은 구글 글꼴 대신 아카이브에 함께 담았다.
// · 캔버스 배율은 기기 배율이 아니라 화면 영역(TV, 공연장 무대) 크기에 맞춘다(1920×1080 기준).
// · 엔드 카드의 '공연 입장 →'은 외부 서비스 대신 이 아카이브의 Kenny G로 간다(거리에서는 공연장 앞으로).
// · '다시 보기' 버튼은 데크·공연장의 다시 보기가 맡는다.
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/noto-sans-kr/300.css';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/500.css';
import '@fontsource/noto-serif-kr/400.css';
import '@fontsource/noto-serif-kr/500.css';
import '@fontsource/noto-serif-kr/600.css';
import './style.css';
import { createMotion } from './motion.js';
import type { Mount, WorkInstance } from '../../player/types';

/** 장면 이름(상태 표시) */
const PARTS: [number, string][] = [
  [0, '오프닝 · 작은 공연장'],
  [3.9, '공연 입장'],
  [9.2, '멈추고, 원하는 순간으로'],
  [15.1, '엔드 카드'],
];

export const mount: Mount = (host, ctx) => {
  const root = document.createElement('div');
  root.className = 'wdy';
  root.innerHTML = `<canvas class="wdy-c" aria-label="Dying Young 소개 모션"></canvas><a class="wdy-cta" aria-label="공연 입장 — 오늘의 무대 Kenny G"></a>`;
  host.append(root);
  const canvas = root.querySelector<HTMLCanvasElement>('.wdy-c')!;
  const cta = root.querySelector<HTMLAnchorElement>('.wdy-cta')!;
  cta.href = location.pathname.startsWith('/street') ? '/street?at=hall&work=kenny-g' : '/works/kenny-g';
  const motion = createMotion(canvas);
  const DUR = motion.duration;

  let t = 0;
  let playing = false;
  let ended = false;
  let disposed = false;
  let raf = 0;
  let last = 0;

  // 화면 영역에 맞춘 배율: 1920×1080을 실제 픽셀 크기로(최대 2배)
  const fit = () => {
    const w = Math.max(160, root.clientWidth) * Math.min(2, devicePixelRatio || 1);
    motion.setScale(Math.min(2, Math.max(0.25, w / 1920)));
    draw();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(root);

  function placeCTA() {
    const r = motion.cta();
    if (!r) {
      cta.classList.remove('on');
      return;
    }
    cta.style.left = (r.x / 1920) * 100 + '%';
    cta.style.top = (r.y / 1080) * 100 + '%';
    cta.style.width = (r.w / 1920) * 100 + '%';
    cta.style.height = (r.h / 1080) * 100 + '%';
    cta.classList.add('on');
  }
  function draw() {
    motion.render(t);
    placeCTA();
  }
  cta.addEventListener('mouseenter', () => {
    motion.setHover(true);
    if (!playing) draw();
  });
  cta.addEventListener('mouseleave', () => {
    motion.setHover(false);
    if (!playing) draw();
  });

  const loop = (now: number) => {
    if (disposed || !playing) return;
    raf = requestAnimationFrame(loop);
    t = Math.min(DUR, t + Math.min(0.1, (now - last) / 1000));
    last = now;
    if (t >= DUR) {
      playing = false;
      ended = true;
    }
    draw();
  };

  // 글꼴이 늦으면 3.5초까지만 기다린다(원본과 같은 기준)
  const fonts = Promise.race([
    Promise.all([
      document.fonts.load('italic 500 100px "Cormorant Garamond"'),
      document.fonts.load('500 40px "Noto Serif KR"', '오늘의 무대'),
      document.fonts.load('300 40px "Noto Sans KR"', '브라우저에서 만나는 작은 공연장 헤드폰'),
      document.fonts.load('400 40px "Noto Sans KR"', '클릭 한 번으로 잠시 멈추고 전체 공연'),
      document.fonts.load('500 40px "Noto Sans KR"', '공연 입장 속으로 원하는 순간으로'),
    ]).then(() => undefined),
    new Promise<void>((r) => setTimeout(r, 3500)),
  ]).then(() => {
    if (!disposed) draw();
  });
  ctx.onProgress(0.5);
  fit();

  const inst: WorkInstance = {
    duration: DUR,
    ready: fonts.then(() => ctx.onProgress(1)),
    async play() {
      if (ended || t >= DUR) {
        t = 0;
        ended = false;
      }
      if (playing) return;
      playing = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
    },
    seek(s) {
      t = Math.max(0, Math.min(DUR, s));
      ended = t >= DUR;
      draw();
    },
    time: () => t,
    isPlaying: () => playing,
    isEnded: () => ended,
    status() {
      let name = PARTS[0][1];
      for (const [at, n] of PARTS) if (t >= at) name = n;
      return name;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      playing = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      root.remove();
    },
  };
  return inst;
};
