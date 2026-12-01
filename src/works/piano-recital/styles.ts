// 네 곡의 화풍: 같은 3D 장면(피아노·연주자·무대)을 재질과 후처리로 다르게 그린다.
// · 인상파(창가에 접어 둔 햇살): 물감 덩이(쿠와하라)와 붓질 방향으로 흔든 표본, 캔버스 결, 푸른 보라 그림자.
// · 르네상스(볕이 접힌 편지): 키아로스쿠로(한 빛과 깊은 어둠), 스푸마토(어둠으로 번지는 윤곽), 니스의 황색, 갈라진 물감, 아치 액자.
// · 클레이 애니메이션(창가의 등불): 지문이 남은 점토 재질, 덩어리진 모양, 한 컷을 두 번씩(초당 12장) 찍는 스톱모션, 미니어처 심도.
// · 16비트 아케이드(저녁 종소리): 낮은 해상도(세로 224줄), 곡마다 정한 32색 팔레트와 4×4 디더, 셀 셰이딩, 이웃 화소 확대.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export type StyleId = 'impressionist' | 'renaissance' | 'clay' | 'arcade';
export type MatKind = 'skin' | 'cloth' | 'velvet' | 'hair' | 'lacquer' | 'wood' | 'metal' | 'paper' | 'plain' | 'eye' | 'glow';

// ── 재질 ─────────────────────────────────────────────────────
/** 점토 표면: 엄지로 누른 자국과 잔 결(범프) */
function clayBump() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  let s = 3;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // 엄지 자국: 둥근 오목
  for (let i = 0; i < 70; i++) {
    const x = r() * S,
      y = r() * S,
      rad = 6 + r() * 16;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(60,60,60,0.5)');
    gr.addColorStop(0.7, 'rgba(110,110,110,0.2)');
    gr.addColorStop(1, 'rgba(150,150,150,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // 지문: 가는 호 여러 겹
  for (let i = 0; i < 14; i++) {
    const x = r() * S,
      y = r() * S;
    g.strokeStyle = 'rgba(70,70,70,0.25)';
    g.lineWidth = 0.8;
    for (let k = 2; k < 9; k++) {
      g.beginPath();
      g.ellipse(x, y, k * 1.6, k * 1.2, r() * 3, 0.3, Math.PI * 1.6);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** 셀 셰이딩 단계(아케이드) */
function toonRamp() {
  const d = new Uint8Array([60, 60, 60, 255, 140, 140, 140, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

export class Materials {
  private cache = new Map<string, THREE.Material>();
  private bump: THREE.Texture | null = null;
  private ramp: THREE.Texture | null = null;
  constructor(readonly style: StyleId) {}

  get(color: THREE.ColorRepresentation, kind: MatKind = 'plain'): THREE.Material {
    const key = `${new THREE.Color(color).getHexString()}:${kind}`;
    let m = this.cache.get(key);
    if (m) return m;
    m = this.make(new THREE.Color(color), kind);
    this.cache.set(key, m);
    return m;
  }

  private make(c: THREE.Color, kind: MatKind): THREE.Material {
    if (kind === 'glow') return new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    if (kind === 'eye') return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, clearcoat: 1 });
    switch (this.style) {
      case 'arcade':
        this.ramp ??= toonRamp();
        return new THREE.MeshToonMaterial({ color: c, gradientMap: this.ramp });
      case 'clay': {
        this.bump ??= clayBump();
        const shiny = kind === 'lacquer' || kind === 'metal';
        return new THREE.MeshPhysicalMaterial({
          color: c,
          roughness: shiny ? 0.45 : 0.78,
          metalness: 0,
          bumpMap: this.bump,
          bumpScale: kind === 'skin' ? 0.6 : 1.2,
          sheen: 0.5,
          sheenRoughness: 0.6,
          sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.3),
          clearcoat: shiny ? 0.3 : 0,
        });
      }
      default: {
        const p: THREE.MeshPhysicalMaterialParameters = { color: c, roughness: 0.7, metalness: 0 };
        if (kind === 'skin') Object.assign(p, { roughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color('#ffcfb0'), sheenRoughness: 0.5 });
        if (kind === 'cloth') Object.assign(p, { roughness: 0.85, sheen: 0.6, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.4) });
        if (kind === 'velvet') Object.assign(p, { roughness: 0.9, sheen: 1, sheenRoughness: 0.35, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.55) });
        if (kind === 'hair') Object.assign(p, { roughness: 0.45, sheen: 0.8, sheenRoughness: 0.3, sheenColor: c.clone().lerp(new THREE.Color('#fff2d8'), 0.5) });
        if (kind === 'lacquer') Object.assign(p, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 });
        if (kind === 'wood') Object.assign(p, { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2 });
        if (kind === 'metal') Object.assign(p, { roughness: 0.3, metalness: 0.9 });
        if (kind === 'paper') Object.assign(p, { roughness: 0.95, side: THREE.DoubleSide });
        return new THREE.MeshPhysicalMaterial(p);
      }
    }
  }
  /** 클레이: 두 컷마다 결이 조금씩 들끓는다 */
  boil(frame: number) {
    if (!this.bump) return;
    this.bump.offset.set(((frame * 37) % 7) / 97, ((frame * 53) % 5) / 89);
  }
  dispose() {
    for (const m of this.cache.values()) m.dispose();
    this.bump?.dispose();
    this.ramp?.dispose();
  }
}

/** 점토는 매끈하지 않다: 위치에 따른 잔 굴곡을 법선 방향으로 */
export function lumpify(g: THREE.BufferGeometry, amp: number, seed = 1) {
  const p = g.attributes.position as THREE.BufferAttribute;
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;
  const f = (x: number, y: number, z: number) =>
    Math.sin(x * 41 + seed) * Math.sin(y * 37 + seed * 2) * Math.sin(z * 43 + seed * 3) + 0.5 * Math.sin(x * 97 + y * 83 + seed) * Math.sin(z * 89 - seed);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const d = f(x, y, z) * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
}

// ── 후처리 ───────────────────────────────────────────────────
const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
`;

/** 쿠와하라: 네 방향 구역 중 가장 고른 구역의 평균(물감 덩이) */
const KUWAHARA = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 res; uniform float radius; varying vec2 vUv;
void main(){
  vec2 px = 1.0/res; int R = int(radius);
  vec3 m[4]; vec3 s[4];
  for(int k=0;k<4;k++){ m[k]=vec3(0.); s[k]=vec3(0.); }
  float n = (radius+1.)*(radius+1.);
  for(int j=0;j<=6;j++){ if(j>R) break;
    for(int i=0;i<=6;i++){ if(i>R) break;
      vec3 a = texture2D(tDiffuse, vUv+vec2(-i,-j)*px).rgb; m[0]+=a; s[0]+=a*a;
      vec3 b = texture2D(tDiffuse, vUv+vec2( i,-j)*px).rgb; m[1]+=b; s[1]+=b*b;
      vec3 c = texture2D(tDiffuse, vUv+vec2(-i, j)*px).rgb; m[2]+=c; s[2]+=c*c;
      vec3 d = texture2D(tDiffuse, vUv+vec2( i, j)*px).rgb; m[3]+=d; s[3]+=d*d;
  }}
  float best=1e9; vec3 col=vec3(0.);
  for(int k=0;k<4;k++){ vec3 mu=m[k]/n; vec3 v=abs(s[k]/n-mu*mu); float sv=v.r+v.g+v.b; if(sv<best){best=sv;col=mu;} }
  gl_FragColor = vec4(col,1.);
}`;

/** 인상파: 붓질 방향(낮은 주파수 흐름)으로 표본을 흔들고, 캔버스 결과 짧은 붓자국, 그림자를 푸른 보라로 */
const IMPRESSION = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 res; uniform float time; varying vec2 vUv;
${NOISE}
void main(){
  vec2 px = 1.0/res;
  float ang = vnoise(vUv*vec2(5.,4.)+0.05*time)*6.283;
  vec2 dir = vec2(cos(ang), sin(ang));
  // 붓자국 칸: 칸마다 방향을 따라 늘인 짧은 획
  vec2 cell = floor(gl_FragCoord.xy/7.);
  float j = h21(cell);
  vec2 off = dir*(j-0.5)*9.*px + (vec2(h21(cell+3.),h21(cell+7.))-0.5)*5.*px;
  vec3 c = texture2D(tDiffuse, vUv+off).rgb;
  vec3 c2 = texture2D(tDiffuse, vUv-off*0.6+dir*4.*px).rgb;
  c = mix(c, c2, 0.35);
  float l = dot(c, vec3(0.299,0.587,0.114));
  // 그림자는 보라·파랑으로, 빛은 따뜻하게
  c = mix(c, c*vec3(0.78,0.82,1.18)+vec3(0.03,0.02,0.07), smoothstep(0.42,0.08,l));
  c = mix(c, c*vec3(1.08,1.02,0.9), smoothstep(0.5,0.9,l));
  // 채도
  c = mix(vec3(l), c, 1.28);
  // 캔버스 결
  vec2 w = gl_FragCoord.xy;
  float weave = 0.5+0.5*sin(w.x*1.7)*sin(w.y*1.7);
  float stroke = vnoise(vec2(dot(w,dir), dot(w,vec2(-dir.y,dir.x))*0.18)*0.9);
  c *= 0.93 + 0.05*weave + 0.08*(stroke-0.5);
  gl_FragColor = vec4(c,1.);
}`;

/** 르네상스: 스푸마토, 니스 황색, 어둠을 엄버로, 갈라진 물감, 아치 액자 */
const RENAISSANCE = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 res; varying vec2 vUv;
${NOISE}
vec2 vor(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8., d2=8.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h21(i+g),h21(i+g+17.)); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;} else if(d<d2) d2=d; }
  return vec2(d1,d2); }
void main(){
  vec2 px = 1.0/res;
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // 스푸마토: 어두운 곳일수록 둘레와 섞어 윤곽을 연기처럼
  vec3 b = vec3(0.);
  for(int i=0;i<8;i++){ float a=float(i)*0.785; b += texture2D(tDiffuse, vUv+vec2(cos(a),sin(a))*px*3.5).rgb; }
  b/=8.;
  float l = dot(c, vec3(0.299,0.587,0.114));
  c = mix(c, b, 0.55*smoothstep(0.55,0.05,l));
  // 니스: 어둠은 엄버, 밝음은 황금빛
  c = pow(c, vec3(1.08));
  vec3 umber = vec3(0.075,0.05,0.03);
  c = umber + c*vec3(1.02,0.93,0.72)*0.98;
  c = mix(vec3(l), c, 0.86);
  // 갈라진 물감(크라클뤼르)
  vec2 a = res.x>res.y ? vec2(res.x/res.y,1.) : vec2(1.,res.y/res.x);
  vec2 v = vor(vUv*a*26.);
  float crack = smoothstep(0.035,0.0,v.y-v.x);
  c *= 1.0 - crack*0.22;
  // 붓결
  c *= 0.96 + 0.06*vnoise(gl_FragCoord.xy*vec2(0.9,0.12));
  // 비네트
  vec2 q = (vUv-0.5)*a;
  c *= 1.0 - 0.55*smoothstep(0.35,0.95,length(q*vec2(0.9,1.1)));
  // 아치 액자: 위가 둥근 창
  vec2 p = (vUv-vec2(0.5,0.485))*a;
  float hw = min(0.88*a.x*0.5, 0.8), hh = 0.465, ry = min(hw, 0.26);
  float top = hh - ry;
  float d = p.y<top ? min(hw-abs(p.x), p.y+hh) : (1.0-length(vec2(p.x/hw, (p.y-top)/ry)))*ry;
  float inside = step(0.0, d);
  vec3 frameCol = vec3(0.05,0.035,0.025) + 0.03*vnoise(gl_FragCoord.xy*0.05);
  vec3 gold = vec3(0.62,0.46,0.2)*(0.7+0.5*vnoise(gl_FragCoord.xy*0.2));
  float rim = smoothstep(-0.012,-0.004,d)*smoothstep(0.004,-0.002,d);
  c = mix(frameCol, c, inside);
  c = mix(c, gold, rim);
  gl_FragColor = vec4(c,1.);
}`;

/** 클레이: 미니어처 심도(위아래를 흐리게), 따뜻한 빛, 비네트 */
const CLAY = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 res; uniform float focus; varying vec2 vUv;
void main(){
  vec2 px = 1.0/res;
  float k = smoothstep(0.12, 0.5, abs(vUv.y-focus))*4.;
  vec3 c = texture2D(tDiffuse, vUv).rgb; vec3 s = c;
  for(int i=0;i<12;i++){ float a=float(i)*0.5236; s += texture2D(tDiffuse, vUv+vec2(cos(a),sin(a))*px*k*(1.+mod(float(i),2.))).rgb; }
  c = mix(c, s/13., clamp(k,0.,1.));
  c = c*vec3(1.04,1.0,0.94);
  vec2 q = vUv-0.5; c *= 1.0-0.35*dot(q,q)*2.2;
  gl_FragColor = vec4(c,1.);
}`;

/** 아케이드: 팔레트(32색)로 줄이고 4×4 베이어 디더 */
const ARCADE = /* glsl */ `
uniform sampler2D tDiffuse; uniform sampler2D pal; uniform vec2 res; varying vec2 vUv;
float bayer(vec2 p){ int x=int(mod(p.x,4.)), y=int(mod(p.y,4.));
  int i = x + y*4;
  float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for(int k=0;k<16;k++) if(k==i) return m[k]/16.-0.47;
  return 0.; }
void main(){
  vec2 cell = floor(vUv*res);
  vec2 uv = (cell+0.5)/res;
  vec3 c = texture2D(tDiffuse, uv).rgb;
  c = clamp(c,0.,1.); // OutputPass 뒤라 이미 표시용 색
  c += bayer(cell)*0.085;
  float best=1e9; vec3 o=vec3(0.);
  for(int i=0;i<32;i++){ vec3 p = texture2D(pal, vec2((float(i)+0.5)/32., 0.5)).rgb; vec3 d=c-p; float e=dot(d*d, vec3(0.3,0.59,0.11)); if(e<best){best=e;o=p;} }
  // 가로줄(브라운관이 아니라 오락실 기판의 낮은 해상도 느낌만)
  o *= 0.94 + 0.06*step(0.5, fract(vUv.y*res.y));
  gl_FragColor = vec4(o,1.);
}`;

export interface Post {
  composer: EffectComposer;
  /** 아케이드: 낮은 해상도 렌더 크기 */
  setSize(w: number, h: number, dpr: number): void;
  update(t: number, focus?: number): void;
  /** 그림 한 장을 그려야 하는가(클레이는 초당 12장) */
  shouldRender(now: number): boolean;
  dispose(): void;
}

export function makePost(style: StyleId, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, high: boolean, palette: string[]): Post {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const passes: ShaderPass[] = [];
  const add = (fs: string, uniforms: Record<string, THREE.IUniform>) => {
    const p = new ShaderPass({ uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, ...uniforms }, vertexShader: VERT, fragmentShader: fs });
    composer.addPass(p);
    passes.push(p);
    return p;
  };
  let palTex: THREE.DataTexture | null = null;
  let bloom: UnrealBloomPass | null = null;
  if (style !== 'arcade') {
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), style === 'clay' ? 0.3 : 0.32, 0.5, 0.92);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  // 화풍은 표시용 색(sRGB)에서 칠한다
  let lowRes = 224;
  if (style === 'impressionist') {
    add(IMPRESSION, { time: { value: 0 } });
    add(KUWAHARA, { radius: { value: high ? 4 : 2 } });
  } else if (style === 'renaissance') {
    add(KUWAHARA, { radius: { value: high ? 2 : 1 } });
    add(RENAISSANCE, {});
  } else if (style === 'clay') {
    add(CLAY, { focus: { value: 0.5 } });
  } else {
    const d = new Uint8Array(32 * 4);
    palette.slice(0, 32).forEach((hex, i) => {
      const c = new THREE.Color(hex);
      d.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
    });
    palTex = new THREE.DataTexture(d, 32, 1, THREE.RGBAFormat);
    palTex.minFilter = palTex.magFilter = THREE.NearestFilter;
    palTex.needsUpdate = true;
    add(ARCADE, { pal: { value: palTex } });
  }
  let last = -1;
  return {
    composer,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      const rw = w * dpr,
        rh = h * dpr;
      bloom?.setSize(rw / 2, rh / 2);
      for (const p of passes) (p.uniforms.res.value as THREE.Vector2).set(rw, rh);
      if (style === 'arcade' && passes[0]) {
        lowRes = 224;
        const low = new THREE.Vector2(Math.round((lowRes * w) / h), lowRes);
        (passes[0].uniforms.res.value as THREE.Vector2).copy(low);
      }
    },
    update(t, focus) {
      for (const p of passes) {
        if (p.uniforms.time) p.uniforms.time.value = t;
        if (p.uniforms.focus && focus !== undefined) p.uniforms.focus.value = focus;
      }
    },
    shouldRender(now) {
      if (style !== 'clay') return true;
      const f = Math.floor(now * 12);
      if (f === last) return false;
      last = f;
      return true;
    },
    dispose() {
      for (const p of passes) p.material.dispose();
      bloom?.dispose();
      palTex?.dispose();
      composer.dispose();
    },
  };
}
