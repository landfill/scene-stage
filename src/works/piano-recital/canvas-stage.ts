// WebGL2가 없는 환경의 연주 화면. 음향은 원래의 Piano가 맡고,
// 따라 치기에서는 FollowView가 투영한 음표와 같은 좌표에 건반을 그린다.
import { Vector3, type PerspectiveCamera } from 'three';
import { BW, KEY_TOP, WL, WW, isBlack, keyX } from './piano';
import { hears, type Hands, type Piece } from './piece';

const ink = ['#7edaff', '#ffca79'];
const keys = Array.from({ length: 88 }, (_, k) => ({
  midi: 21 + k, black: isBlack(21 + k), x: keyX(21 + k),
}));

export class CanvasStage {
  private g: CanvasRenderingContext2D;
  private image = new Image();
  private w = 2;
  private h = 2;
  private low: number;
  private high: number;

  constructor(canvas: HTMLCanvasElement, slug: string, private piece: Piece, private reduced: boolean, refresh: () => void) {
    this.g = canvas.getContext('2d')!;
    const range = piece.notes.map(n => keyX(n.midi));
    this.low = Math.min(...range) - 2 * WW;
    this.high = Math.max(...range) + 2 * WW;
    this.image.onload = refresh;
    const version = slug === 'after-the-rain-corridor' || slug === 'la-rue-des-souvenirs' ? '-v2' : '';
    this.image.src = '/covers/' + slug + version + '.webp';
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.g.canvas.width = Math.round(w * ratio);
    this.g.canvas.height = Math.round(h * ratio);
    this.g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  draw(m: number, mode: string, hands: Hands, camera: PerspectiveCamera | null) {
    const { w, h, g, image } = this;
    g.fillStyle = '#0d0b17';
    g.fillRect(0, 0, w, h);
    const close = mode === 'hands';
    const full = mode === 'wide';
    let line = h * (close ? .57 : .68);
    let height = h * (close ? .295 : .18);
    let unit = w / (full ? 54 : (this.high - this.low) / WW);
    let origin = w / 2 - (full ? 0 : (this.high + this.low) * .5 * unit / WW);
    if (camera) {
      camera.updateMatrixWorld();
      const p = new Vector3(0, KEY_TOP, -WL).project(camera);
      line = (.5 - p.y * .5) * h;
      origin = (.5 + p.x * .5) * w;
      height = (.5 - p.set(0, KEY_TOP, 0).project(camera).y * .5) * h - line;
      unit = height * WW / WL;
    }
    const xAt = (x: number) => origin + unit * x / WW;
    if (!camera && !close && image.naturalWidth) {
      const width = Math.max(.60 * w, .78 * h);
      const x = w - width * (w > h ? .92 : .82);
      g.drawImage(image, x, -.2 * width, width, width * 1.5);
      const fade = g.createLinearGradient(x, 0, x + width, 0);
      fade.addColorStop(0, '#0d0b17');
      fade.addColorStop(.48, '#100e2030');
      fade.addColorStop(1, '#110d1a66');
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
    }
    const wash = g.createLinearGradient(0, 0, 0, line);
    wash.addColorStop(0, '#09081140');
    wash.addColorStop(.56, '#130e2540');
    wash.addColorStop(1, '#141621fa');
    g.fillStyle = wash;
    g.fillRect(0, 0, w, line);
    g.fillStyle = '#0d0c14';
    g.fillRect(0, line, w, h - line);

    // 보이는 음역의 도마다 얇은 세로선을 세운다.
    const top = h * (close ? .04 : .31);
    if (!camera) {
      const rail = g.createLinearGradient(0, top, 0, line);
      rail.addColorStop(0, '#ffe3b900');
      rail.addColorStop(1, '#ffe3b935');
      g.fillStyle = rail;
      for (const k of keys) if (k.midi % 12 === 0) g.fillRect(xAt(k.x) - unit / 2, top, 1, line - top);
    }

    const active = new Map<number, number>();
    const look = close ? 3 : 4;
    const pps = (line - top) / look;
    for (const n of this.piece.notes) {
      if (n.t > m + look) break;
      if (n.up <= m || !hears(hands, n.hand)) continue;
      const down = n.t <= m;
      if (down) active.set(n.midi, n.hand);
      if (camera || this.reduced) continue;
      const x = xAt(keyX(n.midi));
      const a = Math.max(top, line - (n.up - m) * pps);
      const b = down ? line : line - (n.t - m) * pps;
      const bw = Math.min(unit * (isBlack(n.midi) ? .36 : .52), 14);
      const color = ink[n.hand];
      g.globalAlpha = Math.min(1, (b - top) / 30);
      const glow = g.createLinearGradient(0, a, 0, b);
      glow.addColorStop(0, color + '7f');
      glow.addColorStop(.85, color);
      glow.addColorStop(1, '#fff5d5');
      g.fillStyle = glow;
      g.beginPath();
      g.roundRect(x - bw / 2, a, bw, Math.max(2, b - a), bw * .5);
      g.fill();
      g.globalAlpha = 1;
    }
    // 흑단과 상아, 타건 순간의 빛.
    const shade = (a: string, b: string, c: string, depth: number) => {
      const grad = g.createLinearGradient(0, line, 0, line + depth);
      grad.addColorStop(0, a);
      grad.addColorStop(.28, b);
      grad.addColorStop(1, c);
      return grad;
    };
    const ivory = shade('#988f89', '#efe4cf', '#fffaeb', height);
    const ebony = shade('#070712', '#15141c', '#34303e', height * .63);
    for (const black of [false, true]) {
      for (const k of keys) {
        if (k.black !== black) continue;
        const x = xAt(k.x);
        if (x < -unit || x > w + unit) continue;
        const bw = Math.max(1, black ? unit * BW / WW : unit - Math.max(1, unit * .046));
        const hand = active.get(k.midi);
        const depth = height * (black ? .63 : 1) - (hand === undefined ? 0 : 2);
        g.fillStyle = black ? '#06050a' : '#a29a97';
        g.fillRect(x - bw / 2, line, bw, depth + 3);
        g.fillStyle = hand === undefined ? (black ? ebony : ivory) : shade(ink[hand], ink[hand], '#fff3df', depth);
        g.beginPath();
        g.roundRect(x - bw / 2, line, bw, depth, [0, 0, 2, 2]);
        g.fill();
        if (hand !== undefined && !camera) {
          const r = Math.min(54, unit * 2.5);
          const halo = g.createRadialGradient(x, line, 0, x, line, r);
          halo.addColorStop(0, '#fff7ee');
          halo.addColorStop(.18, ink[hand] + '99');
          halo.addColorStop(1, ink[hand] + '00');
          g.fillStyle = halo;
          g.fillRect(x - r, line - r, r * 2, r);
        }
      }
    }
    g.fillStyle = '#ffdeb6';
    g.fillRect(0, line - 1, w, 1.5);
  }

  dispose() { this.image.onload = null; }
}
