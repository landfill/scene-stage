// 52번가 카드룸 인물의 근접 모형. 정적인 천 주름·머리 가닥·솔기는 같이 움직이는 관절마다 한 메시로 묶는다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crouchedPose, headGeometry, shoeGeometries } from './figure';
import { rng } from './layout';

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
      new THREE.SphereGeometry(1, 14, 10)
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
    this.add(color, new THREE.TubeGeometry(path, points.length * 3, radius, 6, false));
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
  const geo = new THREE.LatheGeometry(rings.map(([u, r]) => new THREE.Vector2(r, -u * length)).reverse(), 18);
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
      32,
    ).scale(1, 1, 0.64),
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
      const n = 6;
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
  // 벌어진 셔츠 사이의 살갗, 접힌 깃의 안쪽 그늘.
  drape('#f1e5cb', 0.006, [-0.063, 0.516], [0.063, 0.516], [0.086, 0.485], [0.07, 0.359], [0.014, 0.17], [-0.067, 0.36]);
  drape(skin, 0.009, [-0.048, 0.516], [0.047, 0.516], [0.014, 0.417]);
  for (const s of [-1, 1]) {
    const point = (x: number, y: number): [number, number] => [s * x, y];
    const top = (x: number, y: number, lift: number): Point => [s * x, y, front(x, y) - lift];
    drape(lapel, 0.009, point(0.065, 0.512), point(0.154, 0.45), point(0.132, 0.434), point(0.096, 0.443), point(0.067, 0.4));
    drape('#627491', 0.01, point(0.093, 0.444), point(0.145, 0.423), point(0.013, 0.185), point(0.042, 0.353));
    parts.line('#737f91', 0.0018, top(0.13, 0.402, 0.012), top(0.084, 0.325, 0.012), top(0.012, 0.185, 0.012));
    drape('#b7b0ac', 0.014, point(0.061, 0.5), point(0.084, 0.482), point(0.046, 0.4), point(0.015, 0.451));
    drape(ivory, 0.018, point(0.044, 0.507), point(0.073, 0.493), point(0.047, 0.409), point(0.014, 0.45));
    drape(fold, 0.008, point(0.082, 0.131), point(0.146, 0.143), point(0.14, 0.122), point(0.082, 0.111));
    parts.line(seam, 0.002, top(0.079, 0.11, 0.012), top(0.11, 0.112, 0.012), top(0.141, 0.12, 0.012));
    drape(fold, 0.008, point(0.164, 0.187), point(0.087, 0.162), point(0.158, 0.177));
    drape('#42506a', 0.004, point(0.149, 0.039), point(0.091, 0.06), point(0.139, 0.046));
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

/** 얼굴의 정면 UV 한 칸에 번진 눈두덩·수염 그림자·붓끝으로 가늘어지는 표정선을 그린다. */
function facePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = '#ce9f82';
  ctx.fillRect(0, 0, 256, 256);
  const wash = (x: number, y: number, rx: number, ry: number, ink: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const color = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    color.addColorStop(0, ink);
    color.addColorStop(1, 'transparent');
    ctx.fillStyle = color;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  // 턱의 푸른 그늘, 광대 아래 패인 곳, 인중의 짧은 수염을 서로 다른 방향의 붓질로 겹친다.
  wash(126, 202, 96, 44, 'rgba(76,72,81,.60)');
  wash(128, 166, 26, 9, 'rgba(87,72,71,.43)');
  for (const x of [56, 200]) wash(x, 171, 36, 37, 'rgba(98,82,83,.47)');
  const random = rng(5207);
  ctx.lineCap = 'round';
  for (let i = 0; i < 1250; i++) {
    const x = 19 + random() * 218, y = 134 + random() * 96;
    const u = (x - 128) / 105;
    const upperLip = Math.abs(x - 128) < 27 && Math.abs(y - (165 + Math.abs(u) * 18)) < 4;
    const cheekLine = 185 - 45 * Math.abs(u) ** 1.5;
    if (!upperLip && y < cheekLine + random() * 9) continue;
    if (Math.abs(x - 128) < 29 && y > 173 && y < 191) continue;
    ctx.strokeStyle = random() < 0.55 ? '#5c555b' : '#847069';
    ctx.lineWidth = upperLip ? 1.6 : 1.5 + random() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 3.4 * u, y + 2.8 + random() * 2.6);
    ctx.stroke();
  }
  const stroke = (ink: string, w: number, a: number[], b: number[], c: number[]) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(b[0], b[1], c[0], c[1]);
    ctx.stroke();
  };
  wash(128, 150, 10, 10, 'rgba(166,103,89,.38)');
  for (const s of [-1, 1]) {
    const x = (d: number) => 128 + s * d;
    wash(x(61), 149, 29, 20, 'rgba(133,89,79,.42)');
    wash(x(46), 127, 32, 14, 'rgba(104,77,81,.54)');
    stroke('#9d766a', 2.1, [x(26), 138], [x(43), 143], [x(62), 131]);
    stroke('#987063', 2.1, [x(19), 155], [x(30), 161], [x(31), 175]);
    ctx.fillStyle = '#443235';
    ctx.beginPath();
    ctx.moveTo(x(17), 99);
    ctx.quadraticCurveTo(x(32), 91, x(63), 104);
    ctx.lineTo(x(70), 111);
    ctx.quadraticCurveTo(x(40), 101, x(19), 108);
    ctx.closePath();
    ctx.fill();
    stroke('#5b3b3b', 3.7, [x(21), 126], [x(40), 117], [x(66), 121]);
    stroke('#795151', 2.4, [x(23), 125], [x(44), 121], [x(60), 117]);
    stroke('#af8072', 1.8, [x(27), 133], [x(47), 129], [x(58), 126]);
    stroke('#a67b67', 1.6, [x(10), 102], [x(12), 95], [x(9), 91]);
  }
  stroke('#b78072', 5, [103, 186], [126, 166], [151, 185]);
  stroke('#603e40', 3, [101, 188], [126, 169], [153, 187]);
  stroke('#d3a593', 1.8, [116, 186], [129, 180], [141, 186]);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 머리선을 비스듬하게 나눈 모발 덩어리 위로 굵은 붓자국처럼 끝이 가늘어지는 타래를 겹친다. */
function tousledHair(parts: PaintedParts) {
  const hairline = (a: number) => 1.33 - 0.40 * Math.cos(a) + 0.21 * Math.sin(3 * a + 0.4) + 0.14 * Math.sin(7 * a);
  const scalp = (a: number, t: number, lift = 0): Point => [
    (0.104 + lift) * Math.sin(t) * Math.sin(a),
    0.184 + (0.137 + lift) * Math.cos(t),
    -(0.119 + lift) * Math.sin(t) * Math.cos(a),
  ];
  const cap = new THREE.SphereGeometry(1, 36, 16);
  const pos = cap.attributes.position,
    uv = cap.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const a = (1 - uv.getX(i)) * 2 * Math.PI;
    pos.setXYZ(i, ...scalp(a, hairline(a) * (1 - uv.getY(i))));
  }
  cap.computeVertexNormals();
  parts.add('#28232a', cap);
  const shades = ['#342b32', '#453740', '#302b33', '#403741', '#50434b'];
  const random = rng(2049);
  for (let i = 0; i < 33; i++) {
    const a = (i * 2 * Math.PI) / 33;
    const end = hairline(a) + 0.06 + random() * 0.23;
    const start = 0.18 + random() * 0.53;
    const sweep = 0.13 + random() * 0.52;
    const tip = scalp(a, end);
    const flick = i % 5 === 0 ? 0.027 : 0.006;
    tip[0] += flick * Math.sin(a - 0.7);
    tip[1] += i % 5 === 0 ? 0.018 : -0.009;
    tip[2] -= flick * Math.cos(a - 0.7);
    const rows: Point[][] = [];
    for (let j = 0; j < 6; j++) {
      const u = j / 6,
        t = start + (end - start) * u;
      const angle = a + sweep * (1 - u),
        w = 0.12 * (1 - u * 0.72);
      const left = scalp(angle - w, t, 0.002),
        ridge = scalp(angle, t, 0.003),
        right = scalp(angle + w, t, 0.002);
      ridge[0] += (0.007 + 0.008 * Math.sin(u * Math.PI)) * Math.sin(angle);
      ridge[1] += 0.012 * Math.cos(t);
      ridge[2] -= 0.013 * Math.cos(angle);
      rows.push([left, ridge, right]);
    }
    const shade = shades[i % shades.length];
    for (let j = 1; j < rows.length; j++) {
      const [l, m, r] = rows[j - 1],
        [ll, mm, rr] = rows[j];
      parts.panel(shade, l, ll, mm, m);
      parts.panel('#332d34', m, mm, rr, r);
    }
    const [l, m, r] = rows[rows.length - 1];
    parts.panel(shade, l, tip, m);
    parts.panel('#332d34', m, tip, r);
  }

  // 정수리의 가르마에서 솟아 꺾인 타래와, 관자놀이에서 귀 밖으로 삐져나온 가닥.
  // 각 타래는 굵은 뿌리에서 얇은 끝으로 접히며 머리 외곽에 빈틈을 남긴다.
  const flyaway = (a: number, t: number, width: number, bend: Point, end: Point, color: string) => {
    const root = vec(scalp(a, t, 0.001));
    const curve = new THREE.QuadraticBezierCurve3(root, root.clone().add(vec(bend)), root.clone().add(vec(end)));
    const tangent = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const outward = new THREE.Vector3(Math.sin(a), 0.7, -Math.cos(a)).normalize();
    const section = (u: number) => {
      const p = curve.getPoint(u);
      const w = width * (1 - u) * (1 + 0.4 * Math.sin(Math.PI * u));
      return [
        p.clone().addScaledVector(tangent, -w).toArray(),
        p.clone().addScaledVector(outward, 0.36 * w).toArray(),
        p.clone().addScaledVector(tangent, w).toArray(),
      ];
    };
    let [left, ridge, right] = section(0);
    for (const u of [0.30, 0.60, 0.82]) {
      const [l, m, r] = section(u);
      parts.panel(color, left, l, m, ridge);
      parts.panel('#3d3139', ridge, m, r, right);
      [left, ridge, right] = [l, m, r];
    }
    const tip = curve.v2.toArray();
    parts.panel(color, left, tip, ridge);
    parts.panel('#3d3139', ridge, tip, right);
  };
  flyaway(-0.82, 0.46, 0.018, [-0.012, 0.055, -0.010], [-0.058, 0.027, -0.020], '#594b51');
  flyaway(-0.41, 0.30, 0.016, [-0.007, 0.065, 0.013], [-0.049, 0.065, 0.008], '#605057');
  flyaway(0.64, 0.34, 0.020, [0.012, 0.047, -0.006], [0.056, 0.024, -0.018], '#604f55');
  flyaway(0.88, 0.42, 0.011, [0.021, 0.029, -0.002], [0.045, 0.010, -0.028], '#54444b');
  flyaway(1.38, 0.67, 0.020, [0.030, 0.054, 0.008], [0.070, 0.034, 0.022], '#65555b');
  flyaway(1.70, 1.11, 0.019, [0.027, 0.009, 0.014], [0.067, 0.021, -0.004], '#605056');
  flyaway(1.29, 1.29, 0.009, [0.010, -0.019, -0.016], [0.033, -0.022, -0.025], '#4a3e43');
  flyaway(-1.58, 1.05, 0.019, [-0.033, 0.038, -0.008], [-0.064, 0.037, -0.018], '#635158');
  flyaway(-1.85, 1.42, 0.015, [-0.020, -0.021, 0.009], [-0.048, -0.026, 0.019], '#5e5055');
}

function headAndHand(chest: THREE.Group, paint: THREE.MeshStandardMaterial, faceMaterial: THREE.MeshStandardMaterial) {
  const head = new THREE.Group();
  head.position.set(0, 0.469, -0.024);
  head.rotation.set(0.37, 0.08, -0.09);
  chest.add(head);
  faceMaterial.map = facePaint();
  // 숙인 얼굴을 위에서 볼 때도 턱과 목통이 포개져 뒤의 양복이 보이지 않게 한다.
  const face = new THREE.Mesh(headGeometry(true, 0.13).scale(1.15, 1.1, 1.11), faceMaterial);
  face.receiveShadow = true;
  head.add(face);
  const features = new PaintedParts();
  tousledHair(features);

  for (const side of [-1, 1]) {
    features.oval('#c68c78', [side * 0.093, 0.175, 0.008], [0.016, 0.029, 0.017]);
    features.oval('#95685f', [side * 0.105, 0.179, 0.005], [0.006, 0.015, 0.01]);
  }
  features.mount(head, paint);

  // 손가락마다 끝마디 중심을 이마 표면에서 손톱 쪽으로 4mm 띄워, 둥근 지문 면이 이마에 닿게 한다.
  const ray = new THREE.Raycaster();
  const skinAt = (x: number, y: number): Point => {
    ray.set(new THREE.Vector3(x, y, -0.27), new THREE.Vector3(0, 0, 1));
    const hit = ray.intersectObject(face, false)[0];
    return [x, y, hit.point.z - 0.004];
  };
  const wrist: Point = [-0.104, 0.158, -0.064];
  const hand = new PaintedParts();
  hand.oval(fingers, [-0.093, 0.19, -0.078], [0.023, 0.048, 0.02], -0.33);
  hand.line(skin, 0.009, [-0.089, 0.185, -0.084], [-0.076, 0.174, -0.095], [-0.071, 0.166, -0.091]);
  for (let i = 0; i < 4; i++) {
    const x = -0.033 - i * 0.014,
      y = 0.235 + Math.sin(i * 1.15) * 0.012 - i * 0.001;
    const tip = skinAt(x, y);
    const base: Point = [-0.077 - i * 0.005, 0.203 + i * 0.007, -0.09 + i * 0.009];
    const mid: Point = [(base[0] + x) / 2, (base[1] + y) / 2 + 0.012, tip[2] - 0.012];
    hand.line(fingers, 0.0069 - i * 0.0006, base, mid, tip);
    hand.oval(fingers, tip, [0.007, 0.006, 0.0057]);
    hand.oval(nails, [tip[0] - 0.003, tip[1] + 0.001, tip[2] - 0.0045], [0.005, 0.004, 0.002], 0.45);
  }
  const rubbingHand = hand.mount(head, paint);
  head.updateMatrix();
  return { head, rubbingHand, wrist: vec(wrist).applyMatrix4(head.matrix) };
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

function chipHand(parent: THREE.Group, wrist: THREE.Vector3, paint: THREE.Material) {
  const root = new THREE.Group();
  root.position.copy(wrist);
  root.rotation.set(0.15, -0.14, -0.1);
  parent.add(root);
  const palm = new PaintedParts();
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

export function detailedCardPlayer(paint: THREE.MeshStandardMaterial, faceMaterial: THREE.MeshStandardMaterial) {
  const group = new THREE.Group(),
    chest = new THREE.Group(),
    pose = crouchedPose();
  group.name = 'card-player-close';
  group.add(chest);
  chest.position.copy(pose.hip);
  // 골반과 구두는 땅에 두고, 얼굴과 손이 가슴을 따라 함께 숨 쉬도록 한다.
  const legs = new PaintedParts();
  trousersAndShoes(legs, pose);
  legs.mount(group, paint);
  const body = new PaintedParts();
  jacket(body);
  const { head, rubbingHand, wrist } = headAndHand(chest, paint, faceMaterial);
  const chipWrist = new THREE.Vector3(0.16, 0.17, -0.34);
  for (const [i, arm] of pose.arms.entries()) {
    const end = i === 0 ? wrist : chipWrist;
    const elbow = i === 0 ? new THREE.Vector3(-0.222, 0.3, -0.165) : arm.elbow;
    tailoredLimb(
      body,
      arm.shoulder,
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
      end,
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
      end,
      [
        [0.966, 0.038],
        [0.99, 0.039],
        [1.015, 0.035],
      ],
      ivory,
    );
  }
  body.mount(chest, paint);
  const rollChip = chipHand(chest, chipWrist, paint);
  return {
    group,
    head,
    update(t: number) {
      chest.rotation.x = -0.32 + 0.014 * Math.sin(t * 1.8);
      rubbingHand.rotation.y = 0.067 * Math.max(0, Math.sin(t * 0.47)) ** 8 * Math.sin(t * 5);
      rollChip(Math.max(0, Math.sin(t * 0.38)) ** 4 * Math.sin(t * 4.2));
    },
  };
}
