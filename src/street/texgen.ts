// 거리 재질 8장(포석·원형 포석·벽돌·콘크리트·코르텐·돌담·나무·껍질)의 픽셀을 계산한다(#98).
// DOM·three를 쓰지 않는 순수 계산이라 Web Worker(texture.worker.ts)에서 나란히 돌리고, Worker를 못 쓰면 메인 스레드에서 돈다.
// 결과는 색(sRGB)·노멀(높이에서 계산)·거칠기 바이트로, textures.ts가 그대로 GPU에 올린다.
// 고정 시드라 어디서 돌려도 같은 그림이 나온다.
import { rng } from './layout';

// ── 잡음 ─────────────────────────────────────────────────────
/** 주기 p로 반복되는 값 잡음 */
export function valueNoise(seed: number, p: number) {
  const r = rng(seed);
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = r();
  // 보통 첫 주기 안에 있다. 경계를 넘을 때만 나머지를 구하고, 이웃은 한 칸씩 옮긴다.
  const wrap = (i: number) => i >= 0 && i < p ? i : ((i % p) + p) % p;
  return (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const fx = x - xi,
      fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy);
    const x0 = wrap(xi), x1 = x0 + 1 === p ? 0 : x0 + 1;
    const y0 = wrap(yi) * p, y1 = y0 + p === g.length ? 0 : y0 + p;
    const a = g[y0 + x0], b = g[y0 + x1], c = g[y1 + x0], d = g[y1 + x1];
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

// ── 픽셀 만들기 ──────────────────────────────────────────────
/** 한 장의 PBR 픽셀(색·노멀 RGBA, 거칠기 RG, 위에서 아래로) */
export interface PixelSet {
  w: number;
  h: number;
  color: Uint8ClampedArray<ArrayBuffer>;
  normal: Uint8ClampedArray<ArrayBuffer>;
  rough: Uint8ClampedArray<ArrayBuffer>;
}
/** 높이(0..1) → 노멀 맵 픽셀(반복 경계 포함) */
function normalPixels(hgt: Float32Array, w: number, h: number, strength: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = y * w, above = y === 0 ? (h - 1) * w : row - w, below = y === h - 1 ? 0 : row + w;
    for (let x = 0; x < w; x++) {
      const dx = (hgt[row + (x === w - 1 ? 0 : x + 1)] - hgt[row + (x === 0 ? w - 1 : x - 1)]) * strength;
      const dy = (hgt[below + x] - hgt[above + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      data[i + 2] = (1 / l) * 0.5 * 255 + 127.5;
      data[i + 3] = 255;
    }
  }
  return data;
}
/** 픽셀마다 색·높이·거칠기를 정하는 함수로 PBR 픽셀 세 장을 만든다 */
function paintPixels(w: number, h: number, strength: number, fn: (u: number, v: number, x: number, y: number) => [number, number, number, number, number]): PixelSet {
  const color = new Uint8ClampedArray(w * h * 4),
    rough = new Uint8ClampedArray(w * h * 2);
  const hgt = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [R, G, B, ht, ro] = fn(x / w, y / h, x, y);
      const i = (y * w + x) * 4;
      color[i] = R;
      color[i + 1] = G;
      color[i + 2] = B;
      color[i + 3] = 255;
      // MeshStandardMaterial은 거칠기의 녹색 채널만 읽는다.
      rough[(y * w + x) * 2 + 1] = ro * 255;
      hgt[y * w + x] = ht;
    }
  return { w, h, color, normal: normalPixels(hgt, w, h, strength), rough };
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const hex = (s: string): [number, number, number] => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const lerp3 = (a: number[], b: number[], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ── 붉은 벽돌(창고) ─────────────────────────────────────────
/** 한 장이 가로 0.9m × 세로 0.9m: 벽돌 4장 × 12켜 */
export function brick(size = 512): PixelSet {
  const cols = 4,
    rows = 12;
  const r = rng(7);
  const tone = Array.from({ length: cols * rows * 2 }, () => [r(), r(), r()]);
  const n = fbm(3, 8, 5),
    grit = fbm(5, 64, 2),
    streak = fbm(9, 2, 3);
  const palette = [hex('#7a3424'), hex('#93452e'), hex('#a65a3c'), hex('#6a2c22'), hex('#8c5a46')];
  return paintPixels(size, size, 2.6, (u, v) => {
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
    const grain = grit(u, v);
    const chip = grain * 0.6 + n(u * 3, v * 3) * 0.4;
    const inBrick = Math.min(edge, edgeY) > 1 - chip * 0.5;
    const t = tone[(((row % rows) * cols + (((col % cols) + cols) % cols)) % tone.length)];
    const base = palette[Math.floor(t[0] * palette.length)];
    if (!inBrick) {
      const m = 120 + grit(u * 2, v * 2) * 40;
      return [m * 0.92, m * 0.86, m * 0.78, 0.05 + grain * 0.05, 0.95];
    }
    const noise = n(u, v);
    const shade = 0.78 + t[1] * 0.32 + (noise - 0.5) * 0.35 + (grit(u * 4, v * 4) - 0.5) * 0.25;
    const soot = sat((streak(u, v * 0.3) - 0.45) * 2.2) * 0.35;
    const k = shade * (1 - soot);
    const burn = t[2] > 0.82 ? 0.72 : 1;
    return [base[0] * k * burn, base[1] * k * burn, base[2] * k * burn, 0.55 + grain * 0.3 + noise * 0.15, 0.82 + grain * 0.15];
  });
}

// ── 노출 콘크리트(송판 무늬, 폼타이 구멍) ──────────────────────
/** 한 장이 가로 2.4m × 세로 1.2m: 거푸집 한 판 */
export function concrete(w = 512): PixelSet {
  const h = w / 2;
  const n = fbm(21, 6, 5),
    fine = fbm(22, 96, 2),
    board = fbm(23, 3, 2);
  const dark = hex('#8e8b86'), light = hex('#b8b3ab');
  return paintPixels(w, h, 1.6, (u, v) => {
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
    const c = lerp3(dark, light, sat(k));
    return [c[0] * (0.8 + k * 0.3), c[1] * (0.8 + k * 0.3), c[2] * (0.8 + k * 0.3), hole ? 0.1 : 0.5 + grain * 2 + seam * 4 + (fine(u, v) - 0.5) * 0.1, 0.88];
  });
}

// ── 내후성 강판(녹) ──────────────────────────────────────────
/** 한 장이 가로 1.5m × 세로 3m: 판 하나 */
export function corten(w = 384): PixelSet {
  const h = w * 2;
  const n = fbm(31, 4, 5),
    spot = fbm(32, 24, 3),
    drip = fbm(33, 12, 2);
  const deep = hex('#4a2212'), mid = hex('#8a4420'), hot = hex('#b8662e'), rust = hex('#32180e');
  return paintPixels(w, h, 2.2, (u, v) => {
    const seam = Math.min(u, 1 - u) < 0.008 ? 1 : 0;
    const flow = sat((drip(u * 2, v * 0.6) - 0.55) * 2.5) * sat(v * 1.6) * 0.5;
    const dots = spot(u, v);
    const k = n(u, v) * 0.45 + dots * 0.55;
    let c = k < 0.5 ? lerp3(deep, mid, k * 2) : lerp3(mid, hot, (k - 0.5) * 2);
    c = lerp3(c, rust, flow * 0.5);
    const hseam = Math.min(v, 1 - v) < 0.004;
    if (seam || hseam) c = lerp3(c, [24, 12, 7], 0.75);
    return [c[0], c[1], c[2], 0.5 + (dots - 0.5) * 0.25 - seam * 0.2, 0.7 + dots * 0.25];
  });
}

// ── 돌 포장(화강석, 길이 다른 판석을 엇갈려) ─────────────────────
/** 한 장이 2.4m × 2.4m */
export function pavers(size = 1024, seed = 41): PixelSet {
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
  return paintPixels(size, size, 3.2, (u, v) => {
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
    const dots = speck(u, v);
    const g = 0.42 + t * 0.2 + (n(u, v) - 0.5) * 0.16 + (dots - 0.5) * 0.22;
    const warm = (wear(u, v) - 0.5) * 0.06;
    const base = 150 * g * 1.25;
    return [base * (1 + warm), base * (0.99 + warm * 0.5), base * 1.02, 0.4 + bevel * 0.5 + (dots - 0.5) * 0.08, 0.55 + dots * 0.25 + (1 - bevel) * 0.2];
  });
}

/** 조각을 둘러싼 동심원 포장(원판 텍스처, 반지름 1 = 가장자리) */
export function ringPavers(size = 1024): PixelSet {
  const r = rng(51);
  const rings = 7;
  const segs = Array.from({ length: rings }, (_, i) => 10 + i * 7);
  const tones = Array.from({ length: 600 }, () => r());
  const speck = fbm(52, 160, 2),
    n = fbm(53, 5, 3);
  return paintPixels(size, size, 3, (u, v) => {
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
    const dots = speck(u, v);
    const g = 0.44 + t * 0.2 + (n(u, v) - 0.5) * 0.12 + (dots - 0.5) * 0.2;
    const base = 150 * g * 1.25;
    return [base, base * 0.99, base * 1.01, 0.4 + sat(joint / 0.08) * 0.5, 0.5 + dots * 0.3];
  });
}

// ── 쌓은 돌(화단 벽) ─────────────────────────────────────────
/** 한 장이 1m × 0.5m */
export function stoneWall(w = 512): PixelSet {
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
  return paintPixels(w, h, 4, (u, v) => {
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
export function wood(size = 512): PixelSet {
  const n = fbm(71, 3, 4),
    grain = fbm(72, 2, 3);
  const r = rng(73);
  const tones = Array.from({ length: 20 }, () => r());
  const dark = hex('#5a3720'), light = hex('#a0693e');
  return paintPixels(size, size, 1.8, (u, v) => {
    const b = Math.floor(v * 7),
      fv = v * 7 - b;
    const gap = Math.min(fv, 1 - fv) < 0.05;
    const t = tones[b];
    const line = Math.sin((u * 30 + grain(u * 0.5 + t, v * 7) * 6) * Math.PI * 2) * 0.5 + 0.5;
    const k = 0.55 + t * 0.25 + line * 0.12 + (n(u, v) - 0.5) * 0.2;
    if (gap) return [20, 14, 10, 0, 1];
    const c = lerp3(dark, light, sat(k));
    return [c[0], c[1], c[2], 0.6 + line * 0.15, 0.7];
  });
}

// ── 나무껍질 ─────────────────────────────────────────────────
export function bark(size = 256): PixelSet {
  const n = fbm(81, 4, 4),
    fis = fbm(82, 6, 3);
  const dark = hex('#2a2018'), light = hex('#6e5c48');
  return paintPixels(size, size, 3.5, (u, v) => {
    const f = Math.abs(Math.sin((u * 7 + fis(u, v * 0.3) * 2.5) * Math.PI));
    const deep = Math.pow(f, 0.35);
    const k = 0.35 + deep * 0.4 + (n(u, v) - 0.5) * 0.25;
    const c = lerp3(dark, light, sat(k));
    return [c[0], c[1], c[2], deep, 0.92];
  });
}


/** 거리 재질 이름 → 픽셀 계산(크기는 world.ts가 품질에 맞춰 준다) */
export const GEN = { pavers, ring: ringPavers, brick, concrete, corten, stone: stoneWall, wood, bark } satisfies Record<string, (size: number) => PixelSet>;
export type GenName = keyof typeof GEN;
