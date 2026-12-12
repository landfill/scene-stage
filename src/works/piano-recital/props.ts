// 곡마다 무대에 더하는 소품 하나와 그 빛(#113). 같은 공연장이라도 들어가면 곡이 바뀐 것을 알 수 있게 한다.
// · 편지(볕이 접힌 편지): 피아노 뚜껑 앞쪽 판 위에 접힌 편지와 봉투, 그 위로 맺힌 작은 빛
// · 등(창가의 등불): 연주자 왼쪽 뒤에 선 스탠드 등. 갓 안이 빛나고 둘레를 데운다
// · 창살 빛(창가에 접어 둔 햇살): 무대 뒤 벽에 비스듬히 떨어진 창틀 무늬 빛
// · 종(저녁 종소리): 피아노 뒤쪽 높이 매단 종 셋. 소리가 커지면 아주 조금 흔들린다
// · 가로등과 황혼의 거리, 왈츠의 커튼과 햇살, 복도의 빗방울은 각 곡 전용 세트로 만든다.
import { buildWaltzWindow } from './waltz-window';
import { buildMemoryStreet } from './memory-street';
import { buildRainReflections } from './rain-reflections';
import type { Piece } from './piece';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Beat, Mood, SetPiece } from './sets';
import type { Materials } from './styles';

export type PropKind = 'letter' | 'lamp' | 'window' | 'bells' | 'streetlamp' | 'waltz' | 'puddles';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** 가운데가 밝고 가장자리로 사라지는 둥근 빛 */
function poolTex() {
  return canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
}
/** 물웅덩이: 가장자리가 고르지 않게 흐려지는 납작한 얼룩 */
function windowTex() {
  return canvasTex(256, 256, (g) => {
    g.filter = 'blur(5px)';
    g.fillStyle = '#fff';
    const pad = 22,
      bar = 12,
      cols = 2,
      rows = 3;
    const cw = (256 - pad * 2 - bar * (cols - 1)) / cols,
      ch = (256 - pad * 2 - bar * (rows - 1)) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) g.fillRect(pad + i * (cw + bar), pad + j * (ch + bar), cw, ch);
  });
}
/** 바닥(마루)에 눕힌 더하기 합성 빛 판 */
function floorLight(map: THREE.Texture, color: THREE.ColorRepresentation, w: number, h: number, opacity: number) {
  const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), m);
  mesh.position.y = 0.004;
  mesh.renderOrder = 2;
  return mesh;
}
/** 서서 카메라를 보는 빛 번짐(전구·등 유리) */
function halo(map: THREE.Texture, color: THREE.ColorRepresentation, size: number, opacity: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}
/** 종: 어깨가 둥글고 입이 벌어진 회전체 */
function bellGeo(r: number) {
  const pts = [
    [0.0, 1.0],
    [0.28, 0.98],
    [0.42, 0.88],
    [0.48, 0.62],
    [0.56, 0.3],
    [0.74, 0.08],
    [0.8, 0.0],
    [0.72, 0.0],
  ].map(([x, y]) => new THREE.Vector2(x * r, y * r * 1.25 - r * 1.25));
  return new THREE.LatheGeometry(pts, 14);
}

export function buildProp(scene: THREE.Scene, mats: Materials, kind: PropKind | undefined, mood: Mood, high: boolean, piece: Piece): SetPiece {
  if (kind === 'waltz') return buildWaltzWindow(scene, high);
  if (kind === 'puddles') return buildRainReflections(scene, high, piece);
  const street = kind === 'streetlamp' ? buildMemoryStreet(scene, high) : undefined;
  const g = new THREE.Group();
  scene.add(g);
  const textures: THREE.Texture[] = [];
  const own: (THREE.Material | THREE.BufferGeometry)[] = [];
  const keep = <T extends THREE.Object3D>(o: T) => {
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      // 스프라이트는 three가 모든 스프라이트에 같은 판을 쓰므로 놓지 않는다
      if (m.geometry && !(x as THREE.Sprite).isSprite) own.push(m.geometry);
      // 공유 재질(mats)은 Materials가 놓는다. 여기서 만든 것만 모은다
      const mat = m.material as THREE.Material | undefined;
      if (mat && (mat as THREE.MeshBasicMaterial).blending === THREE.AdditiveBlending) own.push(mat);
    });
    return o;
  };
  const tex = <T extends THREE.Texture>(t: T) => (textures.push(t), t);
  let update: (b: Beat) => void = () => {};
  const on = (b: Beat) => 0.35 + 0.65 * b.stage;

  switch (kind) {
    case 'letter': {
      // 뚜껑 앞쪽 판(높이 0.93m) 위, 보면대 오른쪽 끝과 케이스 모서리 사이. 객석에서 보인다
      const paper = mats.get('#f6ecd6', 'paper');
      const env = mats.get('#e8d4ac', 'paper');
      const at = V(0.56, 0.935, -0.42);
      const letter = new THREE.Group();
      letter.position.copy(at);
      letter.rotation.y = 0.5;
      // 봉투(바닥에 납작)와 그 위에 반쯤 펼쳐 둔 편지(두 장이 접힌 선에서 꺾인다)
      const e = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.12).rotateX(-Math.PI / 2), env);
      e.position.set(-0.03, 0.001, 0.02);
      e.rotation.y = -0.25;
      const flap = new THREE.Mesh(new THREE.CircleGeometry(0.07, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), env);
      flap.position.set(-0.03, 0.002, -0.01);
      flap.rotation.y = -0.25;
      const half = new THREE.PlaneGeometry(0.15, 0.1).translate(0, 0.05, 0);
      const a = new THREE.Mesh(half, paper);
      a.rotation.x = -Math.PI / 2;
      a.position.set(0.03, 0.006, 0.0);
      const b2 = new THREE.Mesh(half.clone(), paper);
      b2.rotation.x = -Math.PI / 2 + 0.55;
      b2.position.set(0.03, 0.006, -0.1);
      letter.add(e, flap, a, b2);
      letter.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      g.add(keep(letter));
      // 편지 위에 맺힌 작은 빛
      const pt = tex(poolTex());
      const glow = keep(floorLight(pt, mood.key, 0.55, 0.55, 0.35));
      glow.position.set(at.x, at.y + 0.002, at.z);
      g.add(glow);
      update = (b) => ((glow.material as THREE.MeshBasicMaterial).opacity = 0.35 * on(b));
      break;
    }
    case 'lamp': {
      // 연주자 왼쪽 뒤(객석에서 보면 연주자 너머)에 선 스탠드 등
      const metal = mats.get('#2a221c', 'metal');
      const shade = new THREE.MeshStandardMaterial({ color: '#f4d6a0', emissive: '#ffb058', emissiveIntensity: 1.4, side: THREE.DoubleSide, roughness: 0.9 });
      own.push(shade);
      const at = V(-1.5, 0, -0.3);
      const lamp = new THREE.Group();
      lamp.position.copy(at);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 14), metal);
      base.position.y = 0.015;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 6), metal);
      pole.position.y = 0.78;
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.26, 16, 1, true), shade);
      sh.position.y = 1.58;
      lamp.add(base, pole, sh);
      base.castShadow = pole.castShadow = true;
      g.add(keep(lamp));
      const pt = tex(poolTex());
      const bulb = keep(halo(pt, '#ffc070', 0.9, 0.5));
      bulb.position.set(at.x, 1.56, at.z);
      const pool = keep(floorLight(pt, '#ffb058', 2.2, 2.2, 0.32));
      pool.position.x = at.x;
      pool.position.z = at.z;
      const light = new THREE.PointLight('#ffb466', 2.4, 4.5, 2);
      light.position.set(at.x, 1.5, at.z);
      g.add(bulb, pool, light);
      update = (b) => {
        const k = on(b);
        light.intensity = 2.4 * k;
        (bulb.material as THREE.SpriteMaterial).opacity = 0.5 * k;
        (pool.material as THREE.MeshBasicMaterial).opacity = 0.32 * k;
        shade.emissiveIntensity = 1.4 * k;
      };
      break;
    }
    case 'window': {
      // 무대 뒤 벽(나무 살)에 떨어진 창틀 무늬 빛. 창은 객석 쪽 위에 있어 빛이 비스듬히 기운다
      const wt = tex(windowTex());
      const m = new THREE.MeshBasicMaterial({ map: wt, color: mood.key, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const geo = new THREE.PlaneGeometry(1.5, 1.9).applyMatrix4(new THREE.Matrix4().makeShear(0.35, 0, 0, 0, 0, 0));
      const w = keep(new THREE.Mesh(geo, m));
      w.position.set(-3.4, 1.35, -1.8);
      w.lookAt(1.1, 1.35, 0.7);
      w.renderOrder = 2;
      g.add(w);
      update = (b) => (m.opacity = 0.5 * on(b) * (0.94 + 0.06 * b.level));
      break;
    }
    case 'bells': {
      // 객석에서 보면 연주자 너머(피아노 뚜껑 왼쪽) 높이 매단 종 셋(크기가 다르다)
      const bronze = mats.get('#b48a48', 'metal');
      const rod = mats.get('#1c1612', 'metal');
      const bells: THREE.Group[] = [];
      const spots: [number, number, number, number][] = [
        [-2.6, 1.78, -0.85, 0.3],
        [-2.45, 1.95, -1.15, 0.23],
        [-2.3, 1.72, -1.45, 0.18],
      ];
      for (const [x, y, z, r] of spots) {
        const hang = new THREE.Group();
        hang.position.set(x, y + 1.2, z);
        const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.2, 4), rod);
        line.position.y = -0.6;
        const bell = new THREE.Mesh(bellGeo(r), bronze);
        bell.position.y = -1.2;
        const clap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.12, 8, 6), rod);
        clap.position.y = -1.2 - r * 1.15;
        hang.add(line, bell, clap);
        g.add(keep(hang));
        bells.push(hang);
      }
      // 종을 비추는 빛(테두리빛 색)
      const light = new THREE.PointLight(mood.rim, 5, 3.5, 2);
      light.position.set(-1.7, 1.9, -0.5);
      g.add(light);
      update = (b) => {
        bells.forEach((h, i) => {
          const sway = b.motion ? (0.012 + 0.03 * b.level) * Math.sin(b.t * (1.1 + i * 0.37) + i * 2) : 0;
          h.rotation.z = sway;
          h.rotation.x = sway * 0.4;
        });
        light.intensity = 5 * on(b);
      };
      break;
    }
    case 'streetlamp': {
      // 객석에서 보면 연주자 너머(피아노 뚜껑 왼쪽)에 선 옛 가로등: 기둥, 네모진 등갓, 빛나는 유리.
      // 멀리 있어 작게(0.6배) 지어 휴대폰 세로 화면에서도 등갓까지 보이게 한다
      const iron = mats.get('#18120e', 'metal');
      const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc890').multiplyScalar(2.2), toneMapped: false });
      own.push(glass);
      const at = V(-2.2, 0, -1.4);
      const post = new THREE.Group();
      post.position.copy(at);
      post.rotation.y = 0.7;
      post.scale.setScalar(0.6);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 8), iron);
      base.position.y = 0.25;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 3.0, 8), iron);
      pole.position.y = 1.9;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 4), iron);
      cap.position.y = 3.78;
      cap.rotation.y = Math.PI / 4;
      const box = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.3, 4, 1, true), glass);
      box.position.y = 3.56;
      box.rotation.y = Math.PI / 4;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 8), iron);
      ring.position.y = 3.4;
      // 등갓 꼭지와 유리창 틀을 기존 쇠붙이와 한 번에 그린다.
      const trim = [
        new THREE.SphereGeometry(.034, 8, 6).translate(0, 3.88, 0),
        new THREE.CylinderGeometry(.19, .19, .023, 4).rotateY(Math.PI / 4).translate(0, 3.705, 0),
        ...[-1, 1].flatMap(x => [-1, 1].map(z =>
          new THREE.CylinderGeometry(.009, .008, .316, 6)
            .rotateZ(-x * .118).rotateX(z * .118).translate(x * .089, 3.56, z * .089))),
      ];
      const parts = [base, pole, cap, ring].map<THREE.BufferGeometry>(mesh => {
        mesh.updateMatrix();
        return mesh.geometry.applyMatrix4(mesh.matrix);
      }).concat(trim);
      post.add(new THREE.Mesh(mergeGeometries(parts), iron), box);
      parts.forEach(part => part.dispose());
      g.add(keep(post));
      const pt = tex(poolTex());
      const glow = keep(halo(pt, '#ffc890', 0.9, 0.55));
      glow.position.set(at.x, 3.56 * 0.6, at.z);
      // 원경의 하늘과 건물 위에 번짐이 남도록 한다.
      glow.renderOrder = 4;
      const pool = keep(floorLight(pt, '#ffc890', 2.2, 2.2, 0.3));
      pool.position.x = at.x + 0.3;
      pool.position.z = at.z + 0.3;
      const light = new THREE.PointLight('#ffc890', 3.5, 6, 2);
      light.position.set(at.x, 3.4 * 0.6, at.z);
      g.add(glow, pool, light);
      update = (b) => {
        const k = on(b);
        const dusk = b.memoryGlow ?? 0;
        light.intensity = (3.5 + 5 * dusk) * k;
        glow.scale.setScalar(0.9 + 0.5 * dusk);
        glow.material.opacity = (0.55 + 0.22 * dusk) * k;
        pool.material.opacity = (0.3 + 0.18 * dusk) * k;
      };
      break;
    }
  }
  return {
    update(b) {
      update(b);
      street?.update(b);
    },
    dispose() {
      street?.dispose();
      scene.remove(g);
      textures.forEach((t) => t.dispose());
      own.forEach((o) => o.dispose());
    },
  };
}
