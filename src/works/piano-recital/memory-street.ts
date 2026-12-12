// 〈기억의 거리〉의 무대 막. 서로 다른 깊이에 놓인 하늘·건물·가로등 사이로 시차가 생긴다.
// 각 막은 한 번만 그린다. 마디를 넘길 때는 같은 막의 밝기와 투명도만 바꾼다.
import * as THREE from 'three';
import type { SetPiece } from './sets';

type Pen = CanvasRenderingContext2D;
const width = 4096;
const arc = Math.PI * 1.18;
const ink = '#100e23';

function halo(g: Pen, x: number, y: number, radius: number, color: string) {
  const light = g.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  g.fillStyle = light;
  g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
}

function dusk(g: Pen, rand: () => number) {
  const sky = g.createLinearGradient(0, 0, 0, 1024);
  for (const [k, color] of [[0, '#0e0c27'], [.43, '#1b2051'], [.59, '#454482'], [.72, '#985876'], [.83, '#fb9975']] as const)
    sky.addColorStop(k, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, 1024);
  for (let i = 0; i < 600; i++) {
    const x = rand() * width, y = rand() * 665, r = .75 + rand() * 2;
    g.fillStyle = 'rgba(235,223,241,.66)';
    g.fillRect(x, y, r, r);
    if (r > 2.4) halo(g, x, y, 8, 'rgba(255,239,238,.45)');
  }
  // 낮은 보랏빛 구름 띠, 저녁달과 강 건너의 희미한 지붕들.
  for (let i = 0; i < 72; i++) {
    g.fillStyle = i % 2 ? '#fca99529' : '#30275833';
    g.beginPath();
    g.ellipse(rand() * width, 525 + rand() * 232, 50 + rand() * 175, 1 + rand() * 9, -.023, 0, Math.PI * 2);
    g.fill();
  }
  halo(g, 2780, 493, 170, '#ffab826b');
  g.fillStyle = '#fff0bb';
  g.beginPath();
  g.arc(2780, 493, 35, 0, Math.PI * 2);
  g.fill();
  for (let x = 0; x < width; x += 62) {
    const y = 705 + rand() * 83;
    g.fillStyle = '#493b63';
    g.fillRect(x, y, 64, 350);
    g.fillRect(x + 15, y - 14, 6, 16);
    if (rand() < .25) g.fillRect(x + 42, y - 45, 3, 50);
    g.fillStyle = '#d6917f';
    for (let j = 0; j < 6; j++) if (rand() < .44) g.fillRect(x + 4 + j * 10, y + 10, 4, 7);
  }
}

function facades(g: Pen, rand: () => number) {
  // 한 채마다 층고와 색이 다른 망사르 지붕. 골목 사이로 뒤편 하늘이 보인다.
  for (let x = 0; x < width;) {
    const bays = 3 + Math.floor(rand() * 3);
    const w = bays * 52 + 20, floors = 2 + Math.floor(rand() * 3);
    const roof = 415 - 59 * floors;
    const wall = g.createLinearGradient(x, 0, x + w, 0);
    wall.addColorStop(0, ['#5a3954', '#503754', '#373055', '#373c62'][Math.floor(rand() * 4)]);
    wall.addColorStop(1, '#201934');
    g.fillStyle = wall;
    g.fillRect(x, roof, w, 512 - roof);
    g.fillStyle = '#1c1933';
    g.beginPath();
    g.moveTo(x - 2, roof);
    g.lineTo(x + 16, roof - 46);
    g.lineTo(x + w - 13, roof - 46);
    g.lineTo(x + w, roof);
    g.fill();
    for (const dx of [16, 27, w - 38]) {
      g.fillRect(x + dx, roof - 63, 8, 42);
      g.fillRect(x + dx - 1, roof - 66, 10, 4);
    }
    g.fillStyle = '#bc7273';
    g.fillRect(x + 16, roof - 46, w - 28, 2);
    for (let floor = 0; floor <= floors; floor++) {
      const attic = floor === floors;
      const y = 360 - floor * 59 + (attic ? 24 : 0);
      const h = attic ? 22 : 39, half = attic ? 8 : 12;
      for (let j = 0; j < bays; j++) {
        const cx = x + 36 + j * 52;
        g.fillStyle = '#76536b';
        g.fillRect(cx - half - 3, y - 3, half * 2 + 6, h + 5);
        const warmth = rand();
        const tint = warmth < .5 ? '#16142b' : warmth < .66 ? '#805056' : warmth < .9 ? '#ee9f5f' : '#ffda91';
        if (warmth > .66) halo(g, cx, y + h * .5, 42, '#ff883675');
        g.fillStyle = tint;
        g.fillRect(cx - half, y, half * 2, h);
        g.fillStyle = ink;
        g.fillRect(cx - 1, y, 2, h);
        g.fillRect(cx - half, y + h * .32, half * 2, 2);
        if (attic) {
          g.beginPath();
          g.moveTo(cx - half - 5, y - 2);
          g.lineTo(cx, y - 13);
          g.lineTo(cx + half + 5, y - 2);
          g.fill();
        } else {
          // 철제 발코니 난간
          g.fillRect(cx - 18, y + h, 36, 4);
          g.fillRect(cx - 18, y + h - 11, 36, 2);
          for (let i = -16; i <= 16; i += 4) g.fillRect(cx + i, y + h - 10, 1.5, 10);
        }
      }
      g.fillStyle = ink;
      g.fillRect(x - 2, y + h + 6, w + 4, 5);
      g.fillStyle = '#986274';
      g.fillRect(x - 2, y + h + 5, w + 4, 1.5);
    }
    // 지상층의 상점과 줄무늬 차양
    g.fillStyle = ink;
    g.fillRect(x, 412, w, 100);
    for (let i = 10; i < w - 26; i += 33) {
      g.fillStyle = rand() < .35 ? '#563a4b' : '#cd7044';
      g.fillRect(x + i, 438, 28, 49);
    }
    for (let i = 0; i < w - 20; i += 10) {
      g.fillStyle = i % 20 ? '#783443' : '#ad6860';
      g.fillRect(x + 10 + i, 425, 10, 17);
    }
    x += w + (rand() < .23 ? 85 : 0);
  }
}

function lanterns(g: Pen) {
  // 가까운 무대 가로등과 같은 사각 유리등. 반사광은 바닥에 닿도록 낮게 늘인다.
  for (let x = 170; x < width; x += 472) {
    const y = 124;
    g.fillStyle = '#0d0b17';
    g.fillRect(x - 5, y + 22, 10, 358);
    g.fillRect(x - 12, y + 325, 24, 68);
    g.fillRect(x - 19, y + 380, 38, 10);
    g.fillRect(x - 3, y - 65, 6, 30);
    g.beginPath();
    g.moveTo(x, y - 57);
    g.lineTo(x + 38, y - 29);
    g.lineTo(x + 23, y + 33);
    g.lineTo(x - 23, y + 33);
    g.lineTo(x - 38, y - 29);
    g.fill();
    g.fillStyle = '#ffde97';
    for (const dir of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + dir * 3, y - 24);
      g.lineTo(x + dir * 30, y - 24);
      g.lineTo(x + dir * 18, y + 26);
      g.lineTo(x + dir * 3, y + 26);
      g.fill();
    }
    halo(g, x, y, 127, '#ff8f39a8');
    halo(g, x, y, 50, '#fff5c194');
    g.save();
    g.translate(x, 395);
    g.scale(1, .19);
    halo(g, 0, 0, 148, '#ff8b386b');
    g.restore();
  }
}

export function buildMemoryStreet(scene: THREE.Scene, high: boolean): SetPiece {
  const group = new THREE.Group();
  group.name = 'memory-street';
  group.position.set(1.1, 0, .7); // 공연장 나무 살과 같은 중심
  group.visible = false;
  scene.add(group);
  let seed = 379;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  const layers: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>[] = [];
  function curtain(radius: number, h: number, draw: (g: Pen, rand: () => number) => void, detail = 0.5) {
    const canvas = document.createElement('canvas');
    // 창살만 4K 세부 묘사가 필요하다. 세 막의 밉맵 포함 용량은 높음 약 19MiB, 낮음 약 5MiB.
    const scale = high ? detail : detail * 0.5;
    canvas.width = width * scale;
    canvas.height = h * scale;
    const g = canvas.getContext('2d')!;
    g.scale(scale, scale);
    draw(g, rand);
    // 무대 막 양 끝을 원래의 벽 색 속으로 녹인다.
    g.globalCompositeOperation = 'destination-in';
    const soft = g.createLinearGradient(0, 0, width, 0);
    soft.addColorStop(0, 'transparent');
    soft.addColorStop(.04, '#fff');
    soft.addColorStop(.96, '#fff');
    soft.addColorStop(1, 'transparent');
    g.fillStyle = soft;
    g.fillRect(0, 0, width, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = high ? 4 : 1;
    const mat = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false, toneMapped: false,
    });
    const height = radius * arc * h / width;
    const geom = new THREE.CylinderGeometry(radius, radius, height, 80, 1, true, Math.PI * .63, arc);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = height / 2;
    mesh.renderOrder = 1 + layers.length;
    layers.push(mesh);
    group.add(mesh);
    return mat;
  }
  const sky = curtain(5.04, 1024, dusk);
  const street = curtain(4.65, 512, facades, 1);
  const lamps = curtain(4.03, 512, lanterns);
  const ss = THREE.MathUtils.smoothstep;
  return {
    update(b) {
      const bar = b.bar + b.phase;
      // 끝화음에 같은 거리가 잠시 돌아온다. 원경의 등은 낮춰 무대 가로등에 시선을 남긴다.
      const echo = b.memoryGlow ?? 0;
      group.visible = b.motion && ((bar > 37 && bar < 50) || echo > 0);
      if (!group.visible) return;
      sky.opacity = Math.max(.72 * echo, ss(bar, 37, 39.4) * (1 - ss(bar, 48, 50)));
      street.opacity = Math.max(.78 * echo, ss(bar, 37.7, 40) * (1 - ss(bar, 47.6, 49.5)));
      lamps.opacity = Math.max(.62 * echo, ss(bar, 38.6, 41) * (1 - ss(bar, 47.1, 49)));
      lamps.color.setScalar(.98 + .34 * b.accent);
      street.color.setScalar(.68 + .22 * b.level);
    },
    dispose() {
      scene.remove(group);
      for (const layer of layers) {
        layer.geometry.dispose();
        layer.material.map?.dispose();
        layer.material.dispose();
      }
    },
  };
}
