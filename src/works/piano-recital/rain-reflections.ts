// 〈비가 그친 복도〉. 한 장의 창을 마루에도 뒤집어 비춘다. 별도 반사 패스나 조명은 없다.
import * as THREE from 'three';
import type { Piece } from './piece';
import type { SetPiece } from './sets';

function duskWindow(high: boolean) {
  const c = document.createElement('canvas');
  c.width = high ? 512 : 256;
  c.height = c.width * 1.5;
  const g = c.getContext('2d')!;
  g.scale(c.width / 256, c.width / 256);
  let seed = 873;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const halo = (x: number, y: number, r: number, tint: string) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, tint);
    grad.addColorStop(1, 'transparent');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // 이중 아치와 황혼 하늘
  g.beginPath();
  g.arc(128, 128, 114, Math.PI, 2 * Math.PI);
  g.lineTo(242, 367);
  g.lineTo(14, 367);
  g.closePath();
  g.strokeStyle = '#0b101e';
  g.lineWidth = 24;
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = '#a38669';
  g.stroke();
  g.clip();
  const sky = g.createLinearGradient(0, 0, 0, 375);
  sky.addColorStop(0, '#10203e');
  sky.addColorStop(0.44, '#4074a9');
  sky.addColorStop(0.67, '#e2b493');
  sky.addColorStop(0.84, '#273956');
  sky.addColorStop(1, '#10142b');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 384);
  halo(164, 144, 92, '#a8e1ff90');
  // 건물들이 겹치며 저녁이 내려앉는 수평선. 불 몇 개만 짙은 빛을 남긴다.
  for (const [layer, ink] of ['#516086', '#253858', '#131d37'].entries()) {
    for (let x = 0; x < 256;) {
      const w = 12 + rand() * 31;
      const top = 191 + layer * 43 + rand() * 52;
      g.fillStyle = ink;
      g.fillRect(x, top, w + 1, 384 - top);
      g.fillRect(x + w * 0.4, top - 7, w * 0.37, 7);
      if (rand() > 0.5) g.fillRect(x + w * 0.6, top - 28, 1.1, 28);
      for (let y = top + 7; y < 366; y += 9) {
        if (rand() < 0.64) continue;
        g.fillStyle = rand() < 0.75 ? '#ffc67d' : '#a6d6f0';
        g.fillRect(x + 4, y, 3, 4);
        if (w > 20) g.fillRect(x + 11, y, 3, 4);
      }
      x += w;
    }
  }
  for (const x of [37, 75, 133, 198, 213]) {
    const y = 244 + rand() * 68;
    halo(x, y, 24, '#ff9228be');
    halo(x, y, 6, '#fffac5');
  }
  // 유리 위에 남은 빗방울과 창살
  for (let i = 0; i < 400; i++) {
    const x = rand() * 256, y = rand() * 384;
    g.fillStyle = '#d4efff42';
    g.fillRect(x, y, 1.4, 2);
    g.fillStyle = '#bce4ff22';
    g.fillRect(x, y, 0.9, -32 * rand() ** 5);
  }
  g.strokeStyle = '#121729';
  g.lineWidth = 6;
  g.beginPath();
  for (const x of [71, 128, 185]) {
    g.moveTo(x, 128);
    g.lineTo(x, 375);
  }
  for (const y of [128, 255]) {
    g.moveTo(0, y);
    g.lineTo(256, y);
  }
  for (let i = 1; i <= 3; i++) {
    g.moveTo(128, 128);
    g.lineTo(128 + Math.cos(i * Math.PI / 4) * 120, 128 - Math.sin(i * Math.PI / 4) * 120);
  }
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// x는 객석 쪽 길이, y는 창빛의 폭. 빗방울의 원은 실제 무대의 미터 단위로 퍼진다.
const waterFragment = /* glsl */ `
  varying vec2 vPoint;
  uniform sampler2D sky;
  uniform vec2 sizeM;
  uniform vec2 impact;
  uniform float age, time, light, gold, reflection;
  float stripe(float a, float w) { return w*w / (w*w + a*a); }
  void main(){
    vec2 p = vPoint;
    // 젖은 마루의 반사는 길게 늘어지고 가장자리로 갈수록 나뭇결이 드러난다.
    float mask = (1. - smoothstep(.18, .995, abs(p.x))) * (1. - smoothstep(.46, .99, abs(p.y)));
    if (mask < .001) discard;
    vec2 d = p*sizeM*.5-impact;
    float r = length(d);
    float wave = r - .37*age;
    float alive = 1. - smoothstep(.05, 1.65, age);
    float width = max(.008, .5 * fwidth(r));
    float crest = (stripe(wave,width) + .53*stripe(wave+.079,width) + .20*stripe(wave+.14,width))*alive;
    float bend = alive*sin(wave*68.)*stripe(wave+.045,.105);
    float small = sin(p.x*113. + p.y*7. + time) + .5*sin(p.x*193. - p.y*14. - time*1.4);
    float line = p.y + .007*small + .052*bend + .008*sin(p.x*29. + time*.7);
    vec4 glass = texture2D(sky, vec2(.5 - .5*line, .47 + .48*p.x + .012*small + .063*bend));
    vec3 ink = glass.rgb * vec3(.64, .83, .97);
    vec3 amber = vec3(1., .52, .19);
    float trail = stripe(line - .16, .025) + .42*stripe(line - .29, .016) + .21*stripe(line + .32, .02);
    ink += amber * gold * trail * (.31 + .13*small) * (1. - abs(p.x));
    vec3 glint = mix(vec3(.53, .77, 1.), amber, stripe(line - .18, .18));
    float sheen = mask * reflection * glass.a;
    gl_FragColor = vec4((ink + glint * crest * .67) * light, min(.82, sheen + mask * crest * .51));
  }
`;

export function buildRainReflections(scene: THREE.Scene, high: boolean, piece: Piece): SetPiece {
  const sky = duskWindow(high);
  const group = new THREE.Group();
  group.name = 'rain-reflections';
  scene.add(group);
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 2.91),
    new THREE.MeshBasicMaterial({ map: sky, alphaTest: 0.5 }),
  );
  pane.position.set(-3.88, 1.59, 0.62);
  pane.rotation.y = Math.PI / 2;
  group.add(pane);

  const patch = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pools = [
    // 객석 왼쪽 창 아래, 피아노 뚜껑 너머, 뒤로 물러날 때 보이는 무대 앞쪽
    [-1.64, 1.08, 5.05, 2.26, .14, .62],
    [.93, -1.54, 3.52, 1.95, .48, .18],
    [.84, 1.31, 3.20, 1.78, .19, .24],
  ].map(([x, z, w, h, angle, reflection]) => {
    const uniforms = {
      sky: { value: sky }, reflection: { value: reflection }, sizeM: { value: new THREE.Vector2(w, h) },
      impact: { value: new THREE.Vector2() }, age: { value: 10 },
      time: { value: 0 }, light: { value: 1 }, gold: { value: 1 },
    };
    const mesh = new THREE.Mesh(patch, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vPoint;
        void main(){
          vPoint = position.xz*2.;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: waterFragment,
    }));
    mesh.position.set(x, .004, z);
    mesh.scale.set(w, 1, h);
    mesh.rotation.y = -angle;
    mesh.renderOrder = 2;
    group.add(mesh);
    return { mesh, uniforms, x, z, cos: Math.cos(angle), sin: Math.sin(angle) };
  });

  const drop = new THREE.Mesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 2.1, 2.5), transparent: true, depthWrite: false }),
  );
  drop.visible = false;
  drop.renderOrder = 3;
  group.add(drop);
  // 한 화음은 한 방울로 읽는다. 가까운 두 타건은 비워 두고 물결이 먼저 번지도록 한다.
  const strikes: { t: number; pool: number; x: number; z: number }[] = [];
  const order = [0, 1, 0, 2, 1, 0, 1, 2];
  for (const note of piece.notes) {
    const i = strikes.length;
    if (i && note.t - strikes[i - 1].t < .94) continue;
    const pool = order[i % order.length];
    strikes.push({ t: note.t, pool, x: .19 * Math.sin(i * 2.4), z: .08 * Math.cos(note.midi) });
  }
  return {
    update(b) {
      const t = b.motion ? b.t : 0;
      const warmth = b.motion ? THREE.MathUtils.smoothstep(b.bar + b.phase, 22, 29) : 0;
      pane.material.color.setScalar(.79 + .34 * warmth);
      drop.visible = false;
      for (const { uniforms: u } of pools) {
        u.time.value = t;
        u.age.value = 10;
        u.impact.value.set(0, 0);
        u.light.value = .73 + .33 * b.stage;
        u.gold.value = .57 + .66 * warmth;
      }
      if (!b.motion) return;
      for (const strike of strikes) {
        const age = t - strike.t;
        if (age > 1.65) continue;
        if (age < -.72) break;
        const p = pools[strike.pool];
        if (age < 0) {
          // 자유 낙하. 물에 닿는 좌표와 퍼지는 원의 중심을 맞춘다.
          drop.visible = true;
          drop.position.set(
            p.x + p.cos * strike.x - p.sin * strike.z,
            .015 - age * 7.1 - 4.9 * age * age,
            p.z + p.sin * strike.x + p.cos * strike.z,
          );
          drop.scale.set(.008, .019 + .052 * (1 + age / .72), .008);
          drop.material.opacity = .84 * THREE.MathUtils.smoothstep(age, -.72, -.53);
        } else {
          p.uniforms.impact.value.set(strike.x, strike.z);
          p.uniforms.age.value = age;
        }
      }
    },
    dispose() {
      scene.remove(group);
      pane.geometry.dispose();
      pane.material.dispose();
      sky.dispose();
      patch.dispose();
      for (const p of pools) p.mesh.material.dispose();
      drop.geometry.dispose();
      drop.material.dispose();
    },
  };
}
