// 〈비가 그친 복도〉. 관자놀이에서 목덜미까지 이어진 페이드 위에 짧은 곱슬을 심는다.
// 얼굴과 같은 mm 단면을 쓰며, 머리의 앞쪽은 -Z다.
import * as T from 'three';

const { lerp, smoothstep: ss } = T.MathUtils;
const TAU = Math.PI * 2;

// 높이, 반폭, 이마 깊이, 뒤통수 깊이. 귀 뒤에서는 두상에 밀착하고 위로 갈수록 부풀린다.
const profile = [
  [-62, 54, 89, 47], [-57, 57, 89, 55], [-36, 66, 89, 82],
  [-19, 73, 88, 93], [-7, 77, 89, 97], [12, 78, 89, 97], [28, 78, 89, 96],
  [43, 78, 86, 96], [58, 80, 80, 97], [76, 84, 92, 99],
];

function hairline(c: number) {
  // 반듯한 앞선이 관자놀이에서 짧게 꺾이고, 귀 윗부분을 감싸며 뒤로 낮아진다.
  return 17 + 40 * ss(c, 0.39, 0.68) - 23 * ss(c, 0.02, 0.30) * (1 - ss(c, 0.30, 0.51))
    - 70 * ss(-c, 0.13, 0.86) - 6 * ss(-c, 0.73, 1);
}

// e < 0은 옆머리, e >= 0은 둥근 모서리와 윗면. e = 0에서 두 단면이 정확히 겹친다.
function surface(a: number, e: number) {
  const c = Math.cos(a), s = Math.sin(a);
  let y: number, width: number, front: number, back: number;
  if (e < 0) {
    y = 76 + 60 * e;
    let i = 0;
    while (i < profile.length - 2 && y > profile[i + 1][0]) i++;
    const lo = profile[i], hi = profile[i + 1], t = (y - lo[0]) / (hi[0] - lo[0]);
    width = lerp(lo[1], hi[1], t);
    front = lerp(lo[2], hi[2], t);
    back = lerp(lo[3], hi[3], t);
  } else {
    const r = Math.pow(Math.max(0, Math.cos(e)), 0.9);
    y = 76 + 47 * Math.sin(e) + 2.3 * s * r * Math.sin(e);
    width = 84 * r;
    front = 92 * r;
    back = 99 * r;
  }
  const plane = c * (1 + 0.14 * s * s * ss(c, 0, 0.6) * (1 - ss(y, 40, 92)));
  return new T.Vector3(s * width, y, (back - front - (back + front) * plane) * 0.5);
}

export function corridorHair(
  head: T.Group, high: boolean, out: T.BufferGeometry[], free: (T.BufferGeometry | T.Material)[],
): void {
  const xyz: number[] = [], rgb: number[] = [], idx: number[] = [];
  const vertex = (v: T.Vector3, c: T.Color) => {
    xyz.push(v.x / 1000, v.y / 1000, v.z / 1000);
    rgb.push(c.r, c.g, c.b);
  };
  const ink = new T.Color('#100c1c'), base = new T.Color('#241d36');
  const plum = new T.Color('#503763'), reflected = new T.Color('#385d68'), teal = new T.Color('#70c8c0');
  const skin = new T.Color('#79433b');
  let seed = 407;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 하나의 연속 셸. 아래쪽은 짧게 깎은 모발 사이로 두피의 따뜻한 색이 비친다.
  const na = high ? 64 : 48, side = high ? 12 : 9, top = high ? 10 : 7, rows = side + top;
  for (let i = 0; i < na; i++) {
    const a = i / na * TAU, c = Math.cos(a), start = hairline(c);
    for (let j = 0; j <= rows; j++) {
      const e = j < side ? (start - 76) * (1 - j / side) / 60 : (j - side) / top * TAU / 4;
      const v = surface(a, e);
      const fade = ss(v.y - start, 0, lerp(39, 8, ss(c, 0.35, 0.77)));
      const color = skin.clone().lerp(base, 0.25 + 0.75 * fade).lerp(ink, ss(v.y, 23, 69));
      vertex(v, color);
      if (j === rows) continue;
      const l = i * (rows + 1) + j, r = ((i + 1) % na) * (rows + 1) + j;
      idx.push(l, l + 1, r);
      if (j < rows - 1) idx.push(r, l + 1, r + 1);
    }
  }
  const hull = idx.slice();

  // 페이드의 잔털은 삼각형 한 개씩만 사용한다. 귀 위와 뒷목에 남은 짧은 결이다.
  for (let i = 0; i < (high ? 680 : 360); i++) {
    const a = TAU * random(), c = Math.cos(a);
    if (c > 0.66) continue;
    const y = hairline(c) + 1 + random() * 35;
    if (y > 55) continue;
    const v = surface(a, (y - 76) / 60);
    v.x += 0.54 * Math.sin(a);
    v.z -= 0.54 * c;
    const k = xyz.length / 3, s = 0.38 + 0.48 * random(), f = Math.sin(a);
    const tone = random() < 0.8 ? ink : plum;
    vertex(v.clone().add(new T.Vector3(-s*c, 0, -s*f)), tone);
    vertex(v.clone().add(new T.Vector3(s*c, 0, s*f)), tone);
    vertex(v.clone().add(new T.Vector3(-s*c, s * 2.7, -s*f)), tone);
    idx.push(k, k + 2, k + 1);
  }

  // 굵기와 꼬임이 서로 다른 짧은 모발을 겹쳐 심는다. 윗단을 비틀어 중심에서 벗어난 끝으로 모은다.
  const curl = (a: number, e: number, radius: number) => {
    const root = surface(a, e);
    const across = surface(a + 0.008, e).sub(surface(a - 0.008, e)).normalize();
    const up = surface(a, e + 0.008).sub(surface(a, e - 0.008)).normalize();
    const normal = up.clone().cross(across).normalize();
    up.crossVectors(across, normal).normalize();
    const on = (x: number, y: number, h: number) =>
      root.clone().addScaledVector(across, x).addScaledVector(up, y).addScaledVector(normal, h);
    const start = xyz.length / 3, first = idx.length;
    const phase = TAU * random(), lean = random() - 0.5;
    const height = radius * (0.56 + 0.36 * random());
    const sides = high ? 7 : 6;
    const shine = ss(0.58 * normal.x + 0.76 * normal.y - 0.28 * normal.z, 0.55, 0.98);
    const rim = ss(-normal.x - normal.z * 0.32, 0.56, 1);
    const tip = base.clone().lerp(plum, 0.21 + 0.45 * random() + 0.27 * rim)
      .lerp(reflected, shine * (0.37 + 0.52 * random()));
    for (let ring = 0; ring < 2; ring++) {
      for (let j = 0; j < sides; j++) {
        const angle = phase + TAU * j / sides + 0.32 * ring;
        const u = Math.cos(angle), v = Math.sin(angle);
        const r = radius * (ring ? 0.62 + 0.22 * random() : 1.05);
        const h = ring ? height * (0.43 + 0.39 * random()) : -2;
        const position = on(u * r + lean * h, v * r * 0.87, h);
        const color = ring ? base.clone().lerp(tip, ss(v + 0.28 * u, -0.6, 0.92)) : ink;
        vertex(position, color);
      }
    }
    const center = start + sides * 2;
    vertex(on(lean * height, 0, height), tip);
    for (let j = 0; j < sides; j++) {
      const b = start + j, d = start + (j + 1) % sides;
      idx.push(b, b + sides, d, d, b + sides, d + sides, b + sides, center, d + sides);
    }
    // 그림자와 먹선에는 실루엣을 만드는 큰 다발만 보낸다.
    if (height > 0.81 * radius) for (let i = first; i < idx.length; i++) hull.push(idx[i]);

    // 컬 위쪽을 따라 가늘어지는 반원. 가까운 카메라에서만 읽히는 청록빛과 먹색의 붓결.
    const highlight = random() < 0.52 * shine + 0.15 * rim;
    if (!highlight && random() < 0.43) return;
    const color = highlight ? tip.clone().lerp(teal, 0.24 + 0.36 * random()) : ink;
    const sweep = 2.7 + 1.65 * random(), turn = phase + random();
    const n = high ? 7 : 5;
    for (let i = 0; i <= n; i++) {
      const t = i / n, b = turn + sweep * t, width = Math.sin(Math.PI * t) * 0.075;
      const k = xyz.length / 3;
      for (const sign of [-1, 1]) {
        if ((i === 0 && sign === -1) || (i === n && sign === 1)) continue;
        const dist = radius * (0.58 - t * 0.31 + sign * width);
        vertex(on(lean * height + dist * Math.cos(b), dist * Math.sin(b) * 0.86, height + 0.48 - dist * 0.37), color);
      }
      if (i > 1) idx.push(k - 2, k, k - 1);
      if (i > 0 && i < n) idx.push(k - 1, k, k + 1);
    }
  };

  const bands = high ? 10 : 8;
  for (let row = -Math.ceil(bands * 0.65); row < bands; row++) {
    const angle = (row + 0.5) * TAU / (4 * bands);
    const count = Math.max(4, Math.round((high ? 47 : 34) * Math.cos(Math.max(0, angle))));
    const offset = random();
    for (let j = 0; j < count; j++) {
      const a = TAU * (j + offset + 0.53 * random()) / count, c = Math.cos(a);
      const e = angle + 0.094 * (random() - 0.5);
      const low = 30 + 34 * ss(c, 0.2, 0.83) - 15 * ss(-c, 0.12, 0.9);
      const border = 76 + 60 * e - low;
      if (border < -3) continue;
      const scale = 0.55 + 0.45 * ss(border, -3, 18);
      curl(a, e, (high ? 10.6 : 13.5) * scale * (0.76 + 0.43 * random()));
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  for (let i = 0; i < na; i++) g.attributes.normal.setXYZ(i * (rows + 1) + rows, 0, 1, 0);
  g.setIndex(hull);
  out.push(g.toNonIndexed().deleteAttribute('color'));
  g.setIndex(idx);
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const mesh = new T.Mesh(g, mat);
  mesh.name = 'hair';
  mesh.userData.noShadow = true;
  head.add(mesh);
  free.push(g, mat);
}
