// 젖은 포장: 비가 그친 뒤의 밤거리처럼 바닥에 불빛이 비친다.
// · 물웅덩이 지도(tWet, 23m마다 반복)로 마른 곳·축축한 곳·고인 곳을 나눈다. 젖을수록 어둡고 매끈해진다.
// · 높음: 바닥(y=0)에 비친 장면을 반 해상도로 따로 그려(평면 거울) 프레넬로 섞는다.
//   고인 곳은 또렷하게, 축축한 곳은 밉맵으로 흐리고 결(노멀)을 따라 번지게.
// · 낮음: 거울 없이 젖은 색과 매끈함만(환경 맵이 비친다).
// 거울 계산은 three.js의 Reflector(MIT)와 같다: 반사 카메라, 텍스처 행렬, 비스듬한 근평면 자르기.
import * as THREE from 'three';

export class Mirror {
  readonly rt: THREE.WebGLRenderTarget;
  readonly matrix = new THREE.Matrix4();
  private cam = new THREE.PerspectiveCamera();
  private N = new THREE.Vector3(0, 1, 0);
  private P0 = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private view = new THREE.Vector3();
  private look = new THREE.Vector3();
  private target = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();

  constructor() {
    this.rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true });
    this.rt.texture.generateMipmaps = true;
    this.rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  setSize(w: number, h: number) {
    this.rt.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)));
  }
  /** 거울 카메라로 장면을 그린다. hide는 그동안 감춘다(바닥 자신, 바닥에 붙은 빛 무늬 등) */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[]) {
    const { N, P0, camPos, view, look, target, rot, cam } = this;
    camPos.setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(P0, camPos);
    if (view.dot(N) > 0) return;
    view.reflect(N).negate().add(P0);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    target.subVectors(P0, look).reflect(N).negate().add(P0);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(N);
    cam.lookAt(target);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // 바닥 아래는 그리지 않도록 근평면을 바닥에 맞춰 비스듬히 자른다
    this.plane.setFromNormalAndCoplanarPoint(N, P0).applyMatrix4(cam.matrixWorldInverse);
    const clip = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = cam.projectionMatrix.elements;
    const q = this.q;
    q.x = (Math.sign(clip.x) + e[8]) / e[0];
    q.y = (Math.sign(clip.y) + e[9]) / e[5];
    q.z = -1;
    q.w = (1 + e[10]) / e[14];
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;

    const was = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    const prev = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = shadows;
    hide.forEach((o, i) => (o.visible = was[i]));
  }
  dispose() {
    this.rt.dispose();
  }
}

export interface WetUniforms {
  tWet: { value: THREE.Texture };
  tMirror: { value: THREE.Texture | null };
  uMirrorM: { value: THREE.Matrix4 };
  uMirror: { value: number };
}

/** 포장 재질에 젖음을 입힌다. 같은 uniforms를 여러 재질이 나눠 쓴다 */
export function wetGround(mat: THREE.MeshStandardMaterial, u: WetUniforms) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorM;\nvarying vec3 vWetPos;\nvarying vec4 vMirrorUv;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wetW = modelMatrix * vec4(transformed, 1.0);
        vWetPos = wetW.xyz;
        vMirrorUv = uMirrorM * wetW;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D tWet;
        uniform sampler2D tMirror;
        uniform float uMirror;
        varying vec3 vWetPos;
        varying vec4 vMirrorUv;
        float wetPool, wetDamp;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float wm = texture2D(tWet, vWetPos.xz / 23.0).r;
          wetPool = smoothstep(0.6, 0.73, wm);
          wetDamp = 0.45 + 0.55 * smoothstep(0.25, 0.62, wm);
          diffuseColor.rgb *= mix(1.0 - 0.3 * wetDamp, 0.4, wetPool);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor * mix(1.0, 0.7, wetDamp), 0.05, wetPool);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, wetPool * 0.85));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uMirror > 0.5) {
          vec3 V = normalize(cameraPosition - vWetPos);
          float fres = 0.02 + 0.98 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
          vec4 mu = vMirrorUv;
          mu.xy += normal.xy * mix(0.05, 0.006, wetPool) * mu.w;
          vec3 refl = texture2DProj(tMirror, mu, mix(3.0, 0.0, wetPool)).rgb;
          float k = mix(0.3 * wetDamp, 1.0, wetPool) * fres;
          outgoingLight = outgoingLight * (1.0 - 0.5 * k) + refl * k;
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'wet-ground';
  return mat;
}
