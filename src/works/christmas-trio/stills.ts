// WebGL을 쓸 수 없거나 GPU가 없는 기기의 화면: 자동 연출 48컷을 미리 그린 그림(scripts/shoot-christmas-trio.mjs)을 음악에 맞춰 넘긴다.
import { CUT_TIMES, DURATION } from './show.js';

const FADE = 0.35;

export class Stills {
  private g: CanvasRenderingContext2D;
  private images: (HTMLImageElement | undefined)[] = [];

  constructor(private canvas: HTMLCanvasElement, private base: string, private still: boolean, private refresh: () => void) {
    this.g = canvas.getContext('2d')!;
  }
  /** 첫 그림이 준비되면 풀린다 */
  async load(t: number) {
    const i = this.index(t);
    await this.image(i).decode();
  }
  size(w: number, h: number) {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
  }
  draw(t: number) {
    const i = this.index(t), from = CUT_TIMES[i], to = CUT_TIMES[i + 1] ?? DURATION, { g, canvas } = this;
    g.globalAlpha = 1;
    g.fillStyle = '#1a0f22';
    g.fillRect(0, 0, canvas.width, canvas.height);
    const mix = this.still || !i ? 1 : Math.min(1, (t - from) / FADE);
    if (mix < 1) this.paint(i - 1, 1, 1);
    this.paint(i, mix, this.still ? 1 : 1.05 - 0.05 * Math.min(1, (t - from) / (to - from)));
    // 마지막 잔향에서 어두워진다
    const dark = Math.min(1, Math.max(0, (t - 186.6) / 2.7));
    if (dark) {
      g.globalAlpha = dark;
      g.fillStyle = '#000';
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    // 다음 그림을 미리 받는다
    if (i + 1 < CUT_TIMES.length) this.image(i + 1);
  }
  private index(t: number) {
    return CUT_TIMES.reduce((at, c, i) => (t >= c - 1e-3 ? i : at), 0);
  }
  private image(i: number) {
    let m = this.images[i];
    if (!m) {
      m = this.images[i] = new Image();
      m.onload = this.refresh;
      m.src = `${this.base}cuts/${String(i).padStart(2, '0')}.webp`;
    }
    return m;
  }
  /** 화면을 꽉 채우고 가운데를 맞춘다 */
  private paint(i: number, alpha: number, zoom: number) {
    const m = this.image(i), { width: W, height: H } = this.canvas;
    if (!m.complete || !m.naturalWidth) return;
    const k = Math.max(W / m.naturalWidth, H / m.naturalHeight) * zoom, w = m.naturalWidth * k, h = m.naturalHeight * k;
    this.g.globalAlpha = alpha;
    this.g.drawImage(m, (W - w) / 2, (H - h) / 2, w, h);
  }
  dispose() {
    for (const m of this.images) if (m) { m.onload = null; m.src = ''; }
    this.images = [];
  }
}
