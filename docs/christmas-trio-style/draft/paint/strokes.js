// 붓질을 실제로 한 획씩 겹쳐 그린다. 색(map)과 획마다 다른 기울기(normalMap)를 같은 획으로 만든다.
const rnd = (s) => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export { rnd };
const VS = `attribute vec4 a;attribute vec4 b;attribute vec4 c;varying vec2 q;varying vec4 vb,vc;uniform vec2 res;
void main(){q=position.xy;vb=b;vc=c;float s=sin(a.z),k=cos(a.z);vec2 p=q*vec2(a.w,b.w);p.y+=(q.x*q.x-.4)*a.w*c.w;p=vec2(k*p.x-s*p.y,s*p.x+k*p.y);gl_Position=vec4((a.xy+p)/res*2.-1.,0.,1.);}`;
const FS = `varying vec2 q;varying vec4 vb,vc;uniform float mode;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float sd=vc.z*91.;float br=n(vec2(q.y*9.+sd,q.x*1.3+sd));float fine=n(vec2(q.y*24.+sd*3.,q.x*2.2));
 float e=abs(q.y)+(.22*n(vec2(q.x*2.6+sd,sd))-.06);float A=1.-smoothstep(.78,.98,e);
 float end=abs(q.x+ .05)+.42*br*smoothstep(-.2,1.,q.x)+.14*br;A*=1.-smoothstep(.72,.98,end);
 A*=smoothstep(.06,.42,fine+.55-.55*smoothstep(.1,.95,q.x));
 if(A<.02)discard;
 if(mode<.5){vec3 col=vb.rgb*(1.+(fine-.5)*.09+(br-.5)*.10);gl_FragColor=vec4(col,A*.94);}
 else{vec2 t=vc.xy+vec2(0.,(br-.5)*.5);gl_FragColor=vec4(t*.5+.5,mode<1.5?1.:vb.r,A);}}`;
export function strokePass(T, r, list, W, H, { mode = 0, under = null, wrap = false } = {}) {
  const copies = wrap ? [[0, 0], [W, 0], [-W, 0], [0, H], [0, -H], [W, H], [-W, -H], [W, -H], [-W, H]] : [[0, 0]], n = list.length * copies.length;
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4); let i = 0;
  for (const s of list) for (const [ox, oy] of copies) { A.set([s.x + ox, s.y + oy, s.a, s.l], i); B.set([s.r, s.g, s.b, s.w], i); C.set([s.tx, s.ty, s.s, s.c || 0], i); i += 4; }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('a', new T.InstancedBufferAttribute(A, 4)); g.setAttribute('b', new T.InstancedBufferAttribute(B, 4)); g.setAttribute('c', new T.InstancedBufferAttribute(C, 4)); g.instanceCount = n;
  const m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { res: { value: new T.Vector2(W, H) }, mode: { value: mode } }, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide })); m.frustumCulled = false;
  const sc = new T.Scene(); if (under) { const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,1.);}', uniforms: { t: { value: under } }, depthTest: false, depthWrite: false })); q.frustumCulled = false; q.renderOrder = -1; sc.add(q); }
  sc.add(m); const rt = new T.WebGLRenderTarget(W, H, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false });
  const o = r.getRenderTarget(), cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha(); r.setClearColor(mode ? new T.Color(0.5, 0.5, 1) : new T.Color(0.5, 0.5, 0.5), 1); r.setRenderTarget(rt); r.clear(); r.render(sc, new T.Camera());
  const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(o); r.setClearColor(cc, ca); rt.dispose(); g.dispose(); return px;
}
export function dataTex(T, px, W, H, srgb, wrap) { const t = new T.DataTexture(px, W, H); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.wrapS = t.wrapT = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.needsUpdate = true; return t; }
// 이어 붙는 붓질 무늬: RG 기울기, B 획마다 다른 값
export function brushTile(T, r, N = 1024, seed = 7) {
  const R = rnd(seed), L = []; const lay = (cnt, l, w, sp) => { for (let i = 0; i < cnt; i++) { const t = R() * 6.2832, m = 0.25 + 0.75 * R(), k = 0.7 + R() * 0.7; L.push({ x: R() * N, y: R() * N, a: (R() - 0.5) * sp, l: l * k, w: w * k, r: R(), g: 0, b: 0, tx: Math.cos(t) * m, ty: Math.sin(t) * m, s: R(), c: (R() - 0.5) * 0.35 }); } };
  lay(420, 120, 40, 0.9); lay(620, 84, 24, 1.0); lay(380, 52, 13, 1.2);
  return dataTex(T, strokePass(T, r, L, N, N, { mode: 2, wrap: true }), N, N, false, true);
}
// 목표 그림(px)을 큰 붓에서 작은 붓으로 덧칠한다
export function paintOver(T, r, px, mask, W, H, layers, seed = 3) {
  const R = rnd(seed), lum = new Float32Array(W * H), blur = (src, rad) => { const t = new Float32Array(src.length), o = new Float32Array(src.length); for (let y = 0; y < H; y++) { let s = 0; for (let x = -rad; x <= rad; x++) s += src[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { t[y * W + x] = s / (2 * rad + 1); s += src[y * W + Math.min(W - 1, x + rad + 1)] - src[y * W + Math.max(0, x - rad)]; } } for (let x = 0; x < W; x++) { let s = 0; for (let y = -rad; y <= rad; y++) s += t[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = s / (2 * rad + 1); s += t[Math.min(H - 1, y + rad + 1) * W + x] - t[Math.max(0, y - rad) * W + x]; } } return o; };
  const ch = [0, 1, 2].map((c) => { const f = new Float32Array(W * H); for (let i = 0; i < f.length; i++) f[i] = px[i * 4 + c]; return f; }); for (let i = 0; i < lum.length; i++) lum[i] = 0.3 * ch[0][i] + 0.59 * ch[1][i] + 0.11 * ch[2][i];
  // 결 방향: 밝기 변화에 직각(구조 텐서)
  const l1 = blur(lum, 5), xx = new Float32Array(W * H), xy = new Float32Array(W * H), yy = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, gx = l1[i + 1] - l1[i - 1], gy = l1[i + W] - l1[i - W]; xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy; }
  const X = blur(xx, 18), Y = blur(yy, 18), Z = blur(xy, 18), L = [];
  for (const q of layers) {
    const b = ch.map((f) => blur(f, Math.max(1, Math.round(q.w * 0.5)))), st = q.step;
    const pts = []; for (let y = st / 2; y < H; y += st) for (let x = st / 2; x < W; x += st) pts.push([x + (R() - 0.5) * st * 1.4, y + (R() - 0.5) * st * 1.4, R()]);
    pts.sort((a, c) => a[2] - c[2]);
    for (const [fx, fy] of pts) {
      const x = Math.min(W - 1, Math.max(0, fx | 0)), y = Math.min(H - 1, Math.max(0, fy | 0)), i = y * W + x; if (!mask[i]) continue;
      if (q.detail) { const e = Math.sqrt(X[i] + Y[i]); if (e < q.detail) continue; }
      const a = 0.5 * Math.atan2(2 * Z[i], X[i] - Y[i]) + Math.PI / 2 + (R() - 0.5) * (q.spread ?? 0.7), k = 0.7 + R() * 0.65, j = (R() - 0.5) * (q.jit ?? 0.10), h = (R() - 0.5) * (q.hue ?? 0.05), t = R() * 6.2832, m = 0.2 + 0.8 * R();
      L.push({ x: fx, y: fy, a: a + (R() < 0.5 ? Math.PI : 0), l: q.l * k, w: q.w * k, r: b[0][i] / 255 * (1 + j + h), g: b[1][i] / 255 * (1 + j - h * 0.4), b: b[2][i] / 255 * (1 + j - h), tx: Math.cos(t) * m * (q.tilt ?? 1), ty: Math.sin(t) * m * (q.tilt ?? 1), s: R(), c: (R() - 0.5) * 0.3 });
    }
  }
  const un = dataTex(T, px, W, H, false, false); const col = strokePass(T, r, L, W, H, { mode: 0, under: un }), rel = strokePass(T, r, L, W, H, { mode: 1 }); un.dispose();
  return { col, rel, count: L.length };
}
