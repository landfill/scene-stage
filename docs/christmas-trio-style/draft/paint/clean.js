// 깨끗한 안: 붓자국 없이 매끈한 면, 정돈된 두 단 명암, 색이 있는 그늘과 윤곽빛으로 그린다.
import { curvature, occlusion } from './occlusion.js';
import { dataTex } from './strokes.js';

function skinBake(T, r, mesh, tex, W, zone, brow) {
  const m = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { t: { value: tex }, zone: { value: zone }, bc: { value: brow || new Array(10).fill(0) } },
    vertexShader: 'attribute vec2 aoc;attribute float hd;varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;void main(){vh=hd;u=uv;P=position;N=normal;ac=aoc;gl_Position=vec4(uv.x*2.-1.,uv.y*2.-1.,.9-1.8*clamp(aoc.x,0.,1.),1.);}',
    fragmentShader: `varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;uniform float zone,bc[10];
    float g(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-dot(d,d));}
    vec3 toS(vec3 c){return pow(c,vec3(1./2.2));}
    float browY(float x){float f=clamp((x-.006)/.0105,0.,8.999);int i=int(floor(f));float a=0.,b=0.;for(int k=0;k<10;k++){if(k==i)a=bc[k];if(k==i+1)b=bc[k];}return mix(a,b,smoothstep(0.,1.,fract(f))*.35+fract(f)*.65);}
    void main(){
      vec3 b=toS(texture2D(t,u).rgb),n=normalize(N),p=vec3(abs(P.x),P.yz);float ao=ac.x,cv=ac.y;
      vec3 av=vec3(.870,.725,.645);float lip=smoothstep(.16,.30,b.r-b.g)*zone*smoothstep(1.440,1.450,p.y)*smoothstep(.100,.112,p.z);
      float nk=smoothstep(1.402,1.432,p.y);vec3 c=mix(av+(b-av)*vec3(.55)*mix(.15,1.,max(nk,1.-zone)),b,zone*.45*nk);
      float d=dot(n,normalize(vec3(0.,.72,.69)))*.5+.5;
      c*=mix(vec3(.90,.79,.80),vec3(1.03,1.02,1.0),smoothstep(.22,.82,d));
      if(zone>.5){
        c*=mix(vec3(1.),vec3(1.02,.84,.80),.60*g(p,vec3(.060,1.527,.112),vec3(.024,.014,.05)));   // 볼
        c*=mix(vec3(1.),vec3(1.01,.86,.82),.45*g(p,vec3(0.,1.520,.158),vec3(.015,.010,.03)));      // 코끝
        c*=mix(vec3(1.),vec3(.90,.76,.76),.65*g(p,vec3(.047,1.5775,.118),vec3(.025,.0085,.05)));   // 눈두덩 음영
        c*=mix(vec3(1.),vec3(.94,.84,.85),.35*g(p,vec3(.042,1.541,.118),vec3(.020,.005,.04)));     // 눈 밑
        c*=mix(vec3(1.),vec3(.90,.88,.94),.55*nk*(1.-smoothstep(1.43,1.47,p.y)));                     // 턱 아래
        c*=mix(vec3(1.),vec3(.93,.85,.85),.45*g(p,vec3(.072,1.493,.09),vec3(.018,.022,.05)));      // 턱선
        vec3 lc=vec3(.74,.27,.29)*mix(.86,1.08,smoothstep(-.35,.5,n.y+.2));c=mix(c,lc,lip*.82);
      }
      c*=mix(vec3(.62,.36,.36),vec3(1.),smoothstep(.0,.62,ao));
      c=mix(c,vec3(.36,.13,.13),clamp(smoothstep(34.,95.,cv)*.7,0.,1.));
      if(zone>.5){
        c+=vec3(1.,.93,.86)*(.17*g(p,vec3(0.,1.527,.165),vec3(.0040,.0040,.012))+.09*g(p,vec3(0.,1.556,.152),vec3(.0030,.016,.02))+.10*lip*g(p,vec3(0.,1.478,.154),vec3(.012,.0028,.02)));
        // 눈썹: 깔끔한 한 획
        float by=browY(p.x),k=smoothstep(.0075,.0125,p.x)*(1.-smoothstep(.052,.0865,p.x)),th=mix(.0004,.0031,k)+.0006*smoothstep(.02,.05,p.x)*k;
        float e=abs(p.y-by+.0006*k)/th,bw=(1.-smoothstep(.72,1.12,e))*smoothstep(.0085,.0125,p.x)*(1.-smoothstep(.080,.0865,p.x))*step(.06,p.z);
        c=mix(c,vec3(.165,.105,.10),bw*mix(.78,.95,smoothstep(.012,.03,p.x)));
        // 이마선
        float hr=(1.-smoothstep(.0005,.0060,vh))*step(1.5,P.y);c=mix(c,vec3(.155,.10,.10),hr*.92);
      }
      c*=vec3(.93,.905,.89);gl_FragColor=vec4(clamp(c,0.,1.),1.);}`
  });
  const q = new T.Mesh(mesh.geometry, m); q.frustumCulled = false; const s = new T.Scene(); s.add(q);
  const rt = new T.WebGLRenderTarget(W, W), o = r.getRenderTarget(), cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha(); r.setClearColor('#000', 0); r.setRenderTarget(rt); r.clear(); r.render(s, new T.Camera());
  const px = new Uint8Array(W * W * 4); r.readRenderTargetPixels(rt, 0, 0, W, W, px); r.setRenderTarget(o); r.setClearColor(cc, ca); rt.dispose();
  const own = new Uint8Array(W * W); let front = []; for (let i = 0; i < own.length; i++) if (px[i * 4 + 3] > 127) { own[i] = 1; front.push(i); }
  for (let k = 0; k < 14; k++) { const nx = []; for (const i of front) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < own.length && !own[j]) { own[j] = 1; px[j * 4] = px[i * 4]; px[j * 4 + 1] = px[i * 4 + 1]; px[j * 4 + 2] = px[i * 4 + 2]; px[j * 4 + 3] = 255; nx.push(j); } front = nx; }
  for (let i = 0; i < own.length; i++) if (!own[i]) { px[i * 4] = 214; px[i * 4 + 1] = 180; px[i * 4 + 2] = 160; px[i * 4 + 3] = 255; }
  return px;
}

// 원본에는 면과 반대로 뒤집힌 법선이 몇 개 있다. 면의 방향으로 바로잡는다
export function fixNormals(T, geo) {
  const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index.array, n = P.count, f = new Float32Array(n * 3), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); let k = 0;
  for (let q = 0; q < I.length; q += 3) { a.fromBufferAttribute(P, I[q]); b.fromBufferAttribute(P, I[q + 1]).sub(a); c.fromBufferAttribute(P, I[q + 2]).sub(a); b.cross(c); for (let j = 0; j < 3; j++) { f[I[q + j] * 3] += b.x; f[I[q + j] * 3 + 1] += b.y; f[I[q + j] * 3 + 2] += b.z; } }
  const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a.set(f[i * 3], f[i * 3 + 1], f[i * 3 + 2]).normalize(); b.set(N.getX(i), N.getY(i), N.getZ(i)); if (a.lengthSq() > 0.5 && a.dot(b) < 0.1) { b.copy(a); k++; } b.toArray(o, i * 3); } geo.setAttribute('normal', new T.BufferAttribute(o, 3)); return k;
}
function strandDir(T, geo) {
  const P = geo.attributes.position, U = geo.attributes.uv, I = geo.index.array, n = P.count, t = new Float32Array(n * 3), key = new Map(), id = new Uint32Array(n); let c = 0;
  for (let i = 0; i < n; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2e4)).join(); if (!key.has(k)) key.set(k, c++); id[i] = key.get(k); } const w = new Float32Array(c * 3);
  for (let q = 0; q < I.length; q += 3) { const [a, b, d] = [I[q], I[q + 1], I[q + 2]], u1 = U.getX(b) - U.getX(a), v1 = U.getY(b) - U.getY(a), u2 = U.getX(d) - U.getX(a), v2 = U.getY(d) - U.getY(a), D = u1 * v2 - u2 * v1; if (Math.abs(D) < 1e-12) continue; const S = Math.sign(D); for (let k = 0; k < 3; k++) { const e1 = P.getComponent(b, k) - P.getComponent(a, k), e2 = P.getComponent(d, k) - P.getComponent(a, k), x = (e2 * u1 - e1 * u2) * S; for (const i of [a, b, d]) w[id[i] * 3 + k] += x; } }
  for (let i = 0; i < n; i++) { const j = id[i] * 3, l = Math.hypot(w[j], w[j + 1], w[j + 2]) || 1; t.set([w[j] / l, w[j + 1] / l, w[j + 2] / l], i * 3); } geo.setAttribute('tng', new T.BufferAttribute(t, 3));
}
export function cleanMat(T, m, o) {
  const col = (a) => new T.Color(...a);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { cSoft: { value: new T.Vector4(...(o.ramp ?? [-0.08, 0.40, 0.45, 0.95])) }, cTop: { value: o.top ?? 0.26 }, cTerm: { value: col(o.term ?? [1.1, 0.88, 0.86]) }, cFill: { value: col(o.fill ?? [0.3, 0.22, 0.27]) }, cDk: { value: o.dk ?? 0.9 }, cSpec: { value: o.spec ?? 0.3 }, cRim: { value: o.rim ?? 0.5 }, cMax: { value: o.max ?? 0.1 }, rimA: { value: col([0.16, 0.27, 0.62]) }, rimB: { value: col([0.62, 0.25, 0.15]) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aoc;varying vec2 vAc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAc=aoc;');
    if (o.hair) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tng;varying vec3 vT;').replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nvT=normalMatrix*(skinMatrix*vec4(tng,0.)).xyz;');
    let L = T.ShaderChunk.lights_physical_pars_fragment.replace(/float dotNL = saturate\( dot\( geometryNormal, directLight.direction \) \);\s*vec3 irradiance = dotNL \* directLight.color;/, `float rawNL = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( rawNL );
	float litN = (1.-cTop)*smoothstep(cSoft.x,cSoft.y,rawNL)+cTop*smoothstep(cSoft.z,cSoft.w,rawNL);
	vec3 irradiance = litN * directLight.color * mix( cTerm, vec3(1.), smoothstep(.05,.55,rawNL) );
	${o.hair ? `{vec3 H=normalize(directLight.direction+geometryViewDir);float th=dot(normalize(hT+geometryNormal*(hL-.5)*.30),H);float sp=pow(max(0.,1.-th*th),70.);reflectedLight.directSpecular+=directLight.color*smoothstep(.0,.5,rawNL)*vec3(.92,.66,.54)*(smoothstep(.45,.95,sp)*.011+sp*.008)*smoothstep(.15,.85,hL);}` : ''}`);
    L = L.replace('reflectedLight.directSpecular += irradiance * BRDF_GGX', 'reflectedLight.directSpecular += cSpec * irradiance * BRDF_GGX');
    const hair = `{float x=vMapUv.x*${(o.lock ?? 9).toFixed(1)};float i=floor(x),f=fract(x);float a=h1(i),b=h1(i+1.);hL=mix(a,b,smoothstep(.25,.75,f));float x2=x*2.7+3.3;float i2=floor(x2),f2=fract(x2);float l2=mix(h1(i2),h1(i2+1.),smoothstep(.2,.8,f2));
hT=normalize(vT);vec3 B=normalize(cross(normal,hT));
float gr=(b-a)*exp(-pow((f-.5)/.22,2.))*.55+(h1(i2+1.)-h1(i2))*exp(-pow((f2-.5)/.25,2.))*.20;normal=normalize(normal+B*gr);
diffuseColor.rgb*=mix(.78,1.20,hL)*mix(.92,1.08,l2);hL=mix(hL,l2,.3);}`;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vAc;${o.hair ? 'varying vec3 vT;' : ''}uniform vec4 cSoft;uniform vec3 cTerm,cFill,rimA,rimB;uniform float cTop,cDk,cSpec,cRim,cMax;vec3 hT=vec3(0.,1.,0.);float hL=.5;float h1(float n){return fract(sin(n*91.345+7.13)*47453.5453);}`)
      .replace('#include <lights_physical_pars_fragment>', L)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${o.hair ? hair : ''}${o.hollow ? 'if(!gl_FrontFacing)diffuseColor.rgb=vec3(0.);' : ''}${o.cavity ? 'diffuseColor.rgb*=mix(vec3(.42,.24,.32),vec3(1.),smoothstep(.0,.8,vAc.x));diffuseColor.rgb*=1.-.35*smoothstep(8.,40.,vAc.y);' : ''}`)
      .replace('#include <opaque_fragment>', `{vec3 al=max(diffuseColor.rgb,vec3(.004));float Lr=dot(outgoingLight,vec3(.3,.59,.11))/max(dot(al,vec3(.3,.59,.11)),.012);
outgoingLight+=al*cFill*2.*(.45+.55*vAc.x)*(1.-smoothstep(0.,cDk,Lr));
vec3 V=normalize(vViewPosition);float fz=1.-saturate(dot(normal,V));vec3 wn=inverseTransformDirection(normal,viewMatrix);float edge=smoothstep(.54,.78,fz);
outgoingLight+=cRim*edge*(.10+al*1.6)*(rimA*smoothstep(.0,.6,dot(wn,normalize(vec3(.55,.35,-.76))))+rimB*smoothstep(.1,.7,dot(wn,normalize(vec3(-.7,.45,.2)))))*vAc.x;
outgoingLight=min(outgoingLight,al*3.2+cMax);}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'clean' + JSON.stringify([o.hair ? o.lock ?? 9 : 0, !!o.cavity, !!o.hollow]); m.needsUpdate = true; return m;
}

function eyeTex(T, [dark, mid, lite] = ['#22120d', '#5c3a26', '#a87a4c']) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), cx = 462, cy = 555;
  let g = x.createRadialGradient(cx, cy, 100, cx, cy, 440); g.addColorStop(0, '#ece4de'); g.addColorStop(0.45, '#d8c8c1'); g.addColorStop(1, '#a98583'); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = dark; x.beginPath(); x.arc(cx, cy, 123, 0, 7); x.fill();
  g = x.createLinearGradient(0, cy - 108, 0, cy + 108); g.addColorStop(0, dark); g.addColorStop(0.45, mid); g.addColorStop(1, lite); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 107, 0, 7); x.fill();
  g = x.createRadialGradient(cx, cy, 48, cx, cy, 78); g.addColorStop(0, dark); g.addColorStop(1, 'rgba(34,18,13,0)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 80, 0, 7); x.fill();
  x.fillStyle = '#060303'; x.beginPath(); x.arc(cx, cy, 52, 0, 7); x.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
const posed = (m, V) => { const P = m.geometry.attributes.position, n = P.count, o = new Float32Array(n * 3); m.updateMatrixWorld(true); for (let i = 0; i < n; i++) { V.fromBufferAttribute(P, i); m.applyBoneTransform(i, V); o.set([V.x, V.y, V.z], i * 3); } return o; };

export async function cleanPerson(show, idx, T, r) {
  const P = show.people[idx], all = []; P.root.traverse((m) => { if (m.isSkinnedMesh && m.name !== 'shadow') all.push(m); }); const by = (n) => all.filter((m) => m.name === n), V = new T.Vector3();
  console.log('# flipped', ['head', 'hands', 'body', 'bodice', 'skirt'].map((n) => n + ':' + by(n).map((m) => fixNormals(T, m.geometry))).join(' '));
  const HEAD = /^(head|eyes|cornea|lash|brow|mouth|gum|teeth|tongue|hairshell|bun|bunring|pin|babyhair|wisp|ear|hands)/, rest = [], pose = []; show.update(30);
  for (const m of all) {
    const g = m.geometry, N = g.attributes.normal, n = N.count, nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) nor.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3);
    if (HEAD.test(m.name)) rest.push({ m, geo: g, pos: g.attributes.position.array, nor, cast: !/cornea|eyes|lash|brow|babyhair|wisp|ear/.test(m.name) });
    else { const pos = posed(m, V), h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(pos, 3)); h.setIndex(g.index); h.computeVertexNormals(); pose.push({ m, geo: g, pos, nor: h.attributes.normal.array, cast: true }); }
  }
  occlusion(rest, T, r, { dirs: 64 }); occlusion(pose, T, r, { dirs: 48, bias: 0.006 });
  for (const it of [...rest, ...pose]) { const c = curvature(it.geo, it.m.name === 'head' ? 3 : 6), n = c.length, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = it.ao[i]; a[i * 2 + 1] = c[i]; } it.geo.setAttribute('aoc', new T.BufferAttribute(a, 2)); it.geo.setAttribute('hd', new T.BufferAttribute(new Float32Array(n).fill(1), 1)); }
  { const cell = 0.01, G = new Map(), key = (x, y, z) => (Math.floor(x / cell) + 50) * 1e6 + Math.floor(y / cell) * 1e3 + Math.floor(z / cell) + 50;
    for (const m of by('hairshell')) { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const k = key(A.getX(i), A.getY(i), A.getZ(i)); (G.get(k) || G.set(k, []).get(k)).push(A.getX(i), A.getY(i), A.getZ(i)); }
      const I = m.geometry.index.array, v = [0, 1, 2].map(() => new T.Vector3()); for (let q = 0; q < I.length; q += 3) { v.forEach((e, j) => e.fromBufferAttribute(A, I[q + j])); for (const w of [[1, 1, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1], [3, 1, 0], [1, 3, 0], [0, 3, 1], [0, 1, 3], [3, 0, 1], [1, 0, 3]]) { const t = w[0] + w[1] + w[2], x = (v[0].x * w[0] + v[1].x * w[1] + v[2].x * w[2]) / t, y = (v[0].y * w[0] + v[1].y * w[1] + v[2].y * w[2]) / t, z = (v[0].z * w[0] + v[1].z * w[1] + v[2].z * w[2]) / t, k = key(x, y, z); (G.get(k) || G.set(k, []).get(k)).push(x, y, z); } } }
    for (const m of by('head')) { const A = m.geometry.attributes.position, h = m.geometry.attributes.hd, ac = m.geometry.attributes.aoc; for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i), z = A.getZ(i); let d = 1; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const L = G.get(key(x + a * cell, y + b * cell, z + c * cell)); if (L) for (let q = 0; q < L.length; q += 3) d = Math.min(d, Math.hypot(L[q] - x, L[q + 1] - y, L[q + 2] - z)); } h.setX(i, d); if (y < 1.43) { const w = Math.min(1, (1.43 - y) / 0.03); ac.setX(i, Math.max(ac.getX(i), w)); ac.setY(i, ac.getY(i) * (1 - w)); } } }
    for (const m of by('body')) { const A = m.geometry.attributes.position, ac = m.geometry.attributes.aoc; for (let i = 0; i < A.count; i++) if (A.getY(i) > 1.32 && Math.abs(A.getX(i)) < 0.085) { const w = Math.min(1, (A.getY(i) - 1.32) / 0.03); ac.setX(i, Math.max(ac.getX(i), w)); ac.setY(i, ac.getY(i) * (1 - w)); } } }
  // 눈썹 메시의 가운데 선을 따서 피부에 한 획으로 그린다
  const bc = []; for (const m of by('brow')) { const A = m.geometry.attributes.position; for (let k = 0; k < 10; k++) { const X = 0.006 + k * 0.0105; let lo = 9, hi = -9, best = 9; for (let i = 0; i < A.count; i++) { const d = Math.abs(Math.abs(A.getX(i)) - X); if (d < 0.003) { lo = Math.min(lo, A.getY(i)); hi = Math.max(hi, A.getY(i)); } else if (lo > 8 && d < best) best = d; } bc.push(lo < 8 ? (lo + hi) / 2 : NaN); } }
  for (let k = 1; k < 10; k++) if (Number.isNaN(bc[k])) bc[k] = bc[k - 1] - 0.002; for (let k = 8; k >= 0; k--) if (Number.isNaN(bc[k])) bc[k] = bc[k + 1]; { const X = bc.map((_, k) => k / 9), M = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => X.reduce((q, x) => q + x ** (a + b), 0))), Y = [0, 1, 2, 3].map((a) => X.reduce((q, x, k) => q + x ** a * bc[k], 0)); for (let i = 0; i < 4; i++) { for (let j = i + 1; j < 4; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k]; Y[j] -= f * Y[i]; } } const w = []; for (let i = 3; i >= 0; i--) { w[i] = (Y[i] - [0, 1, 2, 3].reduce((q, k) => q + (k > i ? M[i][k] * w[k] : 0), 0)) / M[i][i]; } X.forEach((x, k) => { bc[k] = w[0] + w[1] * x + w[2] * x * x + w[3] * x ** 3 + 0.0016 * Math.sin(Math.PI * Math.min(1, x * 1.25)); }); }
  console.log('# brow', bc.map((v) => v.toFixed(4)).join());
  for (const n of ['head', 'hands', 'body']) for (const m of by(n)) { const W = n === 'body' ? 1024 : 2048, px = skinBake(T, r, m, m.material.map, W, n === 'head' ? 1 : 0, bc); m.material = cleanMat(T, new T.MeshStandardMaterial({ map: dataTex(T, px, W, W, true), roughness: 0.46, envMapIntensity: 0.5 }), { spec: 0.45, rim: 0.95, ramp: [0.10, 0.34, 0.56, 0.80], top: 0.30, term: [1.10, 0.86, 0.86], fill: [0.215, 0.145, 0.185], dk: 0.8 }); }
  const cloth = (m, color, o = {}) => { m.material = cleanMat(T, new T.MeshStandardMaterial({ color, roughness: 0.55, side: m.material.side, envMapIntensity: 0.45 }), { cavity: true, spec: 0.45, term: [1.05, 0.72, 0.80], fill: [0.16, 0.10, 0.17], rim: 0.6, top: 0.16, ramp: [-0.05, 0.55, 0.55, 1.0], ...o }); };
  for (const n of ['bodice', 'skirt', 'bunring']) by(n).forEach((m) => cloth(m, '#8a1522')); by('sash').forEach((m) => cloth(m, '#5e0d18'));
  for (const [n, l] of [['hairshell', 9], ['bun', 8], ['wisp', 5]]) by(n).forEach((m) => { strandDir(T, m.geometry); m.material = cleanMat(T, new T.MeshStandardMaterial({ color: '#2b1e20', map: m.material.map, roughness: 0.6, side: T.DoubleSide, envMapIntensity: 0.4 }), { hair: true, lock: l, spec: 0.15, term: [1, 0.92, 0.95], fill: [0.12, 0.11, 0.19], rim: 0.8, max: 0.085 }); });
  const et = eyeTex(T); by('eyes').forEach((m) => { m.material = cleanMat(T, new T.MeshStandardMaterial({ map: et, side: T.DoubleSide, roughness: 0.6, envMapIntensity: 0.3 }), { rim: 0, spec: 0, cavity: true, hollow: true, fill: [0.3, 0.26, 0.27] }); });
  for (const m of by('eyes')) { const A = m.geometry.attributes.position, uv = m.geometry.attributes.uv, c = [0, 0, 0, 0]; let R = 0; const f = (i, k) => Math.hypot(uv.getX(i) * 1024 - 462, (1 - uv.getY(i)) * 1024 - 555) < k; for (let i = 0; i < A.count; i++) if (f(i, 130) && A.getX(i) > 0) { c[0] += A.getX(i); c[1] += A.getY(i); c[2] += A.getZ(i); c[3]++; } const C = c.slice(0, 3).map((v) => v / c[3]); for (let i = 0; i < A.count; i++) if (f(i, 124) && A.getX(i) > 0) R = Math.max(R, Math.hypot(A.getX(i) - C[0], A.getY(i) - C[1]));
    for (const k of by('cornea')) k.material = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { C: { value: new T.Vector3(...C) }, R: { value: R } }, vertexShader: '#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\nvarying vec3 q;void main(){q=position;vec3 objectNormal=normal;\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}', fragmentShader: 'varying vec3 q;uniform vec3 C;uniform float R;void main(){if(q.z<C.z-.012)discard;vec2 d=vec2(q.x-sign(q.x)*C.x,q.y-C.y)/R;float p=1.-smoothstep(.40,.46,length(d));vec2 e=d-vec2(-.26,.38);float h=1.-smoothstep(.82,1.,length(e/vec2(.19,.17)));vec2 k=d-vec2(.32,-.36);float h2=.30*(1.-smoothstep(.7,1.,length(k/vec2(.10,.08))));float a=max(p,max(h,h2));if(a<.01)discard;vec3 c=mix(vec3(.004,.002,.002),vec3(.95,.88,.80),max(h,h2)/max(a,.01));gl_FragColor=vec4(c,a);}' }); }
  for (const n of ['lashes', 'browhair', 'babyhair', 'brow']) by(n).forEach((m) => (m.visible = false));
  by('lash').forEach((m) => { const A = m.geometry.attributes.position, N = m.geometry.attributes.normal; for (let i = 0; i < A.count; i++) A.setXYZ(i, A.getX(i) + N.getX(i) * 5e-4, A.getY(i) + N.getY(i) * 7e-4, A.getZ(i) + N.getZ(i) * 5e-4); A.needsUpdate = true; m.material = new T.MeshStandardMaterial({ color: '#1a0d0d', roughness: 0.9, envMapIntensity: 0.2 }); });
  by('shoes').forEach((m) => { cloth(m, '#7a0f1b'); const ob = m.material.onBeforeCompile; m.material.onBeforeCompile = (s) => { ob(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float cut;varying float vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut=cut;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCut;').replace('#include <clipping_planes_fragment>', 'if(vCut<0.)discard;\n#include <clipping_planes_fragment>'); }; m.material.customProgramCacheKey = () => 'cleancut'; });
  const face = P.face; P.face = (b) => face({ ...b, closed: Math.min(1, (b.closed || 0) + 0.08), browdown: (b.browdown || 0) * 0.4 });
}
