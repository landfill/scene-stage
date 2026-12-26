// 얼굴 형태: 기본 자세(바인드 공간, 미터)의 점을 옮긴다. 뼈대는 그대로 두므로 연주 동작은 변하지 않는다.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const g = (x, y, z, c, r) => Math.exp(-(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2));
export const EYE = [0.0496, 1.5766, 0.0955];
export const FEMALE = {
  eye: 0.81, eyeY: -0.001, head: 0.905, pivot: [0, 1.425, 0.02],
};
// kind: 'skin' | 'eye'(안구: 모양을 유지하며 통째로) | 'hair'
// 깨끗한 안: 각을 덜고 이목구비의 비율만 어른스럽게 정리한다
export const CLEAN = { eye: 0.90, eyeY: -0.0006, head: 0.925, pivot: [0, 1.425, 0.02], jaw: 0.088, hollow: 0.15, cheek: 0.55, ang: 0.45, chin: 0.8, bridge: 0.72, nose: 0.20, ridge: 0.45, long: 1 };
export const FLAT = { eye: 0.98, eyeY: 0, head: 0.93, pivot: [0, 1.425, 0.02], jaw: 0.09, hollow: 0, cheek: 0.15, ang: 0.2, chin: 0.5, bridge: 0.35, nose: 0.34, ridge: 0.15 };
let SET = FEMALE; export const useShape = (k) => { SET = k; };
export function warp(p, out, kind = 'skin', k = SET) {
  let [x, y, z] = p; const s = x < 0 ? -1 : 1; const ax = Math.abs(x);
  const x0 = x, y0 = y, z0 = z;
  const wHead = ss(1.395, 1.455, y);           // 목 아래(어깨·옷)는 건드리지 않는다
  if (wHead > 0 && ax < 0.2) {
    // 눈: 안구는 중심을 두고 고르게 줄이고, 둘레 피부는 따라 줄어들며 눈두덩이 깊어진다
    {
      const cx = s * EYE[0], dx = x - cx, dy = y - EYE[1], dz = z - EYE[2];
      let w;
      if (kind === 'eye') w = 1;
      else { const d = Math.hypot(dx, dy * 1.05); w = z > 0.03 ? 1 - ss(0.036, 0.066, d) : 0; w *= ss(0.002, 0.016, ax); }
      const f = (k.eye - 1) * w; x += dx * f; y += dy * f + k.eyeY * w; z += dz * f * (kind === 'eye' ? 1 : 0.92);
    }
    if (kind !== 'eye') {
      // 얼굴 폭: 광대는 남기고 볼과 턱을 좁힌다
      const front = ss(-0.03, 0.05, z0);
      const jaw = 1 - ss(1.462, 1.535, y0);
      x *= 1 - (k.jaw ?? 0.105) * jaw * front - 0.05 * front * (1 - ss(1.62, 1.72, y0));
      // 볼살을 덜어 광대 아래를 판다
      const hollow = (k.hollow ?? 1) * g(ax, y0, z0, [0.066, 1.497, 0.112], [0.024, 0.022, 0.04]);
      x -= s * 0.0020 * hollow; z -= 0.0020 * hollow;
      // 광대
      const cheek = (k.cheek ?? 1) * g(ax, y0, z0, [0.078, 1.541, 0.105], [0.022, 0.012, 0.035]);
      x += s * 0.0042 * cheek; z += 0.0040 * cheek; y += 0.0015 * cheek;
      // 턱선과 턱끝
      const ang = (k.ang ?? 1) * g(ax, y0, z0, [0.074, 1.474, 0.045], [0.018, 0.014, 0.035]); x += s * 0.0050 * ang; y -= 0.0035 * ang;
      const chin = (k.chin ?? 1) * g(ax, y0, z0, [0, 1.452, 0.142], [0.022, 0.016, 0.03]); z += 0.0012 * chin; y -= 0.0025 * chin;
      // 콧날: 좁고 곧게, 콧볼을 줄이고 코끝을 내린다
      const bridge = (k.bridge ?? 1) * g(ax, y0, z0, [0, 1.572, 0.155], [0.0135, 0.026, 0.03]); z += 0.0050 * bridge;
      const side = g(ax, y0, z0, [0.018, 1.562, 0.14], [0.010, 0.022, 0.03]); z -= 0.0030 * side;
      const nose = g(ax, y0, z0, [0, 1.531, 0.163], [0.032, 0.020, 0.03]); x *= 1 - (k.nose ?? 0.22) * nose; y -= 0.0012 * nose; z += 0.0006 * g(ax, y0, z0, [0, 1.531, 0.172], [0.012, 0.012, 0.02]);
      // 눈썹뼈: 앞으로, 조금 낮게
      const ridge = (k.ridge ?? 1) * g(ax, y0, z0, [0.046, 1.617, 0.145], [0.036, 0.013, 0.035]); z += 0.0040 * ridge; y -= 0.0030 * ridge;
      // 입: 조금 좁고 도톰하게
      const lip = g(ax, y0, z0, [0, 1.489, 0.158], [0.040, 0.016, 0.03]); x *= 1 + 0.05 * lip; z += 0.0012 * lip; y += (y0 - 1.489) * 0.10 * lip;
      // 인중에서 턱까지 길이를 조금 늘인다
      y -= 0.0035 * (1 - ss(1.455, 1.535, y0)) * front;
      // 귀
      const ear = ss(0.098, 0.112, ax) * (1 - ss(0.055, 0.075, z0)) * ss(1.475, 1.50, y0) * (1 - ss(1.615, 1.64, y0));
      if (kind === 'skin' || kind === 'ear') { x += -s * (ax - 0.103) * 0.30 * ear; y += (1.552 - y0) * 0.20 * ear; z += (0.005 - z0) * 0.20 * ear; }
      // 정수리를 조금 낮춘다
      y -= 0.003 * ss(1.66, 1.74, y0);
    }
    // 머리 전체를 목 위에서 줄여 인체 비율에 가깝게
    const q = 1 - (1 - k.head) * wHead;
    x = k.pivot[0] + (x - k.pivot[0]) * q; y = k.pivot[1] + (y - k.pivot[1]) * q; z = k.pivot[2] + (z - k.pivot[2]) * q;
  }
  out[0] = x; out[1] = y; out[2] = z; return out;
}
// 눈썹: 가운데 선을 기준으로 두께를 줄인다(기본 자세에서 x마다 중심 높이를 구해 쓴다)
export function thinBrow(m, k = 0.72) {
  const P = m.geometry.attributes.position, B = {}; for (let i = 0; i < P.count; i++) { const b = Math.round(Math.abs(P.getX(i)) / 0.004); (B[b] ||= [9, -9]); B[b][0] = Math.min(B[b][0], P.getY(i)); B[b][1] = Math.max(B[b][1], P.getY(i)); }
  for (let i = 0; i < P.count; i++) { const f = Math.abs(P.getX(i)) / 0.004, a = Math.floor(f), t = f - a, c = (b) => { const v = B[b] || B[b - 1] || B[b + 1]; return (v[0] + v[1]) / 2; }; const m0 = c(a) * (1 - t) + c(a + 1) * t; const X = Math.abs(P.getX(i)), e = k * (0.62 + 0.38 * ss(0.012, 0.034, X)); P.setY(i, m0 + (P.getY(i) - m0) * e); } P.needsUpdate = true;
}
const KIND = { eyes: 'eye', cornea: 'eye', ear1: 'ear', 'ear-1': 'ear', ear21: 'ear', 'ear2-1': 'ear', hairshell: 'hair', bun: 'hair', bunring: 'hair', pin: 'hair', babyhair: 'hair', wisp: 'hair' };
const SKIP = /^(body|hands|bodice|skirt|sash|pearl|shoes)$/, RIGID = /^ear/;
export function warpMesh(m, T) {
  if (SKIP.test(m.name)) return;
  if (RIGID.test(m.name)) { // 귀걸이는 모양을 지키고 귓불을 따라 옮긴다
    const P = m.geometry.attributes.position, s = m.name.includes('-1') ? -1 : 1, c = [s * 0.122, 1.518, 0.019], a = warp(c.slice(), [0, 0, 0], 'ear');
    for (let i = 0; i < P.count; i++) P.setXYZ(i, a[0] + (P.getX(i) - c[0]) * 0.8, a[1] + (P.getY(i) - c[1]) * 0.8, a[2] + (P.getZ(i) - c[2]) * 0.8);
    P.needsUpdate = true; m.geometry.computeBoundingBox(); return;
  }
  const k = KIND[m.name] || 'skin', geo = m.geometry, P = geo.attributes.position, N = geo.attributes.normal, n = P.count;
  const base = P.array, out = new Float32Array(n * 3), nor = new Float32Array(n * 3), a = [0, 0, 0], b = [0, 0, 0], p = [0, 0, 0], e = 5e-4;
  for (let i = 0; i < n; i++) {
    p[0] = base[i * 3]; p[1] = base[i * 3 + 1]; p[2] = base[i * 3 + 2]; warp(p, a, k); out.set(a, i * 3);
    // 법선은 야코비안의 여인수 행렬로 옮긴다
    const J = [];
    for (let c = 0; c < 3; c++) { const s = p[c]; p[c] = s + e; warp(p, b, k); p[c] = s; J.push([(b[0] - a[0]) / e, (b[1] - a[1]) / e, (b[2] - a[2]) / e]); }
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), X = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const c0 = X(J[1], J[2]), c1 = X(J[2], J[0]), c2 = X(J[0], J[1]); let x = c0[0] * nx + c1[0] * ny + c2[0] * nz, y = c0[1] * nx + c1[1] * ny + c2[1] * nz, z = c0[2] * nx + c1[2] * ny + c2[2] * nz; const l = Math.hypot(x, y, z) || 1;
    nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
  }
  for (const M of geo.morphAttributes.position || []) for (let i = 0; i < n; i++) {
    const d = M.array, x = d[i * 3], y = d[i * 3 + 1], z = d[i * 3 + 2]; if (!x && !y && !z) continue;
    p[0] = base[i * 3] + x; p[1] = base[i * 3 + 1] + y; p[2] = base[i * 3 + 2] + z; warp(p, a, k);
    for (let c = 0; c < 3; c++) d[i * 3 + c] = a[c] - out[i * 3 + c];
  }
  geo.setAttribute('position', new T.BufferAttribute(out, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.computeBoundingBox();
}
export function warpPerson(P, T) { P.root.traverse((m) => { if (m.isSkinnedMesh) { warpMesh(m, T); if (m.name === 'brow') thinBrow(m); } }); }
