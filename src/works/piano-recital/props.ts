// 곡마다 무대에 더하는 소품 하나와 그 빛(#113). 같은 공연장이라도 들어가면 곡이 바뀐 것을 알 수 있게 한다.
// · 편지(볕이 접힌 편지): 피아노 뚜껑 앞쪽 판 위에 접힌 편지와 봉투, 그 위로 맺힌 작은 빛
// · 등(창가의 등불): 연주자 왼쪽 뒤에 선 스탠드 등. 갓 안이 빛나고 둘레를 데운다
// · 창살 빛(창가에 접어 둔 햇살): 무대 뒤 벽에 비스듬히 떨어진 창틀 무늬 빛
// · 종(저녁 종소리): 피아노 뒤쪽 높이 매단 종 셋. 소리가 커지면 아주 조금 흔들린다
// · 가로등(기억의 거리): 피아노 뒤쪽에 선 옛 가로등과 그 아래 빛 웅덩이
// · 도는 빛(느린 오후의 왈츠): 무대 뒤 벽을 따라 천천히 흘러가는 빛 셋(세 박자)
// · 물웅덩이(비가 그친 복도): 마루에 고인 물웅덩이 셋이 빛을 비추고, 처마에서 떨어지는 듯한 물방울이 가끔 물결을 낸다
// 가볍게: 소품마다 메시 몇 개와 작은 캔버스 텍스처 하나, 실제 빛은 많아야 하나. 낮은 품질에서도 같은 모습(더하기 합성 판으로 빛을 그린다).
import * as THREE from 'three';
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
function puddleTex() {
  return canvasTex(256, 128, (g) => {
    g.filter = 'blur(6px)';
    g.fillStyle = '#fff';
    for (const [x, y, rx, ry] of [
      [128, 64, 92, 34],
      [84, 58, 46, 26],
      [176, 72, 50, 24],
    ]) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
}
/** 물결 한 겹: 가는 고리 */
function rippleTex() {
  return canvasTex(128, 128, (g) => {
    g.filter = 'blur(1.5px)';
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(64, 64, 56, 0, Math.PI * 2);
    g.stroke();
  });
}
/** 창틀 무늬 빛: 세로 둘 × 가로 셋 칸, 가장자리가 흐리다 */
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

export function buildProp(scene: THREE.Scene, mats: Materials, kind: PropKind | undefined, mood: Mood): SetPiece {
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
          const sway = (0.012 + 0.03 * b.level) * Math.sin(b.t * (1.1 + i * 0.37) + i * 2);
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
      post.add(base, pole, cap, box, ring);
      g.add(keep(post));
      const pt = tex(poolTex());
      const glow = keep(halo(pt, '#ffc890', 0.9, 0.55));
      glow.position.set(at.x, 3.56 * 0.6, at.z);
      const pool = keep(floorLight(pt, '#ffc890', 2.2, 2.2, 0.3));
      pool.position.x = at.x + 0.3;
      pool.position.z = at.z + 0.3;
      const light = new THREE.PointLight('#ffc890', 3.5, 6, 2);
      light.position.set(at.x, 3.4 * 0.6, at.z);
      g.add(glow, pool, light);
      update = (b) => {
        const k = on(b);
        light.intensity = 3.5 * k;
        (glow.material as THREE.SpriteMaterial).opacity = 0.55 * k;
        (pool.material as THREE.MeshBasicMaterial).opacity = 0.3 * k;
      };
      break;
    }
    case 'waltz': {
      // 무대 뒤 벽을 따라 천천히 흘러가는 빛 셋(세 박자). 객석에서 보이는 벽의 호를 40초에 한 번 지나고,
      // 양 끝에서 스러졌다 다시 떠오른다(바닥은 스포트라이트가 밝아 벽에 그린다)
      const pt = tex(poolTex());
      const C = V(1.1, 0, 0.7),
        R = 5.15,
        a0 = Math.PI * 1.05,
        a1 = Math.PI * 1.55;
      const color = new THREE.Color(mood.up).lerp(new THREE.Color('#ffffff'), 0.35);
      const spots = [0, 1, 2].map(() => {
        const m = new THREE.MeshBasicMaterial({ map: pt, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const p = keep(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.7), m));
        p.renderOrder = 2;
        g.add(p);
        return p;
      });
      update = (b) => {
        const k = on(b);
        spots.forEach((p, i) => {
          const u = (((b.t / 40 + i / 3) % 1) + 1) % 1;
          const a = a0 + (a1 - a0) * u;
          p.position.set(C.x + Math.sin(a) * R, 1.25 + 0.25 * Math.sin(u * Math.PI * 3), C.z + Math.cos(a) * R);
          p.lookAt(C.x, p.position.y, C.z);
          (p.material as THREE.MeshBasicMaterial).opacity = 0.6 * k * Math.sin(u * Math.PI) * (0.85 + 0.15 * b.level);
        });
      };
      break;
    }
    case 'puddles': {
      // 객석에서 보이는 마루 앞쪽과 피아노 너머에 고인 물웅덩이 셋. 위의 빛(스포트라이트·테두리빛)을 옅게 비춘다.
      // 물방울은 웅덩이마다 다른 간격(4.3~6.1초)으로 떨어져 물결 두 겹이 1.8초 동안 퍼지며 사라진다(같은 시각이면 늘 같은 모습)
      const ptx = tex(puddleTex());
      const rtx = tex(rippleTex());
      const sheen = new THREE.Color(mood.key).lerp(new THREE.Color(mood.rim), 0.5);
      const spots: [number, number, number, number, number, number][] = [
        // x, z, 너비, 깊이, 돌림, 물방울 간격(초)
        [1.75, 1.35, 1.5, 0.75, 0.35, 4.3],
        [-1.9, 1.05, 1.2, 0.6, -0.5, 5.2],
        [1.2, -1.7, 1.3, 0.62, 0.15, 6.1],
      ];
      const pools: { pool: THREE.Mesh; rings: THREE.Mesh[]; every: number; w: number }[] = [];
      spots.forEach(([x, z, w, d, rot, every], i) => {
        const pool = keep(floorLight(ptx, sheen, w, d, 0.22));
        pool.position.set(x, 0.004, z);
        pool.rotation.y = rot;
        const rings = [0, 1].map(() => {
          const m = new THREE.MeshBasicMaterial({ map: rtx, color: sheen, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
          const r = keep(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m));
          // 웅덩이 가운데에서 조금 비껴 떨어진다
          r.position.set(x + (i - 1) * 0.12, 0.005, z + 0.05);
          r.renderOrder = 3;
          return r;
        });
        g.add(pool, ...rings);
        pools.push({ pool, rings, every, w });
      });
      update = (b) => {
        const k = on(b);
        for (const { pool, rings, every, w } of pools) {
          (pool.material as THREE.MeshBasicMaterial).opacity = (0.16 + 0.08 * b.level) * k;
          const u = (((b.t + every * 0.37) % every) + every) % every;
          rings.forEach((r, j) => {
            const a = (u - j * 0.35) / 1.8;
            const live = a > 0 && a < 1;
            r.visible = live;
            if (!live) return;
            r.scale.setScalar(0.06 + a * w * 0.42);
            (r.material as THREE.MeshBasicMaterial).opacity = 0.5 * k * (1 - a) * (1 - a);
          });
        }
      };
      break;
    }
  }
  return {
    update,
    dispose() {
      scene.remove(g);
      textures.forEach((t) => t.dispose());
      own.forEach((o) => o.dispose());
    },
  };
}
