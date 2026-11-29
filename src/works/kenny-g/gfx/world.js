// 야외 월드 공용 부품: 하늘, 복셀 바다, 지형, 나무, 갈매기, 자동차
import * as THREE from 'three';
import { Vox, GLOW, METAL, rng, lerpColor, materials } from './voxel.js';
import { softSprite } from './fx.js';

// ── 하늘 돔 (그라디언트 + 태양 + 별 + 구름 밴드)
export function makeSky(o = {}) {
  const u = {
    top: { value: new THREE.Color(o.top ?? 0x1a2a55) }, mid: { value: new THREE.Color(o.mid ?? 0xc2587a) },
    hor: { value: new THREE.Color(o.hor ?? 0xffb070) }, sunDir: { value: new THREE.Vector3(...(o.sunDir ?? [0, 0.1, -1])).normalize() },
    sunCol: { value: new THREE.Color(o.sunCol ?? 0xffc080) }, stars: { value: o.stars ?? 0 }, time: { value: 0 },
    cloud: { value: o.cloud ?? 0.6 }, cloudLit: { value: new THREE.Color(o.cloudLit ?? 0xffb090) }, cloudDark: { value: new THREE.Color(o.cloudDark ?? 0x6a3a6a) },
    sunSize: { value: o.sunSize ?? 1 }, moon: { value: o.moon ?? 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      varying vec3 vD; uniform vec3 top, mid, hor, sunDir, sunCol, cloudLit, cloudDark; uniform float stars, time, cloud, sunSize, moon;
      float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vD);
        float y = d.y;
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, y));
        col = mix(col, top, smoothstep(0.18, 0.75, y));
        if (y < 0.0) col = mix(hor, mid*0.4, smoothstep(0.0,-0.4,y));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        col += sunCol * (pow(sd, 6.0)*0.35*sunSize + pow(sd, 40.0)*0.9*sunSize + pow(sd, 700.0)*4.0*sunSize);
        col += sunCol * smoothstep(0.99975, 0.99992, sd) * 6.0 * sunSize;
        // 구름
        if (cloud > 0.0 && y > 0.0) {
          vec2 p = d.xz / (y + 0.12) * 0.9 + vec2(time*0.01, 0.0);
          float c = fbm(p*vec2(1.0,2.4)) ; float m = smoothstep(0.5 - cloud*0.2, 0.9, c) * smoothstep(0.0, 0.25, y);
          vec3 cc = mix(cloudDark, cloudLit, pow(sd, 0.6) * 0.8 + 0.2 * (1.0 - y));
          col = mix(col, cc, m * 0.85);
        }
        if (stars > 0.0 && y > -0.02) {
          vec3 q = d * 90.0; vec3 g = floor(q); float r = fract(sin(dot(g, vec3(12.9898,78.233,37.719)))*43758.5453);
          float tw = 0.6 + 0.4*sin(time*2.0 + r*60.0);
          float st = step(0.985, r) * smoothstep(0.35, 0.0, length(fract(q)-0.5)) * tw;
          col += vec3(0.9,0.95,1.0) * st * stars * smoothstep(0.0, 0.2, y);
        }
        if (moon > 0.0) {
          vec3 md = normalize(vec3(-0.35, 0.42, -0.84));
          float mm = dot(d, md);
          col += vec3(1.0,0.96,0.85) * smoothstep(0.9988, 0.9994, mm) * 3.0 * moon;
          col += vec3(0.7,0.8,1.0) * pow(max(mm,0.), 60.0) * 0.5 * moon;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return { mesh, u, follow(camera, t) { mesh.position.copy(camera.position); u.time.value = t; } };
}

// ── 복셀 바다 (인스턴싱, 월드 좌표 기반 파도)
export function makeOcean(o = {}) {
  const nx = o.nx ?? 96, nz = o.nz ?? 72, cell = o.cell ?? 0.7, y0 = o.y ?? 0, amp = o.amp ?? 0.16;
  const deep = new THREE.Color(o.deep ?? 0x0c2c44), shallow = new THREE.Color(o.shallow ?? 0x2a7a8c), spec = new THREE.Color(o.spec ?? 0xffb070);
  const sunDirXZ = o.sunXZ ?? [0, -1];
  const geo = new THREE.BoxGeometry(cell * 0.985, 1.2, cell * 0.985);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.0, envMapIntensity: 0.5 });
  const mesh = new THREE.InstancedMesh(geo, mat, nx * nz);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(nx * nz * 3), 3);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  let frame = 0;
  const api = { mesh, foam: null };
  const FOAM = new THREE.Color(1.0, 0.97, 0.93);
  const hAt = (x, z, t) => amp * (Math.sin(x * 0.55 + t * 1.25) + 0.7 * Math.sin(z * 0.41 - t * 1.05) + 0.6 * Math.sin((x + z) * 0.27 + t * 0.55) + 0.35 * Math.sin(x * 1.3 - z * 0.9 + t * 1.9));
  function update(t, fx = 0, fz = 0, camPos = null) {
    frame++;
    const ox = Math.round(fx / cell) * cell, oz = Math.round(fz / cell) * cell;
    let i = 0;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++, i++) {
      const x = ox + (a - nx / 2) * cell, z = oz + (b - nz * 0.35) * cell;
      const h = hAt(x, z, t);
      m4.makeTranslation(x, y0 + h - 0.6, z);
      mesh.setMatrixAt(i, m4);
      if (frame % 2 === 0 || i < 0) {
        const k = Math.min(1, Math.max(0, 0.5 + h / (amp * 5)));
        c.copy(deep).lerp(shallow, k);
        // 태양 반짝임 : 태양 방향 띠 안에서 파도 경사에 따라
        const rx = x - (camPos ? camPos.x : fx), rz = z - (camPos ? camPos.z : fz);
        const along = rx * sunDirXZ[0] + rz * sunDirXZ[1];
        const across = rx * -sunDirXZ[1] + rz * sunDirXZ[0];
        const band = Math.exp(-(across * across) / (o.glitterW ?? 90)) * (along > 0 ? 1 : 0.2);
        const s = Math.max(0, Math.sin(x * 2.3 + t * 2.6) * Math.sin(z * 1.9 - t * 2.1) + 0.2);
        const gl = Math.pow(s, 5) * band * (o.glitter ?? 3.0) * (0.5 + k);
        c.r += spec.r * gl; c.g += spec.g * gl; c.b += spec.b * gl;
        if (api.foam) { const f = api.foam(x, z, t); if (f > 0) c.lerp(FOAM, Math.min(1, f)); }
        mesh.setColorAt(i, c);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  api.update = update; api.hAt = hAt;
  return api;
}

// ── 잘게 쪼갠 복셀 바다 (GPU): 파도 높이·색·반짝임·거품을 버텍스 셰이더에서 계산
export function makeOceanGPU(o = {}) {
  const nx = o.nx ?? 300, nz = o.nz ?? 190, cell = o.cell ?? 0.3, y0 = o.y ?? 0;
  const geo = new THREE.BoxGeometry(cell * 0.97, 1.2, cell * 0.97);
  const mat = new THREE.MeshStandardMaterial({ roughness: o.roughness ?? 0.5, metalness: 0.0, envMapIntensity: 0.5, vertexColors: true });
  const U = {
    uTime: { value: 0 }, uAmp: { value: o.amp ?? 0.1 }, uDeep: { value: new THREE.Color(o.deep ?? 0x0c2c44) }, uShallow: { value: new THREE.Color(o.shallow ?? 0x2a7a8c) },
    uSpec: { value: new THREE.Color(o.spec ?? 0xffb070) }, uSun: { value: new THREE.Vector2(...(o.sunXZ ?? [0, -1])).normalize() }, uGW: { value: o.glitterW ?? 40 },
    uGlit: { value: o.glitter ?? 2.4 }, uFoam: { value: o.foam ?? 0 }, uShoreZ: { value: o.shoreZ ?? 0 }, uSurge: { value: o.surge ?? 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform float uTime, uAmp, uGW, uGlit, uFoam, uShoreZ, uSurge; uniform vec3 uDeep, uShallow, uSpec; uniform vec2 uSun; varying float vWaveH;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec4 ow = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float wx = ow.x, wz = ow.z;
        float wh = uAmp * (sin(wx * 0.55 + uTime * 1.25) + 0.7 * sin(wz * 0.41 - uTime * 1.05) + 0.6 * sin((wx + wz) * 0.27 + uTime * 0.55) + 0.35 * sin(wx * 1.3 - wz * 0.9 + uTime * 1.9) + 0.18 * sin(wx * 3.1 + wz * 2.3 + uTime * 2.4));
        float wk = clamp(0.5 + wh / (uAmp * 5.0), 0.0, 1.0);
        vec3 wc = mix(uDeep, uShallow, wk);
        vec2 wr = vec2(wx, wz) - cameraPosition.xz;
        float along = dot(wr, uSun), across = dot(wr, vec2(-uSun.y, uSun.x));
        float band = exp(-across * across / uGW) * (along > 0.0 ? 1.0 : 0.2);
        float gs = max(0.0, sin(wx * 4.3 + uTime * 2.6) * sin(wz * 3.7 - uTime * 2.1) + 0.2);
        wc += uSpec * pow(gs, 5.0) * band * uGlit * (0.5 + wk);
        float shore = 0.55 * sin(wx * 0.12 + uTime * 0.55) + 0.3 * sin(wx * 0.4 + uTime * 0.9) + 0.2 + uShoreZ + uSurge * sin(wx * 0.03 + uTime * 0.23);
        float sd = wz - shore;
        float fm = max(0.0, 1.0 - abs(sd - 0.1) / 0.35); // 물가선을 따라가는 얇은 거품 띠
        fm = max(fm, smoothstep(0.75, 1.0, wk) * 0.35 * step(0.5, fract(sin(dot(floor(vec2(wx, wz) * 3.3), vec2(12.9898, 78.233))) * 43758.5453)));
        float calm = smoothstep(0.7, -0.3, wz) * step(0.5, uFoam); // 해변: z<0 은 모래 선반, 그 위의 물은 얇고 잔잔하다
        wc = mix(wc, uShallow * 1.1, calm * 0.6);
        wc = mix(wc, vec3(1.0, 0.97, 0.93), fm * uFoam);
        vColor = wc;
        // 물가: 모래 위로는 얇은 물막만, 물가선 뒤(육지 쪽)는 모래 아래로 가라앉힌다
        wh = mix(wh, 0.03 + abs(wh) * 0.12, calm) - 0.55 * smoothstep(-0.15, -0.6, sd) * step(0.5, uFoam);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += wh;');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, nx * nz);
  const m4 = new THREE.Matrix4();
  let i = 0;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) mesh.setMatrixAt(i++, m4.makeTranslation((a - nx / 2) * cell, y0 - 0.6, (b - nz * 0.35) * cell));
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  return { mesh, update(t, fx = 0, fz = 0) { U.uTime.value = t; mesh.position.set(Math.round(fx / cell) * cell, 0, Math.round(fz / cell) * cell); } };
}

// ── 지형 (높이장 → 복셀)
export function heightfield({ nx, nz, hFn, colorFn, minY = -40 }) {
  const v = new Vox();
  const H = [];
  for (let x = 0; x < nx; x++) { H[x] = []; for (let z = 0; z < nz; z++) H[x][z] = Math.round(hFn(x, z)); }
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) {
    const h = H[x][z];
    let low = h - 1;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const hh = (H[x + dx] && H[x + dx][z + dz] !== undefined) ? H[x + dx][z + dz] : h;
      low = Math.min(low, hh - 1);
    }
    low = Math.max(low, minY);
    for (let y = low; y <= h; y++) v.set(x, y, z, colorFn(x, y, z, h - y, h));
  }
  return v;
}

// 소나무 / 사이프러스 / 덤불 / 바위
export function makePine(h = 22, seed = 1, col = [0x1d4a2a, 0x2c6a38]) {
  const R = rng(seed), v = new Vox();
  v.box(0, 0, 0, 0, h * 0.28, 0, 0x4a2f1a);
  v.box(-1, 0, -1, 0, 2, 0, 0x4a2f1a);
  const layers = 5;
  for (let l = 0; l < layers; l++) {
    const y0 = Math.floor(h * 0.18 + l * (h * 0.78 / layers)), r = (layers - l) * h * 0.075 + 1.5;
    for (let y = 0; y < 5; y++) {
      const rr = r * (1 - y / 6);
      for (let x = -Math.ceil(rr); x <= Math.ceil(rr); x++) for (let z = -Math.ceil(rr); z <= Math.ceil(rr); z++) {
        if (x * x + z * z <= rr * rr + 0.3 && R() > 0.07) v.set(x, y0 + y, z, R() < 0.5 ? col[0] : col[1]);
      }
    }
  }
  return v;
}
export function makeCypress(h = 30, seed = 1) {
  const R = rng(seed), v = new Vox();
  v.box(0, 0, 0, 0, 3, 0, 0x3a2615);
  for (let y = 3; y < h; y++) {
    const t = (y - 3) / (h - 3), r = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.95 + 0.25) * 3.2 + 0.4;
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (x * x + z * z <= r * r && R() > 0.08) v.set(x, y, z, R() < 0.5 ? 0x14381f : 0x1f4c2b);
  }
  return v;
}
export function makeBush(r = 3, seed = 1, cols = [0x2f5a2b, 0x3f7a35, 0x4f8a3a]) {
  const R = rng(seed), v = new Vox();
  v.ellipsoid(0, r * 0.6, 0, r, r * 0.65, r, () => cols[Math.floor(R() * cols.length)]);
  return v;
}
export function makeRock(r = 4, seed = 1, c1 = 0x6a6a70, c2 = 0x8a8a90) {
  const R = rng(seed), v = new Vox();
  for (let i = 0; i < 4; i++) v.ellipsoid((R() - 0.5) * r, r * 0.35 * R(), (R() - 0.5) * r, r * (0.5 + R() * 0.5), r * (0.4 + R() * 0.4), r * (0.5 + R() * 0.5), () => (R() < 0.5 ? c1 : c2));
  return v;
}
export function makeFlowers(n, area, seed = 1) {
  const R = rng(seed), v = new Vox();
  const cols = [0xf6e060, 0xf6a0c0, 0xffffff, 0xd070e0, 0xff8050];
  for (let i = 0; i < n; i++) { const x = Math.floor((R() - 0.5) * area), z = Math.floor((R() - 0.5) * area); v.set(x, 0, z, 0x3a7a30); v.set(x, 1, z, cols[Math.floor(R() * cols.length)]); }
  return v;
}

// 갈매기
export function makeGull() {
  const g = new THREE.Group();
  const body = new Vox(); body.box(-1, 0, -3, 1, 1, 3, 0xf2f2f4); body.box(0, 1, 3, 0, 1, 4, 0xe8a030); body.box(-1, 1, 2, 1, 2, 3, 0xf8f8fa);
  g.add(body.build({ scale: 0.05, jitter: 0.02, shadows: false }));
  const wing = (s) => { const w = new Vox(); w.box(0, 0, -2, 7, 0, 2, 0xf4f4f6); w.box(5, 0, -1, 9, 0, 1, 0x3a3a40); const m = w.build({ scale: 0.05, jitter: 0.02, shadows: false }); const p = new THREE.Group(); p.add(m); if (s < 0) { p.scale.x = -1; } return p; };
  const wl = wing(1), wr = wing(-1); g.add(wl, wr); g.userData = { wl, wr };
  return g;
}

// 컨버터블 자동차 (진행 방향 +x)
export function makeCar() {
  const v = new Vox();
  const BODY = 0xece4cf, TEAL = 0x5fb0bf, CHROME = 0xeeeef4, SEAT = 0xa02c2c, SEAT2 = 0x7a1e22, BLK = 0x16161a;
  const L = 76, W = 32;
  const wheelsAt = [[15, 2], [61, 2]];
  for (let x = 0; x < L; x++) for (let z = 0; z < W; z++) {
    const edge = Math.min(z, W - 1 - z);
    const inset = x < 7 ? (7 - x) * 0.55 : x > L - 7 ? (x - (L - 7)) * 0.45 : 0;
    if (edge < inset) continue;
    let top = x < 24 ? 14 + x * 0.06 : x < 56 ? 15.5 : 16 - (x - 56) * 0.1;
    if (x >= L - 15 && edge < 3) top += 3; // 테일핀
    if (x < 24 && edge > 10 && edge < W / 2 - 1) top += 1; // 후드 중앙 릿지
    for (let y = 6; y < top; y++) {
      const cab = x >= 24 && x < 56 && edge >= 3 && y >= 9;
      if (cab) continue;
      let arch = false;
      for (const [wx] of wheelsAt) if ((x - wx) ** 2 + (y - 8) ** 2 < 121 && edge < 6) arch = true;
      if (arch) continue;
      v.set(x, y, z, y < 10 ? TEAL : BODY);
    }
  }
  // 크롬: 범퍼, 그릴, 사이드 몰딩, 윈드실드 프레임
  v.box(-2, 6, 3, -1, 8, W - 4, CHROME, 1); v.box(L, 6, 3, L + 1, 8, W - 4, CHROME, 1);
  for (let y = 9; y <= 12; y += 2) v.box(-1, y, 8, -1, y, W - 9, CHROME, 1);
  for (let x = 6; x < L - 4; x++) { v.set(x, 10, 0, CHROME, 1); v.set(x, 10, W - 1, CHROME, 1); }
  v.box(22, 15, 2, 23, 19, 3, CHROME, 1); v.box(22, 15, W - 4, 23, 19, W - 3, CHROME, 1);
  // 헤드/테일 라이트
  for (const z of [4, W - 6]) { v.box(1, 11, z, 2, 13, z + 1, 0xfff2c0, 2); v.box(0, 10, z - 1, 0, 14, z + 2, CHROME, 1); v.box(L - 2, 12, z - 1, L - 1, 14, z + 1, 0xff3a30, 2); }
  // 좌석, 대시보드, 시트 등받이
  // 앞좌석: 방석 + 등받이(탑승자 등 뒤, 어깨 높이까지) + 등받이 윗단 파이핑. 차 앞쪽이 x=0
  v.box(27, 8, 4, 38, 10, W - 5, SEAT); v.box(36, 10, 4, 38, 21, W - 5, SEAT2); v.box(36, 21, 4, 38, 21, W - 5, SEAT);
  v.box(36, 11, W / 2 - 1, 38, 21, W / 2, SEAT); // 운전석/조수석을 가르는 가운데 솔기
  v.box(43, 8, 4, 54, 10, W - 5, SEAT); v.box(52, 10, 4, 54, 19, W - 5, SEAT2);
  v.box(24, 9, 3, 26, 17, W - 4, TEAL); v.box(24, 17, 3, 26, 17, W - 4, CHROME, 1);
  v.box(24, 14, 6, 25, 15, 9, 0xffd890, 2); v.box(24, 14, W - 10, 25, 15, W - 7, 0xffd890, 2);
  // 휠 (바퀴 원판)
  // 디테일: 윈드실드 유리, 사이드미러, 도어 라인/손잡이, 번호판, 섀시, 펜더 하이라이트
  // 낮은 로드스터 유리: 좌석에 앉은 사람의 어깨와 얼굴이 유리 위로 보이는 높이
  for (let k = 0; k < 5; k++) for (let z = 4; z < W - 4; z++) v.set(21 - Math.floor(k * 0.5), 16 + k, z, k > 3 ? CHROME : 0xa8dcee, k > 3 ? 1 : 0);
  for (const z of [3, W - 4]) { v.box(20, 16, z, 23, 20, z, CHROME, 1); }
  for (const z of [1, W - 2]) { v.box(23, 14, z, 24, 15, z + (z < 5 ? -1 : 1), CHROME, 1); v.box(23, 15, z + (z < 5 ? -2 : 2), 24, 16, z + (z < 5 ? -3 : 3), 0x222226); }
  for (const z of [0, W - 1]) { v.box(36, 8, z, 36, 14, z, 0x1a1a1e); v.box(54, 8, z, 54, 14, z, 0x1a1a1e); v.box(48, 12, z, 51, 12, z, CHROME, 1); }
  v.box(-1, 7, 12, -1, 9, 19, 0xf4f4f4); v.box(L, 7, 12, L, 9, 19, 0xf4f4f4);
  for (let x = 3; x < L - 3; x++) for (let z = 3; z < W - 3; z++) v.set(x, 5, z, 0x151518);
  for (let x = 24; x < 56; x += 1) for (const z of [3, W - 4]) v.set(x, 15, z, CHROME, 1);
  const body = v.upsample(2, true).build({ scale: 0.03, pivot: [76, 0, W], jitter: 0.025 });
  body.scale.x = -1;
  const g = new THREE.Group(); g.add(body);
  const wm = [];
  for (const [x] of wheelsAt) for (const side of [0, 1]) {
    const w = new Vox();
    for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) {
      const d2 = a * a + b * b;
      if (d2 > 81) continue;
      for (let c = 0; c < 5; c++) {
        const tire = d2 >= 49, wall = d2 >= 42 && d2 < 49, hub = d2 < 6;
        w.set(a, b, c, tire ? 0x141416 : wall ? (c >= 3 ? 0xeeeeea : 0x141416) : hub ? 0xf4f4f8 : (Math.abs(a) <= 0 || Math.abs(b) <= 0 || Math.abs(a) === Math.abs(b)) && d2 < 30 ? 0xb8b8c4 : 0xdedee6, tire || wall ? 0 : 1);
      }
    }
    const m = w.upsample(2, true).build({ scale: 0.03, pivot: [0, 0, 4], jitter: 0.015 });
    const holder = new THREE.Group(); holder.position.set((38 - x) * 0.06, 9 * 0.06, side ? (W - 4 - W / 2) * 0.06 : (-1 - W / 2) * 0.06); holder.add(m);
    g.add(holder); wm.push(holder);
  }
  g.userData.wheels = wm;
  return g;
}

// 등대 (피벗=바닥 중심). 빔은 호출 측에서 회전
export function makeLighthouse(scale = 0.2) {
  const v = new Vox();
  const H = 46;
  for (let y = 0; y < H; y++) {
    const r = 6.2 - y * 0.07;
    const band = Math.floor(y / 6) % 2 === 0;
    v.cylY(0, 0, r, y, y, band ? 0xf2efe8 : 0xc2392f);
  }
  for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; for (let y = H; y < H + 2; y++) v.set(Math.round(Math.cos(t) * 6.4), y, Math.round(Math.sin(t) * 6.4), 0x2a2a30); }
  for (let y = H + 2; y < H + 9; y++) { v.cylY(0, 0, 3.4, y, y, 0xfff0b0, 2); }
  for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; for (let y = H + 2; y < H + 9; y++) if (a % 4 === 0) v.set(Math.round(Math.cos(t) * 3.8), y, Math.round(Math.sin(t) * 3.8), 0x2a2a30); }
  for (let y = 0; y < 5; y++) { v.cylY(0, 0, 3.8 - y * 0.75, H + 9 + y, H + 9 + y, 0x2a2a30); }
  v.set(0, H + 14, 0, 0xc0c0c0, 1);
  v.box(-1, 2, 6, 1, 5, 6, 0x2a2a30); // 문
  const g = v.build({ scale, pivot: [0, 0, 0], jitter: 0.03 });
  g.userData.lampY = (H + 5) * scale;
  g.userData.height = (H + 14) * scale;
  return g;
}
