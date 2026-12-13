// 곡마다 무대에 더하는 소품 하나와 그 빛(#113). 같은 공연장이라도 들어가면 곡이 바뀐 것을 알 수 있게 한다.
// · 편지(볕이 접힌 편지): 고음부 위 원목 받침에서 펼쳐지는 편지와 압화
// · 등(창가의 등불): 연주자 왼쪽 뒤에 선 스탠드 등. 갓 안이 빛나고 둘레를 데운다
// · 창살 빛(창가에 접어 둔 햇살): 나뭇가지 아래로 제비 한 쌍이 날아가는 아침
// · 종(저녁 종소리): 피아노 뒤쪽 높이 매단 종 셋. 악구에 맞춰 종과 추가 다른 속도로 흔들린다
// · 가로등과 황혼의 거리, 왈츠의 커튼과 햇살, 복도의 빗방울은 각 곡 전용 세트로 만든다.
import { buildWaltzWindow } from './waltz-window';
import { buildMorningWindow } from './morning-window';
import { buildNightWindow } from './night-window';
import { buildFoldedLetter } from './folded-letter';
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
    [0.57, 0.15],
    [0.39, 0.60],
    [0.30, 0.83],
    [0, 0.92],
  ].map(([x, y]) => new THREE.Vector2(x * r, y * r * 1.25 - r * 1.25));
  return new THREE.LatheGeometry(pts.reverse(), 28);
}

export function buildProp(scene: THREE.Scene, mats: Materials, kind: PropKind | undefined, mood: Mood, high: boolean, piece: Piece): SetPiece {
  if (kind === 'waltz') return buildWaltzWindow(scene, high);
  if (kind === 'puddles') return buildRainReflections(scene, high, piece);
  if (kind === 'window') return buildMorningWindow(scene, high);
  if (kind === 'letter') return buildFoldedLetter(scene, high);
  const backdrop = kind === 'streetlamp' ? buildMemoryStreet(scene, high)
    : kind === 'lamp' ? buildNightWindow(scene, high) : undefined;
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
    case 'lamp': {
      // 연주자 왼쪽 뒤(객석에서 보면 연주자 너머)에 선 스탠드 등
      const metal = mats.get('#2a221c', 'metal');
      const shade = new THREE.MeshStandardMaterial({ color: '#f4d6a0', emissive: '#ffb058', emissiveIntensity: 1.4, side: THREE.DoubleSide, roughness: 0.9 });
      own.push(shade);
      const at = V(-1.5, 0, .24);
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
    case 'bells': {
      // 객석에서 보면 연주자 너머(피아노 뚜껑 왼쪽) 높이 매단 종 셋(크기가 다르다)
      const bronze = new THREE.MeshStandardMaterial({
        color: '#eea75a', emissive: '#752e19', metalness: .47, roughness: .33,
      });
      const rod = mats.get('#c28956', 'metal');
      const gold = new THREE.MeshBasicMaterial({ color: '#ffce79' });
      own.push(bronze, gold);
      const spots = [
        [-2.54, 2.13, .13, .34],
        [-2.45, 2.45, -.48, .28],
        [-2.33, 2.07, -1.04, .23],
      ];
      const glow = tex(poolTex());
      const bells = spots.map(([x, y, z, r]) => {
        const hang = new THREE.Group();
        hang.name = 'evening-bell';
        hang.position.set(x, y, z);
        const line = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 2.6, 6), rod);
        line.position.set(x, y + 1.3, z);
        g.add(keep(line));
        const body = new THREE.Mesh(bellGeo(r), bronze);
        // 두 줄 금테와 매다는 고리를 하나의 장식으로 묶는다.
        const trim = [
          new THREE.TorusGeometry(.776*r, .027*r, 6, 36).rotateX(Math.PI / 2).translate(0, -1.215*r, 0),
          new THREE.TorusGeometry(.57*r, .019*r, 6, 36).rotateX(Math.PI / 2).translate(0, -.89*r, 0),
          new THREE.TorusGeometry(.14*r, .042*r, 6, 18).rotateY(1.14).translate(0, .067*r, 0),
        ];
        const bands = new THREE.Mesh(mergeGeometries(trim), gold);
        trim.forEach(part => part.dispose());
        const clap = new THREE.Group();
        const weight = new THREE.Mesh(new THREE.SphereGeometry(.145*r, 12, 8), gold);
        weight.position.y = -1.24*r;
        clap.add(weight);
        const light = halo(glow, '#ffb555', 3.4*r, .48);
        light.position.y = -r;
        hang.add(body, bands, clap, light);
        g.add(keep(hang));
        return { hang, clap, light };
      });
      const light = new THREE.PointLight('#ffe2b2', 7, 3.5, 2);
      light.position.set(-1.32, 2.34, -.04);
      g.add(light);
      update = b => {
        bells.forEach(({ hang, clap, light }, i) => {
          // 한 마디에 한 종씩, 마지막 화음에는 세 종이 함께 울린다.
          const age = b.bar === 16 ? b.phase : (b.bar - 1 + 3 - i) % 3 + b.phase;
          const decay = b.motion ? Math.exp(-2.55 * age) * (1 - THREE.MathUtils.smoothstep(age, 1.8, 2.8)) : 0;
          const angle = decay * Math.sin(age * (11 + i * 1.65));
          hang.rotation.z = .15 * angle;
          hang.rotation.x = .23 * angle;
          clap.rotation.x = -.36 * decay * Math.sin(age * (13 + i * 1.65));
          light.material.opacity = (.23 + .62 * decay + .18 * b.accent) * on(b);
        });
        light.intensity = (7 + 2 * b.accent) * on(b);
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
      backdrop?.update(b);
    },
    dispose() {
      backdrop?.dispose();
      scene.remove(g);
      textures.forEach((t) => t.dispose());
      own.forEach((o) => o.dispose());
    },
  };
}
