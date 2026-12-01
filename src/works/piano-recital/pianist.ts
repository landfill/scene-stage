// 연주자: 피아노 연주만을 위해 지은 사람(거리의 사람들과 따로).
// · 얼굴: 머리뼈(턱·광대·이마), 코(콧대·코끝·콧방울), 귀, 눈알(흰자·홍채·동공·빛점), 감기는 윗눈꺼풀과 속눈썹, 눈썹, 입술.
// · 손: 손바닥과 손가락 넷(마디 셋), 엄지(마디 둘). 음마다 정해진 손가락이 그 건반 쪽으로 비틀어 눌렀다 뗀다.
// · 팔: 어깨에서 손목까지 두 뼈 IK(팔꿈치는 바깥 아래로). 몸통은 손이 간 쪽으로 기울고 프레이즈에 맞춰 숨 쉰다.
// · 머리: 건반을 내려다보며 마디 첫 박에 고개를 살짝 끄덕이고, 여린 곳에서는 눈을 감는다.
// · 오른발: 페달 갈이에 맞춰 뗐다 밟는다.
// 좌표: 뿌리(root)는 의자 위 엉덩이 아래 바닥, 연주자는 -z(피아노)를 본다.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keyX, keyY, keyZ } from './piano';
import type { Note, Piece } from './piece';
import { lumpify, type Materials } from './styles';

export interface Look {
  skin: string;
  lip: string;
  hair: string;
  hairStyle: 'bun' | 'bob' | 'short' | 'long-cap';
  top: string;
  topKind: 'dress' | 'sweater' | 'tailcoat' | 'doublet';
  accent: string; // 띠·옷깃·나비넥타이·주름 깃
  shirt: string;
  bottom: string;
  skirt: boolean;
  shoe: string;
  /** 머리에 쓴 것(르네상스 베레) */
  cap?: string;
  /** 점토 인형처럼: 머리가 크고 손가락이 굵다 */
  clay?: boolean;
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;
const lathe = (prof: [number, number][], seg = 16) => new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), seg);
const UP = V(0, 1, 0),
  DOWN = V(0, -1, 0);

// 몸 치수(m)
const HIP_Y = 0.535;
const SH_Y = 0.45, // 골반에서 어깨
  SH_X = 0.172;
const UPPER = 0.29,
  FORE = 0.265;
const THIGH = 0.45,
  SHIN = 0.46;

// 손가락 치수: [마디1, 마디2, 마디3, 굵기, 손바닥 위 x(오른손 기준), 손등 끝 z]
const FINGERS: [number, number, number, number, number, number][] = [
  [0.045, 0.031, 0.024, 0.0092, -0.025, -0.083], // 검지
  [0.05, 0.034, 0.025, 0.0094, -0.006, -0.087], // 가운뎃
  [0.047, 0.032, 0.024, 0.0089, 0.013, -0.084], // 약지
  [0.037, 0.025, 0.021, 0.0079, 0.03, -0.077], // 새끼
];
const REST = [-0.42, -0.72, -0.42];

/** 손가락 끝이 쉴 때 손목에서 떨어진 자리(오른손, 손 좌표: 앞이 -z) */
function restTip(f: number) {
  if (f === 0) return V(-0.05, -0.035, -0.095);
  const [a, b, c, , x, z] = FINGERS[f - 1];
  let ang = 0,
    y = 0,
    zz = z;
  for (const [len, r] of [
    [a, REST[0]],
    [b, REST[1]],
    [c, REST[2]],
  ]) {
    ang += r;
    zz += -Math.cos(ang) * len;
    y += Math.sin(ang) * len;
  }
  return V(x, y - 0.012, zz);
}
const TIP = [0, 1, 2, 3, 4].map(restTip);

interface Finger {
  mcp: THREE.Group;
  pip: THREE.Group;
  dip: THREE.Group;
}
interface Hand {
  side: 1 | -1;
  group: THREE.Group;
  fingers: Finger[]; // 0 엄지, 1~4
  upper: THREE.Mesh;
  fore: THREE.Mesh;
  cuff: THREE.Mesh | null;
  wrist: THREE.Vector3;
  smoothX: number;
}

export class Pianist {
  root = new THREE.Group();
  private spine = new THREE.Group();
  private headG = new THREE.Group();
  private lids: THREE.Object3D[] = [];
  private hands: Hand[] = [];
  private rightFoot = new THREE.Group();
  private rightShin!: THREE.Mesh;
  private rightThigh!: THREE.Mesh;
  private blinkAt = 2;
  /** 손별로 미리 묶은 음(같은 순간에 누르는 음) */
  private groups: { t: number; x: number; z: number; notes: Note[] }[][] = [[], []];

  constructor(
    private look: Look,
    private mats: Materials,
    private piece: Piece,
    high: boolean,
  ) {
    const L = look;
    const skin = mats.get(L.skin, 'skin');
    const top = mats.get(L.top, L.topKind === 'dress' ? 'velvet' : 'cloth');
    const bottom = mats.get(L.bottom, 'cloth');
    const shoe = mats.get(L.shoe, 'lacquer');
    const seg = high ? 20 : 12;
    const clayK = L.clay ? 1 : 0;
    const shadow = (m: THREE.Mesh) => ((m.castShadow = true), (m.receiveShadow = true), m);
    const geo = (g: THREE.BufferGeometry, amp = 0.0025) => (L.clay ? lumpify(g, amp, g.attributes.position.count) : g);

    // ── 몸통 ───────────────────────────────
    this.spine.position.y = HIP_Y;
    this.root.add(this.spine);
    const torso = lathe(
      [
        [0, -0.08],
        [0.13, -0.07],
        [0.158, -0.02],
        [0.155, 0.07],
        [0.137, 0.17],
        [0.142, 0.26],
        [0.16, 0.35],
        [0.17, 0.405],
        [0.163, 0.445],
        [0.14, 0.478],
        [0.1, 0.502],
        [0.05, 0.52],
        [0, 0.525],
      ],
      seg,
    ).scale(1.1, 1, 0.66);
    this.spine.add(shadow(new THREE.Mesh(geo(torso, 0.004), top)));
    // 옷의 앞판: 셔츠·깃·띠
    if (L.topKind === 'tailcoat' || L.topKind === 'sweater') {
      // V로 드러난 셔츠 가슴판
      const shirt = new THREE.Shape([V(-0.055, 0.48), V(0.055, 0.48), V(0, 0.27)].map((p) => new THREE.Vector2(p.x, p.y)));
      const sm = new THREE.Mesh(new THREE.ShapeGeometry(shirt), mats.get(L.shirt, 'cloth'));
      sm.position.z = -0.1;
      sm.rotation.x = -0.12;
      this.spine.add(sm);
      if (L.topKind === 'tailcoat') {
        // 나비넥타이
        const bow = mergeGeometries([
          new THREE.ConeGeometry(0.018, 0.04, 4).rotateZ(Math.PI / 2).translate(-0.02, 0, 0),
          new THREE.ConeGeometry(0.018, 0.04, 4).rotateZ(-Math.PI / 2).translate(0.02, 0, 0),
          new THREE.SphereGeometry(0.007, 6, 4),
        ])!;
        const b = new THREE.Mesh(bow, mats.get(L.accent, 'cloth'));
        b.position.set(0, 0.478, -0.096);
        this.spine.add(b);
        // 연미복 꼬리: 의자 뒤로 늘어진다
        for (const sx of [-1, 1]) {
          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.012).translate(0, -0.21, 0), top);
          tail.position.set(sx * 0.07, 0.04, 0.1);
          tail.rotation.set(0.95, 0, sx * 0.08);
          this.spine.add(shadow(tail));
        }
        // 옷깃(라펠)
        for (const sx of [-1, 1]) {
          const lap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.01), mats.get(L.top, 'velvet'));
          lap.position.set(sx * 0.045, 0.39, -0.103);
          lap.rotation.set(-0.1, 0, sx * -0.35);
          this.spine.add(lap);
        }
      } else {
        // 스웨터: 굵은 단추와 골지 밑단
        for (let i = 0; i < 4; i++) {
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6).scale(1, 1, 0.5), mats.get(L.accent, 'plain'));
          btn.position.set(0, 0.24 - i * 0.075, -0.103 + i * 0.002);
          this.spine.add(btn);
        }
        const hem = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 6, seg).rotateX(Math.PI / 2).scale(1.1, 1, 0.68), top);
        hem.position.y = -0.04;
        this.spine.add(hem);
      }
    }
    if (L.topKind === 'dress') {
      // 허리띠(리본)
      const sash = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.018, 6, seg).rotateX(Math.PI / 2).scale(1.1, 1, 0.68), mats.get(L.accent, 'cloth'));
      sash.position.y = 0.17;
      this.spine.add(sash);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6).scale(1.4, 0.8, 0.5), mats.get(L.accent, 'cloth'));
      bow.position.set(0, 0.17, 0.1);
      this.spine.add(bow);
      // 둥근 깃
      const col = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, seg).rotateX(Math.PI / 2 - 0.25), mats.get(L.shirt, 'cloth'));
      col.position.set(0, 0.5, -0.012);
      this.spine.add(col);
    }
    if (L.topKind === 'doublet') {
      // 주름 깃(러프)
      const ruffG = new THREE.TorusGeometry(0.068, 0.022, 10, high ? 40 : 24).rotateX(Math.PI / 2);
      const rp = ruffG.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rp.count; i++) {
        const x = rp.getX(i),
          z = rp.getZ(i);
        const a = Math.atan2(z, x);
        const k = 1 + 0.12 * Math.sin(a * 22);
        rp.setXYZ(i, x * k, rp.getY(i) * (1 + 0.4 * Math.cos(a * 22)), z * k);
      }
      ruffG.computeVertexNormals();
      const ruff = new THREE.Mesh(ruffG, mats.get(L.shirt, 'cloth'));
      ruff.position.set(0, 0.515, 0);
      this.spine.add(ruff);
      // 앞섶 금단추와 가슴의 트임
      for (let i = 0; i < 7; i++) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), mats.get(L.accent, 'metal'));
        btn.position.set(0, 0.45 - i * 0.055, -0.104 + Math.abs(i - 3) * 0.002);
        this.spine.add(btn);
      }
      // 부푼 어깨
      for (const sx of [-1, 1]) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10).scale(1, 0.9, 0.9), mats.get(L.top, 'velvet'));
        puff.position.set(sx * SH_X, SH_Y - 0.01, 0);
        this.spine.add(shadow(puff));
      }
    }

    // ── 머리 ───────────────────────────────
    const neck = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 14)), skin);
    neck.position.set(0, 0.53, -0.004);
    this.spine.add(neck);
    this.headG.position.set(0, 0.54, -0.012);
    this.spine.add(this.headG);
    const headScale = L.clay ? 1.22 : 1;
    const head = new THREE.Group();
    head.scale.setScalar(headScale);
    head.position.y = 0.11 * headScale;
    this.headG.add(head);
    this.buildFace(head, skin, high);
    this.buildHair(head, high);

    // ── 다리 ───────────────────────────────
    const leg = (thigh: boolean) =>
      lathe(
        thigh
          ? [
              [0, 0.06],
              [0.07, 0.04],
              [0.078, -0.06],
              [0.066, -THIGH * 0.6],
              [0.056, -THIGH],
              [0, -THIGH - 0.05],
            ]
          : [
              [0, 0.05],
              [0.054, 0.02],
              [0.056, -SHIN * 0.3],
              [0.042, -SHIN * 0.85],
              [0.036, -SHIN],
              [0, -SHIN - 0.02],
            ],
        seg - 4,
      );
    const thighG = geo(leg(true)),
      shinG = geo(leg(false));
    const legMat = L.skirt ? mats.get(L.bottom, 'cloth') : bottom;
    const footG = mergeGeometries([
      new THREE.CapsuleGeometry(0.042, 0.17, 2, 10).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, -0.035, -0.06),
      new THREE.BoxGeometry(0.09, 0.016, 0.26).translate(0, -0.066, -0.06),
    ])!;
    const legs: [THREE.Mesh, THREE.Mesh, THREE.Group][] = [];
    for (const sx of [-1, 1]) {
      const th = shadow(new THREE.Mesh(thighG, legMat));
      const sh = shadow(new THREE.Mesh(shinG, legMat));
      const foot = new THREE.Group();
      foot.add(shadow(new THREE.Mesh(geo(footG.clone()), shoe)));
      this.root.add(th, sh, foot);
      legs.push([th, sh, foot]);
      if (sx === 1) {
        this.rightThigh = th;
        this.rightShin = sh;
        this.rightFoot = foot;
      } else this.placeLeg(th, sh, foot, -1, 0);
    }
    this.rightThigh ??= legs[1][0];
    this.rightShin ??= legs[1][1];
    if (L.skirt) {
      // 긴 치마: 허벅지 위를 덮고 무릎에서 바닥으로 떨어진다
      const lap = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.11, 0.3, 4, 12).rotateX(Math.PI / 2).scale(1.75, 0.75, 1), 0.004), bottom);
      lap.position.set(0, HIP_Y - 0.01, -0.2);
      this.root.add(shadow(lap));
      const drape = lathe(
        [
          [0.0, 0.0],
          [0.17, -0.02],
          [0.2, -0.15],
          [0.27, -0.4],
          [0.31, -0.5],
          [0.3, -0.52],
          [0, -0.52],
        ],
        seg,
      ).scale(1.25, 1, 0.75);
      // 주름
      const dp = drape.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dp.count; i++) {
        const x = dp.getX(i),
          z = dp.getZ(i),
          y = dp.getY(i);
        const a = Math.atan2(z, x);
        const k = 1 + 0.05 * Math.sin(a * 9) * ss(-y, 0.1, 0.5);
        dp.setXYZ(i, x * k, y, z * k);
      }
      drape.computeVertexNormals();
      const dm = new THREE.Mesh(geo(drape, 0.004), bottom);
      dm.position.set(0, HIP_Y - 0.0, -0.4);
      this.root.add(shadow(dm));
      // 의자 위로 퍼진 뒷자락
      const back = new THREE.Mesh(geo(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.35, 1)), bottom);
      back.position.set(0, HIP_Y - 0.04, 0.02);
      this.root.add(shadow(back));
    }

    // ── 팔과 손 ───────────────────────────────
    const sleeve = mats.get(L.top, L.topKind === 'dress' || L.topKind === 'doublet' ? 'velvet' : 'cloth');
    const upperG = geo(
      lathe(
        [
          [0, 0.03],
          [0.045, 0.015],
          [0.05, -UPPER * 0.3],
          [0.044, -UPPER * 0.85],
          [0.04, -UPPER - 0.02],
          [0, -UPPER - 0.035],
        ],
        seg - 6,
      ),
    );
    const bareFore = L.topKind === 'dress';
    const foreG = geo(
      lathe(
        [
          [0, 0.035],
          [0.042, 0.02],
          [0.044, -FORE * 0.25],
          [0.034, -FORE * 0.85],
          [0.03, -FORE],
          [0, -FORE - 0.01],
        ],
        seg - 6,
      ),
    );
    for (const side of [-1, 1] as const) {
      const upper = shadow(new THREE.Mesh(upperG, sleeve));
      const fore = shadow(new THREE.Mesh(foreG, bareFore ? skin : sleeve));
      this.root.add(upper, fore);
      let cuff: THREE.Mesh | null = null;
      if (L.topKind !== 'dress') {
        // 셔츠 소맷부리(르네상스는 주름 소맷부리)
        cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.03, 12, 1, true), mats.get(L.shirt, 'cloth'));
        (cuff.material as THREE.Material).side = THREE.DoubleSide;
        this.root.add(cuff);
      }
      const hand = this.buildHand(side, skin, high, L.clay ? 1.12 : 1);
      this.root.add(hand.group);
      this.hands.push({ ...hand, upper, fore, cuff, wrist: V(side * 0.15, 0.78, 0.1), smoothX: side * 0.15 });
    }
    this.hands.sort((a, b) => a.side - b.side); // [왼손, 오른손]
    void clayK;

    // ── 음을 손별 묶음으로 ───────────────────────
    for (const hand of [0, 1] as const) {
      const hs = piece.notes.filter((n) => n.hand === hand);
      const gs = this.groups[hand];
      for (let i = 0; i < hs.length; ) {
        let j = i;
        while (j < hs.length && hs[j].t - hs[i].t < 0.03) j++;
        const notes = hs.slice(i, j);
        const side = hand ? 1 : -1;
        // 손목 x: 각 음의 건반 x에서 그 손가락의 쉬는 끝 x를 뺀 값의 평균
        const x = notes.reduce((a, n) => a + keyX(n.midi) - TIP[n.finger].x * side, 0) / notes.length;
        const z = notes.reduce((a, n) => a + keyZ(n.midi) - TIP[n.finger].z, 0) / notes.length;
        gs.push({ t: notes[0].t, x, z, notes });
        i = j;
      }
    }
  }

  // ── 얼굴 ─────────────────────────────────────
  private buildFace(head: THREE.Group, skin: THREE.Material, high: boolean) {
    const L = this.look;
    const m = this.mats;
    const seg = high ? 40 : 24;
    const sk = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.8));
    const p = sk.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i),
        dy = p.getY(i),
        dz = p.getZ(i);
      const front = ss(-dz, 0.2, 0.9);
      const low = ss(-dy, 0.05, 1);
      let x = dx * 0.079 * (1 - 0.26 * low * low),
        y = dy * (dy > 0 ? 0.104 : 0.118),
        z = dz * 0.094;
      // 얼굴 앞은 조금 납작하게, 턱끝은 앞으로
      if (dz < 0) z *= 1 - 0.07 * front * (1 - low);
      z -= 0.012 * ss(-dy, 0.55, 0.95) * front;
      // 광대
      x *= 1 + 0.05 * Math.exp(-((dy + 0.05) ** 2) / 0.03) * front;
      // 이마뼈 위 눈구멍: 눈 자리를 살짝 들어가게
      for (const sx of [-1, 1]) {
        const d2 = (dx - sx * 0.38) ** 2 + (dy - 0.08) ** 2;
        z += 0.006 * Math.exp(-d2 / 0.02) * front;
      }
      p.setXYZ(i, x, y, z);
    }
    sk.computeVertexNormals();
    head.add(new THREE.Mesh(L.clay ? lumpify(sk, 0.0015, 7) : sk, skin));
    // 코: 콧대·코끝·콧방울
    const nose = mergeGeometries([
      // 콧대: 이마에서 코끝으로 좁고 길게, 코끝은 콧대와 이어진 한 덩이
      new THREE.SphereGeometry(1, 14, 12).scale(0.0085, 0.024, 0.011).rotateX(-0.38).translate(0, -0.011, -0.083),
      new THREE.SphereGeometry(0.0082, 12, 10).scale(1.05, 0.8, 0.85).translate(0, -0.027, -0.0905),
      new THREE.SphereGeometry(0.0055, 10, 8).scale(1, 0.75, 0.9).translate(-0.0085, -0.029, -0.085),
      new THREE.SphereGeometry(0.0055, 10, 8).scale(1, 0.75, 0.9).translate(0.0085, -0.029, -0.085),
    ])!;
    head.add(new THREE.Mesh(nose, skin));
    // 귀(긴 머리에 가려지면 짓지 않는다)
    for (const sx of L.hairStyle === 'bob' || L.hairStyle === 'long-cap' ? [] : [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 10).scale(0.009, 0.028, 0.017), skin);
      ear.position.set(sx * 0.08, -0.005, 0.004);
      ear.rotation.y = sx * 0.3;
      head.add(ear);
    }
    // 눈
    const white = m.get('#f3eee6', 'eye'),
      iris = m.get(L.clay ? '#1c120c' : '#4a3020', 'eye'),
      pupil = m.get('#050404', 'eye');
    const lidMat = skin;
    const lash = m.get(L.clay ? '#140d0a' : '#1b120e', 'plain');
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(sx * 0.03, 0.012, -0.0685);
      head.add(eye);
      const r = L.clay ? 0.0128 : 0.0112;
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), white));
      const ir = new THREE.Mesh(new THREE.CircleGeometry(r * 0.55, 20), iris);
      ir.position.z = -r * 0.985;
      ir.rotation.y = Math.PI;
      eye.add(ir);
      const pu = new THREE.Mesh(new THREE.CircleGeometry(r * 0.25, 16), pupil);
      pu.position.z = -r * 0.99;
      pu.rotation.y = Math.PI;
      eye.add(pu);
      const hl = new THREE.Mesh(new THREE.CircleGeometry(r * 0.1, 8), m.get('#ffffff', 'glow'));
      hl.position.set(r * 0.2, r * 0.22, -r * 1.0);
      hl.rotation.y = Math.PI;
      eye.add(hl);
      // 윗눈꺼풀(반구 껍질)과 속눈썹: rotation.x로 여닫는다
      const lid = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
      (shell.material as THREE.Material).side = THREE.DoubleSide;
      lid.add(shell);
      const lashes = new THREE.Mesh(new THREE.TorusGeometry(r * 1.13, r * 0.09, 4, 16, Math.PI).rotateX(-Math.PI / 2), lash);
      lid.add(lashes);
      eye.add(lid);
      this.lids.push(lid);
      // 아랫눈꺼풀
      const low = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 16, 6, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), lidMat);
      eye.add(low);
      // 눈썹
      const brow = new THREE.CatmullRomCurve3([V(sx * 0.012, 0.033, -0.083), V(sx * 0.03, 0.039, -0.081), V(sx * 0.049, 0.034, -0.07)]);
      head.add(new THREE.Mesh(new THREE.TubeGeometry(brow, 10, L.clay ? 0.0035 : 0.0024, 5), m.get(L.hair, 'hair')));
    }
    // 입술
    const lip = m.get(L.lip, 'skin');
    const upperLip = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8).scale(0.017, 0.0036, 0.006), lip);
    upperLip.position.set(0, -0.054, -0.0805);
    head.add(upperLip);
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8).scale(0.0145, 0.0044, 0.0065), lip);
    lowerLip.position.set(0, -0.0615, -0.0785);
    head.add(lowerLip);
    // 뺨 홍조(얇은 판, 곱하기 대신 옅은 붉은 판)
    if (!L.clay) {
      const blushMat = new THREE.MeshBasicMaterial({ color: '#e07a70', transparent: true, opacity: 0.12, depthWrite: false });
      for (const sx of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.CircleGeometry(0.016, 14), blushMat);
        b.position.set(sx * 0.046, -0.02, -0.077);
        b.rotation.y = Math.PI + sx * 0.5;
        head.add(b);
      }
    }
  }

  // ── 머리카락 ─────────────────────────────────
  private buildHair(head: THREE.Group, high: boolean) {
    const L = this.look;
    const mat = this.mats.get(L.hair, 'hair');
    const seg = high ? 36 : 22;
    /** 머리카락 덮개: 가로(둘레)마다 머리선 높이에서 정수리까지 줄을 놓아, 가장자리가 머리선을 그대로 따른다.
     *  가장자리는 두피에 붙고(뿌리) 안쪽으로 갈수록 부푼다. fall이면 귀 아래로 곧게 늘어진다 */
    const shell = (o: { grow: number; hairline: number; back: number; side: number; puff?: number; part?: number; fall?: boolean }) => {
      const NA = seg * 2,
        NE = Math.round(seg * 0.9);
      const pos: number[] = [],
        idx: number[] = [];
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2;
        const ca = Math.cos(a);
        // 앞(얼굴)은 머리선, 옆은 귀, 뒤는 목덜미까지
        const lim = o.side + (o.hairline - o.side) * ss(ca, 0.3, 0.72) + (o.back - o.side) * ss(-ca, 0.1, 0.8);
        const e0 = Math.asin(clamp(lim, -0.99, 0.99));
        for (let j = 0; j <= NE; j++) {
          const v = j / NE;
          const e = e0 + (Math.PI / 2 - e0) * v;
          const dx = Math.cos(e) * Math.sin(a),
            dy = Math.sin(e),
            dz = -Math.cos(e) * ca;
          const root = ss(v, 0, 0.14);
          const full = (o.grow + (o.puff ?? 0) * Math.max(0, dy) + (o.part ? o.part * Math.max(0, -dx) * ss(dy, 0.3, 0.9) : 0)) * (0.3 + 0.7 * root);
          const k = 1.005 + full;
          let x = dx * 0.079 * k,
            z = dz * 0.094 * k;
          const y = dy * (dy > 0 ? 0.104 : 0.118) * k;
          if (o.fall && dy < 0) {
            // 구에서 곧은 자락으로 이어지게 섞는다(귀 높이에서 꺾이지 않게)
            const hr = Math.hypot(dx, dz) || 1;
            const f = k * (1 + 0.1 * -dy);
            const w = ss(-dy, 0, 0.45);
            x += ((dx / hr) * 0.079 * f - x) * w;
            z += ((dz / hr) * 0.094 * f - z) * w;
          }
          pos.push(x, y, z);
        }
      }
      for (let i = 0; i < NA; i++)
        for (let j = 0; j < NE; j++) {
          const a = i * (NE + 1) + j,
            b = (i + 1) * (NE + 1) + j;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const parts: THREE.BufferGeometry[] = [];
    if (L.hairStyle === 'bun') {
      parts.push(shell({ grow: 0.1, hairline: 0.5, back: -0.55, side: 0.05, puff: 0.04, part: 0.04 }));
      parts.push(new THREE.SphereGeometry(0.045, 16, 12).scale(1, 0.85, 0.9).translate(0, 0.02, 0.1));
      // 옆으로 흘러내린 잔머리
      parts.push(new THREE.CapsuleGeometry(0.004, 0.05, 2, 6).rotateZ(0.2).translate(-0.072, -0.02, -0.03));
    } else if (L.hairStyle === 'bob') {
      parts.push(shell({ grow: 0.16, hairline: 0.42, back: -0.9, side: -0.75, puff: 0.06, part: 0.08, fall: true }));
      // 앞머리: 이마를 비스듬히
      parts.push(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.07, 0.035, 0.04).rotateZ(-0.3).translate(0.01, 0.07, -0.072));
    } else if (L.hairStyle === 'short') {
      parts.push(shell({ grow: 0.09, hairline: 0.55, back: -0.45, side: 0.15, puff: 0.08, part: 0.06 }));
    } else {
      // 르네상스: 어깨까지 오는 곧은 머리 위에 베레
      parts.push(shell({ grow: 0.08, hairline: 0.55, back: -1.0, side: -0.8, puff: 0.02, fall: true }));
    }
    const g = mergeVertices(mergeGeometries(parts.map((x) => { x.deleteAttribute('uv'); x.deleteAttribute('normal'); return x.index ? x.toNonIndexed() : x; }))!, 1e-5);
    g.computeVertexNormals();
    const hair = new THREE.Mesh(L.clay ? lumpify(g, 0.002, 3) : g, mat);
    (mat as THREE.Material).side = THREE.DoubleSide;
    hair.castShadow = true;
    head.add(hair);
    if (L.cap) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.088, 0.03, seg).translate(0, 0.012, 0), this.mats.get(L.cap, 'velvet'));
      cap.position.set(0, 0.095, 0.0);
      cap.rotation.set(0.12, 0, -0.18);
      const brimTop = new THREE.Mesh(new THREE.SphereGeometry(0.106, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1), this.mats.get(L.cap, 'velvet'));
      brimTop.position.y = 0.025;
      cap.add(brimTop);
      head.add(cap);
    }
  }

  // ── 손 ───────────────────────────────────────
  private buildHand(side: 1 | -1, skin: THREE.Material, high: boolean, k: number) {
    const group = new THREE.Group();
    const inner = new THREE.Group(); // 왼손은 x를 뒤집는다
    inner.scale.set(side * k, k, k);
    group.add(inner);
    const sh = (m: THREE.Mesh) => ((m.castShadow = true), m);
    const w = high ? 12 : 8;
    // 손바닥: 손등이 위, 앞(-z)으로 넓어진다
    const palm = new THREE.SphereGeometry(1, w + 4, w).scale(0.043, 0.016, 0.05);
    const pp = palm.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) {
      const z = pp.getZ(i);
      const widen = 1 + 0.18 * ss(-z, 0, 0.05);
      pp.setX(i, pp.getX(i) * widen);
    }
    palm.computeVertexNormals();
    palm.translate(0.002, 0, -0.045);
    inner.add(sh(new THREE.Mesh(palm, skin)));
    // 손목
    inner.add(new THREE.Mesh(new THREE.SphereGeometry(1, w, w).scale(0.03, 0.017, 0.02), skin));
    const fingers: Finger[] = [];
    const seg = (len: number, r: number) => new THREE.CapsuleGeometry(r, len - r * 0.6, 2, w).rotateX(Math.PI / 2).translate(0, 0, -len / 2);
    const nailMat = this.mats.get(new THREE.Color(this.look.skin).lerp(new THREE.Color('#ffe8e0'), 0.45), 'eye');
    // 엄지: 손바닥 안쪽(-x) 아래에서 앞·안으로
    {
      const mcp = new THREE.Group();
      mcp.position.set(-0.034, -0.008, -0.02);
      mcp.rotation.set(-0.35, 0.65, 0.35);
      const pip = new THREE.Group();
      pip.position.z = -0.042;
      const dip = new THREE.Group();
      dip.position.z = -0.03;
      mcp.add(sh(new THREE.Mesh(seg(0.042, 0.011), skin)), pip);
      pip.add(sh(new THREE.Mesh(seg(0.03, 0.0102), skin)), dip);
      const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6).scale(0.0075, 0.003, 0.009), nailMat);
      nail.position.set(0, 0.008, -0.02);
      pip.add(nail);
      inner.add(mcp);
      fingers.push({ mcp, pip, dip });
    }
    for (const [a, b, c, r, x, z] of FINGERS) {
      const mcp = new THREE.Group();
      mcp.position.set(x, 0.002, z);
      const pip = new THREE.Group();
      pip.position.z = -a;
      const dip = new THREE.Group();
      dip.position.z = -b;
      // 손가락 마디 관절의 둥근 마디
      mcp.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, w, 6), skin));
      mcp.add(sh(new THREE.Mesh(seg(a, r), skin)), pip);
      pip.add(sh(new THREE.Mesh(seg(b, r * 0.93), skin)), dip);
      dip.add(sh(new THREE.Mesh(seg(c, r * 0.86), skin)));
      const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6).scale(r * 0.75, r * 0.3, r * 1.0), nailMat);
      nail.position.set(0, r * 0.72, -c * 0.62);
      dip.add(nail);
      inner.add(mcp);
      fingers.push({ mcp, pip, dip });
    }
    return { side, group, fingers };
  }

  private placeLeg(th: THREE.Mesh, sh: THREE.Mesh, foot: THREE.Group, sx: number, press: number) {
    const hip = V(sx * 0.095, HIP_Y - 0.02, -0.02);
    // 발: 왼발은 바닥에 조금 뒤로, 오른발은 페달 위
    const ankle = sx < 0 ? V(-0.15, 0.1, -0.6) : V(0.11, 0.115 - press * 0.012, -0.69);
    const knee = solveKnee(hip, ankle, THIGH, SHIN, sx);
    orient(th, hip, knee);
    orient(sh, knee, ankle);
    foot.position.copy(ankle);
    foot.rotation.x = sx < 0 ? 0.05 : -0.22 - press * 0.12;
    foot.rotation.y = sx * -0.1;
  }

  // ── 매 프레임 ───────────────────────────────────
  /** t: 곡 시각(초). playing이 아니면 손을 무릎 쪽으로 모은다(rest 0…1) */
  update(t: number, dt: number, rest: number, pedal: number) {
    const P = this.piece;
    const lvl = P.level(Math.max(0, t));
    const bar = P.barAt(Math.max(0, t));
    const bt = P.bars[bar],
      bl = (P.bars[bar + 1] ?? bt + 3) - bt;
    const inBar = clamp((t - bt) / bl, 0, 1);

    // 손목 목표(건반 좌표 → 연주자 좌표)
    const o = this.root.position;
    const wr: THREE.Vector3[] = [];
    for (const hand of [0, 1] as const) {
      const gs = this.groups[hand];
      const H = this.hands[hand];
      const side = hand ? 1 : -1;
      let i = lowerBound(gs, t) - 1;
      const g0 = gs[Math.max(0, i)],
        g1 = gs[i + 1];
      let x = g0 ? g0.x : side * 0.16,
        z = g0 ? g0.z : 0.12;
      let lift = 0;
      if (i < 0 && g1) {
        x = g1.x;
        z = g1.z;
      } else if (g1) {
        const gap = g1.t - g0.t;
        const travel = Math.min(0.24, gap * 0.65);
        const k = ss(t, g1.t - travel, g1.t);
        const dist = Math.abs(g1.x - g0.x);
        x = g0.x + (g1.x - g0.x) * k;
        z = g0.z + (g1.z - g0.z) * k;
        // 멀리 옮길 때는 손을 들어 올려 건너간다
        lift = Math.sin(k * Math.PI) * Math.min(0.05, dist * 0.18);
      }
      // 누른 직후 손목이 살짝 가라앉는다
      let dip = 0;
      if (g0 && t >= g0.t) {
        const v = g0.notes.reduce((a, n) => Math.max(a, n.v), 0);
        dip = 0.007 * v * Math.exp(-(t - g0.t) / 0.14);
      }
      // 화음은 손을 조금 높게
      const chord = g0 ? Math.min(3, g0.notes.length) : 1;
      H.smoothX += (x - H.smoothX) * Math.min(1, dt * 22);
      const play = V(H.smoothX - o.x, KEY_Y_REST + 0.098 + lift - dip + chord * 0.004, z + 0.005 - o.z);
      const lap = V(side * 0.11, HIP_Y + 0.1, -0.28);
      const w = play.lerp(lap, rest);
      H.wrist.copy(w);
      wr.push(w);
    }

    // 몸통: 손이 간 쪽으로, 세게 칠수록 앞으로, 프레이즈마다 숨
    const cx = (wr[0].x + wr[1].x) / 2;
    const breathe = Math.sin(((bar % 2) + inBar) * Math.PI) * 0.025;
    const lean = 0.17 + 0.07 * clamp(lvl - 0.5, 0, 0.8) + breathe * (1 - rest) - rest * 0.08;
    this.spine.rotation.set(-lean, cx * 0.35, -cx * 0.22, 'YXZ');
    this.spine.position.x = cx * 0.12;

    // 머리: 건반을 내려다보고, 마디 첫 박에 끄덕
    const nod = Math.exp(-inBar * bl * 3.5) * 0.06 * lvl * (1 - rest);
    const look = (wr[0].x * 0.4 + wr[1].x * 0.6) * 0.9;
    this.headG.rotation.set(-(0.32 - rest * 0.15 + nod) + lean * 0.4, look - cx * 0.35, Math.sin(t * 0.37) * 0.05 - cx * 0.1, 'YXZ');

    // 눈: 여린 곳에서 감고, 아니면 가끔 깜빡
    this.blinkAt -= dt;
    let close = lvl < 0.6 && rest < 0.5 ? 0.85 : 0.25;
    if (this.blinkAt < 0) {
      if (this.blinkAt < -0.13) this.blinkAt = 2 + Math.random() * 3;
      close = 1;
    }
    for (const lid of this.lids) lid.rotation.x = THREE.MathUtils.lerp(0.55, -1.5, close);

    // 팔(IK)과 손
    this.spine.updateMatrixWorld(true);
    this.root.updateMatrixWorld(true);
    const inv = this.root.matrixWorld.clone().invert();
    for (const hand of [0, 1] as const) {
      const H = this.hands[hand];
      const side = H.side;
      const sh = V(side * SH_X, SH_Y, 0.0).applyMatrix4(this.spine.matrixWorld).applyMatrix4(inv);
      const w = H.wrist;
      const pole = V(side * 0.9, -0.5, 0.45);
      const el = solveElbow(sh, w, UPPER, FORE, pole);
      orient(H.upper, sh, el);
      orient(H.fore, el, w);
      if (H.cuff) {
        H.cuff.position.copy(el).lerp(w, 0.93);
        H.cuff.quaternion.setFromUnitVectors(UP, el.clone().sub(w).normalize());
      }
      // 손: 손등이 위, 손가락이 앞(-z). 팔뚝 방향을 조금 따른다
      const fdir = w.clone().sub(el);
      const yaw = Math.atan2(-fdir.x, -fdir.z) * 0.5;
      H.group.position.copy(w);
      H.group.rotation.set(-0.12 + rest * 0.5, yaw, -side * (0.08 + rest * 0.5), 'YXZ');
      this.poseFingers(H, hand, t, rest, yaw);
    }

    // 오른발: 페달
    this.placeLeg(this.rightThigh, this.rightShin, this.rightFoot, 1, pedal);
  }

  private poseFingers(H: Hand, hand: 0 | 1, t: number, rest: number, yaw: number) {
    const side = H.side;
    const P = this.piece;
    // 지금 이 손이 누르고 있거나 곧 누를 음
    const press = [0, 0, 0, 0, 0],
      reach = [0, 0, 0, 0, 0],
      lift = [0, 0, 0, 0, 0];
    const lo = lowerBoundNotes(P.notes, t - 6);
    for (let i = lo; i < P.notes.length; i++) {
      const n = P.notes[i];
      if (n.t > t + 0.2) break;
      if (n.hand !== hand) continue;
      const f = n.finger;
      if (t >= n.t - 0.035 && t <= n.t + n.d + 0.05) {
        const a = ss(t, n.t - 0.035, n.t + 0.005) * (1 - ss(t, n.t + n.d - 0.02, n.t + n.d + 0.05));
        if (a >= press[f]) {
          press[f] = a;
          // 건반 x를 손 좌표로: 손목에서 떨어진 거리(손이 돌아간 만큼 보정)
          const dx = (keyX(n.midi) - this.root.position.x - H.wrist.x) * Math.cos(yaw) * side - TIP[f].x;
          reach[f] = dx;
        }
      } else if (n.t > t && n.t - t < 0.2) {
        lift[f] = Math.max(lift[f], 1 - (n.t - t) / 0.2);
        const dx = (keyX(n.midi) - this.root.position.x - H.wrist.x) * side - TIP[f].x;
        if (press[f] === 0) reach[f] = dx * 0.6;
      }
    }
    for (let f = 0; f < 5; f++) {
      const F = H.fingers[f];
      const p = press[f] * (1 - rest),
        up = lift[f] * (1 - rest) * (1 - press[f]);
      const yawF = clamp(-reach[f] / 0.11, -0.4, 0.4) * (1 - rest);
      if (f === 0) {
        F.mcp.rotation.set(-0.35 - p * 0.3 + up * 0.25, 0.65 + yawF * 0.6, 0.35 - p * 0.2);
        F.pip.rotation.x = -0.25 - p * 0.35 - rest * 0.4;
        continue;
      }
      const curl = rest * 0.35;
      F.mcp.rotation.set(REST[0] - p * 0.13 + up * 0.3 - curl, yawF, 0);
      F.pip.rotation.x = REST[1] - p * 0.08 - curl;
      F.dip.rotation.x = REST[2] + p * 0.12 - curl * 0.5;
    }
  }
}

const KEY_Y_REST = keyY(60);

function lowerBound(gs: { t: number }[], t: number) {
  let lo = 0,
    hi = gs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (gs[m].t <= t) lo = m + 1;
    else hi = m;
  }
  return lo;
}
function lowerBoundNotes(ns: Note[], t: number) {
  let lo = 0,
    hi = ns.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ns[m].t < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** 두 뼈 IK: 팔꿈치 자리(pole 쪽으로 굽는다) */
function solveElbow(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const d = b.clone().sub(a);
  let len = d.length();
  len = clamp(len, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const dir = d.normalize();
  const cosA = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  // 팔이 짧아 닿지 않으면 손목을 당겨 둔다
  if (b.distanceTo(a) > l1 + l2) b.copy(a).addScaledVector(dir, l1 + l2 - 1e-3);
  return a.clone().addScaledVector(dir, l1 * cosA).addScaledVector(perp, l1 * sinA);
}
function solveKnee(hip: THREE.Vector3, ankle: THREE.Vector3, l1: number, l2: number, sx: number) {
  return solveElbow(hip, ankle, l1, l2, V(sx * 0.15, 1, -0.3));
}
/** 막대(원점에서 -y로 뻗은 모양)를 a→b로 */
function orient(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(DOWN, b.clone().sub(a).normalize());
  const len = a.distanceTo(b);
  void len;
}
