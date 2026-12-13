// 두상과 같은 좌표계(앞 -Z)에서 mm로 조형하고 버퍼에 넣을 때만 m로 바꾼다.
import * as THREE from 'three';

type Point = [number, number, number];
const { lerp, smoothstep: ss } = THREE.MathUtils;
const PI = Math.PI;

type Scalp = (x: number, front: number, t: number) => THREE.Vector3;
type Palette = [ink: string, shadow: string, tone: string, sheen: string, streak: string, glint: string];

// t는 이마와 목덜미를 잇는 머리선에서 정수리까지 올라간 비율이다.
export const cropped: Scalp = (x, f, t) => {
  const side = lerp(-.21, .13, ss(x, -.7, .65));
  const hem = lerp(lerp(side, .55 + x * .085, ss(f, .26, .81)), -.49, ss(-f, .06, .88));
  const e = lerp(Math.asin(hem), PI / 2, t);
  const y = Math.sin(e), r = Math.cos(e);
  const neck = ss(-y, .04, .55), fullness = ss(t, 0, .39);
  const width = 78 + 9 * fullness - 5 * x - 16 * neck;
  const depth = 98 + 9 * fullness - 35 * neck;
  return new THREE.Vector3(width * r * x, (y > 0 ? 116 : 123) * y, -depth * r * f);
};

// 셸, 머리 다발과 장식의 정점을 한 버퍼에 쌓고 굵은 다발만 외곽선에 더한다.
export function hairLocks(high: boolean, palette: Palette, scalp: Scalp) {
  const xyz: number[] = [], rgb: number[] = [], idx: number[] = [];
  const vertex = (p: THREE.Vector3, tint: THREE.Color) => {
    xyz.push(p.x * .001, p.y * .001, p.z * .001);
    rgb.push(tint.r, tint.g, tint.b);
  };

  const [ink, dark, tone, sheen, streak, glint] = palette.map(hex => new THREE.Color(hex));
  glint.multiplyScalar(1.55);
  const n = high ? 14 : 11, columns = 2 * n, rows = Math.round(.9 * n);
  for (let i = 0; i < columns; i++) {
    const a = 2 * PI * i / columns, x = Math.sin(a), f = Math.cos(a);
    for (let j = 0; j <= rows; j++) {
      const p = scalp(x, f, j / rows);
      const y = p.y / (p.y > 0 ? 116 : 123);
      vertex(p, ink.clone().lerp(dark, ss(y, -.32, .5)).lerp(tone, .36 * ss(y, .3, 1)));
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
    const color = tone.clone().lerp(sheen, .1 + .1 * drift);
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
        tint.lerp(sheen, ss(h, .36, .84) * shine * .7);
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
      stroke(gleam - .13, gleam + .12, 1.39, .132, sheen);
      stroke(gleam - .06, gleam + .10 + .06 * drift, 1.55, .045, streak);
      if (drift > 0) stroke(gleam - .02, gleam + .08, 1.80, .027, glint);
    }
  };

  function finish(head: THREE.Group, out: THREE.BufferGeometry[], free: (THREE.BufferGeometry | THREE.Material)[]) {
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

  return { wave, vertex, idx, count: () => xyz.length / 3, dark, glint, finish };
}

export type Locks = ReturnType<typeof hairLocks>;
