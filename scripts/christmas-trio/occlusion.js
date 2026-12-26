// 꼭짓점마다 가려진 정도(AO)와 굴곡(오목 +, 볼록 -)을 잰다. 입술 사이, 귓속, 손가락 사이의 그늘을 여기서 정한다.
import * as T from 'three';
export function weld(P) {
  const map = new Map(), id = new Uint32Array(P.count);
  for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2e4)).join(); let v = map.get(k); if (v === undefined) map.set(k, (v = map.size)); id[i] = v; }
  return { id, n: map.size };
}
export function curvature(geo, passes = 2) {
  const P = geo.attributes.position, N = geo.attributes.normal, ix = geo.index.array, { id, n } = weld(P);
  const at = new Float32Array(n * 3), nn = new Float32Array(n * 3), sum = new Float32Array(n), cnt = new Float32Array(n), E = [];
  for (let i = 0; i < P.count; i++) for (let c = 0; c < 3; c++) { at[id[i] * 3 + c] = P.array[i * 3 + c]; nn[id[i] * 3 + c] += N.getComponent(i, c); }
  const edge = (a, b) => { let l2 = 0, d = 0; const ln = Math.hypot(nn[a * 3], nn[a * 3 + 1], nn[a * 3 + 2]) || 1; for (let c = 0; c < 3; c++) { const e = at[b * 3 + c] - at[a * 3 + c]; l2 += e * e; d += e * nn[a * 3 + c]; } if (l2 < 1e-12) return; const l = Math.sqrt(l2); sum[a] += d / ln / l / Math.max(l, 1e-3); cnt[a]++; };
  for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) { const a = id[ix[t + k]], b = id[ix[t + (k + 1) % 3]]; if (a !== b) { edge(a, b); edge(b, a); E.push(a, b); } }
  let v = sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0));
  for (let q = 0; q < passes; q++) { const s = v.slice(), c = new Float32Array(n).fill(1); for (let i = 0; i < E.length; i += 2) { s[E[i]] += v[E[i + 1]]; s[E[i + 1]] += v[E[i]]; c[E[i]]++; c[E[i + 1]]++; } v = s.map((x, i) => x / c[i]); }
  return Float32Array.from(id, (k) => v[k]);
}
/** 여러 방향에서 본 깊이 그림으로 AO를 잰다. items: [{ geo, pos, nor }] → item.ao */
export function occlusion(items, r, { dirs = 48, size = 768, bias = 0.0022 } = {}) {
  const s = new T.Scene(), box = new T.Box3();
  const mat = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying float d;void main(){vec4 p=modelViewMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float d;void main(){float v=clamp(d/4.,0.,.99999);vec3 e=fract(v*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);gl_FragColor=vec4(e,1.);}' });
  for (const it of items) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(it.pos, 3)); g.setIndex(it.geo.index); s.add(new T.Mesh(g, mat)); g.computeBoundingBox(); box.union(g.boundingBox); it.sum = new Float32Array(it.pos.length / 3); it.w = new Float32Array(it.pos.length / 3); }
  const c = box.getCenter(new T.Vector3()), R = box.getSize(new T.Vector3()).length() / 2, cam = new T.OrthographicCamera(-R, R, R, -R, 0.01, 4), rt = new T.WebGLRenderTarget(size, size, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }), buf = new Uint8Array(size * size * 4);
  r.setClearColor('#fff', 1);
  for (let k = 0; k < dirs; k++) {
    const y = 1 - (2 * (k + 0.5)) / dirs, a = k * 2.399963, q = Math.sqrt(1 - y * y), d = new T.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), steep = Math.abs(y) > 0.9;
    cam.position.copy(c).addScaledVector(d, R + 0.1); cam.up.set(steep ? 1 : 0, steep ? 0 : 1, 0); cam.lookAt(c); cam.updateMatrixWorld();
    r.setRenderTarget(rt); r.clear(); r.render(s, cam); r.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    const V = cam.matrixWorldInverse.elements, sky = 0.75 + 0.25 * y;
    for (const it of items) for (let i = 0; i < it.sum.length; i++) {
      const n = [it.nor[i * 3], it.nor[i * 3 + 1], it.nor[i * 3 + 2]], w = n[0] * d.x + n[1] * d.y + n[2] * d.z;
      if (w <= 0.02) continue;
      const [x, Y0, z] = n.map((v, j) => it.pos[i * 3 + j] + v * 0.0015), X = V[0] * x + V[4] * Y0 + V[8] * z + V[12], Y = V[1] * x + V[5] * Y0 + V[9] * z + V[13], Z = -(V[2] * x + V[6] * Y0 + V[10] * z + V[14]);
      const u = Math.min(size - 1, Math.max(0, ((X / R) * 0.5 + 0.5) * size | 0)), v = Math.min(size - 1, Math.max(0, ((Y / R) * 0.5 + 0.5) * size | 0)), o = (v * size + u) * 4;
      it.w[i] += w * sky;
      if ((buf[o] / 255 + buf[o + 1] / 65025 + buf[o + 2] / 16581375) * 4 > Z - bias) it.sum[i] += w * sky;
    }
  }
  r.setRenderTarget(null); rt.dispose();
  for (const it of items) it.ao = it.sum.map((x, i) => (it.w[i] ? x / it.w[i] : 1));
}
