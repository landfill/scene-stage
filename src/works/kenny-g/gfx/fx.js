// 볼류메트릭 빔, 먼지 파티클, 소프트 스프라이트 — 모두 코드 생성
import * as THREE from 'three';

let _sprite = null;
export function softSprite() {
  if (_sprite) return _sprite;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _sprite = new THREE.CanvasTexture(c);
  return _sprite;
}

export function makeBeam(len, radius, color, intensity) {
  const geo = new THREE.CylinderGeometry(0.04, radius, len, 40, 1, true);
  geo.translate(0, -len / 2, 0);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color(color) }, intensity: { value: intensity }, len: { value: len } },
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV;
      uniform float len;
      void main(){ vT = position.z/len; vN = normalize(normalMatrix*normal);
        vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 color; uniform float intensity; varying float vT; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
        float a = f * pow(clamp(1.0 - vT, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.06, clamp(vT, 0.0, 1.0)) * intensity;
        gl_FragColor = vec4(color * a, a); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = 5;
  return m;
}

export function makeDust(n, lo, hi, size = 0.045, color = 0xffe2b8) {
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = lo[0] + Math.random() * (hi[0] - lo[0]);
    pos[i * 3 + 1] = lo[1] + Math.random() * (hi[1] - lo[1]);
    pos[i * 3 + 2] = lo[2] + Math.random() * (hi[2] - lo[2]);
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size, map: softSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color, opacity: 0.8, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(dt, t) {
      const p = geo.attributes.position.array;
      for (let i = 0; i < n; i++) {
        p[i * 3 + 1] += (0.02 + Math.sin(seed[i] + t * 0.3) * 0.015) * dt * 4;
        p[i * 3] += Math.sin(t * 0.2 + seed[i]) * 0.01 * dt * 4;
        if (p[i * 3 + 1] > hi[1]) p[i * 3 + 1] = lo[1];
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
