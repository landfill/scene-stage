// 거리 그림: 해 진 뒤 저녁의 하늘을 붓질로 그린다.
// 브라우저 캔버스에서 돌아가는 화가 코드다. scripts/paint-street.mjs가 헤드리스 브라우저에서 실행해
// public/street/ 에 그림(sky), 붓질 흐름 지도(flow), 표면 붓질 무늬(strokes)를 남긴다.
//
// 그리는 순서(코스에서 디테일로)
//   1. 기준 색 지도: 고도별 하늘색, 거리 끝 노을, 낮은 띠구름, 초승달 무리, 먼 도시 실루엣
//   2. 흐름: 저녁 바람처럼 거의 수평으로 흐르고, 달 둘레에서만 살짝 감긴다
//   3. 붓질: 큰 붓 → 작은 붓. 작은 붓은 앞 단계와 기준 색이 어긋난 곳에만 얹는다
//   4. 마지막 점: 별, 먼 도시의 불빛
(() => {
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  /** 그림이 덮는 고도(도). 아래 끝은 지평선 밑, 위 끝 너머는 셰이더가 천정색으로 잇는다. */
  const EL_MIN = -6;
  const EL_MAX = 62;

  // ── 재료 ─────────────────────────────────────────────────
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeNoise(seed) {
    const r = rng(seed);
    const perm = new Uint8Array(512);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const val = new Float32Array(256).map(() => r());
    const fade = (t) => t * t * (3 - 2 * t);
    const n2 = (x, y) => {
      const xi = Math.floor(x),
        yi = Math.floor(y);
      const xf = x - xi,
        yf = y - yi;
      const a = val[perm[(xi & 255) + perm[yi & 255]]],
        b = val[perm[((xi + 1) & 255) + perm[yi & 255]]],
        c = val[perm[(xi & 255) + perm[(yi + 1) & 255]]],
        d = val[perm[((xi + 1) & 255) + perm[(yi + 1) & 255]]];
      const u = fade(xf),
        v = fade(yf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    return (x, y, oct = 4) => {
      let s = 0,
        amp = 0.5,
        f = 1,
        norm = 0;
      for (let i = 0; i < oct; i++) {
        s += amp * n2(x * f, y * f);
        norm += amp;
        amp *= 0.5;
        f *= 2.03;
      }
      return s / norm;
    };
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  function ramp(stops, x) {
    if (x <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      if (x <= stops[i][0]) {
        const [x0, c0] = stops[i - 1],
          [x1, c1] = stops[i];
        return mix(c0, c1, smooth(0, 1, (x - x0) / (x1 - x0)));
      }
    }
    return stops[stops.length - 1][1];
  }
  function rgb2hsl([r, g, b]) {
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn;
    const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hsl2rgb([h, s, l]) {
    if (!s) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
      p = 2 * l - q;
    const f = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  }
  const css = (c, a = 1) => `rgba(${Math.round(clamp(c[0]) * 255)},${Math.round(clamp(c[1]) * 255)},${Math.round(clamp(c[2]) * 255)},${a})`;

  // ── 팔레트: 푸른 시간(해 진 뒤 20분) ──────────────────────
  const SKY = [
    [-6, hex('#2c2f5c')],
    [0, hex('#6f8fb8')],
    [3, hex('#6b9cbc')],
    [9, hex('#5689b8')],
    [20, hex('#3f66ad')],
    [34, hex('#30499a')],
    [48, hex('#25367d')],
    [62, hex('#1b2766')],
  ];
  const GLOW = [
    [0, hex('#6f8fb8')],
    [0.16, hex('#8c88c4')],
    [0.36, hex('#d18c98')],
    [0.58, hex('#f0a77a')],
    [0.8, hex('#f9cd8f')],
    [1, hex('#fde7b8')],
  ];
  const MOON = { az: -0.6, el: 17.5, r: 1.55 };

  // ── 1. 기준 색 지도 ───────────────────────────────────────
  function field(seed) {
    const fbm = makeNoise(seed);
    const fbm2 = makeNoise(seed + 11);
    const R = rng(seed + 3);
    // 먼 도시 실루엣: 거리 끝(방위 0) 너머로 보인다. 블록 높이를 미리 정해 둔다.
    const blocks = [];
    for (let az = -Math.PI; az < Math.PI; ) {
      const w = 0.012 + R() * 0.03;
      const near = Math.exp(-((az / 0.7) ** 2));
      blocks.push({ a: az, b: az + w, h: 0.5 + R() * (1.2 + 1.4 * near), roof: R() < 0.25 ? 'gable' : 'flat' });
      az += w;
    }
    const landmarks = [
      { az: 0.16, h: 3.4, w: 0.045, kind: 'dome' },
      { az: -0.1, h: 5.2, w: 0.006, kind: 'spire' },
      { az: 0.33, h: 3.0, w: 0.008, kind: 'spire' },
      { az: -0.27, h: 2.6, w: 0.05, kind: 'dome' },
    ];
    function skyline(az) {
      let h = 0;
      for (const b of blocks) if (az >= b.a && az < b.b) {
        h = b.h;
        if (b.roof === 'gable') h -= Math.abs((az - (b.a + b.b) / 2) / (b.b - b.a)) * 0.9;
        break;
      }
      for (const l of landmarks) {
        const d = Math.abs(az - l.az);
        if (l.kind === 'dome' && d < l.w) h = Math.max(h, l.h * 0.62 + l.h * 0.38 * Math.sqrt(1 - (d / l.w) ** 2));
        if (l.kind === 'spire' && d < l.w * 4) h = Math.max(h, l.h * (1 - d / (l.w * 4)) + 1.2);
      }
      // 나무 덩어리
      h = Math.max(h, 0.6 + 1.3 * smooth(0.55, 0.8, fbm2(az * 22, 3.1, 3)));
      return h;
    }

    function at(az, el) {
      const cosEl = Math.cos(el * DEG);
      // 고도별 하늘
      let c = ramp(SKY, el);
      // 등 뒤(방위 ±π)는 조금 더 깊고 보랏빛
      const back = smooth(1.2, 2.9, Math.abs(az));
      c = mix(c, mix(c, hex('#23255a'), 0.55), back * smooth(-2, 30, el));
      // 거리 끝의 노을
      const g = Math.exp(-((az / 0.62) ** 2)) * Math.exp(-Math.max(el + 1, 0) / 10.5);
      c = mix(c, ramp(GLOW, g), smooth(0.03, 0.55, g));
      // 넓게 번진 온기
      const w2 = Math.exp(-((az / 1.7) ** 2)) * Math.exp(-Math.max(el, 0) / 5) * 0.35;
      c = mix(c, hex('#c79aa6'), w2);
      // 낮은 띠구름
      const band = smooth(2.5, 6.5, el) * (1 - smooth(15, 28, el));
      const cn = fbm(az * 3.1 + 4.2, el * 0.42 + 1.3, 5);
      const d = smooth(0.55, 0.7, cn) * band;
      if (d > 0) {
        const lit = Math.exp(-((az / 0.95) ** 2));
        const hl = smooth(0.35, 0.75, fbm2(az * 6.2, el * 0.8, 3));
        const cool = mix(hex('#41478c'), hex('#7a7fbe'), hl);
        const warm = mix(hex('#b8768f'), hex('#ffcf9e'), hl);
        c = mix(c, mix(cool, warm, lit), d * 0.92);
      }
      // 높은 곳의 엷은 새털구름
      const hi = smooth(0.6, 0.78, fbm(az * 1.4 + 9, el * 0.09, 4)) * smooth(26, 36, el) * 0.35;
      c = mix(c, hex('#5d78c2'), hi);
      // 달 무리와 초승달
      const dx = (az - MOON.az) * cosEl / DEG,
        dy = el - MOON.el;
      const r = Math.hypot(dx, dy);
      const halo = Math.exp(-((r / 7.5) ** 2)) * 0.5 + Math.exp(-((r / 2.8) ** 2)) * 0.55;
      c = mix(c, hex('#efe2b6'), clamp(halo * 0.75));
      const inDisk = r < MOON.r;
      const r2 = Math.hypot(dx - 0.62, dy - 0.38);
      if (inDisk && r2 > MOON.r * 0.9) c = hex('#fff3cc');
      // 먼 도시
      if (el < 4.5) {
        const h = skyline(az);
        if (el < h) {
          const haze = mix(hex('#2f3868'), hex('#8a6f9f'), Math.exp(-((az / 0.55) ** 2)));
          const depth = smooth(h, h - 2.5, el);
          c = mix(haze, mix(haze, hex('#1f2350'), 0.45), depth);
        }
      }
      return c;
    }
    return { at, skyline };
  }

  // ── 2. 흐름 ───────────────────────────────────────────────
  function flowField(seed) {
    const fbm = makeNoise(seed + 29);
    return (az, el) => {
      const cosEl = Math.cos(el * DEG);
      const hiAmp = 1 + smooth(30, 55, el) * 0.5;
      let th = (0.16 * Math.sin(az * 3.2 + el * 0.13) + 0.5 * (fbm(az * 1.7, el * 0.055 + 3, 4) - 0.5)) * hiAmp;
      const band = smooth(2.5, 6.5, el) * (1 - smooth(15, 28, el));
      th *= 1 - 0.6 * band;
      const g = Math.exp(-((az / 0.62) ** 2)) * Math.exp(-Math.max(el + 1, 0) / 10.5);
      th *= 1 - smooth(0.1, 0.6, g);
      // 달 둘레에서만 살짝 감긴다(화면 좌표: y가 아래로)
      const dx = (az - MOON.az) * cosEl / DEG,
        dy = -(el - MOON.el);
      const r = Math.hypot(dx, dy);
      const sw = Math.exp(-((r / 6) ** 2)) * smooth(MOON.r * 1.1, MOON.r * 2.2, r);
      if (sw > 0.001) {
        const tang = Math.atan2(dy, dx) + Math.PI / 2;
        // 각도 보간
        let dth = tang - th;
        dth = Math.atan2(Math.sin(dth), Math.cos(dth));
        th += dth * sw * 0.8;
      }
      return th;
    };
  }

  // ── 3. 붓질 ───────────────────────────────────────────────
  function stroke(ctx, r, x, y, size, len, color, angleAt, { wrapW = 0 } = {}) {
    // 흐름을 따라 세 걸음 나아가는 휜 붓질. 몸통 위에 가는 붓털 자국을 겹친다.
    const pts = [[x, y]];
    let px = x,
      py = y;
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const th = angleAt(px, py);
      px += Math.cos(th) * (len / steps);
      py += Math.sin(th) * (len / steps);
      pts.push([px, py]);
    }
    const back = [[x, y]];
    // 뒤쪽으로도 조금: 붓이 가운데에서 시작한 것처럼
    {
      const th = angleAt(x, y);
      back[0] = [x - Math.cos(th) * len * 0.25, y - Math.sin(th) * len * 0.25];
    }
    const path = [back[0], ...pts];
    const draw = (ox) => {
      const trace = (w, off, col, alpha) => {
        ctx.beginPath();
        const nx = (i) => {
          const a = path[Math.max(0, i - 1)],
            b = path[Math.min(path.length - 1, i + 1)];
          const dx = b[0] - a[0],
            dy = b[1] - a[1];
          const l = Math.hypot(dx, dy) || 1;
          return [-dy / l, dx / l];
        };
        const p0 = path[0],
          n0 = nx(0);
        ctx.moveTo(p0[0] + ox + n0[0] * off, p0[1] + n0[1] * off);
        for (let i = 1; i < path.length - 1; i++) {
          const n = nx(i),
            nn = nx(i + 1);
          const a = path[i],
            b = path[i + 1];
          const mx = (a[0] + b[0]) / 2 + ((n[0] + nn[0]) / 2) * off,
            my = (a[1] + b[1]) / 2 + ((n[1] + nn[1]) / 2) * off;
          ctx.quadraticCurveTo(a[0] + ox + n[0] * off, a[1] + n[1] * off, mx + ox, my);
        }
        const pl = path[path.length - 1],
          nl = nx(path.length - 1);
        ctx.lineTo(pl[0] + ox + nl[0] * off, pl[1] + nl[1] * off);
        ctx.lineWidth = w;
        ctx.strokeStyle = css(col, alpha);
        ctx.stroke();
      };
      trace(size, 0, color, 0.92);
      // 붓털: 밝고 어두운 가는 줄
      const hsl = rgb2hsl(color);
      for (let k = 0; k < 3; k++) {
        const off = (r() - 0.5) * size * 0.7;
        const shade = hsl2rgb([hsl[0] + (r() - 0.5) * 0.02, clamp(hsl[1] + (r() - 0.5) * 0.15), clamp(hsl[2] + (r() < 0.5 ? -1 : 1) * (0.04 + r() * 0.07))]);
        trace(Math.max(0.8, size * (0.12 + r() * 0.12)), off, shade, 0.45);
      }
    };
    draw(0);
    if (wrapW) {
      if (x < size * 4 + len) draw(wrapW);
      if (x > wrapW - size * 4 - len) draw(-wrapW);
    }
  }

  function jitter(r, c, amt = 1) {
    const [h, s, l] = rgb2hsl(c);
    // 부서진 색: 가끔 이웃 색조를 섞는다
    const fleck = r() < 0.03 ? (r() < 0.5 ? -0.04 : 0.04) : 0;
    return hsl2rgb([h + ((r() - 0.5) * 0.03 + fleck) * amt, clamp(s + (r() - 0.5) * 0.14 * amt), clamp(l + (r() - 0.5) * 0.085 * amt)]);
  }

  /** 초승달과 무리: 붓질이 다 끝난 뒤 그린다. 무리는 과녁처럼 보이지 않게 반지름을 흩뿌린 짧은 호로 옅게. */
  function paintMoon(ctx, r, cx, cy, rad, k) {
    for (let i = 0; i < 70; i++) {
      const rr = rad * (1.4 + Math.pow(r(), 1.6) * 4.2);
      const a0 = r() * TAU;
      const span = 0.18 + r() * 0.35;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a0 + span);
      ctx.lineWidth = rad * (0.18 + r() * 0.22);
      const near = 1 - (rr / rad - 1.4) / 4.2;
      ctx.strokeStyle = css(jitter(r, mix(hex('#c9d3ea'), hex('#fbefc4'), near), 0.5), 0.07 + near * 0.16);
      ctx.stroke();
    }
    // 초승달: 두 원의 차로 모양을 잡고 그 위에 호 붓질
    const ox = rad * 0.46,
      oy = -rad * 0.3;
    ctx.save();
    // 바깥 원 안이면서 안쪽 원 밖인 곳만
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, TAU);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(cx - rad * 2, cy - rad * 2, rad * 4, rad * 4);
    ctx.arc(cx + ox, cy + oy, rad * 0.9, 0, TAU);
    ctx.clip('evenodd');
    ctx.fillStyle = css(hex('#fff0c4'), 0.95);
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + Math.atan2(oy, ox) + (r() - 0.5) * 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * (0.78 + r() * 0.2), a - 0.3, a + 0.3);
      ctx.lineWidth = rad * (0.12 + r() * 0.14);
      ctx.strokeStyle = css(jitter(r, r() < 0.5 ? hex('#fffbe8') : hex('#f6dfa4'), 0.4), 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  function paintStar(ctx, r, x, y, k, bright) {
    const col = r() < 0.7 ? hex('#fff1b8') : hex('#e6eeff');
    if (bright) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 14 * k);
      rg.addColorStop(0, css(col, 0.4));
      rg.addColorStop(1, css(col, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(x - 14 * k, y - 14 * k, 28 * k, 28 * k);
    }
    // 점 하나에 짧은 십자 붓질
    const a = r() * 0.6;
    for (let j = 0; j < (bright ? 4 : 2); j++) {
      const th = a + (j * Math.PI) / (bright ? 4 : 2);
      const l = (bright ? 4.5 : 2.6) * k * (0.7 + r() * 0.5);
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(th) * l, y - Math.sin(th) * l);
      ctx.lineTo(x + Math.cos(th) * l, y + Math.sin(th) * l);
      ctx.lineWidth = (bright ? 1.8 : 1.3) * k;
      ctx.strokeStyle = css(col, 0.75);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, (bright ? 2.4 : 1.5) * k, 0, TAU);
    ctx.fillStyle = css(mix(col, [1, 1, 1], 0.4), 0.95);
    ctx.fill();
  }

  function paintSky({ width = 4096, height = 1024, seed = 7 } = {}) {
    const W = width,
      H = height;
    const k = W / 4096;
    const F = field(seed);
    const flow = flowField(seed);
    const R = rng(seed + 101);
    const toAz = (x) => (x / W - 0.5) * TAU;
    const toEl = (y) => EL_MAX - (y / H) * (EL_MAX - EL_MIN);

    // 기준 색(반 해상도로 계산해 쌍선형으로 읽는다)
    const RW = W >> 1,
      RH = H >> 1;
    const ref = new Float32Array(RW * RH * 3);
    for (let y = 0; y < RH; y++) {
      const el = toEl((y + 0.5) * 2);
      for (let x = 0; x < RW; x++) {
        const c = F.at(toAz((x + 0.5) * 2), el);
        const i = (y * RW + x) * 3;
        ref[i] = c[0];
        ref[i + 1] = c[1];
        ref[i + 2] = c[2];
      }
    }
    const refAt = (x, y) => {
      const fx = clamp(x / 2 - 0.5, 0, RW - 1.001),
        fy = clamp(y / 2 - 0.5, 0, RH - 1.001);
      const x0 = Math.floor(fx),
        y0 = Math.floor(fy);
      const tx = fx - x0,
        ty = fy - y0;
      const o = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const a = ref[(y0 * RW + x0) * 3 + c],
          b = ref[(y0 * RW + x0 + 1) * 3 + c],
          d = ref[((y0 + 1) * RW + x0) * 3 + c],
          e = ref[((y0 + 1) * RW + x0 + 1) * 3 + c];
        o[c] = (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
      }
      return o;
    };
    // 달과 도시 실루엣 가장자리는 정밀하게
    const exactAt = (x, y) => F.at(toAz(x), toEl(y));
    const angleAt = (x, y) => flow(toAz(x), toEl(y));

    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 밑칠
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    for (let i = 0; i <= 10; i++) grad.addColorStop(i / 10, css(refAt(W / 2 + W * 0.3, (i / 10) * H)));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const layers = [
      { size: 30 * k, len: [2.2, 4.2], spacing: 0.8, all: true },
      { size: 16 * k, len: [2.0, 4.0], spacing: 0.8, thresh: 0.035, keep: 0.35 },
      { size: 8.5 * k, len: [1.8, 3.6], spacing: 0.85, thresh: 0.045, keep: 0.12 },
      { size: 4.2 * k, len: [1.5, 3.0], spacing: 0.9, thresh: 0.07, keep: 0.0 },
    ];
    for (const L of layers) {
      const step = L.size * L.spacing;
      const pts = [];
      for (let y = -step; y < H + step; y += step) for (let x = 0; x < W; x += step) pts.push([x + (R() - 0.5) * step, y + (R() - 0.5) * step]);
      for (let i = pts.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [pts[i], pts[j]] = [pts[j], pts[i]];
      }
      let img = null;
      if (!L.all) img = ctx.getImageData(0, 0, W, H).data;
      for (const [x, y] of pts) {
        const yy = clamp(y, 0, H - 1),
          xx = clamp(x, 0, W - 1);
        const el = toEl(yy);
        // 높은 하늘은 길고 고요한 붓질, 지평선 가까이는 짧고 잘게
        const calm = smooth(18, 48, el);
        const exact = L.size < 10 * k;
        const want = exact ? exactAt(xx, yy) : refAt(xx, yy);
        if (img) {
          // 지금 캔버스와 기준 색의 차이
          const i = (Math.floor(yy) * W + Math.floor(xx)) * 4;
          const err = (Math.abs(img[i] / 255 - want[0]) + Math.abs(img[i + 1] / 255 - want[1]) + Math.abs(img[i + 2] / 255 - want[2])) / 3;
          if (err < L.thresh * (1 + calm * 0.8) && R() > L.keep * (1 - calm * 0.7)) continue;
        }
        const len = L.size * (L.len[0] + R() * (L.len[1] - L.len[0])) * (1 + calm * 0.7);
        const amt = (L.size > 20 * k ? 0.7 : 1) * (1 - calm * 0.45);
        stroke(ctx, R, x, y, L.size * (0.65 + R() * 0.6), len, jitter(R, want, amt), angleAt, { wrapW: W });
      }
    }

    // ── 4. 달, 별, 먼 불빛 ──
    const S = rng(seed + 202);
    paintMoon(ctx, S, (MOON.az / TAU + 0.5) * W, ((EL_MAX - MOON.el) / (EL_MAX - EL_MIN)) * H, (MOON.r / (EL_MAX - EL_MIN)) * H, k);
    for (let i = 0; i < 150; i++) {
      const el = 12 + Math.pow(S(), 0.7) * 48;
      const az = (S() - 0.5) * TAU;
      const g = Math.exp(-((az / 0.62) ** 2)) * Math.exp(-Math.max(el + 1, 0) / 10.5);
      const dm = Math.hypot((az - MOON.az) * Math.cos(el * DEG) / DEG, el - MOON.el);
      if (g > 0.12 || dm < 9) continue;
      paintStar(ctx, S, (az / TAU + 0.5) * W, ((EL_MAX - el) / (EL_MAX - EL_MIN)) * H, k, S() < 0.18);
    }
    // 먼 도시의 불빛
    for (let i = 0; i < 900; i++) {
      const az = (S() - 0.5) * 2.4;
      const sh = F.skyline(az);
      const el = -1 + S() * (sh + 0.6);
      if (el > sh - 0.25) continue;
      const x = (az / TAU + 0.5) * W,
        y = ((EL_MAX - el) / (EL_MAX - EL_MIN)) * H;
      ctx.fillStyle = css(S() < 0.8 ? hex('#ffd27a') : hex('#ffe9c4'), 0.55 + S() * 0.4);
      ctx.fillRect(x, y, (1.2 + S() * 1.4) * k, (1.2 + S()) * k);
    }
    return cv;
  }

  function flowMap({ width = 512, height = 128, seed = 7 } = {}) {
    const flow = flowField(seed);
    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      const el = EL_MAX - ((y + 0.5) / height) * (EL_MAX - EL_MIN);
      for (let x = 0; x < width; x++) {
        const th = flow(((x + 0.5) / width - 0.5) * TAU, el);
        const i = (y * width + x) * 4;
        // 텍스처 좌표(v가 위로)에 맞춰 y를 뒤집는다
        img.data[i] = Math.round((0.5 + 0.5 * Math.cos(th)) * 255);
        img.data[i + 1] = Math.round((0.5 - 0.5 * Math.sin(th)) * 255);
        img.data[i + 2] = 128;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /** 표면 붓질 무늬(타일): R 가로 붓질(길·지붕), G 세로 붓질(벽), B 짧은 점묘(나무·덤불) */
  function surfaceStrokes({ size = 512, seed = 7 } = {}) {
    const S = size;
    const chan = (kind, sd) => {
      const r = rng(sd);
      const cv = document.createElement('canvas');
      cv.width = cv.height = S;
      const ctx = cv.getContext('2d');
      ctx.lineCap = 'round';
      ctx.fillStyle = 'rgb(128,128,128)';
      ctx.fillRect(0, 0, S, S);
      const passes = [
        { n: 520, w: [10, 18], l: [40, 90], a: 0.55 },
        { n: 1100, w: [5, 9], l: [24, 54], a: 0.6 },
        { n: 1400, w: [2, 4], l: [12, 30], a: 0.5 },
      ];
      for (const p of passes) {
        for (let i = 0; i < p.n; i++) {
          const x = r() * S,
            y = r() * S;
          const base = kind === 'h' ? 0 : kind === 'v' ? Math.PI / 2 : r() * Math.PI;
          const th = base + (r() - 0.5) * (kind === 'd' ? 1 : 0.32);
          const len = (p.l[0] + r() * (p.l[1] - p.l[0])) * (kind === 'd' ? 0.45 : 1);
          const w = p.w[0] + r() * (p.w[1] - p.w[0]);
          const g = 128 + (r() - 0.5) * 120 + (r() < 0.08 ? 50 : 0);
          const bend = (r() - 0.5) * 0.25;
          for (const ox of [-S, 0, S])
            for (const oy of [-S, 0, S]) {
              const sx = x + ox,
                sy = y + oy;
              if (sx < -len || sx > S + len || sy < -len || sy > S + len) continue;
              ctx.beginPath();
              ctx.moveTo(sx - (Math.cos(th) * len) / 2, sy - (Math.sin(th) * len) / 2);
              ctx.quadraticCurveTo(sx + Math.cos(th + Math.PI / 2) * len * bend, sy + Math.sin(th + Math.PI / 2) * len * bend, sx + (Math.cos(th) * len) / 2, sy + (Math.sin(th) * len) / 2);
              ctx.lineWidth = w;
              ctx.strokeStyle = `rgba(${g | 0},${g | 0},${g | 0},${p.a})`;
              ctx.stroke();
              // 붓털
              ctx.lineWidth = Math.max(1, w * 0.16);
              ctx.strokeStyle = `rgba(${(g + 40) | 0},${(g + 40) | 0},${(g + 40) | 0},0.35)`;
              ctx.stroke();
            }
        }
      }
      return ctx.getImageData(0, 0, S, S).data;
    };
    const h = chan('h', seed + 1),
      v = chan('v', seed + 2),
      d = chan('d', seed + 3);
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S * 4; i += 4) {
      // 32단계로 줄여도 붓질 결은 그대로이고 PNG는 훨씬 작아진다
      img.data[i] = h[i] & 0xf8;
      img.data[i + 1] = v[i] & 0xf8;
      img.data[i + 2] = d[i] & 0xf8;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  window.StreetPainter = { paintSky, flowMap, surfaceStrokes, EL_MIN, EL_MAX, MOON };
})();
