// WebGL2를 제공하지 않는 브라우저에서도 같은 거리와 감상실을 이용한다.
// 실시간 산책 대신 같은 거리의 다섯 건물을 미리 촬영한 자리에서 둘러본다.
import { works, clock, type Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { parseSceneTime, sceneStart, resumeAt } from '../player/resume';
import { wake, setSfx, sfxEnabled } from '../room/sound';
import { CABINET_PATH, CABINET_PLAY_PATH, isCabinetPath, readPlace, placeUrl, venueById, venueOf, type Venue } from './layout';
import { loading } from './loading';
import { arrivedAtStreet, exitToStreet, pushPlay } from './play-history';
import { icon } from './marquees';
import { perf } from './perf';
import { program, type Choice } from './program';
import { VenueRoom, type StartAt } from './venue';
import './flat.css';

perf.end('bundle');
const app = document.querySelector('#app')!;
app.innerHTML = `
<main class="street still" id="street" data-quality="2d" aria-label="아트스트리트">
  <div class="still-scene" aria-hidden="true"></div>
  <section class="still-front" hidden>
    <button type="button" id="back" class="back">${icon('back')}거리로 돌아가기</button>
    <div class="still-info">
      <div class="still-place"></div>
      <h1></h1><p></p>
      <div class="still-controls">
        <button type="button" id="enter">${icon('play')}<span></span></button>
        <button type="button" class="still-list">다른 작품</button>
      </div>
    </div>
  </section>
</main>
<section class="venue" id="venue" hidden></section>
<section class="arcade" id="arcade" tabindex="-1" hidden></section>`;
const street = app.querySelector<HTMLElement>('#street')!;
const front = street.querySelector<HTMLElement>('.still-front')!;
const scene = street.querySelector<HTMLElement>('.still-scene')!;
const arcade = app.querySelector<HTMLElement>('#arcade')!;
const enter = front.querySelector<HTMLButtonElement>('#enter')!;
const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const room = new VenueRoom(app.querySelector('#venue')!, {
  reduced, onExit: destination => destination === 'street' ? exitToStreet() : exit(),
  onNext(w) {
    history.replaceState(history.state, '', placeUrl(venue, w.slug, true));
    selected = w.slug;
    playWork(w, true);
  },
});
let venue: Venue | null = null;
let selected = '';
let inside = false;
let session = 0;
let game: ReturnType<typeof import('../games/stepchase').mountStepChase> | null = null;
let link = new URLSearchParams(location.search).get('t');
const linkSlug = readPlace(location.pathname, location.search).work;
const find = (slug?: string | null) => works.find(w => w.slug === slug);
const order = (v: Venue) => works.filter(w => venueOf(w) === v.id).sort((a, b) => b.featuredOrder - a.featuredOrder);
const address = (play = false) => selected === 'stepchase' ? (play ? CABINET_PLAY_PATH : CABINET_PATH) : placeUrl(venue, find(selected)?.slug, play);
function startFor(w: Work): StartAt | undefined {
  if (link !== null && w.slug === linkSlug) return { t: sceneStart(parseSceneTime(link), w.runtime), from: 'link' };
  const t = resumeAt(w.slug, w.runtime);
  return t === null ? undefined : { t, from: 'resume' };
}

function show(v: Venue | null, slug?: string) {
  venue = v;
  const w = v && !v.game ? find(slug) ?? order(v)[0] : null;
  selected = w?.slug ?? (v?.game ? slug || HOLDEM.slug : '');
  const mode = v ? 'front' : 'street';
  street.dataset.mode = mode;
  street.inert = false;
  program.mode(mode);
  front.hidden = !v;
  if (!v) {
    scene.style.backgroundImage = '';
    delete street.dataset.at;
    return;
  }
  street.dataset.at = v.id;
  scene.style.backgroundImage = 'url("/street/' + v.id + '.webp")';
  const stairs = selected === 'stepchase';
  front.querySelector('.still-place')!.textContent = stairs ? '거리 오락기' : v.name;
  front.querySelector('h1')!.textContent = w?.title ?? (stairs ? 'StepChase' : HOLDEM.title);
  front.querySelector('p')!.textContent = w ? w.subtitle + '  ·  ' + clock(w.runtime, false) : stairs ? '2D 계단 오르기' : HOLDEM.line;
  const start = w && startFor(w);
  enter.querySelector('span')!.textContent = !w ? '게임하기' : start?.t ? clock(start.t, false) + '부터 보기' : '감상하기';
  front.querySelector('.still-list')!.textContent = v.game ? '게임 목록' : '작품 목록';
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
  const bus = wake();
  const stairs = selected === 'stepchase';
  const mode = stairs ? 'arcade' : 'venue';
  pushPlay({ street: mode }, address(true));
  inside = true;
  street.inert = true;
  street.dataset.mode = mode;
  program.mode(mode);
  if (stairs) {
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
    history.replaceState({}, '', '/');
    show(null);
  }
}
function route() {
  const path = location.pathname;
  const p = readPlace(path, location.search);
  const w = find(p.work);
  if (isCabinetPath(path)) show(venueById('cafe')!, 'stepchase');
  else show(w ? venueById(venueOf(w))! : p.venue, w?.slug);
}
function choose(c: Choice) {
  if (inside) return;
  const replace = !!venue;
  show(venueById(c.venue)!, c.slug);
  if (replace) history.replaceState(history.state, '', address());
  else history.pushState({ street: 'front' }, '', address());
  if (c.walk) enter.focus({ preventScroll: true });
  else play();
}
front.querySelector<HTMLButtonElement>('#back')!.onclick = back;
front.querySelector<HTMLButtonElement>('.still-list')!.onclick = () => { if (venue) program.browse(venue.id); };
enter.onclick = play;
addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || program.open) return;
  if (inside) { if (!arcade.hidden) exit(); }
  else if (venue) back();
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
  if (arrivedAtStreet('/')) {
    const place = venue?.id;
    show(null);
    program.home(place);
    return;
  }
  history.replaceState(history.state, '', address());
  show(venue, selected);
  enter.focus({ preventScroll: true });
});

program.useStillView();
void loading.done(!program.opening).then(() => {
  route();
  street.dataset.ready = '1';
  program.ready(choose, () => {}, () => setSfx(!sfxEnabled()));
});
