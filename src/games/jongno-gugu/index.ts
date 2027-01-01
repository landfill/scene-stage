// 종로 구구주의보(landfill/jongno-gugu 5de1021): 거리 오락기에서 하는 만화풍 3D 골목 게임.
// 게임(game.ts)과 렌더러(gfx.ts)·HUD(hud.ts)·소리(audio.ts)는 원본 그대로이고, 원본의 index.html과 boot()만 여기서 새로 짓는다.
// id와 짧은 클래스 이름이 많아 섀도 루트에 담는다. 거리의 스타일과 서로 섞이지 않는다.
import './fonts.css';
import css from './style.css?inline';
import { Game } from './game';
import { load } from './gfx';
import { steadyText } from './hud';
import type { Env } from './env';

export function mountJongnoGugu(host: HTMLElement, options: { audio: AudioContext; output: AudioNode; high: boolean; link: string }) {
  const element = document.createElement('div');
  element.className = 'jongno-gugu';
  element.tabIndex = -1;
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', '종로 구구주의보 게임 화면');
  const root = element.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${css}</style>
<div class="gugu" data-m="title">
  <canvas id="c" aria-label="종로 골목 3D 게임 화면"></canvas>
  <div id="hud"></div>
  <div id="load" role="status"><p>골목에 비둘기<br>푸는 중</p><div class="m"><i id="bar"></i></div><div id="msg"></div></div>
</div>`;
  host.append(element);

  const body = root.querySelector<HTMLElement>('.gugu')!;
  const canvas = root.querySelector('canvas')!;
  const loading = root.querySelector<HTMLElement>('#load')!;
  const events = new AbortController();
  const { signal } = events;
  let game: Game | undefined;
  let raf = 0;
  const env: Env = {
    ...options, host: element, root, body, signal,
    base: '/jongno-gugu/',
    // 처음 켤 때는 이미 옮겨 둔 초점을 빼앗지 않는다
    focus: () => { if (raf) element.focus({ preventScroll: true }); },
  };

  const observer = new ResizeObserver(() => {
    if (!game) return;
    game.resize();
    game.skipF = 4;
  });
  const dispose = () => {
    events.abort();
    observer.disconnect();
    cancelAnimationFrame(raf);
    raf = 0;
    game?.snd.dispose();
    game?.g.dispose();
    game = undefined;
    element.remove();
  };

  async function boot() {
    // 14MB를 받기 전에, 게임이 쓸 캔버스로 확인한다(three.js도 이 컨텍스트를 그대로 쓴다)
    if (!canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })) throw new Error('webgl2');
    const bar = root.querySelector<HTMLElement>('#bar')!;
    const [assets] = await Promise.all([
      load(env.base, (part) => { bar.style.width = part * 100 + '%'; }, signal),
      Promise.all(['Black Han Sans', 'Do Hyeon'].map((name) => document.fonts.load(`40px "${name}"`, '구주의보0'))).catch(() => {}),
    ]);
    if (signal.aborted) return;
    steadyText(root, body);
    const g = (game = new Game(canvas, assets, env));
    g.resize();
    observer.observe(body);
    document.addEventListener('visibilitychange', () => { g.skipF = 6; }, { signal });
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const ms = now - last;
      last = now;
      if (document.hidden) return;
      g.perf(ms);
      let dt = Math.min(0.05, ms / 1000);
      while (dt > 0) {
        g.step(Math.min(dt, 0.0251));
        dt -= 0.0251;
      }
      g.draw();
    };
    g.g.warm(g.cam);
    g.step(0.016);
    g.draw();
    loading.classList.add('off');
    body.classList.add('ready');
    raf = requestAnimationFrame(loop);
  }
  boot().catch((error) => {
    if (signal.aborted) return;
    console.error(error);
    root.querySelector('#msg')!.textContent = /webgl2|context/i.test(String(error?.message))
      ? '이 브라우저에서는 3D 화면(WebGL2)을 열 수 없습니다. 최신 크롬, 엣지, 사파리에서 열어 주세요.'
      : '게임 파일을 불러오지 못했습니다. 거리로 나갔다가 다시 켜 주세요.';
  });
  return { dispose };
}
