import { pianoSound, UPRIGHT_WORK } from '../works/piano-recital/sound-choice';
import { clock, escape as e, type Work } from '../catalog';
import { recitalScenes } from './recital-scenes';

/** 공연장 입구와 재생 막대에서 같은 장면을 고른다. 사진은 열 때 해당 곡의 세 장만 받는다. */
export class ScenePicker {
  readonly el = document.createElement('div');
  readonly toggle = document.createElement('button');
  private panel = document.createElement('div');
  private work: Work | null = null;
  private reduced?: boolean;
  private outside = (ev: Event) => {
    if (!this.el.contains(ev.target as Node)) this.close();
  };

  constructor(id: string, private choose: (at: number) => void) {
    this.el.className = 'scene-picker';
    this.el.hidden = true;
    this.toggle.className = 'scene-toggle';
    this.toggle.setAttribute('aria-expanded', 'false');
    this.toggle.setAttribute('aria-label', '장면 선택');
    this.toggle.setAttribute('aria-controls', id);
    this.toggle.innerHTML = '장면<svg viewBox="0 0 12 8" aria-hidden="true"><path d="m1 6 5-5 5 5"/></svg>';
    this.toggle.onclick = () => this.open ? this.close() : this.show();
    this.panel.id = id;
    this.panel.className = 'scene-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'group');
    this.panel.setAttribute('aria-label', '주요 장면');
    this.el.append(this.toggle, this.panel);
    this.el.onkeydown = ev => {
      if (ev.key !== 'Escape' || !this.open) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.close(true);
    };
  }

  setWork(work: Work | null, reduced?: boolean) {
    this.close();
    this.work = work;
    this.reduced = reduced;
    this.el.hidden = !work || !recitalScenes.has(work.slug);
    this.panel.replaceChildren();
  }

  get open() {
    return !this.panel.hidden;
  }

  close(restore = false) {
    if (!this.open) return;
    document.removeEventListener('pointerdown', this.outside, true);
    document.removeEventListener('focusin', this.outside, true);
    this.panel.hidden = true;
    this.toggle.setAttribute('aria-expanded', 'false');
    if (restore) this.toggle.focus({ preventScroll: true });
  }

  private show() {
    const w = this.work;
    const scenes = w && recitalScenes.get(w.slug);
    if (!w || !scenes) return;
    if (!this.panel.childElementCount) {
      this.panel.innerHTML = `<div class="scene-head"><b>${e(w.title)}</b>
        <span></span>
        <button aria-label="장면 선택 닫기">×</button></div>`;
      this.panel.querySelector('button')!.onclick = () => this.close(true);
      if (this.panel.id === 'front-scenes' && w.slug === UPRIGHT_WORK) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', '피아노 음색');
        select.add(new Option('그랜드', 'grand'));
        select.add(new Option('업라이트', 'upright'));
        select.onchange = () => {
          const url = new URL(location.href);
          if (select.value === 'grand') url.searchParams.delete('piano');
          else url.searchParams.set('piano', select.value);
          history.replaceState(history.state, '', url);
        };
        this.panel.querySelector('.scene-head button')!.before(select);
      }
      scenes.forEach(([t, title], i) => {
        const card = document.createElement('button');
        card.className = 'scene-card';
        card.innerHTML = `<img src="/recital-scenes/${e(w.slug)}-${i + 1}.webp" alt="" width="320" height="180">
          <span>${e(title)}</span><time datetime="PT${t}S">${clock(t, false)}</time>`;
        card.onclick = () => {
          this.close(true);
          this.choose(t);
        };
        this.panel.append(card);
      });
    }
    // 입장 전에는 기기 설정을, 연주 중에는 실제로 열린 무대의 설정을 따른다.
    const reduced = this.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.panel.querySelector('.scene-head span')!.textContent = reduced ? '동작 줄이기 적용 중' : '연출 시점';
    const select = this.panel.querySelector('select');
    if (select) select.value = pianoSound(w.slug, new URLSearchParams(location.search)).replace('-dry', '');
    this.toggle.setAttribute('aria-expanded', 'true');
    this.panel.hidden = false;
    document.addEventListener('pointerdown', this.outside, true);
    document.addEventListener('focusin', this.outside, true);
    this.panel.querySelector<HTMLButtonElement>('.scene-card')!.focus({ preventScroll: true });
  }
}
