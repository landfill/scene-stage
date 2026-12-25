// 브라운관: 화면 상태, 노이즈, 화면 표시(OSD), 켜고 끄기.
import { previewCard } from './views';
import type { Work } from '../catalog';
import { sfx } from './sound';

export type ScreenState = 'off' | 'preview' | 'blue' | 'loading' | 'playing';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// 실제 픽셀과 같은 바이트 순서로 색을 미리 계산한다. 밝은 띠는 채널마다 255에서 잘린다.
function noisePalette(band: boolean) {
  const bytes = new Uint8ClampedArray(256 * 4);
  for (let n = 0; n < 256; n++) {
    const v = n * (band ? 1.5 : .85);
    bytes.set([v, band ? v * 1.2 : v, band ? v * 1.4 : v, 255], n * 4);
  }
  return new Uint32Array(bytes.buffer);
}
const grey = noisePalette(false), tracking = noisePalette(true);

export class TV {
  screen = $('screen');
  host = $('work-host');
  private preview = $('preview');
  private canvas = $<HTMLCanvasElement>('static');
  private g = this.canvas.getContext('2d')!;
  private img = this.g.createImageData(192, 108);
  private pixels = new Uint32Array(this.img.data.buffer);
  private seed = 0x9e3779b9;
  private noise = 0; // 0…1
  private noiseTarget = 0;
  private lastDraw = 0;
  private raf = 0;
  private osdTimers = new Map<string, number>();
  private previewSlug = '';
  private previewWatched = '';
  private stateVersion = 0;
  constructor(private reduced: () => boolean) {}

  get state() {
    return this.screen.dataset.state as ScreenState;
  }
  set(state: ScreenState) {
    this.stateVersion++;
    this.screen.dataset.state = state;
    document.getElementById('tv-led')!.classList.toggle('on', state !== 'off');
  }

  /** 노이즈 세기. 서서히 목표로 다가간다. burst는 잠깐 치솟았다 가라앉는다. */
  static(level: number, burst = false) {
    if (this.reduced()) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.noise = this.noiseTarget = 0;
      this.canvas.style.opacity = '0';
      return;
    }
    if (burst) this.noise = Math.max(this.noise, level);
    else this.noiseTarget = level;
    if (!this.raf) {
      this.lastDraw = performance.now() - 33;
      this.raf = requestAnimationFrame(this.draw);
    }
  }
  private draw = (now: number) => {
    // 저사양 화면에서도 채널을 돌린 뒤 같은 시간 안에 잡음이 걷히게 한다.
    const dt = now - this.lastDraw;
    if (dt < 32) {
      this.raf = requestAnimationFrame(this.draw);
      return;
    }
    this.lastDraw = now;
    this.raf = 0;
    this.noise += (this.noiseTarget - this.noise) * (1 - Math.exp(-dt / 90));
    if (this.noise < 0.01 && this.noiseTarget === 0) {
      this.noise = 0;
      this.canvas.style.opacity = '0';
      return;
    }
    const p = this.pixels,
      t = now / 1000;
    // 굵은 가로 띠(트래킹)가 천천히 내려간다
    const band = ((t * 0.35) % 1.4) * 108 - 20;
    let s = this.seed;
    for (let y = 0; y < 108; y++) {
      const row = Math.abs(y - band) < 7 ? tracking : grey;
      const offset = y * 192;
      for (let x = 0; x < 192; x++) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        p[offset + x] = row[s & 255];
      }
    }
    this.seed = s;
    this.g.putImageData(this.img, 0, 0);
    this.canvas.style.opacity = String(Math.min(1, this.noise));
    this.raf = requestAnimationFrame(this.draw);
  };

  /** 화면 표시. pos: tl(상태) tr(카운터) c(가운데 안내) bl(제목) */
  osd(pos: 'tl' | 'tr' | 'c' | 'bl', text: string, hold = 0) {
    const el = $(`osd-${pos}`);
    el.textContent = text;
    el.classList.toggle('show', !!text);
    clearTimeout(this.osdTimers.get(pos));
    if (hold && text) this.osdTimers.set(pos, window.setTimeout(() => el.classList.remove('show'), hold));
  }
  clearOsd() {
    for (const p of ['tl', 'tr', 'c', 'bl'] as const) this.osd(p, '');
  }

  /** 미리보기 채널 바꾸기: 짧은 노이즈와 함께 표지가 비친다 */
  showPreview(w: Work, quiet = false, watched?: string) {
    const watchKey = watched ?? '';
    if (this.previewSlug === w.slug && this.previewWatched === watchKey) return;
    this.previewSlug = w.slug;
    this.previewWatched = watchKey;
    const next = document.createElement('div');
    next.className = 'pv';
    next.innerHTML = previewCard(w, watched);
    const old = this.preview.lastElementChild;
    // 빠르게 선반을 훑어도 현재 채널과 다음 채널의 화면만 겹친다.
    if (this.preview.childElementCount > 1) this.preview.firstElementChild?.remove();
    this.preview.append(next);
    // 첫 표지는 브라운관이 켜질 때부터 보이고, 채널을 바꿀 때만 두 표지가 교차한다.
    if (old) requestAnimationFrame(() => next.classList.add('in'));
    else next.classList.add('in');
    if (old) setTimeout(() => old.remove(), this.reduced() ? 0 : 300);
    if (this.state === 'preview' && !quiet) {
      this.static(.55, true);
      sfx.channel();
    }
  }

  /** 전원: 가로줄이 펼쳐지며 켜지고, 한 점으로 모이며 꺼진다 */
  async power(on: boolean) {
    const version = this.stateVersion;
    sfx.power(on);
    if (this.reduced()) {
      if (!on) this.set('off');
      return;
    }
    const anim = this.screen.animate(
      on
        ? [
            { transform: 'scale(1, .004)', filter: 'brightness(4)' },
            { transform: 'scale(1, .004)', filter: 'brightness(4)', offset: 0.25 },
            { transform: 'scale(1, 1)', filter: 'brightness(1.6)', offset: 0.6 },
            { transform: 'scale(1, 1)', filter: 'brightness(1)' },
          ]
        : [
            { transform: 'scale(1, 1)', filter: 'brightness(1)' },
            { transform: 'scale(1, .006)', filter: 'brightness(3)', offset: 0.55 },
            { transform: 'scale(.002, .006)', filter: 'brightness(5)', offset: 0.9 },
            { transform: 'scale(0, 0)', filter: 'brightness(5)' },
          ],
      { duration: on ? 450 : 330, easing: 'cubic-bezier(.2,.7,.2,1)' },
    );
    if (on) this.static(.73, true);
    await anim.finished.catch(() => {});
    if (!on && version === this.stateVersion) this.set('off');
  }
}
