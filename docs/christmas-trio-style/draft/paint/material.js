import { curvature, occlusion } from './occlusion.js';
import { brushTile, paintOver, dataTex } from './strokes.js';

// ── 1. 목표 그림: 피부 텍스처 위에 화가의 색 구획·틈의 그늘·면의 명암을 얹는다 ───────────────
function uvBake(T, r, mesh, tex, W, zone) {
  const g = mesh.geometry, m = new T.ShaderMaterial({
    side: T.DoubleSide, depthTest: false, depthWrite: false, uniforms: { t: { value: tex }, zone: { value: zone } },
    vertexShader: 'attribute vec2 aoc;attribute float hd;varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;void main(){vh=hd;u=uv;P=position;N=normal;ac=aoc;gl_Position=vec4(uv.x*2.-1.,uv.y*2.-1.,0.,1.);}',
    fragmentShader: `varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;uniform float zone;
    float g(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-dot(d,d));}
    vec3 toS(vec3 c){return pow(c,vec3(1./2.2));}
    float st(float x,float k){float i=floor(x*k),f=fract(x*k);return (i+smoothstep(.32,.68,f))/k;}
    void main(){
      vec3 b=toS(texture2D(t,u).rgb);vec3 n=normalize(N);vec3 p=vec3(abs(P.x),P.yz);float ao=ac.x,cv=ac.y;
      float lip=smoothstep(.17,.32,b.r-b.g)*step(.5,zone);
      vec3 c=b;c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.08,.98,.93),.22);
      if(zone<.5){vec3 av=vec3(.885,.735,.640);c=max(av+(c-av)*vec3(1.5,2.3,2.2),0.);c*=mix(vec3(1.02,.80,.74),vec3(1.),smoothstep(.45,.95,ao));}
      c*=zone>.5?vec3(.96,.94,.92):vec3(.90,.875,.86);
      // 면의 명암(위 앞쪽 빛)을 세 단으로
      float d=dot(n,normalize(vec3(0.,.80,.60)))*.5+.5;float s=st(clamp(d*.82+ao*.18,0.,1.),3.6);
      c*=mix(vec3(.82,.69,.73),vec3(1.06,1.03,.99),smoothstep(.30,.86,s));
      if(zone>.5){
        c*=mix(vec3(1.),vec3(1.03,.80,.75),.62*g(p,vec3(.056,1.522,.112),vec3(.024,.013,.05)));      // 볼
        c*=mix(vec3(1.),vec3(1.02,.76,.70),.70*g(p,vec3(0.,1.514,.155),vec3(.016,.012,.03)));       // 코끝
        c*=mix(vec3(1.),vec3(.74,.56,.62),.80*g(p,vec3(.046,1.568,.115),vec3(.026,.011,.05)));      // 눈두덩
        c*=mix(vec3(1.),vec3(.86,.70,.75),.5*g(p,vec3(.040,1.538,.118),vec3(.022,.007,.04)));      // 눈 밑
        c*=mix(vec3(1.),vec3(.80,.80,.92),.55*(1.-smoothstep(1.44,1.475,p.y)));                     // 턱 아래·목은 차게
        c*=mix(vec3(1.),vec3(.92,.84,.86),.5*g(p,vec3(.066,1.488,.095),vec3(.014,.020,.05)));      // 광대 아래
        c*=mix(vec3(1.),vec3(1.05,1.02,.90),.6*g(p,vec3(0.,1.615,.13),vec3(.05,.022,.06)));         // 이마
        c*=mix(vec3(1.),vec3(1.0,.72,.66),.55*smoothstep(.088,.10,p.x)*smoothstep(1.49,1.51,p.y)*(1.-smoothstep(1.60,1.62,p.y)));
        c=mix(c,c*vec3(.86,.52,.55),lip*.9);
      }
      // 틈의 어두운 선과 모서리의 밝은 획
      c*=mix(vec3(.40,.19,.22),vec3(1.),smoothstep(.05,.62,ao));
      c=mix(c,vec3(.24,.085,.10),clamp(smoothstep(zone>.5?26.:12.,zone>.5?90.:60.,cv)*.75*smoothstep(1.412,1.42,p.y+(1.-zone)),0.,1.));
      c=mix(c,min(c*1.24+.05,vec3(1.)),clamp(smoothstep(14.,60.,-cv)*.55,0.,1.)*smoothstep(.35,.7,d));
      if(zone>.5){ // 그려 넣은 하이라이트
        float hl=.75*g(p,vec3(0.,1.522,.163),vec3(.0042,.0055,.012))+.42*g(p,vec3(0.,1.552,.150),vec3(.0034,.018,.02))+.34*g(p,vec3(.067,1.537,.118),vec3(.014,.0045,.03))+.55*lip*g(p,vec3(.004,1.474,.152),vec3(.013,.0032,.02))+.30*g(p,vec3(0.,1.436,.140),vec3(.008,.005,.02));
        c+=vec3(1.,.90,.80)*hl*.55;
      }
      if(zone>.5){float hr=1.-smoothstep(.0015,.0085,vh);c=mix(c,vec3(.12,.075,.085),hr*step(1.5,P.y));c=mix(c,vec3(.13,.05,.06),.75*smoothstep(.6,1.,g(p,vec3(.046,1.5485,.12),vec3(.024,.0028,.03))));}
      gl_FragColor=vec4(clamp(c,0.,1.),1.);}`
  });
  const q = new T.Mesh(g, m); q.frustumCulled = false; const s = new T.Scene(); s.add(q);
  const rt = new T.WebGLRenderTarget(W, W, { depthBuffer: false }), o = r.getRenderTarget(), cc = r.getClearColor(new T.Color()), ca = r.getClearAlpha(); r.setClearColor('#000', 0); r.setRenderTarget(rt); r.clear(); r.render(s, new T.Camera());
  const px = new Uint8Array(W * W * 4); r.readRenderTargetPixels(rt, 0, 0, W, W, px); r.setRenderTarget(o); r.setClearColor(cc, ca); rt.dispose();
  // 이음매 밖으로 색을 번지게 한다
  const mask = new Uint8Array(W * W); for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  let front = []; const own = mask.slice(); for (let i = 0; i < mask.length; i++) if (own[i]) front.push(i);
  for (let k = 0; k < 14; k++) { const nx = []; for (const i of front) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < own.length && !own[j]) { own[j] = 1; px[j * 4] = px[i * 4]; px[j * 4 + 1] = px[i * 4 + 1]; px[j * 4 + 2] = px[i * 4 + 2]; px[j * 4 + 3] = 255; nx.push(j); } front = nx; }
  let a = [0, 0, 0], n = 0; for (let i = 0; i < mask.length; i += 7) if (mask[i]) { a[0] += px[i * 4]; a[1] += px[i * 4 + 1]; a[2] += px[i * 4 + 2]; n++; } for (let i = 0; i < own.length; i++) if (!own[i]) { px[i * 4] = a[0] / n; px[i * 4 + 1] = a[1] / n; px[i * 4 + 2] = a[2] / n; px[i * 4 + 3] = 255; }
  return { px, mask: own };
}

// ── 2. 재질: 빛을 붓질의 면으로 끊고, 그늘과 윤곽에 색을 넣는다 ─────────────────────────────
const GLSL = {
  vary: 'varying vec3 vRP,vRN,vA0,vA1;varying vec2 vAc;',
};
export function paintMat(T, base, o, U) {
  const m = base;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { brush: U.brush, pScale: { value: o.scale ?? 7 }, pTilt: { value: o.tilt ?? 0.35 }, pJit: { value: o.jit ?? 0.16 }, pEdge: { value: o.edge ?? 0.16 }, pPlane: { value: o.plane ?? 0.85 }, pSpec: { value: o.spec ?? 0.3 }, pTerm: { value: new T.Color(...(o.term ?? [1.18, 0.86, 0.78])) }, pDark: { value: new T.Color(...(o.dark ?? [0.62, 0.5, 0.78])) }, pLite: { value: new T.Color(...(o.lite ?? [1.05, 1.0, 0.92])) }, pFill: { value: new T.Color(...(o.fill ?? [0.050, 0.046, 0.085])) }, pRim: { value: o.rim ?? 1 }, pDk: { value: o.dk ?? 0.62 }, pRj: { value: o.rj ?? 0.07 }, pMax: { value: o.max ?? 0.16 }, pWear: { value: o.wear ?? 0 }, rimA: U.rimA, rimB: U.rimB });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 aoc;${GLSL.vary}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRP=position;vRN=normal;vAc=aoc;')
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
#ifdef USE_SKINNING
vA0=normalize(normalMatrix*(skinMatrix*vec4(1.,0.,0.,0.)).xyz);vA1=normalize(normalMatrix*(skinMatrix*vec4(0.,1.,0.,0.)).xyz);
#else
vA0=normalize(normalMatrix*vec3(1.,0.,0.));vA1=normalize(normalMatrix*vec3(0.,1.,0.));
#endif`);
    let L = T.ShaderChunk.lights_physical_pars_fragment.replace(/float dotNL = saturate\( dot\( geometryNormal, directLight.direction \) \);\s*vec3 irradiance = dotNL \* directLight.color;/, `float rawNL = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( rawNL );
	float wN = rawNL + pJ * pEdge;
	float rampN = .34*smoothstep(-.03,.07,wN)+.34*smoothstep(.27,.37,wN)+.34*smoothstep(.62,.74,wN);
	float litN = mix( dotNL, rampN, pPlane );
	vec3 irradiance = litN * directLight.color * mix( vec3(1.), pTerm, (1.-smoothstep(.02,.42,wN))*smoothstep(-.06,.02,wN) );`);
    L = L.replace('reflectedLight.directSpecular += irradiance * BRDF_GGX', 'reflectedLight.directSpecular += pSpec * irradiance * BRDF_GGX');
    const hair = o.uvBrush ? `vec4 bz=texture2D(brush,vMapUv*vec2(${o.uvBrush[0].toFixed(2)},${o.uvBrush[1].toFixed(2)}));vec3 tl=vec3(bz.r*2.-1.,(bz.g*2.-1.)*.25,0.);pId=bz.b;pT=(vA0*tl.x+vA1*tl.y);` : `vec3 w=pow(abs(vRN),vec3(4.));w/=w.x+w.y+w.z;vec3 q=vRP*pScale;vec2 wb=vec2(sin(q.y*1.7+q.x),cos(q.x*1.3+q.z))*.05;
vec4 bx=texture2D(brush,q.zy+wb),by=texture2D(brush,q.xz+wb+.37),bz=texture2D(brush,q.xy+wb+.71);vec3 tx=vec3(0.,bx.g*2.-1.,bx.r*2.-1.),ty=vec3(by.r*2.-1.,0.,by.g*2.-1.),tz=vec3(bz.rg*2.-1.,0.);
vec3 tl=tx*w.x+ty*w.y+tz*w.z;pId=dot(vec3(bx.b,by.b,bz.b),w);vec3 A2=cross(vA0,vA1);pT=vA0*tl.x+vA1*tl.y+A2*tl.z;`;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL.vary}\nuniform sampler2D brush;uniform float pRj,pDk,pMax,pScale,pTilt,pJit,pEdge,pPlane,pSpec,pRim,pWear;uniform vec3 pTerm,pDark,pLite,pFill,rimA,rimB;float pJ=0.,pId=.5;vec3 pT=vec3(0.);`)
      .replace('#include <lights_physical_pars_fragment>', L)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{${hair}
pJ=pId-.5;normal=normalize(normal+pT*pTilt);
float j=1.+(pId-.5)*2.*pJit;diffuseColor.rgb*=j;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.gbr*vec3(1.6,1.,.9),max(0.,pId-.72)*pJit*.6);
${o.hollow ? 'if(!gl_FrontFacing)diffuseColor.rgb=vec3(0.);' : ''}${o.cavity ? `diffuseColor.rgb*=mix(vec3(.30,.16,.26),vec3(1.),smoothstep(.08,.85,vAc.x+pJ*.18));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.55,1.35,1.25)+.012,pWear*smoothstep(4.,30.,-vAc.y+pJ*10.));diffuseColor.rgb*=1.-.62*smoothstep(6.,34.,vAc.y+pJ*10.);` : ''}}`)
      .replace('#include <opaque_fragment>', `{vec3 al=max(diffuseColor.rgb,vec3(.004));float la=dot(al,vec3(.3,.59,.11));float Lr=dot(outgoingLight,vec3(.3,.59,.11))/max(la,.012);
float dk=1.-smoothstep(.04,pDk,Lr+pJ*.10);outgoingLight*=mix(pLite,pDark,dk);outgoingLight+=al*pFill*(.4+.6*vAc.x)*(1.-smoothstep(0.,max(.5,pDk*.95),Lr))*6.;
vec3 V=normalize(vViewPosition);float fz=1.-saturate(dot(normal,V));vec3 wn=inverseTransformDirection(normal,viewMatrix);
float edge=smoothstep(.56,.68,fz+pJ*pRj);outgoingLight+=pRim*edge*(.25+al*2.2)*(rimA*smoothstep(.15,.55,dot(wn,normalize(vec3(.55,.35,-.76)))+pJ*pRj)+rimB*smoothstep(.25,.6,dot(wn,normalize(vec3(-.7,.45,.2)))+pJ*pRj))*vAc.x;outgoingLight=min(outgoingLight,al*3.2+pMax);}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'paint' + JSON.stringify([o.uvBrush || 0, !!o.cavity, !!o.hollow]); m.needsUpdate = true; return m;
}

// ── 3. 눈: 흰자를 가라앉히고 홍채에 붓질과 반짝임을 그려 넣는다 ─────────────────────────────
function eyeTex(T, { iris = ['#1c0f0c', '#4d3020', '#8f6a44'] } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), cx = 462, cy = 555;
  const g = x.createRadialGradient(cx, cy, 90, cx, cy, 430); g.addColorStop(0, '#d9cdc2'); g.addColorStop(0.45, '#bfa9a1'); g.addColorStop(1, '#8a5f60'); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
  x.fillStyle = '#1a0c0b'; x.beginPath(); x.arc(cx, cy, 124, 0, 7); x.fill();
  let R = 11; const rn = () => (R = (R * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { const a = rn() * 6.283, r0 = 48 + rn() * 26, r1 = 78 + rn() * 36, lo = Math.max(0, Math.sin(a)); x.strokeStyle = rn() < 0.25 + lo * 0.5 ? iris[2] : rn() < 0.6 ? iris[1] : iris[0]; x.globalAlpha = 0.35 + rn() * 0.5; x.lineWidth = 3 + rn() * 8; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a + 0.06) * r1, cy + Math.sin(a + 0.06) * r1); x.stroke(); }
  x.globalAlpha = 1; x.fillStyle = '#070404'; x.beginPath(); x.arc(cx, cy, 52, 0, 7); x.fill();
  if (false) {} const e = document.createElement('canvas'); e.width = e.height = 1024; const y = e.getContext('2d'); y.fillStyle = '#000'; y.fillRect(0, 0, 1024, 1024); y.fillStyle = '#fff'; y.save(); y.translate(cx - 44, cy - 52); y.rotate(-0.5); y.beginPath(); y.ellipse(0, 0, 25, 17, 0, 0, 7); y.fill(); y.restore(); y.fillStyle = '#6d5a4c'; y.beginPath(); y.ellipse(cx + 48, cy + 50, 13, 8, -0.7, 0, 7); y.fill();
  const t = new T.CanvasTexture(c), u = new T.CanvasTexture(e); t.colorSpace = u.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = u.anisotropy = 4; return [t, u];
}

const skinned = (m, V) => { const P = m.geometry.attributes.position, n = P.count, o = new Float32Array(n * 3); m.updateMatrixWorld(true); for (let i = 0; i < n; i++) { V.fromBufferAttribute(P, i); m.applyBoneTransform(i, V); o[i * 3] = V.x; o[i * 3 + 1] = V.y; o[i * 3 + 2] = V.z; } return o; };

export async function paintPerson(show, idx, T, r, q) {
  const P = show.people[idx], all = []; P.root.traverse((m) => { if (m.isSkinnedMesh && m.name !== 'shadow') all.push(m); }); const log = (...a) => console.log('#', ...a); let t0 = performance.now();
  // 가려짐: 머리·손은 기본 자세로, 옷과 몸은 앉은 자세로 잰다
  const by0 = (n) => all.filter((m) => m.name === n);
  const HEAD = /^(head|eyes|cornea|lash|brow|mouth|gum|teeth|tongue|hairshell|bun|bunring|pin|babyhair|wisp|ear|hands)/;
  const V = new T.Vector3(), rest = [], pose = []; show.update(30);
  for (const m of all) {
    const g = m.geometry, N = g.attributes.normal; const nor = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < nor.length / 3; i++) { nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i); }
    if (HEAD.test(m.name)) rest.push({ m, geo: g, pos: g.attributes.position.array, nor, cast: !/cornea|eyes|lashes|browhair|babyhair/.test(m.name) });
    else { const pos = skinned(m, V), h = new T.BufferGeometry(); h.setAttribute('position', new T.BufferAttribute(pos, 3)); h.setIndex(g.index); h.computeVertexNormals(); pose.push({ m, geo: g, pos, nor: h.attributes.normal.array, cast: true }); }
  }
  occlusion(rest, T, r, { dirs: 40 }); occlusion(pose, T, r, { dirs: 40, bias: 0.006 }); log('ao', (performance.now() - t0) | 0); t0 = performance.now();
  for (const it of [...rest, ...pose]) { const c = curvature(it.geo, it.m.name === 'head' ? 2 : 4), n = c.length, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = it.ao[i]; a[i * 2 + 1] = c[i]; } it.geo.setAttribute('aoc', new T.BufferAttribute(a, 2)); }
  { // 이마선: 머리카락에서 가까운 피부는 뿌리 색으로 칠한다. 목의 겹침 부분은 그늘을 지운다
    const cell = 0.01, G = new Map(), key = (x, y, z) => ((x / cell | 0) + 50) * 1e6 + ((y / cell | 0)) * 1e3 + ((z / cell | 0) + 50);
    for (const m of all) if (m.name === 'hairshell') { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const k = key(A.getX(i), A.getY(i), A.getZ(i) + 0.5); (G.get(k) || G.set(k, []).get(k)).push(A.getX(i), A.getY(i), A.getZ(i)); } }
    for (const m of by0('body')) { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const y = A.getY(i), x = A.getX(i), z = A.getZ(i); if (y > 1.372 && Math.abs(x) < 0.075) { const w = Math.min(1, (y - 1.372) / 0.012) * 0.08; A.setX(i, x * (1 - w)); A.setZ(i, 0.016 + (z - 0.016) * (1 - w)); } } A.needsUpdate = true; }
    for (const m of all) if (/^(head|hands|body)$/.test(m.name)) { const A = m.geometry.attributes.position, h = new Float32Array(A.count).fill(1), ac = m.geometry.attributes.aoc; if (m.name === 'head') for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i), z = A.getZ(i); let d = 1; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const L = G.get(key(x + a * cell, y + b * cell, z + 0.5 + c * cell)); if (L) for (let q = 0; q < L.length; q += 3) d = Math.min(d, Math.hypot(L[q] - x, L[q + 1] - y, L[q + 2] - z)); } h[i] = d; if (y < 1.425) { const w = Math.min(1, (1.425 - y) / 0.02); ac.setX(i, Math.max(ac.getX(i), w)); ac.setY(i, ac.getY(i) * (1 - w)); } }
      if (m.name === 'body') for (let i = 0; i < A.count; i++) if (A.getY(i) > 1.33 && Math.abs(A.getX(i)) < 0.075) { const w = Math.min(1, (A.getY(i) - 1.33) / 0.03); ac.setX(i, Math.max(ac.getX(i), 0.9 * w)); ac.setY(i, ac.getY(i) * (1 - w)); }
      m.geometry.setAttribute('hd', new T.BufferAttribute(h, 1)); }
  }
  log('curv', (performance.now() - t0) | 0); t0 = performance.now();
  const U = { brush: { value: brushTile(T, r) }, rimA: { value: new T.Color(0.10, 0.20, 0.52) }, rimB: { value: new T.Color(0.50, 0.17, 0.10) } }; window.U = U;
  const by = (n) => all.filter((m) => m.name === n);
  // 피부
  const L = { head: [{ l: 74, w: 27, step: 20, jit: 0.06, hue: 0.05, tilt: 1, spread: 0.45 }, { l: 40, w: 13, step: 12, jit: 0.06, hue: 0.045, tilt: 0.8, spread: 0.3 }, { l: 15, w: 4.6, step: 5, jit: 0.05, hue: 0.03, tilt: 0.4, detail: 26, spread: 0.25 }, { l: 8, w: 2.4, step: 3, jit: 0.03, hue: 0.02, tilt: 0.2, detail: 60, spread: 0.15 }], hands: [{ l: 40, w: 15, step: 13, jit: 0.10, hue: 0.07 }, { l: 22, w: 7.5, step: 7, jit: 0.08, hue: 0.05, tilt: 0.7 }, { l: 11, w: 3.6, step: 4, jit: 0.04, hue: 0.02, tilt: 0.3, detail: 26, spread: 0.3 }], body: [{ l: 52, w: 18, step: 15, jit: 0.10, hue: 0.07 }, { l: 28, w: 9, step: 9, jit: 0.08, hue: 0.05, tilt: 0.7 }] };
  for (const n of ['head', 'hands', 'body']) for (const m of by(n)) {
    const W = 2048, b = uvBake(T, r, m, m.material.map, W, n === 'head' ? 1 : 0), p = paintOver(T, r, b.px, b.mask, W, W, L[n]);
    const mat = new T.MeshStandardMaterial({ map: dataTex(T, p.col, W, W, true), normalMap: dataTex(T, p.rel, W, W, false), normalScale: new T.Vector2(n === 'head' ? 0.13 : 0.24, n === 'head' ? 0.13 : 0.24), roughness: 0.5, envMapIntensity: 0.55 });
    m.material = paintMat(T, mat, { tilt: 0.03, jit: 0.02, edge: n === 'head' ? 0.07 : 0.14, scale: 6, spec: 0.35, rim: 0.42, plane: n === 'head' ? 0.42 : 0.7, term: [1.08, 0.90, 0.92], dark: [0.80, 0.70, 0.92], dk: 1.0, max: 0.10, fill: n === 'head' ? [0.125, 0.098, 0.118] : [0.062, 0.050, 0.080] }, U); log(n, p.count, (performance.now() - t0) | 0); t0 = performance.now();
  }
  const cloth = (m, color, o = {}) => { const mat = new T.MeshStandardMaterial({ color, roughness: 0.75, side: m.material.side, envMapIntensity: 0.4 }); m.material = paintMat(T, mat, { cavity: true, scale: 1.9, tilt: 0.20, jit: 0.13, edge: 0.20, wear: 0.4, spec: 0.25, term: [1.2, 0.7, 0.72], dark: [0.62, 0.42, 0.72], lite: [1.06, 0.98, 0.90], rim: 0.45, dk: 0.9, ...o }, U); };
  by('bodice').forEach((m) => cloth(m, '#7c141f')); by('skirt').forEach((m) => cloth(m, '#7c141f')); by('sash').forEach((m) => cloth(m, '#5b0a16', { scale: 3 })); by('bunring').forEach((m) => cloth(m, '#7c141f', { scale: 5 }));
  const hair = (m, uvb) => { const mat = new T.MeshStandardMaterial({ color: '#2a1f26', map: m.material.map, roughness: 0.42, side: T.DoubleSide, envMapIntensity: 0.6 }); m.material = paintMat(T, mat, { uvBrush: uvb, tilt: 0.30, jit: 0.42, edge: 0.22, spec: 0.9, plane: 0.6, term: [1.1, 0.9, 0.95], dark: [0.7, 0.62, 1.05], lite: [1.1, 0.96, 0.84], fill: [0.05, 0.05, 0.11], rim: 0.75, rj: 0.16, max: 0.20 }, U); };
  by('hairshell').forEach((m) => hair(m, [0.9, 0.22])); by('bun').forEach((m) => hair(m, [1.4, 0.5])); by('wisp').forEach((m) => hair(m, [1, 0.5]));
  // 눈·눈썹·속눈썹: 낱개 털 대신 붓으로 그은 덩어리
  const [et, ee] = eyeTex(T); by('eyes').forEach((m) => { m.material = paintMat(T, new T.MeshStandardMaterial({ map: et, side: T.DoubleSide, roughness: 0.6, envMapIntensity: 0.3 }), { tilt: 0, jit: 0, plane: 0.3, rim: 0, spec: 0.0, cavity: true, hollow: true }, U); });
  for (const m of by('eyes')) { // 홍채 중심과 크기를 텍스처 좌표에서 찾는다
    const A = m.geometry.attributes.position, uv = m.geometry.attributes.uv; const c = [0, 0, 0, 0]; let R = 0; const inI = (i, k) => Math.hypot(uv.getX(i) * 1024 - 462, (1 - uv.getY(i)) * 1024 - 555) < k, alt = (i, k) => Math.hypot(uv.getX(i) * 1024 - 462, uv.getY(i) * 1024 - 555) < k;
    let n1 = 0, n2 = 0; for (let i = 0; i < A.count; i++) { n1 += inI(i, 124); n2 += alt(i, 124); } const f = n1 >= n2 ? inI : alt; log('iris', n1, n2);
    for (let i = 0; i < A.count; i++) if (f(i, 130) && A.getX(i) > 0) { c[0] += A.getX(i); c[1] += A.getY(i); c[2] += A.getZ(i); c[3]++; } const C = c.slice(0, 3).map((v) => v / c[3]); for (let i = 0; i < A.count; i++) if (f(i, 124) && A.getX(i) > 0) R = Math.max(R, Math.hypot(A.getX(i) - C[0], A.getY(i) - C[1])); log('iris c', C.map((v) => v.toFixed(4)).join(), R.toFixed(4));
    for (const k of by('cornea')) k.material = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { C: { value: new T.Vector3(...C) }, R: { value: R } }, vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 q;void main(){q=position;vec3 objectNormal=normal;
#include <skinbase_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
}`, fragmentShader: `varying vec3 q;uniform vec3 C;uniform float R;void main(){if(q.z<C.z-.012)discard;vec2 d=vec2(q.x-sign(q.x)*C.x,q.y-C.y)/R;float p=1.-smoothstep(.40,.47,length(d));vec2 e=d-vec2(-.26,.40);e=mat2(.88,.47,-.47,.88)*e;float h=1.-smoothstep(.75,1.,length(e/vec2(.24,.15)));vec2 k=d-vec2(.36,-.34);float h2=.35*(1.-smoothstep(.6,1.,length(k/vec2(.13,.09))));float a=max(p,max(h,h2));if(a<.01)discard;vec3 c=mix(vec3(.004,.002,.002),vec3(.95,.86,.74),max(h,h2)/max(a,.01));gl_FragColor=vec4(c*mix(1.,.8,p),a);}` });
  } by('lashes').forEach((m) => (m.visible = false)); by('browhair').forEach((m) => (m.visible = false)); by('babyhair').forEach((m) => (m.visible = false));
  by('lash').forEach((m) => { m.material = new T.MeshStandardMaterial({ color: '#160a0c', roughness: 0.9, envMapIntensity: 0.2 }); }); by('brow').forEach((m) => { m.material = paintMat(T, new T.MeshStandardMaterial({ color: '#3a2422', roughness: 0.9, envMapIntensity: 0.2 }), { scale: 16, tilt: 0.3, jit: 0.4, rim: 0.2, spec: 0.1 }, U); });
  by('shoes').forEach((m) => { const c = m.geometry.attributes.cut; cloth(m, '#7a0c18', { scale: 8 }); if (c) { const ob = m.material.onBeforeCompile; m.material.onBeforeCompile = (s) => { ob(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float cut;varying float vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut=cut;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCut;').replace('#include <clipping_planes_fragment>', 'if(vCut<0.)discard;\n#include <clipping_planes_fragment>'); }; m.material.customProgramCacheKey = () => 'paintcut'; } });
  // 살짝 내려온 눈꺼풀
  const face = P.face; P.face = (b) => face({ ...b, closed: Math.min(1, (b.closed || 0) + (q.get('warp') ? 0.13 : 0.05)), browdown: (b.browdown || 0) * 0.4 });
}
