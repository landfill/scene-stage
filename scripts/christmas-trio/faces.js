// 얼굴·손·몸의 그림. 살색 위에 눈썹, 쌍꺼풀, 콧그늘, 입술, 볼, 손가락 사이의 그늘만 그린다.
// 메시를 텍스처 좌표로 펼쳐 놓고 기본 자세의 위치(P)와 법선(N), 가려진 정도(ac.x), 굴곡(ac.y)을 보고 칠한다.
import * as T from 'three';

function bakeUV(r, mesh, m, W) {
  const q = new T.Mesh(mesh.geometry, m); q.frustumCulled = false; const s = new T.Scene(); s.add(q); const rt = new T.WebGLRenderTarget(W, W); r.setClearColor('#000', 0); r.setRenderTarget(rt); r.clear(); r.render(s, new T.Camera());
  const px = new Uint8Array(W * W * 4); r.readRenderTargetPixels(rt, 0, 0, W, W, px); r.setRenderTarget(null); rt.dispose(); const own = new Uint8Array(W * W); let front = []; for (let i = 0; i < own.length; i++) if (px[i * 4 + 3] > 127) { own[i] = 1; front.push(i); }
  for (let k = 0; k < 14; k++) { const nx = []; for (const i of front) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < own.length && !own[j]) { own[j] = 1; for (let c = 0; c < 3; c++) px[j * 4 + c] = px[i * 4 + c]; nx.push(j); } front = nx; } for (let i = 0; i < own.length; i++) px[i * 4 + 3] = 255; return px;
}
/** Rain 뼈대(피아니스트, 썰매방울). zone: 1 얼굴, 0 손, -1 몸 */
export function rainPicture(r, mesh, tex, W, zone, bc, col, dy = 0) {
  const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: tex }, zone: { value: zone }, bc: { value: bc || new Array(10).fill(0) }, dy: { value: dy }, HL: { value: new T.Color(col.hairline || col.hair).convertLinearToSRGB() }, A: { value: new T.Color(col.skin).convertLinearToSRGB() }, B: { value: new T.Color(col.shade).convertLinearToSRGB() }, HC: { value: new T.Color(col.hair).convertLinearToSRGB() }, LC: { value: new T.Color(col.lip).convertLinearToSRGB() } },
    vertexShader: 'attribute vec2 aoc;attribute float hd;varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;void main(){vh=hd;u=uv;P=position;N=normal;ac=aoc;gl_Position=vec4(uv.x*2.-1.,uv.y*2.-1.,.9-1.8*clamp(aoc.x,0.,1.),1.);}',
    fragmentShader: `varying float vh;varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;uniform float zone,dy,bc[10];uniform vec3 A,B,HC,LC,HL;
float st(float t,float x){float w=max(fwidth(x)*.8,1e-5);return smoothstep(t-w,t+w,x);}
float el(vec3 p,vec2 c,vec2 r){return st(0.,1.-length((p.xy-c)/r));}
float browY(float x){float f=clamp((x-.006)/.0105,0.,8.999);int i=int(floor(f));float a=0.,b=0.;for(int k=0;k<10;k++){if(k==i)a=bc[k];if(k==i+1)b=bc[k];}return mix(a,b,fract(f));}
void main(){vec3 b=pow(texture2D(t,u).rgb,vec3(1./2.2)),n=normalize(N),p=vec3(abs(P.x),P.y+dy,P.z);vec3 c=A;const vec3 ln=vec3(.30,.13,.16);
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
  c=mix(c,HL,(1.-st(.0025,vh))*step(1.5,p.y));
 }else{c=mix(c,B,(1.-st(zone<-.5?.12:.42,ac.x)));vec3 nail=b;c=mix(c,mix(A,vec3(1.,.80,.76),.6),st(.045,(b.b-b.g)+.045)*0.);}
 gl_FragColor=vec4(c,1.);}` });
  return bakeUV(r, mesh, m, W);
}
/** Snow 뼈대(세 남자)의 얼굴. k: 눈·입·코·턱의 기준점 */
export function snowPicture(r, mesh, tex, W, C, k) {
  const col = (c) => new T.Color(c).convertLinearToSRGB();
  const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { t: { value: tex }, A: { value: col(C.skin) }, B: { value: col(C.shade) }, LC: { value: col(C.lip) }, HC: { value: col(C.brow) }, E: { value: new T.Vector3(...k.eye) }, er: { value: k.er }, my: { value: k.mouth }, nt: { value: new T.Vector3(...k.nose) }, ch: { value: k.chin }, blush: { value: k.blush } },
    vertexShader: 'attribute vec2 aoc;varying vec2 u;varying vec3 P,N;varying vec2 ac;void main(){u=uv;P=position;N=normal;ac=aoc;gl_Position=vec4(uv.x*2.-1.,uv.y*2.-1.,.9-1.8*clamp(aoc.x,0.,1.),1.);}',
    fragmentShader: `varying vec2 u;varying vec3 P,N;varying vec2 ac;uniform sampler2D t;uniform vec3 A,B,LC,HC,E,nt;uniform float er,my,ch,blush;
float st(float t,float x){float w=max(fwidth(x)*.8,1e-5);return smoothstep(t-w,t+w,x);}float el(vec3 p,vec2 c,vec2 r){return st(0.,1.-length((p.xy-c)/r));}
void main(){vec3 b=pow(texture2D(t,u).rgb,vec3(1./2.2)),n=normalize(N),p=vec3(abs(P.x),P.yz);vec3 c=A;const vec3 ln=vec3(.25,.11,.14);
 c=mix(c,mix(A,vec3(.93,.42,.36),.36),blush*el(p,vec2(E.x+.022,nt.y+.004),vec2(.017,.011))*step(.05,p.z));
 c=mix(c,mix(A,vec3(.93,.42,.36),.30),blush*el(p,vec2(0.,nt.y),vec2(.016,.012))*step(nt.z-.02,p.z));
 c=mix(c,B,(1.-st(ch-.004+1.6*p.x*p.x,p.y))*step(p.z,nt.z-.045));
 c=mix(c,B,st(.30,-n.y)*el(p,vec2(0.,nt.y-.012),vec2(.024,.012))*step(nt.z-.035,p.z));
 float box=step(p.x,.034)*step(my-.016,p.y)*step(p.y,my+.014)*step(nt.z-.055,p.z);float lip=st(.285,(b.r-b.g)/max(b.r,.01))*box;c=mix(c,mix(A,LC,.75)*mix(vec3(.80,.72,.76),vec3(1.),st(.0,n.y+.05)),lip);
 c=mix(c,ln,(1.-st(.34,ac.x))*box);
 float d=length(p-E)-er;float up=st(E.y-.002,p.y);c=mix(c,ln,(1.-st(.0030,abs(d)))*up*step(E.z-.01,p.z)*step(p.x,E.x+er+.004));       // 윗눈꺼풀 선
 c=mix(c,mix(A,ln,.55),(1.-st(.0012,abs(d)))*(1.-up)*step(E.z,p.z));
 {vec2 q=(p.xy-E.xy)/vec2(er*1.02,er*.80);float e=abs(length(q)-1.);c=mix(c,ln,(1.-smoothstep(.8,1.2,e/.035))*step(.55,q.y)*step(E.z,p.z)*.55);}
 c=mix(c,B,(1.-st(.50,ac.x))*step(p.z,.055)*step(E.x+.045,p.x)*step(my,p.y));
 gl_FragColor=vec4(c,1.);}` });
  return bakeUV(r, mesh, m, W);
}
