// 공연장 무대(네 곡이 같은 무대, 빛의 색만 곡마다 다르다).
// · 바닥: 붉은 갈색 나무 마루. 아래에 거울(Reflector)을 두고 마루를 반쯤 비치게 덮어 피아노 다리와 빛이 번져 비친다.
// · 뒷벽: 피아노를 감싸는 호를 따라 세운 나무 살(깊이가 번갈아 다르다), 밑동마다 위로 쏘는 업라이트.
// · 빛: 위에서 내리꽂는 스포트라이트(그림자, 빛기둥과 먼지), 객석 쪽 채움빛, 뒤에서 오는 테두리빛.
// · 반사 환경: 어두운 방에 따뜻한 세로 빛줄과 천장 조명판을 둔 작은 장면을 PMREM으로 구워 래커·금속이 비추게 한다.
// 좌표: 건반 앞끝 z=0, 피아노 몸통 -z, 연주자 +z, 객석은 +x·+z 쪽.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { StageAtmosphere } from './direction';
import type { Materials } from './styles';

export interface Mood {
  /** 스포트라이트 색과 세기 */
  key: string;
  keyI: number;
  /** 업라이트 색 */
  up: string;
  /** 객석 쪽 채움빛 */
  fill: string;
  fillI: number;
  /** 뒤에서 오는 테두리빛 */
  rim: string;
  /** 바닥 나무 색 */
  floor: string;
  /** 벽 나무 색 */
  wall: string;
}

export interface Beat {
  /** 〈기억의 거리〉 마지막 화음 뒤 되돌아오는 가로등과 거리의 밝기 */
  memoryGlow?: number;
  /** 왈츠 자동 시점에서만 창가의 나비를 연출한다. */
  butterfly?: boolean;
  t: number;
  level: number;
  /** 1부터 세는 마디 번호, 마디 진행률, 타건 여운 */
  bar: number;
  phase: number;
  accent: number;
  motion: boolean;
  /** 0 시작 전 … 1 연주 중 */
  stage: number;
}
export interface SetPiece {
  update(b: Beat): void;
  dispose(): void;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function rnd(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** 네 개의 음향판 뒤에 한 묶음씩 이어지는 간접 조명. */
function alcoveTex(mood: Mood) {
  const c = (tint: string, k: number) => new THREE.Color(tint).multiplyScalar(k).getStyle();
  return canvasTex(192, 768, (g) => {
    const wall = g.createLinearGradient(0, 0, 0, 768);
    wall.addColorStop(0, c(mood.wall, .05));
    wall.addColorStop(.55, c(mood.wall, .14));
    wall.addColorStop(.9, c(mood.up, .065));
    wall.addColorStop(1, c(mood.up, .16));
    g.fillStyle = wall;
    g.fillRect(0, 0, 192, 768);
    g.translate(48, 768);
    g.scale(1, 5.8);
    const cone = g.createRadialGradient(0, 0, 0, 0, 0, 96);
    cone.addColorStop(0, c(mood.up, .64));
    cone.addColorStop(.26, c(mood.up, .22));
    cone.addColorStop(1, 'transparent');
    g.fillStyle = cone;
    g.fillRect(-48, -96, 144, 96);
    g.translate(192, 0);
    g.fillRect(-96, -96, 48, 96);
  });
}

/** 업라이트 앞쪽 공기. 램프에서 퍼질수록 빛이 부드러워진다. */
function washTex() {
  return canvasTex(128, 256, (g) => {
    for (let i = 0; i < 256; i++) {
      const y = i / 255, w = 5 + y * 58;
      const gr = g.createLinearGradient(64 - w, 0, 64 + w, 0);
      gr.addColorStop(0, 'transparent');
      gr.addColorStop(.5, `rgba(255,255,255,${(1 - y) ** 2.7})`);
      gr.addColorStop(1, 'transparent');
      g.fillStyle = gr;
      g.fillRect(0, 255 - i, 128, 1);
    }
  });
}

/** 조명축에서 먼 원뿔의 경계와 카메라 가까이에서는 빛이 사라진다. */
function stageBeam(color: string) {
  return new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { beamColor: { value: new THREE.Color(color) }, power: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vToEye, vNormal;
      varying float vHeight;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vToEye = -mv.xyz;
        vNormal = normalMatrix * normal;
        vHeight = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vToEye, vNormal;
      varying float vHeight;
      uniform vec3 beamColor;
      uniform float power;
      void main() {
        float crossSection = abs(dot(normalize(vToEye), normalize(vNormal)));
        float haze = smoothstep(.03, .86, crossSection) * smoothstep(.25, 1.9, length(vToEye));
        gl_FragColor = vec4(beamColor, power * haze * vHeight * smoothstep(0., .32, vHeight));
      }`,
  });
}

/** DOM 없이 만드는 흰색 먼지 스프라이트. 원 둘레에서 알파가 0이 된다. */
function dustTex() {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  const edge = Math.exp(-4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (2 * x) / (size - 1) - 1;
      const dy = (2 * y) / (size - 1) - 1;
      const gaussian = Math.exp(-4 * (dx * dx + dy * dy));
      pixels[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, (gaussian - edge) / (1 - edge)));
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
function plankTex(base: string) {
  return canvasTex(1024, 1024, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 1024, 1024);
    const r = rnd(17);
    const W = 64;
    for (let x = 0; x < 1024; x += W) {
      let y = -r() * 600;
      while (y < 1024) {
        const L = 300 + r() * 420;
        const tone = r();
        g.fillStyle = tone > 0.5 ? `rgba(255,190,140,${0.04 + r() * 0.08})` : `rgba(40,12,4,${0.06 + r() * 0.12})`;
        g.fillRect(x, y, W, L);
        // 나뭇결
        for (let k = 0; k < 10; k++) {
          g.strokeStyle = `rgba(40,14,4,${0.05 + r() * 0.06})`;
          g.lineWidth = 1 + r() * 1.5;
          g.beginPath();
          const x0 = x + 4 + r() * (W - 8);
          g.moveTo(x0, y);
          g.bezierCurveTo(x0 + (r() - 0.5) * 20, y + L * 0.33, x0 + (r() - 0.5) * 20, y + L * 0.66, x0 + (r() - 0.5) * 10, y + L);
          g.stroke();
        }
        g.fillStyle = 'rgba(20,6,2,0.55)';
        g.fillRect(x, y, W, 2);
        y += L;
      }
      g.fillStyle = 'rgba(20,6,2,0.6)';
      g.fillRect(x, 0, 2, 1024);
    }
  });
}

/** 래커·금속이 비출 환경: 어두운 방, 따뜻한 세로 빛줄, 천장 조명판 */
export function hallEnvironment(renderer: THREE.WebGLRenderer, mood: Mood) {
  const env = new THREE.Scene();
  env.background = new THREE.Color('#120a06');
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(mood.up).multiplyScalar(2.2) });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 3.5), strip);
    m.position.set(Math.cos(a) * 6, 1.2, Math.sin(a) * 6);
    m.lookAt(0, 1.2, 0);
    env.add(m);
  }
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(mood.key).multiplyScalar(3) }));
  panel.position.set(1, 6, 2);
  panel.lookAt(0, 0, 0);
  env.add(panel);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(mood.floor).multiplyScalar(0.35) }));
  floor.position.y = -1;
  env.add(floor);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.02);
  env.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
  pm.dispose();
  return rt;
}

export function buildHall(
  scene: THREE.Scene,
  mats: Materials,
  high: boolean,
  mood: Mood,
  renderer: THREE.WebGLRenderer,
  atmosphere?: StageAtmosphere,
): SetPiece {
  const g = new THREE.Group();
  scene.add(g);
  const fogColor = atmosphere?.fog?.color ?? '#0c0705';
  scene.background = new THREE.Color(fogColor);
  scene.fog = new THREE.Fog(fogColor, atmosphere?.fog?.near ?? 8, atmosphere?.fog?.far ?? 17);
  const disposers: (() => void)[] = [];

  // ── 바닥 ───────────────────────────────
  let mirror: Reflector | null = null;
  if (high) {
    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    mirror = new Reflector(new THREE.PlaneGeometry(24, 24), {
      clipBias: 0.003,
      textureWidth: 1024,
      textureHeight: 1024,
      multisample: atmosphere?.floorReflectionMSAA === false ? 0 : 4,
      color: new THREE.Color('#7a6a60'),
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.001;
    g.add(mirror);
    disposers.push(() => {
      mirror!.geometry.dispose();
      (mirror!.material as THREE.Material).dispose();
      mirror!.getRenderTarget().dispose();
    });
  }
  const pt = plankTex(new THREE.Color(mood.floor).lerp(new THREE.Color('#353450'), .16).getStyle());
  pt.wrapS = pt.wrapT = THREE.RepeatWrapping;
  pt.repeat.set(5, 5);
  pt.rotation = Math.PI / 2;
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: pt,
    roughness: .38,
    clearcoat: .52,
    clearcoatRoughness: .3,
    transparent: !!mirror,
    opacity: mirror ? .69 : 1,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), floorMat);
  floor.receiveShadow = true;
  g.add(floor);
  disposers.push(() => {
    pt.dispose();
    floorMat.dispose();
  });

  // ── 뒷벽: 호를 따라 선 나무 살과 업라이트 ─────────
  const C = V(1.1, 0, 0.7),
    R = 5.4;
  const r = rnd(5);
  const wall = alcoveTex(mood);
  const wallDark = new THREE.MeshBasicMaterial({ map: wall, side: THREE.BackSide });
  // 살 뒤의 어두운 벽
  const backG = new THREE.CylinderGeometry(R + 0.2, R + 0.2, 7, 48, 1, true, Math.PI * 0.62, Math.PI * 1.2);
  const back = new THREE.Mesh(backG, wallDark);
  back.position.set(C.x, 3.5, C.z);
  g.add(back);
  // 반대편을 처음 비추는 컷에서 같은 벽살과 조명 형상을 하나씩 다시 올리지 않는다.
  const ups: THREE.Vector3[] = [];
  const a0 = Math.PI * 0.62,
    a1 = Math.PI * 1.82;
  const step = 0.32 / R;
  wall.wrapS = THREE.RepeatWrapping;
  wall.repeat.x = (a1 - a0) / (4 * step);
  const count = Math.ceil((a1 - a0) / step);
  const fins = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 7, 1), new THREE.MeshStandardMaterial({
    color: mood.wall, roughness: .46, emissive: new THREE.Color(mood.wall).multiplyScalar(.125),
  }), count);
  fins.receiveShadow = true;
  const placement = new THREE.Object3D();
  let n = 0;
  for (let a = a0; a < a1; a += step, n++) {
    // CylinderGeometry의 각(θ)과 같은 방향: x = sin θ, z = cos θ
    const x = C.x + Math.sin(a) * R,
      z = C.z + Math.cos(a) * R;
    placement.position.set(x, 3.5, z);
    placement.lookAt(C.x, 3.5, C.z);
    placement.scale.set(n % 2 ? .11 : .14, 1, n % 2 ? .11 : .18);
    placement.updateMatrix();
    fins.setMatrixAt(n, placement.matrix);
    fins.setColorAt(n, new THREE.Color().setScalar(.82 + r() * .36));
    if (n % 4 === 1) ups.push(V(x, 0, z));
  }
  g.add(fins);
  disposers.push(() => fins.dispose());
  // 업라이트: 밑동의 작은 등과 벽을 핥는 빛(더하기 합성), 몇 개는 실제 빛
  const wash = washTex();
  const washMat = new THREE.MeshBasicMaterial({ map: wash, color: new THREE.Color(mood.up), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const fixture = mats.get('#1a120c', 'metal');
  const bulb = mats.get(new THREE.Color(mood.up).multiplyScalar(3), 'glow');
  const washShape = new THREE.PlaneGeometry(1.15, 3.6);
  const fixtureShape = new THREE.CylinderGeometry(0.05, 0.06, 0.06, 6);
  const bulbShape = new THREE.CircleGeometry(0.04, 6).rotateX(-Math.PI / 2);
  // 선반 조명과 등기구는 전부 같은 모양이다. 한 재질당 한 번만 그린다.
  const washes = new THREE.InstancedMesh(washShape, washMat, ups.length);
  const fixtures = new THREE.InstancedMesh(fixtureShape, fixture, ups.length);
  const bulbs = new THREE.InstancedMesh(bulbShape, bulb, ups.length);
  const upLights: THREE.PointLight[] = [];
  ups.forEach((p, i) => {
    const dir = V(C.x - p.x, 0, C.z - p.z).normalize();
    const at = p.clone().addScaledVector(dir, 0.22);
    placement.position.set(at.x, 1.8, at.z);
    placement.lookAt(C.x, 1.8, C.z);
    placement.scale.setScalar(1);
    placement.updateMatrix();
    washes.setMatrixAt(i, placement.matrix);
    fixtures.setMatrixAt(i, placement.matrix.makeTranslation(at.x, .03, at.z));
    bulbs.setMatrixAt(i, placement.matrix.makeTranslation(at.x, .062, at.z));
    if (i % 2 === 0 && upLights.length < (high ? 5 : 3)) {
      const l = new THREE.PointLight(mood.up, 1.6, 3.2, 2);
      l.position.set(at.x, 0.4, at.z);
      g.add(l);
      upLights.push(l);
    }
  });
  g.add(washes, fixtures, bulbs);
  disposers.push(() => {
    washes.dispose();
    fixtures.dispose();
    bulbs.dispose();
    wash.dispose();
    washMat.dispose();
  });

  // ── 빛 ──────────────────────────────────
  const key = new THREE.SpotLight(mood.key, mood.keyI, 14, 0.38, 0.55, 1.5);
  key.position.set(0.9, 6.4, 1.6);
  key.target.position.set(-0.05, 0.6, 0.05);
  key.castShadow = true;
  key.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = high ? .003 : .006;
  g.add(key, key.target);
  const fill = new THREE.DirectionalLight(mood.fill, mood.fillI * 1.12);
  fill.position.set(4, 2.6, -3.8);
  g.add(fill);
  const rim = new THREE.SpotLight(mood.rim, 18, 12, 0.6, 0.8, 1.5);
  rim.position.set(-2.8, 4.2, -3.5);
  rim.target.position.set(0, 1, 0.2);
  g.add(rim, rim.target);
  g.add(new THREE.HemisphereLight('#6a4a34', '#1a0c06', 0.5));
  // 빛기둥과 먼지
  const beamMat = stageBeam(mood.key);
  const len = key.position.distanceTo(key.target.position) + 0.6;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, len * Math.tan(0.38) * 0.95, len, 24, 1, true).translate(0, -len / 2, 0), beamMat);
  beam.position.copy(key.position);
  beam.quaternion.setFromUnitVectors(V(0, -1, 0), key.target.position.clone().sub(key.position).normalize());
  g.add(beam);
  const motes = high ? 260 : 120;
  const mg = new THREE.BufferGeometry();
  const mp = new Float32Array(motes * 3);
  for (let i = 0; i < motes; i++) {
    const k = r(),
      rad = r() * (0.3 + k * 1.6);
    const ang = r() * Math.PI * 2;
    const p = key.position.clone().lerp(key.target.position, k);
    mp.set([p.x + Math.cos(ang) * rad, p.y, p.z + Math.sin(ang) * rad], i * 3);
  }
  mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const origins = mp.slice();
  const down = V(0, -1, 0);
  const ray = V();
  const moteMap = dustTex();
  const moteMat = new THREE.PointsMaterial({ map: moteMap, color: mood.key, size: 0.012, transparent: true, opacity: atmosphere?.dustOpacity ?? 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  moteMat.onBeforeCompile = (shader) => {
    const varying = 'varying float vDustFade;\n';
    // 원근 크기 계산 다음에 실제 렌더 픽셀로 제한한다. 카메라마다 자기 렌즈 깊이를 쓴다.
    shader.vertexShader = varying + shader.vertexShader.replace('#include <logdepthbuf_vertex>', `
      gl_PointSize = min(gl_PointSize, 9.0);
      vDustFade = smoothstep(0.45, 0.85, -mvPosition.z);
      #include <logdepthbuf_vertex>
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_particle_fragment>', `
      #include <map_particle_fragment>
      diffuseColor.a *= vDustFade;
    `);
  };
  const dust = new THREE.Points(mg, moteMat);
  g.add(dust);
  disposers.push(() => {
    beamMat.dispose();
    mg.dispose();
    moteMat.dispose();
    moteMap.dispose();
  });

  return {
    update(b) {
      const on = 0.42 + 0.58 * b.stage;
      wallDark.color.setScalar(.64 + .3 * b.stage + .25 * b.level);
      // 여덟 마디에 한 번, 실제 그림자와 빛기둥을 함께 옮긴다.
      const arc = b.motion ? Math.sin((b.bar - 1 + b.phase) * Math.PI / 4) : 0;
      key.position.x = 0.9 + 0.48 * arc;
      beam.position.copy(key.position);
      ray.subVectors(key.target.position, key.position);
      beam.scale.y = (ray.length() + 0.6) / len;
      beam.quaternion.setFromUnitVectors(down, ray.normalize());
      key.intensity = mood.keyI * on * (0.9 + 0.13 * b.level + 0.04 * b.accent);
      rim.intensity = 14 + 7 * b.level + 2 * b.accent;
      beamMat.uniforms.power.value = .078 * on * (0.8 + 0.3 * b.level);
      washMat.opacity = .8 * (.68 + .35 * b.level);
      for (const l of upLights) l.intensity = 1.6 * (0.7 + 0.32 * b.level);
      // 프레임 수와 무관하게 같은 곡 시각에는 먼지도 같은 자리에 놓인다.
      const time = b.motion ? b.t : 0;
      for (let i = 0; i < motes; i++) {
        const j = i * 3;
        mp[j] = origins[j] + 0.05 * Math.sin(time * 0.42 + i);
        mp[j + 1] = 0.3 + ((origins[j + 1] - 0.3 + time * 0.036 + 6) % 6);
      }
      mg.attributes.position.needsUpdate = true;
    },
    dispose() {
      disposers.forEach((d) => d());
    },
  };
}
