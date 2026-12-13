// 〈창가에 접어 둔 햇살〉. 봄 들판과 꽃가지를 따로 그려 두고 그 사이로 제비 두 마리를 날린다.
// 햇살은 마루에만 비춰 연주자의 표정이나 피부색을 바꾸지 않는다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeScene } from '../dispose';
import type { Beat, SetPiece } from './sets';

const W = 3.9, H = 3, CY = 1.76;
const TAU = Math.PI * 2;
const stiles = [250, 1050], rails = [175, 785];

function morning(high: boolean) {
  // 유리창의 1m를 원화의 1000/3 단위로 그린다.
  const canvas = (scale = high ? 1 : .5) => {
    const c = document.createElement('canvas');
    c.width = 1300 * scale;
    c.height = 1000 * scale;
    const g = c.getContext('2d')!;
    g.scale(scale, scale);
    return g;
  };
  const texture = (g: CanvasRenderingContext2D) => {
    const t = new THREE.CanvasTexture(g.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  let seed = 110;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const sky = canvas(), tree = canvas();
  const dab = (g: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, angle = 0) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, w, h, angle, 0, TAU);
    g.fill();
  };
  const blue = sky.createLinearGradient(0, 0, 0, 655);
  blue.addColorStop(0, '#589dc5');
  blue.addColorStop(.58, '#b5e6df');
  blue.addColorStop(1, '#fff3bc');
  sky.fillStyle = blue;
  sky.fillRect(0, 0, 1300, 1000);
  for (const [x, y, r] of [[120, 416, 1.2], [900, 396, .8], [1234, 440, 1.4], [560, 155, .6]]) {
    for (let i = 0; i < 56; i++) {
      const dx = rand() * 2 - 1;
      dab(sky, '#fffbe561', x + dx * 215 * r, y - (1 - dx * dx) * rand() * 80 * r, (18 + rand() * 69) * r, 4 + rand() * 19 * r);
    }
  }
  const sun = sky.createRadialGradient(412, 328, 44, 412, 328, 371);
  sun.addColorStop(0, '#fffef2');
  sun.addColorStop(.25, '#ffefb7b3');
  sun.addColorStop(1, '#fff7ae00');
  sky.fillStyle = sun;
  sky.fillRect(0, 0, 1300, 1000);

  // 겹쳐진 구릉 사이로 보이는 붉은 기와집과 유채밭.
  for (const [i, color] of ['#94bfac', '#6da094', '#94ba72', '#dbd755', '#87af54', '#3e8160'].entries()) {
    sky.beginPath();
    sky.moveTo(0, 1000);
    for (let x = 0; x <= 1300; x += 5) {
      const y = 496 + i * 81 + 53 * Math.cos(x * .005 + i * 2) + 17 * Math.sin(x * .013 + i);
      sky.lineTo(x, y + rand() * 8);
    }
    sky.lineTo(1300, 1000);
    sky.fillStyle = color;
    sky.fill();
    if (i !== 2) continue;
    for (const [x, y] of [[718, 627], [771, 616], [883, 658]]) {
      sky.fillStyle = '#fff3cd';
      sky.fillRect(x, y, 70, 51);
      sky.fillStyle = '#bd6950';
      sky.beginPath();
      sky.moveTo(x - 9, y);
      sky.lineTo(x + 12, y - 28);
      sky.lineTo(x + 60, y - 28);
      sky.lineTo(x + 77, y);
      sky.fill();
      sky.fillStyle = '#525869';
      for (let j = 0; j < 3; j++) sky.fillRect(x + 11 + 19 * j, y + 10, 8, 12);
    }
    for (const x of [672, 688, 849, 968, 985, 1002]) dab(sky, '#39776b', x, 649, 12, 62 + rand() * 59);
  }
  for (let i = 0; i < 1200; i++) {
    const x = rand() * 1300, y = 725 + rand() * 284;
    const r = 1 + (y - 725) / 42;
    dab(sky, ['#fff08b', '#ebbf35', '#fbffdb', '#9bb734'][i % 4], x, y, r + rand() * 6, .8 * r, rand() - .5);
  }

  // 나무는 화면 모서리에서만 뻗도록 해 가운데 하늘을 비워 둔다.
  function twig(x: number, y: number, a: number, len: number, n: number) {
    const u = x + len * Math.cos(a), v = y + len * Math.sin(a);
    tree.lineWidth = 2 + .88 * n * n;
    tree.strokeStyle = n > 3 ? '#544237' : '#74714a';
    tree.beginPath();
    tree.moveTo(x, y);
    tree.quadraticCurveTo((u + x) / 2, (v + y) / 2 + .09 * len, u, v);
    tree.stroke();
    if (n > 0) {
      twig(u, v, a - .26 - rand() * .51, len * .74, n - 1);
      twig(u, v, a + .32 + rand() * .46, len * .72, n - 1);
    }
    if (n > 2) return;
    const green = ['#245854', '#438162', '#82a946', '#accb48', '#ecde65'];
    for (let i = 0; i < 19; i++) {
      const dx = u + (rand() - .5) * 122, dy = v + (rand() - .5) * 108;
      const tint = Math.min(4, Math.floor(rand() * 4 + Math.max(0, 1 - Math.hypot(dx - 412, dy - 328) / 540)));
      dab(tree, green[tint], dx, dy, 9 + rand() * 19, 4 + rand() * 8, a + rand() * 3);
    }
    if (n !== 0) return;
    for (let j = 0; j < 3; j++) {
      const fx = u + rand() * 47, fy = v + rand() * 52;
      for (let i = 0; i < 5; i++) {
        const angle = TAU * i / 5;
        dab(tree, i > 2 ? '#fffce3' : '#ffdad4', fx + 8 * Math.cos(angle), fy + 8 * Math.sin(angle), 8, 5.5, angle);
      }
      dab(tree, '#f6b043', fx, fy, 4, 4);
    }
  }
  twig(-28, 537, -1.15, 245, 5);
  twig(1340, 342, 3.78, 231, 5);
  twig(-12, 839, -.92, 99, 4);
  twig(1324, 864, 4, 148, 4);

  // 창틀과 잎을 통과하는 빛은 작은 마스크에 한 번만 투영한다.
  const mask = canvas(.25);
  mask.fillStyle = '#fff';
  mask.fillRect(27, 27, 1246, 946);
  mask.globalCompositeOperation = 'destination-out';
  mask.drawImage(tree.canvas, 0, 0, 1300, 1000);
  for (const x of stiles) mask.fillRect(x - 11, 0, 22, 1000);
  for (const y of rails) mask.fillRect(0, y - 9, 1300, 18);
  const floor = canvas(.25);
  floor.filter = 'blur(3px)';
  floor.drawImage(mask.canvas, 0, 0, 1300, 1000);
  return { view: texture(sky), canopy: texture(tree), floor: texture(floor) };
}

/** 갈라진 꼬리, 흰 배, 뒤로 휜 날개. 양쪽 날개는 어깨 축에서 따로 회전시킨다. */
function swallow() {
  const bird = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const ink = '#1a2341';
  const tint = (g: THREE.BufferGeometry, shade: string) => {
    const c = new THREE.Color(shade);
    const rgb = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, c.r, c.g, c.b);
    return g.setAttribute('color', rgb);
  };
  const face = (p: number[]) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const body = [
    tint(new THREE.SphereGeometry(1, 10, 7).scale(.093, .031, .037), ink),
    tint(new THREE.SphereGeometry(1, 8, 6).scale(.057, .021, .028).translate(.017, -.015, 0), '#fff0cd'),
    tint(new THREE.SphereGeometry(.028, 8, 6).translate(.075, .011, 0), ink),
    tint(new THREE.ConeGeometry(.012, .038, 5).rotateZ(-Math.PI / 2).translate(.108, .009, 0), ink),
  ].map(g => g.toNonIndexed().deleteAttribute('normal').deleteAttribute('uv'));
  const wings = [-1, 1].map(s => {
    body.push(tint(face([-.047, 0, s*.026, -.211, -.026, s*.081, -.104, .001, 0, -.104, .001, 0, -.058, .003, 0, -.047, 0, s*.026]), ink));
    const wing = new THREE.Mesh(tint(face([
      -.048,.008,0, .04,.008,0, .046,.029,s*.09,
      -.048,.008,0, .046,.029,s*.09, -.028,.012,s*.125,
      -.028,.012,s*.125, .046,.029,s*.09, .005,.022,s*.173,
      -.028,.012,s*.125, .005,.022,s*.173, -.094,.002,s*.252,
    ]), ink), material);
    bird.add(wing);
    return wing;
  });
  bird.add(new THREE.Mesh(mergeGeometries(body), material));
  for (const g of body) g.dispose();
  bird.visible = false;
  bird.name = 'morning-swallow';
  return { bird, wings };
}

export function buildMorningWindow(scene: THREE.Scene, high: boolean): SetPiece {
  const room = new THREE.Group();
  room.name = 'morning-window';
  room.position.set(-3.05, 0, -1.05);
  room.rotation.y = 1.17;
  scene.add(room);

  const maps = morning(high);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(W + .12, H + .1), new THREE.MeshBasicMaterial({ map: maps.view }));
  sky.position.set(0, CY, -.14);
  const leaves = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({
    map: maps.canopy, transparent: true, depthWrite: false,
  }));
  leaves.position.y = CY;
  leaves.renderOrder = 1;
  room.add(sky, leaves);

  const frame: THREE.BoxGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    frame.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  for (const s of [-1, 1]) {
    box(.15, H + .15, .31, s * W / 2, CY, 0);
    box(W + .29, .13, .35, 0, CY + s * H / 2, .02);
    box(.048, H, .038, s * (W / 2 - .066), CY, .16);
  }
  box(W + .4, .06, .46, 0, CY - H / 2 + .076, .09);
  for (const x of stiles) box(.062, H, .105, (x - 650) * .003, CY, .064);
  for (const y of rails) box(W, .048, .085, 0, CY + (500 - y) * .003, .062);
  room.add(new THREE.Mesh(mergeGeometries(frame), new THREE.MeshStandardMaterial({
    color: '#e5dbb4', emissive: '#907556', roughness: .65,
  })));
  for (const g of frame) g.dispose();

  const shaft = new THREE.PlaneGeometry(W, 5).rotateX(Math.PI / 2)
    .applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, 0, -.24, 0));
  const sunlight = new THREE.Mesh(shaft, new THREE.MeshBasicMaterial({
    map: maps.floor, color: '#ffcb6e', side: THREE.BackSide, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sunlight.position.set(-.6, .006, 3);
  sunlight.renderOrder = 2;
  room.add(sunlight);
  const pair = [swallow(), swallow()];
  for (const { bird } of pair) room.add(bird);
  return {
    update(b: Beat) {
      const t = b.motion ? b.t : 0;
      const wind = .7 * Math.sin(.94 * t) + .3 * Math.sin(2.74 * t);
      leaves.position.x = wind * .026;
      leaves.rotation.z = .009 * Math.sin(.81 * t);
      sunlight.position.x = -.6 + .038 * wind;
      sunlight.material.opacity = b.motion ? (.4 + b.level * .07 + wind * .04) * b.stage : .4;
      // 35~37마디. 두 번째 제비는 살짝 뒤늦게 내려앉듯 선회한다. 박자 이동에도 궤적을 보존한다.
      for (let i = 0; i < pair.length; i++) {
        const { bird, wings } = pair[i];
        const u = (b.bar + b.phase - 35 - i * .35) / 2.65;
        bird.visible = b.motion && u > 0 && u < 1;
        if (!bird.visible) continue;
        const glide = THREE.MathUtils.smoothstep(u, .28, .45) * (1 - THREE.MathUtils.smoothstep(u, .64, .72));
        const flap = (.92 - .8 * glide) * Math.sin(TAU * (t * 4.1 + i * .47));
        const bank = .55 * Math.sin(TAU * u + 1.2) - .24;
        const arc = TAU * u + i * .5;
        bird.position.set((u - .5) * 3.54, 2.19 - .19 * Math.cos(arc) - .25 * i + .016 * flap, -.069);
        bird.rotation.z = .31 * Math.sin(arc);
        const scale = (1 - .15 * i) * THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0, .08);
        bird.scale.set(scale, scale, .22 * scale);
        wings[0].rotation.x = bank + flap;
        wings[1].rotation.x = bank - flap;
      }
    },
    dispose() {
      room.removeFromParent();
      disposeScene(room);
    },
  };
}
