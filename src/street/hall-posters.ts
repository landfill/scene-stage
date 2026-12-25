// 88번가 피아노홀 벽 포스터: 표지 사진(곡마다 같은 공연장·같은 구도) 위에 곡마다 다른 공연 포스터를 만든다(#109).
// 멀리서(포스터 한 장이 화면 폭 80px쯤) 구별되는 것은 색 덩어리와 모양이라, 곡마다 바탕색·사진 자르는 모양·제목 놓는 자리를 다르게 한다.
// 표지 JPG는 그대로 둔다(아카이브·상세 페이지·감상실은 원래 표지). 글자는 작품 데이터의 제목·부제와 ASCII만 쓴다(거리용 부분 글꼴).
import * as THREE from 'three';
import type { Work } from '../catalog';
import { canvas } from './textures';

const SERIF = '"Gowun Batang", serif';
const CAPS = '"Barlow Condensed", "Arial Narrow", sans-serif';
/** 표지와 같은 2:3(벽 포스터 자리 1.06×1.5m) */
const W = 512,
  H = 768;

type G = CanvasRenderingContext2D;
type Img = CanvasImageSource | null;
type Layout = (g: G, img: Img, w: Work) => void;

/** 사진을 칸에 꽉 차게 그린다(가운데를 자른다). fx·fy: 남길 곳(0..1), zoom: 더 당겨 자르기 */
function photo(g: G, img: Img, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5, zoom = 1) {
  if (!img) {
    g.fillStyle = '#2a1a12';
    g.fillRect(x, y, w, h);
    return;
  }
  const iw = (img as HTMLImageElement).width || 1,
    ih = (img as HTMLImageElement).height || 1;
  const k = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * k,
    dh = ih * k;
  const dx = x + (w - dw) * fx,
    dy = y + (h - dh) * fy;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.drawImage(img, dx, dy, dw, dh);
  g.restore();
}
/** 자간을 벌린 대문자 한 줄 */
function caps(g: G, text: string, x: number, y: number, size: number, color: string, spacing: number, align: 'left' | 'center' | 'right' = 'center') {
  g.font = `600 ${size}px ${CAPS}`;
  g.fillStyle = color;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const chars = [...text.toUpperCase()];
  const ws = chars.map((c) => g.measureText(c).width);
  const total = ws.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  chars.forEach((c, i) => {
    g.fillText(c, cx, y);
    cx += ws[i] + spacing;
  });
}
/** 제목을 너비에 맞춰 한 줄, 넘치면 어절 사이 두 줄(두 줄 길이가 가장 비슷한 자리). 줄들과 글자 크기 */
function fit(g: G, text: string, max: number, big: number, small: number) {
  const font = (s: number) => `700 ${s}px ${SERIF}`;
  for (let s = big; s >= small; s -= 2) {
    g.font = font(s);
    if (g.measureText(text).width <= max) return { lines: [text], size: s };
  }
  const words = text.trim().split(/\s+/);
  for (let s = big; s >= small * 0.8 && words.length > 1; s -= 2) {
    g.font = font(s);
    let best: string[] | null = null,
      bw = Infinity;
    for (let k = 1; k < words.length; k++) {
      const l = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
      const m = Math.max(...l.map((x) => g.measureText(x).width));
      if (m < bw) (best = l), (bw = m);
    }
    if (best && bw <= max) return { lines: best, size: s };
  }
  return { lines: [text], size: small };
}
function title(g: G, text: string, x: number, y: number, max: number, big: number, small: number, color: string, align: CanvasTextAlign = 'center') {
  const { lines, size } = fit(g, text, max, big, small);
  g.font = `700 ${size}px ${SERIF}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  const lh = size * 1.18;
  lines.forEach((l, i) => g.fillText(l, x, y + (i - (lines.length - 1) / 2) * lh, max));
  return (lines.length * lh) / 2;
}

/** 창가에 접어 둔 햇살: 상아색 바탕, 십자 창살 너머의 무대, 창으로 드는 사선 햇살 */
const windowLight: Layout = (g, img, w) => {
  g.fillStyle = '#d9c59c';
  g.fillRect(0, 0, W, H);
  caps(g, 'Piano Recital', W / 2, 52, 22, '#8a6428', 6);
  const x = 64,
    y = 92,
    s = 384;
  g.fillStyle = '#6b4a2a';
  g.fillRect(x - 12, y - 12, s + 24, s + 24);
  photo(g, img, x, y, s, s, 0.55, 0.62, 1.15);
  // 창살
  g.fillStyle = '#d9c59c';
  g.fillRect(x + s / 2 - 7, y, 14, s);
  g.fillRect(x, y + s / 2 - 7, s, 14);
  // 사선 햇살(창 왼쪽 위에서 들어와 아래로 번진다)
  g.save();
  g.globalCompositeOperation = 'screen';
  for (const [o, a] of [
    [0, 0.26],
    [120, 0.17],
    [215, 0.12],
  ] as const) {
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, `rgba(255,236,190,${a})`);
    grd.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(o - 40, 0);
    g.lineTo(o + 40, 0);
    g.lineTo(o + 330, H);
    g.lineTo(o + 200, H);
    g.closePath();
    g.fill();
  }
  g.restore();
  title(g, w.title, W / 2, 586, W - 80, 64, 40, '#3a2408');
  caps(g, w.subtitle, W / 2, 680, 26, '#8a6428', 5);
};

/** 볕이 접힌 편지: 꿀색 바탕, 비스듬히 놓인 편지지(귀퉁이 하나가 접혀 있다) */
const letter: Layout = (g, img, w) => {
  g.fillStyle = '#e2a443';
  g.fillRect(0, 0, W, H);
  title(g, w.title, W / 2, 92, W - 72, 66, 40, '#3a2210');
  caps(g, w.subtitle, W / 2, 166, 24, '#7a4a1c', 5);
  g.save();
  g.translate(W / 2, 470);
  g.rotate(-0.06);
  const pw = 360,
    ph = 430,
    fold = 92;
  g.shadowColor = 'rgba(60,30,8,0.45)';
  g.shadowBlur = 24;
  g.shadowOffsetY = 10;
  // 편지지(오른쪽 아래 귀퉁이를 접은 모양)
  g.fillStyle = '#fbf1dc';
  g.beginPath();
  g.moveTo(-pw / 2, -ph / 2);
  g.lineTo(pw / 2, -ph / 2);
  g.lineTo(pw / 2, ph / 2 - fold);
  g.lineTo(pw / 2 - fold, ph / 2);
  g.lineTo(-pw / 2, ph / 2);
  g.closePath();
  g.fill();
  g.shadowColor = 'transparent';
  photo(g, img, -pw / 2 + 18, -ph / 2 + 18, pw - 36, ph - 36 - fold * 0.6, 0.62, 0.45, 1.1);
  // 접힌 귀퉁이
  g.fillStyle = '#e9d2a8';
  g.beginPath();
  g.moveTo(pw / 2, ph / 2 - fold);
  g.lineTo(pw / 2 - fold, ph / 2 - fold);
  g.lineTo(pw / 2 - fold, ph / 2);
  g.closePath();
  g.fill();
  g.restore();
};

/** 창가의 등불: 거의 검은 남색 바탕에 둥근 빛 하나(그 안에 무대) */
const lamp: Layout = (g, img, w) => {
  g.fillStyle = '#0e1022';
  g.fillRect(0, 0, W, H);
  const cx = W / 2,
    cy = 318,
    r = 176;
  const glow = g.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.9);
  glow.addColorStop(0, 'rgba(255,176,84,0.55)');
  glow.addColorStop(1, 'rgba(255,176,84,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  photo(g, img, cx - r, cy - r, r * 2, r * 2, 0.6, 0.55, 1.2);
  // 가장자리를 어둡게(등불 빛이 사그라지는 쪽)
  const edge = g.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  edge.addColorStop(0, 'rgba(14,16,34,0)');
  edge.addColorStop(1, 'rgba(14,16,34,0.75)');
  g.fillStyle = edge;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.restore();
  title(g, w.title, W / 2, 600, W - 96, 60, 38, '#ffbf6a');
  caps(g, w.subtitle, W / 2, 676, 22, '#8a86b8', 6);
};

/** 저녁 종소리: 보랏빛에서 노을빛으로 번지는 바탕, 왼쪽 긴 사진 띠, 오른쪽 세로쓰기 제목 */
const vertical: Layout = (g, img, w) => {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#24184a');
  sky.addColorStop(0.55, '#7a3e78');
  sky.addColorStop(1, '#e59a86');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  photo(g, img, 40, 40, 250, H - 80, 0.62, 0.5, 1.05);
  g.strokeStyle = 'rgba(253,227,216,0.7)';
  g.lineWidth = 3;
  g.strokeRect(40, 40, 250, H - 80);
  // 세로쓰기: 한 글자씩 위에서 아래로(띄어쓰기는 반 칸)
  const chars = [...w.title];
  const n = chars.reduce((s, c) => s + (c === ' ' ? 0.5 : 1), 0);
  const size = Math.min(84, Math.floor((H - 150) / n));
  g.font = `700 ${size}px ${SERIF}`;
  g.fillStyle = '#fde3d8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let y = 70 + size / 2;
  for (const c of chars) {
    if (c === ' ') {
      y += size * 0.5;
      continue;
    }
    g.fillText(c, 392, y);
    y += size;
  }
  // 부제는 오른쪽 끝에 세워서
  g.save();
  g.translate(476, H - 60);
  g.rotate(-Math.PI / 2);
  caps(g, w.subtitle, 0, 0, 22, 'rgba(253,227,216,0.8)', 5, 'left');
  g.restore();
};

/** 느린 오후의 왈츠: 옅은 하늘색 바탕, 사진을 세 칸(세 박자)으로 나눠 한 칸씩 내려 놓는다 */
const triptych: Layout = (g, img, w) => {
  g.fillStyle = '#aec4d8';
  g.fillRect(0, 0, W, H);
  caps(g, '3/4', W - 40, 64, 64, 'rgba(255,255,255,0.9)', 4, 'right');
  caps(g, 'Piano Recital', 40, 64, 22, '#46647f', 5, 'left');
  const x0 = 40,
    gap = 14,
    pw = (W - 80 - gap * 2) / 3,
    ph = 400;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (pw + gap),
      y = 112 + i * 26;
    g.save();
    g.beginPath();
    g.rect(x, y, pw, ph);
    g.clip();
    // 세 칸이 한 장의 사진을 나눠 쓰고, 칸이 내려간 만큼 사진도 함께 내려간다
    photo(g, img, x0, y, W - 80, ph, 0.55, 0.5, 1.0);
    g.restore();
  }
  title(g, w.title, W / 2, 640, W - 80, 58, 36, '#142030');
  caps(g, w.subtitle, W / 2, 714, 22, '#46647f', 5);
};

/** 기억의 거리: 바랜 장밋빛 바탕, 세피아로 바랜 인화지(흰 테두리)가 비스듬히 놓였다 */
const print: Layout = (g, img, w) => {
  g.fillStyle = '#b98b7a';
  g.fillRect(0, 0, W, H);
  const vig = g.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(60,30,30,0.45)');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2 + 6, 330);
  g.rotate(0.07);
  const pw = 360,
    ph = 420;
  g.shadowColor = 'rgba(40,20,20,0.5)';
  g.shadowBlur = 18;
  g.shadowOffsetY = 8;
  g.fillStyle = '#efe4d2';
  g.fillRect(-pw / 2, -ph / 2, pw, ph);
  g.shadowColor = 'transparent';
  const ix = -pw / 2 + 20,
    iy = -ph / 2 + 20,
    iw = pw - 40,
    ih = ph - 80;
  photo(g, img, ix, iy, iw, ih, 0.4, 0.5, 1.15);
  // 세피아: 밝기는 두고 빛깔만 갈색으로, 그 위에 바랜 종이색을 곱한다
  g.globalCompositeOperation = 'color';
  g.fillStyle = 'rgba(122,80,40,0.85)';
  g.fillRect(ix, iy, iw, ih);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#efdcc0';
  g.fillRect(ix, iy, iw, ih);
  g.restore();
  title(g, w.title, 44, 620, W - 88, 62, 40, '#2a1e2e', 'left');
  caps(g, w.subtitle, 44, 690, 22, '#4a3438', 4, 'left');
};

/** 접어 둔 무도회: 포도주빛 바탕, 반쯤 펼친 쥘부채 안에 무대 사진, 부챗살 사이로 접힌 면의 그늘 */
const fan: Layout = (g, img, w) => {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2a0e16');
  bg.addColorStop(1, '#4e1a26');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  caps(g, 'Piano Recital', W / 2, 54, 22, '#d8b070', 6);
  const cx = W / 2,
    cy = 470,
    r = 232,
    hub = 34,
    from = Math.PI + 0.3,
    to = 2 * Math.PI - 0.3,
    ribs = 12;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, from, to);
  g.arc(cx, cy, hub, to, from, true);
  g.closePath();
  g.clip();
  photo(g, img, cx - r, cy - r, 2 * r, r, 0.5, 0.42, 1.08);
  // 접힌 면: 한 칸 건너 하나씩 그늘을 얹는다
  for (let i = 0; i < ribs; i++) {
    const a = from + ((to - from) * i) / ribs,
      b = from + ((to - from) * (i + 1)) / ribs;
    g.fillStyle = i % 2 ? 'rgba(42,10,20,0.28)' : 'rgba(255,220,170,0.06)';
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, r, a, b);
    g.closePath();
    g.fill();
  }
  g.restore();
  // 부챗살과 테두리, 사북
  g.strokeStyle = '#d8b070';
  g.lineCap = 'round';
  for (let i = 0; i <= ribs; i++) {
    const a = from + ((to - from) * i) / ribs;
    g.lineWidth = i === 0 || i === ribs ? 7 : 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * hub * 0.4, cy + Math.sin(a) * hub * 0.4);
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.stroke();
  }
  g.lineWidth = 5;
  g.beginPath();
  g.arc(cx, cy, r, from, to);
  g.stroke();
  g.fillStyle = '#d8b070';
  g.beginPath();
  g.arc(cx, cy, 9, 0, Math.PI * 2);
  g.fill();
  title(g, w.title, W / 2, 582, W - 80, 60, 38, '#f2d8a4');
  caps(g, w.subtitle, W / 2, 662, 24, '#c8966a', 5);
  caps(g, '3/4', W / 2, 716, 22, 'rgba(216,176,112,0.7)', 6);
};

/** 세 사람의 크리스마스: 전나무 빛 바탕에 매단 세 장식 중 가장 큰 금빛 구 안에 무대를 담는다. */
const christmas: Layout = (g, img, w) => {
  const gold = '#ebc07b', cx = W / 2, cy = 300, r = 194;
  const bg = g.createRadialGradient(cx, cy, r, cx, cy, H - cy);
  bg.addColorStop(0, '#185148');
  bg.addColorStop(1, w.ink);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (const side of [-1, 0, 1]) {
    const x = cx + side * 163, y = side ? 98 - 22 * side : cy, radius = side ? 32 : r;
    g.fillStyle = gold;
    g.fillRect(x - 1.5, 0, 3, y - radius);
    g.fillRect(x - 15, y - radius - 16, 30, 18);
    g.beginPath();
    g.arc(x, y, radius, 0, 2 * Math.PI);
    if (side) {
      g.fillStyle = '#a82e3a';
      g.fill();
      g.fillStyle = w.paper;
      g.fillRect(x - 2, y - 18, 4, 36);
      g.fillRect(x - 12, y - 2, 24, 4);
    } else {
      g.save();
      g.clip();
      photo(g, img, x - r, y - r, 2 * r, 2 * r, .5, .42);
      g.restore();
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
    }
    g.strokeStyle = gold;
    g.lineWidth = side ? 3 : 7;
    g.stroke();
  }
  caps(g, 'Jazz Piano Solo', cx, 544, 22, gold, 6);
  title(g, w.title, cx, 615, W - 52, 54, 38, w.paper);
  caps(g, w.subtitle, cx, 688, 23, gold, 4);
};

/** 따로 정하지 않은 곡: 작품의 글자색·종이색으로 위아래 띠 */
const band: Layout = (g, img, w) => {
  g.fillStyle = w.paper || '#f2e6cc';
  g.fillRect(0, 0, W, H);
  g.fillStyle = w.ink || '#1c1c2c';
  g.fillRect(0, 0, W, 120);
  caps(g, w.subtitle, W / 2, 60, 28, w.paper || '#f2e6cc', 5);
  photo(g, img, 36, 150, W - 72, 430);
  title(g, w.title, W / 2, 660, W - 72, 60, 38, w.ink || '#1c1c2c');
};

/** 곡마다의 포스터 짜임(slug). 없는 곡은 band */
const LAYOUTS: Record<string, Layout> = {
  'window-light': windowLight,
  'sunlight-in-the-fold': letter,
  'la-lampe': lamp,
  'evening-chorale': vertical,
  'slow-afternoon-waltz': triptych,
  'la-rue-des-souvenirs': print,
  'valse-en-re-mineur': fan,
  'christmas-for-three': christmas,
};

/** 밝은 쪽(90번째 백분위) 선형 휘도. 고를 때 포스터를 밝히는 배율이 블룸 문턱을 넘지 않게 쓴다 */
function peak(c: HTMLCanvasElement | OffscreenCanvas) {
  const s = canvas(32, 48);
  const g = s.getContext('2d')!;
  g.drawImage(c, 0, 0, 32, 48);
  const d = g.getImageData(0, 0, 32, 48).data;
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const ls: number[] = [];
  for (let i = 0; i < d.length; i += 4) ls.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
  ls.sort((a, b) => a - b);
  return ls[Math.floor(ls.length * 0.9)];
}
/** 블룸 문턱(0.86) 조금 아래 */
const GLOW_CEIL = 0.8;

/** 피아노홀 벽 포스터 한 장(표지가 아직 없으면 사진 자리를 어둡게 두고 그린다).
 *  userData.glow: 고르거나 포인터를 올리면 밝히는 배율(밝은 바탕일수록 작게. 기본 포스터는 0.4) */
export function hallPoster(img: Img, w: Work) {
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  (LAYOUTS[w.slug] ?? band)(g, img, w);
  const t = new THREE.CanvasTexture(c);
  t.userData.glow = Math.min(0.4, Math.max(0.06, GLOW_CEIL / peak(c) - 1));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
