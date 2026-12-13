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
/** 아래가 밝고 위로 사라지는 빛(업라이트가 벽을 핥는 모양) */
function washTex() {
  return canvasTex(64, 256, (g) => {
    for (let x = 0; x < 64; x++) {
      const k = Math.pow(Math.sin((x / 63) * Math.PI), 1.6);
      const gr = g.createLinearGradient(0, 256, 0, 0);
      gr.addColorStop(0, `rgba(255,255,255,${k})`);
      gr.addColorStop(0.25, `rgba(255,255,255,${0.45 * k})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 1, 256);
    }
  });
}
/** 빛기둥: 위가 밝고 아래로 옅어지는 원뿔 옆면 */
function beamTex() {
  return canvasTex(128, 256, (g) => {
    for (let x = 0; x < 128; x++) {
      const k = Math.pow(Math.sin((x / 127) * Math.PI), 2);
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, `rgba(255,255,255,${0.9 * k})`);
      gr.addColorStop(0.7, `rgba(255,255,255,${0.25 * k})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 1, 256);
    }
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
  const pt = plankTex(mood.floor);
  pt.wrapS = pt.wrapT = THREE.RepeatWrapping;
  pt.repeat.set(5, 5);
  pt.rotation = Math.PI / 2;
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: pt,
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.35,
    transparent: !!mirror,
    opacity: mirror ? 0.8 : 1,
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
  const wallDark = mats.get(new THREE.Color(mood.wall).multiplyScalar(0.18), 'plain');
  const slatMats = [0.85, 1, 1.15].map((k) => mats.get(new THREE.Color(mood.wall).multiplyScalar(k), 'wood'));
  // 살 뒤의 어두운 벽
  const backG = new THREE.CylinderGeometry(R + 0.2, R + 0.2, 7, 48, 1, true, Math.PI * 0.62, Math.PI * 1.2);
  const back = new THREE.Mesh(backG, wallDark);
  (back.material as THREE.Material).side = THREE.DoubleSide;
  back.position.set(C.x, 3.5, C.z);
  g.add(back);
  // 반대편을 처음 비추는 컷에서 같은 벽살과 조명 형상을 하나씩 다시 올리지 않는다.
  const slatShapes = [new THREE.BoxGeometry(.14, 7, .18), new THREE.BoxGeometry(.11, 7, .11)];
  const ups: THREE.Vector3[] = [];
  const a0 = Math.PI * 0.62,
    a1 = Math.PI * 1.82;
  const step = 0.32 / R;
  let n = 0;
  for (let a = a0; a < a1; a += step, n++) {
    // CylinderGeometry의 각(θ)과 같은 방향: x = sin θ, z = cos θ
    const x = C.x + Math.sin(a) * R,
      z = C.z + Math.cos(a) * R;
    const s = new THREE.Mesh(slatShapes[n % 2], slatMats[Math.floor(r() * 3)]);
    s.position.set(x, 3.5, z);
    s.lookAt(C.x, 3.5, C.z);
    s.receiveShadow = true;
    g.add(s);
    if (n % 4 === 1) ups.push(V(x, 0, z));
  }
  // 업라이트: 밑동의 작은 등과 벽을 핥는 빛(더하기 합성), 몇 개는 실제 빛
  const wash = washTex();
  const washMat = new THREE.MeshBasicMaterial({ map: wash, color: new THREE.Color(mood.up), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const fixture = mats.get('#1a120c', 'metal');
  const bulb = mats.get(new THREE.Color(mood.up).multiplyScalar(3), 'glow');
  const washShape = new THREE.PlaneGeometry(0.5, 3.0);
  const fixtureShape = new THREE.CylinderGeometry(0.05, 0.06, 0.06, 6);
  const bulbShape = new THREE.CircleGeometry(0.04, 6).rotateX(-Math.PI / 2);
  const upLights: THREE.PointLight[] = [];
  ups.forEach((p, i) => {
    const dir = V(C.x - p.x, 0, C.z - p.z).normalize();
    const at = p.clone().addScaledVector(dir, 0.22);
    const m = new THREE.Mesh(washShape, washMat);
    m.position.set(at.x, 1.5, at.z);
    m.lookAt(C.x, 1.8, C.z);
    g.add(m);
    const f = new THREE.Mesh(fixtureShape, fixture);
    f.position.set(at.x, 0.03, at.z);
    g.add(f);
    const b = new THREE.Mesh(bulbShape, bulb);
    b.position.set(at.x, 0.062, at.z);
    g.add(b);
    if (i % 2 === 0 && upLights.length < (high ? 5 : 3)) {
      const l = new THREE.PointLight(mood.up, 1.6, 3.2, 2);
      l.position.set(at.x, 0.4, at.z);
      g.add(l);
      upLights.push(l);
    }
  });
  disposers.push(() => {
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
  key.shadow.normalBias = 0.02;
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
  const bt = beamTex();
  const beamMat = new THREE.MeshBasicMaterial({ map: bt, color: new THREE.Color(mood.key), transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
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
    bt.dispose();
    beamMat.dispose();
    mg.dispose();
    moteMat.dispose();
    moteMap.dispose();
  });

  return {
    update(b) {
      const on = 0.42 + 0.58 * b.stage;
      // 여덟 마디에 한 번, 실제 그림자와 빛기둥을 함께 옮긴다.
      const arc = b.motion ? Math.sin((b.bar - 1 + b.phase) * Math.PI / 4) : 0;
      key.position.x = 0.9 + 0.48 * arc;
      beam.position.copy(key.position);
      ray.subVectors(key.target.position, key.position);
      beam.scale.y = (ray.length() + 0.6) / len;
      beam.quaternion.setFromUnitVectors(down, ray.normalize());
      key.intensity = mood.keyI * on * (0.9 + 0.13 * b.level + 0.04 * b.accent);
      rim.intensity = 14 + 7 * b.level + 2 * b.accent;
      beamMat.opacity = 0.06 * on * (0.8 + 0.3 * b.level);
      washMat.opacity = 0.45 * (0.68 + 0.35 * b.level);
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
