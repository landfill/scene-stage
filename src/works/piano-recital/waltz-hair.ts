// 〈느린 오후의 왈츠〉. 오른쪽 귀 위에서 뒤로 넘긴 짧은 단발과 잎사귀 머리핀.
// 두상과 같은 좌표계(앞 -Z)에서 mm로 조형하고 버퍼에 넣을 때만 m로 바꾼다.
import * as THREE from 'three';

type Point = [number, number, number];
const { lerp, smoothstep: ss } = THREE.MathUtils;
const PI = Math.PI;

export function waltzHair(
  head: THREE.Group, high: boolean, out: THREE.BufferGeometry[], free: (THREE.BufferGeometry | THREE.Material)[],
) {
  const xyz: number[] = [], rgb: number[] = [], idx: number[] = [];
  const vertex = (p: THREE.Vector3, tint: THREE.Color) => {
    xyz.push(p.x * .001, p.y * .001, p.z * .001);
    rgb.push(tint.r, tint.g, tint.b);
  };
  const ink = new THREE.Color('#140e1d'), dark = new THREE.Color('#271622');
  const chestnut = new THREE.Color('#52302b'), copper = new THREE.Color('#955134');
  const amber = new THREE.Color('#ea9951'), gold = new THREE.Color('#ffd88c').multiplyScalar(1.55);
  // 두피 위의 연속 면. 한쪽만 귀를 드러내고, 목덜미에선 머리끝을 안쪽으로 굽힌다.
  const n = high ? 14 : 11, columns = 2 * n, rows = Math.round(.9 * n);
  for (let i = 0; i < columns; i++) {
    const a = 2 * PI * i / columns, x = Math.sin(a), f = Math.cos(a);
    const side = lerp(-.21, .13, ss(x, -.7, .65));
    const hem = lerp(lerp(side, .55 + x * .085, ss(f, .26, .81)), -.49, ss(-f, .06, .88));
    for (let j = 0; j <= rows; j++) {
      const e = lerp(Math.asin(hem), PI / 2, j / rows);
      const y = Math.sin(e), r = Math.cos(e);
      const neck = ss(-y, .04, .55);
      const fullness = ss(j / rows, 0, .39);
      const width = 78 + 9 * fullness - 5 * x - 16 * neck;
      const depth = 98 + 9 * fullness - 35 * neck;
      const p = new THREE.Vector3(width * r * x, (y > 0 ? 116 : 123) * y, -depth * r * f);
      vertex(p, ink.clone().lerp(dark, ss(y, -.32, .5)).lerp(chestnut, .36 * ss(y, .3, 1)));
      if (j === rows) continue;
      const l = i * (rows + 1) + j, h = ((i + 1) % columns) * (rows + 1) + j;
      idx.push(l, l + 1, h);
      if (j < rows - 1) idx.push(h, l + 1, h + 1);
    }
  }

  // 굵은 다발은 넓고 얇은 타원 단면으로 만든다. 끝으로 갈수록 가늘어지며
  // 밝은 쪽에는 긴 반사광과 짧은 빛점을, 안쪽에는 가는 먹선을 남긴다.
  const hull = idx.slice();
  let serial = 0;
  const wave = (width: number, depth: number, gleam: number, ...path: Point[]) => {
    const start = idx.length, base = xyz.length / 3;
    const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const large = width >= 8;
    const steps = (path.length - 1) * (high && large ? 4 : 2);
    const sides = large ? 8 : 4;
    const drift = Math.sin(++serial * 2.53);
    const color = chestnut.clone().lerp(copper, .1 + .1 * drift);
    const rings: { p: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; w: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = curve.getPoint(t), tangent = curve.getTangent(t);
      const u = tangent.clone().cross(p).normalize();
      if (i && u.dot(rings[i - 1].u) < 0) u.negate();
      const v = u.clone().cross(tangent).normalize();
      const w = Math.pow(Math.sin(PI * t ** .8), .7) * (1 - .14 * t);
      const shine = gleam ? ss(w, .3, .85) * (1 - ss(Math.abs(t - gleam), .04, .24)) : 0;
      rings.push({ p, u, v, w });
      for (let j = 0; j < sides; j++) {
        const angle = 2 * PI * j / sides, k = Math.cos(angle), h = Math.sin(angle);
        const at = p.clone().addScaledVector(u, width * w * k).addScaledVector(v, depth * w * h);
        const tint = ink.clone().lerp(dark, ss(h, -.6, .38));
        tint.lerp(color, ss(h, .32, .94) * (.24 + .76 * ss(at.y, -54, 84)));
        tint.lerp(copper, ss(h, .36, .84) * shine * .7);
        vertex(at, tint);
        if (i) {
          const a = base + (i - 1) * sides + j, b = base + (i - 1) * sides + (j + 1) % sides;
          if (i > 1) idx.push(a, i === steps ? base + steps * sides : a + sides, b);
          if (i < steps) idx.push(i === 1 ? base : b, a + sides, b + sides);
        }
      }
    }
    // 얇은 획과 잔머리는 외곽선을 겹쳐 그리지 않는다.
    if (width >= 21) hull.push(...idx.slice(start));
    if (!large) return;
    const stroke = (from: number, to: number, angle: number, size: number, tint: THREE.Color) => {
      const lo = Math.max(0, Math.floor(from * steps)), hi = Math.min(steps, Math.max(lo + 2, Math.ceil(to * steps)));
      for (let i = lo; i <= hi; i++) {
        const { p, u, v, w } = rings[i], s = (i - lo) / (hi - lo);
        for (const edge of [-1, 1]) {
          const theta = angle + .26 * drift * s + edge * size * Math.sin(PI * s);
          vertex(p.clone().addScaledVector(u, width * w * Math.cos(theta))
            .addScaledVector(v, (depth * Math.sin(theta) + .45) * w), tint);
        }
        const k = xyz.length / 3 - 4;
        if (i > lo + 1) idx.push(k, k + 2, k + 1);
        if (i > lo && i < hi) idx.push(k + 1, k + 2, k + 3);
      }
    };
    stroke(.18 + .12 * drift, .91, 2.13, .047, ink);
    stroke(.26, .86 + .12 * drift, .80, .049, ink);
    if (gleam) {
      stroke(gleam - .13, gleam + .12, 1.39, .132, copper);
      stroke(gleam - .06, gleam + .10 + .06 * drift, 1.55, .045, amber);
      if (drift > 0) stroke(gleam - .02, gleam + .08, 1.80, .027, gold);
    }
  };

  // 뒤통수의 볼륨부터 목을 따라 안쪽으로 모이는 짧은 끝까지.
  for (const s of [-1, 1]) {
    wave(32, 14, .35, [12,96,-22], [s*18,114,30], [s*31,89,82], [s*38,38,104], [s*33,-18,95], [s*18,-58,59]);
    wave(24, 11, .41, [s*18,96,32], [s*56,79,67], [s*69,34,79], [s*65,-6,75], [s*35,-52,49]);
    wave(19, 9, 0, [s*53,78,38], [s*78,51,54], [s*84,15,51], [s*69,-22,44], [s*48,-50,28]);
    wave(15, 8, .3, [s*72,50,21], [s*84,30,37], [s*83,3,42], [s*68,-24,35], [s*54,-45,23]);
    wave(15, 9, 0, [s*25,19,102], [s*30,-12,97], [s*28,-43,74], [s*14,-68,52]);
    wave(11, 7, 0, [s*52,13,86], [s*49,-21,86], [s*42,-44,63], [s*25,-66,40]);
    wave(7, 5, 0, [s*64,-13,60], [s*58,-30,56], [s*37,-56,43], [s*34,-62,33]);
    wave(4, 3, 0, [s*73,1,43], [s*75,-17,41], [s*59,-39,28], [s*53,-44,16]);
    wave(2, 1, 0, [s*45,-34,64], [s*37,-51,54], [s*25,-69,42]);
  }
  wave(20, 10, .26, [12,92,64], [5,53,103], [-4,3,111], [4,-36,88], [-4,-65,50]);
  wave(10, 6, 0, [-9,-2,98], [3,-24,97], [10,-49,76], [5,-70,52]);

  // 깊은 옆가르마와 왼쪽 뺨을 감싸는 S자 단발.
  wave(32, 13, .42, [34,75,-50], [7,113,-34], [-41,104,-2], [-78,63,27], [-91,16,34], [-68,-37,26]);
  wave(24, 13, .34, [30,79,-57], [-8,110,-60], [-53,92,-43], [-84,56,-27], [-94,13,-2], [-70,-47,5]);
  wave(19, 11, .39, [14,85,-67], [-40,89,-66], [-77,66,-49], [-90,14,-22], [-79,-31,-14], [-62,-51,-23]);
  wave(15, 8, 0, [-56,68,-50], [-82,37,-43], [-89,2,-34], [-77,-36,-29], [-61,-44,-31]);
  wave(10, 6, .25, [-62,45,-55], [-75,21,-50], [-81,-4,-41], [-74,-28,-39], [-64,-37,-44]);
  wave(4, 3, 0, [-65,26,-59], [-76,4,-48], [-73,-23,-44], [-61,-33,-49]);
  wave(2, 1, 0, [-62,27,-61], [-72,4,-56], [-68,-17,-53], [-58,-25,-59]);
  wave(22, 11, .36, [34,69,-60], [8,96,-76], [-39,79,-83], [-69,54,-65], [-84,14,-38], [-73,-20,-32]);
  wave(15, 9, .48, [35,69,-62], [17,77,-89], [-16,64,-98], [-51,48,-86], [-72,29,-61], [-75,9,-45]);
  wave(10, 6, .42, [32,65,-68], [8,61,-94], [-15,47,-99], [-45,38,-87], [-60,32,-70]);
  wave(4, 3, 0, [26,60,-77], [11,53,-94], [-17,39,-97], [-44,35,-85]);
  wave(1.6, .85, 0, [25,58,-78], [13,47,-94], [-6,37,-98], [-28,34,-93]);
  wave(2, 1.2, 0, [-62,80,-66], [-93,52,-34], [-100,13,-12], [-90,-18,-11]);
  wave(2, 1.5, 0, [-89,34,32], [-99,-3,22], [-89,-32,22], [-72,-49,19]);
  wave(3, 1.4, 0, [19,106,-39], [-12,126,-38], [-42,121,-25], [-60,103,-22]);

  // 오른쪽은 귀를 피해 뒤로 말아 올린다.
  wave(24, 11, .33, [23,90,-39], [51,97,-9], [73,73,26], [83,42,47], [78,8,62]);
  wave(20, 11, .32, [29,77,-59], [58,86,-46], [80,65,-13], [88,42,15], [80,15,42]);
  wave(17, 9, .45, [30,69,-66], [60,65,-66], [76,47,-42], [84,34,-4], [80,22,27], [74,5,48]);
  wave(13, 7, .47, [32,64,-69], [52,56,-70], [68,35,-58], [79,26,-23], [81,21,4], [79,16,27]);
  wave(9, 6, 0, [49,50,-65], [63,33,-61], [72,20,-43], [77,12,-19], [77,9,-9]);
  wave(6, 4, 0, [66,33,-55], [73,15,-38], [76,-2,-26], [72,-17,-23]);
  wave(2, 1.4, 0, [72,19,-37], [78,4,-28], [77,-8,-26], [71,-19,-28]);
  wave(2, 1.3, 0, [39,68,-73], [54,69,-79], [71,53,-62], [82,43,-47]);
  wave(1.8, 1, 0, [62,86,-23], [85,75,2], [95,54,30], [91,32,45]);

  // 핀 아래 한 가닥은 고정된 방향을 따라 빗어 올린다.
  wave(13, 6, 0, [61,18,-55], [77,29,-46], [84,37,-28], [88,45,-8], [86,54,11], [75,62,29]);

  // 옆머리의 둥근 면을 따라 휘는 작은 금빛 가지. 잎의 양면은 서로 다른 명도로 접는다.
  const bronze = new THREE.Color('#9d5325'), ivory = new THREE.Color('#fff2bc').multiplyScalar(2.2);
  const pin = (t: number, h: number, lift: number) => {
    const a = 1.07 + .52 * t;
    lift += .66 + 2.56 * ss(t, .7, .96);
    return new THREE.Vector3((94 + lift) * Math.sin(a), 31 + 18 * t + h, -(101 + lift) * Math.cos(a));
  };
  // 잎을 받치는 얇은 핀의 옆면을 모발 안쪽까지 연장한다.
  for (const sign of [-1, 1]) {
    for (let i = 0; i <= 10; i++) {
      const t = .04 + .092 * i, k = xyz.length / 3;
      vertex(pin(t, sign * .85, .1), bronze);
      vertex(pin(t, sign * .85, -3.8), dark);
      if (i) idx.push(k - 2, k, k + 1, k + 1, k - 1, k - 2);
    }
  }
  const leaf = (t: number, tip: number, breadth: number) => {
    const start = xyz.length / 3;
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, bend = Math.sin(u * PI), mid = tip * (u - bend * .12);
      const a = t + u * (tip ? .265 : 1);
      vertex(pin(a, mid - bend * breadth, 0), bronze);
      vertex(pin(a, mid, 1.3 * bend), gold);
      vertex(pin(a, mid + bend * breadth, .12), ivory);
      if (i) {
        const k = start + 3 * i;
        for (const j of [k, k + 1]) idx.push(j - 3, j, j + 1, j + 1, j - 2, j - 3);
      }
    }
  };
  leaf(0, 0, 1.45);
  for (const t of [.03, .28, .53]) {
    leaf(t, 8.2, 3.4);
    leaf(t + .065, -10.4, 3.25);
  }
  leaf(.76, 1.75, 3.5);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  for (let i = 0; i < columns; i++) geometry.attributes.normal.setXYZ(i * (rows + 1) + rows, 0, 1, 0);
  geometry.setIndex(hull);
  out.push(geometry.toNonIndexed().deleteAttribute('color'));
  geometry.setIndex(idx);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const hair = new THREE.Mesh(geometry, material);
  hair.name = 'hair';
  hair.userData.noShadow = true;
  head.add(hair);
  free.push(geometry, material);
}
