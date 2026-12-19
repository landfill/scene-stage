// Kenny G — Dying Young · 오늘의 무대
// 원본: landfill/kennyG @ 7c94701 의 src/main.js.
// 아카이브 이식: 시작·엔딩 화면, 재생 막대, 전역 키 입력, 개발용 패널을 걷어내고
// 주어진 화면(host) 하나에 공연을 올린다. 샷 연출, 룩, 자막은 원본 그대로다.
import * as THREE from 'three';
import { paperStage } from './gfx/paper-stage.js';
import { Pipeline, makeEnv, FX_LAYER } from './gfx/pipeline.js';
import { END, renderSong, Player } from './audio.js';
import { SHOTS, shotIndexAt, nextStage, occurrence, applyShot, setFov, IDLE_CAM } from './director.js';
import { createHall } from './scenes/hall.js';
import { createDrive } from './scenes/drive.js';
import { createHouse } from './scenes/house.js';
import { createDance } from './scenes/dance.js';
import { createBeach } from './scenes/beach.js';
import { createNight } from './scenes/night.js';
import { createPixel } from './scenes/pixel.js';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/inter/latin-600-italic.css';
import { createCaptions } from './captions.js';
import { disposeScene } from '../dispose';
import { stageFrames } from '../../player/stage-frames';
import './style.css';

/** @type {import('../../player/types').Mount} */
export const mount = (host, ctx) => {
  host.classList.add('kg-host');
  const canvas = document.createElement('canvas');
  canvas.className = 'kg-stage';
  canvas.setAttribute('aria-hidden', 'true');
  const caps = document.createElement('div');
  caps.className = 'kg-caps';
  caps.setAttribute('aria-live', 'polite');
  host.append(canvas, caps);

  const captions = createCaptions(caps);
  // 거리와 공연을 모두 CPU로 그리면 홀을 준비하는 동안 조작도 멈춘다.
  const gl = ctx.preferCanvas2D ? null : canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
  const paper = gl ? null : paperStage(canvas, host, ctx.reducedMotion);
  const pipe = gl ? new Pipeline(canvas, () => ({ w: host.clientWidth, h: host.clientHeight })) : null;
  const env = pipe && makeEnv(pipe.renderer);
  const player = new Player(ctx.audio, ctx.output);
  const ro = new ResizeObserver(() => (pipe || paper).resize());
  ro.observe(host);

  let disposed = false;
  const later = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── 준비(오디오 선렌더 + 장면 빌드): 홀과 앞머리 오디오가 되면 재생할 수 있다 ──
  const stages = {};
  const build = {
    hall: createHall, drive: createDrive, house: createHouse, beach: createBeach, dance: createDance,
    pixelSunset: () => createPixel('sunset'), night: createNight, pixelDusk: () => createPixel('dusk'),
  };
  const rt = pipe && new THREE.WebGLRenderTarget(64, 36, { type: THREE.HalfFloatType });
  const warm = (st) => {
    const r = pipe.renderer;
    const previous = r.getRenderTarget();
    try { r.setRenderTarget(rt); r.render(st.scene, st.camera); }
    finally { r.setRenderTarget(previous); }
  };
  const progress = () => ctx.onProgress((audioOK ? 0.5 : 0) + (paper || stages.hall ? 0.5 : 0));
  function ensureStage(name) {
    if (stages[name]) return stages[name];
    const st = build[name](env);
    st.name = name;
    // 반투명 효과는 FX 레이어로: 화면에는 그대로 보이고 심도 렌더에서만 빠진다
    st.scene.traverse((o) => { const m = o.material; if (o.isPoints || o.isSprite || (m && !Array.isArray(m) && (m.transparent || m.depthWrite === false))) o.layers.set(FX_LAYER); });
    st.camera.layers.enable(FX_LAYER);
    st.setAspect(pipe.aspect);
    stages[name] = st;
    if (name === 'hall') st.update({ t: 0, dt: 0.016, playing: false });
    warm(st);
    return st;
  }

  let audioOK = false;
  const rendering = renderSong({ rate: 32000 });
  const audioReady = rendering.head.then((b) => { if (!disposed) { player.setBuffer(b); audioOK = true; progress(); } });
  const audioFull = rendering.full.then((r) => { if (!disposed) player.upgrade(r.buffer); });
  audioFull.catch(() => {});

  const ready = (async () => {
    await later(16);
    if (disposed) return;
    if (pipe) {
      ensureStage('hall');
      progress();
    }
    await audioReady;
  })();
  // 첫 30초는 홀만 쓴다. 다음 장면은 등장 15초 전부터 한 번에 하나씩
  // 준비한다. 탐색으로 건너뛰면 현재 컷과 겹쳐 보이는 직전 컷부터 바로 만든다.
  let cancelWarmup = null;
  function prepareNext(idx, t) {
    if (cancelWarmup || paused) return;
    const name = nextStage(idx, t, stages);
    if (!name) return;
    const prepare = () => {
      cancelWarmup = null;
      if (!disposed && !paused && mode === 'play') ensureStage(name);
    };
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(prepare, { timeout: 1500 });
      cancelWarmup = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(prepare, 60);
      cancelWarmup = () => clearTimeout(id);
    }
  }
  if (pipe) pipe.onResize = (a) => { for (const k in stages) stages[k].setAspect(a); };

  // ── 상태: cover(홀이 천천히 돈다) → play → ended ──
  let mode = 'cover', paused = false, ended = false;
  let idleT = 0, fadeEnd = 0, lastTs = performance.now();

  async function startPlay(from = 0) {
    await ready;
    if (disposed) return;
    if (from > 0 && !player.full) await audioFull; // 앞머리만 있을 때는 처음부터만 틀 수 있다
    if (disposed) return;
    await player.play(from);
    mode = 'play'; paused = false; ended = false;
  }

  // ── 렌더 루프 (원본 frame) ──
  let slow = 0, quality = 2;
  const LOOK = { mem: 0, bloom: 0.62, dof: { scene: null, camera: null, focus: 3, amount: 0 } };
  const DEF_LOOK = { mem: 0, bloom: 0.62 };
  const _f = new THREE.Vector3(), _d = new THREE.Vector3();
  function adapt(dt) {
    if (mode !== 'play' || paused) { slow = 0; return; }
    slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt * 2);
    if (slow > 2.5 && quality > 0) {
      quality--; slow = 0;
      const pr = quality === 1 ? 1.0 : 0.75;
      pipe.renderer.setPixelRatio(pr); pipe.composer.setPixelRatio(pr); pipe.resize();
      pipe.dofOK = false;
      if (quality === 0) pipe.bloom.enabled = false;
    }
  }
  function frame(ts) {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000)); lastTs = ts;
    const hall = stages.hall;
    if (!hall && !paper) return;
    if (pipe) adapt(dt);
    let T = 0;
    if (mode === 'play') {
      T = player.time();
      if (!paused && (T >= END - 0.03 || (!player.playing && T > 5))) {
        mode = 'ended'; ended = true; fadeEnd = 0;
      }
    } else idleT += ctx.reducedMotion ? 0 : dt;
    captions(mode === 'play' ? T : -1);
    const level = paused ? 0 : player.level();
    if (paper) {
      paper.draw(mode === 'play' ? T : 0, level, mode === 'play');
      return;
    }

    if (mode === 'play') {
      const idx = shotIndexAt(T);
      const sh = SHOTS[idx];
      const st = ensureStage(sh.stage);
      prepareNext(idx, T);
      const fadeIn = Math.min(1, T / 2.6);
      const fadeOut = T > END - 3.4 ? Math.min(1, (T - (END - 3.4)) / 3.0) : 0;
      const into = T - sh.t0;
      let prevSt = null, prevSh = null, mix = 0;
      if (idx > 0 && sh.fade > 0 && into < sh.fade) { prevSh = SHOTS[idx - 1]; prevSt = ensureStage(prevSh.stage); mix = into / sh.fade; mix = mix * mix * (3 - 2 * mix); }
      const sdt = paused ? 0 : dt;
      const upd = (stg, shot, i) => stg.update({ t: T, dt: sdt, playing: !paused, level, shot: { local: T - shot.t0, k: occurrence(i), alone: shot.alone } });
      upd(st, sh, idx);
      if (prevSt && prevSt !== st) upd(prevSt, prevSh, idx - 1);
      const isPix = (s) => s.stage.startsWith('pixel');
      const camB = st.camera;
      if (!isPix(sh)) applyShot(sh, T, st, camB, pipe.aspect, idx);
      let A = null;
      if (prevSt) {
        let camA = prevSt.camera;
        if (prevSt === st) camA = st.camera2 || (st.camera2 = st.camera.clone());
        if (!isPix(prevSh)) applyShot(prevSh, T, prevSt, camA, pipe.aspect, idx - 1);
        A = { scene: prevSt.scene, camera: camA };
      }
      const cur = { scene: st.scene, camera: camB };
      const fade = Math.max(1 - fadeIn, fadeOut);
      const lb = st.look || DEF_LOOK, la = prevSt ? (prevSt.look || DEF_LOOK) : lb, w = prevSt ? mix : 1;
      LOOK.mem = la.mem + (lb.mem - la.mem) * w; LOOK.bloom = la.bloom + (lb.bloom - la.bloom) * w;
      const D = LOOK.dof; D.amount = 0;
      if (sh.dof > 0 && !isPix(sh)) {
        const fp = sh.focus || st.focus || st.anchor;
        if (fp) { camB.getWorldDirection(_d); D.scene = st.scene; D.camera = camB; D.focus = Math.max(0.3, _f.copy(fp).sub(camB.position).dot(_d)); D.amount = sh.dof * w * w; }
      }
      if (A && sh.dip) {
        const m = into / sh.fade, first = m < 0.5, lk = first ? la : lb, d = first ? m * 2 : 2 - m * 2;
        LOOK.mem = lk.mem; LOOK.bloom = lk.bloom; D.amount = 0;
        pipe.render(first ? A : cur, null, 0, T, Math.max(fade, d * d * (3 - 2 * d)), 0, LOOK);
      } else if (A) pipe.render(A, cur, mix, T, fade, 0, LOOK);
      else pipe.render(cur, null, 0, T, fade, 0, LOOK);
    } else {
      // 준비 중·엔딩: 오프닝 홀이 천천히 돈다
      const t = idleT % 40;
      hall.update({ t: idleT % 12, dt, playing: false, level: 0, shot: { local: t, k: 0 } });
      setFov(hall.camera, IDLE_CAM(0, idleT, hall, hall.camera), pipe.aspect);
      let fade = 0;
      if (mode === 'ended') { fadeEnd = Math.min(1, fadeEnd + dt / 2.5); fade = 0.35 + 0.45 * fadeEnd; }
      pipe.render({ scene: hall.scene, camera: hall.camera }, null, 0, idleT, fade, 0);
    }
  }
  const stopFrames = stageFrames(ctx.screenReady, gl, frame);

  return {
    duration: END,
    ready,
    unlock() { player.unlock(); },
    async play() {
      player.unlock();
      if (mode === 'play' && paused) await startPlay(player.time());
      else if (mode !== 'play') await startPlay(0);
    },
    pause() {
      if (mode !== 'play' || paused) return;
      player.stop();
      paused = true;
    },
    async seek(t) {
      cancelWarmup?.(); cancelWarmup = null;
      const to = Math.max(0, Math.min(END - 1, t));
      if (mode === 'play' && !paused) await startPlay(to);
      else { mode = 'play'; paused = true; ended = false; player.offset = to; }
    },
    time: () => (mode === 'cover' ? 0 : Math.min(player.time(), END)),
    isPlaying: () => mode === 'play' && !paused && player.playing,
    isEnded: () => ended,
    dispose() {
      if (disposed) return;
      disposed = true;
      stopFrames();
      cancelWarmup?.();
      ro.disconnect();
      rendering.cancel();
      player.dispose();
      for (const k in stages) disposeScene(stages[k].scene);
      env?.dispose();
      rt?.dispose();
      pipe?.dispose();
      paper?.dispose();
      host.replaceChildren();
      host.classList.remove('kg-host');
    },
  };
};
