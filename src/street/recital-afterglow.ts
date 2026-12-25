// 완주한 곡의 무대에서 가져온 빛 그림 한 점을 해당 포스터 위에 잠시 남긴다.
import * as THREE from 'three';
import type { DistrictOut } from './district';
import { HALL_WALL, venueById } from './layout';

const TAU = 2 * Math.PI;
const sides = [-1, 1];
const maxQuads = 160;

// 한 장의 벽화. 둥근 빛은 거리와 같은 텍스처, 선과 면은 그 중심의 흰색을 쓴다.
// 빗방울과 물결이 가장 많이 겹칠 때 사각형 138개가 필요하다. 버퍼는 매 프레임 재사용한다.
class Mural {
  readonly geometry = new THREE.BufferGeometry();
  private readonly position = new THREE.BufferAttribute(new Float32Array(maxQuads * 4 * 3), 3);
  private readonly color = new THREE.BufferAttribute(new Float32Array(maxQuads * 4 * 3), 3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(maxQuads * 4 * 2), 2);
  private readonly matrix = new THREE.Matrix3();
  private count = 0;

  constructor(private readonly ink: THREE.Color) {
    const indices = [];
    for (let i = 0; i < this.position.count; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geometry.setIndex(indices);
    this.geometry.setAttribute('position', this.position.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', this.color.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', this.uv.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.1);
  }

  pose(x = 0, y = 0, angle = 0, sx = 1, sy = 1) {
    const c = Math.cos(angle), s = Math.sin(angle);
    this.matrix.set(c * sx, -s * sy, x, s * sx, c * sy, y, 0, 0, 1);
  }

  private vertex(x: number, y: number, power: number, u = .5, v = .5) {
    const m = this.matrix.elements, i = this.count++;
    this.position.setXYZ(i, x * m[0] + y * m[3] + m[6], x * m[1] + y * m[4] + m[7], 0);
    this.color.setXYZ(i, this.ink.r * power, this.ink.g * power, this.ink.b * power);
    this.uv.setXY(i, u, v);
  }

  glow(x: number, y: number, r: number, k: number) {
    this.vertex(x - r, y - r, k, 0, 0);
    this.vertex(x + r, y - r, k, 1, 0);
    this.vertex(x + r, y + r, k, 1, 1);
    this.vertex(x - r, y + r, k, 0, 1);
  }

  line(x: number, y: number, u: number, v: number, w: number, k = 1) {
    const h = w / (2 * Math.hypot(u - x, v - y) || 1);
    const a = (y - v) * h, b = (u - x) * h;
    this.band(x - a, y - b, u - a, v - b, x + a, y + b, u + a, v + b, k);
  }

  band(x: number, y: number, u: number, v: number, ax: number, ay: number, bx: number, by: number, k: number) {
    this.vertex(x, y, k);
    this.vertex(u, v, k);
    this.vertex(bx, by, k);
    this.vertex(ax, ay, k);
  }

  // 두 끝점을 잇는 두 이차 베지어 곡선 사이를 채워 날개와 꽃잎을 그린다.
  leaf(x: number, y: number, u: number, v: number, ax: number, ay: number, bx: number, by: number, k: number) {
    let left = x, top = y, right = x, bottom = y;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10, s = 1 - t, h = 2 * t * s;
      const cx = s * s * x + t * t * u, cy = s * s * y + t * t * v;
      this.band(left, top, right, bottom, cx + h * ax, cy + h * ay, cx + h * bx, cy + h * by, k);
      left = cx + h * ax;
      top = cy + h * ay;
      right = cx + h * bx;
      bottom = cy + h * by;
    }
  }

  spark(x: number, y: number, r: number, k: number) {
    this.glow(x, y, r * 3, .26 * k);
    this.line(x, y - r, x, y + r, .013, k);
    this.line(x - r * .68, y, x + r * .68, y, .012, k);
  }

  finish() {
    this.geometry.setDrawRange(0, this.count / 4 * 6);
    this.position.needsUpdate = this.color.needsUpdate = this.uv.needsUpdate = true;
    this.count = 0;
  }
}

function rain(m: Mural, t: number) {
  for (let i = 0; i < 11; i++) {
    const phase = (t * .73 + i * .618) % 1;
    const x = (i - 5) * .096, y = -.135 + .032 * Math.sin(i * 2);
    if (phase < .65) {
      const h = (.65 - phase) * .55;
      m.line(x + h * .2, y + h, x + h * .2 + .014, y + h + .07, .014, .8);
      m.glow(x + h * .2, y + h, .043, .5);
    } else {
      const age = (phase - .65) / .35, r = .024 + age * .154;
      m.glow(x, y, .14, .85 * (1 - age));
      for (let j = 0; j < 24; j++) {
        const a = TAU * j / 24, b = TAU * (j + 1) / 24;
        m.line(x + r * Math.cos(a), y + r * .24 * Math.sin(a), x + r * Math.cos(b), y + r * .24 * Math.sin(b), .012, 1 - age);
      }
    }
  }
}

function butterfly(m: Mural, t: number) {
  const x = .21 * Math.sin(t * 1.4), y = .05 * Math.cos(t * 2.8);
  const tilt = -.22 * Math.cos(t * 1.4), fold = .72 + .28 * Math.cos(t * 8.4);
  m.glow(x, y, .46, .25);
  for (const s of sides) {
    m.pose(x, y, tilt, s * fold, 1);
    m.leaf(0, 0, .26, .18, .09, .23, .29, -.055, 1);
    m.leaf(0, 0, .16, -.15, .25, .02, .01, -.18, .74);
    m.leaf(.03, .02, .22, .155, .14, .12, .13, .08, 1.3);
    m.glow(.13, -.085, .041, 1.6);
    m.line(0, .05, .055, .115, .012);
  }
  m.pose(x, y, tilt);
  m.leaf(0, .08, 0, -.12, -.03, 0, .03, 0, 1.8);
  m.pose();
  for (let i = 1; i <= 5; i++) m.glow(.21 * Math.sin(t * 1.4 - i * .42), y - .031 * i, .039, 1 - i * .16);
}

function moon(m: Mural, t: number) {
  m.pose(-.026, .016 * Math.sin(t), .38 + .08 * Math.sin(t * .8));
  m.glow(-.09, 0, .42, .32);
  // 중심이 다른 두 원호가 위아래 뿔에서 만난다.
  let x = .07, y = -.183, inner = x, h = y;
  for (let i = 1; i <= 24; i++) {
    const a = (i / 12 - 1) * 1.936, b = (i / 12 - 1) * .937;
    const u = -.196 * Math.cos(a), v = .196 * Math.sin(a);
    const end = .205 - .227 * Math.cos(b), top = .227 * Math.sin(b);
    m.band(x, y, inner, h, u, v, end, top, .94);
    x = u;
    y = v;
    inner = end;
    h = top;
  }
  m.pose();
  for (let i = 0; i < 7; i++) {
    if (i === 2) continue;
    const pulse = .58 + .42 * Math.cos(2 * t + 2.3 * i);
    m.spark((i - 3) * .165 + .09, .142 * Math.sin(i * 2.3), .023 + .028 * pulse, pulse);
  }
}

// 종 꼭대기에서 아래 테두리까지 내려가는 단면의 높이와 반지름.
const bellProfile = [[0, .017], [.023, .063], [.051, .097], [.097, .118], [.19, .124], [.225, .135], [.266, .17]];
function bell(m: Mural, t: number) {
  const swing = .32 * Math.sin(t * 3.3);
  m.pose(0, .174, swing);
  m.glow(0, -.21, .36, .31);
  m.line(0, .025, 0, -.015, .034);
  for (let i = 1; i < bellProfile.length; i++) {
    const [y, r] = bellProfile[i - 1], [v, w] = bellProfile[i];
    m.band(-r, -y, r, -y, -w, -v, w, -v, .49);
  }
  m.leaf(-.09, -.16, -.03, -.037, -.1, -.06, -.062, -.084, .85);
  m.leaf(-.181, -.291, .181, -.291, 0, -.241, 0, -.341, 1.03);
  for (const s of sides) {
    m.line(s * .25, -.18, s * .315, -.16, .014, .4 + Math.abs(swing));
    m.line(s * .24, -.24, s * .31, -.25, .014, .4 + Math.abs(swing));
  }
  m.pose(.21 * Math.sin(swing), .174 - .21 * Math.cos(swing), -.52 * Math.cos(t * 3.3));
  m.line(0, -.08, 0, -.145, .018);
  m.glow(0, -.149, .063, 1.9);
}

function letter(m: Mural, t: number) {
  const tilt = .08 * Math.sin(t * 1.6);
  m.pose(0, -.03, tilt);
  m.glow(0, 0, .42, .22);
  for (const s of sides) {
    m.line(-.228, s * .13, .228, s * .13, .016);
    m.line(s * .22, -.13, s * .22, .13, .016);
    m.line(s * .22, .13, 0, -.024, .018);
    m.line(s * .22, -.13, s * .074, .025, .012, .8);
  }
  for (let i = 0; i < 5; i++) {
    m.pose(.21, .112 + .21 * tilt, i * TAU / 5 + tilt * 2);
    m.leaf(0, .012, 0, .105 + .012 * Math.sin(t * 2), -.057, .09, .057, .09, 1.13);
  }
  m.glow(0, 0, .067, 1.3);
}

function swallows(m: Mural, t: number) {
  for (const s of sides) {
    const x = s * .23 + .058 * Math.sin(t * 1.4), y = s * .06 + .052 * Math.sin(t * 1.9 + s);
    const flap = .124 + .049 * Math.sin(5 * t + s);
    m.pose(x, y, .19 * Math.cos(t * 1.9 + s), .95 + s * .09, .92);
    m.glow(0, 0, .28, .22);
    m.leaf(-.14, -.014, .106, .01, .038, .067, .036, -.068, 1.13);
    m.leaf(.031, .014, .15, .021, .067, .087, .07, -.025, 1.15);
    m.leaf(.035, 0, -.138, flap, .026, flap + .01, -.073, .022, .93);
    m.leaf(.045, 0, -.094, -flap, .026, -flap, -.045, -.037, .79);
    m.leaf(-.072, 0, -.224, .035, -.14, .025, -.125, -.035, .87);
    m.leaf(-.072, 0, -.207, -.096, -.12, -.023, -.14, -.076, .87);
  }
}

// 접어 둔 무도회: 왈츠의 세 박에 맞춰 촛불이 차례로 밝아지는 샹들리에가 천천히 흔들린다.
function chandelier(m: Mural, t: number) {
  const swing = .1 * Math.sin(t * 1.3), beat = (t * 1.8) % 3;
  m.pose();
  m.glow(0, .02, .5, .22);
  m.pose(0, .06, swing);
  m.line(0, .5, 0, .15, .012, .7);
  m.leaf(0, .15, 0, -.13, -.05, 0, .05, 0, .9);
  for (let i = -2; i <= 2; i++) {
    const x = i * .115, lift = .03 * (2 - Math.abs(i));
    m.line(0, -.02, x * .55, -.09 + lift * .3, .012, .85);
    m.line(x * .55, -.09 + lift * .3, x, .01 + lift, .012, .85);
    m.line(x, .01 + lift, x, .065 + lift, .016, .95);
    // 첫 박에는 가운데, 둘째·셋째 박에는 바깥 초가 밝아진다
    const turn = Math.abs(i) === Math.min(2, Math.floor(beat)) ? 1 : 0;
    const k = .62 + .3 * turn + .08 * Math.sin(t * 9 + i * 2.3);
    m.glow(x, .1 + lift, .075, k);
    m.line(x, .07 + lift, x, .115 + lift, .01, 1.2 * k);
    m.spark(x * .72, -.075 + lift * .2, .018, .55 + .25 * turn);
  }
  m.spark(0, -.17, .026, .9);
}

// 세 사람의 크리스마스: 포스터의 장식 세 개가 한 박자씩 늦게 흔들린다.
function ornaments(m: Mural, t: number) {
  for (let i = -1; i <= 1; i++) {
    const angle = .14 * Math.sin(t * 2.1 - i * .8);
    const r = i ? .068 : .1, y = i ? -.18 : -.26;
    m.pose(i * .22, .15, angle);
    m.line(0, 0, 0, y + r, .009);
    let x0 = r, y0 = y;
    for (let k = 1; k <= 20; k++) {
      const a = TAU * k / 20, x = Math.cos(a) * r, h = y + Math.sin(a) * r;
      m.line(x0, y0, x, h, .011);
      x0 = x; y0 = h;
    }
    m.spark(0, y, r * .55, 1 + .3 * Math.sin(3 * t - i));
  }
}

const motifs = new Map<string, [number, (m: Mural, t: number) => void]>([
  ['christmas-for-three', [0xffce83, ornaments]],
  ['valse-en-re-mineur', [0xffcf8a, chandelier]],
  ['after-the-rain-corridor', [0x81dfff, rain]],
  ['slow-afternoon-waltz', [0x327fff, butterfly]],
  ['la-lampe', [0xffcb81, moon]],
  ['evening-chorale', [0xffa441, bell]],
  ['sunlight-in-the-fold', [0xffc36b, letter]],
  ['window-light', [0xffdba4, swallows]],
]);

export function recitalAfterglow(
  slug: string | undefined,
  motion: boolean,
  scene: THREE.Scene,
  district: Pick<DistrictOut, 'posters' | 'shadowLights'>,
  pool: THREE.MeshBasicMaterial,
  start: number,
) {
  if (!motion || !slug) return null;
  const motif = motifs.get(slug);
  if (!motif) return null;
  const poster = district.posters.get(slug);
  if (poster?.venue !== 'hall') return null;

  const [color, draw] = motif;
  const p = poster.lightbox.position;
  const mural = new Mural(new THREE.Color(color));
  const mat = pool.clone();
  mat.side = THREE.DoubleSide;
  mat.forceSinglePass = true;
  mat.opacity = 0;
  const mesh = new THREE.Mesh(mural.geometry, mat);
  mesh.name = 'recitalAfterglow';
  // 윗줄에도 포스터가 걸리면 그 명판과 아래 액자 사이에 맞춘다.
  const compact = Array.from(district.posters.values()).some(({ venue, lightbox }) =>
    venue === 'hall' && lightbox.position.y > p.y && Math.abs(lightbox.position.x - p.x) < HALL_WALL.w / 2);
  mesh.position.set(p.x, p.y + HALL_WALL.h / 2 + (compact ? .19 : .35), venueById('hall')!.z + .03);
  if (compact) mesh.scale.setScalar(.32);
  mesh.layers.set(1); // 젖은 바닥 반사에는 포함하지 않는다.
  scene.add(mesh);

  return {
    update(now: number, _camera: THREE.Camera) {
      const t = now - start;
      if (t >= 10) return false;
      mat.opacity = THREE.MathUtils.smoothstep(t, 0, 1.8) * (1 - THREE.MathUtils.smoothstep(t, 5.5, 10));
      mural.pose();
      mural.glow(0, -.42, 1.24, .18);
      draw(mural, t);
      mural.finish();
      return true;
    },
    dispose() {
      scene.remove(mesh);
      mural.geometry.dispose();
      mat.dispose();
    },
  };
}
