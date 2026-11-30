import { SCORE } from './score';

// 384x216 저해상도 캔버스에 디더링/팔레트 제한 픽셀아트를 "코드로" 그린다.
export const PW = 384;
export const PH = 216;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x: number, y: number) => (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function rgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  return { c, g };
}
/** 세로 디더 그라데이션 */
function gradient(w: number, h: number, stops: string[]): HTMLCanvasElement {
  const { c, g } = canvas(w, h);
  const img = g.createImageData(w, h);
  const cols = stops.map(rgb);
  const n = cols.length - 1;
  for (let y = 0; y < h; y++) {
    const f = (y / (h - 1)) * n;
    const i = Math.min(n - 1, Math.floor(f));
    const fr = f - i;
    for (let x = 0; x < w; x++) {
      const col = fr > bay(x, y) ? cols[i + 1] : cols[i];
      const o = (y * w + x) * 4;
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
/** 디더링된 방사형 후광 스프라이트 */
function halo(r: number, color: string, strength = 1, power = 2): HTMLCanvasElement {
  const s = r * 2 + 1;
  const { c, g } = canvas(s, s);
  const img = g.createImageData(s, s);
  const [cr, cg, cb] = rgb(color);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const d = Math.hypot(x - r, y - r) / r;
    const a = Math.pow(clamp(1 - d), power) * strength;
    if (a > bay(x, y)) {
      const o = (y * s + x) * 4;
      img.data[o] = cr; img.data[o + 1] = cg; img.data[o + 2] = cb; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
const rect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h);
};
const blit = (g: CanvasRenderingContext2D, img: HTMLCanvasElement, cx: number, cy: number, a = 1) => {
  g.globalAlpha = a; g.drawImage(img, Math.round(cx - img.width / 2), Math.round(cy - img.height / 2)); g.globalAlpha = 1;
};

// ─── 공용: 픽셀 인물 (실루엣/컬러 겸용) ─────────────
interface Fig { dress: string; shade: string; rim: string; skin: string; hair: string; dir: 1 | -1; armUp: number; wind: number }
function figure(g: CanvasRenderingContext2D, x: number, y: number, t: number, f: Fig) {
  const d = f.dir;
  // 드레스
  for (let i = 0; i < 14; i++) {
    const hw = 2 + Math.floor(i * 0.42);
    const sway = Math.round(Math.sin(t * 1.4 + i * 0.28) * i * 0.07 + f.wind * i * 0.05);
    const yy = y - 14 + i;
    rect(g, x - hw + sway, yy, hw * 2 + 1, 1, f.dress);
    rect(g, x - hw + sway, yy, 1, 1, f.shade);
    rect(g, x + hw + sway, yy, 1, 1, d > 0 ? f.rim : f.shade);
    if (d < 0) rect(g, x - hw + sway, yy, 1, 1, f.rim);
  }
  // 상체
  for (let i = 0; i < 8; i++) {
    const w = i < 2 ? 3 : i > 5 ? 3 : 4;
    rect(g, x - 2 + (i > 5 ? 0 : 0), y - 22 + i, w + 1, 1, f.dress);
  }
  rect(g, x + (d > 0 ? 2 : -2), y - 21, 1, 6, f.rim);
  // 목/머리
  rect(g, x - 0, y - 24, 2, 2, f.skin);
  rect(g, x - 2, y - 28, 5, 4, f.skin);
  rect(g, x - 2, y - 29, 5, 2, f.hair);
  rect(g, x - d * 3 + (d > 0 ? 0 : 3), y - 28, 1, 5, f.hair);
  rect(g, x + d * 2, y - 26, 1, 1, f.rim);
  // 바람에 날리는 머리카락
  for (let s = 0; s < 5; s++) {
    const len = 5 + s * 2;
    for (let k = 0; k < len; k++) {
      const px = x - d * (3 + k) + Math.round(f.wind * k * 0.2);
      const py = y - 27 + s + Math.round(Math.sin(t * 3 + k * 0.6 + s) * (1 + k * 0.12));
      rect(g, px, py, 1, 1, k > len - 3 ? f.shade : f.hair);
    }
  }
  // 팔 (하늘을 향해)
  const a = mix(-1.15, 0.85, f.armUp);
  const sx = x + d * 2, sy = y - 20;
  for (let k = 0; k < 8; k++) {
    rect(g, sx + Math.round(Math.cos(a) * k * d), sy - Math.round(Math.sin(a) * k), 2, 2, k > 6 ? f.skin : f.dress);
  }
  // 반대쪽 팔
  rect(g, x - d * 3, y - 19, 1, 6, f.dress);
}

const FIG_SIL: Fig = { dress: '#04050c', shade: '#04050c', rim: '#4a5798', skin: '#0a0b16', hair: '#03040a', dir: 1, armUp: 0.3, wind: -2 };

// ─── 장면 공통 인터페이스 ─────────────────────────────
interface Ctx { g: CanvasRenderingContext2D; t: number; dur: number; gt: number; u: number }
type SceneFn = (c: Ctx) => void;

// ─── 1. 달빛 바다 ──────────────────────────────────
function makeSea(): SceneFn {
  const W2 = PW + 48, HZ = 132;
  const sky = gradient(W2, HZ + 4, ['#050818', '#0a1030', '#111a4a', '#1c2266', '#332a7c', '#5e3a88', '#a45286']);
  const mx = 278, my = 52;
  const sg = sky.getContext('2d')!;
  blit(sg, halo(70, '#8fa0ff', 0.55, 2.2), mx, my);
  blit(sg, halo(40, '#cdd6ff', 0.7, 1.6), mx, my);
  const moon = canvas(48, 48);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    const d = Math.hypot(x - 23.5, y - 23.5);
    if (d < 21) {
      const shade = (x + y * 0.4) / 60;
      rect(moon.g, x, y, 1, 1, shade > 0.72 ? '#c8c8e6' : shade > 0.5 ? '#e2e2f8' : '#f6f4ff');
    }
  }
  for (const [cx, cy, r] of [[16, 16, 4], [30, 26, 5], [22, 34, 3], [33, 12, 2]]) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) rect(moon.g, cx + x, cy + y, 1, 1, '#c3c3e2');
  }
  blit(sg, moon.c, mx, my);
  const sea = gradient(W2, PH - HZ, ['#1b2254', '#121942', '#0b1030', '#070b22', '#040618']);
  const cliff = canvas(150, 90);
  for (let x = 0; x < 150; x++) {
    const h = Math.round(60 * Math.exp(-(((x - 28) / 62) ** 2)) + 6 * Math.sin(x * 0.4) + 22 - x * 0.06);
    rect(cliff.g, x, 90 - Math.max(6, h), 1, Math.max(6, h), '#03040b');
    if (h > 12) rect(cliff.g, x, 90 - h, 1, 1, '#101533');
  }
  const stars = Array.from({ length: 110 }, (_, i) => ({ x: hash(i) * W2, y: hash(i + 500) * 110, p: 1 + hash(i + 900) * 3, b: hash(i + 300) > 0.86 }));
  const shoot = [1.2, 4.6, 8.4];
  return ({ g, t, dur }) => {
    const pan = Math.round((t / dur) * 24);
    g.drawImage(sky, -pan, 0);
    for (const s of stars) {
      if (Math.sin(t * s.p + s.x) > -0.4) {
        const x = Math.round(s.x - pan), y = Math.round(s.y);
        rect(g, x, y, 1, 1, s.b ? '#ffffff' : '#9aa6e0');
        if (s.b) { rect(g, x - 1, y, 1, 1, '#5a66a8'); rect(g, x + 1, y, 1, 1, '#5a66a8'); rect(g, x, y - 1, 1, 1, '#5a66a8'); rect(g, x, y + 1, 1, 1, '#5a66a8'); }
      }
    }
    for (const s0 of shoot) {
      const p = (t - s0) / 0.9;
      if (p > 0 && p < 1) {
        const hx = 60 + s0 * 20 + p * 110, hy = 14 + p * 52;
        for (let k = 0; k < 20; k++) rect(g, hx - k * 1.6, hy - k * 0.8, 1, 1, k < 3 ? '#ffffff' : k < 9 ? '#b8c4ff' : '#5a66a8');
      }
    }
    // 수평선의 옅은 안개
    for (let x = 0; x < PW; x += 1) if (bay(x, 131) < 0.5) rect(g, x, 131, 1, 1, '#b46a9a');
    // 바다
    g.drawImage(sea, -pan, HZ);
    for (let y = HZ + 2; y < PH; y += 2) {
      const k = (y - HZ) / (PH - HZ);
      const n = 6 + Math.floor(k * 22);
      for (let i = 0; i < n; i++) {
        const dir = (y >> 1) & 1 ? 1 : -1;
        const w = 2 + Math.floor(k * 12 * hash(y * 7 + i));
        const x = ((hash(y * 13 + i) * (W2 + 60) + t * (3 + k * 14) * dir) % (W2 + 60) + (W2 + 60)) % (W2 + 60) - 30 - pan;
        rect(g, x, y, w, 1, k > 0.5 ? '#2a3580' : '#232c6c');
      }
    }
    // 달빛 반사
    for (let y = HZ + 1; y < PH; y++) {
      const k = (y - HZ) / (PH - HZ);
      const cx = mx - pan + Math.sin(y * 0.35 + t * 1.6) * (1 + k * 4);
      const hw = 4 + k * 26;
      for (let x = Math.floor(cx - hw); x < cx + hw; x += 2) {
        const edge = Math.abs(x - cx) / hw;
        if (hash(x * 3.1 + y * 5.7 + Math.floor(t * 3 + y * 0.15)) > 0.5 + edge * 0.4 - (1 - k) * 0.15) {
          rect(g, x, y, 1 + Math.floor(k * 4 * hash(x + y)), 1, edge < 0.4 ? '#eef1ff' : '#9ba8e8');
        }
      }
    }
    // 멀리 떠가는 작은 배
    const bx = ((t * 3 + 40) % (PW + 40)) - 20;
    rect(g, bx, HZ + 4, 6, 1, '#05060f'); rect(g, bx + 2, HZ + 1, 1, 3, '#05060f'); rect(g, bx + 3, HZ + 2, 2, 2, '#c9a45a');
    // 절벽 + 인물
    g.drawImage(cliff.c, 0, PH - 90);
    figure(g, 44, PH - 90 + 48, t, { ...FIG_SIL, armUp: 0.15 + 0.15 * Math.sin(t * 0.7), wind: -2 });
    // 비네트
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const d = Math.hypot((x - PW / 2) / (PW / 2), (y - PH / 2) / (PH / 2));
      if (d > 0.85 && (d - 0.85) * 1.6 > bay(x, y)) rect(g, x, y, 1, 1, '#02030a');
    }
  };
}

// ─── 2. 피아노 (실제 연주 노트에 반응) ─────────────────
function makePiano(): SceneFn {
  const { c: bg, g: bgg } = canvas(PW, PH);
  bgg.drawImage(gradient(PW, 150, ['#0a0710', '#130c1a', '#1c1224', '#22162c']), 0, 0);
  // 벽지 줄무늬
  for (let x = 0; x < PW; x += 12) for (let y = 0; y < 150; y++) if (bay(x, y) < 0.12) rect(bgg, x, y, 1, 1, '#2b1a36');
  // 창문
  const wx = 132, wy = 14, ww = 120, wh = 92;
  bgg.drawImage(gradient(ww, wh, ['#0a1236', '#152462', '#28388a', '#4a5cb0']), wx, wy);
  blit(bgg, halo(34, '#a8b8ff', 0.6, 1.5), wx + 84, wy + 22);
  rect(bgg, wx + 78, wy + 16, 12, 12, '#eef0ff');
  rect(bgg, wx + 76, wy + 18, 16, 8, '#eef0ff');
  rect(bgg, wx + 80, wy + 14, 8, 16, '#eef0ff');
  for (const [x, y, w, h] of [[wx - 4, wy - 4, ww + 8, 4], [wx - 4, wy + wh, ww + 8, 4], [wx - 4, wy, 4, wh], [wx + ww, wy, 4, wh], [wx + ww / 2 - 2, wy, 4, wh], [wx, wy + wh / 2 - 2, ww, 4]]) rect(bgg, x, y, w, h, '#241a2c');
  rect(bgg, wx, wy + wh, ww, 1, '#5a6ab0');
  // 달빛 기둥
  for (let y = wy + wh + 4; y < 150; y++) {
    const k = (y - wy - wh) / 50;
    for (let x = wx - 10 + Math.floor(k * 30); x < wx + ww - 20 + Math.floor(k * 46); x++) if ((1 - k) * 0.28 > bay(x, y)) rect(bgg, x, y, 1, 1, '#6a7cc8');
  }
  // 커튼
  for (const [x0, x1] of [[0, 46], [PW - 46, PW]]) {
    for (let x = x0; x < x1; x++) {
      const fold = 0.5 + 0.5 * Math.sin(x * 0.55);
      const col = fold > 0.75 ? '#6a2040' : fold > 0.45 ? '#4c1630' : '#340f22';
      rect(bgg, x, 0, 1, 150, col);
    }
    for (let x = x0; x < x1; x += 2) rect(bgg, x, 0, 2, 9, '#7a2a50');
  }
  // 램프
  blit(bgg, halo(52, '#ff9a4a', 0.55, 1.8), 326, 108);
  rect(bgg, 322, 104, 8, 6, '#ffd48a'); rect(bgg, 325, 110, 2, 20, '#3a2a30');
  // 피아노 몸체
  rect(bgg, 0, 138, PW, 26, '#0b0910');
  rect(bgg, 0, 138, PW, 1, '#3a3050'); rect(bgg, 0, 150, PW, 1, '#1a1524');
  for (let x = 10; x < PW - 10; x += 3) if (hash(x) > 0.85) rect(bgg, x, 141 + Math.floor(hash(x + 9) * 6), 5, 1, '#241c34');
  // 건반 배치
  interface Key { m: number; x: number; w: number; black: boolean }
  const keys: Key[] = [];
  const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(m % 12);
  const KW = 10, KX0 = 12, KTOP = 164;
  let wi = 0;
  for (let m = 36; m <= 96; m++) {
    if (!isBlack(m)) { keys.push({ m, x: KX0 + wi * KW, w: KW, black: false }); wi++; }
  }
  for (let m = 36; m <= 96; m++) {
    if (isBlack(m)) {
      const left = keys.find((k) => k.m === m - 1)!;
      keys.push({ m, x: left.x + KW - 3, w: 6, black: true });
    }
  }
  const byMidi = new Map(keys.map((k) => [k.m, k]));
  const notes = SCORE.piano;
  const flames = halo(14, '#ffb050', 0.9, 1.6);
  const cand = halo(30, '#ff9a4a', 0.5, 1.8);
  const piano = notes;
  return ({ g, t, gt }) => {
    g.drawImage(bg, 0, 0);
    // 창밖의 비
    for (let i = 0; i < 46; i++) {
      const sp = 70 + hash(i) * 70;
      const x = wx + 2 + Math.floor(hash(i + 20) * (ww - 4));
      const y = wy + ((hash(i + 40) * wh + t * sp) % wh);
      rect(g, x, y, 1, 3, '#7f95e8');
    }
    for (let i = 0; i < 7; i++) {
      const x = wx + 6 + Math.floor(hash(i + 70) * (ww - 12));
      const y = wy + ((hash(i + 90) * wh + t * 9) % wh);
      rect(g, x, y, 1, 5, '#9db0ff'); rect(g, x, y + 5, 1, 1, '#d8e0ff');
    }
    // 촛불
    blit(g, cand, 32, 128, 0.85 + 0.15 * Math.sin(t * 9));
    rect(g, 31, 130, 3, 8, '#e8dcc8');
    const fl = Math.round(Math.sin(t * 11) + Math.sin(t * 7.3));
    rect(g, 32, 126 + (fl > 0 ? 0 : 1), 1, 3, '#ffe9a0'); rect(g, 31 + (fl > 1 ? 1 : 0), 127, 2, 2, '#ff9a3a');
    blit(g, flames, 32, 127, 0.6);

    // 활성 노트 에너지
    const energy = new Map<number, number>();
    const lo = (() => { let a = 0, b = piano.length; while (a < b) { const m = (a + b) >> 1; if (piano[m].t < gt - 6.5) a = m + 1; else b = m; } return a; })();
    const live: typeof piano = [];
    for (let i = lo; i < piano.length && piano[i].t <= gt; i++) {
      const n = piano[i]; live.push(n);
      const age = gt - n.t;
      const e = clamp(1 - Math.max(0, age - n.dur * 0.6) / 1.4) * clamp(n.vel * 1.6);
      if (e > 0) energy.set(n.midi, Math.max(energy.get(n.midi) ?? 0, e));
    }
    // 건반 (흰건반 → 검은건반)
    for (const blk of [false, true]) for (const k of keys) {
      if (k.black !== blk) continue;
      const e = energy.get(k.m) ?? 0;
      if (!blk) {
        const dy = e > 0.05 ? 2 : 0;
        rect(g, k.x, KTOP + dy, k.w - 1, PH - KTOP - dy, e > 0.05 ? (e > 0.5 ? '#ffe2a8' : '#f0d8b0') : '#eee8d6');
        rect(g, k.x, KTOP + dy, k.w - 1, 2, e > 0.05 ? '#d8a860' : '#c9c1aa');
        rect(g, k.x + k.w - 1, KTOP, 1, PH - KTOP, '#7f7764');
        rect(g, k.x, PH - 6, k.w - 1, 6, e > 0.05 ? '#d8b078' : '#cfc7b0');
      } else {
        const dy = e > 0.05 ? 2 : 0;
        rect(g, k.x, KTOP, k.w, 32 - dy, e > 0.05 ? '#5a3f86' : '#14101a');
        rect(g, k.x + 1, KTOP, 1, 28 - dy, e > 0.05 ? '#8a6ac0' : '#2a2436');
        rect(g, k.x, KTOP + 28 - dy, k.w, 4, e > 0.05 ? '#3a2860' : '#0b0910');
      }
    }
    // 빛의 리본
    for (const n of live) {
      const k = byMidi.get(n.midi);
      if (!k) continue;
      const age = gt - n.t;
      const held = age < n.dur;
      const SPD = 26;
      const base = KTOP - (held ? 0 : (age - n.dur) * SPD);
      const top = KTOP - age * SPD;
      const a0 = clamp(n.vel * 2.0) * clamp(1 - age / 6.2);
      const tone = clamp((n.midi - 40) / 50);
      const col = tone < 0.4 ? '#ffb86a' : tone < 0.7 ? '#ffe6a8' : '#b8d8ff';
      const w = k.black ? 4 : 6, x0 = k.x + (k.black ? 1 : 2);
      for (let y = Math.max(0, Math.floor(top)); y < base; y += 2) {
        const local = a0 * clamp(1 - (base - y) / 130) * 1.15;
        for (let x = x0; x < x0 + w; x += 2) if (local > bay(x >> 1, y >> 1)) rect(g, x, y, 2, 2, col);
      }
      if (top > 0 && top < KTOP) { rect(g, x0 + w / 2 - 1, top - 2, 2, 2, '#ffffff'); rect(g, x0 + w / 2 - 2, top - 1, 4, 1, '#ffe6a8'); }
    }
    // 반딧불 같은 먼지
    for (let i = 0; i < 26; i++) {
      const x = (hash(i) * PW + Math.sin(t * 0.5 + i) * 6 + PW) % PW;
      const y = 40 + ((hash(i + 60) * 130 - t * (2 + hash(i + 9) * 4)) % 130 + 130) % 130;
      if (Math.sin(t * 2 + i * 3) > 0) rect(g, x, y, 1, 1, '#ffe6c0');
    }
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const d = Math.hypot((x - PW / 2) / (PW / 2), (y - PH / 2) / (PH / 2));
      if (d > 0.95 && (d - 0.95) * 1.8 > bay(x, y)) rect(g, x, y, 1, 1, '#05030a');
    }
  };
}

// ─── 3. 비 오는 도시 ─────────────────────────────────
function makeCity(): SceneFn {
  const TW = 512, GY = 172;
  const sky = gradient(PW, GY, ['#090e2c', '#121a4a', '#231f5e', '#40286c', '#7a3a78', '#b0527a']);
  blit(sky.getContext('2d')!, halo(90, '#7a6ad0', 0.4, 2), 290, 40);
  const layer = (base: string, top: number, bot: number, seed: number, win: string, winP: number, edge: string) => {
    const { c, g } = canvas(TW, GY);
    let x = 0;
    while (x < TW) {
      const w = 14 + Math.floor(hash(seed + x) * 26);
      const h = top + Math.floor(hash(seed * 3 + x * 1.7) * (bot - top));
      rect(g, x, GY - h, w, h, base);
      rect(g, x, GY - h, w, 1, edge);
      if (hash(seed + x * 5) > 0.6) rect(g, x + Math.floor(w / 2), GY - h - 8, 1, 8, base);
      for (let wy = GY - h + 4; wy < GY - 4; wy += 5) for (let wx = x + 3; wx < x + w - 3; wx += 4) {
        if (hash(wx * 7 + wy * 13 + seed) < winP) rect(g, wx, wy, 2, 2, hash(wx + wy) > 0.8 ? '#7ad8ff' : win);
      }
      x += w + Math.floor(hash(seed + x + 3) * 4);
    }
    return c;
  };
  const far = layer('#161c40', 40, 98, 1, '#5a5a90', 0.16, '#2a3060');
  const mid = layer('#0d1230', 50, 118, 2, '#d8a050', 0.26, '#1c2350');
  const near = layer('#070914', 60, 132, 3, '#ffc866', 0.32, '#141a3a');
  const neon = halo(30, '#ff3c8a', 0.7, 1.5);
  const lamp = halo(34, '#ffd28a', 0.6, 1.6);
  const rain = Array.from({ length: 150 }, (_, i) => ({ x: hash(i) * (PW + 80), y: hash(i + 30) * PH, s: 210 + hash(i + 70) * 120 }));
  const splash = Array.from({ length: 24 }, (_, i) => ({ x: hash(i + 200) * PW, y: GY + 6 + hash(i + 400) * 36, p: hash(i + 600) }));
  return ({ g, t, dur }) => {
    g.drawImage(sky, 0, 0);
    const draw = (l: HTMLCanvasElement, sp: number) => {
      const o = Math.floor((t * sp) % TW);
      g.drawImage(l, -o, 0); g.drawImage(l, TW - o, 0);
    };
    draw(far, 1.6); draw(mid, 3.4); draw(near, 6);
    // 깜빡이는 창
    for (let i = 0; i < 10; i++) if (Math.sin(t * 1.3 + i * 5) > 0.6) rect(g, 30 + hash(i) * 320, 70 + hash(i + 9) * 80, 2, 2, '#ffe6a8');
    // 네온
    const nx = 236, ny = 92;
    const flick = Math.sin(t * 13) > -0.92 ? 1 : 0.4;
    blit(g, neon, nx + 17, ny + 5, 0.85 * flick);
    rect(g, nx, ny, 34, 11, '#1a0a18'); rect(g, nx, ny, 34, 1, '#ff3c8a'); rect(g, nx, ny + 10, 34, 1, '#ff3c8a');
    for (let i = 0; i < 6; i++) rect(g, nx + 3 + i * 5, ny + 3, 3, 5, flick > 0.8 || i % 2 ? '#ff7ab0' : '#5a2040');
    rect(g, nx + 8, ny + 11, 1, 30, '#0a0812'); rect(g, nx + 26, ny + 11, 1, 30, '#0a0812');
    // 가로등
    for (const lx of [92, 282]) {
      rect(g, lx, GY - 62, 2, 62, '#0a0a14'); rect(g, lx - 6, GY - 64, 8, 2, '#0a0a14'); rect(g, lx - 7, GY - 63, 3, 3, '#ffe2a0');
      blit(g, lamp, lx - 5, GY - 60, 0.9);
      for (let i = 0; i < 60; i++) {
        const yy = GY - 60 + i, ww = 2 + Math.floor(i * 0.55);
        for (let xx = lx - 5 - ww; xx < lx - 5 + ww; xx++) if ((0.18 * (1 - i / 60)) > bay(xx, yy)) rect(g, xx, yy, 1, 1, '#ffd890');
      }
    }
    // 인도 + 우산 쓴 사람
    rect(g, 0, GY, PW, 3, '#1a2044'); rect(g, 0, GY, PW, 1, '#3a4478');
    const px = PW + 24 - (t / dur) * (PW + 70);
    const step = Math.floor(t * 3.2) & 1;
    rect(g, px - 1, GY - 4, 1, 4 - step, '#05060f'); rect(g, px + 1, GY - 4, 1, 3 + step, '#05060f');
    rect(g, px - 2, GY - 13, 5, 9, '#05060f'); rect(g, px - 1, GY - 16, 3, 3, '#0a0b14');
    rect(g, px, GY - 22, 1, 7, '#05060f');
    for (let r = 0; r < 5; r++) { const w = [3, 6, 8, 9, 10][r]; rect(g, px - w, GY - 27 + r, w * 2 + 1, 1, r === 4 ? '#8a2a48' : '#c0456e'); }
    // 젖은 길: 위 장면을 뒤집어 반사
    rect(g, 0, GY + 3, PW, PH - GY - 3, '#080a1a');
    g.globalAlpha = 0.5;
    for (let ry = 0; ry < PH - GY - 3; ry++) {
      const dx = Math.round(Math.sin(ry * 0.8 + t * 2.4) * (1 + ry * 0.05));
      g.drawImage(g.canvas, 0, GY - 1 - ry * 1.3 | 0, PW, 1, dx, GY + 3 + ry, PW, 1);
    }
    g.globalAlpha = 1;
    for (let y = GY + 3; y < PH; y++) for (let x = 0; x < PW; x++) if (((y - GY) / (PH - GY)) * 0.55 > bay(x, y)) rect(g, x, y, 1, 1, '#04050f');
    // 비
    for (const r of rain) {
      const y = (r.y + t * r.s) % PH;
      const x = r.x - y * 0.22 - 20;
      rect(g, x, y, 1, 4, y > GY ? '#5d70b8' : '#8ea4e8');
    }
    for (const s of splash) {
      const p = (t * 2.2 + s.p) % 1;
      if (p < 0.5) { const r = 1 + Math.floor(p * 5); rect(g, s.x - r, s.y, 1, 1, '#8ea4e8'); rect(g, s.x + r, s.y, 1, 1, '#8ea4e8'); rect(g, s.x, s.y - Math.floor(r / 2), 1, 1, '#c0ceff'); }
    }
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const d = Math.hypot((x - PW / 2) / (PW / 2), (y - PH / 2) / (PH / 2));
      if (d > 0.85 && (d - 0.85) * 1.7 > bay(x, y)) rect(g, x, y, 1, 1, '#03040c');
    }
  };
}

// ─── 4. 새벽 들판 ──────────────────────────────────
function makeMeadow(): SceneFn {
  const sky = gradient(PW, PH, ['#2a2a5e', '#4d3a86', '#8a4a95', '#d0658a', '#ff9a7a', '#ffcf8a', '#fff0b8']);
  const TW = 512;
  const hill = (col: string, base: number, a1: number, a2: number, seed: number, hi: string) => {
    const { c, g } = canvas(TW, PH);
    for (let x = 0; x < TW; x++) {
      const y = Math.round(base + a1 * Math.sin(((x + seed) / TW) * Math.PI * 4) + a2 * Math.sin(((x + seed * 2) / TW) * Math.PI * 10 + seed));
      rect(g, x, y, 1, PH - y, col);
      rect(g, x, y, 1, 1, hi);
    }
    return c;
  };
  const far = hill('#8a5a96', 142, 9, 3, 10, '#c48aa8');
  const mid = hill('#4a3a82', 160, 12, 4, 90, '#7a5aa8');
  const near = hill('#1e2c5a', 184, 10, 3, 200, '#3a5a86');
  const sunH = halo(80, '#ffe2a0', 0.75, 1.7);
  const petals = Array.from({ length: 80 }, (_, i) => ({ x: hash(i) * PW, y: hash(i + 40) * PH, s: 12 + hash(i + 80) * 26, p: hash(i + 120) * 6 }));
  const grass = Array.from({ length: 140 }, (_, i) => ({ x: hash(i + 300) * PW, h: 6 + hash(i + 340) * 12, p: hash(i + 380) * 6, f: hash(i + 420) > 0.88 }));
  const near2 = (x: number) => 184 + 10 * Math.sin(((x + 200) / TW) * Math.PI * 4) + 3 * Math.sin(((x + 400) / TW) * Math.PI * 10 + 200);
  return ({ g, t, dur }) => {
    g.drawImage(sky, 0, 0);
    const u = t / dur;
    const sx = 236, sy = 152 - u * 46;
    blit(g, sunH, sx, sy, 0.9);
    // 태양 광선
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2 + t * 0.03;
      for (let r = 26; r < 230; r += 3) {
        const x = sx + Math.cos(a) * r, y = sy + Math.sin(a) * r * 0.9;
        if (y < 150 && bay(r, k) < 0.55 * (1 - r / 230)) rect(g, x, y, 1, 1, '#fff2c4');
      }
    }
    for (let y = -17; y <= 17; y++) for (let x = -17; x <= 17; x++) if (x * x + y * y <= 289) rect(g, sx + x, sy + y, 1, 1, x * x + y * y < 200 ? '#fffbe0' : '#ffeaa0');
    const pan = (t * 1.2) % TW;
    g.drawImage(far, -Math.floor(pan * 0.4), 0); g.drawImage(far, TW - Math.floor(pan * 0.4), 0);
    g.drawImage(mid, -Math.floor(pan * 0.8), 0); g.drawImage(mid, TW - Math.floor(pan * 0.8), 0);
    g.drawImage(near, -Math.floor(pan * 1.4), 0); g.drawImage(near, TW - Math.floor(pan * 1.4), 0);
    // 언덕 위의 가수
    const fx = 118;
    const hy = Math.round(near2(fx + pan * 1.4));
    figure(g, fx, hy - 4, t, { dress: '#f6efe6', shade: '#c9bcd4', rim: '#ffe6b0', skin: '#b47a58', hair: '#1c120e', dir: 1, armUp: 0.65 + 0.1 * Math.sin(t * 0.8), wind: -3 });
    // 풀
    for (const b of grass) {
      const bx = Math.round(b.x), yb = Math.round(near2(b.x + pan * 1.4)) + 10 + (b.p > 3 ? 8 : 0);
      for (let k = 0; k < b.h; k += 2) {
        const off = Math.round(Math.sin(t * 2 + b.p + k * 0.12) * (k / b.h) * 3 - 1.5 * (k / b.h));
        rect(g, bx + off, yb - k, 1, 2, k > b.h - 3 ? '#a4e0a0' : k > b.h * 0.5 ? '#4a9a7a' : '#1f5a5a');
      }
      if (b.f) rect(g, bx - 1, yb - b.h - 1, 2, 2, hash(b.x) > 0.5 ? '#ffc0d8' : '#fff4d0');
    }
    // 꽃잎
    for (const p of petals) {
      const x = ((p.x + t * p.s * 1.4) % (PW + 20)) - 10;
      const y = (p.y + t * p.s * 0.35 + Math.sin(t * 1.2 + p.p) * 8 + PH) % PH;
      rect(g, x, y, 2, 1, hash(p.p) > 0.5 ? '#ffc0d8' : '#fff0f4');
      if (Math.sin(t * 5 + p.p) > 0.6) rect(g, x + 1, y + 1, 1, 1, '#ff9ab8');
    }
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const d = Math.hypot((x - PW / 2) / (PW / 2), (y - PH / 2) / (PH / 2));
      if (d > 0.9 && (d - 0.9) * 1.8 > bay(x, y)) rect(g, x, y, 1, 1, '#1a1030');
    }
  };
}

// ─── 5. 풍등 ──────────────────────────────────────
function makeLanterns(): SceneFn {
  const sky = gradient(PW, PH + 60, ['#02030a', '#050818', '#0a1030', '#141646', '#22195a', '#3a2468']);
  const stars = Array.from({ length: 120 }, (_, i) => ({ x: hash(i + 1) * PW, y: hash(i + 200) * 170, p: 1 + hash(i + 300) * 3 }));
  const hills = canvas(PW, PH);
  for (let x = 0; x < PW; x++) {
    const y = Math.round(150 - 14 * Math.sin(x * 0.02 + 1) - 6 * Math.sin(x * 0.07) - 4 * Math.sin(x * 0.17));
    rect(hills.g, x, y, 1, 152 - y, '#05060f');
  }
  const bank = canvas(PW, 40);
  for (let x = 0; x < PW; x++) {
    const y = Math.round(22 + 6 * Math.sin(x * 0.03) + 3 * Math.sin(x * 0.11) + (x < 100 ? -6 * Math.exp(-(((x - 42) / 40) ** 2)) : 0));
    rect(bank.g, x, y, 1, 40 - y, '#020308');
    if (hash(x * 1.7) > 0.78) rect(bank.g, x, y - 2 - Math.floor(hash(x) * 5), 1, 4 + Math.floor(hash(x) * 5), '#020308');
  }
  const gl = halo(24, '#ff9a3a', 0.85, 1.7);
  const moonH = halo(50, '#9aa8ff', 0.4, 2);
  const L = Array.from({ length: 54 }, (_, i) => ({ x: 8 + hash(i + 700) * (PW - 16), s: 5 + hash(i + 800) * 10, off: hash(i + 900) * 300, z: 3 + Math.floor(hash(i + 1000) * 5), p: hash(i) * 9 }));
  const lantern = (g: CanvasRenderingContext2D, x: number, y: number, z: number, fl: number, a: number, mirror: boolean) => {
    const w = z, h = Math.round(z * 1.25);
    g.globalAlpha = a;
    blit(g, gl, x, y - (mirror ? 0 : 0), 0.35 + 0.15 * fl);
    g.globalAlpha = a;
    for (let j = 0; j < h; j++) {
      const k = mirror ? h - 1 - j : j;
      const col = k < h * 0.2 ? '#ffd890' : k < h * 0.75 ? '#ffb050' : '#ff7a30';
      rect(g, x - w / 2, y - h / 2 + j, w, 1, col);
    }
    rect(g, x - w / 2 + 1, y - h / 4 + (mirror ? h / 4 : 0), Math.max(1, w - 2), Math.max(1, Math.floor(h / 3)), fl > 0.5 ? '#ffe9a8' : '#ffd070');
    rect(g, x - w / 2, y + (mirror ? -h / 2 : h / 2), w, 1, '#7a3010');
    g.globalAlpha = 1;
  };
  return ({ g, t, dur }) => {
    const tilt = Math.min(40, t * 3.4);
    g.drawImage(sky, 0, -60 + tilt);
    blit(g, moonH, 300, 50 + tilt * 0.6);
    rect(g, 296, 46 + tilt * 0.6, 8, 8, '#e8ecff'); rect(g, 299, 44 + tilt * 0.6, 6, 12, '#0a0d24'); // 초승달 음영은 아래 재도색
    rect(g, 297, 47 + tilt * 0.6, 4, 6, '#f4f6ff');
    for (const s of stars) if (Math.sin(t * s.p + s.x) > -0.5) rect(g, s.x, s.y + tilt * 0.5, 1, 1, s.p > 3 ? '#ffffff' : '#8a96d8');
    g.drawImage(hills.c, 0, tilt * 0.3);
    // 강
    const wy = 152 + tilt * 0.3;
    const water = gradient(PW, PH - 152, ['#0a0e2c', '#080b22', '#050716', '#03040d']);
    g.drawImage(water, 0, 152);
    // 풍등 목록
    const items: { x: number; y: number; z: number; fl: number; a: number }[] = [];
    for (const l of L) {
      const cyc = 300;
      const ty = (l.off + t * l.s) % cyc;
      const y = 226 - ty + tilt * 0.4;
      const x = l.x + Math.sin(t * 0.6 + l.p) * 6 + ty * 0.06;
      const a = clamp(ty / 30) * clamp((cyc - ty) / 40 + 0.2);
      items.push({ x, y, z: l.z, fl: 0.5 + 0.5 * Math.sin(t * 8 + l.p * 3), a });
    }
    // 영웅 풍등 (가수가 날린 것)
    const hp = clamp(t / dur);
    items.push({ x: 64 + Math.sin(t * 0.8) * 4 + hp * 30, y: 168 - hp * 190 + tilt * 0.4, z: 12, fl: 0.6 + 0.4 * Math.sin(t * 6), a: 1 });
    for (const it of items) {
      if (it.y < 148) {
        // 수면 반사
        const my = 152 + (152 - it.y) * 0.5;
        if (my < PH - 4 && it.a > 0.05) {
          const rip = Math.round(Math.sin(t * 2 + it.x) * 2);
          lantern(g, it.x + rip, my, Math.max(3, it.z - 1), it.fl, it.a * 0.32, true);
        }
      }
    }
    for (const it of items) if (it.y > -20 && it.y < PH + 10 && it.a > 0.03) lantern(g, it.x, it.y, it.z, it.fl, it.a, false);
    // 물결 라인
    for (let y = 154; y < PH; y += 3) for (let i = 0; i < 10; i++) {
      const x = ((hash(y * 3 + i) * PW + t * (2 + (y - 152) * 0.06) * (y & 1 ? 1 : -1)) % PW + PW) % PW;
      rect(g, x, y, 2 + Math.floor(hash(y + i) * 8), 1, '#1a2258');
    }
    g.drawImage(bank.c, 0, PH - 40);
    // 두 팔을 들어 풍등을 날린 가수의 실루엣
    figure(g, 44, PH - 40 + 22, t, { ...FIG_SIL, rim: '#ff9a3a', armUp: 0.95 - hp * 0.35, wind: 0, dir: 1 });
    figure(g, 330, PH - 40 + 26, t + 3, { ...FIG_SIL, rim: '#ff9a3a', armUp: 0.7, wind: 1, dir: -1 });
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const d = Math.hypot((x - PW / 2) / (PW / 2), (y - PH / 2) / (PH / 2));
      if (d > 0.9 && (d - 0.9) * 1.8 > bay(x, y)) rect(g, x, y, 1, 1, '#010208');
    }
  };
}

// ─── 매니저 ────────────────────────────────────────
export class PixelScenes {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  private scenes: Record<string, SceneFn> = {};
  private makers: Record<string, () => SceneFn> = { sea: makeSea, piano: makePiano, city: makeCity, meadow: makeMeadow, lanterns: makeLanterns };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.width = PW; canvas.height = PH;
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.g.imageSmoothingEnabled = false;
  }
  draw(id: string, t: number, dur: number, gt: number) {
    let s = this.scenes[id];
    if (!s) { s = this.scenes[id] = this.makers[id](); }
    this.g.globalAlpha = 1;
    s({ g: this.g, t, dur, gt, u: t / dur });
  }
}
