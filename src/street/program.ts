// 거리를 짓는 중에도 열어 볼 수 있는 프로그램. Three.js나 개별 작품을 가져오지 않는다.
import { clock, escape as e, matchesText, works, type Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { resumeAt } from '../player/resume';
import { watchedMap, watchedText } from '../room/rental';
import { setSfx, sfxEnabled, wake } from '../room/sound';
import { ARCADE_TITLES, VENUES, venueById, venueOf, type VenueId } from './layout';
import { facade, icon, identity } from './marquees';
import { gacha } from './gacha';
import './program.css';

export type Choice = 'dots' | { venue: VenueId; slug?: string; walk?: boolean };
type Group = VenueId | 'all' | 'saved' | 'resume';
type Item = { slug: string; title: string; caption: string; venue: VenueId; work?: Work };
const items: Item[] = [
  ...[...works].reverse().map(w => ({
    slug: w.slug, title: w.title, caption: w.subtitle, venue: venueOf(w), work: w,
  })),
  { slug: HOLDEM.slug, title: HOLDEM.title, caption: HOLDEM.line, venue: 'cafe' },
  { slug: 'jongno-gugu', title: ARCADE_TITLES['jongno-gugu'], caption: '거리 오락기 · 비둘기 피하기', venue: 'cafe' },
  { slug: 'stepchase', title: ARCADE_TITLES.stepchase, caption: '거리 오락기 · 스텝체이스', venue: 'cafe' },
];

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
  <div class="st-actions">
    <button type="button" class="st-button st-sound" id="sound">${icon('sound')}</button>
    <button type="button" class="st-button st-find" aria-haspopup="dialog" aria-keyshortcuts="/" aria-label="거리 안내와 작품 찾기" title="거리 안내와 작품 찾기 (/)">${icon('compass')}</button>
  </div>
  <div class="st-help" aria-hidden="true"></div>
  <button class="st-skip st-button" type="button" hidden>${icon('jump')}바로 도착</button>
  <div class="st-wait" role="status" hidden><span></span><button type="button">취소</button></div>`;
const dialog = document.createElement('dialog');
dialog.className = 'st-program';
dialog.setAttribute('aria-labelledby', 'program-name');
dialog.innerHTML = `<div class="st-panel">
  <div class="st-phead">
    <div class="st-brand">${identity}</div>
    <h2 class="sr" id="program-name">거리 안내와 작품 찾기</h2>
    <button type="button" class="st-button st-close" aria-label="거리 안내 닫기">${icon('close')}</button>
    <nav class="st-dock" aria-label="장소 선택">${VENUES.map(v =>
      `<button type="button" data-place="${v.id}" data-filter="${v.id}" aria-label="${v.name} 프로그램">
        ${facade(v.id)}<span>${v.name.split(' ')[1]}</span>
      </button>`).join('')}</nav>
    <label class="st-input">${icon('glass')}<input type="search" autocomplete="off" placeholder="작품, 아티스트, 장소 검색" aria-label="작품, 아티스트, 장소 검색" maxlength="80"></label>
    <div class="st-filters">
      <button type="button" data-filter="resume">이어 보기</button>
      <button type="button" data-filter="saved">${icon('bookmark')}저장</button>
      <button type="button" class="st-dots">닷츠 기계</button>
      <a href="/video" class="st-shop">${icon('tv')}비디오 가게</a>
    </div>
  </div>
  <div class="st-summary"><span role="status"></span><button type="button" class="st-visit" hidden>건물 앞으로 ${icon('forward')}</button></div>
  <div class="st-results"></div>
</div>`;
panel.querySelector('.st-actions')!.prepend(gacha.shortcut);
document.body.append(panel, dialog);
const input = dialog.querySelector('input')!;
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
const wait = panel.querySelector<HTMLDivElement>('.st-wait')!;
let group: Group = 'all';
let pending: Choice | null = null;
let onPick: ((c: Choice) => void) | undefined;
let toggleSound: (() => void) | undefined;
let failed = false;
let still = false;
let syncing = false;
let afterBack: (() => void) | undefined;

const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, '');
function render() {
  const q = input.value, find = fold(q);
  const watched = watchedMap();
  const positions = new Map(works.map(w => [w.slug, resumeAt(w.slug, w.runtime)]));
  const v = venueById(group);
  const visible = items.filter(i => {
    if (failed && !i.work) return false;
    if (still && i.slug === 'jongno-gugu') return false; // WebGL 2가 있어야 켜지는 게임
    if (v && i.venue !== v.id) return false;
    if (group === 'saved' && !saved.has(i.slug)) return false;
    if (group === 'resume' && !positions.get(i.slug)) return false;
    const place = venueById(i.venue)!;
    return !find || fold([place.name, place.en, place.kind, i.title, i.caption].join(' ')).includes(find)
      || (i.work && matchesText(i.work, q));
  });
  dialog.querySelectorAll<HTMLElement>('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(group === b.dataset.filter)));
  visit.hidden = !v || failed;
  total.textContent = `${v?.name ?? (group === 'saved' ? '저장한 작품' : group === 'resume' ? '이어 볼 작품' : '전체')} · ${visible.length}`;
  list.innerHTML = visible.map(i => {
    const w = i.work, t = positions.get(i.slug), stamp = watched.get(i.slug);
    const label = i.slug in ARCADE_TITLES ? '거리 오락기' : venueById(i.venue)!.name;
    const info = w ? (t ? `${clock(t, false)}부터 이어서` : stamp ? watchedText(stamp) : i.caption) : i.caption;
    const name = e(i.title);
    const byline = w?.byline ? e(w.byline) : '';
    return `<div class="st-row" data-place="${i.venue}">
      <button type="button" class="st-item" data-play="${i.slug}" aria-label="${name}${byline ? ', ' + byline + ',' : ''} ${w ? t ? '이어 보기' : '재생' : '게임하기'}">
        <span class="st-cover">${w ? `<img alt="" src="${e(w.cover.replace(/\.jpg$/, '.webp'))}" loading="lazy">` : icon('game')}
          ${w && t ? `<i style="width:${100 * t / w.runtime}%"></i>` : ''}</span>
        <span class="st-descr"><small>${label}${w ? ' &nbsp;·&nbsp; ' + clock(w.runtime, false) : ''}</small><strong>${name}</strong>
          ${byline ? `<span>${byline}</span>` : ''}<span${t ? ' class="st-continue"' : ''}>${e(info)}</span></span>
        ${icon('play')}
      </button>
      <button type="button" class="st-save" data-save="${i.slug}" aria-label="${name} 저장" aria-pressed="${saved.has(i.slug)}">${icon('bookmark')}</button>
    </div>`;
  }).join('') || `<div class="st-empty">${find ? '검색 결과가 없습니다.' : group === 'saved' ? '책갈피를 눌러 마음에 드는 작품을 저장하세요.' : '감상하다 멈춘 작품이 여기에 표시됩니다.'}<button type="button" data-clear>전체 보기</button></div>`;
}
function filter(next: Group) {
  group = next;
  render();
  list.scrollTop = 0;
}
function choose(choice: Choice) {
  if (failed) {
    if (choice === 'dots') return;
    location.assign(choice.slug && works.some(w => w.slug === choice.slug) ? '/video/works/' + choice.slug : '/video');
    return;
  }
  if (onPick) onPick(choice);
  else {
    pending = choice;
    wait.querySelector('span')!.textContent = choice === 'dots' ? '닷츠 기계 준비 중' : `${items.find(i => i.slug === choice.slug)?.title ?? venueById(choice.venue)!.name} 준비 중`;
    wait.hidden = false;
  }
}
function open(place?: VenueId) {
  if (gacha.open || gacha.busy || dialog.open || syncing || panel.hidden || panel.dataset.mode === 'travel') return;
  gacha.hideToast();
  pending = null;
  wait.hidden = true;
  input.value = '';
  filter(place ?? 'all');
  history.pushState({ street: 'program' }, '', location.href);
  dialog.showModal();
  if (place) dialog.querySelector<HTMLButtonElement>(`[data-filter="${place}"]`)?.focus();
  else if (matchMedia('(pointer: coarse)').matches) dialog.querySelector<HTMLButtonElement>('.st-close')!.focus();
  else input.focus();
}
function close(choice?: Choice) {
  if (choice && !failed) wake(); // 기록을 거두기 전, 누른 동작 안에서 소리 잠금을 푼다
  dialog.close();
  if (history.state?.street === 'program') {
    syncing = true;
    afterBack = choice ? () => choose(choice) : undefined;
    history.back();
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
wait.querySelector('button')!.onclick = () => { pending = null; wait.hidden = true; };
input.oninput = () => { render(); list.scrollTop = 0; };
input.onkeydown = ev => {
  if (ev.key === 'Enter' && !ev.isComposing) list.querySelector<HTMLButtonElement>('[data-play]')?.click();
};
visit.onclick = () => close({ venue: group as VenueId, walk: true });
dialog.oncancel = ev => { ev.preventDefault(); close(); };
dialog.onclick = ev => {
  const el = ev.target as Element;
  if (el.closest('.st-dots')) return close('dots');
  if (el === dialog || el.closest('.st-close')) return close();
  const button = el.closest('button');
  if (!button) return;
  const { filter: f, save, play, clear } = button.dataset;
  if (f) {
    input.value = '';
    filter(group === f ? 'all' : f as Group);
  }
  if (clear !== undefined) { input.value = ''; filter('all'); input.focus(); }
  if (save) {
    if (saved.has(save)) saved.delete(save);
    else saved.add(save);
    try { localStorage.setItem(key, JSON.stringify([...saved])); } catch { /* 이번 방문만 */ }
    if (group === 'saved') { render(); (list.querySelector('button') ?? input).focus({ preventScroll: true }); }
    else button.setAttribute('aria-pressed', String(saved.has(save)));
  }
  if (play) close({ venue: items.find(i => i.slug === play)!.venue, slug: play });
};
addEventListener('keydown', ev => {
  if (ev.key === '/' && panel.dataset.mode !== 'travel' && !dialog.open && !panel.hidden && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !document.querySelector('#sign-sheet:not([hidden])')) {
    ev.preventDefault();
    open();
  }
});
addEventListener('popstate', ev => {
  if (syncing || dialog.open) {
    ev.stopImmediatePropagation();
    dialog.close();
    syncing = false;
    const next = afterBack;
    afterBack = undefined;
    next?.();
  } else if (history.state?.street === 'program') {
    ev.stopImmediatePropagation();
    dialog.showModal();
  }
});

export const program = {
  get open() { return gacha.open || dialog.open || syncing; },
  browse: open,
  useStillView() {
    still = true;
    panel.classList.add('st-still');
    help.textContent = matchMedia('(pointer: coarse)').matches
      ? '옆으로 밀어 걷고, 건물을 눌러보세요'
      : '좌우로 드래그해 걷고, 건물을 클릭하세요';
  },
  get opening() { return opening; },
  compact() { panel.classList.add('st-compact'); },
  bearing(yaw: number) {
    const rotation = `rotate(${(yaw * 180 / Math.PI).toFixed(1)}deg)`;
    if (needle.style.transform !== rotation) needle.style.transform = rotation;
  },
  mode(mode: string, walking = false) {
    panel.dataset.mode = mode;
    if (mode !== 'street') gacha.hideToast();
    panel.hidden = params.has('shot') || mode === 'venue' || mode === 'arcade';
    skip.hidden = !walking;
    if (mode !== 'street') panel.classList.add('st-compact');
  },
  ready(pick: (c: Choice) => void, jump: () => void, toggle: () => void) {
    toggleSound = toggle;
    skip.onclick = jump;
    onPick = pick;
    gacha.onVisit = () => pick('dots');
    wait.hidden = true;
    window.setTimeout(() => panel.classList.add('st-compact'), 6500);
    if (pending) pick(pending);
    pending = null;
  },
  fail() {
    failed = true;
    dialog.querySelector('.st-dots')?.remove();
    pending = null;
    wait.hidden = true;
    panel.hidden = false;
    panel.dataset.mode = 'failed';
    dialog.querySelector('[data-filter=cafe]')?.remove();
    if (group === 'cafe') group = 'all';
    if (dialog.open) render();
  },
};
