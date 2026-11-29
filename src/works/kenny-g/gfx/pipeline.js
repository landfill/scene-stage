// 포스트프로세싱: 두 장면 크로스페이드 → 블룸 → 톤매핑 → 필름 룩(비네트·그레인·시네마 바)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehShader } from 'three/examples/jsm/shaders/BokehShader.js';

export const FX_LAYER = 1; // 빔·먼지·스프라이트 등 반투명 효과: 심도 렌더에서 제외한다

const MixShader = {
  uniforms: { a: { value: null }, b: { value: null }, mixv: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `
    uniform sampler2D a; uniform sampler2D b; uniform float mixv; varying vec2 vUv;
    void main(){
      vec4 ca = texture2D(a, vUv); vec4 cb = texture2D(b, vUv);
      // 화면 전체가 고르게 넘어가는 디졸브 (밝기로 먼저 번지게 하면 밝은 머리카락·옷만 앞 장면 위에 오려 붙인 듯 뜬다)
      float m = smoothstep(0.0, 1.0, mixv);
      gl_FragColor = vec4(mix(ca.rgb, cb.rgb, m), 1.0);
    }`,
};

class MixPass extends Pass {
  constructor(w, h) {
    super();
    const mk = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.rtA = mk(); this.rtB = mk();
    this.mat = new THREE.ShaderMaterial(MixShader);
    this.quad = new FullScreenQuad(this.mat);
    this.a = null; this.b = null; this.mix = 0;
    this.needsSwap = true;
  }
  setSize(w, h) { this.rtA.setSize(w, h); this.rtB.setSize(w, h); }
  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.mat.dispose(); this.quad.dispose(); }
  render(renderer, writeBuffer) {
    const draw = (rt, st) => {
      renderer.setRenderTarget(rt); renderer.clear();
      renderer.render(st.scene, st.camera);
    };
    draw(this.rtA, this.a);
    if (this.b && this.mix > 0) draw(this.rtB, this.b);
    this.mat.uniforms.a.value = this.rtA.texture;
    this.mat.uniforms.b.value = (this.b && this.mix > 0) ? this.rtB.texture : this.rtA.texture;
    this.mat.uniforms.mixv.value = (this.b && this.mix > 0) ? this.mix : 0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

// 얕은 심도: 현재 장면의 깊이를 따로 그려 초점 밖을 흐린다 (클로즈업 샷에서만 켠다)
class DofPass extends Pass {
  constructor(w, h) {
    super();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, blending: THREE.NoBlending });
    this.mat = new THREE.ShaderMaterial({ defines: { ...BokehShader.defines }, uniforms: THREE.UniformsUtils.clone(BokehShader.uniforms), vertexShader: BokehShader.vertexShader, fragmentShader: BokehShader.fragmentShader });
    this.mat.uniforms.tDepth.value = this.rt.texture;
    this.quad = new FullScreenQuad(this.mat);
    this.scene = null; this.camera = null; this.focus = 3; this.amount = 0;
    this.enabled = false;
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  dispose() { this.rt.dispose(); this.depthMat.dispose(); this.mat.dispose(); this.quad.dispose(); }
  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera } = this, u = this.mat.uniforms;
    const bg = scene.background, om = scene.overrideMaterial, mask = camera.layers.mask;
    scene.background = null; scene.overrideMaterial = this.depthMat; camera.layers.disable(FX_LAYER);
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, camera);
    renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sh;
    scene.background = bg; scene.overrideMaterial = om; camera.layers.mask = mask;
    u.tColor.value = readBuffer.texture; u.nearClip.value = camera.near; u.farClip.value = camera.far; u.aspect.value = camera.aspect;
    u.focus.value = this.focus; u.aperture.value = 0.006 * this.amount; u.maxblur.value = 0.0065 * this.amount;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1.7 }, bars: { value: 0.05 }, fade: { value: 0 }, warm: { value: 0.0 }, mem: { value: 0.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float aspect; uniform float bars; uniform float fade; uniform float warm; uniform float mem;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c * vec2(aspect*0.55, 1.0), c * vec2(aspect*0.55, 1.0));
      // 아주 약한 색수차
      float ca = 0.0012 * (0.3 + r2 * 3.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      // 컬러 그레이딩: 따뜻한 하이라이트 / 청록 섀도
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, col * vec3(1.06,1.0,0.92), smoothstep(0.35, 0.9, l));
      col = mix(col, col * vec3(0.9,0.98,1.1), 1.0 - smoothstep(0.0, 0.35, l));
      col = mix(vec3(l), col, 1.08);
      col += warm * vec3(0.18,0.09,0.03) * (1.0 - r2*2.0);
      // 기억 장면: 대비를 누그러뜨리고 따뜻하게, 암부를 살짝 띄우고 가장자리를 더 어둡게
      vec3 mc = pow(max(col, 0.0), vec3(0.9)) * vec3(1.05, 1.0, 0.93) + vec3(0.018, 0.012, 0.008);
      col = mix(col, mc, mem * 0.85);
      col *= 1.0 - mem * 0.22 * smoothstep(0.12, 0.7, r2);
      // 비네트
      float vig = smoothstep(0.95, 0.15, r2 * 1.6);
      col *= mix(0.45, 1.0, vig);
      // 필름 그레인
      float g = hash(uv * vec2(1920.0,1080.0) + fract(time) * 100.0) - 0.5;
      col += g * 0.035 * (1.0 - l * 0.6);
      // 시네마 바
      float bar = step(uv.y, bars) + step(1.0 - bars, uv.y);
      col = mix(col, vec3(0.0), bar);
      col *= (1.0 - fade);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// 아카이브 이식: 크기는 창이 아니라 sizeOf()가 돌려주는 화면 영역을 따른다. 창 resize 대신 바깥에서 resize()를 부른다.
export class Pipeline {
  constructor(canvas, sizeOf) {
    this.sizeOf = sizeOf;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const { w, h } = this.size();
    this.renderer.setSize(w, h, false);
    this.composer = new EffectComposer(this.renderer);
    this.mix = new MixPass(w, h);
    this.composer.addPass(this.mix);
    this.dof = new DofPass(w, h);
    this.composer.addPass(this.dof);
    this.dofOK = true; // 품질이 내려가면 끈다
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.62, 0.7, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.film = new ShaderPass(FilmShader);
    this.composer.addPass(this.film);
    this.resize();
  }
  size() { const { w, h } = this.sizeOf(); return { w: Math.max(2, w), h: Math.max(2, h) }; }
  dispose() {
    for (const p of this.composer.passes) p.dispose && p.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
  resize() {
    const { w, h } = this.size();
    const pr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    const a = w / h;
    this.aspect = a;
    this.film.uniforms.aspect.value = a;
    this.film.uniforms.bars.value = Math.min(0.065, Math.max(0, (1 - a / 2.1) / 2));
    this.onResize && this.onResize(a);
  }
  // look: { mem, bloom, dof: { scene, camera, focus, amount } }
  render(a, b, mix, time, fade, warm = 0, look = null) {
    this.mix.a = a; this.mix.b = b; this.mix.mix = mix;
    this.film.uniforms.time.value = time;
    this.film.uniforms.fade.value = fade;
    this.film.uniforms.warm.value = warm;
    this.film.uniforms.mem.value = look ? look.mem : 0;
    this.bloom.strength = look ? look.bloom : 0.62;
    const d = look && look.dof;
    this.dof.enabled = !!(d && this.dofOK && d.amount > 0.02);
    if (this.dof.enabled) { this.dof.scene = d.scene; this.dof.camera = d.camera; this.dof.focus = d.focus; this.dof.amount = d.amount; }
    this.composer.render();
  }
}

// 간단 환경맵 (금속 반사용) — 코드 생성 그라디언트 룸
export function makeEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 p; void main(){
      vec3 top=vec3(1.0,0.82,0.6)*1.4; vec3 mid=vec3(0.25,0.18,0.14); vec3 bot=vec3(0.05,0.03,0.03);
      vec3 c = p.y>0.0 ? mix(mid, top, pow(p.y,0.8)) : mix(mid, bot, -p.y);
      c += vec3(2.6,2.0,1.4) * smoothstep(0.93, 0.99, dot(p, normalize(vec3(0.4,0.8,0.5))));
      c += vec3(0.5,0.7,1.2) * smoothstep(0.9, 0.98, dot(p, normalize(vec3(-0.8,0.3,-0.3))));
      gl_FragColor=vec4(c,1.); }`,
  });
  s.add(new THREE.Mesh(geo, mat));
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  return rt.texture;
}
