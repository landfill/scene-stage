// 〈창가의 등불〉. 아치 너머 밤 풍경과 점등 순서를 한 번만 그린다.
// 연주 중에는 마디 시각만 바꿔 집집마다 불을 켜고 마지막 악구에 별을 드러낸다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { disposeScene } from '../dispose';
import type { Beat, SetPiece } from './sets';

const W = 3.8, H = 3.25, R = W / 2, spring = 2.49;
const PI = Math.PI;
const width = 1140, height = 975;

function city(high: boolean) {
  const canvas = () => {
    const c = document.createElement('canvas');
    c.width = high ? width : width / 2;
    c.height = high ? height : Math.ceil(height / 2);
    const ctx = c.getContext('2d')!;
    ctx.scale(c.width / width, c.height / height);
    return ctx;
  };
  let seed = 1967;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const view = canvas(), mask = canvas();
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    view.fillStyle = color;
    view.fillRect(x, y, w, h);
  };
  const disk = (x: number, y: number, r: number, color: string | CanvasGradient) => {
    view.fillStyle = color;
    view.beginPath();
    view.arc(x, y, r, 0, 2 * PI);
    view.fill();
  };
  const polygon = (color: string, ...pts: number[]) => {
    view.fillStyle = color;
    const path = new Path2D();
    for (let i = 0; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
    view.fill(path);
    return path;
  };

  const sky = view.createLinearGradient(0, 0, 0, 660);
  for (const [i, shade] of ['#081034', '#1b2f6b', '#465dae', '#8c78b2', '#ed9a85'].entries()) {
    sky.addColorStop(i / 4, shade);
  }
  view.fillStyle = sky;
  view.fillRect(0, 0, width, height);
  const mx = 330, my = 366;
  const halo = view.createRadialGradient(mx, my, 48, mx, my, 315);
  halo.addColorStop(0, '#fff4decf');
  halo.addColorStop(.27, '#ffd8a73d');
  halo.addColorStop(1, '#c9ccff00');
  disk(mx, my, 315, halo);
  disk(mx, my, 64, '#fff2c9');
  disk(mx - 9, my - 4, 54, '#fff8da');
  // 하늘 위로 가늘게 풀어지는 구름과 수평의 노을.
  for (let i = 0; i < 34; i++) {
    const x = rand() * (width + 250) - 190, y = 256 + rand() * 305, w = 50 + rand() * 270;
    if (Math.abs(y - my) < 46 && x < mx + 66 && x + w > mx - 66) continue;
    polygon(i % 3 ? '#ffd2c33d' : '#343c7f40', x, y, x + .4 * w, y - 8, x + w, y - 13, x + .62 * w, y - 4);
  }

  // 마스크의 R은 창불, G는 별, B는 각각의 밝기에 점등 순서를 곱한 값.
  // 축소 필터에서도 어두운 가장자리와 중심이 동시에 밝아진다.
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, width, height);
  for (let i = 0; i < 160; i++) {
    const x = rand() * width, y = rand() * 445;
    if (Math.hypot(x - mx, y - my) < 101) continue;
    const r = i % 9 === 0 ? 4.8 : 1.1 + 1.7 * rand();
    mask.fillStyle = 'rgb(0,255,' + Math.floor(rand() * 255) + ')';
    mask.beginPath();
    mask.arc(x, y, r, 0, 2 * PI);
    mask.fill();
    if (r > 4) {
      mask.fillRect(x - 1, y - 13, 2, 26);
      mask.fillRect(x - 10, y - 1, 20, 2);
    }
  }

  // 먼 지붕 위의 종탑과 돔. 처마마다 달을 향한 얇은 빛을 하나씩 놓는다.
  mask.fillStyle = '#000';
  for (let i = 0; i < 90; i++) rect('#52528b', rand() * width, 521 + 55 * rand(), 12 + 28 * rand(), 130);
  for (const [x, y, r] of [[118, 443, 29], [831, 427, 52], [919, 480, 22]]) {
    const ink = '#31386e';
    rect(ink, x - r, y, r * 2, 198);
    mask.fillRect(x - r, y, r * 2, 198);
    if (r > 30) {
      disk(x, y, r, ink);
      mask.beginPath();
      mask.arc(x, y, r, 0, 2 * PI);
      mask.fill();
      mask.fillRect(x - 7, y - r - 50, 14, 54);
      disk(x - 8, y - 7, r * .81, '#414a86');
      rect(ink, x - 7, y - r - 19, 14, 24);
      rect(ink, x - 2, y - r - 50, 4, 38);
    } else mask.fill(polygon(ink, x - r - 4, y, x, y - r * 4, x + r + 4, y));
    rect('#1e284d', x - r - 6, y, 2 * r + 12, 9);
    for (let j = -1; j <= 1; j++) rect('#ffd599', x + j * r * .55 - 3, y + 18, 6, 20);
  }
  for (const [row, wall] of ['#353968', '#25294e', '#131835'].entries()) {
    let x = -24;
    while (x < width) {
      const w = 49 + 16 * row + rand() * 46, y = 553 + 69 * row + rand() * 35;
      const roof = y - 18 - 14 * rand();
      const ink = ['#262c56', '#191e40', '#0d1027'][row];
      rect(wall, x, y, w, 755 - y);
      rect(ink, x + .75 * w, y, .25 * w, 755 - y);
      // 앞줄 지붕과 벽에 가려진 뒷집 창불도 함께 지운다.
      mask.fillStyle = '#000';
      mask.fillRect(x, y, w, 755 - y);
      mask.fill(polygon(ink, x - 3, y, x + 12, roof, x + w - 9, roof, x + w + 3, y));
      rect(ink, x + .62 * w, roof - 16, 10, 18);
      mask.fillRect(x + .62 * w, roof - 16, 10, 18);
      rect('#9d83a0', x + 12, roof, w - 21, 2);
      const cols = Math.floor(w / (17 + 3 * row));
      for (let j = 0; j < cols; j++) {
        const wx = x + (j + .5) * w / cols - 4;
        for (let wy = y + 11; wy < 728; wy += 23 + 4 * row) {
          const lit = rand(), h = 10 + row * 3;
          rect(lit < .14 ? '#ffca79' : ink, wx, wy, 8, h);
          if (lit > .57) {
            mask.fillStyle = 'rgb(255,0,' + Math.floor(255 * rand()) + ')';
            mask.fillRect(wx, wy, 8, h);
          }
        }
      }
      x += w;
    }
  }

  // 돌다리 아래, 달과 강변 가스등이 길게 비치는 강물.
  const water = view.createLinearGradient(0, 744, 0, height);
  water.addColorStop(0, '#5860a0');
  water.addColorStop(1, '#101737');
  view.fillStyle = water;
  view.fillRect(0, 744, width, height - 744);
  for (let i = 0; i < 900; i++) {
    const x = width * rand(), y = 746 + 228 * rand();
    const moon = Math.abs(x - mx) < rand() * (45 + .24 * (y - 744));
    rect(moon ? '#ffedbaaa' : '#9795d14d', x, y, 6 + rand() * 35, 1 + rand() * 3);
  }
  rect('#0d1027', 0, 734, width, 26);
  mask.fillStyle = '#000';
  mask.fillRect(0, 734, width, 26);
  for (let x = 0; x <= width; x += 190) {
    const rise = (x - 570) ** 2 * .000055;
    view.fillStyle = '#0d1027';
    view.beginPath();
    view.moveTo(x - 95, 756);
    view.lineTo(x + 95, 756);
    view.lineTo(x + 95, 858);
    view.lineTo(x + 84, 858);
    view.bezierCurveTo(x + 84, 744 + rise, x - 84, 744 + rise, x - 84, 858);
    view.lineTo(x - 95, 858);
    view.fill();
    const lamp = x + 95;
    rect('#0d1027', lamp - 2, 697, 4, 39);
    disk(lamp, 696, 6.5, '#ffdc86');
    mask.fillRect(lamp - 2, 697, 4, 39);
    mask.beginPath();
    mask.arc(lamp, 696, 6.5, 0, 2 * PI);
    mask.fill();
    for (let i = 0; i < 28; i++) rect('#ffbf6899', lamp + 42 * (rand() - .5) - 7, 860 + 115 * rand(), 2 + 21 * rand(), 3);
  }
  const map = new THREE.CanvasTexture(view.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, mask: new THREE.CanvasTexture(mask.canvas) };
}

export function buildNightWindow(scene: THREE.Scene, high: boolean): SetPiece {
  const room = new THREE.Group();
  room.name = 'night-window';
  room.position.set(-3.05, .24, -1.05);
  room.rotation.y = 1.17;
  scene.add(room);

  const path = new THREE.Shape();
  path.moveTo(-R, 0);
  path.lineTo(R, 0);
  path.lineTo(R, spring);
  path.absellipse(0, spring, R, H - spring, 0, PI, false, 0);
  path.closePath();
  const glass = new THREE.ShapeGeometry(path, 34);
  const pos = glass.attributes.position, uv = glass.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W + .5, pos.getY(i) / H);
  const layers = city(high);
  const sky = new THREE.ShaderMaterial({
    uniforms: {
      viewMap: { value: layers.map }, lightMap: { value: layers.mask }, measure: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 xy;
      void main(){
        xy = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D viewMap, lightMap;
      uniform float measure;
      varying vec2 xy;
      void main(){
        vec3 c = texture2D(viewMap,xy).rgb;
        vec3 mask = texture2D(lightMap,xy).rgb;
        float phase = mask.b / max(.001, mask.r+mask.g);
        float town = smoothstep(0.,1.5, measure - 42.*phase);
        float stars = smoothstep(0.,1.7, measure - 45. - 5.5*phase);
        c += vec3(1.45,.58,.16) * mask.r * town;
        c += vec3(2.2,2.3,2.8) * mask.g * stars;
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  room.add(new THREE.Mesh(glass, sky));

  // 월넛 창틀과 황동 띠. 홍예 중앙에서 부챗살이 퍼져 나간다.
  const walnut: THREE.BufferGeometry[] = [], brass: THREE.BufferGeometry[] = [];
  const beam = (parts: THREE.BufferGeometry[], x: number, y: number, u: number, v: number, w: number, d: number, z: number) => {
    const g = new THREE.BoxGeometry(Math.hypot(u - x, v - y) + w * .25, w, d);
    parts.push(g.rotateZ(Math.atan2(v - y, u - x)).translate((x + u) / 2, (y + v) / 2, z));
  };
  for (const s of [-1, 1]) {
    beam(walnut, R*s, 0, R*s, spring, .13, .18, .056);
    beam(brass, R*s, 0, R*s, spring, .023, .02, .154);
  }
  const arch = (angle: number) => [R * Math.cos(angle), spring + (H - spring) * Math.sin(angle)];
  for (let i = 0; i < 44; i++) {
    const [x,y] = arch(PI*i/44), [u,v] = arch(PI*(i+1)/44);
    beam(walnut, x,y,u,v,.13,.18,.056);
    beam(brass, x,y,u,v,.023,.02,.154);
  }
  for (const x of [-1.17, -.39, .39, 1.17]) beam(walnut, x,0,x,spring,.036,.085,.047);
  for (let i = 1; i < 6; i++) {
    const [x,y] = arch(PI*i/6);
    beam(brass, 0,spring,x,y,.021,.042,.048);
  }
  beam(walnut,-R,spring,R,spring,.061,.125,.065);
  beam(brass,-R,spring,R,spring,.014,.02,.134);
  beam(walnut,-R-.15,0,R+.15,0,.126,.36,.072);
  beam(brass,-R-.15,.02,R+.15,.02,.022,.018,.258);
  room.add(
    new THREE.Mesh(mergeGeometries(walnut), new THREE.MeshStandardMaterial({ color: '#452536', roughness: .54 })),
    new THREE.Mesh(mergeGeometries(brass), new THREE.MeshStandardMaterial({ color: '#ffbd60', roughness: .42, metalness: .45 })),
  );
  for (const part of [...walnut, ...brass]) part.dispose();
  return {
    update(b: Beat) {
      sky.uniforms.measure.value = b.motion ? b.bar + b.phase : 29;
    },
    dispose() {
      room.removeFromParent();
      disposeScene(room);
    },
  };
}
