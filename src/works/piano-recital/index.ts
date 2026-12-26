// 피아노 독주회 · 창작곡들
// 원본: clairkeys.vercel.app 공개 악보(107~110)의 음표 데이터와 MusicXML 악보(landfill/ClairKeys @ 6acfe76의 서비스),
// 그리고 악보 파일(LilyPond·MIDI)로 받은 느린 오후의 왈츠(integration/sources/windowsill-afternoon/, 받을 때 제목은 '창가에 머문 오후').
// 기억의 거리(La rue des souvenirs, Surroundyou)도 악보 PDF·MIDI로 받았다(integration/sources/la-rue-des-souvenirs/, 페달은 MIDI 그대로).
// 비가 그친 복도(AI 창작곡 017)는 LilyPond 원본·MIDI로 받았다(integration/sources/after-the-rain-corridor/, 페달은 MIDI 그대로).
// 접어 둔 무도회(Valse en ré mineur, AI 창작곡)는 LilyPond 원본·MIDI·PDF로 받았다(integration/sources/valse-en-re-mineur/, 페달은 MIDI 그대로, #187).
// 원본에는 음악만 있다. 이 작품은 공연장에 맞게 피아니스트가 무대에서 연주하는 화면을 새로 지었다.
// · 같은 연주 엔진: 음표마다 건반이 눌리고, 정해 둔 손가락이 그 건반을 누르며, 손목·팔·몸통·고개가 따라가고, 오른발이 페달을 간다.
// · 모든 곡이 같은 로우폴리 공연장(각진 면, 검은 래커 그랜드 피아노, 나무 살 벽과 업라이트, 비치는 나무 마루, 스포트라이트).
//   곡마다 빛의 색과 연주자의 차림만 다르고, 카메라는 대부분 객석에서 본 넓은 장면에 머문다.
// · 따라 치기(카메라): 건반을 바로 위에서 보고, 내려오는 음표와 손가락 번호·손 색으로 물든 건반을 함께 그린다(follow.ts). 빠르기로 늦출 수 있다.
//   손(양손·왼손·오른손)을 고르면 그 손의 음만 소리 내고(어느 시점에서나), 따라 치기에서는 다른 손을 흐리게 그린다. 피아니스트는 그대로 양손으로 친다.
// · 소리는 Salamander 그랜드 피아노 표본으로 그 자리에서 연주한다(셈여림·페달·잔향). 녹음 파일은 없다.
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/gowun-batang/400.css';
import './style.css';
import * as THREE from 'three';
import type { Mount, WorkInstance } from '../../player/types';
import { disposeScene } from '../dispose';
import { Piano } from './audio';
import { pianoSound } from './sound-choice';
import { createComicUniforms, updateComicCellSize, type ComicStyleConfig } from './comic-shader';
import { concertCamera, memoryGlow, stageBeat, LEAD, TAIL } from './stage-score';
import { compileDirection, handCenterAt, legacyShotPose, restAt } from './direction';
import { autoKeyPressure, buildBench, buildPiano } from './piano';
import { FollowView } from './follow';
import { CanvasStage } from './canvas-stage';
import { Pianist } from './pianist';
import { dynName, HANDS_ONLY, keyPressure, visualPedalAt, readPiece, type Hands, type RawPiece } from './piece';
import { STAGING } from './pieces';
import { scoreBook } from './score-book';
import { buildProp } from './props';
import { buildHall, hallEnvironment } from './sets';
import { Materials, makePost } from './styles';

const DATA = import.meta.glob<RawPiece>('./data/*.json', { import: 'default' });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;
const PIANIST_AT = V(-0.03, 0, 0.44);

export function recital(slug: string): Mount {
  const S = STAGING[slug];
  return (host, ctx) => {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    const high = q === 'low' ? false : q === 'high' ? true : !matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency ?? 4) > 4;
    const comicParam = params.get('comic');
    // 비교 옵션(?comic=0/?comic=1)은 코믹 설정이 켜진 시범 곡에서만 적용해 다른 곡·다음 곡 전환에 번지지 않게 한다
    const comicConfig: ComicStyleConfig | undefined =
      S.comic?.enabled && comicParam !== '0' ? S.comic : undefined;
    const comicUniforms = comicConfig ? createComicUniforms(comicConfig, S.mood.rim) : undefined;
    const root = document.createElement('div');
    root.className = 'pr';
    root.dataset.quality = high ? 'high' : 'low';
    root.dataset.style = comicConfig ? 'comic' : 'default';
    root.innerHTML = `
      <canvas class="pr-canvas" aria-label="${S.title}: 무대 위 피아니스트의 연주 장면"></canvas>
      <div class="pr-title"><p class="ko">${S.title}</p><p class="en" lang="${S.lang ?? 'en'}">${S.en}</p><p class="by"></p></div>`;
    host.append(root);
    const canvas = root.querySelector<HTMLCanvasElement>('.pr-canvas')!;
    const titleEl = root.querySelector<HTMLElement>('.pr-title')!;
    titleEl.querySelector('.by')!.textContent = S.by;

    let disposed = false;
    let raf = 0;
    let dirty = true;
    let ended = false;
    let camMode = 'auto';
    /** 빠르기(따라 치기를 위해 느리게): 피아노가 준비되기 전에 고르면 여기 두었다가 건넨다 */
    let rate = 1;
    /** 소리 내고 또렷이 그릴 손: 빠르기처럼 준비 전에 고르면 두었다가 건넨다 */
    let hands: Hands = 'both';
    let piano: Piano | null = null;
    const practiceUnavailable = () => piano?.recordingOnly ? '연습용 피아노 소리를 불러오지 못했습니다' : undefined;
    let duration = LEAD + 60 + TAIL;
    let frameT = performance.now();
    /** 느린 기기: 그림이 늦으면 해상도를 낮춘다(0.4까지) */
    let scale = 1,
      slow = 0;

    // 오디오와 재생 시계는 두 화면이 공유한다. WebGL2가 없으면 이 캔버스에
    // 악보와 실제 타건을 바로 그려 샘플 피아노와 따라 치기를 그대로 쓸 수 있다.
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    const renderer = gl ? new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, powerPreference: 'high-performance' }) : null;
    if (renderer) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = S.exposure;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } else {
      root.dataset.style = 'score';
      canvas.setAttribute('aria-label', S.title + ' · 연주에 맞춰 내려오는 음표와 건반');
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 80);
    const envRT = renderer && hallEnvironment(renderer, S.mood);
    scene.environment = envRT?.texture ?? null;
    scene.environmentIntensity = 0.9;
    const mats = new Materials();
    const post = renderer && makePost(renderer, scene, camera, S.tint, S.direction?.atmosphere);

    const size = () => {
      const w = Math.max(2, root.clientWidth),
        h = Math.max(2, root.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, high ? 1.75 : 1) * scale;
      renderer?.setPixelRatio(dpr);
      renderer?.setSize(w, h, false);
      post?.setSize(w, h, dpr);
      world?.flat?.resize(w, h);
      if (comicUniforms) updateComicCellSize(comicUniforms, dpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      world?.follow.resize(w, h);
      dirty = true;
    };
    const ro = new ResizeObserver(size);
    ro.observe(root);

    // ── 장면 짓기(데이터를 받은 뒤) ──────────────────
    let world: ReturnType<typeof build> | null = null;
    function build(raw: RawPiece) {
      const P = readPiece(raw);
      duration = LEAD + P.length + TAIL;
      const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
      const follow = new FollowView(P, ctx.reducedMotion);
      follow.setHands(hands);
      root.insertBefore(follow.canvas, titleEl);
      if (!renderer) {
        const flat = new CanvasStage(canvas, slug, P, ctx.reducedMotion, () => { dirty = true; });
        return { flat, P, follow, lastNote };
      }
      const dir = compileDirection(P, S);
      const book = scoreBook(P, S.en, S.by, raw.meter);
      const pn = buildPiano(high, mats, S.mood, book);
      scene.add(pn.group);
      const bench = buildBench(mats);
      bench.position.set(PIANIST_AT.x, 0, PIANIST_AT.z + 0.04);
      scene.add(bench);
      // 인물 시안은 해당 곡 안에서만 비교한다. 다음 공연에도 쓰이는 STAGING은 변경하지 않는다.
      const look = { ...S.look };
      if (comicConfig && typeof look.portrait === 'string') {
        root.dataset.portrait = look.portrait;
      } else if (comicConfig && typeof look.portrait === 'number') {
        const choice = params.get('portrait');
        if (choice === 'b') look.portrait = 1;
        if (choice === 'c') look.portrait = 2;
        root.dataset.portrait = ['a', 'b', 'c'][look.portrait];
      }
      const man = new Pianist(
        look,
        mats,
        P,
        high,
        undefined,
        undefined,
        // 이전 손동작과 비교한다(#209). ?fingers=0: 쉬는 손가락과 셈여림 모두 끔, ?fingers=1: 셈여림만 끔
        params.get('fingers') === '0' ? { ...dir.expression, restingFingers: 0, touch: 0 }
          : params.get('fingers') === '1' ? { ...dir.expression, touch: 0 } : dir.expression,
        comicConfig && comicUniforms ? { config: comicConfig, uniforms: comicUniforms } : undefined,
      );
      man.root.position.copy(PIANIST_AT);
      scene.add(man.root);
      man.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !o.userData.noShadow) (o as THREE.Mesh).castShadow = true;
      });
      const set = buildHall(scene, mats, high, S.mood, renderer, dir.atmosphere);
      const prop = buildProp(scene, mats, S.prop, S.mood, high, P);
      const press = new Float32Array(88),
        glow = new Float32Array(88);
      return { flat: null, P, dir, pn, man, set, prop, press, glow, lastNote, follow, book };
    }

    // ── 한 장면 ──────────────────────────────────
    function renderAt(t: number, dt: number) {
      if (!world) return;
      const W = world;
      const m = t - LEAD; // 곡 시각
      if (W.flat) {
        const practice = camMode === 'follow';
        root.dataset.shot = camMode;
        titleEl.hidden = practice || camMode === 'hands';
        W.follow.show(practice);
        if (practice) W.follow.place(camera, m, dt);
        W.flat.draw(m, camMode, hands, practice ? camera : null);
        if (practice) W.follow.draw(m, camera, piano?.rate ?? rate);
        return;
      }
      if (!renderer || !post) return;
      // 건반·줄빛
      W.press.fill(0);
      W.glow.fill(0);
      for (const n of W.P.notes) {
        if (n.t > m + 0.05) break;
        const k = n.midi - 21;
        if (k < 0 || k > 87) continue;
        if (W.P.reviewed) W.press[k] = Math.max(W.press[k], keyPressure(n, m));
        else if (m >= n.t - 0.03 && m < n.up + 0.04) W.press[k] = Math.max(W.press[k], autoKeyPressure(n, m));
        if (m >= n.t && m < n.ring) W.glow[k] = Math.max(W.glow[k], n.v * Math.exp(-(m - n.t) / 0.6));
      }
      // 페달: 갈이 직후 잠깐 떼고, 떼어 두는 구간에서는 뗀 채 둔다
      const pedal = visualPedalAt(W.P, m, W.lastNote);
      // 손: 시작 전과 끝난 뒤에는 무릎으로
      const rest = restAt(m, W.lastNote, W.dir.expression);
      // 따라 치기: 누르는 건반을 손 색으로
      const follow = camMode === 'follow';
      if (comicUniforms) comicUniforms.uPlain.value = follow ? 1 : 0;
      const memoryEnding = S.prop === 'streetlamp' && camMode === 'auto' && !ctx.reducedMotion;
      const butterfly = S.prop === 'waltz' && camMode === 'auto' && !ctx.reducedMotion;
      W.man.update(m, dt, rest, pedal, {
        plain: follow, reducedMotion: ctx.reducedMotion, memoryEnding, butterfly, directed: camMode === 'auto',
        ceremony: !ctx.reducedMotion && (camMode === 'auto' || camMode === 'wide'),
      });
      W.pn.mark(follow ? W.follow.paint(m) : null);
      W.pn.update(W.press, W.glow, pedal);
      const beat = stageBeat(W.P, m, W.lastNote, !ctx.reducedMotion && !follow && camMode !== 'cover');
      if (memoryEnding) beat.memoryGlow = memoryGlow(m - W.lastNote);
      if (butterfly) beat.butterfly = true;
      W.book.show(beat.bar - 1);
      W.set.update(beat);
      W.prop.update(beat);
      // 카메라: 곡을 열 때 만들어 둔 큐 표를 현재 곡 시각으로 조회(추가 렌더 패스 없음, 탐색·순차 재생 동일)
      const hx = handCenterAt(W.P, m);
      let focus = 0;
      if (follow) {
        W.follow.place(camera, m, dt);
        root.dataset.shot = 'follow';
        delete root.dataset.cueRole;
        delete root.dataset.cueBar;
      } else {
        let c;
        if (camMode === 'cover') {
          // 표지 시점(scripts/piano-covers.mjs가 고른다. 시점 메뉴에는 없다)
          c = { p: V(...S.cover.p), t: V(...S.cover.t), fov: S.cover.fov };
          root.dataset.shot = 'cover';
          delete root.dataset.cueRole;
          delete root.dataset.cueBar;
        } else if (camMode === 'wide') {
          c = legacyShotPose('hero', 0.5, camera.aspect, hx, ctx.reducedMotion);
          root.dataset.shot = 'hero';
          delete root.dataset.cueRole;
          delete root.dataset.cueBar;
        } else if (camMode === 'hands') {
          c = legacyShotPose('hands', 0.5, camera.aspect, hx, ctx.reducedMotion);
          root.dataset.shot = 'hands';
          delete root.dataset.cueRole;
          delete root.dataset.cueBar;
        } else {
          const { pose, cue } = concertCamera(W.dir, S.prop, m, W.lastNote, camera.aspect, hx, ctx.reducedMotion);
          c = pose;
          root.dataset.shot = cue.shot;
          root.dataset.cueRole = cue.role;
          root.dataset.cueBar = String(cue.bar);
        }
        camera.up.set(0, 1, 0);
        focus = c.p.distanceTo(c.t);
        camera.position.copy(c.p);
        camera.lookAt(c.t);
        if (camera.fov !== c.fov) {
          camera.fov = c.fov;
          camera.updateProjectionMatrix();
        }
      }
      W.follow.show(follow);
      // 위에서 내려다본 흰 건반이 스포트라이트에 하얗게 뜨지 않게 조금 어둡게, 번짐 없이
      post.lens(follow, focus);
      renderer.toneMappingExposure = S.exposure * (follow ? 0.72 : 1);
      // 제목: 처음 몇 초, 끝에 다시
      // 손인사 때는 얼굴과 손이 가려지지 않게 곡명을 다시 띄우지 않는다.
      const closingTitle = W.dir.expression.seatedJazz ? 0 : ss(m - W.lastNote, memoryEnding ? 3.2 : 2.2, memoryEnding ? 4.4 : 3.4);
      const titleK = Math.max(ss(t, 0.3, 1.2) * (1 - ss(t, LEAD + 3.5, LEAD + 5)), closingTitle);
      titleEl.style.opacity = String(titleK);
      post.composer.render(dt);
      if (follow) W.follow.draw(m, camera, piano?.rate ?? rate);
    }

    const frame = () => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      const now = performance.now();
      const gap = (now - frameT) / 1000;
      const dt = Math.min(0.1, gap);
      frameT = now;
      // 재생 중 한 장이 50ms를 넘는 일이 이어지면 해상도를 한 단계 낮춘다
      if (renderer && piano?.playing && gap < 1) {
        slow = gap > 0.05 ? slow + 1 : Math.max(0, slow - 1);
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
      piano = new Piano(ctx.audio, ctx.output, world.P, LEAD, (p) => ctx.onProgress(0.3 + p * 0.7), pianoSound(slug, params), S.recording);
      piano.setRate(rate);
      piano.setHands(hands);
      size();
      renderer?.compile(scene, camera);
      await piano.ready;
      if (disposed) return;
      if (piano.recordingOnly) {
        // 준비 도중 고른 연습 설정도 실제로 들리는 녹음과 일치시킨다.
        rate = 1;
        hands = 'both';
        world.follow.setHands(hands, true);
      }
      root.dataset.piano = piano.upright ? 'upright' : 'grand';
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
        if (piano.recordingOnly) return '원본 재생 중 · 한 손과 느린 재생을 사용할 수 없습니다';
        const only = HANDS_ONLY[hands];
        return `${world.P.barAt(m) + 1}마디 · ${dynName(world.P.level(m))}${only ? ' · ' + only : ''}`;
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
            // 건반을 바로 위에서 내려다보며 손가락 번호가 적힌 음표를 따라 친다
            { value: 'follow', label: '따라 치기' },
          ],
          value: () => camMode,
          set(v) {
            camMode = v;
            dirty = true;
          },
        },
        {
          kind: 'choice',
          id: 'speed',
          label: '빠르기',
          options: [
            { value: '1', label: '100%' },
            { value: '0.75', label: '75%' },
            { value: '0.5', label: '50%' },
          ],
          value: () => String(rate),
          disabledReason: v => v === '1' ? undefined : practiceUnavailable(),
          set(v) {
            if (piano?.recordingOnly) return;
            rate = Number(v) || 1;
            piano?.setRate(rate);
            frameT = performance.now();
            dirty = true;
          },
        },
        {
          kind: 'choice',
          id: 'hand',
          label: '손',
          options: [
            { value: 'both', label: '양손' },
            { value: 'left', label: '왼손' },
            { value: 'right', label: '오른손' },
          ],
          value: () => hands,
          disabledReason: v => v === 'both' ? undefined : practiceUnavailable(),
          set(v) {
            if (piano?.recordingOnly) return;
            hands = v === 'right' || v === 'left' ? v : 'both';
            piano?.setHands(hands);
            // 멈춘 동안은 그림을 한 장만 다시 그리므로 카메라를 새 구도로 바로 옮긴다
            world?.follow.setHands(hands, !piano?.playing);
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
        if (world?.flat) world.flat.dispose();
        else if (world) {
          world.set.dispose();
          world.prop.dispose();
          world.pn.dispose();
          world.man.dispose();
        }
        world?.follow.dispose();
        disposeScene(scene);
        mats.dispose();
        post?.dispose();
        envRT?.dispose();
        renderer?.dispose();
        renderer?.forceContextLoss();
        root.remove();
      },
    };
    return instance;
  };
}
