// 거리의 글자: 간판, 극장 차양 글판, 표지판 팔과 작품 판.
// 캔버스에 직접 써서 텍스처로 붙인다. 글자는 공간 속 물건이어야 하므로 화면 위에 띄우지 않는다.
import * as THREE from 'three';

const BATANG = '"Gowun Batang", serif';
const LABEL = '"Barlow Condensed", "Arial Narrow", sans-serif';

export async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load(`700 64px ${BATANG}`),
      document.fonts.load(`400 64px ${BATANG}`),
      document.fonts.load(`600 64px ${LABEL}`),
      document.fonts.load(`500 64px ${LABEL}`),
    ]);
  } catch {
    /* 글꼴이 늦으면 대체 글꼴로 그린다 */
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}
function texture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  // 자간을 넓혀 가운데 정렬
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
}
/** 손으로 칠한 판: 바탕에 짧은 붓질을 얹는다 */
function brushFill(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, seed = 1, horizontal = true) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  let a = seed;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  ctx.lineCap = 'round';
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = r() * w,
      y = r() * h,
      l = 20 + r() * 60;
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (horizontal) ctx.lineTo(x + l, y + (r() - 0.5) * 6);
    else ctx.lineTo(x + (r() - 0.5) * 6, y + l);
    ctx.lineWidth = 4 + r() * 10;
    ctx.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
    ctx.stroke();
  }
}

/** 공연장 정면의 이름 띠: 금빛 글자 */
export function hallSign(r: THREE.WebGLRenderer, name: string, sub: string) {
  const [c, ctx] = canvas(2048, 320);
  brushFill(ctx, 2048, 320, '#2b2238', 3);
  ctx.strokeStyle = 'rgba(233,201,131,0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, 2000, 272);
  ctx.fillStyle = '#ecc983';
  ctx.font = `700 150px ${BATANG}`;
  ctx.textBaseline = 'middle';
  spaced(ctx, name, 1024, 150, 46);
  ctx.font = `500 44px ${LABEL}`;
  ctx.fillStyle = 'rgba(236,201,131,0.8)';
  spaced(ctx, sub, 1024, 262, 18);
  return texture(c, r);
}

/** 극장 차양의 글판: 불 켜진 흰 판에 검은 글자 */
export function marquee(r: THREE.WebGLRenderer, top: string, title: string, sub: string) {
  const [c, ctx] = canvas(2048, 512);
  ctx.fillStyle = '#f6edd5';
  ctx.fillRect(0, 0, 2048, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(200,170,120,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2048, 512);
  // 글자 줄 홈
  ctx.fillStyle = 'rgba(60,40,20,0.12)';
  for (const y of [118, 330, 448]) ctx.fillRect(40, y, 1968, 4);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1c1612';
  ctx.font = `700 84px ${BATANG}`;
  spaced(ctx, top, 1024, 66, 30);
  // 상영작이 늘면 글자를 줄여 한 줄에 넣는다
  let size = 190;
  const fit = () => {
    ctx.font = `600 ${size}px ${LABEL}`;
    return [...title].reduce((w, ch) => w + ctx.measureText(ch).width, 0) + (size / 190) * 24 * ([...title].length - 1);
  };
  while (fit() > 1900 && size > 90) size -= 6;
  spaced(ctx, title, 1024, 230, (size / 190) * 24);
  ctx.font = `400 64px ${BATANG}`;
  spaced(ctx, sub, 1024, 392, 14);
  return texture(c, r);
}

/** 세로 간판: 글자를 한 자씩 쌓는다 */
export function blade(r: THREE.WebGLRenderer, text: string, bg = '#6e2233', ink = '#fbe9c6', rule = '#e8c27c') {
  const [c, ctx] = canvas(256, 1024);
  brushFill(ctx, 256, 1024, bg, 5, false);
  ctx.strokeStyle = rule;
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 996);
  ctx.fillStyle = ink;
  ctx.font = `700 170px ${BATANG}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...text];
  const step = Math.min(230, 880 / chars.length);
  ctx.font = `700 ${Math.round(Math.min(170, step * 0.78))}px ${BATANG}`;
  chars.forEach((ch, i) => ctx.fillText(ch, 128, 512 + (i - (chars.length - 1) / 2) * step));
  return texture(c, r);
}

/** 표지판 팔: 화살표 모양의 나무판. dir가 -1이면 왼쪽을 가리킨다. */
export function arm(r: THREE.WebGLRenderer, title: string, sub: string, dir: -1 | 1, withText = true) {
  const W = 1280,
    H = 240;
  const [c, ctx] = canvas(W, H);
  const tip = 120;
  ctx.save();
  ctx.beginPath();
  if (dir < 0) {
    ctx.moveTo(tip, 0);
    ctx.lineTo(W - 10, 0);
    ctx.lineTo(W - 10, H);
    ctx.lineTo(tip, H);
    ctx.lineTo(0, H / 2);
  } else {
    ctx.moveTo(10, 0);
    ctx.lineTo(W - tip, 0);
    ctx.lineTo(W, H / 2);
    ctx.lineTo(W - tip, H);
    ctx.lineTo(10, H);
  }
  ctx.closePath();
  ctx.clip();
  brushFill(ctx, W, H, '#e9dcbd', dir < 0 ? 7 : 9);
  ctx.restore();
  if (!withText) return texture(c, r);
  ctx.fillStyle = '#231c2c';
  ctx.textBaseline = 'middle';
  ctx.font = `700 92px ${BATANG}`;
  const cx = dir < 0 ? (tip + W) / 2 : (W - tip) / 2;
  spaced(ctx, title, cx, 98, 8);
  ctx.font = `500 50px ${LABEL}`;
  ctx.fillStyle = 'rgba(35,28,44,0.72)';
  spaced(ctx, sub, cx, 186, 10);
  return texture(c, r);
}

/** 팔 아래 매달린 작품 판 */
export function plate(r: THREE.WebGLRenderer, text: string) {
  const [c, ctx] = canvas(1024, 160);
  brushFill(ctx, 1024, 160, '#2a3b5c', 11);
  ctx.strokeStyle = 'rgba(233,220,189,0.5)';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 1004, 140);
  ctx.fillStyle = '#efe4c8';
  ctx.textBaseline = 'middle';
  ctx.font = `400 66px ${BATANG}`;
  spaced(ctx, text, 512, 84, 4);
  return texture(c, r);
}
