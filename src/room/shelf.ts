// 선반: 신작 코너(앞면) + 분류별 칸(옆면). 칸은 꽂힌 테이프만큼만 자리를 차지하고,
// 한 단에 들어가면 나란히 서고 넘치면 다음 단으로 내려간다. 한 칸이 단보다 길면 옆으로 밀어 넘긴다.
// 표지를 크게 보여 주는 일은 TV가 맡고, 선반은 많이 담고 빨리 고르는 데 집중한다.
// 진열순이 아닌 정렬을 고르면 신작 코너를 접고 칸만 그 순서로 다시 꽂는다.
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
import { faceOut, row, spineOut } from './views';

const CORNER = 3; // 신작 코너에 세우는 수
type Cat = Exclude<Category, 'all'>;
const cats = (Object.keys(categories) as Category[]).filter((c): c is Cat => c !== 'all');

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
  private ro = new ResizeObserver(() => this.updateNavs());

  constructor(
    private root: HTMLElement,
    private hooks: ShelfHooks,
  ) {
    root.addEventListener('pointerover', (ev) => {
      const t = (ev.target as Element).closest<HTMLElement>('.tape[data-tape]');
      if (t && (ev as PointerEvent).pointerType === 'mouse') this.hover(t.dataset.tape!);
    });
    root.addEventListener('focusin', (ev) => {
      const t = (ev.target as Element).closest<HTMLElement>('.tape[data-tape]');
      const w = t && works.find((x) => x.slug === t.dataset.tape);
      if (w) this.hooks.onFocus(w);
    });
    root.addEventListener('keydown', (ev) => this.key(ev));
    root.addEventListener('click', (ev) => {
      const nav = (ev.target as Element).closest<HTMLButtonElement>('.row-nav');
      if (!nav) return;
      const list = nav.parentElement!.querySelector<HTMLElement>('.spines')!;
      list.scrollBy({ left: Number(nav.dataset.dir) * list.clientWidth * 0.8, behavior: 'smooth' });
    });
  }

  private hover(slug: string) {
    const w = works.find((x) => x.slug === slug);
    if (w) this.hooks.onHover(w);
  }

  /** 선반 전체를 다시 꽂는다(분류·정렬·찾기 상태 반영) */
  render() {
    const { query } = this;
    const list = ordered(works, query.sort);
    const corner = ordered(works, 'shelf').slice(0, CORNER);
    this.faces.innerHTML = corner.map(faceOut).join('');
    this.root.classList.toggle('sorted', query.sort !== 'shelf');
    this.rows.innerHTML = cats
      .filter((c) => works.some((w) => w.category === c))
      .map((c) => row(c, works.filter((w) => w.category === c).length))
      .join('');
    for (const c of cats) {
      const ul = this.rows.querySelector<HTMLElement>(`#row-${c} .spines`);
      if (!ul) continue;
      const mine = list.filter((w) => w.category === c);
      ul.innerHTML = mine.map((w) => spineOut(w, query.sort)).join('');
      ul.addEventListener('scroll', () => this.updateNavs(), { passive: true });
      this.ro.observe(ul);
    }
    this.filter();
    this.select(this.current, false);
  }

  /** 찾기·분류에 맞지 않는 테이프는 어둠 속으로 물러난다(다시 꽂지 않고 상태만 바꾼다) */
  filter() {
    const { query } = this;
    let total = 0;
    for (const slot of this.root.querySelectorAll<HTMLElement>('.slot[data-slug]')) {
      const w = works.find((x) => x.slug === slot.dataset.slug)!;
      const ok = matches(w, query);
      slot.classList.toggle('off', !ok);
      slot.toggleAttribute('inert', !ok);
      if (ok && slot.closest('.rows')) total++;
    }
    for (const r of this.rows.querySelectorAll<HTMLElement>('.row')) {
      const c = r.dataset.category as Cat;
      const hits = r.querySelectorAll('.slot[data-slug]:not(.off)').length;
      const focused = query.category === c;
      r.classList.toggle('focused', focused);
      r.classList.toggle('collapsed', query.category !== 'all' && !focused);
      r.classList.toggle('empty', hits === 0);
      r.querySelector('.rail-tag')!.setAttribute('aria-pressed', String(focused));
      r.querySelector('.row-hits')!.textContent = query.q.trim() ? `${hits}개 찾음` : '';
    }
    this.root.classList.toggle('searching', !!query.q.trim());
    const state = document.getElementById('rack-state')!;
    const parts = [
      query.category !== 'all' ? `${categories[query.category]} 칸만 보는 중` : '',
      query.q.trim() ? `“${query.q.trim()}” ${total}개` : '',
    ].filter(Boolean);
    state.hidden = !parts.length;
    document.getElementById('rack-state-text')!.textContent = parts.join(' · ');
    document.getElementById('rack-empty')!.hidden = total > 0;
    requestAnimationFrame(() => this.updateNavs());
    return this.visible();
  }

  /** 지금 고를 수 있는 테이프(칸 순서대로) */
  visible(): Work[] {
    return [...this.rows.querySelectorAll<HTMLElement>('.row:not(.collapsed) .slot[data-slug]:not(.off)')].map(
      (s) => works.find((w) => w.slug === s.dataset.slug)!,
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
    const usable = target && !target.closest('.off,.collapsed') ? target : this.firstSpine();
    if (usable) usable.tabIndex = 0;
    if (focus && usable) {
      usable.focus({ preventScroll: true });
      usable.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }
  private firstSpine() {
    return this.rows.querySelector<HTMLElement>('.row:not(.collapsed) .slot[data-slug]:not(.off) .spine');
  }
  spineOf(slug: string) {
    return document.getElementById(`tape-${slug}`);
  }

  private key(ev: KeyboardEvent) {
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
      }
    } else return;
    ev.preventDefault();
    if (!next) return;
    const w = works.find((x) => x.slug === next!.dataset.tape)!;
    this.select(w, true);
    const all = live(next.closest('.row')!);
    this.hooks.announce(`${categoryName(w)} 칸, ${w.title}, ${all.indexOf(next) + 1} / ${all.length}`);
  }

  /** 칸이 넘칠 때만 좌우 화살표를 보인다 */
  private updateNavs() {
    for (const ul of this.rows.querySelectorAll<HTMLElement>('.spines')) {
      const body = ul.parentElement!;
      const max = ul.scrollWidth - ul.clientWidth;
      body.querySelector<HTMLElement>('.prev')!.hidden = ul.scrollLeft <= 2;
      body.querySelector<HTMLElement>('.next')!.hidden = ul.scrollLeft >= max - 2;
      body.classList.toggle('overflow', max > 2);
    }
  }
}
