// 문화예술 거리(시제품): 거리 → 표지판 → 건물 앞 → 입장 → 감상 → 나오기.
// 거리는 three.js 장면이고, 누르고 읽는 것(표지판 팔, 포스터, 입장)은 장면 위에 정확히 겹친 버튼이다.
// 화면 낭독기와 키보드는 이 버튼들로 거리를 다닌다.
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/gowun-dodum/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './style.css';
import * as THREE from 'three';
import { categoryName, escape as e, runtimeText, works, type Work } from '../catalog';
import { loadWork } from '../works';
import { StreetScene, type PosterSpec } from './scene';
import { SIGNPOST, STREET, VENUES, venueById, venueOf, type Venue, type VenueId } from './layout';
import { fontsReady } from './signs';
import { VenueRoom } from './venue';
import { StreetSound } from './sound';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reducedQuery.matches;
const small = () => innerWidth < 900;
const portrait = () => innerWidth / innerHeight < 0.8;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// 작품 → 건물. 건물 안의 순서는 진열순.
const workVenue = (w: Work): VenueId => venueOf(w.category);
const worksAt = (id: VenueId) => works.filter((w) => workVenue(w) === id);
const bySlug = (slug: string | null) => works.find((w) => w.slug === slug);
/** 표지판 작품 판의 이름: 아티스트가 있으면 '아티스트 · 곡', 없으면 옆면 제목(짧고 서로 구별되는 이름) */
const plateLabel = (w: Work) => (w.artist ? `${w.title} · ${w.subtitle}` : w.spine);

// ── 화면 뼈대 ─────────────────────────────────────────────────
document.querySelector('#app')!.innerHTML = `
<main class="street" id="street" data-mode="loading" data-render="off" aria-labelledby="street-title">
  <canvas class="view" id="view" aria-hidden="true"></canvas>
  <h1 class="sr" id="street-title">오늘의 장면과 오늘의 무대 — 문화예술 거리</h1>
  <p class="sr" id="street-desc">해 진 뒤의 거리입니다. 표지판을 따라 공연장과 극장으로 갈 수 있습니다. 위아래 방향키로 거리를 걷습니다.</p>
  <nav class="spots spots-sign" id="sign" aria-label="표지판">
    ${VENUES.map(
      (v) => `<div class="sign-arm" data-venue="${v.id}">
        <button class="spot arm" data-go="${v.id}"><span class="sr">${v.name} · ${v.sign} (${v.kind})로 가기</span></button>
        <ul class="plates">${worksAt(v.id)
          .map((w) => `<li><button class="spot plate" data-go="${v.id}" data-work="${w.slug}"><span class="sr">${e(plateLabel(w))} — ${v.sign}에서 보기</span></button></li>`)
          .join('')}</ul>
      </div>`,
    ).join('')}
  </nav>
  <div class="spots spots-venue" id="venues">
    ${VENUES.map(
      (v) => `<button class="spot facade" data-go="${v.id}" aria-describedby="tag-${v.id}"><span class="sr">${v.name} · ${v.sign} 앞으로 가기</span></button>
      <span class="tag" id="tag-${v.id}" data-venue="${v.id}" aria-hidden="true"><b>${v.name}</b><small>${v.sign} · ${v.kind}</small></span>`,
    ).join('')}
  </div>
  <section class="front" id="front" aria-labelledby="front-title" hidden>
    <h2 class="sr" id="front-title"></h2>
    <div class="spots" id="poster-spots" role="group" aria-label="포스터"></div>
    <button class="spot door" id="door"><span class="sr">입장</span></button>
    <article class="bill" id="bill" aria-live="polite"></article>
    <button class="back" id="back"><span aria-hidden="true">←</span> 거리로</button>
  </section>
  <div class="hud" aria-hidden="false">
    <span class="mark">오늘의 장면 <i>&amp;</i> 오늘의 무대</span>
    <button class="sound" id="sound" aria-pressed="true">소리</button>
  </div>
  <p class="hint" id="hint" aria-hidden="true">${matchMedia('(pointer: coarse)').matches ? '<span class="k">위로 밀어</span> 걷기 · 표지판을 누르면 그쪽으로 갑니다' : '<span class="k">↑↓</span> 또는 스크롤로 걷기 · 표지판을 누르면 그쪽으로 갑니다'}</p>
  <div class="curtain" id="curtain" aria-hidden="true"></div>
  <div class="loading" id="loading" role="status"><span>거리에 불을 켜는 중</span><i></i></div>
  <p class="sr" id="announce" aria-live="polite" aria-atomic="true"></p>
</main>
<section class="venue" id="venue" hidden></section>`;

const root = $('#street');
const view = $<HTMLCanvasElement>('#view');
const front = $('#front');
const bill = $('#bill');
const posterSpots = $('#poster-spots');
const door = $<HTMLButtonElement>('#door');
const curtain = $('#curtain');
const announceEl = $('#announce');
const announce = (t: string) => {
  announceEl.textContent = '';
  requestAnimationFrame(() => (announceEl.textContent = t));
};
const setMode = (m: Mode) => {
  mode = m;
  root.dataset.mode = m;
};

type Mode = 'loading' | 'street' | 'travel' | 'front' | 'venue';
let mode: Mode = 'loading';
let scene: StreetScene;
const sound = new StreetSound();
const room = new VenueRoom($('#venue'), { reduced, onExit: () => leaveVenue() });

// 카메라 받침: 거리 가운데에 서서 -z를 바라본다(yaw +는 왼쪽)
const startZ = () => SIGNPOST.z + (portrait() ? 7.8 : 7.4);
/** 세로 화면에서는 표지판 두 팔이 다 들어오도록 기둥 쪽으로 비켜 선다 */
const startX = () => (portrait() ? SIGNPOST.x : 0);
const rig = { x: startX(), y: STREET.eye, z: startZ(), yaw: 0, pitch: 0.11, v: 0, bob: 0 };
const look = { x: 0, y: 0, tx: 0, ty: 0 };
let at: Venue | null = null; // 지금 서 있는 건물 앞
let chosen: Work | null = null; // 고른 포스터

// ── 시작 ─────────────────────────────────────────────────────
async function boot() {
  const loader = new THREE.TextureLoader();
  const tex = (url: string) =>
    new Promise<THREE.Texture>((ok, no) =>
      loader.load(
        url,
        (t) => {
          t.colorSpace = THREE.NoColorSpace;
          ok(t);
        },
        undefined,
        no,
      ),
    );
  const [sky, flow, strokes] = await Promise.all([tex(small() ? '/street/sky-s.webp' : '/street/sky.webp'), tex('/street/flow.png'), tex('/street/strokes.png'), fontsReady()]);
  sky.wrapS = THREE.RepeatWrapping;
  sky.anisotropy = 4;
  flow.generateMipmaps = false;
  flow.minFilter = THREE.LinearFilter;
  strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
  strokes.anisotropy = 4;
  const posters: PosterSpec[] = works.map((w) => ({ slug: w.slug, venue: workVenue(w), cover: w.cover, label: plateLabel(w), title: w.title }));
  scene = new StreetScene(view, { sky, flow, strokes }, posters, {
    dpr: Math.min(devicePixelRatio || 1, small() ? 1.25 : 1.5),
    antialias: !small(),
  });
  scene.build();
  scene.setMotion(!reduced());
  resize();
  // 주소에서 시작 위치를 읽는다: ?at=hall&work=kenny-g
  const q = new URLSearchParams(location.search);
  const v = venueById(q.get('at'));
  // 감상 중 주소(&in=1)로 새로 들어오면 건물 앞에서 다시 입장을 받는다(소리는 제스처가 있어야 난다)
  if (q.has('in')) {
    q.delete('in');
    history.replaceState({}, '', '/street' + (q.size ? '?' + q : ''));
  }
  if (v) {
    const w = bySlug(q.get('work'));
    standAt(v, w && workVenue(w) === v.id ? w : worksAt(v.id)[0]);
    setMode('front');
    showFront();
  } else setMode('street');
  frame(performance.now());
  start();
  $('#loading').classList.add('done');
  setTimeout(() => $('#loading').remove(), 900);
  root.dataset.ready = '1';
}

// ── 그리기 ───────────────────────────────────────────────────
let raf = 0;
let last = 0;
function start() {
  if (raf || mode === 'venue') return;
  last = performance.now();
  root.dataset.render = 'on';
  const step = (now: number) => {
    raf = requestAnimationFrame(step);
    frame(now);
  };
  raf = requestAnimationFrame(step);
}
function stop() {
  cancelAnimationFrame(raf);
  raf = 0;
  root.dataset.render = 'off';
}
document.addEventListener('visibilitychange', () => (document.hidden ? stop() : mode !== 'venue' && mode !== 'loading' && start()));

const keys = new Set<string>();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  if (mode === 'street') walk(dt);
  if (mode === 'travel') travelStep(now);
  // 시선: 포인터를 따라 조금
  look.x += (look.tx - look.x) * Math.min(1, dt * 4);
  look.y += (look.ty - look.y) * Math.min(1, dt * 4);
  const cam = scene.camera;
  const sway = reduced() ? 0 : Math.sin(rig.bob) * 0.035;
  cam.position.set(rig.x + sway, rig.y + (reduced() ? 0 : Math.abs(Math.cos(rig.bob)) * 0.045), rig.z);
  cam.rotation.set(rig.pitch + look.y, rig.yaw + look.x, 0, 'YXZ');
  cam.updateMatrixWorld();
  scene.update(now / 1000);
  scene.render();
  place();
  sound.update(cam.position, rig.yaw, Math.abs(rig.v));
  root.dataset.z = rig.z.toFixed(1);
}

// ── 걷기 ─────────────────────────────────────────────────────
function walk(dt: number) {
  const fwd = keys.has('ArrowUp') || keys.has('w') || keys.has('W');
  const backKey = keys.has('ArrowDown') || keys.has('s') || keys.has('S');
  if (fwd) rig.v = Math.max(rig.v - dt * 14, -6.5);
  if (backKey) rig.v = Math.min(rig.v + dt * 14, 6.5);
  if (!fwd && !backKey) rig.v *= Math.exp(-dt * (dragging ? 8 : 3.2));
  if (Math.abs(rig.v) < 0.02) rig.v = 0;
  // 끄는 동안에는 손가락이 위치를 정하고, 놓으면 남은 속도로 미끄러진다
  if (!dragging) rig.z = clamp(rig.z + rig.v * dt, STREET.end, startZ());
  if ((rig.z === STREET.end && rig.v < 0) || (rig.z === startZ() && rig.v > 0)) rig.v = 0;
  // 표지판을 지나면 길 가운데로 천천히 돌아오고, 고개도 앞으로
  const tx = lerp(0, startX(), clamp((rig.z - SIGNPOST.z) / (startZ() - SIGNPOST.z), 0, 1));
  rig.x += (tx - rig.x) * Math.min(1, dt * 2);
  rig.yaw += (0 - rig.yaw) * Math.min(1, dt * 3);
  rig.pitch += (0.11 - rig.pitch) * Math.min(1, dt * 3);
  const speed = Math.abs(rig.v);
  if (speed > 0.15) {
    const before = Math.floor(rig.bob / Math.PI);
    rig.bob += speed * dt * 1.9;
    if (Math.floor(rig.bob / Math.PI) !== before) sound.step(speed);
  }
  if (speed > 0.3) $('#hint').classList.add('gone');
}
let dragging = false;
addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement) return;
  if (mode === 'venue') return;
  sound.wake();
  if (mode === 'street' && ['ArrowUp', 'ArrowDown', 'w', 's', 'W', 'S'].includes(ev.key)) {
    keys.add(ev.key);
    ev.preventDefault();
  }
  if (mode === 'front') {
    if (ev.key === 'Escape' || ev.key === 'Backspace') {
      ev.preventDefault();
      leaveFront();
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      const list = worksAt(at!.id);
      if (list.length > 1 && chosen) {
        // 화면 왼쪽·오른쪽 기준으로 포스터를 고른다(공연장은 목록 순서가 화면 왼쪽에서 오른쪽)
        const i = list.indexOf(chosen);
        const dir = (ev.key === 'ArrowRight' ? 1 : -1) * (at!.side < 0 ? 1 : -1);
        choose(list[(i + dir + list.length) % list.length], true);
      }
    }
  }
});
addEventListener('keyup', (ev) => keys.delete(ev.key));
addEventListener('blur', () => keys.clear());
view.addEventListener(
  'wheel',
  (ev) => {
    if (mode !== 'street') return;
    ev.preventDefault();
    const d = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    rig.v = clamp(rig.v - d * 0.012, -8, 8);
  },
  { passive: false },
);
// 끌기·밀기: 위로 밀면 앞으로
let drag: { id: number; y: number; z: number; t: number; vy: number } | null = null;
view.addEventListener('pointerdown', (ev) => {
  sound.wake();
  if (mode !== 'street') return;
  drag = { id: ev.pointerId, y: ev.clientY, z: rig.z, t: performance.now(), vy: 0 };
  dragging = true;
  view.setPointerCapture(ev.pointerId);
});
view.addEventListener('pointermove', (ev) => {
  if (ev.pointerType === 'mouse' && !drag) {
    look.tx = -(ev.clientX / innerWidth - 0.5) * 0.14;
    look.ty = -(ev.clientY / innerHeight - 0.5) * 0.07;
  }
  if (!drag || drag.id !== ev.pointerId || mode !== 'street') return;
  const now = performance.now();
  const dy = ev.clientY - drag.y;
  const k = 22 / innerHeight;
  const nz = clamp(drag.z + dy * k, STREET.end, startZ());
  const dtt = Math.max(1, now - drag.t) / 1000;
  rig.v = (nz - rig.z) / dtt;
  rig.v = clamp(rig.v, -9, 9);
  rig.z = nz;
  drag.t = now;
  drag.z = nz;
  drag.y = ev.clientY;
});
const endDrag = () => {
  drag = null;
  dragging = false;
};
view.addEventListener('pointerup', endDrag);
view.addEventListener('pointercancel', endDrag);
view.addEventListener('pointerleave', () => {
  look.tx = look.ty = 0;
});

// ── 건물로 가기 ──────────────────────────────────────────────
interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}
let travel: { from: Pose; to: Pose; t0: number; dur: number; turn: number; done: () => void } | null = null;
/** 건물 앞에서 설 자리와 고개.
 *  정면의 볼거리(바닥에서 간판 꼭대기까지)가 아래쪽 프로그램 카드에 가리지 않고 그 위 화면에 들어오도록,
 *  필요하면 맞은편으로 더 물러서고 고개 각도를 맞춘다. */
function frontPose(v: Venue, w: Work | null): Pose {
  const wallX = v.side * STREET.facade;
  const t = Math.tan((scene.camera.fov * Math.PI) / 360);
  const cardPx = innerWidth <= 640 ? Math.min(400, innerHeight * 0.48) : Math.min(300, innerHeight * 0.36);
  const top = 0.06,
    bottom = 1 - cardPx / innerHeight - 0.02; // 화면 위에서부터의 비율
  const bTop = Math.atan((1 - 2 * top) * t),
    bBot = Math.atan((1 - 2 * bottom) * t);
  const [y0, y1] = v.band;
  let across = v.look.across,
    a0 = 0,
    a1 = 0;
  for (; ; across += 0.25) {
    const d = Math.abs(wallX + v.side * across) + 0.5;
    a0 = Math.atan2(y0 - STREET.eye, d);
    a1 = Math.atan2(y1 - STREET.eye, d);
    if (a1 - a0 <= bTop - bBot || across >= STREET.facade - 0.7) break;
  }
  const spec = w ? v.posters[worksAt(v.id).indexOf(w)] : null;
  const pz = spec ? v.z + spec.dz : v.z;
  const z = lerp(v.z, pz, portrait() ? 0.85 : 0.2);
  return { x: -v.side * across, z, yaw: v.side < 0 ? Math.PI / 2 : -Math.PI / 2, pitch: (a0 + a1) / 2 - (bTop + bBot) / 2 };
}
function goTo(to: Pose, done: () => void) {
  const from = { x: rig.x, z: rig.z, yaw: rig.yaw, pitch: rig.pitch };
  // 짧은 쪽으로 돈다
  while (to.yaw - from.yaw > Math.PI) to.yaw -= Math.PI * 2;
  while (to.yaw - from.yaw < -Math.PI) to.yaw += Math.PI * 2;
  if (reduced()) {
    curtainFlash(() => {
      Object.assign(rig, { x: to.x, z: to.z, yaw: to.yaw, pitch: to.pitch, v: 0 });
      done();
    });
    return;
  }
  const dz = Math.abs(to.z - from.z);
  const turn = Math.abs(to.yaw - from.yaw) > 0.3 ? 1 : 0;
  const dur = clamp(dz / 10, 0.6, 3.4) * 1000 + turn * 900;
  travel = { from, to, t0: performance.now(), dur, turn, done };
  setMode('travel');
}
function travelStep(now: number) {
  if (!travel) return;
  const { from, to, t0, dur, turn } = travel;
  const p = clamp((now - t0) / dur, 0, 1);
  const walkEnd = turn ? 0.78 : 1;
  const pz = ease(p / walkEnd);
  const prevZ = rig.z;
  rig.z = lerp(from.z, to.z, pz);
  const pt = ease((p - walkEnd * 0.62) / (1 - walkEnd * 0.62));
  rig.yaw = lerp(from.yaw, to.yaw, turn ? pt : ease(p));
  rig.x = lerp(from.x, to.x, turn ? pt : ease(p));
  rig.pitch = lerp(from.pitch, to.pitch, turn ? pt : ease(p));
  const speed = Math.abs(rig.z - prevZ) / 0.016;
  rig.v = 0;
  if (speed > 0.3) {
    const before = Math.floor(rig.bob / Math.PI);
    rig.bob += Math.min(speed, 8) * 0.016 * 1.9;
    if (Math.floor(rig.bob / Math.PI) !== before) sound.step(Math.min(speed, 6));
  }
  if (p >= 1) {
    const d = travel.done;
    travel = null;
    rig.bob = 0;
    d();
  }
}
function curtainFlash(mid: () => void) {
  curtain.classList.add('on');
  setTimeout(() => {
    mid();
    requestAnimationFrame(() => curtain.classList.remove('on'));
  }, 160);
}
function standAt(v: Venue, w: Work | null) {
  at = v;
  chosen = w;
  const p = frontPose(v, w);
  Object.assign(rig, { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, v: 0 });
}

/** 표지판·건물에서 고른 곳으로 걸어간다 */
function go(id: VenueId, slug?: string, push = true) {
  const v = venueById(id)!;
  const w = bySlug(slug ?? null) ?? worksAt(v.id)[0];
  if (mode === 'travel' || mode === 'venue') return;
  sound.wake();
  at = v;
  chosen = w;
  if (push) history.pushState({ street: 'front' }, '', frontUrl(v, w));
  announce(`${v.name} ${v.sign}으로 걸어갑니다`);
  hideFront();
  goTo(frontPose(v, w), () => {
    setMode('front');
    showFront(true);
  });
}
const frontUrl = (v: Venue, w: Work | null) => `/street?at=${v.id}${w ? `&work=${w.slug}` : ''}`;

// ── 건물 앞 ──────────────────────────────────────────────────
function showFront(focus = false) {
  if (!at) return;
  front.hidden = false;
  root.dataset.at = at.id;
  $('#front-title').textContent = `${at.name} · ${at.sign} 앞`;
  const list = worksAt(at.id);
  posterSpots.innerHTML = list
    .map(
      (w) =>
        `<button class="spot poster" data-work="${w.slug}" aria-pressed="${w === chosen}"><span class="sr">포스터: ${e(w.title)}, ${categoryName(w)}, ${runtimeText(w.runtime)}</span><span class="edge-label" aria-hidden="true">${e(w.title)}</span></button>`,
    )
    .join('');
  door.querySelector('.sr')!.textContent = `${at.sign}에 입장해 ${chosen?.title ?? ''} 보기`;
  renderBill();
  place();
  if (chosen) void loadWork(chosen.slug).catch(() => {});
  if (focus) (posterSpots.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? door).focus({ preventScroll: true });
  announce(`${at.name} ${at.sign} 앞입니다. ${chosen ? chosen.title + ' 포스터를 보고 있습니다.' : ''}`);
}
function hideFront() {
  front.hidden = true;
  delete root.dataset.at;
}
function choose(w: Work, focus = false) {
  if (!at) return;
  chosen = w;
  history.replaceState(history.state, '', frontUrl(at, w));
  posterSpots.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.work === w.slug)));
  door.querySelector('.sr')!.textContent = `${at.sign}에 입장해 ${w.title} 보기`;
  renderBill();
  void loadWork(w.slug).catch(() => {});
  if (portrait()) goTo(frontPose(at, w), () => setMode('front'));
  if (focus) posterSpots.querySelector<HTMLButtonElement>(`[data-work="${w.slug}"]`)?.focus({ preventScroll: true });
}
function renderBill() {
  const w = chosen;
  if (!w || !at) {
    bill.innerHTML = '';
    return;
  }
  bill.dataset.side = at.side < 0 ? 'right' : 'left';
  bill.innerHTML = `
    <p class="bill-kicker">${e(at.name)} · ${e(categoryName(w))}</p>
    <h3 class="bill-title">${e(w.title)}</h3>
    <p class="bill-sub" lang="en">${e(w.subtitle)}</p>
    <p class="bill-line">“${e(w.backline)}”</p>
    <p class="bill-desc">${e(w.description)}</p>
    <dl class="bill-meta">
      <div><dt>상영 시간</dt><dd>${runtimeText(w.runtime)}</dd></div>
      <div><dt>${w.artist ? '아티스트' : '원작'}</dt><dd>${e(w.artist || w.sourceTitle)}</dd></div>
    </dl>
    <button class="enter" id="enter">입장<span aria-hidden="true"> →</span></button>
    <p class="bill-fine">${e(w.credits)} · <a href="${e(w.originalUrl)}" target="_blank" rel="noopener noreferrer">원본 서비스 ↗</a></p>`;
  $<HTMLButtonElement>('#enter').onclick = () => enter();
}
posterSpots.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-work]');
  const w = b && bySlug(b.dataset.work!);
  if (w) choose(w);
});
door.onclick = () => enter();
$('#back').onclick = () => leaveFront();
function leaveFront() {
  if (mode !== 'front' || !at) return;
  if (history.state?.street === 'front') history.back();
  else {
    history.replaceState({}, '', '/street');
    backToStreet();
  }
}
function backToStreet() {
  const v = at;
  hideFront();
  at = null;
  if (!v) return setMode('street');
  goTo({ x: 0, z: clamp(v.z + 7, STREET.end, startZ()), yaw: 0, pitch: 0.11 }, () => {
    setMode('street');
    root.querySelector<HTMLButtonElement>(`.facade[data-go="${v.id}"]`)?.focus({ preventScroll: true });
  });
}

// ── 입장과 감상 ──────────────────────────────────────────────
function enter() {
  if (!at || !chosen || mode !== 'front') return;
  const v = at,
    w = chosen;
  sound.wake();
  sound.door();
  setMode('venue');
  history.pushState({ street: 'venue' }, '', frontUrl(v, w) + '&in=1');
  // 제스처 안에서 바로 연다(작품 소리·녹음 재생 잠금 해제)
  room.open(w, v);
  root.classList.add('inside');
  curtain.classList.add('on');
  // 문 너머가 어두워지면 거리는 그리기를 멈춘다(그 사이 나왔으면 그대로 둔다)
  setTimeout(() => {
    if (mode !== 'venue') return;
    stop();
    sound.pause(true);
  }, reduced() ? 0 : 650);
}
function leaveVenue(fromHistory = false) {
  if (mode !== 'venue') return;
  room.close();
  sound.pause(false);
  root.classList.remove('inside');
  setMode('front');
  start();
  requestAnimationFrame(() => curtain.classList.remove('on'));
  if (!fromHistory && history.state?.street === 'venue') history.back();
  else if (!fromHistory && at) history.replaceState({ street: 'front' }, '', frontUrl(at, chosen));
  posterSpots.querySelector<HTMLButtonElement>(`[data-work="${chosen?.slug}"]`)?.focus({ preventScroll: true });
}
addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search);
  if (mode === 'venue') {
    leaveVenue(true);
    return;
  }
  const v = venueById(q.get('at'));
  if (!v && (mode === 'front' || mode === 'travel')) {
    travel = null;
    backToStreet();
  } else if (v && mode === 'street') go(v.id, q.get('work') ?? undefined, false);
});

// ── 장면 위 버튼 맞추기 ──────────────────────────────────────
function put(el: HTMLElement, r: { x: number; y: number; w: number; h: number } | null, pad = 0) {
  if (!r || r.w < 6 || r.h < 4 || r.x > innerWidth || r.y > innerHeight || r.x + r.w < 0 || r.y + r.h < 0) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.style.transform = `translate(${(r.x - pad).toFixed(1)}px, ${(r.y - pad).toFixed(1)}px)`;
  el.style.width = `${(r.w + pad * 2).toFixed(1)}px`;
  el.style.height = `${(r.h + pad * 2).toFixed(1)}px`;
}
function place() {
  if (!scene) return;
  const W = innerWidth,
    H = innerHeight;
  const A = scene.anchors;
  const streetish = mode === 'street';
  const signNear = streetish && rig.z > SIGNPOST.z + 0.6 && rig.z - SIGNPOST.z < 24;
  root.querySelectorAll<HTMLElement>('.sign-arm').forEach((arm) => {
    const id = arm.dataset.venue as VenueId;
    const btn = arm.querySelector<HTMLElement>('.arm')!;
    put(btn, signNear ? scene.project(A.arms.get(id)!, W, H) : null, 4);
    arm.querySelectorAll<HTMLElement>('.plate').forEach((p) => put(p, signNear ? scene.project(A.plates.get(p.dataset.work!)!, W, H) : null, 3));
  });
  for (const v of VENUES) {
    const btn = root.querySelector<HTMLElement>(`.facade[data-go="${v.id}"]`)!;
    const tag = root.querySelector<HTMLElement>(`.tag[data-venue="${v.id}"]`)!;
    const ahead = rig.z - v.z;
    const near = streetish && ahead > -2 && ahead < 46;
    const r = near ? scene.project(A.facades.get(v.id)!, W, H) : null;
    put(btn, r);
    const d = near ? scene.project(A.doors.get(v.id)!, W, H) : null;
    if (d && r && !btn.hidden) {
      tag.hidden = false;
      tag.style.transform = `translate(${(d.x + d.w / 2).toFixed(1)}px, ${(d.y - 8).toFixed(1)}px) translate(-50%, -100%)`;
      tag.style.opacity = String(clamp((46 - ahead) / 14, 0, 1));
    } else tag.hidden = true;
  }
  if (mode === 'front' && at) {
    const docked = { left: 0, right: 0 };
    posterSpots.querySelectorAll<HTMLElement>('.poster').forEach((p) => {
      const r = scene.project(A.posters.get(p.dataset.work!)!, W, H);
      // 좁은 화면에서 화면 밖에 걸린 포스터는 가장자리에 이름표로 붙인다(눌러서 그쪽으로). 여럿이면 아래로 쌓는다
      if (r && (r.x + r.w < 12 || r.x > W - 12)) {
        const side = r.x > W / 2 ? 'right' : 'left';
        const y = Math.round(H * 0.22) + docked[side]++ * 50;
        p.hidden = false;
        p.classList.add('edge');
        p.dataset.edge = side;
        p.style.width = p.style.height = '';
        p.style.transform = `translate(${side === 'right' ? 'calc(' + W + 'px - 100% - 10px)' : '10px'}, ${y}px)`;
      } else {
        p.classList.remove('edge');
        put(p, r, 6);
      }
    });
    put(door, scene.project(A.doors.get(at.id)!, W, H), 4);
  }
}
root.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-go]');
  if (!b || mode !== 'street') return;
  go(b.dataset.go as VenueId, b.dataset.work);
});
// 키보드로 표지판·건물 버튼에 초점이 가면, 화면 밖에 있더라도 그 버튼이 보이게 걷는다
root.addEventListener('focusin', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('.spots-sign button, .facade');
  if (!b || mode !== 'street') return;
  if (b.closest('.spots-sign')) {
    if (rig.z < SIGNPOST.z + 1 || rig.z > startZ() + 0.1) Object.assign(rig, { z: startZ(), x: startX(), v: 0 });
  } else {
    const v = venueById(b.dataset.go)!;
    if (rig.z - v.z > 40 || rig.z < v.z - 1) rig.z = clamp(v.z + 16, STREET.end, startZ());
  }
  place();
});

// ── 소리 스위치 ──────────────────────────────────────────────
const soundBtn = $<HTMLButtonElement>('#sound');
const syncSound = () => {
  soundBtn.setAttribute('aria-pressed', String(sound.enabled));
  soundBtn.textContent = sound.enabled ? '소리 켜짐' : '소리 꺼짐';
};
soundBtn.onclick = () => {
  sound.wake();
  sound.toggle();
  syncSound();
};
syncSound();

// ── 크기 ─────────────────────────────────────────────────────
function resize() {
  if (!scene) return;
  scene.resize(innerWidth, innerHeight);
  if (mode === 'front' && at) standAt(at, chosen);
  if (mode === 'street') rig.z = Math.min(rig.z, startZ());
  if (mode === 'street' && rig.z >= startZ() - 0.01) rig.x = startX();
  place();
}
addEventListener('resize', resize);
reducedQuery.addEventListener('change', () => scene?.setMotion(!reduced()));

boot().catch((err) => {
  console.error(err);
  $('#loading').innerHTML = '<span>거리를 불러오지 못했습니다. 새로고침해 주세요.</span>';
});
