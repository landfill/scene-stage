// 무대의 납작한 그림들: 벽돌, 마루, 트리, 화환, 악보, 심벌의 결
import * as T from 'three';
import { FlatMaterial } from './flat.js';

const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const paint = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/** 벽: 민 벽에 벽돌을 드문드문 그린다 */
export const wall = () => paint(1024, 1024, (x, w, h) => {
  const R = random(5);
  x.fillStyle = '#8f3036';
  x.fillRect(0, 0, w, h);
  for (let j = 0; j < 16; j++) for (let i = -1; i < 7; i++) {
    const q = R();
    if (q > 0.46) continue;
    x.fillStyle = q < 0.14 ? '#a63c3e' : q < 0.3 ? '#7d2832' : '#8f3036';
    x.strokeStyle = '#5c1a2a';
    x.lineWidth = 5;
    const X = (i + (j % 2) / 2) * w / 6 + 6, Y = j * h / 16 + 6;
    for (const o of [0, w]) { x.beginPath(); x.roundRect(X + o, Y, w / 6 - 12, h / 16 - 12, 8); x.fill(); x.stroke(); }
  }
});
export const floor = () => paint(2048, 1024, (x, w, h) => {
  const R = random(11), planks = ['#a8583a', '#9c4f36', '#b26242', '#964a34'];
  for (let j = 0; j < 16; j++) {
    for (let X = -R() * 400; X < w;) {
      const L = 380 + R() * 420;
      x.fillStyle = planks[(R() * 4) | 0];
      x.fillRect(X, j * h / 16, L, h / 16);
      x.fillStyle = '#5a2430';
      x.fillRect(X + L - 5, j * h / 16, 5, h / 16);
      X += L;
    }
    x.fillStyle = '#5a2430';
    x.fillRect(0, j * h / 16, w, 4);
  }
});
/** 보면대의 악보: 오선과 음표 */
export const sheet = () => paint(256, 362, (x, w) => {
  const R = random(3);
  x.fillStyle = '#fbf3e2';
  x.fillRect(0, 0, 256, 362);
  x.fillStyle = x.strokeStyle = '#4a3346';
  x.fillRect(70, 20, 116, 7);
  for (let j = 0; j < 7; j++) {
    const y = 50 + j * 43;
    for (let l = 0; l < 5; l++) x.fillRect(18, y + l * 5, w - 36, 1.3);
    for (let n = 0; n < 11; n++) { const X = 30 + n * 19 + R() * 6, Y = y + R() * 20; x.beginPath(); x.ellipse(X, Y, 3.6, 2.7, -0.4, 0, 7); x.fill(); x.fillRect(X + 2.6, Y - 15, 1.4, 15); }
  }
});
export const rings = () => paint(8, 128, (x, w, h) => {
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#c9a184';
  for (const k of [0.2, 0.42, 0.6, 0.78, 0.92]) x.fillRect(0, k * h, w, 1.6);
});

const green = (color, th = 0.35) => new FlatMaterial({ color, th, key: [0.35, 0.6, 0.6], side: T.DoubleSide });
/** 트리: 층층이 겹친 고깔 여섯 */
export function tree(x, z) {
  const group = new T.Group();
  group.position.set(x, 0, z);
  const mats = [green('#1f5a45', 0.42), green('#24664b', 0.42)], n = 52;
  for (let i = 0; i < 6; i++) {
    const y = 0.3 + i * 0.335, r = 0.8 * (1 - i * 0.15), pos = [0, y + 0.62 - i * 0.03, 0], ix = [];
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, d = k % 2 ? 0.86 : 1; pos.push(Math.cos(a) * r * d, y + (k % 2 ? 0.075 : 0), Math.sin(a) * r * d); ix.push(0, 1 + (k + 1) % n, 1 + k); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    group.add(new T.Mesh(g, mats[i % 2]));
  }
  return group;
}
/** 화환(둥근 창 위의 반원, 문에 건 고리) */
export function ring(radius, tube, arc, x, y, z) {
  const m = new T.Mesh(new T.TorusGeometry(radius, tube, 8, 60, arc), green('#24664b'));
  m.position.set(x, y, z);
  return m;
}
