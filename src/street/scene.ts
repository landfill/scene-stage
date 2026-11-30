// 문화예술 거리의 3D 장면.
// 형태는 모두 코드로 만든 덩어리이고(모델 파일 없음), 그림 느낌은 하늘 그림·붓질 무늬·셰이더가 낸다.
// 같은 재질을 쓰는 정적 형태는 한 메시로 합쳐 그리기 호출을 줄인다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAX_LIGHTS, glowMaterial, paintMaterial, raw, sharedUniforms, skyMaterial, streakMaterial, type Shared } from './paint';
import { ROOFS, SIGNPOST, STREET, VENUES, blocks, lamps, rng, type Venue, type VenueId } from './layout';
import * as signs from './signs';

const mixHex = (a: string, b: string, t: number) => raw(a).lerp(raw(b), t);

export interface Textures {
  sky: THREE.Texture;
  flow: THREE.Texture;
  strokes: THREE.Texture;
}
export interface PosterSpec {
  slug: string;
  venue: VenueId;
  cover: string;
  label: string;
  /** 극장 차양 글판에 붙는 이름 */
  title: string;
}
type Quad = THREE.Vector3[];

interface Light {
  pos: THREE.Vector3;
  col: THREE.Color;
}

export class StreetScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 1200);
  readonly u: Shared;
  /** 화면 위 버튼을 맞출 자리(월드 좌표의 네 모서리) */
  readonly anchors = {
    arms: new Map<VenueId, Quad>(),
    plates: new Map<string, Quad>(),
    facades: new Map<VenueId, Quad>(),
    posters: new Map<string, Quad>(),
    doors: new Map<VenueId, Quad>(),
  };
  private sky: THREE.Mesh;
  private lights: Light[] = [];
  private parts: THREE.BufferGeometry[] = [];
  private windows: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  private glows: { p: THREE.Vector3; c: THREE.Color; s: number; ph: number }[] = [];
  private streaks: { p: THREE.Vector3; c: THREE.Color; len: number; w: number }[] = [];
  private disposables: { dispose(): void }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    private tex: Textures,
    private posters: PosterSpec[],
    opts: { dpr: number; antialias: boolean },
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(opts.dpr);
    this.renderer.setClearColor(raw('#1a2154'));
    this.u = sharedUniforms(tex.sky, tex.flow, tex.strokes, [-6, 62]);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), skyMaterial(this.u));
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  // ── 짓기 ──────────────────────────────────────────────────
  build() {
    this.ground();
    this.plaza();
    for (const b of blocks()) this.block(b.side, b.z0, b.z1, b.height, b.depth, b.color, b.roof, b.shop, b.seed);
    for (const l of lamps()) this.lamp(l.x, l.z);
    this.hall(VENUES[0]);
    this.cinema(VENUES[1]);
    this.signpost();
    this.flush();
  }

  private add(g: THREE.BufferGeometry, color: THREE.Color | string, kind = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    const n = geo.attributes.position.count;
    const c = typeof color === 'string' ? raw(color) : color;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.parts.push(geo);
  }
  private box(w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.Color | string, kind = 0, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.add(g, color, kind);
  }
  private light(x: number, y: number, z: number, hex: string, k: number) {
    this.lights.push({ pos: new THREE.Vector3(x, y, z), col: raw(hex).multiplyScalar(k) });
  }
  private glow(x: number, y: number, z: number, hex: string, size: number, k = 1, phase = Math.random()) {
    this.glows.push({ p: new THREE.Vector3(x, y, z), c: raw(hex).multiplyScalar(k), s: size, ph: phase });
  }
  private streak(x: number, z: number, hex: string, k: number, len: number, w: number) {
    this.streaks.push({ p: new THREE.Vector3(x, 0, z), c: raw(hex).multiplyScalar(k), len, w });
  }
  /** 창 하나. face는 창이 바라보는 방향 */
  private window(face: 'x+' | 'x-' | 'z+', x: number, y: number, z: number, w: number, h: number, color: THREE.Color) {
    // 밝은 창은 둘레가 번진다
    if (color.r > 0.6) {
      const o = face === 'x+' ? [0.25, 0] : face === 'x-' ? [-0.25, 0] : [0, 0.25];
      this.glow(x + o[0], y, z + o[1], '#ffb870', Math.max(w, h) * 1.9, Math.min(1, color.r) * 0.14);
    }
    const m = new THREE.Matrix4();
    const ry = face === 'x+' ? Math.PI / 2 : face === 'x-' ? -Math.PI / 2 : 0;
    m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(w, h, 1));
    this.windows.push({ m, c: color });
  }
  /** 정면에 붙인 평면(간판, 포스터). 노멀 방향으로 조금 띄운다. */
  private plane(mat: THREE.Material, w: number, h: number, pos: THREE.Vector3, ry: number, color = '#ffffff') {
    const g = new THREE.PlaneGeometry(w, h);
    const n = g.attributes.position.count;
    const c = raw(color);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n), 1));
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.copy(pos);
    mesh.rotation.y = ry;
    this.scene.add(mesh);
    this.disposables.push(g, mat);
    return mesh;
  }

  private ground() {
    const road = new THREE.PlaneGeometry(STREET.road * 2, 880, 1, 60);
    road.rotateX(-Math.PI / 2);
    road.translate(0, 0, -440);
    this.add(road, '#2e2f5a', 2);
    for (const s of [-1, 1]) {
      // 보도와 연석
      const walk = new THREE.PlaneGeometry(STREET.facade - STREET.road, 880, 1, 60);
      walk.rotateX(-Math.PI / 2);
      walk.translate(s * (STREET.road + STREET.facade) / 2, 0.12, -440);
      this.add(walk, '#45416c', 2);
      this.box(0.22, 0.14, 880, s * (STREET.road + 0.11), 0.07, -440, '#6d6f96');
    }
    // 먼 땅
    const far = new THREE.PlaneGeometry(900, 900);
    far.rotateX(-Math.PI / 2);
    far.translate(0, -0.02, -430);
    this.add(far, '#272b52', 0);
  }

  private plaza() {
    // 광장 바닥: 젖은 돌
    const p = new THREE.PlaneGeometry(46, 34, 4, 4);
    p.rotateX(-Math.PI / 2);
    p.translate(0, 0.13, 17);
    this.add(p, '#433e6a', 2);
    // 광장을 감싼 건물(정면만 보인다)
    const r = rng(77);
    for (const s of [-1, 1] as const) {
      // 거리 첫 블록과 이어지는 모퉁이
      this.mass(s * 20, -3.05, 24, 8.9, 7 + r() * 3, s < 0 ? '#5d4f8c' : '#80483f', 'z+', r);
      for (let z = 4; z < 34; ) {
        const w = 6 + r() * 5;
        this.mass(s * (22 + 5), z + w / 2, 10, w, 6 + r() * 4, ['#9a8c70', '#356a70', '#7a5a7a', '#8a6c48'][Math.floor(r() * 4)], s < 0 ? 'x+' : 'x-', r);
        z += w + 0.2;
      }
    }
    // 광장의 나무
    for (const [x, z, h] of [
      [-12.5, 15, 6.5],
      [13, 5, 6],
      [-14, 4, 5.5],
      [13.5, 17, 7],
    ] as const)
      this.tree(x, z, h);
  }

  /** 광장용 단순 덩어리: face 쪽 정면에만 창을 낸다 */
  private mass(x: number, z: number, wx: number, wz: number, h: number, color: string, face: 'x+' | 'x-' | 'z+', r: () => number) {
    this.box(wx, h, wz, x, h / 2, z, color);
    this.box(wx + 0.5, 0.35, wz + 0.5, x, h + 0.17, z, mixHex(color, '#9aa3cf', 0.3));
    const span = face === 'z+' ? wx : wz;
    const cols = Math.floor((span - 1.2) / 2.4);
    for (let row = 0; row < Math.floor((h - 4) / 3.1); row++)
      for (let c = 0; c < cols; c++) {
        const t = -span / 2 + 1.2 + (c + 0.5) * ((span - 2.4) / cols);
        const y = 4.6 + row * 3.1;
        const col = this.windowColor(r);
        if (face === 'z+') this.window('z+', x + t, y, z + wz / 2 + 0.02, 1.0, 1.6, col);
        else this.window(face, x + (face === 'x+' ? wx / 2 + 0.02 : -wx / 2 - 0.02), y, z + t, 1.0, 1.6, col);
      }
  }

  private windowColor(r: () => number) {
    const lit = r() < 0.36;
    if (!lit) return raw(['#26305e', '#2c2f58', '#323a6a'][Math.floor(r() * 3)]);
    const warm = ['#ffcf8a', '#ffb56b', '#ffe0a3', '#f7a86a'];
    if (r() < 0.07) return raw('#bcd6ff').multiplyScalar(0.9);
    return raw(warm[Math.floor(r() * warm.length)]).multiplyScalar(0.85 + r() * 0.2);
  }

  private block(side: -1 | 1, z0: number, z1: number, h: number, depth: number, color: string, roof: 'flat' | 'gable', shop: boolean, seed: number) {
    const r = rng(seed);
    const w = z0 - z1;
    const zc = (z0 + z1) / 2;
    const fx = side * STREET.facade; // 정면 x
    const cx = fx + side * (depth / 2);
    const face = side < 0 ? 'x+' : 'x-';
    const out = -side; // 정면에서 거리 쪽으로
    this.box(depth, h, w, cx, h / 2, zc, color);
    // 처마 띠
    const trim = mixHex(color, '#9ea7d6', 0.32);
    this.box(0.5, 0.36, w + 0.1, fx + out * 0.2, h - 0.1, zc, trim);
    this.box(0.25, 0.22, w, fx + out * 0.1, 3.7, zc, trim);
    if (roof === 'gable') {
      // 거리와 나란한 박공지붕
      const g = new THREE.BufferGeometry();
      const hw = depth / 2 + 0.3,
        rh = 2.2 + r() * 1.2;
      const v = new Float32Array([
        // 앞 경사면
        -hw, 0, w / 2, -hw, 0, -w / 2, 0, rh, -w / 2,
        -hw, 0, w / 2, 0, rh, -w / 2, 0, rh, w / 2,
        // 뒤 경사면
        hw, 0, -w / 2, hw, 0, w / 2, 0, rh, w / 2,
        hw, 0, -w / 2, 0, rh, w / 2, 0, rh, -w / 2,
        // 박공 벽
        -hw, 0, w / 2, 0, rh, w / 2, hw, 0, w / 2,
        hw, 0, -w / 2, 0, rh, -w / 2, -hw, 0, -w / 2,
      ]);
      g.setAttribute('position', new THREE.BufferAttribute(v, 3));
      g.computeVertexNormals();
      g.translate(cx, h, zc);
      this.add(g, ROOFS[Math.floor(r() * ROOFS.length)]);
    } else if (r() < 0.6) {
      // 옥상의 굴뚝과 물탱크
      this.box(0.7, 1.2 + r(), 0.7, cx + (r() - 0.5) * depth * 0.6, h + 0.6, zc + (r() - 0.5) * w * 0.6, mixHex(color, '#1d2147', 0.4));
    }
    // 위층 창
    const cols = Math.max(1, Math.floor((w - 1.4) / 2.3));
    for (let row = 0; row < Math.floor((h - 4.6) / 3.05); row++)
      for (let c = 0; c < cols; c++) {
        const z = z0 - 0.7 - (c + 0.5) * ((w - 1.4) / cols);
        this.window(face, fx + out * 0.02, 5.2 + row * 3.05, z, 0.95, 1.55, this.windowColor(r));
      }
    // 1층: 불 켜진 진열창과 차양
    if (shop) {
      const sw = Math.min(w - 1.6, 3.2 + r() * 2.4);
      const warm = ['#ffc477', '#ffd9a0', '#f7a96b', '#ffe6b8'][Math.floor(r() * 4)];
      this.window(face, fx + out * 0.03, 1.55, zc, sw, 2.3, raw(warm).multiplyScalar(0.95));
      const awn = ['#7a2f3a', '#2f5d58', '#a7763a', '#38406e', '#6b3f63'][Math.floor(r() * 5)];
      const g = new THREE.BoxGeometry(1.4, 0.08, sw + 0.6);
      g.rotateZ(side * -0.32);
      g.translate(fx + out * 0.66, 3.05, zc);
      this.add(g, awn);
      this.light(fx + out * 1.4, 2.0, zc, warm, 0.55);
      this.glow(fx + out * 0.4, 1.6, zc, warm, sw * 1.1, 0.12);
      this.streak(fx + out * 1.0, zc, warm, 0.35, 5, sw * 0.6);
    } else {
      // 닫힌 문 하나
      this.window(face, fx + out * 0.03, 1.35, zc + (r() - 0.5) * (w - 3), 1.3, 2.4, raw('#2b2f5c'));
    }
  }

  private lamp(x: number, z: number) {
    const iron = '#24233a';
    const g = new THREE.CylinderGeometry(0.06, 0.09, 4.3, 8);
    g.translate(x, 2.15, z);
    this.add(g, iron);
    this.box(0.46, 0.08, 0.46, x, 4.72, z, '#2a2840');
    this.box(0.3, 0.05, 0.3, x, 4.2, z, '#2a2840');
    this.glow(x, 4.45, z, '#fff3d0', 1.0, 1.4);
    this.glow(x, 4.45, z, '#ffc070', 2.6, 0.55);
    this.glow(x, 4.4, z, '#ff9a50', 7.5, 0.22);
    this.light(x, 4.3, z, '#ffb768', 1.35);
    this.streak(x, z, '#ffc27a', 1.05, 11, 1.25);
  }

  private tree(x: number, z: number, h: number) {
    const t = new THREE.CylinderGeometry(0.14, 0.22, h * 0.55, 7);
    t.translate(x, h * 0.27, z);
    this.add(t, '#2b2433');
    const r = rng(Math.round(x * 100 + z));
    for (let i = 0; i < 7; i++) {
      const s = 1.1 + r() * 1.1;
      const g = new THREE.IcosahedronGeometry(s, 1);
      g.translate(x + (r() - 0.5) * 2.2, h * 0.62 + r() * h * 0.35, z + (r() - 0.5) * 2.2);
      this.add(g, ['#2f4a5e', '#355467', '#2c3f5c', '#3d5a63'][Math.floor(r() * 4)], 1);
    }
  }

  // ── 공연장: 오늘의 무대 ───────────────────────────────────
  private hall(v: Venue) {
    const fx = v.side * STREET.facade; // -7
    const z = v.z;
    const stone = '#5a5785',
      light = '#8f88b2',
      trim = '#77709e';
    const depth = 20;
    const recess = 0.9; // 기둥 뒤로 물러난 벽
    const wallX = fx - recess;
    this.box(depth, v.height, v.width, wallX - depth / 2, v.height / 2, z, stone);
    // 계단(보도 위로 나온다)
    for (let i = 0; i < 3; i++) this.box(2.4 - i * 0.6, 0.18, 17 - i * 0.8, fx + 0.5 - i * 0.3, 0.09 + i * 0.18 + 0.12, z, mixHex(light, stone, 0.4));
    const base = 0.66;
    // 기둥 여섯
    for (const dz of [-8, -4.8, -1.6, 1.6, 4.8, 8]) {
      const c = new THREE.CylinderGeometry(0.4, 0.46, 6.9, 14);
      c.translate(fx - 0.05, base + 3.45, z + dz);
      this.add(c, light);
      this.box(1.05, 0.32, 1.05, fx - 0.05, base + 7.05, z + dz, trim);
      this.box(1.0, 0.25, 1.0, fx - 0.05, base + 0.12, z + dz, trim);
    }
    // 엔태블러처와 박공
    const entY = base + 7.2;
    this.box(1.6, 1.6, 18.4, fx - 0.25, entY + 0.8, z, trim);
    const ped = new THREE.BufferGeometry();
    const pw = 9.6,
      ph = 2.6;
    const pv = new Float32Array([
      0, 0, pw, 0, 0, -pw, 0, ph, 0,
      -1.6, 0, -pw, -1.6, 0, pw, -1.6, ph, 0,
      0, 0, -pw, -1.6, 0, -pw, -1.6, ph, 0,
      0, 0, -pw, -1.6, ph, 0, 0, ph, 0,
      -1.6, 0, pw, 0, 0, pw, 0, ph, 0,
      -1.6, 0, pw, 0, ph, 0, -1.6, ph, 0,
    ]);
    ped.setAttribute('position', new THREE.BufferAttribute(pv, 3));
    ped.computeVertexNormals();
    ped.translate(fx + 0.55, entY + 1.6, z);
    this.add(ped, mixHex(trim, stone, 0.3));
    this.box(1.8, 0.2, 19.6, fx - 0.2, entY + 1.7, z, light);
    // 이름 띠
    const sign = signs.hallSign(this.renderer, v.name, 'CONCERT HALL · 공연장');
    this.plane(paintMaterial(this.u, { map: sign, emissive: 1.05 }), 10.4, 1.3, new THREE.Vector3(fx + 0.57, entY + 0.8, z), Math.PI / 2);
    // 문: 불 켜진 로비가 비치는 유리문
    const foyer = raw('#ffcf8f').multiplyScalar(1.05);
    this.window('x+', wallX + 0.02, base + 2.2, z, 2.4, 4.2, foyer);
    this.window('x+', wallX + 0.02, base + 1.9, z - 3.2, 1.9, 3.6, foyer.clone().multiplyScalar(0.9));
    this.window('x+', wallX + 0.02, base + 1.9, z + 3.2, 1.9, 3.6, foyer.clone().multiplyScalar(0.9));
    this.anchors.doors.set(v.id, this.quadX(wallX + 0.05, z, base + 2.2, 2.4, 4.2));
    // 위층 창
    for (let i = -3; i <= 3; i++) this.window('x+', wallX + 0.02, 10.8, z + i * 2.6, 0.9, 1.3, raw(i % 2 ? '#ffd796' : '#2d3463').multiplyScalar(0.9));
    // 조명: 기둥을 비추는 투광등, 문 앞
    this.light(fx + 2.2, 0.6, z - 9.5, '#ffc98a', 0.75);
    this.light(fx + 2.2, 0.6, z + 9.5, '#ffc98a', 0.75);
    this.light(fx + 1.6, 2.6, z, '#ffcf8f', 0.8);
    this.glow(wallX + 0.3, base + 2.2, z, '#ffcf8f', 5.5, 0.22);
    this.streak(fx + 1.5, z, '#ffcf8f', 0.6, 12, 3.2);
    // 포스터
    const hallPosters = this.posters.filter((p) => p.venue === v.id);
    v.posters.forEach((spec, i) => {
      const p = hallPosters[i];
      if (!p) return;
      this.poster(p, v, spec, wallX);
    });
    // 멀리서도 보이는 세로 깃발(거리 쪽을 향한다)
    const flag = signs.blade(this.renderer, v.name, '#26346e', '#f1d89c', '#e9c983');
    for (const dz of [v.width / 2 + 0.2]) {
      this.box(1.7, 0.08, 0.08, fx + 0.55, 10.2, z + dz, '#24233a');
      this.plane(paintMaterial(this.u, { map: flag, emissive: 0.9 }), 1.25, 5.0, new THREE.Vector3(fx + 0.95, 7.6, z + dz + 0.02), 0);
      this.light(fx + 1.4, 6, z + dz + 1.2, '#ffd59a', 0.6);
    }
    this.anchors.facades.set(v.id, this.quadX(fx + 0.6, z, v.height / 2, v.width, v.height));
  }

  // ── 극장: 오늘의 장면 ────────────────────────────────────
  private cinema(v: Venue) {
    const fx = v.side * STREET.facade; // 7
    const z = v.z;
    const red = '#6c2a3c',
      rib = '#84384b',
      gold = '#d7aa5c';
    const depth = 16;
    this.box(depth, v.height, v.width, fx + depth / 2, v.height / 2, z, red);
    // 아르데코 세로 띠와 계단식 꼭대기
    for (const dz of [-6, -3, 0, 3, 6]) this.box(0.4, v.height - 5.6, 0.6, fx - 0.2, 5.6 + (v.height - 5.6) / 2, z + dz, rib);
    this.box(0.6, 1.2, 6, fx - 0.1, v.height + 0.6, z, rib);
    this.box(0.6, 0.6, 3, fx - 0.1, v.height + 1.5, z, gold);
    this.box(0.5, 0.3, v.width + 0.2, fx - 0.15, v.height - 0.1, z, gold);
    // 위층 창(가늘고 긴)
    for (const dz of [-4.5, -1.5, 1.5, 4.5]) this.window('x-', fx - 0.42, 7.8, z + dz, 0.8, 2.6, raw(dz === 1.5 ? '#ffcf8a' : '#2e2f5e').multiplyScalar(0.9));
    // 차양
    const cx = fx - 1.35;
    this.box(2.7, 2.2, 13.6, cx, 4.5, z, '#2a1e2a');
    this.box(2.8, 0.14, 13.8, cx, 5.65, z, gold);
    this.box(2.8, 0.14, 13.8, cx, 3.36, z, gold);
    // 차양 글판: 오늘 상영하는 작품들
    const films = this.posters.filter((p) => p.venue === v.id);
    const board = signs.marquee(this.renderer, v.name, films.map((f) => f.title.toUpperCase()).join(' · '), `오늘 상영 · ${films.length}편`);
    this.plane(paintMaterial(this.u, { map: board, emissive: 1.1 }), 8.6, 2.0, new THREE.Vector3(fx - 2.71, 4.5, z), -Math.PI / 2);
    // 차양 테두리 전구: 차례로 깜빡인다
    let k = 0;
    for (let dz = -6.6; dz <= 6.6; dz += 0.36) {
      this.glow(fx - 2.78, 5.55, z + dz, '#ffe2a6', 0.36, 1.1, 10 + k);
      this.glow(fx - 2.78, 3.45, z + dz, '#ffe2a6', 0.36, 1.1, 10 + k + 2);
      k++;
    }
    // 차양 아래 불빛
    this.light(fx - 1.6, 3.1, z - 4, '#ffd08f', 1.5);
    this.light(fx - 1.6, 3.1, z + 4, '#ffd08f', 1.5);
    this.glow(fx - 1.6, 3.2, z, '#ffcf8a', 9, 0.14);
    this.streak(fx - 2.4, z, '#ffd59a', 0.7, 13, 4.5);
    // 유리문 셋과 매표소
    const lobby = raw('#ffd9a0');
    for (const dz of [-2, 0, 2]) this.window('x-', fx - 0.02, 1.45, z - 0.8 + dz, 1.75, 2.7, lobby);
    this.anchors.doors.set(v.id, this.quadX(fx - 0.05, z - 0.8, 1.45, 5.6, 2.7));
    this.box(1.2, 2.4, 1.6, fx - 0.6, 1.2, z - 6.55, '#4a1f2c');
    this.window('x-', fx - 1.22, 1.6, z - 6.55, 1.0, 0.9, raw('#ffd18f'));
    // 세로 간판: 거리 쪽(+z)을 향해 멀리서 읽힌다
    const bz = z + v.width / 2 + 0.25;
    const bladeTex = signs.blade(this.renderer, v.sign);
    this.box(1.7, 6.2, 0.16, fx - 0.9, 8.6, bz, '#3a1622');
    this.plane(paintMaterial(this.u, { map: bladeTex, emissive: 1.0 }), 1.5, 5.9, new THREE.Vector3(fx - 0.9, 8.6, bz + 0.09), 0);
    this.plane(paintMaterial(this.u, { map: bladeTex, emissive: 1.0 }), 1.5, 5.9, new THREE.Vector3(fx - 0.9, 8.6, bz - 0.09), Math.PI);
    for (let i = 0; i < 18; i++) {
      const t = i / 17;
      this.glow(fx - 1.72, 5.6 + t * 6, bz + 0.12, '#ffe2a6', 0.3, 1, 10 + i);
      this.glow(fx - 0.08, 5.6 + t * 6, bz + 0.12, '#ffe2a6', 0.3, 1, 10 + i + 2);
    }
    this.light(fx - 1.0, 8.5, bz + 1.5, '#ffc98a', 0.9);
    // 포스터
    const ps = this.posters.filter((p) => p.venue === v.id);
    v.posters.forEach((spec, i) => ps[i] && this.poster(ps[i], v, spec, fx));
    this.anchors.facades.set(v.id, this.quadX(fx - 0.6, z, v.height / 2, v.width, v.height));
  }

  /** 포스터 판: 액자, 표지, 작은 조명 */
  private poster(p: PosterSpec, v: Venue, spec: Venue['posters'][number], wallX: number) {
    const out = -v.side; // 거리 쪽
    const z = v.z + spec.dz;
    const ry = out > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.box(0.12, spec.h + 0.3, spec.w + 0.3, wallX + out * 0.06, spec.y, z, '#2a2130');
    const t = new THREE.TextureLoader().load(p.cover);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    this.disposables.push(t);
    this.plane(paintMaterial(this.u, { map: t, emissive: 0.95 }), spec.w, spec.h, new THREE.Vector3(wallX + out * 0.13, spec.y, z), ry);
    this.glow(wallX + out * 0.6, spec.y + spec.h / 2 + 0.3, z, '#fff0c8', 0.5, 0.9);
    this.light(wallX + out * 1.2, spec.y + 1.2, z, '#ffe0a8', 0.5);
    this.anchors.posters.set(p.slug, this.quadX(wallX + out * 0.14, z, spec.y, spec.w, spec.h));
  }

  /** 표지판: 쇠기둥, 화살표 팔 둘, 작품 판 */
  private signpost() {
    const { x, z } = SIGNPOST;
    const g = new THREE.CylinderGeometry(0.075, 0.09, 4.1, 10);
    g.translate(x, 2.05, z);
    this.add(g, '#25243a');
    const f = new THREE.SphereGeometry(0.13, 10, 8);
    f.translate(x, 4.18, z);
    this.add(f, '#c9a35a');
    this.box(0.45, 0.25, 0.45, x, 0.25, z, '#2e2c44');
    const hallPosters = this.posters.filter((p) => p.venue === 'hall');
    const cinemaPosters = this.posters.filter((p) => p.venue === 'cinema');
    // 팔 높이: 작품 판이 여러 장 매달려도 맨 아래 판이 걷는 사람 머리(눈높이 1.65) 위에 오도록, 판이 늘면 팔을 올린다
    const armY = (base: number, n: number) => Math.max(base, 1.95 + 0.4 + (n - 1) * 0.36);
    const arms: [Venue, number, -1 | 1, number, PosterSpec[]][] = [
      [VENUES[0], armY(3.55, hallPosters.length), -1, -0.32, hallPosters],
      [VENUES[1], armY(2.85, cinemaPosters.length), 1, 0.3, cinemaPosters],
    ];
    for (const [v, y, dir, ry, list] of arms) {
      const W = 2.45,
        H = 0.46;
      const cx = x + dir * (W / 2 - 0.05);
      const pos = new THREE.Vector3(cx, y, z);
      const dist = Math.round(Math.abs(v.z - z));
      const front = signs.arm(this.renderer, `${v.name} · ${v.sign}`, `${v.kind} · ${dist} M`, dir);
      const back = signs.arm(this.renderer, '', '', dir, false);
      const matF = paintMaterial(this.u, { map: front, alphaTest: 0.5 });
      const matB = paintMaterial(this.u, { map: back, alphaTest: 0.5 });
      const pivot = new THREE.Vector3(x, y, z);
      const place = (mesh: THREE.Mesh, flip: boolean) => {
        mesh.position.copy(pos).sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(pivot);
        mesh.rotation.y = ry + (flip ? Math.PI : 0);
        if (flip) mesh.scale.x = -1;
      };
      const mf = this.plane(matF, W, H, pos, ry);
      place(mf, false);
      mf.position.z += Math.cos(ry) * 0.025;
      mf.position.x += Math.sin(ry) * 0.025;
      const mb = this.plane(matB, W, H, pos, ry);
      place(mb, true);
      mb.position.z -= Math.cos(ry) * 0.025;
      mb.position.x -= Math.sin(ry) * 0.025;
      this.anchors.arms.set(v.id, this.quadOf(mf, W, H));
      // 작품 판: 팔 아래 사슬에 매달린다
      list.forEach((p, i) => {
        const pw = 1.75,
          ph = 0.27;
        const off = dir * (0.35 + pw / 2);
        const local = new THREE.Vector3(off, -0.4 - i * 0.36, 0.02);
        const at = local.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(pivot);
        const tex = signs.plate(this.renderer, p.label);
        const m = this.plane(paintMaterial(this.u, { map: tex }), pw, ph, at, ry);
        m.material.side = THREE.DoubleSide;
        // 사슬: 팔(또는 위 판) 아래에서 이 판 위까지
        for (const sx of [-0.7, 0.7]) {
          const c = new THREE.Vector3(off + sx, i === 0 ? -0.245 : -0.4 - (i - 0.5) * 0.36, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(pivot);
          this.box(0.02, i === 0 ? 0.08 : 0.11, 0.02, c.x, c.y, c.z, '#8a8098');
        }
        this.anchors.plates.set(p.slug, this.quadOf(m, pw, ph));
      });
    }
    this.light(x - 0.2, 4.6, z + 1.5, '#ffd6a0', 0.7);
  }

  /** 거리 쪽을 향한 x면 위의 사각형 네 모서리 */
  private quadX(x: number, zc: number, yc: number, w: number, h: number): Quad {
    return [
      new THREE.Vector3(x, yc - h / 2, zc - w / 2),
      new THREE.Vector3(x, yc - h / 2, zc + w / 2),
      new THREE.Vector3(x, yc + h / 2, zc + w / 2),
      new THREE.Vector3(x, yc + h / 2, zc - w / 2),
    ];
  }
  private quadOf(mesh: THREE.Mesh, w: number, h: number): Quad {
    mesh.updateMatrixWorld();
    return [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ].map(([a, b]) => new THREE.Vector3(a, b, 0).applyMatrix4(mesh.matrixWorld));
  }

  /** 모은 형태를 한 메시로 합치고, 창·빛무리·반사를 인스턴스로 올린다 */
  private flush() {
    const merged = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    // 손으로 엮은 박공·삼각면의 감김 방향을 따지지 않도록 양면으로 그리고, 셰이더가 노멀을 뒤집는다
    const mat = paintMaterial(this.u, { side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(merged, mat);
    this.scene.add(mesh);
    this.disposables.push(merged, mat);

    const winGeo = new THREE.PlaneGeometry(1, 1);
    const winMat = paintMaterial(this.u, { emissive: 1, window: true });
    const wins = new THREE.InstancedMesh(winGeo, winMat, this.windows.length);
    this.windows.forEach((w, i) => {
      wins.setMatrixAt(i, w.m);
      wins.setColorAt(i, w.c);
    });
    this.scene.add(wins);
    this.disposables.push(winGeo, winMat);

    const quad = new THREE.PlaneGeometry(1, 1);
    const inst = (n: number, attrs: Record<string, [Float32Array, number]>) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = quad.index;
      g.setAttribute('position', quad.attributes.position);
      g.setAttribute('uv', quad.attributes.uv);
      for (const [k, [a, s]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s));
      g.instanceCount = n;
      return g;
    };
    const G = this.glows;
    const gGeo = inst(G.length, {
      iPos: [new Float32Array(G.flatMap((g) => [g.p.x, g.p.y, g.p.z])), 3],
      iColor: [new Float32Array(G.flatMap((g) => [g.c.r, g.c.g, g.c.b])), 3],
      iSize: [new Float32Array(G.map((g) => g.s)), 1],
      iPhase: [new Float32Array(G.map((g) => g.ph)), 1],
    });
    const gMat = glowMaterial(this.u);
    const glows = new THREE.Mesh(gGeo, gMat);
    glows.frustumCulled = false;
    glows.renderOrder = 2;
    this.scene.add(glows);
    this.glowMat = gMat;
    const S = this.streaks;
    const sGeo = inst(S.length, {
      iPos: [new Float32Array(S.flatMap((s) => [s.p.x, 0, s.p.z])), 3],
      iColor: [new Float32Array(S.flatMap((s) => [s.c.r, s.c.g, s.c.b])), 3],
      iShape: [new Float32Array(S.flatMap((s) => [s.len, s.w])), 2],
    });
    const sMat = streakMaterial(this.u);
    const streaks = new THREE.Mesh(sGeo, sMat);
    streaks.frustumCulled = false;
    streaks.renderOrder = 1;
    this.scene.add(streaks);
    this.disposables.push(quad, gGeo, gMat, sGeo, sMat);
  }
  private glowMat: THREE.ShaderMaterial | null = null;

  // ── 매 프레임 ─────────────────────────────────────────────
  setMotion(on: boolean) {
    this.u.uFlowAmt.value = on ? 0.006 : 0;
    if (this.glowMat) this.glowMat.uniforms.uChase.value = on ? 1 : 0;
  }
  update(time: number) {
    const cam = this.camera.position;
    this.u.uCam.value.copy(cam);
    this.u.uTime.value = time;
    this.sky.position.copy(cam);
    // 가까운 불빛 열두 개만 셰이더로 넘긴다
    const ranked = this.lights
      .map((l) => ({ l, s: (l.col.r + l.col.g) / (1 + l.pos.distanceToSquared(cam) * 0.004) }))
      .sort((a, b) => b.s - a.s);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const it = ranked[i];
      if (it) {
        this.u.uLP.value[i].copy(it.l.pos);
        this.u.uLC.value[i].copy(it.l.col);
      } else this.u.uLC.value[i].setRGB(0, 0, 0);
    }
  }
  render() {
    this.renderer.render(this.scene, this.camera);
  }
  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 70 : w / h < 1.2 ? 60 : 52;
    this.camera.updateProjectionMatrix();
  }
  /** 월드 좌표 네 점 → 화면 사각형(css px). 카메라 뒤에 있으면 null */
  project(q: Quad, w: number, h: number) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const v = new THREE.Vector3();
    for (const p of q) {
      v.copy(p).applyMatrix4(this.camera.matrixWorldInverse);
      if (v.z > -0.2) return null;
      v.applyMatrix4(this.camera.projectionMatrix);
      const sx = (v.x * 0.5 + 0.5) * w,
        sy = (-v.y * 0.5 + 0.5) * h;
      x0 = Math.min(x0, sx);
      y0 = Math.min(y0, sy);
      x1 = Math.max(x1, sx);
      y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  dispose() {
    this.disposables.forEach((d) => d.dispose());
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    Object.values(this.tex).forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}
