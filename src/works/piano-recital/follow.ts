// 따라 치기: 건반을 바로 위에서 내려다보는 시점과, 그 건반 줄에 맞춰 내려오는 음표.
// · 카메라는 건반 위에서 곧장 아래를 본다(화면 위쪽이 피아노 몸통, 아래쪽이 연주자). 낮은 음이 왼쪽이라 치는 사람이 보는 건반과 같다.
//   지금부터 몇 초 안에 칠 음이 모두 들어오게 좌우 폭을 맞추고, 음이 화면 밖으로 나갈 때만 천천히 옮긴다(가만히 있어야 따라 읽기 쉽다).
// · 화면 위쪽(건반 뒤끝 너머)은 2D 캔버스로 덮고 음표를 그린다. 음표 줄은 3D 건반을 화면에 투영한 자리라 건반과 정확히 맞는다.
//   음표가 건반 뒤끝 선에 닿는 순간 그 건반이 눌리고, 음표 안의 숫자가 그 건반을 누르는 손가락(1 엄지 … 5 새끼)이다.
//   오른손은 호박색, 왼손은 하늘색. 음표 길이는 손가락이 건반을 누르고 있는 시간(손을 옮겨야 하면 일찍 떼고 페달이 소리를 잇는다).
// · 지금 눌린 건반은 3D 건반 윗면도 손 색으로 칠한다(PianoParts.mark).
// · 한 손만 고르면(손: 오른손·왼손) 다른 손의 음표는 흐리게(손가락 번호 없이) 그리고 건반도 칠하지 않는다. 카메라 폭은 고른 손의 음에 맞춘다.
import * as THREE from 'three';
import { BW, KEY_TOP, WL, WW, isBlack, keyX } from './piano';
import { HANDS_ONLY, hears, type Hands, type Note, type Piece } from './piece';

/** 내려오는 음표가 보이는 시간(곡 시각, 초) */
const LOOK = 3;
const FOV = 32;
/** 화면 아래 여백: 건반 앞끝 아래로 손등과 손목이 보이게(손끝은 건반 앞쪽을 누르고 손은 연주자 쪽으로 10cm쯤 나와 있다).
 *  세로로 긴 화면(휴대폰 세로 전체 화면)은 음표 길이가 화면 높이만큼 늘지 않게 건반을 가운데 가까이 올린다.
 *  그러면 손과 팔이 건반 아래에 다 보이고, 화면 아래쪽에 뜨는 조작이 건반·손을 가리지 않는다 */
const bottomFor = (aspect: number) => clamp(0.2 + (1.5 - aspect) * 0.2, 0.2, 0.38);
/** 건반이 화면 높이에서 차지하는 최대 몫(나머지 위쪽 절반쯤이 음표) */
const KEYS_MAX = 0.32;
const HAND_CSS = [
  { fill: '#4fb3e8', dark: '#2a7fbd', text: '#06263a', glow: 'rgba(79,179,232,' },
  { fill: '#f2a94e', dark: '#c4761f', text: '#3a1c02', glow: 'rgba(242,169,78,' },
];
/** 3D 건반 칠(선형 RGB) */
const HAND_RGB = [
  [0.16, 0.55, 1.0],
  [1.0, 0.5, 0.12],
];
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** 고르지 않은 손의 음표 불투명도: 어디서 무엇을 치는지 자리만 보이게 */
const OFF_ALPHA = 0.2;

export class FollowView {
  readonly canvas = document.createElement('canvas');
  readonly colors = new Float32Array(88 * 3);
  private g: CanvasRenderingContext2D;
  private w = 2;
  private h = 2;
  private dpr = 1;
  /** 지금 보이는 좌우 범위(m)와 가려는 범위 */
  private cur: { x0: number; x1: number } | null = null;
  private goal = { x0: -0.3, x1: 0.3 };
  private narrowFor = 0;
  private lastM = -99;
  private v = new THREE.Vector3();
  private lanes = new Float32Array(88 * 2);
  private keyLine = 0;
  private hands: Hands = 'both';
  /** 손을 바꾼 뒤 다음 자리 잡기에서 폭을 새로 맞춘다(snap이면 천천히 옮기지 않고 바로) */
  private refit = false;
  private snap = false;

  constructor(
    private P: Piece,
    private reducedMotion: boolean,
  ) {
    this.canvas.className = 'pr-roll';
    this.canvas.hidden = true;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.g = this.canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  show(on: boolean) {
    this.canvas.hidden = !on;
    if (!on) this.cur = null;
  }

  /** snap: 멈춘 동안처럼 다음 그림이 한 장뿐일 때는 새 구도로 바로 옮긴다(천천히 옮기면 몇 %만 가다 멈춘다) */
  setHands(h: Hands, snap = false) {
    if (h === this.hands) return;
    this.hands = h;
    this.refit = true;
    this.snap = snap;
  }

  /** 음 하나가 그 순간 건반 위에 있는가(누르기 직전 조금부터 뗄 때까지) */
  private down(n: Note, m: number) {
    return m >= n.t - (this.P.reviewed ? 0 : 0.02) && m < n.up;
  }

  /** 앞으로 칠 음이 다 들어오는 범위(m) */
  private target(m: number) {
    const ns = this.P.notes;
    let lo = 999,
      hi = -1;
    for (let i = firstFrom(ns, m - 8); i < ns.length; i++) {
      const n = ns[i];
      if (n.t > m + LOOK + 0.6) break;
      if (n.up < m - 0.1 || !hears(this.hands, n.hand)) continue;
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
    if (hi < 0) return null;
    return { x0: keyX(lo) - WW * 1.6, x1: keyX(hi) + WW * 1.6 };
  }

  /** 범위를 화면에 맞는 폭으로(pad: 양옆 여유 배율) */
  private fit(r: { x0: number; x1: number }, aspect: number, pad = 1) {
    // 가장 좁게는 세 옥타브 남짓, 그리고 건반 깊이가 화면 높이의 KEYS_MAX를 넘지 않게
    const min = Math.max(WW * 22, (WL * aspect) / KEYS_MAX);
    const full = 52 * WW + WW * 2;
    const w = Math.max(min, Math.min(full, (r.x1 - r.x0) * pad));
    let c = (r.x0 + r.x1) / 2;
    const edge = full / 2;
    if (w >= full) c = 0;
    else c = Math.min(edge - w / 2, Math.max(-edge + w / 2, c));
    return { x0: c - w / 2, x1: c + w / 2 };
  }

  /** 카메라를 건반 위에 둔다 */
  place(camera: THREE.PerspectiveCamera, m: number, dt: number) {
    const aspect = camera.aspect;
    const tgt = this.target(m);
    const jump = Math.abs(m - this.lastM) > 1;
    this.lastM = m;
    if (tgt) {
      const margin = WW * 0.6;
      const out = !this.cur || tgt.x0 < this.goal.x0 + margin || tgt.x1 > this.goal.x1 - margin;
      // 한동안 훨씬 좁은 곳만 치면 다시 다가간다
      const narrow = tgt.x1 - tgt.x0 < (this.goal.x1 - this.goal.x0) * 0.5;
      this.narrowFor = narrow ? this.narrowFor + dt : 0;
      if (out || jump || this.refit || this.narrowFor > 3) {
        this.goal = this.fit(tgt, aspect, 1.08);
        this.narrowFor = 0;
        this.refit = false;
      }
    }
    // 화면 비가 바뀌면(크기 조절) 같은 가운데로 다시 맞춘다
    this.goal = this.fit(this.goal, aspect);
    if (!this.cur || jump || this.reducedMotion || this.snap) {
      this.cur = { ...this.goal };
      this.snap = false;
    } else {
      const k = 1 - Math.exp(-dt * 2.2);
      this.cur.x0 += (this.goal.x0 - this.cur.x0) * k;
      this.cur.x1 += (this.goal.x1 - this.cur.x1) * k;
    }
    const W = this.cur.x1 - this.cur.x0,
      cx = (this.cur.x0 + this.cur.x1) / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const H = W / (2 * tanV * aspect);
    const E = H * tanV; // 건반 높이에서 화면 위아래 절반(m)
    const zc = -(0.5 - bottomFor(aspect)) * 2 * E;
    camera.up.set(0, 0, -1);
    camera.position.set(cx, KEY_TOP + H, zc);
    camera.lookAt(cx, KEY_TOP, zc);
    if (camera.fov !== FOV) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
  }

  /** 지금 눌린 건반의 손 색(3D 건반 칠) */
  paint(m: number) {
    const c = this.colors;
    c.fill(0);
    const ns = this.P.notes;
    for (let i = firstFrom(ns, m - 8); i < ns.length; i++) {
      const n = ns[i];
      if (n.t > m + 0.05) break;
      if (!this.down(n, m) || !hears(this.hands, n.hand)) continue;
      const k = (n.midi - 21) * 3,
        rgb = HAND_RGB[n.hand];
      c[k] = rgb[0];
      c[k + 1] = rgb[1];
      c[k + 2] = rgb[2];
    }
    return c;
  }

  private project(x: number, y: number, z: number, camera: THREE.Camera) {
    this.v.set(x, y, z).project(camera);
    return { x: (this.v.x * 0.5 + 0.5) * this.w, y: (-this.v.y * 0.5 + 0.5) * this.h };
  }

  /** 음표 그리기(3D를 그린 뒤, 같은 카메라로) */
  draw(m: number, camera: THREE.PerspectiveCamera, rate: number) {
    const { g, w, h, dpr } = this;
    camera.updateMatrixWorld();
    // 건반 줄: 건반 뒤끝(음표가 닿는 선)에서 각 건반의 좌우 끝
    for (let i = 0; i < 88; i++) {
      const mi = 21 + i;
      const half = isBlack(mi) ? BW / 2 : WW / 2 - 0.0006;
      const y = KEY_TOP + (isBlack(mi) ? 0.018 : 0);
      this.lanes[i * 2] = this.project(keyX(mi) - half, y, -WL, camera).x;
      this.lanes[i * 2 + 1] = this.project(keyX(mi) + half, y, -WL, camera).x;
    }
    const line = (this.keyLine = this.project(0, KEY_TOP, -WL, camera).y);
    const top = Math.max(22, h * 0.05);
    const pps = (line - top) / LOOK;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    // 바탕: 피아노 몸통을 덮는 어두운 판, 검은 건반 줄은 조금 더 어둡게, 옥타브(C)마다 선
    const bg = g.createLinearGradient(0, 0, 0, line);
    bg.addColorStop(0, 'rgba(12,8,14,0.97)');
    bg.addColorStop(1, 'rgba(14,10,16,0.93)');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, line);
    for (let i = 0; i < 88; i++) {
      const mi = 21 + i;
      const x0 = this.lanes[i * 2],
        x1 = this.lanes[i * 2 + 1];
      if (x1 < 0 || x0 > w) continue;
      if (isBlack(mi)) {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(x0, 0, x1 - x0, line);
      } else if (mi % 12 === 0 || mi % 12 === 5) {
        g.fillStyle = mi % 12 === 0 ? 'rgba(255,236,214,0.13)' : 'rgba(255,236,214,0.05)';
        g.fillRect(Math.round(x0) - 0.5, 0, 1, line);
      }
    }

    // 마디선과 마디 번호
    const P = this.P;
    g.font = `500 ${Math.round(clamp(h * 0.022, 9, 12))}px system-ui, sans-serif`;
    // 정렬은 앞 장의 머리글(오른쪽 맞춤)이 남긴 값을 물려받지 않게 늘 정한다: 안 그러면 마디 번호가 왼쪽 끝에서 잘린다
    g.textAlign = 'left';
    g.textBaseline = 'bottom';
    for (let b = P.barAt(Math.max(0, m)); b < P.bars.length; b++) {
      const bt = P.bars[b];
      if (bt < m) continue;
      if (bt > m + LOOK) break;
      const y = line - (bt - m) * pps;
      if (y < top) break;
      g.fillStyle = 'rgba(255,236,214,0.1)';
      g.fillRect(0, Math.round(y) - 0.5, w, 1);
      g.fillStyle = 'rgba(255,236,214,0.42)';
      g.fillText(String(b + 1), 6, y - 2);
    }

    // 음표
    const ns = P.notes;
    const fs = clamp((this.lanes[(60 - 21) * 2 + 1] - this.lanes[(60 - 21) * 2]) * 0.62, 9, 17);
    g.font = `700 ${Math.round(fs)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const active: Note[] = [];
    // 검은 건반 음은 흰 건반 음 위에 그린다
    for (const pass of [0, 1]) {
      for (let i = firstFrom(ns, m - 8); i < ns.length; i++) {
        const n = ns[i];
        if (n.t > m + LOOK) break;
        if (n.up <= m || isBlack(n.midi) !== !!pass) continue;
        const k = n.midi - 21;
        if (k < 0 || k > 87) continue;
        const x0 = this.lanes[k * 2] + 1,
          x1 = this.lanes[k * 2 + 1] - 1;
        if (x1 < 0 || x0 > w) continue;
        const yb = Math.min(line, line - (n.t - m) * pps);
        const yt = Math.max(top - 40, line - (n.up - m) * pps);
        if (yb - yt < 1) continue;
        const C = HAND_CSS[n.hand];
        if (!hears(this.hands, n.hand)) {
          g.globalAlpha = OFF_ALPHA;
          g.fillStyle = isBlack(n.midi) ? C.dark : C.fill;
          roundRect(g, x0, yt, x1 - x0, yb - yt, Math.min(4, (x1 - x0) / 3));
          g.fill();
          continue;
        }
        const on = this.down(n, m);
        if (on) active.push(n);
        g.globalAlpha = on ? 1 : 0.92;
        g.fillStyle = isBlack(n.midi) ? C.dark : C.fill;
        roundRect(g, x0, yt, x1 - x0, yb - yt, Math.min(4, (x1 - x0) / 3));
        g.fill();
        if (on) {
          g.strokeStyle = 'rgba(255,248,236,0.9)';
          g.lineWidth = 1.5;
          g.stroke();
        }
        // 손가락 번호: 음표가 닿는 쪽 끝에
        const lane = x1 - x0;
        const cy = yb - Math.min(fs * 0.72, (yb - yt) / 2);
        if (yb - yt >= fs * 0.9 && lane >= fs * 0.7) {
          g.fillStyle = isBlack(n.midi) ? '#fff8ec' : C.text;
          g.fillText(String(n.finger + 1), (x0 + x1) / 2, cy + 0.5);
        } else {
          // 짧은 음: 동그란 표시를 음표 아래 끝에
          const r = Math.max(fs * 0.55, 6);
          g.fillStyle = '#fff8ec';
          g.beginPath();
          g.arc((x0 + x1) / 2, yb - r, r, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = C.dark;
          g.fillText(String(n.finger + 1), (x0 + x1) / 2, yb - r + 0.5);
        }
      }
    }
    g.globalAlpha = 1;

    // 건반 뒤끝 선(음표가 닿는 곳)과 지금 누르는 줄의 빛
    for (const n of active) {
      const k = n.midi - 21;
      const x0 = this.lanes[k * 2],
        x1 = this.lanes[k * 2 + 1];
      const gr = g.createLinearGradient(0, line - 26, 0, line);
      gr.addColorStop(0, HAND_CSS[n.hand].glow + '0)');
      gr.addColorStop(1, HAND_CSS[n.hand].glow + '0.75)');
      g.fillStyle = gr;
      g.fillRect(x0 - 3, line - 26, x1 - x0 + 6, 26);
    }
    g.fillStyle = 'rgba(255,240,220,0.75)';
    g.fillRect(0, Math.round(line) - 1, w, 2);
    // 옥타브 이름(C)
    g.font = `500 ${Math.round(clamp(fs * 0.62, 8, 11))}px system-ui, sans-serif`;
    g.textBaseline = 'bottom';
    for (let mi = 24; mi <= 108; mi += 12) {
      const k = mi - 21;
      const x = (this.lanes[k * 2] + this.lanes[k * 2 + 1]) / 2;
      if (x < 0 || x > w) continue;
      g.fillStyle = mi === 60 ? 'rgba(255,236,214,0.85)' : 'rgba(255,236,214,0.45)';
      g.fillText(NAMES[mi % 12] + (mi / 12 - 1), x, line - 4);
    }

    // 머리글: 손 색과 손가락 번호, 빠르기(내려오는 음표 위에 띠를 깔고)
    const band = g.createLinearGradient(0, 0, 0, top + 8);
    band.addColorStop(0, 'rgba(12,8,14,0.95)');
    band.addColorStop(0.75, 'rgba(12,8,14,0.85)');
    band.addColorStop(1, 'rgba(12,8,14,0)');
    g.fillStyle = band;
    g.fillRect(0, 0, w, top + 8);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const ls = Math.round(clamp(h * 0.024, 10, 13));
    g.font = `500 ${ls}px system-ui, sans-serif`;
    let x = 10;
    const y = top / 2 + 1;
    for (const [hand, label] of [
      [1, '오른손'],
      [0, '왼손'],
    ] as const) {
      g.globalAlpha = hears(this.hands, hand) ? 1 : 0.35;
      g.fillStyle = HAND_CSS[hand].fill;
      roundRect(g, x, y - ls * 0.4, ls * 0.8, ls * 0.8, 2);
      g.fill();
      x += ls * 1.1;
      g.fillStyle = 'rgba(255,240,220,0.85)';
      g.fillText(label, x, y);
      x += g.measureText(label).width + ls;
    }
    g.globalAlpha = 1;
    const right = [HANDS_ONLY[this.hands], rate !== 1 ? `빠르기 ${Math.round(rate * 100)}%` : ''].filter(Boolean).join(' · ');
    const rightW = right ? g.measureText(right).width + ls : 0;
    // 손가락 번호 풀이는 오른쪽 글과 겹치지 않을 만큼 자리가 있을 때만
    const legend = '숫자는 손가락 · 1 엄지  2 검지  3 가운데  4 약지  5 새끼';
    g.fillStyle = 'rgba(255,240,220,0.6)';
    if (x + g.measureText(legend).width + rightW < w - 10) g.fillText(legend, x, y);
    if (right) {
      g.textAlign = 'right';
      g.fillStyle = 'rgba(255,240,220,0.85)';
      g.fillText(right, w - 10, y);
    }
  }

  dispose() {
    this.canvas.remove();
  }
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** 시작이 t 이상인 첫 음(음은 시작 순) */
function firstFrom(ns: Note[], t: number) {
  let lo = 0,
    hi = ns.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ns[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}
