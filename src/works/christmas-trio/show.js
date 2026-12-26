// 공연 한 편: 무대·악기·연주자를 모으고, 시각 t(초)의 모습을 그린다.
import * as T from 'three';
import { Band, Director, SHOTS, buildBass, buildBells, buildDrums, buildPiano, buildRoom, buildVibes, ease, mergeStill, mix, PI, ramp, vec } from './engine.js';
import { Screen2D, inRoom, scene2d } from './flat.js';
import { loadPeople } from './people.js';
import notes from './notes.json' with { type: 'json' };

/** 전체 길이(초). 마지막 잔향이 잦아드는 때까지 */
export const DURATION = 189.8;
export const SECTIONS = [[1, '도입'], [9, '주제'], [25, '베이스 솔로'], [33, '주제'], [41, '피아노 솔로'], [57, '비브라폰 솔로'], [65, '세 사람이 함께'], [81, '고요한 밤']];
const beatTime = (b) => { const k = Math.min(notes.beats.length - 2, Math.max(0, Math.floor(b))); return mix(notes.beats[k], notes.beats[k + 1], b - k); };
/** 자동 연출의 컷이 바뀌는 시각(초) */
export const CUT_TIMES = SHOTS.map((s) => (s.b < 0 ? 0 : beatTime((s.b - 1) * 4)));
/** 시각 t의 마디(1~92) */
export const barAt = (t) => { let lo = 0, hi = notes.beats.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (notes.beats[m] <= t + 0.001) lo = m; else hi = m - 1; } return Math.min(92, Math.floor(lo / 4) + 1); };
/** 구간이 시작하는 시각(초) */
export const SECTION_TIMES = SECTIONS.map(([bar]) => (bar === 1 ? 0 : notes.beats[(bar - 1) * 4]));
export const VIEWS = {
  piano: { name: '피아노', at: [-2.5, 0.95, 0.1], from: [-1.55, 1.55, 1.55], fov: 34 },
  bass: { name: '베이스', at: [0.28, 1.18, -1.25], from: [0.66, 1.46, 1.35], fov: 36 },
  vibes: { name: '비브라폰', at: [1.92, 1.1, -0.15], from: [2.75, 1.62, 1.85], fov: 36 },
  drums: { name: '드럼', at: [1.42, 1.02, -2.2], from: [1.02, 1.5, -0.42], fov: 42 },
  bells: { name: '썰매방울', at: [-0.5, 1.28, -1.98], from: [-0.36, 1.48, 0.05], fov: 34 },
  all: { name: '전체', at: [-0.15, 1.06, -0.7], from: [-0.15, 1.85, 5.45], fov: 43 },
};
// 마디마다의 밝기: [피아노, 베이스, 비브라폰, 뒷줄, 네온, 전구]. 원본의 조명 대본 그대로다
const CUES = [[0, [0, 0, 0, 0.35, 0, 0.75]], [1.4, [0.25, 0.35, 1, 0.6, 0.55, 1]], [5, [0.75, 0.75, 0.95, 0.85, 1, 1]], [9, [1.1, 0.75, 0.85, 1, 1, 1]], [17, [1.05, 1, 0.75, 1, 1, 1]], [25, [0.3, 1.35, 0.4, 0.55, 0.8, 0.8]], [33, [1.1, 0.8, 1.05, 1, 1, 1]], [41, [1.35, 0.42, 0.22, 0.6, 0.7, 0.7]], [53, [1.3, 0.5, 0.5, 0.7, 0.8, 0.8]], [57, [0.36, 0.45, 1.35, 0.6, 0.75, 0.75]], [65, [1.25, 1.25, 1.25, 1.25, 1.15, 1.15]], [73, [1.2, 1.1, 1.15, 1.15, 1.1, 1.1]], [81, [0.8, 0.75, 1, 0.75, 0.9, 1.15]], [85, [0.9, 0.7, 0.6, 0.65, 0.8, 1.2]], [89, [0.55, 0.55, 0.75, 0.6, 0.7, 1.25]], [91, [0.34, 0.34, 0.38, 0.5, 0.55, 1.3]]];
const PLACES = { piano: [-2.42, 0.12, -PI / 2 + 0.1], bass: [0.3, -1.05, PI - 0.02], vibes: [1.98, 0.1, PI + 0.24], drums: [1.42, -2.02, PI + 0.16], bells: [-0.52, -1.98, PI + 0.06] };
const fromTan = (fov, k) => (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * k) * 180) / Math.PI;

export async function createShow(renderer, base, { samples = 4, still = false, onLoad } = {}) {
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  const [people, neon] = await Promise.all([
    loadPeople(base, { anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()), onLoad }),
    new T.TextureLoader().loadAsync(base + 'neon.webp').then((t) => ((t.colorSpace = T.SRGBColorSpace), t)),
  ]);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(35, 16 / 9, 0.08, 40), screen = new Screen2D(renderer, samples);
  scene.background = new T.Color('#1a0f22');
  const room = inRoom(() => buildRoom(neon));
  scene.add(room.group);
  const band = new Band(notes, { piano: buildPiano(), vibes: buildVibes(), bass: buildBass(), drums: buildDrums(), bells: buildBells(), P: people }), c = band.c;
  // 움직이지 않는 조각은 재질마다 하나로 합쳐 그리는 횟수를 줄인다
  mergeStill(c.piano.group, [...Object.values(c.piano.keys), ...Object.values(c.piano.dampers), ...c.piano.pedals]);
  mergeStill(c.vibes.group, [...Object.values(c.vibes.bars), c.vibes.pedal, band.mal.L, band.mal.R]);
  mergeStill(c.bass.group, c.bass.strings.map((s) => s.mesh));
  mergeStill(c.drums.group, [c.drums.ride, c.drums.crash, c.drums.hatT, c.drums.beater, c.drums.hatP, c.drums.kickP, c.drums.sticks.L, c.drums.sticks.R]);
  mergeStill(room.group, room.dyn);
  for (const k in PLACES) { const [x, z, yaw] = PLACES[k]; band.st[k].position.set(x, 0, z); band.st[k].rotation.y = yaw; scene.add(band.st[k]); }
  const director = new Director(band.beat, 189.3), gain = Object.fromEntries(people.map((p) => [p.name, p.gain]));
  const hits = [band.beat.time(284 + 1.645), band.beat.time(287)];

  /** 시각 t의 조명 대본 */
  const cue = (t) => {
    const bar = band.beat.at(t) / 4 + 1, on = (b, lead = 0.35) => ramp(b - lead, b + 0.05, bar);
    let v = CUES[0][1].slice();
    for (const [b, to] of CUES.slice(1)) { const k = on(b); v = v.map((x, i) => mix(x, to[i], k)); }
    let hit = 0;
    for (const h of hits) if (t >= h - 0.01) hit = Math.max(hit, Math.exp(-(t - h) / 0.16));
    return { spot: { piano: v[0] * (1 + hit * 0.9), bass: v[1] * (1 + hit * 0.9), vib: v[2] * (1 + hit * 0.9) }, amb: v[3] * (1 + hit * 0.5), neon: v[4], bulb: v[5], steam: 1 };
  };
  const lit = (v) => mix(0.8, 1, ease((v - 0.25) / 0.55));

  return {
    scene, camera, director,
    update(t) {
      const m = cue(t);
      band.update(t);
      room.update(t, band.beat.at(t), m);
      scene2d.pools.value.set(...[m.spot.piano, m.spot.bass, m.spot.vib].map((v) => ease((v - 0.25) / 0.6)));
      gain.pianist.value = lit(m.spot.piano);
      gain.bassist.value = lit(m.spot.bass);
      gain.vibist.value = lit(m.spot.vib);
      gain.drummer.value = gain.bells.value = lit(m.amb);
    },
    /** 자동 연출: 원본의 48컷. still이면 컷만 바꾸고 카메라는 움직이지 않는다 */
    direct(t, aspect) {
      let at = t;
      if (still) { const i = director.index(t), a = director.t0[i], b = director.t0[i + 1] ?? director.end; at = (a + b) / 2; }
      return director.pose(at, camera, aspect).i;
    },
    /** 악기별 시점. yaw·pitch는 끌어서 돌린 만큼 */
    look(name, aspect, yaw = 0, pitch = 0) {
      const v = VIEWS[name], at = vec(...v.at), d = vec(...v.from).sub(at), r = d.length();
      const a = Math.atan2(d.x, d.z) + yaw, b = Math.min(1.35, Math.max(-0.15, Math.asin(d.y / r) + pitch));
      camera.position.set(at.x + Math.sin(a) * Math.cos(b) * r, at.y + Math.sin(b) * r, at.z + Math.cos(a) * Math.cos(b) * r);
      camera.position.set(T.MathUtils.clamp(camera.position.x, -4.6, 4.6), T.MathUtils.clamp(camera.position.y, 0.2, 3.7), T.MathUtils.clamp(camera.position.z, -3, 8));
      camera.fov = Math.min(84, aspect < 1.7 ? fromTan(v.fov, Math.min(name === 'all' ? 2.4 : 1.45, 1.7 / aspect)) : v.fov);
      camera.aspect = aspect;
      camera.lookAt(at);
      camera.updateProjectionMatrix();
    },
    size: (w, h) => screen.size(w, h),
    render: (t) => screen.render(scene, camera, 1 - ramp(186.6, 189.3, t)),
    /**
     * 화면 밖에 있는 것까지 한 번 그려 재질과 그림을 모두 GPU에 올리고, 끝날 때까지 기다린다.
     * 그러지 않으면 인물이 처음 나올 때마다 화면이 멈추고 그동안 소리만 앞서간다.
     */
    warm() {
      const culled = [];
      scene.traverse((o) => { if (o.frustumCulled) culled.push(o); });
      for (const o of culled) o.frustumCulled = false;
      screen.render(scene, camera, 1);
      for (const o of culled) o.frustumCulled = true;
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    dispose() {
      screen.dispose();
      neon.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.skeleton?.dispose();
        for (const m of [o.material].flat()) if (m) { m.map?.dispose?.(); m.uniforms?.map?.value?.dispose?.(); m.dispose(); }
      });
    },
  };
}
