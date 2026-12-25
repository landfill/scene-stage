// 들머리에서 광장을 바라보는 사진과 다섯 건물 앞 사진을 잇는다.
// 감상실을 드나들어도 걷던 자리와 사진을 다시 만들지 않는다.
import { works } from '../catalog';
import { decodeImage } from './decode-image';
import { facingYaw, onFacade, ro, START, venueById, type Venue, type VenueId } from './layout';
import { icon } from './marquees';
import { program } from './program';
import { StreetSound } from './sound';

const loop: VenueId[] = ['gallery', 'bar', 'hall', 'cafe', 'cinema'];
const tall = matchMedia('(max-aspect-ratio:4/5)');

// 사진에서 직접 누를 수 있는 지점. 원본의 왼쪽·위·너비·높이(%) 순.
// 사진에 인쇄된 작품이므로 카탈로그 정렬이 바뀌어도 같은 작품에 연결한다.
type Spot = [string, number, number, number, number];
const spots: Record<VenueId | 'opening' | 'opening-tall', Spot[]> = {
  opening: [
    ['hall', 26, 34, 38, 37], ['gallery', 0, 6, 25, 68], ['cinema', 64, 3, 36, 69],
    ['guide', 26, 48, 9, 25], ['stepchase', 80, 54, 20, 46],
  ],
  'opening-tall': [['hall', 6, 37, 94, 23], ['guide', 13, 46, 17, 17]],
  gallery: [['door', 0, 17, 73, 65], ['guide', 75, 27, 25, 65]],
  bar: [
    ['door', 32, 22, 36, 62],
    ['claude-artifact', 23, 50, 9, 27], ['whitney', 32, 50, 8, 27],
    ['small-hours', 60, 50, 8, 27], ['kenny-g', 69, 50, 8, 27],
    ['kenny-g', 13, 62, 9, 23], ['small-hours', 78, 62, 9, 23],
  ],
  hall: [
    ['door', 36, 17, 28, 51],
    ['after-the-rain-corridor', 22, 50, 3.6, 12], ['slow-afternoon-waltz', 25.6, 50, 3.6, 12],
    ['la-lampe', 29.2, 50, 3.6, 12], ['window-light', 32.8, 50, 3.6, 12],
    ['sunlight-in-the-fold', 63.5, 50, 3.6, 12], ['evening-chorale', 67.1, 50, 3.6, 12],
    ['la-rue-des-souvenirs', 70.7, 50, 3.6, 12], ['stepchase', 16, 55, 6, 13],
  ],
  cafe: [['door', 29, 12, 36, 60], ['guide', 0, 36, 14, 41], ['stepchase', 65, 50, 16, 45]],
  cinema: [
    ['door', 34, 17, 28, 55], ['ai-popup-book', 32, 39, 5.5, 23],
    ['love-affair', 37.5, 39, 6, 23], ['1917', 58, 33, 9, 33],
    ['stepchase', 74, 49, 17, 46], ['guide', 14, 45, 7, 21],
  ],
};

export function photoWalk(
  scene: HTMLElement,
  move: (v: Venue, direction: number) => void,
  inspect: (v: Venue, slug?: string) => void,
  reduced: () => boolean,
) {
  const sound = new StreetSound();
  scene.innerHTML = `
    <div class="still-images" aria-hidden="true"></div>
    <div class="still-targets"></div>
    <div class="still-missing" hidden>
      <p></p>
      <button type="button">사진 다시 불러오기</button>
    </div>
    <nav class="still-steps" aria-label="거리 걷기">
      <button type="button" data-step="-1">${icon('back')}<span></span></button>
      <button type="button" data-step="1"><span></span>${icon('forward')}</button>
    </nav>
    <span class="sr" role="status"></span>`;
  const images = scene.querySelector<HTMLElement>('.still-images')!;
  const targets = scene.querySelector<HTMLElement>('.still-targets')!;
  const missing = scene.querySelector<HTMLElement>('.still-missing')!;
  missing.querySelector('button')!.onclick = () => {
    scene.focus({ preventScroll: true });
    show(here, 0, true);
  };
  const steps = scene.querySelectorAll<HTMLButtonElement>('[data-step]');
  const status = scene.querySelector<HTMLElement>('[role=status]')!;
  let here: Venue | null = null;
  let frame: HTMLImageElement | null = null;
  let slow = 0, retries = 0;

  function neighbor(direction: number) {
    const id = here ? loop[(loop.indexOf(here.id) + direction + loop.length) % loop.length]
      : direction < 0 ? 'gallery' : direction > 0 ? 'cinema' : 'hall';
    return venueById(id)!;
  }
  function walk(direction: number) {
    sound.wake();
    sound.step(3);
    move(neighbor(direction), direction);
  }
  for (const button of steps) button.onclick = () => walk(Number(button.dataset.step));

  // object-fit:cover로 가려진 물건은 키보드로도 누르지 않게 한다.
  function align() {
    if (!frame || targets.hidden) return;
    const w = scene.clientWidth, h = scene.clientHeight;
    const name = frame.dataset.view as keyof typeof spots;
    const ratio = name === 'opening-tall' ? 780 / 1688 : 1.6;
    const width = Math.max(w, h * ratio), height = width / ratio;
    const focus = name === 'gallery' ? 0.19 : 0.5;
    frame.style.objectPosition = `${focus * 100}% 55%`;
    targets.replaceChildren();
    for (const [key, x, y, dx, dy] of spots[name]) {
      const left = (w - width) * focus + width * x / 100;
      const top = (h - height) * 0.55 + height * y / 100;
      const visibleW = Math.min(left + width * dx / 100, w) - Math.max(0, left);
      const visibleH = Math.min(top + height * dy / 100, h) - Math.max(0, top);
      if (Math.min(visibleW, visibleH) < 18) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.spot = key;
      Object.assign(button.style, {
        left: Math.max(0, left) + 'px', top: Math.max(0, top) + 'px',
        width: visibleW + 'px', height: visibleH + 'px',
      });
      const to = venueById(key);
      if (to) {
        button.ariaLabel = to.name + ro(to.name) + ' 걷기';
        button.onclick = () => walk(to.id === 'hall' ? 0 : to.id === 'gallery' ? -1 : 1);
      } else if (key === 'guide') {
        button.ariaLabel = '거리 안내판';
        button.onclick = () => program.browse();
      } else {
        const v = here ?? venueById('cinema')!;
        const title = key === 'stepchase' ? 'StepChase' : works.find(w => w.slug === key)?.title;
        button.ariaLabel = title ? title + ' 자세히 보기' : v.name + ' 둘러보기';
        button.onclick = () => inspect(v, key === 'door' ? undefined : key);
      }
      targets.append(button);
    }
  }
  new ResizeObserver(align).observe(scene);

  function show(v: Venue | null, direction = 0, retry = false) {
    here = v;
    sound.update(v ? onFacade(v, 0, 4) : START);
    program.bearing(v ? facingYaw(v) : START.yaw);
    const name = v?.id ?? (tall.matches ? 'opening-tall' : 'opening');
    if (!retry && frame?.dataset.view === name) return;
    clearTimeout(slow);
    // 이전 요청이 아직 살아 있으면 브라우저가 재시도를 그 요청과 합치지 않도록 한다.
    const suffix = retry && frame && !frame.complete ? '?retry=' + ++retries : '';
    const photo = new Image();
    photo.dataset.view = name;
    photo.alt = '';
    photo.draggable = false;
    frame = photo;
    // 새 사진이 보이기 전에는 이전 건물 위에 다음 건물의 문을 놓지 않는다.
    targets.hidden = true;
    missing.hidden = true;
    const place = v ? v.name + ' 앞' : '아트스트리트 들머리';
    status.textContent = place;
    scene.setAttribute('aria-label', place);
    const offerRetry = (message: string) => {
      missing.querySelector('p')!.textContent = message;
      missing.hidden = false;
      status.textContent = place + '. ' + message + '. 다시 불러오거나 다른 장소로 이동할 수 있어요.';
    };
    slow = window.setTimeout(() => offerRetry('거리 사진을 기다리고 있어요'), 8000);
    for (const button of steps) {
      const next = neighbor(Number(button.dataset.step));
      button.ariaLabel = next.name + ' 앞으로 걷기';
      button.querySelector('span')!.textContent = next.sign;
    }
    // 다음 사진을 받는 동안 현재 사진을 남긴다. 빠르게 연달아 걸으면 마지막 걸음만 반영한다.
    photo.onload = async () => {
      if (photo !== frame) return;
      clearTimeout(slow);
      await decodeImage(photo);
      if (photo !== frame) return;
      if (!missing.hidden) {
        if (missing.contains(document.activeElement)) scene.focus({ preventScroll: true });
        missing.hidden = true;
        status.textContent = place;
      }
      targets.hidden = false;
      align();
      const previous = images.lastElementChild;
      if (previous === photo) return;
      if (previous) images.replaceChildren(previous);
      images.append(photo);
      if (reduced() || !previous) return previous?.remove();
      for (const animation of previous.getAnimations()) animation.cancel();
      const turn = direction * Math.min(scene.clientWidth * .06, 56);
      const timing = { duration: 480, easing: 'cubic-bezier(.2,.7,.25,1)' };
      previous.animate([{ transform: 'none' }, { transform: `translateX(${-turn}px) scale(1.17)` }], timing);
      photo.animate([{ opacity: 0, transform: `translateX(${turn}px) scale(1.13)` }, { opacity: 1, transform: 'none' }], timing)
        .onfinish = () => previous.remove();
    };
    photo.onerror = () => {
      photo.remove();
      if (photo !== frame) return;
      clearTimeout(slow);
      offerRetry('거리 사진을 불러오지 못했어요');
    };
    photo.src = '/street/' + name + '.webp' + suffix;
    if (!images.childElementCount) images.append(photo);
  }
  tall.onchange = () => { if (!here && frame) show(null); };

  // 버튼 위에서 시작한 드래그도 걷기로 처리하되, 손을 뗄 때 포스터까지 열리지 않도록 한다.
  let drag: { id: number; x: number; y: number } | undefined;
  let moved = false;
  scene.onpointerdown = ev => {
    if (!ev.isPrimary || ev.button !== 0) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    moved = false;
    (ev.target as Element).setPointerCapture(ev.pointerId);
  };
  scene.onpointermove = ev => {
    if (ev.pointerId !== drag?.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 9) return;
    moved = true;
    scene.classList.add('dragging');
    if (!reduced()) {
      const slide = Math.max(-.05, Math.min(.05, dx / scene.clientWidth * .12));
      images.style.transform = `translateX(${slide * 100}%) scale(${1 + Math.abs(slide) * 2})`;
    }
  };
  scene.onpointercancel = scene.onpointerup = ev => {
    if (ev.pointerId !== drag?.id) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    drag = undefined;
    images.style.transform = '';
    scene.classList.remove('dragging');
    if (ev.type === 'pointercancel' || Math.max(Math.abs(dx), Math.abs(dy)) < 36) return;
    moved = true;
    if (Math.abs(dx) > Math.abs(dy)) walk(dx < 0 ? 1 : -1);
    else walk(dy > 0 ? -1 : here ? 1 : 0);
  };
  scene.addEventListener('click', ev => {
    if (moved && ev.detail) ev.stopImmediatePropagation();
  }, true);
  function walkAt(clientX: number) {
    const x = clientX / scene.clientWidth;
    walk(!here && x > .31 && x < .69 ? 0 : x < .5 ? -1 : 1);
  }
  scene.onclick = ev => {
    if (!(ev.target as Element).closest('button') && !targets.hidden) walkAt(ev.clientX);
  };
  // 빠르게 민 뒤의 첫 탭은 브라우저가 click으로 바꾸지 않을 수 있다.
  // 짧은 탭은 직접 한 번만 처리하고, 뒤따르는 마우스 이벤트는 막는다.
  scene.addEventListener('touchend', ev => {
    if (ev.touches.length || moved || !ev.cancelable) return;
    ev.preventDefault();
    const button = (ev.target as Element).closest('button');
    if (button) button.click();
    else if (!targets.hidden) walkAt(ev.changedTouches[0].clientX);
  }, { passive: false });
  addEventListener('keydown', ev => {
    if (scene.inert || program.open || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey || ev.isComposing) return;
    // 한글 자판에서도 같은 자리의 WASD로 걸을 수 있다.
    const left = ['ArrowLeft', 'KeyA', 'ArrowDown', 'KeyS'].includes(ev.code);
    const forward = ev.code === 'ArrowUp' || ev.code === 'KeyW';
    if (left || forward || ev.code === 'ArrowRight' || ev.code === 'KeyD') {
      ev.preventDefault();
      if (!ev.repeat) walk(left ? -1 : forward && !here ? 0 : 1);
    } else if (ev.key === 'Enter' && !(ev.target instanceof Element && ev.target.closest('button,a'))) {
      ev.preventDefault();
      if (!ev.repeat) here ? inspect(here) : walk(0);
    }
  });

  return { show, sound };
}
