// 화풍: 로우폴리 공연장. 검은 래커와 금빛 철골이 따뜻한 빛을 비춘다. 확대하는 손은 매끄러운 피부 재질을 쓴다.
// · 재질: 평면 셰이딩(flatShading). 래커는 클리어코트, 금속은 금빛 반사, 천은 거친 무광.
// · 모양: facet()으로 꼭짓점을 위치마다 조금씩(같은 자리는 같은 양) 흔들어 손으로 깎은 듯한 면을 만든다.
// · 후처리: 블룸(업라이트·스포트라이트의 번짐), 따뜻한 색 보정과 어두운 가장자리.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { applyComicShader, type ComicShaderRole, type ComicUniforms } from './comic-shader';
import type { StageAtmosphere } from './direction';

export type MatKind = 'handSkin' | 'skin' | 'cloth' | 'velvet' | 'hair' | 'lacquer' | 'wood' | 'metal' | 'paper' | 'plain' | 'eye' | 'glow' | 'leather' | 'shoe';

// 양손이 공유하는 Skin2 손등 UV에 맞춰 엄지부터 새끼까지 마디와 손톱 뿌리를 그린다.
// 로딩 시 한 번만 원래 크기의 AO에 합쳐, 손이 굽어도 선이 스킨을 따라가고 기존 밉맵에서 함께 줄어든다.
function inkKnuckles(map: THREE.Texture) {
  const canvas = document.createElement('canvas');
  canvas.width = map.image.width;
  canvas.height = map.image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(map.image, 0, 0);
  ctx.scale(canvas.width / 1024, canvas.height / 1024);
  // 가운데 관절. 두 곡선 사이의 폭이 양끝으로 갈수록 가늘어진다.
  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  ctx.fill(new Path2D([
    'M344 358 Q380 367 375 401 Q366 380 344 358',
    'M457 529 Q493 533 492 573 Q480 550 457 529',
    'M488 696 Q513 722 479 750 Q493 725 488 696',
    'M446 824 Q446 858 394 862 Q427 846 446 824',
    'M319 898 Q312 924 267 911 Q296 912 319 898',
  ].join(' ')));
  // 손등 쪽 첫 마디와 손톱 뿌리에는 더 짧은 획을 둔다.
  ctx.fillStyle = 'rgba(0,0,0,0.47)';
  ctx.fill(new Path2D([
    'M263 407 Q289 404 287 442 Q281 418 263 407',
    'M346 562 Q370 559 369 602 Q361 575 346 562',
    'M350 659 Q373 670 345 702 Q357 677 350 659',
    'M316 737 Q332 755 292 777 Q315 751 316 737',
    'M257 807 Q265 830 234 837 Q253 824 257 807',
    'M375 349 Q364 382 405 386 Q379 374 375 349',
    'M547 486 Q528 517 571 525 Q544 513 547 486',
    'M603 730 Q572 748 603 775 Q587 749 603 730',
    'M502 885 Q464 892 493 925 Q480 898 502 885',
    'M324 991 Q308 968 291 998 Q310 981 324 991',
  ].join(' ')));
  map.image = canvas;
}

export class Materials {
  private cache = new Map<string, THREE.Material>();

  get(color: THREE.ColorRepresentation, kind: MatKind = 'plain'): THREE.Material {
    const key = `${new THREE.Color(color).getHexString()}:${kind}`;
    let m = this.cache.get(key);
    if (!m) {
      m = make(new THREE.Color(color), kind);
      this.cache.set(key, m);
    }
    return m;
  }
  /**
   * 연주자 전용 3D 코믹 재질(별도 캐시 키 격리 + 가벼운 MeshLambertMaterial 기반):
   * PBR GGX·sheen·IBL을 쓰지 않고 셀·하프톤 셰이더를 얹어 기존 MeshPhysicalMaterial보다 GPU 부담이 낮다.
   */
  getComic(
    color: THREE.ColorRepresentation,
    kind: MatKind,
    role: ComicShaderRole,
    uniforms: ComicUniforms,
  ): THREE.Material {
    const key = `comic:${new THREE.Color(color).getHexString()}:${kind}:${role}`;
    let m = this.cache.get(key);
    if (!m) {
      const c = new THREE.Color(color);
      if (kind === 'handSkin') {
        const p: THREE.MeshLambertMaterialParameters = {
          color: c,
          normalScale: new THREE.Vector2(1.0, 1.0),
          aoMapIntensity: 0.9,
        };
        if (typeof document !== 'undefined') {
          const loader = new THREE.TextureLoader();
          const tex = (url: string, onLoad?: (map: THREE.Texture) => void) => {
            const map = loader.load(url, onLoad);
            map.flipY = false;
            map.anisotropy = 4;
            return map;
          };
          p.map = tex(new URL('./data/hands/Skin2-Albedo.webp', import.meta.url).href);
          p.map.colorSpace = THREE.SRGBColorSpace;
          p.normalMap = tex(new URL('./data/hands/Skin2-Normal.webp', import.meta.url).href);
          p.aoMap = tex(new URL('./data/hands/Skin2-AmbientOcclusion.webp', import.meta.url).href, inkKnuckles);
          p.aoMap.channel = 1;
        }
        const lm = new THREE.MeshLambertMaterial(p);
        applyComicShader(lm, role, uniforms);
        m = lm;
      } else {
        const lm = new THREE.MeshLambertMaterial({ color: c });
        applyComicShader(lm, role, uniforms);
        m = lm;
      }
      this.cache.set(key, m);
    }
    return m;
  }
  dispose() {
    for (const m of this.cache.values()) m.dispose();
  }
}

function make(c: THREE.Color, kind: MatKind): THREE.Material {
  if (kind === 'glow') return new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const p: THREE.MeshPhysicalMaterialParameters = { color: c, roughness: 0.75, metalness: 0, flatShading: true };
  switch (kind) {
    case 'handSkin': {
      Object.assign(p, {
        color: new THREE.Color('#ffffff'), flatShading: false, roughness: 0.64, normalScale: new THREE.Vector2(1.15, 1.15),
        aoMapIntensity: 0.92, sheen: 0.025, sheenRoughness: 0.65, sheenColor: new THREE.Color('#ffd4bc'),
      });
      if (typeof document !== 'undefined') {
        const loader = new THREE.TextureLoader();
        const texture = (url: string) => {
          const map = loader.load(url);
          map.flipY = false;
          map.anisotropy = 4;
          return map;
        };
        p.map = texture(new URL('./data/hands/Skin2-Albedo.webp', import.meta.url).href);
        p.map.colorSpace = THREE.SRGBColorSpace;
        // 주황 스포트의 그늘에서도 Skin 2의 손톱 색과 손등 무늬가 남도록 같은 알베도를 약하게 더한다.
        p.emissiveMap = p.map;
        p.emissive = new THREE.Color('#fff1dc');
        p.emissiveIntensity = 0.15;
        p.normalMap = texture(new URL('./data/hands/Skin2-Normal.webp', import.meta.url).href);
        p.roughnessMap = texture(new URL('./data/hands/Skin2-Roughness.webp', import.meta.url).href);
        p.aoMap = texture(new URL('./data/hands/Skin2-AmbientOcclusion.webp', import.meta.url).href);
        p.aoMap.channel = 1;
      }
      break;
    }
    case 'skin':
      Object.assign(p, { roughness: 0.6, sheen: 0.3, sheenColor: new THREE.Color('#ffcfb0') });
      break;
    case 'cloth':
      Object.assign(p, { roughness: 0.82, sheen: 0.4, sheenRoughness: 0.6, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.35) });
      break;
    case 'velvet':
      Object.assign(p, { roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.5) });
      break;
    case 'hair':
      Object.assign(p, { roughness: 0.5, sheen: 0.6, sheenRoughness: 0.35, sheenColor: c.clone().lerp(new THREE.Color('#ffe2b8'), 0.5) });
      break;
    case 'lacquer':
      Object.assign(p, { roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3 });
      break;
    case 'shoe':
      Object.assign(p, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
      break;
    case 'leather':
      Object.assign(p, { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
      break;
    case 'wood':
      Object.assign(p, { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.18 });
      break;
    case 'metal':
      Object.assign(p, { roughness: 0.26, metalness: 1, envMapIntensity: 1.8 });
      break;
    case 'paper':
      Object.assign(p, { roughness: 0.95, side: THREE.DoubleSide });
      break;
    case 'eye':
      Object.assign(p, { roughness: 0.3, flatShading: false });
      break;
  }
  const material = new THREE.MeshPhysicalMaterial(p);
  if (kind === 'handSkin') {
    // Preserve the direction, intensity and shadow of each stage light, but
    // reduce its gel colour before illuminating the measured skin albedo.
    material.onBeforeCompile = (shader) => {
      const lights = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
        'RE_Direct( directLight,',
        'directLight.color = mix(directLight.color, vec3(dot(directLight.color, vec3(0.2126, 0.7152, 0.0722))), 0.83);\nRE_Direct( directLight,',
      );
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lights);
    };
  }
  return material;
}

/** 각진 면: 같은 위치의 꼭짓점은 같은 양만큼 흔들어(틈이 벌어지지 않게) 손으로 깎은 듯한 면을 만든다 */
export function facet<T extends THREE.BufferGeometry>(g: T, amp: number, seed = 1, areaEpsilon?: number): T {
  const p = g.attributes.position as THREE.BufferAttribute;
  const h = (x: number, y: number, z: number, k: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.3 + k * 17.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const qx = Math.round(x * 2000) / 2000,
      qy = Math.round(y * 2000) / 2000,
      qz = Math.round(z * 2000) / 2000;
    p.setXYZ(i, x + h(qx, qy, qz, 1) * amp, y + h(qx, qy, qz, 2) * amp, z + h(qx, qy, qz, 3) * amp);
  }
  g.computeVertexNormals();
  return dropDegenerate(g, areaEpsilon);
}
/** 넓이가 0인 삼각형을 뺀다(평면 셰이딩에서 법선이 NaN이 되어 블룸으로 화면 전체가 검게 번진다) */
export function dropDegenerate<T extends THREE.BufferGeometry>(g: T, eps = 1e-10): T {
  const p = g.attributes.position as THREE.BufferAttribute;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  const area = (i: number, j: number, k: number) => {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, j).sub(a);
    c.fromBufferAttribute(p, k).sub(a);
    return b.cross(c).lengthSq();
  };
  if (g.index) {
    const src = g.index.array;
    const out: number[] = [];
    for (let t = 0; t < src.length; t += 3) if (area(src[t], src[t + 1], src[t + 2]) > eps) out.push(src[t], src[t + 1], src[t + 2]);
    g.setIndex(out);
  } else {
    const keep: number[] = [];
    for (let t = 0; t < p.count; t += 3) if (area(t, t + 1, t + 2) > eps) keep.push(t, t + 1, t + 2);
    for (const name of Object.keys(g.attributes)) {
      const at = g.attributes[name] as THREE.BufferAttribute;
      const n = at.itemSize;
      const arr = new (at.array.constructor as new (len: number) => Float32Array)(keep.length * n);
      keep.forEach((v, i) => {
        for (let k = 0; k < n; k++) arr[i * n + k] = at.array[v * n + k];
      });
      g.setAttribute(name, new THREE.BufferAttribute(arr, n, at.normalized));
    }
  }
  return g;
}
/** 여러 조각을 하나로 이을 때 겹치는 꼭짓점을 합친다 */
export const weld = (g: THREE.BufferGeometry) => {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
};

// 별도 렌더 없이 첫 색 버퍼의 깊이를 쓴다. 초점면 앞의 눈, 손, 소품을
// 보존하도록 뒤쪽만 흐리고, 배경을 모을 때도 가까운 표본은 버린다.
const LENS = /* glsl */ `
uniform sampler2D tDiffuse, depth;
uniform vec2 clipDistance, pixel;
uniform float focus, aperture;
varying vec2 vUv;
float defocus(vec2 point) {
  float z = texture2D(depth, point).r;
  float invDistance = mix(1. / clipDistance.x, 1. / clipDistance.y, z);
  return smoothstep(.16, .9, 1. - focus * invDistance);
}
vec3 cleanColor(vec2 point) {
  vec3 rgb = texture2D(tDiffuse, point).rgb;
  // 건반과 금속의 날카로운 반사점이 블룸으로 화면 전체에 번지지 않게 한다.
  if (!all(equal(rgb, rgb))) return vec3(0.);
  return clamp(rgb, 0., 5.);
}
void main() {
  vec3 c = cleanColor(vUv);
  if (aperture > 0.) {
    float blur = defocus(vUv);
    float radius = blur * aperture;
    if (radius > .32) {
      float sum = 1.;
      vec2 offset = vec2(.23, .17);
      for (int i = 0; i < 8; ++i) {
        vec2 point = vUv + offset * radius * pixel;
        float weight = smoothstep(blur * .1, blur * .55, defocus(point));
        c += weight * cleanColor(point);
        sum += weight;
        offset = mat2(-.7374, .6755, -.6755, -.7374) * offset * 1.20;
      }
      c /= sum;
    }
  }
  gl_FragColor = vec4(c, 1.);
}`;

// ── 후처리: 따뜻한 색 보정과 어두운 가장자리 ─────────────────────
const GRADE = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 res; uniform vec3 tint; uniform float vignette; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // 다이아몬드 모양의 네 표본으로 고대비 윤곽에만 부드럽게 섞는다.
  vec2 px = .55 / res;
  vec3 edge = .25 * (texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb
                   + texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb
                   + texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb
                   + texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb);
  c = mix(c, edge, .77 * smoothstep(.025, .2, length(c - edge)));
  float l = dot(c, vec3(0.299,0.587,0.114));
  // 중간 톤을 곡의 빛 색으로, 채도는 조금 올린다
  c = mix(c, c * tint, smoothstep(0.05, 0.7, l) * 0.27);
  c = mix(vec3(l), c, 1.04);
  c += vec3(.012, .017, .032) * (1. - smoothstep(.025, .42, l));
  vec2 a = res.x > res.y ? vec2(res.x/res.y, 1.) : vec2(1., res.y/res.x);
  vec2 q = (vUv - 0.5) * a;
  c *= 1.0 - vignette * smoothstep(0.25, 1.0, length(q * vec2(0.85, 1.15)));
  gl_FragColor = vec4(c, 1.);
}`;

export interface Post {
  composer: EffectComposer;
  setSize(w: number, h: number, dpr: number): void;
  /** 따라 치기: 건반을 또렷하게(번짐과 어두운 가장자리를 줄인다) */
  lens(plain: boolean, focus: number): void;
  dispose(): void;
}

export function makePost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  tint: string,
  atmosphere?: StageAtmosphere,
): Post {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // 색과 깊이는 같은 패스에서 얻는다. 최종 화면을 제외한 두 번의
  // 버퍼 교환 뒤에도 장면은 늘 첫 readBuffer에 그려진다.
  const depth = new THREE.DepthTexture(1, 1);
  composer.readBuffer.depthTexture = depth;
  const clean = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, depth: { value: null }, pixel: { value: new THREE.Vector2() },
      clipDistance: { value: new THREE.Vector2(camera.near, camera.far) }, focus: { value: 1 }, aperture: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: LENS,
  });
  clean.uniforms.depth.value = depth;
  composer.addPass(clean);
  const baseBloom = (atmosphere?.bloom ?? .3) * .74;
  const baseVignette = (atmosphere?.vignette ?? .62) * .83;
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), baseBloom, .39, 1.15);
  composer.addPass(bloom);
  const output = new OutputPass();
  composer.addPass(output);
  const c = new THREE.Color(tint);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, tint: { value: new THREE.Vector3(c.r, c.g, c.b) }, vignette: { value: baseVignette } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: GRADE,
  });
  grade.needsSwap = false;
  composer.addPass(grade);
  return {
    composer,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      bloom.setSize((w * dpr) / 2, (h * dpr) / 2);
      (grade.uniforms.res.value as THREE.Vector2).set(w * dpr, h * dpr);
      (clean.uniforms.pixel.value as THREE.Vector2).set(1 / (w * dpr), 1 / (h * dpr));
    },
    lens(on, focus) {
      clean.uniforms.focus.value = focus;
      const height = (grade.uniforms.res.value as THREE.Vector2).y;
      clean.uniforms.aperture.value = on ? 0 : .008 * height * (1 - THREE.MathUtils.smoothstep(focus, .68, 2.75));
      bloom.strength = on ? 0.08 : baseBloom;
      grade.uniforms.vignette.value = on ? 0.12 : baseVignette;
    },
    dispose() {
      grade.dispose();
      clean.dispose();
      output.dispose();
      bloom.dispose();
      composer.dispose();
    },
  };
}
