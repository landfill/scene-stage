// 실시간 만화 렌더러: G버퍼 2장(색+명암 / 노멀·깊이·ID) → 먹선·망점·해칭 합성
import * as THREE from 'three';
/** world.json과 그림 네 장의 총 바이트(public/jongno-gugu). 불러오기 막대가 쓴다 */
const SIZES = 13965631;
/** 적힌 색을 그대로 화면에 낸다. 원본은 색 관리를 통째로 껐지만, 여기서는 거리와 같은 three.js를 쓰므로 이 게임의 색만 변환하지 않는다 */
const raw = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export interface Data { geo: Record<string, any>; perch: Record<string, number[][]>; sfx: Record<string, { a: number; r: number[] }>; bind: number[]; coats: number[][]; }
export interface Assets { D: Data; bin: ArrayBuffer; atlas: THREE.Texture; pig: THREE.Texture; ground: THREE.Texture; layers: THREE.DataArrayTexture; }

const U = { // 공용 유니폼
  uLVP: { value: new THREE.Matrix4() }, uSh: { value: null as any }, uL: { value: v3(-.27, .9, .5).normalize() }, uCam: { value: v3() },
  uAtlas: { value: null as any }, uPig: { value: null as any }, uLay: { value: null as any }, uTx: { value: 1 / 2048 }, uCoat: { value: [] as THREE.Vector2[] },
};
const VS = `
precision highp float; precision highp int;
in vec4 acol; in vec2 amd;
uniform vec3 uQc; uniform float uQs, uId;
out vec3 vN; out vec3 vP; out vec2 vU; out vec4 vC; out vec3 vB; flat out float vId; flat out int vMode; flat out int vFlag; out float vD;
#ifdef SKIN
in vec4 abone; uniform mat4 uB[SKIN]; uniform float uHide;
#endif
#ifdef INST
in vec4 iA, iR, iS;
#endif
#if defined(STAND) || defined(FLY)
in vec4 aanim; uniform vec2 uCoat[5];
#endif
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
void main(){
  vec3 p = position*uQs + uQc; vec3 n = normal; float idv = amd.y; int md = int(amd.x+.5); vMode = md/8; vFlag = md - vMode*8;
  vU = vMode>=2 ? uv*8. : uv; vC = acol; vB = p; float ido = uId;
  #ifdef SKIN
    int a=int(abone.x+.5), b=int(abone.y+.5); float w=abone.z/255.;
    mat4 S = uB[a]*w + uB[b]*(1.-w); p=(S*vec4(p,1.)).xyz; n=mat3(S)*n;
    if(uHide>.5 && (a==2||(b==2&&w<.5)||(a==1&&vB.y>1.12))) p=vec3(0.,-50.,0.);
  #endif
  #ifdef STAND
    { float hw=aanim.x, lg=aanim.y, sit=iR.w; p.x += iS.y*.075*hw; float an=-1.95*iS.z*hw; vec2 q=rot(p.xy-vec2(.15,.47),an); p.xy=q+vec2(.15,.47); n.xy=rot(n.xy,an);
      if(lg!=0.){ float L=sin(iS.w+(lg>0.?0.:3.14159))*.55; p.xy=rot(p.xy-vec2(.02,.27),L)+vec2(.02,.27); p.y+=max(0.,cos(iS.w+(lg>0.?0.:3.14159)))*.05*step(.001,abs(iS.w)); p.y=mix(p.y,.27+(p.y-.27)*.5,sit); } p.y-=.13*sit; }
    vU += uCoat[int(iS.x+.5)]*float(vMode==1);
  #endif
  #ifdef FLY
    { float wg=aanim.z, ou=aanim.w; if(wg!=0.){ float sg=sign(wg); vec2 q=vec2(p.z*sg-.527,p.y-.5); float a2=iS.z*ou; q=rot(q,a2)+vec2(.397,0.); vec2 nn=vec2(n.z*sg,n.y); nn=rot(nn,a2+iS.y); q=rot(q,iS.y); p.z=(q.x+.13)*sg; p.y=q.y+.5; n.z=nn.x*sg; n.y=nn.y; } p.y+=iS.w*aanim.x*.05; p.y-=.45; }
    vU += uCoat[int(iS.x+.5)]*float(vMode==1);
  #endif
  #ifdef INST
    p*=iA.w; 
    #if defined(STAND) || defined(FLY)
    p.xy=rot(p.xy,iR.y); n.xy=rot(n.xy,iR.y); p.yz=rot(p.yz,iR.z*float(1)); n.yz=rot(n.yz,iR.z);
    #else
    p.yz=rot(p.yz,iR.y); n.yz=rot(n.yz,iR.y); p.xy=rot(p.xy,iR.z); n.xy=rot(n.xy,iR.z);
    #endif
    p.zx=rot(p.zx,iR.x); n.zx=rot(n.zx,iR.x);
    vec4 wp=vec4(p+iA.xyz,1.); ido += float(gl_InstanceID)*31.;
  #else
    vec4 wp=modelMatrix*vec4(p,1.); n=mat3(modelMatrix)*n;
  #endif
  vN=n; vP=wp.xyz; vec4 mv=viewMatrix*wp; vD=-mv.z;
  float aid=abs(idv); aid = aid>=1900. ? 1900.+mod(aid-1900.+ido,140.) : 10.+mod(aid-10.+ido,1880.); vId = idv<0. ? -aid : aid;
  gl_Position=projectionMatrix*mv;
  #ifdef OFFS
  gl_Position.z -= OFFS*gl_Position.w;
  #endif
}`;
const FS = `
precision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler2DArray;
in vec3 vN; in vec3 vP; in vec2 vU; in vec4 vC; in vec3 vB; flat in float vId; flat in int vMode; flat in int vFlag; in float vD;
uniform sampler2D uAtlas, uPig; uniform sampler2DArray uLay; uniform mat4 uLVP; uniform vec3 uL, uCam; uniform vec4 uTint;
#ifdef SKIN
uniform float uFade;
#endif
#ifdef STAIN
uniform vec4 uSt[8]; uniform int uNst;
#endif
#ifdef DEPTH
layout(location=0) out vec4 g0;
void main(){ g0=vec4(1.);
  #if !defined(SKIN) && !defined(STAND)
  if(vFlag==1||vFlag==2) discard;
  if(vMode==1 && texture(uAtlas,vU).a<.5) discard;
  #endif
}
#else
uniform sampler2DShadow uSh; uniform float uTx;
layout(location=0) out vec4 g0; layout(location=1) out vec4 g1;
float sh(vec3 p){ vec4 q=uLVP*vec4(p,1.); vec3 c=q.xyz*.5+.5; if(c.x<.003||c.x>.997||c.y<.003||c.y>.997||c.z>.999) return 1.; c.z-=.0011; float t=uTx*.75; return .25*(texture(uSh,c+vec3(t,t,0.))+texture(uSh,c+vec3(-t,t,0.))+texture(uSh,c+vec3(t,-t,0.))+texture(uSh,c+vec3(-t,-t,0.))); }
void main(){
  #ifdef SKIN
  if(uFade>0.){ vec2 q=mod(gl_FragCoord.xy,7.)-3.5; if(length(q)<uFade*5.2) discard; }
  #endif
  vec3 a=vC.rgb;
  #if defined(STAND) || defined(FLY)
  if(vMode==1) a*=texture(uPig,vU).rgb;
  #else
  if(vMode==1){ vec4 t=texture(uAtlas,vU); if(t.a<.5) discard; a*=t.rgb/max(t.a,.001); }
  #endif
  else if(vMode>=2){ vec3 t=texture(uLay,vec3(vU,float(vMode-2))).rgb; a*= vMode<5 ? mix(vec3(.56,.47,.54),vec3(1.),t.r) : t; }
  a=mix(a,uTint.rgb,uTint.a);
  vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float spec=vC.a*.1; float lit=3.; int fl=vFlag; vec3 V=normalize(uCam-vP);
  #ifdef STAIN
  for(int i=0;i<uNst;i++){ vec3 q=vB-uSt[i].xyz; float an=atan(q.y,q.x+q.z*.6); float r=uSt[i].w*(.8+.16*sin(an*3.+float(i)*2.)+.12*sin(an*5.+float(i)*5.)); q.y=q.y<0.&&abs(q.x+q.z)<r*.3?q.y*.42:q.y; float d=length(q); if(d<r+.012) a=vec3(.106,.09,.188); if(d<r) a=vec3(.99,.99,.95); if(d<r*.45) a=vec3(.56,.63,.40); if(d<r*.2) a=vec3(.32,.37,.22); }
  #endif
  if(fl==0){ float nl=dot(n,uL); float s=nl>.06?sh(vP+n*.03):0.; bool on=nl>.08&&s>.5; lit = on?3.:(nl<-.45?0.:1.); if(on&&spec>0.){ vec3 h=normalize(uL+V); if(dot(n,h)>1.-spec) a=mix(a,vec3(1.),.85); } }
  else if(fl==3){ vec3 rt=normalize(cross(vec3(0.,1.,0.),V)+1e-5), up=cross(V,rt); if(dot(n,normalize(V*.55+up*.75-rt*.45))<.12) a*=vec3(.70,.78,.93); if(dot(n,normalize(V*.8+up*.45-rt*.42))>.985&&a.b>.9) a=vec3(1.); fl=1; }
  g0=vec4(a,(float(fl)*4.+lit)/15.); g1=vec4((mat3(viewMatrix)*n).xy,vD,vId);
}
#endif`;
const COMP = `
precision highp float; precision highp int; out vec4 o;
uniform sampler2D t0,t1; uniform vec2 uRes,uOff,uFog,uTan; uniform float uPx,uFocus,uT,uLS; uniform vec3 cTop,cLow,cInk,cShade,cFog; uniform vec4 uFlash;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec3 vp(vec2 c,float d){ return vec3((c/uRes*2.-1.)*uTan*d,-d); }
float dots(vec2 p,float cell,float rad){ p=mat2(.7071,-.7071,.7071,.7071)*p/cell; return 1.-smoothstep(rad-.09,rad+.09,length(fract(p)-.5)); }
void main(){
  vec2 fc=gl_FragCoord.xy-uOff; vec2 bo=vec2(uT*17.3,uT*9.1);
  vec2 wb=(vec2(ns(fc/(34.*uPx)+bo),ns(fc/(34.*uPx)+77.+bo))-.5)*1.7*uPx; vec2 c0=clamp(fc+wb,vec2(.5),uRes-.5); ivec2 mx=ivec2(uRes)-1;
  ivec2 ip=ivec2(c0); vec4 a=texelFetch(t0,ip,0), n=texelFetch(t1,ip,0); bool sky=n.w==0.; float d=sky?1e4:n.z; vec3 P=vp(vec2(ip)+.5,d); vec3 N=vec3(n.xy,sqrt(max(0.,1.-dot(n.xy,n.xy))));
  int code=int(a.a*15.+.5); int fl=code/4; int lit=code-fl*4;
  float ink=0., dn=d, press=(.62+.75*ns(fc/(58.*uPx)+13.))*uLS, aid=abs(n.w);
  for(int r=1;r<=RINGS;r++){ float rr=RMAX*uPx*uLS*float(r)/float(RINGS); for(int k=0;k<TAPS;k++){ float an=(float(k)+float(r)*.37)*(6.2831853/float(TAPS)); vec2 off=vec2(cos(an),sin(an))*rr; vec2 cs=c0+off; ivec2 q=clamp(ivec2(cs),ivec2(0),mx); vec4 s=texelFetch(t1,q,0);
    float sd=s.w==0.?1e4:s.z, md=min(d,sd); if(md>9e3) continue; float nid=d<sd?n.w:s.w; if(nid<0.) continue; float sid=abs(s.w); float f=0.; float gap=abs(sd-d);
    if(sid!=aid) f=mix(.60,1.,smoothstep(.03,.16,gap/(.35+md*.12)));
    else { float pl=abs(dot(N,vp(vec2(q)+.5,sd)-P)); if(pl>.02+.0125*md&&gap>.03*md) f=.75; else if(dot(vec3(s.xy,sqrt(max(0.,1.-dot(s.xy,s.xy)))),N)<.42) f=.42; }
    if(f>0.){ float w=clamp(exp2(log2(uFocus/md)*.62),.16,1.45)*2.55*uPx*press*f*(nid>=1900.?.6:1.); ink=max(ink,1.-smoothstep(w-.6*uPx,w+.4*uPx,rr)); dn=min(dn,md); } } }
  vec3 col;
  if(sky){ float y=c0.y/uRes.y; col=mix(cTop,cLow,dots(fc,9.*uPx,mix(0.,.74,smoothstep(.98,.35,y)))); }
  else { col=a.rgb;
    if(fl==0){ float warm=smoothstep(.10,.38,col.r-col.b)*smoothstep(.55,.8,col.r); vec3 sc=col;
      if(lit<2){ vec3 s=col*mix(cShade,vec3(.86,.62,.70),warm*.8)+vec3(.02,.015,.05); sc=mix(s,s*vec3(.80,.78,.90),dots(fc,6.2*uPx,lit==0?.46:.27)); }
      col=sc;
      #if AO>0
      if(d<22.){ float occ=0.; for(int k=0;k<AO;k++){ float an=float(k)*2.399963+.6; float r=sqrt((float(k)+.5)/float(AO))*min(.38*uRes.y/d,80.*uPx); vec2 cs=c0+vec2(cos(an),sin(an))*r; ivec2 qi=clamp(ivec2(cs),ivec2(0),mx); vec4 s=texelFetch(t1,qi,0); if(s.w==0.) continue; vec3 Q=vp(vec2(qi)+.5,s.z)-P; float L=length(Q); occ+=step(.24,(dot(N,Q)-.006*d)/max(L,.001))*smoothstep(.75,.25,L); } occ/=float(AO); float hz=smoothstep(.27,.55,occ);
        if(hz>.01){ float w=hz*.78*(lit>1?.45:1.); float g=abs(fract((fc.x+fc.y*1.15)/(6.4*uPx)+ns(fc/(19.*uPx))*.35)-.5)*2.; col=mix(col,mix(col,cInk,.8),(1.-smoothstep(w-.14,w+.14,g))*smoothstep(22.,13.,d)); } }
      #endif
    }
    if(fl<2){ float fg=clamp((d-uFog.x)/(uFog.y-uFog.x),0.,1.); fg=floor(fg*6.+.5)/6.; col=mix(col,cFog,fg*.9); } }
  col=mix(col,mix(cInk,cFog*vec3(.55,.55,.75),clamp((dn-uFog.x)/(uFog.y-uFog.x),0.,1.)*.88),ink);
  col*=1.-.035*(ns(fc/(1.6*uPx))-.5);
  if(uFlash.a>0.){ vec2 q=(fc/uRes-.5)*vec2(uRes.x/uRes.y,1.); float e=length(q); float ry=abs(fract(atan(q.y,q.x)*9.+ns(vec2(atan(q.y,q.x)*30.,uT))*1.2)-.5)*2.; col=mix(col,uFlash.rgb,step(1.05-uFlash.a*.55,e)*step(.55-uFlash.a*.3,ry)); }
  o=vec4(col,1.);
}`;

export interface Tier { h: number; rings: number; taps: number; rmax: number; ao: number; sm: number; inset: number; }
export const TIERS: Tier[] = [
  { h: 1080, rings: 4, taps: 10, rmax: 5, ao: 10, sm: 4096, inset: 1 }, { h: 900, rings: 3, taps: 8, rmax: 4.4, ao: 6, sm: 4096, inset: 2 },
  { h: 720, rings: 3, taps: 8, rmax: 4.2, ao: 0, sm: 2048, inset: 2 }, { h: 540, rings: 2, taps: 8, rmax: 3.4, ao: 0, sm: 2048, inset: 3 }];

export class Gfx {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); casters: THREE.Mesh[] = []; light = new THREE.OrthographicCamera(-20, 20, 20, -20, 1, 90); sm!: THREE.WebGLRenderTarget; rt!: THREE.WebGLRenderTarget; rtI: THREE.WebGLRenderTarget | null = null; tier = 1; W = 1; H = 1; qs = new THREE.Scene(); qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); comp!: THREE.ShaderMaterial; quad: THREE.Mesh; polyS = new THREE.Scene(); polyM: THREE.Mesh[] = []; cssW = 1; cssH = 1; maxDpr = 2; flash = new THREE.Vector4(1, 1, 1, 0); boil = 0;
  look = { top: '#4FC0EA', low: '#F3FBFA', ink: '#1B1730', shade: '#8E86C6', fog: '#CFE9F2', f0: 14, f1: 62 };
  constructor(public canvas: HTMLCanvasElement, public A: Assets) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.setPixelRatio(1); this.r.autoClear = false;
    U.uAtlas.value = A.atlas; U.uPig.value = A.pig; U.uLay.value = A.layers; U.uCoat.value = A.D.coats.map(c => new THREE.Vector2(c[0], c[1])); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs.add(this.quad);
  }
  // ---- 형상
  private gc = new Map<string, THREE.BufferGeometry>();
  geo(name: string, inst = 0): THREE.BufferGeometry {
    const key = name + (inst ? '#' + inst : ''); if (!inst && this.gc.has(key)) return this.gc.get(key)!; const G = this.A.D.geo[name], b = this.A.bin; const g: any = inst ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); const n = G.n;
    const at = (k: string, a: THREE.BufferAttribute) => g.setAttribute(k, a); const base = inst && this.gc.get(name) ? this.gc.get(name)! : null;
    if (base) { for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); }
    else { at('position', new THREE.BufferAttribute(new Int16Array(b, G.pos, n * 4), 4, true)); at('normal', new THREE.BufferAttribute(new Int8Array(b, G.nor, n * 4), 4, true)); at('acol', new THREE.BufferAttribute(new Uint8Array(b, G.col, n * 4), 4, true)); at('amd', new THREE.BufferAttribute(new Int16Array(b, G.md, n * 2), 2, false)); at('uv', new THREE.BufferAttribute(new Int16Array(b, G.uv, n * 2), 2, true)); if (G.bone !== undefined) at('abone', new THREE.BufferAttribute(new Uint8Array(b, G.bone, n * 4), 4, false)); if (G.anim !== undefined) at('aanim', new THREE.BufferAttribute(new Int8Array(b, G.anim, n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(G.i32 ? new Uint32Array(b, G.idx, G.ni) : new Uint16Array(b, G.idx, G.ni), 1)); }
    if (inst) for (const k of ['iA', 'iR', 'iS']) { const q = new THREE.InstancedBufferAttribute(new Float32Array(inst * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); }
    else this.gc.set(key, g); return g;
  }
  private uid = 0;
  mesh(name: string, def: Record<string, any> = {}, o: { cast?: boolean; inst?: number; off?: number; geo?: THREE.BufferGeometry; q?: { c: number[]; s: number } } = {}): THREE.Mesh {
    const G = o.q ?? this.A.D.geo[name]; if (o.inst) this.geo(name); const g = o.geo ?? this.geo(name, o.inst ?? 0); const uni = () => ({ ...U, uQc: { value: v3(...(G.c as [number, number, number])) }, uQs: { value: G.s }, uId: { value: (this.uid += 137) % 1880 }, uTint: { value: new THREE.Vector4(0, 0, 0, 0) }, ...(def.SKIN ? { uB: { value: Array.from({ length: def.SKIN }, () => new THREE.Matrix4()) }, uHide: { value: 0 }, uFade: { value: 0 } } : {}), ...(def.STAIN ? { uSt: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uNst: { value: 0 } } : {}) });
    const un = uni(); const D: any = { ...def }; if (o.inst) D.INST = 1; if (o.off) D.OFFS = o.off.toFixed(6); const mk = (dd: any, side: THREE.Side) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, defines: dd, uniforms: un, side, blending: THREE.NoBlending });
    const m = new THREE.Mesh(g, mk(D, THREE.DoubleSide)); m.frustumCulled = false; m.userData.u = un; m.userData.main = m.material; if (o.cast) { m.userData.sh = mk({ ...D, DEPTH: 1 }, THREE.DoubleSide); this.casters.push(m); } this.scene.add(m); return m;
  }
  ground(len: number, hole: [number, number]) { // 바닥 한 장 (무늬는 월드 z에 고정)
    const t = this.A.ground; t.wrapT = THREE.RepeatWrapping; const g = new THREE.PlaneGeometry(7.4, len).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, blending: THREE.NoBlending, defines: { HOLE: `vec2(${hole[0].toFixed(2)},${hole[1].toFixed(2)})` }, uniforms: { ...U, tG: { value: t } }, vertexShader: `out vec3 vP; out float vD; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `precision highp float; precision highp sampler2DShadow; in vec3 vP; in float vD; uniform sampler2D tG; uniform sampler2DShadow uSh; uniform mat4 uLVP; uniform float uTx; layout(location=0) out vec4 g0; layout(location=1) out vec4 g1;
      void main(){ if(vP.z<HOLE.x&&vP.z>HOLE.y) discard; vec3 a=texture(tG,vec2(vP.x/7.4+.5,-vP.z/12.)).rgb; vec3 c=(uLVP*vec4(vP+vec3(0.,.02,0.),1.)).xyz*.5+.5; float s=1.; if(!(c.x<.003||c.x>.997||c.y<.003||c.y>.997)){ c.z-=.0006; float t=uTx*.75; s=.25*(texture(uSh,c+vec3(t,t,0.))+texture(uSh,c+vec3(-t,t,0.))+texture(uSh,c+vec3(t,-t,0.))+texture(uSh,c+vec3(-t,-t,0.))); } g0=vec4(a,s>.5?3./15.:1./15.); g1=vec4((mat3(viewMatrix)*vec3(0.,1.,0.)).xy,vD,5.); }` })); m.frustumCulled = false; this.scene.add(m); return m;
  }
  // ---- 화면
  setTier(i: number) { this.tier = Math.max(0, Math.min(TIERS.length - 1, i)); this.build(); }
  resize(w: number, h: number) { this.cssW = w; this.cssH = h; this.build(); }
  private build() {
    const T = TIERS[this.tier]; const k = Math.min(devicePixelRatio || 1, this.maxDpr, Math.sqrt(T.h * T.h * 16 / 9 / (this.cssW * this.cssH))); this.W = Math.max(2, Math.round(this.cssW * k)); this.H = Math.max(2, Math.round(this.cssH * k));
    this.r.setSize(this.W, this.H, false); this.rt?.dispose(); this.rt = this.mk(this.W, this.H); if (!this.sm || this.sm.width !== T.sm) { this.sm?.dispose(); this.sm = new THREE.WebGLRenderTarget(T.sm, T.sm, { depthBuffer: true }); const dt = new THREE.DepthTexture(T.sm, T.sm, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; this.sm.depthTexture = dt; U.uSh.value = dt; U.uTx.value = 1 / T.sm; }
    const old = this.comp; this.comp = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `void main(){ gl_Position=vec4(position.xy,0.,1.); }`, fragmentShader: COMP, defines: { RINGS: T.rings, TAPS: T.taps, RMAX: T.rmax.toFixed(2), AO: T.ao }, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { t0: { value: null }, t1: { value: null }, uRes: { value: new THREE.Vector2() }, uOff: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uFog: { value: new THREE.Vector2(this.look.f0, this.look.f1) }, uPx: { value: 1 }, uLS: { value: 1 }, uFocus: { value: 4.5 }, uT: { value: 0 }, uFlash: { value: this.flash }, cTop: { value: raw(this.look.top) }, cLow: { value: raw(this.look.low) }, cInk: { value: raw(this.look.ink) }, cShade: { value: raw(this.look.shade) }, cFog: { value: raw(this.look.fog) } } }); this.quad.material = this.comp; old?.dispose();
  }
  private mk(w: number, h: number) { const rt = new THREE.WebGLRenderTarget(w, h, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true }); rt.textures[1].type = THREE.HalfFloatType; return rt; }
  get px() { return Math.sqrt(this.W * this.H / (1920 * 1080)); }
  shadow(cx: number, cz: number, half = 19) {
    const l = this.light, L = U.uL.value; l.left = l.bottom = -half; l.right = l.top = half; const st = half * 2 / this.sm.width; l.up.set(0, 0, -1); l.position.set(0, 0, 0).addScaledVector(L, 45); l.lookAt(0, 0, 0); l.updateMatrixWorld(); // 텍셀 단위로 스냅
    const cc = v3(cx, 2, cz).applyMatrix4(l.matrixWorldInverse); cc.x = Math.round(cc.x / st) * st; cc.y = Math.round(cc.y / st) * st; cc.applyMatrix4(l.matrixWorld);
    l.position.copy(cc).addScaledVector(L, 45); l.updateMatrixWorld(); l.updateProjectionMatrix(); U.uLVP.value.multiplyMatrices(l.projectionMatrix, l.matrixWorldInverse);
    const hid: THREE.Object3D[] = []; for (const o of this.scene.children) if (o.visible && (!o.userData.sh || (o.userData.zr && (o.position.z + o.userData.zr[0] < cz - half - 6 || o.position.z + o.userData.zr[1] > cz + half + 8)))) { o.visible = false; hid.push(o); } for (const m of this.casters) m.material = m.userData.sh; this.r.setRenderTarget(this.sm); this.r.clear(true, true, false); this.r.render(this.scene, l); for (const m of this.casters) m.material = m.userData.main; for (const o of hid) o.visible = true;
  }
  private g(cam: THREE.PerspectiveCamera, rt: THREE.WebGLRenderTarget) { cam.updateMatrixWorld(); U.uCam.value.setFromMatrixPosition(cam.matrixWorld); this.r.setRenderTarget(rt); this.r.setClearColor(0x000000, 0); this.r.clear(); this.r.render(this.scene, cam); this.r.setRenderTarget(null); }
  private setc(cam: THREE.PerspectiveCamera, rt: THREE.WebGLRenderTarget, x: number, y: number, px: number, focus: number, ls: number) { const u = this.comp.uniforms; u.t0.value = rt.textures[0]; u.t1.value = rt.textures[1]; u.uRes.value.set(rt.width, rt.height); u.uOff.value.set(x, y); const t = Math.tan(cam.fov * Math.PI / 360); u.uTan.value.set(t * cam.aspect, t); u.uPx.value = px; u.uFocus.value = focus; u.uT.value = this.boil; u.uLS.value = ls; }
  warm(cam: THREE.PerspectiveCamera) { const v = this.scene.children.map(o => o.visible); this.scene.children.forEach(o => (o.visible = true)); this.shadow(0, 0); this.main(cam); this.scene.children.forEach((o, i) => (o.visible = v[i])); }
  main(cam: THREE.PerspectiveCamera, focus = 4.5) { this.g(cam, this.rt); this.setc(cam, this.rt, 0, 0, this.px, focus, 1); this.r.setViewport(0, 0, this.W, this.H); this.r.render(this.qs, this.qc); }
  /** 화면과 별개로 한 컷을 그려 2D 캔버스로 돌려준다 (공유 카드용) */
  snap(cam: THREE.PerspectiveCamera, w: number, h: number, line = 1): HTMLCanvasElement {
    const q = this.tier < 2 ? 1.5 : 1, a = this.mk(Math.round(w * q), Math.round(h * q)), W = a.width, H = a.height, o = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }); cam.aspect = w / h; cam.updateProjectionMatrix(); this.g(cam, a);
    const fa = this.flash.w; this.flash.w = 0; this.setc(cam, a, 0, 0, Math.sqrt(W * H / (1920 * 1080)) * line, 3.4, 1); this.r.setRenderTarget(o); this.r.render(this.qs, this.qc); this.flash.w = fa; const px = new Uint8Array(W * H * 4); this.r.readRenderTargetPixels(o, 0, 0, W, H, px); this.r.setRenderTarget(null); a.dispose(); o.dispose();
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!, d = x.createImageData(W, H); for (let y = 0; y < H; y++) d.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; x.putImageData(d, 0, 0); return c;
  }
  /** 컨텍스트를 놓아 GPU 자원을 모두 돌려주고, 모듈에 남는 큰 그림 참조를 지운다 */
  dispose() { this.r.dispose(); this.r.forceContextLoss(); for (const k of ['uAtlas', 'uPig', 'uLay', 'uSh'] as const) U[k].value = null; }
  /** 보조 화면: 기울어진 만화 칸. rect는 CSS px */
  inset(cam: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number, redraw: boolean) {
    const k = this.W / this.cssW, iw = Math.round(w * k), ih = Math.round(h * k), ix = Math.round(x * k), iy = Math.round(this.H - (y + h) * k); if (!this.rtI || this.rtI.width !== iw || this.rtI.height !== ih) { this.rtI?.dispose(); this.rtI = this.mk(iw, ih); redraw = true; } cam.aspect = w / h; cam.updateProjectionMatrix(); if (redraw) this.g(cam, this.rtI);
    if (!this.polyM.length) { for (const c of ['#FFFFFF', '#1B1730']) { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: raw(c), side: THREE.DoubleSide, depthTest: false })); m.frustumCulled = false; this.polyM.push(m); } this.polyM.push(new THREE.Mesh(new THREE.BufferGeometry(), this.comp)); this.polyM.forEach((m, i) => { m.renderOrder = i; m.frustumCulled = false; this.polyS.add(m); }); }
    const quad = (m: THREE.Mesh, e: number) => { const s = w / 470; const P = [[14 - e, 8 - e], [462 + e, 0 - e], [470 + e, 338 + e], [0 - e, 352 + e]].map(([a, b]) => [(ix + a * s * k) / this.W * 2 - 1, (iy + ih - b * s * k) / this.H * 2 - 1, 0]); m.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); m.geometry.setIndex([0, 1, 2, 0, 2, 3]); }; quad(this.polyM[0], 13); quad(this.polyM[1], 5); quad(this.polyM[2], 0); this.polyM[2].material = this.comp;
    this.setc(cam, this.rtI, ix, iy, this.px * .8, 5, 1); const fa = this.flash.w; this.flash.w = 0; this.r.setViewport(0, 0, this.W, this.H); this.r.render(this.polyS, this.qc); this.flash.w = fa;
  }
}

export class Pool { // 인스턴스 묶음
  n = 0; A: Float32Array; R: Float32Array; S: Float32Array; m: THREE.Mesh; g: THREE.InstancedBufferGeometry;
  constructor(gfx: Gfx, name: string, public max: number, def: Record<string, any> = {}, cast = true, off = 0) { this.m = gfx.mesh(name, def, { inst: max, cast, off }); this.g = this.m.geometry as any; this.A = (this.g.attributes.iA as any).array; this.R = (this.g.attributes.iR as any).array; this.S = (this.g.attributes.iS as any).array; }
  begin() { this.n = 0; }
  put(x: number, y: number, z: number, s: number, yaw = 0, pitch = 0, roll = 0, w = 0, a = 0, b = 0, c = 0, d = 0) { if (this.n >= this.max) return; const i = this.n++ * 4; this.A[i] = x; this.A[i + 1] = y; this.A[i + 2] = z; this.A[i + 3] = s; this.R[i] = yaw; this.R[i + 1] = pitch; this.R[i + 2] = roll; this.R[i + 3] = w; this.S[i] = a; this.S[i + 1] = b; this.S[i + 2] = c; this.S[i + 3] = d; }
  end() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; for (const k of ['iA', 'iR', 'iS']) { const a = this.g.attributes[k] as THREE.InstancedBufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}

export async function load(base: string, onp: (f: number) => void, signal: AbortSignal): Promise<Assets> {
  const list = ['world.json', 'atlas.png', 'pigeon.png', 'layers.png', 'ground.png']; const got: Record<string, number> = {}; const sum = SIZES;
  const get = async (n: string): Promise<Blob> => { const r = await fetch(base + n, { signal }); if (!r.ok) throw new Error(n + ' ' + r.status); if (!r.body) return r.blob(); const rd = r.body.getReader(); const ch: BlobPart[] = []; let b = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value as any); b += value.byteLength; got[n] = b; onp(Math.min(.96, Object.values(got).reduce((x, y) => x + y, 0) / sum)); } return new Blob(ch); };
  const [J, ...im] = await Promise.all(list.map(get)); const D: Data & { mesh: string } = JSON.parse(await J.text()); const s64 = atob(D.mesh), u8 = new Uint8Array(s64.length); for (let i = 0; i < u8.length; i++) u8[i] = s64.charCodeAt(i); D.mesh = ''; // 정점 데이터는 압축해서 JSON 안에 담았다
  const bin = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const tx = async (b: Blob) => { const u = URL.createObjectURL(new Blob([b], { type: 'image/png' })); const i = new Image(); try { await new Promise((r, j) => { i.onload = r; i.onerror = j; i.src = u; }); } finally { URL.revokeObjectURL(u); } return i; }; const [a, p, l, g] = await Promise.all(im.map(tx));
  const T = (i: HTMLImageElement, an = 4) => { const t = new THREE.Texture(i); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = an; t.needsUpdate = true; return t; };
  const c = document.createElement('canvas'); c.width = 512; c.height = 2560; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(l, 0, 0); const lt = new THREE.DataArrayTexture(new Uint8Array(x.getImageData(0, 0, 512, 2560).data.buffer), 512, 512, 5); lt.format = THREE.RGBAFormat; lt.wrapS = lt.wrapT = THREE.RepeatWrapping; lt.generateMipmaps = true; lt.minFilter = THREE.LinearMipmapLinearFilter; lt.magFilter = THREE.LinearFilter; lt.anisotropy = 4; lt.needsUpdate = true; onp(1);
  return { D, bin, atlas: T(a), pig: T(p, 2), ground: T(g, 8), layers: lt };
}
