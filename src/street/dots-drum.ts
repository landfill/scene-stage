import * as THREE from 'three';
import { ballRadius } from './dots-motion';
import { capsulePile } from './dots-pile';
import { caps } from './keycaps';
import { rng } from './layout';
import { imageTex } from './textures';

// 실물의 흰 종이 슬리브와 투명 창. 거리에 이미 쓰는 작은 키링 그림만 재사용한다.
function cartonFace(g: CanvasRenderingContext2D, index: number, image?: HTMLImageElement) {
  const paper = g.createLinearGradient(0, 0, 24, 192);
  paper.addColorStop(0, '#fcfcff');
  paper.addColorStop(.84, '#eef0f4');
  paper.addColorStop(1, '#c2c9d3');
  g.fillStyle = paper;
  g.fillRect(0, 0, 144, 192);
  const liner = g.createLinearGradient(0, 22, 0, 167);
  liner.addColorStop(0, '#858c9a');
  liner.addColorStop(.22, '#d9e0e9');
  liner.addColorStop(.8, '#f0f3f8');
  liner.addColorStop(1, '#aab2be');
  g.fillStyle = liner;
  g.beginPath();
  g.roundRect(7, 14, 130, 155, 7);
  g.fill();
  if (image) {
    g.save();
    g.shadowColor = '#23344970';
    g.shadowBlur = 9;
    g.shadowOffsetY = 6;
    g.drawImage(image, 18, 0, 156, 192, 9, 14, 126, 155);
    g.restore();
  } else {
    g.fillStyle = caps[index].color;
    g.beginPath();
    g.arc(72, 78, 36, 0, 2 * Math.PI);
    g.fill();
  }
  g.fillStyle = '#545965';
  g.font = 'bold 15px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('ChatGPT', 72, 185);
}

// 원통 가장자리의 길게 비치는 조명과 위아래 테두리 그림자.
export function drumGlass() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying float vSide, vHeight;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vec3 n = normalMatrix * normal;
        vSide = dot(n, normalize(cross(vec3(0., 1., 0.), -p.xyz)));
        vHeight = uv.y;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying float vSide, vHeight;
      void main() {
        float x = vSide + .025 * vHeight;
        float strip = 1. - smoothstep(.013, .05, abs(x + .73));
        float window = 1. - smoothstep(.02, .14, abs(x - .85));
        float reflection = (.22 * strip + .13 * window) * (.45 + .55 * vHeight);
        float shade = .36 * smoothstep(.30, .53, abs(vHeight - .5)) + .25 * smoothstep(.88, 1., abs(x));
        float alpha = .025 + reflection + shade;
        gl_FragColor = vec4(mix(vec3(.018,.03,.052), vec3(.91,.97,1.), reflection / alpha), alpha);
      }`,
  });
}

// 4종의 포장 상자와 공통 투명 캡슐을 각각 인스턴싱한다. 이음선과 반사광은
// 구 표면에서 계산하므로 뒤쪽 반원의 선이 앞쪽 상자를 가리지 않는다.
export function buildDrum(scene: THREE.Scene, origin: THREE.Matrix4) {
  const random = rng(192);
  const pile = capsulePile();
  const shell = new THREE.InstancedMesh(new THREE.SphereGeometry(ballRadius, 20, 14),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `
        varying vec3 vN, vEye;
        varying float vSeam;
        void main() {
          vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.);
          vEye = -p.xyz;
          vN = normalMatrix * mat3(instanceMatrix) * normal;
          vSeam = normal.y;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec3 vN, vEye;
        varying float vSeam;
        void main() {
          vec3 n = normalize(vN);
          float edge = 1. - clamp(dot(n, normalize(vEye)), 0., 1.);
          float rim = edge * edge;
          float aa = max(fwidth(vSeam), .001);
          float seam = 1. - smoothstep(0., .019 + aa, abs(vSeam));
          seam *= min(1., .036 / aa);
          // 통 위의 가로 조명, 창가의 세로 반사, 바닥의 푸른 반사광.
          vec2 top = (n.xy - vec2(-.27, .64)) * vec2(3.4, 12.);
          vec2 side = (n.xy - vec2(.78, .19)) * vec2(18., 3.6);
          float shine = exp(-dot(top, top)) + .58 * exp(-dot(side, side));
          vec3 glass = mix(vec3(.055,.105,.18), vec3(.68,.83,.97), smoothstep(-.8,.6,n.y));
          vec3 rgb = mix(glass, vec3(1.22, 1.26, 1.34), min(1., shine * 2. + seam * .5));
          float alpha = .038 + .72 * rim + .27 * seam + .94 * shine;
          gl_FragColor = vec4(rgb, min(.96, alpha));
        }`,
    }), pile.length);
  // 양쪽 창에는 키캡이 보이고 좁은 면은 접힌 흰 종이다.
  const carton = new THREE.BoxGeometry(.117, .157, .066);
  const uv = carton.attributes.uv;
  const shade = [];
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    if (face < 4) uv.setXY(i, .02, uv.getY(i));
    const light = [.65, .52, 1, .38, 1, .88][face];
    shade.push(light, light, light);
  }
  carton.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  const boxes = caps.map((_, index) => {
    const map = imageTex(g => cartonFace(g, index), 144, 192);
    const mesh = new THREE.InstancedMesh(carton, new THREE.MeshBasicMaterial({ map, vertexColors: true }), Math.ceil(pile.length / caps.length));
    mesh.count = 0;
    mesh.name = 'capsules';
    scene.add(mesh);
    return mesh;
  });
  pile.forEach(({ x, y, z }, i) => {
    const center = origin.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const rotation = (pitch: number, yaw: number, roll: number) =>
      center.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')));
    shell.setMatrixAt(i, rotation(random() - .5, 0, (random() - .5) * 2.25));
    const box = boxes[i % caps.length];
    const yaw = Math.atan2(x, z) + (random() - .5) * 1.45;
    const roll = (random() - .5) * (random() < .3 ? 3.5 : 1.25);
    const light = (.16 + (x * x + z * z) * 2.) * (.65 + random() * .44);
    const slot = box.count++;
    box.setMatrixAt(slot, rotation((random() - .5) * 1.12, yaw, roll));
    box.setColorAt(slot, new THREE.Color(light, light, light));
  });
  shell.name = 'capsules';
  scene.add(shell);
  return (index: number, image: HTMLImageElement) => {
    const map = boxes[index].material.map!;
    cartonFace((map.image as HTMLCanvasElement).getContext('2d')!, index, image);
    map.needsUpdate = true;
  };
}
