// 황혼의 앰버 주광과 보라색 반사광. 망점과 해칭은 얼굴 표면에 붙이고,
// 모양이 한 화소보다 작아질 때는 평균색으로 수렴시킨다.
import * as T from 'three';
import type { Portrait } from './memory-face';

function shading(variant: Portrait) {
  if (variant === 'corridor') return { CORRIDOR: 1 };
  return typeof variant === 'string' ? { SOFT_PORTRAIT: 1 } : {};
}

const irisColor: Record<Portrait, string> = {
  0: '#945032', 1: '#ae6c38', 2: '#516480', corridor: '#78422a', waltz: '#956232',
  lamp: '#78413a', bells: '#647586', letter: '#914720', window: '#7c843c', valse: '#5c3a2c',
};

// 얼굴 좌표계(mm)에서 목과 뒤통수의 명암을 한 번에 정의한다.
// 턱 아래와 머리카락 밑의 그림자는 서로 이어지며 목덜미에 가로선이 남지 않는다.
const nape = /* glsl */ `
  vec3 napeColor(vec3 p) {
    float back = smoothstep(-32.,45.,p.z);
    float key = smoothstep(-27.,26.,p.x+.30*p.z);
    float muscle = abs(p.x)-.25*(p.y+96.);
    float hair = smoothstep(-82.,-40.,p.y + .19*p.z);
    float jaw = smoothstep(-105.,-58.,p.y-.52*p.z) * (1.-back);
    vec3 light = vec3(.605,.218,.137);
    vec3 mid = vec3(.325,.083,.079);
    vec3 skin = mix(mid,light,.78*key);
    skin *= .90 + .10*smoothstep(43.,51.,muscle);
    vec3 shadow = mix(vec3(.115,.032,.052),vec3(.26,.066,.071),key);
    float shade = max(jaw,hair);
    // 뒷머리가 끝나는 부분에 얕은 그림자를 남긴다.
    shade = max(shade, .94 * back * smoothstep(-88.,-57.,p.y));
    #ifdef CORRIDOR
      return mix(skin,shadow,shade)*vec3(.56,.53,.60);
    #elif defined(SOFT_PORTRAIT)
      // 턱 아래와 목에도 창가의 간접광을 남겨 피부색을 잇는다.
      return mix(skin,shadow,shade) + vec3(.175,.083,.056);
    #else
      return mix(skin,shadow,shade);
    #endif
  }`;

export function portraitNeck(bindHead: T.Matrix4, offset: T.Vector3, variant: Portrait) {
  // 두상과 같은 원점과 Y축 회전으로 변환한 뒤, 피부에 고정된 좌표를 스키닝 전에 읽는다.
  const toHead = bindHead.clone().multiply(new T.Matrix4().makeTranslation(offset)).invert();
  return new T.ShaderMaterial({
    defines: shading(variant),
    uniforms: { toHead: { value: toHead } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      uniform mat4 toHead;
      varying vec3 point;
      void main(){
        vec3 local = (toHead*vec4(position,1.)).xyz;
        point = local * vec3(-1000.,1000.,-1000.);
        #include <begin_vertex>
        #include <skinbase_vertex>
        #include <skinning_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 point;
      ${nape}
      void main(){
        gl_FragColor = vec4(napeColor(point),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function portraitSkin(variant: Portrait) {
  return new T.ShaderMaterial({
    defines: shading(variant),
    uniforms: { lamp: { value: 0 }, warmth: { value: typeof variant === 'string' ? 0 : [0.5, 1, 0][variant] } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <morphtarget_pars_vertex>
      varying vec3 point, n, worldN, eye;
      void main(){
        #include <begin_vertex>
        #include <morphtarget_vertex>
        point = position * 1000.;
        worldN = mat3(modelMatrix) * normal;
        eye = cameraPosition - (modelMatrix * vec4(transformed,1.)).xyz;
        n = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed,1.);
      }`,
    fragmentShader: /* glsl */ `
      ${nape}
      uniform float warmth, lamp;
      varying vec3 point, n, worldN, eye;
      float ellipse(vec2 p, vec2 center, vec2 radius){
        vec2 v = (p-center)/radius;
        return 1. - smoothstep(0.48, 1., dot(v,v));
      }
      float band(float t, float k) {
        float aa = max(.014, .58*fwidth(t));
        return smoothstep(k-aa, k+aa, t);
      }
      void main(){
        vec3 N = normalize(n), W = normalize(worldN);
        vec2 p = point.xy, q = vec2(abs(p.x),p.y);
        #ifdef SOFT_PORTRAIT
        // 창빛은 넓게 퍼진다. 눈동자를 따라 움직이는 광원이나
        // 망점 없이 얼굴 전체에 부드러운 명암만 남긴다.
        float diffuse = dot(N, normalize(vec3(.24,.40,-1.)));
        float side = smoothstep(27., 80., q.x);
        float jaw = smoothstep(40., 107., -p.y);
        float light = .45 + .39 * diffuse - .32 * side - .28 * jaw;
        light -= .13 * smoothstep(24., 64., p.y);
        light = clamp(light, 0., 1.);
        vec3 c = mix(vec3(.48,.152,.124), vec3(1.08,.479,.312), light);
        #else
        float front = smoothstep(12.,70.,-point.z);
        float occ = ellipse(q,vec2(31.,12.),vec2(22.,10.))*front;
        float nose = ellipse(q,vec2(0.,-28.),vec2(16.,8.))*front;
        float cheek = ellipse(q,vec2(41.,-14.),vec2(26.,13.))*front;
        float L = dot(N,normalize(vec3(.6,.65,-.62))) * .76 +
                  dot(W,normalize(vec3(.55,.80,-.46))) * .24;
        // 볼 아래쪽을 큰 명암 면으로 묶어 광대와 턱이 따로 빛나지 않게 한다.
        float lower = smoothstep(18.,42.,-p.y);
        L = mix(L, .53 + .004*p.x - .24*smoothstep(51.,70.,q.x), .65*lower*front);
        // 이마와 눈 주위가 검은 띠처럼 닫히지 않도록 이마의 반사광을 눈확까지 잇는다.
        L += .07*cheek - .055*occ - .035*nose - .055*lower;
        L = mix(L, .52 + .004*p.x, .30*occ);
        // 아래턱과 머리칼에서 떨어지는 과감한 그림자.
        float hair = band(p.y+.38*p.x+4.*sin(.12*p.x),55.);
        L -= .44*hair + .36*smoothstep(81.,108.,-p.y);
        L = mix(L, .35 + .005*p.x, .3*nose);
        vec3 violet = vec3(.092,.026,.049);
        vec3 shadow = mix(vec3(.266,.081,.115),vec3(.328,.102,.092),warmth);
        vec3 honey = mix(vec3(.602,.211,.145),vec3(.7,.256,.153),warmth);
        vec3 sun = vec3(1.02,.485,.272);
        #ifdef CORRIDOR
          violet = vec3(.045,.014,.039);
          shadow = vec3(.143,.040,.044);
          honey = vec3(.368,.116,.057);
          sun = vec3(.75,.310,.115);
        #endif
        vec3 c = mix(violet,shadow,band(L,-.23));
        c = mix(c,honey,band(L,.25));
        c = mix(c,sun,band(L,.75));
        c *= 1. - vec3(.015,.20,.145)*cheek;
        c += vec3(.06,.015,.024)*(cheek+nose*.55);
        // 사선·망점은 명암의 경계에만 찍는다.
        vec2 paper = mat2(.87,-.5,.5,.87)*vec2(p.x+.34*point.z,p.y)/2.45;
        float px = max(length(dFdx(paper)),length(dFdy(paper)));
        float dots = 1. - smoothstep(.19,.23+px*.4,length(fract(paper)-.5));
        float hatch = 1.-smoothstep(.035,.09+px*.48,abs(fract(paper.x+.3*paper.y)-.5));
        float fade = 1. - smoothstep(.33,.8,px);
        c *= 1. - .34*fade*dots*(1.-.75*nose)*(1.-band(L,.43))*band(L,-.27);
        c *= 1. - .41*fade*hatch*(1.-band(L,-.04));
        // 일러스트의 끊긴 테두리광
        float edge = 1. - max(0.,dot(W,normalize(eye)));
        #ifdef CORRIDOR
          // 아치창 쪽의 푸른 반사광과 무대의 따뜻한 테두리.
          vec3 rim = mix(vec3(.095,.38,.58),vec3(1.25,.51,.11),band(N.x,.08));
          c += vec3(.028,.06,.125) * smoothstep(.35,.97,-N.x) * front;
        #else
          vec3 rim = mix(vec3(.14,.2,.34),vec3(1.36,.34,.23),band(N.x,.08));
        #endif
        c += rim*band(edge,.73)*smoothstep(-.5,.35,N.y+.41*abs(N.x));
        // 고개를 들어 가로등을 보면 볼과 콧등에 호박빛이 닿는다.
        float light = dot(W,normalize(vec3(-.76,.32,-.60)));
        c += lamp * vec3(.40,.16,.045) * smoothstep(.28,.94,light) * front * (1.-.8*hair);
        #endif
        // 귀 밑부터 턱의 뒷면까지 목과 같은 명암으로 천천히 바꾼다.
        float under = smoothstep(16.,39.,-p.y);
        float seam = smoothstep(30.,44.,.9*point.z - p.y) * under;
        gl_FragColor = vec4(mix(c, napeColor(point), seam),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function portraitEyes(variant: Portrait) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      gaze: { value: new T.Vector2() },
      irisScale: { value: typeof variant === 'number' ? 1 : variant === 'corridor' || variant === 'bells' ? 1.095 : 1.14 },
      iris: { value: new T.Color(irisColor[variant]) },
    },
    vertexShader: /* glsl */ `
      varying vec2 xy;
      varying float lid;
      void main(){
        xy = vec2(position.x - sign(position.x)*.0305, position.y-.006)*1000.;
        lid = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 gaze;
      uniform vec3 iris;
      uniform float irisScale;
      varying vec2 xy;
      varying float lid;
      void main(){
        vec2 p = (xy - gaze) / irisScale;
        float radius = length(p);
        float px = clamp(.55*fwidth(radius),.12,1.2);
        vec3 ink = vec3(.017,.006,.016);
        vec3 brown = mix(ink,iris,smoothstep(-2.,5.,-p.y));
        brown = mix(ink,brown,smoothstep(3.6-px,3.85+px,radius)*(1.-smoothstep(6.5-px,7.35+px,radius)));
        vec3 c = mix(brown,vec3(.89,.68,.57),smoothstep(8.25-px,8.25+px,radius));
        c *= 1. - .39*smoothstep(.70,.9,lid);
        c += vec3(2.1,1.7,1.3)*(1.-smoothstep(1.27-px,1.52+px,length(p-vec2(2.5,2.4))));
        c += vec3(.85,.4,.24)*(1.-smoothstep(.28,.84+px,length(p+vec2(2.9,2.2))));
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// 아래턱은 턱끝에서만 진하게 남기고 목과 맞닿는 면으로 갈수록 먹선을 거둔다.
export function portraitOutline() {
  return new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <morphtarget_pars_vertex>
      void main(){
        #include <begin_vertex>
        #include <morphtarget_vertex>
        float throat = smoothstep(.015,.040,-position.y) * smoothstep(-.063,-.028,position.z);
        float dist = length((modelViewMatrix*vec4(transformed,1.)).xyz);
        transformed += normal * .00245 * (1.-throat) * clamp(.48*dist,.72,1.55);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed,1.);
      }`,
    fragmentShader: /* glsl */ `
      void main(){
        gl_FragColor = vec4(.032,.009,.02,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
