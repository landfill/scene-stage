// 52번가 카드룸 인물. 두 거리에서 머리와 관절 위치를 공유하고 멀리서는 작은 장식을 뺀다. 정적인 천 주름·솔기는 같이 움직이는 관절마다 한 메시로 묶는다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crouchedPose, shoeGeometries } from './figure';

type Point = [number, number, number];
const vec = (p: Point) => new THREE.Vector3(...p);
const down = new THREE.Vector3(0, -1, 0);
const suit = '#34425b',
  lapel = '#586882',
  fold = '#45536d',
  seam = '#253047';
const skin = '#cb977b',
  fingers = '#efbd98',
  nails = '#e9bdab';
const ivory = '#f2e4cb',
  red = '#c84249';

class PaintedParts {
  private pieces: THREE.BufferGeometry[] = [];

  constructor(readonly detailed = true) {}

  add(color: string, geometry: THREE.BufferGeometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    const rgb = new THREE.Color(color);
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.pieces.push(g);
  }

  oval(color: string, center: Point, radii: Point, tilt = 0) {
    this.add(
      color,
      new THREE.SphereGeometry(1, this.detailed ? 14 : 6, this.detailed ? 10 : 4)
        .scale(...radii)
        .rotateZ(tilt)
        .translate(...center),
    );
  }

  panel(color: string, ...corners: Point[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    const triangles = [];
    for (let i = 2; i < corners.length; i++) triangles.push(0, i - 1, i);
    geo.setIndex(triangles);
    geo.computeVertexNormals();
    this.add(color, geo);
  }

  line(color: string, radius: number, ...points: Point[]) {
    const path = new THREE.CatmullRomCurve3(points.map(vec));
    this.add(color, new THREE.TubeGeometry(path, this.detailed ? points.length * 3 : 2, radius, this.detailed ? 6 : 4, false));
  }

  mount(parent: THREE.Object3D, material: THREE.Material) {
    const mesh = new THREE.Mesh(mergeGeometries(this.pieces)!, material);
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.pieces = [];
    return mesh;
  }
}

/** 비스듬히 잡힌 주름을 따라 반지름과 단의 높이가 달라지는 소매·바짓단. u는 관절 사이 거리의 비율이다. */
function tailoredLimb(parts: PaintedParts, start: THREE.Vector3, end: THREE.Vector3, rings: [number, number][], color: string) {
  const length = start.distanceTo(end);
  // 원거리에서는 소매와 바지의 끝단과 관절만 남긴다.
  const profile: [number, number][] = parts.detailed || rings.length <= 4 ? rings :
    [[rings[0][0], 0.005], rings[1], rings.at(-2)!, rings.at(-1)!];
  const geo = new THREE.LatheGeometry(profile.map(([u, r]) => new THREE.Vector2(r, -u * length)).reverse(), parts.detailed ? 18 : 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const u = -y / length,
      angle = Math.atan2(x, z);
    const tilt = 0.011 * Math.sin(angle + u * 7) * Math.sin(Math.PI * THREE.MathUtils.clamp(u, 0, 1));
    pos.setXYZ(i, x, y + tilt, z * 0.95);
  }
  geo.computeVertexNormals();
  const q = new THREE.Quaternion().setFromUnitVectors(down, end.clone().sub(start).normalize());
  parts.add(color, geo.applyQuaternion(q).translate(start.x, start.y, start.z));
}

function jacket(parts: PaintedParts) {
  const profile = [
    [-0.09, 0.12],
    [-0.068, 0.175],
    [0.011, 0.177],
    [0.16, 0.162],
    [0.31, 0.179],
    [0.405, 0.197],
    [0.443, 0.185],
    [0.487, 0.143],
    [0.516, 0.066],
  ];
  parts.add(
    suit,
    new THREE.LatheGeometry(
      profile.map(([y, r]) => new THREE.Vector2(r, y)),
      parts.detailed ? 32 : 10,
    ).scale(1, 1, parts.detailed ? 0.64 : 0.56),
  );
  // 평면 재단 조각을 몸통 단면에 맞춰 구부린다. 긴 라펠·셔츠가 볼록한 가슴 속으로 파묻히지 않게 나눈다.
  const front = (x: number, y: number) => {
    const i = profile.findIndex(([height]) => height >= y);
    const upper = i < 0 ? profile.length - 1 : Math.max(1, i);
    const [y0, r0] = profile[upper - 1];
    const [y1, r1] = profile[upper];
    const r = THREE.MathUtils.lerp(r0, r1, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
    return -0.64 * Math.sqrt(Math.max(0.00005, r * r - x * x));
  };
  const drape = (color: string, lift: number, ...outline: [number, number][]) => {
    const vertices: number[] = [];
    for (let i = 1; i < outline.length - 1; i++) {
      const [a, b, c] = [outline[0], outline[i], outline[i + 1]];
      const point = (u: number, v: number) => {
        const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
          y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
        return [x, y, front(x, y) - lift];
      };
      const n = parts.detailed ? 6 : 3;
      for (let row = 0; row < n; row++)
        for (let col = 0; col < n - row; col++) {
          vertices.push(...point(row / n, col / n), ...point((row + 1) / n, col / n), ...point(row / n, (col + 1) / n));
          if (row + col + 1 < n)
            vertices.push(...point((row + 1) / n, col / n), ...point((row + 1) / n, (col + 1) / n), ...point(row / n, (col + 1) / n));
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    parts.add(color, g);
  };
  // 고개를 기울여도 셔츠 깃 안쪽이 비지 않게 한다.
  parts.add(skin, new THREE.CylinderGeometry(0.045, 0.062, 0.059, 12).scale(1, 1, 0.84).translate(0, 0.515, -0.01));
  // 벌어진 셔츠 사이의 살갗, 접힌 깃의 안쪽 그늘.
  drape('#f1e5cb', 0.006, [-0.063, 0.516], [0.063, 0.516], [0.086, 0.485], [0.07, 0.359], [0.014, 0.17], [-0.067, 0.36]);
  drape(skin, 0.009, [-0.048, 0.516], [0.047, 0.516], [0.014, 0.417]);
  for (const s of [-1, 1]) {
    const point = (x: number, y: number): [number, number] => [s * x, y];
    const top = (x: number, y: number, lift: number): Point => [s * x, y, front(x, y) - lift];
    drape(lapel, 0.009, point(0.065, 0.512), point(0.154, 0.45), point(0.132, 0.434), point(0.096, 0.443), point(0.067, 0.4));
    drape('#627491', 0.01, point(0.093, 0.444), point(0.145, 0.423), point(0.013, 0.185), point(0.042, 0.353));
    if (parts.detailed) parts.line('#737f91', 0.0018, top(0.13, 0.402, 0.012), top(0.084, 0.325, 0.012), top(0.012, 0.185, 0.012));
    drape('#b7b0ac', 0.014, point(0.061, 0.5), point(0.084, 0.482), point(0.046, 0.4), point(0.015, 0.451));
    drape(ivory, 0.018, point(0.044, 0.507), point(0.073, 0.493), point(0.047, 0.409), point(0.014, 0.45));
    if (!parts.detailed) continue;
    drape(fold, 0.008, point(0.082, 0.131), point(0.146, 0.143), point(0.14, 0.122), point(0.082, 0.111));
    parts.line(seam, 0.002, top(0.079, 0.11, 0.012), top(0.11, 0.112, 0.012), top(0.141, 0.12, 0.012));
    drape(fold, 0.008, point(0.164, 0.187), point(0.087, 0.162), point(0.158, 0.177));
    drape('#42506a', 0.004, point(0.149, 0.039), point(0.091, 0.06), point(0.139, 0.046));
  }
  if (!parts.detailed) {
    parts.panel(red, [-0.029, 0.427, -0.14], [0.011, 0.427, -0.14], [0.061, 0.15, -0.167], [0.016, 0.15, -0.167]);
    return;
  }
  parts.line('#8b91a2', 0.003, [0.09, 0.364, -0.105], [0.121, 0.367, -0.09], [0.155, 0.373, -0.067]);
  for (const y of [0.14, 0.067]) {
    parts.oval('#252633', [0.018, y, -0.113], [0.01, 0.01, 0.004]);
    parts.oval('#a08f7b', [0.016, y + 0.002, -0.117], [0.003, 0.002, 0.0015]);
  }

  // 넥타이의 좁은 뒷자락과 삐딱하게 내려앉은 매듭. 앞자락의 사선은 폭에 맞춰 잘라 가장자리를 넘지 않는다.
  parts.panel('#81303f', [-0.021, 0.408, -0.122], [0.004, 0.405, -0.123], [-0.019, 0.216, -0.148], [-0.034, 0.231, -0.147]);
  parts.line(
    '#922f42',
    0.007,
    [-0.051, 0.476, -0.09],
    [-0.04, 0.452, -0.118],
    [-0.013, 0.429, -0.127],
    [0.026, 0.441, -0.117],
    [0.055, 0.476, -0.082],
  );
  parts.oval(red, [-0.01, 0.414, -0.132], [0.025, 0.022, 0.012], -0.19);
  const edge = (t: number, side: number): Point => [
    -0.01 + 0.047 * t + side * (0.013 + 0.011 * t),
    0.399 - 0.248 * t,
    -0.138 - 0.031 * Math.sin(t * 1.6),
  ];
  const sections = 8;
  for (let i = 0; i < sections; i++) {
    const a = i / sections,
      b = (i + 1) / sections;
    parts.panel(red, edge(a, -1), edge(a, 1), edge(b, 1), edge(b, -1));
  }
  parts.panel(red, edge(1, -1), edge(1, 1), [0.041, 0.128, -0.167]);
  for (const t of [0.14, 0.34, 0.54, 0.74, 0.94]) {
    const stripe = (u: number, side: number): Point => {
      const p = edge(u, side);
      p[2] -= 0.0015;
      return p;
    };
    parts.panel('#efbc9f', stripe(t, -1), stripe(t - 0.065, 1), stripe(t - 0.038, 1), stripe(t + 0.027, -1));
  }
}

function trousersAndShoes(parts: PaintedParts, pose: ReturnType<typeof crouchedPose>) {
  for (const leg of pose.legs) {
    tailoredLimb(
      parts,
      leg.hip,
      leg.knee,
      [
        [-0.07, 0.057],
        [0.04, 0.088],
        [0.46, 0.082],
        [0.69, 0.076],
        [0.75, 0.082],
        [0.81, 0.071],
        [0.9, 0.079],
        [1, 0.075],
        [1.1, 0.043],
        [1.15, 0.008],
      ],
      suit,
    );
    tailoredLimb(
      parts,
      leg.knee,
      leg.ankle,
      [
        [-0.09, 0.035],
        [0, 0.074],
        [0.1, 0.076],
        [0.16, 0.061],
        [0.21, 0.071],
        [0.27, 0.059],
        [0.53, 0.058],
        [0.78, 0.048],
        [0.84, 0.055],
        [0.89, 0.048],
        [0.96, 0.06],
        [1.02, 0.058],
      ],
      '#34425a',
    );
    if (!parts.detailed) {
      parts.oval(suit, leg.knee.toArray(), [0.076, 0.075, 0.075]);
      const shoe = shoeGeometries(0.08, false);
      parts.add('#302f33', shoe.upper.translate(...leg.ankle.toArray()));
      parts.add('#433a39', shoe.sole.translate(...leg.ankle.toArray()));
      continue;
    }
    const x = leg.knee.x,
      y = leg.knee.y,
      z = leg.knee.z;
    parts.line(fold, 0.0035, [x - 0.045, y + 0.024, z - 0.055], [x - 0.005, y + 0.032, z - 0.069], [x + 0.038, y + 0.028, z - 0.059]);
    const shoe = shoeGeometries(0.08, true);
    // 구두 갑피의 실제 표면 높이를 써서 끈과 닳은 앞코 자국을 가죽 위에 얹는다.
    const upper = new THREE.Mesh(shoe.upper);
    const ray = new THREE.Raycaster();
    const surface = (dx: number, dz: number, lift = 0.0016): Point => {
      ray.set(new THREE.Vector3(dx, 0.18, dz), down);
      const h = ray.intersectObject(upper, false)[0]?.point.y ?? -0.045;
      return [leg.ankle.x + dx, leg.ankle.y + h + lift, leg.ankle.z + dz];
    };
    for (let i = 0; i < 3; i++) {
      const dz = -0.06 - i * 0.015;
      for (const s of [-1, 1]) {
        parts.oval('#77706a', surface(s * 0.024, dz), [0.004, 0.002, 0.004]);
        parts.line('#8f8170', 0.0021, surface(s * 0.024, dz, 0.002), surface(0, dz - 0.006, 0.005), surface(-s * 0.024, dz - 0.017, 0.003));
      }
    }
    parts.line('#706762', 0.0018, surface(-0.037, -0.109), surface(0, -0.122), surface(0.037, -0.109));
    const toe = surface(-0.004, -0.141, 0.0025);
    const scuff = [[-0.026, -0.133], [-0.012, -0.136], [0.009, -0.135], [0.021, -0.144], [0.002, -0.15], [-0.018, -0.146]];
    for (let i = 0; i < scuff.length; i++) {
      const [x, z] = scuff[i], [nextX, nextZ] = scuff[(i + 1) % scuff.length];
      parts.panel('#4b4443', toe, surface(x, z), surface(nextX, nextZ));
    }
    for (let i = 0; i < 4; i++) {
      const dx = -0.022 + i * 0.009,
        dz = -0.142 + (i % 2) * 0.008;
      parts.line(i % 2 ? '#72685e' : '#585351', 0.0015, surface(dx, dz, 0.003), surface(dx + 0.005, dz - 0.003, 0.0035), surface(dx + 0.012, dz - 0.002, 0.003));
    }
    parts.add('#302f33', shoe.upper.translate(...leg.ankle.toArray()));
    parts.add('#433a39', shoe.sole.translate(...leg.ankle.toArray()));
  }
}

// 가까이 가도 이마를 짚는 손과 머리, 말풍선의 기준점이 그대로 이어진다.
function headAndHand(chest: THREE.Group, paint: THREE.MeshStandardMaterial, face: THREE.Mesh, detailed: boolean) {
  face.updateMatrixWorld(true);
  const head = new THREE.Group();
  head.position.set(0, 0.469, -0.024);
  head.rotation.set(0.245, 0.08, -0.09);
  head.updateMatrix();
  head.add(face);
  chest.add(head);

  // 손가락마다 끝마디 중심을 이마 표면에서 손톱 쪽으로 4mm 띄워, 둥근 지문 면이 이마에 닿게 한다.
  const ray = new THREE.Raycaster();
  const skinAt = (x: number, y: number): Point => {
    ray.set(new THREE.Vector3(x, y, -0.27), new THREE.Vector3(0, 0, 1));
    const hit = ray.intersectObject(face, false)[0];
    return [x, y, (hit?.point.z ?? -0.085) - 0.004];
  };
  const hand = new PaintedParts(detailed);
  hand.oval(fingers, [-0.093, 0.19, -0.078], [0.023, 0.048, 0.02], -0.33);
  hand.line(skin, 0.009, [-0.089, 0.185, -0.084], [-0.076, 0.174, -0.095], [-0.071, 0.166, -0.091]);
  for (let i = 0; i < 4; i++) {
    const x = -0.033 - i * 0.014,
      y = 0.235 + Math.sin(i * 1.15) * 0.012 - i * 0.001;
    const tip = skinAt(x, y);
    const base: Point = [-0.077 - i * 0.005, 0.203 + i * 0.007, -0.09 + i * 0.009];
    const mid: Point = [(base[0] + x) / 2, (base[1] + y) / 2 + 0.012, tip[2] - 0.012];
    hand.line(fingers, 0.0069 - i * 0.0006, base, mid, tip);
    if (!detailed) continue;
    hand.oval(fingers, tip, [0.007, 0.006, 0.0057]);
    hand.oval(nails, [tip[0] - 0.003, tip[1] + 0.001, tip[2] - 0.0045], [0.005, 0.004, 0.002], 0.45);
  }
  const rubbingHand = hand.mount(head, paint);
  return { head, rubbingHand };
}

/** 손끝 바깥으로 나온 칩. 옆면의 상아색 조각이 앞뒷면의 띠까지 이어진다. */
function pokerChip(parent: THREE.Object3D, paint: THREE.Material) {
  const coin = new PaintedParts(),
    radius = 0.034,
    half = 0.0045;
  coin.add('#be303e', new THREE.CylinderGeometry(radius, radius, 2 * half, 48).rotateX(Math.PI / 2));
  const at = (angle: number, r: number, z: number): Point => [Math.cos(angle) * r, Math.sin(angle) * r, z];
  for (const s of [-1, 1]) {
    const z = s * (half + 0.0003);
    coin.add('#db4348', new THREE.CircleGeometry(0.026, 40).rotateY(s < 0 ? Math.PI : 0).translate(0, 0, z));
    coin.add('#f8d9aa', new THREE.TorusGeometry(0.0235, 0.0011, 5, 36).translate(0, 0, z));
    coin.panel('#f8d9aa', [0, 0.014, z * 1.12], [0.01, 0, z * 1.12], [0, -0.014, z * 1.12], [-0.01, 0, z * 1.12]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      for (let j = 0; j < 3; j++) {
        const l = a + j * 0.09,
          r = l + 0.09;
        coin.panel(ivory, at(l, 0.027, z), at(r, 0.027, z), at(r, radius, z), at(l, radius, z));
        if (s === 1)
          coin.panel(
            ivory,
            at(l, radius + 0.00015, -z),
            at(r, radius + 0.00015, -z),
            at(r, radius + 0.00015, z),
            at(l, radius + 0.00015, z),
          );
      }
    }
  }
  return coin.mount(parent, paint);
}

function chipHand(parent: THREE.Group, wrist: THREE.Vector3, paint: THREE.Material, detailed: boolean) {
  const root = new THREE.Group();
  root.position.copy(wrist);
  root.rotation.set(0.15, -0.14, -0.1);
  parent.add(root);
  const palm = new PaintedParts(detailed);
  if (!detailed) {
    palm.oval(fingers, [0, -0.042, -0.008], [0.032, 0.059, 0.021]);
    palm.mount(root, paint);
    const coin = new PaintedParts(false);
    coin.add(red, new THREE.CylinderGeometry(0.034, 0.034, 0.009, 10).rotateX(Math.PI / 2));
    coin.add(ivory, new THREE.RingGeometry(0.021, 0.025, 10).translate(0, 0, -0.005));
    const disc = coin.mount(root, paint);
    disc.position.set(0.01, -0.108, -0.028);
    return (roll: number) => disc.rotation.set(0.95 + 0.34 * roll, 0.14 + 0.35 * roll, 0.16 + 0.97 * roll);
  }
  palm.oval(fingers, [0, -0.025, 0], [0.032, 0.039, 0.016]);
  const digits: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    // 검지와 중지는 칩 가장자리 뒤에서 펴고 약지·새끼손가락은 손바닥으로 감는다.
    const x = -0.020 + i * 0.014,
      y = [-0.099, -0.104, -0.085, -0.075][i],
      z = i < 2 ? -0.019 : 0.004;
    const digit = new PaintedParts();
    digit.line(fingers, 0.0078 - i * 0.00065, [x, -0.048, -0.001], [x - 0.003, -0.067, 0.002], [x - 0.002, y, z]);
    digit.oval(fingers, [x - 0.002, y, z], [0.007, 0.007, 0.006]);
    digit.oval(nails, [x - 0.002, y + 0.002, z - 0.0045], [0.004, 0.005, 0.002]);
    digits.push(digit.mount(root, paint));
  }
  const thumb = new PaintedParts();
  thumb.line(skin, 0.0095, [0.025, -0.023, -0.004], [0.039, -0.06, -0.021], [0.035, -0.099, -0.024]);
  thumb.oval(nails, [0.035, -0.096, -0.031], [0.006, 0.009, 0.0025], -0.25);
  const movingThumb = thumb.mount(root, paint);
  palm.mount(root, paint);
  const chip = pokerChip(root, paint);
  return (roll: number) => {
    chip.position.set(0.01 + 0.006 * roll, -0.108 + 0.003 * roll, -0.028);
    chip.rotation.set(0.95 + 0.34 * roll, 0.14 + 0.35 * roll, 0.16 + 0.97 * roll);
    digits[0].rotation.z = 0.055 * roll;
    digits[1].rotation.z = -0.045 * roll;
    movingThumb.rotation.x = 0.05 * roll;
  };
}

export function cardPlayer(paint: THREE.MeshStandardMaterial, face: THREE.Mesh, detailed: boolean) {
  const group = new THREE.Group(),
    chest = new THREE.Group(),
    pose = crouchedPose();
  group.name = detailed ? 'card-player-close' : 'card-player-far';
  group.add(chest);
  chest.position.copy(pose.hip);
  // 골반과 구두는 땅에 두고, 얼굴과 손이 가슴을 따라 함께 숨 쉬도록 한다.
  const legs = new PaintedParts(detailed);
  trousersAndShoes(legs, pose);
  legs.mount(group, paint);
  const body = new PaintedParts(detailed);
  jacket(body);
  let { head, rubbingHand } = headAndHand(chest, paint, face, detailed);
  pose.arms[0].wrist.applyMatrix4(head.matrix);
  for (const { shoulder, elbow, wrist } of pose.arms) {
    tailoredLimb(
      body,
      shoulder,
      elbow,
      [
        [-0.12, 0.017],
        [0, 0.058],
        [0.13, 0.063],
        [0.5, 0.056],
        [0.71, 0.053],
        [0.78, 0.059],
        [0.83, 0.047],
        [0.9, 0.055],
        [1, 0.05],
        [1.09, 0.021],
      ],
      suit,
    );
    tailoredLimb(
      body,
      elbow,
      wrist,
      [
        [-0.1, 0.015],
        [0, 0.054],
        [0.13, 0.059],
        [0.21, 0.046],
        [0.28, 0.052],
        [0.36, 0.044],
        [0.7, 0.041],
        [0.92, 0.045],
        [0.97, 0.043],
      ],
      suit,
    );
    tailoredLimb(
      body,
      elbow,
      wrist,
      [
        [0.966, 0.038],
        [0.99, 0.039],
        [1.015, 0.035],
      ],
      ivory,
    );
  }
  body.mount(chest, paint);
  const rollChip = chipHand(chest, pose.arms[1].wrist, paint, detailed);
  return {
    group,
    get head() { return head; },
    replaceFace(next: THREE.Mesh) {
      // 새 이마의 표면에 맞춰 손끝도 다시 놓는다. 몸과 칩, 재질은 그대로 쓴다.
      chest.remove(head);
      rubbingHand.geometry.dispose();
      ({ head, rubbingHand } = headAndHand(chest, paint, next, detailed));
    },
    update(t: number) {
      chest.rotation.x = -0.32 + 0.014 * Math.sin(t * 1.8);
      rubbingHand.rotation.y = 0.067 * Math.max(0, Math.sin(t * 0.47)) ** 8 * Math.sin(t * 5);
      rollChip(Math.max(0, Math.sin(t * 0.38)) ** 4 * Math.sin(t * 4.2));
    },
  };
}
