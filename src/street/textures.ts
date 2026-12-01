// 거리의 재질을 캔버스에 직접 그린다(이미지 파일 없음). 모든 무늬는 이어 붙여도 이음매가 없다.
// 색(sRGB), 노멀(높이에서 계산), 거칠기 맵을 함께 만든다.
import * as THREE from 'three';
import { rng } from './layout';

type Ctx = CanvasRenderingContext2D;
export const canvas = (w: number, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

// ── 잡음 ─────────────────────────────────────────────────────
/** 주기 p로 반복되는 값 잡음 */
export function valueNoise(seed: number, p: number) {
  const r = rng(seed);
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (x: number, y: number) => g[(((y % p) + p) % p) * p + (((x % p) + p) % p)];
  return (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const fx = x - xi,
      fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi),
      b = at(xi + 1, yi),
      c = at(xi, yi + 1),
      d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
/** 0..1 좌표의 반복 fbm. base는 첫 옥타브의 칸 수 */
export function fbm(seed: number, base: number, oct = 4) {
  const ns = Array.from({ length: oct }, (_, i) => valueNoise(seed + i * 101, base << i));
  return (u: number, v: number) => {
    let s = 0,
      a = 0.5,
      t = 0;
    for (let i = 0; i < oct; i++) {
      const f = base << i;
      s += ns[i](u * f, v * f) * a;
      t += a;
      a *= 0.5;
    }
    return s / t;
  };
}

// ── 맵 만들기 ────────────────────────────────────────────────
export interface PBR {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap?: THREE.Texture;
}
function tex(c: HTMLCanvasElement, color: boolean, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
/** 높이(0..1) → 노멀 맵(반복 경계 포함) */
function normalFrom(hgt: Float32Array, w: number, h: number, strength: number) {
  const c = canvas(w, h);
  const g = ctx2d(c);
  const img = g.createImageData(w, h);
  const H = (x: number, y: number) => hgt[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / l) * 0.5 * 255 + 127.5;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return tex(c, false);
}
/** 픽셀마다 색·높이·거칠기를 정하는 함수로 PBR 맵 세 장을 만든다 */
function paint(w: number, h: number, strength: number, fn: (u: number, v: number, x: number, y: number) => [number, number, number, number, number]): PBR {
  const c = canvas(w, h),
    r = canvas(w, h);
  const g = ctx2d(c),
    gr = ctx2d(r);
  const img = g.createImageData(w, h),
    rim = gr.createImageData(w, h);
  const hgt = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [R, G, B, ht, ro] = fn(x / w, y / h, x, y);
      const i = (y * w + x) * 4;
      img.data[i] = R;
      img.data[i + 1] = G;
      img.data[i + 2] = B;
      img.data[i + 3] = 255;
      rim.data[i] = rim.data[i + 1] = rim.data[i + 2] = ro * 255;
      rim.data[i + 3] = 255;
      hgt[y * w + x] = ht;
    }
  g.putImageData(img, 0, 0);
  gr.putImageData(rim, 0, 0);
  return { map: tex(c, true), normalMap: normalFrom(hgt, w, h, strength), roughnessMap: tex(r, false) };
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const hex = (s: string): [number, number, number] => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const lerp3 = (a: number[], b: number[], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ── 붉은 벽돌(창고) ─────────────────────────────────────────
/** 한 장이 가로 0.9m × 세로 0.9m: 벽돌 4장 × 12켜 */
export function brick(size = 512): PBR {
  const cols = 4,
    rows = 12;
  const r = rng(7);
  const tone = Array.from({ length: cols * rows * 2 }, () => [r(), r(), r()]);
  const n = fbm(3, 8, 5),
    grit = fbm(5, 64, 2),
    streak = fbm(9, 2, 3);
  const palette = [hex('#7a3424'), hex('#93452e'), hex('#a65a3c'), hex('#6a2c22'), hex('#8c5a46')];
  return paint(size, size, 2.6, (u, v) => {
    const row = Math.floor(v * rows),
      fy = v * rows - row;
    const off = row % 2 ? 0.5 : 0;
    const cu = u * cols + off;
    const col = Math.floor(cu),
      fx = cu - col;
    const mortar = 0.06,
      mortY = 0.11;
    const edge = Math.min(fx, 1 - fx) / mortar,
      edgeY = Math.min(fy, 1 - fy) / mortY;
    const chip = grit(u, v) * 0.6 + n(u * 3, v * 3) * 0.4;
    const inBrick = Math.min(edge, edgeY) > 1 - chip * 0.5;
    const t = tone[(((row % rows) * cols + (((col % cols) + cols) % cols)) % tone.length)];
    const base = palette[Math.floor(t[0] * palette.length)];
    if (!inBrick) {
      const m = 120 + grit(u * 2, v * 2) * 40;
      return [m * 0.92, m * 0.86, m * 0.78, 0.05 + grit(u, v) * 0.05, 0.95];
    }
    const shade = 0.78 + t[1] * 0.32 + (n(u, v) - 0.5) * 0.35 + (grit(u * 4, v * 4) - 0.5) * 0.25;
    const soot = sat((streak(u, v * 0.3) - 0.45) * 2.2) * 0.35;
    const k = shade * (1 - soot);
    const burn = t[2] > 0.82 ? 0.72 : 1;
    return [base[0] * k * burn, base[1] * k * burn, base[2] * k * burn, 0.55 + grit(u, v) * 0.3 + n(u, v) * 0.15, 0.82 + grit(u, v) * 0.15];
  });
}

// ── 노출 콘크리트(송판 무늬, 폼타이 구멍) ──────────────────────
/** 한 장이 가로 2.4m × 세로 1.2m: 거푸집 한 판 */
export function concrete(w = 512): PBR {
  const h = w / 2;
  const n = fbm(21, 6, 5),
    fine = fbm(22, 96, 2),
    board = fbm(23, 3, 2);
  return paint(w, h, 1.6, (u, v) => {
    const plank = Math.floor(v * 8);
    const pv = v * 8 - plank;
    const grain = (board(u * 0.5, plank / 8 + pv * 0.02) - 0.5) * 0.08 + Math.sin(u * 90 + plank * 7 + board(u, v) * 9) * 0.008;
    const seam = Math.min(pv, 1 - pv) < 0.025 ? -0.025 : 0;
    const panel = Math.min(u, 1 - u) < 0.004 || Math.min(v, 1 - v) < 0.006 ? -0.06 : 0;
    // 폼타이 구멍: 0.6m 간격
    const hx = (u * 4) % 1,
      hy = (v * 2) % 1;
    const hole = Math.hypot(hx - 0.5, (hy - 0.5) * 0.5) < 0.028;
    let k = 0.66 + (n(u, v) - 0.5) * 0.18 + grain + seam + panel + (fine(u, v) - 0.5) * 0.06;
    if (hole) k *= 0.45;
    const c = lerp3(hex('#8e8b86'), hex('#b8b3ab'), sat(k));
    return [c[0] * (0.8 + k * 0.3), c[1] * (0.8 + k * 0.3), c[2] * (0.8 + k * 0.3), hole ? 0.1 : 0.5 + grain * 2 + seam * 4 + (fine(u, v) - 0.5) * 0.1, 0.88];
  });
}

// ── 내후성 강판(녹) ──────────────────────────────────────────
/** 한 장이 가로 1.5m × 세로 3m: 판 하나 */
export function corten(w = 384): PBR {
  const h = w * 2;
  const n = fbm(31, 4, 5),
    spot = fbm(32, 24, 3),
    drip = fbm(33, 12, 2);
  return paint(w, h, 2.2, (u, v) => {
    const seam = Math.min(u, 1 - u) < 0.008 ? 1 : 0;
    const flow = sat((drip(u * 2, v * 0.6) - 0.55) * 2.5) * sat(v * 1.6) * 0.5;
    const k = n(u, v) * 0.45 + spot(u, v) * 0.55;
    const deep = hex('#4a2212'),
      mid = hex('#8a4420'),
      hot = hex('#b8662e');
    let c = k < 0.5 ? lerp3(deep, mid, k * 2) : lerp3(mid, hot, (k - 0.5) * 2);
    c = lerp3(c, hex('#32180e'), flow * 0.5);
    const hseam = Math.min(v, 1 - v) < 0.004;
    if (seam || hseam) c = lerp3(c, [24, 12, 7], 0.75);
    return [c[0], c[1], c[2], 0.5 + (spot(u, v) - 0.5) * 0.25 - seam * 0.2, 0.7 + spot(u, v) * 0.25];
  });
}

// ── 돌 포장(화강석, 길이 다른 판석을 엇갈려) ─────────────────────
/** 한 장이 2.4m × 2.4m */
export function pavers(size = 1024, seed = 41): PBR {
  const r = rng(seed);
  // 줄마다 판석 길이를 정해 둔다(0.3m 줄, 0.45~0.9m 길이)
  const rows = 8;
  const cuts: number[][] = [];
  for (let i = 0; i < rows; i++) {
    const c: number[] = [0];
    let x = r() * 0.2;
    while (x < 1 - 0.15) {
      c.push(x);
      x += 0.19 + r() * 0.18;
    }
    c.push(1);
    cuts.push([...new Set(c)].sort((a, b) => a - b));
  }
  const tones = Array.from({ length: 400 }, () => r());
  const n = fbm(42, 6, 4),
    speck = fbm(43, 160, 2),
    wear = fbm(44, 3, 3);
  return paint(size, size, 3.2, (u, v) => {
    const row = Math.floor(v * rows),
      fy = v * rows - row;
    const c = cuts[row];
    let k = 0;
    while (k < c.length - 2 && u >= c[k + 1]) k++;
    const a = c[k],
      b = c[k + 1];
    const ex = Math.min(u - a, b - u) * rows,
      ey = Math.min(fy, 1 - fy);
    const joint = Math.min(ex, ey);
    const t = tones[(row * 37 + k * 13) % tones.length];
    if (joint < 0.03) return [52, 50, 52, 0, 0.95];
    const bevel = sat(joint / 0.07);
    const g = 0.42 + t * 0.2 + (n(u, v) - 0.5) * 0.16 + (speck(u, v) - 0.5) * 0.22;
    const warm = (wear(u, v) - 0.5) * 0.06;
    const base = 150 * g * 1.25;
    return [base * (1 + warm), base * (0.99 + warm * 0.5), base * 1.02, 0.4 + bevel * 0.5 + (speck(u, v) - 0.5) * 0.08, 0.55 + speck(u, v) * 0.25 + (1 - bevel) * 0.2];
  });
}

/** 조각을 둘러싼 동심원 포장(원판 텍스처, 반지름 1 = 가장자리) */
export function ringPavers(size = 1024): PBR {
  const r = rng(51);
  const rings = 7;
  const segs = Array.from({ length: rings }, (_, i) => 10 + i * 7);
  const tones = Array.from({ length: 600 }, () => r());
  const speck = fbm(52, 160, 2),
    n = fbm(53, 5, 3);
  return paint(size, size, 3, (u, v) => {
    const x = u * 2 - 1,
      y = v * 2 - 1;
    const rad = Math.hypot(x, y);
    if (rad > 1) return [60, 58, 60, 0, 1];
    const ri = Math.min(rings - 1, Math.floor(rad * rings)),
      fr = rad * rings - ri;
    const ang = (Math.atan2(y, x) / (Math.PI * 2) + 0.5) * segs[ri] + ri * 0.37;
    const si = Math.floor(ang),
      fa = ang - si;
    const joint = Math.min(Math.min(fr, 1 - fr), Math.min(fa, 1 - fa) * (rad * 3.2 + 0.2));
    if (joint < 0.035) return [50, 48, 50, 0, 0.95];
    const t = tones[(ri * 53 + si) % tones.length];
    const g = 0.44 + t * 0.2 + (n(u, v) - 0.5) * 0.12 + (speck(u, v) - 0.5) * 0.2;
    const base = 150 * g * 1.25;
    return [base, base * 0.99, base * 1.01, 0.4 + sat(joint / 0.08) * 0.5, 0.5 + speck(u, v) * 0.3];
  });
}

// ── 쌓은 돌(화단 벽) ─────────────────────────────────────────
/** 한 장이 1m × 0.5m */
export function stoneWall(w = 512): PBR {
  const h = w / 2;
  const r = rng(61);
  const rows = 5;
  const cuts = Array.from({ length: rows }, () => {
    const c = [0];
    let x = r() * 0.15;
    while (x < 0.9) {
      c.push(x);
      x += 0.08 + r() * 0.12;
    }
    c.push(1);
    return [...new Set(c)].sort((a, b) => a - b);
  });
  const tones = Array.from({ length: 300 }, () => r());
  const n = fbm(62, 10, 4),
    speck = fbm(63, 128, 2);
  return paint(w, h, 4, (u, v) => {
    const row = Math.floor(v * rows),
      fy = v * rows - row;
    const c = cuts[row];
    let k = 0;
    while (k < c.length - 2 && u >= c[k + 1]) k++;
    const ex = Math.min(u - c[k], c[k + 1] - u) * rows * 2,
      ey = Math.min(fy, 1 - fy);
    const wob = (n(u * 2, v * 2) - 0.5) * 0.12;
    const joint = Math.min(ex, ey) + wob;
    if (joint < 0.06) return [38, 36, 34, 0, 1];
    const t = tones[(row * 29 + k * 7) % tones.length];
    const g = 0.4 + t * 0.25 + (speck(u, v) - 0.5) * 0.2 + (n(u, v) - 0.5) * 0.2;
    const base = 150 * g;
    return [base * 1.03, base, base * 0.95, sat(joint * 2.5) * 0.8 + n(u, v) * 0.2, 0.85];
  });
}

// ── 나무 판재(데크·벤치) ─────────────────────────────────────
/** 한 장이 1m × 1m, 판 7장 */
export function wood(size = 512): PBR {
  const n = fbm(71, 3, 4),
    grain = fbm(72, 2, 3);
  const r = rng(73);
  const tones = Array.from({ length: 20 }, () => r());
  return paint(size, size, 1.8, (u, v) => {
    const b = Math.floor(v * 7),
      fv = v * 7 - b;
    const gap = Math.min(fv, 1 - fv) < 0.05;
    const t = tones[b];
    const line = Math.sin((u * 30 + grain(u * 0.5 + t, v * 7) * 6) * Math.PI * 2) * 0.5 + 0.5;
    const k = 0.55 + t * 0.25 + line * 0.12 + (n(u, v) - 0.5) * 0.2;
    if (gap) return [20, 14, 10, 0, 1];
    const c = lerp3(hex('#5a3720'), hex('#a0693e'), sat(k));
    return [c[0], c[1], c[2], 0.6 + line * 0.15, 0.7];
  });
}

// ── 나무껍질 ─────────────────────────────────────────────────
export function bark(size = 256): PBR {
  const n = fbm(81, 4, 4),
    fis = fbm(82, 6, 3);
  return paint(size, size, 3.5, (u, v) => {
    const f = Math.abs(Math.sin((u * 7 + fis(u, v * 0.3) * 2.5) * Math.PI));
    const deep = Math.pow(f, 0.35);
    const k = 0.35 + deep * 0.4 + (n(u, v) - 0.5) * 0.25;
    const c = lerp3(hex('#2a2018'), hex('#6e5c48'), sat(k));
    return [c[0], c[1], c[2], deep, 0.92];
  });
}

// ── 잎 뭉치·풀·꽃 카드(알파) ─────────────────────────────────
export function leafCard(seed: number, size = 256, kind: 'tree' | 'shrub' = 'tree') {
  const c = canvas(size);
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const count = kind === 'tree' ? 70 : 90;
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * size * 0.4;
    const x = size / 2 + Math.cos(a) * d,
      y = size / 2 + Math.sin(a) * d;
    const L = size * (kind === 'tree' ? 0.06 + r() * 0.04 : 0.045 + r() * 0.03);
    const W = L * (kind === 'tree' ? 0.48 : 0.6);
    const tone = 150 + r() * 105;
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI * 2);
    g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.beginPath();
    g.ellipse(0, 0, L, W, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `rgba(0,0,0,${0.25})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-L * 0.9, 0);
    g.lineTo(L * 0.9, 0);
    g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function grassCard(seed: number, size = 256) {
  const c = canvas(size);
  const g = c.getContext('2d')!;
  const r = rng(seed);
  for (let i = 0; i < 46; i++) {
    const x = size * (0.2 + r() * 0.6);
    const h = size * (0.55 + r() * 0.42);
    const lean = (r() - 0.5) * size * 0.5;
    const tone = 160 + r() * 95;
    g.strokeStyle = `rgb(${tone},${tone},${tone * 0.9})`;
    g.lineWidth = 1.2 + r() * 1.6;
    g.beginPath();
    g.moveTo(x, size);
    g.quadraticCurveTo(x + lean * 0.3, size - h * 0.6, x + lean, size - h);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function flowerCard(seed: number, size = 128) {
  const c = canvas(size);
  const g = c.getContext('2d')!;
  const r = rng(seed);
  for (let k = 0; k < 3; k++) {
    const cx = size * (0.3 + r() * 0.4),
      cy = size * (0.3 + r() * 0.4),
      R = size * (0.16 + r() * 0.08);
    for (let i = 0; i < 60; i++) {
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * R;
      const tone = 215 + r() * 40;
      g.fillStyle = `rgb(${tone},${tone},${tone - 6})`;
      g.beginPath();
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, size * 0.022, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── 언덕의 숲(능선 위로는 투명) ───────────────────────────────
export function forestRidge(seed: number, w = 2048, h = 512, top = 0.2, rough = 0.18) {
  const c = canvas(w, h);
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const n = fbm(seed, 3, 4);
  const ridge = (u: number) => h * (top + (1 - n(u, 0.5)) * rough * 2.2);
  // 나무 우듬지를 뒤에서 앞으로 겹쳐 그린다
  for (let layer = 0; layer < 3; layer++) {
    const count = (w / 9) * (layer + 1);
    for (let i = 0; i < count; i++) {
      const u = r();
      const x = u * w;
      const y0 = ridge(u) + layer * h * 0.08 + r() * h * 0.6;
      const R = 5 + r() * 9 + layer * 2;
      const d = 0.3 + layer * 0.18 + r() * 0.15;
      g.fillStyle = `rgb(${18 * d + 4},${34 * d + 8},${28 * d + 10})`;
      for (const dx of [0, -w, w]) {
        g.beginPath();
        g.arc(x + dx, y0, R, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // 능선 위는 지운다(우듬지 몇 개만 남긴다)
  g.globalCompositeOperation = 'destination-in';
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) {
    const u = x / w;
    const bump = Math.sin(x * 0.37) * 3 + Math.sin(x * 0.11 + 1) * 4;
    g.lineTo(x, ridge(u) + bump);
  }
  g.lineTo(w, h);
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ── 빛 무늬(더하기 합성용) ───────────────────────────────────
/** 바닥에 떨어진 둥근 빛 */
export function pool(size = 128) {
  const c = canvas(size);
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 벽을 아래에서 올려 비춘 빛: 바닥에서 밝게 시작해 위로 부채꼴로 퍼지며 옅어진다 */
export function wash(w = 128, h = 256) {
  const c = canvas(w, h);
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = 1 - y / h; // 0 아래, 1 위
      const u = (x / w - 0.5) * 2;
      const spread = 0.18 + v * 0.95;
      const side = Math.exp(-((u / spread) ** 2) * 2.2);
      const up = Math.pow(1 - v, 1.4) * (v < 0.05 ? v / 0.05 : 1);
      const hot = Math.exp(-(((v - 0.06) / 0.05) ** 2)) * Math.exp(-((u / 0.25) ** 2) * 3) * 0.6;
      const a = sat(side * up + hot);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a * 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 위에서 내려 비춘 빛(다운라이트): 위에서 밝게 시작해 아래로 퍼진다 */
export function downWash() {
  const t = wash();
  t.flipY = false;
  return t;
}

// ── 창 너머 실내 그림 ────────────────────────────────────────
export function drawGalleryWall(g: Ctx, w: number, h: number, seed: number) {
  const r = rng(seed);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f2e6d2');
  grad.addColorStop(1, '#d8c4a4');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // 천장 레일 조명이 벽에 남긴 둥근 빛
  for (let x = w * 0.12; x < w; x += w * 0.22) {
    const rg = g.createRadialGradient(x, h * 0.1, 0, x, h * 0.3, h * 0.55);
    rg.addColorStop(0, 'rgba(255,248,230,0.85)');
    rg.addColorStop(1, 'rgba(255,248,230,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  }
  // 걸린 그림들(추상, 흙빛·푸른빛)
  let x = w * 0.08;
  while (x < w * 0.85) {
    const pw = w * (0.12 + r() * 0.16),
      ph = pw * (0.7 + r() * 0.5);
    const y = h * 0.42 - ph / 2;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(x + 4, y + 6, pw, ph);
    const pal = [
      ['#c58a4a', '#6a3f2a', '#e3c79a', '#3a4c66'],
      ['#2d3f5c', '#8aa0b8', '#d9c9a8', '#7a4a32'],
      ['#a8452e', '#e0b070', '#2c2a2e', '#d8d0c0'],
    ][Math.floor(r() * 3)];
    g.fillStyle = pal[2];
    g.fillRect(x, y, pw, ph);
    for (let k = 0; k < 14; k++) {
      g.fillStyle = pal[Math.floor(r() * pal.length)];
      g.globalAlpha = 0.35 + r() * 0.5;
      g.beginPath();
      g.ellipse(x + r() * pw, y + r() * ph, pw * (0.08 + r() * 0.3), ph * (0.05 + r() * 0.2), r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    x += pw + w * (0.05 + r() * 0.06);
  }
  // 바닥
  g.fillStyle = '#7a6450';
  g.fillRect(0, h * 0.86, w, h * 0.14);
}
export function drawShelves(g: Ctx, w: number, h: number, seed: number) {
  const r = rng(seed);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#5a3a24');
  grad.addColorStop(1, '#2e1d12');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // 따뜻한 펜던트 빛
  for (let x = w * 0.2; x < w; x += w * 0.3) {
    const rg = g.createRadialGradient(x, h * 0.2, 0, x, h * 0.4, h * 0.7);
    rg.addColorStop(0, 'rgba(255,200,130,0.9)');
    rg.addColorStop(1, 'rgba(255,200,130,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  }
  // 선반과 도자기·필름 통·책
  for (let s = 0; s < 4; s++) {
    const y = h * (0.22 + s * 0.17);
    g.fillStyle = '#c99a62';
    g.fillRect(0, y, w, h * 0.012);
    let x = w * 0.03;
    while (x < w * 0.97) {
      const kind = r();
      const tone = 170 + r() * 80;
      if (kind < 0.5) {
        const ow = w * (0.02 + r() * 0.03),
          oh = h * (0.05 + r() * 0.07);
        g.fillStyle = `rgb(${tone},${tone * 0.92},${tone * 0.8})`;
        g.beginPath();
        g.ellipse(x + ow / 2, y - oh / 2, ow / 2, oh / 2, 0, 0, Math.PI * 2);
        g.fill();
        x += ow + w * 0.012;
      } else {
        const bw = w * (0.006 + r() * 0.01),
          bh = h * (0.08 + r() * 0.05);
        g.fillStyle = ['#7a2e24', '#2e4a6a', '#c8a060', '#3a5a3a', '#e8dcc0'][Math.floor(r() * 5)];
        g.fillRect(x, y - bh, bw, bh);
        x += bw + 1;
      }
    }
  }
}
export function drawLobby(g: Ctx, w: number, h: number) {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#3a2a22');
  grad.addColorStop(0.5, '#a07048');
  grad.addColorStop(1, '#5a4030');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // 큰 벽면 그림(따뜻한 추상)
  const pw = w * 0.34,
    ph = h * 0.36,
    px = w * 0.33,
    py = h * 0.36;
  g.fillStyle = '#d8b88a';
  g.fillRect(px, py, pw, ph);
  const r = rng(5);
  for (let k = 0; k < 26; k++) {
    g.fillStyle = ['#c26a32', '#7a3a22', '#e8d0a0', '#3a3040', '#a88a5a'][Math.floor(r() * 5)];
    g.globalAlpha = 0.4 + r() * 0.5;
    g.beginPath();
    g.ellipse(px + r() * pw, py + r() * ph, pw * (0.05 + r() * 0.2), ph * (0.04 + r() * 0.2), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  // 천장 다운라이트
  for (let x = w * 0.08; x < w; x += w * 0.12) {
    const rg = g.createRadialGradient(x, h * 0.05, 0, x, h * 0.2, h * 0.4);
    rg.addColorStop(0, 'rgba(255,230,190,0.9)');
    rg.addColorStop(1, 'rgba(255,230,190,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  }
}
/** 홀덤카페 안: 짙은 나무 벽, 바 선반의 병, 초록 펠트 테이블 위로 떨어지는 갓등 빛 */
export function drawCardRoom(g: Ctx, w: number, h: number) {
  const r = rng(13);
  const wall = g.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, '#1c120d');
  wall.addColorStop(0.55, '#3a2418');
  wall.addColorStop(1, '#1a100b');
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);
  // 세로 널판
  for (let x = 0; x < w; x += w / 36) {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(x, h * 0.18, 2, h * 0.62);
  }
  // 바 선반과 병(가운데)
  const bx = w * 0.36,
    bw = w * 0.28;
  for (const y of [0.3, 0.42]) {
    g.fillStyle = '#5a3a24';
    g.fillRect(bx, h * y, bw, h * 0.012);
    for (let x = bx + 6; x < bx + bw - 8; x += 9 + r() * 9) {
      const bh = h * (0.05 + r() * 0.04);
      g.fillStyle = ['#7a2a1c', '#2c4a2a', '#b8873a', '#d9c49a', '#3a2a40'][Math.floor(r() * 5)];
      g.globalAlpha = 0.85;
      g.fillRect(x, h * y - bh, 6, bh);
      g.fillStyle = 'rgba(255,230,180,0.55)';
      g.fillRect(x + 1, h * y - bh + 3, 1.5, bh * 0.6);
      g.globalAlpha = 1;
    }
  }
  // 바 뒤 띠 조명
  const glow = g.createLinearGradient(0, h * 0.22, 0, h * 0.48);
  glow.addColorStop(0, 'rgba(255,170,90,0)');
  glow.addColorStop(0.5, 'rgba(255,170,90,0.22)');
  glow.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = glow;
  g.fillRect(bx - 20, h * 0.2, bw + 40, h * 0.3);
  // 액자 몇 점
  for (const fx of [0.1, 0.22, 0.72, 0.84]) {
    g.fillStyle = '#0e0a08';
    g.fillRect(w * fx, h * 0.24, w * 0.07, h * 0.12);
    g.fillStyle = ['#6a4a2a', '#2a4a44', '#7a3a2a', '#4a4030'][Math.floor(r() * 4)];
    g.fillRect(w * fx + 4, h * 0.24 + 4, w * 0.07 - 8, h * 0.12 - 8);
  }
  // 먼 테이블(초록 펠트 타원)과 갓등 빛
  for (const tx of [0.16, 0.5, 0.84]) {
    const cx = w * tx,
      cy = h * 0.74;
    const lamp = g.createRadialGradient(cx, h * 0.5, 0, cx, cy, h * 0.42);
    lamp.addColorStop(0, 'rgba(255,214,150,0.5)');
    lamp.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = lamp;
    g.fillRect(cx - h * 0.45, h * 0.3, h * 0.9, h * 0.7);
    g.fillStyle = '#2a1a10';
    g.beginPath();
    g.ellipse(cx, cy + 4, w * 0.1, h * 0.05, 0, 0, Math.PI * 2);
    g.fill();
    const felt = g.createRadialGradient(cx, cy - 4, 0, cx, cy, w * 0.09);
    felt.addColorStop(0, '#2f8a72');
    felt.addColorStop(1, '#0f3a32');
    g.fillStyle = felt;
    g.beginPath();
    g.ellipse(cx, cy, w * 0.088, h * 0.04, 0, 0, Math.PI * 2);
    g.fill();
    // 둘러앉은 사람의 어깨
    for (let k = 0; k < 4; k++) {
      g.fillStyle = 'rgba(10,6,4,0.85)';
      const sx = cx + (k - 1.5) * w * 0.045;
      g.beginPath();
      g.ellipse(sx, cy + h * 0.07, w * 0.017, h * 0.05, 0, Math.PI, 0);
      g.fill();
      g.beginPath();
      g.arc(sx, cy + h * 0.005, w * 0.009, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffd79a';
    g.fillRect(cx - 10, h * 0.48, 20, 4);
    g.fillStyle = '#120c08';
    g.fillRect(cx - 1, 0, 2, h * 0.48);
  }
}
export function imageTex(draw: (g: Ctx, w: number, h: number) => void, w: number, h: number) {
  const c = canvas(w, h);
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ── 젖음·접지 그림자·때 ───────────────────────────────────────
/** 물웅덩이 지도(반복, 빨강 채널): 낮은 곳일수록 값이 크다. 마른 곳·축축한 곳·고인 곳으로 나뉜다 */
export function puddles(size = 512) {
  const f = fbm(515, 3, 5),
    ridge = fbm(616, 8, 3);
  const c = canvas(size);
  const g = ctx2d(c);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      // 큰 굴곡에 작은 결을 조금: 웅덩이 가장자리가 매끈한 원이 되지 않게
      const k = sat(f(u, v) * 1.25 - 0.12 + (ridge(u, v) - 0.5) * 0.07);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
/** 알파만 있는 흰 판(검은 재질과 곱해 그림자로 쓴다) */
function alphaTex(w: number, h: number, a: (u: number, v: number) => number) {
  const c = canvas(w, h);
  const g = ctx2d(c);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = sat(a((x + 0.5) / w, (y + 0.5) / h)) * 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 벽 밑동·턱의 접지 그림자: 텍스처 좌표 v=0 쪽 끝(벽에 붙은 쪽)에서 가장 짙고 v=1로 갈수록 옅어진다. 양 끝은 부드럽게 */
export const aoLine = () => alphaTex(64, 64, (u, v) => Math.pow(v, 2.2) * Math.min(1, u * 6, (1 - u) * 6));
/** 물건 아래의 둥근 접지 그림자 */
export const aoBlob = () => alphaTex(64, 64, (u, v) => Math.pow(sat(1 - Math.hypot(u - 0.5, v - 0.5) * 2), 1.8));
/** 창턱 아래로 흘러내린 빗물 자국(위가 짙고 아래로 갈라지며 옅어진다) */
export function streaks(seed = 21) {
  const r = rng(seed);
  const cols = Array.from({ length: 24 }, () => ({ x: r(), w: 0.01 + r() * 0.03, len: 0.35 + r() * 0.65, a: 0.3 + r() * 0.7 }));
  return alphaTex(128, 256, (u, v) => {
    let s = 0;
    for (const c of cols) {
      const d = Math.abs(u - c.x) / c.w;
      if (d > 1) continue;
      const along = v; // 0 위(창턱) → 1 아래
      if (along > c.len) continue;
      s = Math.max(s, (1 - d * d) * c.a * Math.pow(1 - along / c.len, 1.3));
    }
    return s * 0.85 * Math.min(1, u * 8, (1 - u) * 8);
  });
}
/** 가로등 아래 공기 속 빛(원뿔 옆면): 위(텍스처 v=1)에서 짙고 아래로 옅어진다 */
export const haze = () => alphaTex(32, 128, (_u, v) => Math.pow(1 - v, 1.6) * 0.9);

/** 맨홀 뚜껑(무쇠): 동심원·바큇살 무늬와 글자 */
export function manhole(size = 256) {
  const c = canvas(size);
  const g = ctx2d(c);
  const m = size / 2;
  g.fillStyle = '#2a2a2c';
  g.beginPath();
  g.arc(m, m, m, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#4a4a4e';
  g.lineWidth = size * 0.02;
  for (const r of [0.94, 0.72, 0.5]) {
    g.beginPath();
    g.arc(m, m, m * r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * m * 0.52, m + Math.sin(a) * m * 0.52);
    g.lineTo(m + Math.cos(a) * m * 0.7, m + Math.sin(a) * m * 0.7);
    g.stroke();
  }
  g.fillStyle = '#56565a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${size * 0.12}px sans-serif`;
  g.fillText('오수', m, m);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 배수로 쇠살(길이 방향으로 반복) */
export function grate() {
  const c = canvas(64, 64);
  const g = ctx2d(c);
  g.fillStyle = '#0c0c0e';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#3c3c40';
  for (let y = 0; y < 64; y += 16) g.fillRect(4, y + 3, 56, 9);
  g.fillStyle = '#2a2a2e';
  g.fillRect(0, 0, 4, 64);
  g.fillRect(60, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
