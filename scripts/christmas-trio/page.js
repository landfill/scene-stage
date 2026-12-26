// 원본 인물 파일을 읽어 2D용으로 다시 굽는다(브라우저에서 돈다). 실행은 scripts/bake-christmas-trio.mjs
import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { CAST } from '../../src/works/christmas-trio/cast.js';
import { Writer } from '../../src/works/christmas-trio/pack.js';
import { curvature, occlusion, weld } from './occlusion.js';
import { rainPicture, snowPicture } from './faces.js';
import { shiftBy, warpMesh } from './warp.js';

const r = new T.WebGLRenderer({ antialias: false });
r.toneMapping = T.NoToneMapping;
r.outputColorSpace = T.LinearSRGBColorSpace;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const image = (name) => new T.TextureLoader().loadAsync(`source/assets/${name}`).then((t) => { t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t; });

// 원본이 쓰는 묶음 형식을 푼다(성분별 차이 + 바이트 자리 분리 + gzip)
function unpack(info, e, size) {
  const n = new ArrayBuffer(size); let s = 0;
  const read = (o, a, l) => { const c = o.length / a, h = s + o.length; for (let u = 0; u < a; u++) for (let d = 0, f = 0; f < c; f++) { const m = u * c + f, v = e[s + m] | (e[h + m] << 8); d += (v >>> 1) ^ -(v & 1); const g = d * (1 << l); o[f * a + u] = o instanceof Int16Array ? clamp(g, -32767, 32767) : Math.min(65535, g); } s += 2 * o.length; };
  for (const o of info.meshes) {
    read(new Uint16Array(n, o.pos[0], o.pos[1]), 3, 2); read(new Int16Array(n, o.nor[0], o.nor[1]), 3, 6); read(new Uint16Array(n, o.uv[0], o.uv[1]), 2, 2);
    for (const a of ['si', 'sw']) { const l = new Uint8Array(n, o[a][0], o[a][1]), c = l.length / 4; for (let h = 0; h < 4; h++) for (let u = 0; u < c; u++) l[u * 4 + h] = e[s + h * c + u]; s += l.length; }
    { const a = o.idx[1], l = o.n < 65536 ? new Uint16Array(n, o.idx[0], a) : new Uint32Array(n, o.idx[0], a); for (let c = 0, h = 0; h < a; h++) { const u = e[s + h] | (e[s + a + h] << 8) | (e[s + 2 * a + h] << 16); c += (u >>> 1) ^ -(u & 1); l[h] = c; } s += 3 * a; }
    for (const a in o.morph) { const [l, c, h] = o.morph[a], u = new Uint32Array(n, l, c); for (let d = 0, f = 0; f < c; f++) { d += e[s + f] | (e[s + c + f] << 8); u[f] = d; } s += 2 * c; read(new Int16Array(n, h, c * 3), 3, 4); }
    if (o.cut) { const a = new Float32Array(n, o.cut[0], o.cut[1]); for (let l = 0; l < a.length; l++) a[l] = ((e[s + l] << 24) >> 24) / 127; s += a.length; }
  }
  return n;
}

const DROP = /^(shadow|fuzz|beard|lens|lashes|browhair|babyhair)$/, HAIR_RING = /^(hairshell|bun|hair_main)$/, NEEDS_UV = /^(head|hands|body|eyes|hairshell|bun|hair_main)$/;
const NO_LINE = /^(eyes|cornea|lash|mouth|gum|teeth|tongue|scalp|button|glasses|clip|placket|brow$)/;

/** 원본에는 면과 반대로 뒤집힌 법선이 몇 개 있다. 면의 방향으로 바로잡는다 */
function fixNormals(geo) {
  const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index.array, f = new Float32Array(P.count * 3), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let q = 0; q < I.length; q += 3) { a.fromBufferAttribute(P, I[q]); b.fromBufferAttribute(P, I[q + 1]).sub(a); c.fromBufferAttribute(P, I[q + 2]).sub(a); b.cross(c); for (let j = 0; j < 3; j++) { f[I[q + j] * 3] += b.x; f[I[q + j] * 3 + 1] += b.y; f[I[q + j] * 3 + 2] += b.z; } }
  const o = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { a.fromArray(f, i * 3).normalize(); b.fromBufferAttribute(N, i); if (a.lengthSq() > 0.5 && a.dot(b) < 0.1) b.copy(a); b.toArray(o, i * 3); }
  geo.setAttribute('normal', new T.BufferAttribute(o, 3));
}
/** 같은 자리의 점끼리 법선을 고르게(외곽선이 이음매에서 갈라지지 않게) */
function lineNormals(geo) {
  const { id, n } = weld(geo.attributes.position), N = geo.attributes.normal, w = new Float32Array(n * 3), o = new Float32Array(id.length * 3);
  for (let i = 0; i < id.length; i++) for (let c = 0; c < 3; c++) w[id[i] * 3 + c] += N.getComponent(i, c);
  for (let i = 0; i < id.length; i++) { const k = id[i] * 3, l = Math.hypot(w[k], w[k + 1], w[k + 2]) || 1; for (let c = 0; c < 3; c++) o[i * 3 + c] = w[k + c] / l; }
  return o;
}
/** 머리카락 결의 방향(텍스처의 세로 방향) */
function strands(geo) {
  const P = geo.attributes.position, U = geo.attributes.uv, I = geo.index.array, { id, n } = weld(P), w = new Float32Array(n * 3), o = new Float32Array(id.length * 3);
  for (let q = 0; q < I.length; q += 3) { const [a, b, d] = [I[q], I[q + 1], I[q + 2]], u1 = U.getX(b) - U.getX(a), v1 = U.getY(b) - U.getY(a), u2 = U.getX(d) - U.getX(a), v2 = U.getY(d) - U.getY(a), D = u1 * v2 - u2 * v1; if (Math.abs(D) < 1e-12) continue; for (let k = 0; k < 3; k++) { const x = ((P.getComponent(d, k) - P.getComponent(a, k)) * u1 - (P.getComponent(b, k) - P.getComponent(a, k)) * u2) * Math.sign(D); for (const i of [a, b, d]) w[id[i] * 3 + k] += x; } }
  for (let i = 0; i < id.length; i++) { const k = id[i] * 3, l = Math.hypot(w[k], w[k + 1], w[k + 2]) || 1; for (let c = 0; c < 3; c++) o[i * 3 + c] = w[k + c] / l; }
  return o;
}

async function person(name, quality) {
  const C = CAST[name], rain = C.rig === 'rain', info = await fetch(`source/assets/c_${name}.json`).then((x) => x.json()), raw = JSON.parse(await fetch(`source/assets/c_${name}-mesh.json`).then((x) => x.text()));
  const zipped = Uint8Array.from(atob(raw.b64), (c) => c.charCodeAt(0)), bytes = new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), buf = unpack(info, bytes, raw.size);
  const list = [];
  for (const b of info.meshes) {
    if (DROP.test(b.name)) continue;
    const g = new T.BufferGeometry(), n = b.n, view = (k, A) => new A(buf, b[k][0], b[k][1]), range = (k, box, s) => { const q = view(k, Uint16Array), w = new Float32Array(q.length); for (let j = 0; j < q.length; j++) w[j] = box[j % s] + (q[j] / 65535) * box[s + (j % s)]; return new T.BufferAttribute(w, s); };
    g.setAttribute('position', range('pos', b.box, 3)); g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(view('nor', Int16Array), (v) => v / 32767), 3)); g.setAttribute('uv', range('uv', b.ubox, 2)); g.setIndex(new T.BufferAttribute(Uint32Array.from(view('idx', n < 65536 ? Uint16Array : Uint32Array)), 1));
    const morph = Object.keys(b.morph); g.morphAttributes.position = morph.map((k) => { const [O, q, W, s] = b.morph[k], id = new Uint32Array(buf, O, q), d = new Int16Array(buf, W, q * 3), f = new Float32Array(n * 3); for (let i = 0; i < q; i++) for (let c = 0; c < 3; c++) f[id[i] * 3 + c] = (d[i * 3 + c] / 32767) * s; return new T.BufferAttribute(f, 3); });
    list.push({ name: b.name, geometry: g, mat: b.mat, morph, si: view('si', Uint8Array).slice(), sw: view('sw', Uint8Array).slice(), cut: b.cut ? view('cut', Float32Array).slice() : null });
  }
  const by = (n) => list.filter((m) => m.name === n), mean = (A) => { let s = 0; for (let i = 0; i < A.count; i++) s += A.getY(i); return s / A.count; };
  if (rain) { shiftBy(name === 'pianist' ? 0 : 1.5766 - mean(by('eyes')[0].geometry.attributes.position)); list.forEach(warpMesh); shiftBy(0); }
  for (const m of by('head')) fixNormals(m.geometry);
  if (name === 'drummer') for (const m of by('scalp')) { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const y = A.getY(i); if (y > 1.66) A.setXYZ(i, A.getX(i) * 0.94, 1.66 + (y - 1.66) * 0.45, A.getZ(i) * 0.94); } }

  // 가려진 정도와 굴곡
  const near = list.filter((m) => /^(head|hands|body|hairshell|bun|mouth|hair_main|hair|cap|hat)$/.test(m.name)).map((m) => ({ m, geo: m.geometry, pos: m.geometry.attributes.position.array, nor: m.geometry.attributes.normal.array }));
  occlusion(near, r);
  for (const it of near) { const c = curvature(it.geo), a = new Float32Array(c.length * 2); for (let i = 0; i < c.length; i++) { a[i * 2] = it.ao[i]; a[i * 2 + 1] = c[i]; } it.geo.setAttribute('aoc', new T.BufferAttribute(a, 2)); it.geo.setAttribute('hd', new T.BufferAttribute(new Float32Array(c.length).fill(1), 1)); }

  // 얼굴 기준점: 눈 중심과 반지름, 입, 코끝, 턱
  const EA = by('eyes')[0].geometry.attributes, H = by('head')[0].geometry.attributes.position, eye = [0, 0, 0]; { let n = 0; for (let i = 0; i < EA.position.count; i++) if (EA.position.getX(i) > 0) { for (let c = 0; c < 3; c++) eye[c] += EA.position.getComponent(i, c); n++; } eye.forEach((v, c) => (eye[c] = v / n)); }
  let er = 0, front = -9; for (let i = 0; i < EA.position.count; i++) { if (EA.position.getX(i) > 0) er = Math.max(er, Math.abs(EA.position.getY(i) - eye[1])); front = Math.max(front, EA.position.getZ(i)); } eye[2] = front - er;
  const teeth = by('teeth_upper')[0].geometry.attributes.position; let mouth = 9; for (let i = 0; i < teeth.count; i++) mouth = Math.min(mouth, teeth.getY(i)); mouth += 0.004;
  const nose = [0, 0, -9]; let chin = 9; for (let i = 0; i < H.count; i++) if (Math.abs(H.getX(i)) < 0.01 && H.getY(i) > mouth + 0.015 && H.getY(i) < eye[1] - 0.01 && H.getZ(i) > nose[2]) { nose[1] = H.getY(i); nose[2] = H.getZ(i); } for (let i = 0; i < H.count; i++) if (Math.abs(H.getX(i)) < 0.02 && H.getZ(i) > nose[2] - 0.045 && H.getY(i) > mouth - 0.09) chin = Math.min(chin, H.getY(i));
  const dy = rain ? 1.566 - eye[1] : 0;
  let brow = null; if (rain) { brow = []; const A = by('brow')[0].geometry.attributes.position; for (let k = 0; k < 10; k++) { const X = 0.006 + k * 0.0105; let lo = 9, hi = -9; for (let i = 0; i < A.count; i++) if (Math.abs(Math.abs(A.getX(i)) - X) < 0.003) { lo = Math.min(lo, A.getY(i)); hi = Math.max(hi, A.getY(i)); } brow.push(lo < 8 ? (lo + hi) / 2 + dy : NaN); } for (let k = 1; k < 10; k++) if (Number.isNaN(brow[k])) brow[k] = brow[k - 1] - 0.002; for (let k = 8; k >= 0; k--) if (Number.isNaN(brow[k])) brow[k] = brow[k + 1]; for (let q = 0; q < 6; q++) for (let k = 1; k < 9; k++) brow[k] = (brow[k - 1] + 2 * brow[k] + brow[k + 1]) / 4; }

  const pictures = {};
  for (const n of ['head', 'hands', 'body']) for (const m of by(n)) {
    const W = n === 'body' ? 512 : n === 'hands' ? 1024 : 2048, tex = await image(m.mat.map);
    const px = !rain && n === 'head' ? snowPicture(r, m, tex, W, C, { eye, er, mouth, nose, chin, blush: C.blush }) : rainPicture(r, m, tex, W, n === 'head' ? 1 : n === 'body' ? -1 : 0, brow, { ...C, hair: C.brow, hairline: C.hair }, dy);
    // 텍스처는 아래가 첫 줄이고 그림 파일은 위가 첫 줄이다
    const c = document.createElement('canvas'); c.width = c.height = W; const x = c.getContext('2d'), d = x.createImageData(W, W); for (let y = 0; y < W; y++) d.data.set(px.subarray((W - 1 - y) * W * 4, (W - y) * W * 4), y * W * 4); x.putImageData(d, 0, 0); pictures[n] = c.toDataURL('image/png').split(',')[1];
  }
  // 눈동자 자리
  const iris = { C: [0, 0, 0], R: 0 }; { const cx = rain ? 462 : 470, cy = rain ? 555 : 552, A = EA.position, inside = (i, k) => A.getX(i) > 0 && Math.hypot(EA.uv.getX(i) * 1024 - cx, (1 - EA.uv.getY(i)) * 1024 - cy) < k; let n = 0; for (let i = 0; i < A.count; i++) if (inside(i, 130)) { for (let c = 0; c < 3; c++) iris.C[c] += A.getComponent(i, c); n++; } iris.C = iris.C.map((v) => +(v / n).toFixed(5)); for (let i = 0; i < A.count; i++) if (inside(i, 124)) iris.R = Math.max(iris.R, Math.hypot(A.getX(i) - iris.C[0], A.getY(i) - iris.C[1])); iris.R = +iris.R.toFixed(5); }
  // 속눈썹 선은 조금 도톰하게
  for (const m of by('lash')) { const A = m.geometry.attributes.position, N = m.geometry.attributes.normal; for (let i = 0; i < A.count; i++) A.setXYZ(i, A.getX(i) + N.getX(i) * 7e-4, A.getY(i) + N.getY(i) * 1.1e-3, A.getZ(i) + N.getZ(i) * 7e-4); }

  // 점을 덜고 묶는다
  const out = new Writer(), meta = { name, bones: info.bones.map(([b, p, h, t]) => [b, p, h.map((v) => +v.toFixed(5)), t.map((v) => +v.toFixed(5))]), floor: info.floor, iris, pictures: Object.keys(pictures), meshes: [] };
  let before = 0, after = 0;
  for (const m of list) {
    if (rain && m.name === 'brow') continue;
    const g = m.geometry, P = g.attributes.position, n0 = P.count, idx = g.index.array, scale = MeshoptSimplifier.getScale(P.array, 3), error = (/^(head|eyes|cornea|lash|brow)$/.test(m.name) ? 0.00025 : m.name === 'hands' ? 0.0003 : 0.0006) * (m.cut ? 0.3 : 1) * quality;
    const [slim] = MeshoptSimplifier.simplify(new Uint32Array(idx), P.array, 3, 0, error / scale, m.cut ? ['LockBorder'] : []);
    before += idx.length / 3; after += slim.length / 3;
    const pick = new Int32Array(n0).fill(-1), keep = []; const index = Uint32Array.from(slim, (i) => { if (pick[i] < 0) { pick[i] = keep.length; keep.push(i); } return pick[i]; }), n = keep.length;
    const line = !NO_LINE.test(m.name), item = { name: m.name, n, tris: index.length / 3, morph: {} };
    const bounds = (A, k) => { const lo = Array(k).fill(9e9), hi = Array(k).fill(-9e9); for (const i of keep) for (let c = 0; c < k; c++) { const v = A.array[i * k + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); } return [...lo, ...hi.map((v, c) => v - lo[c] || 1e-9)]; };
    const put16 = (A, k, box) => { const v = new Int32Array(n * k); keep.forEach((i, j) => { for (let c = 0; c < k; c++) v[j * k + c] = Math.round(((A.array[i * k + c] - box[c]) / box[k + c]) * 65535); }); out.put(v, k, 3 - 1); };
    const put8 = (src, k, f) => { const v = new Int32Array(n * k); keep.forEach((i, j) => { for (let c = 0; c < k; c++) v[j * k + c] = f(src[i * k + c]); }); out.put(v, k, 1); }, unit = (v) => Math.round(clamp(v, -1, 1) * 127);
    item.box = bounds(P, 3); put16(P, 3, item.box); put8(g.attributes.normal.array, 3, unit);
    if (line) { item.line = 1; put8(lineNormals(g), 3, unit); }
    if (m.name === 'head') { item.smooth = 1; const f = new Float32Array(n0 * 3), v = new T.Vector3(), e = new T.Vector3(); for (let i = 0; i < n0; i++) { v.set(P.getX(i) / 0.105, (P.getY(i) - eye[1] + 0.016) / 0.135, (P.getZ(i) - 0.02) / 0.125).normalize(); e.fromBufferAttribute(g.attributes.normal, i).lerp(v, P.getY(i) > chin - 0.012 ? 0.88 : 0.2).normalize().toArray(f, i * 3); } put8(f, 3, unit); }
    if (HAIR_RING.test(m.name)) { item.tng = 1; put8(strands(g), 3, unit); }
    if (NEEDS_UV.test(m.name) || C.cloth[m.name]?.[2]) { item.ubox = bounds(g.attributes.uv, 2); put16(g.attributes.uv, 2, item.ubox); }
    put8(m.si, 4, (v) => v); { const w = new Uint8Array(n0 * 4); for (let i = 0; i < n0; i++) { let s = 0; for (let c = 0; c < 4; c++) s += m.sw[i * 4 + c]; for (let c = 0; c < 4; c++) w[i * 4 + c] = Math.round((m.sw[i * 4 + c] / s) * 255); } put8(w, 4, (v) => v); }
    if (line && rain && (m.name === 'head' || m.name === 'body')) { item.lw = 1; const l = new Float32Array(n0).fill(1); for (let i = 0; i < n0; i++) { if (m.name === 'head') l[i] = clamp((P.getY(i) - chin + 0.016) / 0.012); else if (Math.abs(P.getX(i)) < 0.125) l[i] = clamp((1.325 - P.getY(i)) / 0.02); } put8(l, 1, (v) => Math.round(v * 255)); }
    if (m.cut) { item.cut = 1; put8(m.cut, 1, unit); }
    out.put(Int32Array.from(index), 1, 3); if (m.mat.double) item.double = 1;
    m.morph.forEach((k, q) => { const d = g.morphAttributes.position[q].array, ids = [], v = []; let max = 1e-9; keep.forEach((i, j) => { const l = Math.max(Math.abs(d[i * 3]), Math.abs(d[i * 3 + 1]), Math.abs(d[i * 3 + 2])); if (l > 2e-5) { ids.push(j); v.push(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]); max = Math.max(max, l); } }); item.morph[k] = [ids.length, max]; out.put(Int32Array.from(ids), 1, 3); out.put(Int32Array.from(v, (x) => Math.round((x / max) * 32767)), 3, 2); });
    item.box = item.box.map((v) => +v.toPrecision(8)); if (item.ubox) item.ubox = item.ubox.map((v) => +v.toPrecision(8)); meta.meshes.push(item);
  }
  const json = new TextEncoder().encode(JSON.stringify(meta)), data = out.done(), size = new Uint8Array(new Uint32Array([json.length]).buffer), file = new Uint8Array(4 + json.length + data.length); file.set(size); file.set(json, 4); file.set(data, 4 + json.length);
  return { name, bin: b64(file), pictures, before, after };
}
window.bake = async (name, quality = 1) => { await MeshoptSimplifier.ready; return person(name, quality); };
window.ready = true;
