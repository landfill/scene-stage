import './style.css';
import { works, homeUrl, readShelf, detailUrl, type Category } from './catalog';
import { header, footer, help, home, detail } from './views';

const siteTitle = '오늘의 장면과 오늘의 무대';
document.querySelector('#app')!.innerHTML = header + '<div id="page"></div>' + footer + help;
const page = document.querySelector<HTMLElement>('#page')!;
const dialog = document.querySelector<HTMLDialogElement>('#guide')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const currentWork = () => works.find((w) => detailUrl(w) === location.pathname.replace(/\/$/, ''));
const isHome = () => location.pathname === '/';
const here = () => location.pathname + location.search;
const announce = (message: string) => {
  document.querySelector('#announcement')!.textContent = message;
};
function render() {
  const w = currentWork();
  const title = w ? w.title + ' · ' + siteTitle : siteTitle;
  const description =
    w?.description || '음악과 영화의 순간을 VHS 선반에서 골라 감상하는 웹 작품 아카이브.';
  document.title = title;
  document.querySelector('[name="description"]')?.setAttribute('content', description);
  for (const [name, value] of Object.entries({
    title,
    description,
    image: new URL(w?.cover || works[0].cover, location.origin).href,
  })) {
    document.querySelector('[property="og:' + name + '"]')?.setAttribute('content', value);
  }
  page.innerHTML = isHome()
    ? home(readShelf())
    : w
      ? detail(w)
      : '<main class="wrap empty" id="main" tabindex="-1"><h1>작품을 찾을 수 없습니다</h1><a class="back" href="/" data-route>아카이브로 돌아가기</a></main>';
}
function focusId(id?: string) {
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
}
function remember(id?: string) {
  history.replaceState({ ...history.state, focusId: id, y: scrollY }, '', here());
}
function shelfChange(url: string, focus: string | undefined, push = false) {
  const y = scrollY;
  if (push) remember(focus);
  history[push ? 'pushState' : 'replaceState']({ focusId: focus, y }, '', url);
  render();
  focusId(focus);
  const s = readShelf();
  announce(
    s.filtered.length
      ? s.selected.title + ' 선택, ' + (s.filtered.indexOf(s.selected) + 1) + ' / ' + s.filtered.length
      : '작품이 없습니다.',
  );
}
function select(slug: string, focus?: string) {
  const s = readShelf();
  if (s.selected?.slug === slug || !s.filtered.some((w) => w.slug === slug)) return;
  const initial = new Map(
    [...document.querySelectorAll<HTMLElement>('.case')].map((el) => [
      el.id,
      el.getBoundingClientRect(),
    ]),
  );
  shelfChange(homeUrl(s.category, s.view, slug), focus);
  if (!reduced.matches) {
    for (const el of document.querySelectorAll<HTMLElement>('.case')) {
      const a = initial.get(el.id),
        b = el.getBoundingClientRect();
      if (!a || !b.width) continue;
      const distance = a.left - b.left;
      const start = el.classList.contains('open')
        ? { translate: distance + 'px 0', transform: 'perspective(950px) rotateY(-67deg)' }
        : { translate: distance + 'px 0', scale: a.width / b.width + ' 1' };
      el.animate(
        [start, { translate: '0 0', scale: '1 1', transform: getComputedStyle(el).transform }],
        { duration: 290, easing: 'cubic-bezier(.2,.75,.3,1)' },
      );
    }
    document.querySelector('.info-copy')?.animate(
      [
        { opacity: 0.35, translate: '0 6px' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 230 },
    );
  }
}
function move(step: number, trigger?: string) {
  const s = readShelf(),
    index = s.filtered.indexOf(s.selected) + step,
    w = s.filtered[index];
  if (!w) return false;
  let target = trigger;
  if (
    trigger?.startsWith('case-') ||
    (trigger === 'prev' && index === 0) ||
    (trigger === 'next' && index === s.filtered.length - 1)
  )
    target = 'case-' + w.slug;
  if (trigger?.startsWith('index-')) target = 'index-' + w.slug;
  select(w.slug, target);
  return true;
}
function route(link: HTMLAnchorElement) {
  const fromHome = isHome();
  let homeReturn = history.state?.home;
  let returnFocus = history.state?.returnFocus;
  if (fromHome && link.pathname.startsWith('/works/')) {
    const s = readShelf();
    const slug = link.pathname.split('/').pop();
    history.replaceState(history.state, '', homeUrl(s.category, s.view, slug));
    homeReturn = here();
    returnFocus = link.id;
  }
  const toHome = link.pathname === '/';
  const target = link.href;
  remember(link.id);
  const change = () => {
    history.pushState(toHome ? { focusId: returnFocus } : { home: homeReturn, returnFocus }, '', target);
    render();
    window.scrollTo(0, 0);
    if (toHome) focusId(returnFocus || 'main');
    else page.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  };
  if (!reduced.matches && document.startViewTransition && fromHome !== toHome)
    document.startViewTransition(change);
  else change();
}

let down: { x: number; y: number; id: number } | undefined;
let suppressClickUntil = 0;
page.addEventListener('pointerdown', (event) => {
  if ((event.target as Element).closest('.stage') && event.isPrimary && event.button === 0)
    down = { x: event.clientX, y: event.clientY, id: event.pointerId };
});
window.addEventListener('pointercancel', () => {
  down = undefined;
});
window.addEventListener('pointerup', (event) => {
  if (!down || down.id !== event.pointerId) return;
  const dx = event.clientX - down.x,
    dy = event.clientY - down.y;
  down = undefined;
  if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    suppressClickUntil = performance.now() + 350;
    move(dx < 0 ? 1 : -1);
  }
});
let lastWheel = 0;
page.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey || !(event.target as Element).closest('.stage')) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 5) return;
    if (performance.now() - lastWheel < 350) {
      event.preventDefault();
      return;
    }
    if (move(Math.sign(delta))) {
      event.preventDefault();
      lastWheel = performance.now();
    }
  },
  { passive: false },
);

document.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('a,button');
  if (!el) return;
  if (el.closest('.stage') && performance.now() < suppressClickUntil) {
    event.preventDefault();
    return;
  }
  if (el.id === 'help') {
    dialog.showModal();
    return;
  }
  if (el.id === 'close-guide') {
    dialog.close();
    return;
  }
  if (el instanceof HTMLAnchorElement && el.hasAttribute('data-route')) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    route(el);
    return;
  }
  if (!isHome()) return;
  const s = readShelf();
  if (el.dataset.category && s.category !== el.dataset.category) {
    const category = el.dataset.category as Category;
    const slug = category === 'all' || s.selected?.category === category ? s.selected?.slug : undefined;
    shelfChange(homeUrl(category, s.view, slug), el.id, true);
  } else if (el.dataset.view && s.view !== el.dataset.view)
    shelfChange(homeUrl(s.category, el.dataset.view, s.selected?.slug), el.id, true);
  else if (el.dataset.select) select(el.dataset.select, el.id);
  else if (el.id === 'prev' || el.id === 'next') move(el.id === 'prev' ? -1 : 1, el.id);
});
document.addEventListener('keydown', (event) => {
  if (
    dialog.open ||
    !isHome() ||
    readShelf().view !== 'shelf' ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const active = document.activeElement as HTMLElement | null;
    if (active?.closest('.filters,.views,header')) return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1, active?.id);
  }
});
window.addEventListener('popstate', () => {
  render();
  if (history.state?.focusId) focusId(history.state.focusId);
  else focusId('main');
  requestAnimationFrame(() => window.scrollTo(0, history.state?.y || 0));
});
history.scrollRestoration = 'manual';
render();
