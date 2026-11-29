// 복셀 모델 빌더 — 노출 면만 남긴 병합 지오메트리 + 버텍스 AO
import * as THREE from 'three';

export const rng = (seed = 1) => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const OFF = 512;
const key = (x, y, z) => (x + OFF) | ((y + OFF) << 10) | ((z + OFF) << 20);
const hash3 = (x, y, z) => {
  let h = Math.imul(x * 374761393 + y * 668265263 + z * 2147483647, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export const NORMAL = 0, METAL = 1, GLOW = 2;
const _c = new THREE.Color();

const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];
const AO = [0.5, 0.68, 0.85, 1];
const SHADE = [0.86, 0.78, 1.0, 0.62, 0.92, 0.8]; // 면별 정적 음영(방향감)

let SHARED = null;
export function materials() {
  if (SHARED) return SHARED;
  SHARED = {
    lit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.2 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  return SHARED;
}

export class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, color, kind = NORMAL) {
    this.m.set(key(x | 0, y | 0, z | 0), ((color & 0xffffff) | (kind << 24)));
    return this;
  }
  has(x, y, z) { return this.m.has(key(x, y, z)); }
  get(x, y, z) { return this.m.get(key(x, y, z)); }
  del(x, y, z) { this.m.delete(key(x, y, z)); }
  get size() { return this.m.size; }
  box(x0, y0, z0, x1, y1, z1, color, kind = NORMAL) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) this.set(x, y, z, color, kind);
    return this;
  }
  // 색을 함수로 지정 가능한 타원체
  ellipsoid(cx, cy, cz, rx, ry, rz, color, kind = NORMAL, cut = null) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) {
            if (cut && cut(x, y, z)) continue;
            this.set(x, y, z, typeof color === 'function' ? color(x, y, z) : color, kind);
          }
        }
    return this;
  }
  cylY(cx, cz, r, y0, y1, color, kind = NORMAL) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r + 0.25)
          for (let y = y0; y <= y1; y++) this.set(x, y, z, typeof color === 'function' ? color(x, y, z) : color, kind);
    return this;
  }
  line(a, b, color, kind = NORMAL, th = 0) {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]))) || 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = Math.round(a[0] + (b[0] - a[0]) * t), y = Math.round(a[1] + (b[1] - a[1]) * t), z = Math.round(a[2] + (b[2] - a[2]) * t);
      if (th === 0) this.set(x, y, z, color, kind);
      else for (let dx = -th; dx <= th; dx++) for (let dy = -th; dy <= th; dy++) for (let dz = -th; dz <= th; dz++)
        if (dx * dx + dy * dy + dz * dz <= th * th + 0.3) this.set(x + dx, y + dy, z + dz, color, kind);
    }
    return this;
  }
  merge(o, dx = 0, dy = 0, dz = 0) {
    for (const [k, val] of o.m) {
      const x = (k & 1023) - OFF, y = ((k >> 10) & 1023) - OFF, z = ((k >>> 20) & 1023) - OFF;
      this.set(x + dx, y + dy, z + dz, val & 0xffffff, val >>> 24);
    }
    return this;
  }

  // 2배 해상도로 세분화 + 볼록한 모서리 깎기(둥근 형태)
  upsample(k = 2, round = true) {
    const o = new Vox();
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [key0, val] of this.m) {
      const x = (key0 & 1023) - OFF, y = ((key0 >> 10) & 1023) - OFF, z = ((key0 >>> 20) & 1023) - OFF;
      let solid = 0;
      for (const d of dirs) if (this.m.has(key(x + d[0], y + d[1], z + d[2]))) solid++;
      for (let dx = 0; dx < k; dx++) for (let dy = 0; dy < k; dy++) for (let dz = 0; dz < k; dz++) {
        if (round && solid >= 2) {
          const sx = dx === 0 ? -1 : 1, sy = dy === 0 ? -1 : 1, sz = dz === 0 ? -1 : 1;
          if (!this.m.has(key(x + sx, y, z)) && !this.m.has(key(x, y + sy, z)) && !this.m.has(key(x, y, z + sz))) continue;
        }
        o.m.set(key(x * k + dx, y * k + dy, z * k + dz), val);
      }
    }
    return o;
  }

  // 지오메트리 생성 — 조밀 격자(Int32Array)로 이웃 조회, 2패스로 정확한 크기의 버퍼를 채운다
  build({ scale = 0.05, pivot = [0, 0, 0], jitter = 0.05, glow = 2.2, shadows = true, ao = true } = {}) {
    const group = new THREE.Group();
    if (!this.m.size) return group;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (const k of this.m.keys()) {
      const x = (k & 1023) - OFF, y = ((k >> 10) & 1023) - OFF, z = ((k >>> 20) & 1023) - OFF;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const nx = x1 - x0 + 3, ny = y1 - y0 + 3, nz = z1 - z0 + 3, sxy = nx * ny;
    const G = new Int32Array(nx * ny * nz);
    for (const [k, val] of this.m) {
      const x = (k & 1023) - OFF, y = ((k >> 10) & 1023) - OFF, z = ((k >>> 20) & 1023) - OFF;
      G[(x - x0 + 1) + nx * (y - y0 + 1) + sxy * (z - z0 + 1)] = val + 1;
    }
    const str = [1, nx, sxy];
    const F = FACES.map((f) => {
      const ax = (v) => v[0] * str[0] + v[1] * str[1] + v[2] * str[2];
      return { n: f.n, u: f.u, v: f.v, dn: ax(f.n), du: ax(f.u), dv: ax(f.v), pos: f.n[0] + f.n[1] + f.n[2] > 0 ? 1 : 0 };
    });
    const count = [0, 0, 0];
    const total = G.length;
    for (let i = 0; i < total; i++) { const g = G[i]; if (!g) continue; const kind = (g - 1) >>> 24; for (let f = 0; f < 6; f++) if (!G[i + F[f].dn]) count[kind]++; }
    const bufs = count.map((c) => (c ? { p: new Float32Array(c * 18), n: new Float32Array(c * 18), c: new Float32Array(c * 18), o: 0 } : null));
    const CA = [0, 1, 1, 0], CB = [0, 0, 1, 1];
    const aos = [0, 0, 0, 0], P = new Float32Array(12);
    const T1 = [0, 1, 2, 0, 2, 3], T2 = [1, 2, 3, 1, 3, 0];
    let i = 0;
    for (let zz = 0; zz < nz; zz++) for (let yy = 0; yy < ny; yy++) for (let xx = 0; xx < nx; xx++, i++) {
      const g = G[i]; if (!g) continue;
      const val = g - 1, kind = val >>> 24, B = bufs[kind];
      const x = xx + x0 - 1, y = yy + y0 - 1, z = zz + z0 - 1;
      let r = ((val >> 16) & 255) / 255, gg = ((val >> 8) & 255) / 255, b = (val & 255) / 255;
      // sRGB → 선형
      r = r < 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4); gg = gg < 0.04045 ? gg / 12.92 : Math.pow((gg + 0.055) / 1.055, 2.4); b = b < 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);
      if (kind !== GLOW) { const j = 1 + (hash3(x, y, z) - 0.5) * 2 * jitter; r *= j; gg *= j; b *= j; }
      else { r *= glow; gg *= glow; b *= glow; }
      for (let f = 0; f < 6; f++) {
        const Fc = F[f], ni = i + Fc.dn;
        if (G[ni]) continue;
        const ox = x + (Fc.n[0] > 0 ? 1 : 0), oy = y + (Fc.n[1] > 0 ? 1 : 0), oz = z + (Fc.n[2] > 0 ? 1 : 0);
        for (let c = 0; c < 4; c++) {
          const a = CA[c], bb = CB[c];
          if (!ao || kind === GLOW) aos[c] = 3;
          else {
            const su = a ? Fc.du : -Fc.du, sv = bb ? Fc.dv : -Fc.dv;
            const s1 = G[ni + su] ? 1 : 0, s2 = G[ni + sv] ? 1 : 0, cn = G[ni + su + sv] ? 1 : 0;
            aos[c] = (s1 && s2) ? 0 : 3 - (s1 + s2 + cn);
          }
          P[c * 3] = (ox + Fc.u[0] * a + Fc.v[0] * bb - pivot[0]) * scale;
          P[c * 3 + 1] = (oy + Fc.u[1] * a + Fc.v[1] * bb - pivot[1]) * scale;
          P[c * 3 + 2] = (oz + Fc.u[2] * a + Fc.v[2] * bb - pivot[2]) * scale;
        }
        const tri = (aos[0] + aos[2] > aos[1] + aos[3]) ? T1 : T2;
        let o = B.o;
        for (let t = 0; t < 6; t++) {
          const ci = tri[t];
          B.p[o] = P[ci * 3]; B.p[o + 1] = P[ci * 3 + 1]; B.p[o + 2] = P[ci * 3 + 2];
          B.n[o] = Fc.n[0]; B.n[o + 1] = Fc.n[1]; B.n[o + 2] = Fc.n[2];
          const sh = kind === GLOW ? 1 : AO[aos[ci]] * SHADE[f] * 1.1;
          B.c[o] = r * sh; B.c[o + 1] = gg * sh; B.c[o + 2] = b * sh;
          o += 3;
        }
        B.o = o;
      }
    }
    const mats = materials();
    const names = ['lit', 'metal', 'glow'];
    for (let kind = 0; kind < 3; kind++) {
      const B = bufs[kind]; if (!B) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(B.p, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(B.n, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(B.c, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mats[names[kind]]);
      if (kind !== GLOW && shadows) { mesh.castShadow = true; mesh.receiveShadow = true; }
      group.add(mesh);
    }
    return group;
  }
}

export const hex = (r, g, b) => (r << 16) | (g << 8) | b;
export function lerpColor(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return hex(Math.round(ar + (br - ar) * t), Math.round(ag + (bg - ag) * t), Math.round(ab + (bb - ab) * t));
}
