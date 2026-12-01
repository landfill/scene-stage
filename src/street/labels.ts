// 거리의 글자: 안내판, 작품 명판, 문 위 입장 안내, 건물 이름. 캔버스에 써서 공간 속 물건에 붙인다.
// 화면 위에 카드로 띄우지 않는다. 글자를 누를 자리(작품 줄, 원본 링크)는 텍스처 좌표(0..1)로 함께 돌려준다.
import * as THREE from 'three';
import { runtimeText, type Work } from '../catalog';
import type { Venue } from './layout';
import { canvas } from './textures';

const SERIF = '"Gowun Batang", serif';
const SANS = '"Gowun Dodum", "Apple SD Gothic Neo", sans-serif';
const CAPS = '"Barlow Condensed", "Arial Narrow", sans-serif';

export async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load(`700 64px ${SERIF}`),
      document.fonts.load(`400 64px ${SERIF}`),
      document.fonts.load(`400 64px ${SANS}`),
      document.fonts.load(`600 64px ${CAPS}`),
      document.fonts.load(`500 64px ${CAPS}`),
    ]);
  } catch {
    /* 글꼴이 늦으면 대체 글꼴로 그린다 */
  }
}

export interface UV {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
function texOf(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
function spaced(g: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: 'left' | 'center' | 'right' = 'left') {
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  g.textAlign = 'left';
  chars.forEach((ch, i) => {
    g.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  return total;
}
/** 한국어는 어절, 넘치면 글자 단위로 줄을 나눈다 */
function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/(\s+)/)) {
    const next = line + word;
    if (g.measureText(next).width <= max) {
      line = next;
      continue;
    }
    if (line.trim()) out.push(line.trim());
    line = word.trimStart();
    while (g.measureText(line).width > max) {
      let k = line.length;
      while (k > 1 && g.measureText(line.slice(0, k)).width > max) k--;
      out.push(line.slice(0, k));
      line = line.slice(k);
    }
  }
  if (line.trim()) out.push(line.trim());
  return out;
}
const fit = (g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number) => {
  let s = px;
  g.font = font(s);
  while (s > 12 && g.measureText(text).width > max) g.font = font((s -= 2));
  return s;
};

// ── 길 들머리 안내판 ─────────────────────────────────────────
export interface Directory {
  texture: THREE.CanvasTexture;
  heads: Map<string, UV>;
  lines: Map<string, UV>;
}
/** 검은 유리판에 흰 글자가 뒤에서 빛나는 안내판. 건물마다 이름·방향·거리, 그 아래 작품 이름들 */
export function directory(groups: { venue: Venue; arrow: string; dist: number; works: { slug: string; label: string }[] }[], aspect: number): Directory {
  const W = 1024,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#15161b');
  bg.addColorStop(1, '#0c0d11');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 유리 반사 한 줄
  const gl = g.createLinearGradient(0, 0, W, H);
  gl.addColorStop(0.28, 'rgba(255,255,255,0)');
  gl.addColorStop(0.34, 'rgba(255,255,255,0.035)');
  gl.addColorStop(0.4, 'rgba(255,255,255,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  const pad = 70;
  g.fillStyle = '#c9773d';
  g.fillRect(pad, 88, 64, 5);
  g.fillStyle = '#d8d2c6';
  g.font = `600 30px ${CAPS}`;
  spaced(g, 'SILK MILL ARTS VILLAGE', pad, 150, 6);
  g.fillStyle = '#fbf3e4';
  g.font = `700 76px ${SERIF}`;
  g.fillText('실공장 예술마을', pad, 252);
  g.fillStyle = 'rgba(216,210,198,0.72)';
  g.font = `400 28px ${SANS}`;
  g.fillText('옛 제사공장(1962–1998)의 창고와 사무동을 고쳤습니다', pad, 312);
  const heads = new Map<string, UV>(),
    lines = new Map<string, UV>();
  let y = 396;
  const uv = (x0: number, y0: number, x1: number, y1: number): UV => ({ u0: x0 / W, v0: y0 / H, u1: x1 / W, v1: y1 / H });
  for (const grp of groups) {
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(pad, y - 8, W - pad * 2, 2);
    const top = y;
    g.fillStyle = '#ffd9a0';
    g.font = `700 52px ${SERIF}`;
    g.fillText(grp.venue.name, pad, y + 62);
    g.font = `600 34px ${CAPS}`;
    g.fillStyle = '#d8d2c6';
    spaced(g, `${grp.venue.kind}  ${grp.arrow}  ${grp.dist} M`, W - pad, y + 58, 3, 'right');
    heads.set(grp.venue.id, uv(pad - 16, top, W - pad + 16, y + 84));
    y += 96;
    for (const w of grp.works) {
      g.fillStyle = '#f4efe6';
      const s = fit(g, w.label, (px) => `400 ${px}px ${SANS}`, 40, W - pad * 2 - 60);
      g.fillText(w.label, pad + 40, y + 42);
      g.fillStyle = '#c9773d';
      g.beginPath();
      g.arc(pad + 12, y + 42 - s * 0.32, 5, 0, Math.PI * 2);
      g.fill();
      lines.set(w.slug, uv(pad - 12, y - 4, W - pad + 12, y + 58));
      y += 62;
    }
    y += 26;
  }
  g.fillStyle = 'rgba(216,210,198,0.6)';
  g.font = `400 26px ${SANS}`;
  g.fillText('끌어서 둘러보고, 바닥을 누르면 그쪽으로 걸어갑니다', pad, H - 70);
  return { texture: texOf(c), heads, lines };
}

// ── 작품 명판(포스터 아래) ───────────────────────────────────
export interface WallLabel {
  texture: THREE.CanvasTexture;
  link: UV;
}
/** 미술관 벽의 작품 설명처럼: 따뜻한 흰 판에 짙은 글자 */
export function wallLabel(w: Work, v: Venue, aspect: number): WallLabel {
  const W = 1024,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#e6dccb';
  g.fillRect(0, 0, W, H);
  const pad = 64;
  let y = 84;
  g.fillStyle = '#9a5a2e';
  g.font = `600 30px ${CAPS}`;
  spaced(g, `${v.name} · ${v.kind}`, pad, y, 3);
  y += 78;
  g.fillStyle = '#1d1a20';
  const ts = fit(g, w.title, (px) => `700 ${px}px ${SERIF}`, 76, W - pad * 2);
  g.fillText(w.title, pad, y);
  y += Math.max(44, ts * 0.6);
  g.fillStyle = '#5c5560';
  g.font = `500 32px ${CAPS}`;
  spaced(g, w.subtitle.toUpperCase(), pad, y, 4);
  y += 64;
  g.fillStyle = '#2a2530';
  g.font = `400 34px ${SERIF}`;
  for (const ln of wrap(g, `“${w.backline}”`, W - pad * 2)) {
    g.fillText(ln, pad, y);
    y += 46;
  }
  y += 10;
  g.fillStyle = '#3b3540';
  g.font = `400 28px ${SANS}`;
  for (const ln of wrap(g, w.description, W - pad * 2)) {
    g.fillText(ln, pad, y);
    y += 40;
  }
  y += 18;
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(pad, y - 26, W - pad * 2, 2);
  g.font = `500 28px ${CAPS}`;
  g.fillStyle = '#7a6f7e';
  const k1 = spaced(g, '상영 시간', pad, y + 14, 2);
  g.fillStyle = '#2a2530';
  g.font = `400 28px ${SANS}`;
  g.fillText(runtimeText(w.runtime), pad + k1 + 18, y + 14);
  const mid = W / 2;
  g.font = `500 28px ${CAPS}`;
  g.fillStyle = '#7a6f7e';
  const k2 = spaced(g, w.artist ? '아티스트' : '원작', mid, y + 14, 2);
  g.fillStyle = '#2a2530';
  g.font = `400 28px ${SANS}`;
  const src = w.artist || w.sourceTitle;
  fit(g, src, (px) => `400 ${px}px ${SANS}`, 28, W - pad - mid - k2 - 18);
  g.fillText(src, mid + k2 + 18, y + 14);
  // 맨 아래: 원본 서비스 링크
  const ly = H - 54;
  g.fillStyle = '#9a5a2e';
  g.font = `400 28px ${SANS}`;
  const lt = '원본 서비스 ↗';
  const lw = g.measureText(lt).width;
  g.fillText(lt, pad, ly);
  g.fillRect(pad, ly + 8, lw, 2);
  g.fillStyle = '#8a8090';
  g.font = `400 24px ${SANS}`;
  const credit = w.credits;
  fit(g, credit, (px) => `400 ${px}px ${SANS}`, 24, W - pad * 2 - lw - 30);
  g.textAlign = 'right';
  g.fillText(credit, W - pad, ly);
  g.textAlign = 'left';
  return { texture: texOf(c), link: { u0: (pad - 10) / W, v0: (ly - 40) / H, u1: (pad + lw + 10) / W, v1: (ly + 18) / H } };
}

// ── 문 위 입장 안내(고른 작품을 알려 준다) ─────────────────────
export function transom(v: Venue, title: string, aspect: number) {
  const W = 1024,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d0c10';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd59a';
  g.font = `700 ${Math.round(H * 0.34)}px ${SERIF}`;
  g.textBaseline = 'middle';
  spaced(g, '입장', W * 0.07, H * 0.5, 10);
  g.fillStyle = 'rgba(255,213,154,0.35)';
  g.fillRect(W * 0.07 + H * 0.82, H * 0.22, 3, H * 0.56);
  g.fillStyle = '#f6efe4';
  const x = W * 0.07 + H * 0.92;
  fit(g, title, (px) => `400 ${px}px ${SERIF}`, Math.round(H * 0.26), W - x - W * 0.05);
  g.fillText(title, x, H * 0.42);
  g.fillStyle = 'rgba(246,239,228,0.6)';
  g.font = `600 ${Math.round(H * 0.13)}px ${CAPS}`;
  spaced(g, `${v.sign} · 문을 누르면 들어갑니다`, x, H * 0.75, 2);
  return texOf(c);
}

// ── 건물 이름 ────────────────────────────────────────────────
/** 뒤에서 빛나는 오려 낸 글자(바탕 투명). 강판 벽에 띄워 붙인다 */
export function haloLetters(main: string, sub: string, aspect: number, color = '#ffe2b0') {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,190,110,0.9)';
  g.shadowBlur = 40;
  g.fillStyle = color;
  g.font = `700 ${Math.round(H * 0.5)}px ${SERIF}`;
  spaced(g, main, W / 2, H * 0.38, H * 0.12, 'center');
  g.shadowBlur = 18;
  g.font = `600 ${Math.round(H * 0.16)}px ${CAPS}`;
  spaced(g, sub, W / 2, H * 0.84, H * 0.06, 'center');
  return texOf(c);
}
/** 극장 차양의 글판: 흰 바탕에 검은 글자, 뒤에서 빛난다 */
export function marquee(top: string, titles: string[], aspect: number) {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4ead6';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#16120f';
  g.textBaseline = 'middle';
  g.font = `600 ${Math.round(H * 0.2)}px ${CAPS}`;
  spaced(g, top, W / 2, H * 0.24, H * 0.05, 'center');
  const t = titles.join('  ·  ').toUpperCase();
  fit(g, t, (px) => `600 ${px}px ${CAPS}`, Math.round(H * 0.42), W * 0.92);
  spaced(g, t, W / 2, H * 0.66, 6, 'center');
  return texOf(c);
}
/** 세로 간판 */
export function blade(text: string, sub: string) {
  const W = 256,
    H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#1a1412';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c9773d';
  g.lineWidth = 6;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.fillStyle = '#ffd9a0';
  g.shadowColor = 'rgba(255,180,100,0.9)';
  g.shadowBlur = 24;
  g.font = `700 150px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...text].forEach((ch, i) => g.fillText(ch, W / 2, 200 + i * 220));
  g.shadowBlur = 0;
  g.fillStyle = '#e8dccb';
  g.font = `600 44px ${CAPS}`;
  g.save();
  g.translate(W / 2, H - 150);
  g.fillText(sub, 0, 0);
  g.restore();
  return texOf(c);
}
/** 갤러리 벽의 작은 이름판(콘크리트에 새긴 글자) */
export function plaque(text: string, sub: string) {
  const W = 1024,
    H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(0,0,0,0)';
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#efe6d6';
  g.textBaseline = 'middle';
  g.font = `600 96px ${CAPS}`;
  spaced(g, text, 0, H * 0.4, 18);
  g.font = `400 44px ${SANS}`;
  g.fillStyle = 'rgba(239,230,214,0.75)';
  g.fillText(sub, 4, H * 0.82);
  return texOf(c);
}

// ── 홀덤카페 STEAM & SPADES ─────────────────────────────────────────
/** 붉은 네온 영문 이름과 스페이드(바탕 투명). 유리관의 하얀 심과 번지는 빛을 함께 그린다. 글자는 판 너비에 맞춘다 */
export function neonSign(text: string, aspect: number) {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.lineJoin = g.lineCap = 'round';
  const tube = (draw: () => void, color: string) => {
    for (const [blur, width, style] of [
      [H * 0.16, H * 0.05, color],
      [H * 0.06, H * 0.03, color],
      [0, H * 0.012, '#fff4f2'],
    ] as const) {
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.lineWidth = width;
      g.strokeStyle = style;
      draw();
    }
    g.shadowBlur = 0;
  };
  // 스페이드
  const sx = W * 0.14,
    sy = H * 0.5,
    k = H * 0.32;
  tube(() => {
    g.beginPath();
    g.moveTo(sx, sy - k);
    g.bezierCurveTo(sx + k * 1.3, sy - k * 0.1, sx + k * 0.9, sy + k * 0.75, sx + k * 0.08, sy + k * 0.42);
    g.lineTo(sx + k * 0.3, sy + k);
    g.lineTo(sx - k * 0.3, sy + k);
    g.lineTo(sx - k * 0.08, sy + k * 0.42);
    g.bezierCurveTo(sx - k * 0.9, sy + k * 0.75, sx - k * 1.3, sy - k * 0.1, sx, sy - k);
    g.stroke();
  }, '#ff3355');
  // 글자: 굵은 획을 관처럼 테두리만
  const x0 = W * 0.25,
    room = W * 0.96 - x0;
  let px = Math.round(H * 0.62);
  const width = () => [...text].reduce((s, ch) => s + g.measureText(ch).width + gap, -gap);
  let gap = 0;
  do {
    g.font = `600 ${px}px ${CAPS}`;
    gap = px * 0.1;
  } while (width() > room && (px -= 4) > 20);
  tube(() => {
    spacedStroke(g, text, x0, H * 0.54, gap);
  }, '#ff3355');
  return texOf(c);
}
function spacedStroke(g: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x;
  g.textAlign = 'left';
  for (const ch of text) {
    g.strokeText(ch, cx, y);
    cx += g.measureText(ch).width + spacing;
  }
}
/** 벽돌에 하얗게 칠해 조금 바랜 글씨(바탕 투명) */
export function ghostSign(main: string, sub: string, aspect: number) {
  const W = 1536,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(236,226,206,0.62)';
  g.font = `700 ${Math.round(H * 0.5)}px ${SERIF}`;
  spaced(g, main, W / 2, H * 0.38, H * 0.14, 'center');
  g.font = `600 ${Math.round(H * 0.17)}px ${CAPS}`;
  g.fillStyle = 'rgba(236,226,206,0.5)';
  spaced(g, sub, W / 2, H * 0.84, H * 0.06, 'center');
  // 칠이 벗겨진 자리: 글자를 군데군데 지운다
  g.globalCompositeOperation = 'destination-out';
  let a = 7;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`;
    g.fillRect(r() * W, r() * H, 3 + r() * 26, 2 + r() * 9);
  }
  g.globalCompositeOperation = 'source-over';
  return texOf(c);
}
