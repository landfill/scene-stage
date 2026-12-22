// 건물 안(감상실)을 거리와 같은 렌더러·재질·조명으로 짓는다.
// · 88번가 피아노홀: 강판 프로시니엄과 붉은 벨벳 막, 비탈진 객석, 무대 조명(공기 속 빛줄기), 나무 살 벽, 비상구 표시등
// · 24번가 극장: 가파른 계단식 객석, 검은 마스킹의 큰 스크린, 영사실 창에서 뻗는 빛줄기, 통로 계단 등
//   영사실(booth.ts): 상영관 뒤에서 올라가, 관람 창 너머로 같은 객석과 스크린을 내려다본다. 방을 옮겨도 작품은 이어서 돈다(#46)
// · 12번가 재즈바: 벽돌 벽과 톱니 지붕 트러스, 낮은 무대(그랜드 피아노·콘트라베이스·드럼), 촛불 켠 작은 테이블들, 옆벽 바
// · 1번가 갤러리: 흰 전시실, 눈높이의 액자(매트·명판)와 트랙 조명, 옆벽에 같은 전시의 다른 작품, 벤치
// 작품은 손대지 않는다. 방의 스크린(screen) 자리에 작품 화면(DOM)을 정확히 겹쳐 둔다.
// 그래서 재생 중에는 카메라가 스크린을 정면으로(기울이지 않고) 바라보며 멈춰 있고, 스크린은 화면에서 반듯한 직사각형이다.
// 스크린 빛: 작품 화면의 평균색과 소리 크기를 받아 스크린 크기의 면광원(RectAreaLight)으로 객석에 번지게 한다.
import * as THREE from 'three';
import type { StreetTime } from './local-time';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { BOOTH, boothMats, fitBooth } from './booth';
import { Batch, additive, box, glowQuad, panel } from './kit';
import { yawToward, type SpotId, type VenueId } from './layout';
import type { Quad } from './district';

export interface RoomCtx {
  mats: Record<string, THREE.Material>;
  env: THREE.Texture | null;
  exit: THREE.Texture;
  /** 갤러리: 본 작품 명판과 옆벽에 걸 같은 전시의 다른 작품 */
  label?: THREE.Texture | null;
  prints?: THREE.Texture[];
  /** 12번가 재즈바: 무대 뒤 벽돌에 단 네온(거리 간판과 같은 그림) */
  neon?: THREE.Texture | null;
  /** 24번가 극장 영사실: 벽에 단 PROJECTION 표지와 오늘의 상영표 */
  sign?: THREE.Texture | null;
  sheet?: THREE.Texture | null;
}
interface Dimmer {
  set(k: number): void;
}
interface Spec {
  scene: THREE.Scene;
  S: { w: number; h: number; cx: number; cy: number; z: number };
  eyeAt(z: number): number;
  /** 좌석 줄(카메라는 줄에 앉는다) */
  rows?: number[];
  zMax: number;
  /** 스크린이 화면 너비에서 차지할 몫: [가로 화면, 세로 화면] */
  fill: [number, number];
  entry: { pos: THREE.Vector3; yaw: number };
  /** 앉을 자리를 스스로 정하는 방(영사실): 화면 비율마다 선 자리·화각과, 스크린을 놓을 화면 자리(-1..1, 렌즈 시프트) */
  seatFor?(aspect: number): { pos: THREE.Vector3; fov: number; at: { x: number; y: number } };
  /** 상영하는 동안 도는 것(영사기 릴): 상영한 몫과 돌릴 시간(초). 돌리지 않고 자리만 맞출 때는 dt 0 */
  reels?(progress: number, dt: number): void;
  house: Dimmer[];
  stage: Dimmer[];
  curtains?: (open: number) => void;
  screenMat: THREE.MeshBasicMaterial;
  /** 스크린이 방에 던지는 빛: 객석은 스크린 크기의 면광원, 멀리서 내려다보는 영사실은 점광원 */
  screenLight: THREE.RectAreaLight | THREE.PointLight;
  screenK: number;
  beams: THREE.MeshBasicMaterial[];
  /** 작품 색을 읽지 못하거나 화면이 아주 어두워도 빛줄기가 남을 밝기(0..1). 영사기 곁에서는 등이 켜져 있으면 빛이 보인다 */
  beamMin?: number;
  levels: { staged: number; playing: number; paused: number };
}
interface Tween {
  key?: string;
  t: number;
  dur: number;
  fn: (k: number) => void;
  done?: () => void;
}

const WARM = new THREE.Color('#ffc890');
const BEAM = new THREE.Color('#dfe6ff');
/** 한 걸음(m) */
export const STRIDE = 0.78;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const at = (x: number, y: number, z: number, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
const dimLight = (l: THREE.Light, base: number): Dimmer => ({ set: (k) => (l.intensity = base * k) });
const dimMat = (m: THREE.MeshBasicMaterial, base: THREE.Color): Dimmer => ({ set: (k) => m.color.copy(base).multiplyScalar(k) });

let uniformsReady = false;

export class Room {
  readonly scene: THREE.Scene;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  readonly screen: Quad;
  private seat = new THREE.Vector3();
  private tweens: Tween[] = [];
  private moving = false;
  private arrived = false;
  private col = new THREE.Color(0.02, 0.02, 0.025);
  private colWant = new THREE.Color(0.02, 0.02, 0.025);
  private level = 0;
  private levelWant = 0;
  private houseK = 1;
  private entrance = new THREE.PointLight(0xffffff, 0, 7);
  private outside = new THREE.Color();
  private spill = 0;
  private windowPane?: THREE.MeshBasicMaterial;
  // GPU 대기로 그리기가 밀려도 실제로 그린 뒤에만 이 표시를 지운다.
  needsRender = true;
  private daylight = -1;
  private warmth = -1;

  setDaylight({ day, dawn, dusk }: StreetTime) {
    if (day === this.daylight && dawn + dusk === this.warmth) return;
    this.daylight = day;
    this.warmth = dawn + dusk;
    this.needsRender = true;
    this.outside.set('#0d1834').lerp(new THREE.Color('#9dd5ff'), day).lerp(new THREE.Color('#ff9960'), dawn + dusk);
    this.entrance.color.copy(this.outside);
    this.spill = day * 14;
    this.setStage(this.stageK);
  }
  private stageK = 0;
  private curtainK = 0;
  /** 영사기 릴: 상영한 몫, 돌아야 하는가, 지금 빠르기(0..1). 움직임을 줄이면 감긴 양만 바뀌고 돌지 않는다 */
  private progress = 0;
  private running = false;
  private reelK = 0;
  private calm = false;

  constructor(
    readonly id: VenueId,
    private s: Spec,
    readonly spot: SpotId = 'seat',
  ) {
    this.scene = s.scene;
    this.entrance.position.copy(s.entry.pos).y += 1.1;
    this.scene.add(this.entrance);
    const window = this.scene.getObjectByName('night');
    if (window instanceof THREE.Mesh) this.windowPane = window.material;
    const { w, h, cx, cy, z } = s.S;
    this.screen = [new THREE.Vector3(cx - w / 2, cy - h / 2, z), new THREE.Vector3(cx + w / 2, cy - h / 2, z), new THREE.Vector3(cx + w / 2, cy + h / 2, z), new THREE.Vector3(cx - w / 2, cy + h / 2, z)];
    this.setHouse(1);
    this.setStage(0);
    this.setCurtains(0);
    this.camera.position.copy(s.entry.pos);
    this.camera.rotation.set(0, s.entry.yaw, 0, 'YXZ');
  }

  /** 화면 비율에 맞춰 앉을 자리를 정한다: 스크린이 화면 너비의 일정 몫을 차지하고, 위아래가 화면 안에 들어오게 */
  resize(aspect: number) {
    this.needsRender = true;
    const cam = this.camera;
    cam.aspect = aspect;
    if (this.s.seatFor) {
      const { pos, fov, at: put } = this.s.seatFor(aspect);
      cam.fov = fov;
      // 렌즈 시프트: 카메라는 수평으로 정면을 본 채(스크린이 반듯한 직사각형) 스크린만 화면의 정한 자리로 옮긴다
      const { cx, cy, z } = this.s.S;
      const t = Math.tan((fov * Math.PI) / 360),
        d = pos.z - z;
      const x = (cx - pos.x) / (d * t * aspect),
        y = (cy - pos.y) / (d * t);
      cam.setViewOffset(aspect, 1, ((x - put.x) * aspect) / 2, (put.y - y) / 2, aspect, 1);
      this.seat.copy(pos);
      this.sit();
      return;
    }
    cam.fov = aspect < 0.8 ? 68 : aspect < 1.25 ? 58 : 50;
    cam.updateProjectionMatrix();
    const { S, eyeAt, zMax, fill, rows } = this.s;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const k = aspect < 1 ? fill[1] : fill[0];
    let d = Math.max(S.w / 2 / (k * t * aspect), S.h / 2 / (0.9 * t));
    const fits = (dd: number) => Math.abs(S.cy - eyeAt(S.z + dd)) + S.h / 2 <= 0.92 * dd * t;
    for (let i = 0; i < 80 && !fits(d) && S.z + d < zMax; i++) d += 0.25;
    let z = Math.min(S.z + d, zMax);
    // 줄에 앉는다(가장 가까운, 스크린에서 너무 가깝지 않은 줄)
    if (rows?.length) z = rows.reduce((best, r) => (r >= z - 0.2 && Math.abs(r - z) < Math.abs(best - z) ? r : best), rows[rows.length - 1]) + 0.25;
    this.seat.set(S.cx, eyeAt(z), z);
    this.sit();
  }
  private sit() {
    if (!this.arrived || this.moving) return;
    this.camera.position.copy(this.seat);
    this.camera.rotation.set(0, 0, 0, 'YXZ');
  }
  private still = new THREE.PerspectiveCamera();
  /**
   * 자리에 앉아 정면을 보는 카메라. 작품 화면은 걷는 중에도 이 카메라가 보는 스크린 자리에 둔다:
   * 뒤돌아 걷는 카메라로 재면 스크린이 화면의 수십 배로 늘어, 작품이 그 크기로 그리기 버퍼를 다시 잡는다
   */
  seated() {
    const cam = this.still;
    cam.position.copy(this.seat);
    cam.projectionMatrix.copy(this.camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
    cam.updateMatrixWorld();
    return cam;
  }
  /** 카메라가 한 걸음(0.78m)만큼 움직일 때마다 부른다. 걸음이 멈추거나 건너뛰면 발소리도 함께 멈춘다 */
  onStep?: () => void;
  private stride = 0;
  private foot = new THREE.Vector3();
  private paced() {
    const p = this.camera.position;
    this.stride += Math.hypot(p.x - this.foot.x, p.z - this.foot.z);
    this.foot.copy(p);
    if (this.stride < STRIDE) return;
    this.stride %= STRIDE;
    this.onStep?.();
  }
  /** 움직임 줄이기가 상영 도중 바뀌면 바로 따른다: 켜면 릴이 그 자리에서 서고, 끄면 다시 돈다 */
  setMotion(on: boolean) {
    this.calm = !on;
    if (this.calm) this.reelK = 0;
    this.needsRender = true;
  }

  /** 문에서 자리까지 걸어간다. live는 상영 중에 다른 방에서 옮겨 온 것: 조명과 스크린 빛이 이미 상영 중의 모습이다 */
  arrive(reduced: boolean, live?: { phase: string; from: Room }) {
    this.needsRender = true;
    this.calm = reduced;
    this.cancel('cam', 'house', 'stage', 'curtain', 'intermission');
    if (live) {
      const L = this.s.levels;
      this.setHouse(live.phase === 'playing' ? L.playing : live.phase === 'paused' ? L.paused : 1);
      this.setStage(live.phase === 'ended' && this.s.reels ? 0 : 1);
      this.setCurtains(live.phase === 'ended' ? 0 : 1);
      this.col.copy(live.from.col);
      this.colWant.copy(live.from.colWant);
      this.level = live.from.level;
      this.levelWant = live.from.levelWant;
      this.running = live.phase === 'playing';
      this.reelK = this.running && !reduced ? 1 : 0;
      this.setProgress(live.from.progress);
    } else {
      this.setHouse(1);
      this.setStage(0);
      this.setCurtains(0);
      this.col.setRGB(0.02, 0.02, 0.025);
      this.colWant.setRGB(0.02, 0.02, 0.025);
      this.level = this.levelWant = 0;
      this.running = false;
      this.reelK = 0;
    }
    return new Promise<void>((ok) => {
      const cam = this.camera;
      const from = this.s.entry.pos.clone(),
        y0 = this.s.entry.yaw;
      if (reduced) {
        this.moving = false;
        this.arrived = true;
        cam.position.copy(this.seat);
        cam.rotation.set(0, 0, 0, 'YXZ');
        return ok();
      }
      this.moving = true;
      this.foot.copy(from);
      this.tween(
        2.6,
        (k) => {
          const e = ease(k);
          cam.position.lerpVectors(from, this.seat, e);
          cam.position.y += Math.sin(k * Math.PI * 7) * 0.025 * (1 - k); // 걸음
          this.paced();
          cam.rotation.set(0, y0 * (1 - ease(Math.min(1, k * 1.3))), 0, 'YXZ');
        },
        () => {
          this.moving = false;
          this.arrived = true;
          cam.position.copy(this.seat);
          cam.rotation.set(0, 0, 0, 'YXZ');
          ok();
        },
        'cam',
      );
    });
  }

  /** 다른 방으로: 자리에서 일어나 들어온 쪽으로 돌아서 걸어간다(그다음은 부르는 쪽이 방을 바꾼다) */
  depart(reduced: boolean) {
    this.needsRender = true;
    if (reduced) return Promise.resolve();
    return new Promise<void>((ok) => {
      const cam = this.camera;
      const from = cam.position.clone();
      const to = this.s.entry.pos;
      const turn = yawToward(to.x - from.x, to.z - from.z);
      this.moving = true;
      this.arrived = false;
      this.foot.copy(from);
      this.tween(
        1.5,
        (k) => {
          const e = ease(k);
          cam.position.lerpVectors(from, to, e * 0.8);
          cam.position.y += Math.sin(k * Math.PI * 5) * 0.025;
          this.paced();
          cam.rotation.set(0, turn * ease(Math.min(1, k * 1.5)), 0, 'YXZ');
        },
        () => {
          this.moving = false;
          ok();
        },
        'cam',
      );
    });
  }

  /** 상영한 몫(0..1): 영사기의 두 릴에 감긴 필름이 그만큼 옮겨 간다. 릴이 없는 객석도 적어 두었다가 올라갈 때 넘긴다 */
  setProgress(p: number) {
    if (Math.abs(p - this.progress) < 5e-4) return;
    this.progress = p;
    if (!this.s.reels) return;
    this.s.reels(p, 0);
    this.needsRender = true;
  }

  /** 같은 방에서 다음 작품으로 넘어갈 때: 막이 닫히고 객석 불이 잠깐 켜진다 */
  intermission(reduced: boolean) {
    this.needsRender = true;
    this.running = false;
    this.colWant.setRGB(0.02, 0.02, 0.025);
    this.levelWant = 0;
    return new Promise<void>((ok) => {
      this.cancel('house', 'stage', 'curtain', 'intermission');
      if (reduced) {
        this.setHouse(1);
        this.setStage(0);
        this.setCurtains(0);
        this.col.setRGB(0.02, 0.02, 0.025);
        this.level = 0;
        return ok();
      }
      const h0 = this.houseK;
      const s0 = this.stageK;
      const c0 = this.curtainK;
      const houseDur = this.id === 'cinema' ? Math.max(0.25, (1 - h0) * 0.6) : Math.max(0.35, (1 - h0) * 1.0);
      const stageDur = this.id === 'cinema' ? 0.35 : Math.max(0.35, s0 * 0.8);
      const curtainDur = this.s.curtains && c0 > 0.01 ? Math.max(0.4, c0 * 1.4) : 0;
      this.tween(houseDur, (k) => this.setHouse(h0 + (1 - h0) * ease(k)), undefined, 'house');
      this.tween(stageDur, (k) => this.setStage(s0 * (1 - ease(k))), undefined, 'stage');
      if (this.s.curtains) {
        if (curtainDur > 0) this.tween(curtainDur, (k) => this.setCurtains(c0 * (1 - ease(k))), undefined, 'curtain');
        else this.setCurtains(0);
      }
      const beat = this.id === 'cinema' ? Math.max(0.45, houseDur) : Math.max(0.8, curtainDur + 0.45, houseDur + 0.3);
      this.tween(beat, () => {}, ok, 'intermission');
    });
  }

  /** 객석 조명이 낮아지고(공연장은 막이 열리며) 무대가 밝아진다 */
  stage(reduced: boolean) {
    this.needsRender = true;
    return new Promise<void>((ok) => {
      const h0 = this.houseK;
      const s0 = this.stageK;
      const c0 = this.curtainK;
      const target = this.s.levels.staged;
      if (reduced) {
        this.cancel('house', 'stage', 'curtain', 'intermission');
        this.setHouse(target);
        this.setStage(1);
        this.setCurtains(1);
        return ok();
      }
      this.tween(1.4, (k) => this.setHouse(h0 + (target - h0) * ease(k)), this.s.curtains ? undefined : ok, 'house');
      this.tween(1.4, (k) => this.setStage(s0 + (1 - s0) * ease(k)), undefined, 'stage');
      if (this.s.curtains) {
        this.tween(2.2, (k) => this.setCurtains(c0 + (1 - c0) * ease(Math.max(0, (k - 0.2) / 0.8))), ok, 'curtain');
      }
    });
  }

  setPhase(p: string) {
    const L = this.s.levels;
    this.running = p === 'playing';
    const h0 = this.houseK;
    const to = p === 'playing' ? L.playing : p === 'paused' ? L.paused : p === 'ended' ? 1 : null;
    if (to === null) return;
    this.tween(1.6, (k) => this.setHouse(h0 + (to - h0) * ease(k)), undefined, 'house');
    // 영사실에서는 끝나면 영사기 등이 꺼지고, 다시 틀면 켜진다
    if (this.s.reels) {
      const s0 = this.stageK,
        lit = p === 'ended' ? 0 : 1;
      if (s0 !== lit) this.tween(0.9, (k) => this.setStage(s0 + (lit - s0) * ease(k)), undefined, 'stage');
    }
    if (this.s.curtains) {
      const c0 = this.curtainK;
      if (p === 'ended' && c0 > 0) this.tween(2.4, (k) => this.setCurtains(c0 * (1 - ease(k))), undefined, 'curtain');
      else if ((p === 'playing' || p === 'paused') && c0 < 1) this.tween(1.4, (k) => this.setCurtains(c0 + (1 - c0) * ease(k)), undefined, 'curtain');
    }
  }

  /** 작품 화면의 평균색(없으면 null)과 소리 크기(0..1) */
  setScreen(c: { r: number; g: number; b: number } | null, level: number) {
    if (c) this.colWant.setRGB(c.r, c.g, c.b);
    this.levelWant = level;
  }

  /** 매 프레임. 움직이는 중이면 true(그때는 프레임마다 그린다) */
  update(dt: number) {
    // 끝나는 프레임도 그려야 카메라와 막이 마지막 위치에 놓인다.
    if (this.tweens.length) this.needsRender = true;
    for (const tw of [...this.tweens]) {
      const idx = this.tweens.indexOf(tw);
      if (idx < 0) continue;
      tw.t = Math.min(tw.dur, tw.t + dt);
      tw.fn(tw.t / tw.dur);
      if (tw.t >= tw.dur) {
        const j = this.tweens.indexOf(tw);
        if (j >= 0) this.tweens.splice(j, 1);
        tw.done?.();
      }
    }
    if (!this.col.equals(this.colWant) || this.level !== this.levelWant) {
      this.needsRender = true;
      this.col.lerp(this.colWant, Math.min(1, dt * 4));
      this.level += (this.levelWant - this.level) * Math.min(1, dt * 8);
      // 검은 화면(0)까지 보간이 무한히 이어지지 않게 마지막에는 목표값을 그린다.
      const c = this.col, to = this.colWant;
      const epsilon = 1e-8;
      if (Math.max(Math.abs(c.r - to.r), Math.abs(c.g - to.g), Math.abs(c.b - to.b)) < epsilon) c.copy(to);
      if (Math.abs(this.level - this.levelWant) < epsilon) this.level = this.levelWant;
    }
    // 릴은 천천히 돌기 시작하고 천천히 멈춘다. 다 멈출 때까지는 움직이는 중으로 셈한다
    let slowing = false;
    if (this.s.reels && !this.calm && (this.running || this.reelK > 0)) {
      this.reelK += ((this.running ? 1 : 0) - this.reelK) * Math.min(1, dt * 2.4);
      if (!this.running && this.reelK < 0.02) this.reelK = 0;
      this.s.reels(this.progress, dt * this.reelK);
      this.needsRender = true;
      slowing = !this.running && this.reelK > 0;
    }
    if (!this.needsRender) return false;
    const lum = this.col.r * 0.3 + this.col.g * 0.55 + this.col.b * 0.15;
    const glow = (0.35 + 0.65 * this.stageK) * (0.8 + 0.4 * this.level);
    this.s.screenMat.color.copy(this.col).multiplyScalar(0.9 * this.stageK + 0.05);
    this.s.screenLight.color.copy(this.col).lerp(WARM, 0.15);
    this.s.screenLight.intensity = this.s.screenK * glow * Math.min(1.5, lum * 2.2 + 0.05) * this.stageK;
    const dim = this.s.beamMin ? Math.max(0, 1 - lum / this.s.beamMin) : 0;
    for (const m of this.s.beams) m.color.copy(this.col).lerp(BEAM, dim * 0.4).multiplyScalar((0.02 + 0.05 * Math.max(lum, this.s.beamMin ?? 0)) * glow * this.stageK);
    return this.tweens.length > 0 || slowing;
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }

  private cancel(...keys: string[]) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      if (this.tweens[i].key && keys.includes(this.tweens[i].key!)) {
        const [old] = this.tweens.splice(i, 1);
        old.done?.();
      }
    }
  }
  private tween(dur: number, fn: (k: number) => void, done?: () => void, key?: string) {
    if (key) this.cancel(key);
    if (dur <= 0) {
      fn(1);
      done?.();
      return;
    }
    this.tweens.push({ key, t: 0, dur, fn, done });
  }
  private setHouse(k: number) {
    this.houseK = k;
    for (const d of this.s.house) d.set(k);
  }
  private setStage(k: number) {
    this.stageK = k;
    // 입장 중에만 로비 빛이 들어온다. 상영 중에는 창 너머의 풍경만 낮게 남긴다.
    this.entrance.intensity = this.spill * (1 - k);
    this.windowPane?.color.copy(this.outside).multiplyScalar(1 - 0.85 * k * Math.min(1, this.spill));
    for (const d of this.s.stage) d.set(k);
  }
  private setCurtains(k: number) {
    this.curtainK = k;
    this.s.curtains?.(k);
  }
}

// ── 공통 조각 ────────────────────────────────────────────────
export function roomMats(ctx: RoomCtx) {
  const base = ctx.mats;
  const houseLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a8').multiplyScalar(1.8) });
  const stageLamp = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8c').multiplyScalar(2.6) });
  const houseWash = (base.wash as THREE.MeshBasicMaterial).clone();
  const houseDown = (base.down as THREE.MeshBasicMaterial).clone();
  const beam = (base.haze as THREE.MeshBasicMaterial).clone();
  const mats: Record<string, THREE.Material> = {
    ...base,
    houseLamp,
    stageLamp,
    houseWash,
    houseDown,
    beam,
    stepLamp: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb870').multiplyScalar(1.4) }),
    velvet: new THREE.MeshStandardMaterial({ color: '#6a1222', roughness: 0.82, metalness: 0 }),
    seat: new THREE.MeshStandardMaterial({ color: '#5a1320', roughness: 0.85 }),
    carpet: new THREE.MeshStandardMaterial({ color: '#2a1416', roughness: 1 }),
    fabric: new THREE.MeshStandardMaterial({ color: '#141216', roughness: 1 }),
    fabricBlue: new THREE.MeshStandardMaterial({ color: '#1b2030', roughness: 1 }),
    woodDark: new THREE.MeshStandardMaterial({ map: (base.wood as THREE.MeshStandardMaterial).map, color: new THREE.Color(0.32, 0.22, 0.17), roughness: 0.7 }),
    blackout: new THREE.MeshStandardMaterial({ color: '#050506', roughness: 1 }),
    mat: new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.9 }),
    frameBlack: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5, metalness: 0.2 }),
    wallWhite: new THREE.MeshStandardMaterial({ color: '#ece8e1', roughness: 0.95 }),
    lacquer: new THREE.MeshStandardMaterial({ color: '#0b0a0c', roughness: 0.16, metalness: 0.1, envMapIntensity: 1.4 }),
    varnish: new THREE.MeshStandardMaterial({ color: '#7a3414', roughness: 0.32, metalness: 0.05, envMapIntensity: 1.1 }),
    keys: new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.4 }),
    night: new THREE.MeshBasicMaterial({ color: '#0d1834' }),
    polished: new THREE.MeshStandardMaterial({
      map: (base.concrete as THREE.MeshStandardMaterial).map,
      color: new THREE.Color(0.62, 0.61, 0.6),
      roughness: 0.28,
      metalness: 0,
      envMapIntensity: 1.2,
    }),
  };
  return {
    mats,
    houseLamp,
    stageLamp,
    houseWash,
    houseDown,
    beam,
    dims: {
      house: [dimMat(houseLamp, houseLamp.color.clone()), dimMat(houseWash, new THREE.Color(1, 1, 1)), dimMat(houseDown, new THREE.Color(1, 1, 1))] as Dimmer[],
      stage: [dimMat(stageLamp, stageLamp.color.clone())] as Dimmer[],
    },
  };
}
/** 객석 의자 하나(앞이 -z): 방석, 등받이, 팔걸이 */
function chairGeo(scale = 1) {
  const parts = [
    box(0.5, 0.1, 0.46).translate(0, 0.44, 0),
    box(0.5, 0.62, 0.08).rotateX(-0.12).translate(0, 0.78, 0.22),
    box(0.05, 0.22, 0.42).translate(-0.27, 0.6, 0.02),
    box(0.05, 0.22, 0.42).translate(0.27, 0.6, 0.02),
    box(0.44, 0.38, 0.06).translate(0, 0.2, 0.14),
  ].map((g) => g.toNonIndexed());
  const g = mergeGeometries(parts)!;
  g.scale(scale, scale, scale);
  return g;
}
function seats(scene: THREE.Scene, mat: THREE.Material, places: THREE.Matrix4[], scale = 1) {
  const m = new THREE.InstancedMesh(chairGeo(scale), mat, places.length);
  places.forEach((p, i) => m.setMatrixAt(i, p));
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  scene.add(m);
}
/** 앞 펼친 막(접힌 주름): 바깥쪽 가장자리가 원점, side=-1이면 +x로, 1이면 -x로 펼쳐진다 */
function drape(w: number, h: number, side: -1 | 1) {
  const g = new THREE.PlaneGeometry(w, h, 72, 1);
  g.translate((-side * w) / 2, h / 2, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, Math.sin((x / 0.55) * Math.PI * 2) * 0.14 + Math.sin(x * 1.7) * 0.04);
  }
  g.computeVertexNormals();
  return g;
}
function exitSign(scene: THREE.Scene, b: Batch, tex: THREE.Texture, x: number, y: number, z: number, ry: number) {
  b.put('steel', box(0.64, 0.3, 0.06), at(x, y, z, ry));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.244), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.3, 1.3, 1.3) }));
  m.applyMatrix4(at(x, y, z, ry).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.032)));
  scene.add(m);
}
/** overBeam: 빛줄기를 따라 내려다보는 방에서는 스크린을 빛줄기보다 나중에 그린다(더해진 빛에 화면이 하얗게 뜨지 않게) */
function screenFace(scene: THREE.Scene, S: Spec['S'], overBeam = false) {
  const screenMat = new THREE.MeshBasicMaterial({ color: '#050506', transparent: overBeam });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), screenMat);
  sm.position.set(S.cx, S.cy, S.z);
  if (overBeam) sm.renderOrder = 1;
  scene.add(sm);
  return screenMat;
}
function screenParts(scene: THREE.Scene, S: Spec['S'], k: number) {
  const screenMat = screenFace(scene, S);
  if (!uniformsReady) {
    RectAreaLightUniformsLib.init();
    uniformsReady = true;
  }
  const screenLight = new THREE.RectAreaLight('#ffffff', 0, S.w, S.h);
  screenLight.position.set(S.cx, S.cy, S.z + 0.05);
  screenLight.lookAt(S.cx, S.cy, S.z + 10);
  scene.add(screenLight);
  return { screenMat, screenLight, screenK: k };
}
/** 두 점 사이의 공기 속 빛줄기(원뿔 옆면) */
function beamCone(b: Batch, key: string, from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, bright = 1) {
  const d = new THREE.Vector3().subVectors(to, from);
  const g = new THREE.CylinderGeometry(r0, r1, d.length(), 28, 1, true);
  // 원기둥은 +y가 위(r0). from→to 방향으로 세우고 가운데에 둔다
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.clone().normalize()));
  g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  if (bright !== 1) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(bright), 3));
  b.put(key, g);
}

// ── 88번가 피아노홀 ──────────────────────────────────────────────────
// 스크린은 프로시니엄 바로 안쪽(막 뒤)에 무대 너비만큼. 객석 뒤쪽에 앉아 프로시니엄·막·앞 객석과 함께 본다.
function hallSpec(ctx: RoomCtx): Spec {
  const scene = new THREE.Scene();
  const R = roomMats(ctx);
  const b = new Batch(R.mats);
  const S = { w: 12.8, h: 7.2, cx: 0, cy: 4.8, z: -11.5 };
  const rake = (z: number) => (z < -7.8 ? 0 : Math.min(6.2, 0.3 * (z + 7.8)));
  const BACK = 13.2;
  // 방: 무대 뒤벽·뒷벽·옆벽·천장·바닥
  b.put('fabric', box(24.4, 13.2, 0.3), at(0, 6.6, -17.15));
  b.put('fabric', box(24.4, 13.2, 0.3), at(0, 6.6, BACK + 0.15));
  for (const s of [-1, 1]) b.put('fabric', box(0.3, 13.2, BACK + 17.3), at(s * 12.15, 6.6, (BACK - 17) / 2));
  b.put('ceiling', panel(24.4, BACK + 17.3).rotateX(Math.PI / 2), at(0, 13.2, (BACK - 17) / 2));
  b.put('carpet', panel(24.4, BACK + 17.3).rotateX(-Math.PI / 2), at(0, 0.004, (BACK - 17) / 2));
  // 무대(앞으로 나온 앞무대까지)와 앞 가장자리 각광
  b.put('wood', box(24, 0.9, 8.6, [1, 1]), at(0, 0.45, -12.7));
  b.put('stageLamp', box(15, 0.03, 0.03), at(0, 0.92, -8.39));
  // 스크린 뒤 검은 판
  b.put('blackout', box(S.w + 0.4, S.h + 0.4, 0.06), at(S.cx, S.cy, S.z - 0.05));
  // 프로시니엄: 짙게 칠한 나무(안은 바깥 강판보다 어둡게), 안쪽 가장자리에 강판 띠
  for (const s of [-1, 1]) b.put('woodDark', box(5.0, 13.2, 1.0, [1, 1]), at(s * 9.4, 6.6, -10.2));
  b.put('woodDark', box(13.8, 4.3, 1.0, [1, 1]), at(0, 11.05, -10.2));
  for (const s of [-1, 1]) b.put('corten', box(0.12, 8.0, 1.04, [1.5, 3]), at(s * 6.96, 4.9, -10.2));
  b.put('corten', box(13.9, 0.12, 1.04, [1.5, 3]), at(0, 8.92, -10.2));
  b.put('velvet', box(13.8, 0.9, 0.35), at(0, 8.45, -9.55));
  b.put('fabric', box(13.8, 13.2, 0.1), at(0, 6.6, -11.75)); // 스크린 둘레 무대 안쪽 검은 벽
  // 앞막 두 장: 바깥 가장자리에 모이며 열린다
  const L = new THREE.Mesh(drape(6.95, 8.0, -1), R.mats.velvet);
  const Rm = new THREE.Mesh(drape(6.95, 8.0, 1), R.mats.velvet);
  // 막은 프로시니엄 기둥 뒤(무대 쪽)에 건다: 열리면 기둥 뒤 날개로 들어가 스크린을 가리지 않는다
  L.position.set(-6.9, 0.9, -10.95);
  Rm.position.set(6.9, 0.9, -10.95);
  scene.add(L, Rm);
  // 객석: 비탈진 단, 두 통로, 의자, 통로 계단 등
  const rows: number[] = [];
  const chairs: THREE.Matrix4[] = [];
  for (let z = -7.2; z <= BACK - 0.8; z += 0.95) {
    rows.push(z);
    const y = rake(z);
    if (y > 0.01) b.put('carpet', box(23.8, y, 0.95), at(0, y / 2, z));
    for (let x = -10.9; x <= 10.95; x += 0.58) {
      if (Math.abs(Math.abs(x) - 4) < 0.7) continue;
      chairs.push(new THREE.Matrix4().makeTranslation(x, y, z + 0.1));
    }
    for (const ax of [-4.65, -3.35, 3.35, 4.65]) b.put('stepLamp', box(0.12, 0.025, 0.02), at(ax, y + 0.05, z - 0.476));
  }
  seats(scene, R.mats.seat, chairs);
  // 옆벽 나무 살과 벽등, 비상구
  for (const s of [-1, 1]) {
    for (let z = -9.6; z <= BACK - 0.1; z += 0.32) b.put('woodDark', box(0.07, 11.5, 0.09, [1, 1]), at(s * 11.96, 5.75, z));
    for (const z of [-5, 0.5, 6]) {
      const y = rake(z) + 2.7;
      b.put('houseLamp', box(0.1, 0.34, 0.2), at(s * 11.88, y, z));
      b.put('houseWash', glowQuad(1.1, 2.8, WARM, 0.5, false), at(s * 11.9, y + 1.4, z, -s * Math.PI / 2));
      b.put('houseDown', glowQuad(1.0, 1.8, WARM, 0.35, false), at(s * 11.9, y - 0.9, z, -s * Math.PI / 2));
    }
    exitSign(scene, b, ctx.exit, s * 11.86, 2.7, -8.6, -s * Math.PI / 2);
    exitSign(scene, b, ctx.exit, s * 11.86, rake(8) + 2.5, 8, -s * Math.PI / 2);
  }
  // 천장 등(객석 조명)
  for (let x = -9; x <= 9; x += 3)
    for (let z = -6; z <= BACK - 1; z += 3) b.put('houseLamp', new THREE.CircleGeometry(0.13, 16).rotateX(Math.PI / 2), at(x, 13.18, z));
  // 무대 조명 트러스와 빛줄기(앞무대를 비춘다)
  b.put('steel', box(18, 0.25, 0.25), at(0, 11.2, -5.5));
  const stageDims: Dimmer[] = [...R.dims.stage];
  for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
    const head = new THREE.Vector3(x, 10.95, -5.5);
    const aim = new THREE.Vector3(x * 0.55, 0.9, -9.2);
    b.put('steel', new THREE.CylinderGeometry(0.14, 0.18, 0.4, 14), new THREE.Matrix4().lookAt(head, aim, new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).setPosition(head));
    beamCone(b, 'beam', head, aim, 0.12, 1.3);
  }
  R.beam.color.set('#000000');
  const stageBeam = R.beam;
  stageDims.push({ set: (k) => stageBeam.color.copy(WARM).multiplyScalar(0.022 * k) });
  for (const x of [-4, 4]) {
    const sp = new THREE.SpotLight('#ffd6a0', 0, 26, 0.4, 0.6, 1.6);
    sp.position.set(x, 10.9, -5.5);
    sp.target.position.set(x * 0.55, 0.9, -9.2);
    scene.add(sp, sp.target);
    stageDims.push(dimLight(sp, 70));
  }
  // 객석 조명: 반구광과 천장 점광원
  const hemi = new THREE.HemisphereLight('#8a6a5a', '#1a0e0e', 1);
  scene.add(hemi);
  const houseDims: Dimmer[] = [...R.dims.house, { set: (k) => (hemi.intensity = 0.08 + 0.4 * k) }];
  for (const [x, z] of [
    [-6, -2],
    [6, -2],
    [-6, 7],
    [6, 7],
  ]) {
    const p = new THREE.PointLight('#ffd2a0', 0, 24, 1.6);
    p.position.set(x, 12.6, z);
    scene.add(p);
    houseDims.push(dimLight(p, 22));
  }
  b.build(scene);
  scene.environment = ctx.env;
  scene.environmentIntensity = 0.3;
  const sp = screenParts(scene, S, 9);
  return {
    scene,
    S,
    eyeAt: (z) => rake(z) + 1.15,
    rows,
    zMax: BACK - 0.8,
    fill: [0.5, 0.9],
    entry: { pos: new THREE.Vector3(4, rake(BACK - 1) + 1.62, BACK - 1), yaw: yawToward(-4, -24) },
    house: houseDims,
    stage: stageDims,
    curtains: (open) => {
      // 닫힘: 바깥 끝 ±6.9에서 가운데까지 / 열림: 접혀서(0.35배) 안쪽 끝이 ±7.1(기둥 뒤)
      const sx = 1 - 0.65 * open;
      const edge = 6.9 + (7.1 + 6.95 * 0.35 - 6.9) * open;
      L.scale.x = Rm.scale.x = sx;
      L.position.x = -edge;
      Rm.position.x = edge;
    },
    ...sp,
    beams: [],
    levels: { staged: 0.16, playing: 0.08, paused: 0.32 },
  };
}

// ── 24번가 극장 ─────────────────────────────────────────────
const CINEMA = { w: 12.8, h: 7.2, cx: 0, cy: 5.1, z: -13.9 };
/** 극장 객석과 스크린 둘레. seatMat이 없으면 객석 단과 의자를 놓지 않는다(영사실에서는 창턱에 가려 보이지 않는다) */
function cinemaHall(scene: THREE.Scene, b: Batch, ctx: RoomCtx, seatMat?: THREE.Material) {
  const S = CINEMA;
  const rake = (z: number) => (z < -7.5 ? 0 : Math.min(8.4, 0.52 * (z + 7.5)));
  b.put('blackout', box(19.6, 11.4, 0.3), at(0, 5.7, -14.2));
  for (const s of [-1, 1]) b.put('fabricBlue', box(0.3, 11.4, 26.4), at(s * 9.75, 5.7, -1));
  b.put('ceiling', panel(19.6, 26.4).rotateX(Math.PI / 2), at(0, 11.4, -1));
  b.put('carpet', panel(19.6, 26.4).rotateX(-Math.PI / 2), at(0, 0.004, -1));
  b.put('blackout', box(19.4, 0.5, 1.6), at(0, 0.25, -13.2));
  // 스크린 둘레: 검은 벨벳 마스킹(두툼하게)
  for (const [w, h, x, y] of [
    [S.w + 1.2, 0.6, 0, S.cy + S.h / 2 + 0.3],
    [S.w + 1.2, 0.6, 0, S.cy - S.h / 2 - 0.3],
    [0.6, S.h, -S.w / 2 - 0.3, S.cy],
    [0.6, S.h, S.w / 2 + 0.3, S.cy],
  ])
    b.put('blackout', box(w, h, 0.2), at(x, y, S.z + 0.05));
  // 옆벽 흡음판(틈 있는 판)과 작은 벽등
  for (const s of [-1, 1]) {
    for (let z = -12.8; z <= 11.6; z += 1.25) b.put('fabric', box(0.08, 9.6, 1.18), at(s * 9.56, 5.4, z));
    for (const z of [-9, -3, 3, 9]) {
      const y = rake(z) + 2.4;
      b.put('houseLamp', box(0.08, 0.12, 0.42), at(s * 9.5, y, z));
      b.put('houseWash', glowQuad(1.4, 3.0, WARM, 0.8, false), at(s * 9.5, y + 1.5, z, -s * Math.PI / 2));
      b.put('houseDown', glowQuad(1.2, 2.0, WARM, 0.5, false), at(s * 9.5, y - 1.0, z, -s * Math.PI / 2));
    }
    exitSign(scene, b, ctx.exit, s * 9.48, 2.6, -11.5, -s * Math.PI / 2);
    exitSign(scene, b, ctx.exit, s * 9.48, rake(8) + 2.4, 8, -s * Math.PI / 2);
  }
  // 계단식 객석과 통로 계단 등
  const rows: number[] = [];
  const chairs: THREE.Matrix4[] = [];
  for (let z = -6.8; seatMat && z <= 10.6; z += 1.05) {
    rows.push(z);
    const y = rake(z);
    if (y > 0.01) b.put('carpet', box(19.2, y, 1.05), at(0, y / 2, z));
    for (let x = -8.6; x <= 8.65; x += 0.62) {
      if (Math.abs(Math.abs(x) - 4.6) < 0.62) continue;
      chairs.push(new THREE.Matrix4().makeScale(1.08, 1.08, 1.08).setPosition(x, y, z + 0.15));
    }
    for (const ax of [-5.25, -3.95, 3.95, 5.25]) b.put('stepLamp', box(0.1, 0.022, 0.02), at(ax, y + 0.04, z - 0.526));
  }
  if (seatMat) seats(scene, seatMat, chairs);
  // 천장 흡음 구름과 등
  for (let z = -10; z <= 10; z += 5) b.put('fabric', box(16, 0.2, 3.6), at(0, 10.6, z));
  for (let x = -6; x <= 6; x += 4) for (let z = -8; z <= 10; z += 6) b.put('houseLamp', new THREE.CircleGeometry(0.11, 14).rotateX(Math.PI / 2), at(x, 10.48, z));
  return { S, rake, rows };
}
function cinemaSpec(ctx: RoomCtx): Spec {
  const scene = new THREE.Scene();
  const R = roomMats(ctx);
  const b = new Batch(R.mats);
  const { S, rake, rows } = cinemaHall(scene, b, ctx, R.mats.seat);
  b.put('fabric', box(19.6, 11.4, 0.3), at(0, 5.7, 12.2));
  // 영사실 창과 빛줄기
  const booth = new THREE.Vector3(0, 10.0, 12.02);
  b.put('stageLamp', box(1.4, 0.7, 0.02), at(booth.x, booth.y, booth.z - 0.02));
  beamCone(b, 'beam', booth, new THREE.Vector3(S.cx, S.cy, S.z + 0.2), 0.14, 6.4);
  const hemi = new THREE.HemisphereLight('#5a6a8a', '#0a0a12', 1);
  scene.add(hemi);
  const houseDims: Dimmer[] = [...R.dims.house, { set: (k) => (hemi.intensity = 0.05 + 1.1 * k) }];
  for (const [x, z] of [
    [-5, -8],
    [5, -8],
    [-5, 1],
    [5, 1],
    [-5, 9],
    [5, 9],
  ]) {
    const p = new THREE.PointLight('#ffd2a0', 0, 18, 1.5);
    p.position.set(x, 10.6, z);
    scene.add(p);
    houseDims.push(dimLight(p, 70));
  }
  b.build(scene);
  scene.environment = ctx.env;
  scene.environmentIntensity = 0.25;
  const sp = screenParts(scene, S, 14);
  R.beam.color.set('#000000');
  return {
    scene,
    S,
    eyeAt: (z) => rake(z) + 1.15,
    rows,
    zMax: 10.6,
    fill: [0.6, 0.92],
    entry: { pos: new THREE.Vector3(4.6, rake(10.4) + 1.62, 10.4), yaw: yawToward(-4.6, -24) },
    house: houseDims,
    stage: [...R.dims.stage],
    ...sp,
    beams: [R.beam],
    levels: { staged: 0.08, playing: 0.04, paused: 0.3 },
  };
}

// ── 24번가 극장 영사실 ───────────────────────────────────
// 계단을 올라와 관람 창 앞에 선다. 창 너머로 아래층 객석과 스크린이 내려다보이고, 오른쪽에서 영사기가 돈다.
// 스크린은 화면 왼쪽 가운데(세로 화면은 가운데)에 두고 오른쪽을 영사기에 내준다: 카메라를 기울이지 않고 렌즈 시프트로만 옮긴다
function boothSpec(ctx: RoomCtx): Spec {
  const scene = new THREE.Scene();
  const R = roomMats(ctx);
  const lampMat = (c: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
  const wash = (ctx.mats.pool as THREE.MeshBasicMaterial).map!;
  const mats: Record<string, THREE.Material> = { ...R.mats, ...boothMats(), deskLamp: lampMat('#ffd08a', 2.4), leak: lampMat('#eaf0ff', 1.5), deskWash: additive(wash) };
  const b = new Batch(mats);
  const { S } = cinemaHall(scene, b, ctx);
  const kit = fitBooth(scene, b, mats, ctx);
  // 렌즈에서 영사 창까지는 가늘게, 창을 나가면 스크린까지 퍼진다(빛줄기를 따라 내려다보는 자리라 객석에서 볼 때보다 짙다)
  beamCone(b, 'beam', kit.lens, kit.out, 0.045, 0.06, 6);
  beamCone(b, 'beam', kit.out, new THREE.Vector3(S.cx, S.cy, S.z + 0.2), 0.06, 6.4, 3);
  const hemi = new THREE.HemisphereLight('#7a7468', '#1a1410', 1);
  scene.add(hemi);
  const { desk, lamphouse, bulb } = kit.lights;
  const leak = mats.leak as THREE.MeshBasicMaterial,
    leakOn = leak.color.clone();
  desk.intensity = 2.2;
  // 눈앞의 벽과 영사기를 먼저 그려, 그 뒤에 가린 극장 안은 칠하지 않고 넘어가게 한다
  const near = ['enamel', 'boothCream', 'boothGreen', 'boothFloor', 'boothCeiling'];
  for (const m of b.build(scene)) if (near.includes(m.name)) m.renderOrder = -1;
  scene.environment = ctx.env;
  scene.environmentIntensity = 0.3;
  // 방의 등은 다섯뿐이다: 창 너머 객석은 벽등 무늬와 스크린 빛이면 된다
  const screenLight = new THREE.PointLight('#ffffff', 0, 34, 1.2);
  screenLight.position.set(S.cx, S.cy, S.z + 2.5);
  scene.add(screenLight);
  R.beam.color.set('#000000');
  kit.reels(0, 0);
  const eye = BOOTH.floor + 1.62;
  return {
    scene,
    S,
    eyeAt: () => eye,
    zMax: BOOTH.back,
    // 스크린이 화면 너비에서 차지할 몫. 옆으로 아주 긴 화면에서는 위아래가 넘치지 않게 seatFor가 더 줄인다
    fill: [0.41, 0.84],
    seatFor(aspect) {
      const tall = aspect < 1;
      const pos = new THREE.Vector3(BOOTH.view.x, eye, BOOTH.front + 3.45);
      const fill = tall ? this.fill[1] : Math.min(this.fill[0], 0.72 / aspect);
      const t = S.w / 2 / ((pos.z - S.z) * fill * aspect);
      return { pos, fov: (Math.atan(t) * 360) / Math.PI, at: tall ? { x: 0, y: 0.08 } : { x: -0.29, y: -0.02 } };
    },
    reels: kit.reels,
    // 계단참은 방 뒤쪽 오른편. 올라서며 왼쪽 벽의 창과 선반을 지나쳐 보고 관람 창으로 돌아선다
    entry: { pos: new THREE.Vector3(1.5, eye - 0.5, BOOTH.back - 0.5), yaw: yawToward(-4.2, -3.2) },
    house: [...R.dims.house, { set: (k) => (hemi.intensity = 0.28 + 0.6 * k) }, dimLight(bulb, 7)],
    stage: [...R.dims.stage, dimLight(lamphouse, 0.8), { set: (k) => leak.color.copy(leakOn).multiplyScalar(0.02 + 0.98 * k) }],
    screenMat: screenFace(scene, S, true),
    screenLight,
    screenK: 26,
    beams: [R.beam],
    beamMin: 0.3,
    levels: { staged: 0.3, playing: 0.22, paused: 0.5 },
  };
}

// ── 12번가 재즈바 ────────────────────────────────────────────────
// 재즈바 안: 벽돌 벽, 톱니 지붕을 받치는 쇠 트러스, 왼쪽 벽 아치 창(밤하늘), 오른쪽 벽을 따라 바.
// 스크린은 낮은 무대 뒤 벽(벨벳 테와 위 주름막). 피아노·베이스·드럼은 스크린 옆으로 비켜 서서 앉은 자리에서 스크린을 가리지 않는다.
// 카메라는 촛불 켠 작은 테이블에 앉는다(눈높이 1.2m). 클럽이라 연주 중에도 객석이 아주 어두워지지는 않는다
function barSpec(ctx: RoomCtx): Spec {
  const scene = new THREE.Scene();
  const R = roomMats(ctx);
  const b = new Batch(R.mats);
  const S = { w: 7.2, h: 4.05, cx: 0, cy: 3.2, z: -8.6 };
  const W = 16,
    H = 6.4,
    BACK = 9,
    FRONT = -9.1;
  const brick: [number, number] = [0.9, 0.9];
  const L = BACK - FRONT,
    mid = (BACK + FRONT) / 2;
  // 방: 벽돌 벽 넷, 나무 바닥, 어두운 지붕 밑과 트러스, 북쪽 채광창 띠(밤하늘)
  b.put('brick', box(W, H, 0.3, brick), at(0, H / 2, FRONT - 0.15));
  b.put('brick', box(W, H, 0.3, brick), at(0, H / 2, BACK + 0.15));
  for (const s of [-1, 1]) b.put('brick', box(0.3, H, L, brick), at(s * (W / 2 + 0.15), H / 2, mid));
  b.put('wood', panel(W, L, [1, 1]).rotateX(-Math.PI / 2), at(0, 0.004, mid));
  b.put('ceiling', panel(W, L).rotateX(Math.PI / 2), at(0, H, mid));
  for (let z = FRONT + 2.2; z < BACK; z += 3) {
    b.put('steel', box(W, 0.32, 0.16), at(0, H - 0.3, z));
    b.put('steel', box(W, 0.08, 0.1), at(0, H - 1.1, z));
    for (let x = -7; x <= 7; x += 1.75) b.put('steel', box(0.06, 0.8, 0.06).rotateZ(((x / 1.75) % 2 ? 1 : -1) * 0.5), at(x, H - 0.7, z));
    b.put('night', panel(W, 0.9).rotateX(Math.PI / 2), at(0, H - 0.01, z + 1.4));
  }
  // 왼쪽 벽 아치 창(밖은 밤): 창살 몇 줄
  for (const z of [-3.4, 0.6, 4.6]) {
    const r = 0.8;
    const sh = new THREE.Shape();
    sh.moveTo(-r, 0);
    sh.lineTo(r, 0);
    sh.lineTo(r, 2.2);
    sh.absarc(0, 2.2, r, 0, Math.PI, false);
    sh.lineTo(-r, 0);
    b.put('night', new THREE.ShapeGeometry(sh, 12), at(-W / 2 + 0.01, 1.0, z, Math.PI / 2));
    for (const dz of [-0.27, 0.27]) b.put('steel', box(0.04, 3.0 - Math.abs(dz) * 0.2, 0.04), at(-W / 2 + 0.03, 1.0 + 1.45, z + dz));
    b.put('steel', box(0.04, 0.04, 1.6), at(-W / 2 + 0.03, 2.1, z));
    b.put('concrete', box(0.2, 0.08, 1.8, [2.4, 1.2]), at(-W / 2 + 0.08, 0.96, z));
  }
  // 오른쪽 벽: 바 카운터와 높은 의자, 뒤 선반(병)과 띠 조명
  b.put('woodDark', box(0.7, 1.06, 8.4, [1, 1]), at(W / 2 - 1.35, 0.53, 1.6));
  b.put('wood', box(0.95, 0.06, 8.6, [1, 1]), at(W / 2 - 1.4, 1.09, 1.6));
  b.put('bronze', box(0.03, 0.03, 8.4), at(W / 2 - 1.75, 0.22, 1.6));
  b.put('shelves', panel(8.4, 1.7), at(W / 2 - 0.02, 2.25, 1.6, -Math.PI / 2));
  b.put('houseLamp', box(0.04, 0.03, 8.4), at(W / 2 - 0.08, 1.35, 1.6));
  b.put('houseWash', glowQuad(8.6, 2.2, WARM, 0.55, false), at(W / 2 - 0.03, 2.3, 1.6, -Math.PI / 2));
  for (let z = -2.2; z <= 5.4; z += 1.25) {
    b.put('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.74, 6), at(W / 2 - 2.2, 0.37, z));
    b.put('woodDark', new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), at(W / 2 - 2.2, 0.77, z));
  }
  // 무대: 낮은 단과 앞 가장자리 띠 조명
  b.put('woodDark', box(12.4, 0.45, 3.0, [1, 1]), at(0, 0.225, FRONT + 1.5));
  b.put('stageLamp', box(12.4, 0.025, 0.025), at(0, 0.44, FRONT + 3.01));
  // 스크린: 검은 테, 벨벳 옆판과 위 주름막
  b.put('blackout', box(S.w + 0.3, S.h + 0.3, 0.06), at(S.cx, S.cy, S.z - 0.06));
  for (const s of [-1, 1]) b.put('velvet', box(0.55, S.h + 1.0, 0.2), at(s * (S.w / 2 + 0.45), S.cy + 0.1, S.z - 0.05));
  b.put('velvet', box(S.w + 1.5, 0.6, 0.24), at(0, S.cy + S.h / 2 + 0.55, S.z - 0.03));
  // 무대 뒤 벽: 왼쪽 네온(피아노 위), 양 끝 벽등
  if (ctx.neon) {
    const n = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshBasicMaterial({ map: ctx.neon, transparent: true, depthWrite: false, toneMapped: false }));
    n.position.set(-6.0, 4.1, FRONT + 0.02);
    scene.add(n);
    b.put('houseWash', glowQuad(3.2, 1.5, new THREE.Color('#ffab4a'), 0.35, false), at(-6.0, 4.1, FRONT + 0.015));
  }
  for (const x of [-7.1, 7.1]) {
    b.put('houseLamp', box(0.26, 0.12, 0.1), at(x, 3.3, FRONT + 0.05));
    b.put('houseWash', glowQuad(1.2, 2.6, WARM, 0.6, false), at(x, 4.4, FRONT + 0.02));
    b.put('houseDown', glowQuad(1.1, 1.8, WARM, 0.4, false), at(x, 2.3, FRONT + 0.02));
  }
  // 그랜드 피아노(무대 왼쪽): 곧은 옆면이 객석을 보고, 뚜껑이 뒤로 비스듬히 열린다
  {
    const st = 0.45;
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(-1.5, 0);
    sh.lineTo(-1.5, 0.8);
    sh.bezierCurveTo(-1.5, 1.35, -0.9, 1.55, -0.45, 1.8);
    sh.quadraticCurveTo(-0.15, 1.97, 0, 2.0);
    sh.lineTo(0, 0);
    // 모양의 (가로, 세로, 높이) → 세계 (+z 앞, +x 꼬리 쪽, +y 위)
    const base = (x: number, y: number, z: number) => new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(x, y, z);
    const x0 = -6.6,
      z0 = FRONT + 2.4;
    b.put('lacquer', new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 16 }), base(x0, st + 0.66, z0));
    const lid = new THREE.ShapeGeometry(sh, 16).applyMatrix4(new THREE.Matrix4().makeRotationY(0.6)).translate(0, 0, 0.3);
    b.put('lacquer', lid, base(x0, st + 0.66, z0));
    for (const [lx, lz] of [
      [0.25, -0.2],
      [0.25, -1.3],
      [1.7, -0.25],
    ])
      b.put('lacquer', new THREE.CylinderGeometry(0.06, 0.045, 0.66, 10), at(x0 + lx, st + 0.33, z0 + lz));
    // 건반과 보면대, 의자
    b.put('lacquer', box(0.3, 0.12, 1.5), at(x0 - 0.12, st + 0.74, z0 - 0.75));
    b.put('keys', box(0.16, 0.03, 1.36), at(x0 - 0.15, st + 0.815, z0 - 0.75));
    b.put('lacquer', box(0.04, 0.3, 0.8), at(x0 + 0.1, st + 1.1, z0 - 0.75));
    b.put('lacquer', box(0.36, 0.06, 0.62), at(x0 - 0.7, st + 0.5, z0 - 0.75));
    for (const dz of [-0.22, 0.22]) b.put('lacquer', box(0.3, 0.47, 0.04), at(x0 - 0.7, st + 0.235, z0 - 0.75 + dz));
  }
  // 콘트라베이스(받침에 세워 둔)와 드럼, 마이크(무대 오른쪽)
  {
    const st = 0.45;
    const tilt = new THREE.Matrix4().makeRotationZ(-0.16);
    const bass = (g: THREE.BufferGeometry, y: number) => b.put('varnish', g, new THREE.Matrix4().makeTranslation(4.85, st, FRONT + 1.7).multiply(tilt).multiply(new THREE.Matrix4().makeTranslation(0, y, 0)));
    bass(new THREE.SphereGeometry(0.34, 20, 14).scale(1, 1.05, 0.38), 0.52);
    bass(new THREE.SphereGeometry(0.26, 20, 14).scale(1, 1.05, 0.38), 1.02);
    bass(new THREE.CylinderGeometry(0.2, 0.25, 0.3, 16).scale(1, 1, 0.4), 0.78);
    b.put('lacquer', box(0.06, 0.78, 0.05), new THREE.Matrix4().makeTranslation(4.85, st, FRONT + 1.7).multiply(tilt).multiply(new THREE.Matrix4().makeTranslation(0, 1.55, 0.06)));
    b.put('lacquer', new THREE.SphereGeometry(0.06, 10, 8), new THREE.Matrix4().makeTranslation(4.85, st, FRONT + 1.7).multiply(tilt).multiply(new THREE.Matrix4().makeTranslation(0, 1.97, 0.06)));
    b.put('steel', box(0.04, 0.22, 0.04), at(4.85, st + 0.1, FRONT + 1.7));
    const dx = 6.3,
      dz = FRONT + 1.0;
    b.put('lacquer', new THREE.CylinderGeometry(0.3, 0.3, 0.38, 24).rotateX(Math.PI / 2), at(dx, st + 0.3, dz));
    b.put('keys', new THREE.CircleGeometry(0.28, 24), at(dx, st + 0.3, dz + 0.191));
    b.put('lacquer', new THREE.CylinderGeometry(0.18, 0.18, 0.14, 20), at(dx - 0.45, st + 0.62, dz + 0.3));
    b.put('lacquer', new THREE.CylinderGeometry(0.14, 0.14, 0.18, 18).rotateX(0.35), at(dx - 0.1, st + 0.72, dz + 0.05));
    for (const [cx, cy, cz] of [
      [dx - 0.75, 1.0, dz + 0.1],
      [dx + 0.45, 1.25, dz + 0.15],
    ]) {
      b.put('steel', new THREE.CylinderGeometry(0.012, 0.012, cy, 6), at(cx, st + cy / 2, cz));
      b.put('bronze', new THREE.CylinderGeometry(0.26, 0.26, 0.008, 24).rotateX(0.12), at(cx, st + cy, cz));
    }
    b.put('steel', new THREE.CylinderGeometry(0.012, 0.012, 1.55, 6), at(3.95, st + 0.78, FRONT + 2.7));
    b.put('steel', new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), at(3.95, st + 0.01, FRONT + 2.7));
    b.put('steel', new THREE.SphereGeometry(0.04, 10, 8), at(3.95, st + 1.58, FRONT + 2.68));
  }
  // 객석: 촛불 켠 둥근 테이블과 의자 둘, 위에 낮게 드리운 펜던트
  for (const z of [-4.3, -1.6, 1.3, 4.2])
    for (const x of [-5.6, -3.0, 0, 3.0]) {
      if (x === 0 && z > -2) continue; // 앉는 자리 앞은 비운다
      const xx = x + (z % 2 ? 0.25 : -0.2);
      b.put('steel', new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8), at(xx, 0.36, z));
      b.put('steel', new THREE.CylinderGeometry(0.22, 0.26, 0.03, 16), at(xx, 0.015, z));
      b.put('woodDark', new THREE.CylinderGeometry(0.34, 0.34, 0.04, 24), at(xx, 0.74, z));
      b.put('lampHot', new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8), at(xx, 0.79, z));
      b.put('pool', glowQuad(1.0, 1.0, WARM, 0.75, true), at(xx, 0.765, z));
      b.put('pool', glowQuad(1.8, 1.8, WARM, 0.25, true), at(xx, 0.01, z));
      // 둘레의 낮은 둥근 의자 둘(등받이 없이: 앉은 눈높이에서 무대를 가리지 않는다)
      for (const s of [-1, 1]) {
        b.put('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.44, 6), at(xx + s * 0.6, 0.22, z));
        b.put('velvet', new THREE.CylinderGeometry(0.19, 0.19, 0.08, 16), at(xx + s * 0.6, 0.46, z));
      }
      b.put('steel', box(0.01, H - 2.6, 0.01), at(xx, 2.6 + (H - 2.6) / 2, z));
      b.put('houseLamp', new THREE.SphereGeometry(0.09, 12, 8), at(xx, 2.55, z));
    }
  exitSign(scene, b, ctx.exit, -W / 2 + 0.06, 2.6, 7.6, Math.PI / 2);
  // 빛: 반구광과 낮은 점광원(객석), 무대 위 두 등(피아노·베이스를 비춘다)
  const hemi = new THREE.HemisphereLight('#8a5a40', '#140a08', 1);
  scene.add(hemi);
  const houseDims: Dimmer[] = [...R.dims.house, { set: (k) => (hemi.intensity = 0.12 + 0.5 * k) }];
  for (const [x, z, k] of [
    [-3.5, -2, 9],
    [3.5, 2.5, 9],
    [6, 1.6, 6],
  ]) {
    const p = new THREE.PointLight('#ffc890', 0, 12, 1.6);
    p.position.set(x, 3.2, z);
    scene.add(p);
    houseDims.push(dimLight(p, k));
  }
  const stageDims: Dimmer[] = [...R.dims.stage];
  for (const [x, tx] of [
    [-4, -5.6],
    [4, 5.2],
  ]) {
    const sp = new THREE.SpotLight('#ffd6a0', 0, 14, 0.45, 0.6, 1.6);
    sp.position.set(x, H - 0.5, -3);
    sp.target.position.set(tx, 0.9, FRONT + 1.6);
    scene.add(sp, sp.target);
    stageDims.push(dimLight(sp, 70));
  }
  b.build(scene);
  scene.environment = ctx.env;
  scene.environmentIntensity = 0.3;
  const sp = screenParts(scene, S, 5);
  return {
    scene,
    S,
    eyeAt: () => 1.2,
    zMax: 6.5,
    fill: [0.56, 0.9],
    entry: { pos: new THREE.Vector3(5.2, 1.62, 7.8), yaw: yawToward(-5.2, -16) },
    house: houseDims,
    stage: stageDims,
    ...sp,
    beams: [],
    levels: { staged: 0.42, playing: 0.3, paused: 0.55 },
  };
}

// ── 1번가 갤러리 ────────────────────────────────────────────
function gallerySpec(ctx: RoomCtx): Spec {
  const scene = new THREE.Scene();
  const R = roomMats(ctx);
  const b = new Batch(R.mats);
  const S = { w: 3.2, h: 1.8, cx: 0, cy: 1.62, z: -7.83 };
  const H = 4.4;
  b.put('wallWhite', box(14.6, H, 0.2), at(0, H / 2, -8.05));
  b.put('wallWhite', box(14.6, H, 0.2), at(0, H / 2, 7.1));
  for (const s of [-1, 1]) b.put('wallWhite', box(0.2, H, 15.4), at(s * 7.3, H / 2, -0.5));
  b.put('wallWhite', panel(14.6, 15.4).rotateX(Math.PI / 2), at(0, H, -0.5));
  b.put('polished', panel(14.6, 15.4, [2.4, 1.2]).rotateX(-Math.PI / 2), at(0, 0.002, -0.5));
  // 걸레받이(벽 밑 그림자 홈)
  b.put('frameBlack', box(14.4, 0.06, 0.02), at(0, 0.03, -7.94));
  for (const s of [-1, 1]) b.put('frameBlack', box(0.02, 0.06, 15.2), at(s * 7.19, 0.03, -0.5));
  // 본 작품 액자: 흰 매트, 얇은 검은 틀, 명판
  const fw = S.w + 0.56,
    fh = S.h + 0.56;
  b.put('mat', box(fw, fh, 0.04), at(S.cx, S.cy, S.z - 0.03));
  for (const [w, h, x, y] of [
    [fw + 0.08, 0.04, 0, fh / 2 + 0.02],
    [fw + 0.08, 0.04, 0, -fh / 2 - 0.02],
    [0.04, fh, -fw / 2 - 0.02, 0],
    [0.04, fh, fw / 2 + 0.02, 0],
  ])
    b.put('frameBlack', box(w, h, 0.07), at(S.cx + x, S.cy + y, S.z - 0.02));
  if (ctx.label) {
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.28), new THREE.MeshStandardMaterial({ map: ctx.label, roughness: 0.8 }));
    lm.position.set(S.cx + fw / 2 + 0.5, 1.28, -7.93);
    scene.add(lm);
  }
  // 옆벽: 같은 전시의 다른 작품(세로 2:3), 매트와 틀
  (ctx.prints ?? []).slice(0, 4).forEach((t, i) => {
    const s = i % 2 ? 1 : -1;
    const z = -3.6 + Math.floor(i / 2) * 3.6;
    const ry = -s * (Math.PI / 2);
    b.put('mat', box(1.14, 1.56, 0.04), at(s * 7.18, 1.62, z, ry));
    b.put('frameBlack', box(1.2, 1.62, 0.03), at(s * 7.19, 1.62, z, ry));
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.26), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    pm.applyMatrix4(at(s * 7.15, 1.62, z, ry));
    scene.add(pm);
    b.put('houseDown', glowQuad(1.8, 2.6, new THREE.Color('#fff0d8'), 0.5, false), at(s * 7.18, 2.6, z, ry));
  });
  // 트랙 조명: 레일 둘, 본 작품을 향한 등
  for (const x of [-2.2, 2.2]) b.put('steel', box(0.05, 0.04, 14), at(x, H - 0.05, -0.5));
  const spots: Dimmer[] = [];
  for (const x of [-2.2, 2.2]) {
    const head = new THREE.Vector3(x, H - 0.25, -5.2);
    b.put('steel', new THREE.CylinderGeometry(0.06, 0.08, 0.22, 12), new THREE.Matrix4().lookAt(head, new THREE.Vector3(0, S.cy, S.z), new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).setPosition(head));
    const sp = new THREE.SpotLight('#fff1dc', 0, 14, 0.36, 0.6, 1.4);
    sp.position.copy(head);
    sp.target.position.set(S.cx, S.cy, S.z);
    scene.add(sp, sp.target);
    spots.push(dimLight(sp, 30));
  }
  b.put('houseDown', glowQuad(5.2, 3.6, new THREE.Color('#fff0d8'), 0.42, false), at(S.cx, S.cy + 1.2, S.z - 0.005));
  // 벤치(앞쪽, 화면을 가리지 않는 높이)
  b.put('wood', box(1.9, 0.07, 0.46, [1, 1]), at(0, 0.45, -5.9));
  for (const x of [-0.75, 0.75]) b.put('concrete', box(0.12, 0.42, 0.4, [2.4, 1.2]), at(x, 0.21, -5.9));
  const hemi = new THREE.HemisphereLight('#ffffff', '#b8b0a4', 1);
  scene.add(hemi);
  b.build(scene);
  scene.environment = ctx.env;
  scene.environmentIntensity = 0.5;
  const sp = screenParts(scene, S, 2.5);
  return {
    scene,
    S,
    eyeAt: () => 1.62,
    zMax: 6.2,
    fill: [0.5, 0.86],
    entry: { pos: new THREE.Vector3(4.6, 1.62, 5.4), yaw: yawToward(-4.6, -13) },
    house: [...R.dims.house, { set: (k) => (hemi.intensity = 0.55 + 0.9 * k) }, ...spots.map((d) => ({ set: (k: number) => d.set(0.6 + 0.4 * k) }))],
    stage: [...R.dims.stage],
    ...sp,
    beams: [],
    levels: { staged: 0.8, playing: 0.75, paused: 0.9 },
  };
}

/** spot: seat는 감상실, 그 밖은 감상실 곁의 방(layout.ts의 Venue.sideRooms) */
export function buildRoom(id: VenueId, ctx: RoomCtx, spot: SpotId = 'seat'): Room | null {
  if (spot !== 'seat') return id === 'cinema' ? new Room(id, boothSpec(ctx), spot) : null;
  const spec = id === 'hall' ? hallSpec(ctx) : id === 'bar' ? barSpec(ctx) : id === 'cinema' ? cinemaSpec(ctx) : id === 'gallery' ? gallerySpec(ctx) : null;
  return spec ? new Room(id, spec) : null;
}
