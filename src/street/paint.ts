// 거리의 화풍을 입히는 셰이더.
// 모든 표면은 같은 규칙으로 칠한다: 바탕색 × (하늘빛 + 끊어진 달빛) + 가로등의 따뜻한 빛, 그 위에 붓질 무늬.
// 멀어질수록 그 방향 지평선의 그림 색으로 녹아든다(공기 원근). 색은 sRGB 그대로 다룬다(그림과 같은 공간).
import * as THREE from 'three';

export const MAX_LIGHTS = 12;

/** 그림 공간(sRGB)의 색을 변환 없이 담는다. 셰이더도 같은 공간에서 계산한다(THREE.Color('#..')는 선형으로 바꿔 버린다). */
export function raw(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Color().setRGB(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace);
}

/** 모든 재질이 함께 쓰는 값. 같은 객체를 넘겨 한 번 바꾸면 모두 바뀐다. */
export function sharedUniforms(sky: THREE.Texture, flow: THREE.Texture, strokes: THREE.Texture, el: [number, number]) {
  return {
    uSky: { value: sky },
    uFlow: { value: flow },
    uStrokes: { value: strokes },
    uEl: { value: new THREE.Vector2(el[0], el[1]) },
    uCam: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uFog: { value: 0.0085 },
    uFlowAmt: { value: 0.006 },
    uAmbTop: { value: raw('#6470ad') },
    uAmbLow: { value: raw('#332c58') },
    uKeyDir: { value: new THREE.Vector3(-0.35, 0.75, 0.55).normalize() },
    uKeyCol: { value: raw('#3c4a86') },
    uLP: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
    uLC: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0, 0, 0)) },
  };
}
export type Shared = ReturnType<typeof sharedUniforms>;

const FOG = /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uCam;
uniform float uFog;
uniform vec2 uEl;
vec3 horizonColor(vec3 d) {
  float az = atan(d.x, -d.z);
  float u = 0.5 + az / 6.2831853;
  float v = (5.0 - uEl.x) / (uEl.y - uEl.x);
  return texture2D(uSky, vec2(u, v), 4.0).rgb;
}
float fogAmount(vec3 wp) {
  float dist = length(wp - uCam);
  return clamp(1.0 - exp(-pow(dist * uFog, 1.5)), 0.0, 1.0);
}
vec3 applyFog(vec3 col, vec3 wp, float k) {
  return mix(col, horizonColor(wp - uCam), fogAmount(wp) * k);
}
`;

const SKY_SAMPLE = /* glsl */ `
vec3 skyAt(vec3 d, float bias) {
  d = normalize(d);
  float az = atan(d.x, -d.z);
  float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
  vec2 uv = vec2(0.5 + az / 6.2831853, clamp((el - uEl.x) / (uEl.y - uEl.x), 0.002, 0.998));
  return texture2D(uSky, uv, bias).rgb;
}
`;

// ── 하늘 ────────────────────────────────────────────────────
export function skyMaterial(u: Shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uSky: u.uSky, uFlow: u.uFlow, uEl: u.uEl, uTime: u.uTime, uFlowAmt: u.uFlowAmt, uZenith: { value: raw('#182160') } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky;
      uniform sampler2D uFlow;
      uniform vec2 uEl;
      uniform float uTime;
      uniform float uFlowAmt;
      uniform vec3 uZenith;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float az = atan(d.x, -d.z);
        float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
        vec2 uv = vec2(0.5 + az / 6.2831853, clamp((el - uEl.x) / (uEl.y - uEl.x), 0.002, 0.998));
        // 붓질이 흐름 지도를 따라 천천히 흐른다(두 위상을 엇갈려 섞는다)
        vec2 flow = (texture2D(uFlow, uv).rg - 0.5) * 2.0;
        float t = uTime * 0.03;
        float p0 = fract(t);
        float p1 = fract(t + 0.5);
        vec3 c0 = texture2D(uSky, uv - flow * p0 * uFlowAmt).rgb;
        vec3 c1 = texture2D(uSky, uv - flow * p1 * uFlowAmt).rgb;
        vec3 col = mix(c0, c1, abs(0.5 - p0) * 2.0);
        col = mix(col, uZenith, smoothstep(uEl.y - 8.0, uEl.y + 16.0, el));
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
}

// ── 칠한 표면 ───────────────────────────────────────────────
export interface PaintOptions {
  map?: THREE.Texture;
  /** 스스로 빛나는 표면(불 켜진 창, 간판). 1이면 빛을 받지 않고 제 색으로 빛난다. */
  emissive?: number;
  /** 창틀을 그린다 */
  window?: boolean;
  alphaTest?: number;
  side?: THREE.Side;
}

export function paintMaterial(u: Shared, opt: PaintOptions = {}) {
  const defines: Record<string, string> = {};
  if (opt.map) defines.USE_PMAP = '';
  if (opt.emissive) defines.EMISSIVE = '';
  if (opt.window) defines.WINDOW = '';
  const m = new THREE.ShaderMaterial({
    defines,
    vertexColors: true,
    side: opt.side ?? THREE.FrontSide,
    transparent: false,
    uniforms: {
      ...u,
      uMap: { value: opt.map ?? null },
      uGlow: { value: opt.emissive ?? 0 },
      uAlphaTest: { value: opt.alphaTest ?? 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aKind;
      varying vec3 vPos;
      varying vec3 vN;
      varying vec3 vCol;
      varying float vKind;
      varying vec2 vUv;
      void main() {
        #ifdef USE_INSTANCING
          mat4 m = modelMatrix * instanceMatrix;
        #else
          mat4 m = modelMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vPos = wp.xyz;
        vN = normalize(mat3(m) * normal);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = color;
        #endif
        vKind = aKind;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uStrokes;
      uniform sampler2D uMap;
      uniform float uGlow;
      uniform float uAlphaTest;
      uniform float uTime;
      uniform vec3 uAmbTop;
      uniform vec3 uAmbLow;
      uniform vec3 uKeyDir;
      uniform vec3 uKeyCol;
      uniform vec3 uLP[${MAX_LIGHTS}];
      uniform vec3 uLC[${MAX_LIGHTS}];
      varying vec3 vPos;
      varying vec3 vN;
      varying vec3 vCol;
      varying float vKind;
      varying vec2 vUv;
      ${FOG}
      ${SKY_SAMPLE}
      // 표면 방향에 맞는 붓질: 길은 거리를 따라, 벽은 세로로, 나무는 짧은 점으로
      float strokeAt(vec3 p, vec3 n, float kind) {
        vec3 an = abs(n);
        if (kind > 0.5 && kind < 1.5) return texture2D(uStrokes, p.xz * 0.45 + vec2(p.y * 0.3, -p.y * 0.2)).b;
        if (an.y > 0.7) return texture2D(uStrokes, vec2(p.z, p.x) * 0.12).r;
        if (an.y > 0.25) return texture2D(uStrokes, vec2(p.x + p.z, p.y) * 0.28).r;
        vec2 uv = an.x > an.z ? vec2(p.z, p.y) : vec2(p.x, p.y);
        return texture2D(uStrokes, uv * 0.17).g;
      }
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float s = strokeAt(vPos, n, vKind);
        float sv = s - 0.5;
        vec3 base = vCol;
        float alpha = 1.0;
        #ifdef USE_PMAP
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < uAlphaTest) discard;
          base *= tex.rgb;
        #endif
        #ifdef EMISSIVE
          vec3 col = base * (0.92 + sv * 0.35) * uGlow;
          #ifdef WINDOW
            // 창틀과 가운데 살
            vec2 w = vUv;
            float pane = step(0.07, w.x) * step(w.x, 0.93) * step(0.06, w.y) * step(w.y, 0.94);
            pane *= smoothstep(0.02, 0.045, abs(w.x - 0.5)) * smoothstep(0.018, 0.04, abs(w.y - 0.64));
            col *= mix(0.78, 1.12, w.y) ;
            col = mix(vec3(0.09, 0.09, 0.17), col, pane);
          #endif
          col = applyFog(col, vPos, 0.72);
          gl_FragColor = vec4(col, 1.0);
        #else
        // 부서진 색: 붓질마다 밝기와 온도가 엇갈린다
        float s2 = strokeAt(vPos * 0.37 + 11.0, n, vKind);
        float sv2 = s2 - 0.5;
        base *= 0.74 + s * 0.52 + sv2 * 0.18;
        base *= mix(vec3(0.86, 0.92, 1.16), vec3(1.14, 1.02, 0.84), clamp(s * 0.9 + sv2 * 0.6, 0.0, 1.0));
        float up = n.y * 0.5 + 0.5;
        vec3 amb = mix(uAmbLow, uAmbTop, up);
        float key = max(dot(n, uKeyDir), 0.0);
        key = clamp(floor(key * 3.0 + 0.45 + sv * 0.9) / 3.0, 0.0, 1.0);
        vec3 light = amb + uKeyCol * key;
        vec3 warm = vec3(0.0);
        for (int i = 0; i < ${MAX_LIGHTS}; i++) {
          vec3 L = uLP[i] - vPos;
          float d2 = dot(L, L);
          float att = 1.0 / (1.0 + d2 * 0.16);
          float nd = max(dot(n, L * inversesqrt(d2 + 1e-4)), 0.0) * 0.8 + 0.2;
          warm += uLC[i] * att * nd;
        }
        warm *= 0.75 + sv * 0.7;
        vec3 col = base * light + base * warm * 2.6 + warm * 0.08;
        // 젖은 길: 비스듬히 볼수록 하늘과 불빛이 비친다
        if (vKind > 1.5 && vKind < 2.5) {
          vec3 v = normalize(vPos - uCam);
          float fres = pow(1.0 - max(-v.y, 0.0), 5.0);
          vec3 r = reflect(v, n);
          vec3 refl = skyAt(r, 2.5);
          col = mix(col, refl * 0.9 + warm * 0.3, clamp(fres * (0.6 + sv * 1.1) * 0.85 + 0.08, 0.0, 1.0));
        }
        col = applyFog(col, vPos, 1.0);
        gl_FragColor = vec4(col, alpha);
        #endif
      }`,
  });
  return m;
}

// ── 빛무리(가로등 머리, 전구, 창의 번짐) ─────────────────────
export function glowMaterial(u: Shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uSky: u.uSky, uCam: u.uCam, uFog: u.uFog, uEl: u.uEl, uTime: u.uTime, uChase: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 iPos;
      attribute vec3 iColor;
      attribute float iSize;
      attribute float iPhase;
      uniform float uTime;
      uniform float uChase;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vWorld;
      void main() {
        vec4 mv = viewMatrix * vec4(iPos, 1.0);
        mv.xy += position.xy * iSize;
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        // 전구 행렬은 차례로 깜빡이고(iPhase ≥ 10), 나머지는 아주 조금 숨 쉰다
        float chase = iPhase >= 10.0 ? 0.55 + 0.45 * step(0.5, fract((iPhase - 10.0) * 0.25 - uTime * 1.6 * uChase)) : 0.93 + 0.07 * sin(uTime * 1.7 + iPhase * 6.0);
        vCol = iColor * chase;
        vWorld = iPos;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vWorld;
      ${FOG}
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = exp(-r * r * 5.0) * 0.75 + smoothstep(0.22, 0.0, r) * 0.6;
        a *= 1.0 - smoothstep(0.85, 1.0, r);
        a *= 1.0 - fogAmount(vWorld) * 0.75;
        gl_FragColor = vec4(vCol * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ── 젖은 길에 길게 비친 불빛 ────────────────────────────────
export function streakMaterial(u: Shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uSky: u.uSky, uCam: u.uCam, uFog: u.uFog, uEl: u.uEl, uStrokes: u.uStrokes, uTime: u.uTime },
    vertexShader: /* glsl */ `
      attribute vec3 iPos;
      attribute vec3 iColor;
      attribute vec2 iShape;
      uniform vec3 uCam;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vWorld;
      void main() {
        vec2 to = uCam.xz - iPos.xz;
        vec2 ax = normalize(to + vec2(0.0001));
        vec2 pp = vec2(-ax.y, ax.x);
        float t = position.y + 0.5;
        float len = min(iShape.x, length(to) * 0.8);
        vec2 xz = iPos.xz + ax * (t * len) + pp * position.x * iShape.y * (1.0 - t * 0.35);
        vec3 wp = vec3(xz.x, 0.025, xz.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        vUv = vec2(position.x + 0.5, t);
        vCol = iColor;
        vWorld = wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uStrokes;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec3 vWorld;
      ${FOG}
      void main() {
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float along = pow(1.0 - vUv.y, 1.4) * smoothstep(0.0, 0.08, vUv.y);
        // 물결: 가로 붓질로 끊긴다
        float s = texture2D(uStrokes, vec2(vWorld.z * 0.9 + uTime * 0.05, vWorld.x * 0.6)).r;
        float a = across * across * along * smoothstep(0.32, 0.75, s + across * 0.25);
        a *= 1.0 - fogAmount(vWorld) * 0.8;
        gl_FragColor = vec4(vCol * a * 0.85, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
