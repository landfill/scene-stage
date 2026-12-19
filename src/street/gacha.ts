import { spin, hideToast, type Dispenser } from './dots-spin';
import { collection, collectionKey, localDay } from './dots-collection';
import { caps, charmUrl } from './keycaps';
import type { Viewer } from './dots-viewer';
import { sfxEnabled, wake } from '../room/sound';
import './gacha.css';

const shortcut = document.createElement('button');
shortcut.className = 'st-button st-collection';
shortcut.setAttribute('aria-haspopup', 'dialog');
shortcut.innerHTML = `<i aria-hidden="true">${caps.map(c => `<i style="background:${c.color}"></i>`).join('')}</i>내 키캡 <b></b><small hidden>오늘 뽑기</small>`;

const dialog = document.createElement('dialog');
dialog.className = 'dots';
dialog.setAttribute('aria-labelledby', 'dots-title');
dialog.innerHTML = `
  <div class="dots-card">
    <button class="dots-close" aria-label="닫기">×</button>
    <div class="dots-label">ART STREET &nbsp; / &nbsp; COLLECTION</div>
    <h2 id="dots-title">Dots <span>내 키캡</span></h2>
    <div class="dots-stage">
      <div class="dots-ball" aria-hidden="true"><b>?</b><i></i><i></i></div>
      <img class="dots-prize" alt="" hidden>
      <div class="dots-orbit" role="group" hidden>
        <span aria-hidden="true">360°</span>
        <button class="dots-reset" aria-label="처음 각도로 되돌리기" title="처음 각도 (Home)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>
          </svg>
        </button>
        <button class="dots-left" aria-label="왼쪽으로 돌리기">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
        </button>
        <button class="dots-right" aria-label="오른쪽으로 돌리기">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </button>
      </div>
      <button type="button" class="dots-angle" hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 9 12 5 20 9 12 13Z M4 9v6l8 4 8-4V9 M12 13v6"/>
          <path d="M4 4a16 12 0 0 1 16 0m-4 0h4V1"/>
        </svg>
        <span></span>
      </button>
    </div>
    <div class="dots-result" role="status" aria-atomic="true"></div>
    <button class="dots-press" type="button" hidden>
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2v8m-4-4 4 4 4-4"/>
        <path d="M5 14h14l2 6H3l2-6Z" fill="white"/>
      </svg>
      눌러보기
    </button>
    <div class="dots-count"><span></span><b></b></div>
    <div class="dots-caps">${caps.map(c => `<button disabled data-cap="${c.id}" style="--tint:${c.color}">
      <img alt="" width="200" height="200" src="${charmUrl(c)}">${c.name}<small></small></button>`).join('')}</div>
    <div class="dots-action">
      <button class="dots-visit">닷츠 기계로 가기 →</button>
      <div class="dots-next" hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <span></span>
      </div>
    </div>
    <p class="dots-note"></p>
  </div>`;
document.body.append(dialog);
const visit = dialog.querySelector<HTMLButtonElement>('.dots-visit')!;
const next = dialog.querySelector<HTMLElement>('.dots-next')!;
const slots = [...dialog.querySelectorAll<HTMLButtonElement>('[data-cap]')];
const result = dialog.querySelector<HTMLElement>('.dots-result')!;
const prize = dialog.querySelector<HTMLImageElement>('.dots-prize')!;
const angle = dialog.querySelector<HTMLButtonElement>('.dots-angle')!;
const ball = dialog.querySelector<HTMLElement>('.dots-ball')!;
const note = dialog.querySelector<HTMLElement>('.dots-note')!;
const closeButton = dialog.querySelector<HTMLButtonElement>('.dots-close')!;
let visiting = false;
let selected = -1;
let drawing = false;
let dayTimer = 0;
let midnightTimer = 0;
let today = localDay();

const stage = dialog.querySelector<HTMLElement>('.dots-stage')!;
const orbit = dialog.querySelector<HTMLElement>('.dots-orbit')!;
const pressButton = dialog.querySelector<HTMLButtonElement>('.dots-press')!;
let viewer: Viewer | undefined;
let showing = '';
let previewTimer = 0;
let persistent = true;
let front = false;

function stopViewer() {
  clearTimeout(previewTimer);
  showing = '';
  viewer?.dispose();
  viewer = undefined;
  delete stage.dataset.view;
  orbit.hidden = true;
  pressButton.hidden = true;
}

function fallback() {
  stopViewer();
  if (!dialog.open || selected < 0) return;
  stage.dataset.view = 'still';
  showing = caps[selected].id;
  prize.hidden = false;
  angle.hidden = prize.getAttribute('src') === charmUrl(caps[selected]);
  updateNote();
}

async function displayKeyring() {
  const { id, name } = caps[selected];
  if (showing === id) return;
  showing = id;
  orbit.hidden = angle.hidden = true;
  prize.hidden = false;
  stage.dataset.view = 'loading';
  pressButton.hidden = false;
  pressButton.disabled = true;
  clearTimeout(previewTimer);
  front = false;
  showAngle();
  if (document.querySelector('#street[data-quality="2d"]') || !window.DecompressionStream) return fallback();
  // Keep the two still views usable even if an asset request stalls.
  previewTimer = window.setTimeout(fallback, 12000);
  try {
    const { createViewer } = await import('./dots-viewer');
    if (showing !== id || stage.dataset.view !== 'loading') return;
    viewer ??= createViewer(stage, fallback);
    if (!await viewer.show(id) || showing !== id) return;
    clearTimeout(previewTimer);
    stage.dataset.view = '3d';
    prize.hidden = angle.hidden = true;
    orbit.hidden = false;
    pressButton.disabled = false;
    orbit.setAttribute('aria-label', name + ' 키캡. 방향키로 돌리고 Home 키로 처음 각도로 돌아갑니다.');
    updateNote();
  } catch { if (showing === id) fallback(); }
}

function updateNote() {
  note.textContent = !persistent ? '저장 공간이 부족하거나 차단되어 임시로 보관해요.'
    : stage.dataset.view === 'loading' ? '입체 보기를 준비하고 있어요.'
    : !orbit.hidden ? '키캡을 탭하면 눌리고, 드래그하면 돌아가요.'
    : selected >= 0 ? '모은 키캡을 누르면 크게 볼 수 있어요.' : '서로 다른 날에 하나씩, 네 종류를 모아 보세요.';
}

function showAngle() {
  const cap = caps[selected];
  if (!cap) return;
  const view = front ? 'front' : 'angle';
  const url = charmUrl(cap, view);
  if (prize.getAttribute('src') !== url) prize.src = url;
  prize.alt = cap.name + (front ? ' 키캡 정면' : ' 키캡 사선');
  angle.querySelector('span')!.textContent = front ? '사선 보기' : '정면 보기';
}
angle.onclick = () => {
  front = !front;
  showAngle();
};
prize.onerror = () => {
  const cap = caps[selected];
  if (cap && prize.getAttribute('src') !== charmUrl(cap)) {
    prize.src = charmUrl(cap);
    prize.alt = cap.name + ' 키캡 정면';
    angle.hidden = true;
  }
};
slots.forEach((button, i) => {
  button.onclick = () => {
    selected = i;
    refresh();
  };
});

function refresh() {
  const saved = collection();
  const { items, latest, lastDay } = saved;
  persistent = saved.persistent;
  const owned = items.filter(item => item.count).length;
  const now = new Date();
  today = localDay(now);
  const available = lastDay < today;
  const returning = owned > 0 && available;
  shortcut.querySelector('b')!.textContent = owned + '/' + caps.length;
  shortcut.querySelector('small')!.hidden = !returning;
  shortcut.setAttribute('aria-label', `내 키캡, ${caps.length}종 중 ${owned}종 수집` + (returning ? ', 오늘 뽑기 가능' : ''));
  clearTimeout(midnightTimer);
  if (!dialog.open) {
    if (owned && !available) {
      const wait = new Date(now).setHours(24, 0, 0, 0) - now.getTime();
      midnightTimer = window.setTimeout(() => refresh(), wait);
    }
    return;
  }
  if (!items[selected]?.count) selected = latest >= 0 ? latest : items.findIndex(item => item.count);
  const viewing = selected >= 0;
  dialog.querySelector('.dots-count span')!.textContent = owned === caps.length ? '네 종류를 모두 모았어요!' : '모은 키캡';
  dialog.querySelector('.dots-count b')!.textContent = owned + ' / ' + caps.length;
  slots.forEach((button, i) => {
    const count = items[i].count;
    button.disabled = !count;
    button.dataset.owned = String(!!count);
    button.setAttribute('aria-pressed', String(viewing && selected === i));
    button.querySelector('small')!.textContent = count ? count + '개' : '미수집';
  });
  ball.hidden = viewing;
  if (viewing) {
    const cap = caps[selected];
    const first = items[selected].first;
    dialog.style.setProperty('--cap', cap.color);
    void displayKeyring();
    const info = first ? '처음 뽑은 날 ' + first.replaceAll('-', '.') : '보유 ' + items[selected].count + '개';
    result.textContent = cap.name + ' · ' + info;
  } else {
    stopViewer();
    angle.hidden = prize.hidden = true;
    dialog.style.removeProperty('--cap');
    result.textContent = '아직 모은 키캡이 없어요.';
  }
  visit.hidden = !available;
  next.hidden = available;
  next.querySelector('span')!.textContent = lastDay === today ? '내일 0시에 다시 뽑을 수 있어요' : lastDay + ' 이후 다시 뽑을 수 있어요';
  updateNote();
}

function show() {
  hideToast();
  selected = -1;
  gacha.onOpen?.();
  dialog.showModal();
  refresh();
  (slots[selected] ?? visit).focus({ preventScroll: true });
  // 열린 채 자정을 넘기거나 기기의 시각이 바뀌어도 바로 다음 뽑기를 연다.
  dayTimer = window.setInterval(() => { if (today !== localDay()) refresh(); }, 1000);
}
function dismiss() {
  stopViewer();
  clearInterval(dayTimer);
  dialog.close();
  refresh();
  if (visiting) {
    visiting = false;
    gacha.onVisit?.();
  }
}
function close() {
  if (history.state?.street === 'dots') history.back();
  else dismiss();
}
visit.onclick = () => { visiting = true; close(); };
closeButton.onclick = close;
dialog.oncancel = ev => { ev.preventDefault(); close(); };
dialog.onclick = ev => { if (ev.target === dialog) close(); };
// 수집함을 닫을 때만 이동 요청을 실행한다. 뒤로 가기로 닫으면 현재 위치를 지킨다.
addEventListener('popstate', ev => {
  if (dialog.open) {
    ev.stopImmediatePropagation();
    dismiss();
  } else if (ev.state?.street === 'dots') {
    ev.stopImmediatePropagation();
    show();
  }
}, { capture: true });
addEventListener('storage', ev => { if (!ev.key || ev.key === collectionKey) refresh(); });
addEventListener('pageshow', () => refresh());
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();

export const gacha = {
  shortcut,
  get open() { return dialog.open; },
  get busy() { return drawing; },
  onOpen: null as (() => void) | null,
  onVisit: null as (() => void) | null,
  async play(stage: HTMLElement, machine: Dispenser) {
    if (drawing || dialog.open) return;
    drawing = true;
    shortcut.disabled = true;
    try { await spin(stage, machine, refresh); }
    finally {
      drawing = false;
      shortcut.disabled = false;
    }
  },
  hideToast,
};
shortcut.onclick = () => {
  if (dialog.open || drawing) return;
  history.pushState({ street: 'dots' }, '', location.href);
  show();
  // Unlock audio during the opening gesture, before a held touch on mobile.
  if (sfxEnabled() && selected >= 0) {
    try { wake(); } catch { /* The collection also works without audio. */ }
  }
};
