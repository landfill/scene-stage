import '@fontsource/vt323/400.css';
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/gowun-dodum/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './style.css';
import {
  BASE,
  bySlug,
  detailUrl,
  playUrl,
  readRoute,
  readQuery,
  roomUrl,
  works,
  type Category,
  type Route,
  type Sort,
  type Work,
} from './catalog';
import { cassette, inspect, missing, relatedOf, shell } from './room/views';
import { Shelf } from './room/shelf';
import { TV } from './room/tv';
import { Deck } from './room/deck';
import { onSfxChange, setSfx, sfx, sfxEnabled, wake } from './room/sound';
import { loadWork } from './works';

const siteTitle = '오늘의 장면과 오늘의 무대';
const defaultDesc = '테이프를 꺼내 데크에 넣으면 바로 재생되는, 음악과 영화의 순간을 모은 심야 비디오 아카이브.';
document.querySelector('#app')!.innerHTML = shell();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const room = $('room');
const dialog = $<HTMLDialogElement>('inspect');
const guide = $<HTMLDialogElement>('guide');
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reducedQuery.matches;
const announce = (text: string) => {
  const el = $('announce');
  el.textContent = '';
  requestAnimationFrame(() => (el.textContent = text));
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));

const tv = new TV(reduced);
const deck = new Deck(tv, {
  announce,
  reduced,
  onStamped: (w) => {
    // 손에 들었을 때 보이는 대여 카드도 새 도장으로 바꿔 둔다
    if (current.name !== 'missing' && 'work' in current && current.work.slug === w.slug) inspectWork = null;
  },
});

let current: Route = { name: 'room', category: 'all' };
let selected: Work = works[0];
let inspectWork: Work | null = null;
let busy = false;

// ── 메타 ────────────────────────────────────────────────────
function meta(r: Route) {
  const w = 'work' in r ? r.work : undefined;
  const title = w ? `${w.title}${r.name === 'play' ? ' 감상' : ''} · ${siteTitle}` : siteTitle;
  document.title = title;
  const desc = w?.description || defaultDesc;
  document.querySelector('[name="description"]')?.setAttribute('content', desc);
  document.querySelector('[property="og:title"]')?.setAttribute('content', title);
  document.querySelector('[property="og:description"]')?.setAttribute('content', desc);
  document
    .querySelector('[property="og:image"]')
    ?.setAttribute('content', new URL((w || works[0]).cover, location.origin).href);
}

// ── 선반 ────────────────────────────────────────────────────
const shelf = new Shelf($('shelf'), {
  announce,
  onHover: (w) => choose(w, { quiet: true }),
  onFocus: (w) => choose(w, { quiet: true, url: true }),
});
const ask = $<HTMLInputElement>('ask');
const sortBtns = [...document.querySelectorAll<HTMLButtonElement>('.sort[data-sort]')];
const syncSort = () => sortBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === shelf.query.sort)));
/** 선반 상태를 주소에서 읽어 다시 꽂는다 */
function drawShelf() {
  shelf.query = readQuery();
  ask.value = shelf.query.q;
  syncSort();
  shelf.render();
}
function choose(w: Work, opts: { focus?: boolean; url?: boolean; quiet?: boolean } = {}) {
  if (selected !== w && !opts.quiet) sfx.slide();
  selected = w;
  if (shelf.current !== w || opts.focus) shelf.select(w, !!opts.focus);
  if (tv.state === 'preview') tv.showPreview(w);
  if (opts.url && current.name === 'room') history.replaceState(history.state, '', roomUrl(shelf.query, w.slug));
  room.style.setProperty('--tint', w.ink);
}
/** 선반 상태(분류·찾기·정렬)를 바꾸고 주소에 남긴다 */
function setQuery(patch: Partial<typeof shelf.query>, push: boolean) {
  shelf.query = { ...shelf.query, ...patch };
  if (patch.sort) shelf.render();
  const list = shelf.filter();
  if (list.length && !list.includes(selected)) choose(list[0], { quiet: true });
  else if (list.length === 1) choose(list[0], { quiet: true });
  shelf.select(selected, false);
  const url = roomUrl(shelf.query, selected.slug);
  if (push) history.pushState({}, '', url);
  else history.replaceState(history.state, '', url);
  current = readRoute();
  return list;
}

// ── 손에 든 테이프(꺼내 보기) ─────────────────────────────────
let flipped = false;
function setFlip(on: boolean) {
  flipped = on;
  $('case')?.classList.toggle('flipped', on);
  const b = document.getElementById('ins-flip');
  if (b) {
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('span')!.textContent = on ? '앞면 보기' : '뒷면 보기';
  }
  sfx.slide();
}
function bindCase() {
  const orbit = $('case-orbit'),
    box = $('case');
  let drag: { x: number; y: number; id: number; rx: number; ry: number; moved: boolean } | null = null;
  let ry = 0,
    rx = 0;
  const apply = () => {
    box.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    box.style.setProperty('--rx', rx.toFixed(2) + 'deg');
    orbit.style.setProperty('--gx', (50 + ry * 1.2).toFixed(1) + '%');
    orbit.style.setProperty('--gy', (50 - rx * 1.6).toFixed(1) + '%');
  };
  orbit.addEventListener('pointermove', (e) => {
    if (reduced()) return;
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 6) drag.moved = true;
      ry = Math.max(-55, Math.min(55, drag.ry + dx * 0.35));
      rx = Math.max(-25, Math.min(25, drag.rx - dy * 0.25));
    } else if (e.pointerType === 'mouse') {
      const r = orbit.getBoundingClientRect();
      ry = ((e.clientX - r.left) / r.width - 0.5) * 22;
      rx = -((e.clientY - r.top) / r.height - 0.5) * 16;
    }
    apply();
  });
  orbit.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, rx, ry, moved: false };
    orbit.setPointerCapture(e.pointerId);
  });
  const end = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved;
    drag = null;
    if (!moved && e.type === 'pointerup') setFlip(!flipped);
    // 놓으면 천천히 제자리로
    ry = 0;
    rx = 0;
    box.classList.add('settle');
    apply();
    setTimeout(() => box.classList.remove('settle'), 600);
  };
  orbit.addEventListener('pointerup', end);
  orbit.addEventListener('pointercancel', end);
  orbit.addEventListener('pointerleave', () => {
    if (drag) return;
    ry = rx = 0;
    apply();
  });
}

async function openInspect(w: Work | null, from?: Element | null) {
  if (w && inspectWork === w && dialog.open) return;
  inspectWork = w;
  flipped = false;
  dialog.innerHTML = w ? inspect(w, relatedOf(w)) : missing();
  if (!dialog.open) dialog.showModal();
  if (!w) return;
  void loadWork(w.slug).catch(() => {}); // 감상 모듈을 미리 받아 둔다
  bindCase();
  $('ins-flip').onclick = () => setFlip(!flipped);
  $('ins-close').onclick = () => closeInspect();
  $('ins-play').onclick = () => insertFromHand(w);
  $('ins-title').focus({ preventScroll: true });
  if (reduced()) return;
  const orbit = $('case-orbit');
  const a = from?.getBoundingClientRect(),
    b = orbit.getBoundingClientRect();
  if (a && a.width && b.width) {
    const sx = a.width / b.width,
      sy = a.height / b.height;
    orbit.animate(
      [
        {
          transform: `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${sx}, ${sy}) rotateY(-28deg)`,
          opacity: 0.6,
        },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  dialog.querySelector('.ins-info')?.animate(
    [
      { opacity: 0, transform: 'translateY(14px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 420, delay: 140, easing: 'ease-out', fill: 'backwards' },
  );
}

/** 손에 든 테이프를 선반으로 돌려놓는다(주소를 되돌리고 popstate가 닫는다) */
function closeInspect() {
  if (history.state?.from === 'room') history.back();
  else {
    const slug = inspectWork?.slug;
    history.replaceState({}, '', roomUrl(shelf.query, slug));
    void apply(readRoute());
  }
}
async function dismissInspect() {
  if (!dialog.open) return;
  const w = inspectWork;
  inspectWork = null;
  const orbit = document.getElementById('case-orbit');
  const tape = w && document.getElementById(`tape-${w.slug}`);
  if (orbit && tape && !reduced() && room.dataset.mode === 'room') {
    sfx.slide();
    const a = tape.getBoundingClientRect(),
      b = orbit.getBoundingClientRect();
    if (a.width && b.width) {
      dialog.classList.add('leaving');
      await orbit
        .animate(
          [
            { transform: 'none', opacity: 1 },
            {
              transform: `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${a.width / b.width}, ${a.height / b.height})`,
              opacity: 0.4,
            },
          ],
          { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)' },
        )
        .finished.catch(() => {});
    }
  }
  dialog.classList.remove('leaving');
  dialog.close();
  dialog.replaceChildren();
}

// ── 데크에 넣기 / 꺼내기 ──────────────────────────────────────
async function flyCassette(w: Work, from: DOMRect, to: DOMRect, into: boolean) {
  if (reduced()) return;
  const el = document.createElement('div');
  el.className = 'cassette';
  el.style.setProperty('--ink', w.ink);
  el.style.setProperty('--paper', w.paper);
  el.innerHTML = cassette(w);
  document.body.append(el);
  const width = Math.min(to.width * 0.92, 260);
  el.style.width = width + 'px';
  const h = width * 0.6;
  const at = (r: DOMRect, dy = 0) => `translate(${r.left + r.width / 2 - width / 2}px, ${r.top + r.height / 2 - h / 2 + dy}px)`;
  const flap = $('deck-slot');
  if (into) {
    const big = Math.max(1, Math.min(2, from.width / width));
    const anim = el.animate(
      [
        { transform: `${at(from)} scale(${big}) rotateX(0deg)`, opacity: 0 },
        { transform: `${at(from, -60)} scale(${big}) rotateX(0deg)`, opacity: 1, offset: 0.18 },
        { transform: `${at(to, -to.height * 1.4)} scale(1) rotateX(-22deg)`, opacity: 1, offset: 0.72, easing: 'cubic-bezier(.3,0,.2,1)' },
        { transform: `${at(to, -to.height * 0.2)} scale(1, .9) rotateX(-58deg)`, opacity: 1, offset: 0.88 },
        { transform: `${at(to, to.height * 0.2)} scale(.96, .1) rotateX(-80deg)`, opacity: 0 },
      ],
      { duration: 1080, easing: 'cubic-bezier(.45,0,.25,1)' },
    );
    setTimeout(() => flap.classList.add('open'), 700);
    setTimeout(() => sfx.insert(), 850);
    await anim.finished.catch(() => {});
    flap.classList.remove('open');
  } else {
    flap.classList.add('open');
    const anim = el.animate(
      [
        { transform: `${at(from, from.height * 0.2)} scale(.96, .2) rotateX(-70deg)`, opacity: 0 },
        { transform: `${at(from, -from.height * 0.6)} scale(1) rotateX(-20deg)`, opacity: 1, offset: 0.45 },
        { transform: `${at(to)} scale(${Math.max(1, to.width / width)}) rotateX(0deg)`, opacity: 0 },
      ],
      { duration: 820, easing: 'cubic-bezier(.3,.6,.2,1)' },
    );
    await anim.finished.catch(() => {});
    flap.classList.remove('open');
  }
  el.remove();
}

async function insertFromHand(w: Work) {
  if (busy) return;
  busy = true;
  wake(); // 사용자 제스처 안에서 오디오를 깨운다
  const caseRect = $('case-orbit').getBoundingClientRect();
  // 감상 모듈을 제스처 안에서 화면에 올리고, TV는 카세트가 들어간 뒤 켠다
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const playing = deck.insert(w, true, gate);
  dialog.classList.add('leaving');
  await wait(160);
  inspectWork = null;
  dialog.close();
  dialog.classList.remove('leaving');
  dialog.replaceChildren();
  // 감상 화면으로 바뀌는 것과 동시에 카세트가 데크로 날아간다
  history.pushState({ from: 'inspect' }, '', playUrl(w));
  current = readRoute();
  meta(current);
  await setMode('play');
  await flyCassette(w, caseRect, $('deck-slot').getBoundingClientRect(), true);
  await tv.power(true);
  release();
  busy = false;
  await playing;
}

async function ejectToHand() {
  if (busy || !deck.work) return;
  const w = deck.work;
  if (history.state?.from === 'inspect') history.back();
  else {
    history.replaceState({}, '', detailUrl(w));
    await apply(readRoute(), true);
  }
}

async function ejectSequence(w: Work) {
  busy = true;
  tv.osd('tl', '⏏ EJECT');
  deck.eject();
  await tv.power(false);
  const slot = $('deck-slot').getBoundingClientRect();
  await setMode('room');
  const target = document.getElementById(`tape-${w.slug}`)?.getBoundingClientRect() ?? slot;
  await flyCassette(w, slot, target, false);
  busy = false;
}

// ── 방 모드 전환 ──────────────────────────────────────────────
async function setMode(mode: 'room' | 'play') {
  if (room.dataset.mode === mode) return;
  const change = () => {
    room.dataset.mode = mode;
    if (mode === 'play') window.scrollTo(0, 0);
  };
  type VT = { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => VT }).startViewTransition;
  if (vt && !reduced()) {
    // 창 크기가 바뀌는 등으로 전환이 중단돼도 화면 갱신은 이뤄진다. 세 약속 모두 거부를 받아 둔다.
    const t = vt.call(document, change);
    t.ready.catch(() => {});
    t.updateCallbackDone.catch(() => {});
    await t.finished.catch(() => {});
  } else change();
}

// ── 라우팅 ────────────────────────────────────────────────────
async function apply(r: Route, fromPop = false) {
  const prev = current;
  current = r;
  meta(r);
  if (r.name === 'room') {
    const q = readQuery();
    if (q.category !== shelf.query.category || q.q !== shelf.query.q || q.sort !== shelf.query.sort) drawShelf();
  }
  void prev;
  const w = 'work' in r ? r.work : r.name === 'room' ? bySlug(r.slug) : undefined;
  if (w) choose(w, { quiet: true });

  if (r.name === 'play') {
    if (dialog.open) await dismissInspect();
    await setMode('play');
    if (deck.work?.slug !== r.work.slug) {
      if (tv.state === 'off') void tv.power(true);
      void deck.insert(r.work, false);
    }
    return;
  }
  // 감상 화면을 떠나면 테이프를 꺼낸다
  if (deck.work) await ejectSequence(deck.work);
  else await setMode('room');
  if (tv.state !== 'preview' && tv.state !== 'off') tv.set('preview');
  if (tv.state === 'preview') tv.showPreview(selected, true);

  if (r.name === 'inspect') await openInspect(r.work, document.getElementById(`tape-${r.work.slug}`));
  else if (r.name === 'missing') await openInspect(null);
  else {
    const back = inspectWork;
    await dismissInspect();
    if (fromPop && back) $(`tape-${back.slug}`)?.focus({ preventScroll: true });
  }
}

window.addEventListener('popstate', () => void apply(readRoute(), true));

// ── 입력 ──────────────────────────────────────────────────────
document.addEventListener('click', (ev) => {
  const t = ev.target as Element;
  const a = t.closest<HTMLAnchorElement>('a[data-route]');
  if (a && !(ev as MouseEvent).metaKey && !(ev as MouseEvent).ctrlKey && !(ev as MouseEvent).shiftKey) {
    ev.preventDefault();
    if (busy) return;
    const fromRoom = current.name === 'room';
    history.pushState({ from: fromRoom ? 'room' : current.name }, '', a.pathname === BASE ? roomUrl(shelf.query, selected.slug) : a.pathname);
    void apply(readRoute());
    return;
  }
  const tape = t.closest<HTMLButtonElement>('.tape[data-tape]');
  if (tape) {
    if (busy) return;
    const w = bySlug(tape.dataset.tape)!;
    choose(w, { quiet: true });
    sfx.slide();
    history.replaceState(history.state, '', roomUrl(shelf.query, w.slug));
    history.pushState({ from: 'room' }, '', detailUrl(w));
    current = readRoute();
    meta(current);
    void openInspect(w, tape);
    return;
  }
  const f = t.closest<HTMLButtonElement>('.filter');
  if (f && current.name === 'room') {
    // 칸 이름표: 누르면 그 칸만 펼치고, 다시 누르면 선반 전체로
    const pick = f.dataset.category as Category;
    const category = pick === shelf.query.category ? 'all' : pick;
    sfx.click();
    // '전체 선반 보기'는 찾기어까지 비운다
    if (pick === 'all') ask.value = '';
    const list = setQuery(pick === 'all' ? { category, q: '' } : { category }, true);
    (category === 'all' ? $(`filter-${pick === 'all' ? shelf.current.category : pick}`) : f)?.focus();
    announce(category === 'all' ? `선반 전체, 테이프 ${list.length}개` : `${f.firstChild?.textContent} 칸, 테이프 ${list.length}개`);
    return;
  }
  if (t.closest('#k-eject')) {
    sfx.click();
    void ejectToHand();
    return;
  }
  if (t.closest('#sfx')) {
    setSfx(!sfxEnabled());
    if (sfxEnabled()) {
      wake();
      sfx.click();
    }
    return;
  }
  if (t.closest('#help')) {
    guide.showModal();
    return;
  }
  if (t.closest('#close-guide')) guide.close();
});
const syncSfx = (on: boolean) => {
  const b = $('sfx');
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('span')!.textContent = on ? '효과음 켬' : '효과음 끔';
  b.setAttribute('aria-label', on ? '효과음 끄기' : '효과음 켜기');
  b.classList.toggle('off', !on);
};
onSfxChange(syncSfx);
syncSfx(sfxEnabled());

// 찾기와 정렬
let askTimer = 0;
ask.addEventListener('input', () => {
  clearTimeout(askTimer);
  askTimer = window.setTimeout(() => {
    const list = setQuery({ q: ask.value }, false);
    announce(ask.value.trim() ? (list.length ? `테이프 ${list.length}개를 찾았습니다` : '찾는 테이프가 없습니다') : '선반 전체');
  }, 140);
});
ask.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' || ev.key === 'ArrowDown') {
    ev.preventDefault();
    const first = shelf.visible()[0];
    if (first) choose(first, { focus: true });
  }
});
sortBtns.forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.sort === shelf.query.sort) return;
    sfx.click();
    setQuery({ sort: b.dataset.sort as Sort }, false);
    syncSort();
  }),
);
// 손에 든 테이프: Esc·바깥 누르기는 선반으로 돌려놓기
dialog.addEventListener('cancel', (ev) => {
  ev.preventDefault();
  if (!busy) closeInspect();
});
dialog.addEventListener('click', (ev) => {
  if (ev.target === dialog && !busy) closeInspect();
});
guide.addEventListener('click', (ev) => {
  if (ev.target === guide) guide.close();
});

// 감상 중 단축키
document.addEventListener('keydown', (ev) => {
  if (current.name !== 'play' || dialog.open || guide.open || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const tag = (ev.target as HTMLElement).tagName;
  const onControl = tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'A';
  if ((ev.key === ' ' || ev.key === 'k') && !onControl) deck.toggle();
  else if (ev.key === 'ArrowLeft' && tag !== 'INPUT') deck.skip(-10);
  else if (ev.key === 'ArrowRight' && tag !== 'INPUT') deck.skip(10);
  else if (ev.key === 'm' || ev.key === 'M') deck.toggleMute();
  else if (ev.key === 'f' || ev.key === 'F') deck.fullscreen();
  else if (ev.key !== 'Escape' || !deck.exitFull()) return;
  ev.preventDefault();
});

// 벽시계: 영업 중 표시
function tickClock() {
  const d = new Date();
  $('wall-clock').textContent = `OPEN · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
tickClock();
setInterval(tickClock, 20_000);

// ── 시작: 네온이 들어오고, TV가 켜진다 ────────────────────────
history.scrollRestoration = 'manual';
const first = readRoute();
current = first;
meta(first);
drawShelf();
if ('work' in first) selected = first.work;
else if (first.name === 'room' && first.slug) selected = bySlug(first.slug)!;
choose(selected, { quiet: true });
room.classList.add('boot');
if (first.name === 'play') {
  room.dataset.mode = 'play';
  void tv.power(true).then(() => deck.insert(first.work, false));
} else {
  tv.set('preview');
  tv.showPreview(selected, true);
  void wait(380).then(() => tv.power(true));
  if (first.name === 'inspect') void openInspect(first.work, $(`tape-${first.work.slug}`));
  else if (first.name === 'missing') void openInspect(null);
}
requestAnimationFrame(() => room.classList.add('lit'));
