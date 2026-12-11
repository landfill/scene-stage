// 3D 코믹 셀 셰이딩·터미네이터 벤데이 도트(하프톤)·역면 외곽선 셰이더(#147):
// 무거운 MeshPhysicalMaterial(GGX·sheen·IBL) 대신 가벼운 MeshLambertMaterial 위에서
// directDiffuse / diffuseColor로 순수 광량을 분리해 2~3단 그래픽 명암 면, 명암 경계(터미네이터) 벤데이 도트,
// 따뜻한 테두리광, 손가락 AO 관절선, 그리고 BackSide 역면 헐(inverted hull) 잉크 윤곽선을 그린다.
import * as THREE from 'three';

export interface ComicStyleConfig {
  /** 3D 코믹 잉크·하프톤 표현 활성화 */
  enabled: boolean;
  /** 명암 경계 벤데이 도트(하프톤) 강도(0…1, 기본 0.78) */
  halftone?: number;
  /** 선택적 잉크선·관절선 강도(0…1, 기본 0.85) */
  ink?: number;
  /** 유색 반사광(테두리광) 색(생략 시 곡의 mood.rim) */
  rimColor?: string;
  /** 깊은 그림자 면의 틴트 색(생략 시 '#1c122d') */
  shadowColor?: string;
  /** 잉크 윤곽선 색(생략 시 '#0c0812') */
  inkColor?: string;
  /** 빠른 구절에서 손 가장자리 동작선·미세 청록/마젠타 어긋남 사용 여부(기본 true, 따라 치기에서는 자동 비활성) */
  motionFx?: boolean;
}

export type ComicShaderRole = 'hand' | 'skin' | 'face' | 'cloth' | 'velvet' | 'hair' | 'shirt';

export interface ComicUniforms {
  /** 화면 공간 하프톤 격자 한 칸(물리 픽셀, DPR·해상도 배율에 맞춰 갱신) */
  uCellPx: { value: number };
  uHalftone: { value: number };
  uInk: { value: number };
  uRimColor: { value: THREE.Color };
  uShadowColor: { value: THREE.Color };
  uInkColor: { value: THREE.Color };
  /** 좌/우 손 이동 강도(0…1, 빠른 구절에서만 > 0) */
  uMotionL: { value: number };
  uMotionR: { value: number };
  /** 좌/우 손 이동 방향(세계 좌표 정규화 벡터) */
  uMotionDirL: { value: THREE.Vector3 };
  uMotionDirR: { value: THREE.Vector3 };
  /** 1이면 따라 치기(follow) 모드: 색 어긋남과 과한 망점을 줄여 건반 판독을 유지 */
  uPlain: { value: number };
}

export function createComicUniforms(config: ComicStyleConfig, fallbackRim = '#ffaa4a'): ComicUniforms {
  return {
    uCellPx: { value: 5.8 },
    uHalftone: { value: config.halftone ?? 0.78 },
    uInk: { value: config.ink ?? 0.85 },
    uRimColor: { value: new THREE.Color(config.rimColor ?? fallbackRim) },
    uShadowColor: { value: new THREE.Color(config.shadowColor ?? '#1c122d') },
    uInkColor: { value: new THREE.Color(config.inkColor ?? '#0c0812') },
    uMotionL: { value: 0 },
    uMotionR: { value: 0 },
    uMotionDirL: { value: new THREE.Vector3(1, 0, 0) },
    uMotionDirR: { value: new THREE.Vector3(1, 0, 0) },
    uPlain: { value: 0 },
  };
}

/** DPR·자동 해상도 축소(scale)가 바뀌어도 하프톤 망점의 체감 크기를 일정하게 유지한다 */
export function updateComicCellSize(uniforms: ComicUniforms, dpr: number) {
  uniforms.uCellPx.value = Math.max(4.5, 5.6 * Math.max(0.6, dpr));
}

const VERTEX_DECL = /* glsl */ `
varying vec3 vComicWorldPos;
varying vec3 vComicWorldNormal;
varying vec2 vComicUv;
`;

const VERTEX_ASSIGN = /* glsl */ `
vec4 comicWorldPos = modelMatrix * vec4(transformed, 1.0);
vComicWorldPos = comicWorldPos.xyz;
vComicWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vComicUv = uv;
`;

const FRAGMENT_HELPERS = /* glsl */ `
uniform float uCellPx;
uniform float uHalftone;
uniform float uInk;
uniform vec3 uRimColor;
uniform vec3 uShadowColor;
uniform vec3 uInkColor;
uniform float uMotionL;
uniform float uMotionR;
uniform vec3 uMotionDirL;
uniform vec3 uMotionDirR;
uniform float uPlain;
varying vec3 vComicWorldPos;
varying vec3 vComicWorldNormal;
varying vec2 vComicUv;

// 45도 회전 벤데이 도트: fwidth 안티에일리어싱 + 저해상도 감쇠로 깜빡임 방지
float comicHalftone(vec2 fragPx, float cellPx, float radius) {
  float inv = 1.0 / max(4.0, cellPx);
  vec2 p = fragPx * inv;
  vec2 rot = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
  vec2 cell = fract(rot) - 0.5;
  float dist = length(cell);
  float fw = max(0.06, fwidth(dist) * 1.2);
  float fade = smoothstep(3.5, 5.0, cellPx);
  float dotMask = 1.0 - smoothstep(radius - fw, radius + fw, dist);
  return mix(radius * radius * 2.1, dotMask, fade);
}
`;

function fragmentEffectFor(role: ComicShaderRole): string {
  const isHand = role === 'hand';
  const isCloth = role === 'cloth' || role === 'velvet';
  const isFace = role === 'face';
  const isHair = role === 'hair';
  const isShirt = role === 'shirt';

  const rimGain = isHair ? '1.18' : isFace ? '0.52' : isHand ? '0.42' : isShirt ? '0.22' : '0.48';
  const dotGain = isHair ? '0.20' : isShirt ? '0.34' : isHand ? '0.72' : '0.92';

  return /* glsl */ `
{
  vec3 baseAlb = max(diffuseColor.rgb, vec3(0.04));
  // 조명(직접광+그림자)만 순수하게 분리해 어두운 정장과 밝은 피부·셔츠 모두 같은 명암 경계(터미네이터)를 얻는다
  vec3 rawDirect = reflectedLight.directDiffuse / baseAlb;
  vec3 rawIndirect = reflectedLight.indirectDiffuse / baseAlb;
  float directI = dot(rawDirect, vec3(0.3, 0.59, 0.11));
  float totalI = directI + dot(rawIndirect, vec3(0.3, 0.59, 0.11)) * 0.45;
  ${
    isFace || role === 'skin'
      ? /* glsl */ `
  // 건반에서 반사되어 얼굴·턱 아래를 은은히 비추는 따뜻한 호박빛 바운스(내려다보는 표정·눈·눈썹 판독성 확보)
  float keyBounce = smoothstep(-0.25, 0.72, -vComicWorldNormal.y) * 0.34;
  totalI += keyBounce * 0.55;
  `
      : ''
  }

  vec3 cN = normalize(normal);
  vec3 cV = normalize(vViewPosition);
  float cNdotV = clamp(abs(dot(cN, cV)), 0.0, 1.0);
  float plainDamp = 1.0 - 0.7 * uPlain;

  // 1. 스파이더버스 스타일의 선명한 3단 그래픽 셀 셰이딩(따뜻한 밝은 면 · 중간 면 · 깊은 남보라 그림자 면)
  float bandMid = smoothstep(0.24, 0.34, totalI);
  float bandHi = smoothstep(0.70, 0.84, totalI);
  vec3 shadowCol = mix(baseAlb * ${isFace || role === 'skin' ? '0.42' : '0.32'}, uShadowColor * (0.44 + dot(baseAlb, vec3(0.33)) * 0.86), ${isShirt ? '0.36' : isFace || role === 'skin' ? '0.46' : '0.64'});
  vec3 midCol = baseAlb * (0.82 + 0.24 * clamp(rawDirect + rawIndirect * 0.5, 0.0, 1.35));
  vec3 litTint = mix(vec3(1.0), clamp(rawDirect / max(directI, 0.08), 0.78, 1.42), 0.52);
  vec3 hiCol = baseAlb * litTint * ${isHair ? '1.32' : isCloth ? '1.38' : '1.22'};

  vec3 cCel = mix(shadowCol, midCol, bandMid);
  cCel = mix(cCel, hiCol, bandHi);
  ${
    isFace || role === 'skin'
      ? /* glsl */ `
  cCel += vec3(0.85, 0.44, 0.20) * keyBounce * 0.24 * plainDamp;
  `
      : ''
  }

  // 2. 명암 경계(터미네이터) 벤데이 도트: 밝은 면→어두운 면 전환 띠에 또렷한 인쇄 망점을 둔다
  float termMask = smoothstep(0.10, 0.30, totalI) * (1.0 - smoothstep(0.48, 0.88, totalI));
  float htRadius = mix(0.16, 0.44, termMask);
  float htDot = comicHalftone(gl_FragCoord.xy, uCellPx, htRadius);
  float htAmt = htDot * termMask * uHalftone * ${dotGain} * plainDamp;
  cCel = mix(cCel, mix(shadowCol * 0.56, uInkColor, 0.48), htAmt * 0.74);

  // 3. 강렬한 유색 테두리광(위·뒤쪽 주광을 받는 실루엣 가장자리; 아프로 머리는 바깥 윗 실루엣에만 집중)
  float rimEdge = 1.0 - smoothstep(${isHair ? '0.12, 0.38' : '0.15, 0.44'}, cNdotV);
  float rimDir = smoothstep(${isHair ? '0.10, 0.68' : '-0.22, 0.52'}, vComicWorldNormal.y * 0.74 + 0.26);
  float rimLit = ${isHair ? '0.28 + 0.72 * smoothstep(0.14, 0.65, totalI)' : '0.36 + 0.64 * smoothstep(0.08, 0.55, totalI)'};
  cCel += uRimColor * rimEdge * rimDir * rimLit * ${rimGain} * plainDamp;

  ${
    isCloth
      ? /* glsl */ `
  // 정장 소매·몸통의 대담한 그래픽 각진 주름 그림자 띠(loft UV를 따라 꺾이는 굵은 코믹 셰이프)
  float uvFade = smoothstep(0.04, 0.14, vComicUv.y);
  float zigzag = abs(fract(vComicUv.y * 5.2 + sin(vComicUv.x * 6.2831853) * 0.18) - 0.5);
  float chevron = abs(fract(vComicUv.x * 2.0 + zigzag * 1.25) - 0.5);
  float foldBand = (1.0 - smoothstep(0.17, 0.22, chevron)) * uvFade * (1.0 - bandHi * 0.55);
  cCel = mix(cCel, mix(uShadowColor * 0.34, uInkColor, 0.66), foldBand * 0.80 * plainDamp);
  `
      : ''
  }

  ${
    isHand
      ? /* glsl */ `
  // 손가락 관절·손등 주름 잉크선(기존 Skin2 AO 활용) + 손끝 아랫면 건반 접촉 암부
  float aoCrease = 0.0;
  #ifdef USE_AOMAP
    float aoVal = texture2D(aoMap, vAoMapUv).r;
    aoCrease = 1.0 - smoothstep(0.44, 0.84, aoVal);
  #endif
  cCel = mix(cCel, uInkColor, clamp(aoCrease * uInk * 0.74 * (1.0 - 0.5 * uPlain), 0.0, 0.74));

  float overKeys = step(-0.63, vComicWorldPos.x) * step(vComicWorldPos.x, 0.63)
                 * step(-0.155, vComicWorldPos.z) * step(vComicWorldPos.z, 0.015);
  float keyGap = clamp((vComicWorldPos.y - 0.72) / 0.020, 0.0, 1.0);
  float underSide = smoothstep(-0.05, 0.50, -vComicWorldNormal.y);
  cCel *= 1.0 - overKeys * (1.0 - keyGap) * underSide * 0.45;

  // 빠른 구절 움직이는 손 가장자리 미세 청록·마젠타 인쇄 어긋남
  float isRight = smoothstep(-0.04, 0.04, vComicWorldPos.x);
  float mSpeed = mix(uMotionL, uMotionR, isRight) * (1.0 - uPlain);
  if (mSpeed > 0.01) {
    vec3 mDir = normalize(mix(uMotionDirL, uMotionDirR, isRight) + vec3(1e-4, 0.0, 0.0));
    float side = dot(normalize(vComicWorldNormal), mDir);
    float mRim = (1.0 - smoothstep(0.14, 0.45, cNdotV)) * mSpeed;
    cCel += vec3(0.10, 0.90, 1.0) * max(0.0, side) * mRim * 0.48;
    cCel += vec3(1.0, 0.18, 0.58) * max(0.0, -side) * mRim * 0.48;
  }
  `
      : ''
  }

  outgoingLight = cCel + totalEmissiveRadiance;
}
`;
}

/** 가벼운 MeshLambertMaterial 기반 코믹 셀·하프톤 재질에 셰이더를 결합한다 */
export function applyComicShader(
  material: THREE.MeshLambertMaterial,
  role: ComicShaderRole,
  uniforms: ComicUniforms,
) {
  const prev = material.onBeforeCompile;
  material.customProgramCacheKey = () => `comic-lambert:${role}`;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      VERTEX_DECL +
      shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${VERTEX_ASSIGN}`);

    shader.fragmentShader =
      FRAGMENT_HELPERS +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `${fragmentEffectFor(role)}\n#include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
}

/**
 * 초경량 역면 헐(Inverted Hull) 잉크 윤곽선 재질:
 * 기존 지오메트리를 복사하지 않고 버텍스 셰이더에서 법선 방향으로 살짝 밀어낸 BackSide 단색 패스.
 * 조명·텍스처 계산이 전혀 없어 GPU 비용이 극히 낮고, 손가락·턱선·정장 외곽에 선명한 코믹 먹선을 만든다.
 */
export function makeOutlineMaterial(
  color: THREE.ColorRepresentation = '#0c0812',
  width = 0.0026,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  mat.customProgramCacheKey = () => `comic-hull:${width.toFixed(4)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = { value: width };
    shader.vertexShader =
      'uniform float uOutlineWidth;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#ifdef USE_SKINNING
          vec3 comicOutN = normalize(objectNormal);
        #else
          vec3 comicOutN = normalize(normal);
        #endif
        vec4 comicMv = modelViewMatrix * vec4(transformed, 1.0);
        float comicDistScale = clamp(length(comicMv.xyz) * 0.48, 0.72, 1.55);
        transformed += comicOutN * uOutlineWidth * comicDistScale;
        #include <project_vertex>`,
      );
  };
  return mat;
}
