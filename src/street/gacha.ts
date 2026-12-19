import { sfx, wake } from '../room/sound';
import { caps, drawCap, drawCharm } from './keycaps';
import './gacha.css';

const key = 'ss-dots-v1';
let counts: number[] = caps.map(() => 0);
let memoryOnly = false;
function read() {
  if (memoryOnly) return;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    counts = caps.map(c => Number.isSafeInteger(saved?.[c.id]) && saved[c.id] >= 0 ? saved[c.id] : 0);
  } catch { /* 저장소가 없을 때도 방문 중에 모은 키캡은 유지한다. */ }
}
const dialog = document.createElement('dialog');
dialog.className = 'dots';
dialog.setAttribute('aria-labelledby', 'dots-title');
dialog.innerHTML = `
  <div class="dots-card">
    <button class="dots-close" aria-label="키캡 뽑기 닫기">×</button>
    <div class="dots-label">ART STREET &nbsp; / &nbsp; 01 — 04</div>
    <h2 id="dots-title">Dots <span>키캡 뽑기</span></h2>
    <div class="dots-stage" aria-hidden="true">
      <div class="dots-ball"><b>?</b><i></i><i></i></div>
      <div class="dots-prize" hidden>
        <i class="dots-ring"></i>
        <div class="dots-key"><canvas width="500" height="500"></canvas><b>Dots</b></div>
      </div>
    </div>
    <div class="dots-result" role="status" aria-atomic="true"></div>
    <button class="dots-draw" autofocus><i aria-hidden="true"></i><span>손잡이 돌리기</span></button>
    <div class="dots-count">내 키링 <b></b></div>
    <div class="dots-caps">${caps.map(c => `<button disabled data-cap="${c.id}">
      <canvas width="180" height="180" aria-hidden="true"></canvas>${c.name}<small></small></button>`).join('')}</div>
    <p class="dots-note">무료로 뽑고, 모은 키링을 눌러 다시 볼 수 있어요.</p>
  </div>`;
document.body.append(dialog);
const draw = dialog.querySelector<HTMLButtonElement>('.dots-draw')!;
const slots = [...dialog.querySelectorAll<HTMLButtonElement>('[data-cap]')];
const result = dialog.querySelector<HTMLElement>('.dots-result')!;
const prize = dialog.querySelector<HTMLElement>('.dots-prize')!;
const ball = dialog.querySelector<HTMLElement>('.dots-ball')!;
const note = dialog.querySelector<HTMLElement>('.dots-note')!;
let timer = 0;
function paint(canvas: HTMLCanvasElement, index: number) {
  const g = canvas.getContext('2d')!;
  g.setTransform(canvas.width / 200, 0, 0, canvas.height / 200, 0, 0);
  g.clearRect(0, 0, 200, 200);
  drawCharm(g, caps[index]);
}
function shelf() {
  dialog.querySelector('.dots-count b')!.textContent = counts.filter(Boolean).length + ' / ' + caps.length;
  slots.forEach((btn, i) => {
    btn.disabled = !counts[i] || !!timer;
    btn.dataset.owned = String(!!counts[i]);
    btn.querySelector('small')!.textContent = counts[i] ? '×' + counts[i] : '미수집';
  });
}
slots.forEach((btn, i) => paint(btn.querySelector('canvas')!, i));
function reveal(i: number, drawn: boolean) {
  const cap = caps[i];
  dialog.style.setProperty('--cap', cap.color);
  paint(prize.querySelector('canvas')!, i);
  prize.hidden = false;
  ball.hidden = true;
  const complete = drawn && counts.every(n => n === counts[0]);
  result.textContent = cap.name + (complete ? ' · 네 종류를 모두 모았어요!' : drawn ? ' 키링을 뽑았어요!' : ' · ' + counts[i] + '개');
  draw.querySelector('span')!.textContent = '한 번 더 뽑기';
  draw.removeAttribute('aria-disabled');
  dialog.classList.remove('drawing');
  shelf();
}
slots.forEach((button, i) => button.onclick = () => reveal(i, false));
draw.onclick = () => {
  if (timer) return;
  try { wake(); sfx.click(); } catch { /* 소리가 없어도 뽑을 수 있다. */ }
  read();
  const i = drawCap(counts);
  counts[i]++;
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(caps.map((cap, j) => [cap.id, counts[j]]))));
  } catch {
    memoryOnly = true;
    note.textContent = '이 브라우저에서는 지금 방문하는 동안만 보관해요.';
  }
  result.textContent = '캡슐이 나오는 중…';
  draw.setAttribute('aria-disabled', 'true');
  slots.forEach(button => button.disabled = true);
  prize.hidden = true;
  ball.hidden = false;
  dialog.style.removeProperty('--cap');
  dialog.classList.add('drawing');
  timer = window.setTimeout(() => {
    timer = 0;
    reveal(i, true);
    sfx.slide();
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 850);
};

function show() {
  read();
  shelf();
  result.textContent = counts.some(Boolean) ? '어떤 키링이 나올까요?' : '네 번 뽑으면 네 종류가 모두 모여요.';
  dialog.style.removeProperty('--cap');
  draw.querySelector('span')!.textContent = '손잡이 돌리기';
  ball.hidden = false;
  prize.hidden = true;
  dialog.showModal();
}
function dismiss() {
  clearTimeout(timer);
  timer = 0;
  draw.removeAttribute('aria-disabled');
  dialog.classList.remove('drawing');
  dialog.close();
}
function close() {
  if (history.state?.street === 'dots') history.back();
  else dismiss();
}
dialog.querySelector<HTMLButtonElement>('.dots-close')!.onclick = close;
dialog.oncancel = ev => { ev.preventDefault(); close(); };
dialog.onclick = ev => { if (ev.target === dialog) close(); };
// 안내가 이미 열려 있으면 한 단계만 돌아가 검색어나 선택을 보존한다.
addEventListener('popstate', ev => {
  if (dialog.open) {
    ev.stopImmediatePropagation();
    dismiss();
  } else if (ev.state?.street === 'dots') {
    ev.stopImmediatePropagation();
    show();
  }
}, { capture: true });

export const gacha = {
  get open() { return dialog.open; },
  show() {
    if (dialog.open) return;
    history.pushState({ street: 'dots' }, '', location.href);
    show();
  },
};
