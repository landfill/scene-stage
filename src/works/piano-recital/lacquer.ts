// 그랜드 피아노의 래커. 반사 카메라를 한 대 더 돌리지 않고, 보는 방향을
// 반사시켜 실제 철골·건반 치수로 구운 평면과 객석 조명에 닿는 자리를 구한다.
import * as THREE from 'three';
import type { Mood } from './sets';

type Plan = {
  outline: [number, number][];
  holes: [number, number, number, number][];
  braces: number[][];
  strings: number[];
  blackKeys: number[];
  width: number;
  length: number;
  front: number;
  keyTop: number;
  whiteWidth: number;
  stringHeight: number;
};

function reflectionMap(plan: Plan) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1152;
  const g = c.getContext('2d')!;
  const { width, length, front, outline, holes, braces, strings } = plan;
  // x축은 건반의 좌우, 세로는 건반 앞끝에서 꼬리까지의 거리(m).
  g.scale(c.width / width, c.height / (length + front));
  g.translate(width / 2, 0);
  g.fillStyle = '#e4d3b5';
  g.fillRect(-26 * plan.whiteWidth, 0, 52 * plan.whiteWidth, .15);
  g.fillStyle = '#201c28';
  for (let i = -26; i <= 26; i++) g.fillRect(i * plan.whiteWidth, 0, .0018, .15);
  for (const x of plan.blackKeys) g.fillRect(x - .006, .055, .012, .095);
  g.translate(0, front);
  g.beginPath();
  for (const [x, s] of outline) g.lineTo(x, s);
  g.closePath();
  g.clip();
  const brass = g.createLinearGradient(-.64, .53, .52, 1.32);
  brass.addColorStop(0, '#966334');
  brass.addColorStop(.31, '#ffe5a0');
  brass.addColorStop(.36, '#deb572');
  brass.addColorStop(.67, '#b47837');
  brass.addColorStop(1, '#ffda80');
  g.fillStyle = brass;
  g.fillRect(-width / 2, 0, width, length);
  g.strokeStyle = '#7b2423';
  g.lineWidth = .085;
  g.stroke();
  for (const [x, y, rx, ry] of holes) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    g.fillStyle = '#412225';
    g.fill();
    g.strokeStyle = '#fce09f';
    g.lineWidth = .011;
    g.stroke();
  }
  for (let j = 0; j < strings.length; j += 6) {
    const x = strings[j];
    g.fillStyle = '#543520';
    g.fillRect(x, -strings[j + 2] - front, .002, strings[j + 2] - strings[j + 5]);
    g.fillStyle = '#fff7c8';
    g.fillRect(x, .15, .006, .034);
  }
  for (const [x, y, x1, y1, w] of braces) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x1, y1);
    g.strokeStyle = '#60301a';
    g.lineWidth = w;
    g.stroke();
    g.strokeStyle = '#ffdf93';
    g.lineWidth = w * .62;
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

export function concertLacquer(plan: Plan, mood: Mood) {
  return new THREE.ShaderMaterial({
    uniforms: {
      planView: { value: reflectionMap(plan) },
      dimensions: { value: new THREE.Vector4(plan.width, plan.length + plan.front, plan.keyTop, plan.stringHeight) },
      warm: { value: new THREE.Color(mood.key) },
      cool: { value: new THREE.Color(mood.up).lerp(new THREE.Color('#a6c4fc'), .28) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vSurface;
      void main() {
        vec4 point = modelMatrix * vec4(position, 1.);
        vSurface = point.xyz;
        gl_Position = projectionMatrix * viewMatrix * point;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vSurface;
      uniform sampler2D planView;
      uniform vec4 dimensions;
      uniform vec3 warm, cool;
      void main() {
        vec3 p = vSurface;
        vec3 normal = normalize(cross(dFdx(p), dFdy(p)));
        vec3 eye = normalize(cameraPosition - p);
        vec3 ray = reflect(-eye, normal);
        float grazing = pow(1. - clamp(dot(normal, eye), 0., 1.), 4.);
        // 객석을 감싼 푸른 벽등, 천장 조명판과 호박색 마루의 반사.
        vec3 wall = normalize(ray + (p - vec3(0., 1.07, -.25)) / 5.4);
        float az = atan(wall.z, wall.x) * 3.81972;
        float fixture = abs(fract(az) - .5);
        float strip = .60 * (1. - smoothstep(.015, .048, fixture))
                    + .14 * (1. - smoothstep(.045, .24, fixture));
        float horizon = 1. - smoothstep(.045, .54, abs(wall.y - .07));
        float bank = smoothstep(.52, .81, wall.y) * (1. - smoothstep(.83, .89, wall.y));
        vec3 ink = vec3(.004, .005, .009);
        ink += warm * (.004 + .008 * max(0., -wall.y));
        ink += cool * (.021 + .172 * strip) * horizon;
        ink += warm * (.018 * max(0., wall.y) + .11 * bank);
        // 열린 뚜껑의 안쪽과 건반 위 이름판. 겹치지 않는 두 높이에 같은 평면도를 쓴다.
        float lid = step(.91, p.y) * step(.45, -normal.y);
        float board = step(.8, normal.z) * step(-.17, p.z) * step(p.z, -.135) * step(p.y, .79);
        if ((lid + board) > 0. && ray.y < -.01) {
          float y = mix(dimensions.z, dimensions.w, lid);
          vec2 at = p.xz + ray.xz * ((y - p.y) / ray.y);
          vec2 uv = vec2(.5, 1.) + at / dimensions.xy;
          vec4 surface = texture2D(planView, uv);
          float inside = step(0., min(uv.x, uv.y)) * step(max(uv.x, uv.y), 1.);
          float plane = lid > .5 ? step(at.y, -.17) : step(-.16, at.y);
          ink += surface.rgb * surface.a * inside * plane * mix(.085, .152, lid) * mix(vec3(1.), warm, .44);
        }
        gl_FragColor = vec4(ink * (1. + grazing * 1.8), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
