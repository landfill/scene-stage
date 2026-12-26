// 〈세 사람의 크리스마스〉 공연 엔진
// 원본: Claude Artifact(https://claude.ai/artifact/YHVvc8FXgV2tsZHZUJ2WXN)의 app.js에서 three.js와 화면 껍데기를 뺀 부분이다.
// 배포본이 압축된 코드라 이름이 짧다. 음표에 맞춰 손가락·말렛·줄·북채를 움직이는 계산(Xl)과 48컷 카메라(Ao, $l)는 원본 그대로다.
// 이식하며 바꾼 것
// · 재질을 모두 2D 그림(flat.js)으로 만든다: Je는 three의 재질이 아니라 색 두 단짜리 재질을 돌려준다.
// · 벽돌·마루·트리·화환·악보·나무 무늬는 납작한 그림(art.js)으로 새로 그렸다.
// · 조명·그림자·흐림 처리는 뺐다. 인물은 미리 구운 파일(people.js)로 받는다.
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RepeatWrapping as Vi, SRGBColorSpace as Xt, DoubleSide as At, Color as Ve, AdditiveBlending as li, MeshBasicMaterial as tn, Group as rt, Vector3 as D, Matrix4 as ot, BufferGeometry as xt, BufferAttribute as Et, Quaternion as Vt, Euler as Pn, CanvasTexture as Qr, Mesh as Ie, BoxGeometry as dn, CylinderGeometry as Ln, Shape as nn, ExtrudeGeometry as Un, Object3D as Ft, Vector2 as pe, Float32BufferAttribute as at, LineSegments as Jr, PlaneGeometry as Gt, CapsuleGeometry as eo, SphereGeometry as zt, TubeGeometry as fs, CatmullRomCurve3 as Hi, Path as Ti, TorusGeometry as Jn, CircleGeometry as hs, LatheGeometry as Wi, ShapeGeometry as lo, Points as Kr, PointsMaterial as tr, InstancedMesh as Gi, QuadraticBezierCurve3 as us } from 'three';
import { FlatMaterial as Je, lineMaterial, solid } from './flat.js';
import * as ART from './art.js';

var N = (i = 0, e = 0, t = 0) => new D(i, e, t), ft = (i, e = 0, t = 1) => i < e ? e : i > t ? t : i, Pe = (i, e, t) => i + (e - i) * t, Pt = (i) => (i = ft(i), i * i * (3 - 2 * i)), mn = (i) => (i = ft(i), i * i * i * (i * (6 * i - 15) + 10)), cn = (i, e, t) => Pt((t - i) / (e - i));
function Ri(i) {
  let e = i >>> 0;
  return () => {
    e = e + 1831565813 >>> 0;
    let t = e;
    return t = Math.imul(t ^ t >>> 15, t | 1), t ^= t + Math.imul(t ^ t >>> 7, t | 61), ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function vt(i, e) {
  return (Math.sin(i * 1 + e * 12.9) + Math.sin(i * 1.73 + e * 4.1) * 0.6 + Math.sin(i * 2.71 + e * 7.7) * 0.35) / 1.95;
}
function sn(i, e, t) {
  let n = 0, s = i.length - 1, r = -1;
  for (; n <= s; ) {
    let o = n + s >> 1;
    t(i[o]) <= e ? (r = o, n = o + 1) : s = o - 1;
  }
  return r;
}
var Px = new ot(), Nl = N(), lf = N(), Lh = N();
function $i(i, e, t = new Vt()) {
  return Nl.copy(i).normalize(), Lh.crossVectors(Nl, e).normalize(), lf.crossVectors(Lh, Nl), t.setFromRotationMatrix(Px.makeBasis(Nl, lf, Lh));
}
var jn = (i, e) => new Vt().setFromAxisAngle(i, e), $t = (i, e, t, n = "YXZ") => new Vt().setFromEuler(new Pn(i, e, t, n)), Dh = N(1, 0, 0), gr = N(0, 1, 0), bo = N(0, 0, 1);
function Lx(i, e, t) {
  let n = document.createElement("canvas");
  return n.width = i, n.height = e, t(n.getContext("2d"), i, e), n;
}
function hn(i, e, t, n = true, s = false) {
  let r = new Qr(Lx(i, e, t));
  return n && (r.colorSpace = Xt), r.anisotropy = 8, s && (r.wrapS = r.wrapT = Vi), r;
}
var en = (i) => new Je(i);
var So = (i) => solid(`rgb(${i})`);
var be = { lacquer: en({ color: "#0b0a0a" }), satin: en({ color: "#0c0b0b" }), lacquerIn: en({ color: "#3a1a0e" }), ivory: en({ color: "#efe9dc" }), white: en({ color: "#efe9dc", keys: true }), ebony: en({ color: "#121112" }), brass: en({ color: "#d9a441" }), gold: en({ color: "#c08a3a" }), chrome: en({ color: "#cfd2d6" }), steel: en({ color: "#9b9ea3" }), black: en({ color: "#141314" }), rubber: en({ color: "#0b0b0b" }), felt: en({ color: "#5e0f16" }), skinHead: en({ color: "#efe6d4" }), cymbal: en({ color: "#caa04c", side: At }), leather: en({ color: "#1a1110" }), string: en({ edge: false, color: "#d8d2c4" }), stick: en({ color: "#d9b27a" }), spruce: en({ color: "#ffffff" }) };
function lt(i, e, t, n, s = 0, r = 0, o = 0, a) {
  let l = new Ie(new dn(i, e, t), n);
  return l.position.set(s, r, o), a?.add(l), l;
}
function ut(i, e, t, n, s = 0, r = 0, o = 0, a, l = 24, c = false) {
  let h = new Ie(new Ln(i, e, t, l, 1, c), n);
  return h.position.set(s, r, o), a?.add(h), h;
}
function Zt(i, e, t, n, s, r = 12, o = t) {
  let a = new Ie(new Ln(o, t, 1, r), n);
  return Ux(a, i, e), s?.add(a), a;
}
var Fl = new D(), Dx = new D(0, 1, 0);
function Ux(i, e, t) {
  Fl.copy(t).sub(e);
  let n = Fl.length();
  i.position.copy(e).addScaledVector(Fl, 0.5), i.scale.set(1, n, 1), i.quaternion.setFromUnitVectors(Dx, Fl.multiplyScalar(1 / n));
}
var Zi = 0.0235, Ji = 0.735, Sn = (i) => [1, 3, 6, 8, 10].includes(i % 12), Nx = (i) => {
  let e = Math.floor(i / 12), t = i % 12, n = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][t];
  return e * 7 + n - 12;
};
function ui(i) {
  let e = Nx(i);
  if (!Sn(i)) return (e - 25.5) * Zi;
  let t = i % 12, n = { 1: -22e-4, 3: 22e-4, 6: -3e-3, 8: 0, 10: 3e-3 };
  return (e - 25) * Zi + n[t];
}
function cf() {
  let e = new rt();
  e.name = "piano";
  let t = {}, n = new dn(Zi - 11e-4, 0.02, 0.15);
  n.translate(0, -0.01, -0.075);
  let s = new nn();
  s.moveTo(-58e-4, 0), s.lineTo(58e-4, 0), s.lineTo(45e-4, 0.0125), s.lineTo(-45e-4, 0.0125), s.closePath();
  let r = new Un(s, { depth: 0.088, bevelEnabled: true, bevelSize: 6e-4, bevelThickness: 12e-4, bevelSegments: 1 });
  r.translate(0, -1e-3, -0.095);
  {
    let ie = r.attributes.position;
    for (let oe = 0; oe < ie.count; oe++) ie.getZ(oe) > -0.012 && ie.getY(oe) > 6e-3 && ie.setZ(oe, ie.getZ(oe) - 9e-3);
    r.computeVertexNormals();
  }
  for (let ie = 21; ie <= 108; ie++) {
    let oe = Sn(ie), _e = new Ft();
    _e.position.set(ui(ie), Ji, -0.22);
    let X = new Ie(oe ? r : n, oe ? be.ebony : be.white);
    X.position.z = 0.22 - (oe ? 0.052 - 0 : 0), _e.add(X), e.add(_e), t[ie] = _e;
  }
  lt(1.25, 0.02, 0.17, be.felt, 0, Ji - 0.034, -0.08, e);
  let o = 0.75, a = new nn();
  a.moveTo(-o, 0), a.lineTo(-o, 1.36), a.bezierCurveTo(-o, 1.62, -0.62, 1.7, -0.44, 1.7), a.bezierCurveTo(-0.12, 1.7, -0.02, 1.52, 0.06, 1.3), a.bezierCurveTo(0.18, 0.96, 0.52, 1.02, 0.68, 0.8), a.bezierCurveTo(o, 0.68, o, 0.6, o, 0.5), a.lineTo(o, 0), a.closePath();
  let l = 90, c = a.getSpacedPoints(l), h = (ie, oe, _e, X) => {
    let ne = [], he = [], le = c.length, Te = c.map((ue, Be) => {
      let Ge = c[(Be - 1 + le) % le], C = c[(Be + 1) % le], T = new pe(C.x - Ge.x, C.y - Ge.y).normalize();
      return new pe(T.y, -T.x);
    }), Ze = c.map((ue, Be) => new pe(ue.x + Te[Be].x * ie, ue.y + Te[Be].y * ie)), tt = (ue, Be, Ge, C) => {
      let T = ne.length / 3;
      ne.push(...ue, ...Be, ...Ge, ...C), he.push(T, T + 1, T + 2, T, T + 2, T + 3);
    };
    for (let ue = 0; ue < le - 1; ue++) {
      let Be = c[ue], Ge = c[ue + 1], C = Ze[ue], T = Ze[ue + 1];
      tt([Be.x, _e, -Be.y], [Be.x, _e + oe, -Be.y], [Ge.x, _e + oe, -Ge.y], [Ge.x, _e, -Ge.y]), tt([C.x, _e + oe, -C.y], [C.x, _e, -C.y], [T.x, _e, -T.y], [T.x, _e + oe, -T.y]), tt([Be.x, _e + oe, -Be.y], [C.x, _e + oe, -C.y], [T.x, _e + oe, -T.y], [Ge.x, _e + oe, -Ge.y]);
    }
    let P = new xt();
    P.setAttribute("position", new at(ne, 3)), P.setIndex(he);
    let re = P.toNonIndexed();
    re.computeVertexNormals();
    let te = re.attributes.position, ee = re.attributes.normal, se = /* @__PURE__ */ new Map();
    for (let ue = 0; ue < te.count; ue++) {
      let Be = [te.getX(ue).toFixed(4), te.getY(ue).toFixed(4), te.getZ(ue).toFixed(4), Math.abs(ee.getY(ue)) > 0.7 ? "h" : "v"].join();
      (se.get(Be) || se.set(Be, []).get(Be)).push(ue);
    }
    let ye = ee.array.slice();
    for (let ue of se.values()) for (let Be of ue) {
      let Ge = 0, C = 0, T = 0;
      for (let Y of ue) ye[Be * 3] * ye[Y * 3] + ye[Be * 3 + 1] * ye[Y * 3 + 1] + ye[Be * 3 + 2] * ye[Y * 3 + 2] > 0.8 && (Ge += ye[Y * 3], C += ye[Y * 3 + 1], T += ye[Y * 3 + 2]);
      let G = Math.hypot(Ge, C, T);
      ee.setXYZ(Be, Ge / G, C / G, T / G);
    }
    let me = new Ie(re, X);
    return me;
  }, u = new rt();
  u.position.z = -0.155, e.add(u);
  let d = be.lacquer.clone();
  d.side = At, d.roughness = 0.26, u.add(h(0.042, 0.33, 0.655, d));
  let f = (ie, oe, _e = 1, X = 0.012) => {
    let ne = new Un(a, { depth: X, bevelEnabled: false, curveSegments: 24 }), he = new Ie(ne, oe);
    return he.rotation.x = -Math.PI / 2, he.position.y = ie, he.scale.set(_e, _e, 1), u.add(he), he;
  }, m = f(0.655, be.lacquer);
  let _ = new Je({ edge: false, map: So([176, 116, 58], 512, 512, 5) });
  let g = f(0.8, _, 0.985);
  g.position.z = -0.01;
  let p = new Je({ edge: false, color: "#b98636" });
  f(0.845, p, 0.955, 6e-3).position.set(-5e-3, 0.845, -0.02);
  {
    let ie = new nn(a.getPoints(40));
  }
  let S = (ie, oe) => {
    let _e = false;
    for (let X = 0, ne = c.length - 1; X < c.length; ne = X++) {
      let he = c[X], le = c[ne];
      he.y > oe != le.y > oe && ie < (le.x - he.x) * (oe - he.y) / (le.y - he.y) + he.x && (_e = !_e);
    }
    return _e;
  }, x = [], A = [];
  for (let ie = 21; ie <= 108; ie++) {
    let oe = ui(ie), _e = ie < 44, X = _e ? 0.26 : -0.02, ne = 0.2;
    for (let he = 0.2; he < 1.6 && !(!S(oe + X * he, he + 0.09) || !S(oe + X * he + 0.05, he + 0.09)); he += 0.01) ne = he;
    ne = Math.min(ne, 1.62 * Math.pow(2, -(ie - 36) / 22) + 0.05);
    if (ie % 3 === 0) for (let he of [0]) x.push(oe + he, _e ? 0.893 : 0.875, -0.1, oe + he + X * ne, _e ? 0.893 : 0.875, -0.1 - ne);
    A.push(ne);
  }
  let b = new xt();
  b.setAttribute("position", new at(x, 3));
  let E = new Jr(b, lineMaterial("#8d5a28"));
  u.add(E), lt(1.36, 0.022, 0.05, p, 0, 0.868, -0.075, u);
  let w = {};
  for (let ie = 21; ie <= 88; ie++) {
    let oe = lt(0.011, 0.028, 0.085, be.black, ui(ie), 0.912, -0.235, u);
    w[ie] = oe;
  }
  for (let ie = 0; ie < 88; ie++) {
    let oe = ut(32e-4, 32e-4, 0.03, be.steel, ui(21 + ie) + (ie % 2 ? 4e-3 : -4e-3), 0.895, -0.058 - ie % 3 * 0.012, u, 6);
  }
  lt(1.5, 0.045, 0.06, be.satin, 0, 0.672, 0.035, e);
  for (let ie of [-1, 1]) {
    lt(0.115, 0.16, 0.24, be.satin, ie * 0.6925, 0.735, -0.055, e);
    let oe = ut(0.05, 0.05, 0.115, be.satin, ie * 0.6925, 0.765, 0.065, e);
    oe.rotation.z = Math.PI / 2, oe.scale.set(1, 1, 1);
  }
  lt(1.5, 0.02, 0.25, be.lacquer, 0, 0.66, -0.05, e);
  let v = lt(1.27, 0.15, 0.016, be.lacquer, 0, 0.815, -0.158, e);
  v.rotation.x = -0.14;
  let M = ut(0.012, 0.012, 1.27, be.lacquer, 0, 0.89, -0.146, e);
  M.rotation.z = Math.PI / 2, lt(1.42, 0.024, 0.05, be.satin, 0, 0.973, -0.185, e);
  let I = new rt();
  I.position.set(0, 0.985, -0.3), I.rotation.x = -0.32, e.add(I), lt(0.8, 0.235, 0.012, be.lacquer, 0, 0.12, 0, I), lt(0.8, 0.014, 0.045, be.lacquer, 0, 4e-3, 0.02, I);
  let L = new Je({ map: ART.sheet(), color: "#ffffff" });
  for (let [ie, oe] of [[-0.108, 0.02], [0.108, -0.015]]) {
    let _e = new Ie(new Gt(0.21, 0.297), L);
    _e.position.set(ie, 0.16, 0.012), _e.rotation.z = oe * 0.3, I.add(_e);
  }
  let B = new rt();
  B.position.set(-o, 0.99, -0.155), B.rotation.z = 0.6, e.add(B);
  let F = new nn(a.getPoints(40).map((ie) => new pe(ie.x + o, Math.max(ie.y, 0.27)))), k = new Ie(new Un(F, { depth: 0.02, bevelEnabled: true, bevelSize: 4e-3, bevelThickness: 4e-3, bevelSegments: 2 }), be.lacquer);
  k.rotation.x = -Math.PI / 2, B.add(k);
  let O = lt(1.5, 0.02, 0.262, be.lacquer, o, 0.036, -0.4, B);
  let q = N(0.7, 0.96, -0.8), W = N(-o + Math.cos(0.6) * 1.3, 0.99 + Math.sin(0.6) * 1.3 - 0.01, -0.8);
  Zt(q, W, 9e-3, be.lacquer, e);
  for (let [ie, oe] of [[-0.62, -0.22], [0.62, -0.22], [-0.42, -1.58]]) {
    let _e = ut(0.052, 0.034, 0.56, be.lacquer, ie, 0.375, oe, e, 28);
    ut(0.056, 0.056, 0.02, be.lacquer, ie, 0.6, oe, e, 28);
    let X = ut(0.028, 0.028, 0.02, be.brass, ie, 0.028, oe, e, 18);
    X.rotation.x = Math.PI / 2, ut(0.018, 0.018, 0.05, be.brass, ie, 0.075, oe, e);
  }
  let j = new rt();
  j.position.set(0, 0, -0.3), e.add(j);
  for (let ie of [-0.07, 0.07]) Zt(N(ie, 0.12, 0), N(ie * 0.8, 0.655, -0.02), 0.013, be.lacquer, j);
  lt(0.25, 0.055, 0.1, be.lacquer, 0, 0.115, 0, j);
  let ce = [-0.062, 0, 0.062].map((ie) => {
    let oe = new rt();
    oe.position.set(ie, 0.098, 0.04);
    let _e = new Ie(new eo(0.013, 0.09, 4, 12), be.brass);
    return _e.rotation.x = Math.PI / 2, _e.scale.set(1, 1, 0.42), _e.position.z = 0.055, oe.add(_e), j.add(oe), oe;
  }), Se = new rt();
  Se.position.set(0, 0, 0.46), e.add(Se);
  let Fe = new Ie(new dn(0.6, 0.07, 0.33, 1, 1, 1), be.leather);
  Fe.position.y = 0.445, Se.add(Fe), lt(0.57, 0.05, 0.3, be.lacquer, 0, 0.385, 0, Se);
  for (let ie of [-0.25, 0.25]) for (let oe of [-0.12, 0.12]) ut(0.019, 0.014, 0.36, be.lacquer, ie, 0.18, oe, Se);
  return { group: e, keys: t, dampers: w, pedals: ce, seatY: 0.48, seatZ: 0.5 };
}
var di = 0.88, _r = [];
for (let i = 53; i <= 89; i++) Sn(i) || _r.push(i);
var Wn = [];
{
  let i = 0;
  _r.forEach((t, n) => {
    let s = Pe(0.062, 0.046, n / (_r.length - 1));
    Wn.push(i + s / 2), i += s;
  });
  let e = i / 2;
  for (let t = 0; t < Wn.length; t++) Wn[t] -= e;
}
function Ol(i) {
  if (!Sn(i)) return N(Wn[_r.indexOf(i)], di, 0.105);
  let e = _r.indexOf(i - 1);
  return N((Wn[e] + Wn[e + 1]) / 2, di + 0.014, Bl((i - 53) / 36));
}
var Fx = (i) => Pe(0.36, 0.225, i);
function Bl(i) {
  return 0.105 - Fx(i) - 0.012;
}
function hf() {
  let i = new rt();
  i.name = "vibes";
  let e = {}, t = new Je({ color: "#d6b25e" });
  for (let l = 53; l <= 89; l++) {
    let c = (l - 53) / 36, h = Sn(l), u = Pe(0.052, 0.037, c), d = Pe(0.36, 0.225, c), f = Ol(l), m = new nn(), _ = 6e-3;
    m.moveTo(-u / 2 + _, -d / 2), m.lineTo(u / 2 - _, -d / 2), m.quadraticCurveTo(u / 2, -d / 2, u / 2, -d / 2 + _), m.lineTo(u / 2, d / 2 - _), m.quadraticCurveTo(u / 2, d / 2, u / 2 - _, d / 2), m.lineTo(-u / 2 + _, d / 2), m.quadraticCurveTo(-u / 2, d / 2, -u / 2, d / 2 - _), m.lineTo(-u / 2, -d / 2 + _), m.quadraticCurveTo(-u / 2, -d / 2, -u / 2 + _, -d / 2);
    let g = new Un(m, { depth: 0.011, bevelEnabled: true, bevelSize: 12e-4, bevelThickness: 12e-4, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2), g.translate(0, -0.0122, 0);
    let p = new Ie(g, t.clone());
    p.position.copy(f), p.position.z += h ? -0 : 0, i.add(p), e[l] = p;
    let y = h ? Pe(0.5, 0.17, c) : Pe(0.52, 0.15, c), S = ut(u * 0.46, u * 0.46, y, be.gold, f.x, f.y - 0.035 - y / 2, f.z, i, 20);
  }
  for (let l = 0; l < Wn.length - 1; l++) {
    let c = _r[l] + 1;
    if (Sn(c)) continue;
    let h = (c - 53) / 36, u = Pe(0.5, 0.17, h);
    ut(0.021, 0.021, u, be.gold, (Wn[l] + Wn[l + 1]) / 2, di - 0.021 - u / 2, Bl(h), i, 20);
  }
  let n = Wn[0] - 0.075, s = Wn[Wn.length - 1] + 0.065, r = (l, c, h, u, d) => Zt(N(l, d, c), N(h, d, u), 95e-4, be.black, i);
  for (let l of [-0.29, 0.29]) r(n, 0.105 + l * 0.36, s, 0.105 + l * 0.225, di - 0.024), r(n, Bl(0) + l * 0.36, s, Bl(1) + l * 0.225, di - 0.01);
  for (let [l, c] of [[n, 0.62], [s, 0.52]]) {
    let h = lt(0.045, 0.1, c, be.lacquer, l, di - 0.035, -0.035, i);
    for (let u of [-0.035 - c * 0.36, -0.035 + c * 0.36]) Zt(N(l, 0.09, u * 1.02), N(l, di - 0.07, u * 0.8), 0.017, be.chrome, i);
    lt(0.05, 0.04, c * 0.86, be.lacquer, l, 0.1, -0.035, i);
    for (let u of [-0.035 - c * 0.38, -0.035 + c * 0.38]) {
      let d = ut(0.038, 0.038, 0.026, be.rubber, l, 0.04, u, i, 24);
      d.rotation.z = Math.PI / 2;
      let f = ut(0.02, 0.02, 0.03, be.chrome, l, 0.04, u, i, 16);
      f.rotation.z = Math.PI / 2;
    }
  }
  Zt(N(n, 0.2, -0.035), N(s, 0.2, -0.035), 0.013, be.chrome, i), Zt(N(n, di - 0.55, -0.2), N(s, di - 0.3, -0.2), 6e-3, be.chrome, i);
  let o = new rt();
  o.position.set(0, 0.1, 0.02), i.add(o);
  let a = lt(0.34, 0.012, 0.1, be.chrome, 0, 0, 0.13, o);
  return Zt(N(0, 0.1, -0.03), N(0, di - 0.05, -0.03), 6e-3, be.chrome, i), { group: i, bars: e, pedal: o };
}
function Uh(i, e = 0.4) {
  let t = new rt(), n = ut(33e-4, 38e-4, e, new Je({ color: "#caa36a" }), 0, -e / 2, 0, t, 8);
  let s = new Ie(new zt(0.0165, 20, 16), new Je({ color: i }));
  return s.scale.y = 0.86, t.add(s), t;
}
var uf = [26, 33, 38, 43], kt = 1.6, Bn = 0.55, Bh = kt - Bn, To = 0.8, Vl = (i) => Pe(-0.268, -0.128, (i - Bn) / Bh), Fh = (i, e) => {
  let t = (e - Bn) / Bh;
  return Pe(0.0375, 0.0145, t) - i * Pe(0.025, 97e-4, t);
}, ei = (i, e) => N(Fh(i, e), e, Vl(e) + (i === 0 || i === 3 ? 6e-3 : 0)), xr = (i) => Bn + Bh * Math.pow(2, -i / 12), zl = [[0, 0.015], [0.012, 0.1], [0.05, 0.195], [0.12, 0.275], [0.21, 0.322], [0.3, 0.33], [0.38, 0.305], [0.44, 0.262], [0.475, 0.262], [0.5, 0.222], [0.56, 0.186], [0.62, 0.176], [0.68, 0.186], [0.725, 0.212], [0.742, 0.236], [0.775, 0.234], [0.83, 0.25], [0.9, 0.247], [0.97, 0.218], [1.03, 0.165], [1.075, 0.105], [1.1, 0.055], [1.115, 0.032]], Nh = 0.13;
function kl(i) {
  let e = i * 1.115, t = 0;
  for (; t < zl.length - 2 && zl[t + 1][0] < e; ) t++;
  let n = (m) => zl[ft(m, 0, zl.length - 1)], [s, r] = n(t), [o, a] = n(t + 1), l = ft((e - s) / (o - s)), c = (n(t + 1)[1] - n(t - 1)[1]) / (n(t + 1)[0] - n(t - 1)[0] || 1), h = (n(t + 2)[1] - n(t)[1]) / (n(t + 2)[0] - n(t)[0] || 1), u = o - s, d = l * l, f = d * l;
  return Math.max(0.012, (2 * f - 3 * d + 1) * r + (f - 2 * d + l) * u * c + (-2 * f + 3 * d) * a + (f - d) * u * h);
}
function df() {
  let i = new rt();
  i.name = "bass";
  let e = (p) => hn(1024, 1536, (y, S, x) => {
    y.fillStyle = p ? "#bb6231" : "#a4522a", y.fillRect(0, 0, S, x);
    y.lineWidth = 7, y.strokeStyle = "#6a2a1c";
    for (let E of [0, 0.012]) {
      y.beginPath();
      for (let w of [1, -1]) for (let v = 0; v <= 80; v++) {
        let M = w > 0 ? v / 80 : 1 - v / 80, I = S / 2 + w * (kl(M) - 0.018 - E) / 0.34 * S / 2 * 0.98, L = x * (1 - (M * 0.975 + 0.0125));
        v === 0 && w > 0 ? y.moveTo(I, L) : y.lineTo(I, L);
      }
      y.closePath(), E === 0 && y.stroke();
    }
    if (p) {
      y.fillStyle = y.strokeStyle = "#2a1220";
      for (let E of [1, -1]) y.save(), y.translate(S / 2 + E * S * 0.2, x * (1 - 0.4)), y.scale(E, 1), y.rotate(-0.1), y.beginPath(), y.moveTo(-6, -150), y.bezierCurveTo(34, -120, 10, -40, 2, 0), y.bezierCurveTo(-8, 50, -34, 120, 6, 150), y.bezierCurveTo(-10, 110, 12, 50, 20, 4), y.bezierCurveTo(32, -50, 46, -130, -6, -150), y.fill(), y.beginPath(), y.arc(-16, -134, 17, 0, 7), y.fill(), y.beginPath(), y.arc(26, 138, 22, 0, 7), y.fill(), y.fillRect(-14, -4, 16, 5), y.fillRect(18, -2, 14, 5), y.restore();
    }
  }), t = 90, n = 28, s = (p) => {
    let y = [], S = [], x = [];
    for (let E = 0; E <= t; E++) {
      let w = E / t, v = kl(w) + 7e-3, M = Pe(0.098, 0.082, w), I = Nh + w * 1.115;
      for (let L = 0; L <= n; L++) {
        let B = -Math.cos(L / n * Math.PI), F = Math.pow(1 - Math.pow(Math.abs(B), 2.4), 1.15) * Math.pow(Math.sin(Math.PI * ft(w * 0.96 + 0.02)), 0.55), k = M + (p ? 0.034 : 0.03) * F + (Math.abs(B) > 0.94 ? 3e-3 : 0);
        y.push(B * v, I, p ? -k : k), S.push(0.5 + B * v / 0.34 / 2 * 0.98, w * 0.975 + 0.0125);
      }
    }
    for (let E = 0; E < t; E++) for (let w = 0; w < n; w++) {
      let v = E * (n + 1) + w, M = v + 1, I = v + n + 1, L = I + 1;
      p ? x.push(v, I, M, M, I, L) : x.push(v, M, I, M, L, I);
    }
    let A = new xt();
    A.setAttribute("position", new at(y, 3)), A.setAttribute("uv", new at(S, 2)), A.setIndex(x), A.computeVertexNormals();
    let b = new Ie(A, new Je({ map: e(p) }));
    i.add(b);
  };
  s(true), s(false);
  {
    let p = [], y = [], S = 0, x = [];
    for (let E = 0; E <= t; E++) {
      let w = E / t;
      x.push([kl(w), Nh + w * 1.115, Pe(0.098, 0.082, w)]);
    }
    for (let E = t; E >= 0; E--) {
      let w = E / t;
      x.push([-kl(w), Nh + w * 1.115, Pe(0.098, 0.082, w)]);
    }
    x.push(x[0]);
    for (let [E, w, v] of x) p.push(E, w, -v - 2e-3, E, w, v + 2e-3), S++;
    for (let E = 0; E < S - 1; E++) {
      let w = E * 2;
      y.push(w, w + 1, w + 2, w + 1, w + 3, w + 2);
    }
    let A = new xt();
    A.setAttribute("position", new at(p, 3)), A.setIndex(y), A.computeVertexNormals();
    let b = new Ie(A, new Je({ color: "#5e2810", side: At }));
    i.add(b);
  }
  let r = (p, y, S, x, A, b, E, w, v, M) => {
    let B = [], F = [];
    for (let j = 0; j <= 24; j++) {
      let ce = j / 24, Se = Pe(p, y, ce), Fe = Pe(S, x, ce) / 2, ie = Pe(b, E, ce), oe = A(Se);
      for (let _e = 0; _e <= 14; _e++) {
        let X = -1 + 2 * _e / 14;
        B.push(X * Fe, Se, oe + v * X * X);
      }
      for (let _e = 0; _e <= 14; _e++) {
        let X = 1 - 2 * _e / 14;
        B.push(X * Fe, Se, oe + v + (M ? ie * Math.sqrt(Math.max(0, 1 - X * X * 0.98)) : ie));
      }
    }
    let k = 30;
    for (let j = 0; j < 24; j++) for (let ce = 0; ce < k; ce++) {
      let Se = j * k + ce, Fe = j * k + (ce + 1) % k, ie = Se + k, oe = Fe + k;
      F.push(Se, ie, Fe, Fe, ie, oe);
    }
    let O = (j, ce) => {
      let Se = B.length / 3, Fe = Pe(p, y, j / 24);
      B.push(0, Fe, A(Fe) + v + Pe(b, E, j / 24) * 0.4);
      for (let ie = 0; ie < k; ie++) {
        let oe = j * k + ie, _e = j * k + (ie + 1) % k;
        ce ? F.push(Se, oe, _e) : F.push(Se, _e, oe);
      }
    };
    O(0, true), O(24, false);
    let q = new xt();
    q.setAttribute("position", new at(B, 3)), q.setIndex(F), q.computeVertexNormals();
    let W = new Ie(q, w);
    return i.add(W), W;
  }, o = new Je({ color: "#0d0a09" });
  r(To, kt, 0.092, 0.044, (p) => Vl(p) + Pe(0.0125, 3e-3, (p - To) / (kt - To)), 0.01, 7e-3, o, 5e-3, false);
  let a = new Je({ color: "#6a3013" });
  r(1.2, kt + 0.01, 0.058, 0.043, (p) => Vl(p) + Pe(0.0125, 3e-3, (p - To) / (kt - To)) + 0.011, 0.036, 0.026, a, 4e-3, true);
  let l = lt(0.052, 0.13, 0.085, a, 0, 1.225, -0.085, i);
  l.rotation.x = 0.05;
  let c = new rt();
  c.position.set(0, kt, Vl(kt) + 0.012), c.rotation.x = 0.16, i.add(c), lt(0.044, 0.012, 0.012, be.ivory, 0, 2e-3, -8e-3, c);
  for (let p of [-1, 1]) lt(0.01, 0.2, 0.05, a, p * 0.021, 0.1, 0.018, c);
  lt(0.036, 0.2, 0.012, a, 0, 0.1, 0.04, c);
  let h = [];
  for (let p = 0; p <= 60; p++) {
    let y = p / 60 * Math.PI * 3.4, S = 0.052 * Math.exp(-y * 0.16);
    h.push(N(0, 0.235 + Math.sin(y + Math.PI * 1.35) * S, 0.012 - Math.cos(y + Math.PI * 1.35) * S));
  }
  let u = new Ie(new fs(new Hi(h), 90, 0.016, 10), a);
  u.scale.x = 1.35, c.add(u);
  for (let p of [-1, 1]) {
    let y = new Ie(new zt(0.013, 14, 10), a);
    y.position.set(p * 0.026, 0.238, 0.012), c.add(y);
  }
  for (let p = 0; p < 4; p++) {
    let y = p % 2 ? 1 : -1, S = 0.045 + p * 0.042, x = ut(4e-3, 4e-3, 0.05, be.brass, y * 0.045, S, 0.02, c, 10);
    x.rotation.z = Math.PI / 2;
    let A = ut(0.014, 0.014, 6e-3, be.brass, y * 0.072, S, 0.02, c, 18);
    A.rotation.z = Math.PI / 2, A.scale.set(1, 1, 1.5);
    let b = ut(0.012, 0.012, 6e-3, be.brass, y * 0.03, S, 0.028, c, 16);
    b.rotation.x = Math.PI / 2;
  }
  let d = new nn();
  d.moveTo(-0.062, 0), d.lineTo(-0.036, 0), d.quadraticCurveTo(-0.022, 0.035, 0, 0.035), d.quadraticCurveTo(0.022, 0.035, 0.036, 0), d.lineTo(0.062, 0), d.quadraticCurveTo(0.05, 0.03, 0.058, 0.055), d.quadraticCurveTo(0.034, 0.075, 0.046, 0.118), d.quadraticCurveTo(0, 0.146, -0.046, 0.118), d.quadraticCurveTo(-0.034, 0.075, -0.058, 0.055), d.quadraticCurveTo(-0.05, 0.03, -0.062, 0);
  let f = new Ti();
  f.absellipse(0, 0.078, 0.013, 0.016, 0, Math.PI * 2), d.holes.push(f);
  let m = new Ie(new Un(d, { depth: 0.014, bevelEnabled: true, bevelSize: 15e-4, bevelThickness: 2e-3, bevelSegments: 1 }), new Je({ color: "#d2a469" }));
  m.rotation.x = -Math.PI / 2, m.position.set(0, Bn + 7e-3, -0.128), i.add(m), r(0.19, 0.44, 0.04, 0.082, (p) => Pe(-0.155, -0.215, (p - 0.19) / 0.25), 0.01, 0.01, o, 6e-3, false), Zt(N(0, 0, 0), N(0, 0.15, 0), 5e-3, be.steel, i), ut(0.017, 0.013, 0.035, be.black, 0, 0.125, 0, i);
  let _ = new Ie(new zt(0.011, 14, 10), be.rubber);
  _.position.y = 8e-3, i.add(_);
  let g = [0, 1, 2, 3].map((p) => {
    let y = Pe(21e-4, 12e-4, p / 3), S = 30, x = new Ln(y, y, 1, 6, S, true), A = new Ie(x, be.string);
    A.frustumCulled = false, i.add(A);
    let b = x.attributes.position.array.slice(), E = kt + 0.06, w = 0.43, v = (M, I, L) => {
      let B = x.attributes.position;
      for (let F = 0; F < B.count; F++) {
        let k = b[F * 3 + 1] + 0.5, O = Pe(w, E, k), q;
        if (O < Bn) {
          let ce = (Bn - O) / (Bn - w);
          q = ei(p, Bn).lerp(N(Fh(p, Bn) * 0.8, w, -0.222), ce);
        } else if (O > kt) {
          let ce = (O - kt) / (E - kt);
          q = ei(p, kt).lerp(N(Fh(p, kt) * 0.8, E, -0.1), ce);
        } else q = ei(p, O);
        let W = 0, j = 1;
        if (O > Bn && O < M && I > 0) {
          let ce = Math.sin(Math.PI * (O - Bn) / (M - Bn));
          W = ce * I * Math.sin(L), j = 1 + ce * I * 420;
        }
        if (O >= M && O < kt && M < kt - 1e-3) {
          let ce = ft((kt - O) / (kt - M));
          q.z += 4e-3 * ce * cn(kt, M, O);
        }
        B.setXYZ(F, q.x + W + b[F * 3] * j, q.y, q.z + b[F * 3 + 2]);
      }
      B.needsUpdate = true;
    };
    return v(kt, 0, 0), { mesh: A, update: v };
  });
  return { group: i, strings: g };
}
var wo = { ride: N(0.6, 0.965, -0.2), hat: N(-0.5, 0.845, -0.06), snare: N(-0.175, 0.668, 0.02), rim: N(-0.075, 0.68, -0.125), crash: N(-0.385, 1.158, -0.215), kick: N(0, 0.28, -0.2) };
function ff() {
  let i = new rt();
  i.name = "drums";
  let t = new Je({ color: "#c8263a" }), n = (b, E, w, v, M, I = 0) => {
    let L = new rt();
    L.position.set(w, v, M), L.rotation.x = I, i.add(L), ut(b, b, E, t, 0, 0, 0, L, 48, true);
    let B = ut(b * 0.99, b * 0.99, 4e-3, be.skinHead, 0, E / 2 + 2e-3, 0, L, 48);
    let F = ut(b * 0.99, b * 0.99, 4e-3, be.skinHead, 0, -E / 2 - 2e-3, 0, L, 48);
    for (let k of [-1, 1]) {
      let O = new Ie(new Jn(b + 4e-3, 65e-4, 8, 56), be.chrome);
      O.rotation.x = Math.PI / 2, O.position.y = k * (E / 2 + 2e-3), L.add(O);
    }
    for (let k = 0; k < 8; k++) {
      let O = k / 8 * Math.PI * 2 + 0.2;
      Zt(N(Math.cos(O) * (b + 0.01), -E / 2, Math.sin(O) * (b + 0.01)), N(Math.cos(O) * (b + 0.01), E / 2, Math.sin(O) * (b + 0.01)), 3e-3, be.chrome, L, 6);
      let q = ut(8e-3, 8e-3, 0.05, be.chrome, Math.cos(O) * (b + 8e-3), 0, Math.sin(O) * (b + 8e-3), L, 8);
    }
    return L;
  }, s = n(0.255, 0.36, 0, 0.285, -0.4);
  s.rotation.x = Math.PI / 2;
  {
    let b = hn(512, 512, (w, v, M) => {
      w.fillStyle = "#efe4cd", w.fillRect(0, 0, v, M), w.strokeStyle = "#8e1a26", w.lineWidth = 10, w.beginPath(), w.arc(v / 2, M / 2, 214, 0, 7), w.stroke(), w.lineWidth = 3, w.beginPath(), w.arc(v / 2, M / 2, 196, 0, 7), w.stroke(), w.save(), w.translate(v / 2, M / 2), w.strokeStyle = "#8e1a26", w.lineCap = "round", w.lineWidth = 9;
      for (let I = 0; I < 6; I++) {
        w.rotate(Math.PI / 3), w.beginPath(), w.moveTo(0, 0), w.lineTo(0, -140);
        for (let L of [60, 100]) w.moveTo(0, -L), w.lineTo(28, -L - 30), w.moveTo(0, -L), w.lineTo(-28, -L - 30);
        w.stroke();
      }
      w.restore();
    }), E = new Ie(new hs(0.25, 48), new Je({ map: b }));
    E.position.set(0, 0.285, -0.5865), E.rotation.y = Math.PI, i.add(E);
  }
  for (let b of [-1, 1]) Zt(N(b * 0.2, 0.16, -0.5), N(b * 0.33, 0, -0.56), 7e-3, be.chrome, i);
  n(0.178, 0.14, -0.175, 0.59, 0.02, 0.05), n(0.2, 0.36, 0.46, 0.4, 0.1);
  let r = n(0.15, 0.2, 0.1, 0.72, -0.36, 0.32);
  Zt(N(0.1, 0.55, -0.38), N(0.1, 0.62, -0.37), 0.012, be.chrome, i);
  let o = (b, E, w) => {
    Zt(N(b, 0.1, E), N(b, w, E), 9e-3, be.chrome, i);
    for (let v = 0; v < 3; v++) {
      let M = v / 3 * Math.PI * 2 + 0.5;
      Zt(N(b, 0.24, E), N(b + Math.cos(M) * 0.22, 0.012, E + Math.sin(M) * 0.22), 7e-3, be.chrome, i);
    }
  };
  o(-0.175, 0.02, 0.5);
  let a = (b) => {
    let E = [];
    for (let w = 0; w <= 20; w++) {
      let v = w / 20;
      E.push(new pe(4e-3 + v * b, v < 0.16 ? 0.02 * (1 - Math.pow(v / 0.16, 2)) * 0.9 + 4e-3 : 4e-3 - 0.012 * Math.pow((v - 0.16) / 0.84, 1.6)));
    }
    return new Wi(E, 56);
  }, c = new Je({ color: "#e3aa45", map: ART.rings(), side: At });
  let h = (b, E, w, v, M, I) => {
    let L = new rt();
    L.position.set(E, w, v), L.rotation.set(M, 0, I), i.add(L);
    let B = new rt();
    L.add(B);
    let F = new Ie(a(b), c);
    return B.add(F), ut(7e-3, 7e-3, 0.05, be.chrome, 0, 0.03, 0, B, 10), ut(0.011, 0.011, 0.012, be.felt, 0, 0.026, 0, B, 12), B;
  };
  o(0.72, -0.34, 0.97);
  let u = h(0.255, 0.72, 0.985, -0.34, 0.16, 0.1);
  o(-0.47, -0.4, 1.13);
  let d = h(0.205, -0.47, 1.145, -0.4, 0.18, -0.12);
  o(-0.55, -0.08, 0.93);
  let f = h(0.178, -0.55, 0.815, -0.08, Math.PI, 0), m = h(0.178, -0.55, 0.845, -0.08, 0, 0), _ = new rt();
  _.position.set(-0.5, 0.02, 0.24), i.add(_);
  let g = new rt();
  g.position.set(0, 0.012, 0.03), _.add(g), lt(0.09, 8e-3, 0.25, be.chrome, 0, 0, -0.125, g);
  let p = new rt();
  p.position.set(0.05, 0.018, 0.075), i.add(p), lt(0.09, 8e-3, 0.25, be.chrome, 0, 0, -0.125, p);
  let y = new rt();
  y.position.set(0.05, 0.1, -0.16), i.add(y), Zt(N(0, 0, 0), N(0, 0.19, 0), 4e-3, be.chrome, y);
  let S = new Ie(new zt(0.026, 16, 12), be.felt);
  S.position.y = 0.2, y.add(S);
  let x = new rt();
  x.position.set(0.02, 0, 0.47), i.add(x), ut(0.165, 0.155, 0.075, be.leather, 0, 0.5, 0, x, 40), ut(0.015, 0.015, 0.42, be.chrome, 0, 0.27, 0, x);
  for (let b = 0; b < 3; b++) {
    let E = b / 3 * Math.PI * 2;
    Zt(N(0, 0.22, 0), N(Math.cos(E) * 0.21, 0.012, Math.sin(E) * 0.21), 8e-3, be.chrome, x);
  }
  let A = () => {
    let b = new rt(), E = new Ie(new Ln(42e-4, 72e-4, 0.4, 10), be.stick);
    E.position.y = -0.2, b.add(E);
    let w = new Ie(new zt(62e-4, 12, 10), be.stick);
    return w.scale.y = 1.4, b.add(w), i.add(b), b;
  };
  return { group: i, sticks: { R: A(), L: A() }, ride: u, crash: d, hatT: m, beater: y, hatP: g, kickP: p };
}
function pf() {
  let i = new rt();
  i.name = "sleigh";
  let e = new Je({ color: "#6b2f18" });
  ut(0.0135, 0.015, 0.135, e, 0, 0, 0, i, 20);
  let t = new Ie(new zt(0.019, 20, 14), e);
  t.position.y = -0.07, i.add(t), ut(0.0175, 0.0175, 0.016, be.brass, 0, 0.072, 0, i, 24), ut(0.0155, 0.0165, 0.185, e, 0, 0.17, 0, i, 20);
  let n = new Ie(new zt(0.017, 18, 12), e);
  n.position.y = 0.264, i.add(n);
  let s = [], r = new Je({ color: "#f0bd55" });
  for (let a = 0; a < 4; a++) for (let l = 0; l < 5; l++) {
    let c = (l + a % 2 * 0.5) / 5 * Math.PI * 2, h = new rt();
    h.position.set(Math.cos(c) * 0.017, 0.1 + a * 0.046, Math.sin(c) * 0.017), h.quaternion.setFromUnitVectors(N(0, 0, 1), N(Math.cos(c), 0, Math.sin(c)));
    let u = new Ie(new zt(0.0175, 22, 16), r);
    u.position.z = 0.017, h.add(u);
    let d = new Ie(new Jn(0.0176, 14e-4, 6, 24), be.gold);
    d.position.z = 0.017, d.rotation.x = Math.PI / 2, h.add(d);
    for (let f of [0, Math.PI / 2]) {
      let m = new Ie(new dn(0.022, 26e-4, 5e-3), be.rubber);
      m.position.z = 0.0335, m.rotation.z = f, h.add(m);
    }
    i.add(h), s.push(h);
  }
  let o = new Je({ color: "#1f6b43", side: At });
  for (let a of [-1, 1]) {
    let l = new Ie(new Jn(0.016, 52e-4, 8, 22), o);
    l.scale.set(1.3, 0.75, 0.8), l.position.set(a * 0.019, -0.062, 0.021), l.rotation.z = a * 0.4, i.add(l);
    let c = new Ie(new Gt(0.011, 0.07), o);
    c.position.set(a * 0.01, -0.098, 0.02), c.rotation.set(0.15, 0, a * 0.22), i.add(c);
  }
  return { group: i, balls: s };
}
var Ht = -3.3;
function mf(i) {
  let e = new rt(), t = Ri(20261225), h = new Je({ map: ART.wall(), name: "wall" }), u = 0.55, d = new nn();
  d.moveTo(-5.2, -0.2), d.lineTo(5.2, -0.2), d.lineTo(5.2, 4.4), d.lineTo(-5.2, 4.4), d.closePath();
  let f = -1.55, m = 0.95, _ = 1.55, g = 1.65, p = new Ti();
  p.moveTo(f - _ / 2, m), p.lineTo(f + _ / 2, m), p.lineTo(f + _ / 2, m + g - 0.5), p.absarc(f, m + g - 0.62 + 0, _ / 2, 0, Math.PI, false), p.lineTo(f - _ / 2, m), d.holes.push(p);
  let y = new lo(d, 24);
  {
    let U = y.attributes.position, Z = y.attributes.uv;
    for (let J = 0; J < U.count; J++) Z.setXY(J, U.getX(J) * u, U.getY(J) * u);
  }
  let S = new Ie(y, h);
  S.position.z = Ht, e.add(S);
  for (let U of [-1, 1]) {
    let Z = new Ie(new Gt(9, 4.6), h.clone()), J = Z.geometry.attributes.uv;
    for (let xe = 0; xe < J.count; xe++) J.setXY(xe, J.getX(xe) * 9 * u, J.getY(xe) * 4.6 * u);
    Z.position.set(U * 5, 2.1, Ht + 4.5), Z.rotation.y = -U * Math.PI / 2, e.add(Z);
  }
  let x = new Je({ map: So([74, 36, 20], 512, 512, 21) });
  for (let U = -5; U < 5.1; U += 0.62) {
    if (U > 2.3 && U < 3.9) continue;
    let Z = lt(0.585, 0.78, 0.03, x, U, 0.39, Ht + 0.02, e);
    let J = lt(0.4, 0.52, 0.014, x, U, 0.4, Ht + 0.04, e);
  }
  lt(7.4, 0.05, 0.07, be.lacquerIn, -1.42, 0.8, Ht + 0.04, e), lt(1.2, 0.05, 0.07, be.lacquerIn, 4.6, 0.8, Ht + 0.04, e), lt(10.2, 0.09, 0.05, be.lacquerIn, 0, 0.045, Ht + 0.03, e);
  let A = hn(1024, 1024, (U, Z, J) => {
    let xe = U.createLinearGradient(0, 0, 0, J);
    xe.addColorStop(0, "#0a1633"), xe.addColorStop(0.6, "#1d3767"), xe.addColorStop(1, "#3a5688"), U.fillStyle = xe, U.fillRect(0, 0, Z, J);
    for (let Re = 0; Re < 13; Re++) {
      let we = Re * Z / 12 - 40, de = 70 + t() * 70, Ue = 180 + t() * 330;
      U.fillStyle = `rgb(${12 + t() * 10 | 0},${20 + t() * 12 | 0},${44 + t() * 18 | 0})`, U.fillRect(we, J - Ue, de, Ue);
      for (let Ke = 0; Ke < Ue / 26; Ke++) for (let nt = 0; nt < de / 20; nt++) t() > 0.62 && (U.fillStyle = `rgba(255,${196 + t() * 40 | 0},${110 + t() * 70 | 0},${0.35 + t() * 0.6})`, U.fillRect(we + 8 + nt * 19, J - Ue + 12 + Ke * 25, 9, 12));
    }
    U.filter = "blur(9px)";
    for (let Re = 0; Re < 26; Re++) U.fillStyle = `hsla(${[38, 30, 8, 210][t() * 4 | 0]} 95% 68% / .55)`, U.beginPath(), U.arc(t() * Z, J * 0.72 + t() * J * 0.27, 8 + t() * 20, 0, 7), U.fill();
    U.filter = "none";
  }), b = new Ie(new Gt(3.4, 3.4), new tn({ map: A, color: "#9fb2dd" }));
  b.position.set(f, m + g / 2 + 0.1, Ht - 1.4), e.add(b);
  let E = 420, w = new Float32Array(E * 3), v = Array.from({ length: E }, () => [t(), t(), t(), 0.5 + t() * 0.6, t() * 9]), M = new xt();
  M.setAttribute("position", new Et(w, 3));
  let I = hn(64, 64, (U) => {
    let Z = U.createRadialGradient(32, 32, 0, 32, 32, 31);
    Z.addColorStop(0, "rgba(255,255,255,1)"), Z.addColorStop(0.45, "rgba(255,255,255,.8)"), Z.addColorStop(1, "rgba(255,255,255,0)"), U.fillStyle = Z, U.fillRect(0, 0, 64, 64);
  }), L = new Kr(M, new tr({ map: I, size: 0.034, transparent: true, depthWrite: false, color: "#e6eeff" }));
  L.frustumCulled = false, e.add(L);
  let B = new Je({ color: "#2a130a" }), F = Ht - 0.02;
  lt(_ + 0.12, 0.07, 0.16, B, f, m - 0.02, F + 0.04, e);
  for (let U of [-1, 1]) lt(0.06, g - 0.6, 0.12, B, f + U * _ / 2, m + (g - 0.6) / 2, F, e);
  {
    let U = new Ie(new Jn(_ / 2, 0.034, 10, 40, Math.PI), B);
    U.position.set(f, m + g - 0.62, F), U.scale.z = 1.7, e.add(U);
  }
  lt(0.03, g + 0.13, 0.05, B, f, m + g / 2 + 0.07, F - 0.03, e);
  for (let U of [0.52, 1.03]) lt(_, 0.028, 0.05, B, f, m + U, F - 0.03, e);
  let k = new Je({ color: "#dfe9ff" });
  for (let U = 0; U < 9; U++) {
    let Z = new Ie(new zt(0.1 + t() * 0.05, 14, 8), k);
    Z.scale.set(1.3, 0.32 + t() * 0.2, 0.5), Z.position.set(f - _ / 2 + 0.1 + U * 0.17, m + 0.02, Ht - 0.1), e.add(Z);
  }
  let j = new Hi(Array.from({ length: 15 }, (U, Z) => {
    let J = Math.PI * (1 - Z / 14);
    return N(f + Math.cos(J) * (_ / 2 + 0.06), m + g - 0.62 + Math.sin(J) * (_ / 2 + 0.06), Ht + 0.07);
  })), ce = [], Se = 0;
  for (let U = 0; U < 22; U++) ce.push({ p: j.getPoint(U / 21).add(N((t() - 0.5) * 0.05, (t() - 0.5) * 0.05, 0.05)), c: U % 4, ph: t() * 6 });
  let Fe = (U, Z, J, xe) => {
    let Re = new us(U, U.clone().lerp(Z, 0.5).add(N(0, -J * 2, 0)), Z), we = new Ie(new fs(Re, 40, 5e-3, 5), be.black);
    e.add(we);
    for (let de = 1; de < xe; de++) {
      let Ue = Re.getPoint(de / xe);
      ce.push({ p: Ue.add(N(0, -0.055, 0)), c: Se, ph: t() * 6 });
      let Ke = ut(0.012, 0.012, 0.04, be.black, Ue.x, Ue.y + 0.035, Ue.z, e, 8);
    }
  };
  Fe(N(-4.9, 3.35, -2.9), N(-1.6, 3.5, -2.6), 0.36, 11), Fe(N(-1.6, 3.5, -2.6), N(1.8, 3.45, -2.6), 0.4, 11), Fe(N(1.8, 3.45, -2.6), N(4.9, 3.3, -2.9), 0.36, 10), Fe(N(-4.9, 3.2, -0.4), N(-1.6, 3.5, -2.6), 0.45, 11), Fe(N(4.9, 3.2, -0.4), N(1.8, 3.45, -2.6), 0.45, 11);
  let ie = -3.95, oe = -2.45;
  {
    e.add(ART.tree(ie, oe)), e.add(ART.ring(_ / 2 + 0.06, 0.055, Math.PI, f, m + g - 0.62, Ht + 0.07)), ut(0.05, 0.06, 0.4, be.lacquerIn, ie, 0.2, oe, e), ut(0.24, 0.19, 0.26, be.gold, ie, 0.13, oe, e, 30);
    let xe = ["#b3131f", "#c9942f", "#d9d2c2", "#7e1220"];
    for (let de = 0; de < 64; de++) {
      let Ue = 0.03 + 0.9 * (de / 64), Ke = de * 2.4, nt = Ue * 7 % 1, Mt = (1 - Ue) * 0.78 * (1 - 0.34 * nt) + 0.05, _n = new Ie(new zt(0.036 + t() * 0.012, 18, 14), new Je({ color: xe[de % 4] }));
      _n.position.set(ie + Math.cos(Ke) * Mt, 0.3 + Ue * 2.05, oe + Math.sin(Ke) * Mt), e.add(_n);
    }
    for (let de = 0; de < 90; de++) {
      let Ue = 0.02 + 0.94 * (de / 90), Ke = de * 1.35, nt = Ue * 7 % 1, Mt = (1 - Ue) * 0.78 * (1 - 0.34 * nt) + 0.06;
      ce.push({ p: N(ie + Math.cos(Ke) * Mt, 0.33 + Ue * 2.05, oe + Math.sin(Ke) * Mt), c: 4 + de % 2, ph: t() * 6 });
    }
    let Re = new nn();
    for (let de = 0; de < 10; de++) {
      let Ue = de * Math.PI / 5 + Math.PI / 2, Ke = de % 2 ? 0.055 : 0.13;
      de ? Re.lineTo(Math.cos(Ue) * Ke, Math.sin(Ue) * Ke) : Re.moveTo(Math.cos(Ue) * Ke, Math.sin(Ue) * Ke);
    }
    let we = new Ie(new Un(Re, { depth: 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.012, bevelSegments: 2 }), new tn({ color: new Ve(3.2, 2.1, 0.8) }));
    we.position.set(ie, 2.49, oe), e.add(we);
    for (let [de, Ue, Ke, nt, Mt] of [[-3.35, -2.15, 0.34, 0.26, "#8e1a26"], [-4.35, -1.75, 0.3, 0.36, "#1f4a3a"], [-3.72, -1.72, 0.24, 0.18, "#c9942f"]]) {
      let _n = lt(Ke, nt, Ke * 0.8, new Je({ color: Mt }), de, nt / 2, Ue, e);
      _n.rotation.y = t();
      let wn = new Je({ color: "#efe4cd" }), Pi = lt(0.035, nt + 4e-3, Ke * 0.8 + 4e-3, wn, 0, 0, 0, _n);
      lt(Ke + 4e-3, nt + 4e-3, 0.035, wn, 0, 0, 0, _n);
    }
  }
  let _e = [[1, 0.62, 0.24], [1, 0.25, 0.12], [0.35, 0.75, 0.45], [0.4, 0.6, 1], [1, 0.7, 0.32], [1, 0.55, 0.2]], X = new Gi(new zt(0.0165, 10, 8), new tn(), ce.length);
  {
    let U = new ot();
    ce.forEach((Z, J) => {
      let xe = Z.c === 0 && Z.p.y > 2.7 ? 1.7 : 0.85;
      U.makeScale(xe, xe * 1.15, xe).setPosition(Z.p), X.setMatrixAt(J, U), X.setColorAt(J, new Ve(1, 1, 1));
    });
  }
  e.add(X);
  let ne = 3.1, he = new rt();
  he.position.set(ne, 0, Ht + 0.04), e.add(he);
  let le = new Je({ map: So([88, 30, 22], 512, 1024, 31) });
  lt(1.04, 2.18, 0.06, le, 0, 1.09, 0, he);
  for (let U of [-0.57, 0.57]) lt(0.1, 2.3, 0.1, B, U, 1.15, 0.01, he);
  lt(1.26, 0.11, 0.11, B, 0, 2.27, 0.01, he);
  for (let U of [-0.24, 0.24]) lt(0.36, 0.62, 0.03, le, U, 0.46, 0.035, he);
  let Te = new Ie(new Gt(0.8, 1), new tn({ map: A, color: "#7f95c4" }));
  Te.position.set(0, 1.48, 0.034), he.add(Te);
  for (let [U, Z, J, xe] of [[0.86, 0.05, 0, 0.96], [0.86, 0.05, 0, 2], [0.05, 1.08, -0.42, 1.48], [0.05, 1.08, 0.42, 1.48], [0.025, 1, 0, 1.48], [0.8, 0.025, 0, 1.48]]) lt(U, Z, 0.035, le, J, xe, 0.045, he);
  let Ze = new Ie(new zt(0.032, 18, 14), be.brass);
  Ze.position.set(-0.45, 1, 0.09), he.add(Ze);
  {
    he.add(ART.ring(0.17, 0.05, Math.PI * 2, 0, 1.62, 0.085));
    for (let Re = 0; Re < 9; Re++) {
      let we = Re * 0.7, de = new Ie(new zt(0.017, 12, 10), new Je({ color: "#c21a26" }));
      de.position.set(Math.cos(we) * 0.175, 1.62 + Math.sin(we) * 0.175, 0.13), he.add(de);
    }
  }
  let tt = new tn({ map: i, transparent: true, blending: li, depthWrite: false, color: new Ve(1.6, 1.6, 1.6) }), P = new Ie(new Gt(2.3, 2.3 * 0.36), tt);
  P.position.set(1.05, 2.42, Ht + 0.09), e.add(P);
  let re = (U, Z, J, xe, Re) => {
    lt(J + 0.07, xe + 0.07, 0.03, be.gold, U, Z, Ht + 0.03, e);
    let we = new Ie(new Gt(J, xe), new Je({ map: hn(256, 256, (de, Ue, Ke) => {
      de.fillStyle = `hsl(${Re} 30% 78%)`, de.fillRect(0, 0, Ue, Ke);
      for (let nt = 0; nt < 9; nt++) de.fillStyle = `hsl(${Re + t() * 70 - 35} ${40 + t() * 30}% ${22 + t() * 45}%)`, de.beginPath(), de.ellipse(t() * Ue, t() * Ke, 20 + t() * 70, 14 + t() * 60, t() * 3, 0, 7), de.fill();
      de.strokeStyle = "#17110d", de.lineWidth = 4;
      for (let nt = 0; nt < 4; nt++) de.beginPath(), de.moveTo(t() * Ue, t() * Ke), de.bezierCurveTo(t() * Ue, t() * Ke, t() * Ue, t() * Ke, t() * Ue, t() * Ke), de.stroke();
    }) }));
    we.position.set(U, Z, Ht + 0.05), e.add(we);
  };
  re(-2.95, 1.75, 0.42, 0.56, 20), re(0.05, 1.45, 0.34, 0.44, 205), re(2.12, 1.42, 0.32, 0.42, 350);
  let te = ART.floor();
  te.repeat.set(2.4, 2.4 * 0.5 * 1.6);
  let ee = new Je({ map: te }), se = new Ie(new dn(10.2, 0.2, 5.1), [ee, ee, ee, ee, ee, ee]);
  se.position.set(0, -0.1, Ht + 2.55), e.add(se), lt(10.2, 0.17, 0.03, be.lacquerIn, 0, -0.1, Ht + 5.115, e);
  let ye = te.clone();
  ye.repeat.set(3, 3);
  let me = new Ie(new Gt(12, 9), new Je({ map: ye, color: "#8d8078" }));
  me.rotation.x = -Math.PI / 2, me.position.set(0, -0.2, Ht + 9.5), e.add(me);
  let ue = hn(1024, 640, (U, Z, J) => {
    U.fillStyle = "#5d1420", U.fillRect(0, 0, Z, J);
    let xe = (we, de, Ue) => {
      U.strokeStyle = de, U.lineWidth = Ue, U.strokeRect(we, we, Z - 2 * we, J - 2 * we);
    };
    xe(14, "#c49a5a", 10), xe(40, "#1e2a44", 30), xe(66, "#c49a5a", 5), xe(92, "#7e2a30", 20);
    let Re = (we, de, Ue, Ke, nt) => {
      U.save(), U.translate(we, de);
      for (let Mt = 0; Mt < 8; Mt++) U.rotate(Math.PI / 4), U.fillStyle = Mt % 2 ? Ke : nt, U.beginPath(), U.ellipse(0, -Ue * 0.55, Ue * 0.2, Ue * 0.5, 0, 0, 7), U.fill();
      U.fillStyle = "#e0c48c", U.beginPath(), U.arc(0, 0, Ue * 0.17, 0, 7), U.fill(), U.restore();
    };
    for (let we = 0; we < 13; we++) for (let de = 0; de < 7; de++) (we + de) % 2 === 0 && Re(134 + we * 63, 132 + de * 63, 17, "#c49a5a", "#31405f");
    U.save(), U.translate(Z / 2, J / 2);
    for (let [we, de, Ue] of [[250, 170, "#c49a5a"], [240, 160, "#1e2a44"], [205, 134, "#c49a5a"], [198, 127, "#7e2a30"]]) {
      U.fillStyle = Ue, U.beginPath();
      for (let Ke = 0; Ke <= 96; Ke++) {
        let nt = Ke / 96 * Math.PI * 2, Mt = 1 + 0.055 * Math.cos(nt * 16);
        U.lineTo(Math.cos(nt) * we * Mt, Math.sin(nt) * de * Mt);
      }
      U.fill();
    }
    U.restore();
    for (let we = 0; we < 12; we++) {
      let de = we / 12 * Math.PI * 2;
      Re(Z / 2 + Math.cos(de) * 222, J / 2 + Math.sin(de) * 147, 15, "#e0c48c", "#8e4a3a"), Re(Z / 2 + Math.cos(de) * 120, J / 2 + Math.sin(de) * 78, 24, "#c49a5a", "#31405f");
    }
    Re(Z / 2, J / 2, 52, "#1e2a44", "#e0c48c");
    for (let we = 0; we < 34; we++) Re(24 + we * 29.5, 40, 11, "#c49a5a", "#8e4a3a"), Re(24 + we * 29.5, J - 40, 11, "#c49a5a", "#8e4a3a");
    
  }), Be = new Ie(new Gt(4.6, 2.75), new Je({ map: ue }));
  Be.rotation.x = -Math.PI / 2, Be.position.set(0.75, 4e-3, -0.65), e.add(Be);
  let C = [], T = new tn({ color: "#070505" }), G = (U, Z, J) => {
    let xe = new rt();
    xe.position.set(U, -0.2, Z), ut(0.36, 0.36, 0.028, be.lacquerIn, 0, 0.735, 0, xe, 48), ut(0.37, 0.37, 8e-3, be.lacquerIn, 0, 0.722, 0, xe, 48), ut(0.025, 0.025, 0.7, T, 0, 0.36, 0, xe), ut(0.2, 0.22, 0.03, T, 0, 0.015, 0, xe, 32);
    let Re = ut(0.045, 0.04, 0.075, new Je({ color: "#b5402a", transparent: true, opacity: 0.55, emissive: "#ff6a1e", emissiveIntensity: 0.9 }), 0.02, 0.79, -0.08, xe, 24);
    let we = new Ie(new zt(0.012, 10, 10), new tn({ color: new Ve(5, 2.6, 0.8) }));
    we.scale.set(0.8, 1.9, 0.8), we.position.set(0.02, 0.815, -0.08), xe.add(we), C.push({ l: we, p: we.position.clone() });
    let de = [["#f1ebe0"], ["#23304e"], ["#7e1a24"]];
    for (let Ue = 0; Ue < J; Ue++) {
      let Ke = Ue / 3 * Math.PI * 2 + 0.9, nt = new rt();
      nt.position.set(Math.cos(Ke) * 0.185, 0.75, Math.sin(Ke) * 0.17 + 0.03), nt.rotation.y = Ke * 1.7;
      let Mt = new Je({ color: de[Ue][0], side: At }), _n = new Wi([[0, 4e-3], [0.022, 4e-3], [0.026, 0.01], [0.036, 0.035], [0.04, 0.062], [0.0385, 0.062], [0.034, 0.035], [0.024, 0.012], [0, 0.01]].map((ji) => new pe(ji[0], ji[1])), 36), wn = new Ie(_n, Mt);
      wn.position.y = 0.012, nt.add(wn);
      let Pi = new Ie(new Wi([[0, 2e-3], [0.04, 3e-3], [0.066, 0.012], [0.066, 0.014], [0.04, 6e-3], [0, 5e-3]].map((ji) => new pe(ji[0], ji[1])), 40), Mt);
      nt.add(Pi);
      let Cs = new Ie(new Jn(0.016, 4e-3, 8, 20, Math.PI * 1.2), Mt);
      Cs.position.set(0.045, 0.046, 0), Cs.rotation.z = -Math.PI * 0.6, nt.add(Cs);
      let br = new Ie(new hs(0.036, 30), new Je({ color: "#2a130a" }));
      br.rotation.x = -Math.PI / 2, br.position.y = 0.063, nt.add(br), xe.add(nt);
    }
    return e.add(xe), xe;
  };
  G(0.55, 2.95, 3), G(-1.75, 3.25, 0), G(2.75, 3.35, 0);
  let fe = new tn({ map: hn(64, 128, (U, Z, J) => {
    let xe = U.createRadialGradient(Z / 2, J / 2, 2, Z / 2, J / 2, Z / 2);
    xe.addColorStop(0, "rgba(255,240,220,.5)"), xe.addColorStop(1, "rgba(255,240,220,0)"), U.setTransform(1, 0, 0, 2, 0, -J / 2), U.fillStyle = xe, U.fillRect(0, 0, Z, J);
  }), transparent: true, opacity: 0.35, depthWrite: false, blending: li }), Q = [];
  for (let U = 0; U < 3; U++) for (let Z = 0; Z < 3; Z++) {
    let J = new Ie(new Gt(0.05, 0.1), fe.clone());
    e.add(J), Q.push(J);
  }
  let ke = {}, He = (U, Z, J) => {
    ke[U] = 1;
    let Mt = ut(0.075, 0.095, 0.22, be.black, Z.x, Z.y, Z.z, e, 20);
    Mt.quaternion.setFromUnitVectors(N(0, -1, 0), J.clone().sub(Z).normalize()), Mt.position.addScaledVector(J.clone().sub(Z).normalize(), -0.06);
  };
  He("piano", N(-0.85, 3.75, 2.55), N(-2.35, 0.8, 0.05)), He("bass", N(1.25, 3.85, 2.45), N(0.28, 1.15, -0.85)), He("vib", N(3.1, 3.75, 2.7), N(1.95, 0.95, 0.1)), He("back", N(0.8, 3.15, 2.3), N(0.42, 1.15, -2.05));
  let ae = new Ve(), qe = (U, Z, J) => {
    for (let xe = 0; xe < E; xe++) {
      let Re = v[xe], we = ((Re[1] - U * 0.16 * Re[3]) % 1 + 1) % 1;
      w[xe * 3] = f + (Re[0] - 0.5) * 2.6 + Math.sin(U * 0.7 * Re[3] + Re[4]) * 0.1, w[xe * 3 + 1] = m - 0.4 + we * 2.6, w[xe * 3 + 2] = Ht - 0.18 - Re[2] * 0.9;
    }
    M.attributes.position.needsUpdate = true, ce.forEach((xe, Re) => {
      let we = _e[xe.c], de = xe.c === 0 ? 0.86 + 0.14 * Math.sin(U * 1.3 + xe.ph) : 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(U * 1.6 + xe.ph), 2), Ue = (xe.c === 0 ? 2.3 : 2.5) * de * J.bulb;
      X.setColorAt(Re, ae.setRGB(we[0] * Ue, we[1] * Ue, we[2] * Ue));
    }), X.instanceColor.needsUpdate = true, C.forEach((xe, Re) => {
      let we = 1 + 0.18 * vt(U * 7, Re + 1);
      xe.l.scale.set(0.8, 1.9 * we, 0.8), xe.l.position.x = xe.p.x + 25e-4 * vt(U * 5, Re + 4);
    }), Q.forEach((xe, Re) => {
      let we = Re / 3 | 0, de = we / 3 * Math.PI * 2 + 0.9, Ue = ((U * 0.22 + Re * 0.37) % 1 + 1) % 1;
      xe.position.set(0.55 + Math.cos(de) * 0.185 + Math.sin(Ue * 5 + Re) * 0.012, 0.64 + Ue * 0.16, 2.95 + Math.sin(de) * 0.17 + 0.03), xe.scale.setScalar(0.6 + Ue * 1.1), xe.material.opacity = 0.22 * Math.sin(Ue * Math.PI) * J.steam;
    }), tt.color.setScalar(1.5 * J.neon * (1 - 0.05 * Math.max(0, vt(U * 11, 3))));
  };
  return { group: e, dyn: [...C.map((U) => U.l), ...Q], update: qe, neon: tt };
}
var Gl = class {
  constructor(e) {
    this.p = e;
    this.h = e.head, this.tl = e.tail, this.order = Object.keys(e.bones);
    for (let t of this.order) {
      let n = e.bones[t].parent;
      this.par[t] = n && n.isBone ? n.name : null, this.R[t] = new Vt(), this.P[t] = N();
    }
    this.hand = { L: this.restHand("L"), R: this.restHand("R") };
  }
  p;
  R = {};
  P = {};
  order;
  par = {};
  h;
  tl;
  hand;
  rootOff = N();
  restHand(e) {
    let t = this.h, n = this.tl, s = t["wrist." + e], r = t["finger3-1." + e], o = t["finger2-1." + e], a = t["finger5-1." + e], l = r.clone().sub(s).normalize(), c = o.clone().sub(s).cross(a.clone().sub(s)).normalize(), h = t["finger3-2." + e].clone().sub(r).normalize(), u = n["finger3-3." + e].clone().sub(r), d = u.addScaledVector(h, -u.dot(h));
    c.dot(d) > 0 && c.negate(), c.addScaledVector(l, -c.dot(l)).normalize();
    let f = c.clone().negate(), m = [1, 2, 3, 4, 5].map((_) => {
      let g = [t[`finger${_}-1.${e}`], t[`finger${_}-2.${e}`], t[`finger${_}-3.${e}`], n[`finger${_}-3.${e}`]].map((x) => x.clone()), p = g[3].clone().sub(g[0]).normalize(), y = f;
      _ === 1 && (y = t["finger4-1." + e].clone().sub(g[1]).normalize().addScaledVector(f, 0.35));
      let S = p.clone().cross(y).normalize();
      return { pts: g, axes: [S, S, S], len: g[0].distanceTo(g[1]) + g[1].distanceTo(g[2]) + g[2].distanceTo(g[3]) };
    });
    return { dir: l, up: c, q0inv: $i(l, c).invert(), fingers: m };
  }
  begin(e, t) {
    this.rootOff.copy(e), this.R.root.copy(t), this.P.root.copy(this.h.root).add(e), this.done.clear(), this.done.add("root");
  }
  done = /* @__PURE__ */ new Set();
  place(e) {
    let t = this.par[e];
    this.P[e].copy(this.h[e]).sub(this.h[t]).applyQuaternion(this.R[t]).add(this.P[t]);
  }
  fk(e, t) {
    let n = this.par[e];
    this.ensure(n), this.place(e), this.R[e].copy(this.R[n]), t && this.R[e].multiply(t), this.done.add(e);
  }
  set(e, t) {
    let n = this.par[e];
    this.ensure(n), this.place(e), this.R[e].copy(t), this.done.add(e);
  }
  ensure(e) {
    this.done.has(e) || this.fk(e);
  }
  at(e, t) {
    return this.ensure(e), t.clone().sub(this.h[e]).applyQuaternion(this.R[e]).add(this.P[e]);
  }
  two(e, t, n, s, r, o) {
    let a = this.h[e], l = this.h[t], c = this.h[n], h = a.distanceTo(l), u = l.distanceTo(c), d = this.P[e], f = s.clone().sub(d), m = f.length(), _ = (h + u) * 0.9985, g = _ * 0.95, p = _ - g;
    if (m > g) {
      let F = g + p * (1 - Math.exp(-(m - g) / p));
      f.multiplyScalar(F / m), m = F;
    }
    m = Math.max(m, Math.abs(h - u) * 1.02);
    let y = f.clone().normalize(), S = r.clone().addScaledVector(y, -r.dot(y)).normalize(), x = ft((h * h + m * m - u * u) / (2 * h * m), -1, 1), A = Math.sqrt(1 - x * x), b = d.clone().addScaledVector(y, h * x).addScaledVector(S, h * A), E = b.clone().sub(d).normalize(), w = d.clone().addScaledVector(y, m).sub(b).normalize(), v = E.clone().cross(w);
    v.lengthSq() < 1e-8 && (v = y.clone().cross(S).negate()), v.normalize();
    let M = l.clone().sub(a).normalize(), I = c.clone().sub(l).normalize(), L = M.clone().cross(o).normalize(), B = I.clone().cross(o).normalize();
    return { E: b, u0: M, f0: I, qU: $i(E, v).multiply($i(M, L).invert()), qF: $i(w, v).multiply($i(I, B).invert()), end: d.clone().addScaledVector(y, m) };
  }
  twist(e, t, n) {
    let s = e.x * t.x + e.y * t.y + e.z * t.z, r = 2 * Math.atan2(s, e.w);
    return r > Math.PI && (r -= 2 * Math.PI), r < -Math.PI && (r += 2 * Math.PI), jn(t, r * n);
  }
  handQ(e, t, n) {
    return $i(t, n).multiply(this.hand[e].q0inv);
  }
  arm(e, t, n, s, r = 0, o = 0) {
    let a = e === "L" ? 1 : -1;
    this.fk("clavicle." + e, jn(bo, a * r).multiply(jn(gr, -a * o))), this.fk("shoulder01." + e, jn(bo, a * r * 0.6));
    let l = "upperarm01." + e;
    this.ensure("shoulder01." + e), this.place(l), this.done.add(l);
    let c = this.two(l, "lowerarm01." + e, "wrist." + e, t, s, bo), h = this.R["shoulder01." + e].clone().invert().multiply(c.qU), u = this.twist(h, c.u0, 0.55);
    this.R[l].copy(c.qU).multiply(u.invert()), this.set("upperarm02." + e, c.qU);
    let d = "lowerarm01." + e;
    this.set(d, c.qF);
    let f = c.qF.clone().invert().multiply(n);
    return this.R[d].copy(c.qF).multiply(this.twist(f, c.f0, 0.18)), this.set("lowerarm02." + e, c.qF.clone().multiply(this.twist(f, c.f0, 0.62))), this.set("wrist." + e, n), this.err[e] = c.end.distanceTo(t), c.end;
  }
  err = { L: 0, R: 0 };
  seg(e, t, n, s) {
    let r = this.hand[e].fingers[t - 1], o = new Vt(), a = [r.pts[0].clone()], l = [o.clone()], c = 0, h = [r.pts[0].clone()];
    for (let u = 0; u < 3; u++) {
      c += n * s[u];
      let d = jn(r.axes[u], c);
      l[u] = d, h.push(h[u].clone().add(r.pts[u + 1].clone().sub(r.pts[u]).applyQuaternion(d)));
    }
    return { o: h, qs: l };
  }
  finger(e, t, n, s = 0.12) {
    let r = (x) => `finger${t}-${x}.${e}`;
    t > 1 && this.ensure(`metacarpal${t - 1}.${e}`), this.ensure("wrist." + e);
    let o = this.par[r(1)];
    this.ensure(o), this.place(r(1)), this.done.add(r(1));
    let a = this.R[o], l = this.P[r(1)], c = n.clone().sub(l).applyQuaternion(a.clone().invert()), h = c.length(), u = t === 1 ? [0, 0.55, 1] : [0, 1, 0.62], d = s, f = t === 1 ? 1 : 1.75, m = (x) => {
      let A = this.seg(e, t, x, u).o;
      return A[3].distanceTo(A[0]);
    }, _ = d;
    if (m(d) > h) if (m(f) > h) _ = f;
    else for (let x = 0; x < 14; x++) _ = (d + f) / 2, m(_) > h ? d = _ : f = _;
    let g = this.seg(e, t, _, u), p = g.o[3].clone().sub(g.o[0]).normalize(), y = new Vt().setFromUnitVectors(p, c.normalize()), S = a.clone().multiply(y);
    this.R[r(1)].copy(S).multiply(g.qs[0]), this.set(r(2), S.clone().multiply(g.qs[1])), this.set(r(3), S.clone().multiply(g.qs[2]));
  }
  curl(e, t, n, s = 0) {
    let r = this.hand[e].fingers[t - 1], o = (h) => `finger${t}-${h}.${e}`;
    t > 1 && this.ensure(`metacarpal${t - 1}.${e}`);
    let a = this.par[o(1)];
    this.ensure(a);
    let l = 0, c = this.R[a].clone().multiply(jn(this.hand[e].up, s));
    for (let h = 0; h < 3; h++) l += n[h], this.set(o(h + 1), c.clone().multiply(jn(r.axes[h], l)));
  }
  leg(e, t, n, s) {
    let r = "upperleg01." + e;
    this.fk("pelvis." + e), this.ensure("pelvis." + e), this.place(r), this.done.add(r);
    let o = this.two(r, "lowerleg01." + e, "foot." + e, t, n, N(0, 0, -1));
    this.R[r].copy(o.qU), this.set("upperleg02." + e, o.qU), this.set("lowerleg01." + e, o.qF), this.set("lowerleg02." + e, o.qF), this.set("foot." + e, s);
  }
  apply() {
    for (let e of this.order) {
      this.ensure(e);
      let t = this.p.bones[e], n = this.par[e];
      n ? t.quaternion.copy(this.R[n]).invert().multiply(this.R[e]) : (t.quaternion.copy(this.R[e]), t.position.copy(this.P[e]));
    }
  }
};
var Bt = Math.PI;
function Bx(i, e, t = 0.55) {
  let n = 1 - Math.exp(-Math.max(0, i) / 0.075), s = e < 0.24 ? Math.sin(ft(e / 0.24) * Bt / 2) : 1, r = i < 0.4 ? 1 : Pe(1, t, cn(0.4, 1, i)), o = e < 0.5 ? cn(0.5, 0.26, e) : 0;
  return Math.min(n * Math.max(r, o), s);
}
var Oh = class {
  constructor(e) {
    this.b = e;
  }
  b;
  at(e) {
    let t = this.b;
    if (e <= t[0]) return (e - t[0]) / 0.5;
    let n = Math.min(sn(t, e, (s) => s), t.length - 2);
    return n + (e - t[n]) / (t[n + 1] - t[n]);
  }
  time(e) {
    let t = Math.floor(ft(e, 0, this.b.length - 2));
    return Pe(this.b[t], this.b[t + 1], e - t);
  }
  bar(e) {
    return this.b[(e - 1) * 4];
  }
}, gf = [-2.15, -1.03, 0, 1, 1.95], Wl = class {
  constructor(e, t) {
    this.side = t;
    let n = t === "R" ? 1 : -1, s = [];
    for (let h of e) {
      let u = s[s.length - 1];
      u && h[0] - u[0][0] < 0.03 ? u.push(h) : s.push([h]);
    }
    let r = (h) => {
      let u = [], d = (f, m) => {
        if (m.length === h) {
          u.push(m);
          return;
        }
        for (let _ = f; _ <= 5; _++) d(_ + 1, [...m, _]);
      };
      return d(1, []), u;
    }, o = null, a = [];
    s.forEach((h, u) => {
      h.sort((m, _) => m[2] - _[2]);
      let d = h.map((m) => ui(m[2]) / Zi), f = r(h.length).map((m) => {
        let _ = t === "R" ? m : m.slice().reverse(), g = _.map((S) => n * gf[S - 1]), p = d.reduce((S, x, A) => S + x - g[A], 0) / d.length, y = d.reduce((S, x, A) => S + Math.pow(x - g[A] - p, 2), 0) * 0.55;
        return h.length === 1 && (_[0] === 1 && Sn(h[0][2]) && (y += 1.6), _[0] === 5 && (y += 0.25), _[0] === 4 && (y += 0.12)), { f: _, h: p, c: y, b: -1, tot: 0 };
      });
      for (let m of f) {
        if (!o) {
          m.tot = m.c;
          continue;
        }
        let _ = 1e9, g = Math.max(0.08, h[0][0] - s[u - 1][0][0]);
        o.forEach((p, y) => {
          let S = p.tot + Math.abs(p.h - m.h) * (0.55 / Math.max(0.35, Math.min(1.6, g * 2))), x = s[u - 1];
          for (let A = 0; A < x.length; A++) for (let b = 0; b < h.length; b++) p.f[A] === m.f[b] && x[A][2] !== h[b][2] && g < 0.35 && (S += x.length > 2 ? 0.25 : 2.2);
          S < _ && (_ = S, m.b = y);
        }), m.tot = _ + m.c;
      }
      a.push(f), o = f;
    });
    let l = a[a.length - 1].reduce((h, u, d, f) => u.tot < f[h].tot ? d : h, 0), c = [];
    for (let h = a.length - 1; h >= 0; h--) c[h] = a[h][l], l = a[h][l].b;
    this.ev = s.map((h, u) => ({ t: h[0][0], notes: h.map((d, f) => ({ p: d[2], off: d[1], v: d[3], f: c[u].f[f] })), hx: c[u].h * Zi, span: ft((Math.abs(ui(h[h.length - 1][2]) - ui(h[0][2])) / Zi - 4) / 3), deep: Math.min(1, h.filter((d) => Sn(d[2])).length * 0.75), start: 0, arr: 0, v: Math.max(...h.map((d) => d[3])) }));
    for (let h = 0; h < this.ev.length; h++) {
      let u = this.ev[h], d = this.ev[h + 1];
      if (d) {
        let f = Math.abs(d.hx - u.hx) + Math.abs(d.deep - u.deep) * 0.03, m = ft(0.075 + f * 1.15, 0.06, 0.42);
        d.arr = d.t - 0.02, u.start = Math.max(d.arr - m, Math.min(u.t + 0.05, d.arr - 0.03));
        let _ = Math.abs(d.hx - u.hx) > 0.028;
        for (let g of u.notes) this.press[g.f - 1].push({ on: u.t, off: Math.max(u.t + 0.07, _ ? Math.min(g.off, u.start + 0.02) : Math.min(g.off, d.notes.some((p) => p.f === g.f) ? d.t - 0.07 : g.off)), p: g.p, v: g.v, deep: u.deep });
      } else {
        u.start = 1e9;
        for (let f of u.notes) this.press[f.f - 1].push({ on: u.t, off: f.off, p: f.p, v: f.v, deep: u.deep });
      }
    }
    for (let h of this.press) h.sort((u, d) => u.on - d.on);
  }
  side;
  ev = [];
  press = [[], [], [], [], []];
  pos(e) {
    let t = sn(this.ev, e, (_) => _.t), n = this.ev[Math.max(0, t)], s = this.ev[t + 1], r = n.hx, o = n.deep, a = n.span, l = 0, c = 0, h = t < 0 ? -9 : Math.max(...n.notes.map((_) => _.off)), u = s ? s.t : 1e9, d = u - h;
    if (s && t >= 0) {
      let _ = mn((e - n.start) / (s.arr - n.start)), g = Math.abs(s.hx - n.hx);
      r = Pe(n.hx, s.hx, _), o = Pe(n.deep, s.deep, _), a = Pe(n.span, s.span, _), l = Math.sin(Bt * _) * ft(g * 0.28, 0, 0.055);
    }
    d > 0.9 && (l += 0.022 * Math.min(cn(h, h + 0.3, e), cn(u, u - 0.35, e))), d > 3.2 && (c = Math.min(mn((e - h - 0.25) / 0.95), mn((u - 0.25 - e) / 0.95))), t < 0 && (r = this.ev[0].hx, o = this.ev[0].deep, c = mn((this.ev[0].t - 0.25 - e) / 0.95));
    let f = t < 0 ? 99 : e - n.t, m = t < 0 ? 0 : Math.exp(-Math.pow((f - 0.035) / 0.05, 2)) * 6e-3 * (n.v / 80);
    return { x: r, deep: o, span: a, lift: l - m, rest: c, v: n.v, since: f };
  }
  finger(e, t, n) {
    let s = this.side === "R" ? 1 : -1, r = this.press[e - 1], o = sn(r, t, (m) => m.on), a = r[o], l = r[o + 1], c = [0.046, 4e-3, -6e-3, 6e-3, 0.04][e - 1], h = Pe(-0.036, -0.074, n.deep), u = Ji + 7e-3 + Pe(0.011, 0.021, n.deep) + n.lift * 0.75, d = N(n.x + s * gf[e - 1] * Zi * 0.94, u, h + c), f = (m) => Sn(m.p) ? N(ui(m.p), Ji + 0.0115 + 65e-4, -0.08 + c * 0.55) : N(ui(m.p), Ji + 65e-4, Pe(-0.036, -0.06, m.deep) + c * (m.deep > 0 ? 0.8 : 1));
    if (a && t < a.off + 0.1) {
      let m = t < a.off ? 1 : 1 - Pt((t - a.off) / 0.1), _ = f(a);
      _.y -= zh(a, t) * (Sn(a.p) ? 75e-4 : 95e-4), d.lerp(_, m);
    }
    if (l && t > l.on - 0.17) {
      let m = Pt((t - (l.on - 0.17)) / 0.12), _ = f(l), g = l.on - t;
      _.y += g > 0.045 ? 0.01 + 6e-3 * l.v / 90 : (0.01 + 6e-3 * l.v / 90) * Math.pow(g / 0.045, 0.8), _.y -= zh(l, t) * (Sn(l.p) ? 75e-4 : 95e-4), d.lerp(_, m);
    }
    return d;
  }
};
function vr(i, e) {
  let t = 0;
  for (let n = sn(i, e, (s) => s.t); n >= 0 && e - i[n].t < 2.5; n--) {
    let s = e - i[n].t;
    t += i[n].v / 90 * Pt(s / 0.22) * Math.exp(-s / 0.55);
  }
  return Math.min(1.2, t * 0.6);
}
var zh = (i, e) => e < i.on - 0.02 ? 0 : e < i.off ? ft((e - (i.on - 0.02)) / 0.03) : 1 - Pt((e - i.off) / 0.075);
function Hl(i, e) {
  let t = sn(i, e, (d) => d.t), n = i[t], s = i[t + 1], r = n ? e - n.t : 99, o = s ? s.t - e : 99, a = n || s, l = s || n, c = o + r, h = Math.min(c * 0.8, 0.55), u = s && n ? mn(1 - (o - 0.03) / h) : n ? 0 : 1;
  return { p: a.p.clone().lerp(l.p, u), h: Bx(r, o), since: r, until: o, va: n ? n.v : 0, vb: s ? s.v : 0, arc: Math.sin(Bt * ft(u)) * a.p.distanceTo(l.p) };
}
var Xl = class {
  constructor(e, t) {
    this.n = e;
    this.c = t;
    this.beat = new Oh(e.beats), this.RH = new Wl(e.rh, "R"), this.LH = new Wl(e.lh, "L");
    for (let c of [this.RH, this.LH]) for (let h of c.press) for (let u of h) (this.keyN[u.p] ||= []).push(u);
    for (let c in this.keyN) this.keyN[c].sort((h, u) => h.on - u.on);
    {
      let c = 0, h = { L: { x: -0.3, t: -9 }, R: { x: 0.2, t: -9 } }, u = "L";
      for (; c < e.vib.length; ) {
        let d = [e.vib[c]];
        for (; c + 1 < e.vib.length && e.vib[c + 1][0] - d[0][0] < 0.03; ) d.push(e.vib[++c]);
        c++, d.sort((m, _) => m[2] - _[2]);
        let f = (m, _) => {
          let g = Ol(_[2]);
          this.vh[m].push({ t: _[0], p: g, v: _[3], k: _[2] }), h[m] = { x: g.x, t: _[0] }, u = m;
        };
        if (d.length > 1) f("L", d[0]), f("R", d[d.length - 1]);
        else {
          let m = d[0], _ = Ol(m[2]).x, g = (p) => {
            let y = p === "L" ? "R" : "L", S = m[0] - h[p].t, x = m[0] - h[y].t, A = 2.2 * Math.exp(-S / 0.28) + Math.abs(_ - h[p].x) * 1.6, b = p === "L" ? _ - h[y].x : h[y].x - _;
            return b > -0.05 && (A += (2.6 + b * 8) * Math.exp(-x / 1.1)), u === p && (A += 0.35), A;
          };
          f(g("L") < g("R") ? "L" : "R", m);
        }
      }
      for (let d of e.vib) (this.barN[d[2]] ||= []).push({ t: d[0], v: d[3] });
    }
    {
      let c = e.bass.map((g) => uf.map((p, y) => ({ s: y, semi: g[2] - p })).filter((p) => p.semi >= 0 && p.semi <= 10)), h = [], u = [], d = [];
      c.forEach((g, p) => {
        u.push([]), d.push(g.map((y, S) => {
          let x = y.semi * 0.1 + (y.semi > 7 ? 0.8 : 0);
          if (!p) return x;
          let A = 1e9;
          return c[p - 1].forEach((b, E) => {
            let w = y.semi === 0 || b.semi === 0 ? 0.25 : Math.max(0, Math.abs(y.semi - b.semi) - 2) * 0.35 * (1 + 0.35 / Math.max(0.12, e.bass[p][0] - e.bass[p - 1][0])), v = h[E] + w + Math.abs(y.s - b.s) * 0.18;
            v < A && (A = v, u[p][S] = E);
          }), A + x;
        })), h = d[p];
      });
      let f = h.indexOf(Math.min(...h)), m = [];
      for (let g = c.length - 1; g >= 0; g--) m[g] = f, f = u[g][f] ?? 0;
      let _ = 2;
      e.bass.forEach((g, p) => {
        let y = c[p][m[p]], S = 0;
        y.semi > 0 && (y.semi < _ ? _ = y.semi : y.semi > _ + 2 && (_ = y.semi - 2), _ = Math.max(1, _), S = [1, 2, 4][y.semi - _]), this.bn.push({ on: g[0], off: g[1], v: g[3], s: y.s, semi: y.semi, f: S, hand: _, pf: p % 2 ? 3 : 2 });
      });
    }
    for (let [c, h, u] of e.drums) (this.dr[h] ||= []).push({ t: c, v: u });
    {
      let c = e.drums.filter((h) => [51, 38, 37, 49].includes(h[1]));
      for (let [h, u, d] of c) {
        let f = c.some((m) => m[1] === 51 && Math.abs(m[0] - h) < 0.14 && m !== void 0);
        if (u === 51) this.dh.R.push({ t: h, p: wo.ride, v: d, k: 51 });
        else if (u === 49) this.dh.R.push({ t: h, p: wo.crash, v: d, k: 49 });
        else if (u === 37) this.dh.L.push({ t: h, p: wo.rim, v: d, k: 37 });
        else {
          let m = "L";
          if (!f) {
            let _ = c.findIndex((p) => p[0] === h && p[1] === u), g = 0;
            for (; _ + 1 < c.length && c[_ + 1][1] === 38 && c[_ + 1][0] - c[_][0] < 0.4; ) _++, g++;
            m = g % 2 ? "R" : "L";
          }
          this.dh[m].push({ t: h, p: wo.snare.clone().add(N(m === "R" ? 0.03 : -0.02, 0, 0)), v: d, k: 38 });
        }
      }
      for (let h of ["L", "R"]) this.dh[h].sort((u, d) => u.t - d.t);
    }
    for (let c of t.P) this.rig[c.name] = new Gl(c);
    let n = (c, h, u, d, f) => {
      let m = new rt();
      m.name = c, m.add(h), u.root.rotation.y = Bt, u.root.position.set(d, -u.floor, f), m.add(u.root), this.st[c] = m;
    }, [s, r, o, a, l] = ["pianist", "bassist", "vibist", "drummer", "bells"].map((c) => t.P.find((h) => h.name === c));
    n("piano", t.piano.group, s, 0, 0.465), this.bassHold.add(t.bass.group), n("bass", this.bassHold, r, 0.115, 0.4), n("vibes", t.vibes.group, o, -0.02, 0.575), n("drums", t.drums.group, a, 0.02, 0.47), n("bells", t.bells.group, l, 0, 0);
    for (let [c, h] of e.sleigh) this.sh.push({ t: c, p: N(), v: h, k: 0 });
    this.moods(), this.mal = { L: Uh("#2f4f86"), R: Uh("#2f4f86") }, t.vibes.group.add(this.mal.L, this.mal.R);
  }
  n;
  c;
  beat;
  RH;
  LH;
  vh = { L: [], R: [] };
  dh = { L: [], R: [] };
  bn = [];
  rig = {};
  mal;
  st = {};
  keyN = {};
  barN = {};
  dr = {};
  sh = [];
  bassHold = new rt();
  toP(e, t) {
    return N(-(t.x - e.root.position.x), t.y - e.root.position.y, -(t.z - e.root.position.z));
  }
  dir(e) {
    return N(-e.x, e.y, -e.z);
  }
  head(e, t, n, s, r, o) {
    for (let [u, d] of [["neck01", 0.18], ["neck02", 0.2], ["neck03", 0.2], ["head", 0.42]]) e.fk(u, $t(n * d, t * d, s * d));
    let a = 3.7 + o * 0.6, l = (r + o * 1.7) % a, c = Math.max(0, 1 - Math.abs(l - 0.09) / 0.085), h = Pt(c);
    if (e.p.face) {
      this.express(e.p, h, r, o, t, n);
      return;
    }
    for (let u of ["L", "R"]) {
      e.fk("orbicularis03." + u, jn(Dh, 0.38 * h)), e.fk("orbicularis04." + u, jn(Dh, -0.08 * h));
      let d = ft(vt(r * 0.9, o + 20) * 0.1, -0.12, 0.12);
      e.fk("eye." + u, $t(0.06 + n * 0.12, d, 0));
    }
  }
  mood = {};
  express(e, t, n, s, r, o) {
    let a = { rest: 1, ...this.mood[e.name]?.(n) || { smile: 0.7, browup: 0.35 } }, l = ft(vt(n * 0.45, s + 20) * 0.12 + r * 0.3, -0.45, 0.45), c = ft(0.12 + o * 0.8 + vt(n * 0.5, s + 24) * 0.06, -0.4, 0.75);
    a.lookL = (a.lookL || 0) + Math.max(0, l), a.lookR = (a.lookR || 0) + Math.max(0, -l), a.lookD = (a.lookD || 0) + Math.max(0, c), a.lookU = Math.max(0, -c);
    {
      let u = a.grin || 0;
      a.smile = (a.smile || 0) * (1 - 0.85 * u), a.grin = u * 0.88;
    }
    let h = Math.max(a.closed || 0, t, 0.15 + 0.34 * Math.max(0, c));
    if (a.closed = h, h > 0.6) {
      let u = 1 - (h - 0.6) / 0.4;
      a.lookD *= u;
    }
    e.face(a);
  }
  torso(e, t, n, s) {
    let r = $t(t / 5, n / 5, s / 5);
    for (let o of ["spine05", "spine04", "spine03", "spine02", "spine01"]) e.fk(o, r);
  }
  update(e) {
    this.piano(e), this.vibes(e), this.bass(e), this.drums(e), this.sleigh(e);
  }
  piano(e) {
    let t = this.c, n = this.rig.pianist.p, s = this.rig.pianist, r = this.beat.at(e), o = (x) => {
      let A = 0;
      for (let b of this.keyN[x] || []) {
        if (b.on - 0.03 > e) break;
        e < b.off + 0.09 && (A = Math.max(A, zh(b, e)));
      }
      return A;
    };
    for (let x = 21; x <= 108; x++) {
      let A = o(x);
      t.piano.keys[x].rotation.x = A * (Sn(x) ? 0.05 : 0.045);
    }
    for (let x in t.piano.dampers) t.piano.dampers[x].position.y = 0.912 + 6e-3 * o(+x);
    let a = { R: this.RH.pos(e), L: this.LH.pos(e) }, l = (a.R.x * (1 - a.R.rest) + a.L.x * (1 - a.L.rest)) / Math.max(1, 2 - a.R.rest - a.L.rest), c = (vr(this.RH.ev, e) + vr(this.LH.ev, e)) * 0.5, h = Math.sin(r * Bt / 2) * 0.018, u = Math.cos(r * Bt) * 0.5 + 0.5, d = s.h["upperleg01.L"].y - n.floor, f = N(-l * 0.1 + vt(e * 0.45, 2) * 6e-3, 0.575 - d, -0.02);
    s.begin(f, $t(0.03, 0, h * 0.3)), this.torso(s, 0.17 + 0.05 * c + vt(e * 0.5, 3) * 0.025, -l * 0.35 + vt(e * 0.4, 4) * 0.03, -h - l * 0.1);
    let m = Pt((vt(e * 0.33, 9) - 0.25) * 3), _ = this.glance("pianist", e);
    this.head(s, Pe(-l * 0.45 + vt(e * 0.6, 5) * 0.05, _.yaw, _.k * m), Pe(0.27, _.pitch, _.k * m) - 0.05 * u + 0.03 * c, vt(e * 0.5, 6) * 0.06 + h, e, 1);
    let g = Math.max(0, Math.sin(r * Bt)) * 0, p = this.pedal(e);
    t.piano.pedals[2].rotation.x = p * 0.16;
    let y = (x, A = 0) => $t(A, x, 0), S = n.root.position.z;
    s.leg("R", this.toP(n, N(0.08, 0.1, S - 0.45)), this.dir(N(0.1, 0.4, -1)), y(0.04, -0.1 + p * 0.14)), s.leg("L", this.toP(n, N(-0.075, 0.085 + 8e-3 * Math.max(0, Math.cos(r * Bt)), S - 0.4)), this.dir(N(-0.1, 0.4, -1)), y(-0.06, 0));
    for (let x of ["R", "L"]) {
      let A = a[x], b = x === "R" ? 1 : -1, E = x === "R" ? this.RH : this.LH, w = Pe(-0.036, -0.074, A.deep), v = ft((A.x - b * 0.17) * 0.55, -0.35, 0.35), M = N(A.x - v * 0.05 - b * 4e-3, Ji + 0.06 + A.lift, w + 0.147 - A.span * 0.042), I = N(v - b * 0.06, -0.1 - A.lift * 1.2, -1).normalize(), L = N(b * -0.05, 1, -0.05);
      if (A.rest > 0) {
        let F = A.rest, k = N(b * 0.125, 0.675, 0.3), O = N(Pe(A.x, b * 0.16, 0.5), Ji + 0.13, 0.22), q = M.clone().lerp(O, F), W = O.clone().lerp(k, F);
        M.copy(q.lerp(W, F)), I.lerp(N(-b * 0.25, -0.3, -1).normalize(), F).normalize();
      }
      let B = s.handQ(x, this.dir(I), this.dir(L));
      s.arm(x, this.toP(n, M), B, this.dir(N(b * 0.75, -0.75, 0.45)), -0.02 + 0.02 * A.lift / 0.05, 0.04);
      for (let F = 1; F <= 5; F++) if (A.rest > 0.02) {
        let k = E.finger(F, e, A), O = Pt(A.rest * 3);
        O < 1 ? s.finger(x, F, this.toP(n, k.lerp(M.clone().addScaledVector(I, 0.155).add(N((F - 3) * 0.018 * b, -0.035, 0)), O))) : s.curl(x, F, F === 1 ? [0, 0.15, 0.2] : [0.28, 0.35, 0.25]);
      } else s.finger(x, F, this.toP(n, E.finger(F, e, A)));
    }
    s.apply();
  }
  pedal(e) {
    let t = this.beat.at(e), n = t / 2 % 1;
    return t < 32 || t >= 320 || t >= 96 && t < 128 ? ft(1 - Math.exp(-Math.pow((n < 0.5 ? n : n - 1) / 0.05, 2)) * 1) : 0;
  }
  vibes(e) {
    let t = this.c, n = this.rig.vibist.p, s = this.rig.vibist, r = this.beat.at(e);
    for (let x in t.vibes.bars) {
      let A = this.barN[x], b = t.vibes.bars[x], E = A ? sn(A, e, (I) => I.t) : -1, w = E >= 0 ? e - A[E].t : 9, v = w < 3 ? Math.exp(-w / 0.55) * A[E].v / 90 : 0, M = b.material;
      M.emissive.setRGB(1, 0.62, 0.22), M.emissiveIntensity = v * 0.55, b.rotation.x = v * 4e-3 * Math.sin(w * 60);
    }
    let o = { L: Hl(this.vh.L, e), R: Hl(this.vh.R, e) }, a = (x) => {
      let A = o[x];
      return A.since + A.until > 3.2 ? Math.min(mn((A.since - 0.8) / 0.9), mn((A.until - 0.35) / 0.9)) : 0;
    }, l = { L: a("L"), R: a("R") }, c = 1 - Math.min(l.L, l.R), h = (o.L.p.x + o.R.p.x) / 2 * c, u = Math.sin(r * Bt / 2) * 0.02, d = Math.cos(r * Bt) * 0.5 + 0.5, f = ft(0.12 - (o.L.p.z * (1 - l.L) + o.R.p.z * (1 - l.R) + 0.1 * (l.L + l.R)) / 2, 0, 0.35), m = N(-h * 0.55 + u * 0.5, -0.022 - 0.01 * d, 0.01 + f * 0.22);
    s.begin(m, $t(0.02, h * 0.05, 0)), this.torso(s, 0.17 * c + 0.03 + 0.02 * d + f * 0.75, -h * 0.35 - 0.1 * (1 - c), -u);
    let _ = (1 - c) * 0.9 + c * Pt((vt(e * 0.31, 12) - 0.45) * 3), g = this.glance("vibist", e), p = _ * Math.max(g.k, 0.35 * (1 - c));
    this.head(s, Pe(-h * 0.7, g.yaw, p), Pe(0.42 - f * 0.5, g.pitch, p) - 0.05 * d, vt(e * 0.5, 14) * 0.05 + u * 1.5, e, 2), t.vibes.pedal.rotation.x = 0.03, s.leg("R", this.toP(n, N(0.1, 0.09, 0.4 + 0)), this.dir(N(0.1, 0.1, -1)), $t(0, 0.1, 0)), s.leg("L", this.toP(n, N(-0.21, 0.085, 0.72)), this.dir(N(-0.15, 0.1, -1)), $t(0, -0.18, 0));
    let y = 0.285, S = 0.24;
    for (let x of ["L", "R"]) {
      let A = o[x], b = x === "R" ? 1 : -1, E = l[x], w = -S + A.h * (0.5 + 0.28 * Math.min(1, (A.until < 0.5 ? A.vb : A.va) / 85)) + Math.min(0.12, A.arc * 0.12), v = N(-b * 0.36, 0, -0.93).normalize(), M = A.p.clone().addScaledVector(v, -y * Math.cos(S)).add(N(0, y * Math.sin(S) + 0.0145 + 0.016 * A.h + A.arc * 0.1, 0)), I = w;
      E > 0 && (M.lerp(N(b * 0.17, 1.02, 0.42), E), I = Pe(w, 0.35, E));
      let L = v.clone().multiplyScalar(Math.cos(I)).add(N(0, Math.sin(I), 0)), B = M.clone().addScaledVector(L, y), F = this.mal[x];
      F.position.copy(B), F.quaternion.setFromUnitVectors(gr, L);
      let k = Pe(-0.06, I * 0.75, 0.8), O = N(v.x * 0.55, 0, v.z).normalize().multiplyScalar(Math.cos(k)).add(N(0, Math.sin(k), 0)), q = N(-b * -0.3, 1, 0).addScaledVector(L, 0), W = M.clone().addScaledVector(O, -0.098).add(N(b * 6e-3, 0.026, 0));
      s.arm(x, this.toP(n, W), s.handQ(x, this.dir(O), this.dir(q)), this.dir(N(b * 0.62, -0.8, 0.42)), -0.03, 0.02), s.curl(x, 1, [0.18, 0.3, 0.35]), s.curl(x, 2, [0.72, 1.02, 0.55]), s.curl(x, 3, [0.98, 1.22, 0.75]), s.curl(x, 4, [1.08, 1.28, 0.8]), s.curl(x, 5, [1.12, 1.25, 0.8]);
    }
    s.apply();
  }
  bass(e) {
    let t = this.c, n = this.rig.bassist.p, s = this.rig.bassist, r = this.beat.at(e), o = this.bn, a = Math.sin(r * Bt / 2) * 0.022, l = Math.cos(r * Bt) * 0.5 + 0.5, c = this.bassHold;
    c.position.set(-0.06, 0, 0.115), c.quaternion.copy($t(0.115, -0.34, 0.06 + a * 0.5)), c.updateMatrix();
    let h = (le) => le.clone().applyMatrix4(c.matrix), u = (le) => le.clone().applyQuaternion(c.quaternion), d = sn(o, e, (le) => le.on), f = o[Math.max(0, d)], m = o[d + 1], _ = [-1, -1, -1, -1];
    for (let le = d; le >= 0 && le > d - 12; le--) _[o[le].s] < 0 && (_[o[le].s] = le);
    t.bass.strings.forEach((le, Te) => {
      let Ze = _[Te];
      if (Ze < 0) {
        le.update(kt, 0, 0);
        return;
      }
      let tt = o[Ze], P = e - tt.on, re = Math.min(tt.off, o[Ze + 1] ? o[Ze + 1].on + 0.02 : 1e9), te = 62e-4 * (tt.v / 85) * Math.exp(-P / 0.75) * (e > re ? Math.exp(-(e - re) / 0.05) : 1);
      le.update(tt.semi ? xr(tt.semi) : kt, te > 2e-4 ? te : 0, e * (150 + Te * 37));
    });
    let g = vr(o.slice(Math.max(0, d - 8), d + 1).map((le) => ({ t: le.on, v: le.v })), e), p = N(a * 0.7, -0.026 - 0.012 * l, 0);
    s.begin(p, $t(0, 0.2, 0)), this.torso(s, 0.1 + 0.03 * g, 0.2 + vt(e * 0.4, 31) * 0.03, -a * 0.8 - 0.02);
    let y = Pt((vt(e * 0.29, 33) - 0.2) * 3), S = this.glance("bassist", e);
    this.head(s, Pe(0.02, S.yaw, S.k * y) + vt(e * 0.5, 34) * 0.05, Pe(0.2, S.pitch, S.k * y) + 0.06 * l, -0.06 + vt(e * 0.6, 35) * 0.05 - a, e, 3), s.leg("R", this.toP(n, N(0.3, 0.088, 0.46)), this.dir(N(0.16, 0.1, -1)), $t(0, -0.32 + 0, 0)), s.leg("L", this.toP(n, N(-0.02, 0.088 + 0.014 * Math.max(0, Math.cos(r * Bt)), 0.4)), this.dir(N(-0.05, 0.1, -1)), $t(-0.05 * Math.max(0, Math.cos(r * Bt)), 0.12, 0));
    let x = f.hand, A = m ? m.hand : f.hand, b = m ? m.on - 0.03 : 1e9, E = m ? Math.max(f.on + 0.03, b - 0.3) : 0, w = m ? mn((e - E) / (b - E)) : 0, v = Pe(x, A, w), M = Pe(f.s, m ? m.s : f.s, w), I = (xr(v) + xr(v + 2)) / 2, L = ei(1.5 + (M - 1.5) * 0.55, I), B = N(0.8, 0.36, -0.3).normalize(), F = N(-0.28, 0.16, -0.95).normalize(), k = h(L.clone().add(N(-0.118 - 4e-3 * (3 - M), -0.052, -0.028)));
    s.arm("L", this.toP(n, k), s.handQ("L", this.dir(u(B)), this.dir(u(F))), this.dir(N(-1, -0.35, 0.25)), 0.1, 0.03);
    let O = {}, q = (le) => Math.min(Pt((e - (le.on - 0.09)) / 0.075), 1 - Pt((e - Math.min(le.off, le.on + 3)) / 0.08));
    for (let le = Math.max(0, d - 1); le <= Math.min(o.length - 1, d + 1); le++) {
      let Te = o[le];
      if (!Te.f) continue;
      let Ze = q(Te);
      Ze > (O[Te.f]?.w || 0) && (O[Te.f] = { y: xr(Te.semi) + 0.012, s: Te.s, w: Ze });
    }
    [[1, 0], [2, 1], [3, 1.5], [4, 2]].forEach(([le, Te], Ze) => {
      let tt = [2, 3, 4, 5][Ze], P = [1, 2, 3, 4][Ze], re = O[P] || (P === 3 && O[4] ? { y: O[4].y + 0.022, s: O[4].s, w: O[4].w * 0.8 } : void 0), te = ei(M, xr(v + Te) + 0.012).add(N(4e-3, 0, -0.026));
      if (re) {
        let ee = ei(re.s, re.y).add(N(2e-3, 0, -85e-4));
        te.lerp(ee, re.w);
      }
      s.finger("L", tt, this.toP(n, h(te)), 0.25);
    }), s.finger("L", 1, this.toP(n, h(ei(1, I - 0.012).add(N(-4e-3, 0, 0.064)))), 0.05);
    let j = m ? Math.max(f.on + 0.02, m.on - 0.24) : 0, ce = Pe(f.s, m ? m.s : f.s, m ? Pt((e - j) / Math.max(0.03, m.on - 0.09 - j)) : 0), Se = 0.965, Fe = ei(ce, Se), ie = (le) => {
      if (!le) return { w: 0, d: 0 };
      let Te = e - le.on;
      return Te < -0.2 || Te > 0.42 ? { w: 0, d: 0 } : Te < 0 ? { w: Pt((Te + 0.2) / 0.12), d: 0 } : { w: 1 - Pt((Te - 0.1) / 0.3), d: Math.sin(ft(Te / 0.085) * Bt / 2) };
    }, oe = N(-0.74, -0.62, 0.08).normalize(), _e = N(0.24, -0.06, -0.97).normalize(), X = h(Fe.clone().addScaledVector(oe, -0.15).add(N(0.012, 0.012, -0.052)));
    s.arm("R", this.toP(n, X), s.handQ("R", this.dir(u(oe)), this.dir(u(_e))), this.dir(N(1, -0.25, 0.15)), 0, 0.3);
    let ne = ie(f), he = ie(m);
    for (let le of [2, 3]) {
      let Te = Fe.clone().add(N(0.026 + (le === 3 ? -0.01 : 0), le === 3 ? -0.02 : 4e-3, -0.02));
      for (let [Ze, tt] of [[f, ne], [m, he]]) {
        if (!Ze || Ze.pf !== le || tt.w <= 0) continue;
        let P = ei(Ze.s, Se + (le === 3 ? -0.012 : 6e-3));
        Te.lerp(P.add(N(-4e-3 + 0.036 * tt.d, -4e-3 * tt.d, -4e-3 - 0.016 * tt.d)), tt.w);
      }
      s.finger("R", le, this.toP(n, h(Te)), 0.18);
    }
    s.curl("R", 4, [0.55, 0.8, 0.4]), s.curl("R", 5, [0.65, 0.85, 0.45]), s.finger("R", 1, this.toP(n, h(ei(0, Se + 0.075).add(N(0.022, 0, 0.01)))), 0.05), s.apply();
  }
  drums(e) {
    let t = this.c.drums, n = this.rig.drummer.p, s = this.rig.drummer, r = this.beat.at(e), o = (E) => {
      let w = this.dr[E] || [], v = sn(w, e, (M) => M.t);
      return v < 0 ? { dt: 99, v: 0, un: w[0] ? w[0].t - e : 99 } : { dt: e - w[v].t, v: w[v].v / 90, un: w[v + 1] ? w[v + 1].t - e : 99 };
    }, a = o(51), l = o(49), c = o(44), h = o(36);
    t.ride.rotation.set(Math.sin(a.dt * 13) * 0.045 * a.v * Math.exp(-a.dt / 0.6), 0, Math.cos(a.dt * 11) * 0.03 * a.v * Math.exp(-a.dt / 0.6)), t.crash.rotation.set(Math.sin(l.dt * 9) * 0.28 * l.v * Math.exp(-l.dt / 1.1), 0, Math.sin(l.dt * 7.5) * 0.14 * l.v * Math.exp(-l.dt / 1.1));
    let u = Math.max(c.dt < 0.22 ? 1 - Pt((c.dt - 0.07) / 0.15) : 0, c.un < 0.1 ? Pt(1 - c.un / 0.1) : 0);
    t.hatT.position.y = 0.034 * (1 - u);
    let d = 0.1 + 0.11 * (1 - u);
    t.hatP.rotation.x = d;
    let f = Math.max(h.un < 0.12 ? Math.pow(1 - h.un / 0.12, 1.6) : 0, h.dt < 0.24 ? 1 - Pt((h.dt - 0.04) / 0.2) : 0);
    t.beater.rotation.x = Pe(0.55, -0.12, f);
    let m = 0.09 + 0.13 * (1 - f);
    t.kickP.rotation.x = m;
    let _ = ["L", "R"].map((E) => vr(this.dh[E], e)), g = Math.min(1.1, _[0] * 0.6 + _[1] * 0.6), p = Math.cos(r * Bt) * 0.5 + 0.5, y = Math.sin(r * Bt / 2) * 0.018, S = Pt((Math.min(...["L", "R"].map((E) => {
      let w = this.dh[E], v = sn(w, e, (L) => L.t), M = v >= 0 ? e - w[v].t : 99, I = w[v + 1] ? w[v + 1].t - e : 99;
      return Math.min(M, I);
    })) - 1.2) / -0.9), x = s.h["upperleg01.L"].y - n.floor;
    s.begin(N(vt(e * 0.4, 41) * 6e-3 + y * 0.3, 0.64 - x - 4e-3 * p * S, 0), $t(0.03, 0.05, 0)), this.torso(s, 0.12 + 0.05 * g + 0.015 * p * S + vt(e * 0.45, 42) * 0.02, 0.06 * S - 0.05 + vt(e * 0.35, 43) * 0.04, -y);
    let A = this.glance("drummer", e);
    this.head(s, Pe(-0.16 * S + vt(e * 0.42, 44) * 0.16, A.yaw, A.k), Pe(0.13 + 0.02 * S, A.pitch, A.k) + 0.075 * p * S, vt(e * 0.5, 45) * 0.05 + y * 1.4, e, 4);
    let b = (E, w, v, M, I, L, B) => {
      let F = 0.08077000000000001;
      s.leg(E, this.toP(n, N(w, v + 0.012 + Math.sin(I) * 0.07 + F * Math.cos(I), M - 0.07 * Math.cos(I) + F * Math.sin(I) * 0.6)), this.dir(N(B, 0.55, -1)), $t(-I, L, 0));
    };
    b("R", 0.055, 0.018, 0.085, m, 0.06, 0.16), b("L", -0.49, 0.032, 0.275, d, 0.42, -0.85);
    for (let E of ["L", "R"]) {
      let w = Hl(this.dh[E], e), v = E === "R" ? 1 : -1, M = w.since + w.until, I = M > 2.6 ? Math.min(mn((w.since - 0.5) / 0.8), mn((w.until - 0.2) / 0.8)) : 0, L = this.dh[E], B = L[Math.max(0, sn(L, e, (P) => P.t))].k, F = (L[sn(L, e, (P) => P.t) + 1] || L[L.length - 1]).k, k = mn(w.since / Math.max(0.05, M)), O = Pe(B === 37 ? 1 : 0, F === 37 ? 1 : 0, k), q = v * 0.2, W = 0.36, j = N(w.p.x - q, 0, w.p.z - W).normalize(), ce = Pe(1, 0.45, O), Se = Pe(-0.2, -0.05, O) + w.h * (0.6 + 0.3 * (w.until < 0.5 ? w.vb : w.va) / 90) * ce, Fe = Pe(0.2, 0.05, O), ie = Pe(Se, 0.1, I), oe = w.p.clone().addScaledVector(j, -0.3 * Math.cos(Fe)).add(N(0, 0.3 * Math.sin(Fe) + 6e-3 + 0.028 * w.h * ce + w.arc * 0.12, 0)), _e = N(v * 0.15 - 0.01, 0.79, 0.1);
      oe.lerp(_e, I);
      let X = N(-v * 0.42, 0, -0.9).normalize();
      j.lerp(X, I).normalize();
      let ne = j.clone().multiplyScalar(Math.cos(ie)).add(N(0, Math.sin(ie), 0)), he = t.sticks[E];
      he.position.copy(oe).addScaledVector(ne, 0.3), he.quaternion.setFromUnitVectors(gr, ne);
      let le = ft(ie * 0.75 - 0.03, -0.35, 0.6), Te = N(j.x * 0.75 - v * 0.12, 0, j.z).normalize().multiplyScalar(Math.cos(le)).add(N(0, Math.sin(le), 0)), Ze = N(v * 0.3, 1, 0), tt = oe.clone().addScaledVector(Te, -0.096).add(N(v * 6e-3, 0.026, 0));
      s.arm(E, this.toP(n, tt), s.handQ(E, this.dir(Te), this.dir(Ze)), this.dir(N(v * 0.8, -0.62, 0.35)), -0.02 + 0.03 * w.h, 0.03), s.curl(E, 1, [0.18, 0.3, 0.35]), s.curl(E, 2, [0.72, 1.02, 0.55]), s.curl(E, 3, [0.98, 1.22, 0.75]), s.curl(E, 4, [1.08, 1.28, 0.8]), s.curl(E, 5, [1.12, 1.25, 0.8]);
    }
    s.apply();
  }
  sleigh(e) {
    let t = this.rig.bells.p, n = this.rig.bells, s = this.beat.at(e), r = this.c.bells, o = Hl(this.sh, e), a = o.since + o.until, l = a > 3 ? Math.min(mn((o.since - 0.5) / 1.1), mn((o.until - 0.35) / 1.1)) : 0, c = 1 - l, h = cn(182.4, 183, e), u = Math.cos(s * Bt) * 0.5 + 0.5, d = Math.sin(s * Bt / 2), f = (o.until < o.since ? o.vb : o.va) / 70;
    n.begin(N(d * 0.03, -0.012 - 0.016 * u * Pe(0.6, 1, c), 0), $t(0, 0.05 * d, 0.012 * d)), this.torso(n, 0.05 + 0.02 * u, 0.07 * d - 0.06 * c, -0.05 * d);
    let m = this.glance("bells", e);
    this.head(n, Pe(vt(e * 0.4, 61) * 0.22 + 0.04, m.yaw, m.k), Pe(0.03, m.pitch, m.k) + 0.045 * u, -0.06 * d + vt(e * 0.5, 62) * 0.05, e, 5);
    let _ = (q) => Math.max(0, Math.sin(s * Bt / 2 + q * Bt / 2)) * 0;
    n.leg("R", this.toP(t, N(0.095, 0.08, 0.02)), this.dir(N(0.12, 0.1, -1)), $t(0, -0.16, 0)), n.leg("L", this.toP(t, N(-0.095, 0.08 + 0.018 * Math.max(0, Math.cos(s * Bt)) * c, -0.02)), this.dir(N(-0.12, 0.1, -1)), $t(-0.12 * Math.max(0, Math.cos(s * Bt)) * c, 0.16, 0));
    let g = Pe(1, 0.4, h), p = N(0.185 + 0.02 * d, 1.175 + 0.075 * o.h * g * (0.7 + 0.5 * f), -0.3 - 0.02 * o.h);
    p.lerp(N(0.035, 1.06 + 6e-3 * u, -0.245), l);
    let y = Pe(-0.4 + 0.62 * o.h * g, 0.1, l), S = N(Pe(0.12, -0.34, l) + 0.05 * d, Math.cos(y), -Math.sin(-y) * -1).normalize();
    r.group.position.copy(p), r.group.quaternion.setFromUnitVectors(gr, S);
    let x = f * Math.exp(-o.since / 0.22);
    r.balls.forEach((q, W) => {
      let j = q.userData.q ||= q.quaternion.clone();
      q.quaternion.copy(j).multiply($t(x * 0.42 * Math.sin(o.since * 41 + W * 1.7), x * 0.3 * Math.cos(o.since * 37 + W * 2.3), 0));
    });
    let A = N(-0.62, 0.12, -0.78).normalize(), b = A.clone().addScaledVector(S, -A.dot(S)).normalize(), E = S.clone().cross(b).normalize(), w = p.clone().addScaledVector(b, -0.078).addScaledVector(E, 0.022);
    n.arm("R", this.toP(t, w), n.handQ("R", this.dir(b), this.dir(E)), this.dir(N(0.85, -0.75, 0.25)), -0.01 + 0.03 * o.h * c, 0.05), n.curl("R", 1, [0.25, 0.42, 0.4]), n.curl("R", 2, [1.02, 1.18, 0.62]), n.curl("R", 3, [1.1, 1.24, 0.7]), n.curl("R", 4, [1.14, 1.26, 0.75]), n.curl("R", 5, [1.18, 1.24, 0.75]);
    let v = N(-0.215 - 0.03 * d, 1.075 + 0.03 * u, -0.245), M = p.clone().addScaledVector(S, -0.03), I = N(0.3, 0.3, -0.9).normalize(), L = N(-0.55, 0.75, 0.05), B = N(0.7, 0.1, -0.7).normalize(), F = B.clone().addScaledVector(S, -B.dot(S)).normalize(), k = F.clone().cross(S).normalize(), O = M.clone().addScaledVector(F, -0.095).addScaledVector(k, 0.046);
    v.lerp(O, l), I.lerp(F, l).normalize(), L.lerp(k, l).normalize(), n.arm("L", this.toP(t, v), n.handQ("L", this.dir(I), this.dir(L)), this.dir(N(-0.85, -0.75, 0.25)), -0.01, 0.05);
    for (let q = 1; q <= 5; q++) {
      let W = q === 1 ? [0.05, 0.15, 0.2] : [0.22 + 0.05 * q, 0.3 + 0.04 * q, 0.2], j = q === 1 ? [0.2, 0.35, 0.3] : [0.8, 1, 0.55];
      n.curl("L", q, W.map((ce, Se) => Pe(ce, j[Se], l)));
    }
    n.apply();
  }
  solo = [[1.4, "vibist"], [6, "pianist"], [10.5, "vibist"], [13, "pianist"], [14.7, "vibist"], [16.8, "pianist"], [18.4, "bassist"], [20.8, "pianist"], [22.4, "vibist"], [24.8, "bassist"], [32.8, "pianist"], [34.5, "vibist"], [36.8, "pianist"], [38.5, "vibist"], [40.5, "pianist"], [56.8, "vibist"], [64.4, "drummer"], [65, ""], [77, "pianist"], [78.6, "vibist"], [81, "vibist"], [82, "pianist"], [83, "bassist"], [84.8, "pianist"], [86.5, "vibist"], [88.9, ""]];
  ang(e, t) {
    let n = this.rig[e].p, s = this.rig[e];
    n.root.updateWorldMatrix(true, false);
    let r = n.root.worldToLocal(t.clone()).sub(s.h.head);
    return { yaw: Math.atan2(r.x, r.z), pitch: -Math.atan2(r.y, Math.hypot(r.x, r.z)) };
  }
  glance(e, t) {
    let n = this.beat.at(t) / 4 + 1, s = sn(this.solo, n, (m) => m[0]), r = s >= 0 ? this.solo[s] : this.solo[0], o = s > 0 ? this.solo[s - 1] : r, a = e.length * 3.7 + e.charCodeAt(0), l = (m) => {
      if (m === e) return { yaw: 0, pitch: 0.05, w: 0 };
      if (!m) return { ...this.ang(e, N(0.2, 1.35, 5)), w: 0.75 };
      let _ = this.rig[m];
      return _.p.root.updateWorldMatrix(true, false), { ...this.ang(e, _.p.root.localToWorld(_.P.head.clone().add(N(0, 0.08, 0)))), w: 1 };
    }, c = l(o[1]), h = l(r[1]), u = mn((n - r[0]) / 0.35), d = (m) => ft(m, -1.05, 1.05), f = Pt((vt(t * 0.31, a) + 0.55 - 0.5 * cn(0.6, 3, n - r[0])) * 2.2);
    return { yaw: d(Pe(c.yaw, h.yaw, u)), pitch: ft(Pe(c.pitch, h.pitch, u), -0.4, 0.5), k: Pe(c.w, h.w, u) * f * 0.85 };
  }
  moods() {
    let e = (a) => this.beat.at(a) / 4 + 1, t = (a, l, c, h = 0.35) => cn(l - h, l + h, a) * (1 - cn(c - h, c + h, a)), n = (a, l, c = 0.15) => Pt((vt(a * 0.44, l) - c) * 3.2), s = (a) => cn(88.4, 89.6, a), r = (a) => t(a, 65, 73.5), o = (a, l) => 0.1 * r(a) + 0.12 * s(a) + l;
    this.mood = { pianist: (a) => {
      let l = e(a), c = t(l, 41, 56.6), h = n(a, 51, 0.3) * Math.max(c, 0.8 * t(l, 82, 83), 0.7 * t(l, 85, 86.4), 0.4 * t(l, 17, 18.4)), u = (vr(this.RH.ev, a) + vr(this.LH.ev, a)) * 0.5;
      return { smile: o(l, 0.16) - 0.08 * c, closed: h, browup: 0.05 + 0.06 * u * (1 - h), browsad: 0.05 * h };
    }, bassist: (a) => {
      let l = e(a), c = t(l, 25, 32.6), h = n(a, 53, 0.28) * Math.max(c, 0.35 * t(l, 47, 56));
      return { smile: o(l, 0.16) - 0.06 * c, closed: h, browup: 0.04 + 0.07 * c * (1 - h), browsad: 0.08 * h };
    }, vibist: (a) => {
      let l = e(a), c = t(l, 57, 64.4), h = n(a, 55, 0.45) * Math.max(0.8 * c, 0.6 * t(l, 81, 82));
      return { smile: o(l, 0.2) - 0.06 * c, closed: h, browup: 0.05 + 0.06 * c * (1 - h), browsad: 0.06 * h };
    }, drummer: (a) => {
      let l = e(a), c = n(a, 63, 0.45) * t(l, 41, 56) * 0.7;
      return { smile: o(l, 0.22), closed: c, browup: 0.04 + 0.08 * t(l, 64.2, 65.2, 0.15) };
    }, bells: (a) => {
      let l = e(a), c = t(l, 40.5, 64.5);
      return { smile: o(l, 0.28), closed: 0.8 * c * n(a, 69, 0.5), browup: 0.06 };
    } };
  }
};
var gt = (i) => [i, i], fi = [-2.9, 1.2, 0.1], Es = [-2.52, 0.78, 0.14], Eo = [0.2, 1.7, -1.42], Ox = [0.36, 0.95, -1.12];
var ti = [1.86, 1.52, -0.5], Yl = [1.95, 0.92, 0.02], zx = [0.55, 0.6, 2.95], Ao = [{ b: -9, n: "창밖의 눈", p: [[-1.55, 1.92, -2.05], [-1.3, 1.7, -0.95]], l: [[-1.55, 1.98, -3.4], [-1.45, 1.78, -3.4]], f: [40, 38], foc: [-1.55, 1.8, -3.3], ap: 0.01 }, { b: 2.9, n: "비브라폰의 종소리", p: [[1.22, 1.42, 1.02], [1.44, 1.34, 1.1]], l: gt([1.92, 0.95, 0]), f: [31, 31], foc: Yl, ap: 0.03 }, { b: 4.95, n: "썰매방울", p: [[-0.3, 1.5, -0.42], [-0.4, 1.5, -0.62]], l: gt([-0.5, 1.37, -1.98]), f: [29, 28], foc: [-0.5, 1.45, -1.9], ap: 0.02 }, { b: 6.05, n: "피아니스트", p: [[-1.05, 1.36, 1.75], [-1.35, 1.3, 1.5]], l: [[-2.62, 1.02, 0.12], [-2.68, 1.05, 0.12]], f: [31, 29], foc: fi, ap: 0.022 }, { b: 9, n: "질문", p: [[-2.06, 1.3, 1.42], [-2.16, 1.22, 1.26]], l: gt([-2.62, 0.98, 0.12]), f: [33, 32], foc: fi, ap: 0.02 }, { b: 10.55, n: "대답", p: [[2.98, 1.52, 1.95], [2.76, 1.48, 1.82]], l: [[1.9, 1.18, -0.25], [1.88, 1.2, -0.25]], f: [31, 30], foc: ti, ap: 0.022 }, { b: 13, n: "위에서 본 건반", p: [[-1.84, 2.06, 0.3], [-1.9, 1.98, 0.26]], l: gt([-2.62, 0.88, 0.12]), f: [42, 41], foc: Es, ap: 0.01, v: { f: [58, 56] } }, { b: 14.7, n: "비브라폰과 베이스", p: [[3.45, 1.62, 1.55], [3.15, 1.58, 1.8]], l: [[1.1, 1.1, -0.75], [1.12, 1.1, -0.72]], f: [33, 33], foc: ti, ap: 0.012 }, { b: 17, n: "주제", p: [[-1.52, 1.3, 1.3], [-1.7, 1.26, 1.18]], l: gt([-2.72, 1.06, 0.12]), f: [29, 28], foc: fi, ap: 0.025 }, { b: 18.45, n: "베이스의 대답", p: [[1.02, 1.46, 1.05], [0.86, 1.44, 0.86]], l: gt([0.27, 1.27, -1.3]), f: [31, 30], foc: Eo, ap: 0.02 }, { b: 21, n: "어깨 너머", p: [[-3.46, 1.52, 0.8], [-3.4, 1.48, 0.66]], l: [[-2.3, 0.86, -0.02], [-2.3, 0.86, 0.02]], f: [38, 37], foc: Es, ap: 0.02 }, { b: 22.5, n: "비브라폰", p: [[1.1, 1.34, 1.36], [1.24, 1.32, 1.3]], l: gt([1.9, 1.16, -0.18]), f: [31, 31], foc: Yl, ap: 0.022 }, { b: 23.95, n: "드러머", p: [[0.6, 1.52, -0.72], [0.68, 1.48, -0.8]], l: gt([1.4, 1.06, -2.2]), f: [40, 39], foc: [1.42, 1.3, -2.4], ap: 0.012 }, { b: 25, n: "베이스 솔로 · 오른손", p: [[-0.22, 1.14, -0.1], [-0.1, 1.08, -0.18]], l: gt([0.34, 0.98, -1.16]), f: [31, 29], foc: Ox, ap: 0.03 }, { b: 27, n: "비브라폰", p: [[2.9, 1.48, 1.32], [2.76, 1.44, 1.38]], l: gt([1.92, 1.13, -0.14]), f: [36, 35], foc: ti, ap: 0.02 }, { b: 29, n: "베이스 솔로 · 왼손", p: [[-0.42, 1.66, -0.1], [-0.36, 1.6, -0.16]], l: [[0.3, 1.44, -1.28], [0.3, 1.41, -1.28]], f: [27, 26], foc: Eo, ap: 0.022 }, { b: 31, n: "베이시스트", p: [[-0.3, 0.98, 1.12], [-0.12, 1.02, 1.02]], l: gt([0.26, 1.18, -1.28]), f: [38, 37], foc: Eo, ap: 0.015 }, { b: 33, n: "블록 코드", p: [[-1.96, 1.44, 1.18], [-2.04, 1.38, 1.08]], l: gt([-2.62, 1, 0.11]), f: [34, 33], foc: fi, ap: 0.02 }, { b: 34.55, n: "음판 옆에서", p: [[3.42, 1.46, 0.62], [3.34, 1.42, 0.78]], l: gt([1.92, 1.12, -0.1]), f: [34, 33], foc: ti, ap: 0.012 }, { b: 37, n: "피아니스트", p: [[-1.72, 1.28, 1.02], [-1.8, 1.25, 0.92]], l: gt([-2.8, 1.12, 0.12]), f: [25, 24], foc: fi, ap: 0.03 }, { b: 38.55, n: "비브라폰", p: [[1.52, 1.44, 1.62], [1.62, 1.42, 1.52]], l: gt([1.9, 1.2, -0.22]), f: [30, 29], foc: ti, ap: 0.02 }, { b: 40.3, n: "피아노 솔로 · 부감", p: [[-1.8, 2.16, 0.5], [-1.88, 2, 0.2]], l: gt([-2.62, 0.88, 0.12]), f: [42, 40], foc: Es, ap: 0.01, v: { f: [58, 54] } }, { b: 43, n: "건반 옆", p: [[-2.22, 1.1, 1.36], [-2.26, 1.04, 1.2]], l: gt([-2.6, 0.93, 0.08]), f: [32, 31], foc: Es, ap: 0.03 }, { b: 45, n: "피아니스트", p: [[-2.02, 1.24, 1.22], [-2.08, 1.24, 1.1]], l: gt([-2.8, 1.13, 0.1]), f: [27, 26], foc: fi, ap: 0.03 }, { b: 47, n: "워킹 베이스", p: [[-0.12, 1.34, 0.62], [-0.02, 1.32, 0.52]], l: gt([0.28, 1.24, -1.3]), f: [32, 31], foc: Eo, ap: 0.018 }, { b: 49, n: "옥타브", p: [[-3.3, 1.66, -0.62], [-3.22, 1.58, -0.52]], l: gt([-2.42, 0.78, 0.16]), f: [34, 33], foc: Es, ap: 0.02 }, { b: 51, n: "라이드 심벌", p: [[0.74, 1.36, -0.8], [0.84, 1.33, -0.88]], l: gt([1.43, 1.12, -2.3]), f: [37, 36], foc: [1.42, 1.3, -2.4], ap: 0.014 }, { b: 53, n: "뚜껑 너머", p: [[-1.25, 2.3, 1.42], [-1.42, 2.12, 1.3]], l: gt([-2.38, 0.88, 0.06]), f: [37, 36], foc: Es, ap: 0.012 }, { b: 55, n: "솔로의 끝", p: [[-2.06, 1.24, 1.14], [-2.02, 1.3, 1.3]], l: [[-2.62, 0.92, 0.1], [-2.64, 0.98, 0.1]], f: [31, 33], foc: Es, ap: 0.025 }, { b: 57, n: "비브라폰 솔로 · 부감", p: [[2.02, 2.4, 0.66], [1.96, 2.24, 0.52]], l: gt([1.95, 0.88, 0.02]), f: [34, 33], foc: Yl, ap: 0.012, v: { f: [52, 50] } }, { b: 59, n: "음판 너머", p: [[2.66, 1.26, 1.42], [2.5, 1.22, 1.48]], l: gt([1.92, 1.2, -0.22]), f: [33, 32], foc: ti, ap: 0.024 }, { b: 61, n: "비브라폰 연주자", p: [[1.34, 1.5, 1.72], [1.5, 1.46, 1.52]], l: gt([1.88, 1.24, -0.28]), f: [29, 27], foc: ti, ap: 0.022 }, { b: 63, n: "두 말렛", p: [[2.62, 1.56, 0.74], [2.5, 1.46, 0.8]], l: gt([1.9, 0.95, 0]), f: [31, 30], foc: Yl, ap: 0.03 }, { b: 64.5, n: "드럼 필", p: [[0.7, 1.44, -0.74], [0.76, 1.42, -0.8]], l: gt([1.42, 1.1, -2.28]), f: [38, 38], foc: [1.42, 1.3, -2.4], ap: 0.012, v: { p: [[1.02, 1.44, -0.4], [1.04, 1.42, -0.46]], l: [[1.4, 1.08, -2.25], [1.4, 1.08, -2.25]], f: [50, 49] } }, { b: 65, n: "세 사람이 함께", p: [[-0.16, 1.25, 3.95], [-0.16, 1.9, 5.45]], l: [[-0.17, 1.08, -0.7], [-0.17, 1.06, -0.7]], f: [48, 43], foc: [0, 1.1, -0.4], ap: 6e-3, v: { p: [[-4.3, 2.35, 1.45], [-4.58, 2.8, 1.8]], l: [[-0.45, 0.98, -0.8], [-0.38, 0.98, -0.78]], f: [60, 63] } }, { b: 69, n: "피아노", p: [[-2.02, 1.52, 1.1], [-2.12, 1.42, 1]], l: gt([-2.62, 0.98, 0.12]), f: [35, 33], foc: fi, ap: 0.018 }, { b: 70.4, n: "비브라폰과 베이스", p: [[2.95, 1.5, 1.75], [2.72, 1.48, 1.85]], l: gt([1.12, 1.12, -0.72]), f: [34, 33], foc: ti, ap: 0.01, v: { p: [[2.95, 1.62, 2.15], [2.78, 1.58, 2.22]], l: [[1.52, 1.08, -0.45], [1.52, 1.08, -0.45]], f: [54, 53] } }, { b: 71.9, n: "합주 타격", p: [[-0.18, 1.05, 4.75], [-0.18, 1.1, 4.5]], l: gt([-0.19, 1.12, -0.7]), f: [47, 46], foc: [0, 1.1, -0.4], ap: 6e-3, v: { p: [[0.8, 1.1, 4.45], [0.8, 1.14, 4.2]], l: [[0.8, 1.14, -1.1], [0.8, 1.14, -1.1]], f: [57, 56] } }, { b: 73, n: "무대를 돌며", p: [[-4.15, 1.8, 2.75], [0.45, 1.95, 4.95]], l: [[-1.05, 1, -0.35], [-0.2, 1.04, -0.7]], f: [50, 46], foc: [0, 1.1, -0.4], ap: 6e-3, v: { p: [[2.35, 1.72, 3.25], [-0.85, 1.86, 3.95]], l: [[0.72, 1.02, -1], [0.34, 1.04, -1.1]], f: [54, 53] } }, { b: 75.3, n: "방울과 웃음", p: [[-0.34, 1.46, -0.5], [-0.42, 1.48, -0.66]], l: gt([-0.5, 1.38, -1.98]), f: [29, 28], foc: [-0.5, 1.45, -1.9], ap: 0.02, v: { p: [[-0.3, 1.42, -0.1], [-0.38, 1.44, -0.25]], l: [[-0.5, 1.26, -1.98], [-0.5, 1.27, -1.98]], f: [42, 40] } }, { b: 77, n: "피아니스트", p: [[-1.58, 1.3, 1.28], [-1.72, 1.26, 1.14]], l: gt([-2.7, 1.04, 0.12]), f: [29, 28], foc: fi, ap: 0.025 }, { b: 78.6, n: "비브라폰 연주자", p: [[2.6, 1.46, 1.7], [2.42, 1.46, 1.66]], l: gt([1.88, 1.26, -0.3]), f: [28, 27], foc: ti, ap: 0.022 }, { b: 81, n: "고요한 밤", p: [[1.02, 0.94, 3.95], [1.14, 0.98, 3.7]], l: [[1.62, 1.1, -0.3], [1.64, 1.1, -0.3]], f: [27, 26], foc: ti, ap: 0.03, v: { p: [[1.3, 1.1, 2.9], [1.4, 1.12, 2.7]], l: [[1.84, 1.12, -0.3], [1.84, 1.12, -0.3]], f: [36, 35] } }, { b: 82, n: "피아노의 대답", p: [[-1.55, 1.24, 1], [-1.66, 1.22, 0.92]], l: gt([-2.74, 1.02, 0.1]), f: [29, 28], foc: fi, ap: 0.028, v: { p: [[-1.7, 1.56, 1.42], [-1.8, 1.5, 1.32]], l: [[-2.72, 0.98, 0.12], [-2.72, 0.98, 0.12]], f: [40, 38] } }, { b: 83, n: "베이스", p: [[0.98, 1.42, 0.55], [0.86, 1.4, 0.42]], l: gt([0.28, 1.3, -1.3]), f: [32, 31], foc: Eo, ap: 0.02 }, { b: 85, n: "질문이 돌아온다", p: [[-2.08, 1.28, 1.36], [-2.18, 1.2, 1.18]], l: gt([-2.62, 0.98, 0.12]), f: [32, 31], foc: fi, ap: 0.022 }, { b: 86.55, n: "마지막 대답", p: [[1.18, 1.38, 1.5], [1.32, 1.36, 1.4]], l: gt([1.9, 1.18, -0.2]), f: [31, 30], foc: ti, ap: 0.022 }, { b: 88.9, n: "잔 세 개", p: [[0.62, 1.02, 4.02], [0.2, 1.32, 5.35]], l: [[0.52, 0.74, 1.2], [-0.12, 1.12, -1]], f: [34, 45], foc: [zx, [0.4, 1.1, -0.8]], ap: 0.03, v: { p: [[0.6, 1.06, 4.05], [0.62, 1.5, 6]], l: [[0.54, 0.72, 1.6], [0.66, 1.24, -1]], f: [46, 58] } }], kh = (i, e, t) => N(Pe(i[0], e[0], t), Pe(i[1], e[1], t), Pe(i[2], e[2], t)), $l = class {
  constructor(e, t) {
    this.B = e;
    this.end = t;
    this.t0 = Ao.map((n) => n.b < 0 ? 0 : e.time((n.b - 1) * 4));
  }
  B;
  end;
  t0;
  index(e) {
    return Math.max(0, sn(this.t0, e + 5e-4, (t) => t));
  }
  pose(e, t, n, s = -1) {
    let r = s >= 0 ? s : this.index(e), o = Ao[r], a = this.t0[r], l = r + 1 < Ao.length ? this.t0[r + 1] : this.end, c = Math.min(1, Math.max(0, (e - a) / (l - a))), h = Pe(c, Pt(c), 0.6), u = n < 0.9, d = u && o.v ? { ...o, ...o.v } : o, f = Pe(d.f[0], d.f[1], h);
    u && !o.v ? f = 2 * Math.atan(Math.tan(f * Math.PI / 360) * 1.38) * 180 / Math.PI : !u && n < 1.7 && (f = 2 * Math.atan(Math.tan(f * Math.PI / 360) * Math.min(1.5, 1.7 / n)) * 180 / Math.PI), n < 0.5625 && (f = 2 * Math.atan(Math.tan(f * Math.PI / 360) * Math.min(1.35, 0.5625 / n)) * 180 / Math.PI);
    let m = kh(d.p[0], d.p[1], h), _ = kh(d.l[0], d.l[1], h), g = 45e-4 * m.distanceTo(_);
    m.add(N(vt(e * 0.55, r + 1) * g, vt(e * 0.62, r + 7) * g, 0)), _.add(N(vt(e * 0.5, r + 13) * g, vt(e * 0.58, r + 17) * g, 0)), t.position.copy(m), t.fov = f, t.aspect = n, t.lookAt(_), t.updateProjectionMatrix();
    let p = d.foc ? Array.isArray(d.foc[0]) ? kh(d.foc[0], d.foc[1], Pt((c - 0.25) / 0.45)) : N(...d.foc) : _, y = N(0, 0, -1).applyQuaternion(t.quaternion);
    return { i: r, focus: Math.max(0.3, p.sub(m).dot(y)), ap: d.ap ?? 0.015 };
  }
};
function yr(i, e) {
  let t = new Set(e.filter(Boolean)), n = /* @__PURE__ */ new Map(), s = [];
  i.updateWorldMatrix(true, true);
  let r = i.matrixWorld.clone().invert(), o = (a) => {
    if (t.has(a) || !a.visible) return;
    let l = a;
    for (let m of a.children) o(m);
    if (!l.isMesh || l.isInstancedMesh || l.isSkinnedMesh || Array.isArray(l.material) || l.material.transparent || (l.material.isShaderMaterial && !l.material.flat) || l.renderOrder) return;
    let c = l.geometry;
    if (!c.attributes.normal || Object.keys(c.morphAttributes).length) return;
    let h = new xt(), u = c.attributes.position.count;
    for (let m of ["position", "normal"]) h.setAttribute(m, c.attributes[m].clone());
    h.setAttribute("uv", c.attributes.uv ? c.attributes.uv.clone() : new Et(new Float32Array(u * 2), 2)), h.setIndex(c.index ? Array.from(c.index.array) : Array.from({ length: u }, (m, _) => _));
    let d = r.clone().multiply(l.matrixWorld);
    if (h.applyMatrix4(d), d.determinant() < 0) {
      let m = h.index.array;
      for (let _ = 0; _ < m.length; _ += 3) {
        let g = m[_];
        m[_] = m[_ + 1], m[_ + 1] = g;
      }
    }
    let f = l.material.uuid;
    n.has(f) || n.set(f, { m: l.material, g: [] }), n.get(f).g.push(h), s.push(l);
  };
  o(i);
  for (let a of n.values()) {
    let l = mergeGeometries(a.g);
    if (!l) throw new Error("bake");
    let c = new Ie(l, a.m);
    i.add(c);
  }
  for (let a of s) a.children.length ? (a.geometry = new xt()) : a.removeFromParent();
  return [s.length, n.size];
}

export { mf as buildRoom, cf as buildPiano, hf as buildVibes, df as buildBass, ff as buildDrums, pf as buildBells, Xl as Band, $l as Director, yr as mergeStill, Ao as SHOTS, N as vec, ft as clamp, Pe as mix, cn as ramp, Pt as ease, Bt as PI };
