// 자세(각도) → 뼈 13개의 변환. 시안의 person()과 같은 공식을 쓴다.
import * as THREE from 'three';
export const BONES = ['pelvis', 'torso', 'head', 'uaL', 'faL', 'uaR', 'faR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR'] as const;
export const NB = 13;
/** 0 lean 1 side 2 twist 3 drop | 4-7 aL | 8-11 aR | 12-15 lL | 16-19 lR | 20 yaw 21 pitch 22 tilt */
export type P = Float32Array;
export interface PoseO { lean?: number; side?: number; twist?: number; drop?: number; aL?: number[]; aR?: number[]; lL?: number[]; lR?: number[]; head?: number[]; }
export function pose(o: PoseO): P { const p = new Float32Array(23); const [a, b, c, d] = [o.aL ?? [0, 8, 12], o.aR ?? [0, 8, 12], o.lL ?? [0, 3, 3], o.lR ?? [0, 3, 3]]; p[0] = o.lean ?? 0; p[1] = o.side ?? 0; p[2] = o.twist ?? 0; p[3] = o.drop ?? 0; for (let i = 0; i < 4; i++) { p[4 + i] = a[i] ?? 0; p[8 + i] = b[i] ?? 0; p[12 + i] = c[i] ?? 0; p[16 + i] = d[i] ?? 0; } const h = o.head ?? [0, 0, 0]; p[20] = h[0]; p[21] = h[1]; p[22] = h[2]; return p; }
export function mirror(a: P): P { const p = a.slice(); p[1] = -a[1]; p[2] = -a[2]; for (let i = 0; i < 4; i++) { p[4 + i] = a[8 + i]; p[8 + i] = a[4 + i]; p[12 + i] = a[16 + i]; p[16 + i] = a[12 + i]; } p[20] = -a[20]; p[22] = -a[22]; return p; }
export function mix(out: P, a: P, b: P, t: number) { for (let i = 0; i < 23; i++) out[i] = a[i] + (b[i] - a[i]) * t; return out; }
const D = Math.PI / 180, e = new THREE.Euler(), e2 = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const pel = new THREE.Vector3(), S = new THREE.Vector3(), d = new THREE.Vector3(), ax = new THREE.Vector3(), f = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), nk = new THREE.Vector3();
const basis = (m: THREE.Matrix4, x: THREE.Vector3, ny: THREE.Vector3, o: THREE.Vector3) => { t1.copy(ny).negate(); t2.copy(x).cross(t1).normalize(); t0.copy(t1).cross(t2); m.makeBasis(t0, t1, t2).setPosition(o); };
export interface FK { M: THREE.Matrix4[]; ankle: number; hand: [THREE.Vector3, THREE.Vector3]; neck: THREE.Vector3; }
export const newFK = (): FK => ({ M: Array.from({ length: NB }, () => new THREE.Matrix4()), ankle: 0, hand: [new THREE.Vector3(), new THREE.Vector3()], neck: new THREE.Vector3() });
export function solve(p: P, out: FK): FK {
  const M = out.M; pel.set(0, .80 - p[3], 0); e.set(p[0] * D, p[2] * D, p[1] * D, 'YXZ');
  e2.set(p[0] * D * .4, p[2] * D, p[1] * D * .4, 'YXZ'); M[0].makeRotationFromEuler(e2).setPosition(pel); M[1].makeRotationFromEuler(e).setPosition(pel);
  nk.set(0, .53, -.005).applyEuler(e).add(pel); out.neck.copy(nk);
  e2.set(-p[21] * D * .5, p[20] * D, p[22] * D, 'YXZ'); t0.set(0, .20, .02).applyEuler(e2).add(nk); e2.set(-p[21] * D, p[20] * D, p[22] * D, 'YXZ'); M[2].makeRotationFromEuler(e2).setPosition(t0);
  for (let k = 0; k < 2; k++) { const s = k ? -1 : 1, i = k ? 8 : 4; S.set(s * .158, .432, 0).applyEuler(e).add(pel);
    d.set(0, -1, 0).applyAxisAngle(X, -p[i] * D).applyAxisAngle(Z, s * p[i + 1] * D).applyEuler(e); ax.set(1, 0, 0).applyAxisAngle(Z, s * p[i + 1] * D).applyEuler(e); E.copy(S).addScaledVector(d, .245);
    basis(M[3 + k * 2], ax, d, S); f.copy(d).applyAxisAngle(ax, -p[i + 2] * D); const yaw = p[i + 3] * D * s; if (yaw) { f.applyAxisAngle(d, yaw); ax.applyAxisAngle(d, yaw); } basis(M[4 + k * 2], ax, f, E); out.hand[k].copy(E).addScaledVector(f, .225 + .07); }
  let lo = 9; for (let k = 0; k < 2; k++) { const s = k ? -1 : 1, i = k ? 16 : 12; e2.set(0, p[2] * D * .5, 0); S.set(s * .085, -.03, 0).applyEuler(e2).add(pel); const a = -p[i] * D, b = a + p[i + 2] * D, o = s * p[i + 1] * D; d.set(0, -1, 0).applyAxisAngle(X, a).applyAxisAngle(Z, o); ax.set(1, 0, 0).applyAxisAngle(Z, o); E.copy(S).addScaledVector(d, .365); basis(M[7 + k * 3], ax, d, S);
    f.set(0, -1, 0).applyAxisAngle(X, b).applyAxisAngle(Z, o); W.copy(E).addScaledVector(f, .345); basis(M[8 + k * 3], ax, f, E); lo = Math.min(lo, W.y);
    // 발
    const ft = t0.set(0, 0, 1).applyAxisAngle(X, (b + p[i + 3] * D) * .8).applyAxisAngle(Y, s * 8 * D).clone(); const xx = t1.set(0, 1, 0).cross(ft); if (xx.lengthSq() < .01) xx.set(1, 0, 0); xx.normalize(); const X2 = xx.clone(), Y2 = ft.clone().cross(X2).normalize(); M[9 + k * 3].makeBasis(X2, Y2, ft).setPosition(W); }
  out.ankle = lo; return out;
}

// ---------- 치마 뼈: 허리 둘레 8방향. 다리가 밀면 벌어지고, 움직임에 늦게 따라온다
export const NS = 8, HR = .126, HY = .055, REST = .40; export const NBS = NB + NS;
const sv = new THREE.Vector3(), kn = new THREE.Vector3(), im = new THREE.Matrix4(), rm = new THREE.Matrix4(), tm2 = new THREE.Matrix4(), axv = new THREE.Vector3();
export function skirtBones(pelvis: THREE.Matrix4, phi: ArrayLike<number>, out: THREE.Matrix4[]) { for (let k = 0; k < NS; k++) { const a = k * Math.PI * 2 / NS, s = Math.sin(a), c = Math.cos(a); axv.set(-c, 0, s); rm.makeRotationAxis(axv, phi[k]); tm2.makeTranslation(HR * s, HY, HR * c * .88); out[k].multiplyMatrices(pelvis, tm2).multiply(rm); } return out; }
export interface Skirt { phi: Float32Array; vel: Float32Array; M: THREE.Matrix4[]; inv: THREE.Matrix4[]; }
export function newSkirt(bind: FK): Skirt { const z = new Float32Array(NS); const M = Array.from({ length: NS }, () => new THREE.Matrix4()); skirtBones(bind.M[0], z, M); return { phi: new Float32Array(NS), vel: new Float32Array(NS), M, inv: M.map(m => m.clone().invert()) }; }
/** vx: 옆 속도(몸 기준 +X), vz: 앞 속도 */
export function solveSkirt(S: Skirt, F: FK, dt: number, t: number, vx: number, vz: number) {
  im.copy(F.M[0]).invert(); const need = new Float32Array(NS); for (const [i, th] of [[8, 7], [11, 10]]) { for (const f of [1, .62]) { kn.setFromMatrixPosition(F.M[i]); sv.setFromMatrixPosition(F.M[th]); kn.lerp(sv, 1 - f).applyMatrix4(im); for (let k = 0; k < NS; k++) { const a = k * Math.PI * 2 / NS, s = Math.sin(a), c = Math.cos(a); const pr = kn.x * s + kn.z * c, la = Math.abs(kn.x * c - kn.z * s); if (pr < -.02) continue; const w = 1 - THREE.MathUtils.smoothstep(la, .13, .31); need[k] = Math.max(need[k], (Math.atan2(pr + .080 * f + .040 - HR, Math.max(.02, HY - kn.y)) - REST) * w); } } }
  const n = Math.max(1, Math.ceil(dt / .012)), h = dt / n; for (let q = 0; q < n; q++) for (let k = 0; k < NS; k++) { const a = k * Math.PI * 2 / NS, s = Math.sin(a), c = Math.cos(a); const wind = -c * vz * .030 - s * vx * .060 + Math.sin(t * 9.5 + k * 1.9) * (.012 + .010 * Math.abs(vz)); const tg = Math.max(-.10, need[k], wind); const ac = (tg - S.phi[k]) * 150 - S.vel[k] * 13; S.vel[k] += ac * h; S.phi[k] += S.vel[k] * h; if (S.phi[k] < need[k]) { S.phi[k] = need[k]; if (S.vel[k] < 0) S.vel[k] = 0; } S.phi[k] = Math.min(1.5, Math.max(-.14, S.phi[k])); }
  skirtBones(F.M[0], S.phi, S.M);
}
