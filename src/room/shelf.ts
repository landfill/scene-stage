// 선반: 신작 코너(앞면) + 분류별 칸(옆면). 한 칸이 단보다 길면 옆으로 밀어 넘긴다.
// 표지를 크게 보여 주는 일은 TV가 맡고, 선반은 많이 담고 빨리 고르는 데 집중한다.
// 맨 윗단에서는 찾기·정렬 순서대로 표지를 세 장씩 넘겨 볼 수 있다.
import {
  categories,
  categoryName,
  matches,
  ordered,
  works,
  type Category,
  type ShelfQuery,
  type Work,
} from '../catalog';
import { watchedMap } from './rental';
import { coverSource, faceOut, row, spineOut, tapeLabel } from './views';

const CORNER = 3; // 신작 코너에 세우는 수
type Cat = Exclude<Category, 'all'>;
const cats = (Object.keys(categories) as Category[]).filter((c): c is Cat => c !== 'all');
const bySlug = new Map(works.map((w) => [w.slug, w]));

export interface ShelfHooks {
  /** 가리키거나 포커스가 오면: TV 미리보기 */
  onHover(w: Work): void;
  /** 키보드 포커스가 오면: 미리보기 + 주소에 남기기 */
  onFocus(w: Work): void;
  announce(text: string): void;
}

export class Shelf {
  query: ShelfQuery = { category: 'all', q: '', sort: 'shelf' };
  current: Work = works[0];
  private faces = document.getElementById('faces')!;
  private rows = document.getElementById('rows')!;
  private ro = new ResizeObserver(() => this.scheduleNavs());
  private covers: Work[] = [];
  private page = 0;
  private preloadTimer = 0;
  private navRaf = 0;
  private watched = new Map<string, string>();

  constructor(
    private root: HTMLElement,
    private hooks: ShelfHooks,
  ) {
    root.addEventListener('pointerover', (ev) => {
      const t = (ev.target as Element).closest<HTMLElement>('.tape[data-tape]');
      if (t && ev.pointerType === 'mouse' && !t.contains(ev.relatedTarget as Node | null)) this.hover(t.dataset.tape!);
    });
    root.addEventListener('focusin', (ev) => {
      const t = (ev.target as Element).closest<HTMLElement>('.tape[data-tape]');
      const w = t && bySlug.get(t.dataset.tape!);
      if (w) this.hooks.onFocus(w);
    });
    root.addEventListener('keydown', (ev) => this.key(ev));
    root.addEventListener('click', (ev) => {
      const pageButton = (ev.target as Element).closest<HTMLButtonElement>('[data-page]');
      if (pageButton) {
        this.turnPage(Number(pageButton.dataset.page));
        return;
      }
      const nav = (ev.target as Element).closest<HTMLButtonElement>('.row-nav');
      if (!nav) return;
      const list = nav.parentElement!.querySelector<HTMLElement>('.spines')!;
      list.scrollBy({ left: Number(nav.dataset.dir) * list.clientWidth * 0.8, behavior: this.motion() });
    });
    let start: { x: number; y: number } | null = null;
    this.faces.addEventListener('pointerdown', (ev) => {
      start = ev.pointerType === 'touch' && ev.isPrimary ? { x: ev.clientX, y: ev.clientY } : null;
    });
    this.faces.addEventListener('pointercancel', () => (start = null));
    this.faces.addEventListener('pointerup', (ev) => {
      if (!start || this.covers.length <= CORNER) return;
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      start = null;
      if (Math.abs(dx) > Math.max(36, Math.abs(dy) * 1.5)) this.turnPage(Math.sign(-dx));
    });
  }

  private motion(): ScrollBehavior {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  }

  private turnPage(step: number, focusEdge: 'first' | 'last' | false = false) {
    const pages = Math.ceil(this.covers.length / CORNER);
    if (pages < 2) return;
    this.showPage((this.page + step + pages) % pages);
    if (this.motion() === 'smooth') {
      this.faces.animate(
        [{ transform: `translateX(${step * 12}px)`, opacity: .68 }, { transform: 'none', opacity: 1 }],
        { duration: 230, easing: 'ease-out' },
      );
    }
    const pageWorks = this.covers.slice(this.page * CORNER, (this.page + 1) * CORNER);
    const picked = focusEdge === 'last' ? pageWorks[pageWorks.length - 1] : pageWorks[0];
    this.hooks.onFocus(picked);
    if (focusEdge) this.faces.querySelector<HTMLElement>(`#face-${picked.slug}`)?.focus({ preventScroll: true });
    this.hooks.announce(`테이프 표지 ${this.page + 1} / ${pages}. ${picked.title}`);
  }

  private showPage(index: number) {
    this.page = index;
    const pages = Math.ceil(this.covers.length / CORNER);
    clearTimeout(this.preloadTimer);
    this.faces.parentElement!.hidden = !pages;
    if (!pages) return;
    const first = index * CORNER;
    const featured = !index && !this.query.q.trim() && this.query.category === 'all' && this.query.sort === 'shelf';
    const heading = document.getElementById('corner-title')!;
    heading.querySelector('span')!.textContent = featured ? '신작' : this.covers.length === 1 ? '찾은 테이프' : '표지로 보기';
    heading.querySelector('small')!.textContent = featured ? 'New' : '';
    document.getElementById('cover-nav')!.hidden = pages <= 1;
    document.getElementById('cover-count')!.textContent = `${String(index + 1).padStart(2, '0')} / ${String(pages).padStart(2, '0')}`;
    const covers = this.covers.slice(first, first + CORNER);
    const key = covers.map((w) => w.slug).join(' ');
    if (this.faces.dataset.group !== key) {
      this.faces.dataset.group = key;
      this.faces.innerHTML = covers.map(faceOut).join('');
      this.refreshStamps();
      this.faces.querySelector(`#face-${this.current.slug}`)?.classList.add('current');
    }
    // 첫 화면이 자리 잡은 뒤 다음 세 표지만 미리 받는다. 검색 중에는 마지막 입력만 처리한다.
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (pages > 1 && !connection?.saveData) {
      this.preloadTimer = window.setTimeout(() => {
        if (document.hidden || document.querySelector('dialog[open]') || !this.root.getClientRects().length) return;
        const start = ((index + 1) % pages) * CORNER;
        for (const w of this.covers.slice(start, start + CORNER)) {
          const image = new Image();
          image.fetchPriority = 'low';
          image.src = coverSource(w);
        }
      }, 500);
    }
  }

  /** 거리와 공유하는 반납 기록을 선반에도 표시한다. */
  refreshStamps() {
    this.watched = watchedMap();
    for (const b of this.root.querySelectorAll<HTMLElement>('.tape[data-tape]')) {
      const w = bySlug.get(b.dataset.tape!)!;
      const date = this.watchedAt(w);
      b.toggleAttribute('data-watched', !!date);
      b.setAttribute('aria-label', tapeLabel(w, date));
    }
  }

  watchedAt(w: Work) {
    return this.watched.get(w.slug);
  }

  /** 현재 표시 목록에서의 순서(1부터)와 전체 개수 */
  positionOf(w: Work): { index: number; total: number } {
    const total = this.covers.length;
    const i = this.covers.indexOf(w);
    return { index: i >= 0 ? i + 1 : 0, total };
  }

  /** 데크에서 채널을 바꿀 때는 전체 페이지를 스크롤하지 않는다. */
  private revealSpine(w: Work) {
    const tape = this.spineOf(w.slug);
    const list = tape?.closest<HTMLElement>('.spines');
    if (!tape || !list || list.scrollWidth <= list.clientWidth) return;
    const b = tape.getBoundingClientRect(), r = list.getBoundingClientRect();
    if (b.left < r.left + 4 || b.right > r.right - 4) {
      list.scrollBy({ left: b.left + b.width / 2 - r.left - r.width / 2, behavior: this.motion() });
    }
  }

  channel(step: number) {
    const n = this.covers.length;
    if (n < 2) return;
    const index = (this.covers.indexOf(this.current) + step + n) % n;
    const page = Math.floor(index / CORNER);
    if (page !== this.page) this.showPage(page);
    const w = this.covers[index];
    this.hooks.onFocus(w);
    this.hooks.announce(`${categoryName(w)}, ${w.title}, ${index + 1} / ${n}`);
  }

  private hover(slug: string) {
    const w = bySlug.get(slug);
    if (w) this.hooks.onHover(w);
  }

  /** 선반 전체를 다시 꽂는다(분류·정렬·찾기 상태 반영) */
  render() {
    const { query } = this;
    const list = ordered(works, query.sort);
    this.ro.disconnect();
    this.rows.innerHTML = cats
      .filter((c) => works.some((w) => w.category === c))
      .map((c) => row(c, works.filter((w) => w.category === c).length))
      .join('');
    for (const c of cats) {
      const ul = this.rows.querySelector<HTMLElement>(`#row-${c} .spines`);
      if (!ul) continue;
      const mine = list.filter((w) => w.category === c);
      ul.innerHTML = mine.map((w) => spineOut(w, query.sort)).join('');
      ul.addEventListener('scroll', () => this.scheduleNavs(), { passive: true });
      ul.addEventListener(
        'wheel',
        (ev) => {
          if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ul.closest('.row.focused')) return;
          const max = ul.scrollWidth - ul.clientWidth;
          if (max <= 2 || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
          const canForward = ev.deltaY > 0 && ul.scrollLeft < max - 1;
          const canBack = ev.deltaY < 0 && ul.scrollLeft > 1;
          if (!canForward && !canBack) return;
          ev.preventDefault();
          const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? ul.clientWidth : 1;
          ul.scrollLeft += ev.deltaY * unit;
        },
        { passive: false },
      );
      this.ro.observe(ul);
    }
    // 옆면을 다시 꽂으면 같은 표지 조합이라도 반납 기록을 함께 새로 읽는다.
    delete this.faces.dataset.group;
    return this.filter();
  }

  /** 찾기·분류에 맞지 않는 테이프는 어둠 속으로 물러난다(다시 꽂지 않고 상태만 바꾼다) */
  filter() {
    const { query } = this;
    this.covers = ordered(works.filter((w) => matches(w, query)), query.sort);
    const total = this.covers.length;
    this.showPage(0);
    for (const slot of this.rows.querySelectorAll<HTMLElement>('.slot[data-slug]')) {
      const w = bySlug.get(slot.dataset.slug!)!;
      const ok = matches(w, query);
      slot.classList.toggle('off', !ok);
      slot.toggleAttribute('inert', !ok);
    }
    for (const r of this.rows.querySelectorAll<HTMLElement>('.row')) {
      const c = r.dataset.category as Cat;
      const hits = r.querySelectorAll('.slot[data-slug]:not(.off)').length;
      const focused = query.category === c;
      r.classList.toggle('focused', focused);
      r.classList.toggle('collapsed', query.category !== 'all' && !focused);
      r.classList.toggle('empty', hits === 0);
      const tag = r.querySelector<HTMLButtonElement>('.rail-tag')!;
      tag.setAttribute('aria-pressed', String(focused));
      tag.title = focused ? '전체 선반 보기' : `${categories[c]} 칸만 펼치기`;
      r.querySelector('small')!.textContent = String(hits).padStart(2, '0');
    }
    this.root.hidden = !total;
    this.rows.hidden = total === 1;
    const state = document.getElementById('rack-state')!;
    const parts = [
      query.category !== 'all' ? `${categories[query.category]} 칸만 보는 중` : '',
      query.q.trim() ? `“${query.q.trim()}” ${total}개` : '',
    ].filter(Boolean);
    state.hidden = !parts.length;
    document.getElementById('rack-state-text')!.textContent = parts.join(' · ');
    document.getElementById('rack-empty')!.hidden = total > 0;
    for (const id of ['preview-prev', 'preview-next', 'preview-play', 'preview-open']) {
      (document.getElementById(id) as HTMLButtonElement).disabled = total < (id === 'preview-prev' || id === 'preview-next' ? 2 : 1);
    }
    document.getElementById('screen')!.classList.toggle('no-results', !total);
    this.select(this.current, false);
    this.scheduleNavs();
    return this.visible();
  }

  /** 지금 고를 수 있는 테이프(칸 순서대로) */
  visible(): Work[] {
    return [...this.rows.querySelectorAll<HTMLElement>('.row:not(.collapsed) .slot[data-slug]:not(.off)')].map(
      (s) => bySlug.get(s.dataset.slug!)!,
    );
  }

  /** 고른 테이프: 옆면이 빠져나오고, 칸 안에서 Tab 하나로 들어올 자리가 된다 */
  select(w: Work, focus: boolean) {
    this.current = w;
    let target: HTMLElement | null = null;
    for (const b of this.root.querySelectorAll<HTMLElement>('.tape[data-tape]')) {
      const on = b.dataset.tape === w.slug;
      b.classList.toggle('current', on);
      if (b.classList.contains('spine')) b.tabIndex = -1;
      if (on && b.classList.contains('spine')) target = b;
    }
    // 고른 테이프가 숨어 있으면 보이는 첫 테이프가 Tab 자리를 맡는다
    const usable = this.rows.hidden ? this.faces.querySelector<HTMLElement>('.faceout')
      : target && !target.closest('.off,.collapsed') ? target : this.firstSpine();
    if (usable) usable.tabIndex = 0;
    if (focus && usable) {
      usable.focus({ preventScroll: true });
      usable.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: this.motion() });
    } else if (!this.rows.hidden && target && !target.closest('.off,.collapsed')) {
      this.revealSpine(w);
    }
  }
  private firstSpine() {
    return this.rows.querySelector<HTMLElement>('.row:not(.collapsed) .slot[data-slug]:not(.off) .spine');
  }
  spineOf(slug: string) {
    return document.getElementById(`tape-${slug}`);
  }

  private key(ev: KeyboardEvent) {
    if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const face = (ev.target as Element).closest<HTMLElement>('.faceout[data-tape]');
    if (face) {
      const list = [...this.faces.querySelectorAll<HTMLElement>('.faceout[data-tape]')];
      const i = list.indexOf(face);
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        if (i < list.length - 1) list[i + 1].focus({ preventScroll: true });
        else if (this.covers.length > CORNER) this.turnPage(1, 'first');
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        if (i > 0) list[i - 1].focus({ preventScroll: true });
        else if (this.covers.length > CORNER) this.turnPage(-1, 'last');
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        list[0]?.focus({ preventScroll: true });
      } else if (ev.key === 'End') {
        ev.preventDefault();
        list[list.length - 1]?.focus({ preventScroll: true });
      } else if (ev.key === 'ArrowDown' && !this.rows.hidden) {
        ev.preventDefault();
        const match = this.spineOf(face.dataset.tape!);
        const target = match && !match.closest('.off,.collapsed') ? match : this.firstSpine();
        const w = target && bySlug.get(target.dataset.tape!);
        if (w) this.select(w, true);
      }
      return;
    }
    const t = (ev.target as Element).closest<HTMLElement>('.spine[data-tape]');
    if (!t) return;
    const rowsEl = [...this.rows.querySelectorAll<HTMLElement>('.row:not(.collapsed):not(.empty)')];
    const live = (r: Element) => [...r.querySelectorAll<HTMLElement>('.slot[data-slug]:not(.off) .spine')];
    const r = t.closest('.row')!;
    const inRow = live(r);
    const i = inRow.indexOf(t);
    let next: HTMLElement | undefined;
    const ri = rowsEl.indexOf(r as HTMLElement);
    // 칸 끝에서 ←→는 옆 칸으로 이어진다(칸들이 한 단에 나란히 서기 때문)
    if (ev.key === 'ArrowRight') next = inRow[i + 1] ?? (rowsEl[ri + 1] && live(rowsEl[ri + 1])[0]);
    else if (ev.key === 'ArrowLeft') next = inRow[i - 1] ?? (rowsEl[ri - 1] && live(rowsEl[ri - 1]).at(-1));
    else if (ev.key === 'Home') next = inRow[0];
    else if (ev.key === 'End') next = inRow[inRow.length - 1];
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      const other = rowsEl[ri + (ev.key === 'ArrowDown' ? 1 : -1)];
      if (other) {
        const list = live(other);
        next = list[Math.min(i, list.length - 1)];
      } else if (ev.key === 'ArrowUp' && !this.faces.parentElement!.hidden) {
        ev.preventDefault();
        const match = this.faces.querySelector<HTMLElement>(`#face-${t.dataset.tape}`);
        (match ?? this.faces.querySelector<HTMLElement>('.faceout'))?.focus({ preventScroll: true });
        return;
      }
    } else return;
    ev.preventDefault();
    if (!next) return;
    const w = bySlug.get(next!.dataset.tape!)!;
    this.select(w, true);
    const all = live(next.closest('.row')!);
    this.hooks.announce(`${categoryName(w)} 칸, ${w.title}, ${all.indexOf(next) + 1} / ${all.length}`);
  }

  private scheduleNavs() {
    if (this.navRaf) return;
    this.navRaf = requestAnimationFrame(() => {
      this.navRaf = 0;
      this.updateNavs();
    });
  }

  /** 칸이 넘칠 때만 좌우 화살표를 보인다(읽기·쓰기를 분리해 강제 레이아웃을 피한다) */
  private updateNavs() {
    const items = [...this.rows.querySelectorAll<HTMLElement>('.spines')].map((ul) => ({
      body: ul.parentElement!,
      left: ul.scrollLeft,
      max: ul.scrollWidth - ul.clientWidth,
    }));
    for (const { body, left, max } of items) {
      const hasPrev = left > 2;
      const hasNext = left < max - 2;
      body.querySelector<HTMLElement>('.prev')!.hidden = !hasPrev;
      body.querySelector<HTMLElement>('.next')!.hidden = !hasNext;
      body.classList.toggle('overflow', max > 2);
      body.classList.toggle('fade-l', max > 2 && hasPrev);
      body.classList.toggle('fade-r', max > 2 && hasNext);
    }
  }
}
