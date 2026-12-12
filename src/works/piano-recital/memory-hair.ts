// 〈기억의 거리〉. 두상과 같은 좌표계에서 펜촉의 끝까지 입체로 빚는다.
// 곡선의 제어점과 단면 치수는 mm. 버퍼로 옮기는 한 곳에서만 m로 바꾼다.
import * as THREE from 'three';

type Point = [number, number, number];
const ss = THREE.MathUtils.smoothstep;
const PI = Math.PI;

export function memoryHair(
  head: THREE.Group, high: boolean, outline: THREE.BufferGeometry[],
  disposables: (THREE.BufferGeometry | THREE.Material)[], variant: number,
): void {
  const reverse = variant === 1, loose = variant === 2;
  const ink = new THREE.Color('#0b0913');
  const shadow = new THREE.Color(reverse ? '#1b1321' : loose ? '#101429' : '#14101d');
  const main = new THREE.Color(reverse ? '#512e31' : loose ? '#263051' : '#352330');
  const sheen = new THREE.Color(reverse ? '#a06150' : loose ? '#7b70a8' : '#755e90');
  const light = new THREE.Color(reverse ? '#ffc98d' : loose ? '#e7a6d5' : '#f19f86');
  const p: number[] = [], c: number[] = [], index: number[] = [];
  const vertex = (v: THREE.Vector3, color: THREE.Color) => {
    p.push(v.x / 1000, v.y / 1000, v.z / 1000);
    c.push(color.r, color.g, color.b);
  };
  // 양 관자놀이와 귀를 드러내고 목덜미에서는 낮아지는 두피 덮개.
  const seg = high ? 14 : 11, na = seg * 2, ne = Math.round(seg * 0.9);
  for (let i = 0; i < na; i++) {
    const a = 2 * PI * i / na, ca = Math.cos(a), sa = Math.sin(a);
    const hairline = 0.11 + 0.48 * ss(ca, 0.24, 0.75) - 0.59 * ss(-ca, 0.05, 0.95);
    const start = Math.asin(hairline);
    for (let j = 0; j <= ne; j++) {
      const e = THREE.MathUtils.lerp(start, PI / 2, j / ne);
      const y = Math.sin(e), r = Math.cos(e);
      const size = 1.022 + ss(j / ne, 0, 0.34) * (0.065 + 0.067 * Math.max(0, y));
      const nape = 1 - 0.32 * ss(-y, 0.1, 0.55);
      vertex(new THREE.Vector3(77 * sa * r, (y < 0 ? 120 : 103) * y, -94 * ca * r * nape).multiplyScalar(size),
        ink.clone().lerp(shadow, ss(y, -0.05, 0.88)));
      if (j < ne) {
        const l = i * (ne + 1) + j, h = ((i + 1) % na) * (ne + 1) + j;
        index.push(l, l + 1, h, h, l + 1, h + 1);
      }
    }
  }

  // 웨이브의 바깥쪽을 향한 타원 단면. 굵은 덩어리와 낱가닥 모두 끝에서 한 점으로 모인다.
  // 가르마를 넘겨도 단면을 다시 계산하므로 법선과 외곽선의 방향은 바뀌지 않는다.
  // 바깥 덩어리만 별도로 보관해 가는 펜선과 낱가닥을 외곽선과 그림자에 다시 그리지 않는다.
  const hull = index.slice();
  let serial = 0;
  const lock = (w: number, d: number, shine: number, ...points: Point[]) => {
    const id = serial++;
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => {
      const lift = ss(y, 42, 110);
      const front = ss(-z, 50, 94);
      if (reverse) {
        x = -x + 9 * lift;
        y += 8 * lift + front * (6 - 10 * ss(y, 30, 71));
      } else if (loose) {
        x += front * (12 * lift - 5 * (1 - lift));
        y -= 5 * lift + front * ((8 + 2 * Math.sin(id)) * ss(y, 27, 66) - 4);
        z -= front * 4;
      }
      return new THREE.Vector3(x, y, z);
    }));
    const rings = (high ? (shine ? 4 : 3) : 2) * (points.length - 1);
    const sides = w > 6 ? (high && shine ? 12 : 8) : (high ? 6 : 4);
    const first = index.length;
    const base = p.length / 3;
    const tint = main.clone().lerp(sheen, 0.05 * (1 + Math.sin(2.7 * id)));
    const rows: { pos: THREE.Vector3; across: THREE.Vector3; normal: THREE.Vector3; swell: number }[] = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const pos = curve.getPoint(t), travel = curve.getTangent(t);
      const across = travel.clone().cross(pos).normalize();
      if (i && across.dot(rows[i - 1].across) < 0) across.negate();
      const normal = across.clone().cross(travel).normalize();
      const swell = Math.pow(Math.sin(PI * Math.pow(t, 0.76)), 0.74 + 0.36 * ss(t, 0.65, 1)) * (1 - 0.22 * t);
      rows.push({ pos, across, normal, swell });
      const exposure = 0.42 + 0.58 * ss(pos.y, 15, 102);
      for (let j = 0; j < sides; j++) {
        const theta = 2 * PI * j / sides, x = Math.cos(theta), y = Math.sin(theta);
        const v = pos.clone().addScaledVector(across, w * x * swell).addScaledVector(normal, d * y * swell);
        const color = ink.clone().lerp(shadow, ss(y, -0.2, 0.43));
        color.lerp(tint, ss(y, 0.48, 0.83) * exposure * ss(swell, 0, 0.58));
        if (shine) color.lerp(sheen, 0.32 * ss(y - 0.23 * x, 0.83, 1) * ss(swell, 0.4, 0.9));
        vertex(v, color);
        if (i) {
          const a = base + (i - 1) * sides + j, b = base + (i - 1) * sides + (j + 1) % sides;
          // 끝점에서 단면 전체가 같은 정점과 법선을 써야 역면 외곽선도 한 점으로 모인다.
          if (i > 1) index.push(a, i === rings ? base + rings * sides : a + sides, b);
          if (i < rings) index.push(i === 1 ? base : b, a + sides, b + sides);
        }
      }
    }

    if (w >= 9 && (shine || w >= 19)) hull.push(...index.slice(first));

    // 단면의 각을 따라 그은 잉크. 반사광은 넓은 보라색 띠와 짧은 금빛 획으로 끊는다.
    if (w < 6) return;
    const stroke = (from: number, to: number, angle: number, breadth: number, color: THREE.Color, sweep = 0.24) => {
      const start = Math.floor(from * rings), end = Math.min(rings, Math.max(start + 2, Math.ceil(to * rings)));
      for (let i = start; i <= end; i++) {
        const { pos, across, normal, swell } = rows[i];
        const t = (i - start) / (end - start);
        const width = breadth * Math.pow(Math.sin(PI * t), 0.65) * (1.34 - 0.66 * t);
        for (const sign of [-1, 1]) {
          const a = angle + sweep * (t - 0.5) + width * sign;
          vertex(pos.clone().addScaledVector(across, w * Math.cos(a) * swell)
            .addScaledVector(normal, (d * Math.sin(a) + 0.36) * swell), color);
        }
        if (i > start) {
          const k = p.length / 3 - 4;
          if (i > start + 1) index.push(k, k + 2, k + 1);
          if (i < end) index.push(k + 1, k + 2, k + 3);
        }
      }
    };
    // 가닥마다 펜을 드는 위치를 어긋나게 해 연속된 빗살처럼 보이지 않게 한다.
    const drift = Math.sin(2.4 * id);
    stroke(0.16 + 0.1 * drift, 0.85, 2.09, 0.064, ink, 0.48 * drift);
    stroke(0.37, 0.87 + 0.08 * drift, 0.91, 0.056, ink, -0.41);
    if (shine) {
      const spot = shine + 0.07 * drift;
      stroke(spot - 0.09, spot + 0.19 + drift * 0.07, 1.36, 0.156, sheen, -0.22);
      stroke(spot - 0.015, spot + 0.092 + 0.04 * drift, 1.60, 0.060, light, -0.18);
      stroke(spot + 0.11, spot + 0.22, 1.30, 0.032, ink, -0.38);
      if (drift > 0) {
        stroke(spot - 0.079, spot - 0.035, 1.89, 0.032, light, -0.15);
        stroke(spot - 0.06, spot + 0.05, 1.14, 0.031, ink, -0.31);
      } else {
        stroke(spot + 0.17, spot + 0.23, 1.46, 0.045, sheen, -0.26);
      }
    }
  };

  // 뒤통수에서 귀 뒤로 이어지는 겹. 옆선에는 짧은 잔머리를 남긴다.
  for (const s of [-1, 1]) {
    lock(32, 12, 0, [0,101,20], [s*33,94,62], [s*44,59,89], [s*38,5,97], [s*16,-49,64]);
    lock(28, 11, 0, [s*12,102,17], [s*60,81,47], [s*72,38,62], [s*63,2,68], [s*44,-37,58]);
    lock(20, 9, 0, [s*46,78,33], [s*72,47,48], [s*80,10,34], [s*67,-22,37], [s*44,-44,45]);
    lock(13, 7, 0, [s*71,38,28], [s*77,16,37], [s*74,-10,43], [s*58,-30,34]);
    lock(16, 9, 0, [s*14,28,91], [s*24,-6,98], [s*24,-30,85], [s*22,-46,70], [s*11,-57,45]);
    lock(10, 6, 0, [s*50,16,72], [s*57,-12,73], [s*47,-35,62], [s*34,-49,43]);
    lock(19, 11, 0.31, [s*22,100,-18], [s*65,83,-5], [s*88,57,18], [s*84,35,39], [s*76,12,57]);
    lock(16, 9, 0, [s*54,72,-42], [s*78,51,-32], [s*82,26,-15], [s*76,8,-6]);
    lock(9, 5, 0, [s*66,42,-35], [s*75,21,-26], [s*76,0,-18], [s*74,-18,-20]);
    lock(4, 3, 0, [s*69,35,-30], [s*76,15,-27], [s*74,-6,-26]);
  }
  // 비대칭 가르마. 정수리는 여러 갈래로 겹쳐 부풀고, 앞쪽 S자 곡선은 눈썹에서 돌아나간다.
  lock(33, 14, 0, [-30,85,-29], [-7,115,-7], [36,108,42], [64,68,70], [73,46,80]);
  lock(27, 13, 0.39, [-23,82,-52], [18,119,-32], [59,98,-19], [78,66,11], [92,60,42]);
  lock(25, 13, 0, [-16,78,-54], [-44,99,-32], [-65,86,3], [-75,57,31], [-84,43,33]);
  lock(23, 12, 0.42, [-16,74,-65], [-48,92,-64], [-72,69,-41], [-78,39,-14], [-87,26,0]);
  lock(17, 9, 0, [-14,73,-69], [-40,80,-79], [-65,59,-66], [-66,28,-48], [-72,18,-38]);
  lock(11, 7, 0.38, [-19,78,-71], [-50,76,-80], [-53,48,-76], [-46,29,-74]);
  lock(4, 3, 0, [-24,72,-82], [-42,66,-85], [-46,39,-78], [-39,32,-78]);
  lock(25, 14, 0.44, [-18,79,-62], [13,116,-68], [53,96,-57], [79,67,-36], [88,34,-1]);
  lock(20, 11, 0, [-11,81,-63], [33,92,-77], [70,67,-58], [76,36,-33], [84,15,-20]);
  lock(18, 11, 0.42, [-14,74,-69], [12,95,-85], [47,78,-85], [65,52,-69], [65,31,-54], [72,22,-43]);
  lock(13, 8, 0.35, [-13,69,-72], [8,80,-93], [37,65,-97], [47,43,-85], [42,33,-83], [48,27,-80]);
  lock(4, 2, 0, [42,66,-92], [53,53,-88], [54,32,-76], [49,24,-75]);
  lock(8, 5, 0, [-10,71,-73], [1,70,-88], [21,58,-96], [29,46,-92], [22,36,-89], [25,31,-88]);
  lock(3.8, 2.5, 0, [-10,70,-81], [1,65,-95], [10,54,-99], [4,41,-97], [-1,32,-96], [3,25,-95]);
  lock(1, 0.7, 0, [5,61,-94], [5,53,-98], [-3,43,-97], [-4,36,-96]);
  lock(3, 2, 0, [33,78,-89], [59,65,-78], [68,39,-65], [63,30,-62]);
  // 실루엣 바깥에서 꺾였다 돌아오는 잔머리. 관자놀이와 정수리의 리듬을 다르게 둔다.
  lock(5, 3, 0, [-14,91,-70], [11,122,-72], [41,120,-49], [64,102,-30]);
  lock(2.5, 2, 0, [-22,91,-35], [7,127,-16], [36,137,6], [56,130,24], [66,120,31]);
  lock(1.2, 0.8, 0, [6,124,-8], [28,138,7], [49,139,11], [59,134,18]);
  lock(7, 4, 0, [6,107,-16], [42,122,12], [64,106,42], [72,100,65], [71,102,77]);
  lock(3, 2, 0, [20,111,18], [37,121,38], [43,121,60], [43,115,76]);
  lock(5, 3, 0, [54,84,34], [72,71,61], [79,57,81], [78,47,89], [76,40,90]);
  lock(2, 1, 0, [64,77,54], [76,69,75], [79,58,90]);
  lock(2, 1, 0, [-15,76,-76], [-25,90,-81], [-48,93,-81], [-65,81,-70]);
  lock(3, 1.8, 0, [68,74,-54], [87,57,-49], [91,35,-31], [89,24,-25]);
  lock(1.2, 0.9, 0, [40,89,-82], [60,82,-85], [78,62,-72], [79,49,-67]);
  lock(1.5, 1, 0, [11,79,-97], [31,72,-108], [44,60,-108], [48,49,-101]);
  if (reverse) {
    lock(5, 3, 0, [-29,72,-78], [-41,68,-92], [-37,47,-93], [-30,35,-91], [-31,29,-89]);
    lock(2, 1, 0, [-37,73,-84], [-47,58,-90], [-41,42,-93]);
  }
  if (loose) {
    lock(9, 5, 0.45, [-13,76,-74], [-20,61,-87], [-11,40,-89], [-15,29,-86]);
    lock(5, 3, 0, [23,76,-83], [53,55,-87], [56,34,-78], [51,27,-75]);
  }

  // 귀 뒤에서 목덜미로 가늘어지는 잔머리. 아래 경계가 일직선으로 끊기지 않게 한다.
  lock(17, 8, 0, [-26,32,95], [-8,6,104], [5,-25,94], [4,-51,69], [-6,-65,53]);
  for (const s of [-1, 1]) {
    lock(12, 7, 0, [s*16,-12,90], [s*26,-39,78], [s*22,-54,62], [s*13+3,-66+2*s,52]);
    lock(9, 5, 0, [s*52,-12,70], [s*43,-37,63], [s*36,-51,50], [s*28+2,-62,45]);
    lock(6, 4, 0, [s*69,-9,34], [s*60,-32,42], [s*50,-46,33], [s*42,-58,30]);
    lock(3, 2, 0, [s*64,-20,33], [s*61,-38,32], [s*50,-50,26]);
    lock(2, 1.3, 0, [s*23,-42,74], [s*18,-58,59], [s*8+3,-68,53]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  for (let i = 0; i < na; i++) geometry.attributes.normal.setXYZ(i * (ne + 1) + ne, 0, 1, 0);
  geometry.setIndex(hull);
  const edge = geometry.toNonIndexed().deleteAttribute('color');
  geometry.setIndex(index);
  outline.push(edge);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'hair';
  mesh.userData.noShadow = true;
  head.add(mesh);
  disposables.push(geometry, material);
}
