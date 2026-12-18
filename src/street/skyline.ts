// 언덕 너머의 작은 도시. 지붕선과 불 켜진 창까지 정점 색으로 한 번에 그린다.
import * as THREE from 'three';
import { rng } from './layout';

export function buildSkyline(scene: THREE.Scene) {
  const r = rng(234);
  const pos: number[] = [], col: number[] = [], indices: number[] = [];
  const wall = new THREE.Color(), windowLight = new THREE.Color();
  const room = ['#ffdca1', '#c4d8ff', '#f1945a', '#ffe9c7', '#9fbcff'].map(c => new THREE.Color(c));
  const beacon = new THREE.Color('#fc6758');
  // 모서리에 드러나는 벽 두 면만. 평면도 밖에 있어 거리 어디서도 뒷면은 보이지 않는다.
  function face(x: number, z: number, w: number, h: number, side: boolean, dir: number, tone: number, roof: boolean) {
    function rect(u: number, y: number, width: number, height: number, c: THREE.Color, front = 0) {
      const i = pos.length / 3;
      const left = u - width / 2, right = u + width / 2;
      const vertex = (a: number, py: number) => {
        if (side) pos.push(x + dir * front, py, z + a);
        else pos.push(x + a, py, z + dir * front);
        col.push(c.r, c.g, c.b);
      };
      vertex(left, y);
      vertex(left, y + height);
      vertex(right, y + height);
      vertex(right, y);
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    wall.setRGB(0.009, 0.014, 0.033).multiplyScalar(tone);
    rect(0, 0, w, h, wall);
    rect(0, h - 0.24, w, 0.24, wall.multiplyScalar(2.1), 0.06);
    if (roof) {
      // 옥탑과 안테나
      rect(w * 0.14, h, w * 0.48, 1.7, wall.multiplyScalar(0.4));
      rect(w * 0.2, h + 1.6, 0.14, 3.2, wall);
      rect(w * 0.2, h + 4.65, 0.28, 0.27, beacon, 0.08);
    }
    if (!side && !roof) {
      rect(-w * 0.23, h, w * 0.34, 1.25, wall.multiplyScalar(0.58));
      rect(w * 0.24, h, w * 0.18, 0.67, wall);
    }
    const accent = new THREE.Color('#d0945e').multiplyScalar(0.45 * tone);
    if (!side && (roof || r() < 0.3)) {
      rect(0, h - 0.7, w, 0.17, accent, 0.11);
      rect(w * 0.43, h * 0.6, 0.18, h * 0.4, accent, 0.11);
    }
    const bays = Math.max(3, Math.floor(w / (1.25 + r() * 0.56)));
    const step = w / (bays + 0.4), width = step * (0.37 + r() * 0.21);
    const stride = 2.43 + r() * 0.46, height = stride * (0.22 + r() * 0.24);
    for (let y = h - stride; y > 1; y -= stride) {
      const occupied = 0.20 + r() * 0.54;
      for (let j = 0; j < bays; j++) {
        const u = (j - (bays - 1) / 2) * step;
        const k = r();
        if (k > occupied) continue;
        windowLight.copy(room[Math.floor(r() * room.length)]).multiplyScalar((0.16 + r() ** 2 * 1.52) * tone);
        rect(u, y, width, height, windowLight, 0.08);
      }
    }
  }
  // 가운데는 홀과 하늘에 양보한다. 높은 동들은 양쪽으로 물리고 낮은 동들이 사이를 잇는다.
  const buildings = [
    [-32, -110, 12, 42], [-23, -96, 8, 34], [-13, -107, 9, 35],
    [-5, -95, 6, 25], [4, -88, 6, 27], [14, -105, 7, 39], [24, -115, 9, 46], [35, -101, 10, 32],
  ];
  for (let i = 0; i < 30; i++) {
    const a = i * Math.PI * 2 / 30;
    const d = 84 + r() * 45;
    if (Math.cos(a) < -0.93) continue;
    buildings.push([Math.sin(a) * d, Math.cos(a) * d, 9 + 9 * r(), d * (0.17 + 0.21 * r())]);
  }
  buildings.push([-10, -75, 5, 23], [10, -76, 6, 25], [0, -140, 12, 39]);
  for (const [x, z, w, h] of buildings) {
    const d = w * (0.7 + r() * 0.5);
    const tone = 0.76 + r() * 0.66;
    face(x, z - Math.sign(z) * d / 2, w, h, false, -Math.sign(z), tone, h > 38);
    if (Math.abs(x) > w / 2)
      face(x - Math.sign(x) * w / 2, z, d, h, true, -Math.sign(x), tone * 0.58, false);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(indices);
  const district = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  district.name = 'skyline';
  district.renderOrder = 3;
  scene.add(district);
}
