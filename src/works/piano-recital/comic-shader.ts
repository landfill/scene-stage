// 3D 코믹 잉크선·하프톤·유색 반사광 셰이더 모듈(#147):
// 기존 Three.js MeshPhysicalMaterial의 조명·그림자 파이프라인(PCFSoftShadowMap, 스포트라이트, Skin2 AO/노멀)을 그대로 쓰면서
// onBeforeCompile로 간결한 명암 면, 45도 회전 안티에일리어싱 벤데이 도트(그림자 영역), 관절·주름 잉크선,
// 유색 테두리광, 그리고 빠른 손 가장자리의 미세 청록·마젠타 인쇄 어긋남을 얹는다(추가 렌더 패스 없음).
import * as THREE from 'three';

export interface ComicStyleConfig {
  /** 3D 코믹 잉크·하프톤 표현 활성화 */
  enabled: boolean;
  /** 그림자 안 벤데이 도트(하프톤) 강도(0…1, 기본 0.65) */
  halftone?: number;
  /** 선택적 잉크선·관절선 강도(0…1, 기본 0.72) */
  ink?: number;
  /** 유색 반사광(테두리광) 색(생략 시 곡의 mood.rim) */
  rimColor?: string;
  /** 그림자 틴트 색(생략 시 '#18243a') */
  shadowColor?: string;
  /** 잉크선 색(생략 시 '#101522') */
  inkColor?: string;
  /** 빠른 구절에서 손 가장자리 동작선·미세 청록/마젠타 어긋남 사용 여부(기본 true, 따라 치기에서는 자동 비활성) */
  motionFx?: boolean;
}

export type ComicShaderRole = 'hand' | 'skin' | 'face' | 'cloth' | 'velvet' | 'hair';

export interface ComicUniforms {
  /** 화면 공간 하프톤 격자 한 칸(물리 픽셀, DPR·해상도 배율에 맞춰 갱신해 저해상도 깜빡임을 막는다) */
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
  /** 1이면 따라 치기(follow) 모드: 색 어긋남과 과한 망점을 줄여 건반 판독을 최우선으로 둔다 */
  uPlain: { value: number };
}

export function createComicUniforms(config: ComicStyleConfig, fallbackRim = '#a8cce8'): ComicUniforms {
  return {
    uCellPx: { value: 6.5 },
    uHalftone: { value: config.halftone ?? 0.65 },
    uInk: { value: config.ink ?? 0.72 },
    uRimColor: { value: new THREE.Color(config.rimColor ?? fallbackRim) },
    uShadowColor: { value: new THREE.Color(config.shadowColor ?? '#18243a') },
    uInkColor: { value: new THREE.Color(config.inkColor ?? '#101522') },
    uMotionL: { value: 0 },
    uMotionR: { value: 0 },
    uMotionDirL: { value: new THREE.Vector3(1, 0, 0) },
    uMotionDirR: { value: new THREE.Vector3(1, 0, 0) },
    uPlain: { value: 0 },
  };
}

/** DPR과 자동 해상도 축소(scale)가 바뀌어도 하프톤 망점의 체감 크기(약 6.5 CSS px)를 일정하게 유지한다 */
export function updateComicCellSize(uniforms: ComicUniforms, dpr: number) {
  // 자동 축소로 dpr이 내려가도 격자 최소 4.5px을 지켜 모아레·깜빡임을 억제한다
  uniforms.uCellPx.value = Math.max(4.5, 6.4 * Math.max(0.5, dpr));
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

// 45도 회전 인쇄 망점(벤데이 도트): fwidth 기반 감쇠로 해상도 축소·카메라 이동 시 깜빡임을 억제한다
float comicHalftone(vec2 fragPx, float cellPx, float radius) {
  float inv = 1.0 / max(4.0, cellPx);
  vec2 p = fragPx * inv;
  // 45도 회전 격자
  vec2 rot = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
  vec2 cell = fract(rot) - 0.5;
  float dist = length(cell);
  float fw = max(0.06, fwidth(dist) * 1.25);
  // 셀이 너무 작아지면(저해상도) 고주파 깜빡임을 막기 위해 부드럽게 평균 밀도로 수렴한다
  float fade = smoothstep(3.5, 5.2, cellPx);
  float dotMask = 1.0 - smoothstep(radius - fw, radius + fw, dist);
  return mix(radius * radius * 2.2, dotMask, fade);
}
`;

function fragmentEffectFor(role: ComicShaderRole): string {
  const isHand = role === 'hand';
  const isCloth = role === 'cloth' || role === 'velvet';
  const isFace = role === 'face';
  const isHair = role === 'hair';

  const bandStrength = isHand ? '0.32' : isFace ? '0.42' : isHair ? '0.40' : '0.48';
  const rimStrength = isHand ? '0.36' : isFace ? '0.44' : isHair ? '0.48' : '0.46';
  const dotWeight = isHand ? '0.88' : isFace ? '0.72' : isHair ? '0.38' : '0.78';
  const rimContourStrength = isHand ? '0.30' : isFace ? '0.42' : isHair ? '0.36' : '0.44';

  return /* glsl */ `
{
  vec3 cCol = outgoingLight;
  float cLum = dot(cCol, vec3(0.2126, 0.7152, 0.0722));
  vec3 cN = normalize(normal);
  vec3 cV = normalize(vViewPosition);
  float cNdotV = clamp(abs(dot(cN, cV)), 0.0, 1.0);
  float plainDamp = 1.0 - 0.65 * uPlain;

  // 1. 넓고 간결한 3단 명암 면(원색과 질감을 해치지 않도록 부드럽게 섞는다)
  float stepLum = mix(
    mix(0.11, 0.34, smoothstep(0.08, 0.24, cLum)),
    mix(0.34, 0.88, smoothstep(0.32, 0.58, cLum)),
    smoothstep(0.26, 0.34, cLum)
  );
  float bandedScale = (stepLum + 0.02) / max(cLum + 0.02, 0.02);
  vec3 cBanded = cCol * mix(1.0, clamp(bandedScale, 0.65, 1.28), ${bandStrength} * plainDamp);

  // 어두운 그림자 면에 장면 색(남빛/슬레이트)을 은은히 섞는다
  float shadowBand = smoothstep(0.46, 0.12, cLum);
  cBanded = mix(cBanded, mix(cBanded, uShadowColor * (0.55 + cLum * 0.9), 0.42), shadowBand * 0.55 * plainDamp);

  // 2. 그림자 영역 벤데이 도트(하프톤): 밝은 면으로 갈수록 옅어지고, 가장 어두운 곳에서는 노이즈를 피한다
  float htArea = smoothstep(${isHand ? '0.68' : '0.58'}, 0.16, cLum) * smoothstep(0.025, 0.10, cLum);
  float htRadius = mix(0.14, 0.38, htArea);
  float htDot = comicHalftone(gl_FragCoord.xy, uCellPx, htRadius);
  float htAmt = htDot * htArea * uHalftone * ${dotWeight} * plainDamp;
  cBanded = mix(cBanded, min(cBanded * 0.46, uInkColor * 1.15), htAmt * 0.64);

  // 3. 유색 반사광(테두리광): 어두운 공연장에서 얼굴·손·드레스의 부피를 또렷이 드러낸다
  float fresnel = pow(1.0 - cNdotV, 2.8);
  // 위쪽·바깥쪽에서 오는 테두리광 비중을 높인다
  float rimDir = smoothstep(-0.35, 0.65, vComicWorldNormal.y * 0.65 + 0.35);
  cBanded += uRimColor * fresnel * rimDir * ${rimStrength} * (0.55 + 0.45 * smoothstep(0.03, 0.35, cLum)) * plainDamp;

  // 4. 선택적 잉크 윤곽·접힘선
  float edgeInk = smoothstep(0.28, 0.09, cNdotV) * uInk * ${rimContourStrength} * plainDamp;

  ${
    isHand
      ? /* glsl */ `
  // 손가락 관절 주름·손가락 사이 계곡 잉크선: 기존 Skin2 AO와 곡률(fwidth)을 써서 뼈 변형을 그대로 따른다
  float aoCrease = 0.0;
  #ifdef USE_AOMAP
    float aoVal = texture2D(aoMap, vAoMapUv).r;
    aoCrease = smoothstep(0.84, 0.46, aoVal);
  #endif
  float curv = smoothstep(0.15, 0.48, length(fwidth(cN)));
  // 손끝이 건반에 닿는 지점은 판독을 가리지 않도록 관절 주름선을 절제한다
  float jointInk = max(aoCrease * 0.82, curv * 0.36) * uInk * (1.0 - 0.5 * uPlain);
  cBanded = mix(cBanded, uInkColor, clamp(max(edgeInk, jointInk * 0.72), 0.0, 0.74));

  // 건반 위 손끝 아랫면 접촉 암부(KEY_TOP = 0.72 부근 0~20mm)
  float overKeys = step(-0.63, vComicWorldPos.x) * step(vComicWorldPos.x, 0.63)
                 * step(-0.155, vComicWorldPos.z) * step(vComicWorldPos.z, 0.015);
  float keyGap = clamp((vComicWorldPos.y - 0.72) / 0.020, 0.0, 1.0);
  float underSide = smoothstep(-0.05, 0.50, -vComicWorldNormal.y);
  float tipContact = overKeys * (1.0 - keyGap) * underSide;
  cBanded *= 1.0 - tipContact * 0.48;

  // 빠른 구절에서 움직이는 손 가장자리에만 미세 청록·마젠타 인쇄 어긋남(따라 치기 모드에서는 0)
  float isRight = smoothstep(-0.04, 0.04, vComicWorldPos.x);
  float mSpeed = mix(uMotionL, uMotionR, isRight) * (1.0 - uPlain);
  if (mSpeed > 0.01) {
    vec3 mDir = normalize(mix(uMotionDirL, uMotionDirR, isRight) + vec3(1e-4, 0.0, 0.0));
    float side = dot(normalize(vComicWorldNormal), mDir);
    float mRim = pow(1.0 - cNdotV, 2.1) * mSpeed;
    // 앞쪽 가장자리에는 청록, 뒤쪽 가장자리에는 마젠타를 소량 얹는다
    vec3 cyanTint = vec3(0.22, 0.90, 1.0);
    vec3 magentaTint = vec3(1.0, 0.28, 0.68);
    cBanded += cyanTint * max(0.0, side) * mRim * 0.42;
    cBanded += magentaTint * max(0.0, -side) * mRim * 0.42;
  }
  `
      : isCloth
        ? /* glsl */ `
  // 의상(드레스) UV 기반 주름·접힘 잉크선(loft UV가 뼈 변형을 그대로 따른다)
  float uFoldWave = sin(vComicUv.x * 6.2831853 * 6.0 + vComicUv.y * 2.2);
  float foldRidge = 1.0 - smoothstep(0.0, 0.16, abs(uFoldWave));
  // 양끝이 가늘어지는 테이퍼(허리·밑단·소매 끝 쪽에서 부드럽게 사라짐)
  float foldTaper = sin(clamp(vComicUv.y, 0.0, 1.0) * 3.14159265);
  float foldLine = foldRidge * pow(foldTaper, 0.6) * (0.45 + 0.55 * shadowBand);
  // 로우폴리 면 경계의 주름 강조는 그림자 면 위주로 절제한다
  float creaseInk = max(edgeInk, foldLine * uInk * 0.36 * plainDamp);
  cBanded = mix(cBanded, uInkColor, clamp(creaseInk, 0.0, 0.72));
  `
        : /* glsl */ `
  cBanded = mix(cBanded, uInkColor, clamp(edgeInk, 0.0, 0.62));
  `
  }

  outgoingLight = cBanded;
}
`;
}

/**
 * MeshPhysicalMaterial에 코믹 잉크·하프톤·유색 림광 셰이더를 결합한다.
 * 기존 onBeforeCompile(예: handSkin의 조명 채도 보정)이 있으면 먼저 실행한 뒤 덧붙인다.
 */
export function applyComicShader(
  material: THREE.MeshPhysicalMaterial,
  role: ComicShaderRole,
  uniforms: ComicUniforms,
) {
  const prev = material.onBeforeCompile;
  material.customProgramCacheKey = () => `comic:${role}`;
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
