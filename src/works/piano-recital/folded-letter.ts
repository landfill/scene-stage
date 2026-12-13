// 〈볕이 접힌 편지〉. 접힌 선을 축으로 앞장을 넘기면 아래에 눌러 둔 물망초가 드러난다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeScene } from '../dispose';
import type { SetPiece } from './sets';

type Ink = CanvasRenderingContext2D;

// 실재 글자 대신 길이와 획이 다른 필기. 되감거나 무대를 다시 열어도 같은 편지다.
function writing(g: Ink, x: number, y: number, end: number) {
  g.strokeStyle = '#774837';
  g.lineWidth = 2.2;
  g.beginPath();
  let letters = 0;
  for (let i = 0; x < end; i++) {
    const a = x + 7 + 4 * Math.cos(i * 17 + y);
    const b = y + 2 * Math.sin(x * 0.07 + y) - 0.012 * x;
    const stroke = Math.sin(2.3 * i + y);
    if (!letters) {
      g.moveTo(x, b);
      letters = 3 + Math.floor(6 * Math.abs(Math.cos(x)));
    }
    if (stroke > 0.8 || i === 0) g.bezierCurveTo(a + 19, b - 23, a + 3, b - 33, a, b);
    else if (stroke < -0.85) g.bezierCurveTo(a + 15, b - 31, a - 12, b + 33, a + 2, b + 6);
    else g.quadraticCurveTo(a + 4, b - 17 + 6 * stroke, a, b - 2);
    g.quadraticCurveTo(a - 5, b + 4, a + 9, b - 4);
    x = a + (--letters === 0 ? 29 : 6);
  }
  g.stroke();
}

function flowers(g: Ink) {
  g.lineWidth = 5;
  g.strokeStyle = '#657240';
  g.beginPath();
  g.moveTo(317, 368);
  g.quadraticCurveTo(439, 263, 475, 119);
  g.moveTo(395, 276);
  g.quadraticCurveTo(429, 220, 403, 169);
  g.moveTo(410, 254);
  g.quadraticCurveTo(477, 238, 510, 214);
  g.stroke();
  for (const [x, y, tilt] of [[364, 323, -0.3], [379, 299, 1.25], [424, 229, -0.2]]) {
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-39, -49, 0, -88);
    g.quadraticCurveTo(27, -46, 0, 0);
    g.fillStyle = '#889149';
    g.fill();
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-39, -49, 0, -88);
    g.quadraticCurveTo(-12, -43, 0, 0);
    g.fillStyle = '#535f35';
    g.fill();
    g.restore();
  }
  for (const [x, y, r] of [[404, 165, 0.79], [511, 212, 0.69], [477, 119, 1]]) {
    g.save();
    g.translate(x, y);
    g.rotate(r * 5);
    g.scale(r, r);
    for (let i = 0; i < 5; i++) {
      g.rotate((2 * Math.PI) / 5);
      g.beginPath();
      g.ellipse(0, -31, 25, 35, 0, 0, Math.PI * 2);
      const petal = g.createLinearGradient(0, -68, 0, -10);
      petal.addColorStop(0, '#a6adff');
      petal.addColorStop(0.45, '#5866c9');
      petal.addColorStop(1, '#362666');
      g.fillStyle = petal;
      g.fill();
      g.beginPath();
      g.ellipse(0, -18, 4, 14, 0, 0, Math.PI * 2);
      g.fillStyle = '#fff0ba';
      g.fill();
    }
    g.beginPath();
    g.arc(0, 0, 13, 0, 2 * Math.PI);
    g.fillStyle = '#f2ad28';
    g.fill();
    g.restore();
  }
}

// 같은 햇살 문양을 겉장과 밀랍에 새긴다.
function sunlight(g: Ink, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  g.beginPath();
  g.arc(0, 0, 18, 0, 2 * Math.PI);
  g.fill();
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    g.rotate(Math.PI / 12);
    g.moveTo(0, -24);
    g.lineTo(0, i % 2 ? -34 : -47);
  }
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 3;
  g.stroke();
  g.restore();
}

// 봉투, 아래쪽, 위쪽 안팎을 한 장에 그려 재질과 텍스처를 공유한다.
function stationery(high: boolean) {
  const canvas = document.createElement('canvas');
  const scale = high ? 1 : 0.5;
  canvas.width = 1200 * scale;
  canvas.height = 800 * scale;
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate((i % 2) * 600, i < 2 ? 0 : 400);
    const tint = g.createLinearGradient(0, 0, 0, 400);
    tint.addColorStop(0, i === 1 ? '#b0885d' : '#ffe6ac');
    tint.addColorStop(0.1, '#fff5d4');
    tint.addColorStop(0.78, '#f9e6ba');
    tint.addColorStop(1, i === 2 ? '#bd9665' : '#e8c993');
    g.fillStyle = tint;
    g.fillRect(0, 0, 600, 400);
    g.lineWidth = 2;
    g.strokeStyle = '#bb884d';
    g.strokeRect(21, 21, 558, 358);
    if (i === 0) {
      g.fillStyle = '#d1ae7a';
      g.fillRect(0, 0, 600, 400);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(360, 259);
      g.lineTo(600, 0);
      g.fillStyle = '#f4d797';
      g.shadowColor = '#6c382c';
      g.shadowOffsetY = 4 * scale;
      g.shadowBlur = 8 * scale;
      g.fill();
      g.beginPath();
      g.arc(439, 182, 53, 0, Math.PI * 2);
      g.fillStyle = '#851828';
      g.fill();
      g.shadowBlur = g.shadowOffsetY = 0;
      g.lineWidth = 6;
      g.strokeStyle = '#c64136';
      g.stroke();
      g.fillStyle = '#edac62';
      sunlight(g, 439, 182, 0.85);
    } else if (i === 3) {
      g.strokeRect(32, 32, 536, 336);
      g.fillStyle = '#a85b2e';
      sunlight(g, 300, 200, 1.7);
    } else if (i === 2) {
      writing(g, 65, 89, 212);
      for (let row = 0; row < 5; row++) writing(g, 65, 164 + row * 41, row === 4 ? 397 : 509);
    } else {
      for (let row = 0; row < 4; row++) writing(g, 65, 88 + row * 41, row === 3 ? 224 : 317);
      writing(g, 151, 303, 260);
      g.shadowColor = '#74422975';
      g.shadowOffsetY = 5 * scale;
      g.shadowBlur = 7 * scale;
      flowers(g);
    }
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function panel(index: number) {
  const flap = index >= 2;
  const geo = new THREE.PlaneGeometry(index === 0 ? 0.19 : 0.154, index === 0 ? 0.132 : 0.104, flap ? 4 : 1, flap ? 10 : 1);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i), y = uv.getY(i);
    // 가장자리를 조금 안으로 잡아 축소 시 옆 칸의 색이 새지 않도록 한다.
    uv.setXY(i, ((index % 2) + 0.01 + 0.98 * x) / 2, (Number(index < 2) + 0.01 + 0.98 * y) / 2);
    if (flap) {
      const bend = -0.005 * y * y * (0.85 + 0.3 * (index === 2 ? x : 1 - x));
      position.setZ(i, index === 2 ? bend : -bend);
    }
  }
  return geo;
}

export function buildFoldedLetter(scene: THREE.Scene, high: boolean): SetPiece {
  const root = new THREE.Group();
  root.name = 'folded-letter';
  scene.add(root);
  // 보면대 오른쪽부터 고음 쪽 림까지 걸친 받침. 현 위 빈 공간에 편지가 뜨지 않는다.
  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.34), new THREE.MeshStandardMaterial({ color: '#160f0e', roughness: 0.35 }));
  desk.position.set(0.57, 0.9235, -0.36);
  root.add(desk);

  const ink = new THREE.MeshBasicMaterial({ map: stationery(high), toneMapped: false });
  const envelope = panel(0).rotateX(-Math.PI / 2).rotateY(0.135).translate(0.614, 0.931, -0.38);
  const base = panel(1).translate(0, -0.052, 0).rotateX(-Math.PI / 2).rotateY(0.5).translate(0.535, 0.9325, -0.39);
  root.add(new THREE.Mesh(mergeGeometries([envelope, base]), ink));

  // 넘길 때만 끝부분이 뒤따라오도록, 앞뒤의 같은 지점을 같은 양만큼 휜다.
  const sheet = mergeGeometries([panel(2), panel(3).rotateY(Math.PI)]).translate(0, 0.052, 0);
  const curl = sheet.attributes.position.clone();
  for (let i = 0; i < curl.count; i++) {
    const u = curl.getY(i) / 0.104;
    curl.setZ(i, curl.getZ(i) + 0.016 * u * u);
  }
  sheet.morphAttributes.position = [curl];
  const leaf = new THREE.Mesh(sheet, ink);
  leaf.name = 'letter-flap';
  leaf.position.set(0.535, 0.9325, -0.39);
  leaf.rotation.order = 'YXZ';
  leaf.rotation.y = 0.5;
  leaf.rotation.x = Math.PI / 2 - 0.025;
  root.add(leaf);
  return {
    update(b) {
      const progress = b.motion ? THREE.MathUtils.smootherstep(b.bar + b.phase, 33, 35) : 1;
      leaf.rotation.x = Math.PI / 2 - 0.025 - 2.53 * progress;
      leaf.morphTargetInfluences![0] = 4 * progress * (1 - progress);
    },
    dispose() {
      root.removeFromParent();
      disposeScene(root);
    },
  };
}
