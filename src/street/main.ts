// 아트스트리트: 안내판(들머리·건물 앞·광장) → 걸어서 둘러보기 → 건물 앞(포스터·명판·문) → 입장 → 감상 → 나오기.
// 거리는 three.js 장면이다. 끌면 둘러보고, 짧게 누른 바닥으로 걸어가고, 방향키로 바라보는 쪽을 걷는다.
// 누를 수 있는 것(안내판의 줄, 포스터, 명판의 원본 링크, 문)은 장면 위에 정확히 겹친 투명한 버튼이라
// 화면 낭독기와 키보드도 같은 길로 다닌다. 사람의 말풍선도 거리 안 인물의 머리 위에 둔다.
// 글꼴·스타일과 불 켜는 막은 진입점(entry.ts)이 먼저 받아 띄운다.
import { clock, coverSource, escape as e, runtimeText, works as catalogWorks, type Work } from '../catalog';
import { hasPlayer, loadWork } from '../works';
import { StreetWorld, type ScreenRect } from './world';
import { gacha } from './gacha';
import { GACHA, GACHA_POSE, BAR_BOARD_POSE, CABINETS, CABINET_PATH, CABINET_PLAY_PATH, CABINET_POSE, CABINET_POSES, EYE, SIGN, SIGNS, SHORTS_POSTERS, START, VENUES, assignVenueWorks, directoryEntries, facingYaw, inFrontOfBarBoard, inspectPose, isCabinetPath, newest, onFacade, overviewPose, placeUrl, reach, readPlace, readSpot, ro, route, signFront, signNormal, sightBlocked, slide, spotName, standWorks, venueById, venueOf, walkable, yawToward, type SpotId, type Venue, type VenueId } from './layout';
import { SIGN_MAP_ASPECT, drawSignMap } from './labels';
import { ScenePicker } from './scene-picker';
import { LOBBY_SECONDS } from './lobby';
import { VenueRoom, preloadGame, type StartAt } from './venue';
import { parseSceneTime, resumeAt, sceneStart } from '../player/resume';
import { HOLDEM } from '../games/holdem/meta';
import { StreetSound } from './sound';
import { setBehindGlass, wake } from '../room/sound';
import { lastStamp, watchedMap, watchedText } from '../room/rental';
import { CORNER, ghostSeen } from './ghost';
import { loading } from './loading';
import { arrivedAtStreet, exitToStreet, pushPlay, streetPageChanged } from './play-history';
import { streetCanvas as view } from './entry';
import { program, type Choice } from './program';
import { icon } from './marquees';
import { perf } from './perf';
import { StreetSpeech, speechLines, speechPreview } from './speech';
import type { Quad } from './district';
import type { Matrix4 } from 'three';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reducedQuery.matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const small = () => Math.min(innerWidth, innerHeight) < 700;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const HALL_CHANNEL = 'https://www.youtube.com/@88thStPianoHall';
const SHORTS_CHANNEL = 'https://www.youtube.com/@SmallSceneBigHistory/shorts';

// 테스트 전용 작품 주입(넘침 규칙 검증). 일반 방문에서는 빈 배열이다.
const extraWorks = (window as unknown as { __sceneStageExtraWorks?: Work[] }).__sceneStageExtraWorks ?? [];
const works = extraWorks.length ? [...catalogWorks, ...extraWorks] : catalogWorks;

const workVenue = (w: Work): VenueId => venueOf(w);
const worksAt = (id: VenueId) => works.filter((w) => workVenue(w) === id);
const bySlug = (slug: string | null | undefined) => works.find((w) => w.slug === slug);
const venueAssignment = new Map(VENUES.map((v) => [v.id, assignVenueWorks(v, worksAt(v.id))]));
const barChalk = venueAssignment.get('bar')!.chalk;
const barChalkSet = new Set(barChalk.map((w) => w.slug));
const posterSlot = (v: Venue, w: Work) => {
  const i = venueAssignment.get(v.id)!.wall.indexOf(w);
  return i >= 0 ? v.posters[i] : undefined;
};
const defaultWork = (v: Venue) => venueAssignment.get(v.id)!.wall[0] ?? worksAt(v.id)[0] ?? null;
/** 따로 내건 것(world.ts와 같은 규칙): 88번가 피아노홀·12번가 재즈바 입간판 둘씩(골라 둔 곡), 극장 차양 위 큰 포스터 둘(가장 최근에 오른 두 편) */
const FEATURES = [
  ...standWorks('hall', worksAt('hall')).map((w, i) => ({ key: `stand:${i}`, w, v: 'hall' as VenueId })),
  ...standWorks('bar', worksAt('bar')).map((w, i) => ({ key: `bar-stand:${i}`, w, v: 'bar' as VenueId })),
  ...newest(worksAt('cinema'), 2).map((w, i) => ({ key: `bill:${i}`, w, v: 'cinema' as VenueId })),
];
/** 안내판 작품 줄의 이름: 아티스트가 있으면 '아티스트 · 곡', 없으면 옆면 제목 */
const plateLabel = (w: Work) => (w.artist ? `${w.title} · ${w.subtitle}` : w.spine);
/** 브라우저 대여 카드(ss-rental)에서 읽은 끝까지 본 작품 기록(slug → 마지막 관람 날짜 ISO) */
const watched = watchedMap();
const watchedNote = (slug: string) => {
  const iso = watched.get(slug);
  return iso ? watchedText(iso) : null;
};

// ── 화면 뼈대 ─────────────────────────────────────────────────
document.querySelector('#app')!.innerHTML = `
<main class="street" id="street" tabindex="-1" data-mode="loading" data-render="off" inert aria-labelledby="street-title" aria-describedby="street-desc">
  <h1 class="sr" id="street-title">아트스트리트 — 피아노홀·재즈바·극장·카드룸·갤러리</h1>
  <p class="sr" id="street-desc">다섯 거리가 만나는 <span id="street-hour"></span> 광장입니다. 안내판에서 ${VENUES.map((v) => v.name).join(', ')} 또는 작품을 고르면 그 건물 앞으로 걸어갑니다. 끌어서 둘러보고, 방향키로 걷고 돕니다. 건물 앞에서는 대괄호 키나 이전·다음 작품 버튼으로 다른 작품을 고릅니다.</p>
  <!-- 멀리 보이는 건물 정면 버튼은 안내판보다 먼저 둔다: 화면에서 겹치면 가까이 선 안내판의 줄이 위에 온다
       (톱니 지붕 12번가 재즈바 정면이 들머리 안내판 뒤에 겹쳐, 작품 줄을 눌러도 정면 버튼이 받았다) -->
  <div class="spots" id="venues">
    ${VENUES.map((v) => `<button class="spot facade" data-go="${v.id}" tabindex="-1"><span class="sr">${v.name} 앞으로 가기</span></button>`).join('')}
  </div>
  <!-- 휴대폰에서 판의 글자·지도 자리를 눌러도 크게 펼친다(줄 버튼이 위에 겹친다). 키보드·화면 낭독기는 아래 표지판 줄로 다닌다 -->
  <div class="spots"><button class="spot sign-open" id="sign-open" tabindex="-1" aria-hidden="true" hidden></button></div>
  <nav class="spots" id="sign" aria-label="표지판">
    <ul>${VENUES.map(
      (v) => `<li>
        <button class="spot head" data-go="${v.id}"><span class="sr">${v.name}(${v.kind})${ro(v.kind)} 가기</span></button>
        <ul>${v.game
          ? `<li><button class="spot line" data-go="${v.id}" data-line="${HOLDEM.slug}" data-work="${HOLDEM.slug}"><span class="sr">${HOLDEM.title} — ${v.name}에서 하기</span></button></li>`
          : directoryEntries(v, worksAt(v.id))
              .map((entry) =>
                entry.work
                  ? `<li><button class="spot line" data-go="${v.id}" data-line="${entry.key}" data-work="${entry.work.slug}"><span class="sr">${e(plateLabel(entry.work))} — ${v.name}에서 보기</span></button></li>`
                  : `<li><button class="spot line" data-go="${v.id}" data-line="${entry.key}"><span class="sr">외 ${entry.more}곡 — ${v.name} 앞으로 가기</span></button></li>`,
              )
              .join('')}</ul>
      </li>`,
    ).join('')}</ul>
  </nav>
  <div class="spots"><button class="spot" id="sign-zoom" aria-haspopup="dialog" aria-controls="sign-sheet" aria-keyshortcuts="Z" hidden><span class="sr">안내판 크게 보기</span></button></div>
  <!-- 앞쪽 가차 기계와 작품 포스터가 거리의 채널 간판보다 먼저 터치를 받는다. -->
  <div class="spots">
    <a class="spot street-channel" id="hall-banner" href="${HALL_CHANNEL}" target="_blank" rel="noopener noreferrer" draggable="false" hidden><span class="sr">가로등 깃발 · 88번가 피아노홀 YouTube (새 탭)</span></a>
    ${SHORTS_POSTERS.map(s => `<a class="spot street-channel" data-shorts="${s.id}" href="${SHORTS_CHANNEL}" target="_blank" rel="noopener noreferrer" draggable="false" hidden>
      <span class="sr">별일 아닌 연대기 YouTube Shorts (새 탭)</span>
    </a>`).join('')}
  </div>
  <div class="spots"><button class="spot" id="dots-machine" aria-label="닷츠 키캡 뽑기" title="한 번 눌러 키캡 뽑기" hidden></button></div>
  <div class="spots" id="cabinets">${CABINETS.map((c) => `<button class="spot cabinet"${c.venue === 'bar' ? ' id="cabinet"' : ''} data-at="${c.venue}" hidden><span class="sr">${venueById(c.venue)!.name} 앞 StepChase 오락기에서 게임하기</span></button>`).join('')}</div>
  <aside class="sign-caption" hidden aria-hidden="true"></aside>
  <section class="front" id="front" aria-labelledby="front-title">
    <h2 class="sr" id="front-title">건물과 포스터</h2>
    <div class="spots" id="poster-spots" role="group" aria-label="포스터">
      ${VENUES.flatMap((v) => venueAssignment.get(v.id)!.wall)
        .map(
          (w) =>
            `<button class="spot poster" title="${e(w.title)}" data-work="${w.slug}" data-venue="${workVenue(w)}" aria-pressed="false" hidden><span class="sr">${workVenue(w) === 'gallery' ? '작품' : '포스터'}: ${e(w.title)}, ${venueById(workVenue(w))!.kind}, ${runtimeText(w.runtime)}</span><span class="edge-cover" aria-hidden="true" style="--cover:url('${e(coverSource(w))}')"></span></button>`,
        )
        .join('')}
      ${barChalk
        .map(
          (w) =>
            `<button class="spot chalk-line" data-work="${w.slug}" data-venue="bar" aria-pressed="false" hidden><span class="sr">셋 리스트: ${e(w.title)}, ${venueById('bar')!.kind}, ${runtimeText(w.runtime)}</span></button>`,
        )
        .join('')}
      ${FEATURES.map(
        (f) =>
          `<button class="spot feature" data-work="${f.w.slug}" data-venue="${f.v}" data-feature="${f.key}" aria-label="${e(f.w.title)} 감상실 입장" hidden></button>`,
      ).join('')}
    </div>
    ${barChalk.length ? `<button class="set-list-jump" id="set-list-jump" hidden>셋 리스트 · ${barChalk.length}곡 ↗</button>` : ''}
    <a class="spot link" id="origin" target="_blank" rel="noopener noreferrer" hidden><span class="sr">원본 서비스 ↗</span><span class="origin-label" aria-hidden="true">원본 서비스 ↗</span></a>
    <a class="spot link street-channel" draggable="false" id="hall-channel" href="${HALL_CHANNEL}" target="_blank" rel="noopener noreferrer" hidden><span class="sr">88번가 피아노홀 유튜브 채널 ↗</span></a>
    <button class="spot door-spot" id="door-spot" tabindex="-1" aria-hidden="true" hidden></button>
    <div class="front-bar">
      <button class="poster-step" id="poster-prev" aria-keyshortcuts="[" hidden><span class="sr">이전 작품</span><span aria-hidden="true">‹</span></button>
      <button class="go-in" id="enter" hidden><span class="sr">입장</span><span class="go-label" aria-hidden="true">입장</span><span class="go-title" aria-hidden="true"></span><span class="go-from" aria-hidden="true" hidden></span></button>
      <button class="poster-step" id="poster-next" aria-keyshortcuts="]" hidden><span class="sr">다음 작품</span><span aria-hidden="true">›</span></button>
      <button type="button" class="front-info" aria-haspopup="dialog" hidden>
        <span class="front-count"></span><span class="front-duration"></span>작품 소개 <i class="sr"></i>${icon('forward')}
      </button>
    </div>
    <article class="sr" id="bill" aria-live="polite"></article>
    <button class="back" id="back">${icon('back')}거리로 돌아가기</button>
  </section>
  <div class="walk-stick" aria-hidden="true"><i></i></div>
  <div class="street-speech" id="street-speech" hidden><p></p></div>
  <p class="sr" id="speech-live" aria-live="polite" aria-atomic="true"></p>
  <p class="hint" id="hint" aria-hidden="true"></p>
  <div class="curtain" id="curtain" aria-hidden="true"></div>
  <p class="sr" id="announce" aria-live="polite" aria-atomic="true"></p>
  <section class="street-recovery" aria-labelledby="recovery-title">
    <h2 id="recovery-title">3D 거리가 잠시 멈췄어요</h2>
    <p>다시 연결되면 이 자리에서 이어집니다.<br>사진 거리에서도 작품을 볼 수 있어요.</p>
    <div><button type="button" id="photo-street">사진 거리로 열기</button>
    <button type="button" id="restart-street">3D 다시 열기</button></div>
  </section>
</main>
<section class="sign-sheet" id="sign-sheet" role="dialog" aria-modal="true" aria-labelledby="sign-sheet-title" tabindex="-1" hidden></section>
<section class="venue" id="venue" aria-labelledby="venue-title" hidden></section>
<section class="arcade" id="arcade" role="dialog" aria-modal="true" aria-label="StepChase" tabindex="-1" hidden></section>`;

const root = $('#street');
const machine = $<HTMLButtonElement>('#dots-machine');
let dotsClose = 0;
const cabinets = [...document.querySelectorAll<HTMLButtonElement>('.cabinet')];
// 거리의 물건과 겹치는 버튼은 처음에 한 번 만든다. 투영할 때마다 DOM을 다시 찾지 않는다.
const signHeads = root.querySelectorAll<HTMLElement>('#sign .head');
const signLines = root.querySelectorAll<HTMLElement>('#sign .line');
const facades = root.querySelectorAll<HTMLElement>('.facade');
const posters = root.querySelectorAll<HTMLElement>('.poster');
const chalkLines = root.querySelectorAll<HTMLElement>('.chalk-line');
const features = root.querySelectorAll<HTMLElement>('.feature');
const arcade = $('#arcade');
// 거리와 감상실 층은 스크롤되지 않는다: 화면 밖에 걸친 버튼에 초점이 가거나 눌릴 때 브라우저가 층을 밀면
// 캔버스와 그 위에 겹친 버튼·작품 화면이 어긋난다(overflow: clip이 없는 브라우저를 위한 되돌림)
for (const el of [root, $('#venue')])
  el.addEventListener('scroll', () => {
    if (el.scrollLeft || el.scrollTop) el.scrollTo(0, 0);
  });
root.prepend(view);
const curtain = $('#curtain');
const hint = $('#hint');
const bill = $('#bill');
const door = $<HTMLButtonElement>('#enter');
const frontScenes = new ScenePicker('front-scenes', t => {
  if (!chosen || !(mode === 'front' || stepping())) return;
  sceneLink = { slug: chosen.slug, t };
  enter();
});
door.after(frontScenes.el);
/** 건물 앞의 이전·다음 작품 버튼(키보드는 [ ]) */
const posterPrev = $<HTMLButtonElement>('#poster-prev');
const posterNext = $<HTMLButtonElement>('#poster-next');
const frontInfo = $<HTMLButtonElement>('.front-info');
frontInfo.onclick = () => { if (chosen) program.details(chosen.slug); };
/** 장면 속 문 위에 겹친 투명한 버튼(문을 눌러도 들어간다). 입장 버튼(#enter)은 화면 아래 가운데에 늘 보인다 */
const doorSpot = $<HTMLButtonElement>('#door-spot');
const origin = $<HTMLAnchorElement>('#origin');
const channel = $<HTMLAnchorElement>('#hall-channel');
const hallBanner = $<HTMLAnchorElement>('#hall-banner');
const shortsLinks = SHORTS_POSTERS.map(s => $<HTMLAnchorElement>(`[data-shorts="${s.id}"]`));
const announceEl = $('#announce');
const announce = (t: string) => {
  announceEl.textContent = '';
  requestAnimationFrame(() => (announceEl.textContent = t));
};
type Mode = 'loading' | 'street' | 'travel' | 'front' | 'venue' | 'arcade';
let mode: Mode = 'loading';
const setMode = (m: Mode) => {
  mode = m;
  if (m === 'street') $('#front-title').textContent = '건물과 포스터';
  if (m !== 'street') releaseStick();
  if (m !== 'front') frontScenes.close();
  if (root.dataset.ready) {
    root.dataset.mode = m;
    const walking = m === 'travel' && travel && !travel.free && !travel.glide && !stepping();
    const destination = at?.name ?? (travel?.to === GACHA_POSE ? '닷츠 기계' : '거리로 돌아가기');
    program.mode(m, walking ? destination : undefined);
  }
  if (m === 'venue' || m === 'arcade') world.clearAfterglow();
  if (m === 'front' || m === 'venue' || m === 'arcade') speech?.clear(performance.now() / 1000);
};
let world!: StreetWorld;
const sound = new StreetSound();
const params = new URLSearchParams(location.search);
const peopleOn = params.get('npc') !== '0';
const eggsAllowed = !params.has('shot') && peopleOn;
const forcedGhost = eggsAllowed && params.get('egg') === 'ghost';
const speechOption = params.get('speech');
const speechKind = speechOption === 'guide' || speechOption === 'recommendation' || speechOption === 'cards' ? speechOption : null;
const speechAllowed = eggsAllowed && speechOption !== '0' && (!navigator.webdriver || speechOption === '1' || !!speechKind);
const speech = speechAllowed ? new StreetSpeech(
  $('#street-speech'),
  $('#speech-live'),
  speechLines(
    works,
    new Set([...venueAssignment.values()].flatMap(({ wall, chalk }) => [...wall, ...chalk].map((w) => w.slug))),
    new Set([...FEATURES.map(({ w }) => w.slug), ...newest(venueAssignment.get('gallery')!.wall, 2).map((w) => w.slug)]),
  ),
  speechKind,
  options,
  reduced,
) : null;
let speechStart = Infinity;
const room = new VenueRoom($('#venue'), {
  reduced,
  preferCanvas2D: () => world.autoSoftware,
  onExit: destination => destination === 'street' ? exitToStreet() : leaveVenue('front'),
  onPhase: (p) => {
    roomStill = false;
    world?.room?.setPhase(p);
    if (p === 'error') stopRoomHush(enterToken);
    syncSpotSound();
  },
  onNext: (w) => switchVenueWork(w),
  onStamped: (w) => syncWatchedWork(w.slug),
  onSpot: () => void changeSpot(),
  onSkip: () => world.lobby?.skip(),
  onMute: () => syncSpotSound(),
});

function syncWatchedDom() {
  root.querySelectorAll<HTMLElement>('#sign .line[data-work]').forEach((b) => {
    const slug = b.dataset.work!;
    const w = bySlug(slug);
    const v = venueById(b.dataset.go);
    if (!w || !v) return;
    const note = watchedNote(slug);
    if (note) b.dataset.watched = watched.get(slug)!;
    else delete b.dataset.watched;
    b.querySelector('.sr')!.textContent = note ? `${plateLabel(w)} — ${v.name}에서 보기, ${note}` : `${plateLabel(w)} — ${v.name}에서 보기`;
  });
  root.querySelectorAll<HTMLElement>('.poster[data-work]').forEach((b) => {
    const slug = b.dataset.work!;
    const w = bySlug(slug);
    const v = venueById(b.dataset.venue);
    if (!w || !v) return;
    const note = watchedNote(slug);
    if (note) b.dataset.watched = watched.get(slug)!;
    else delete b.dataset.watched;
    const kind = v.id === 'gallery' ? '작품' : '포스터';
    b.querySelector('.sr')!.textContent = `${kind}: ${w.title}, ${v.kind}, ${runtimeText(w.runtime)}${note ? `, ${note}` : ''}`;
  });
  root.querySelectorAll<HTMLElement>('.chalk-line[data-work]').forEach((b) => {
    const slug = b.dataset.work!;
    const w = bySlug(slug);
    if (!w) return;
    const note = watchedNote(slug);
    if (note) b.dataset.watched = watched.get(slug)!;
    else delete b.dataset.watched;
    b.querySelector('.sr')!.textContent = `셋 리스트: ${w.title}, ${venueById('bar')!.kind}, ${runtimeText(w.runtime)}${note ? `, ${note}` : ''}`;
  });
  root.querySelectorAll<HTMLElement>('.feature[data-work]').forEach((b) => {
    const slug = b.dataset.work!;
    const w = bySlug(slug);
    if (!w) return;
    const note = watchedNote(slug);
    if (note) b.dataset.watched = watched.get(slug)!;
    else delete b.dataset.watched;
    b.setAttribute('aria-label', `${w.title} 감상실 입장${note ? `, ${note}` : ''}`);
  });
  if (at) renderBill();
}

function syncWatchedWork(slug: string) {
  // 저장소가 막혀 쓰지 못한 경우(lastStamp가 null)에는 표식을 올리지 않는다
  const iso = lastStamp(slug);
  if (!iso) return;
  watched.set(slug, iso);
  syncWatchedDom();
  world?.setWatched(new Set(watched.keys()));
}

// ── 카메라 받침 ──────────────────────────────────────────────
// yaw 0 = 북쪽(-z)을 본다, + = 왼쪽으로 돈다
// lift: 렌즈 시프트(건축 사진의 원근 보정). 고개(pitch)는 수평으로 두고 화면만 위로 올려 잡는다.
// 값은 화면 가운데에 올 높이의 올려본각 tan. 건물 앞에서만 쓰고(liftTo), 다른 데서는 0으로 돌아간다
const rig = { x: START.x, z: START.z, yaw: START.yaw, pitch: START.pitch, lift: 0, liftTo: 0, vx: 0, vz: 0, turn: 0, bob: 0, stride: 0 };
let at: Venue | null = null; // 지금 서 있는 건물 앞
let chosen: Work | null = null; // 고른 포스터
/** 장면 시각 링크(/works/{slug}/play?t=95)로 들어왔을 때: 그 작품에 처음 들어갈 때 이 시각부터 튼다(#123) */
let sceneLink: { slug: string; t: number } | null = null;
/** 곁방 링크(/works/{slug}/play?room=booth)로 들어왔을 때: 그 작품에 처음 들어갈 때 그 방으로 간다(#46) */
let spotLink: { slug: string; spot: SpotId } | null = null;
// 들머리 안내판과 뽑기 기계 사이로 광장을 본다. 좁은 화면은 한 걸음 뒤에서 둘을 담는다.
const startPose = () => {
  const aspect = innerWidth / innerHeight;
  if (aspect < 0.8) return { ...START, x: -0.27, z: 30.6 };
  if (aspect < 1.25) return { ...START, x: -0.08, z: 28.6 };
  return { ...START, x: 0.06, z: 27.1 };
};

// ── 시작 ─────────────────────────────────────────────────────
async function boot() {
  perf.end('bundle');
  syncWatchedDom();
  const q0 = new URLSearchParams(location.search).get('q');
  perf.start('world-init');
  // 조립 중인 거리에는 안내판 좌표가 없다. 화면 회전·모션 설정 이벤트는 완성된 거리에만 전달한다.
  const building = new StreetWorld(view, {
    dpr: Math.min(devicePixelRatio || 1, small() ? 1.5 : 1.6),
    quality: q0 === 'high' || q0 === 'low' ? q0 : 'auto',
    small: small(),
    people: peopleOn,
    speech: speechAllowed,
  });
  perf.end('world-init');
  root.dataset.quality = building.high ? 'high' : 'low';
  loading.set(0);
  await building.build(
    works.map((w) => ({ work: w, venue: workVenue(w), label: plateLabel(w) })),
    (p) => loading.set(p),
    new Set(watched.keys()),
  );
  world = building;
  root.toggleAttribute('data-busted-player', world.hasBustedPlayer);
  if (eggsAllowed && (forcedGhost || (!navigator.webdriver && !ghostSeen()))) world.addHillGhost(forcedGhost);
  world.setMotion(!reduced());
  resize();
  Object.assign(rig, startPose());
  if (forcedGhost) Object.assign(rig, { x: -5.7, z: -23.5, yaw: yawToward(CORNER.x + 5.7, CORNER.z + 23.5), pitch: -.12 });
  else if (speechAllowed && speechKind) Object.assign(rig, speechPreview(speechKind));
  // 주소에서 시작 위치를 읽는다: /piano-hall, /works/kenny-g. 작품 주소면 그 작품이 걸린 건물 앞으로
  const place = readPlace(location.pathname, location.search);
  const atCabinet = isCabinetPath(location.pathname);
  const cabinetVenue = (new URLSearchParams(location.search).get('at') as VenueId) || 'bar';
  const named = bySlug(place.work) ?? null;
  const v = atCabinet ? null : named ? venueById(workVenue(named))! : place.venue;
  // 장면 시각(?t=)은 작품 주소에서만 읽고, 주소에서는 지운다(입장 버튼에 그 시각을 보인다).
  // 링크가 적어 둔 이어 보기 자리보다 앞선다: 값을 읽을 수 없어도 링크로 들어온 것이니 처음부터 튼다
  const linkT = new URLSearchParams(location.search).get('t');
  if (named && linkT !== null) sceneLink = { slug: named.slug, t: parseSceneTime(linkT) };
  const linked = readSpot(v, location.search);
  if (named && place.inside && linked !== 'seat') spotLink = { slug: named.slug, spot: linked };
  // 감상 주소(…/play)로 들어오면 건물 앞에 선다: 작품 소리는 입장을 누르는 제스처 안에서만 켤 수 있다.
  // 옛 주소(/street?at=&work=)나 남은 쿼리는 지금 주소로 고쳐 쓴다
  const here = atCabinet ? cabinetUrl(cabinetVenue) : placeUrl(v, named?.slug) + options();
  if (location.pathname + location.search !== here) history.replaceState({}, '', here);
  const shot = SHOTS[new URLSearchParams(location.search).get('shot') ?? ''];
  if (shot) {
    // 기준 화면: 고정 시점, 조작·안내 숨김, 흔들림 멈춤(scripts/shots.mjs)
    Object.assign(rig, shot);
    root.classList.add('shot');
    world.setMotion(false, true);
    setMode('street');
  } else if (v) arrive(v, named ?? defaultWork(v), !!named);
  else {
    if (atCabinet) Object.assign(rig, CABINET_POSES[cabinetVenue] ?? CABINET_POSE);
    setMode('street');
  }
  // 셰이더를 막이 떠 있는 동안 미리 컴파일해 첫 프레임이 덜 멈추게 한다(#100)
  await world.precompile();
  // 첫 프레임(재질 준비)을 그린 뒤에 안내를 띄운다
  perf.start('first-frame');
  frame(performance.now());
  perf.end('first-frame');
  if (perf.enabled) {
    perf.start('first-frame-gpu');
    world.finishGpu();
    perf.end('first-frame-gpu');
  }
  const rafDone = perf.enabled
    ? new Promise<void>((resolve) => {
        perf.start('first-frame-raf');
        requestAnimationFrame(() => {
          perf.end('first-frame-raf');
          resolve();
        });
      })
    : null;
  // 기준 화면은 작품 표지와 가까운 사람의 모델이 모두 온 뒤에 찍는다.
  if (shot) void world.imagesReady.then(() => requestAnimationFrame(() => requestAnimationFrame(() => (root.dataset.shot = 'ready'))));
  else showHint(at ? (at.game ? 'cafe' : 'front') : 'street');
  speechStart = performance.now() + 1200;
  // 막이 사라질 때까지 거리 조작과 소리를 기다린다.
  await loading.done(!!shot);
  if (rafDone) await rafDone;
  // 계측 표는 나란히 받는 자료까지 끝난 뒤에 띄운다(거리 조작은 기다리지 않는다)
  if (perf.enabled) {
    perf.finalize();
    void world.imagesReady.then(() => perf.report(world.perfInfo()));
  } else perf.finalize();
  root.inert = false;
  root.dataset.mode = mode;
  root.dataset.ready = '1';
  if (!document.hidden) startRendering();
  program.mode(mode);
  if (atCabinet || speechKind || forcedGhost) program.compact();
  program.ready(openChoice, skipTravel, () => { sound.wake(); sound.toggle(); }, () => ({
    x: rig.x, z: rig.z, yaw: rig.yaw,
    path(v) {
      const to = overview(v);
      return route(rig.x, rig.z, to.x, to.z);
    },
  }));

}

/** 기준 화면(?shot=이름): 고친 전후를 같은 크롭으로 비교한다 */
const SHOTS: Record<string, { x: number; z: number; yaw: number; pitch: number }> = {
  'hall-banner': { x: 2.94, z: 23.35, yaw: 0, pitch: 0.5 },
  'hall-channel': { x: 0.95, z: -22.1, yaw: -0.26, pitch: 0.14 },
  'shorts-plaza': { x: -7.85, z: -1.75, yaw: yawToward(-0.3, 3.75), pitch: 0.07 },
  'shorts-cinema': { x: 1.25, z: 3.9, yaw: yawToward(4.15, -0.55), pitch: 0.45 },
  'jazz-front':
    innerWidth / innerHeight <= 0.8
      ? { x: -0.6, z: -13.6, yaw: yawToward(-17.6, 1.6), pitch: 0.12 }
      : { x: -7.8, z: -12, yaw: Math.PI / 2, pitch: 0.15 },
  'jazz-yard':
    innerWidth / innerHeight <= 0.8
      ? { x: 2, z: -16.7, yaw: yawToward(-17.8, 4.7), pitch: 0.015 }
      : { x: -7.8, z: -14.8, yaw: yawToward(-8, 2.8), pitch: 0.015 },
  'jazz-list': BAR_BOARD_POSE,
  entry: startPose(),
  dots: GACHA_POSE,
  clocks: { x: -0.42, z: 5.1, yaw: 0.01, pitch: 0.173 },
  tower: { x: -2.4, z: -0.7, yaw: yawToward(-3.75, -8.4), pitch: 0.26 },
  board: { x: 0.64, z: 0.3, yaw: yawToward(2.59, -3.85), pitch: 0.18 },
  road: { x: 0.2, z: 15, yaw: 0, pitch: 0.03 },
  plaza: { x: 0, z: -2, yaw: 0, pitch: 0.07 },
  'cabinet-plaza': { x: -5.6, z: -12.7, yaw: 2.20, pitch: 0.0 },
  cafe: { x: 7, z: -7.5, yaw: yawToward(11.2, -4.5), pitch: 0.06 },
  bar: { x: -7, z: -7.5, yaw: yawToward(-11.2, -4.5), pitch: 0.06 },
  // 극장 위층(차양 위 큰 포스터와 양 끝 위층 방)을 길 건너에서 올려다본다, 88번가 피아노홀 앞 입간판
  upper: { x: -3.6, z: 8.5, yaw: yawToward(9, -1.2), pitch: 0.36 },
  stands: { x: 4.2, z: -16.8, yaw: yawToward(-1.6, -6), pitch: -0.04 },
  // 입간판 판을 바로 앞에서 읽는 자리: 88번가 피아노홀 둘을 함께, 12번가 재즈바는 하나씩(HALL_STANDS·BAR_STANDS 앞)
  'stand-hall':
    innerWidth / innerHeight <= 0.8
      ? { x: 1.66, z: -20.03, yaw: yawToward(0.252, -0.968), pitch: -0.137 }
      : { x: 1.835, z: -20.71, yaw: yawToward(0.252, -0.968), pitch: -0.17 },
  'stand-bar-0':
    innerWidth / innerHeight <= 0.8
      ? { x: -13.44, z: -8.62, yaw: yawToward(-0.984, 0.177), pitch: -0.19 }
      : { x: -13.83, z: -8.55, yaw: yawToward(-0.984, 0.177), pitch: -0.228 },
  'stand-bar-1':
    innerWidth / innerHeight <= 0.8
      ? { x: -13.44, z: -15.38, yaw: yawToward(-0.984, -0.177), pitch: -0.19 }
      : { x: -13.83, z: -15.45, yaw: yawToward(-0.984, -0.177), pitch: -0.228 },
  cinema: { x: -2.5, z: 14, yaw: yawToward(7.9, -7), pitch: 0.05 },
  gallery: { x: 2.6, z: 5, yaw: yawToward(-9.5, 6), pitch: 0.05 },
  back: { x: 0, z: -20, yaw: Math.PI, pitch: 0.02 },
  east: { x: 3, z: -6, yaw: yawToward(8, -11), pitch: -0.12 },
  // 안내판 앞에서 판을 읽는 자리: ?shot=sign-entry, sign-plaza, sign-hall, sign-cinema, sign-gallery, sign-cafe, sign-bar
  ...Object.fromEntries(
    SIGNS.map((sg) => {
      const p = signFront(sg, 3);
      return [`sign-${sg.id}`, { x: p.x, z: p.z, yaw: yawToward(sg.x - p.x, sg.z - p.z), pitch: Math.atan2(SIGN.bottom + SIGN.h / 2 - EYE, 3) }];
    }),
  ),
};

// ── 그리기 ───────────────────────────────────────────────────
let raf = 0;
let last = 0;
function startRendering() {
  if (raf || (mode === 'venue' && !world.inRoom) || mode === 'arcade') return;
  world.needsRender = true;
  last = performance.now();
  root.dataset.render = world.inRoom ? 'room' : 'on';
  const step = (now: number) => {
    raf = requestAnimationFrame(step);
    frame(now);
  };
  raf = requestAnimationFrame(step);
}
function stop() {
  world?.ghost?.suspend();
  cancelAnimationFrame(raf);
  raf = 0;
  root.dataset.render = 'off';
}
document.addEventListener('visibilitychange', () => (document.hidden ? stop() : ((mode !== 'venue' || world?.inRoom) && mode !== 'loading' && startRendering())));

const streetHour = $('#street-hour');
function frame(now: number) {
  if (mode === 'arcade' || ((program.open || !sheet.hidden) && root.dataset.ready && !world.needsRender)) {
    last = now;
    return;
  }
  const clock = world.syncClock();
  if (clock && (root.dataset.localTime !== clock.display || root.dataset.period !== clock.label)) {
    root.dataset.localTime = clock.display;
    root.dataset.period = clock.label;
    streetHour.textContent = clock.label + ' ' + clock.display + '의';
  }
  // rAF 시각은 그 프레임이 시작한 때라, 무거운 첫 프레임(셰이더 미리 컴파일) 뒤에 오면 앞서 잰 시각보다 이를 수 있다.
  // 음수를 그대로 두면 걷는 사람이 한 프레임에 몇 초 거꾸로 걸어 건물 앞 시야 안으로 들어선다(#125)
  const raw = Math.max(0, (now - last) / 1000) || 0;
  const dt = Math.min(0.05, raw);
  last = now;
  if (mode === 'venue') {
    // 방의 움직임(걸어 들어감, 조명, 막)은 실제 시간을 따른다: 느린 기기에서도 같은 길이로 끝난다
    if (world.lobby) lobbyFrame(Math.min(0.25, raw));
    else if (world.inRoom && !roomStill) roomFrame(now, room.endedSlug ? raw : Math.min(0.25, raw));
    return;
  }
  if (mode === 'street' || mode === 'front') walk(dt);
  // 느린 기기에서도 목적지까지 걸리는 시간을 일정하게 유지하고 모서리를 건너뛰지 않는다.
  if (mode === 'travel') {
    let left = Math.min(raw, 0.5);
    while (left > 0 && travel) {
      const step = Math.min(left, 0.05);
      travelStep(step);
      left -= step;
    }
  }
  // 옮겨 서다 멈춘 속도는 곧바로 이어 가는 다음 포스터 고르기에만 쓴다
  else if (glideVel.x || glideVel.z || glideVel.yaw) Object.assign(glideVel, { x: 0, z: 0, yaw: 0 });
  const cam = world.camera;
  const calm = reduced();
  const bob = calm ? 0 : Math.sin(rig.stride * 2) * 0.028 * Math.min(1, rig.bob);
  cam.position.set(rig.x, EYE + bob, rig.z);
  // 손잡이와 바닥이 함께 보이는 높이로 다가간다. 걷던 자리와 방향은 바꾸지 않는다.
  if (dotsClose) {
    const width = 2 * Math.tan(cam.fov * Math.PI / 360) * cam.aspect;
    const distance = Math.min(4.1, Math.max(2.8, .85 + 1.48 / width));
    const push = (4.1 - distance) * dotsClose;
    cam.position.x -= Math.sin(GACHA.yaw) * push;
    cam.position.z -= Math.cos(GACHA.yaw) * push;
    cam.position.y -= .69 * dotsClose;
  }
  cam.rotation.set(rig.pitch - .115 * dotsClose, rig.yaw, 0, 'YXZ');
  // 렌즈 시프트: 벽이 화면과 나란해 세로선이 모이지 않는다(포스터가 사다리꼴로 찍히지 않는다)
  const liftGoal = mode === 'front' ? rig.liftTo : mode === 'travel' && travel ? (travel.to.lift ?? 0) : 0;
  rig.lift += (liftGoal - rig.lift) * Math.min(1, dt * 4);
  if (Math.abs(liftGoal - rig.lift) < 1e-4) rig.lift = liftGoal;
  const shift = rig.lift / Math.tan((cam.fov * Math.PI) / 360);
  if (!shift) {
    if (cam.view?.enabled) cam.clearViewOffset();
  } else if (!cam.view?.enabled || cam.view.offsetY !== -shift / 2 || cam.view.fullWidth !== cam.aspect) {
    // setViewOffset은 aspect를 fullWidth/fullHeight로 바꾼다: 화면 비율 그대로 넘긴다
    cam.setViewOffset(cam.aspect, 1, 0, -shift / 2, cam.aspect, 1);
  }
  cam.updateMatrixWorld();
  // 움직임을 줄여 멈춰 있는 동안에도 입력·말풍선·소리는 이어 간다.
  // 카메라, 시계, 표지·조명 등이 바뀌면 그린다. GPU가 바쁘면 다음 프레임에서 다시 시도한다.
  const moved = place();
  if (!world.contextLost && (!calm || moved || clock || world.needsRender)) {
    // 걸어가는 건물과 도착할 자리를 알려 걷는 사람이 도착 전에 그 앞을 비운다(#125)
    const bound = mode === 'travel' && travel && !travel.free && at ? { id: at.id, to: travel.to } : null;
    world.update(now / 1000, dt, mode === 'front' ? (at?.id ?? null) : (bound?.id ?? null), bound?.to ?? null);
    world.needsRender = !world.render();
    if (world.ghost && root.dataset.ghost !== world.ghost.state) root.dataset.ghost = world.ghost.state;
  }
  if (speech && now >= speechStart) {
    const walkingStreet = mode === 'street' || (mode === 'travel' && travel?.free);
    if (walkingStreet && !gacha.busy && !at && !readingFacade()) speech.update(now / 1000, () => world.speechVisitors(innerWidth, innerHeight));
    else speech.clear(now / 1000);
    world.holdSpeaker(speech.speaker);
  }
  sound.update(cam.position);
  sound.sigh(now / 1000, world.nearBustedPlayer && !calm);
}

// ── 감상실(3D 방) ────────────────────────────────────────────
// 방은 움직일 때(걸어 들어감, 조명·막)만 매 프레임 그리고, 작품이 도는 동안은 초당 20번(낮음 10번)으로 줄인다.
// 작품 화면의 색과 소리 크기를 0.2초마다 읽어 스크린 빛으로 넘기고, 작품 화면을 방 스크린 자리에 맞춘다.
/** 로비를 걷는 동안(감상실이 위층인 건물): 걸음마다 그린다 */
function lobbyFrame(dt: number) {
  const lobby = world.lobby!;
  lobby.update(dt);
  if (lobby.needsRender && world.render()) lobby.needsRender = false;
}
let roomDrawAt = 0;
let roomSampleAt = 0;
let roomStill = false;
function roomFrame(now: number, dt: number) {
  const r = world.room!;
  if (now - roomSampleAt > 200) {
    roomSampleAt = now;
    r.setScreen(room.sample(), room.level());
    r.setProgress(room.progress);
  }
  const busy = r.update(dt);
  // 마지막 조명과 막까지 그린 뒤에는 다시 재생하거나 화면 크기를 바꿀 때까지 그대로 둔다.
  const finalFrame = !!room.endedSlug && !busy;
  if (busy || finalFrame || (r.needsRender && now - roomDrawAt >= (world.high ? 50 : 100))) {
    roomDrawAt = now;
    if (world.render()) {
      r.needsRender = false;
      roomStill = finalFrame;
      room.placeFrame(world.roomRect(innerWidth, innerHeight));
    }
  }
}

// ── 걷기 ─────────────────────────────────────────────────────
const keys = new Set<string>();
const stick = $('.walk-stick');
const knob = stick.querySelector('i')!;
let stickPointer: number | null = null;
let stickX = 0, stickY = 0;
function releaseStick() {
  stickPointer = null;
  stickX = stickY = 0;
  knob.style.transform = '';
  stick.classList.remove('held');
}
function steer(ev: PointerEvent) {
  if (ev.pointerId !== stickPointer) return;
  const rect = stick.getBoundingClientRect();
  const x = ev.clientX - (rect.left + rect.width / 2);
  const y = ev.clientY - (rect.top + rect.height / 2);
  const radius = rect.width * .33;
  const dist = Math.hypot(x, y);
  const factor = dist < 5 ? 0 : 1 / Math.max(radius, dist);
  stickX = x * factor;
  stickY = -y * factor;
  knob.style.transform = `translate(${stickX * radius}px,${-stickY * radius}px)`;
}
stick.addEventListener('pointerdown', ev => {
  if (stickPointer !== null || mode !== 'street') return;
  stick.setPointerCapture(ev.pointerId);
  stickPointer = ev.pointerId;
  stick.classList.add('held');
  program.compact();
  steer(ev);
});
stick.addEventListener('pointermove', steer);
function endSteering(ev: PointerEvent) {
  if (ev.pointerId !== stickPointer) return;
  releaseStick();
  if (ev.type === 'pointerup') sound.wake();
}
stick.addEventListener('pointerup', endSteering);
stick.addEventListener('pointercancel', endSteering);
stick.addEventListener('lostpointercapture', endSteering);
const has = (...k: string[]) => k.some((x) => keys.has(x));
function walk(dt: number) {
  const fwd = clamp(stickY + Number(has('ArrowUp', 'w')) - Number(has('ArrowDown', 's')), -1, 1);
  const strafe = clamp(stickX + Number(has('d')) - Number(has('a')), -1, 1);
  // 방향키는 거리에서도 건물 앞에서도 같은 뜻이다: ↑↓ 앞뒤로 걷기, ←→ 돌기(포스터 고르기는 [ ]와 화면 버튼)
  const turning = (has('ArrowLeft', 'q') ? 1 : 0) - (has('ArrowRight', 'e') ? 1 : 0);
  rig.turn += (turning * 1.7 - rig.turn) * Math.min(1, dt * 8);
  if (Math.abs(rig.turn) < 0.0001) rig.turn = 0;
  rig.yaw += rig.turn * dt;
  if (!dragging) rig.yaw += yawFling * dt;
  yawFling *= Math.exp(-dt * 5);
  if (Math.abs(yawFling) < 0.0001) yawFling = 0;
  // 거리에서 키로 걷거나 돌면 시선을 눈높이 가까이로 천천히 내린다: 건물 앞에서 높이 걸린 포스터를 올려보던
  // 고개 그대로 걸어 나가면 다음 건물의 포스터·문이 화면 아래로 빠진다(키보드에는 고개를 드는·숙이는 키가 없다)
  if (mode === 'street' && !dragging && (fwd || strafe || turning)) rig.pitch += (clamp(rig.pitch, -0.1, 0.12) - rig.pitch) * Math.min(1, dt * 2);
  // 건물 앞에서 돌아서 건물을 등지면(포스터 버튼이 사라지는 각도) 건물 앞을 떠난다. 걸어서 벗어나는 것은 아래에서
  if (mode === 'front' && at && !facing(at)) leaveFront(false);
  const run = has('Shift') ? 2.1 : 1;
  const speed = 2.4 * run;
  // 바라보는 쪽(-z가 yaw 0)
  const fx = -Math.sin(rig.yaw),
    fz = -Math.cos(rig.yaw);
  const sx = Math.cos(rig.yaw),
    sz = -Math.sin(rig.yaw);
  const wx = (fx * fwd + sx * strafe) * speed,
    wz = (fz * fwd + sz * strafe) * speed;
  const k = Math.min(1, dt * (fwd || strafe ? 6 : 8));
  rig.vx += (wx - rig.vx) * k;
  rig.vz += (wz - rig.vz) * k;
  rig.vx += wheelV * fx;
  rig.vz += wheelV * fz;
  wheelV *= Math.exp(-dt * 6);
  const v = Math.hypot(rig.vx, rig.vz);
  if (v > 0.02) {
    const p = slide(rig.x, rig.z, rig.x + rig.vx * dt, rig.z + rig.vz * dt);
    // 서 있는 사람을 지나쳐 걷지 않는다
    const q = world.repel(p.x, p.z);
    const ok = walkable(q.x, q.z);
    const ox = rig.x,
      oz = rig.z;
    rig.x = ok ? q.x : p.x;
    rig.z = ok ? q.z : p.z;
    // 건물 앞에서 실제로 걸어 자리를 옮기면 건물 앞을 떠난다(벽·조각에 막혀 제자리면 그대로 선다)
    if (mode === 'front' && v > 0.6 && Math.hypot(rig.x - ox, rig.z - oz) > 0.3 * dt) leaveFront(false);
    stepSound(v, dt);
    if (v > 0.3) hint.classList.add('gone');
  } else {
    rig.vx = rig.vz = 0;
    rig.bob = Math.max(0, rig.bob - dt * 3);
  }
}
function stepSound(v: number, dt: number) {
  rig.bob = Math.min(1, rig.bob + dt * 3);
  const before = Math.floor(rig.stride / Math.PI);
  rig.stride += v * dt * 2.1;
  if (Math.floor(rig.stride / Math.PI) !== before) sound.step(Math.min(v * 2.5, 6));
}
let wheelV = 0;
let yawFling = 0;
// 한글 입력 중에도 같은 자리의 이동 키를 쓴다.
const walkKey = (ev: KeyboardEvent) => /^Key[WASDQE]$/.test(ev.code) ? ev.code[3].toLowerCase() : ev.key;
function stopWalking() {
  keys.clear();
  releaseStick();
  rig.vx = rig.vz = rig.turn = rig.bob = wheelV = yawFling = 0;
}

addEventListener('keydown', (ev) => {
  if (program.open || root.inert || world?.contextLost || mode === 'venue' || mode === 'arcade' || ev.defaultPrevented) return;
  sound.wake();
  const k = walkKey(ev);
  if ((k.toLowerCase() === 'z' || ev.code === 'KeyZ') && !ev.ctrlKey && !ev.metaKey && !ev.altKey &&
      !ev.repeat && !ev.isComposing && signAt >= 0 && (mode === 'street' || mode === 'front')) {
    ev.preventDefault();
    const focused = document.activeElement;
    openSheet(focused instanceof HTMLElement && root.contains(focused) ? focused : signZoom);
    return;
  }
  const moveKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'q', 'e', 'Shift'];
  // 건물 앞의 [ ]는 이전·다음 작품(한글 입력 중에도 같은 자리의 키로 읽는다)
  const bracket = k === '[' || ev.code === 'BracketLeft' ? -1 : k === ']' || ev.code === 'BracketRight' ? 1 : 0;
  if (bracket && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    if (at && (mode === 'front' || stepping())) {
      ev.preventDefault();
      stepPoster(bracket);
    }
    return;
  }
  if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && moveKeys.includes(k) && (mode === 'street' || mode === 'front')) {
    if (mode === 'street') program.compact();
    keys.add(k);
    if (k.startsWith('Arrow')) ev.preventDefault();
  }
  if ((k === 'Escape' || k === 'Backspace') && (mode === 'front' || mode === 'travel')) {
    ev.preventDefault();
    if (travel && !at) cancelTravel();
    else leaveFront(true);
  }
});
addEventListener('keyup', (ev) => keys.delete(walkKey(ev)));
addEventListener('blur', stopWalking);
function releaseControls() {
  stopWalking();
  drag = null;
  dragging = false;
  root.classList.remove('dragging');
}
gacha.onOpen = releaseControls;
// 탭을 오래 비운 뒤에도 원래 거리를 되살릴 기회를 준다. 감상 중에는 작품 위를 덮지 않는다.
let focusBeforeLoss: HTMLElement | null = null;
view.addEventListener('webglcontextlost', ev => {
  ev.preventDefault();
  releaseControls();
  const focused = document.activeElement;
  focusBeforeLoss = focused instanceof HTMLElement && root.contains(focused) ? focused : null;
  root.setAttribute('data-lost', '');
  if (focusBeforeLoss) $('#photo-street').focus({ preventScroll: true });
  if (mode === 'street' || mode === 'front') announce('3D 거리가 잠시 멈췄어요. 사진 거리로 열 수 있습니다.');
});
view.addEventListener('webglcontextrestored', () => {
  const refocus = document.activeElement?.closest('.street-recovery');
  root.removeAttribute('data-lost');
  roomStill = false;
  if (refocus) (focusBeforeLoss?.getClientRects().length ? focusBeforeLoss : root).focus({ preventScroll: true });
  focusBeforeLoss = null;
});
function reopenStreet(photo: boolean) {
  const url = new URL(location.href);
  if (photo) url.searchParams.set('view', '2d');
  else if (at && chosen && spotLink?.slug === chosen.slug) {
    url.pathname = placeUrl(at, chosen.slug, true);
    url.searchParams.set('room', spotLink.spot);
  }
  // 입장 전 주소에서 뺀 장면 시각을 다시 넣는다.
  if (sceneLink && sceneLink.slug === chosen?.slug) url.searchParams.set('t', String(sceneLink.t));
  location.replace(url.href);
}
$('#photo-street').onclick = () => reopenStreet(true);
$('#restart-street').onclick = () => reopenStreet(false);
root.addEventListener(
  'wheel',
  (ev) => {
    if (root.inert || (mode !== 'street' && mode !== 'front') || ev.ctrlKey) return;
    if (ev.target !== view && !(ev.target as Element).closest('.spot')) return;
    ev.preventDefault();
    if (mode === 'street') program.compact();
    const d = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    wheelV = clamp(wheelV - d * 0.0016, -0.5, 0.5);
  },
  { passive: false },
);

// ── 끌어서 둘러보기, 눌러서 걸어가기 ───────────────────────────
let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean; lx: number; lt: number; vy: number } | null = null;
let dragging = false;
let swallowClick = false;
const fovH = () => 2 * Math.atan(Math.tan((world.camera.fov * Math.PI) / 360) * world.camera.aspect);
root.addEventListener('pointerdown', (ev) => {
  if (root.inert || world?.contextLost || mode === 'venue' || mode === 'arcade' || ev.button > 0) return;
  if (ev.pointerType === 'mouse') sound.wake();
  if ((ev.target as Element).closest('.hud, .walk-stick, .back, .scene-picker, a:not(.street-channel)')) return;
  drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, yaw: rig.yaw, pitch: rig.pitch, moved: false, lx: ev.clientX, lt: performance.now(), vy: 0 };
  swallowClick = false;
});
root.addEventListener('pointermove', (ev) => {
  if (drag && drag.id === ev.pointerId) {
    const dx = ev.clientX - drag.x,
      dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > (ev.pointerType === 'touch' ? 9 : 5)) {
      drag.moved = true;
      dragging = true;
      if (mode === 'street') program.compact();
      root.classList.add('dragging');
      try {
        root.setPointerCapture(ev.pointerId);
      } catch {
        /* 이미 놓았다 */
      }
      if (mode === 'travel') cancelTravel();
    }
    if (drag.moved) {
      // 세상을 잡아 끄는 느낌: 오른쪽으로 끌면 시선은 왼쪽으로
      rig.yaw = drag.yaw + (dx / innerWidth) * fovH() * 1.1;
      rig.pitch = clamp(drag.pitch + (dy / innerHeight) * ((world.camera.fov * Math.PI) / 180) * 1.1, -0.55, 0.5);
      const now = performance.now();
      const dtt = Math.max(1, now - drag.lt) / 1000;
      drag.vy = (((ev.clientX - drag.lx) / innerWidth) * fovH() * 1.1) / dtt;
      drag.lx = ev.clientX;
      drag.lt = now;
      world.setCursor(null);
    }
    return;
  }
  // 마우스를 바닥 위에 올리면 걸어갈 자리를 보여 준다
  if (ev.pointerType === 'mouse' && (mode === 'street' || mode === 'front') && ev.target === view) {
    const p = world.pickGround(ev.clientX, ev.clientY, innerWidth, innerHeight);
    world.setCursor(p && walkable(p.x, p.z) && Math.hypot(p.x - rig.x, p.z - rig.z) > 1 ? p : null);
  } else world.setCursor(null);
});
const endDrag = (ev: PointerEvent) => {
  if (!drag || drag.id !== ev.pointerId) return;
  // 터치·펜은 화면에서 뗄 때 브라우저가 오디오 재생을 허용한다.
  if (ev.type === 'pointerup' && ev.pointerType !== 'mouse') sound.wake();
  const d = drag;
  drag = null;
  dragging = false;
  root.classList.remove('dragging');
  if (d.moved) {
    swallowClick = true;
    if (!reduced()) yawFling = clamp(d.vy, -3, 3) * 0.6;
    return;
  }
  // 짧게 누른 곳이 바닥이면 그리로 걷는다
  if (ev.target === view && ev.type === 'pointerup' && (mode === 'street' || mode === 'front')) {
    const p = world.pickGround(ev.clientX, ev.clientY, innerWidth, innerHeight);
    if (!p) return;
    let t = p;
    if (!walkable(t.x, t.z)) {
      // 건물 앞에서 벽·유리를 누른 것이면 그 자리에 머문다(포스터·명판·문은 따로 버튼이 있다)
      if (mode === 'front') return;
      // 걸을 수 없는 곳(벽 너머, 화단)이면 그쪽으로 곧게 걸어 막히기 직전까지
      t = reach(rig.x, rig.z, t.x, t.z);
    }
    if (Math.hypot(t.x - rig.x, t.z - rig.z) < 0.6) return;
    if (mode === 'front') leaveFront(false);
    else program.compact();
    const yaw = yawToward(t.x - rig.x, t.z - rig.z);
    goTo({ x: t.x, z: t.z, yaw, pitch: clamp(rig.pitch, -0.1, 0.15) }, () => setMode('street'), true);
  }
};
root.addEventListener('pointerup', endDrag);
root.addEventListener('pointercancel', endDrag);
root.addEventListener('pointerleave', () => world?.setCursor(null));
// 끌기로 끝난 누름은 버튼 누름이 되지 않는다
root.addEventListener(
  'click',
  (ev) => {
    if (!swallowClick) return;
    swallowClick = false;
    ev.preventDefault();
    ev.stopPropagation();
  },
  true,
);

// ── 저절로 걷기(목적지까지) ─────────────────────────────────
interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  /** 렌즈 시프트(rig.lift). 없으면 0 */
  lift?: number;
}
/** 걷지 않고 그 자리에 곧바로 선다. 렌즈 시프트도 지금 값과 목표를 함께 맞춘다(목표만 남으면 예전 높이로 미끄러진다) */
function standAt(to: Pose) {
  Object.assign(rig, { x: to.x, z: to.z, yaw: to.yaw, pitch: to.pitch, lift: to.lift ?? 0, liftTo: to.lift ?? 0 });
}
/**
 * 건물 앞에서 옆 포스터로 옮겨 설 때: 돌아서 걷지 않고 정면을 본 채 옆으로 미끄러진다(#131).
 * from에서 to까지 dur초 동안 3차 에르미트 곡선으로 간다. 처음 속도는 직전 움직임(옮겨 서는 중에 또 누른 경우)을 잇는다.
 * lean: 가는 쪽으로 살짝 돌렸다가 돌아오는 고개의 크기(라디안)
 */
interface Glide {
  from: { x: number; z: number; yaw: number; pitch: number };
  yaw: number;
  v0: { x: number; z: number; yaw: number };
  t: number;
  dur: number;
  lean: number;
}
interface Travel { pts: { x: number; z: number }[]; i: number; to: Pose; v: number; done: () => void; settle: number; free: boolean; glide?: Glide }
let travel: Travel | null = null;
/** 옆으로 미끄러지는 중의 속도(초당 x·z·yaw). 옮겨 서는 중에 다음 포스터를 고르면 새 길이 이 속도에서 이어진다 */
const glideVel = { x: 0, z: 0, yaw: 0 };
/** 미끄러져 옮겨 설 수 있는 거리(가장 넓은 88번가 피아노홀 정면의 끝 포스터끼리 18.7m)와, 처음 고개와 도착 고개의 차이(이보다 크면 돌아서 걷는다) */
const GLIDE_MAX = 20,
  GLIDE_TURN = 0.7;
/** 가는 쪽으로 돌리는 고개의 상한(라디안). 짧게 옮길수록 작다 */
const GLIDE_LEAN = 0.24;
function glideFor(to: Pose, pts: { x: number; z: number }[]): Glide | undefined {
  // 건물 앞에 서서(정면을 보며) 같은 정면의 다른 자리로, 가로막는 것 없이 곧게 갈 수 있을 때만
  if (mode !== 'front' || pts.length !== 1) return;
  const dx = to.x - rig.x,
    dz = to.z - rig.z;
  const dist = Math.hypot(dx, dz);
  const yaw = rig.yaw + wrapAngle(to.yaw - rig.yaw);
  if (dist > GLIDE_MAX || Math.abs(yaw - rig.yaw) > GLIDE_TURN) return;
  // 거리에 따라 0.7초(바로 옆 1.3m는 1.3초) ~ 3.7초(정면 끝에서 끝)
  const dur = clamp(0.45 + 0.75 * Math.sqrt(dist), 0.7, 3.7);
  // 가는 쪽(정면 기준 왼쪽·오른쪽)으로 살짝: 옆으로 갈수록, 멀리 갈수록 조금 더
  const side = dist > 1e-3 ? wrapAngle(yawToward(dx, dz) - yaw) : 0;
  const lean = clamp(side, -1, 1) * Math.min(1, dist / 6) * GLIDE_LEAN;
  // 이어받은 속도 때문에 곡선은 곧은 길에서 벗어난다(가던 쪽을 되돌릴 때 특히). 그 곡선이 입간판 같은 것에 걸리면
  // 이어받는 속도를 줄여 본다. 곧은 길(0)마저 막히면 미끄러지지 않고 걸어서 간다
  for (const k of [1, 0.5, 0.25, 0]) {
    const v0 = { x: glideVel.x * k, z: glideVel.z * k, yaw: glideVel.yaw * k };
    if (glideClear(rig.x, rig.z, v0, to, dur)) return { from: { x: rig.x, z: rig.z, yaw: rig.yaw, pitch: rig.pitch }, yaw, v0, t: 0, dur, lean };
  }
}
/** (x, z)에서 속도 v0로 출발해 to에 서는 에르미트 곡선이 처음부터 끝까지 걸을 수 있는 곳 위로만 지나는지 */
function glideClear(x: number, z: number, v0: { x: number; z: number }, to: Pose, dur: number) {
  for (let i = 1; i <= 32; i++) {
    const s = i / 32;
    if (!walkable(hermite(x, v0.x, to.x, s, dur)[0], hermite(z, v0.z, to.z, s, dur)[0])) return false;
  }
  return true;
}
/** 3차 에르미트(끝 속도 0): 값과 초당 변화량 */
function hermite(a: number, va: number, b: number, s: number, dur: number) {
  const s2 = s * s,
    s3 = s2 * s;
  return [
    (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * dur * va + (3 * s2 - 2 * s3) * b,
    ((6 * s2 - 6 * s) * a + (3 * s2 - 4 * s + 1) * dur * va + (6 * s - 6 * s2) * b) / dur,
  ];
}
function glideStep(tr: Travel, g: Glide, dt: number) {
  g.t = Math.min(g.dur, g.t + dt);
  const s = g.t / g.dur;
  const [x, vx] = hermite(g.from.x, g.v0.x, tr.to.x, s, g.dur);
  const [z, vz] = hermite(g.from.z, g.v0.z, tr.to.z, s, g.dur);
  // 고개 = 처음 고개에서 도착 고개로 가는 곡선(넘치지 않는다) + 더해지는 몫.
  // 더해지는 몫: 이어받은 회전 속도가 남기는 만큼과, 가는 쪽으로 돌렸다가 돌아오는 고개(sin²라 처음과 끝에서 갑자기 돌지 않는다).
  // 이어 누르면 앞 길에서 돌린 고개에 또 더해지므로 이 몫만 GLIDE_LEAN 안으로 부드럽게 누른다.
  // 처음 고개는 건드리지 않으므로 둘러보던 고개 그대로, 같은 회전 속도로 출발한다(tanh는 0에서 기울기 1)
  const [base] = hermite(g.from.yaw, 0, g.yaw, s, g.dur);
  const bump = Math.sin(Math.PI * s);
  const extra = s * (1 - s) * (1 - s) * g.dur * g.v0.yaw + g.lean * bump * bump;
  const before = rig.yaw;
  rig.x = x;
  rig.z = z;
  rig.yaw = base + GLIDE_LEAN * Math.tanh(extra / GLIDE_LEAN);
  rig.pitch = g.from.pitch + (tr.to.pitch - g.from.pitch) * s * s * (3 - 2 * s);
  Object.assign(glideVel, { x: vx, z: vz, yaw: dt > 0 ? (rig.yaw - before) / dt : 0 });
  // 옆걸음: 발소리는 걷는 속도보다 가볍게
  stepSound(Math.hypot(vx, vz) * 0.6, dt);
  if (s < 1) return;
  Object.assign(glideVel, { x: 0, z: 0, yaw: 0 });
  Object.assign(rig, { x: tr.to.x, z: tr.to.z, yaw: tr.to.yaw, pitch: tr.to.pitch, liftTo: tr.to.lift ?? 0 });
  travel = null;
  tr.done();
}
/** sameFront: 지금 선 건물 앞의 다른 자리로 옮겨 서는 길(옆 포스터 고르기). 그럴 때만 옆으로 미끄러질 수 있다 */
function goTo(to: Pose, done: () => void, free = false, sameFront = false) {
  if (reduced()) {
    // 동작 줄이기에서는 화면을 깜빡이지 않고 주소와 시점을 같은 순간에 바꾼다.
    standAt(to);
    rig.vx = rig.vz = 0;
    done();
    return;
  }
  const pts = route(rig.x, rig.z, to.x, to.z);
  const glide = sameFront && !free ? glideFor(to, pts) : undefined;
  if (!glide) Object.assign(glideVel, { x: 0, z: 0, yaw: 0 });
  travel = { pts, i: 0, to, v: Math.hypot(rig.vx, rig.vz), done, settle: 0, free, glide };
  rig.vx = rig.vz = 0;
  setMode('travel');
}
function skipTravel() {
  const tr = travel;
  if (!tr || mode !== 'travel' || tr.free) return;
  travel = null;
  standAt(tr.to);
  rig.vx = rig.vz = rig.bob = 0;
  tr.done();
}
function cancelTravel() {
  // 미끄러지던 속도(glideVel)는 남긴다: 곧바로 다음 포스터로 이어 가면 그 속도에서 출발한다
  if (!travel?.glide) Object.assign(glideVel, { x: 0, z: 0, yaw: 0 });
  travel = null;
  setMode(at ? 'front' : 'street');
}
function travelStep(dt: number) {
  if (!travel) return;
  const tr = travel;
  if (tr.glide) return glideStep(tr, tr.glide, dt);
  const target = tr.pts[tr.i];
  if (target) {
    const dx = target.x - rig.x,
      dz = target.z - rig.z;
    const d = Math.hypot(dx, dz);
    let left = d;
    for (let i = tr.i + 1; i < tr.pts.length; i++) {
      const p = tr.pts[i], prev = tr.pts[i - 1];
      left += Math.hypot(p.x - prev.x, p.z - prev.z);
    }
    if (!tr.free) program.distance(left);
    // 걷는 쪽으로 먼저 고개를 돌린다
    const want = yawToward(dx, dz);
    const turn = wrapAngle(want - rig.yaw);
    rig.yaw += turn * Math.min(1, dt * 3.2);
    rig.pitch += (clamp(tr.to.pitch, -0.05, 0.12) - rig.pitch) * Math.min(1, dt * 2);
    const facing = Math.cos(turn) > 0.55 ? 1 : 0.25;
    const vmax = tr.free ? 3.2 : clamp(left * 0.45 + 1.6, 1.6, 6.5);
    tr.v += (Math.min(vmax, left * 1.6 + 0.4) * facing - tr.v) * Math.min(1, dt * 3);
    const step = Math.min(d, tr.v * dt);
    if (d > 1e-3) {
      rig.x += (dx / d) * step;
      rig.z += (dz / d) * step;
    }
    stepSound(tr.v, dt);
    if (d < 0.05) tr.i++;
    return;
  }
  // 다 와서 정면을 본다
  tr.settle += dt;
  const ty = rig.yaw + wrapAngle(tr.to.yaw - rig.yaw);
  rig.yaw += (ty - rig.yaw) * Math.min(1, dt * 4);
  rig.pitch += (tr.to.pitch - rig.pitch) * Math.min(1, dt * 4);
  rig.bob = Math.max(0, rig.bob - dt * 3);
  if (Math.abs(wrapAngle(tr.to.yaw - rig.yaw)) < 0.01 && Math.abs(tr.to.pitch - rig.pitch) < 0.01) {
    Object.assign(rig, { yaw: tr.to.yaw, pitch: tr.to.pitch, liftTo: tr.to.lift ?? 0 });
    travel = null;
    tr.done();
  }
}

// ── 건물 앞 ──────────────────────────────────────────────────
/** 정면 전체를 보는 자리 */
const overview = (v: Venue): Pose => overviewPose(v);
/** 포스터와 명판을 읽는 자리(12번가 재즈바 칠판 곡은 칠판 앞) */
function inspect(v: Venue, w: Work): Pose {
  if (v.id === 'bar' && barChalkSet.has(w.slug)) return BAR_BOARD_POSE;
  const s = posterSlot(v, w);
  return s ? inspectPose(v, s, world.camera.fov, world.camera.aspect) : overview(v);
}
/** 주소에 남겨 둘 보기 옵션(품질·기준 화면·사람·계측). 건물과 작품은 경로로 적는다(layout.ts의 placeUrl) */
const OPTIONS = ['q', 'shot', 'npc', 'egg', 'speech', 'perf', 'comic', 'piano'];
function options() {
  const now = new URLSearchParams(location.search),
    keep = new URLSearchParams();
  for (const k of OPTIONS) if (now.has(k)) keep.set(k, now.get(k)!);
  return keep.size ? '?' + keep : '';
}
const frontUrl = (v: Venue, w: Work | null, inside = false, spot: SpotId = 'seat') => {
  const q = options();
  return placeUrl(v, w?.slug, inside) + q + (inside && spot !== 'seat' ? `${q ? '&' : '?'}room=${spot}` : '');
};
const cabinetUrl = (id: VenueId, play = false) => {
  const q = new URLSearchParams(options().slice(1));
  if (id !== 'bar') q.set('at', id);
  return (play ? CABINET_PLAY_PATH : CABINET_PATH) + (q.size ? `?${q}` : '');
};

function selectAt(v: Venue, w: Work | null) {
  at = v;
  root.dataset.at = v.id;
  $('#front-title').textContent = `${v.name} 앞`;
  select(w, false);
}

// 프로그램에서 작품을 고른 경우에는 긴 이동 없이 입장한다. 뒤로 가면 그 포스터 앞이다.
function openChoice(choice: Choice) {
  if (mode !== 'street' && mode !== 'front') return;
  if (world.contextLost) return program.openPhoto(choice);
  stopWalking();
  if (choice === 'dots') {
    if (at) leaveFront(false);
    return approachDots(false);
  }
  if (choice.walk) return pick(choice.venue, choice.slug);
  if (choice.slug === 'stepchase') {
    activeCabinet = at?.id ?? 'cinema';
    if (!at) standAt(CABINET_POSES[activeCabinet]);
    enterArcade();
    return;
  }
  const v = venueById(choice.venue)!;
  const w = bySlug(choice.slug) ?? null;
  if (!w && !v.game) return;
  if (w && choice.time !== undefined) sceneLink = { slug: w.slug, t: choice.time };
  if (at) history.replaceState(history.state, '', frontUrl(v, w));
  else history.pushState({ street: 'front' }, '', frontUrl(v, w));
  // 이미 이 건물 앞에 서 있다면 나침반에서 작품을 고를 때도 걸어온 자리를 지킨다.
  if (at !== v && doorNear !== v) standAt(overview(v));
  selectAt(v, w);
  setMode('front');
  enter();
}

/**
 * 안내판·건물에서 고른 곳으로 걸어간다(작품을 고르면 그 포스터 앞으로). then은 그 앞에 선 다음 할 일.
 * push가 'replace'이면 새 주소를 쌓지 않고 지금 기록을 고쳐 쓴다(건물 앞에서 크게 펼친 안내판으로 고른 경우)
 */
function go(id: VenueId, slug?: string, push: boolean | 'replace' = true, then?: () => void) {
  const v = venueById(id)!;
  if (root.inert || mode === 'travel' || mode === 'venue') return;
  venueBackUrl = null;
  speech?.clear(performance.now() / 1000);
  if (push) sound.wake();
  const w = bySlug(slug) ?? (at === v ? chosen : null) ?? defaultWork(v);
  // 건물을 고르면 건물 주소(/cinema), 작품을 고르면 작품 주소(/works/love-affair). 포스터를 바꾸면 작품 주소로 고쳐 쓴다
  if (push === 'replace') history.replaceState({ street: 'front' }, '', frontUrl(v, slug ? w : null));
  else if (push) history.pushState({ street: 'front' }, '', frontUrl(v, slug ? w : null));
  streetPageChanged();
  announce(`${v.name}${ro(v.name)} 걸어갑니다`);
  const here = mode === 'front' && at === v;
  selectAt(v, w);
  goTo(
    slug && w ? inspect(v, w) : overview(v),
    () => {
      setMode('front');
      showFront(true);
      then?.();
    },
    false,
    here,
  );
}
/** 주소로 바로 들어왔을 때: 그 포스터 앞에 선다 */
function arrive(v: Venue, w: Work | null, fromUrl = false) {
  selectAt(v, w);
  standAt(fromUrl && w ? inspect(v, w) : overview(v));
  setMode('front');
  showFront(false);
}
function showFront(focus: boolean) {
  if (!at) return;
  renderBill();
  if (chosen && hasPlayer(chosen.slug)) void loadWork(chosen.slug).catch(() => {});
  else if (at.game) preloadGame();
  if (root.dataset.ready) showHint(at.game ? 'cafe' : 'front');
  // 새 자리에서 한 장 그려 버튼 자리를 맞춘 뒤 초점을 준다
  if (focus) frame(performance.now());
  if (focus) focusSelection();
  announce(`${at.name} 앞입니다. ${chosen ? chosen.title + ' 앞에 섰습니다.' : at.game ? `불 켜진 문으로 들어가면 ${HOLDEM.title}에 앉습니다.` : ''}`);
}
function focusSelection() {
  const selector = chosen && barChalkSet.has(chosen.slug) ? '.chalk-line' : '.poster';
  (root.querySelector<HTMLButtonElement>(`${selector}[data-work="${chosen?.slug}"]`) ?? door).focus({ preventScroll: true });
}
/** 이 작품에 들어가면 어디서부터 트는가: 링크의 장면 시각 → 적어 둔 이어 보기 자리 → 처음(감상실이 작품 길이로 다시 확인한다) */
function startFor(w: Work): StartAt | undefined {
  if (sceneLink?.slug === w.slug) return { t: sceneLink.t, from: 'link' };
  const t = resumeAt(w.slug);
  return t === null ? undefined : { t, from: 'resume' };
}
/** 입장 버튼 끝에 붙일 시작 시각: '3:12부터 이어서', '1:35 장면부터'. 처음부터면 빈 글. 곁방 링크로 왔으면 그 방도 적는다 */
function doorFrom(w: Work) {
  const s = startFor(w);
  const t = s?.from === 'link' ? sceneStart(s.t, w.runtime) : 0;
  const when = !s ? '' : s.from === 'link' ? (t > 0 ? `${clock(t, false)} 장면부터` : '') : `${clock(s.t, false)}부터 이어서`;
  const where = at && spotLink?.slug === w.slug ? `${spotName(at, spotLink.spot)}에서` : '';
  return [when, where].filter(Boolean).join(' · ');
}
/** 입장 버튼의 글: 고른 작품과 그 작품을 어디서부터 트는지 */
function syncDoor() {
  const w = chosen;
  if (!w || !at) return;
  const from = doorFrom(w);
  const wall = venuePosterOrder(at);
  const position = wall.indexOf(w);
  const count = position >= 0 && wall.length > 1 ? `${position + 1} / ${wall.length}` : '';
  const duration = clock(w.runtime, false);
  frontInfo.querySelector('.front-count')!.textContent = count;
  frontInfo.querySelector('.front-duration')!.textContent = duration;
  frontInfo.querySelector('.sr')!.textContent = w.title;
  door.querySelector('.sr')!.textContent = `${at.name}에 들어가 ${w.title} ${from ? `${from} ` : ''}보기`;
  door.querySelector('.go-label')!.textContent = '입장';
  const title = door.querySelector('.go-title')!;
  title.textContent = w.title;
  if (w.byline) title.appendChild(document.createElement('small')).textContent = w.byline;
  const tag = door.querySelector<HTMLElement>('.go-from')!;
  tag.textContent = from;
  tag.hidden = !from;
  if (from) door.dataset.from = '1';
  else delete door.dataset.from;
}
function select(w: Work | null, move = true, done?: () => void) {
  chosen = w;
  frontScenes.setWork(w);
  world.setSelected(w?.slug ?? null);
  root.querySelectorAll<HTMLButtonElement>('.poster, .chalk-line').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.work === w?.slug)));
  // 52번가 카드룸: 고를 작품 없이 문만
  if (!w && at?.game) {
    door.querySelector('.sr')!.textContent = `${at.name}에 들어가 ${HOLDEM.title} 하기`;
    door.querySelector('.go-label')!.textContent = '테이블에 앉기';
    door.querySelector('.go-title')!.textContent = HOLDEM.title;
    door.querySelector<HTMLElement>('.go-from')!.hidden = true;
    delete door.dataset.from;
    renderBill();
    return;
  }
  if (!w || !at) return;
  world.setTransom(at.id, w.title);
  syncDoor();
  // 이 서비스가 원본인 작품(originalUrl 없음)은 명판에 링크 자리가 없어 #origin도 숨은 채로 둔다
  if (w.originalUrl) origin.href = w.originalUrl;
  else origin.removeAttribute('href');
  origin.querySelector('.sr')!.textContent = `원본 서비스 ↗ ${w.title}`;
  renderBill();
  if (hasPlayer(w.slug)) void loadWork(w.slug).catch(() => {});
  if (move && mode === 'front') {
    history.replaceState(history.state, '', frontUrl(at, w));
    streetPageChanged();
  }
  if (move && (mode === 'front' || mode === 'street')) {
    const v = at;
    // 건물 앞에 선 채 고르면(포스터를 누르거나 [ ]) 같은 정면의 다른 자리로 옮겨 선다
    goTo(
      inspect(v, w),
      () => {
        setMode('front');
        done?.();
      },
      false,
      mode === 'front',
    );
  }
}
/** 포스터를 바꾸며 옮겨 서는 걸음(그동안에도 이전·다음 작품 버튼과 입장 버튼을 그대로 둔다) */
let stepTravel: Travel | null = null;
const stepping = () => mode === 'travel' && !!travel && travel === stepTravel;
/** 건물 앞 벽 포스터 순서: 화면 왼쪽에서 오른쪽(u), 같은 열이면 위에서 아래로 */
function venuePosterOrder(venue: Venue): Work[] {
  return venueAssignment
    .get(venue.id)!
    .wall.flatMap((work, i) => (venue.posters[i] ? [{ work, slot: venue.posters[i] }] : []))
    .sort((a, b) => a.slot.u - b.slot.u || b.slot.y - a.slot.y)
    .map(({ work }) => work);
}
/** 같은 건물의 다음 작품(마지막 작품이거나 벽 포스터 밖이면 null) */
function nextWorkOf(venue: Venue, work: Work): Work | null {
  const order = venuePosterOrder(venue);
  const i = order.indexOf(work);
  return i >= 0 && i + 1 < order.length ? order[i + 1] : null;
}
/** 같은 건물의 이전·다음 벽 포스터를 고르고 그 앞으로 옮겨 선다. from은 누른 화면 버튼(초점을 그 버튼에 남긴다) */
function stepPoster(dir: 1 | -1, from?: HTMLButtonElement) {
  if (!at || !chosen) return;
  if (stepping()) {
    // 옮겨 서는 중에 또 누르면 그 자리에서 다음 포스터로 이어 간다
    stepTravel = null;
    cancelTravel();
  }
  if (mode !== 'front') return;
  const order = venuePosterOrder(at);
  const i = order.indexOf(chosen);
  const next = order[i + dir] ?? (dir === 1 ? order[0] : order[order.length - 1]);
  // 벽 포스터가 하나뿐인 건물(1번가 갤러리)에서는 옮겨 갈 곳이 없다
  if (!next || next === chosen) return;
  select(next, true, () => {
    frame(performance.now());
    if (frontScenes.open) return;
    if (from && !from.hidden) from.focus({ preventScroll: true });
    else focusSelection();
  });
  stepTravel = travel;
  if (from) return;
  const btn = root.querySelector<HTMLButtonElement>(`.poster[data-work="${next.slug}"]`);
  if (btn && !btn.hidden) btn.focus({ preventScroll: true });
}
posterPrev.onclick = () => stepPoster(-1, posterPrev);
posterNext.onclick = () => stepPoster(1, posterNext);
function renderBill() {
  const w = chosen;
  if (!w && at?.game) {
    bill.innerHTML = `<p>${e(at.name)} · <span lang="en">${e(at.en)}</span></p><h3>${e(HOLDEM.title)}</h3><p>${e(HOLDEM.about)}</p>`;
    return;
  }
  if (!w || !at) {
    bill.innerHTML = '';
    return;
  }
  const seen = watchedNote(w.slug);
  bill.innerHTML = `
    <p>${e(at.name)} · ${e(at.kind)}</p>
    <h3>${e(w.title)}</h3>
    ${w.byline ? `<p>${e(w.byline)}</p>` : ''}
    <p lang="en">${e(w.subtitle)}</p>
    <p>“${e(w.backline)}”</p>
    <p>${e(w.description)}</p>
    <p>상영 시간 ${runtimeText(w.runtime)}, ${w.artist ? '아티스트' : '원작'} ${e(w.artist || w.sourceTitle)}</p>${seen ? `\n    <p class="bill-watched">${e(seen)}</p>` : ''}`;
}
root.querySelector('#poster-spots')!.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLButtonElement>('button[data-work]');
  const w = bySlug(b?.dataset.work);
  if (!b || !w || mode === 'loading' || mode === 'venue') return;
  const v = venueById(b.dataset.venue)!;
  if (b.dataset.feature) {
    // 뒤로 가면 누른 작품 앞에 선다. 같은 건물에서 포스터를 바꿀 때는 현재 기록을 쓴다.
    if (at) history.replaceState(history.state, '', frontUrl(v, w));
    else history.pushState({ street: 'front' }, '', frontUrl(v, w));
    selectAt(v, w);
    setMode('front');
    enter();
    return;
  }
  if (mode === 'street' || at !== v) {
    // 걷다가 가까이서 포스터를 누르면 그 건물 앞에 선 것으로
    if (at) history.replaceState(history.state, '', frontUrl(v, w));
    else history.pushState({ street: 'front' }, '', frontUrl(v, w));
    streetPageChanged();
    selectAt(v, w);
    goTo(inspect(v, w), () => {
      setMode('front');
      showFront(false);
    });
    return;
  }
  select(w);
});
for (const [sel, on, off] of [
  ['.poster, .feature', (b: HTMLElement) => world.setHover(b.dataset.work!), () => world.setHover(null)],
  ['#enter', () => world.setDoorHover(at?.id ?? null), () => world.setDoorHover(null)],
  ['#door-spot', () => world.setDoorHover((at ?? doorNear)?.id ?? null), () => world.setDoorHover(null)],
] as const) {
  root.querySelectorAll<HTMLElement>(sel).forEach((b) => {
    b.addEventListener('pointerenter', () => on(b));
    b.addEventListener('pointerleave', off);
    b.addEventListener('focus', () => on(b));
    b.addEventListener('blur', off);
  });
}
root.querySelectorAll<HTMLElement>('#sign button').forEach((b) => {
  const key = b.dataset.line ?? b.dataset.go!;
  const on = () => world.setSignHover(world.signUV(key));
  b.addEventListener('pointerenter', on);
  b.addEventListener('focus', on);
  b.addEventListener('pointerleave', () => world.setSignHover(null));
  b.addEventListener('blur', () => world.setSignHover(null));
});
if (barChalk.length) {
  $('#set-list-jump').onclick = () => {
    if (mode !== 'front' || at?.id !== 'bar') return;
    select(barChalk[0], true, () => {
      frame(performance.now());
      focusSelection();
    });
  };
}
door.onclick = () => enter();
doorSpot.onclick = () => {
  if (at) return enter();
  // 안내판을 거치지 않고 걸어서 다가온 건물의 문: 그 앞으로 걸어가 선다.
  // 52번가 카드룸은 고를 작품이 없으니 그대로 테이블에 앉는다(누른 순간 깨운 소리를 게임이 함께 쓴다)
  const v = doorNear;
  if (!v) return;
  if (mode === 'travel') cancelTravel();
  go(v.id, undefined, true, v.game ? enter : undefined);
};
$('#back').onclick = () => leaveFront(true);
/** 건물 앞을 떠난다. back이면 한 걸음 물러서 거리 쪽을 본다. keep이면 주소 기록을 건드리지 않는다(부른 쪽이 바로 고쳐 쓴다) */
function leaveFront(back: boolean, keep = false) {
  if (!at) return;
  venueBackUrl = null;
  const v = at;
  if (keep) {
    /* 기록은 부른 쪽이 고쳐 쓴다 */
  } else if (history.state?.street === 'front') {
    leaving = true;
    history.back();
  } else {
    history.replaceState({}, '', placeUrl(null) + options());
    streetPageChanged();
  }
  at = null;
  delete root.dataset.at;
  select(null, false);
  renderBill();
  if (mode === 'travel') travel = null;
  setMode('street');
  program.compact();
  if (back) {
    const p = onFacade(v, 0, v.stand + 3);
    goTo({ x: p.x, z: p.z, yaw: facingYaw(v), pitch: 0.04 }, () => {
      setMode('street');
      root.querySelector<HTMLButtonElement>(`#sign .head[data-go="${v.id}"]`)?.focus({ preventScroll: true });
    });
  }
}
let leaving = false;
let outside: Pose | null = null;

// ── 입장과 감상 ──────────────────────────────────────────────
function enter() {
  if (root.inert || !at || (!chosen && !at.game) || (mode !== 'front' && mode !== 'travel')) return;
  const v = at,
    w = chosen;
  travel = null;
  stopRoomHush();
  venueSwitched = false;
  venueBackUrl = null;
  // 문 안으로 움직이기 전의 자리와 방향을 기억한다. 다음 작품으로 넘어가도 그대로 둔다.
  outside = { x: rig.x, z: rig.z, yaw: rig.yaw, pitch: rig.pitch };
  stopWalking();
  sound.wake();
  sound.door();
  world.ghost?.suspend();
  // 링크의 곁방은 장면 시각(sceneLink)과 함께 그 작품에 처음 들어갈 때 쓴다. 다른 작품을 먼저 보고 와도 둘 다 남아 있다
  spot = w && spotLink?.slug === w.slug ? spotLink.spot : 'seat';
  if (w && spotLink?.slug === w.slug) spotLink = null;
  setMode('venue');
  pushPlay({ street: 'venue' }, frontUrl(v, w, true, spot));
  // 문이 열리고 한 걸음 들어선다. 감상실은 제스처 안에서 바로 연다(작품 소리·녹음 재생 잠금 해제)
  world.setDoorOpen(v.id);
  const d = world.doorInfo(v.id);
  const from = { x: rig.x, z: rig.z };
  const toward = onFacade(v, v.door.u, 1.2);
  const t0 = performance.now();
  const dolly = (now: number) => {
    if (mode !== 'venue' || token !== enterToken) return;
    const k = ease((now - t0) / 900);
    rig.x = from.x + (toward.x - from.x) * k * 0.55;
    rig.z = from.z + (toward.z - from.z) * k * 0.55;
    rig.yaw += wrapAngle(facingYaw(v) - rig.yaw) * 0.12;
    rig.pitch += (0.02 - rig.pitch) * 0.12;
    if (k < 1 && mode === 'venue') requestAnimationFrame(dolly);
  };
  if (!reduced()) requestAnimationFrame(dolly);
  void d;
  // 작품은 3D 방에서 본다: 문 너머가 어두워지면 방으로 바꿔 자리까지 걸어가고, 작품이 준비되면 객석 조명이 낮아지며
  // (공연장은 막이 열리고) 그때 작품 화면이 스크린 위에 나타난다. 52번가 카드룸(게임)는 지금처럼 화면 위에.
  const three = !v.game && !!w;
  let staged: () => void = () => {};
  const stage = new Promise<void>((ok) => (staged = ok));
  const token = ++enterToken;
  // 링크의 장면 시각은 그 작품에 처음 들어갈 때 한 번만 쓴다(다시 들어오면 이어 보기 자리를 따른다)
  const start = w ? startFor(w) : undefined;
  if (w && sceneLink?.slug === w.slug) sceneLink = null;
  if (v.game) room.openGame(v);
  else if (w) room.open(w, v, { stage: three ? stage : undefined, nextWork: nextWorkOf(v, w), start, spot });
  root.classList.add('inside');
  curtain.classList.add('on');
  setTimeout(async () => {
    if (mode !== 'venue' || token !== enterToken) return;
    sound.pause(true);
    if (!three || !w) {
      // 문 너머가 어두워지면 거리는 그리기를 멈춘다(그 사이 나왔으면 그대로 둔다)
      stop();
      return;
    }
    // 감상실이 위층이면 1층 로비에서 계단으로 걸어 올라간다(움직임 줄이기에서는 바로 자리로)
    let direct = reduced();
    if (v.upstairs && !direct) {
      direct = (await crossLobby(token, v, w)) === 'skip';
      if (mode !== 'venue' || token !== enterToken) return;
    }
    const r = world.enterRoom(v.id, w.slug, spot);
    if (!r) return staged();
    r.onStep = v.upstairs ? () => sound.step(2.2) : undefined;
    if (!document.hidden) startRendering();
    root.dataset.render = 'room';
    r.resize(innerWidth / innerHeight);
    roomFrame(performance.now(), 0);
    requestAnimationFrame(() => curtain.classList.remove('on'));
    // 작품이 준비될 때까지: 88번가 피아노홀은 객석이 웅성이고 차임이 울린다, 12번가 재즈바는 베이스 주자가 줄을 고른다
    if (!room.failed && (v.id === 'hall' || v.id === 'bar')) startRoomHush(token, v.id);
    const seated = r.arrive(direct);
    r.setMotion(!reduced());
    await Promise.all([seated, room.whenReady()]);
    if (mode !== 'venue' || token !== enterToken) return;
    stopRoomHush(token);
    if (room.failed) return;
    // 극장은 조명이 낮아지며 영사기가 돌고, 카운트다운이 끝나면 잦아든다(중간부터 트는 상영은 카운트다운이 없어 짧게)
    if (v.id === 'cinema') startRoomHush(token, 'cinema', reduced() ? 0 : room.midway ? 1400 : 4800);
    await r.stage(reduced());
    if (mode !== 'venue' || token !== enterToken) return;
    if (room.failed) {
      stopRoomHush(token);
      return;
    }
    staged();
  }, reduced() ? 0 : 900);
}
/** 같은 감상실 안에서 다음 작품으로 바꾼다: 방을 나가지 않고 작품·주소·선택 상태만 교체한다 */
function switchVenueWork(next: Work) {
  if (mode !== 'venue' || !at || at.game) return;
  const v = at;
  const token = ++enterToken;
  stopRoomHush();
  venueSwitched = true;
  select(next, false);
  history.replaceState(history.state, '', frontUrl(v, next, true, spot));
  streetPageChanged();
  const r = world.room;
  let staged: () => void = () => {};
  const stage = new Promise<void>((ok) => (staged = ok));
  const start = startFor(next);
  if (sceneLink?.slug === next.slug) sceneLink = null;
  if (spotLink?.slug === next.slug) spotLink = null; // 이미 있는 방에서 이어 본다
  room.open(next, v, { stage: r ? stage : undefined, nextWork: nextWorkOf(v, next), switching: true, start, spot });
  if (!r) return;
  void (async () => {
    if (!room.failed && (v.id === 'hall' || v.id === 'bar')) startRoomHush(token, v.id);
    await Promise.all([r.intermission(reduced()), room.whenReady()]);
    if (mode !== 'venue' || token !== enterToken) return;
    stopRoomHush(token);
    if (room.failed) return;
    if (v.id === 'cinema') startRoomHush(token, 'cinema', reduced() ? 0 : room.midway ? 1400 : 4800);
    await r.stage(reduced());
    if (mode !== 'venue' || token !== enterToken) return;
    if (room.failed) {
      stopRoomHush(token);
      return;
    }
    staged();
  })();
}
/** 1층 로비에서 위층 감상실 문까지 걷는다. 작품과 감상실은 그 사이 준비된다. 화면이나 단추를 누르면 건너뛴다('skip') */
async function crossLobby(token: number, v: Venue, w: Work) {
  const lobby = world.enterLobby(v.id, w.slug, spot);
  lobby.resize(innerWidth / innerHeight);
  lobby.onStep = () => sound.step(2.4);
  lobby.onDoor = () => curtain.classList.add('on');
  // 작품 화면은 곧 앉을 자리의 스크린 크기로 미리 놓는다(보이지는 않는다)
  room.placeFrame(world.roomRect(innerWidth, innerHeight));
  room.startWalk();
  startRoomHush(token, 'lobby');
  if (!document.hidden) startRendering();
  root.dataset.render = 'room';
  const walking = lobby.walk();
  lobbyFrame(0);
  requestAnimationFrame(() => curtain.classList.remove('on'));
  // 한 프레임이 몇 초씩 걸리는 기기에서는 걷기가 한없이 늘어진다: 제 시간의 갑절을 못 지키면 바로 자리로 간다
  const limit = window.setTimeout(() => lobby.skip(), LOBBY_SECONDS * 1800);
  const how = await walking;
  clearTimeout(limit);
  if (mode !== 'venue' || token !== enterToken) return how;
  stopRoomHush(token);
  if (how === 'skip') {
    curtain.classList.add('on', 'quick');
    await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 220));
    curtain.classList.remove('quick');
    if (mode !== 'venue' || token !== enterToken) return how;
  }
  room.endWalk();
  return how;
}
/** 지금 있는 자리(감상실 또는 곁방)와, 옮겨 가는 중인지 */
let spot: SpotId = 'seat';
let moving = false;
/**
 * 상영 중에 곁방으로(24번가 극장 상영관 ↔ 영사실): 작품은 멈추지 않고, 자리에서 일어나 문까지 걸은 뒤
 * 어두워진 사이 방만 바꾼다. 주소는 지금 기록을 고쳐 쓴다(뒤로 가기 한 번이면 그대로 건물 앞이다)
 */
async function changeSpot() {
  const v = at,
    w = chosen,
    from = world.room;
  if (mode !== 'venue' || moving || !v?.sideRooms || !w || !from) return;
  const to: SpotId = spot === 'seat' ? v.sideRooms[0].id : 'seat';
  const token = enterToken;
  const gone = () => mode !== 'venue' || token !== enterToken;
  const calm = reduced();
  moving = true;
  roomStill = false;
  const goal = spotName(v, to);
  room.startMove(`${goal}${ro(goal)} ${to === 'seat' ? '내려' : '올라'}갑니다`);
  if (!calm) window.setTimeout(() => !gone() && moving && curtain.classList.add('on'), 550);
  await from.depart(calm);
  if (gone()) return;
  const next = world.enterRoom(v.id, w.slug, to);
  if (next) {
    spot = to;
    next.onStep = () => sound.step(2.2);
    room.setSpot(spot);
    history.replaceState(history.state, '', frontUrl(v, w, true, spot));
    syncSpotSound();
  }
  // 방을 짓지 못했으면 있던 방으로 돌아가 앉는다
  const r = next ?? from;
  r.resize(innerWidth / innerHeight);
  roomStill = false;
  const arrived = r.arrive(reduced(), { phase: room.state, from });
  roomFrame(performance.now(), 0);
  requestAnimationFrame(() => !gone() && curtain.classList.remove('on'));
  await arrived;
  if (gone()) return;
  moving = false;
  room.endMove(`${spotName(v, spot)}입니다.`);
}
/** 영사실에서는 작품 소리가 유리창 너머로 조금 먹먹하고, 상영하는 동안 영사기가 돈다(음소거하면 함께 조용해진다) */
let projector: (() => void) | null = null;
function syncSpotSound() {
  const up = mode === 'venue' && spot === 'booth';
  setBehindGlass(up);
  const on = up && room.playing && !room.silent;
  if (on && !projector) projector = sound.roomWait('booth');
  else if (!on && projector) {
    projector();
    projector = null;
  }
}
let enterToken = 0;
let roomHush: { token: number; stop: () => void; timer: number } | null = null;
let venueSwitched = false;
let venueBackUrl: string | null = null;
function startRoomHush(token: number, kind: 'hall' | 'bar' | 'cinema' | 'lobby', autoStopMs?: number) {
  if (mode !== 'venue' || token !== enterToken) return;
  stopRoomHush();
  const entry = { token, stop: sound.roomWait(kind), timer: 0 };
  if (autoStopMs !== undefined) entry.timer = window.setTimeout(() => stopRoomHush(token), autoStopMs);
  roomHush = entry;
}
function stopRoomHush(token?: number) {
  if (!roomHush) return;
  if (token !== undefined && roomHush.token !== token) return;
  clearTimeout(roomHush.timer);
  const stop = roomHush.stop;
  roomHush = null;
  stop();
}
function returnToStreet(pose?: Pose | null) {
  const place = at;
  leaveFront(false, true);
  stopWalking();
  if (pose) standAt(pose);
  root.focus({ preventScroll: true });
  if (place) announce(`${place.name} 앞입니다. 자유롭게 걸어보세요.`);
}
function leaveVenue(destination: 'street' | 'front' | 'history') {
  if (mode !== 'venue') return;
  enterToken++;
  stopRoomHush();
  const switched = venueSwitched;
  venueSwitched = false;
  venueBackUrl = null;
  // 방에서 나올 때 잠깐 어두워졌다가 거리가 밝아진다
  if (world.inRoom) {
    curtain.classList.add('on');
    void curtain.offsetWidth;
  }
  const endedSlug = room.endedSlug;
  room.close();
  spot = 'seat';
  moving = false;
  syncSpotSound();
  // 나올 때 적은 이어 보기 자리를 입장 버튼에 보인다
  syncDoor();
  world.leaveRoom(endedSlug);
  root.dataset.render = raf ? 'on' : 'off';
  sound.pause(false);
  root.classList.remove('inside');
  world.setDoorOpen(null);
  if (destination === 'street') returnToStreet(outside);
  else {
    if (at) standAt(chosen ? inspect(at, chosen) : overview(at));
    setMode('front');
  }
  outside = null;
  startRendering();
  requestAnimationFrame(() => curtain.classList.remove('on'));
  if (destination === 'front' && history.state?.street === 'venue') {
    if (switched && at && chosen) venueBackUrl = frontUrl(at, chosen);
    history.back();
  } else if (at && (switched || destination === 'front')) {
    history.replaceState(history.state, '', frontUrl(at, chosen));
    streetPageChanged();
  }
  frame(performance.now());
  if (at) focusSelection();
}
addEventListener('popstate', () => {
  if (sheetBack) {
    sheetBack = false;
    const then = sheetThen;
    sheetThen = null;
    then?.();
    return;
  }
  if (!sheet.hidden) {
    closeSheet(false);
    return;
  }
  if (leaving) {
    leaving = false;
    return;
  }
  if (venueBackUrl) {
    const url = venueBackUrl;
    venueBackUrl = null;
    if (mode === 'front' && at) history.replaceState(history.state, '', url);
    return;
  }
  if (mode === 'venue') {
    leaveVenue(arrivedAtStreet(placeUrl(null) + options()) ? 'street' : 'history');
    return;
  }
  if (mode === 'arcade') {
    const home = arrivedAtStreet(placeUrl(null) + options());
    leaveArcade(true, home);
    if (home) return;
  }
  if (isCabinetPath(location.pathname)) {
    if (at) {
      at = null;
      delete root.dataset.at;
      world.setSelected(null);
    }
    if (mode === 'travel') travel = null;
    const id = ((new URLSearchParams(location.search).get('at') || 'bar') as VenueId);
    history.replaceState({}, '', cabinetUrl(id));
    if (!params.has('shot')) Object.assign(rig, CABINET_POSES[id] ?? CABINET_POSE);
    setMode('street');
    frame(performance.now());
    return;
  }
  const p = readPlace(location.pathname, location.search);
  const w = bySlug(p.work);
  const v = w ? venueById(workVenue(w))! : p.venue;
  if (!v && (mode === 'front' || mode === 'travel')) leaveFront(true);
  else if (v && (mode === 'street' || (mode === 'front' && at !== v))) go(v.id, w?.slug, false);
});
addEventListener('popstate', streetPageChanged);

// ── 거리의 오락기 ────────────────────────────────────────────
function approachDots(draw: boolean) {
  if (root.inert || mode !== 'street' || program.open || gacha.busy) return;
  stopWalking();
  program.compact();
  const arrive = () => {
    // 걷기가 몇 cm 일찍 끝나도 코인 투입과 복귀 시점은 항상 같은 자리에 둔다.
    standAt(GACHA_POSE);
    setMode('street');
    stopWalking();
    world.needsRender = true;
    machine.hidden = false;
    if (!draw) {
      machine.focus({ preventScroll: true });
      announce('닷츠 기계에 도착했어요. 기계를 누르면 키캡을 뽑아요.');
      return;
    }
    void gacha.play(root, {
      move(frame, index) {
        dotsClose = frame.close;
        world.gacha.move(frame, index);
        world.needsRender = true;
      },
      origin() {
        const ball = world.gacha.ball;
        const v = ball.getWorldPosition(ball.position.clone()).project(world.camera);
        return { x: (1 + v.x) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2 };
      },
    });
  };
  if (Math.hypot(rig.x - GACHA_POSE.x, rig.z - GACHA_POSE.z) < .15) arrive();
  else goTo(GACHA_POSE, arrive, draw);
}
machine.onclick = () => { if (!machine.hidden) approachDots(true); };

let arcadeSession: AbortController | null = null;
let activeCabinet: VenueId = 'bar';
let stepChase: ReturnType<typeof import('../games/stepchase').mountStepChase> | null = null;
cabinets.forEach((button) => button.onclick = () => {
  if (root.inert || mode !== 'street' || button.hidden) return;
  const id = button.dataset.at as VenueId;
  const cabinetSpec = CABINETS.find((c) => c.venue === id)!;
  activeCabinet = id;
  sound.wake();
  if (Math.hypot(rig.x - cabinetSpec.x, rig.z - cabinetSpec.z) <= 3.5) enterArcade();
  else goTo(CABINET_POSES[id], enterArcade, true);
});

function enterArcade() {
  curtain.classList.remove('on');
  stopWalking();
  const bus = wake();
  sound.pause(true);
  stop();
  setMode('arcade');
  root.inert = true;
  pushPlay({ street: 'arcade', at: activeCabinet }, cabinetUrl(activeCabinet, true));
  arcade.hidden = false;
  arcade.innerHTML = `
    <header class="arcade-top"><button type="button">거리로 나가기</button></header>
    <div class="arcade-screen"><p role="status">오락기를 켜는 중</p></div>`;
  const session = (arcadeSession = new AbortController());
  const { signal } = session;
  const screen = arcade.querySelector<HTMLElement>('.arcade-screen')!;
  arcade.querySelector('button')!.addEventListener('click', () => at ? exitToStreet() : leaveArcade(), { signal });
  arcade.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    leaveArcade();
  }, { signal });
  arcade.focus({ preventScroll: true });
  void import('../games/stepchase').then(({ mountStepChase }) => {
    if (signal.aborted) return;
    screen.replaceChildren();
    stepChase = mountStepChase(screen, { audio: bus.ctx, output: bus.work, high: world.high });
    if (document.activeElement === arcade) screen.querySelector<HTMLElement>('.stepchase')?.focus({ preventScroll: true });
  }).catch(() => {
    if (!signal.aborted) screen.innerHTML = '<p role="status">오락기를 켜지 못했습니다.</p>';
  });
}

function leaveArcade(fromHistory = false, home = false) {
  if (mode !== 'arcade') return;
  arcadeSession?.abort();
  arcadeSession = null;
  stepChase?.dispose();
  stepChase = null;
  arcade.hidden = true;
  arcade.replaceChildren();
  root.inert = false;
  sound.pause(false);
  if (home) returnToStreet();
  else {
    setMode(at ? 'front' : 'street');
    program.compact();
  }
  if (!document.hidden) startRendering();
  frame(performance.now());
  if (home) return;
  if (at) focusSelection();
  else cabinets.find((b) => b.dataset.at === activeCabinet)?.focus({ preventScroll: true });
  if (!fromHistory) history.back();
}

// ── 장면 위 버튼 맞추기 ──────────────────────────────────────
function put(el: HTMLElement, r: ScreenRect | null, pad = 0) {
  if (!r || r.w < 8 || r.h < 6 || r.x > innerWidth || r.y > innerHeight || r.x + r.w < 0 || r.y + r.h < 0) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  el.hidden = false;
  el.style.transform = `translate(${(r.x - pad).toFixed(1)}px, ${(r.y - pad).toFixed(1)}px)`;
  el.style.width = `${(r.w + pad * 2).toFixed(1)}px`;
  el.style.height = `${(r.h + pad * 2).toFixed(1)}px`;
}
const near = (q: Quad, max: number) => q.some((p) => Math.hypot(p.x - rig.x, p.z - rig.z) < max);
/** 버튼을 올릴 안내판: 17m 안에서 판 앞쪽에 서 있고, 판 가운데가 화면 안에 든 것 중 가장 가까운 판(없으면 -1) */
let signAt = -1;
/** 그 판의 작품 줄 가운데 화면에서 가장 작은 줄 높이(px) */
let signRow = Infinity;
function pickSign() {
  let best = -1,
    bestD = 17;
  SIGNS.forEach((sg, i) => {
    const d = Math.hypot(rig.x - sg.x, rig.z - sg.z);
    if (d >= bestD) return;
    const n = signNormal(sg);
    if ((rig.x - sg.x) * n.x + (rig.z - sg.z) * n.z < 0.3) return;
    const pts = world.projectPts(world.signAnchors(i).board, innerWidth, innerHeight);
    if (!pts) return;
    const cx = pts.reduce((a, p) => a + p.x, 0) / 4,
      cy = pts.reduce((a, p) => a + p.y, 0) / 4;
    if (cx < 0 || cx > innerWidth || cy < 0 || cy > innerHeight) return;
    best = i;
    bestD = d;
  });
  return best;
}
/**
 * 비스듬히 선 판 위의 띠(안내판의 줄): 버튼을 그 평행사변형에 꼭 맞춘다(이웃 줄을 덮지 않게).
 * 화면에 놓인 띠의 높이(px, 윗변에 수직)를 돌려준다. 숨기면 0
 */
function putQuad(el: HTMLElement, q: Quad | null) {
  const p = q ? world.projectPts(q, innerWidth, innerHeight) : null;
  if (!p) {
    if (!el.hidden) el.hidden = true;
    return 0;
  }
  const [bl, , tr, tl] = p;
  const area = Math.abs((tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x));
  if (area < 60 || Math.max(tl.x, tr.x, bl.x) < 0 || Math.min(tl.x, tr.x, bl.x) > innerWidth) {
    if (!el.hidden) el.hidden = true;
    return 0;
  }
  el.hidden = false;
  el.style.width = el.style.height = '100px';
  const f = (n: number) => (n / 100).toFixed(4);
  el.style.transform = `matrix(${f(tr.x - tl.x)}, ${f(tr.y - tl.y)}, ${f(bl.x - tl.x)}, ${f(bl.y - tl.y)}, ${tl.x.toFixed(1)}, ${tl.y.toFixed(1)})`;
  return area / Math.hypot(tr.x - tl.x, tr.y - tl.y);
}
/** 비스듬히 볼 때도 바깥 벽이나 아래 작품을 누르면 채널이 열리지 않도록 네 모서리에 맞춘다. */
function placeChannel(link: HTMLAnchorElement, q: Quad | null) {
  const rect = q ? world.project(q, innerWidth, innerHeight) : null;
  if (!rect && link.hidden) return;
  put(link, rect);
  if (!q || !rect || link.hidden) return;
  const corners = world.projectPts(q, innerWidth, innerHeight)!;
  link.style.clipPath = `polygon(${corners.map(p => `${(p.x - rect.x).toFixed(1)}px ${(p.y - rect.y).toFixed(1)}px`).join(',')})`;
}
// 보행자와 조명은 계속 움직이지만 버튼이 붙은 표지판·정면·문은 고정이다.
// 눈높이 흔들림, 렌즈 시프트, 화면 회전, 걸음이 끝난 순간과 작품 전환도 구분한다.
let placed: { camera: Matrix4; lens: Matrix4; width: number; height: number; mode: Mode;
  at: Venue | null; chosen: Work | null; step: boolean } | undefined;
function place() {
  if (!world) return;
  const W = innerWidth,
    H = innerHeight;
  const { matrixWorld, projectionMatrix } = world.camera;
  if (placed && placed.width === W && placed.height === H && placed.mode === mode
    && placed.at === at && placed.chosen === chosen && placed.step === stepping()
    && placed.camera.equals(matrixWorld) && placed.lens.equals(projectionMatrix)) return;
  placed = {
    camera: placed ? placed.camera.copy(matrixWorld) : matrixWorld.clone(),
    lens: placed ? placed.lens.copy(projectionMatrix) : projectionMatrix.clone(),
    width: W, height: H, mode, at, chosen, step: stepping(),
  };
  const x = rig.x.toFixed(2), z = rig.z.toFixed(2), yaw = rig.yaw.toFixed(3);
  if (root.dataset.x !== x) root.dataset.x = x;
  if (root.dataset.z !== z) root.dataset.z = z;
  if (root.dataset.yaw !== yaw) root.dataset.yaw = yaw;
  program.bearing(rig.yaw);
  const A = world.anchors;
  const live = mode === 'street' || mode === 'front' || mode === 'travel';
  cabinets.forEach((button, i) => {
    const c = CABINETS[i], dx = rig.x - c.x, dz = rig.z - c.z;
    const { screen, face } = world.cabinet[i];
    // 안내판 뒤에 숨은 오락기가 앞의 작품 줄을 가로채지 않도록 브라운관까지의 시선을 확인한다.
    const visible = mode === 'street' && !params.has('shot') && Math.hypot(dx, dz) < 13
      && dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) > 0.45
      && !sightBlocked(rig.x, rig.z, screen);
    putQuad(button, visible ? face : null);
  });
  const dx = rig.x - GACHA.x, dz = rig.z - GACHA.z;
  const facingDots = dx * Math.sin(GACHA.yaw) + dz * Math.cos(GACHA.yaw);
  putQuad(machine, mode === 'street' && !params.has('shot') && facingDots > 0.62 && Math.hypot(dx, dz) < 10 ? world.gacha.bounds : null);
  // 안내판: 가까이 마주 선 판 하나에만 버튼을 겹친다(모든 판의 줄 짜임이 같다)
  signAt = live ? pickSign() : -1;
  world.setActiveSign(signAt);
  const S = signAt >= 0 ? world.signAnchors(signAt) : null;
  signHeads.forEach((b) => putQuad(b, S ? S.heads.get(b.dataset.go!)! : null));
  let row = Infinity;
  signLines.forEach((b) => {
    const h = putQuad(b, S ? S.lines.get(b.dataset.line!)! : null);
    if (h) row = Math.min(row, h);
  });
  signRow = row;
  const board = mode === 'street' || mode === 'front' ? S : null;
  putQuad(signOpen, coarse && board ? board.board : null);
  putQuad(signZoom, !coarse && board ? board.title : null);
  // 멀리 보이는 건물 정면: 누르면 그 앞으로
  facades.forEach((b) => {
    const id = b.dataset.go as VenueId;
    const q = A.facades.get(id)!;
    put(b, mode === 'street' && near(q, 60) && !near(q, 13) ? world.project(q, W, H) : null);
  });
  // 가까이 선 건물의 포스터와 문
  const edges: { left: HTMLElement[]; right: HTMLElement[] } = { left: [], right: [] };
  posters.forEach((b) => {
    const q = A.posters.get(b.dataset.work!);
    const v = venueById(b.dataset.venue)!;
    const show = q && live && near(q, 16) && facing(v);
    const r = show ? world.project(q, W, H) : null;
    // 화면 밖 작품은 명판을 가리지 않도록 위쪽 한 줄에 작은 표지로 모은다.
    if (r && at === v && mode === 'front' && W < 700 && (r.x + r.w < 12 || r.x > W - 12)) {
      edges[r.x > W / 2 ? 'right' : 'left'].push(b);
    } else {
      b.classList.remove('edge');
      if (b.dataset.edge) delete b.dataset.edge;
      put(b, r, 4);
    }
  });
  if (at && (edges.left.length || edges.right.length)) {
    const order = venuePosterOrder(at).map(w => w.slug);
    const width = Math.min(46, Math.floor((W - 20) / (edges.left.length + edges.right.length)));
    for (const side of [edges.left, edges.right]) {
      side.sort((a, b) => order.indexOf(a.dataset.work!) - order.indexOf(b.dataset.work!));
      side.forEach((b, i) => {
        const x = side === edges.left ? (10 + i * width) + 'px' : `calc(100vw - ${10 + (side.length - i) * width}px)`;
        b.hidden = false;
        b.classList.add('edge');
        b.dataset.edge = side === edges.left ? 'left' : 'right';
        b.style.width = width + 'px';
        b.style.height = '';
        b.style.transform = `translateX(${x})`;
      });
    }
  }
  if (barChalk.length) {
    const jump = $<HTMLButtonElement>('#set-list-jump');
    jump.hidden = mode !== 'front' || at?.id !== 'bar' || !!(chosen && barChalkSet.has(chosen.slug));
    chalkLines.forEach((b) => {
      const q = A.chalkLines.get(b.dataset.work!);
      const visible = !!q && live && near(q, 6) && inFrontOfBarBoard(rig.x, rig.z);
      putQuad(b, visible ? q : null);
    });
  }
  // 입간판과 차양 위 큰 포스터: 그 건물을 바라보고 가까우면(큰 포스터는 멀리서도) 눌러서 그 작품으로
  features.forEach((b) => {
    const q = A.features.get(b.dataset.feature!);
    const fv = venueById(b.dataset.venue)!;
    const distance = fv.id === 'cinema' ? 30 : fv.id === 'bar' ? 19 : 16;
    const show = q && live && near(q, distance) && facing(fv);
    put(b, show ? world.project(q, W, H) : null, 4);
  });
  const v = at;
  // 건물 앞에 서지 않고 걸어서 다가왔으면 마주 본 건물의 문도 누를 수 있다. 정면 버튼은 13m 안에서 사라지고
  // 52번가 카드룸에는 포스터가 없어서, 이것이 없으면 문 앞에 서도 누를 것이 없었다
  doorNear = !v && (mode === 'street' || mode === 'travel') ? nearDoor(A.facades) : null;
  const dv = v ?? doorNear;
  const doorQ = dv ? A.doors.get(dv.id) : null;
  const dr = doorQ && (mode === 'front' || mode === 'travel' || mode === 'street') ? world.project(doorQ, W, H) : null;
  // 입장 버튼은 건물 앞에 서 있으면 늘 화면 아래 가운데에. 장면 속 문은 투명한 버튼으로 겹쳐 눌러도 들어간다
  // 포스터를 바꾸며 옮겨 서는 동안에도 아래 줄(이전·입장·다음)을 그대로 둔다
  const standing = mode === 'front' || stepping();
  const showDoor = !!(v && standing && (chosen || v.game));
  if (door.hidden === showDoor) door.hidden = !showDoor;
  const showInfo = mode === 'front' && !!chosen;
  if (frontInfo.hidden === showInfo) frontInfo.hidden = !showInfo;
  // 이전·다음 작품: 벽 포스터가 둘 이상인 건물 앞에서(52번가 카드룸은 고를 작품이 없다)
  const showSteps = !!(v && standing && chosen && venueAssignment.get(v.id)!.wall.length > 1);
  if (posterPrev.hidden === showSteps) posterPrev.hidden = posterNext.hidden = !showSteps;
  put(doorSpot, dr, 4);
  const chalkOrigin = !!(chosen && v && mode === 'front' && barChalkSet.has(chosen.slug) && chosen.originalUrl);
  const linkQ = !chalkOrigin && chosen && v && mode === 'front' ? A.links.get(chosen.slug) : null;
  const showChannel = live && near(A.channel, 16) && facing(venueById('hall')!);
  placeChannel(channel, showChannel ? A.channel : null);
  const outside = mode === 'street' || mode === 'front';
  const banner = A.hallBanner;
  const visibleBanner = outside && banner && near(banner, 16)
    && !sightBlocked(rig.x, rig.z, banner[0]) && !sightBlocked(rig.x, rig.z, banner[1]);
  placeChannel(hallBanner, visibleBanner ? banner : null);
  A.shorts.forEach((q, i) => {
    const s = SHORTS_POSTERS[i];
    const dx = rig.x - s.x, dz = rig.z - s.z;
    const visible = outside && dx * s.nx + dz * s.nz > 0.2 && dx * dx + dz * dz < 100 && !sightBlocked(rig.x, rig.z, s);
    placeChannel(shortsLinks[i], visible ? q : null);
  });
  origin.classList.toggle('chalk-origin', chalkOrigin);
  if (chalkOrigin) {
    origin.hidden = false;
    origin.style.transform = origin.style.width = origin.style.height = '';
  } else {
    put(origin, linkQ ? world.project(linkQ, W, H) : null, 3);
  }
  return true;
}
let doorNear: Venue | null = null;
/** 정면 앞쪽 13m 안에서 바라보고 있는 건물(여럿이면 문이 가장 가까운 것) */
function nearDoor(facades: Map<VenueId, Quad>) {
  let best: Venue | null = null,
    bd = Infinity;
  for (const u of VENUES) {
    const ahead = (rig.x - u.x) * u.nx + (rig.z - u.z) * u.nz;
    if (ahead < 0.5 || !near(facades.get(u.id)!, 13) || !facing(u)) continue;
    const p = onFacade(u, u.door.u);
    const d = Math.hypot(p.x - rig.x, p.z - rig.z);
    if (d < bd) [best, bd] = [u, d];
  }
  return best;
}
/** 그 건물 정면을 대체로 바라보고 있는가 */
function facing(v: Venue) {
  const fx = -Math.sin(rig.yaw),
    fz = -Math.cos(rig.yaw);
  return fx * -v.nx + fz * -v.nz > 0.2;
}
/** 직접 걸어 다가와 포스터·명판·문을 보는 자리도 건물 앞으로 친다. */
function readingFacade() {
  for (const v of VENUES) {
    const dx = rig.x - v.x, dz = rig.z - v.z;
    const ahead = dx * v.nx + dz * v.nz;
    const across = dx * v.nz - dz * v.nx;
    if (ahead > 0 && ahead <= 4.8 && Math.abs(across) <= v.width / 2 && facing(v)) return true;
    if (Math.abs(across) <= 1.2 && Math.abs(ahead - v.stand) <= 0.8 && facing(v)) return true;
  }
  return false;
}
root.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('#sign button, .facade, #street-speech a');
  if (!b) return;
  if (b instanceof HTMLAnchorElement) {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    if (mode === 'travel' && travel?.free) cancelTravel();
  }
  if (mode !== 'street' && mode !== 'front') return;
  // 손가락으로 누르기에 줄이 작은 안내판이면 그 판을 크게 펼친다(마우스·키보드는 그대로 그 줄로 간다)
  if (b.closest('#sign') && ev.detail > 0 && (lastPointer === 'touch' || lastPointer === 'pen') && signRow < FINGER) {
    openSheet(b);
    return;
  }
  pick(b.dataset.go as VenueId, b.dataset.work);
});
// 먼 안내판 위의 작은 글씨도 읽을 수 있도록 짚은 줄의 이름을 크게 보여 준다.
const signCaption = $('.sign-caption');
const signZoom = $<HTMLButtonElement>('#sign-zoom');
function caption(ev: Event) {
  const row = (ev.target as Element).closest<HTMLButtonElement>('button');
  if (!row || row.hidden || (mode !== 'street' && mode !== 'front')) return;
  if (ev instanceof PointerEvent && ev.pointerType !== 'mouse') return;
  if (ev.type === 'focusin' && !row.matches(':focus-visible')) return;
  const box = row.getBoundingClientRect();
  signCaption.textContent = row.textContent;
  signCaption.toggleAttribute('data-shortcut', !coarse && row !== signZoom);
  signCaption.hidden = false;
  const w = signCaption.offsetWidth, h = signCaption.offsetHeight;
  const x = box.right + w + 24 < innerWidth ? box.right + 12 : box.left - w - 12;
  signCaption.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
  signCaption.style.top = Math.max(8, Math.min(innerHeight - h - 8, box.top + (box.height - h) / 2)) + 'px';
}
for (const area of [$('#sign'), signZoom]) {
  area.addEventListener('focusin', caption);
  area.addEventListener('pointerover', caption);
  for (const t of ['focusout', 'pointerout', 'click']) area.addEventListener(t, () => { signCaption.hidden = true; });
}
// 키보드로 안내판 버튼에 초점이 가면: 가까이 마주 선 안내판이 없을 때만 들머리 안내판 앞으로 옮겨 선다
root.addEventListener('focusin', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('#sign button');
  if (!b || mode !== 'street') return;
  if (b.hidden || signAt < 0) {
    Object.assign(rig, startPose(), { vx: 0, vz: 0 });
    place();
  }
});

// ── 크게 펼친 안내판(터치, 지도 클릭, Z) ───────────────────────────
// 휴대폰 첫 화면의 안내판은 줄이 7~11px라 손가락으로 고르기 어렵다. 손가락으로 판을 누르면
// 그 판에 적힌 글(지금 여기, 작은 지도, 건물마다 방향·거리, 작품 줄)이 화면 아래에서 크게 올라온다.
// 줄을 누르면 판의 줄을 누른 것과 같이 그 건물·작품 앞으로 걷고, 바깥·닫기·Esc·뒤로 가기로 닫는다.
/** 손가락으로 누를 만한 줄의 높이(px). 판의 줄이 이보다 낮으면 크게 펼친다 */
const FINGER = 44;
const sheet = $('#sign-sheet');
const signOpen = $<HTMLButtonElement>('#sign-open');
/** 마지막으로 누른 것(mouse, touch, pen) */
let lastPointer = '';
root.addEventListener('pointerdown', (ev) => (lastPointer = ev.pointerType), true);
/** 펼친 안내판을 연 줄(닫으면 초점을 돌려준다) */
let sheetFrom: HTMLElement | null = null;
/** 펼친 안내판을 닫으며 부른 뒤로 가기: popstate에서 거르고, 그 기록으로 돌아온 뒤 sheetThen을 한다 */
let sheetBack = false;
let sheetThen: (() => void) | null = null;
signOpen.onclick = () => {
  if (mode === 'street' || mode === 'front') openSheet(null);
};
signZoom.onclick = () => openSheet(signZoom);
function openSheet(from: HTMLElement | null) {
  const info = signAt >= 0 ? world.signText(signAt) : null;
  if (!info || !sheet.hidden) return;
  signCaption.hidden = true;
  const navText = (sel: string) => root.querySelector(sel)?.textContent ?? '';
  sheet.innerHTML = `
    <div class="sheet-panel">
      <header class="sheet-top">
        <div class="sheet-title">
          <p class="sheet-kicker" aria-hidden="true">Art Street</p>
          <h2 id="sign-sheet-title">아트스트리트<span class="sr"> 안내판</span></h2>
          <p class="sheet-here"><b>지금 여기</b> · ${rig.z >= 15 && !at && SIGNS[signAt].id === 'gallery' ? '남쪽 들머리 · 갤러리 쪽' : e(info.here)}</p>
        </div>
        <canvas class="sheet-map" aria-hidden="true" style="aspect-ratio: ${SIGN_MAP_ASPECT.toFixed(4)}"></canvas>
        <button class="sheet-close" type="button"><span aria-hidden="true">×</span><span class="sr">안내판 닫기</span></button>
      </header>
      <ul class="sheet-list">${info.groups
        .map(
          (g) => `<li class="sheet-group"${g.here ? ' data-here' : ''}>
          <button class="sheet-head" type="button" data-go="${g.venue.id}">
            <span class="sheet-name" aria-hidden="true"><i>${g.arrow}</i>${e(g.venue.name)}</span>
            <span class="sheet-meta" aria-hidden="true">${e(g.venue.kind)} · ${g.here ? '바로 앞' : `${g.dist} M`}</span>
            <span class="sr">${e(navText(`#sign .head[data-go="${g.venue.id}"]`))}</span>
          </button>
          <ul>${g.works
            .map((w) => {
              const line = root.querySelector<HTMLElement>(`#sign .line[data-line="${CSS.escape(w.slug)}"]`);
              const work = line?.dataset.work ? ` data-work="${e(line.dataset.work)}"` : '';
              const seen = line?.dataset.watched ? ` data-watched="${e(line.dataset.watched)}"` : '';
              const mark = seen
                ? '<span class="sheet-mark" aria-hidden="true"><svg viewBox="0 0 24 16" width="22" height="15"><path class="stub" d="M2 2h20v3.2a2.8 2.8 0 0 0 0 5.6V14H2v-3.2a2.8 2.8 0 0 0 0-5.6Z"/><path class="chk" d="m8.2 8.2 2.6 2.6 5.2-5.4"/></svg></span>'
                : '';
              return `<li><button class="sheet-line" type="button" data-go="${g.venue.id}"${work}${seen}><span class="sheet-label" aria-hidden="true">${e(w.label)}</span>${mark}<span class="sr">${e(line?.textContent ?? w.label)}</span></button></li>`;
            })
            .join('')}</ul>
        </li>`,
        )
        .join('')}</ul>
    </div>`;
  keys.clear();
  rig.vx = rig.vz = rig.turn = 0;
  wheelV = yawFling = 0;
  sheetFrom = from;
  sheet.hidden = false;
  document.getElementById('night-guide')!.inert = true;
  root.inert = true;
  // 같은 주소에 기록 하나: 뒤로 가기는 안내판만 닫는다
  history.pushState({ street: 'sign' }, '', location.pathname + location.search);
  const map = sheet.querySelector<HTMLCanvasElement>('.sheet-map')!;
  const w = map.getBoundingClientRect().width;
  if (w > 0) {
    map.width = Math.round(w * Math.min(devicePixelRatio || 1, 3));
    map.height = Math.round(map.width / SIGN_MAP_ASPECT);
    drawSignMap(map, info.map);
  }
  sheet.focus({ preventScroll: true });
}
/**
 * 펼친 안내판을 닫는다. back이면 연 기록을 뒤로 가기로 거둔다(뒤로 가기로 닫았으면 false).
 * then은 연 기록을 거두고 그 아래 기록으로 돌아온 뒤에 한다
 */
function closeSheet(back = true, refocus = true, then?: () => void) {
  if (sheet.hidden) return;
  sheet.hidden = true;
  document.getElementById('night-guide')!.inert = false;
  sheet.replaceChildren();
  root.inert = false;
  if (refocus && sheetFrom && !sheetFrom.hidden) sheetFrom.focus({ preventScroll: true });
  sheetFrom = null;
  if (back && history.state?.street === 'sign') {
    sheetBack = true;
    sheetThen = then ?? null;
    history.back();
  } else then?.();
}
/**
 * 펼친 안내판에서 고른 곳으로 걷는다. 판의 줄을 바로 누른 것과 같은 기록을 남긴다: 거리에서 건물 앞으로 온 기록이면
 * 그 기록을 고른 곳으로 고쳐 쓰고, 주소로 바로 들어온 건물 앞이면 거리로 고쳐 쓴 뒤 고른 곳을 쌓는다.
 * (처음 건물 앞 기록이 뒤에 남으면 화면의 ‘거리로 돌아가기’·Esc가 그 주소로 가면서 화면은 거리에 남았다)
 */
function pick(id: VenueId, slug?: string) {
  if (mode === 'front') {
    if (history.state?.street === 'front') {
      leaveFront(false, true);
      go(id, slug, 'replace');
      return;
    }
    leaveFront(false);
  }
  go(id, slug);
}
sheet.addEventListener('click', (ev) => {
  const t = ev.target as Element;
  // 판 바깥(어두운 거리)이나 닫기
  if (t === sheet || t.closest('.sheet-close')) {
    closeSheet();
    return;
  }
  const b = t.closest<HTMLElement>('button[data-go]');
  if (!b) return;
  // 연 기록을 거둔 다음 고른 곳으로 걷는다
  const id = b.dataset.go as VenueId,
    slug = b.dataset.work;
  closeSheet(true, false, () => pick(id, slug));
});
sheet.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  ev.preventDefault();
  ev.stopPropagation();
  closeSheet();
});

// ── 안내 문구 ────────────────────────────────────────────────
let hinted = new Set<string>();
function showHint(kind: 'street' | 'front' | 'cafe') {
  if (hinted.has(kind)) return;
  hinted.add(kind);
  hint.innerHTML =
    kind === 'cafe'
      ? coarse
        ? '아래 ‘테이블에 앉기’나 불 켜진 문을 누르면 카드 테이블에 앉습니다'
        : '아래 ‘테이블에 앉기’나 불 켜진 문을 누르면 카드 테이블에 앉습니다 · <span class="k">Esc</span> 물러서기'
      : kind === 'street'
      ? coarse
        ? '끌어서 둘러보기 · 바닥을 누르면 그곳으로 걸어갑니다 · 안내판을 누르면 크게 펼쳐집니다'
        : '끌어서 둘러보기 · <span class="k">↑↓←→</span> 걷기 · 바닥을 누르면 그곳으로 · 안내판을 누르면 그 건물로'
      : coarse
        ? '작품이나 ‹ ›로 다른 작품 · 아래 ‘입장’을 누르면 들어갑니다'
        : '<span class="k">↑↓←→</span> 걷기 · <span class="k">[ ]</span> 다른 작품 · 아래 ‘입장’을 누르면 들어갑니다 · <span class="k">Esc</span> 물러서기';
  hint.classList.remove('gone');
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => hint.classList.add('gone'), 9000);
}
let hintTimer = 0;

// ── 크기 ─────────────────────────────────────────────────────
function resize() {
  if (!world) return;
  world.resize(innerWidth, innerHeight);
  roomStill = false;
  if (world.lobby) room.placeFrame(world.roomRect(innerWidth, innerHeight));
  if (mode === 'front' && at && chosen && !travel) standAt(inspect(at, chosen));
  place();
}
addEventListener('resize', resize);
reducedQuery.addEventListener('change', () => world?.setMotion(!reduced()));

// 개발 중 확인용(빌드에는 들어가지 않는다)
if (import.meta.env.DEV) (window as unknown as { __street: unknown }).__street = { get world() { return world; } };

boot().catch((err) => {
  console.error(err);
  loading.fail('거리를 불러오지 못했습니다.');
});
