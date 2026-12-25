// WebGL2를 제공하지 않는 브라우저에서도 같은 거리와 감상실을 이용한다.
// 거리에서 걷는 자리와 포스터를 살펴보는 상태를 구분한다.
import { works, clock, coverSource, type Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { parseSceneTime, sceneStart, resumeAt } from '../player/resume';
import { wake } from '../room/sound';
import { flatGacha } from './flat-gacha';
import { photoWalk } from './flat-walk';
import { CABINET_PATH, CABINET_PLAY_PATH, START, isCabinetPath, overviewPose, readPlace, placeUrl, venueById, venueOf, type Venue } from './layout';
import { loading } from './loading';
import { arrivedAtStreet, exitToStreet, pushPlay, streetPageChanged } from './play-history';
import { icon } from './marquees';
import { perf } from './perf';
import { program, type Choice } from './program';
import { VenueRoom, type StartAt } from './venue';
import './flat.css';

perf.end('bundle');
const app = document.querySelector('#app')!;
app.innerHTML = `
<main class="street still" id="street" data-quality="2d" aria-label="아트스트리트">
  <div class="still-scene" role="region" tabindex="-1" inert></div>
  <section class="still-front" hidden>
    <button type="button" id="back" class="back">${icon('back')}거리로 돌아가기</button>
    <div class="still-info">
      <div class="still-bill">
        <img class="still-cover" alt="" decoding="async" fetchpriority="low" hidden>
        <div><div class="still-place"></div><h1></h1><div class="still-byline"></div><p></p></div>
      </div>
      <div class="still-controls">
        <button type="button" id="enter">${icon('play')}<span></span></button>
        <button type="button" class="still-note" aria-haspopup="dialog">작품 소개</button>
        <button type="button" class="still-list" aria-haspopup="dialog">다른 작품</button>
      </div>
    </div>
  </section>
</main>
<section class="venue" id="venue" aria-labelledby="venue-title" hidden></section>
<section class="arcade" id="arcade" tabindex="-1" hidden></section>`;
const street = app.querySelector<HTMLElement>('#street')!;
const front = street.querySelector<HTMLElement>('.still-front')!;
const scene = street.querySelector<HTMLElement>('.still-scene')!;
const arcade = app.querySelector<HTMLElement>('#arcade')!;
const enter = front.querySelector<HTMLButtonElement>('#enter')!;
const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const machine = flatGacha(street);
const { show, sound } = photoWalk(scene, outside, inspect, reduced);
const room = new VenueRoom(app.querySelector('#venue')!, {
  reduced, onExit: destination => destination === 'street' ? exitToStreet() : exit(),
  onNext(w) {
    selected = w.slug;
    history.replaceState(history.state, '', address(true));
    streetPageChanged();
    playWork(w, true);
  },
});
let venue: Venue | null = null;
let selected = '';
let inside = false;
let session = 0;
let game: ReturnType<typeof import('../games/stepchase').mountStepChase> | null = null;
let link = new URLSearchParams(location.search).get('t');
let linkSlug = readPlace(location.pathname, location.search).work;
const find = (slug?: string | null) => works.find(w => w.slug === slug);
const order = (v: Venue) => works.filter(w => venueOf(w) === v.id).sort((a, b) => b.featuredOrder - a.featuredOrder);
const chosePhoto = new URLSearchParams(location.search).get('view') === '2d';
const home = chosePhoto ? '/?view=2d' : '/';
const address = (play = false) => {
  const path = selected === 'stepchase'
    ? (play ? CABINET_PLAY_PATH : CABINET_PATH) + (venue && venue.id !== 'cafe' ? '?at=' + venue.id : '')
    : placeUrl(venue, find(selected)?.slug, play);
  return chosePhoto ? path + (path.includes('?') ? '&' : '?') + 'view=2d' : path;
};
function startFor(w: Work): StartAt | undefined {
  if (link !== null && w.slug === linkSlug) return { t: sceneStart(parseSceneTime(link), w.runtime), from: 'link' };
  const t = resumeAt(w.slug, w.runtime);
  return t === null ? undefined : { t, from: 'resume' };
}

function position(v: Venue | null, mode: 'street' | 'front', direction = 0) {
  if (v !== venue) selected = '';
  venue = v;
  if (v) {
    street.dataset.at = v.id;
    program.compact();
  } else delete street.dataset.at;
  street.dataset.mode = mode;
  machine.hidden = !!v || mode !== 'street';
  street.inert = false;
  front.hidden = mode !== 'front';
  scene.inert = mode !== 'street';
  program.mode(mode);
  show(v, direction);
}
function outside(v: Venue | null, direction = 0) {
  position(v, 'street', direction);
  if (v) scene.focus({ preventScroll: true });
}
function poster(v: Venue, slug?: string) {
  position(v, 'front');
  const w = !v.game && slug !== 'stepchase' ? find(slug) ?? order(v)[0] : null;
  selected = w?.slug ?? (slug === 'stepchase' ? slug : HOLDEM.slug);
  const stairs = selected === 'stepchase';
  front.querySelector('.still-place')!.textContent = stairs ? '거리 오락기' : v.name;
  const cover = front.querySelector<HTMLImageElement>('.still-cover')!;
  cover.hidden = !w;
  if (w && cover.getAttribute('src') !== coverSource(w)) cover.src = coverSource(w);
  front.querySelector('h1')!.textContent = w?.title ?? (stairs ? 'StepChase' : HOLDEM.title);
  front.querySelector('.still-byline')!.textContent = w?.byline ?? '';
  front.querySelector('p')!.textContent = w ? w.subtitle + '  ·  ' + clock(w.runtime, false) : stairs ? '2D 계단 오르기' : HOLDEM.line;
  const start = w && startFor(w);
  enter.toggleAttribute('data-from', !!start?.t);
  enter.querySelector('span')!.textContent = !w ? '게임하기' : start?.t ? clock(start.t, false) + '부터 보기' : '감상하기';
  front.querySelector<HTMLButtonElement>('.still-note')!.hidden = !w;
  const more = front.querySelector<HTMLButtonElement>('.still-list')!;
  more.hidden = !!w && order(v).length < 2;
  more.textContent = v.game || stairs ? '다른 게임' : '다른 작품';
}
function playWork(w: Work, switching = false) {
  const v = venue!;
  const list = order(v);
  const start = startFor(w);
  if (w.slug === linkSlug) link = null;
  room.open(w, v, { start, switching, nextWork: list[list.indexOf(w) + 1] ?? null });
}
function play() {
  if (inside || !venue) return;
  sound.wake();
  sound.pause(true);
  const stairs = selected === 'stepchase';
  const mode = stairs ? 'arcade' : 'venue';
  pushPlay({ street: mode }, address(true));
  inside = true;
  street.inert = true;
  street.dataset.mode = mode;
  machine.hidden = true;
  program.mode(mode);
  if (stairs) {
    const bus = wake();
    const token = ++session;
    arcade.hidden = false;
    arcade.innerHTML = '<header class="arcade-top"><button type="button">거리로 나가기</button></header><div class="arcade-screen">오락기를 켜는 중</div>';
    const screen = arcade.querySelector<HTMLElement>('.arcade-screen')!;
    arcade.querySelector('button')!.onclick = exitToStreet;
    arcade.focus({ preventScroll: true });
    void import('../games/stepchase').then(({ mountStepChase }) => {
      if (token !== session) return;
      screen.replaceChildren();
      game = mountStepChase(screen, { audio: bus.ctx, output: bus.work, high: false });
    }).catch(() => { if (token === session) screen.textContent = '오락기를 켜지 못했습니다.'; });
  } else if (venue.game) room.openGame(venue);
  else playWork(find(selected)!);
}
function exit() {
  if (inside) history.back();
}
function back() {
  if (history.state?.street === 'front') history.back();
  else {
    history.replaceState({}, '', home);
    streetPageChanged();
    outside(venue);
  }
}
function route() {
  const path = location.pathname;
  const p = readPlace(path, location.search);
  const w = find(p.work);
  const v = w ? venueById(venueOf(w)) : p.venue;
  if (isCabinetPath(path)) poster(venueById(new URLSearchParams(location.search).get('at')) ?? venueById('cafe')!, 'stepchase');
  else if (v) poster(v, w?.slug);
  else outside(venue);
}
function inspect(v: Venue, slug?: string) {
  const replace = !front.hidden;
  // 같은 문을 다시 누르면 방금 감상한 작품으로 돌아간다. 오락기는 문과 별개다.
  poster(v, slug ?? (v === venue && selected !== 'stepchase' ? selected : undefined));
  if (replace) history.replaceState(history.state, '', address());
  else history.pushState({ street: 'front' }, '', address());
  streetPageChanged();
  enter.focus({ preventScroll: true });
}
function choose(c: Choice) {
  if (inside) return;
  if (c === 'dots') {
    if (!front.hidden) {
      history.replaceState({}, '', home);
      streetPageChanged();
    }
    outside(null);
    machine.focus({ preventScroll: true });
    return;
  }
  const v = venueById(c.venue)!;
  if (c.walk && c.slug) return inspect(v, c.slug);
  if (c.walk) {
    sound.wake();
    sound.step(3);
    if (!front.hidden && history.state?.street === 'front') {
      venue = v;
      selected = '';
      history.back();
    } else {
      if (!front.hidden) {
        history.replaceState({}, '', home);
        streetPageChanged();
      }
      outside(v);
    }
    return;
  }
  if (c.time !== undefined && c.slug) {
    linkSlug = c.slug;
    link = String(c.time);
  }
  inspect(v, c.slug);
  play();
}
front.querySelector<HTMLButtonElement>('#back')!.onclick = back;
front.querySelector<HTMLButtonElement>('.still-note')!.onclick = () => program.details(selected);
front.querySelector<HTMLButtonElement>('.still-list')!.onclick = () => { if (venue) program.browse(selected === 'stepchase' ? 'cafe' : venue.id); };
enter.onclick = play;
addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || program.open) return;
  if (inside) { if (!arcade.hidden) exit(); }
  else if (!front.hidden) back();
});
addEventListener('popstate', () => {
  if (!inside) { route(); return; }
  inside = false;
  session++;
  if (arcade.hidden) room.close();
  else {
    game?.dispose();
    game = null;
    arcade.replaceChildren();
    arcade.hidden = true;
  }
  sound.pause(false);
  if (arrivedAtStreet(home)) return outside(venue);
  history.replaceState(history.state, '', address());
  poster(venue!, selected);
  enter.focus({ preventScroll: true });
});
addEventListener('popstate', streetPageChanged);

program.useStillView();
if (program.opening) show(null); // 막이 걷히기 전에 첫 사진을 받는다.
void loading.done(!program.opening).then(() => {
  route();
  // 3D와 같이 작품의 첫 입장에만 쓰는 장면 시각은 읽은 뒤 주소에서 거둔다.
  if (link !== null && find(linkSlug)) history.replaceState(history.state, '', address());
  street.dataset.ready = '1';
  program.ready(choose, () => {}, () => { sound.wake(); sound.toggle(); show(venue); },
    () => venue ? overviewPose(venue) : START);
});
