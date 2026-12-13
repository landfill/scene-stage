// 느린 오후의 왈츠. 실내 쪽은 +z, 창 너머는 -z. 풍경과 나뭇가지는 한 번만 그리고
// 창살의 투영과 얇은 휘장의 접힌 면만 곡 시각에 따라 움직인다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWaltzFlight } from './waltz-flight';
import { disposeScene } from '../dispose';
import type { Beat, SetPiece } from './sets';

const W = 3.28, H = 2.74, CY = 1.70;
const TAU = Math.PI * 2;
const mullions = [-0.25, 0, 0.25];
const rails = [-0.18, 0.24];

function paint(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.scale(size / 1000, size / 1000);
  return ctx;
}

function texture(ctx: CanvasRenderingContext2D) {
  const t = new THREE.CanvasTexture(ctx.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 먼 물가의 겹산, 물비늘, 역광을 받은 나뭇잎. 축소해도 읽히도록 단계마다 명도를 다르게 둔다. */
function afternoon(high: boolean) {
  let seed = 811;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const size = high ? 1024 : 512;
  const view = paint(size);
  const sky = view.createLinearGradient(0, 0, 0, 1000);
  sky.addColorStop(0, '#86bdd3');
  sky.addColorStop(0.40, '#ffefb7');
  sky.addColorStop(0.64, '#ffc28c');
  sky.addColorStop(0.65, '#fce5b4');
  sky.addColorStop(1, '#5c99a2');
  view.fillStyle = sky;
  view.fillRect(0, 0, 1000, 1000);
  const glow = view.createRadialGradient(615, 420, 0, 615, 420, 440);
  glow.addColorStop(0, '#fffef2');
  glow.addColorStop(0.31, '#ffe7a5c0');
  glow.addColorStop(1, '#ffc38300');
  view.fillStyle = glow;
  view.fillRect(0, 0, 1000, 1000);
  view.fillStyle = '#fffdec';
  view.beginPath();
  view.arc(615, 420, 51, 0, TAU);
  view.fill();
  ['#dfaa92', '#ad9090', '#707d86', '#415e67'].forEach((tint, i) => {
    view.fillStyle = tint;
    view.beginPath();
    view.moveTo(0, 650 + 14 * i);
    for (let x = 0; x <= 1000; x += 4) {
      const y = 476 + 49 * i + Math.sin(x * 0.01 + i * 3) * 44 + Math.cos(x * 0.019 + i) * 11;
      view.lineTo(x, y - rand() * (i + 1) * 3);
    }
    view.lineTo(1000, 650 + 14 * i);
    view.fill();
  });
  for (let i = 0; i < 480; i++) {
    const x = rand() * 1000, y = 699 + rand() * 300;
    view.fillStyle = Math.abs(x - 615) < 24 + rand() * 115 ? '#fff2bdac' : '#ddf2e930';
    view.fillRect(x, y, 5 + 44 * rand(), rand() * 4);
  }

  const tree = paint(size);
  tree.lineCap = 'round';
  // 작은 가지를 각기 다른 길이로 갈라 잎을 군데군데 겹친다.
  function branch(x: number, y: number, angle: number, length: number, order: number) {
    const endX = x + Math.cos(angle) * length, endY = y + Math.sin(angle) * length;
    tree.strokeStyle = order > 2 ? '#34454a' : '#5d6447';
    tree.lineWidth = Math.max(1.4, length * (order > 3 ? 0.1 : 0.056));
    tree.beginPath();
    tree.moveTo(x, y);
    tree.quadraticCurveTo(x + (endX - x) * 0.4, (y + endY) / 2 + length * 0.07, endX, endY);
    tree.stroke();
    if (order > 0) {
      branch(endX, endY, angle - 0.15 - rand() * 0.6, length * (0.6 + 0.22 * rand()), order - 1);
      branch(endX, endY, angle + 0.24 + rand() * 0.62, length * (0.61 + 0.19 * rand()), order - 1);
    }
    if (order > 2) return;
    const palette = ['#224e4b', '#4d7148', '#879342', '#b7ab46', '#f7ce61'];
    for (let i = 0; i < 15; i++) {
      const dx = (rand() - 0.5) * 106, dy = (rand() - 0.5) * 92;
      const sun = Math.max(0, 1 - Math.hypot(endX + dx - 615, endY + dy - 420) / 520);
      tree.fillStyle = palette[Math.floor(3.3 * rand() + 1.6 * sun)];
      tree.globalAlpha = 0.52 + rand() * 0.46;
      tree.beginPath();
      tree.ellipse(endX + dx, endY + dy, 8 + rand() * 14, 3 + rand() * 7, angle + rand() * 3, 0, TAU);
      tree.fill();
    }
    tree.globalAlpha = 1;
  }
  branch(-70, 574, -0.94, 256, 5);
  branch(1048, 124, 2.64, 154, 5);
  branch(-66, 1040, -0.92, 145, 4);

  // 창문과 같은 창살·가지로 햇빛의 음영을 만든다. 가장자리의 약간의 번짐도 최초 한 번만 계산한다.
  const mask = paint(size);
  mask.fillStyle = '#fff';
  mask.fillRect(12, 12, 976, 976);
  mask.globalCompositeOperation = 'destination-out';
  mask.globalAlpha = 0.78;
  mask.drawImage(tree.canvas, 0, 0, 1000, 1000);
  mask.globalAlpha = 1;
  for (const x of mullions) mask.fillRect(490 + x * 1000, 0, 20, 1000);
  for (const y of rails) mask.fillRect(0, 489 - y * 1000, 1000, 22);
  const light = paint(size);
  light.filter = 'blur(' + size * 0.006 + 'px)';
  light.drawImage(mask.canvas, 0, 0, 1000, 1000);
  light.filter = 'none';
  light.globalCompositeOperation = 'destination-in';
  const blur = light.createRadialGradient(500, 520, 15, 500, 520, 640);
  blur.addColorStop(0, '#fff');
  blur.addColorStop(0.72, '#ffffffb8');
  blur.addColorStop(1, '#ffffff00');
  light.fillStyle = blur;
  light.fillRect(0, 0, 1000, 1000);
  return { sky: texture(view), leaves: texture(tree), sun: texture(light) };
}

export function buildWaltzWindow(scene: THREE.Scene, high: boolean): SetPiece {
  const room = new THREE.Group();
  room.name = 'waltz-window';
  room.position.set(-3.05, 0, -1.05);
  room.rotation.y = 1.17;
  scene.add(room);
  const maps = afternoon(high);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: maps.sky }));
  sky.position.y = CY;
  const leaves = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({
    map: maps.leaves, transparent: true, depthWrite: false,
  }));
  leaves.position.set(0, CY, 0.023);
  leaves.renderOrder = 1;
  room.add(sky, leaves);

  // 체리목 문틀과 황동 테두리. 색마다 한 번씩 그린다.
  const wood: THREE.BoxGeometry[] = [], brass: THREE.BoxGeometry[] = [];
  for (const x of [-W / 2, W / 2]) {
    wood.push(new THREE.BoxGeometry(0.115, H + 0.23, 0.16).translate(x, CY, 0.065));
    brass.push(new THREE.BoxGeometry(0.015, H + 0.12, 0.018).translate(x * 0.971, CY, 0.149));
  }
  for (const y of [CY - H / 2, CY + H / 2]) {
    wood.push(new THREE.BoxGeometry(W + 0.29, 0.12, 0.23).translate(0, y, 0.08));
    brass.push(new THREE.BoxGeometry(W + 0.29, 0.014, 0.015).translate(0, y + 0.034, 0.199));
  }
  for (const x of mullions) wood.push(new THREE.BoxGeometry(0.048, H, 0.088).translate(W * x, CY, 0.075));
  for (const y of rails) wood.push(new THREE.BoxGeometry(W, 0.04, 0.076).translate(0, CY + H * y, 0.064));
  brass.push(new THREE.BoxGeometry(W + 0.78, 0.04, 0.04).translate(0, 3.22, 0.24));
  room.add(
    new THREE.Mesh(mergeGeometries(wood), new THREE.MeshStandardMaterial({ color: '#824526', roughness: 0.52 })),
    new THREE.Mesh(mergeGeometries(brass), new THREE.MeshStandardMaterial({ color: '#ffca73', metalness: 0.45, roughness: 0.38 })),
  );
  for (const g of [...wood, ...brass]) g.dispose();

  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: maps.sun, side: THREE.BackSide, color: '#ffbc65', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const floor = spill.geometry.attributes.position as THREE.BufferAttribute;
  floor.setUsage(THREE.DynamicDrawUsage);
  spill.frustumCulled = false;
  spill.renderOrder = 2;
  room.add(spill);
  const silk = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.76, side: THREE.DoubleSide, depthWrite: false,
  });
  silk.forceSinglePass = true;
  const cols = high ? 52 : 30, rows = high ? 25 : 16;
  const curtains = [-1, 1].map(side => {
    const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    pos.setUsage(THREE.DynamicDrawUsage);
    const tint = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', tint);
    const fabric = new THREE.Mesh(geo, silk);
    fabric.frustumCulled = false;
    fabric.renderOrder = 3;
    room.add(fabric);
    return { side, pos, tint };
  });

  const sprite = paint(32);
  const glow = sprite.createRadialGradient(500, 500, 0, 500, 500, 500);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.25, '#ffebadbe');
  glow.addColorStop(1, '#ffda8300');
  sprite.fillStyle = glow;
  sprite.fillRect(0, 0, 1000, 1000);
  const count = high ? 145 : 64;
  const motes = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', motes),
    new THREE.PointsMaterial({ map: texture(sprite), size: 0.042, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  dust.frustumCulled = false;
  dust.renderOrder = 4;
  room.add(dust);

  const butterfly = buildWaltzFlight();
  scene.add(butterfly.root);
  let frozen = false;
  return {
    update(b: Beat) {
      butterfly.update(b);
      if (frozen && !b.motion) return;
      frozen = !b.motion;
      const t = b.motion ? b.t : 0;
      const bar = b.motion ? b.bar - 1 + b.phase : 0;
      // 한 마디에 한 번 부풀고 둘째·셋째 박은 작은 파동이 아래로 전해진다.
      const sway = Math.sin(bar * TAU - 0.65);
      const gust = 0.48 + 0.26 * Math.sin(t * 0.91) + 0.14 * sway + 0.12 * Math.sin(t * 0.35);
      const strength = b.motion ? b.stage * (0.86 + 0.12 * b.level + 0.02 * b.accent) : 1;
      sky.material.color.setScalar(0.75 + strength * 0.82);
      leaves.position.x = Math.sin(t * 0.84) * 0.025;
      leaves.rotation.z = 0.016 * gust;
      for (const { side, pos, tint } of curtains) {
        for (let j = 0; j <= rows; j++) {
          const down = j / rows;
          const ripple = Math.sin(3 * TAU * bar - 5 * down + side) * 0.013;
          const wave = Math.sin(2.4 * t - 6 * down + side);
          const wind = down * down * (gust + ripple + 0.24 * wave);
          for (let i = 0; i <= cols; i++) {
            const u = i / cols, idx = j * (cols + 1) + i;
            const fold = u * TAU * 4.65 + 1.3 * wind + down * 0.75;
            const x = side * (0.99 + u * 0.94 + down * (0.18 - u * 0.07) - wind * (1 - u) * 0.39);
            const y = 3.22 - down * (3.135 - 0.09 * wind * wind + 0.022 * Math.sin(fold));
            const z = 0.29 + 0.065 * Math.sin(fold) + down * (0.24 + 0.09 * wave + ripple) + 0.45 * wind;
            pos.setXYZ(idx, x, y, z);
            const lit = (0.41 + 0.32 * Math.cos(fold + 0.5) + 0.19 * (1 - u)) * (0.55 + 0.45 * strength);
            const hem = (i === 0 || j === rows) ? 0.56 : 1;
            tint.setXYZ(idx, lit * (1.74 - 1.24 * u) * hem, lit * (1.27 - 0.51 * u) * hem, lit * (0.82 + 0.29 * u) * hem);
          }
        }
        pos.needsUpdate = tint.needsUpdate = true;
      }
      for (let i = 0; i < 4; i++) {
        const v = i < 2 ? 1 : 0;
        const z = 0.55 + v * (5.15 + 0.14 * Math.sin(t * 0.29));
        floor.setXYZ(i, (i % 2 - 0.5) * W + z * (-0.25 + 0.026 * sway), 0.006, z);
      }
      floor.needsUpdate = true;
      spill.material.opacity = strength * (0.51 + 0.09 * gust);
      dust.material.opacity = 0.86 * strength;
      for (let i = 0; i < count; i++) {
        const z = 0.32 + 3.42 * ((i * 0.618034) % 1);
        motes.setXYZ(i, 1.39 * Math.sin(34.8 * i) - z * 0.25 + Math.sin(i + t * 0.41) * 0.11,
          0.30 + (2.6 - 0.37 * z) * (0.5 + 0.48 * Math.cos(i * 77.2 + t * 0.17)), z);
      }
      motes.needsUpdate = true;
    },
    dispose() {
      butterfly.dispose();
      room.removeFromParent();
      disposeScene(room);
    },
  };
}
