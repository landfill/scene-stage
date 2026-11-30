// Dying Young · 오늘의 무대 — 소개 모션
// 원본: Claude Artifact QRGxJgzwZGjiUTJtToZzPm (version 1793368952-084f) index.html의 <script>.
// 그리는 코드는 한 줄도 바꾸지 않고 함수 하나로 감쌌다. 바꾼 곳은 세 군데뿐이다.
// · 캔버스를 문서에서 찾지 않고 인자로 받는다
// · 기기 배율 대신 화면 영역 크기에 맞춘 배율을 index.ts가 setScale로 정한다
// · 재생(requestAnimationFrame)·다시 보기·글꼴 대기·window.motion 블록은 index.ts의 재생기로 옮겼다
export function createMotion(canvas) {
const W = 1920, H = 1080, DUR = 20;
// (원본: const canvas = document.getElementById('c'); — 캔버스는 인자로 받는다)
const ctx = canvas.getContext('2d');
let S = 1;
function setScale(s){ S = s; canvas.width = Math.round(W*s); canvas.height = Math.round(H*s); }
// (원본: 기기 배율로 setScale — 아카이브는 화면 영역 크기에 맞춰 index.ts가 정한다)

// ---------- palette & type ----------
const IVORY = '#F3EBDD', GOLD = '#D8B672', GOLD_D = '#9C7A3C';
const rgbaGold = a => `rgba(216,182,114,${a})`;
const rgbaIvory = a => `rgba(243,235,221,${a})`;
const F_EN = '"Cormorant Garamond", "Noto Serif KR", "Noto Serif CJK KR", serif';
const F_SERIF = '"Noto Serif KR", "Noto Serif CJK KR", serif';
const F_SANS = '"Noto Sans KR", "Noto Sans CJK KR", sans-serif';

// ---------- math ----------
const clamp = (x, a=0, b=1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const E = {
  outExpo: x => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x),
  inOutSine: x => -(Math.cos(Math.PI * x) - 1) / 2,
  outSine: x => Math.sin(x * Math.PI / 2),
  outCubic: x => 1 - Math.pow(1 - x, 3),
  inOutCubic: x => x < .5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2,
  inOutExpo: x => x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? Math.pow(2, 20*x - 10) / 2 : (2 - Math.pow(2, -20*x + 10)) / 2,
  inSine: x => 1 - Math.cos(x * Math.PI / 2),
};
const P = (t, a, b, e = E.inOutSine) => e(clamp((t - a) / (b - a)));
const hash = (x, y=0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------- beam sprite ----------
const beam = document.createElement('canvas'); beam.width = 128; beam.height = 512;
(() => {
  const b = beam.getContext('2d'), img = b.createImageData(128, 512), d = img.data;
  for (let y = 0; y < 512; y++) {
    const vy = y / 511, v = Math.pow(1 - vy, 1.6) * 0.92 + 0.08 * (1 - vy);
    for (let x = 0; x < 128; x++) {
      const dx = (x - 63.5) / 64;
      const widen = 0.35 + 0.65 * vy;               // beam spreads as it falls
      const h = Math.exp(-Math.pow(dx / (0.42 * widen + 0.08), 2));
      const a = clamp(h * v);
      const i = (y * 128 + x) * 4;
      d[i] = 236; d[i+1] = 196; d[i+2] = 120; d[i+3] = Math.round(a * 255);
    }
  }
  b.putImageData(img, 0, 0);
})();

// ---------- pixel stage (288 x 162 buffer) ----------
const PW = 288, PH = 162;
const pix = document.createElement('canvas'); pix.width = PW; pix.height = PH;
const p = pix.getContext('2d');
const R = (x, y, w, h, c) => { p.fillStyle = c; p.fillRect(Math.round(x), Math.round(y), w, h); };

// static backdrop prerender
const back = document.createElement('canvas'); back.width = PW; back.height = PH;
(() => {
  const b = back.getContext('2d');
  const r = (x,y,w,h,c)=>{ b.fillStyle=c; b.fillRect(x,y,w,h); };
  r(0,0,PW,PH,'#060508');
  // dithered gold light columns
  [[46,14],[104,10],[184,10],[242,14]].forEach(([cx, w], k) => {
    for (let y = 0; y < 118; y++) {
      const dens = Math.pow(1 - y / 118, 1.6) * 0.34;
      for (let x = -w; x <= w; x++) {
        const fall = Math.exp(-Math.pow(x / (w * 0.6), 2));
        if (hash(cx + x, y + k * 50) < dens * fall) r(cx + x, y, 1, 1, hash(x, y) < .25 ? '#3a2c14' : '#21190e');
      }
    }
  });
  // round stage ornament (behind band)
  const ring = (cx, cy, rad, col, step) => {
    const n = Math.round(rad * 7);
    for (let i = 0; i < n; i++) { if (step && i % step) continue;
      const a = i / n * Math.PI * 2; r(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 1, 1, col); }
  };
  ring(144, 70, 50, '#6e5528', 0);
  ring(144, 70, 44, '#4a3a1c', 2);
  ring(144, 70, 56, '#33281a', 3);
  // platform (thickness then top)
  const ell = (cx, cy, rx, ry, col) => { for (let y = -ry; y <= ry; y++) { const h = Math.round(rx * Math.sqrt(1 - (y*y)/(ry*ry))); r(cx - h, cy + y, h*2, 1, col); } };
  ell(144, 128, 120, 20, '#0b0908');
  ell(144, 124, 120, 20, '#17120e');
  ell(144, 124, 100, 15, '#1d1711');
  for (let i = 0; i < 900; i++) { const a = i / 900 * Math.PI * 2;
    r(Math.round(144 + Math.cos(a) * 120), Math.round(124 + Math.sin(a) * 20), 1, 1, Math.sin(a) > 0 ? '#9c7a3c' : '#5c4724'); }
  for (let i = 0; i < 600; i += 2) { const a = i / 600 * Math.PI * 2;
    r(Math.round(144 + Math.cos(a) * 100), Math.round(124 + Math.sin(a) * 15), 1, 1, '#3d3020'); }
})();

const SKIN = '#c58b66', HAIR = '#1d1511', SUIT = '#24202e', SUIT_L = '#352f43', PANTS = '#15131a', SHIRT = '#e8e0cf';
const BRASS = '#e2bd62', BRASS_D = '#9c7632', BRASS_L = '#fbe3a0';

function drawPixelStage(at) {
  p.drawImage(back, 0, 0);
  const beat = Math.floor(at * 2.15);          // ~2 steps per second
  const f = beat % 2, f4 = beat % 4;

  // ---- drums (back) ----
  { const x = 172, y = 104;
    R(x-4, y-31 + (f4===1?1:0), 6, 5, SKIN); R(x-4, y-32 + (f4===1?1:0), 6, 2, HAIR);
    R(x-6, y-26, 10, 8, SUIT);
    // sticks
    const s = f ? -2 : 0;
    R(x-9, y-24 + s, 4, 1, '#d8c9a6'); R(x+3, y-24 - s, 4, 1, '#d8c9a6');
    // hi-hat & crash
    R(x-20, y-22, 1, 22, '#4b4650'); R(x-24, y-23 + (f?1:0), 9, 1, BRASS); R(x-23, y-21, 7, 1, BRASS_D);
    R(x+20, y-28, 1, 28, '#4b4650'); R(x+15, y-30 + (f?0:1), 11, 1, BRASS); R(x+16, y-29 + (f?0:1), 9, 1, BRASS_D);
    // toms
    R(x-12, y-19, 8, 4, '#7d2626'); R(x-12, y-19, 8, 1, '#e3d9c4');
    R(x+4, y-19, 8, 4, '#7d2626'); R(x+4, y-19, 8, 1, '#e3d9c4');
    // bass drum
    for (let yy = -8; yy <= 8; yy++) { const h = Math.round(Math.sqrt(64 - yy*yy)); R(x - h, y - 9 + yy, h*2, 1, Math.abs(yy) > 6 || h < 3 ? '#7d2626' : '#ddd3bf'); }
    R(x-1, y-10, 2, 2, BRASS);
  }

  // ---- piano (left) ----
  { const x = 30, y = 112;
    // pianist
    const hb = f ? 1 : 0;
    R(x-11, y-27 + hb, 6, 6, SKIN); R(x-11, y-28 + hb, 6, 2, HAIR); R(x-12, y-26 + hb, 1, 3, HAIR);
    R(x-13, y-21, 9, 10, SUIT); R(x-8, y-21, 2, 4, SHIRT);
    R(x-6, y-17 + (f?0:1), 8, 2, SUIT_L); R(x+2, y-16 + (f?0:1), 2, 2, SKIN);
    R(x-15, y-11, 12, 2, '#2a2124'); R(x-14, y-9, 1, 9, '#2a2124'); R(x-5, y-9, 1, 9, '#2a2124');
    // lid (propped)
    for (let i = 0; i < 46; i++) { const top = Math.round(lerp(y-14, y-34, Math.min(1, i / 40))); const h = (y - 14) - top;
      if (h > 0) R(x + 6 + i, top, 1, h, '#121017'); R(x + 6 + i, top, 1, 1, '#4a4152'); }
    // body
    R(x, y-14, 62, 9, '#0d0b10'); R(x, y-14, 62, 1, '#3d3545'); R(x, y-6, 62, 1, GOLD_D);
    R(x+60, y-13, 3, 7, '#0d0b10');
    // keys
    for (let k = 0; k < 6; k++) R(x + 1 + k, y-15, 1, 1, k % 2 ? '#141216' : '#eae4d6');
    R(x, y-16, 7, 1, '#eae4d6');
    // legs
    R(x+4, y-5, 2, 11, '#0d0b10'); R(x+54, y-5, 2, 11, '#0d0b10');
  }

  // ---- bass (right) ----
  { const x = 238, y = 124;
    const sw = f ? 1 : 0;
    // player
    R(x-3 + sw, y-35, 6, 6, SKIN); R(x-3 + sw, y-36, 6, 2, HAIR); R(x+2 + sw, y-35, 1, 3, HAIR);
    R(x-5, y-29, 10, 13, SUIT); R(x-1, y-29, 2, 5, SHIRT);
    R(x-4, y-16, 3, 15, PANTS); R(x+1, y-16, 3, 15, PANTS); R(x-5, y-1, 4, 1, '#000'); R(x+1, y-1, 4, 1, '#000');
    // instrument
    const bx = x - 12;
    R(bx, y-50, 2, 26, '#1b130d'); R(bx-1, y-52, 3, 3, '#3b2716');
    for (let yy = -11; yy <= 11; yy++) { const waist = Math.abs(yy + 2) < 2 ? 1 : 0; const h = Math.round(6.5 * Math.sqrt(1 - (yy*yy)/144)) - waist;
      R(bx + 1 - h, y - 14 + yy, h*2, 1, yy < -4 ? '#8a4c26' : '#74401f'); }
    R(bx - 3, y-17, 1, 4, '#2b170b'); R(bx + 4, y-17, 1, 4, '#2b170b');
    R(bx, y-3, 1, 3, '#555');
    // arms
    R(bx + 1, y-37, 1, 1, SKIN);
    R(x-7, y-27, 2, 6, SUIT_L); R(bx + 2, y-21 + (f?1:0), 3, 2, SKIN);
    R(bx + 1, y-40, 3, 2, SKIN);
  }

  // ---- sax (centre, front) ----
  { const x = 144, y = 124;
    const up = f ? 1 : 0, lean = f4 === 2 ? 1 : 0;
    R(x-4, y-12, 3, 12, PANTS); R(x+1, y-12, 3, 12, PANTS); R(x-5, y-1, 4, 1, '#000'); R(x+1, y-1, 4, 1, '#000');
    const u = y - up;
    R(x-6, u-26, 12, 15, SUIT); R(x-6, u-26, 1, 15, SUIT_L); R(x-1, u-26, 2, 7, SHIRT);
    R(x-3 + lean, u-34, 7, 7, SKIN); R(x-3 + lean, u-35, 7, 2, HAIR); R(x-4 + lean, u-34, 1, 4, HAIR);
    // arms
    R(x-8, u-25, 2, 9, SUIT_L); R(x+6, u-25, 2, 9, SUIT_L);
    R(x-6, u-17, 3, 2, SUIT_L); R(x-3, u-17, 2, 2, SKIN);
    // saxophone
    R(x+2 + lean, u-29, 2, 1, '#222');               // mouthpiece
    R(x+3, u-28, 2, 2, BRASS); R(x+4, u-26, 2, 2, BRASS);
    R(x+4, u-24, 3, 12, BRASS); R(x+4, u-24, 1, 12, BRASS_L);
    R(x+5, u-12, 4, 2, BRASS); R(x+7, u-14, 3, 3, BRASS);
    R(x+8, u-20, 4, 7, BRASS); R(x+8, u-21, 6, 2, BRASS_L); R(x+11, u-19, 1, 6, BRASS_D);
    R(x+5, u-21, 1, 1, BRASS_D); R(x+5, u-18, 1, 1, BRASS_D); R(x+5, u-15, 1, 1, BRASS_D);
    R(x+6, u-16, 2, 2, SKIN); R(x+6, u-21, 2, 2, SKIN);
  }

  // ---- notes rising from the bell ----
  for (let i = 0; i < 5; i++) {
    const life = 3.4, ph = ((at / life) + i / 5) % 1;
    const nx = 155 + ph * 26 + Math.sin(ph * 6 + i) * 4, ny = 100 - ph * 44;
    if (ph < 0.08 || ph > 0.86) continue;
    const c = ph > 0.66 ? '#6e5528' : BRASS;
    const X = Math.round(nx), Y = Math.round(ny);
    R(X+2, Y, 1, 5, c); R(X, Y+4, 3, 2, c); if (i % 2) { R(X+3, Y, 2, 1, c); R(X+4, Y+1, 1, 1, c); }
  }

  // ---- audience ----
  const head = (x, y, bob, rim) => {
    R(x-6, y+6, 13, 8, '#09080b');
    R(x-3, y + bob, 7, 7, '#0b0a0d'); R(x-2, y - 1 + bob, 5, 1, '#0b0a0d');
    R(x-2, y - 1 + bob, 5, 1, rim); R(x-3, y + bob, 1, 1, rim); R(x+3, y + bob, 1, 1, rim);
  };
  for (let i = 0; i < 20; i++) { const x = 4 + i * 15 + Math.round(hash(i, 3) * 4);
    const bob = Math.sin(at * 1.6 + i * 1.7) > 0.75 ? 1 : 0; head(x, 141 + Math.round(hash(i, 9) * 2), bob, '#3a2e1d'); }
  for (let i = 0; i < 20; i++) { const x = 11 + i * 15 + Math.round(hash(i, 5) * 4);
    const bob = Math.sin(at * 1.3 + i * 2.3) > 0.8 ? 1 : 0; head(x, 151 + Math.round(hash(i, 7) * 2), bob, '#2a2116'); }
}

// ---------- drawing helpers ----------
function text(str, x, y, { font, color = IVORY, alpha = 1, align = 'left', spacing = 0, base = 'alphabetic' } = {}) {
  if (alpha <= 0.001) return 0;
  ctx.save();
  ctx.globalAlpha *= alpha; ctx.font = font; ctx.fillStyle = color;
  ctx.textAlign = align; ctx.textBaseline = base;
  ctx.letterSpacing = spacing + 'px';
  ctx.fillText(str, x, y);
  ctx.restore();
  return 0;
}
function measure(str, font, spacing = 0) {
  ctx.save(); ctx.font = font; ctx.letterSpacing = spacing + 'px';
  const w = ctx.measureText(str).width; ctx.restore(); return w;
}
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawBeam(cx, top, w, h, a) {
  if (a <= 0.002) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a;
  ctx.drawImage(beam, cx - w / 2, top, w, h); ctx.restore();
}

function drawCursor(x, y, scale = 1, alpha = 1) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, 27); ctx.lineTo(6.5, 21); ctx.lineTo(11, 31.5); ctx.lineTo(15.5, 29.5);
  ctx.lineTo(11, 19.5); ctx.lineTo(19.5, 19.5); ctx.closePath();
  ctx.fillStyle = '#F7F2E8'; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.lineWidth = 1.4; ctx.strokeStyle = '#141216'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}

function drawRing(cx, cy, r, prog, rot, alpha) {
  if (alpha <= 0.002) return;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.globalAlpha = alpha;
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog); ctx.stroke();
  ctx.globalAlpha = alpha * 0.55;
  ctx.beginPath(); ctx.arc(0, 0, r + 18, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * prog); ctx.stroke();
  ctx.restore();
}
function drawTicks(cx, cy, r, rot, alpha) {
  if (alpha <= 0.002) return;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.strokeStyle = GOLD; ctx.lineWidth = 1;
  for (let i = 0; i < 96; i++) {
    const a = i / 96 * Math.PI * 2, long = i % 8 === 0;
    ctx.globalAlpha = alpha * (long ? 0.9 : 0.4);
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * (r + (long ? 12 : 5)), Math.sin(a) * (r + (long ? 12 : 5))); ctx.stroke();
  }
  ctx.restore();
}

function dust(t, alpha, clip) {
  if (alpha <= 0.01) return;
  ctx.save();
  if (clip) { rr(clip.x, clip.y, clip.w, clip.h, clip.r || 0); ctx.clip(); }
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const sx = hash(i, 1) * W, sy = hash(i, 2) * H, sp = 8 + hash(i, 4) * 14;
    const x = (sx + Math.sin(t * 0.3 + i) * 18 + t * 3) % W;
    const y = ((sy - t * sp) % H + H) % H;
    const tw = 0.4 + 0.6 * Math.pow(Math.sin(t * (0.6 + hash(i, 6)) + i * 2.1) * 0.5 + 0.5, 2);
    const r = 0.8 + hash(i, 8) * 1.6;
    ctx.globalAlpha = alpha * tw * 0.45;
    ctx.fillStyle = '#f2d593';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- timeline state ----------
const T_PAUSE = 10.5, T_RESUME = 14.2, T_SONG0 = 6.6, SONG = 264;
function bandTime(t) { if (t < T_PAUSE) return t; if (t < T_RESUME) return T_PAUSE; return T_PAUSE + (t - T_RESUME); }
const SEEK_A = 12.8, SEEK_B = 13.55, SEEK_TO = 168;
function songPos(t) {
  const atPause = T_PAUSE - T_SONG0;
  if (t < T_PAUSE) return Math.max(0, t - T_SONG0);
  if (t < SEEK_A) return atPause;
  if (t < SEEK_B) return lerp(atPause, SEEK_TO, E.inOutCubic((t - SEEK_A) / (SEEK_B - SEEK_A)));
  if (t < T_RESUME) return SEEK_TO;
  return SEEK_TO + (t - T_RESUME);
}
const fmt = s => { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// content rect of the browser / stage over time
function stageRect(t) {
  const A = { x: 384, y: 168, w: 1152, h: 648 };
  const B = { x: 240, y: 72, w: 1440, h: 810 };
  const C = { x: 0, y: 0, w: 1920, h: 1080 };
  const e1 = P(t, 8.8, 9.85, E.inOutCubic);
  const e2 = P(t, 15.0, 16.3, E.inOutCubic);
  let r = { x: lerp(A.x, B.x, e1), y: lerp(A.y, B.y, e1), w: lerp(A.w, B.w, e1), h: lerp(A.h, B.h, e1) };
  r = { x: lerp(r.x, C.x, e2), y: lerp(r.y, C.y, e2), w: lerp(r.w, C.w, e2), h: lerp(r.h, C.h, e2) };
  // entrance
  const ein = P(t, 3.85, 5.0, E.outExpo);
  const sc = 0.965 + 0.035 * ein;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2 + (1 - ein) * 56;
  // final slow push-in
  const push = 1 + 0.035 * P(t, 15.0, 20, E.outSine);
  const k = sc * push;
  r = { x: cx - r.w * k / 2, y: cy - r.h * k / 2, w: r.w * k, h: r.h * k };
  r.alpha = ein; r.chrome = 1 - e1; r.radius = lerp(lerp(14, 10, e1), 0, e2); r.full = e2;
  return r;
}

function drawStage(r, at, t, brightness) {
  drawPixelStage(at);
  ctx.save();
  rr(r.x, r.y, r.w, r.h, r.radius); ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pix, r.x, r.y, r.w, r.h);
  ctx.imageSmoothingEnabled = true;
  const k = r.w / PW;
  // light: beams + spot + floor pool
  ctx.globalCompositeOperation = 'lighter';
  const breathe = 0.85 + 0.15 * Math.sin(t * 0.9);
  [[46, 30, .20], [104, 22, .14], [184, 22, .14], [242, 30, .20]].forEach(([bx, bw, a]) =>
    drawBeam(r.x + bx * k, r.y - 4 * k, bw * k * 2.4, 140 * k, a * breathe * brightness));
  let g = ctx.createRadialGradient(r.x + 146 * k, r.y + 98 * k, 0, r.x + 146 * k, r.y + 98 * k, 46 * k);
  g.addColorStop(0, `rgba(255,214,140,${0.20 * brightness})`); g.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.save(); ctx.translate(r.x + 144 * k, r.y + 124 * k); ctx.scale(1, 0.2);
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, 36 * k);
  g.addColorStop(0, `rgba(255,220,150,${0.30 * brightness})`); g.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = g; ctx.fillRect(-40 * k, -40 * k, 80 * k, 80 * k); ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

function drawControls(r, t, alpha) {
  if (alpha <= 0.01) return null;
  const u = r.w / 1440;
  const barH = 92 * u, by = r.y + r.h - barH;
  ctx.save(); ctx.globalAlpha = alpha;
  rr(r.x, r.y, r.w, r.h, r.radius); ctx.clip();
  const g = ctx.createLinearGradient(0, by - 50 * u, 0, r.y + r.h);
  g.addColorStop(0, 'rgba(5,4,7,0)'); g.addColorStop(1, 'rgba(5,4,7,.88)');
  ctx.fillStyle = g; ctx.fillRect(r.x, by - 50 * u, r.w, barH + 50 * u);

  const cy = by + barH / 2 + 4 * u;
  const pbx = r.x + 62 * u, pr = 23 * u;
  // play / pause button
  const hlPlay = (P(t, 9.95, 10.35) - P(t, 11.7, 12.1)) + (P(t, 13.95, 14.15) - P(t, 14.55, 14.9));
  if (hlPlay > 0.01) {
    ctx.save(); ctx.globalAlpha = alpha * hlPlay;
    const gg = ctx.createRadialGradient(pbx, cy, pr * 0.8, pbx, cy, pr * 2.4);
    gg.addColorStop(0, rgbaGold(0.28)); gg.addColorStop(1, rgbaGold(0));
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(pbx, cy, pr * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgbaGold(0.75); ctx.lineWidth = 1.2 * u;
    ctx.beginPath(); ctx.arc(pbx, cy, pr + 7 * u, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  const press = Math.max(P(t, 10.42, 10.5) - P(t, 10.5, 10.7), P(t, 14.12, 14.2) - P(t, 14.2, 14.4));
  const bs = 1 - 0.06 * press;
  ctx.save(); ctx.translate(pbx, cy); ctx.scale(bs, bs);
  ctx.strokeStyle = rgbaGold(0.9); ctx.lineWidth = 1.5 * u;
  ctx.fillStyle = 'rgba(216,182,114,.10)';
  ctx.beginPath(); ctx.arc(0, 0, pr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // icon morph: playing => pause bars, paused => play triangle
  const toPlay = P(t, T_PAUSE, T_PAUSE + 0.22, E.outCubic) - P(t, T_RESUME, T_RESUME + 0.22, E.outCubic);
  ctx.fillStyle = IVORY;
  if (toPlay < 0.999) { ctx.save(); ctx.globalAlpha *= 1 - toPlay; ctx.scale(1 - toPlay * 0.3, 1 - toPlay * 0.3);
    ctx.fillRect(-6.5 * u, -8 * u, 4.2 * u, 16 * u); ctx.fillRect(2.3 * u, -8 * u, 4.2 * u, 16 * u); ctx.restore(); }
  if (toPlay > 0.001) { ctx.save(); ctx.globalAlpha *= toPlay; const s = 0.7 + 0.3 * toPlay; ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(-5 * u, -9 * u); ctx.lineTo(9 * u, 0); ctx.lineTo(-5 * u, 9 * u); ctx.closePath(); ctx.fill(); ctx.restore(); }
  ctx.restore();

  // slider
  const sx0 = r.x + 112 * u, sx1 = r.x + r.w - 190 * u;
  const pos = songPos(t), fr = clamp(pos / SONG);
  const kx = lerp(sx0, sx1, fr);
  const hlSl = P(t, 12.2, 12.6) - P(t, 13.75, 14.15);
  if (hlSl > 0.01) {
    ctx.save(); ctx.globalAlpha = alpha * hlSl;
    ctx.shadowColor = rgbaGold(0.8); ctx.shadowBlur = 16 * u;
    ctx.strokeStyle = rgbaGold(0.55); ctx.lineWidth = 1 * u;
    rr(sx0 - 14 * u, cy - 16 * u, sx1 - sx0 + 28 * u, 32 * u, 16 * u); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = rgbaIvory(0.22); rr(sx0, cy - 1.5 * u, sx1 - sx0, 3 * u, 1.5 * u); ctx.fill();
  ctx.fillStyle = GOLD; rr(sx0, cy - 1.5 * u, Math.max(0.01, kx - sx0), 3 * u, 1.5 * u); ctx.fill();
  const drag = P(t, SEEK_A - 0.08, SEEK_A + 0.05) - P(t, SEEK_B + 0.02, SEEK_B + 0.2);
  const kr = (7 + 3 * drag + 2 * hlSl) * u;
  ctx.save(); ctx.shadowColor = rgbaGold(0.7); ctx.shadowBlur = (6 + 10 * drag) * u;
  ctx.fillStyle = '#F6E7C4'; ctx.beginPath(); ctx.arc(kx, cy, kr, 0, Math.PI * 2); ctx.fill(); ctx.restore();

  // time
  ctx.save(); ctx.font = `400 ${18 * u}px ${F_SANS}`; ctx.fontVariantNumeric = 'tabular-nums';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillStyle = IVORY; ctx.letterSpacing = (0.5 * u) + 'px';
  const tot = ' / 4:24'; const tw = ctx.measureText(tot).width;
  ctx.fillText(fmt(pos), r.x + r.w - 52 * u - tw, cy + 1 * u);
  ctx.fillStyle = rgbaIvory(0.5); ctx.fillText(tot, r.x + r.w - 52 * u, cy + 1 * u);
  ctx.restore();
  ctx.restore();
  return { play: { x: pbx, y: cy }, knob: { x: kx, y: cy }, u };
}

// start screen (inside browser content)
function drawStartScreen(r, t, alpha) {
  if (alpha <= 0.01) return null;
  const u = r.w / 1152, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.save(); rr(r.x, r.y, r.w, r.h, r.radius); ctx.clip();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#060508'; ctx.fillRect(r.x, r.y, r.w, r.h);
  [[0.22, 170, .32], [0.4, 120, .2], [0.6, 120, .2], [0.78, 170, .32]].forEach(([fx, bw, a]) =>
    drawBeam(r.x + r.w * fx, r.y - 10 * u, bw * u, r.h * 0.95, a * alpha));
  ctx.globalAlpha = alpha;
  drawRing(cx, cy - 6 * u, 236 * u, 1, t * 0.02, 0.22);
  const st = (a) => P(t, a, a + 0.75, E.outExpo);
  const e1 = st(4.35), e2 = st(4.5), e3 = st(4.68), e4 = st(4.82);
  text('오늘의 무대', cx, cy - 118 * u + (1 - e1) * 14 * u, { font: `500 ${21 * u}px ${F_SERIF}`, color: GOLD, alpha: e1, align: 'center', spacing: 8 * u });
  text('Dying Young', cx, cy - 28 * u + (1 - e2) * 16 * u, { font: `italic 500 ${92 * u}px ${F_EN}`, color: IVORY, alpha: e2, align: 'center', spacing: 1 * u });
  // headphone icon + label
  { const y = cy + 38 * u + (1 - e3) * 12 * u; const lw = measure('헤드폰 권장', `400 ${17 * u}px ${F_SANS}`, 2 * u);
    const ix = cx - lw / 2 - 16 * u;
    ctx.save(); ctx.globalAlpha = alpha * e3 * 0.65; ctx.strokeStyle = IVORY; ctx.lineWidth = 1.4 * u; ctx.fillStyle = IVORY;
    ctx.beginPath(); ctx.arc(ix, y - 4 * u, 8 * u, Math.PI, 0); ctx.stroke();
    rr(ix - 10 * u, y - 5 * u, 4 * u, 8 * u, 1.5 * u); ctx.fill(); rr(ix + 6 * u, y - 5 * u, 4 * u, 8 * u, 1.5 * u); ctx.fill(); ctx.restore();
    text('헤드폰 권장', cx + 10 * u, y + 2 * u, { font: `400 ${17 * u}px ${F_SANS}`, color: IVORY, alpha: e3 * 0.65, align: 'center', spacing: 2 * u, base: 'middle' }); }
  // button
  const bw = 196 * u, bh = 56 * u, bx = cx - bw / 2, by = cy + 92 * u + (1 - e4) * 12 * u;
  const hover = P(t, 5.7, 5.95);
  const press = P(t, 5.96, 6.02) - P(t, 6.02, 6.3, E.outCubic);
  const s = 1 - 0.035 * press;
  ctx.save(); ctx.globalAlpha = alpha * e4;
  ctx.translate(cx, by + bh / 2); ctx.scale(s, s); ctx.translate(-cx, -(by + bh / 2));
  ctx.fillStyle = rgbaGold(0.06 + 0.12 * hover); rr(bx, by, bw, bh, bh / 2); ctx.fill();
  ctx.strokeStyle = rgbaGold(0.85); ctx.lineWidth = 1.4 * u; ctx.stroke();
  ctx.restore();
  text('공연 입장', cx, by + bh / 2 + 1 * u, { font: `500 ${19 * u}px ${F_SANS}`, color: '#EAD2A0', alpha: alpha * e4, align: 'center', spacing: 3 * u, base: 'middle' });
  ctx.restore();
  return { btn: { x: cx, y: by + bh / 2 }, u };
}

function drawChrome(r, a) {
  if (a <= 0.01) return;
  const ch = 42 * (r.w / 1152);
  ctx.save(); ctx.globalAlpha = a * r.alpha;
  // frame shell
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 20;
  rr(r.x, r.y - ch, r.w, r.h + ch, r.radius); ctx.fillStyle = '#0d0c10'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = rgbaGold(0.22); ctx.lineWidth = 1; ctx.stroke();
  const u = r.w / 1152;
  [0, 1, 2].forEach(i => { ctx.fillStyle = 'rgba(243,235,221,.16)'; ctx.beginPath(); ctx.arc(r.x + 22 * u + i * 18 * u, r.y - ch / 2, 5 * u, 0, Math.PI * 2); ctx.fill(); });
  const pw = 360 * u, px = r.x + r.w / 2 - pw / 2, py = r.y - ch / 2 - 13 * u;
  rr(px, py, pw, 26 * u, 13 * u); ctx.fillStyle = 'rgba(243,235,221,.06)'; ctx.fill();
  // lock
  ctx.strokeStyle = rgbaIvory(0.45); ctx.lineWidth = 1.2 * u; ctx.fillStyle = rgbaIvory(0.45);
  const lx = r.x + r.w / 2 - 82 * u, ly = r.y - ch / 2;
  ctx.beginPath(); ctx.arc(lx, ly - 2 * u, 3 * u, Math.PI, 0); ctx.stroke(); ctx.fillRect(lx - 4 * u, ly - 2 * u, 8 * u, 6 * u);
  ctx.restore();
  text('kenny-g.vercel.app', r.x + r.w / 2 + 8 * u, r.y - ch / 2 + 1, { font: `400 ${14 * u}px ${F_SANS}`, color: IVORY, alpha: a * r.alpha * 0.62, align: 'center', spacing: 0.5 * u, base: 'middle' });
}

// ---------- vignette ----------
let vig;
function vignette(a) {
  if (!vig) { vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 1.02);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.72)'); }
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H); ctx.restore();
}

let ctaRect = null;
let hoverCTA = false;

// ---------- main render ----------
function render(t) {
  t = clamp(t, 0, DUR);
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = '#050407'; ctx.fillRect(0, 0, W, H);

  // hall beams (whole film)
  const hallLvl = lerp(1, 0.42, P(t, 3.7, 4.8)) * lerp(1, 0.4, P(t, 8.8, 9.85));
  const breathe = t => 0.9 + 0.1 * Math.sin(t * 0.7);
  [[540, 300, 0.10], [820, 220, 0.30], [1100, 220, 0.50], [1380, 300, 0.20]].forEach(([x, w, d], i) => {
    const on = P(t, d, d + 1.7, E.inOutSine);
    // gentle bloom-in flicker-free: slight overshoot-free rise in width
    drawBeam(x, -40, w * (0.85 + 0.15 * on), H + 60, 0.42 * on * hallLvl * breathe(t + i));
  });

  // ---- Scene 1 ----
  if (t < 4.6) {
    const out = P(t, 3.5, 4.25, E.inOutSine);
    const ringP = P(t, 0.45, 2.5, E.inOutCubic);
    const rs = 1 + 0.22 * P(t, 3.45, 4.4, E.inOutCubic);
    drawRing(960, 540, 300 * rs, ringP, t * 0.035, 0.38 * (1 - out));
    drawTicks(960, 540, 352 * rs, -t * 0.02, 0.32 * P(t, 1.3, 2.5) * (1 - out));
    const lift = -18 * out;
    const e1 = P(t, 0.8, 1.9, E.outExpo);
    text('브라우저에서 만나는 작은 공연장', 960, 410 + (1 - e1) * 16 + lift, { font: `300 36px ${F_SANS}`, color: IVORY, alpha: e1 * (1 - out) * 0.92, align: 'center', spacing: 4 });
    const e2 = P(t, 1.45, 2.75, E.outExpo);
    ctx.save();
    if (e2 < 1) ctx.filter = `blur(${(1 - e2) * 6}px)`;
    text('Dying Young', 960, 560 + (1 - e2) * 20 + lift, { font: `italic 500 148px ${F_EN}`, color: IVORY, alpha: e2 * (1 - out), align: 'center', spacing: lerp(14, 2, e2) });
    ctx.restore();
    const e3 = P(t, 2.1, 3.0, E.outExpo);
    const lw = 70 * e3;
    ctx.save(); ctx.globalAlpha = e3 * (1 - out) * 0.7; ctx.strokeStyle = GOLD; ctx.lineWidth = 1;
    const tw = measure('오늘의 무대', `500 28px ${F_SERIF}`, 10);
    ctx.beginPath(); ctx.moveTo(960 - tw / 2 - 26, 632 + lift); ctx.lineTo(960 - tw / 2 - 26 - lw, 632 + lift);
    ctx.moveTo(960 + tw / 2 + 22, 632 + lift); ctx.lineTo(960 + tw / 2 + 22 + lw, 632 + lift); ctx.stroke(); ctx.restore();
    text('오늘의 무대', 960 + 5, 642 + (1 - e3) * 10 + lift, { font: `500 28px ${F_SERIF}`, color: GOLD, alpha: e3 * (1 - out), align: 'center', spacing: 10 });
  }

  // ---- Scenes 2–4: browser / stage ----
  if (t >= 3.85) {
    const r = stageRect(t);
    drawChrome(r, r.chrome);
    // content
    const reveal = P(t, 6.42, 7.4, E.inOutCubic);
    let ui = null;
    if (reveal < 1) {
      ctx.save(); ctx.globalAlpha = r.alpha; ui = drawStartScreen(r, t, 1); ctx.restore();
    }
    const btn = ui ? ui.btn : { x: r.x + r.w / 2, y: r.y + r.h / 2 + 120 * (r.w / 1152) };
    if (reveal > 0) {
      const dim = 1 - 0.7 * P(t, 15.0, 16.4, E.inOutSine);
      ctx.save(); ctx.globalAlpha = r.alpha;
      if (reveal < 1) { ctx.beginPath(); ctx.arc(btn.x, btn.y, reveal * 1300 * (r.w / 1152), 0, Math.PI * 2); ctx.clip(); }
      drawStage(r, bandTime(t), t, dim);
      ctx.restore();
      if (reveal < 1) { // fine gold edge on reveal
        ctx.save(); ctx.globalAlpha = 0.35 * (1 - reveal) * Math.min(1, reveal * 6);
        rr(r.x, r.y, r.w, r.h, r.radius); ctx.clip();
        ctx.strokeStyle = GOLD; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(btn.x, btn.y, reveal * 1300 * (r.w / 1152), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    }
    // controls
    const ctrlA = P(t, 7.25, 7.9) * (1 - P(t, 14.75, 15.3));
    const ctl = drawControls(r, t, ctrlA * r.alpha);

    // click ripple (subtle) 6.0 – 7.0
    if (t >= 6.0 && t <= 7.0 && ui) {
      const k = (t - 6.0) / 1.0, e = E.outCubic(k);
      ctx.save(); ctx.globalAlpha = 0.55 * Math.pow(1 - k, 1.6);
      ctx.strokeStyle = '#EBCB88'; ctx.lineWidth = 1.5 * (1 - k * 0.5);
      ctx.beginPath(); ctx.arc(btn.x, btn.y, 8 + e * 64 * ui.u, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }

    // stage dimming for end card
    const endDim = P(t, 15.0, 16.4, E.inOutSine);
    if (endDim > 0) {
      ctx.save(); ctx.globalAlpha = endDim;
      const g = ctx.createRadialGradient(W / 2, H * 0.52, 80, W / 2, H * 0.52, W * 0.62);
      g.addColorStop(0, 'rgba(5,4,7,.68)'); g.addColorStop(1, 'rgba(5,4,7,.88)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    }

    // demo label
    const labA = r.alpha * (1 - P(t, 14.75, 15.2)) * 0.42;
    text('소개용 연출 화면 · 실제 서비스 화면과 다를 수 있어요', r.x + r.w, r.y - (r.chrome > 0.01 ? 42 * (r.w / 1152) * r.chrome : 0) - 16, { font: `400 14px ${F_SANS}`, color: IVORY, alpha: labA, align: 'right', spacing: 0.5 });

    // ---- cursors ----
    // scene 2
    if (ui && t < 7.0) {
      const m = P(t, 4.85, 5.85, E.inOutCubic);
      const sx = r.x + r.w * 0.86, sy = r.y + r.h * 0.94;
      const mx = lerp(lerp(sx, btn.x + 40, m), btn.x + 6, m), my = lerp(lerp(sy, sy - 40, m), btn.y + 4, m);
      const press = P(t, 5.95, 6.02) - P(t, 6.02, 6.25, E.outCubic);
      drawCursor(mx, my, 1 - 0.1 * press, P(t, 4.8, 5.15) * (1 - P(t, 6.45, 6.9)));
    }
    // scene 3
    if (ctl && t > 9.5 && t < 15.0) {
      const u = ctl.u, pl = ctl.play, kn = ctl.knob;
      const start = { x: r.x + r.w * 0.42, y: r.y + r.h * 0.74 };
      let x = start.x, y = start.y;
      const m1 = P(t, 9.7, 10.4, E.inOutCubic);
      x = lerp(start.x, pl.x + 4 * u, m1); y = lerp(start.y, pl.y + 3 * u, m1);
      const m2 = P(t, 11.9, 12.7, E.inOutCubic);
      if (m2 > 0) { const kx0 = lerp(r.x + 112 * u, r.x + r.w - 190 * u, (T_PAUSE - T_SONG0) / SONG);
        x = lerp(x, kx0 + 2 * u, m2); y = lerp(y, kn.y + 3 * u, m2); }
      if (t >= SEEK_A) { x = kn.x + 2 * u; y = kn.y + 3 * u; }
      const m3 = P(t, 13.65, 14.12, E.inOutCubic);
      if (m3 > 0) { x = lerp(x, pl.x + 4 * u, m3); y = lerp(y, pl.y + 3 * u, m3); }
      const press = Math.max(P(t, 10.42, 10.5) - P(t, 10.5, 10.7), P(t, 12.72, 12.8) - P(t, SEEK_B, SEEK_B + 0.15), P(t, 14.12, 14.2) - P(t, 14.2, 14.4));
      drawCursor(x, y, 1 - 0.1 * press, P(t, 9.55, 9.9) * (1 - P(t, 14.45, 14.85)));
    }

    // ---- captions ----
    // scene 2
    if (t > 4.9 && t < 9.4) {
      const f = `400 36px ${F_SANS}`, a = '클릭 한 번으로, ', b = '공연 속으로';
      const wa = measure(a, f, 1), wb = measure(b, f, 1), x0 = 960 - (wa + wb) / 2;
      const yb = r.y + r.h + 92;
      const out = P(t, 8.7, 9.15);
      const e1 = P(t, 5.05, 5.9, E.outExpo), e2 = P(t, 6.85, 7.7, E.outExpo);
      text(a, x0, yb + (1 - e1) * 12 + out * 10, { font: f, color: IVORY, alpha: e1 * (1 - out) * 0.95, spacing: 1 });
      text(b, x0 + wa, yb + (1 - e2) * 12 + out * 10, { font: `500 36px ${F_SANS}`, color: '#EBCB88', alpha: e2 * (1 - out), spacing: 1 });
    }
    // scene 3
    if (t > 9.8 && t < 15.3) {
      const out = P(t, 14.75, 15.2);
      const yb = r.y + r.h + 78;
      const f = `400 34px ${F_SANS}`;
      const e1 = P(t, 10.5, 11.3, E.outExpo), e2 = P(t, 12.85, 13.65, E.outExpo);
      const a = '잠시 멈추고,', wa = measure(a, f, 1);
      text(a, r.x + 4, yb + (1 - e1) * 12, { font: f, color: IVORY, alpha: e1 * (1 - out) * lerp(0.95, 0.5, e2), spacing: 1 });
      text('원하는 순간으로', r.x + 4 + wa + 16, yb + (1 - e2) * 12, { font: `500 34px ${F_SANS}`, color: '#EBCB88', alpha: e2 * (1 - out), spacing: 1 });
      const en = P(t, 9.9, 10.7, E.outExpo);
      const nf = `400 18px ${F_SANS}`;
      const nw = measure('전체 공연 4분 24초', nf, 1.5);
      ctx.save(); ctx.globalAlpha = en * (1 - out) * 0.5; ctx.strokeStyle = GOLD; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(r.x + r.w - nw - 18, yb - 6); ctx.lineTo(r.x + r.w - nw - 18 - 36 * en, yb - 6); ctx.stroke(); ctx.restore();
      text('전체 공연 4분 24초', r.x + r.w, yb, { font: nf, color: IVORY, alpha: en * (1 - out) * 0.6, align: 'right', spacing: 1.5 });
    }
  }

  // ---- Scene 4: end card ----
  ctaRect = null;
  if (t >= 15.3) {
    const s = a => P(t, a, a + 1.0, E.outExpo);
    const e1 = s(15.55), e2 = s(15.8), e3 = s(16.25), e4 = s(16.45), e5 = s(16.65);
    text('오늘의 무대,', 960, 392 + (1 - e1) * 16, { font: `500 50px ${F_SERIF}`, color: GOLD, alpha: e1, align: 'center', spacing: 10 });
    ctx.save(); if (e2 < 1) ctx.filter = `blur(${(1 - e2) * 6}px)`;
    text('Dying Young', 960, 548 + (1 - e2) * 20, { font: `italic 500 168px ${F_EN}`, color: IVORY, alpha: e2, align: 'center', spacing: lerp(14, 2, e2) });
    ctx.restore();
    // hairline
    ctx.save(); ctx.globalAlpha = e3 * 0.6; ctx.strokeStyle = GOLD; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(960 - 90 * e3, 606); ctx.lineTo(960 + 90 * e3, 606); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(960, 606, 2.2 * e3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // "헤드폰을 쓰고," + [공연 입장]
    const lf = `300 32px ${F_SANS}`, lt = '헤드폰을 쓰고,';
    const lw = measure(lt, lf, 2), bw = 214, bh = 64, gap = 26;
    const gx = 960 - (lw + gap + bw) / 2, ly = 708;
    text(lt, gx, ly + (1 - e4) * 12, { font: lf, color: IVORY, alpha: e4 * 0.9, spacing: 2, base: 'middle' });
    const bx = gx + lw + gap, by = ly - bh / 2 + (1 - e5) * 12;
    const glow = 0.5 + 0.5 * Math.sin((t - 17) * 1.6);
    ctx.save(); ctx.globalAlpha = e5;
    ctx.shadowColor = rgbaGold(0.35 + (t > 17 ? 0.15 * glow : 0)); ctx.shadowBlur = 24;
    rr(bx, by, bw, bh, bh / 2); ctx.fillStyle = rgbaGold(hoverCTA ? 0.26 : 0.12); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.strokeStyle = rgbaGold(0.9); ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    text('공연 입장  →', bx + bw / 2, by + bh / 2 + 1, { font: `500 23px ${F_SANS}`, color: '#F0D79F', alpha: e5, align: 'center', spacing: 2.5, base: 'middle' });
    text('kenny-g.vercel.app', 960, 806 + (1 - e5) * 10, { font: `400 22px ${F_SANS}`, color: GOLD, alpha: e5 * 0.85, align: 'center', spacing: 3 });
    if (e5 > 0.6) ctaRect = { x: bx, y: by, w: bw, h: bh };
  }

  // atmosphere
  dust(t, 0.35 + 0.65 * (1 - P(t, 4, 5)) * 0.5 + 0.4 * P(t, 15, 16.5), null);
  vignette(0.9);
  // gentle fade from black at start
  const fin = 1 - P(t, 0, 0.6);
  if (fin > 0) { ctx.fillStyle = `rgba(0,0,0,${fin})`; ctx.fillRect(0, 0, W, H); }
}

  return {
    duration: DUR,
    render,
    setScale,
    /** 엔드 카드의 '공연 입장' 버튼 자리(1920×1080 기준). 아직 나타나지 않았으면 null */
    cta: () => ctaRect,
    setHover(h) {
      hoverCTA = h;
    },
    /** 표지를 만들 때 쓰는 픽셀 무대(288×162) */
    pixelStage(at) {
      drawPixelStage(at);
      return pix;
    },
  };
}
