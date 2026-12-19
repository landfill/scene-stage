// 곡마다 다른 연주자. 얼굴과 표정선은 같은 단면을 쓴다.
// 머리 좌표계에서 앞은 -Z, 조형 단위는 mm. 버퍼에 넣을 때만 m로 변환한다.
import * as T from 'three';
import { recitalHair } from './recital-hair';
import { waltzHair } from './waltz-hair';
import { corridorHair } from './corridor-hair';
import { memoryHair } from './memory-hair';
import { portraitSkin, portraitEyes, portraitOutline } from './memory-palette';

export type Portrait = 0 | 1 | 2 | 'corridor' | 'waltz' | 'lamp' | 'bells' | 'letter' | 'window' | 'valse';

type Resources = (T.Material | T.BufferGeometry)[];
type Point = [number, number, number];
type Section = [number, number, number, number];
const { lerp, smoothstep: ss, clamp } = T.MathUtils;
const gauss = (x: number, width: number) => Math.exp(-x*x / (width*width));
const PI = Math.PI;

// 높이, 반폭, 정면 깊이, 뒤통수 깊이. 턱에서 목으로 넘어가는 면을 앞으로 당긴다.
const sections: Section[] = [
  [-107, 0.1, 68, -67], [-104, 12, 79, -54], [-96, 23, 86, -34],
  [-84, 36, 86, -3], [-70, 47, 85, 24], [-58, 54, 88.5, 50],
  [-36, 62, 88, 78], [-19, 69, 87, 90], [-7, 73, 88, 94],
  [10, 74, 87, 94], [25, 74, 89, 91], [51, 68, 80, 82],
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

function sculpt(variant: Portrait) {
  const bold = variant === 2 ? 1 : variant === 1 ? -1 : 0;
  const corridor = variant === 'corridor';
  const woman = variant === 'waltz' || variant === 'window' || variant === 'lamp' || variant === 'valse';
  const chinLift = variant === 'valse' ? 20.8 : variant === 'waltz' ? 22 : variant === 'lamp' ? 19.5 : variant === 'window' ? 23 : variant === 'bells' ? 4 : 7;
  // 입과 턱을 같은 단면 좌표로 옮기고 귀 뒤와 두개골은 유지한다.
  const height = (y: number) => y + chinLift * (.20 * ss(-y,24,54) + .80 * Math.pow(ss(-y,52,112),.74));
  const taper = (y: number) => 1 - .038 * ss(-y, 16, 58) * (1-.86*ss(-y, 68, 104));
  // 관자놀이와 턱 끝의 폭을 달리한다. 귀 뒤와 목이 만나는 부분은 유지한다.
  const originalWidth = (y: number, radius: number) => radius * taper(y) * (corridor
    ? 1 + .03 * ss(y, -58, -16) + .105 * ss(-y, 50, 90)
    : variant === 'bells' ? 1 + .016 * ss(y, -48, -10) + .11 * ss(-y, 54, 90)
    : variant === 'letter' ? 1 - .066 * ss(-y, 45, 89)
    : variant === 'lamp' ? 1 - .03 * ss(y, -36, -5)
    : variant === 'waltz' ? 1 - .027 * ss(y, -38, -10)
    // 〈접어 둔 무도회〉: 광대는 조금 세우고 관자놀이는 좁힌다
    : variant === 'valse' ? 1 - .036 * ss(y, -2, 30) + .012 * ss(-y, 14, 40)
    : 1 + bold * 0.055 * ss(-y, 20, 72));
  // 턱을 올린 뒤의 실제 높이로 볼에서 턱까지 한 번에 잇는다.
  const chinDepth = -height(-107);
  const cheekRadius = originalWidth(0, section(0)[0]);
  const curve = variant === 'valse' ? .388 : variant === 'window' ? .405 : variant === 'waltz' ? .37 : variant === 'lamp' ? .34
    : corridor ? .171 : variant === 'bells' ? .158 : variant === 'letter' ? .32 : .255;
  const width = (y: number, base: number) => {
    if (y >= 0) return base;
    const t = woman ? -height(y)/chinDepth : -y/107;
    const t2 = t*t;
    const oval = cheekRadius * Math.sqrt(Math.max(0, 1-t2)) * (1-curve*t2);
    // 여성은 턱끝까지 한 곡선으로 잇고 남성은 아래턱의 고유한 폭과 각을 남긴다.
    if (woman) return lerp(base, Math.max(.1, oval), ss(-y,0,16));
    return lerp(base, oval*taper(y), ss(-y,0,16)*(1-ss(-y,52,80)));
  };
  const depth = (x: number, y: number, row = section(y), halfWidth = width(y, originalWidth(y, row[0]))) => {
    const [, front, back] = row;
    const a = Math.abs(x), u = Math.min(1, a / halfWidth);
    const z = Math.sqrt(1-u*u);
    const G = (cx: number, cy: number, w: number, h: number) => gauss(a-cx,w) * gauss(y-cy,h);
    // 눈확·눈썹뼈, 관자놀이, 광대의 앞면과 볼 아래로 떨어지는 면
    const orbital = -3.5 * G(30, 6, 23, 14) + 1.8 * G(25, 22, 26, 10) - 3 * G(62, 15, 10, 24);
    const cheek = woman ? 3.0 * G(39, -22, 25, 26) + 1.05 * G(39, -41, 20, 21)
      : 3.55 * G(39, -20, 24, 24) + (1.75 + .3*bold)*G(38, -39, 21, 18);
    // 콧등의 가늘고 긴 면, 코끝과 콧방울을 분리한다.
    const bridge = (11.9 + bold) * gauss(a, 9.9 + ss(y, 3, 24)*5) * gauss(y+12, 28)
      * (1-ss(-y, 18, 37));
    const nose = (6.1 + bold) * G(0, -18.6, 11.25, 11.9) + 5.1 * G(10, -24.3, 6, 5.9) - 1.1*G(7, -31, 4, 3.6);
    const mouth = 3.7*G(0, -50, 24, 17) - 1.1*G(0,-39,3,6) - .85*G(0,-65,21,7) + 2.4*G(0,-83,25,14);
    const profile = corridor
      ? 1.85*G(42,-15,24,21) + 2.9*G(12,-24,6,6) + 2.3*G(0,-49,25,13) + 2.2*G(0,-84,22,12)
      : variant === 'bells' ? 2.8*G(0,-15,13,28) + 2*G(0,-82,23,17) + 2.1*G(35,-13,22,16) - .45*G(45,-44,19,20)
      : variant === 'letter' ? 1.45*G(0,-9,11,27) + 2.1*G(42,-21,26,22) - 1.7*G(0,-81,22,22)
      : variant === 'lamp' ? 1.5*G(40,-19,24,21) - 2.6*G(0,-14,12,27) - 1.5*G(11,-25,6,6) - 1.3*G(0,-50,25,12)
      : variant === 'window' ? 3.4*G(37,-25,23,22) - 5.6*G(0,-13,13,28) - 1.6*G(11,-26,7,6) - 3*G(0,-80,19,19)
      : variant === 'waltz' ? 2.6*G(37,-22,25,19) - 4.1*G(0,-12,13,26) - 1.9*G(11,-25,6,6) - 2.2*G(0,-50,24,14) + 1.3*G(0,-78,19,18)
      : variant === 'valse' ? 3.1*G(40,-17,23,18) - 4.6*G(0,-13,13,27) - 1.7*G(11,-25,6,6) - 1.6*G(0,-50,24,13) - 1.4*G(0,-81,20,17)
      : 0;
    // 입술 아래의 옴폭한 부분은 정중앙에 두고, 그 양옆을 턱으로 부드럽게 잇는다.
    const lowerCheek = woman ? (variant === 'window' ? 4.8 : variant === 'valse' ? 4.2 : 3.6) * G(25,-74,16,14) : 2.7 * G(25,-71,15,14);
    const chin = (woman ? -6.6 : -2.6) * G(0,-86,40,18) + lowerCheek;
    const plane = z * (1 + (0.16 + 0.04*ss(-y, 20, 85))*u*u);
    return (front-back)/2 + (front+back)*plane/2 + (orbital+cheek+bridge+nose+mouth+profile+chin)*(1-ss(u,0.8,1));
  };
  return { width, depth, height, taper, woman, originalWidth };
}

type Sculpt = ReturnType<typeof sculpt>;

// 강주·이완·호흡의 변위를 얼굴, 먹선, 윤곽선에 함께 적용한다.
function muscle(x: number, y: number, effort: number, release: number, breath: number) {
  const cheek = gauss(Math.abs(x)-37,22)*gauss(y+21,21);
  const jaw = ss(-y,42,90);
  const brow = gauss(x,24)*gauss(y-22,11);
  return [
    x*(0.015*effort*jaw - 0.011*breath*jaw),
    cheek*(2.7*release+0.72*effort) + jaw*(1.25*effort-2.9*breath-0.75*release) + brow*(2.1*breath-.9*effort),
    cheek*(2.4*release+0.8*effort)+jaw*(1.7*effort-1.8*breath)+brow*1.6*effort,
  ];
}

function skull(shape: Sculpt, high: boolean) {
  const pos: number[] = [], idx: number[] = [];
  const n = high ? 68 : 48, rows = high ? 64 : 46;
  for (let j = 0; j <= rows; j++) {
    // 아래쪽 몇 단의 간격만 조밀하게 해 턱끝에서 두 직선이 만나지 않도록 한다.
    const h = 210*j/rows, r = Math.min(h/22, 1);
    const y = -107 + h*r*(2-r);
    const row = section(y), [radius, f, back] = row;
    const base = shape.originalWidth(y, radius), halfWidth = shape.width(y, base);
    const raised = shape.height(y), taper = shape.taper(y);
    // 턱 아래로 갈수록 볼 보정 범위를 앞쪽으로 좁혀 귀 뒤와 목의 연결을 유지한다.
    const cheekStart = lerp(-57, -14, ss(-y, 36, 54));
    for (let i = 0; i < n; i++) {
      // 코와 입을 지나는 정점 밀도를 뒤통수보다 높인다.
      const a = i*2*PI/n, angle = a - 0.55 * Math.sin(a);
      const sin = Math.sin(angle), x = halfWidth*sin, z = Math.cos(angle);
      const d = z >= 0 ? shape.depth(x,y,row,halfWidth) : (f-back)/2 + (f+back)*z/2;
      const lift = shape.woman ? 1 : ss(d, 3, 64);
      const side = shape.woman ? x : lerp(base*sin, x, ss(d, cheekStart, 8));
      pos.push(lerp(side/taper,side,lift)/1000,lerp(y,raised,lift)/1000,-d/1000);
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
function features(shape: Sculpt, variant: Portrait, effort: number, release: number, breath: number, blink: number) {
  const eyes: number[] = [], uv: number[] = [], eyesIdx: number[] = [];
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const corridor = variant === 'corridor';
  const lashes = shape.woman;
  const ink = new T.Color(corridor ? '#150f21' : '#251523'), sepia = new T.Color(corridor ? '#58243a' : '#8d4242');
  const brow = variant === 'bells' ? new T.Color('#544452') : variant === 'window' ? new T.Color('#612f2c')
    : variant === 'valse' ? new T.Color('#3a1c26') : ink;
  const reflected = new T.Color(corridor ? '#d77c48' : '#ef9462');
  const shine = new T.Color(corridor ? '#ffb968' : '#ffce84').multiplyScalar(2.2);
  const point = (x: number, y: number, raise: number, inhale=breath): Point => {
    const raised = shape.height(y);
    const [dx,dy,dz] = muscle(x,raised,effort,release,inhale);
    return [(x+dx)/1000,(raised+dy)/1000,-(shape.depth(x,y)+raise+dz)/1000];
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
    // 눈꼬리를 내리고 아래 눈꺼풀을 둥글게 잇는다. 강주에서도 눈매의 경사는 유지한다.
    const stretch = variant === 'bells' ? .94 : variant === 'lamp' ? 1.09 : variant === 'window' ? 1.22 : variant === 'valse' ? 1.19 :
      variant === 'letter' ? 1.065 : lashes ? 1.16 : corridor ? .965 : variant === 1 ? 1.06 : variant === 2 ? .97 : 1;
    const tilt = (variant === 'lamp' ? -1.35 : variant === 'valse' ? -1.08 : lashes ? -.85 : corridor ? -1.25 : variant === 2 ? -.55 : -1.6) + side*.35;
    // 새 연주자의 들숨은 눈썹과 뺨에서 표현한다. 홍채와 눈꺼풀은 함께 밀려나지 않는다.
    const eyeBreath = typeof variant === 'string' ? 0 : breath;
    const eye = (t: number, v: number, offset: number, lift: number) => {
      const arch = Math.sin(PI*t);
      const across = lerp(t, .5 - .5*Math.cos(PI*t), .80);
      const x = side * (13.7 + 34*across);
      const baseline = 5.6 + tilt*(across-.5) + 1.45*release*arch;
      const height = 12.5*stretch*(1-.1*effort-.155*release+.065*eyeBreath);
      const low = baseline - 6.35*Math.pow(arch,.87)*(.88+.24*across);
      const shut = baseline - 2.9*arch;
      const high = low + height*Math.pow(arch,.88)*(1.02-.04*across);
      const y = lerp(lerp(low,high,v),shut,blink) + offset;
      const cornea = arch*(1.45+1.65*Math.sin(PI*v)*(1-blink));
      return point(x,y,cornea+lift,eyeBreath);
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
    ribbon(columns,ink,(s,e)=>eye(s,1,e*(.25+(lashes ? 1.46 : 1.19)*Math.pow(Math.sin(PI*s),.67)*(.54+.87*s)),1.27));
    ribbon(columns,sepia,(s,e)=>eye(s,0,e*.42*Math.pow(Math.sin(PI*s),.55),.97));
    ribbon(columns,sepia,(s,e)=>eye(s,1,.35 + (3.45+e*.39+1.2*blink)*Math.sin(PI*s),.55));
    ribbon(columns,reflected,(s,e)=>eye(s,0,-1.2-e*.45*Math.sin(PI*s),.50));
    // 눈썹 안쪽에 여백을 두고 끝은 관자놀이를 따라 가늘게 내려간다.
    const focus = corridor ? effort*1.65 - breath*2.35 - release*2.58 : effort*1.35 - breath*2.35 - release*1.85;
    const crest = (lashes ? 1.2 : corridor ? 1.55 : variant === 2 ? 1.9 : .6) + .48*side;
    ribbon(32,brow,(s,e)=>{
      const thickness = (variant === 'bells' ? 3.26 : variant === 'lamp' ? 1.87 : lashes ? 2.1 : corridor ? 3.34 : variant === 2 ? 3.15 : 2.99)*Math.pow(Math.sin(PI*s),.4)*(1.44-.96*s);
      const x = 11.8 + 43.5*s - e*thickness*.38;
      const y = 21.7 + crest + (lashes ? 4 : corridor ? 3.1 : 2.15)*Math.sin(PI*s) - 4.5*ss(s,.61,1) - focus*(1-s);
      return point(side*x, y+e*thickness, 1.3);
    },4);
    const S = (color:T.Color, w:number, ...pts:[number,number][]) =>
      stroke(color,w,.72,...pts.map(([x,y]):[number,number]=>[x*side,y]));
    if (lashes) {
      // 속눈썹 끝도 윗눈꺼풀을 따라 감긴다.
      for (const start of [.70,.77,.835]) {
        ribbon(6,ink,(s,e)=>eye(start+.064*s,1,s*(5.7-start*1.8)+e*.82*(1-s),1.47));
      }
    } else S(brow,.35,[13,22.5+crest-focus],[20,25.5+crest-focus*.7],[34,25.8+crest-focus*.4]);
    if (variant === 'bells') {
      // 눈꼬리와 웃을 때 올라오는 뺨의 주름은 표정선을 따라 움직인다.
      S(sepia,.51,[48,3+release],[52,3],[56,4]);
      S(sepia,.44,[48,1+release],[53,-1],[55,-3]);
      S(sepia,.42,[26,-6.2+release],[35,-7+release],[43,-5.4]);
      S(sepia,.46,[16,-31],[21,-34],[27,-41+release],[29,-48+2*release]);
    }
    S(sepia,.37,[26,-3.7+release],[36,-4.4+release],[45,-1.7]);
    S(reflected,.64,[30,-6.2],[36,-6],[42,-4.6]);
    if (corridor) {
      S(new T.Color('#451726'),1.06,[4,-29.5],[8,-27.9],[11,-27.6],[13.1,-28.9]);
      S(sepia,.52,[14,-27.4],[15.7,-24.7],[15,-22]);
      S(reflected,.52,[40,-13],[44,-12],[49,-10]);
    } else {
      S(new T.Color('#713338'),.76,[4.5,-29.3],[7,-28.15],[9.5,-28.2],[10.9,-28.85]);
      S(sepia,.42,[13,-27.5],[14,-25],[13,-22]);
    }
    S(sepia,.48,[21.5,-49.1+3*release],[23.4,-48.5+3*release],[24,-48.8+3*release]);
  }
  stroke(sepia,lashes ? .28 : .42,.76,[-6.4,6],[-6.25,-3],[-7.2,-12.5],[-8,-16.5]);
  stroke(shine,.82,.84,[2,3],[2.5,-6],[2,-13]);
  stroke(shine,1.04,.95,[-1,-19],[2,-18],[4,-19]);
  stroke(sepia,.51,.81,[-2.3,-30],[0,-30.95],[2.6,-30.2]);
  // 큐피드 활, 호흡에 따라 벌어지는 입술, 두 입꼬리의 시차
  const lip = (s: number, row: number) => {
    const x = s*2-1, m = Math.pow(1-x*x,.74), a = Math.abs(x);
    const seam = -51.1 + (3.6*release-1.08*effort+(variant === 'window' ? 4.7 : variant === 'valse' ? 4.25 : variant === 'letter' ? 3.5 : lashes ? 3.85 : 2.62))*x*x + .68*x - .36*Math.cos(PI*x*2);
    const gap = .72+1.65*breath-.12*effort;
    const levels = lashes ? [4.58+1.5*gauss(a-.28,.17), gap, -gap,-gap-4.51,-gap-5.7] : corridor ? [5.35+1.34*gauss(a-.28,.17), gap, -gap,-gap-4.8,-gap-6.6] : [3.76+1.14*gauss(a-.28,.17), gap, -gap,-gap-3.38,-gap-4.95];
    return point(x*((corridor ? 26.1 : 24.8)+1.7*release-.48*effort),seam+levels[row]*m, .86+[.5,2.1,2,2.45,.28][row]*m);
  };
  const lipColors = variant === 'lamp' ? ['#93304c','#461525','#d3515d','#b5364a'] :
    variant === 'window' ? ['#b95047','#651f2a','#f58263','#db654e'] :
    variant === 'valse' ? ['#9c2f45','#4a1222','#d9566a','#b83a50'] :
    variant === 'bells' ? ['#874642','#3d2031','#bf7157','#a45c50'] :
    lashes ? ['#ae404c','#55192b','#e96c65','#c84e55'] : corridor ? ['#743038','#2b1021','#b05b42','#8d3e35'] : ['#a75146','#361727','#d2795e','#b76050'];
  lipColors.forEach((color,i)=>ribbon(36,new T.Color(color),(s,e)=>lip(s,i+(e>0?0:1))));
  stroke(reflected,.67,3.6,[-3,-53.5-breath],[2,-53.4-breath],[7,-53.7-breath]);
  stroke(sepia,.69,.8,[-8,-60],[-2,-61.4],[5,-61],[9,-60]);
  return { pos, col, idx, eyes, uv, eyesIdx };
}

// 귀바퀴의 나선과 귓바퀴 안쪽의 오목한 그늘.
function ears(head: T.Group, out: T.BufferGeometry[], free: Resources, corridor: boolean) {
  const xyz:number[] = [], rgb:number[] = [], triangles:number[] = [];
  for (const s of [-1,1]) {
    // 귀 윗부분은 바깥으로 벌어지고 귓불은 턱 쪽으로 들어간다.
    const vertex = (u:number,v:number,offset:number,color:T.Color) => {
      const x=75+.26*u+.11*v+7.8*Math.sqrt(Math.max(0,1-(u/16)**2-(v/27)**2));
      xyz.push(s*(x+offset)*.001,(v-9)*.001,(6+u+.24*v)*.001);
      if (corridor) rgb.push(color.r*.56,color.g*.44,color.b*.48);
      else rgb.push(color.r,color.g,color.b);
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

export function buildPortrait(head:T.Group,high:boolean,out:T.BufferGeometry[],free:Resources,variant:Portrait) {
  const shape=sculpt(variant);
  const face=new T.Mesh(skull(shape,high),portraitSkin(variant));
  face.name='pianist-face';
  face.castShadow=true;
  const silhouette=new T.Mesh(face.geometry,portraitOutline());
  silhouette.userData.noShadow=true;
  silhouette.morphTargetInfluences=face.morphTargetInfluences;
  head.add(face,silhouette);
  free.push(face.material,face.geometry,silhouette.material);
  ears(head,out,free,variant === 'corridor');
  if (variant === 'waltz') waltzHair(head,high,out,free);
  else if (variant === 'corridor') corridorHair(head,high,out,free);
  else if (typeof variant === 'string') recitalHair(head,high,out,free,variant);
  else memoryHair(head,high,out,free,variant);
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
    // 윗눈꺼풀이 내려오는 동안 홍채의 아래쪽을 잠시 고정한다.
    const hold = typeof variant === 'string' && key === 'eyes'
      ? Float32Array.from(base, (_,i) => {
          const v = neutral.uv[2*Math.floor(i/3)+1];
          return .55 * ss(v, .09, .33) * (1 - ss(v, .34, .86));
        }) : undefined;
    return (effort:number,release:number,breath:number,blink:number)=>{
      for (let i=0;i<base.length;i++) {
        const open = effort*e[i]+release*r[i]+breath*b[i];
        const closed = blink ? c[i]+effort*(ce[i]-c[i])+release*(cr[i]-c[i])+breath*(cb[i]-c[i]) : 0;
        const cut = blink && hold ? hold[i] : 0;
        const lid = cut ? clamp((blink-cut)/(1-cut),0,1) : blink;
        attr.array[i]=base[i]+lerp(open,closed,lid);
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
  return (blink:number,effort:number,release:number,breath:number,look=0,focus=0,glance=0)=>{
    eyes.material.uniforms.gaze.value.set(
      lerp(clamp(look*13,-3.4,3.4),variant === 'waltz' ? 1.25 : variant === 'letter' ? 2.1 : -1.65,glance),
      lerp(-.85 - (typeof variant === 'string' ? 1.07 : 1.94)*focus + .85*breath,variant === 'waltz' ? .34 : variant === 'letter' ? -.96 : 1.12,glance),
    );
    face.material.uniforms.lamp.value = glance;
    if (lastBlink===blink && lastEffort===effort && lastRelease===release && lastBreath===breath) return;
    lastBlink=blink;lastEffort=effort;lastRelease=release;lastBreath=breath;
    const mix=face.morphTargetInfluences!;
    mix[0]=effort;mix[1]=release;mix[2]=breath;
    animateInk(effort,release,breath,blink);
    animateEyes(effort,release,breath,blink);
  };
}
