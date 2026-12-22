// 거리의 글자: 안내판, 작품 명판, 문 위 입장 안내, 건물 이름. 캔버스에 써서 공간 속 물건에 붙인다.
// 화면 위에 카드로 띄우지 않는다. 글자를 누를 자리(작품 줄, 원본 링크)는 텍스처 좌표(0..1)로 함께 돌려준다.
import * as THREE from 'three';
import { runtimeText, type Work } from '../catalog';
import { rng, STAND, type Venue } from './layout';
import { perf } from './perf';
import { streetFonts } from './fonts';
import { canvas } from './textures';

const SERIF = '"Gowun Batang", serif';
const SANS = '"Gowun Dodum", "Apple SD Gothic Neo", sans-serif';
const CAPS = '"Barlow Condensed", "Arial Narrow", sans-serif';
/** 12번가 재즈바 네온의 기울인 세리프 */
const SCRIPT = '"Cormorant Garamond", "Gowun Batang", serif';

export async function fontsReady() {
  perf.start('fonts');
  try {
    // 고운바탕·고운돋움은 거리가 쓰는 글자를 다 담은 부분 글꼴(src/street/fonts, #102)을 직접 기다린다.
    // document.fonts.load(글꼴, 글자)는 그 글자와 범위가 겹치는 @fontsource 조각까지 다 받아서 쓰지 않는다.
    // 예전에는 라틴 조각만 기다려, 제때 오지 않은 조각의 글자가 캔버스에 대체 글꼴로 그려졌다
    // (88번가 피아노홀 입간판 제목 '볕이 접힌 편지', 안내판 제목 앞 화살표 ↗↙↘)
    await Promise.all([
      streetFonts(),
      document.fonts.load(`600 64px ${CAPS}`, 'Aa'),
      document.fonts.load(`500 64px ${CAPS}`, 'Aa'),
      // 대체 글꼴(고운바탕)까지 적힌 SCRIPT로 부르면 고운바탕의 @fontsource 조각도 받으므로 이름 하나만
      document.fonts.load(`italic 500 64px "Cormorant Garamond"`, 'Aa'),
    ]);
  } catch {
    /* 글꼴이 늦으면 대체 글꼴로 그린다 */
  } finally {
    perf.end('fonts');
  }
}

export interface UV {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
function texOf(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
function spaced(g: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: 'left' | 'center' | 'right' = 'left') {
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  g.textAlign = 'left';
  chars.forEach((ch, i) => {
    g.fillText(ch, cx, y);
    cx += widths[i] + spacing;
  });
  return total;
}
/** 한국어는 어절, 넘치면 글자 단위로 줄을 나눈다 */
function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/(\s+)/)) {
    const next = line + word;
    if (g.measureText(next).width <= max) {
      line = next;
      continue;
    }
    if (line.trim()) out.push(line.trim());
    line = word.trimStart();
    while (g.measureText(line).width > max) {
      let k = line.length;
      while (k > 1 && g.measureText(line.slice(0, k)).width > max) k--;
      out.push(line.slice(0, k));
      line = line.slice(k);
    }
  }
  if (line.trim()) out.push(line.trim());
  return out;
}
const fit = (g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number) => {
  let s = px;
  g.font = font(s);
  while (s > 12 && g.measureText(text).width > max) g.font = font((s -= 2));
  return s;
};

// ── 안내판(들머리·건물 앞·광장) ──────────────────────────────
export interface Directory {
  texture: THREE.CanvasTexture;
  heads: Map<string, UV>;
  lines: Map<string, UV>;
  /** 본 작품이 바뀌면 같은 캔버스에 다시 그려 텍스처만 갱신한다 */
  redraw(watched?: ReadonlySet<string>): void;
}
export interface DirectoryGroup {
  venue: Venue;
  /** 그 자리에서 본 방향(↑ 앞, ↗ 오른쪽 앞 …) */
  arrow: string;
  /** 걸어가는 거리(m) */
  dist: number;
  /** 이 판이 선 건물 */
  here: boolean;
  works: { slug: string; label: string }[];
}
type XZ = { x: number; z: number };
/** 판 위 작은 지도: 판을 읽는 사람이 바라보는 쪽(ahead)이 위 */
export interface SignMap {
  me: XZ;
  ahead: XZ;
  blocks: { pts: XZ[]; name: string; here: boolean }[];
  walk: { x0: number; x1: number; z0: number; z1: number }[];
  sculpture: XZ & { r: number };
  signs: XZ[];
}
/** 판의 짜임(1024 단위 폭 기준). 모든 판이 같은 짜임이라 줄의 자리(UV)가 같다 */
const DIR_W = 1024;
const DIR_TOP = 448;
/** 판 오른쪽 위 작은 지도의 자리(1024 단위) */
const MAP_BOX = { x: 676, y: 76, w: DIR_W - 70 - 676, h: 330 };
/** 작은 지도의 가로:세로 */
export const SIGN_MAP_ASPECT = MAP_BOX.w / MAP_BOX.h;
/**
 * 안내판의 작은 지도만 다른 캔버스에 크게 다시 그린다(휴대폰에서 크게 펼친 안내판, #120).
 * 판 텍스처를 잘라 키우면 흐려서 같은 그림을 캔버스 크기에 맞춰 새로 그린다. 캔버스 비율은 SIGN_MAP_ASPECT.
 */
export function drawSignMap(c: HTMLCanvasElement, map: SignMap) {
  const g = c.getContext('2d')!;
  const s = c.width / MAP_BOX.w;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, -MAP_BOX.x * s, -MAP_BOX.y * s);
  signMap(g, MAP_BOX, map);
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function dirRows(groups: { works: unknown[] }[], H: number) {
  const need = groups.reduce((a, g) => a + 96 + 26 + g.works.length * 62, 0);
  return Math.min(1, (H - 120 - DIR_TOP) / need);
}
/** 안내판 작품 줄 끝에 그리는 작은 입장권 표식 */
function drawDirectoryMark(g: CanvasRenderingContext2D, cx: number, cy: number, f: number) {
  const hw = 18 * f,
    hh = 11 * f,
    nr = 4.2 * f;
  g.save();
  g.translate(cx, cy);
  g.beginPath();
  g.moveTo(-hw, -hh);
  g.lineTo(hw, -hh);
  g.lineTo(hw, -nr);
  g.arc(hw, 0, nr, -Math.PI / 2, Math.PI / 2, true);
  g.lineTo(hw, hh);
  g.lineTo(-hw, hh);
  g.lineTo(-hw, nr);
  g.arc(-hw, 0, nr, Math.PI / 2, -Math.PI / 2, true);
  g.closePath();
  g.fillStyle = 'rgba(201,119,61,0.26)';
  g.fill();
  g.strokeStyle = 'rgba(232,168,100,0.9)';
  g.lineWidth = 2 * f;
  g.stroke();
  g.strokeStyle = '#ffd7a3';
  g.lineWidth = 2.6 * f;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-hw * 0.34, hh * 0.04);
  g.lineTo(-hw * 0.08, hh * 0.36);
  g.lineTo(hw * 0.36, -hh * 0.34);
  g.stroke();
  g.restore();
}
/**
 * 검은 유리판에 흰 글자가 뒤에서 빛나는 안내판. 건물마다 이름·방향·거리, 그 아래 작품 이름들.
 * 위에는 '지금 여기'와 그 자리를 가운데 둔 작은 지도. res는 텍스처 폭(px)이고 짜임은 res와 관계없다.
 */
export function directory(groups: DirectoryGroup[], aspect: number, opt: { here: string; map: SignMap; res: number; watched?: ReadonlySet<string> }): Directory {
  const W = DIR_W,
    H = Math.round(W / aspect);
  const sc = opt.res / W;
  const c = canvas(Math.round(W * sc), Math.round(H * sc));
  const g = c.getContext('2d')!;
  const heads = new Map<string, UV>(),
    lines = new Map<string, UV>();
  const pad = 70;
  const k = dirRows(groups, H);
  const f = Math.max(0.78, k);
  const uv = (x0: number, y0: number, x1: number, y1: number): UV => ({ u0: x0 / W, v0: y0 / H, u1: x1 / W, v1: y1 / H });

  const draw = (watched?: ReadonlySet<string>) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#15161b');
    bg.addColorStop(1, '#0c0d11');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // 유리 반사 한 줄
    const gl = g.createLinearGradient(0, 0, W, H);
    gl.addColorStop(0.28, 'rgba(255,255,255,0)');
    gl.addColorStop(0.34, 'rgba(255,255,255,0.035)');
    gl.addColorStop(0.4, 'rgba(255,255,255,0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c9773d';
    g.fillRect(pad, 88, 64, 5);
    g.fillStyle = '#d8d2c6';
    g.font = `600 30px ${CAPS}`;
    spaced(g, 'Art Street', pad, 150, 6);
    g.fillStyle = '#fbf3e4';
    g.font = `700 76px ${SERIF}`;
    g.fillText('아트스트리트', pad, 252);
    g.fillStyle = 'rgba(216,210,198,0.72)';
    const sub = '광장에서 다섯 거리가 만납니다';
    fit(g, sub, (px) => `400 ${px}px ${SANS}`, 28, 560);
    g.fillText(sub, pad, 304);
    // 지금 여기
    g.fillStyle = '#ff9a4a';
    g.beginPath();
    g.arc(pad + 11, 360, 11, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,154,74,0.45)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(pad + 11, 360, 19, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffc48a';
    g.font = `700 34px ${SANS}`;
    g.fillText('지금 여기', pad + 44, 372);
    const kw = g.measureText('지금 여기').width;
    g.fillStyle = '#fbf3e4';
    fit(g, `· ${opt.here}`, (px) => `400 ${px}px ${SANS}`, 34, 600 - kw - 60);
    g.fillText(`· ${opt.here}`, pad + 44 + kw + 14, 372);
    signMap(g, MAP_BOX, opt.map);

    let y = DIR_TOP;
    for (const grp of groups) {
      const top = y;
      if (grp.here) {
        // 이 판이 선 건물: 줄 전체를 은은하게 밝히고 왼쪽에 주황 막대
        g.fillStyle = 'rgba(201,119,61,0.16)';
        g.fillRect(pad - 16, top - 6, W - pad * 2 + 32, 90 * k);
        g.fillStyle = '#ff9a4a';
        g.fillRect(pad - 16, top - 6, 6, 90 * k);
      } else {
        g.fillStyle = 'rgba(255,255,255,0.14)';
        g.fillRect(pad, y - 8, W - pad * 2, 2);
      }
      g.fillStyle = grp.here ? '#ffe2b8' : '#ffd9a0';
      g.font = `700 ${Math.round(52 * f)}px ${SERIF}`;
      g.fillText(`${grp.arrow}  ${grp.venue.name}`, pad, y + 62 * k);
      g.font = `600 ${Math.round(34 * f)}px ${CAPS}`;
      g.fillStyle = grp.here ? '#ffc48a' : '#d8d2c6';
      spaced(g, `${grp.venue.kind}  ${grp.here ? '바로 앞' : `${grp.dist} M`}`, W - pad, y + 58 * k, 3, 'right');
      heads.set(grp.venue.id, uv(pad - 16, top, W - pad + 16, y + 84 * k));
      y += 96 * k;
      for (const w of grp.works) {
        const seen = !!watched?.has(w.slug);
        g.fillStyle = '#f4efe6';
        const s = fit(g, w.label, (px) => `400 ${px}px ${SANS}`, Math.round(40 * f), W - pad * 2 - (seen ? 112 : 60));
        g.fillText(w.label, pad + 40, y + 42 * k);
        g.fillStyle = '#c9773d';
        g.beginPath();
        g.arc(pad + 12, y + 42 * k - s * 0.32, 5, 0, Math.PI * 2);
        g.fill();
        if (seen) drawDirectoryMark(g, W - pad - 20, y + 42 * k - s * 0.32, f);
        lines.set(w.slug, uv(pad - 12, y - 4 * k, W - pad + 12, y + 58 * k));
        y += 62 * k;
      }
      y += 26 * k;
    }
    g.fillStyle = 'rgba(216,210,198,0.6)';
    g.font = `400 26px ${SANS}`;
    g.fillText('끌어서 둘러보고, 바닥을 누르면 그쪽으로 걸어갑니다', pad, H - 64);
  };

  draw(opt.watched);
  const texture = texOf(c);
  return {
    texture,
    heads,
    lines,
    redraw(watched) {
      draw(watched);
      texture.needsUpdate = true;
    },
  };
}

/** 포스터 모서리에 얹는 반쪽 입장권(공유 텍스처 1장, #124) */
export function watchedStub() {
  const W = 256,
    H = 160;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const x0 = 26,
    x1 = 234,
    y0 = 22,
    y1 = 138,
    midY = (y0 + y1) / 2;
  const notchR = 14;
  const teeth = 9;
  const stepY = (y1 - y0) / teeth;

  // 왼쪽은 잘린 톱니, 오른쪽은 반원 홈
  const traceStub = () => {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1 - 6, y0);
    g.quadraticCurveTo(x1, y0, x1, y0 + 6);
    g.lineTo(x1, midY - notchR);
    g.arc(x1, midY, notchR, -Math.PI / 2, Math.PI / 2, true);
    g.lineTo(x1, y1 - 6);
    g.quadraticCurveTo(x1, y1, x1 - 6, y1);
    g.lineTo(x0, y1);
    for (let i = teeth; i > 0; i--) {
      const yb = y0 + i * stepY;
      const ym = yb - stepY * 0.5;
      const yt = yb - stepY;
      g.lineTo(x0 - 6, ym);
      g.lineTo(x0 + (i % 2 ? 2 : -1), yt);
    }
    g.closePath();
  };

  g.save();
  g.shadowColor = 'rgba(8,5,3,0.58)';
  g.shadowBlur = 14;
  g.shadowOffsetX = 3;
  g.shadowOffsetY = 6;
  const paper = g.createLinearGradient(x0, y0, x1, y1);
  paper.addColorStop(0, '#ebd5ab');
  paper.addColorStop(0.55, '#dcc08b');
  paper.addColorStop(1, '#cba96f');
  g.fillStyle = paper;
  traceStub();
  g.fill();
  g.restore();

  g.save();
  traceStub();
  g.clip();
  const r = rng(124);
  for (let i = 0; i < 120; i++) {
    g.fillStyle = r() < 0.6 ? `rgba(76,44,20,${0.05 + r() * 0.06})` : `rgba(255,244,220,${0.04 + r() * 0.07})`;
    g.fillRect(x0 - 6 + r() * (x1 - x0 + 8), y0 + r() * (y1 - y0), 2 + r() * 4, 1 + r() * 3);
  }
  // 왼쪽 점선과 이중 테두리
  g.strokeStyle = 'rgba(104,58,24,0.55)';
  g.lineWidth = 2.2;
  g.setLineDash([4, 5]);
  g.beginPath();
  g.moveTo(x0 + 14, y0 + 8);
  g.lineTo(x0 + 14, y1 - 8);
  g.stroke();
  g.setLineDash([]);
  g.strokeStyle = '#6f3f1a';
  g.lineWidth = 2.8;
  g.strokeRect(x0 + 22, y0 + 10, x1 - x0 - 44, y1 - y0 - 20);
  g.strokeStyle = 'rgba(111,63,26,0.5)';
  g.lineWidth = 1.2;
  g.strokeRect(x0 + 26, y0 + 14, x1 - x0 - 52, y1 - y0 - 28);

  // 글자: ADMIT / 입장권
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#6b3b18';
  g.font = `600 18px ${CAPS}`;
  spaced(g, 'ADMIT', x0 + 35, y0 + 38, 3);
  g.fillStyle = '#24140a';
  g.font = `700 34px ${SERIF}`;
  g.fillText('입장권', x0 + 33, y0 + 82);

  // 오른쪽 붉은 도장(살짝 기울인 이중 원과 표식)
  g.save();
  g.translate(x1 - 48, midY + 4);
  g.rotate(-0.16);
  g.strokeStyle = 'rgba(148,30,24,0.92)';
  g.lineWidth = 3.2;
  g.beginPath();
  g.arc(0, 0, 22, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, 17, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-8, 1);
  g.lineTo(-2, 7.5);
  g.lineTo(9, -6.5);
  g.stroke();
  g.restore();

  g.restore();
  return texOf(c);
}

/** 판 위 지도: 걸을 수 있는 땅, 건물(이 판의 건물은 주황), 조각, 다른 안내판, 지금 여기와 북쪽 */
function signMap(g: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, m: SignMap) {
  const L = Math.hypot(m.ahead.x, m.ahead.z) || 1;
  const fx = m.ahead.x / L,
    fz = m.ahead.z / L;
  // 오른쪽 = 앞을 시계 방향으로 90°(북쪽을 볼 때 동쪽)
  const rx = -fz,
    rz = fx;
  const to = (p: XZ) => {
    const dx = p.x - m.me.x,
      dz = p.z - m.me.z;
    return { u: dx * rx + dz * rz, v: dx * fx + dz * fz };
  };
  const all = [...m.blocks.flatMap((b) => b.pts), ...m.walk.flatMap((r) => [{ x: r.x0, z: r.z0 }, { x: r.x1, z: r.z0 }, { x: r.x1, z: r.z1 }, { x: r.x0, z: r.z1 }])].map(to);
  const u0 = Math.min(...all.map((q) => q.u)),
    u1 = Math.max(...all.map((q) => q.u)),
    v0 = Math.min(...all.map((q) => q.v)),
    v1 = Math.max(...all.map((q) => q.v));
  const inner = 18;
  const s = Math.min((box.w - inner * 2) / (u1 - u0), (box.h - inner * 2) / (v1 - v0));
  const cx = box.x + box.w / 2,
    cy = box.y + box.h / 2,
    uc = (u0 + u1) / 2,
    vc = (v0 + v1) / 2;
  const P = (p: XZ): [number, number] => {
    const q = to(p);
    return [cx + (q.u - uc) * s, cy - (q.v - vc) * s];
  };
  const poly = (pts: XZ[]) => {
    g.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = P(p);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
  };
  g.save();
  g.fillStyle = 'rgba(255,255,255,0.035)';
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(box.x, box.y, box.w, box.h, 14);
  g.fill();
  g.stroke();
  g.clip();
  // 땅(걸을 수 있는 곳)
  g.fillStyle = 'rgba(216,210,198,0.13)';
  for (const r of m.walk) {
    poly([{ x: r.x0, z: r.z0 }, { x: r.x1, z: r.z0 }, { x: r.x1, z: r.z1 }, { x: r.x0, z: r.z1 }]);
    g.fill();
  }
  // 조각
  {
    const [x, y] = P(m.sculpture);
    g.strokeStyle = 'rgba(216,210,198,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, Math.max(4, m.sculpture.r * s), 0, Math.PI * 2);
    g.stroke();
  }
  // 건물과 이름
  for (const b of m.blocks) {
    poly(b.pts);
    g.fillStyle = b.here ? 'rgba(255,154,74,0.55)' : 'rgba(255,217,160,0.2)';
    g.fill();
    g.strokeStyle = b.here ? '#ffb26a' : 'rgba(255,217,160,0.5)';
    g.lineWidth = 2;
    g.stroke();
    const c = b.pts.reduce((a, p) => ({ x: a.x + p.x / b.pts.length, z: a.z + p.z / b.pts.length }), { x: 0, z: 0 });
    const [x, y] = P(c);
    g.fillStyle = b.here ? '#fff2e0' : 'rgba(251,243,228,0.85)';
    g.font = `700 22px ${SANS}`;
    g.textAlign = 'center';
    g.fillText(b.name, x, y + 8);
    g.textAlign = 'left';
  }
  // 다른 안내판
  g.fillStyle = 'rgba(251,243,228,0.7)';
  for (const p of m.signs) {
    const [x, y] = P(p);
    g.fillRect(x - 4, y - 4, 8, 8);
  }
  // 지금 여기: 바라보는 쪽(위)으로 열린 부채꼴과 점
  {
    const [x, y] = P(m.me);
    const fan = g.createRadialGradient(x, y, 4, x, y, 46);
    fan.addColorStop(0, 'rgba(255,154,74,0.5)');
    fan.addColorStop(1, 'rgba(255,154,74,0)');
    g.fillStyle = fan;
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, 46, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
    g.closePath();
    g.fill();
    g.fillStyle = '#ff9a4a';
    g.strokeStyle = '#fff2e0';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
  // 북쪽 표시(지도가 돌아가 있으므로)
  {
    const n = to({ x: m.me.x, z: m.me.z - 1 });
    const a = Math.atan2(-n.v, n.u); // 화면에서의 북쪽
    const x = box.x + box.w - 30,
      y = box.y + 32;
    g.save();
    g.translate(x, y);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = 'rgba(251,243,228,0.8)';
    g.beginPath();
    g.moveTo(0, -16);
    g.lineTo(8, 8);
    g.lineTo(0, 3);
    g.lineTo(-8, 8);
    g.closePath();
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(251,243,228,0.8)';
    g.font = `600 20px ${CAPS}`;
    g.textAlign = 'center';
    const nx = x + Math.cos(a) * 26,
      ny = y + Math.sin(a) * 26 + 7;
    g.fillText('N', nx, ny);
    g.textAlign = 'left';
  }
}

// ── 작품 명판(포스터 아래) ───────────────────────────────────
export interface WallLabel {
  texture: THREE.CanvasTexture;
  /** '원본 서비스 ↗' 자리(이 서비스가 원본이라 originalUrl이 없는 작품은 null) */
  link: UV | null;
}
/** 미술관 벽의 작품 설명처럼: 따뜻한 흰 판에 짙은 글자 */
export function wallLabel(w: Work, v: Venue, aspect: number): WallLabel {
  const W = 1024,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#e6dccb';
  g.fillRect(0, 0, W, H);
  const pad = 64;
  let y = 84;
  g.fillStyle = '#9a5a2e';
  g.font = `600 30px ${CAPS}`;
  spaced(g, `${v.name} · ${v.kind}`, pad, y, 3);
  y += 78;
  g.fillStyle = '#1d1a20';
  const ts = fit(g, w.title, (px) => `700 ${px}px ${SERIF}`, 76, W - pad * 2);
  g.fillText(w.title, pad, y);
  y += w.byline ? 68 : Math.max(44, ts * 0.6);
  if (w.byline) {
    g.font = `700 48px ${SERIF}`;
    g.fillText(w.byline, pad, y);
  }
  g.fillStyle = '#5c5560';
  g.font = `500 32px ${CAPS}`;
  spaced(g, w.subtitle.toUpperCase(), w.byline ? W / 2 : pad, y, 4);
  y += 64;
  g.fillStyle = '#2a2530';
  g.font = `400 34px ${SERIF}`;
  for (const ln of wrap(g, `“${w.backline}”`, W - pad * 2)) {
    g.fillText(ln, pad, y);
    y += 46;
  }
  y += 10;
  g.fillStyle = '#3b3540';
  g.font = `400 28px ${SANS}`;
  for (const ln of wrap(g, w.description, W - pad * 2)) {
    g.fillText(ln, pad, y);
    y += 40;
  }
  y += 18;
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(pad, y - 26, W - pad * 2, 2);
  g.font = `500 28px ${CAPS}`;
  g.fillStyle = '#7a6f7e';
  const k1 = spaced(g, '상영 시간', pad, y + 14, 2);
  g.fillStyle = '#2a2530';
  g.font = `400 28px ${SANS}`;
  g.fillText(runtimeText(w.runtime), pad + k1 + 18, y + 14);
  const mid = W / 2;
  g.font = `500 28px ${CAPS}`;
  g.fillStyle = '#7a6f7e';
  const k2 = spaced(g, w.artist ? '아티스트' : '원작', mid, y + 14, 2);
  g.fillStyle = '#2a2530';
  g.font = `400 28px ${SANS}`;
  const src = w.artist || w.sourceTitle;
  fit(g, src, (px) => `400 ${px}px ${SANS}`, 28, W - pad - mid - k2 - 18);
  g.fillText(src, mid + k2 + 18, y + 14);
  // 맨 아래: 원본 서비스 링크(원본이 따로 있는 작품만)와 작품 출처
  const ly = H - 54;
  let lw = 0;
  if (w.originalUrl) {
    g.fillStyle = '#9a5a2e';
    g.font = `400 28px ${SANS}`;
    const lt = '원본 서비스 ↗';
    lw = g.measureText(lt).width;
    g.fillText(lt, pad, ly);
    g.fillRect(pad, ly + 8, lw, 2);
  }
  g.fillStyle = '#8a8090';
  g.font = `400 24px ${SANS}`;
  const credit = w.credits;
  fit(g, credit, (px) => `400 ${px}px ${SANS}`, 24, W - pad * 2 - (lw ? lw + 30 : 0));
  g.textAlign = 'right';
  g.fillText(credit, W - pad, ly);
  g.textAlign = 'left';
  const link = lw ? { u0: (pad - 10) / W, v0: (ly - 40) / H, u1: (pad + lw + 10) / W, v1: (ly + 18) / H } : null;
  return { texture: texOf(c), link };
}

// ── 문 위 입장 안내(고른 작품을 알려 준다) ─────────────────────
export function transom(v: Venue, title: string, aspect: number) {
  const W = 1024,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d0c10';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd59a';
  g.font = `700 ${Math.round(H * 0.34)}px ${SERIF}`;
  g.textBaseline = 'middle';
  spaced(g, '입장', W * 0.07, H * 0.5, 10);
  g.fillStyle = 'rgba(255,213,154,0.35)';
  g.fillRect(W * 0.07 + H * 0.82, H * 0.22, 3, H * 0.56);
  g.fillStyle = '#f6efe4';
  const x = W * 0.07 + H * 0.92;
  fit(g, title, (px) => `400 ${px}px ${SERIF}`, Math.round(H * 0.26), W - x - W * 0.05);
  g.fillText(title, x, H * 0.42);
  g.fillStyle = 'rgba(246,239,228,0.6)';
  g.font = `600 ${Math.round(H * 0.13)}px ${CAPS}`;
  spaced(g, `${v.sign} · 문을 누르면 들어갑니다`, x, H * 0.75, 2);
  return texOf(c);
}

// ── 건물 이름 ────────────────────────────────────────────────
/** 뒤에서 빛나는 오려 낸 글자(바탕 투명). 강판 벽에 띄워 붙인다 */
export function haloLetters(main: string, sub: string, aspect: number, color = '#ffe2b0') {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,190,110,0.9)';
  g.shadowBlur = 40;
  g.fillStyle = color;
  g.font = `700 ${Math.round(H * 0.5)}px ${SERIF}`;
  spaced(g, main, W / 2, H * 0.38, H * 0.12, 'center');
  g.shadowBlur = 18;
  g.font = `600 ${Math.round(H * 0.16)}px ${CAPS}`;
  spaced(g, sub, W / 2, H * 0.84, H * 0.06, 'center');
  return texOf(c);
}
/** 극장 차양의 글판: 흰 바탕에 검은 글자, 뒤에서 빛난다 */
export function marquee(top: string, titles: string[], aspect: number) {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4ead6';
  g.fillRect(0, 0, W, H);
  // 위아래 필름 띠(검은 띠에 구멍)
  for (const y0 of [0, H - H * 0.1]) {
    g.fillStyle = '#16120f';
    g.fillRect(0, y0, W, H * 0.1);
    g.fillStyle = '#f4ead6';
    for (let x = H * 0.04; x < W; x += H * 0.12) g.fillRect(x, y0 + H * 0.025, H * 0.06, H * 0.05);
  }
  g.fillStyle = '#16120f';
  g.textBaseline = 'middle';
  g.font = `600 ${Math.round(H * 0.17)}px ${CAPS}`;
  spaced(g, top, W / 2, H * 0.27, H * 0.05, 'center');
  const t = titles.join('  ·  ').toUpperCase();
  fit(g, t, (px) => `600 ${px}px ${CAPS}`, Math.round(H * 0.36), W * 0.92);
  spaced(g, t, W / 2, H * 0.64, 6, 'center');
  return texOf(c);
}
/** 세로 간판: 옛 극장식. 맨 위 필름 릴, 양옆 필름 구멍, 세로 글자, 아래 번호 */
export function blade(text: string, sub: string) {
  const W = 256,
    H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#17110f';
  g.fillRect(0, 0, W, H);
  // 양옆 필름 띠
  for (const x0 of [10, W - 40]) {
    g.fillStyle = '#2a201c';
    g.fillRect(x0, 0, 30, H);
    g.fillStyle = '#0a0706';
    for (let y = 14; y < H; y += 38) g.fillRect(x0 + 8, y, 14, 20);
  }
  // 필름 릴
  const cx = W / 2,
    cy = 150,
    R = 74;
  g.strokeStyle = '#ffd9a0';
  g.fillStyle = '#ffd9a0';
  g.shadowColor = 'rgba(255,180,100,0.9)';
  g.shadowBlur = 18;
  g.lineWidth = 9;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.arc(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52, R * 0.2, 0, Math.PI * 2);
    g.fill();
  }
  g.beginPath();
  g.arc(cx, cy, R * 0.12, 0, Math.PI * 2);
  g.fill();
  g.font = `700 150px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...text].forEach((ch, i) => g.fillText(ch, cx, 400 + i * 220));
  g.shadowBlur = 0;
  g.fillStyle = '#e8dccb';
  g.font = `600 46px ${CAPS}`;
  g.fillText(sub, cx, H - 120);
  return texOf(c);
}
/** 갤러리 벽의 작은 이름판(콘크리트에 새긴 글자) */
export function plaque(text: string, sub: string) {
  const W = 1024,
    H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(0,0,0,0)';
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#efe6d6';
  g.textBaseline = 'middle';
  g.font = `600 96px ${CAPS}`;
  spaced(g, text, 0, H * 0.4, 18);
  g.font = `400 44px ${SANS}`;
  g.fillStyle = 'rgba(239,230,214,0.75)';
  g.fillText(sub, 4, H * 0.82);
  return texOf(c);
}

// ── 52번가 카드룸 Fifty-Two ─────────────────────────────────────────
/** 붉은 네온 영문 이름과 겹친 에이스 두 장(바탕 투명). 유리관의 하얀 심과 번지는 빛을 함께 그린다. 글자는 판 너비에 맞춘다 */
export function neonSign(text: string, aspect: number) {
  const W = 2048,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.lineJoin = g.lineCap = 'round';
  const tube = (draw: () => void, color: string) => {
    for (const [blur, width, style] of [
      [H * 0.16, H * 0.05, color],
      [H * 0.06, H * 0.03, color],
      [0, H * 0.012, '#fff4f2'],
    ] as const) {
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.lineWidth = width;
      g.strokeStyle = style;
      draw();
    }
    g.shadowBlur = 0;
  };
  // 부채꼴로 겹친 에이스 두 장(A♠ 차가운 흰빛, A♥ 붉은빛): 카드 테두리·모서리 A·가운데 무늬를 관으로
  const spade = (cx: number, cy: number, k: number) => {
    g.beginPath();
    g.moveTo(cx, cy - k);
    g.bezierCurveTo(cx + k * 1.3, cy - k * 0.1, cx + k * 0.9, cy + k * 0.75, cx + k * 0.08, cy + k * 0.42);
    g.lineTo(cx + k * 0.3, cy + k);
    g.lineTo(cx - k * 0.3, cy + k);
    g.lineTo(cx - k * 0.08, cy + k * 0.42);
    g.bezierCurveTo(cx - k * 0.9, cy + k * 0.75, cx - k * 1.3, cy - k * 0.1, cx, cy - k);
    g.stroke();
  };
  const heart = (cx: number, cy: number, k: number) => {
    g.beginPath();
    g.moveTo(cx, cy + k);
    g.bezierCurveTo(cx - k * 1.5, cy - k * 0.1, cx - k * 0.7, cy - k * 1.1, cx, cy - k * 0.35);
    g.bezierCurveTo(cx + k * 0.7, cy - k * 1.1, cx + k * 1.5, cy - k * 0.1, cx, cy + k);
    g.stroke();
  };
  const card = (cx: number, cy: number, rot: number, color: string, suit: typeof spade) => {
    const ch = H * 0.8,
      cw = ch * 0.68,
      r = cw * 0.12;
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    tube(() => {
      g.beginPath();
      g.roundRect(-cw / 2, -ch / 2, cw, ch, r);
      g.stroke();
    }, color);
    g.font = `700 ${Math.round(ch * 0.2)}px ${SERIF}`;
    tube(() => g.strokeText('A', -cw / 2 + cw * 0.1, -ch / 2 + ch * 0.15), color);
    tube(() => suit(0, ch * 0.04, ch * 0.2), color);
    g.restore();
  };
  card(W * 0.085, H * 0.5, -0.24, '#9cc8ff', spade);
  card(W * 0.15, H * 0.52, 0.16, '#ff3355', heart);
  // 글자: 굵은 획을 관처럼 테두리만
  const x0 = W * 0.23,
    room = W * 0.96 - x0;
  let px = Math.round(H * 0.62);
  const width = () => [...text].reduce((s, ch) => s + g.measureText(ch).width + gap, -gap);
  let gap = 0;
  do {
    g.font = `600 ${px}px ${CAPS}`;
    gap = px * 0.1;
  } while (width() > room && (px -= 4) > 20);
  tube(() => {
    spacedStroke(g, text, x0, H * 0.54, gap);
  }, '#ff3355');
  return texOf(c);
}
function spacedStroke(g: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let cx = x;
  g.textAlign = 'left';
  for (const ch of text) {
    g.strokeText(ch, cx, y);
    cx += g.measureText(ch).width + spacing;
  }
}
/** 벽돌에 하얗게 칠해 조금 바랜 글씨(바탕 투명) */
export function ghostSign(main: string, sub: string, aspect: number) {
  const W = 1536,
    H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(236,226,206,0.62)';
  g.font = `700 ${Math.round(H * 0.5)}px ${SERIF}`;
  g.textAlign = 'center';
  g.fillText(main, W / 2, H * 0.38, W * 0.92);
  g.font = `600 ${Math.round(H * 0.17)}px ${CAPS}`;
  g.fillStyle = 'rgba(236,226,206,0.5)';
  spaced(g, sub, W / 2, H * 0.84, H * 0.06, 'center');
  // 칠이 벗겨진 자리: 글자를 군데군데 지운다
  g.globalCompositeOperation = 'destination-out';
  let a = 7;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`;
    g.fillRect(r() * W, r() * H, 3 + r() * 26, 2 + r() * 9);
  }
  g.globalCompositeOperation = 'source-over';
  return texOf(c);
}

/** 가로등 깃발: 마을 이름과 지금 하는 것 */
export function banner(title: string, sub: string, color: string, channel = false) {
  const W = 256,
    H = 640;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  // 천의 결과 아래로 갈수록 조금 어두운 주름
  for (let x = 0; x < W; x += 6) {
    g.fillStyle = `rgba(0,0,0,${0.04 + 0.04 * Math.sin(x * 0.07)})`;
    g.fillRect(x, 0, 3, H);
  }
  g.fillStyle = 'rgba(255,240,220,0.75)';
  g.fillRect(28, 46, 44, 5);
  g.fillStyle = '#f6efe2';
  g.font = `600 22px ${CAPS}`;
  spaced(g, 'Art Street', 28, 92, 3);
  g.font = `700 64px ${SERIF}`;
  let y = 196;
  // 좁은 깃발에서도 ‘피아노홀’ 네 글자를 한 줄에 둔다.
  for (const ln of channel ? title.split(' ') : wrap(g, title, W - 56)) {
    g.fillText(ln, 28, y, W - 56);
    y += 78;
  }
  g.font = `400 30px ${SANS}`;
  g.fillStyle = 'rgba(246,239,226,0.85)';
  for (const ln of wrap(g, sub, W - 56)) {
    g.fillText(ln, 28, y + 10);
    y += 42;
  }
  g.font = `600 24px ${CAPS}`;
  g.fillStyle = 'rgba(246,239,226,0.7)';
  if (channel) {
    playMark(g, 24, 553, 48);
    g.font = `600 35px ${CAPS}`;
    g.fillStyle = '#fff0cf';
    g.fillText('YouTube', 82, 583, 107);
    externalArrow(g, 204, 555);
  } else spaced(g, 'TONIGHT', 28, H - 54, 4);
  return texOf(c);
}
/** 52번가 카드룸 입간판의 칠판: 분필 글씨와 에이스·칩 그림 */
export function chalkboard(name: string) {
  const W = 512,
    H = 768;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1e2422');
  bg.addColorStop(1, '#141917');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 지운 자국
  const r = rng(31);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(230,230,220,${0.02 + r() * 0.03})`;
    g.fillRect(r() * W, r() * H, 60 + r() * 160, 8 + r() * 30);
  }
  const chalk = 'rgba(240,236,224,0.92)';
  g.fillStyle = chalk;
  g.strokeStyle = chalk;
  g.lineWidth = 4;
  g.lineCap = g.lineJoin = 'round';
  g.font = `600 40px ${CAPS}`;
  spaced(g, name, W / 2, 86, 4, 'center');
  g.textAlign = 'center';
  fit(g, '오늘의 테이블', (px) => `700 ${px}px ${SERIF}`, 52, W - 80);
  g.fillText('오늘의 테이블', W / 2, 176);
  g.textAlign = 'left';
  g.font = `400 36px ${SANS}`;
  const rows: [string, string][] = [
    ['9인 토너먼트', '20:00'],
    ['6맥스 연습', '언제나'],
    ['복기 노트', '무료'],
  ];
  rows.forEach(([a, b2], i) => {
    const y = 262 + i * 62;
    g.fillText(a, 52, y);
    g.textAlign = 'right';
    g.fillText(b2, W - 52, y);
    g.textAlign = 'left';
  });
  g.fillStyle = 'rgba(255,170,170,0.9)';
  g.fillText('커피 · 차 · 맥주', 52, 470);
  // 에이스 카드와 칩
  g.save();
  g.translate(150, 610);
  g.rotate(-0.18);
  g.strokeStyle = chalk;
  g.strokeRect(-48, -70, 96, 140);
  g.fillStyle = chalk;
  g.font = `700 34px ${SERIF}`;
  g.fillText('A', -38, -38);
  g.font = `400 70px ${SERIF}`;
  g.textAlign = 'center';
  g.fillText('\u2660', 0, 30);
  g.restore();
  g.strokeStyle = 'rgba(255,150,150,0.95)';
  g.lineWidth = 5;
  for (const [x, y] of [
    [330, 640],
    [372, 610],
  ]) {
    g.beginPath();
    g.arc(x, y, 46, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 28, 0, Math.PI * 2);
    g.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * 32, y + Math.sin(a) * 32);
      g.lineTo(x + Math.cos(a) * 44, y + Math.sin(a) * 44);
      g.stroke();
    }
  }
  return texOf(c);
}
/** 포커 칩 앞면: 붉은 바탕, 가장자리 흰 띠 여덟, 가운데 크림색 원에 스페이드와 이름 */
export function chipFace(name: string) {
  const S = 512,
    c = canvas(S),
    g = c.getContext('2d')!;
  const m = S / 2;
  g.fillStyle = '#9e1b28';
  g.beginPath();
  g.arc(m, m, m, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f3ece0';
  for (let k = 0; k < 8; k++) {
    g.save();
    g.translate(m, m);
    g.rotate((k / 8) * Math.PI * 2);
    g.fillRect(-26, -m, 52, 74);
    g.restore();
  }
  g.strokeStyle = '#f3ece0';
  g.lineWidth = 6;
  g.setLineDash([18, 12]);
  g.beginPath();
  g.arc(m, m, m * 0.66, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#f3ece0';
  g.beginPath();
  g.arc(m, m, m * 0.56, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#16181c';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `400 150px ${SERIF}`;
  g.fillText('\u2660', m, m - 12);
  g.font = `600 34px ${CAPS}`;
  spaced(g, name, m, m + 92, 3, 'center');
  g.fillStyle = '#9e1b28';
  g.font = `600 26px ${CAPS}`;
  spaced(g, "HOLD'EM", m, m - 104, 4, 'center');
  return texOf(c);
}
/** 포커 칩 옆면: 붉은 띠에 흰 마디 */
export function chipEdge() {
  const W = 512,
    H = 32,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#9e1b28';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f3ece0';
  for (let k = 0; k < 8; k++) g.fillRect((k / 8) * W + W / 32, 0, W / 16, H);
  return texOf(c);
}
/** 건물 모퉁이의 주소 판(파란 법랑) */
export function addressPlate(road: string, no: string) {
  const W = 256,
    H = 160,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#1d3f7a';
  g.beginPath();
  g.roundRect(0, 0, W, H, 18);
  g.fill();
  g.strokeStyle = '#e8eef8';
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(10, 10, W - 20, H - 20, 12);
  g.stroke();
  g.fillStyle = '#f2f5fb';
  g.textAlign = 'center';
  fit(g, road, (px) => `700 ${px}px ${SANS}`, 40, W - 40);
  g.fillText(road, W / 2, 68);
  g.font = `600 56px ${CAPS}`;
  g.fillText(no, W / 2, 128);
  return texOf(c);
}

/** 강판 벽에 한국어와 영문 이름을 두 줄로 띄운 네온. */
export function hallSign(main: string, sub: string, aspect: number) {
  const W = 2048, H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#ffb968';
  g.shadowBlur = 16;
  g.fillStyle = '#ffe2b0';
  fit(g, main, (px) => `700 ${px}px ${SERIF}`, H * 0.48, W * 0.51);
  g.fillText(main, W / 2, H * 0.35);
  g.shadowBlur = 8;
  g.font = `600 ${Math.round(H * 0.17)}px ${CAPS}`;
  spaced(g, sub, W / 2, H * 0.74, H * 0.025, 'center');
  return texOf(c);
}

/** 벽돌 위에 비치는 옛 칠. 굴뚝은 한 줄에 한 글자, 극장 벽은 한 줄에 번지수를 넣는다. */
export function paintedLetters(lines: string[]) {
  const c = canvas(256, 192 * lines.length);
  const g = c.getContext('2d')!;
  g.font = `700 158px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(241,224,192,0.77)';
  lines.forEach((line, i) => g.fillText(line, 128, (i + 0.5) * 192));
  return texOf(c);
}

/** 피아노홀 유리문 옆 채널 명판. 명판 전체가 링크다. */
export function channelPlaque() {
  const c = canvas(720, 240);
  const g = c.getContext('2d')!;
  g.fillStyle = '#211920';
  g.fillRect(0, 0, 720, 240);
  g.strokeStyle = '#edc283';
  g.lineWidth = 5;
  g.strokeRect(9, 9, 702, 222);
  playMark(g, 48, 78, 118);
  g.fillStyle = '#fff1ce';
  g.font = `700 62px ${SERIF}`;
  g.fillText('88번가 피아노홀', 201, 108, 470);
  g.fillStyle = '#f3c581';
  g.font = `600 57px ${CAPS}`;
  g.fillText('YouTube', 204, 182);
  externalArrow(g, 399, 149);
  return texOf(c);
}

function externalArrow(g: CanvasRenderingContext2D, x: number, y: number) {
  g.beginPath();
  g.moveTo(x, y + 28);
  g.lineTo(x + 28, y);
  g.moveTo(x + 2, y);
  g.lineTo(x + 28, y);
  g.lineTo(x + 28, y + 26);
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 5;
  g.stroke();
}

function playMark(g: CanvasRenderingContext2D, x: number, y: number, w: number) {
  g.save();
  g.translate(x, y);
  g.scale(w / 100, w / 100);
  g.fillStyle = '#f3312d';
  g.beginPath();
  g.roundRect(0, 0, 100, 70, 19);
  g.fill();
  g.fillStyle = 'white';
  g.beginPath();
  g.moveTo(40, 16);
  g.lineTo(72, 35);
  g.lineTo(40, 54);
  g.fill();
  g.restore();
}

/** 두 벽면에서 공유하는 작은 영화 포스터. 야경과 영사 필름의 구멍을 그린다. */
export function shortsPoster() {
  const c = canvas(480, 720);
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 610);
  sky.addColorStop(0, '#102932');
  sky.addColorStop(0.6, '#286269');
  sky.addColorStop(1, '#e8ad75');
  g.fillStyle = sky;
  g.fillRect(0, 0, 480, 720);
  g.fillStyle = '#f6c179';
  g.beginPath();
  g.arc(309, 440, 105, 0, Math.PI * 2);
  g.fill();
  for (const [x, y, r] of [[97, 367, 17], [173, 412, 8], [389, 310, 10]]) {
    g.fillStyle = '#ffefc5';
    g.beginPath();
    g.ellipse(x, y, r, r / 5, 0, 0, Math.PI * 2);
    g.ellipse(x, y, r / 5, r, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 지붕과 빛이 켜진 창
  const random = rng(192);
  for (const [i, h] of [195, 138, 121, 67, 108, 85, 116, 160].entries()) {
    const x = i * 60;
    g.fillStyle = i % 2 ? '#14333c' : '#20444a';
    g.fillRect(x, 593 - h, 60, h);
    g.fillRect(x + 12, 582 - h, 28, 11);
    g.fillStyle = '#ffda94';
    for (let y = 610 - h; y < 574; y += 24) {
      for (const dx of [12, 34]) if (random() > .46) g.fillRect(x + dx, y, 10, 13);
    }
  }
  g.textAlign = 'center';
  g.fillStyle = '#fff1d3';
  g.font = `700 86px ${SERIF}`;
  g.fillText('별일 아닌', 240, 161);
  g.font = `700 107px ${SERIF}`;
  g.fillText('연대기', 240, 284);
  g.fillStyle = '#11212b';
  g.fillRect(0, 591, 480, 129);
  g.fillStyle = '#f9d197';
  for (let x = 30; x < 460; x += 36) g.fillRect(x, 28, 22, 13);
  g.strokeStyle = '#f9d197';
  g.lineWidth = 4;
  g.strokeRect(10, 10, 460, 700);
  playMark(g, 38, 627, 68);
  g.fillStyle = '#fff2cd';
  g.font = `600 48px ${CAPS}`;
  g.fillText('YouTube Shorts', 263, 667, 278);
  externalArrow(g, 411, 638);
  return texOf(c);
}
/** 공연장 벽에 길게 드리운 공연 깃발: 건반 띠, 큰 LIVE, 이름과 작품 */
export function concertBanner(venue: Venue, lines: string[], color: string) {
  const W = 320,
    H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 7) {
    g.fillStyle = `rgba(0,0,0,${0.03 + 0.03 * Math.sin(x * 0.09)})`;
    g.fillRect(x, 0, 3, H);
  }
  // 건반 띠(아래)
  const ky = H - 230;
  g.fillStyle = '#f3ede2';
  g.fillRect(0, ky, W, 190);
  const kw = W / 7;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let k = 1; k < 7; k++) g.fillRect(k * kw - 1, ky, 2, 190);
  g.fillStyle = '#141216';
  for (const k of [1, 2, 4, 5, 6]) g.fillRect(k * kw - kw * 0.3, ky, kw * 0.6, 115);
  g.fillStyle = '#f3ede2';
  g.font = `600 30px ${CAPS}`;
  g.fillText(venue.en, 30, 80, W - 60);
  g.font = `700 150px ${CAPS}`;
  g.fillText('LIVE', 26, 250);
  g.fillRect(30, 290, 90, 6);
  g.font = `700 54px ${SERIF}`;
  const nameLines = wrap(g, venue.name, W - 60);
  nameLines.forEach((line, i) => g.fillText(line, 30, 365 + i * 62));
  g.font = `400 32px ${SANS}`;
  g.fillStyle = 'rgba(243,237,226,0.85)';
  let y = 365 + nameLines.length * 62 + 18;
  for (const ln of lines) {
    for (const part of wrap(g, ln, W - 60)) {
      g.fillText(part, 30, y);
      y += 44;
    }
    y += 12;
  }
  return texOf(c);
}
/** 극장 포스터 위의 작은 머리판 */
export function nowShowing() {
  const W = 512,
    H = 72,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#121010';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd59a';
  g.font = `600 40px ${CAPS}`;
  g.textBaseline = 'middle';
  spaced(g, 'NOW SHOWING', W / 2, H / 2 + 2, 8, 'center');
  return texOf(c);
}
/** 갤러리 기획전 현수막: 흰 바탕에 작품 그림, 제목, 기간 */
export function exhibitionBanner(img: CanvasImageSource | null, name: string, title: string, sub: string, dates: string) {
  const W = 512,
    H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2efe9';
  g.fillRect(0, 0, W, H);
  if (img) {
    // 그림은 위쪽에 꽉 차게(가운데를 잘라)
    const iw = (img as HTMLImageElement).width || 1,
      ih = (img as HTMLImageElement).height || 1;
    const bw = W,
      bh = H * 0.62;
    const k = Math.max(bw / iw, bh / ih);
    g.save();
    g.beginPath();
    g.rect(0, 0, bw, bh);
    g.clip();
    g.drawImage(img, (bw - iw * k) / 2, (bh - ih * k) / 2, iw * k, ih * k);
    g.restore();
  }
  g.fillStyle = '#1a1a1c';
  g.font = `600 26px ${CAPS}`;
  spaced(g, name, 40, H * 0.62 + 64, 5);
  g.font = `700 76px ${SERIF}`;
  g.fillText(title, 40, H * 0.62 + 160);
  g.font = `400 32px ${SANS}`;
  g.fillStyle = '#4a4a50';
  g.fillText(sub, 40, H * 0.62 + 224);
  g.fillStyle = '#9a5a2e';
  g.font = `600 30px ${CAPS}`;
  spaced(g, dates, 40, H - 52, 3);
  return texOf(c);
}
/** 유리에 붙인 흰 글자(바탕 투명) */
export function vinyl(lines: [string, number, string][]) {
  const W = 1024,
    H = 320,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = 'rgba(250,248,244,0.9)';
  g.textBaseline = 'alphabetic';
  let y = 0;
  for (const [text, px, font] of lines) {
    y += px * 1.35;
    g.font = `${font === 'caps' ? '600' : font === 'serif' ? '700' : '400'} ${px}px ${font === 'caps' ? CAPS : font === 'serif' ? SERIF : SANS}`;
    if (font === 'caps') spaced(g, text, 20, y, px * 0.12);
    else g.fillText(text, 20, y);
  }
  return texOf(c);
}

/** 비상구 표시등(초록 바탕, 흰 글자와 달리는 사람) */
export function exitSign() {
  const W = 256,
    H = 104,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#0f8a4a';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f2fff6';
  g.font = `700 46px ${SANS}`;
  g.textBaseline = 'middle';
  g.fillText('비상구', 104, H / 2 + 2);
  // 달리는 사람(아주 단순하게)
  g.strokeStyle = '#f2fff6';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(58, 24, 8, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(52, 38);
  g.lineTo(44, 62);
  g.moveTo(52, 38);
  g.lineTo(70, 50);
  g.moveTo(44, 62);
  g.lineTo(30, 84);
  g.moveTo(44, 62);
  g.lineTo(64, 76);
  g.lineTo(70, 92);
  g.moveTo(52, 40);
  g.lineTo(34, 46);
  g.stroke();
  return texOf(c);
}

/** 24번가 극장 영사실 벽의 법랑 표지: 바깥 위층 창으로도 보이는 PROJECTION */
export function boothSign() {
  const W = 672,
    H = 144,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#ded4bd';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#7c2f22';
  g.lineWidth = 5;
  g.strokeRect(11, 11, W - 22, H - 22);
  g.fillStyle = '#2b241d';
  g.textBaseline = 'middle';
  g.font = `700 60px ${SERIF}`;
  g.fillText('영사실', 44, H / 2 + 3);
  g.font = `600 46px ${CAPS}`;
  spaced(g, 'PROJECTION', W - 44, H / 2 + 3, 7, 'right');
  // 모서리 나사와 이가 빠진 자리
  for (const [x, y] of [[24, 24], [W - 24, 24], [24, H - 24], [W - 24, H - 24]]) {
    g.fillStyle = '#6d6252';
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.fill();
  }
  const r = rng(24);
  for (let i = 0; i < 9; i++) {
    g.fillStyle = 'rgba(70,40,24,0.5)';
    g.beginPath();
    g.ellipse(r() < 0.5 ? r() * 40 : W - r() * 40, r() * H, 2 + r() * 5, 1 + r() * 4, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return texOf(c);
}
/** 극장 로비의 불 켜진 간판: 한글 이름과 옆의 영문(없으면 가운데에 이름만) */
export function lobbySign(name: string, en: string, w: number, h: number, dark = false) {
  const H = 144,
    W = Math.round((H * w) / h),
    c = canvas(W, H),
    g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, dark ? '#7a1622' : '#fff0cf');
  gr.addColorStop(1, dark ? '#560d17' : '#f3d79c');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = dark ? '#e9b765' : '#8a2f22';
  g.lineWidth = 4;
  g.strokeRect(10, 10, W - 20, H - 20);
  g.fillStyle = dark ? '#ffe6b4' : '#3a1a12';
  g.textBaseline = 'middle';
  g.font = `700 74px ${SERIF}`;
  if (!en) {
    g.textAlign = 'center';
    g.fillText(name, W / 2, H / 2 + 4);
    return texOf(c);
  }
  g.textAlign = 'left';
  g.fillText(name, 38, H / 2 + 4);
  g.font = `600 44px ${CAPS}`;
  spaced(g, en, W - 38, H / 2 + 4, 5, 'right');
  return texOf(c);
}
/** 매표소 위 글판: 검은 홈판에 흰 글자를 끼운 상영 안내. 상영관 이름과 상영작마다 상영 시간 */
export function filmBoard(hall: string, films: { title: string; time: string }[]) {
  const W = 900,
    H = 540,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#17120f';
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,235,200,0.05)';
  for (let y = 0; y < H; y += 18) g.fillRect(0, y, W, 2);
  g.textBaseline = 'middle';
  g.fillStyle = '#ffcf8c';
  g.font = `700 54px ${SERIF}`;
  g.textAlign = 'left';
  g.fillText('오늘의 상영', 48, 74);
  g.textAlign = 'right';
  g.font = `400 38px ${SERIF}`;
  g.fillText(hall, W - 48, 76);
  g.fillStyle = '#b5522f';
  g.fillRect(48, 122, W - 96, 5);
  const rows = Math.max(4, films.length);
  const step = (H - 170) / rows;
  films.forEach((f, i) => {
    const y = 146 + step * (i + 0.5);
    const size = Math.min(50, step * 0.56);
    g.fillStyle = '#f6ecd8';
    g.textAlign = 'left';
    g.font = `400 ${size}px ${SERIF}`;
    g.fillText(f.title, 48, y, W - 270);
    g.textAlign = 'right';
    g.font = `600 ${size}px ${CAPS}`;
    g.fillText(f.time, W - 48, y);
  });
  return texOf(c);
}
/** 영사실 벽의 상영표: 극장에 걸린 작품과 상영 시간(작품이 늘면 줄도 는다) */
export function showSheet(films: { title: string; time: string }[]) {
  const W = 440,
    H = 600,
    c = canvas(W, H),
    g = c.getContext('2d')!;
  g.fillStyle = '#e9e0c9';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#8a2f22';
  g.font = `700 44px ${SERIF}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillText('오늘의 상영', W / 2, 66);
  g.fillRect(36, 108, W - 72, 4);
  const rows = Math.max(6, films.length);
  const step = (H - 170) / rows;
  for (let i = 0; i < rows; i++) {
    const y = 122 + step * (i + 0.5);
    g.fillStyle = 'rgba(60,40,24,0.28)';
    g.fillRect(36, y + step / 2, W - 72, 1.5);
    const f = films[i];
    if (!f) continue;
    g.fillStyle = '#2b241d';
    g.textAlign = 'left';
    g.font = `400 ${Math.min(34, step * 0.5)}px ${SERIF}`;
    g.fillText(f.title, 40, y, W - 170);
    g.textAlign = 'right';
    g.font = `600 ${Math.min(34, step * 0.5)}px ${CAPS}`;
    g.fillText(f.time, W - 40, y);
  }
  return texOf(c);
}

// ── 재즈바 Twelve Bar ─────────────────────────────────────
/** 네온관 하나를 그린다: 넓게 번지는 빛, 관의 색, 하얀 심 */
function neonTube(g: CanvasRenderingContext2D, H: number, color: string, draw: () => void, k = 1) {
  for (const [blur, width, style] of [
    [H * 0.14 * k, H * 0.045 * k, color],
    [H * 0.05 * k, H * 0.026 * k, color],
    [0, H * 0.011 * k, '#fff6e6'],
  ] as const) {
    g.shadowColor = color;
    g.shadowBlur = blur;
    g.lineWidth = width;
    g.strokeStyle = style;
    draw();
  }
  g.shadowBlur = 0;
}
/** 호박빛 겹음표와 필기체 이름, 푸른빛 한글 이름. */
export function jazzNeon(text: string, sub: string, aspect: number) {
  const W = 2048, H = Math.round(W / aspect);
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.textBaseline = 'alphabetic';
  g.lineJoin = g.lineCap = 'round';
  const amber = '#ffab4a', blue = '#6fd6ff';
  neonTube(g, H, amber, () => {
    for (const [x, y] of [[0.22, 0.6], [0.48, 0.51]]) {
      g.beginPath();
      g.ellipse(H * x, H * y, H * 0.09, H * 0.055, -0.35, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(H * (x + 0.08), H * (y - 0.02));
      g.lineTo(H * (x + 0.08), H * (y - 0.34));
      g.stroke();
    }
    g.beginPath();
    g.moveTo(H * 0.3, H * 0.26);
    g.lineTo(H * 0.56, H * 0.17);
    g.stroke();
  });
  // 이름: 판 너비에 맞춘다
  const x0 = W * 0.15,
    room = W * 0.97 - x0;
  let px = Math.round(H * 0.56);
  do g.font = `italic 500 ${px}px ${SCRIPT}`;
  while (g.measureText(text).width > room && (px -= 4) > 20);
  const tw = g.measureText(text).width;
  const base = H * 0.56;
  neonTube(g, H, amber, () => g.strokeText(text, x0 + (room - tw) / 2, base));
  // 아래 작은 줄
  g.font = `600 ${Math.round(H * 0.15)}px ${CAPS}`;
  neonTube(g, H, blue, () => spacedStroke(g, sub, x0 + room / 2 - measureSpaced(g, sub, H * 0.05) / 2, H * 0.86, H * 0.05), 0.3);
  return texOf(c);
}
function measureSpaced(g: CanvasRenderingContext2D, text: string, spacing: number) {
  return [...text].reduce((s, ch) => s + g.measureText(ch).width + spacing, -spacing);
}
/** 12번가 재즈바 세로 간판: 짙은 남색 판, 둘레 호박빛 관, 세로로 JAZZ, 아래 작은 줄 */
export function jazzBlade(word: string, sub: string) {
  const W = 256,
    H = 1024;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c1220';
  g.fillRect(0, 0, W, H);
  g.lineJoin = g.lineCap = 'round';
  neonTube(g, 480, '#ffab4a', () => {
    g.beginPath();
    g.roundRect(18, 18, W - 36, H - 36, 26);
    g.stroke();
  }, 0.5);
  g.font = `600 176px ${CAPS}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...word].forEach((ch, i) => neonTube(g, 900, '#6fd6ff', () => g.strokeText(ch, W / 2, 150 + i * 196), 0.8));
  g.fillStyle = '#ffe2b8';
  g.font = `600 44px ${CAPS}`;
  g.shadowColor = '#ffab4a';
  g.shadowBlur = 14;
  g.fillText(sub, W / 2, H - 90);
  g.shadowBlur = 0;
  return texOf(c);
}
/** 12번가 재즈바 셋 리스트 칠판의 i번째 줄 텍스처 좌표(0..1) */
export function chalkRow(i: number): UV {
  const top = 222 + i * 106;
  return { u0: 28 / 512, u1: 484 / 512, v0: top / 768, v1: (top + 98) / 768 };
}
/** 12번가 재즈바 입간판 칠판: 넘친 곡이 없으면 오늘의 연주 순서(시간과 곡), 있으면 벽 밖 곡 셋 리스트 */
export function setList(name: string, sets: string[], archived = false) {
  const W = 512,
    H = 768;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1d2220');
  bg.addColorStop(1, '#121614');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const r = rng(47);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(230,230,220,${0.02 + r() * 0.03})`;
    g.fillRect(r() * W, r() * H, 60 + r() * 160, 8 + r() * 30);
  }
  const chalk = 'rgba(240,236,224,0.92)';
  g.fillStyle = chalk;
  g.strokeStyle = chalk;
  g.lineWidth = 4;
  g.lineCap = g.lineJoin = 'round';
  g.textAlign = 'center';
  g.font = `italic 500 46px ${SCRIPT}`;
  g.fillText(name, W / 2, 84);
  g.font = `700 50px ${SERIF}`;
  g.fillText(archived ? '셋 리스트' : '오늘의 연주', W / 2, 168);
  if (archived) {
    g.font = `400 26px ${SANS}`;
    g.fillStyle = '#bfd2c4';
    g.fillText('포스터 밖의 곡 · 눌러서 선택', W / 2, 208);
    g.textAlign = 'left';
    sets.forEach((title, i) => {
      const top = chalkRow(i).v0 * H;
      g.fillStyle = '#8f9e90';
      g.fillRect(32, top + 3, W - 64, 2);
      g.font = `600 29px ${CAPS}`;
      g.fillStyle = '#edc88b';
      g.fillText(String(i + 1).padStart(2, '0'), 36, top + 60);
      g.fillStyle = chalk;
      fit(g, title, (px) => `600 ${px}px ${SANS}`, 38, 362);
      g.fillText(title, 80, top + 60, 362);
      g.fillText('›', W - 54, top + 60);
    });
    g.fillStyle = '#dbbe90';
    g.font = `600 27px ${CAPS}`;
    spaced(g, 'TWELVE BAR   /   ARCHIVE', 36, 687, 2);
    return texOf(c);
  }
  g.textAlign = 'left';
  const times = ['20:00', '21:00', '22:00', '23:00'];
  let y = 248;
  sets.slice(0, 4).forEach((t, i) => {
    g.fillStyle = 'rgba(255,214,150,0.95)';
    g.font = `600 34px ${CAPS}`;
    g.fillText(times[i], 44, y);
    g.fillStyle = chalk;
    fit(g, t, (px) => `400 ${px}px ${SANS}`, 32, W - 150 - 44);
    g.fillText(t, 150, y);
    y += 60;
  });
  g.fillStyle = 'rgba(160,220,255,0.9)';
  g.font = `400 32px ${SANS}`;
  g.fillText('칵테일 · 위스키 · 와인', 44, Math.max(y + 18, 520));
  // 음표 둘과 오선 한 토막
  g.strokeStyle = 'rgba(240,236,224,0.8)';
  g.lineWidth = 3;
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    g.moveTo(60, 620 + k * 14);
    g.quadraticCurveTo(W / 2, 600 + k * 14, W - 60, 626 + k * 14);
    g.stroke();
  }
  g.fillStyle = chalk;
  for (const [x, yy] of [
    [190, 650],
    [300, 636],
  ]) {
    g.beginPath();
    g.ellipse(x, yy, 15, 11, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillRect(x + 12, yy - 74, 4, 74);
  }
  g.fillRect(202, 576, 114, 8);
  return texOf(c);
}

/** 입간판 아래 띠의 줄: 부제와 연주자(연주자가 제목과 같으면 부제만, 예: Kenny G · Dying Young) */
export const standCredit = (w: Pick<Work, 'title' | 'subtitle' | 'artist'>) =>
  [w.subtitle, w.artist && w.artist !== w.title ? w.artist : null].filter(Boolean).join(' · ');
/**
 * 입간판 판: 위 머리띠에 곡 제목, 가운데 표지(2:3), 아래 띠에 부제·연주자.
 * 제목은 한 줄에 들도록 줄이고, 그래도 넘치면 어절에서 두 줄로 나눈다(〈Who Gets the Last Word?〉). 더 길면 가로로 눌러 칸 안에 넣는다.
 */
export function standBoard(img: CanvasImageSource | null, title: string, credit: string) {
  const W = 512;
  const px = W / STAND.w;
  const head = Math.round(STAND.head * px),
    coverH = Math.round((W * 3) / 2),
    foot = Math.round(STAND.foot * px),
    H = head + coverH + foot;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#16120f';
  g.fillRect(0, 0, W, H);
  if (img) g.drawImage(img, 0, head, W, coverH);
  g.fillStyle = '#c9a25a';
  g.fillRect(0, head - 4, W, 4);
  g.fillRect(0, head + coverH, W, 4);
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const max = W - 48;
  // 머리띠: 곡 제목
  const titleFont = (s: number) => `700 ${s}px ${SERIF}`;
  const band = head - 4;
  g.fillStyle = '#f3d9a4';
  let lines = [title],
    size = 0;
  for (let s = Math.round(band * 0.42); s >= Math.round(band * 0.3) && !size; s--) {
    g.font = titleFont(s);
    if (g.measureText(title).width <= max) size = s;
  }
  // 두 줄: 어절 사이에서 두 줄 길이가 가장 비슷한 자리로 나눈다
  const words = title.trim().split(/\s+/);
  for (let s = Math.round(band * 0.33); s >= Math.round(band * 0.2) && !size && words.length > 1; s--) {
    g.font = titleFont(s);
    let best: string[] | null = null,
      bestW = Infinity;
    for (let k = 1; k < words.length; k++) {
      const l = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
      const w = Math.max(...l.map((x) => g.measureText(x).width));
      if (w < bestW) (best = l), (bestW = w);
    }
    if (best && bestW <= max) (lines = best), (size = s);
  }
  if (!size) size = Math.round(band * 0.3);
  g.font = titleFont(size);
  const lh = size * 1.12;
  lines.forEach((l, i) => g.fillText(l, W / 2, band / 2 + (i - (lines.length - 1) / 2) * lh + size * 0.04, max));
  // 아래 띠: 부제·연주자
  if (credit) {
    const capsFont = (s: number) => `600 ${s}px ${CAPS}`;
    const cs = fit(g, credit, capsFont, Math.round(foot * 0.44), max);
    g.font = capsFont(Math.max(cs, Math.round(foot * 0.28)));
    g.fillStyle = 'rgba(243,217,164,0.82)';
    g.fillText(credit, W / 2, head + coverH + 4 + (foot - 4) / 2, max);
  }
  g.textAlign = 'left';
  return texOf(c);
}

/** 언덕 길 들머리 A형 바리케이드의 낡은 사선 경고 띠(노랑·검정) */
export function hazardStripe() {
  const W = 512,
    H = 64;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#c89634');
  bg.addColorStop(0.55, '#b68329');
  bg.addColorStop(1, '#8c611c');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#18181b';
  const step = 64;
  for (let x = -H; x < W + H; x += step) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + step * 0.48, H);
    g.lineTo(x + step * 0.48 + H, 0);
    g.lineTo(x + H, 0);
    g.closePath();
    g.fill();
  }
  // 긁힌 자국과 빗물 때
  const r = rng(761);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = r() < 0.65 ? `rgba(18,16,14,${0.12 + r() * 0.22})` : `rgba(215,195,155,${0.08 + r() * 0.14})`;
    g.fillRect(r() * W, r() * H, 2 + r() * 14, 1 + r() * 5);
  }
  // 위아래 가장자리 그늘
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(0, 0, W, 4);
  g.fillRect(0, H - 5, W, 5);
  return texOf(c);
}

/** 언덕 길 들머리 A형 바리케이드의 낡은 철판 표지('출입금지 / 이 길은 막혔습니다') */
export function noEntrySign() {
  const W = 768,
    H = 384;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  // 낡고 바랜 법랑·철판 바탕
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#d2c9b8');
  bg.addColorStop(0.65, '#beb4a2');
  bg.addColorStop(1, '#9d9382');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 안쪽 붉은 테두리
  g.strokeStyle = '#8f241f';
  g.lineWidth = 12;
  g.strokeRect(20, 20, W - 40, H - 40);
  // 왼쪽: 진입·출입금지 원형 기호
  const cx = 148,
    cy = H / 2,
    R = 88;
  g.fillStyle = '#9e231e';
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#e5dccb';
  g.beginPath();
  g.roundRect(cx - R * 0.68, cy - 17, R * 1.36, 34, 6);
  g.fill();
  // 오른쪽: 한국어 문구
  const tx = 486;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#8c1e1a';
  g.strokeStyle = '#8c1e1a';
  g.lineWidth = 3;
  g.font = `700 104px ${SANS}`;
  g.fillText('출입금지', tx, 146);
  g.strokeText('출입금지', tx, 146);
  g.fillStyle = 'rgba(140,30,26,0.45)';
  g.fillRect(284, 214, 404, 4);
  g.fillStyle = '#1f1b18';
  g.font = `400 42px ${SANS}`;
  g.fillText('이 길은 막혔습니다', tx, 266);
  g.textAlign = 'left';
  // 빗물 자국, 녹, 벗겨진 칠
  const r = rng(762);
  for (let i = 0; i < 18; i++) {
    const sx = 30 + r() * (W - 60);
    const sh = 30 + r() * 140;
    const gr = g.createLinearGradient(0, 0, 0, sh);
    gr.addColorStop(0, `rgba(42,28,18,${0.18 + r() * 0.18})`);
    gr.addColorStop(1, 'rgba(42,28,18,0)');
    g.fillStyle = gr;
    g.fillRect(sx, 14, 3 + r() * 7, sh);
  }
  for (let i = 0; i < 260; i++) {
    const px = r() * W,
      py = r() * H;
    const edge = px < 42 || px > W - 42 || py < 36 || py > H - 36;
    if (!edge && r() > 0.35) continue;
    g.fillStyle = r() < 0.6 ? `rgba(68,36,20,${0.16 + r() * 0.32})` : `rgba(28,24,20,${0.12 + r() * 0.24})`;
    g.fillRect(px, py, 2 + r() * 12, 2 + r() * 7);
  }
  // 네 모서리 볼트 자국
  for (const [bx, by] of [
    [46, 46],
    [W - 46, 46],
    [46, H - 46],
    [W - 46, H - 46],
  ]) {
    g.fillStyle = 'rgba(56,30,16,0.45)';
    g.beginPath();
    g.arc(bx, by, 14, 0, Math.PI * 2);
    g.fill();
  }
  return texOf(c);
}
