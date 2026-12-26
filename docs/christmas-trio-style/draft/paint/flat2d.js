// 2D 그림체: 평평한 색 두 단, 외곽선, 납작한 배경. 뼈대와 연주 동작은 그대로 쓴다.
import { curvature, occlusion } from './occlusion.js';
import { dataTex } from './strokes.js';
import { fixNormals } from './clean.js';

const LINE = '#24121f';
export const MOOD = { spot: [1, 1, 1], t: 0 };
// ── 재질: 색 하나 + 그림자 색 하나 ───────────────────────────────────────
export function flatMat(T, o) {
  const c = new T.Color(o.color ?? '#fff'), sh = o.shade ? new T.Color(o.shade) : c.clone().multiply(new T.Color(0.52, 0.42, 0.62));
  const m = new T.ShaderMaterial({
    side: o.side ?? T.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? true, blending: o.blending ?? T.NormalBlending,
    defines: { ...(o.map ? { MAP: 1 } : {}), ...(o.fn ? { FN: 1 } : {}), ...(o.stage ? { STAGE: 1 } : {}), ...(o.hair ? { HAIR: 1 } : {}), ...(o.hollow ? { HOLLOW: 1 } : {}), ...(o.shTex ? { SHTEX: 1 } : {}) },
    uniforms: { C: { value: c }, S: { value: sh }, map: { value: o.map ?? null }, uvT: { value: new T.Matrix3() }, K: { value: new T.Vector3(...(o.key ?? [-0.05, 0.72, 0.62])).normalize() }, th: { value: o.th ?? 0.08 }, tag: { value: o.tag ?? 1 }, op: { value: o.opacity ?? 1 }, H: { value: new T.Color(o.hi ?? '#4b3a5e') }, sp: MOOD_U.sp, gain: { value: o.gain ?? 1 }, E: { value: new T.Color(0, 0, 0) } },
    vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 wN,wP;varying vec2 vU;varying vec3 vC;uniform mat3 uvT;
#ifdef FN
attribute vec3 fn;
#endif
#ifdef USE_INSTANCING_COLOR
#endif
#ifdef HAIR
attribute vec3 tng;varying vec3 wT;
#endif
void main(){vU=(uvT*vec3(uv,1.)).xy;vC=vec3(1.);
#ifdef USE_INSTANCING_COLOR
vC=instanceColor;
#endif
#ifdef FN
vec3 objectNormal=fn;
#else
vec3 objectNormal=normal;
#endif
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
wN=inverseTransformDirection(transformedNormal,viewMatrix);
#ifdef HAIR
vec3 tt=tng;
#ifdef USE_SKINNING
tt=(skinMatrix*vec4(tt,0.)).xyz;
#endif
wT=inverseTransformDirection(normalMatrix*tt,viewMatrix);
#endif
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
vec4 wp=vec4(transformed,1.);
#ifdef USE_INSTANCING
wp=instanceMatrix*wp;
#endif
wP=(modelMatrix*wp).xyz;}`,
    fragmentShader: `#include <common>
varying vec3 wN,wP;varying vec2 vU;varying vec3 vC;uniform vec3 C,S,K,H,E,sp;uniform sampler2D map;uniform float th,tag,op,gain;
#ifdef HAIR
varying vec3 wT;float h1(float n){return fract(sin(n*91.345+7.13)*47453.5453);}
#endif
float st(float t,float x){float w=max(fwidth(x),1e-4);return smoothstep(t-w,t+w,x);}
float pool(vec2 p,vec2 c,float r){return st(0.,1.-length((p-c)*vec2(1.,1.45))/r);}
void main(){vec3 n=normalize(wN)*(gl_FrontFacing?1.:-1.);vec3 c=C*vC,s=S*vC;float a=op;
#ifdef MAP
vec4 q=texture2D(map,vU);c*=q.rgb;s*=q.rgb;a*=q.a;
#endif
float k=st(th,dot(n,K));
#ifdef SHTEX
k*=st(.5,1.-0.);
#endif
vec3 o=mix(s,c,k);
#ifdef HAIR
{vec3 T=normalize(wT),V=normalize(cameraPosition-wP),L=normalize(K+V);float x=vU.x*5.;float z=.5+.5*cos(x*6.2832);float e=abs(dot(T,L)+.04);float w=mix(.022,.074,z*z)*mix(.75,1.1,h1(floor(x+.5)));o=mix(o,H,(1.-st(w,e))*st(.25,dot(n,K)));}
#endif
#ifdef HOLLOW
if(!gl_FrontFacing)o=vec3(.012,.006,.01);
#endif
#ifdef STAGE
{float fl=st(.7,n.y);float P=max(max(pool(wP.xz,vec2(-2.35,.15),1.45)*sp.x,pool(wP.xz,vec2(.32,-.95),1.05)*sp.y),pool(wP.xz,vec2(1.95,.15),1.35)*sp.z);
float d=length((wP.xy-vec2(-.4,1.5))*vec2(.62,1.));float b=1.-.14*(st(1.25,d)+st(1.9,d)+st(2.6,d));
float onF=fl*step(wP.y,.06);o*=mix(b,mix(.60,1.12,P),onF);}
#endif
o+=E*.8;gl_FragColor=vec4(o*gain,op<1.?a:tag);}`
  });
  m.emissive = m.uniforms.E.value; m.color = m.uniforms.C.value; m.emissiveIntensity = 1;
  if (o.map) { m.onBeforeRender = () => { o.map.updateMatrix(); m.uniforms.uvT.value.copy(o.map.matrix); }; }
  return m;
}
const MOOD_U = { sp: { value: null } };
// ── 외곽선: 살짝 부풀린 뒷면 ─────────────────────────────────────────────
function smoothN(T, geo) { const P = geo.attributes.position, N = geo.attributes.normal, key = new Map(), id = new Uint32Array(P.count), w = []; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2e4)).join(); if (!key.has(k)) { key.set(k, w.length); w.push(new T.Vector3()); } id[i] = key.get(k); w[id[i]].add(new T.Vector3(N.getX(i), N.getY(i), N.getZ(i))); } const o = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const v = w[id[i]].clone().normalize(); v.toArray(o, i * 3); } geo.setAttribute('hn', new T.BufferAttribute(o, 3)); }
const RES = { value: null };
export function outline(T, m, { w = 1, z = 0.0006, color = LINE } = {}) {
  smoothN(T, m.geometry); { const A = m.geometry.attributes.position, l = new Float32Array(A.count).fill(1); const c = (t) => Math.min(1, Math.max(0, t)); if (m.name === 'head') for (let i = 0; i < l.length; i++) l[i] = c((A.getY(i) - 1.418) / 0.012); if (m.name === 'body') for (let i = 0; i < l.length; i++) if (Math.abs(A.getX(i)) < 0.125) l[i] = c((1.325 - A.getY(i)) / 0.02); m.geometry.setAttribute('lw', new T.BufferAttribute(l, 1)); }
  const mat = new T.ShaderMaterial({ side: T.BackSide, uniforms: { C: { value: new T.Color(color) }, W: { value: w }, Z: { value: z }, res: RES }, vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
attribute vec3 hn;attribute float lw;uniform float W,Z;uniform vec2 res;
void main(){vec3 objectNormal=hn;
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
vec2 d=-transformedNormal.xy;float l=length(d);float px=clamp(3.4/gl_Position.w,1.15,2.9)*W*lw*res.y/900.;gl_Position.xy+=d/max(l,1e-4)*smoothstep(0.,.5,l)*px*2./res*gl_Position.w;gl_Position.z+=Z*gl_Position.w+(lw<.05?.01*gl_Position.w:0.);}`, fragmentShader: 'uniform vec3 C;void main(){gl_FragColor=vec4(C,.5);}' });
  const o = m.isSkinnedMesh ? new T.SkinnedMesh(m.geometry, mat) : new T.Mesh(m.geometry, mat); o.name = m.name + '~line'; if (m.isSkinnedMesh) o.bind(m.skeleton, m.bindMatrix); if (m.morphTargetInfluences) o.morphTargetInfluences = m.morphTargetInfluences; o.frustumCulled = false; m.parent.add(o); return o;
}
// ── 얼굴 그림: 살색 위에 눈썹·콧그늘·입술·선만 그린다 ───────────────────────
function faceBake(T, r, mesh, tex, W, zone, bc, col) {
  const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: tex }, zone: { value: zone }, bc: { value: bc || new Array(10).fill(0) }, A: { value: new T.Color(col.skin).convertLinearToSRGB() }, B: { value: new T.Color(col.shade).convertLinearToSRGB() }, HC: { value: new T.Color(col.hair).convertLinearToSRGB() }, LC: { value: new T.Color(col.lip).convertLinearToSRGB() } },
    vertexShader: 'attribute vec2 aoc;attribute float hd;varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;void main(){vh=hd;u=uv;P=position;N=normal;ac=aoc;gl_Position=vec4(uv.x*2.-1.,uv.y*2.-1.,.9-1.8*clamp(aoc.x,0.,1.),1.);}',
    fragmentShader: `varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;uniform float zone,bc[10];uniform vec3 A,B,HC,LC;
float st(float t,float x){float w=max(fwidth(x)*.8,1e-5);return smoothstep(t-w,t+w,x);}
float el(vec3 p,vec2 c,vec2 r){return st(0.,1.-length((p.xy-c)/r));}
float browY(float x){float f=clamp((x-.006)/.0105,0.,8.999);int i=int(floor(f));float a=0.,b=0.;for(int k=0;k<10;k++){if(k==i)a=bc[k];if(k==i+1)b=bc[k];}return mix(a,b,fract(f));}
void main(){vec3 b=pow(texture2D(t,u).rgb,vec3(1./2.2)),n=normalize(N),p=vec3(abs(P.x),P.yz);vec3 c=A;const vec3 ln=vec3(.30,.13,.16);
 if(zone>.5){
  c=mix(c,mix(A,vec3(.95,.48,.42),.30),el(p,vec2(.0665,1.5255),vec2(.0155,.0085))*step(.06,p.z));
  c=mix(c,B,st(1.4125+3.5*p.x*p.x,p.y)*(1.-st(1.452,p.y))*step(p.z,.115)*(1.-step(.09,p.x)));                 // 턱 밑 그림자
  c=mix(c,B,st(.32,-n.y)*el(p,vec2(0.,1.516),vec2(.017,.009))*step(.13,p.z));                       // 콧그늘
  float lip=st(.23,b.r-b.g)*step(1.445,p.y)*step(.100,p.z);vec3 lc=mix(LC,LC*vec3(.76,.66,.72),st(.0,-n.y+.02));c=mix(c,lc,lip);
  c=mix(c,ln,(1.-st(.30,ac.x))*step(1.445,p.y)*step(p.y,1.50)*step(.100,p.z)*step(p.x,.04));        // 다문 입의 선
  {vec2 q=(p.xy-vec2(.0470,1.5665))/vec2(.0335,.0232);float e=abs(length(q)-1.);c=mix(c,ln,(1.-smoothstep(.8,1.2,e/max(.040*smoothstep(-.95,.1,-abs(q.x)+.2),.002)))*step(abs(q.x),1.02)*step(.35,q.y)*step(-.70,q.x)*step(.06,p.z)*.8);} // 쌍꺼풀 선
  c=mix(c,B,(1.-st(.62,ac.x))*step(p.z,.055)*step(1.49,p.y)*step(.09,p.x));                        // 귓속
  float by=browY(p.x),k=smoothstep(.0075,.0125,p.x)*(1.-smoothstep(.050,.0865,p.x)),th=mix(.0003,.0037,k);
  c=mix(c,HC,(1.-smoothstep(.85,1.15,abs(p.y-by)/th))*step(.02,k)*step(.0085,p.x)*step(p.x,.0865)*step(.06,p.z));
  c=mix(c,HC,(1.-st(.0025,vh))*step(1.5,P.y));
 }else{c=mix(c,B,(1.-st(zone<-.5?.12:.42,ac.x)));vec3 nail=b;c=mix(c,mix(A,vec3(1.,.80,.76),.6),st(.045,(b.b-b.g)+.045)*0.);}
 gl_FragColor=vec4(c,1.);}` });
  const q = new T.Mesh(mesh.geometry, m); q.frustumCulled = false; const s = new T.Scene(); s.add(q); const rt = new T.WebGLRenderTarget(W, W), o = r.getRenderTarget(), cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha(); r.setClearColor('#000', 0); r.setRenderTarget(rt); r.clear(); r.render(s, new T.Camera());
  const px = new Uint8Array(W * W * 4); r.readRenderTargetPixels(rt, 0, 0, W, W, px); r.setRenderTarget(o); r.setClearColor(cc, ca); rt.dispose(); const own = new Uint8Array(W * W); let front = []; for (let i = 0; i < own.length; i++) if (px[i * 4 + 3] > 127) { own[i] = 1; front.push(i); }
  for (let k = 0; k < 14; k++) { const nx = []; for (const i of front) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < own.length && !own[j]) { own[j] = 1; for (let c = 0; c < 3; c++) px[j * 4 + c] = px[i * 4 + c]; nx.push(j); } front = nx; } for (let i = 0; i < own.length; i++) px[i * 4 + 3] = 255; return px;
}
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
function eye2d(T, iris) { const c = canvas(1024, 1024, (x) => { const cx = 462, cy = 555; x.fillStyle = '#fff6ea'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#2a1420'; x.beginPath(); x.arc(cx, cy, 124, 0, 7); x.fill(); x.fillStyle = iris; x.beginPath(); x.arc(cx, cy, 104, 0, 7); x.fill(); x.save(); x.beginPath(); x.arc(cx, cy, 104, 0, 7); x.clip(); x.fillStyle = 'rgba(30,10,20,.45)'; x.fillRect(0, cy - 124, 1024, 95); x.restore(); x.fillStyle = '#160810'; x.beginPath(); x.arc(cx, cy, 56, 0, 7); x.fill(); }); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }
function strand(T, geo) { const P = geo.attributes.position, U = geo.attributes.uv, I = geo.index.array, n = P.count, key = new Map(), id = new Uint32Array(n); let c = 0; for (let i = 0; i < n; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2e4)).join(); if (!key.has(k)) key.set(k, c++); id[i] = key.get(k); } const w = new Float32Array(c * 3), t = new Float32Array(n * 3); for (let q = 0; q < I.length; q += 3) { const [a, b, d] = [I[q], I[q + 1], I[q + 2]], u1 = U.getX(b) - U.getX(a), v1 = U.getY(b) - U.getY(a), u2 = U.getX(d) - U.getX(a), v2 = U.getY(d) - U.getY(a), D = u1 * v2 - u2 * v1; if (Math.abs(D) < 1e-12) continue; const S = Math.sign(D); for (let k = 0; k < 3; k++) { const x = ((P.getComponent(d, k) - P.getComponent(a, k)) * u1 - (P.getComponent(b, k) - P.getComponent(a, k)) * u2) * S; for (const i of [a, b, d]) w[id[i] * 3 + k] += x; } } for (let i = 0; i < n; i++) { const j = id[i] * 3, l = Math.hypot(w[j], w[j + 1], w[j + 2]) || 1; t.set([w[j] / l, w[j + 1] / l, w[j + 2] / l], i * 3); } geo.setAttribute('tng', new T.BufferAttribute(t, 3)); }

export const PIANIST = { skin: '#f3c7a2', shade: '#d3907c', hair: '#2a1b2e', hi: '#5c4568', lip: '#cf3f45', iris: '#8a4a2a', cloth: '#cb2233', clothS: '#8c1236' };
export function person2d(show, idx, T, r, C) {
  const P = show.people[idx], all = []; P.root.traverse((m) => { if (m.isSkinnedMesh && m.name !== 'shadow') all.push(m); }); const by = (n) => all.filter((m) => m.name === n); by('head').forEach((m) => fixNormals(T, m.geometry));
  const rest = all.filter((m) => /^(head|hands|body|hairshell|bun|mouth)$/.test(m.name)).map((m) => { const N = m.geometry.attributes.normal, nor = new Float32Array(N.count * 3); for (let i = 0; i < N.count; i++) nor.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3); return { m, geo: m.geometry, pos: m.geometry.attributes.position.array, nor, cast: true }; }); occlusion(rest, T, r, { dirs: 48 });
  for (const it of rest) { const c = curvature(it.geo, 2), n = c.length, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = it.ao[i]; a[i * 2 + 1] = c[i]; } it.geo.setAttribute('aoc', new T.BufferAttribute(a, 2)); it.geo.setAttribute('hd', new T.BufferAttribute(new Float32Array(n).fill(1), 1)); }
  const bc = []; for (const m of by('brow')) { const A = m.geometry.attributes.position; for (let k = 0; k < 10; k++) { const X = 0.006 + k * 0.0105; let lo = 9, hi = -9; for (let i = 0; i < A.count; i++) if (Math.abs(Math.abs(A.getX(i)) - X) < 0.003) { lo = Math.min(lo, A.getY(i)); hi = Math.max(hi, A.getY(i)); } bc.push(lo < 8 ? (lo + hi) / 2 : NaN); } } for (let k = 1; k < 10; k++) if (Number.isNaN(bc[k])) bc[k] = bc[k - 1] - 0.002; for (let k = 8; k >= 0; k--) if (Number.isNaN(bc[k])) bc[k] = bc[k + 1]; for (let q = 0; q < 6; q++) for (let k = 1; k < 9; k++) bc[k] = (bc[k - 1] + 2 * bc[k] + bc[k + 1]) / 4;
  // 머리의 그림자 경계가 단순해지도록 법선을 달걀 모양으로 고른다
  for (const m of by('head')) { const g = m.geometry, A = g.attributes.position, N = g.attributes.normal, f = new Float32Array(A.count * 3), v = new T.Vector3(), e = new T.Vector3(); for (let i = 0; i < A.count; i++) { v.set(A.getX(i) / 0.105, (A.getY(i) - 1.55) / 0.135, (A.getZ(i) - 0.02) / 0.125).normalize(); e.set(N.getX(i), N.getY(i), N.getZ(i)); const k = A.getY(i) > 1.43 ? 0.88 : 0.2; e.lerp(v, k).normalize().toArray(f, i * 3); } g.setAttribute('fn', new T.BufferAttribute(f, 3)); }
  for (const n of ['head', 'hands', 'body']) for (const m of by(n)) { const px = faceBake(T, r, m, m.material.map, n === 'body' ? 1024 : 2048, n === 'head' ? 1 : n === 'body' ? -1 : 0, bc, C); const t = dataTex(T, px, n === 'body' ? 1024 : 2048, n === 'body' ? 1024 : 2048, true); m.material = flatMat(T, { map: t, shade: '#' + new T.Color(C.shade).convertLinearToSRGB().getHexString() && null, fn: n === 'head', tag: 0.5, key: n === 'head' ? [0.30, 0.42, 0.85] : [0.05, 0.62, 0.72], th: n === 'head' ? -0.22 : n === 'body' ? -0.34 : -0.12 }); const a = new T.Color(C.skin), b = new T.Color(C.shade); m.material.uniforms.S.value.setRGB(b.r / a.r, b.g / a.g, b.b / a.b); }
  const cloth = (m, c, s, th = 0.12) => { m.material = flatMat(T, { color: c, shade: s, side: m.material.side, tag: 0.5, th }); };
  ['bodice', 'skirt', 'bunring'].forEach((n) => by(n).forEach((m) => cloth(m, C.cloth, C.clothS))); by('sash').forEach((m) => cloth(m, C.clothS, '#5e0c2a'));
  by('shoes').forEach((m) => { cloth(m, C.clothS, '#5e0c2a'); });
  for (const n of ['hairshell', 'bun', 'wisp']) by(n).forEach((m) => { strand(T, m.geometry); m.material = flatMat(T, { color: C.hair, shade: '#1c1122', hi: C.hi, hair: n !== 'wisp', side: T.DoubleSide, tag: 0.5, th: -0.1 }); });
  by('eyes').forEach((m) => { m.material = flatMat(T, { map: eye2d(T, C.iris), shade: '#fff', side: T.DoubleSide, hollow: true, tag: 0.5, th: -2 }); });
  for (const m of by('eyes')) { const A = m.geometry.attributes.position, uv = m.geometry.attributes.uv, c = [0, 0, 0, 0]; let R = 0; const f = (i, k) => Math.hypot(uv.getX(i) * 1024 - 462, (1 - uv.getY(i)) * 1024 - 555) < k; for (let i = 0; i < A.count; i++) if (f(i, 130) && A.getX(i) > 0) { c[0] += A.getX(i); c[1] += A.getY(i); c[2] += A.getZ(i); c[3]++; } const K = c.slice(0, 3).map((v) => v / c[3]); for (let i = 0; i < A.count; i++) if (f(i, 124) && A.getX(i) > 0) R = Math.max(R, Math.hypot(A.getX(i) - K[0], A.getY(i) - K[1]));
    for (const k of by('cornea')) k.material = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { C: { value: new T.Vector3(...K) }, R: { value: R } }, vertexShader: '#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\nvarying vec3 q;void main(){q=position;vec3 objectNormal=normal;\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}', fragmentShader: 'varying vec3 q;uniform vec3 C;uniform float R;void main(){if(q.z<C.z-.012)discard;vec2 d=vec2(q.x-sign(q.x)*C.x,q.y-C.y)/R;float p=1.-smoothstep(.43,.47,length(d));float h=1.-smoothstep(.93,1.,length((d-vec2(-.30,.36))/.24));float a=max(p,h);if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.012,.004,.008),vec3(1.),h),a);}' }); }
  ['lashes', 'browhair', 'babyhair', 'brow'].forEach((n) => by(n).forEach((m) => (m.visible = false)));
  by('lash').forEach((m) => { const A = m.geometry.attributes.position, N = m.geometry.attributes.normal; for (let i = 0; i < A.count; i++) A.setXYZ(i, A.getX(i) + N.getX(i) * 7e-4, A.getY(i) + N.getY(i) * 1.1e-3, A.getZ(i) + N.getZ(i) * 7e-4); A.needsUpdate = true; m.material = flatMat(T, { color: LINE, shade: LINE, tag: 0.5 }); });
  const plain = { mouth: '#5a1522', gum_upper: '#a33a48', gum_lower: '#a33a48', tongue: '#c8505a', teeth_upper: '#fff6ea', teeth_lower: '#fff6ea', pearl: '#fff2e0', pin: '#fff2e0', ear1: '#e8ad45', 'ear-1': '#e8ad45', ear21: '#d8283a', 'ear2-1': '#d8283a' }; for (const n in plain) by(n).forEach((m) => (m.material = flatMat(T, { color: plain[n], tag: 0.5 })));
  for (const m of all) if (m.visible && /^(head|hands|body|bodice|skirt|sash|shoes|hairshell|bun|bunring|wisp|pearl|pin|ear)/.test(m.name)) outline(T, m, { w: /pearl|pin|ear/.test(m.name) ? 0.55 : /wisp/.test(m.name) ? 0.4 : 1, z: /bodice|skirt|sash/.test(m.name) ? 0.00005 : 0.0006 });
}
// ── 무대: 벽돌·마루·트리를 납작한 그림으로 ─────────────────────────────────
export function stage2d(show, T) {
  const R = show.room.group, seen = new Map(); let S = 5; const rn = () => (S = (S * 16807) % 2147483647) / 2147483647; const tex = (c, rx, ry) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
  const wall = tex(canvas(1024, 1024, (x, w, h) => { x.fillStyle = '#8f3036'; x.fillRect(0, 0, w, h); for (let j = 0; j < 16; j++) for (let i = -1; i < 7; i++) { const q = rn(); if (q > 0.46) continue; x.fillStyle = q < 0.14 ? '#a63c3e' : q < 0.3 ? '#7d2832' : '#8f3036'; x.strokeStyle = '#5c1a2a'; x.lineWidth = 5; const X = (i + (j % 2) / 2) * w / 6 + 6, Y = j * h / 16 + 6; for (const o of [0, w]) { x.beginPath(); x.roundRect(X + o, Y, w / 6 - 12, h / 16 - 12, 8); x.fill(); x.stroke(); } } }), 1, 1);
  const floor = (rx, ry) => tex(canvas(2048, 1024, (x, w, h) => { const P = ['#a8583a', '#9c4f36', '#b26242', '#964a34']; for (let j = 0; j < 16; j++) { let X = -rn() * 400; while (X < w) { const L = 380 + rn() * 420; x.fillStyle = P[rn() * 4 | 0]; x.fillRect(X, j * h / 16, L, h / 16); x.fillStyle = '#5a2430'; x.fillRect(X + L - 5, j * h / 16, 5, h / 16); X += L; } x.fillStyle = '#5a2430'; x.fillRect(0, j * h / 16, w, 4); } }), rx, ry);
  const conv = (m, mesh) => { if (seen.has(m)) return seen.get(m); let o; if (m.isShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial) o = m; else if (m.isMeshBasicMaterial) { o = m; if (m.toneMapped !== undefined && m.map && !m.transparent) { m.color.multiplyScalar(1.0); } } else {
      const c = '#' + m.color.getHexString(); let map = m.map; if (m.bumpMap && map) map = wall; else if (map && map.image?.width === 2048) map = floor(map.repeat.x, map.repeat.y); const wood = map && map.image?.width === 512 ? (map.image.height === 1024 ? '#7a2b32' : '#7b3a34') : null; if (wood) map = null;
      o = flatMat(T, { color: wood || c, map, side: m.side, stage: true, th: map === wall ? -2 : 0.35, key: [0.15, 0.8, 0.5] }); } seen.set(m, o); return o; };
  R.traverse((m) => { if (!m.isMesh && !m.isPoints) return; if (m.isInstancedMesh && [5200, 900, 700].includes(m.count)) { m.visible = false; return; } m.material = Array.isArray(m.material) ? m.material.map((k) => conv(k, m)) : conv(m.material, m); });
  const G = (c) => flatMat(T, { color: c, stage: true, th: 0.42, key: [0.35, 0.6, 0.6], side: T.DoubleSide }), tr = new T.Group(); tr.position.set(-3.95, 0, -2.45); // 트리: 층층이 겹친 고깔
  for (let i = 0; i < 6; i++) { const y0 = 0.30 + i * 0.335, R0 = 0.80 * (1 - i * 0.150), H = 0.62 - i * 0.03, n = 26, pos = [], ix = []; pos.push(0, y0 + H, 0); for (let k = 0; k < n * 2; k++) { const a = k / (n * 2) * Math.PI * 2, z = k % 2; pos.push(Math.cos(a) * R0 * (z ? 0.86 : 1), y0 + (z ? 0.075 : 0), Math.sin(a) * R0 * (z ? 0.86 : 1)); } for (let k = 0; k < n * 2; k++) ix.push(0, 1 + (k + 1) % (n * 2), 1 + k); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); tr.add(new T.Mesh(g, G(['#1f5a45', '#24664b'][i % 2]))); } R.add(tr);
  const ring = (r0, t0, arc, x, y, z) => { const g = new T.Mesh(new T.TorusGeometry(r0, t0, 8, 60, arc), G('#24664b')); g.position.set(x, y, z); R.add(g); }; ring(0.835, 0.055, Math.PI, -1.55, 0.95 + 1.65 - 0.62, -3.23); ring(0.17, 0.05, Math.PI * 2, 3.1, 1.62, -3.17);
  for (const k in show.room.beams) { show.room.beams[k].visible = false; }
  // 악기
  for (const n of ['piano', 'bass', 'vibes', 'drums', 'bells']) { const g = show.show.c[n]?.group; g?.traverse((m) => { if (m.isMesh) { const f = (k) => { if (seen.has(k)) return seen.get(k); if (k.isShaderMaterial || k.isMeshBasicMaterial || k.isLineBasicMaterial) return k; const hs = {}; k.color.getHSL(hs); let map = k.map && k.map.image?.width === 512 ? null : k.map; const col = k.map && !map ? (n === 'bass' ? '#b4552f' : '#c98a4e') : hs.l < 0.012 ? '#2a2438' : '#' + k.color.getHexString(); const o = flatMat(T, { color: col, map, side: k.side, stage: false, th: 0.3, key: [0.2, 0.75, 0.6], tag: (n === 'piano' && k.map) || /d8d2c4|b98636/i.test(k.color.getHexString()) ? 0.5 : 1, transparent: k.transparent, opacity: k.opacity }); seen.set(k, o); return o; }; m.material = Array.isArray(m.material) ? m.material.map(f) : f(m.material); } }); }
}
// ── 마무리: 배경의 경계선을 찾고, 흐림·번짐·비네트는 끈다 ─────────────────────
export function post2d(show, T, r) {
  const p = show.post, sz = r.getDrawingBufferSize(new T.Vector2()); RES.value = sz; MOOD_U.sp.value ??= new T.Vector3(1, 1, 1); p.dof = false; show.scene.fog = null; show.scene.background = new T.Color('#1a0f22');
  p.mOut = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...p.mOut.uniforms, px: { value: new T.Vector2() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t,z,bl;uniform vec2 nf,px;uniform float fade;
float W(vec2 q){float d=texture2D(z,q).r*2.-1.;float D=2.*nf.x*nf.y/(nf.y+nf.x-d*(nf.y-nf.x));return 1./D;}
void main(){vec4 s=texture2D(t,u);vec3 c=s.rgb;float w=W(u);vec2 e=px*1.1;
float a=abs(W(u+vec2(e.x,0.))+W(u-vec2(e.x,0.))-2.*w)/w,b=abs(W(u+vec2(0.,e.y))+W(u-vec2(0.,e.y))-2.*w)/w,g=max(a,b);
float k=smoothstep(.0035,.012,g)*step(.8,s.a)*(1.-smoothstep(7.,11.,1./w)*.6);
c=mix(c,vec3(.022,.008,.022),k*.92);c+=texture2D(bl,u).rgb*0.;c=clamp(c,0.,1.);
c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c*fade,1.);}` });
  const size = p.size.bind(p); p.size = (w, h) => { size(w, h); p.mOut.uniforms.px.value.set(1 / w, 1 / h); RES.value.set(w, h); };
}
