import { sfx, wake } from '../room/sound';
import { collection, collectionKey, drawToday, localDay } from './dots-collection';
import { caps, drawCharm } from './keycaps';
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
    <div class="dots-label">ART STREET &nbsp; / &nbsp; <span></span></div>
    <h2 id="dots-title">Dots <span></span></h2>
    <div class="dots-stage" aria-hidden="true">
      <div class="dots-ball"><b>?</b><i></i><i></i></div>
      <div class="dots-prize" hidden>
        <i class="dots-ring"></i>
        <div class="dots-key"><canvas width="500" height="500"></canvas><b>Dots</b></div>
      </div>
    </div>
    <div class="dots-result" role="status" aria-atomic="true"></div>
    <div class="dots-count"><span></span><b></b></div>
    <div class="dots-caps">${caps.map(c => `<button disabled data-cap="${c.id}" style="--tint:${c.color}">
      <canvas width="180" height="180" aria-hidden="true"></canvas>${c.name}<small></small></button>`).join('')}</div>
    <div class="dots-action">
      <button class="dots-draw"><i aria-hidden="true"></i><span></span></button>
      <div class="dots-next" hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <span></span>
      </div>
    </div>
    <p class="dots-note"></p>
  </div>`;
document.body.append(dialog);
const draw = dialog.querySelector<HTMLButtonElement>('.dots-draw')!;
const next = dialog.querySelector<HTMLElement>('.dots-next')!;
const slots = [...dialog.querySelectorAll<HTMLButtonElement>('[data-cap]')];
const result = dialog.querySelector<HTMLElement>('.dots-result')!;
const prize = dialog.querySelector<HTMLElement>('.dots-prize')!;
const ball = dialog.querySelector<HTMLElement>('.dots-ball')!;
const note = dialog.querySelector<HTMLElement>('.dots-note')!;
const closeButton = dialog.querySelector<HTMLButtonElement>('.dots-close')!;
let album = false;
let selected = -1;
let drawing = false;
let revealTimer = 0;
let dayTimer = 0;
let midnightTimer = 0;
let today = localDay();

function paint(canvas: HTMLCanvasElement, index: number) {
  const g = canvas.getContext('2d')!;
  g.setTransform(canvas.width / 200, 0, 0, canvas.height / 200, 0, 0);
  g.clearRect(0, 0, 200, 200);
  drawCharm(g, caps[index]);
}
slots.forEach((button, i) => {
  paint(button.querySelector('canvas')!, i);
  button.onclick = () => {
    selected = i;
    album = true;
    refresh();
  };
});

function refresh(justDrawn = false) {
  const { items, latest, lastDay, persistent } = collection();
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
  if (drawing) return;

  if (!available || justDrawn) album = true;
  if (justDrawn || !items[selected]?.count) selected = latest >= 0 ? latest : items.findIndex(item => item.count);
  const viewing = album && selected >= 0;
  dialog.querySelector('.dots-label span')!.textContent = album ? 'COLLECTION' : 'DAILY PICK';
  dialog.querySelector('#dots-title span')!.textContent = album ? '내 키캡' : '키캡 뽑기';
  dialog.querySelector('.dots-count span')!.textContent = owned === caps.length ? '네 종류를 모두 모았어요!' : '모은 키캡';
  dialog.querySelector('.dots-count b')!.textContent = owned + ' / ' + caps.length;
  slots.forEach((button, i) => {
    const count = items[i].count;
    button.disabled = !count;
    button.dataset.owned = String(!!count);
    button.setAttribute('aria-pressed', String(viewing && selected === i));
    button.querySelector('small')!.textContent = count ? count + '개' : '미수집';
  });
  prize.hidden = !viewing;
  ball.hidden = viewing;
  if (viewing) {
    const cap = caps[selected];
    const first = items[selected].first;
    dialog.style.setProperty('--cap', cap.color);
    paint(prize.querySelector('canvas')!, selected);
    const info = first ? '처음 뽑은 날 ' + first.replaceAll('-', '.') : '보유 ' + items[selected].count + '개';
    result.textContent = justDrawn ? cap.name + ' 키캡을 뽑았어요!' : cap.name + ' · ' + info;
  } else {
    dialog.style.removeProperty('--cap');
    result.textContent = album ? '아직 모은 키캡이 없어요.' : '하루에 한 번, 어떤 키캡이 나올까요?';
  }
  draw.hidden = !available;
  next.hidden = available;
  draw.querySelector('span')!.textContent = album ? '오늘의 키캡 뽑기' : '손잡이 돌리기';
  next.querySelector('span')!.textContent = lastDay === today ? '내일 0시에 다시 뽑을 수 있어요' : lastDay + ' 이후 다시 뽑을 수 있어요';
  note.textContent = !persistent ? '저장 공간이 부족하거나 차단되어 임시로 보관해요.'
    : owned ? '모은 키캡을 누르면 크게 볼 수 있어요.' : '서로 다른 날에 하나씩, 네 종류를 모아 보세요.';
}

draw.onclick = async () => {
  if (drawing || draw.hidden) return;
  drawing = true;
  draw.setAttribute('aria-disabled', 'true');
  slots.forEach(button => button.disabled = true);
  try { wake(); sfx.click(); } catch { /* 소리가 없어도 뽑을 수 있다. */ }
  const won = await drawToday();
  if (!dialog.open || !won) {
    finish(false);
    return;
  }
  result.textContent = '캡슐이 나오는 중…';
  prize.hidden = true;
  ball.hidden = false;
  dialog.style.removeProperty('--cap');
  dialog.classList.add('drawing');
  revealTimer = window.setTimeout(() => {
    finish(true);
    sfx.slide();
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 850);
};

function finish(won: boolean) {
  drawing = false;
  draw.removeAttribute('aria-disabled');
  dialog.classList.remove('drawing');
  refresh(won);
  if (won && dialog.open) slots[selected]?.focus({ preventScroll: true });
}
function show(collectionView: boolean) {
  album = collectionView;
  selected = -1;
  dialog.showModal();
  refresh();
  (draw.hidden ? slots[selected] : draw).focus({ preventScroll: true });
  // 열린 채 자정을 넘기거나 기기의 시각이 바뀌어도 바로 다음 뽑기를 연다.
  dayTimer = window.setInterval(() => { if (today !== localDay()) refresh(); }, 1000);
}
function dismiss() {
  clearTimeout(revealTimer);
  clearInterval(dayTimer);
  dialog.close();
  finish(false);
}
function close() {
  if (history.state?.street === 'dots') history.back();
  else dismiss();
}
closeButton.onclick = close;
dialog.oncancel = ev => { ev.preventDefault(); close(); };
dialog.onclick = ev => { if (ev.target === dialog) close(); };
// 안내가 이미 열려 있으면 한 단계만 돌아가 검색어나 선택을 보존한다.
addEventListener('popstate', ev => {
  if (dialog.open) {
    ev.stopImmediatePropagation();
    dismiss();
  } else if (ev.state?.street === 'dots') {
    ev.stopImmediatePropagation();
    show(!!ev.state.album);
  }
}, { capture: true });
addEventListener('storage', ev => { if (!ev.key || ev.key === collectionKey) refresh(); });
addEventListener('pageshow', () => refresh());
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();

export const gacha = {
  shortcut,
  get open() { return dialog.open; },
  show(collectionView = false) {
    if (dialog.open) return;
    history.pushState({ street: 'dots', album: collectionView }, '', location.href);
    show(collectionView);
  },
};
shortcut.onclick = () => gacha.show(true);
