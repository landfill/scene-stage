// 2D 그림체. 물건마다 색 하나와 그림자 색 하나만 쓰고, 인물은 외곽선을 두른다.
// 조명 계산은 없다: 정해 둔 방향(key)을 기준으로 밝은 쪽과 그늘 쪽을 딱 잘라 칠한다.
import * as T from 'three';

export const LINE = '#24121f';
/** 장면마다 바뀌는 값: 바닥 조명(피아노·베이스·비브라폰)과 화면 크기 */
export const scene2d = { pools: { value: new T.Vector3(1, 1, 1) }, res: { value: new T.Vector2(1, 1) } };

const VERT = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 wN, wP, oP; varying vec2 vU; varying vec3 vC;
uniform mat3 uvT;
#ifdef SMOOTH
attribute vec3 fn;
#endif
#ifdef RING
attribute vec3 tng; varying vec3 wT;
#endif
#ifdef CUT
attribute float cut; varying float vCut;
#endif
void main() {
  oP = position; vU = (uvT * vec3(uv, 1.)).xy; vC = vec3(1.);
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#endif
#ifdef CUT
  vCut = cut;
#endif
#ifdef SMOOTH
  vec3 objectNormal = fn;
#else
  vec3 objectNormal = normal;
#endif
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
  wN = inverseTransformDirection(transformedNormal, viewMatrix);
#ifdef RING
  vec3 tt = tng;
  #ifdef USE_SKINNING
  tt = (skinMatrix * vec4(tt, 0.)).xyz;
  #endif
  wT = inverseTransformDirection(normalMatrix * tt, viewMatrix);
#endif
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
  vec4 wp = vec4(transformed, 1.);
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
#endif
  wP = (modelMatrix * wp).xyz;
}`;

const FRAG = /* glsl */ `
#include <common>
varying vec3 wN, wP, oP; varying vec2 vU; varying vec3 vC;
uniform vec3 C, S, K, H, E, pools; uniform sampler2D map; uniform float th, tag, op, gain, glow;
#ifdef RING
varying vec3 wT;
float h1(float n) { return fract(sin(n * 91.345 + 7.13) * 47453.5453); }
#endif
#ifdef CUT
varying float vCut;
#endif
float st(float t, float x) { float w = max(fwidth(x), 1e-4); return smoothstep(t - w, t + w, x); }
float pool(vec2 p, vec2 c, float r) { return st(0., 1. - length((p - c) * vec2(1., 1.45)) / r); }
void main() {
#ifdef CUT
  if (vCut < 0.) discard;
#endif
  vec3 n = normalize(wN) * (gl_FrontFacing ? 1. : -1.);
  vec3 c = C * vC, s = S * vC; float a = op;
#ifdef MAP
  vec4 q = texture2D(map, vU);
  #ifdef KNIT
  // 뜨개 무늬는 빨강·초록·흰색 셋으로 정리한다
  q.rgb = q.r > .42 && q.g > .42 ? vec3(.93, .86, .74) : q.g > q.r * .8 ? vec3(.02, .12, .07) : vec3(.60, .03, .045);
  #endif
  c *= q.rgb; s *= q.rgb; a *= q.a;
#endif
  vec3 o = mix(s, c, st(th, dot(n, K)));
#ifdef RING
  { // 머리 윤기: 물결 모양 띠 하나
    vec3 TT = normalize(wT), V = normalize(cameraPosition - wP), L = normalize(K + V);
    float x = vU.x * 5., z = .5 + .5 * cos(x * 6.2832), e = abs(dot(TT, L) + .04);
    float w = mix(.022, .074, z * z) * mix(.75, 1.1, h1(floor(x + .5)));
    o = mix(o, H, (1. - st(w, e)) * st(.25, dot(n, K)));
  }
#endif
#ifdef KEYS
  { // 흰건반 사이의 선. 멀어서 건반이 몇 화소뿐이면 옅어진다
    float e = .0112 - abs(oP.x), w = max(fwidth(oP.x), 1e-6);
    o = mix(o, vec3(.10, .05, .10), (1. - smoothstep(.4, 1.5, e / w)) * clamp(.0224 / w / 7., 0., .85));
  }
#endif
#ifdef HOLLOW
  if (!gl_FrontFacing) o = vec3(.012, .006, .01);
#endif
#ifdef ROOM
  { // 바닥에는 가장자리가 또렷한 조명, 벽에는 층층이 어두워지는 그늘
    float up = st(.7, n.y);
    float P = max(max(pool(wP.xz, vec2(-2.35, .15), 1.45) * pools.x, pool(wP.xz, vec2(.32, -.95), 1.05) * pools.y), pool(wP.xz, vec2(1.95, .15), 1.35) * pools.z);
    float d = length((wP.xy - vec2(-.4, 1.5)) * vec2(.62, 1.));
    float b = 1. - .14 * (st(1.25, d) + st(1.9, d) + st(2.6, d));
    o *= mix(b, mix(.60, 1.12, P), up * step(wP.y, .06));
  }
#endif
  o += E * glow;
  gl_FragColor = vec4(o * gain, op < 1. ? a : tag);
}`;

const NAVY = { c: '#2a2438', s: '#1b1528' };
let room = false;
/** 이 안에서 만드는 재질은 무대(벽·바닥 그늘을 받는 것)로 표시한다 */
export const inRoom = (f) => { room = true; try { return f(); } finally { room = false; } };
/** 나무처럼 무늬 없이 색만 쓰는 자리 */
export const solid = (color) => ({ solid: color, repeat: { set() {} } });
const WOOD = { 'rgb(176,116,58)': '#c98a4e', 'rgb(74,36,20)': '#7b3a34', 'rgb(88,30,22)': '#7a2b32' };

/**
 * 색 두 단짜리 재질. 원본 엔진이 재질을 만드는 자리에서 그대로 쓰도록 three 재질과 같은 이름의 값을 받는다.
 * edge가 false면 화면 전체의 경계선 찾기에서 뺀다(외곽선을 따로 두른 인물, 피아노 속의 가는 줄).
 */
export class FlatMaterial extends T.ShaderMaterial {
  constructor(p = {}) {
    const map = p.map && !p.map.solid ? p.map : null;
    const color = new T.Color(p.map?.solid ? WOOD[p.map.solid] || p.map.solid : p.color ?? '#fff');
    let shade = p.shade ? new T.Color(p.shade) : null;
    if (!shade && !map && Math.max(color.r, color.g, color.b) < 0.022) { color.set(NAVY.c); shade = new T.Color(NAVY.s); }
    shade ??= color.clone().multiply(new T.Color(0.52, 0.42, 0.62));
    const inside = p.room ?? room;
    super({
      side: p.side ?? T.FrontSide, transparent: !!p.transparent, vertexShader: VERT, fragmentShader: FRAG,
      defines: Object.fromEntries(Object.entries({ MAP: map, SMOOTH: p.smooth, ROOM: inside, RING: p.ring, HOLLOW: p.hollow, KEYS: p.keys, KNIT: p.knit, CUT: p.cut }).filter(([, v]) => v).map(([k]) => [k, 1])),
      uniforms: {
        C: { value: color }, S: { value: shade }, map: { value: map }, uvT: { value: new T.Matrix3() }, H: { value: new T.Color(p.ringColor ?? '#fff') },
        K: { value: new T.Vector3(...(p.key ?? (inside ? [0.15, 0.8, 0.5] : [0.2, 0.75, 0.6]))).normalize() }, th: { value: p.th ?? (p.name === 'wall' ? -2 : inside ? 0.35 : 0.3) },
        tag: { value: p.edge === false ? 0.5 : 1 }, op: { value: p.opacity ?? 1 }, E: { value: new T.Color(0, 0, 0) }, glow: { value: 0.8 }, pools: scene2d.pools, gain: p.gain ?? { value: 1 },
      },
    });
    this.flat = true;
    this.params = p;
    this.color = color;
    this.emissive = this.uniforms.E.value;
    if (p.emissive) this.emissive.set(p.emissive);
    if (map) this.onBeforeRender = () => { map.updateMatrix(); this.uniforms.uvT.value.copy(map.matrix); };
  }
  get emissiveIntensity() { return this.uniforms?.glow.value ?? 0; }
  set emissiveIntensity(v) { if (this.uniforms?.glow) this.uniforms.glow.value = v; }
  clone() { return new FlatMaterial(this.params); }
}

/** 화면 경계선에서 빠지는 가는 줄(피아노 현) */
export const lineMaterial = (color) => new T.ShaderMaterial({ uniforms: { C: { value: new T.Color(color) } }, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 C;void main(){gl_FragColor=vec4(C,.5);}' });

/** 외곽선: 살짝 부풀린 뒷면을 어두운 색으로 칠한다. 굵기는 거리와 상관없이 1~3화소 */
export function outline(mesh, { width = 1, push = 0.0006, cut = false } = {}) {
  const material = new T.ShaderMaterial({
    side: T.BackSide, defines: cut ? { CUT: 1 } : {}, uniforms: { C: { value: new T.Color(LINE) }, W: { value: width }, Z: { value: push }, res: scene2d.res },
    vertexShader: /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
attribute vec3 hn; attribute float lw; uniform float W, Z; uniform vec2 res;
#ifdef CUT
attribute float cut; varying float vCut;
#endif
void main() {
#ifdef CUT
  vCut = cut;
#endif
  vec3 objectNormal = hn;
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
  vec2 d = -transformedNormal.xy; // 뒷면 재질은 three가 법선을 뒤집어 준다
  float l = length(d), px = clamp(3.4 / gl_Position.w, 1.15, 2.9) * W * lw * res.y / 900.;
  gl_Position.xy += d / max(l, 1e-4) * smoothstep(0., .5, l) * px * 2. / res * gl_Position.w;
  gl_Position.z += Z * gl_Position.w + (lw < .05 ? .01 * gl_Position.w : 0.);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 C;
#ifdef CUT
varying float vCut;
#endif
void main() {
#ifdef CUT
  if (vCut < 0.) discard;
#endif
  gl_FragColor = vec4(C, .5);
}`,
  });
  const line = new T.SkinnedMesh(mesh.geometry, material);
  line.name = mesh.name + '~line';
  line.bind(mesh.skeleton, mesh.bindMatrix);
  if (mesh.morphTargetInfluences) line.morphTargetInfluences = mesh.morphTargetInfluences;
  line.frustumCulled = mesh.frustumCulled;
  line.boundingSphere = mesh.boundingSphere;
  mesh.parent.add(line);
  return line;
}

/** 마지막 화면: 배경에서 형태가 꺾이는 곳에 선을 긋고 sRGB로 내보낸다 */
export class Screen2D {
  constructor(renderer, samples) {
    this.r = renderer;
    this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples, depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType) });
    this.m = new T.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { t: { value: this.rt.texture }, z: { value: this.rt.depthTexture }, nf: { value: new T.Vector2() }, px: { value: new T.Vector2() }, fade: { value: 1 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: /* glsl */ `
varying vec2 u; uniform sampler2D t, z; uniform vec2 nf, px; uniform float fade;
// 1/거리는 평평한 면 위에서 화면을 따라 곧게 변한다. 그 변화가 꺾이는 곳이 모서리다
float W(vec2 q) { float d = texture2D(z, q).r * 2. - 1.; return (nf.y + nf.x - d * (nf.y - nf.x)) / (2. * nf.x * nf.y); }
void main() {
  vec4 s = texture2D(t, u); vec3 c = s.rgb; float w = W(u); vec2 e = px * 1.1;
  float g = max(abs(W(u + vec2(e.x, 0.)) + W(u - vec2(e.x, 0.)) - 2. * w), abs(W(u + vec2(0., e.y)) + W(u - vec2(0., e.y)) - 2. * w)) / w;
  float k = smoothstep(.0035, .012, g) * step(.8, s.a) * (1. - smoothstep(7., 11., 1. / w) * .6);
  c = clamp(mix(c, vec3(.022, .008, .022), k * .92), 0., 1.);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  gl_FragColor = vec4(c * fade, 1.);
}`,
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.m);
    this.quad.frustumCulled = false;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  size(w, h) { this.rt.setSize(w, h); this.m.uniforms.px.value.set(1 / w, 1 / h); scene2d.res.value.set(w, h); }
  render(scene, cam, fade) {
    this.m.uniforms.nf.value.set(cam.near, cam.far);
    this.m.uniforms.fade.value = fade;
    this.r.setRenderTarget(this.rt);
    this.r.clear();
    this.r.render(scene, cam);
    this.r.setRenderTarget(null);
    this.r.render(this.quad, this.cam);
  }
  dispose() { this.rt.depthTexture.dispose(); this.rt.dispose(); this.m.dispose(); this.quad.geometry.dispose(); }
}
