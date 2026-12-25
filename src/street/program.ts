// 거리를 짓는 중에도 열어 볼 수 있는 프로그램. Three.js나 개별 작품을 가져오지 않는다.
import { works } from '../catalog';
import { resumePositions } from '../player/resume';
import { refreshFailedPreloads } from '../player/preload-retry';
import { watchedMap } from '../room/rental';
import { setSfx, sfxEnabled, wake } from '../room/sound';
import { CABINET_PATH, VENUES, placeUrl, venueById, type VenueId } from './layout';
import { facade, icon, identity } from './marquees';
import { gacha } from './gacha';
import { drawGuideMap, type Location } from './guide-map';
import { items, programItems, programNote, programRow } from './program-items';
import './program.css';

export type Choice = 'dots' | { venue: VenueId; slug?: string; walk?: boolean; time?: number };
type Group = VenueId | 'all' | 'saved' | 'resume';
const key = 'ss-program-saved';
function readSaved(): Set<string> {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(list)) return new Set(items.filter(i => list.includes(i.slug)).map(i => i.slug));
  } catch { /* 저장소가 막혀도 이번 방문 동안에는 남긴다 */ }
  return new Set();
}
const saved = readSaved();
const params = new URLSearchParams(location.search);
const opening = location.pathname === '/' && !params.has('shot') && !params.has('egg') && !params.has('speech');
const panel = document.createElement('div');
panel.id = 'night-guide';
panel.className = 'night-guide';
panel.dataset.mode = 'loading';
panel.hidden = !opening;
panel.innerHTML = `
  <button type="button" class="st-button st-map" aria-haspopup="dialog" aria-keyshortcuts="M" title="거리 지도 (M)">${icon('compass')}<span><span class="st-street-word">거리 </span>지도</span><kbd aria-hidden="true">M</kbd></button>
  <div class="st-actions">
    <button type="button" class="st-button st-sound" id="sound">${icon('sound')}</button>
    <button type="button" class="st-button st-find" aria-haspopup="dialog" aria-keyshortcuts="/" aria-label="거리 안내와 작품 찾기" title="거리 안내와 작품 찾기 (/)">${icon('glass')}작품 찾기<kbd>/</kbd></button>
  </div>
  <div class="st-help" aria-hidden="true"></div>
  <div class="st-journey" hidden>
    <span aria-hidden="true"><b></b><small></small></span>
    <button class="st-skip st-button" type="button">${icon('jump')}바로 도착</button>
  </div>
  <div class="st-wait" role="status" hidden><span></span><button type="button">취소</button></div>`;
const dialog = document.createElement('dialog');
dialog.className = 'st-program';
dialog.setAttribute('aria-labelledby', 'program-name');
dialog.innerHTML = `<div class="st-panel">
  <div class="st-phead">
    <div class="st-brand">${identity}</div>
    <h2 class="sr" id="program-name">거리 안내와 작품 찾기</h2>
    <button type="button" class="st-switch"></button>
    <button type="button" class="st-button st-close" aria-label="거리 안내 닫기">${icon('close')}</button>
  </div>
  <div class="st-atlas">
    <div class="st-atlas-head"><h3>거리 지도</h3><span>아트스트리트</span></div>
    <nav class="st-dock" aria-label="장소 선택">
      <div class="st-plan-wrap"></div>
      ${VENUES.map(v =>
        `<button type="button" data-place="${v.id}" data-filter="${v.id}" aria-label="${v.name} 프로그램">
          ${facade(v.id)}<span><small>${v.number}번가</small> ${v.sign}</span>
        </button>`).join('')}
    </nav>
    <div class="st-location"><span>내 위치</span><b aria-live="polite"></b></div>
    <div class="st-preview"></div>
  </div>
  <div class="st-search">
    <h3>작품 찾기</h3>
    <div class="st-input">${icon('glass')}<input type="search" enterkeyhint="search" autocomplete="off" placeholder="제목·초성·아티스트·장소" aria-label="작품, 초성, 아티스트, 장소 검색" maxlength="80">
      <button type="button" class="st-erase" aria-label="검색어 지우기" hidden>${icon('close')}</button>
    </div>
    <div class="st-filters">
      <button type="button" data-filter="all">전체</button>
      <button type="button" data-filter="resume">이어 보기 <span></span></button>
      <button type="button" data-filter="saved">${icon('bookmark')}저장 <span></span></button>
    </div>
  </div>
  <div class="st-summary">
    <span role="status"></span>
    <button type="button" class="st-view">작품 보기</button>
    <button type="button" class="st-visit" hidden>건물 앞으로 ${icon('forward')}</button>
    <select aria-label="작품 정렬">
      <option value="tour">둘러보기</option><option value="new">최신순</option><option value="short">짧은 순</option>
    </select>
  </div>
  <div class="st-results" role="region" aria-label="작품 목록"></div>
  <section class="st-note" aria-labelledby="st-note-title" hidden></section>
  <div class="st-links">
    <button type="button" class="st-dots">${icon('game')}닷츠 기계</button>
    <a href="/video" class="st-shop">${icon('tv')}비디오 가게 ${icon('forward')}</a>
  </div>
</div>`;
panel.querySelector('.st-actions')!.prepend(gacha.shortcut);
document.body.append(panel, dialog);
const input = dialog.querySelector('input')!;
const erase = dialog.querySelector<HTMLButtonElement>('.st-erase')!;
const needle = panel.querySelector<SVGGElement>('.needle')!;
const help = panel.querySelector<HTMLElement>('.st-help')!;
help.textContent = matchMedia('(pointer: coarse)').matches
  ? '왼쪽 이동 패드로 걷고, 화면을 끌어 둘러보세요'
  : '끌어서 둘러보고, 바닥을 눌러 걸어보세요';
const list = dialog.querySelector<HTMLElement>('.st-results')!;
const total = dialog.querySelector<HTMLElement>('[role="status"]')!;
const visit = dialog.querySelector<HTMLButtonElement>('.st-visit')!;
const sound = panel.querySelector<HTMLButtonElement>('#sound')!;
const skip = panel.querySelector<HTMLButtonElement>('.st-skip')!;
const journey = panel.querySelector<HTMLElement>('.st-journey')!;
const distance = journey.querySelector('small')!;
let remaining = -1;
const wait = panel.querySelector<HTMLDivElement>('.st-wait')!;
let group: Group = 'all';
let pending: Choice | null = null;
let photoLink: HTMLAnchorElement | undefined;
let onPick: ((c: Choice) => void) | undefined;
let toggleSound: (() => void) | undefined;
let failed = false;
let syncing = false;
let afterBack: (() => void) | undefined;

const atlas = dialog.querySelector<HTMLElement>('.st-plan-wrap')!;
const legend = dialog.querySelector<HTMLElement>('.st-location b')!;
const order = dialog.querySelector('select')!;
const switchView = dialog.querySelector<HTMLButtonElement>('.st-switch')!;
const note = dialog.querySelector<HTMLElement>('.st-note')!;
const dock = dialog.querySelector<HTMLElement>('.st-dock')!;
let locate: (() => Location) | undefined;
let positions = new Map<string, number>();
let watched = new Map<string, string>();
let detail: string | undefined;
let scroll = 0;

function refreshMap() {
  const v = venueById(group);
  const distance = drawGuideMap(atlas, locate?.(), v ?? undefined);
  legend.textContent = v ? [v.name, distance].filter(Boolean).join(' · ') : '장소를 눌러 작품을 살펴보세요';
  const preview = dialog.querySelector<HTMLElement>('.st-preview')!;
  const selection = v ? items.filter(i => i.venue === v.id) : [];
  const titles = selection.slice(0, 3).map(i => i.title).join(' · ');
  preview.textContent = titles ? titles + (selection.length > 3 ? ` 외 ${selection.length - 3}편` : '')
    : '건물을 고르면 그곳의 작품을 바로 보거나, 건물 앞으로 이동할 수 있어요.';
}
function updateCounts() {
  dialog.querySelector('[data-filter=saved] span')!.textContent = String(saved.size);
  dialog.querySelector('[data-filter=resume] span')!.textContent = String(positions.size);
}
function render() {
  const v = venueById(group);
  erase.hidden = !input.value;
  const visible = programItems(order.value, input.value).filter(i => {
    if (failed && !photoLink && !i.work) return false;
    if (v && i.venue !== v.id) return false;
    if (group === 'saved') return saved.has(i.slug);
    if (group === 'resume') return positions.has(i.slug);
    return true;
  });
  dialog.querySelectorAll<HTMLElement>('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(group === b.dataset.filter)));
  visit.hidden = !v || (failed && !photoLink);
  total.textContent = `${v?.name ?? (group === 'saved' ? '저장한 작품' : group === 'resume' ? '이어 볼 작품' : '전체')} · ${visible.length}`;
  dialog.querySelector('.st-view')!.textContent = `작품 ${visible.length}개 보기`;
  list.innerHTML = visible.map(i => programRow(i, saved.has(i.slug), positions.get(i.slug), watched.get(i.slug))).join('') ||
    `<div class="st-empty">${input.value.trim() ? '검색 결과가 없습니다.' : group === 'saved' ? '책갈피를 눌러 마음에 드는 작품을 저장하세요.' : '감상하다 멈춘 작품이 여기에 표시됩니다.'}<button type="button" data-clear>전체 보기</button></div>`;
}
function filter(next: Group, query = '') {
  group = next;
  input.value = query;
  render();
  list.scrollTop = 0;
  refreshMap();
}
function mapView(show: boolean) {
  dialog.classList.toggle('st-map-view', show);
  switchView.innerHTML = show ? `${icon('glass')}작품` : `${icon('compass')}지도`;
}
function showNote(slug: string) {
  const item = items.find(i => i.slug === slug)!;
  if (!detail) scroll = list.scrollTop;
  detail = slug;
  note.dataset.place = item.venue;
  note.innerHTML = programNote(item, saved.has(slug), positions.get(slug));
  note.hidden = false;
  dialog.classList.add('st-detail');
  note.scrollTop = 0;
  note.querySelector('h3')!.focus({ preventScroll: true });
}
function dismissNote() {
  detail = undefined;
  note.hidden = true;
  note.replaceChildren();
  dialog.classList.remove('st-detail');
}
function restoreList() {
  const slug = detail;
  dismissNote();
  if (group === 'saved' && slug && !saved.has(slug)) render();
  else if (slug) list.querySelector(`[data-save="${slug}"]`)?.setAttribute('aria-pressed', String(saved.has(slug)));
  list.scrollTop = scroll;
  const button = list.querySelector<HTMLButtonElement>(`[data-note="${slug}"]`) ?? list.querySelector('button');
  (button ?? input).focus();
}
function backToList() {
  if (history.state?.fromList) return history.back();
  // 포스터에서 바로 열었다면 앞 기록은 거리다. 지금 소개만 같은 건물의 목록으로 바꾼다.
  history.replaceState({ street: 'program', group }, '');
  restoreList();
}
// 거리가 준비되기 전에 사용자가 고른 곳도 직접 들어온 주소와 같은 규칙으로 연다.
function destination(choice: Choice | null, photo = false) {
  const url = new URL(location.href);
  if (choice) {
    url.search = '';
    url.hash = '';
    if (choice === 'dots') url.pathname = '/';
    else {
      const v = venueById(choice.venue)!;
      url.pathname = choice.slug === 'stepchase' ? CABINET_PATH : placeUrl(v, v.game ? undefined : choice.slug);
      if (choice.time !== undefined) url.searchParams.set('t', String(choice.time));
    }
  }
  if (photo) url.searchParams.set('view', '2d');
  return url.href;
}
function setPending(choice: Choice | null) {
  pending = choice;
  if (photoLink) photoLink.href = destination(choice, true);
  wait.hidden = !choice;
  if (choice) {
    wait.querySelector('span')!.textContent = choice === 'dots' ? '닷츠 기계 준비 중' : `${items.find(i => i.slug === choice.slug)?.title ?? venueById(choice.venue)!.name} 준비 중`;
  }
}
function choose(choice: Choice) {
  if (failed) {
    refreshFailedPreloads();
    if (photoLink) return location.assign(destination(choice, true));
    if (choice === 'dots') return;
    location.assign(choice.slug && works.some(w => w.slug === choice.slug) ? '/video/works/' + choice.slug : '/video');
    return;
  }
  if (onPick) onPick(choice);
  else setPending(choice);
}
function prepareList(place: Group, showMap: boolean, query = '') {
  gacha.hideToast();
  if (pending && !failed) setPending(null);
  watched = watchedMap();
  positions = resumePositions(works);
  updateCounts();
  dismissNote();
  mapView(showMap);
  filter(place, query);
}
function open(place?: VenueId, showMap = false, slug?: string) {
  if (gacha.open || gacha.busy || dialog.open || syncing || panel.hidden || panel.dataset.mode === 'travel') return;
  prepareList(place ?? 'all', showMap);
  history.pushState({ street: 'program', group, showMap, note: slug }, '', location.href);
  dialog.showModal();
  fitKeyboard();
  if (slug) showNote(slug);
  else if (place || showMap) dock.querySelector<HTMLButtonElement>(place ? `[data-filter="${place}"]` : 'button')?.focus();
  else if (matchMedia('(pointer: coarse)').matches) dialog.querySelector<HTMLButtonElement>('.st-close')!.focus();
  else input.focus();
}
// 휴대폰 키보드가 문서 높이는 그대로 두고 보이는 영역만 줄일 때도 선택할 작품을 남긴다.
function fitKeyboard() {
  const view = window.visualViewport;
  if (!dialog.open || !view) return;
  const keyboard = view.scale === 1 && innerHeight - view.height > 100;
  dialog.classList.toggle('st-keyboard', keyboard);
  if (keyboard) {
    dialog.style.setProperty('--visible-height', view.height + 'px');
    dialog.style.setProperty('--visible-top', view.offsetTop + 'px');
  }
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);
function close(choice?: Choice) {
  if (syncing) return;
  if (choice && !failed) wake(); // 기록을 거두기 전, 누른 동작 안에서 소리 잠금을 푼다
  dialog.close();
  if (history.state?.street === 'program') {
    syncing = true;
    afterBack = choice ? () => choose(choice) : undefined;
    // 목록에서 소개로 들어온 경우에는 두 기록을 함께 거둔다.
    history.go(history.state.fromList ? -2 : -1);
  } else if (choice) choose(choice);
}
function syncSound() {
  const enabled = sfxEnabled();
  sound.setAttribute('aria-pressed', String(enabled));
  sound.setAttribute('aria-label', enabled ? '소리 켜짐' : '소리 꺼짐');
  sound.title = enabled ? '거리 소리 끄기' : '거리 소리 켜기';
}
syncSound();
sound.onclick = () => {
  if (toggleSound) toggleSound();
  else setSfx(!sfxEnabled());
  syncSound();
};
panel.querySelector<HTMLButtonElement>('.st-find')!.onclick = () => open();
panel.querySelector<HTMLButtonElement>('.st-map')!.onclick = () => open(undefined, true);
wait.querySelector('button')!.onclick = () => setPending(null);
input.oninput = () => { render(); list.scrollTop = 0; };
erase.onclick = () => {
  input.value = '';
  render();
  list.scrollTop = 0;
  input.focus();
};
input.onkeydown = ev => {
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === 'Escape' && input.value) {
    ev.preventDefault();
    erase.click();
    return;
  }
  const first = list.querySelector<HTMLButtonElement>('[data-play]');
  if (ev.key === 'Enter') first?.click();
  if (ev.key === 'ArrowDown' && first) { ev.preventDefault(); first.focus(); }
};
list.onkeydown = ev => {
  if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
  const result = (ev.target as Element).closest('.st-row');
  if (!result) return;
  ev.preventDefault();
  const next = ev.key === 'ArrowDown' ? result.nextElementSibling : result.previousElementSibling;
  if (next) next.querySelector<HTMLButtonElement>('[data-play]')!.focus();
  else if (ev.key === 'ArrowUp') input.focus();
};
order.onchange = () => { render(); list.scrollTop = 0; };
visit.onclick = () => close({ venue: group as VenueId, walk: true });
switchView.onclick = () => mapView(!dialog.classList.contains('st-map-view'));
dialog.querySelector<HTMLButtonElement>('.st-view')!.onclick = () => {
  mapView(false);
  list.querySelector('button')?.focus();
};
dialog.oncancel = ev => { ev.preventDefault(); if (detail) backToList(); else close(); };
dialog.onclick = ev => {
  const el = ev.target as Element;
  if (el.closest('.st-dots')) return close('dots');
  if (el === dialog || el.closest('.st-close')) return close();
  const button = el.closest('button');
  if (!button) return;
  const { filter: f, save, play, clear, note: slug, start, time, walk } = button.dataset;
  if (button.hasAttribute('data-return')) return backToList();
  if (slug) {
    // 입력할 때마다 기록을 고치지 않고, 목록을 떠날 때 같은 탭에서 돌아올 자리만 보관한다.
    const view = { street: 'program', group, query: input.value, sort: order.value, top: list.scrollTop };
    history.replaceState(view, '');
    history.pushState({ ...view, note: slug, fromList: true }, '');
    return showNote(slug);
  }
  if (f) {
    const direct = detail && !history.state?.fromList;
    if (detail && !direct) history.back();
    dismissNote();
    filter(group === f ? 'all' : f as Group);
    if (direct) history.replaceState({ street: 'program', group }, '');
  }
  if (clear !== undefined) { filter('all'); input.focus(); }
  if (save) {
    if (saved.has(save)) saved.delete(save);
    else saved.add(save);
    try { localStorage.setItem(key, JSON.stringify([...saved])); } catch { /* 이번 방문만 */ }
    button.setAttribute('aria-pressed', String(saved.has(save)));
    updateCounts();
    if (group === 'saved' && !detail) {
      const index = Array.from(list.querySelectorAll('[data-save]')).indexOf(button);
      render();
      const remaining = list.querySelectorAll<HTMLButtonElement>('[data-save]');
      (remaining[index] ?? remaining[index - 1] ?? list.querySelector('button') ?? input).focus();
    }
  }
  if (play || start || walk) {
    const item = items.find(i => i.slug === (play || start || walk))!;
    close({ venue: item.venue, slug: item.slug, walk: !!walk, time: time ? +time : undefined });
  }
};
addEventListener('keydown', ev => {
  if (ev.defaultPrevented || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
  const map = ev.key.toLowerCase() === 'm' || ev.code === 'KeyM';
  if ((!map && ev.key !== '/') || dialog.open || panel.hidden || panel.dataset.mode === 'travel') return;
  if (document.querySelector('#sign-sheet:not([hidden])') || (ev.target as Element).matches?.('input,textarea,select,[contenteditable]')) return;
  ev.preventDefault();
  open(undefined, map);
});
function restoreProgram() {
  const state = history.state;
  if (!dialog.open) {
    // 새로고침이나 탭 복원 뒤에는 기록만 있고 목록·지도는 아직 만들어지지 않았다.
    if (!list.childElementCount) {
      if (state.sort) order.value = state.sort;
      prepareList(state.group ?? 'all', !!state.showMap, state.query);
    }
    dialog.showModal();
    fitKeyboard();
    if (state.top) list.scrollTop = state.top;
  }
  if (state.note && items.some(i => i.slug === state.note)) showNote(state.note);
  else if (detail) restoreList();
}
addEventListener('popstate', ev => {
  if (!syncing && history.state?.street === 'program') {
    ev.stopImmediatePropagation();
    restoreProgram();
  } else if (syncing || dialog.open) {
    ev.stopImmediatePropagation();
    dialog.close();
    syncing = false;
    const next = afterBack;
    afterBack = undefined;
    next?.();
  }
});

export const program = {
  get open() { return gacha.open || dialog.open || syncing; },
  browse: open,
  details(slug: string) {
    const item = items.find(i => i.slug === slug);
    if (item) open(item.venue, false, slug);
  },
  useStillView() {
    panel.classList.add('st-still');
    help.textContent = matchMedia('(pointer: coarse)').matches
      ? '옆으로 밀어 걷고, 건물을 눌러보세요'
      : '좌우로 드래그해 걷고, 건물을 클릭하세요';
  },
  get opening() { return opening; },
  offerPhoto(link: HTMLAnchorElement) {
    photoLink = link;
    link.href = destination(pending, true);
  },
  openPhoto(choice: Choice) {
    location.assign(destination(choice, true));
  },
  retry() {
    if (pending) location.replace(destination(pending));
    else location.reload();
  },
  compact() { panel.classList.add('st-compact'); },
  bearing(yaw: number) {
    const rotation = `rotate(${(yaw * 180 / Math.PI).toFixed(1)}deg)`;
    if (needle.style.transform !== rotation) needle.style.transform = rotation;
  },
  mode(mode: string, destination?: string) {
    panel.dataset.mode = mode;
    if (mode !== 'street') gacha.hideToast();
    panel.hidden = params.has('shot') || mode === 'venue' || mode === 'arcade';
    journey.hidden = !destination;
    if (destination) {
      journey.querySelector('b')!.textContent = destination;
      remaining = -1;
      distance.textContent = '';
    }
    if (mode !== 'street') panel.classList.add('st-compact');
  },
  distance(metres: number) {
    const n = Math.ceil(metres);
    if (journey.hidden || n === remaining) return;
    remaining = n;
    distance.textContent = n > 1 ? n + ' m' : '도착';
  },
  ready(pick: (c: Choice) => void, jump: () => void, toggle: () => void, position: () => Location) {
    locate = position;
    if (dialog.open) refreshMap();
    else if (!syncing && history.state?.street === 'program') restoreProgram();
    toggleSound = toggle;
    skip.onclick = jump;
    onPick = pick;
    gacha.onVisit = () => pick('dots');
    photoLink = undefined;
    wait.hidden = true;
    window.setTimeout(() => panel.classList.add('st-compact'), 6500);
    if (pending) pick(pending);
    pending = null;
  },
  fail() {
    failed = true;
    wait.hidden = true;
    panel.hidden = false;
    panel.dataset.mode = 'failed';
    if (photoLink) return;
    dialog.querySelector('.st-dots')?.remove();
    dialog.querySelector('[data-filter=cafe]')?.remove();
    if (group === 'cafe') group = 'all';
    if (dialog.open) render();
  },
};
