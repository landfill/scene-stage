// 느린 오후의 왈츠. 길이는 mm로 조형하고, 날개를 펴면 양 끝이 115mm다.
// -Z가 머리 쪽, +Y가 등 쪽이다. 한쪽 앞·뒷날개를 같은 경첩으로 움직인다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function wings() {
  const xyz: number[] = [], rgb: number[] = [], idx: number[] = [];
  const ink = new THREE.Color('#10162f'), edge = new THREE.Color('#354479');
  const gold = new THREE.Color('#ffb636'), ivory = new THREE.Color('#fff1ab').multiplyScalar(1.8);
  const blue = new THREE.Color('#2261ed'), sky = new THREE.Color('#45dcff');
  const turquoise = new THREE.Color('#58ffe5'), violet = new THREE.Color('#5244c2');
  // 날개맥 끝을 따라 곡선을 만들고, 맥 사이의 막은 활처럼 휘게 한다.
  const rows = [0, .24, .47, .62, .755, .795, .84, .877, .91, .95, .99, 1];
  function fan(tips: [number, number][], fore: boolean) {
    const curve = new THREE.CatmullRomCurve3(tips.map(([x, z]) => V(x, 0, z)));
    const cells = tips.length - 1;
    for (let i = 0; i < cells; i++) {
      const crest = Math.sin(Math.PI * (i + .5) / cells);
      const jewel = sky.clone().lerp(turquoise, fore ? .18 : .68);
      const palette = [ink, violet, blue, jewel, sky, blue, ink, ink, ivory, ink, ink, edge];
      for (const u of [0, .075, .29, .44, .56, .71, .925, 1]) {
        const at = curve.getPoint((i + u) / cells);
        const arch = Math.sin(Math.PI * u);
        at.multiplyScalar(1 + arch * crest * (fore ? .017 : .045));
        const vein = u === 0 || u === 1;
        for (let j = 0; j < rows.length; j++) {
          const r = rows[j], n = xyz.length / 3;
          const p = Math.sin(Math.PI * r);
          const x = r * at.x;
          const bend = (fore ? 2.15 : 1.25) * p + .45 * arch * p;
          const y = bend * Math.min(1, x / 13) + (fore ? 1.1 : -.55) * r;
          xyz.push(x / 1000, y / 1000, (at.z * r + .065 * x * p) / 1000);
          const c = palette[j].clone();
          if (j <= 5) {
            c.lerp(ink, vein ? .97 : .52 * (1 - arch));
            c.multiplyScalar((.73 + .56 * crest) * (fore ? 1 : .85));
          } else if (j === 8) {
            // 깊은 남색 테두리 속에 작은 상아색 반점과 호박빛 가장자리.
            if (arch < .5 || i === 0) c.copy(ink);
            else if (arch < .95) c.copy(gold).multiplyScalar(.38);
          }
          rgb.push(c.r, c.g, c.b);
          if (u && j) {
            const prev = n - rows.length;
            if (j > 1) idx.push(prev - 1, n - 1, prev);
            idx.push(prev, n - 1, n);
          }
        }
      }
    }
  }
  fan([[0,-5], [12,-18], [34,-31], [50,-34], [55.7,-30], [54,-19], [50,-8], [45,2], [37,11], [21,11]], true);
  fan([[26,5], [35,11], [35,20], [30,29], [23,35], [16,37], [9,35], [3,28], [0,16]], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  // 곡선의 볼록한 부분까지 포함해 한쪽 날개에 55.7mm를 할당한다.
  g.computeBoundingBox();
  return g.scale(.0557 / g.boundingBox!.max.x, 1, 1);
}

function body() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string) => {
    const c = new THREE.Color(color), p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.toArray(colors, 3 * i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const oval = (p: THREE.Vector3, x: number, y: number, z: number, color: string) =>
    add(new THREE.SphereGeometry(1, 8, 6).scale(x, y, z).translate(p.x, p.y, p.z), color);
  const indigo = '#19112c';
  oval(V(0, 5.9, 8), 2.45, 2.2, 12.5, indigo);
  oval(V(0, 6.4, -4), 3.25, 3.15, 6.8, '#23244b');
  oval(V(0, 7.2, -11.4), 2.4, 2.4, 2.9, indigo);
  oval(V(0, 9.2, -4.2), 1.15, .55, 3.75, '#63b9da');
  for (const side of [-1, 1]) {
    const tip = V(side * 8, 13, -27);
    const antenna = new THREE.QuadraticBezierCurve3(V(side, 8, -12), V(side * 2, 14, -21), tip);
    add(new THREE.TubeGeometry(antenna, 7, .33, 4), indigo);
    oval(tip, .6, .65, 1.08, '#f8c263');
    for (const z of [-8, -4, 0]) {
      const leg = new THREE.CatmullRomCurve3([
        V(side, 5.5, z), V(side * 4.2, 4, z * 1.5 + 2), V(side * 5.8, .26, z * 2 + 3),
      ]);
      add(new THREE.TubeGeometry(leg, 4, .26, 4), indigo);
    }
  }
  const g = mergeGeometries(parts).scale(.001, .001, .001);
  for (const part of parts) part.dispose();
  g.computeBoundingBox();
  return g.translate(0, -g.boundingBox!.min.y, 0);
}

export function buildButterfly() {
  const root = new THREE.Group();
  root.name = 'waltz-butterfly';
  const shell = new THREE.Mesh(body(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  const geo = wings();
  const silk = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const pair = [-1, 1].map(side => {
    const wing = new THREE.Mesh(geo, silk);
    wing.scale.x = side;
    wing.position.set(side * .0018, .007, -.004);
    return wing;
  });
  root.add(shell, ...pair);
  return {
    root,
    flap(angle: number) {
      pair[0].rotation.z = -angle;
      pair[1].rotation.z = angle;
      // 각도에 따라 날개 비늘의 푸른 반짝임이 달라진다.
      const sheen = Math.cos(angle - .23);
      silk.color.setRGB(.88 + .12 * sheen, .62 + .49 * sheen, .89 + .26 * sheen);
    },
    dispose() {
      root.removeFromParent();
      geo.dispose();
      silk.dispose();
      shell.geometry.dispose();
      shell.material.dispose();
    },
  };
}
