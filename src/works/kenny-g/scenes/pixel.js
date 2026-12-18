// 2D 픽셀 아트 장면 — 부두 위 두 사람의 노을 (코드로 직접 그림)
import * as THREE from 'three';

const W = 320, H = 180;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

const PAL = {
  sunset: { sky: [0x2a1a52, 0x4f2a6a, 0x8a3a74, 0xd0526c, 0xf47a5c, 0xfdae6e, 0xffdc98], sea: [0x2a2050, 0x3a2a64, 0x5a3a74, 0x8a4a7a], sun: 0xfff0b0, hor: 0.64, stars: 0 },
  dusk: { sky: [0x06081c, 0x0c1236, 0x16204e, 0x2a3a76, 0x5a5a96, 0x9a7aa0, 0xd8a0a0], sea: [0x060a1c, 0x0c1634, 0x16264e, 0x2a3a6a], sun: 0xfff0d0, hor: 0.66, stars: 1 },
};

export function createPixel(kind = 'sunset') {
  const P = PAL[kind];
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.78, 1.78, 1, -1, -1, 1);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * W / H, 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  scene.add(plane);
  const img = g.createImageData(W, H);
  const sky = P.sky.map(hex), sea = P.sea.map(hex), sunC = hex(P.sun);
  const HOR = Math.floor(H * P.hor);
  const R = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const stars = Array.from({ length: 70 }, () => ({ x: Math.floor(R() * W), y: Math.floor(R() * HOR * 0.8), p: R() * 6 }));
  const clouds = Array.from({ length: 7 }, (_, i) => ({ x: R() * (W + 120), y: 14 + R() * (HOR * 0.55), w: 36 + R() * 60, h: 3 + R() * 4, s: 1.5 + R() * 3.5 }));
  let acc = 0, last = -1;

  const px = (x, y, c) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255; };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c); };
  const ramp = (arr, v, x, y) => { const f = Math.max(0, Math.min(0.999, v)) * (arr.length - 1); const i = Math.floor(f); const fr = f - i; const th = BAYER[(y & 3) * 4 + (x & 3)] / 16; return arr[Math.min(arr.length - 1, i + (fr > th ? 1 : 0))]; };

  function draw(t, tl, alone) {
    // 하늘
    for (let y = 0; y < HOR; y++) for (let x = 0; x < W; x++) px(x, y, ramp(sky, 1 - y / HOR, x, y));
    // 태양 광휘 + 태양
    const sx = 214, sy = HOR - 5 + Math.sin(t * 0.1) * 0.5;
    for (let y = 0; y < HOR; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - sx) * 0.7, (y - sy)); const gl = Math.max(0, 1 - d / 60);
      if (gl > 0) { const th = BAYER[(y & 3) * 4 + (x & 3)] / 16; if (gl * gl > th * 0.9) px(x, y, ramp(sky, 0.7 + gl * 0.3, x, y)); }
    }
    for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) { if (x * x + y * y <= 15 * 15 && sy + y < HOR) px(sx + x, sy + y, sunC); }
    // 별
    if (P.stars) for (const s of stars) { const tw = Math.sin(t * 2 + s.p); if (tw > -0.4) px(s.x, s.y, tw > 0.6 ? [255, 255, 255] : [190, 200, 255]); }
    // 구름
    for (const c of clouds) {
      const cx = ((c.x + t * c.s) % (W + 120)) - 60;
      for (let j = 0; j < c.h; j++) {
        const rw = c.w * (1 - Math.pow((j - c.h / 2) / (c.h / 2 + 0.3), 2)) * 0.5;
        for (let i = -rw; i <= rw; i++) {
          const lit = j >= c.h - 1;
          px(cx + i, c.y + j, lit ? (P.stars ? [150, 110, 150] : [250, 150, 110]) : (P.stars ? [40, 40, 90] : [110, 60, 110]));
        }
      }
    }
    // 바다
    for (let y = HOR; y < H; y++) {
      const v = (y - HOR) / (H - HOR);
      for (let x = 0; x < W; x++) {
        let c = ramp(sea, 0.15 + v * 0.8, x, y);
        // 태양 반사 길
        const pw = 4 + v * 40;
        const dx = Math.abs(x - sx + Math.sin(y * 0.5 + t * 2.4) * (1 + v * 5));
        if (dx < pw) {
          const th = BAYER[(y & 3) * 4 + (x & 3)] / 16;
          const n = 0.5 + 0.5 * Math.sin(x * 0.9 + y * 1.7 + t * 3.1) * Math.sin(y * 0.8 - t * 2);
          if ((1 - dx / pw) * n * 1.4 > th + 0.12) c = P.stars ? [200, 190, 230] : [255, 220, 150];
        } else if (((x * 3 + y * 7 + Math.floor(t * 3)) % 41 === 0) && v > 0.1) c = sky[sky.length - 2];
        px(x, y, c);
      }
      // 잔물결 라인
      if (y % 9 === 3) for (let x = 0; x < W; x += 2) if (Math.sin(x * 0.2 + y + t * 1.2) > 0.6) px(x, y, ramp(sea, 0.2 + v, x, y + 1));
    }
    // 수평선 얇은 글로우
    for (let x = 0; x < W; x++) px(x, HOR, sky[sky.length - 1]);
    // 부두
    const dk = [18, 10, 26], rim = P.stars ? [90, 80, 130] : [250, 160, 100];
    const dy = H - 54;
    for (let x = 0; x < 192; x++) { px(x, dy, rim); for (let j = 1; j < 4; j++) px(x, dy + j, dk); }
    for (let x = 6; x < 192; x += 16) { for (let y = dy + 4; y < H; y++) { px(x, y, dk); px(x + 1, y, dk); } for (let k = 0; k < 4; k++) px(x - 1 + k % 2, H - 3 - k * 6, [40, 30, 50]); }
    // 가로등
    for (const lx of [40, 150]) {
      for (let y = dy - 26; y < dy; y++) px(lx, y, dk); rect(lx - 2, dy - 30, 5, 3, dk);
      const fl = 0.85 + 0.15 * Math.sin(t * 5 + lx);
      rect(lx - 1, dy - 28, 3, 2, [255, Math.floor(210 * fl), 120]);
      for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) { const d = Math.hypot(a, b); if (d > 3 && d < 9 && BAYER[((dy - 27 + b) & 3) * 4 + ((lx + a) & 3)] / 16 > d / 9) px(lx + a, dy - 27 + b, [255, 190, 110]); }
    }
    // 두 사람 (실루엣, 어깨 맞댐)
    const px0 = 164, py0 = dy - 1;
    const lean = !alone && tl > 2.6 ? 1 : 0, tilt = !alone && tl > 1.9 ? 1 : 0; // 머리가 먼저 기울고, 이어서 어깨가 붙는다 (샷마다 한 번)
    if (!alone) { rect(px0, py0 - 13, 6, 13, dk); rect(px0 + 1, py0 - 18, 4, 4, dk); } // 남자 (혼자일 때는 빈자리)
    rect(px0 + 7 - lean, py0 - 11, 6, 11, dk); rect(px0 + 8 - Math.max(lean, tilt), py0 - 16 + (tilt && lean ? 1 : 0), 4, 4, dk); // 여자
    rect(px0 + 6 - lean, py0 - 17, 2, 9 + 4, [60, 24, 24]); rect(px0 + 11 - lean, py0 - 15, 2, 10, [60, 24, 24]); // 긴 머리
    if (!alone) { for (let i = 0; i < 6; i++) px(px0 + i, py0 - 13, rim); for (let i = 1; i < 5; i++) px(px0 + i, py0 - 18, rim); }
    for (let j = 0; j < 12; j++) px(px0 + 13 - lean, py0 - 16 + j, [180, 80, 60]);
    rect(px0 - 2, py0, 18, 1, dk);
    // 다리 (부두 아래로 늘어뜨림)
    if (!alone) { rect(px0 + 1, py0 + 1, 2, 6, dk); rect(px0 + 4, py0 + 1, 2, 6, dk); } rect(px0 + 8 - lean, py0 + 1, 2, 6, dk); rect(px0 + 11 - lean, py0 + 1, 2, 6, dk);
    // 새
    for (let i = 0; i < 4; i++) {
      const bx = ((t * (6 + i * 1.5) + i * 90) % (W + 40)) - 20, by = 22 + i * 10 + Math.sin(t * 0.8 + i) * 4;
      const f = Math.floor(t * 5 + i) % 2;
      px(bx, by, dk); px(bx - 1, by + (f ? -1 : 1), dk); px(bx - 2, by + (f ? -2 : 1), dk); px(bx + 1, by + (f ? -1 : 1), dk); px(bx + 2, by + (f ? -2 : 1), dk);
    }
    g.putImageData(img, 0, 0);
    tex.needsUpdate = true;
  }

  function update(ctx) {
    const t = ctx.t;
    if (last < 0 || t - last > 0.09 || t < last) { draw(t, ctx.shot ? ctx.shot.local : 0, !!(ctx.shot && ctx.shot.alone)); last = t; }
  }
  function setAspect(a) {
    camera.left = -a; camera.right = a; camera.updateProjectionMatrix();
    const k = Math.max(1, a / (W / H));
    plane.scale.set(k, k, 1);
  }
  return { scene, canvas: cv, camera, update, setAspect, look: { mem: 0.6, bloom: 0.7 }, anchor: new THREE.Vector3() };
}
