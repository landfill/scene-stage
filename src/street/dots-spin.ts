import { sfx, wake } from '../room/sound';
import { collection, drawToday, localDay } from './dots-collection';
import { coinContactAt, dispenseAt, finishAt, revealAt, type DispenseFrame } from './dots-motion';
import { caps, charmUrl } from './keycaps';

const toast = document.createElement('div');
toast.className = 'dots-toast';
toast.hidden = true;
toast.innerHTML = '<div aria-hidden="true"><img alt="" width="200" height="200"></div><div><strong></strong><span></span></div>';
const live = document.createElement('div');
live.className = 'sr';
live.setAttribute('role', 'status');
document.body.append(toast, live);
let hideTimer = 0;
export function hideToast() {
  clearTimeout(hideTimer);
  toast.getAnimations().forEach(animation => animation.cancel());
  toast.hidden = true;
  live.textContent = '';
}

type Point = { x: number; y: number };
function notify(index: number, won: boolean, from?: Point) {
  const { items, persistent, lastDay } = collection();
  const n = items.filter(item => item.count).length;
  const name = caps[index].name;
  const title = won ? name + ' 키캡을 뽑았어요!' : '오늘은 이미 뽑았어요';
  const today = localDay();
  const next = lastDay < today ? '오늘도 뽑을 수 있어요' : lastDay === today ? '내일 0시에 다시 만나요' : lastDay + ' 이후 다시 만나요';
  const detail = '내 키캡 ' + n + '/' + caps.length + ' · ' + (persistent ? next : '이번 방문에만 임시 보관');
  toast.querySelector('img')!.src = charmUrl(caps[index]);
  toast.querySelector('strong')!.textContent = title;
  toast.querySelector('span')!.textContent = detail;
  toast.style.setProperty('--cap', caps[index].color);
  toast.hidden = false;
  live.textContent = title + ' ' + detail;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const box = toast.getBoundingClientRect();
    const dx = from ? from.x - box.left - box.width / 2 : 0;
    const dy = from ? from.y - box.top - box.height / 2 : 12;
    toast.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${won ? .16 : .94})`, opacity: 0 },
      { transform: 'translateY(-4px) scale(1.025)', opacity: 1, offset: .72 },
      { transform: 'none', opacity: 1 },
    ], { duration: won ? 410 : 180, easing: 'ease-out' });
  }
  hideTimer = window.setTimeout(() => {
    const fade = toast.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240 });
    fade.onfinish = hideToast;
  }, 3200);
}

export interface Dispenser {
  move: (frame: DispenseFrame, index: number) => void;
  origin: () => Point;
}

export async function spin(stage: HTMLElement, machine: Dispenser, collected: () => void) {
  hideToast();
  try { wake(); sfx.click(); } catch { /* 음소거 상태에서도 진행한다. */ }
  const index = await drawToday();
  if (index === null) {
    const { latest } = collection();
    if (latest >= 0) notify(latest, false);
    collected();
    return;
  }
  // 프레임 속도가 낮아도 배출구를 통과하는 장면을 건너뛰지 않는다.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let elapsed = 0, last = performance.now(), tooth = 0, shown = false;
  const focused = document.activeElement;
  stage.inert = true;
  try {
    while (true) {
      const now = await new Promise<number>(resolve => requestAnimationFrame(resolve));
      const previous = elapsed;
      elapsed += Math.min(.12, Math.max(0, (now - last) / 1000));
      last = now;
      const t = reduced ? (elapsed < .35 ? revealAt - .09 : finishAt) : elapsed;
      const pose = dispenseAt(t);
      if (reduced) pose.close = 0;
      if (!reduced && previous < coinContactAt && elapsed >= coinContactAt) sfx.coin();
      const step = Math.floor(pose.turn * 10);
      if (!reduced && step !== tooth) sfx.click();
      tooth = step;
      if (t >= revealAt && !shown) {
        shown = true;
        collected();
        notify(index, true, reduced ? undefined : machine.origin());
        sfx.slide();
      }
      machine.move(pose, index);
      const { phase } = pose;
      if (phase !== stage.dataset.dots) {
        if (phase === 'roll') sfx.capsule(.55);
        if (phase === 'bounce') sfx.capsule(1);
        stage.dataset.dots = phase;
      }
      if (t >= finishAt) break;
    }
  } finally {
    if (!shown) {
      machine.move(dispenseAt(finishAt), index);
      collected();
    }
    stage.inert = false;
    delete stage.dataset.dots;
    if (focused instanceof HTMLElement && stage.contains(focused)) focused.focus({ preventScroll: true });
  }
}
