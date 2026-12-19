// Love Affair — A Voxel Tribute
// 원본: landfill/LoveAffair @ 3a380a1 의 src/main.ts.
// 아카이브 이식: 전역 DOM·창 크기·키 입력과 시작 화면을 걷어내고, 주어진 화면(host) 하나에 장면을 올린다.
// 장면 구성, 인물 동작, 카메라 샷과 자막은 원본 그대로다.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import midiData from './assets/loveaffair.mid?inline';
import { loadMidi, type Song } from './midi';
import { Player } from './audio';
import { VS } from './voxel';
import { buildWorld, setKeyLook, SUN_DIR } from './world';
import { KEYTOP } from './piano';
import { Human } from './human';
import { sunShafts, dust, noteEmitter } from './fx';
import type { Mount, WorkInstance } from '../../player/types';
import { disposeScene } from '../dispose';
import { stageFrames } from '../../player/stage-frames';
import './style.css';
import { VoxelCanvas } from './canvas';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-k));

const CAPTIONS: [number, string][] = [
  [0.0, '햇살이 스며드는 오후의 방. 지니가 낡은 피아노 앞에 앉는다.'],
  [0.14, '건반 위로 오래된 멜로디가 조용히 번져간다.'],
  [0.405, '피아노 곁에 기대어, 테리가 부드럽게 허밍을 시작한다.'],
  [0.62, '마이크는 아무 말 없이, 두 사람을 바라본다.'],
  [0.76, '말하지 않아도 전해지는 마음이 있다.'],
  [0.92, '음악이 잦아들고, 빛만이 방 안에 남는다.'],
];
const SHOT_NAMES: Record<string, string> = {
  wide: '전경',
  ginny: '지니',
  terry: '테리',
  mike: '마이크',
  keys: '건반',
};
const TAIL = 2.5; // 마지막 음 뒤 잔향

export const mount: Mount = (host, ctx) => {
  host.classList.add('la-host');
  const canvas = document.createElement('canvas');
  canvas.className = 'la-gl';
  canvas.setAttribute('aria-hidden', 'true');
  const vignette = document.createElement('div');
  vignette.className = 'la-vignette';
  const caption = document.createElement('p');
  caption.className = 'la-caption';
  caption.setAttribute('aria-live', 'polite');
  host.append(canvas, vignette, caption);

  // ───────── 렌더러 / 씬
  const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120a07);
  const renderer = context ? new THREE.WebGLRenderer({ canvas, context, antialias: true, powerPreference: 'high-performance' }) : new VoxelCanvas(canvas);
  let envRT: THREE.WebGLRenderTarget | undefined;
  if (renderer instanceof THREE.WebGLRenderer) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const pm = new THREE.PMREMGenerator(renderer);
    envRT = pm.fromScene(new RoomEnvironment(), 0.04);
    pm.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.28;
  }
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60);

  let pixelScale = 1;
  function resize() {
    const w = Math.max(2, host.clientWidth),
      h = Math.max(2, host.clientHeight);
    const ps = pixelScale > 1 ? Math.max(1.5, pixelScale * (h < 500 ? 0.6 : 1)) : 1;
    renderer.setPixelRatio(pixelScale > 1 ? 1 : Math.min(devicePixelRatio, 2));
    renderer.setSize(Math.ceil(w / ps), Math.ceil(h / ps), false);
    canvas.style.imageRendering = pixelScale > 1 ? 'pixelated' : 'auto';
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 46 : 32;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // 조명: 창으로 스며드는 오후 햇살
  scene.add(new THREE.HemisphereLight(0xffe9c8, 0x8a5e40, 0.95));
  const sun = new THREE.DirectionalLight(0xffd79a, 3.4);
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0.4, 0.8, -0.6);
  scene.add(sunTarget);
  sun.target = sunTarget;
  sun.position.copy(sunTarget.position).addScaledVector(SUN_DIR, -12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xb9c8ff, 0.25);
  fill.position.set(-3, 4, 6);
  scene.add(fill);

  // ───────── 카메라 샷 (원본과 같은 다섯 시점)
  const SHOTS: Record<string, { p: THREE.Vector3; t: THREE.Vector3 }> = {
    wide: { p: V(-4.2, 5.4, 9.4), t: V(0.9, 2.7, -0.6) },
    ginny: { p: V(-1.6, 3.6, 2.5), t: V(1.05, 2.85, 0.0) },
    terry: { p: V(0.2, 4.3, 1.4), t: V(-1.6, 3.5, -1.9) },
    mike: { p: V(1.4, 4.5, 3.4), t: V(3.6, 3.9, 0.3) },
    keys: { p: V(-1.6, 4.3, 2.1), t: V(0.2, 2.3, 0.0) },
  };
  let shot = 'wide';
  const camPos = SHOTS.wide.p.clone(),
    camTgt = SHOTS.wide.t.clone();
  let uYaw = 0,
    uPitch = 0,
    uZoom = 1,
    lastDrag = -99;
  const setShot = (s: string) => {
    shot = s;
    uYaw = uPitch = 0;
    uZoom = 1;
    lastDrag = -99;
  };
  // 화면 안에서 끌어 돌리기·휠 확대 (원본 조작)
  let drag = false,
    lx = 0,
    ly = 0;
  canvas.addEventListener('pointerdown', (e) => {
    drag = true;
    lx = e.clientX;
    ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', () => (drag = false));
  canvas.addEventListener('pointercancel', () => (drag = false));
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    uYaw -= (e.clientX - lx) * 0.005;
    uPitch = Math.max(-0.5, Math.min(0.6, uPitch + (e.clientY - ly) * 0.004));
    lx = e.clientX;
    ly = e.clientY;
    lastDrag = performance.now() / 1000;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      uZoom = Math.max(0.45, Math.min(1.5, uZoom * (1 + e.deltaY * 0.001)));
      lastDrag = performance.now() / 1000;
    },
    { passive: false },
  );

  // ───────── 상태
  let song: Song | undefined, player: Player | undefined;
  let world!: ReturnType<typeof buildWorld>;
  let ginny!: Human, terry!: Human, mike!: Human;
  const shafts = sunShafts(scene),
    motes = dust(scene),
    notes = noteEmitter(scene);
  const handFocus = { R: 0, L: 0 },
    handPress = { R: 0, L: 0 };
  let lastT = 0,
    hummingAmt = 0,
    ended = false,
    disposed = false,
    capIdx = -1,
    capTimer = 0;

  function build(s: Song) {
    world = buildWorld(scene, s.lo, s.hi);
    const p = world.piano;
    ginny = new Human({ scale: 0.9, female: true, old: true, skin: 0xf1d3b8, hair: 0xeeeae4, hairStyle: 'bun', eye: 0x5f8a8a, lips: 0xc27a76, outfit: 'cardigan', top: 0x9db8ae, under: 0xf6f0e4, bottom: 0x6d6a78, shoe: 0x3a2a24, seated: true, smile: 0.7, pearls: true }, scene);
    ginny.root.position.set(11 * VS, 0, 0);
    ginny.root.rotation.y = -Math.PI / 2;
    terry = new Human({ scale: 0.9, female: true, skin: 0xf6d9c2, hair: 0xd8a860, hairStyle: 'long', eye: 0x5a86a0, lips: 0xc8556a, outfit: 'blouse', top: 0xf3e8d2, under: 0xf3e8d2, bottom: 0x8b6a4a, shoe: 0x4a3226, smile: 0.5 }, scene);
    const tx = -17,
      tz = p.edgeZ(tx) - 9;
    terry.root.position.set(tx * VS, 0, tz * VS);
    terry.root.rotation.y = 0.5;
    mike = new Human({ scale: 0.98, female: false, skin: 0xe6b992, hair: 0x4a3222, hairStyle: 'swept', eye: 0x5a3a24, lips: 0xb0655a, outfit: 'suit', top: 0x2b3a5c, under: 0xf6f3ec, bottom: 0x2b3a5c, shoe: 0x1e1a1a, smile: 0.5 }, scene);
    mike.root.position.set(36 * VS, 0, 3 * VS);
    mike.root.rotation.y = -1.75;
    mike.root.traverse((o) => {
      (o as THREE.Mesh).castShadow = true;
    });
  }

  const keyTarget = new Map<number, number>();
  function animate(t: number, dt: number) {
    if (!song || !player) return;
    const p = world.piano;
    const T = player.time();
    // 활성 노트 → 건반/손
    keyTarget.clear();
    const hz = { R: [] as number[], L: [] as number[] };
    let velR = 0,
      velL = 0;
    for (const n of song.notes) {
      if (n.time > T + 0.05) break;
      if (T <= n.time + n.dur + 0.04 && player.playing) {
        const vv = 0.6 + (0.4 * n.vel) / 127;
        keyTarget.set(n.midi, Math.max(keyTarget.get(n.midi) ?? 0, vv));
        const k = p.keys.get(n.midi)!;
        hz[n.hand].push(k.z);
        if (n.hand === 'R') velR = Math.max(velR, vv);
        else velL = Math.max(velL, vv);
      }
    }
    for (const [m, k] of p.keys) {
      const tg = keyTarget.get(m) ?? 0;
      setKeyLook(k, ease(k.press, tg, tg > k.press ? dt * 40 : dt * 14));
    }

    // 지니: 연주
    const g = ginny;
    const avg = (a: number[], d: number) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : d);
    const fr = avg(hz.R, handFocus.R),
      fl = avg(hz.L, handFocus.L);
    handFocus.R = ease(handFocus.R, fr, dt * 9);
    handFocus.L = ease(handFocus.L, fl, dt * 9);
    handPress.R = ease(handPress.R, velR, dt * 22);
    handPress.L = ease(handPress.L, velL, dt * 22);
    const sway = Math.sin(t * 0.9) * 0.04,
      beat = Math.sin(t * 2.6) * 0.01;
    g.hip.rotation.x = 0.1 + sway * 0.6 + (player.playing ? beat : 0);
    g.hip.rotation.z = Math.sin(t * 0.6) * 0.03;
    g.head.rotation.x = 0.12 + Math.sin(t * 1.1 + 1) * 0.04;
    g.head.rotation.y = 0.18 + Math.sin(t * 0.45) * 0.1;
    g.head.rotation.z = Math.sin(t * 0.7) * 0.04;
    g.root.updateMatrixWorld(true);
    const hand = (z: number, press: number) => V(-2.2 * VS, (KEYTOP + 0.5 - press * 0.7) * VS, z * VS);
    g.reach(g.arms[0], hand(handFocus.R, handPress.R), V(0.4, -0.7, -1));
    g.reach(g.arms[1], hand(handFocus.L, handPress.L), V(0.4, -0.7, 1));
    g.blink(dt);

    // 테리: 기대어 허밍
    const r = terry;
    const humming = player.playing && player.humOn && player.hum.some((h) => T >= h.time && T < h.time + h.dur);
    hummingAmt = ease(hummingAmt, humming ? 1 : 0, dt * 10);
    r.hip.rotation.x = 0.34 + Math.sin(t * 0.8) * 0.02;
    r.hip.rotation.y = -0.25;
    r.head.rotation.x = -0.16 + hummingAmt * Math.sin(t * 5) * 0.015;
    r.head.rotation.y = 0.42 + Math.sin(t * 0.5) * 0.06;
    r.head.rotation.z = -0.1 + Math.sin(t * 1.15) * 0.07 * (0.4 + hummingAmt);
    r.mouth.visible = hummingAmt > 0.25;
    r.mouth.scale.set(0.75, 1 + 0.5 * Math.sin(t * 6), 1);
    r.root.updateMatrixWorld(true);
    const chin = r.headWorld(-2.7, 1.2, 3.1);
    r.reach(r.arms[0], chin, V(-0.6, -1, -0.2));
    const elbow = r.arms[0].fore.position.clone();
    r.reach(r.arms[1], elbow.add(V(0.02, 0.02, 0.03)), V(0.6, -1, 0));
    r.blink(dt);

    // 마이크: 조용히 바라봄
    const m = mike;
    m.hip.rotation.z = Math.sin(t * 0.7) * 0.015;
    m.hip.position.y = (m.hipY + Math.sin(t * 1.4) * 0.12) * VS;
    m.head.rotation.y = Math.sin(t * 0.25) * 0.32;
    m.head.rotation.x = 0.04;
    m.head.rotation.z = Math.sin(t * 0.4) * 0.04;
    m.root.updateMatrixWorld(true);
    m.reach(m.arms[0], m.hipLocal(-5.6, 0.5, 2.0), V(-1, -0.3, -0.5));
    m.reach(m.arms[1], m.hipLocal(5.6, 0.5, 2.0), V(1, -0.3, -0.5));
    m.blink(dt);

    // 허밍 → 음표 스프라이트, 피아노 멜로디 반짝임
    if (player.playing) {
      for (const h of player.hum)
        if (h.time > lastT && h.time <= T && player.humOn) notes.emit(r.headWorld(3.2, 2.2, 2.2), h.midi % 4);
      for (const n of song.notes)
        if (n.hand === 'R' && n.time > lastT && n.time <= T && n.vel > 90 && Math.random() < 0.35)
          notes.emit(V(-0.2, 2.5, p.keyZ(n.midi) * VS), 1);
    }
    lastT = T;
    notes.update(dt);
    shafts.update(t);
    motes.update(t);
    (world.lampLight as THREE.PointLight).intensity = 0.9 + Math.sin(t * 3.1) * 0.03;
  }

  function captions() {
    if (!song || !player) return;
    const f = player.time() / song.duration;
    let ci = 0;
    CAPTIONS.forEach(([s], i) => {
      if (f >= s) ci = i;
    });
    if (ci === capIdx || !player.playing) return;
    capIdx = ci;
    caption.classList.remove('show');
    clearTimeout(capTimer);
    capTimer = window.setTimeout(() => {
      caption.textContent = CAPTIONS[ci][1];
      caption.classList.add('show');
    }, 500);
  }

  const ready = loadMidi(midiData).then((s) => {
    if (disposed) return;
    song = s;
    build(s);
    resize();
    player = new Player(s, ctx.audio, ctx.output);
    player.onEnd = () => {
      ended = true;
    };
    ctx.onProgress(1);
  });

  // ───────── 루프: 샷 보간 + 은은한 드리프트 + 사용자 회전
  const clock = new THREE.Clock();
  let acc = 0;
  const spherical = new THREE.Spherical(),
    off = new THREE.Vector3(),
    want = new THREE.Vector3();
  const loop = () => {
    if (disposed) return;
    if (renderer instanceof VoxelCanvas && !renderer.due()) return;
    const dt = Math.min(renderer instanceof VoxelCanvas ? 0.15 : 0.05, clock.getDelta());
    acc += dt;
    if (!song) return;
    animate(acc, dt);
    captions();
    const S = SHOTS[shot];
    const drifting = performance.now() / 1000 - lastDrag > 4 && !ctx.reducedMotion;
    spherical.setFromVector3(off.copy(S.p).sub(S.t));
    spherical.theta += uYaw + (drifting ? Math.sin(acc * 0.11) * 0.09 : 0);
    spherical.phi = Math.max(0.3, Math.min(1.6, spherical.phi + uPitch + (drifting ? Math.sin(acc * 0.083) * 0.02 : 0)));
    spherical.radius *= uZoom;
    want.copy(S.t).add(off.setFromSpherical(spherical));
    camPos.lerp(want, 1 - Math.exp(-dt * 2.2));
    camTgt.lerp(S.t, 1 - Math.exp(-dt * 2.2));
    camera.position.copy(camPos);
    camera.lookAt(camTgt);
    renderer.render(scene, camera);
  };
  const stopFrames = stageFrames(ctx.screenReady, context, loop);

  const duration = () => (song ? song.duration + TAIL : 0);
  const instance: WorkInstance = {
    get duration() {
      return duration();
    },
    ready,
    async play() {
      await ready;
      if (!player || disposed) return;
      if (ended) {
        ended = false;
        capIdx = -1;
        player.seek(0);
      }
      await player.play();
    },
    pause() {
      player?.pause();
    },
    seek(t: number) {
      if (!player) return;
      ended = false;
      capIdx = -1;
      player.seek(Math.max(0, Math.min(t, duration() - 0.5)));
    },
    time: () => (player ? Math.min(player.time(), duration()) : 0),
    isPlaying: () => !!player?.playing,
    isEnded: () => ended,
    status: () => `시점 · ${SHOT_NAMES[shot]}${player && !player.humOn ? ' · 허밍 끔' : ''}`,
    controls: [
      {
        kind: 'choice',
        id: 'shot',
        label: '시점',
        options: Object.entries(SHOT_NAMES).map(([value, label]) => ({ value, label })),
        value: () => shot,
        set: setShot,
      },
      {
        kind: 'toggle',
        id: 'hum',
        label: '테리 허밍',
        value: () => player?.humOn ?? true,
        set: (on) => player?.setHum(on),
      },
      {
        kind: 'toggle',
        id: 'pixel',
        label: '픽셀 필터',
        value: () => pixelScale > 1,
        set: (on) => {
          pixelScale = on ? 2 : 1;
          resize();
        },
      },
    ],
    dispose() {
      if (disposed) return;
      disposed = true;
      stopFrames();
      clearTimeout(capTimer);
      ro.disconnect();
      player?.dispose();
      disposeScene(scene);
      envRT?.dispose();
      if (renderer instanceof THREE.WebGLRenderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      host.replaceChildren();
      host.classList.remove('la-host');
    },
  };
  return instance;
};
