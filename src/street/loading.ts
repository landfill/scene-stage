// 거리에 들어올 때의 막: 밤의 아트스트리트 실루엣(88번가 피아노홀·톱니 지붕 재즈바와 굴뚝·24번가 극장·1번가 갤러리·52번가 카드룸)에
// 불이 하나씩 켜진다. 가로등 사이 줄전구가 왼쪽부터 켜지며 진행을 보이고, 창과 가로등이 그 물결을 따라 켜진다.
// 마지막에 간판(88번가 피아노홀·극장 차양·카페 네온)과 굴뚝 글자에 불이 들어오면 거리가 열린다.
// 큰 번들(three.js와 거리)을 받기 전에 뜨는 작은 모듈이다(entry.ts). three.js를 쓰지 않고 SVG와 CSS로만 그린다.
import { localTime } from './local-time';
import { refreshFailedPreloads } from '../player/preload-retry';
import { perf } from './perf';
import { program } from './program';

export interface Loading {
  /** 거리 짓기의 진행(0..1) */
  set(p: number): void;
  /** 다 지었다: 남은 불을 다 켜고 막을 걷는다(now: 기다리지 않고 바로 걷는다, 기준 화면용) */
  done(now?: boolean): Promise<void>;
  offerStill(): void;
  fail(text: string): void;
}

/** 큰 번들을 받는 동안 다가가는 진행(받은 양은 알 수 없어 천천히) */
const FETCH = 0.16;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function mount(): Loading {
  perf.start('mask-mount');
  const el = document.getElementById('loading')!;
  const time = localTime();
  el.dataset.period = time.label;
  const lights = [...el.querySelectorAll<SVGGElement>('.ld-lt')].map((g) => ({ g, at: Number(g.dataset.at) })).sort((a, b) => a.at - b.at);
  const glow = el.querySelector<HTMLElement>('.ld-glow')!;
  const copy = el.querySelector<HTMLElement>('.ld-copy')!;
  const text = el.querySelector<HTMLElement>('.ld-text')!;
  text.textContent = `88번가의 ${time.label} · ${time.label === '밤' ? '거리에 불을 켜는 중' : '거리를 여는 중'}`;
  const actions = document.createElement('div');
  actions.className = 'ld-actions';
  actions.addEventListener('click', refreshFailedPreloads, true);
  const offer = () => {
    if (actions.isConnected) return;
    el.classList.add('has-actions');
    copy.append(actions);
  };
  let slow = 0;
  const t0 = performance.now();
  const intro = program.opening && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 느린 연결에서는 HTML의 마을이 이미 보였다. 그 시간도 첫 연출에 포함하되
  // 가장 늦게 시작하더라도 불이 번져 가는 모습은 볼 수 있게 한다.
  const painted = performance.getEntriesByName('first-contentful-paint', 'paint')[0]?.startTime ?? t0;
  const lightUp = clamp(1050 - (t0 - painted), 650, 1050), fade = 450;
  // 거리가 바로 준비되어도 불은 차례로 켠다. 화면이나 키를 누르면 남은 연출만 건너뛴다.
  const input = new AbortController();
  if (intro) {
    const skip = () => input.abort();
    window.addEventListener('click', skip, { capture: true, signal: input.signal });
    window.addEventListener('keydown', skip, { signal: input.signal });
  }
  const pause = (ms: number) => new Promise<void>(resolve => {
    if (ms <= 0 || input.signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    input.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  let target = 0,
    shown = 0,
    next = 0,
    building = false,
    last = t0,
    raf = 0;
  let progress = '';
  const show = (p: number) => {
    while (next < lights.length && lights[next].at <= p) lights[next++].g.classList.add('on');
    const value = p.toFixed(3);
    if (value === progress) return;
    progress = value;
    // 마을 SVG의 모든 창과 전구에 매 프레임 진행률을 상속시키지 않는다.
    copy.style.setProperty('--p', value);
    glow.style.setProperty('--p', value);
  };
  // 진행이 한꺼번에 뛰어도(거리를 짓는 동안은 프레임이 드문드문 온다) 불은 차례로 켜진다
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const goal = building ? target : FETCH * (1 - Math.exp(-(now - t0) / 2600));
    if (goal > shown) shown = Math.min(goal, shown + Math.max((goal - shown) * dt * 4, dt * 0.1));
    show(intro ? clamp((now - t0) / lightUp, 0, shown) : shown);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  perf.end('mask-mount');
  return {
    offerStill() {
      // 3D 초기화가 길어져도 같은 주소와 장면 시각을 유지하며 사진 거리로 건너갈 수 있다.
      const link = document.createElement('a');
      program.offerPhoto(link);
      link.textContent = '사진 거리로 열기';
      actions.append(link);
      slow = window.setTimeout(offer, 8000);
    },
    set(p) {
      building = true;
      target = Math.max(target, shown, FETCH + (1 - FETCH) * clamp(p, 0, 1));
    },
    async done(now) {
      clearTimeout(slow);
      perf.start('loading-done');
      const animate = !now && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (animate && intro) {
        building = true;
        target = 1;
        await pause(lightUp - (performance.now() - t0));
      }
      cancelAnimationFrame(raf);
      if (animate) {
        show(1);
        el.style.transitionDuration = fade + 'ms';
        el.classList.add('done');
        await pause(fade);
      }
      input.abort();
      el.remove();
      perf.end('loading-done');
    },
    fail(t) {
      clearTimeout(slow);
      input.abort();
      cancelAnimationFrame(raf);
      el.classList.remove('done');
      el.classList.add('fail');
      program.fail();
      text.textContent = t;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '다시 시도';
      retry.onclick = program.retry;
      const shop = document.createElement('a');
      shop.href = '/video';
      shop.textContent = '비디오 가게';
      actions.prepend(retry);
      actions.append(shop);
      offer();
    },
  };
}

export const loading = mount();
