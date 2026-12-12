// 〈기억의 거리〉 인물 연구. 얼굴과 표정선은 같은 단면을 쓴다.
// 머리 좌표계에서 앞은 -Z, 조형 단위는 mm. 버퍼에 넣을 때만 m로 변환한다.
import * as T from 'three';
import { memoryHair } from './memory-hair';
import { portraitSkin, portraitEyes } from './memory-palette';

type Resources = (T.Material | T.BufferGeometry)[];
type Point = [number, number, number];
type Section = [number, number, number, number];
const { lerp, smoothstep: ss, clamp } = T.MathUtils;
const gauss = (x: number, width: number) => Math.exp(-x*x / (width*width));
const PI = Math.PI;

// 높이, 반폭, 정면 깊이, 뒤통수 깊이. 턱에서 목으로 넘어가는 면을 앞으로 당긴다.
const sections: Section[] = [
  [-107, 0.1, 67, -66], [-103, 17, 79, -53], [-96, 30, 84, -34],
  [-84, 44, 85, -3], [-70, 56, 84, 24], [-58, 62, 88.5, 50],
  [-36, 67, 88, 78], [-19, 73, 87, 90], [-7, 76, 88, 94],
  [10, 75, 87, 94], [25, 74, 89, 91], [51, 68, 80, 82],
  [74, 55, 64, 65], [92, 34, 40, 42], [103, 0.1, 1, 1],
];
function section(y: number) {
  let i = 0;
  while (i < sections.length - 2 && sections[i + 1][0] < y) i++;
  const a = sections[Math.max(i - 1, 0)], b = sections[i], c = sections[i + 1], d = sections[Math.min(i + 2, sections.length - 1)];
  const h = c[0] - b[0], t = clamp((y - b[0])/h, 0, 1);
  const at = (k: number) => lerp(b[k], c[k], t*t*(3-2*t)) + h*t*(1-t) *
    ((1-t)*(c[k]-a[k])/(c[0]-a[0]) - t*(d[k]-b[k])/(d[0]-b[0]));
  return [at(1), at(2), at(3)];
}

function sculpt(variant: number) {
  const bold = variant === 2 ? 1 : variant === 1 ? -1 : 0;
  const width = (y: number) => section(y)[0] * (1 + bold * 0.085 * ss(-y, 20, 72));
  const depth = (x: number, y: number) => {
    const [, front, back] = section(y);
    const a = Math.abs(x), u = Math.min(1, a / width(y));
    const z = Math.sqrt(1-u*u);
    const G = (cx: number, cy: number, w: number, h: number) => gauss(a-cx,w) * gauss(y-cy,h);
    // 눈확·눈썹뼈, 관자놀이, 광대의 앞면과 볼 아래로 떨어지는 면
    const orbital = -5.1 * G(30, 6, 20, 12) + 3.5 * G(25, 22, 24, 10) - 3 * G(62, 15, 10, 24);
    const cheek = 5.6 * G(41, -16, 23, 17) - (2.4 + 1.2*bold)*G(45, -45, 18, 23);
    // 콧등의 가늘고 긴 면, 코끝과 콧방울을 분리한다.
    const bridge = (13.5 + bold*1.4) * gauss(a, 9.5 + ss(y, 3, 24)*5) * gauss(y+14, 26)
      * (1-ss(-y, 22, 38));
    const nose = (10.2 + bold) * G(0, -21, 10.7, 9.8) + 7.3 * G(11, -26, 5.8, 5.7) - 1.7*G(7, -32, 4, 2.7);
    const mouth = 4.9*G(0, -51, 25, 16) - 1.8*G(0,-40,3,6) - 1.4*G(0,-67,21,7) + 3.4*G(0,-85,25,14);
    const plane = z * (1 + (0.17 + 0.085*ss(-y, 20, 85))*u*u);
    return (front-back)/2 + (front+back)*plane/2 + (orbital+cheek+bridge+nose+mouth)*(1-ss(u,0.8,1));
  };
  return { width, depth };
}

type Sculpt = ReturnType<typeof sculpt>;

// 강주·이완·호흡의 변위를 얼굴, 먹선, 윤곽선에 함께 적용한다.
function muscle(x: number, y: number, effort: number, release: number, breath: number) {
  const cheek = gauss(Math.abs(x)-37,22)*gauss(y+21,21);
  const jaw = ss(-y,42,90);
  const brow = gauss(x,24)*gauss(y-22,11);
  return [
    x*(0.015*effort*jaw - 0.011*breath*jaw),
    cheek*(2.7*release+0.72*effort) + jaw*(1.25*effort-2.9*breath-0.75*release) + brow*(2.1*breath-1.9*effort),
    cheek*(2.4*release+0.8*effort)+jaw*(1.7*effort-1.8*breath)+brow*1.6*effort,
  ];
}

function skull(shape: Sculpt, high: boolean) {
  const pos: number[] = [], idx: number[] = [];
  const n = high ? 68 : 48, rows = high ? 64 : 46;
  for (let j = 0; j <= rows; j++) {
    const y = -107 + 210*j/rows;
    const [, f, back] = section(y);
    for (let i = 0; i < n; i++) {
      // 코와 입을 지나는 정점 밀도를 뒤통수보다 높인다.
      const a = i*2*PI/n, angle = a - 0.55 * Math.sin(a);
      const x = shape.width(y)*Math.sin(angle), z = Math.cos(angle);
      const d = z >= 0 ? shape.depth(x,y) : (f-back)/2 + (f+back)*z/2;
      pos.push(x/1000, y/1000, -d/1000);
      if (j) {
        const b = (j-1)*n+i, c = (j-1)*n+(i+1)%n;
        idx.push(b,b+n,c,c,b+n,c+n);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const weights = [[1,0,0],[0,1,0],[0,0,1]];
  g.morphTargetsRelative = true;
  g.morphAttributes.position = weights.map(([e,r,b]) => {
    const delta: number[] = [];
    for (let i=0; i<pos.length; i+=3) {
      const [dx,dy,dz] = muscle(pos[i]*1000,pos[i+1]*1000,e,r,b);
      const k = ss(-pos[i+2],0.001,0.063)/1000;
      delta.push(dx*k,dy*k,-dz*k);
    }
    return new T.Float32BufferAttribute(delta,3);
  });
  return g;
}

// 굵기와 끝이 다른 붓질을 실제 표면 위의 리본으로 만든다.
// 시야 방향에서 떠 보이지 않도록 각 정점의 깊이를 단면에서 다시 찾는다.
function features(shape: Sculpt, variant: number, effort: number, release: number, breath: number, blink: number) {
  const eyes: number[] = [], uv: number[] = [], eyesIdx: number[] = [];
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const ink = new T.Color('#180e21'), sepia = new T.Color('#652937');
  const reflected = new T.Color('#ef9462'), shine = new T.Color('#ffce84').multiplyScalar(2.2);
  const point = (x: number, y: number, raise: number): Point => {
    const [dx,dy,dz] = muscle(x,y,effort,release,breath);
    return [(x+dx)/1000,(y+dy)/1000,-(shape.depth(x,y)+raise+dz)/1000];
  };
  type Brush = (t: number, edge: number) => Point;
  const ribbon = (count: number, color: T.Color, path: Brush, rows=1) => {
    for (let i=0; i<=count; i++) {
      for (let j=0; j<=rows; j++) {
        const k = pos.length/3, a=k-1-rows;
        pos.push(...path(i/count,2*j/rows-1));
        col.push(color.r,color.g,color.b);
        if (j && i) idx.push(a-1,a,k,k,k-1,a-1);
      }
    }
  };
  function stroke(color: T.Color, weight: number, raise: number, ...path: [number,number][]) {
    const line = new T.CatmullRomCurve3(path.map(([x,y])=>new T.Vector3(x,y,0)));
    ribbon(path.length*4,color,(s,e)=>{
      const pt = line.getPoint(s), dir = line.getTangent(s);
      const w = e*weight*Math.pow(Math.sin(PI*s),.62);
      return point(pt.x-dir.y*w,pt.y+dir.x*w,raise);
    });
  }
  for (const side of [-1,1]) {
    const stretch = variant === 1 ? 1.12 : variant === 2 ? .92 : 1;
    const tilt = (variant === 2 ? 4 : 2) + .85*effort + side*.48;
    const eye = (t: number, v: number, offset: number, lift: number) => {
      const arch = Math.sin(PI*t), x = side*(12.8+36.4*t);
      const baseline = 5.1 + tilt*(t-.5) + 1.15*release*arch;
      const height = 10.5*stretch*(1-.18*effort-.16*release+.065*breath);
      const low = baseline - 5.7*arch*(1.2-.4*t);
      const shut = baseline - 2.9*arch;
      const high = low + height*Math.pow(arch,.79)*(1.17-.34*t);
      const y = lerp(lerp(low,high,v),shut,blink) + offset;
      const cornea = arch*(1.45+1.65*Math.sin(PI*v)*(1-blink));
      return point(x,y,cornea+lift);
    };
    const columns = 34, rows = 9;
    for (let i=0; i<=columns; i++) {
      for (let j=0; j<=rows; j++) {
        const k = eyes.length/3, t = i/columns, v = j/rows;
        eyes.push(...eye(t,v,0,.68));
        uv.push(t,v);
        if(i && j) eyesIdx.push(k-rows-2,k-1,k,k-rows-2,k,k-rows-1);
      }
    }
    ribbon(columns,ink,(s,e)=>eye(s,1,e*(.28+1.46*Math.sin(PI*s)*(.5+s)),1.27));
    ribbon(columns,ink,(s,e)=>eye(s,0,e*.49*Math.pow(Math.sin(PI*s),.55),.97));
    ribbon(columns,sepia,(s,e)=>eye(s,1,2.5 + (2.4+e*.51)*Math.sin(PI*s)+1.2*blink,.55));
    ribbon(columns,reflected,(s,e)=>eye(s,0,-1.2-e*.45*Math.sin(PI*s),.50));
    const focus = effort*3.5 - breath*3.25 - release*2.65;
    const crest = (variant===2 ? 3.4 : 1.7)+.9*side+.4*release;
    ribbon(32,ink,(s,e)=>{
      const thickness = (variant===2 ? 4.5 : 3.8)*Math.pow(Math.sin(PI*s),.42)*(1.5-1.05*s);
      const x = 9.5-1.3*effort+46*s - e*thickness*.24;
      const y = 18.5+crest + 7*s - 11*ss(s,.61,1)*.62 - focus*(1-s) + e*thickness;
      return point(side*x,y,1.40);
    },4);
    const S = (color:T.Color, w:number, ...pts:[number,number][]) =>
      stroke(color,w,.66,...pts.map(([x,y]):[number,number]=>[x*side,y]));
    S(ink,.45,[12,19+crest-focus],[20,24+crest-focus*.55],[31,26+crest]);
    S(ink,.73,[46,6.5],[50,8],[53,11]);
    S(sepia,.47,[29,-3+release],[41,-2+release],[48,1]);
    S(sepia,.45,[47,-3],[52,-1]);
    // 광대선과 건조한 펜촉 자국
    for (let j=0;j<4;j++) S(sepia,.37,[40+j*2.6,-10+j*.6],[44+j*2.35,-7+j*.45]);
    S(reflected,.63,[33,-10],[38,-8],[43,-7.7]);
    S(ink,1.15,[3,-31],[7,-29],[10.8,-29],[13,-30.3]);
    S(sepia,.49,[14,-29],[16,-26],[14,-21]);
    S(sepia,.64,[22,-52+5*release],[24,-51+5*release],[26,-52.5+5*release]);
  }
  stroke(ink,.74,.7,[-7,11],[-6,-4],[-8,-15],[-9,-19]);
  stroke(shine,1.15,.84,[2,4],[2.5,-5],[2,-13]);
  stroke(shine,1.38,.95,[-1,-21],[3,-20],[6,-21]);
  stroke(sepia,.83,.81,[-4,-31.5],[0,-33],[3,-32]);
  stroke(sepia,.57,.74,[-2,-35],[-2,-39]);
  // 큐피드 활, 호흡에 따라 벌어지는 입술, 두 입꼬리의 시차
  const lip = (s: number, row: number) => {
    const x = s*2-1, m = Math.pow(1-x*x,.74), a = Math.abs(x);
    const seam = -52.8 + (4.6*release-1.9*effort+1.2)*x*x + 1.1*x - .42*Math.cos(PI*x*2);
    const gap = .86+1.84*breath-.22*effort;
    const levels = [4.3+1.45*gauss(a-.28,.17), gap, -gap,-gap-3.2,-gap-5.1];
    return point(x*(25.7+2.1*release-.8*effort),seam+levels[row]*m, .78+[.5,3.1,2.8,3,.3][row]*m);
  };
  const lipColors = ['#823636','#25101c','#bc5a42','#9c463b'];
  lipColors.forEach((color,i)=>ribbon(36,new T.Color(color),(s,e)=>lip(s,i+(e>0?0:1))));
  stroke(reflected,.75,4,[-2,-55.4-breath],[4,-55-breath],[8,-55.5-breath]);
  stroke(sepia,1.14,.8,[-10,-64],[-3,-65.7],[7,-65],[11,-64]);
  return { pos, col, idx, eyes, uv, eyesIdx };
}

// 귀바퀴의 나선과 귓바퀴 안쪽의 오목한 그늘.
function ears(head: T.Group, out: T.BufferGeometry[], free: Resources) {
  const xyz:number[] = [], rgb:number[] = [], triangles:number[] = [];
  for (const s of [-1,1]) {
    // 귀 윗부분은 바깥으로 벌어지고 귓불은 턱 쪽으로 들어간다.
    const vertex = (u:number,v:number,offset:number,color:T.Color) => {
      const x=75+.26*u+.11*v+7.8*Math.sqrt(Math.max(0,1-(u/16)**2-(v/27)**2));
      xyz.push(s*(x+offset)*.001,(v-9)*.001,(6+u+.24*v)*.001);
      rgb.push(color.r,color.g,color.b);
    };
    const segments=30, rings=7;
    for(let j=0;j<=rings;j++) {
      const r=j/rings;
      for(let i=0;i<=segments;i++) {
        const angle=i*PI*2/segments,a=Math.sin(angle),b=Math.cos(angle);
        const k=xyz.length/3;
        const u=r*b*(13+2.5*a), v=r*a*26;
        const c=new T.Color('#ae5942').lerp(new T.Color('#fdad6f'),ss(v+u*.4,-18,26));
        vertex(u,v,0,c);
        if(i&&j){
          const q=k-segments-1;
          triangles.push(k-1,k,q,q,q-1,k-1);
        }
      }
    }
    // 귓바퀴의 갈라지는 주름은 앞뒤로 서로 다른 굵기의 붓질을 쓴다.
    const curve=(color:string,w:number,lift:number,...points:[number,number][])=>{
      const c=new T.Color(color);
      const path=new T.CatmullRomCurve3(points.map(([x,y])=>new T.Vector3(x,y,0)));
      for(let j=0;j<=24;j++){
        const t=j/24,k=xyz.length/3;
        const pt=path.getPoint(t),dir=path.getTangent(t);
        const width=w*Math.pow(Math.sin(t*PI),.57);
        for(const e of [-1,1])vertex(pt.x+e*dir.y*width,pt.y-e*dir.x*width,lift,c);
        if(j)triangles.push(k-2,k-1,k,k,k-1,k+1);
      }
    };
    curve('#77323d',4.7,1,[-6,3],[0,5],[-1,0],[-1,-7],[-4,-12]);
    curve('#542038',1.36,1.25,[-10,6],[-8,12],[-2,17],[6,16],[9,11],[8,4]);
    curve('#612233',1.05,1.6,[1,13],[5,6],[5,1],[1,-6],[2,-10]);
    curve('#ed9259',1.22,1.85,[-7,10],[-1,9],[3,5],[3,1],[2,-2]);
    curve('#43192b',1.4,2,[-8,-4],[-4,-2],[-5,-6],[-3,-10]);
    curve('#ffcc87',.95,1.6,[-7,17],[0,21],[5,19]);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  const m=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const ears = new T.Mesh(g,m);
  ears.userData.noShadow = true;
  head.add(ears);
  free.push(g,m);
  for (const s of [-1,1]) {
    const ellipsoid = new T.SphereGeometry(1,12,14).scale(.009,.024,.014).rotateY(.44*s).translate(.076*s,-.009,.006);
    out.push(ellipsoid.toNonIndexed().deleteAttribute('uv'));
    ellipsoid.dispose();
  }
}

export function memoryPortrait(head:T.Group,high:boolean,out:T.BufferGeometry[],outline:T.Material,free:Resources,variant:number) {
  const shape=sculpt(variant);
  const face=new T.Mesh(skull(shape,high),portraitSkin(variant));
  face.name='pianist-face';
  face.castShadow=true;
  const silhouette=new T.Mesh(face.geometry,outline);
  silhouette.userData.noShadow=true;
  silhouette.morphTargetInfluences=face.morphTargetInfluences;
  head.add(face,silhouette);
  free.push(face.material,face.geometry);
  ears(head,out,free);
  memoryHair(head,high,out,free,variant);
  const neutral=features(shape,variant,0,0,0,0);
  const poses = [
    features(shape,variant,1,0,0,0), features(shape,variant,0,1,0,0),
    features(shape,variant,0,0,1,0), features(shape,variant,0,0,0,1),
    features(shape,variant,1,0,0,1), features(shape,variant,0,1,0,1), features(shape,variant,0,0,1,1),
  ];
  const eyes=new T.Mesh(new T.BufferGeometry(),portraitEyes(variant));
  const detail=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  detail.name='pianist-expression';
  eyes.name='pianist-eyes';
  eyes.userData.noShadow=detail.userData.noShadow=true;
  const bind=(geo:T.BufferGeometry,key:'pos'|'eyes')=>{
    const base=neutral[key];
    const attr=new T.Float32BufferAttribute(base,3).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position',attr);
    geo.computeBoundingSphere();
    const [e,r,b,c,ce,cr,cb]=poses.map(v=>Float32Array.from(v[key],(x,i)=>x-base[i]));
    return (effort:number,release:number,breath:number,blink:number)=>{
      for (let i=0;i<base.length;i++) {
        const open = effort*e[i]+release*r[i]+breath*b[i];
        const closed = blink ? c[i]+effort*(ce[i]-c[i])+release*(cr[i]-c[i])+breath*(cb[i]-c[i]) : 0;
        attr.array[i]=base[i]+lerp(open,closed,blink);
      }
      attr.needsUpdate=true;
    };
  };
  const animateEyes=bind(eyes.geometry,'eyes'),animateInk=bind(detail.geometry,'pos');
  eyes.geometry.setAttribute('uv',new T.Float32BufferAttribute(neutral.uv,2));
  eyes.geometry.setIndex(neutral.eyesIdx);
  detail.geometry.setAttribute('color',new T.Float32BufferAttribute(neutral.col,3));
  detail.geometry.setIndex(neutral.idx);
  head.add(detail,eyes);
  free.push(eyes.geometry,eyes.material,detail.geometry,detail.material);
  let lastBlink=-1,lastEffort=-1,lastRelease=-1,lastBreath=-1;
  return (blink:number,effort:number,release:number,breath:number,look=0,focus=0)=>{
    eyes.material.uniforms.gaze.value.set(clamp(look*16,-3.8,3.8),-.85 - 2.08*focus + 1.1*breath);
    if (lastBlink===blink && lastEffort===effort && lastRelease===release && lastBreath===breath) return;
    lastBlink=blink;lastEffort=effort;lastRelease=release;lastBreath=breath;
    const mix=face.morphTargetInfluences!;
    mix[0]=effort;mix[1]=release;mix[2]=breath;
    animateInk(effort,release,breath,blink);
    animateEyes(effort,release,breath,blink);
  };
}
