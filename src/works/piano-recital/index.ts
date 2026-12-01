// 피아노 독주회 · Clairkeys 창작곡 네 곡
// 원본: clairkeys.vercel.app 공개 악보(107~110)의 음표 데이터와 MusicXML 악보(landfill/ClairKeys @ 6acfe76의 서비스).
// 원본에는 음악만 있다(건반 따라 치기 화면). 이 작품은 공연장에 맞게 피아니스트가 무대에서 연주하는 화면을 새로 지었다.
// · 같은 연주 엔진: 음표마다 건반이 눌리고, 정해 둔 손가락이 그 건반을 누르며, 손목·팔·몸통·고개가 따라가고, 오른발이 페달을 간다.
// · 곡마다 화풍이 다르다: 인상파(창가에 접어 둔 햇살), 르네상스(볕이 접힌 편지), 클레이 애니메이션(창가의 등불), 16비트 아케이드(저녁 종소리).
// · 소리는 Salamander 그랜드 피아노 표본으로 그 자리에서 연주한다(셈여림·페달·잔향). 녹음 파일은 없다.
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-dodum/400.css';
import '@fontsource/vt323/400.css';
import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Mount, WorkInstance } from '../../player/types';
import { disposeScene } from '../dispose';
import { Piano } from './audio';
import { buildBench, buildPiano, keyX } from './piano';
import { Pianist } from './pianist';
import { dynName, readPiece, type RawPiece } from './piece';
import { STAGING, type ShotId } from './pieces';
import { buildSet } from './sets';
import { Materials, makePost } from './styles';

const DATA = import.meta.glob<RawPiece>('./data/*.json', { import: 'default' });
/** 첫 음 앞(불이 켜지고 손이 건반으로 가는 시간), 마지막 음 뒤(울림과 손을 거두는 시간) */
const LEAD = 3.2,
  TAIL = 5.5;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;
const PIANIST_AT = V(-0.03, 0, 0.58);

export function recital(slug: string): Mount {
  const S = STAGING[slug];
  return (host, ctx) => {
    const high = !matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency ?? 4) > 4;
    const root = document.createElement('div');
    root.className = `pr pr-${S.style}`;
    root.innerHTML = `
      <canvas class="pr-canvas" aria-label="${S.title}: 무대 위 피아니스트의 연주 장면"></canvas>
      <div class="pr-title" style="font-family:${S.font}"><p class="ko">${S.title}</p><p class="en" lang="${slug === 'la-lampe' ? 'fr' : 'en'}">${S.en}</p><p class="by">Codex &amp; ByoungKwangKim</p></div>
      <div class="pr-hud" aria-hidden="true"></div>`;
    host.append(root);
    const canvas = root.querySelector<HTMLCanvasElement>('.pr-canvas')!;
    const titleEl = root.querySelector<HTMLElement>('.pr-title')!;
    const hud = root.querySelector<HTMLElement>('.pr-hud')!;

    let disposed = false;
    let raf = 0;
    let dirty = true;
    let ended = false;
    let camMode = 'auto';
    let piano: Piano | null = null;
    let duration = LEAD + 60 + TAIL;
    let frameT = performance.now();
    /** 느린 기기: 그림이 늦으면 해상도를 낮춘다(0.4까지) */
    let scale = 1,
      slow = 0;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: S.style !== 'arcade', powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = S.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 80);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = S.env;
    const mats = new Materials(S.style);
    const post = makePost(S.style, renderer, scene, camera, high, S.palette);

    const size = () => {
      const w = Math.max(2, root.clientWidth),
        h = Math.max(2, root.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, high ? 1.75 : 1) * scale;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      post.setSize(w, h, dpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      dirty = true;
    };
    const ro = new ResizeObserver(size);
    ro.observe(root);

    // ── 장면 짓기(데이터를 받은 뒤) ──────────────────
    let world: ReturnType<typeof build> | null = null;
    function build(raw: RawPiece) {
      const P = readPiece(raw);
      duration = LEAD + P.length + TAIL;
      const pn = buildPiano(high, mats, S.finish);
      scene.add(pn.group);
      const bench = buildBench(mats, S.finish);
      bench.position.set(PIANIST_AT.x, 0, PIANIST_AT.z + 0.02);
      scene.add(bench);
      const man = new Pianist(S.look, mats, P, high);
      man.root.position.copy(PIANIST_AT);
      scene.add(man.root);
      man.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
      });
      const set = buildSet(S.set, scene, mats, high, V(0, 0.91, -0.29));
      const press = new Float32Array(88),
        glow = new Float32Array(88);
      const total = P.notes.length;
      const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
      return { P, pn, man, set, press, glow, total, lastNote, hit: 0, prevM: -1, handX: 0 };
    }

    // ── 카메라 ───────────────────────────────────
    const shotAt = (id: ShotId, u: number, hx: number) => {
      const drift = ctx.reducedMotion ? 0.5 : u;
      switch (id) {
        case 'set':
          return { p: V(4.4 - drift * 0.5, 2.1, 3.6 - drift * 0.4), t: V(-2.0, 1.3, -0.9), fov: 46 };
        case 'wide':
          return { p: V(3.5 - drift * 0.35, 1.55, 1.9 + drift * 0.25), t: V(-0.3, 0.95, -0.5), fov: 40 };
        case 'profile':
          return { p: V(1.45, 1.12, 0.62 - drift * 0.18), t: V(0.0, 0.98, 0.35), fov: 34 };
        case 'hands':
          return { p: V(hx + 0.62 + drift * 0.08, 1.24, 0.34), t: V(hx - 0.02, 0.76, -0.05), fov: 34 };
        case 'lid':
          return { p: V(0.5, 1.62, -2.0 + drift * 0.2), t: V(-0.05, 1.08, 0.4), fov: 36 };
        case 'face':
          return { p: V(0.6, 1.24, -0.2 + drift * 0.05), t: V(-0.03, 1.13, 0.46), fov: 27 };
        case 'over':
          return { p: V(-0.78, 1.52, 1.28 - drift * 0.1), t: V(0.15, 0.78, -0.25), fov: 40 };
        case 'side':
          return { p: V(10.5, 2.0, 0.1), t: V(0, 1.55, -0.2), fov: 18 };
      }
    };
    function shotFor(m: number, P: { bars: number[]; barAt(t: number): number; length: number }): { id: ShotId; u: number } {
      if (camMode === 'wide') return { id: S.style === 'arcade' ? 'side' : 'wide', u: 0.5 };
      if (camMode === 'hands') return { id: 'hands', u: 0.5 };
      if (m < 0) return { id: S.shots[0], u: 0 };
      if (m > P.length - 2) return { id: S.style === 'arcade' ? 'side' : 'wide', u: ss(m, P.length - 2, P.length + TAIL) };
      const bar = P.barAt(m);
      const k = Math.floor(bar / S.cutBars);
      const a = P.bars[k * S.cutBars] ?? 0,
        b = P.bars[(k + 1) * S.cutBars] ?? P.length;
      return { id: S.shots[k % S.shots.length], u: (m - a) / Math.max(0.5, b - a) };
    }

    // ── 한 장면 ──────────────────────────────────
    function renderAt(t: number, dt: number) {
      if (!world) return;
      const W = world;
      const m = t - LEAD; // 곡 시각
      // 건반·줄빛
      W.press.fill(0);
      W.glow.fill(0);
      let hit = 0,
        bass = 0;
      let played = 0;
      for (const n of W.P.notes) {
        if (n.t > m + 0.05) break;
        played++;
        const k = n.midi - 21;
        if (k < 0 || k > 87) continue;
        if (m >= n.t - 0.03 && m < n.t + n.d + 0.04) W.press[k] = Math.max(W.press[k], ss(m, n.t - 0.03, n.t + 0.004) * (1 - ss(m, n.t + n.d - 0.01, n.t + n.d + 0.04)));
        if (m >= n.t && m < n.ring) W.glow[k] = Math.max(W.glow[k], n.v * Math.exp(-(m - n.t) / 0.6));
        if (n.t > W.prevM && n.t <= m) {
          hit += n.v;
          if (n.hand === 0 && !W.P.notes.some((o) => o.hand === 0 && Math.abs(o.t - n.t) < 0.03 && o.midi < n.midi)) bass = Math.max(bass, n.v);
        }
      }
      if (m < W.prevM || m - W.prevM > 1) (hit = 0), (bass = 0); // 탐색
      W.prevM = m;
      W.hit = Math.max(hit * 0.35, W.hit * Math.exp(-dt * 4));
      // 페달: 갈이 직후 잠깐 뗀다
      let pedal = m > 0 && m < W.lastNote + 1.5 ? 1 : 0;
      for (const l of W.P.lifts)
        if (m > l - 0.06 && m < l + 0.09) {
          pedal = 0;
          break;
        }
      // 손: 시작 전과 끝난 뒤에는 무릎으로
      const rest = Math.max(1 - ss(m, -1.6, -0.25), ss(m, W.lastNote + 1.0, W.lastNote + 2.8));
      W.man.update(m, dt, rest, pedal);
      W.pn.update(W.press, W.glow, pedal);
      const stage = ss(t, 0.2, LEAD - 0.6) * (1 - 0.4 * ss(m, W.lastNote + 1.5, W.P.length + TAIL));
      W.set.update({ t: m, dt, level: W.P.level(Math.max(0, m)), hit: W.hit, bass, stage });
      // 카메라: 손 가운데를 부드럽게 따라간다
      const hx = (keyX(lowHandMidi(W.P, m, 0)) + keyX(lowHandMidi(W.P, m, 1))) / 2;
      W.handX += (hx - W.handX) * Math.min(1, dt * 2);
      const sh = shotFor(m, W.P);
      const c = shotAt(sh.id, Math.min(1, Math.max(0, sh.u)), W.handX);
      camera.position.copy(c.p);
      camera.lookAt(c.t);
      if (camera.fov !== c.fov) {
        camera.fov = c.fov;
        camera.updateProjectionMatrix();
      }
      mats.boil(Math.floor(t * 6));
      post.update(t, 0.5);
      // 제목: 처음 몇 초, 끝에 다시
      const titleK = Math.max(ss(t, 0.3, 1.2) * (1 - ss(t, LEAD + 3.5, LEAD + 5)), ss(m, W.lastNote + 2.2, W.lastNote + 3.4));
      titleEl.style.opacity = String(titleK);
      if (S.style === 'arcade') {
        const bar = W.P.barAt(Math.max(0, m)) + 1;
        const pad = (x: number, n: number) => String(x).padStart(n, '0');
        const clear = m > W.lastNote + 1.6;
        hud.innerHTML = `<span>1P ♪${pad(Math.min(played, W.total), 4)}/${pad(W.total, 4)}</span><span>BAR ${pad(Math.min(bar, W.P.bars.length), 2)}/${pad(W.P.bars.length, 2)}</span><span>${dynName(W.P.level(Math.max(0, m))).toUpperCase()}</span>${clear ? '<b>STAGE CLEAR</b>' : t < LEAD ? '<b>READY</b>' : ''}`;
      }
      post.composer.render(dt);
    }

    const frame = () => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      const now = performance.now();
      const gap = (now - frameT) / 1000;
      const dt = Math.min(0.1, gap);
      frameT = now;
      // 재생 중 한 장이 50ms를 넘는 일이 이어지면 해상도를 한 단계 낮춘다
      if (piano?.playing && gap < 1) {
        slow = gap > (S.style === 'clay' ? 0.1 : 0.05) ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 20 && scale > 0.4) {
          scale = Math.max(0.4, scale * 0.8);
          slow = 0;
          size();
        }
      }
      if (!world || !piano) return;
      const playing = piano.playing;
      if (playing) {
        piano.pump();
        if (piano.now() >= duration) {
          piano.pause();
          ended = true;
          dirty = true;
        }
      }
      if (!playing && !dirty) return;
      if (playing && !post.shouldRender(now / 1000)) return;
      renderAt(Math.min(duration, piano.now()), playing ? dt : 1 / 60);
      dirty = false;
    };

    // ── 준비 ─────────────────────────────────────
    ctx.onProgress(0.05);
    const load = DATA[`./data/${slug}.json`];
    const ready = (async () => {
      const raw = await load();
      if (disposed) return;
      // 무대 짓기는 데크가 불러오는 화면을 먼저 그리게 한 박자 뒤에
      await new Promise((r) => setTimeout(r, 16));
      if (disposed) return;
      world = build(raw);
      ctx.onProgress(0.3);
      piano = new Piano(ctx.audio, ctx.output, world.P, LEAD, (p) => ctx.onProgress(0.3 + p * 0.7));
      size();
      renderer.compile(scene, camera);
      await piano.ready;
      if (disposed) return;
      ctx.onProgress(1);
      dirty = true;
      raf = requestAnimationFrame(frame);
    })();
    ready.catch(() => {});

    const instance: WorkInstance = {
      get duration() {
        return duration;
      },
      ready,
      async play() {
        await ready;
        if (disposed || !piano || piano.playing) return;
        const t = ended || piano.now() >= duration - 0.05 ? 0 : piano.now();
        ended = false;
        piano.start(t);
        frameT = performance.now();
        dirty = true;
      },
      pause() {
        piano?.pause();
        dirty = true;
      },
      seek(t: number) {
        if (!piano) return;
        const x = Math.max(0, Math.min(duration, t));
        ended = false;
        piano.park(x);
        if (world) world.prevM = x - LEAD;
        dirty = true;
      },
      time: () => (piano ? Math.min(duration, piano.now()) : 0),
      isPlaying: () => !!piano?.playing,
      isEnded: () => ended,
      status() {
        if (!world || !piano) return '';
        const m = piano.now() - LEAD;
        if (m < 0) return '연주 전';
        if (m > world.lastNote + 0.5) return '마지막 울림';
        return `${world.P.barAt(m) + 1}마디 · ${dynName(world.P.level(m))}`;
      },
      controls: [
        {
          kind: 'choice',
          id: 'camera',
          label: '시점',
          options: [
            { value: 'auto', label: '연출' },
            { value: 'wide', label: '객석' },
            { value: 'hands', label: '건반' },
          ],
          value: () => camMode,
          set(v) {
            camMode = v;
            dirty = true;
          },
        },
      ],
      dispose() {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(raf);
        ro.disconnect();
        piano?.dispose();
        world?.set.dispose();
        world?.pn.dispose();
        disposeScene(scene);
        mats.dispose();
        post.dispose();
        envRT.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        root.remove();
      },
    };
    return instance;
  };
}

/** 손이 지금(또는 곧) 치는 음: 카메라가 따라갈 건반 */
function lowHandMidi(P: { notes: { t: number; d: number; midi: number; hand: number }[] }, m: number, hand: number) {
  let best = hand ? 67 : 50;
  for (const n of P.notes) {
    if (n.t > m + 0.5) break;
    if (n.hand === hand && n.t <= m + 0.5) best = n.midi;
  }
  return best;
}
