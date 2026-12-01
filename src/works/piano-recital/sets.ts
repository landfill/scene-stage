// 네 곡의 무대. 피아노(건반 앞끝 z=0, 몸통 -z)와 연주자(+z)는 같고, 둘레와 빛이 곡마다 다르다.
// 객석은 피아노의 굽은 옆(+x) 쪽이다. 뒷벽은 x=-3.4, 옆벽은 z=-4.6.
import * as THREE from 'three';
import type { Materials } from './styles';
import { lumpify } from './styles';

export interface Beat {
  /** 곡 시각(초) */
  t: number;
  dt: number;
  /** 셈여림 0.35…1.3 */
  level: number;
  /** 방금 들어온 음의 세기 합(빛·입자를 흔든다) */
  hit: number;
  /** 방금 들어온 왼손 베이스(종·고리) */
  bass: number;
  /** 0 시작 전 … 1 연주 중 … 끝나면 다시 0 */
  stage: number;
}

export interface SetPiece {
  update(b: Beat): void;
  /** 아케이드 HUD 등 장면 밖 요소가 없으면 null */
  dispose(): void;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function rnd(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
/** 가운데가 밝고 둘레로 사라지는 빛 무늬 */
function softTex() {
  return canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });
}
/** 빛줄기: 위가 밝고 아래로 옅어지는, 양옆이 흐린 띠 */
function shaftTex() {
  return canvasTex(64, 256, (g) => {
    for (let x = 0; x < 64; x++) {
      const k = Math.sin((x / 63) * Math.PI) ** 2;
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, `rgba(255,255,255,${0.9 * k})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 1, 256);
    }
  });
}
function additive(map: THREE.Texture, color: THREE.ColorRepresentation, opacity = 1) {
  return new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
}
/** 떠다니는 입자(먼지·눈·종이 조각) */
function particles(n: number, box: [THREE.Vector3, THREE.Vector3], size: number, color: THREE.ColorRepresentation, map: THREE.Texture, opacity = 0.8, blending: THREE.Blending = THREE.AdditiveBlending) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  const r = rnd(n * 13 + 7);
  for (let i = 0; i < n; i++) {
    p[i * 3] = box[0].x + r() * (box[1].x - box[0].x);
    p[i * 3 + 1] = box[0].y + r() * (box[1].y - box[0].y);
    p[i * 3 + 2] = box[0].z + r() * (box[1].z - box[0].z);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ size, map, color, transparent: true, opacity, depthWrite: false, blending, sizeAttenuation: true, toneMapped: false });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return { pts, pos: p, n, r };
}

/** 벽(구멍 뚫린 판): 바닥 위 x0에서 u 방향으로 */
function wallWithHoles(w: number, h: number, holes: { u: number; y: number; w: number; h: number; arch?: boolean }[]) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  for (const o of holes) {
    const p = new THREE.Path();
    const x0 = o.u - o.w / 2,
      x1 = o.u + o.w / 2,
      y0 = o.y,
      y1 = o.y + o.h;
    p.moveTo(x0, y0);
    p.lineTo(x1, y0);
    if (o.arch) {
      p.lineTo(x1, y1 - o.w / 2);
      p.absarc(o.u, y1 - o.w / 2, o.w / 2, 0, Math.PI, false);
    } else p.lineTo(x1, y1);
    p.lineTo(x0, o.arch ? y1 - o.w / 2 : y1);
    p.lineTo(x0, y0);
    s.holes.push(p);
  }
  return new THREE.ShapeGeometry(s, 24);
}
/** 창틀(살): 창 구멍 안에 가로·세로 살 */
function mullions(o: { u: number; y: number; w: number; h: number; arch?: boolean }, rows: number, cols: number, t = 0.04, d = 0.08) {
  const gs: THREE.BufferGeometry[] = [];
  for (let i = 1; i < cols; i++) gs.push(new THREE.BoxGeometry(t, o.h, d).translate(o.u - o.w / 2 + (o.w * i) / cols, o.y + o.h / 2, 0));
  for (let j = 1; j < rows; j++) gs.push(new THREE.BoxGeometry(o.w, t, d).translate(o.u, o.y + (o.h * j) / rows, 0));
  // 테두리
  gs.push(new THREE.BoxGeometry(o.w + t * 2, t * 1.5, d * 1.6).translate(o.u, o.y, 0));
  return gs;
}
function floorTex(kind: 'parquet' | 'stone' | 'boards' | 'tiles', base: string, line: string) {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    const r = rnd(kind.length * 31);
    if (kind === 'parquet' || kind === 'boards') {
      const W = kind === 'parquet' ? 32 : 48;
      for (let x = 0; x < 512; x += W) {
        let y = -r() * 200;
        while (y < 512) {
          const L = kind === 'parquet' ? 128 + r() * 64 : 512;
          g.fillStyle = `rgba(${r() > 0.5 ? '255,240,210' : '60,30,10'},${0.05 + r() * 0.07})`;
          g.fillRect(x, y, W, L);
          g.fillStyle = line;
          g.fillRect(x, y, W, 2);
          y += L;
        }
        g.fillStyle = line;
        g.fillRect(x, 0, 2, 512);
        // 나뭇결
        for (let k = 0; k < 8; k++) {
          g.strokeStyle = 'rgba(70,40,15,0.08)';
          g.beginPath();
          g.moveTo(x + 4 + r() * (W - 8), 0);
          g.bezierCurveTo(x + r() * W, 170, x + r() * W, 340, x + 4 + r() * (W - 8), 512);
          g.stroke();
        }
      }
    } else {
      const S = kind === 'stone' ? 128 : 64;
      for (let x = 0; x < 512; x += S)
        for (let y = 0; y < 512; y += S) {
          g.fillStyle = `rgba(${r() > 0.5 ? '255,250,240' : '30,20,10'},${0.04 + r() * 0.08})`;
          g.fillRect(x, y, S, S);
          g.strokeStyle = line;
          g.lineWidth = 2;
          g.strokeRect(x, y, S, S);
        }
    }
  });
}
function floor(mats: Materials, tex: THREE.Texture, color: string, size = 16, rep = 6) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rep, rep);
  const m = (mats.get(color, 'wood') as THREE.MeshStandardMaterial).clone();
  m.map = tex;
  const f = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), m);
  f.receiveShadow = true;
  return f;
}

// ═══ 1. 인상파: 오후의 살롱, 키 큰 창 셋, 바닥에 떨어진 창살 그림자, 빛줄기 속 먼지 ═══════════════
function salon(scene: THREE.Scene, mats: Materials, high: boolean): SetPiece {
  const g = new THREE.Group();
  scene.add(g);
  scene.background = new THREE.Color('#e9dcc4');
  scene.fog = new THREE.Fog('#e9dcc4', 9, 22);
  g.add(floor(mats, floorTex('parquet', '#b07a46', 'rgba(70,40,20,0.35)'), '#ffffff'));
  const wins = [-2.4, 0, 2.4].map((u) => ({ u, y: 0.55, w: 1.35, h: 3.3, arch: true }));
  const wallMat = mats.get('#efe3cc', 'plain');
  const back = new THREE.Mesh(wallWithHoles(14, 5.2, wins), wallMat);
  back.rotation.y = Math.PI / 2;
  back.position.set(-3.4, 0, -0.6);
  back.castShadow = back.receiveShadow = true;
  g.add(back);
  const sideWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.2), wallMat);
  sideWall.position.set(3.6, 2.6, -4.6);
  sideWall.receiveShadow = true;
  g.add(sideWall);
  // 걸레받이와 몰딩
  const trim = mats.get('#e2d2b4', 'wood');
  for (const [w, x, z, ry] of [
    [14, -3.38, -0.6, Math.PI / 2],
    [14, 3.6, -4.58, 0],
  ] as const) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.03), trim);
    base.position.set(x, 0.08, z);
    base.rotation.y = ry;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.06), trim);
    crown.position.set(x, 5.1, z);
    crown.rotation.y = ry;
    g.add(base, crown);
  }
  const frameMat = mats.get('#f7f2e8', 'wood');
  for (const o of wins) {
    for (const bg of mullions(o, 4, 2, 0.045, 0.1)) {
      const m = new THREE.Mesh(bg.rotateY(Math.PI / 2), frameMat);
      m.position.set(-3.4, 0, -0.6);
      m.castShadow = true;
      g.add(m);
    }
  }
  // 창밖: 밝은 정원(흰빛에 가까운 초록·하늘)
  const outside = canvasTex(512, 256, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#fff6dc');
    gr.addColorStop(0.55, '#f6efd0');
    gr.addColorStop(0.62, '#c9d6a0');
    gr.addColorStop(1, '#8fae6a');
    c.fillStyle = gr;
    c.fillRect(0, 0, 512, 256);
    const r = rnd(5);
    for (let i = 0; i < 160; i++) {
      c.fillStyle = `rgba(${120 + r() * 60},${150 + r() * 60},${80 + r() * 40},0.5)`;
      c.beginPath();
      c.arc(r() * 512, 150 + r() * 110, 8 + r() * 20, 0, Math.PI * 2);
      c.fill();
    }
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), new THREE.MeshBasicMaterial({ map: outside, toneMapped: false, color: '#ffffff' }));
  sky.rotation.y = Math.PI / 2;
  sky.position.set(-4.6, 2.4, -0.6);
  g.add(sky);
  // 얇은 커튼: 창마다 양옆, 바람에 흔들린다
  const curtains: THREE.Mesh[] = [];
  const cMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', transparent: true, opacity: 0.35, side: THREE.DoubleSide, roughness: 1 });
  for (const o of wins)
    for (const sx of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.5, 3.6, 8, 12);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 22) * 0.03);
      const c = new THREE.Mesh(geo, cMat);
      c.rotation.y = Math.PI / 2;
      c.position.set(-3.3, 2.15, -0.6 - (o.u + sx * (o.w / 2 + 0.12)));
      curtains.push(c);
      g.add(c);
    }
  // 해: 창 너머에서 비스듬히(창살 그림자가 바닥에 길게)
  const sun = new THREE.DirectionalLight('#ffe2b0', 4.2);
  sun.position.set(-9, 6.2, -2.2);
  sun.target.position.set(0.4, 0, 0.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  g.add(sun, sun.target);
  g.add(new THREE.HemisphereLight('#fff3dc', '#a07850', 0.55));
  const fill = new THREE.PointLight('#ffd9a8', 3, 8, 2);
  fill.position.set(2.4, 2.6, 2.4);
  g.add(fill);
  // 빛줄기: 창에서 바닥으로
  const shaft = shaftTex();
  const shafts: THREE.Mesh[] = [];
  const dir = sun.target.position.clone().sub(sun.position).normalize();
  for (const o of wins) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 7), additive(shaft, '#ffdca0', 0.16));
    const from = V(-3.4, 2.6, -0.6 - o.u);
    m.position.copy(from).addScaledVector(dir, 3.2);
    m.lookAt(m.position.clone().add(V(0, 0, 1)));
    m.quaternion.setFromUnitVectors(V(0, -1, 0), dir);
    m.rotateY(Math.PI / 2);
    shafts.push(m);
    g.add(m);
  }
  // 먼지
  const soft = softTex();
  const dust = particles(high ? 700 : 300, [V(-3.2, 0.2, -4), V(1.5, 3.6, 3)], 0.035, '#ffe8c0', soft, 0.7);
  g.add(dust.pts);
  // 꽃병과 작은 탁자(창가)
  const table = new THREE.Group();
  table.position.set(-2.4, 0, 2.2);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 28), mats.get('#7a4a28', 'wood'));
  top.position.y = 0.72;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.72, 10), mats.get('#7a4a28', 'wood'));
  leg.position.y = 0.36;
  const vase = new THREE.Mesh(new THREE.LatheGeometry([0.0, 0.06, 0.09, 0.07, 0.04, 0.055].map((r, i) => new THREE.Vector2(r, i * 0.06)), 18), mats.get('#5c86b8', 'lacquer'));
  vase.position.y = 0.74;
  table.add(top, leg, vase);
  const r = rnd(11);
  for (let i = 0; i < 18; i++) {
    const col = ['#e8705a', '#f2c94c', '#f6e7e0', '#d98aa6', '#ffffff'][i % 5];
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.045 + r() * 0.03, 10, 8), mats.get(col, 'cloth'));
    fl.position.set((r() - 0.5) * 0.34, 1.12 + r() * 0.25, (r() - 0.5) * 0.34);
    table.add(fl);
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4).scale(1, 0.3, 0.5), mats.get('#5f8a46', 'cloth'));
    lf.position.set((r() - 0.5) * 0.4, 1.0 + r() * 0.2, (r() - 0.5) * 0.4);
    table.add(lf);
  }
  table.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.add(table);
  // 벽의 액자 하나(풍경)
  return {
    update(b) {
      const breath = 0.8 + 0.25 * b.level + 0.3 * b.hit;
      for (const s of shafts) (s.material as THREE.MeshBasicMaterial).opacity = 0.11 * breath * (0.4 + 0.6 * b.stage);
      sun.intensity = 3.2 + 1.2 * b.level;
      curtains.forEach((c, i) => (c.rotation.z = Math.sin(b.t * 0.6 + i) * 0.03 * (0.5 + b.level)));
      const p = dust.pos;
      for (let i = 0; i < dust.n; i++) {
        p[i * 3 + 1] += Math.sin(b.t * 0.3 + i) * 0.0006 + (b.hit * 0.002 * ((i % 7) - 3)) / 3;
        p[i * 3] += Math.cos(b.t * 0.2 + i * 1.7) * 0.0005 + 0.0004;
        if (p[i * 3] > 1.5) p[i * 3] = -3.2;
        if (p[i * 3 + 1] > 3.6) p[i * 3 + 1] = 0.2;
        if (p[i * 3 + 1] < 0.2) p[i * 3 + 1] = 3.6;
      }
      dust.pts.geometry.attributes.position.needsUpdate = true;
    },
    dispose() {
      shaft.dispose();
      soft.dispose();
      outside.dispose();
      cMat.dispose();
      dust.pts.geometry.dispose();
      (dust.pts.material as THREE.Material).dispose();
    },
  };
}

// ═══ 2. 르네상스: 어두운 방, 아치 창 너머 스푸마토 풍경, 한 줄기 햇살이 보면대의 접힌 편지에 ═══════════
function loggia(scene: THREE.Scene, mats: Materials, high: boolean, desk: THREE.Vector3): SetPiece {
  const g = new THREE.Group();
  scene.add(g);
  scene.background = new THREE.Color('#120c08');
  scene.fog = new THREE.Fog('#120c08', 7, 16);
  g.add(floor(mats, floorTex('stone', '#5a4634', 'rgba(20,12,6,0.6)'), '#ffffff', 16, 5));
  const arch = { u: -1.2, y: 0.9, w: 2.0, h: 3.2, arch: true };
  const wallMat = mats.get('#3a2a1e', 'plain');
  const back = new THREE.Mesh(wallWithHoles(14, 5.5, [arch]), wallMat);
  back.rotation.y = Math.PI / 2;
  back.position.set(-3.4, 0, -0.6);
  back.receiveShadow = true;
  g.add(back);
  // 아치 둘레 돌(기둥과 홍예)
  const stone = mats.get('#8a7458', 'plain');
  for (const sx of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, arch.h - arch.w / 2 + 0.9, 18), stone);
    col.position.set(-3.32, (arch.h - arch.w / 2 + 0.9) / 2, -0.6 - (arch.u + sx * (arch.w / 2 + 0.1)));
    col.castShadow = true;
    g.add(col);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(arch.w / 2 + 0.1, 0.12, 10, 32, Math.PI), stone);
  ring.rotation.y = Math.PI / 2;
  ring.position.set(-3.32, arch.y + arch.h - arch.w / 2, -0.6 - arch.u);
  g.add(ring);
  // 스푸마토 풍경: 겹겹의 언덕이 멀수록 푸르고 흐리게, 굽은 강
  const land = canvasTex(1024, 512, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, '#c8cfc2');
    gr.addColorStop(0.45, '#e8dcb6');
    gr.addColorStop(1, '#9aa38a');
    c.fillStyle = gr;
    c.fillRect(0, 0, 1024, 512);
    const r = rnd(21);
    const layers = ['#a9b6b0', '#93a39a', '#7a8a72', '#62704e', '#4e5a38', '#3c4428'];
    layers.forEach((col, li) => {
      const base = 210 + li * 48;
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, 512);
      for (let x = 0; x <= 1024; x += 16) c.lineTo(x, base - 40 * Math.sin(x / (130 + li * 40) + li * 2) - 25 * Math.sin(x / 47 + li) * r() - (li < 2 ? 60 * Math.exp(-((x - 300 - li * 200) ** 2) / 20000) : 0));
      c.lineTo(1024, 512);
      c.fill();
      c.filter = 'blur(2px)';
    });
    c.filter = 'none';
    // 강
    c.strokeStyle = 'rgba(220,230,220,0.6)';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(560, 300);
    c.bezierCurveTo(500, 360, 700, 400, 600, 512);
    c.stroke();
    // 실편백 몇 그루
    for (let i = 0; i < 6; i++) {
      const x = 60 + r() * 900,
        y = 380 + r() * 80;
      c.fillStyle = '#2a301c';
      c.beginPath();
      c.ellipse(x, y, 7, 34, 0, 0, Math.PI * 2);
      c.fill();
    }
  });
  const view = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: land, toneMapped: false }));
  view.rotation.y = Math.PI / 2;
  view.position.set(-5.2, 2.4, -0.6 - arch.u);
  g.add(view);
  // 무거운 붉은 휘장(오른쪽 위에서 늘어진)
  const drapeG = new THREE.PlaneGeometry(1.6, 4.6, 24, 30);
  const dp = drapeG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i),
      y = dp.getY(i);
    dp.setZ(i, Math.sin(x * 14 + y * 0.6) * 0.06 * (1 + (2.3 - y) * 0.15));
    dp.setX(i, x + (y < 0 ? 0.25 * (-y / 2.3) ** 2 : 0));
  }
  drapeG.computeVertexNormals();
  const drape = new THREE.Mesh(drapeG, mats.get('#6e1418', 'velvet'));
  drape.rotation.y = Math.PI / 2 - 0.2;
  drape.position.set(-3.0, 2.3, 2.6);
  drape.castShadow = true;
  g.add(drape);
  // 빛: 왼쪽 위 높은 창에서 한 줄기(키아로스쿠로)
  const key = new THREE.SpotLight('#ffd9a0', 70, 14, 0.42, 0.55, 1.6);
  key.position.set(1.4, 4.6, 3.4);
  key.target.position.set(-0.1, 0.9, 0.0);
  key.castShadow = true;
  key.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  key.shadow.bias = -0.0004;
  g.add(key, key.target);
  // 창밖에서 들어오는 희미한 푸른 빛과 바닥의 반사
  const sky = new THREE.PointLight('#9fb4c8', 4, 6, 2);
  sky.position.set(-3.0, 2.4, -0.6 - arch.u);
  g.add(sky);
  g.add(new THREE.HemisphereLight('#6a5a48', '#140c06', 0.35));
  // 보면대의 접힌 편지(두 장이 접힌 각도로) + 바닥에 떨어진 편지 둘
  const paper = mats.get('#efe2c2', 'paper');
  const letter = (w: number, h: number, fold: number) => {
    const lg = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(w, h / 2).translate(0, h / 4, 0), paper);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h / 2).translate(0, -h / 4, 0), paper);
    b.rotation.x = fold;
    lg.add(a, b);
    // 글줄
    const ink = canvasTex(256, 128, (c) => {
      c.strokeStyle = 'rgba(60,40,25,0.7)';
      c.lineWidth = 1.4;
      const r = rnd(w * 1000);
      for (let y = 18; y < 120; y += 10) {
        c.beginPath();
        c.moveTo(18, y);
        for (let x = 18; x < 238; x += 6) c.lineTo(x, y + Math.sin(x * 0.7 + y) * 1.4 + (r() - 0.5));
        c.stroke();
      }
    });
    const writing = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.45).translate(0, h / 4, 0.001), new THREE.MeshStandardMaterial({ map: ink, transparent: true, roughness: 1 }));
    lg.add(writing);
    lg.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    return { lg, ink };
  };
  const l1 = letter(0.22, 0.28, 0.5);
  l1.lg.position.copy(desk).add(V(0.12, 0.17, 0.02));
  l1.lg.rotation.set(-0.3, 0, -0.05);
  g.add(l1.lg);
  const l2 = letter(0.2, 0.26, 2.6);
  l2.lg.position.set(0.9, 0.01, 1.1);
  l2.lg.rotation.set(-Math.PI / 2, 0, 0.6);
  g.add(l2.lg);
  // 촛대(꺼진)와 류트가 놓인 상자: 어둠 속 소품
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.5), mats.get('#3a2414', 'wood'));
  chest.position.set(-2.6, 0.25, 2.4);
  chest.castShadow = chest.receiveShadow = true;
  g.add(chest);
  const lute = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1.5).rotateZ(Math.PI), mats.get('#8a5a2a', 'wood'));
  lute.position.set(-2.6, 0.62, 2.4);
  lute.rotation.y = 0.6;
  g.add(lute);
  // 창으로 든 빛줄기(먼지 낀)
  const shaft = shaftTex();
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 6.5), additive(shaft, '#ffd49a', 0.08));
  beam.position.set(0.6, 2.6, 1.6);
  beam.quaternion.setFromUnitVectors(V(0, -1, 0), key.target.position.clone().sub(key.position).normalize());
  g.add(beam);
  return {
    update(b) {
      key.intensity = (55 + 35 * b.level + 18 * b.hit) * (0.35 + 0.65 * b.stage);
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.05 + 0.05 * b.level;
      l1.lg.children[1].rotation.x = 0.5 + Math.sin(b.t * 0.8) * 0.02 + b.hit * 0.02;
    },
    dispose() {
      land.dispose();
      shaft.dispose();
      l1.ink.dispose();
      l2.ink.dispose();
    },
  };
}

// ═══ 3. 클레이: 작은 방, 창밖에 눈, 창턱의 등불과 플로어 램프, 둥근 깔개, 잠든 고양이 ═══════════════
function cozy(scene: THREE.Scene, mats: Materials, high: boolean): SetPiece {
  const g = new THREE.Group();
  scene.add(g);
  scene.background = new THREE.Color('#1a1626');
  const L = (geo: THREE.BufferGeometry, amp = 0.006, seed = 1) => lumpify(geo, amp, seed);
  // 바닥(나무판), 벽지(줄무늬)
  const fl = floor(mats, floorTex('boards', '#8a5a36', 'rgba(50,25,10,0.5)'), '#ffffff', 10, 3);
  g.add(fl);
  const paperTex = canvasTex(256, 256, (c) => {
    c.fillStyle = '#6a7a5a';
    c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) {
      c.fillStyle = 'rgba(240,220,170,0.18)';
      c.fillRect(x, 0, 10, 256);
      for (let y = 10; y < 256; y += 40) {
        c.fillStyle = 'rgba(240,200,150,0.35)';
        c.beginPath();
        c.arc(x + 21, y, 4, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
  paperTex.wrapS = paperTex.wrapT = THREE.RepeatWrapping;
  paperTex.repeat.set(6, 2);
  const wallM = (mats.get('#ffffff', 'plain') as THREE.MeshStandardMaterial).clone();
  wallM.map = paperTex;
  const win = { u: -0.4, y: 1.0, w: 1.5, h: 1.6 };
  const back = new THREE.Mesh(L(wallWithHoles(10, 3.6, [win]), 0.004), wallM);
  back.rotation.y = Math.PI / 2;
  back.position.set(-2.9, 0, -0.6);
  back.receiveShadow = true;
  g.add(back);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.6), wallM);
  side.position.set(0, 1.8, -3.6);
  side.receiveShadow = true;
  g.add(side);
  // 창틀과 창턱
  const wood = mats.get('#5a3a24', 'wood');
  for (const bg of mullions(win, 2, 2, 0.06, 0.12)) {
    const m = new THREE.Mesh(L(bg.rotateY(Math.PI / 2), 0.004), wood);
    m.position.set(-2.9, 0, -0.6);
    m.castShadow = true;
    g.add(m);
  }
  const sill = new THREE.Mesh(L(new THREE.BoxGeometry(0.3, 0.06, win.w + 0.3)), wood);
  sill.position.set(-2.78, win.y - 0.03, -0.6 - win.u);
  g.add(sill);
  // 창밖: 밤하늘, 달, 지붕선, 내리는 눈
  const night = canvasTex(512, 384, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 384);
    gr.addColorStop(0, '#0c1236');
    gr.addColorStop(1, '#3a4a86');
    c.fillStyle = gr;
    c.fillRect(0, 0, 512, 384);
    c.fillStyle = '#f6f0d6';
    c.beginPath();
    c.arc(360, 90, 34, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#121430';
    c.beginPath();
    c.moveTo(0, 384);
    for (const [x, y] of [
      [0, 300],
      [70, 300],
      [110, 250],
      [150, 300],
      [230, 300],
      [230, 270],
      [300, 270],
      [340, 230],
      [380, 270],
      [512, 280],
      [512, 384],
    ])
      c.lineTo(x, y);
    c.fill();
    // 창문 불빛 몇
    c.fillStyle = '#ffcf7a';
    for (const [x, y] of [
      [100, 280],
      [260, 290],
      [420, 300],
    ])
      c.fillRect(x, y, 10, 12);
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ map: night, toneMapped: false }));
  sky.rotation.y = Math.PI / 2;
  sky.position.set(-3.8, 1.9, -0.6 - win.u);
  g.add(sky);
  const flake = softTex();
  const snow = particles(high ? 260 : 120, [V(-3.7, 0.9, -1.6), V(-3.0, 2.8, 1.4)], 0.05, '#ffffff', flake, 0.9);
  g.add(snow.pts);
  // 창턱의 등불(작은 탁상 램프)
  const lampG = new THREE.Group();
  lampG.position.set(-2.75, win.y, -0.6 - win.u + 0.45);
  const base = new THREE.Mesh(L(new THREE.CylinderGeometry(0.05, 0.07, 0.18, 12)), mats.get('#c8a060', 'metal'));
  base.position.y = 0.09;
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ff9a40', emissiveIntensity: 1.4, roughness: 0.8, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(L(new THREE.CylinderGeometry(0.08, 0.14, 0.14, 16, 1, true)), shadeMat);
  shade.position.y = 0.25;
  lampG.add(base, shade);
  g.add(lampG);
  const winLamp = new THREE.PointLight('#ffb060', 3.2, 4, 1.8);
  winLamp.position.copy(lampG.position).add(V(0.05, 0.25, 0));
  g.add(winLamp);
  // 플로어 램프: 피아노 왼쪽 뒤, 따뜻한 원뿔 빛(그림자)
  const floorLamp = new THREE.Group();
  floorLamp.position.set(-1.25, 0, 1.0);
  const pole = new THREE.Mesh(L(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8), 0.002), mats.get('#3a2a1a', 'metal'));
  pole.position.y = 0.78;
  const foot = new THREE.Mesh(L(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 16)), mats.get('#3a2a1a', 'metal'));
  foot.position.y = 0.02;
  const bigShade = new THREE.Mesh(L(new THREE.CylinderGeometry(0.16, 0.28, 0.26, 18, 1, true)), shadeMat);
  bigShade.position.y = 1.6;
  floorLamp.add(pole, foot, bigShade);
  floorLamp.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  bigShade.castShadow = false;
  g.add(floorLamp);
  const lamp = new THREE.SpotLight('#ffbf70', 26, 7, 1.0, 0.7, 1.4);
  lamp.position.set(-1.2, 1.55, 0.95);
  lamp.target.position.set(0.1, 0.6, 0.0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(high ? 1536 : 768, high ? 1536 : 768);
  lamp.shadow.bias = -0.0006;
  g.add(lamp, lamp.target);
  const bulb = new THREE.PointLight('#ffb060', 2.2, 3, 2);
  bulb.position.set(-1.25, 1.62, 1.0);
  g.add(bulb);
  // 달빛(창으로 푸르게)
  const moon = new THREE.DirectionalLight('#8aa0ff', 0.9);
  moon.position.set(-6, 4, 0.5);
  g.add(moon);
  g.add(new THREE.HemisphereLight('#3a3a6a', '#2a1a14', 0.55));
  // 둥근 깔개
  const rug = new THREE.Mesh(L(new THREE.CylinderGeometry(1.5, 1.5, 0.02, 40), 0.003), mats.get('#a8432c', 'cloth'));
  rug.position.set(0.2, 0.01, 0.6);
  rug.receiveShadow = true;
  g.add(rug);
  const rug2 = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.04, 6, 40).rotateX(Math.PI / 2), mats.get('#e6b85a', 'cloth'));
  rug2.position.set(0.2, 0.025, 0.6);
  g.add(rug2);
  // 잠든 고양이(깔개 위에서 숨 쉰다)
  const cat = new THREE.Group();
  cat.position.set(1.1, 0.02, 1.25);
  cat.rotation.y = -0.8;
  const fur = mats.get('#e08a3a', 'cloth');
  const body = new THREE.Mesh(L(new THREE.SphereGeometry(0.17, 18, 14).scale(1.25, 0.62, 1), 0.006), fur);
  body.position.y = 0.1;
  const head = new THREE.Mesh(L(new THREE.SphereGeometry(0.09, 14, 12)), fur);
  head.position.set(0.17, 0.09, 0.07);
  const ears = [-1, 1].map((sx) => {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 6), fur);
    e.position.set(0.2, 0.17, 0.07 + sx * 0.045);
    e.rotation.z = -0.4;
    return e;
  });
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 20, Math.PI * 1.1), fur);
  tail.rotation.x = Math.PI / 2;
  tail.position.set(0, 0.04, 0);
  cat.add(body, head, ...ears, tail);
  cat.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.add(cat);
  // 책장(책 등이 알록달록)
  const shelf = new THREE.Group();
  shelf.position.set(1.6, 0, -3.4);
  const frame = new THREE.Mesh(L(new THREE.BoxGeometry(1.2, 1.8, 0.32)), wood);
  frame.position.y = 0.9;
  shelf.add(frame);
  const r = rnd(4);
  for (let row = 0; row < 3; row++)
    for (let x = -0.5; x < 0.5; ) {
      const w = 0.04 + r() * 0.05,
        h = 0.32 + r() * 0.14;
      const book = new THREE.Mesh(L(new THREE.BoxGeometry(w, h, 0.22), 0.003, row * 10 + x), mats.get(['#c0392b', '#2e86ab', '#f1c40f', '#27ae60', '#8e44ad', '#e67e22'][Math.floor(r() * 6)], 'cloth'));
      book.position.set(x + w / 2, 0.22 + row * 0.58 + h / 2, 0.08);
      shelf.add(book);
      x += w + 0.005;
    }
  g.add(shelf);
  return {
    update(b) {
      const glow = 0.85 + 0.25 * b.level + 0.15 * b.hit;
      lamp.intensity = 22 * glow * (0.5 + 0.5 * b.stage);
      winLamp.intensity = 3 * glow;
      shadeMat.emissiveIntensity = 1.1 + 0.5 * b.level;
      body.scale.y = 1 + Math.sin(b.t * 1.7) * 0.04;
      const p = snow.pos;
      for (let i = 0; i < snow.n; i++) {
        p[i * 3 + 1] -= 0.004 + (i % 5) * 0.0008;
        p[i * 3 + 2] += Math.sin(b.t + i) * 0.0015;
        if (p[i * 3 + 1] < 0.9) p[i * 3 + 1] = 2.8;
      }
      snow.pts.geometry.attributes.position.needsUpdate = true;
    },
    dispose() {
      paperTex.dispose();
      night.dispose();
      flake.dispose();
      shadeMat.dispose();
      wallM.dispose();
      snow.pts.geometry.dispose();
      (snow.pts.material as THREE.Material).dispose();
    },
  };
}

// ═══ 4. 아케이드: 해 질 녘 옥상 무대, 띠진 하늘, 종탑의 종이 베이스마다 흔들리고 금빛 고리가 퍼진다 ══════════
export const DUSK_PALETTE = [
  '#0d0b1a', '#1b1433', '#2d1f4f', '#46306e', '#6a3f8c', '#9a4f9a', '#c85f8f', '#ec7a7a',
  '#f99a6a', '#fcbf6a', '#fde38a', '#fff6c8', '#ffffff', '#262040', '#3b3560', '#575080',
  '#7a74a8', '#a8a6d0', '#141018', '#2a2028', '#4a3438', '#6e4a40', '#946a50', '#c09068',
  '#e8c090', '#1a2a3a', '#2a4a5a', '#3a6a7a', '#f0e0d0', '#c8b8a8', '#8a7a70', '#584c48',
];
function rooftop(scene: THREE.Scene, mats: Materials): SetPiece {
  const g = new THREE.Group();
  scene.add(g);
  // 하늘: 띠(아케이드 배경처럼 계단진 그러데이션)
  const bands = ['#2d1f4f', '#46306e', '#6a3f8c', '#9a4f9a', '#c85f8f', '#ec7a7a', '#f99a6a', '#fcbf6a', '#fde38a'];
  const skyTex = canvasTex(16, 256, (c) => {
    bands.forEach((col, i) => {
      c.fillStyle = col;
      c.fillRect(0, (i * 256) / bands.length, 16, 256 / bands.length + 1);
    });
  });
  skyTex.magFilter = THREE.NearestFilter;
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 24, 32, 1, true), skyMat);
  sky.position.y = 8;
  g.add(sky);
  scene.background = new THREE.Color('#2d1f4f');
  // 해(지는)
  const sun = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshBasicMaterial({ color: '#ffe08a', toneMapped: false, fog: false }));
  sun.position.set(-26, 1.6, -2);
  sun.rotation.y = Math.PI / 2;
  g.add(sun);
  // 구름 몇(납작한 판)
  const cloudMat = new THREE.MeshBasicMaterial({ color: '#f3a0a0', toneMapped: false, fog: false });
  const clouds: THREE.Mesh[] = [];
  for (const [z, y, w] of [
    [-6, 7, 4],
    [4, 9, 5],
    [10, 6, 3],
    [-12, 10, 4],
  ]) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), cloudMat);
    c.rotation.y = Math.PI / 2;
    c.position.set(-25, y, z);
    clouds.push(c);
    g.add(c);
  }
  // 먼 지붕들과 종탑(실루엣)
  const sil = mats.get('#1b1433', 'plain');
  const sil2 = mats.get('#2d1f4f', 'plain');
  const r = rnd(9);
  for (let z = -14; z < 14; ) {
    const w = 1 + r() * 2.4,
      h = 1.2 + r() * 3.4;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, h, w), r() > 0.5 ? sil : sil2);
    b.position.set(-17 - r() * 5, h / 2 - 1.2, z + w / 2);
    g.add(b);
    if (r() > 0.6) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.6, 0.9, 4), sil);
      roof.position.set(b.position.x, h - 1.2 + 0.45, z + w / 2);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
    }
    z += w + 0.2;
  }
  const tower = new THREE.Group();
  tower.position.set(-16, -1.2, -3.2);
  tower.scale.setScalar(0.7);
  const shaftM = new THREE.Mesh(new THREE.BoxGeometry(1.6, 7, 1.6), sil);
  shaftM.position.y = 3.5;
  const belfry = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.6, 1.9), sil);
  belfry.position.y = 7.8;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.6, 4), sil);
  spire.position.y = 9.9;
  spire.rotation.y = Math.PI / 4;
  tower.add(shaftM, belfry, spire);
  g.add(tower);
  // 종(금빛, 종루 창 앞에서 흔들린다)
  const bellPivot = new THREE.Group();
  bellPivot.position.set(-15.2, -1.2 + 0.7 * (6.95 + 0.8), -3.2);
  bellPivot.scale.setScalar(0.8);
  const bell = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        [0.0, 0.0],
        [0.22, -0.02],
        [0.27, -0.12],
        [0.3, -0.42],
        [0.42, -0.62],
        [0.44, -0.66],
        [0.0, -0.6],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      16,
    ),
    mats.get('#fcbf6a', 'metal'),
  );
  bellPivot.add(bell);
  g.add(bellPivot);
  // 고리: 베이스마다 종에서 퍼진다(최대 8개)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#fde38a', transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const rings = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 32), ringMat.clone());
    m.rotation.y = Math.PI / 2;
    m.position.copy(bellPivot.position).add(V(0.5, -0.3, 0));
    m.visible = false;
    g.add(m);
    return { m, age: 9 };
  });
  // 별(곡 끝으로 갈수록)
  const starTex = softTex();
  const stars = particles(90, [V(-24, 6, -16), V(-23, 14, 16)], 0.25, '#fff6c8', starTex, 0);
  g.add(stars.pts);
  // 새 떼(V자)
  const birds: THREE.Mesh[] = [];
  const birdG = new THREE.BufferGeometry().setFromPoints([V(0, 0, -0.12), V(0, 0.06, 0), V(0, 0, 0.12)]);
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Line(birdG, new THREE.LineBasicMaterial({ color: '#1b1433' })) as unknown as THREE.Mesh;
    b.position.set(-11, 6 + i * 0.25 + (i % 2) * 0.3, -8 + i * 0.5);
    birds.push(b);
    g.add(b);
  }
  // 옥상 바닥(타일)과 난간
  g.add(floor(mats, floorTex('tiles', '#6e4a40', 'rgba(20,10,10,0.6)'), '#ffffff', 14, 5));
  const rail = mats.get('#2a2028', 'metal');
  for (let z = -5; z <= 5; z += 0.5) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), rail);
    post.position.set(-3.6, 0.45, z);
    g.add(post);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 10.2), rail);
  top.position.set(-3.6, 0.92, 0);
  g.add(top);
  // 노을 빛(낮게 들어오는 주황) + 하늘 보랏빛
  const sunL = new THREE.DirectionalLight('#ffa060', 3.2);
  sunL.position.set(-10, 2.5, -1);
  sunL.castShadow = true;
  sunL.shadow.mapSize.set(1024, 1024);
  Object.assign(sunL.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 });
  g.add(sunL);
  g.add(new THREE.HemisphereLight('#9a4f9a', '#2a2028', 1.2));
  const rim = new THREE.DirectionalLight('#ffd0a8', 2.4);
  rim.position.set(6, 4, 2.5);
  g.add(rim);
  let swing = 0,
    swingV = 0,
    next = 0;
  return {
    update(b) {
      // 종: 베이스마다 밀어 준다
      if (b.bass > 0) {
        swingV += 1.6 * b.bass;
        const rg = rings[next++ % rings.length];
        rg.age = 0;
        rg.m.visible = true;
      }
      swingV += (-swing * 9 - swingV * 1.2) * b.dt;
      swing += swingV * b.dt;
      bellPivot.rotation.x = swing * 0.5;
      for (const rg of rings) {
        rg.age += b.dt;
        const k = rg.age / 2.4;
        rg.m.visible = k < 1;
        rg.m.scale.setScalar(0.4 + k * 4.5);
        (rg.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
      }
      // 해가 지고 별이 뜬다
      const dusk = ss(b.t, 0, 45);
      sun.position.y = 1.6 - dusk * 2.6;
      sunL.intensity = 3.2 * (1 - dusk * 0.6);
      (stars.pts.material as THREE.PointsMaterial).opacity = ss(dusk, 0.3, 1) * 0.9;
      clouds.forEach((c, i) => (c.position.z += b.dt * (0.15 + i * 0.05)));
      birds.forEach((bd, i) => {
        bd.position.z += b.dt * 0.9;
        bd.position.y += Math.sin(b.t * 2 + i) * 0.003;
        bd.scale.y = 1 + Math.sin(b.t * 9 + i) * 0.8;
        if (bd.position.z > 14) bd.position.z = -14;
      });
    },
    dispose() {
      skyTex.dispose();
      starTex.dispose();
      rings.forEach((r) => (r.m.material as THREE.Material).dispose());
      ringMat.dispose();
      cloudMat.dispose();
      skyMat.dispose();
      birdG.dispose();
    },
  };
}

export function buildSet(kind: 'salon' | 'loggia' | 'cozy' | 'rooftop', scene: THREE.Scene, mats: Materials, high: boolean, desk: THREE.Vector3): SetPiece {
  if (kind === 'salon') return salon(scene, mats, high);
  if (kind === 'loggia') return loggia(scene, mats, high, desk);
  if (kind === 'cozy') return cozy(scene, mats, high);
  return rooftop(scene, mats);
}
