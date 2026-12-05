import { MathUtils, Vector3 } from 'three';
import { isBlack, keySurface, keyX, KEY_TOP } from './piano';
import { keyPressure, moveDuration, type Note } from './piece';

const { lerp, smoothstep } = MathUtils;
const neutralX = [-0.059, -0.024, -0.005, 0.014, 0.034];
type Tip = { x: number; z: number; note?: Note };
type Frame = { t: number; tips: Tip[]; wrist: Vector3 };

function frameAt(t: number, chord: Note[], side: number, positions: Map<Note, Tip>, whiteThumbOffset: number): Frame {
  const blackThumb = chord.some((n) => n.finger === 0 && isBlack(n.midi));
  const pressed = chord.map((n) => {
    const finger = n.finger;
    let position = positions.get(n);
    if (!position) {
      // 엄지가 검은 건반 앞끝에 올라가면 긴 손가락은 흰 건반의 안쪽 빈 자리까지 뻗는다.
      // 누른 채 이어지는 성부는 다음 화음에서도 처음 닿은 자리를 지킨다.
      const black = isBlack(n.midi);
      const z = finger === 0 ? (black ? -0.073 : -0.015) : (black ? -0.087 : blackThumb ? -0.081 : -0.044);
      let x = keyX(n.midi);
      if (!black && z < -0.055) {
        if (isBlack(n.midi - 1)) x = Math.max(x, keyX(n.midi - 1) + 0.015);
        if (isBlack(n.midi + 1)) x = Math.min(x, keyX(n.midi + 1) - 0.015);
      } else if (!black) {
        x += (finger === 0 ? whiteThumbOffset : finger === 4 ? -0.004 : 0) * side;
      }
      position = { x, z, note: n };
      positions.set(n, position);
    }
    return { ...position, finger };
  }).sort((a, b) => a.finger - b.finger);
  const tips: Tip[] = neutralX.map((offset, f) => {
    const contact = pressed.find((p) => p.finger === f);
    if (contact) return contact;
    const left = pressed.filter((p) => p.finger < f).at(-1);
    const right = pressed.find((p) => p.finger > f);
    const nearest = left ?? right!;
    const x = left && right
      ? lerp(left.x, right.x, (offset - neutralX[left.finger]) / (neutralX[right.finger] - neutralX[left.finger]))
      : nearest.x + side * (offset - neutralX[nearest.finger]);
    return { x, z: nearest.z + (f === 0 ? 0.030 : f === 4 ? 0.012 : -0.003) };
  });
  // 엄지를 벌린 쪽과 네 손가락 뿌리가 각각 닿는 위치 사이에 손목을 둔다.
  const widest = Math.abs(tips[0].x - tips[4].x);
  const wristX = (tips[0].x + tips[4].x) / 2 + 0.013 * side;
  const wristZ = Math.min(...tips.map((p) => p.z + 0.137),
    tips[0].z + 0.110 - Math.max(0, widest - 0.095) * 0.57);
  const relaxedDepth = [0.097, 0.144, 0.151, 0.142, 0.128];
  tips.forEach((p, i) => {
    if (!p.note) p.z = wristZ - relaxedDepth[i];
  });
  return { t, tips, wrist: new Vector3(wristX, KEY_TOP + 0.040, wristZ) };
}

function height(tip: Tip, t: number) {
  const n = tip.note;
  // 쉬는 손가락은 인접한 검은 건반 위를 지날 수 있게 든다.
  const hover = KEY_TOP + (tip.z < -0.049 ? 0.030 : 0.016);
  if (!n) return hover;
  const contact = keySurface(n.midi, tip.z, keyPressure(n, t));
  const proximity = smoothstep(t, n.t - 0.07, n.t) * (1 - smoothstep(t, n.up, n.up + 0.07));
  return lerp(hover, contact, proximity);
}

/** 검토한 운지의 손 전체를 같은 두 자세 사이에서 움직여, 쉬는 손가락도 이웃 손가락을 따라간다. */
export class HandPath {
  private frames: Frame[] = [];
  constructor(notes: Note[], hand: 0 | 1, whiteThumbOffset = 0.004) {
    const hs = notes.filter((n) => n.hand === hand);
    const positions = new Map<Note, Tip>();
    for (const t of new Set(hs.map((n) => n.t))) {
      const chord = hs.filter((n) => n.t <= t && n.up > t);
      this.frames.push(frameAt(t, chord, hand ? 1 : -1, positions, whiteThumbOffset));
    }
  }

  sample(t: number) {
    const next = this.frames.findIndex((g) => g.t > t);
    const a = this.frames[next < 0 ? this.frames.length - 1 : Math.max(0, next - 1)];
    if (!a) return;
    const b = this.frames[next] ?? a;
    const k = a === b ? 0 : smoothstep(t, b.t - moveDuration(b.t - a.t), b.t);
    const arc = Math.sin(Math.PI * k);
    const wrist = a.wrist.clone().lerp(b.wrist, k);
    wrist.y += Math.min(0.014, a.wrist.distanceTo(b.wrist) * 0.12) * arc;
    const tips = a.tips.map((p, i) => {
      const q = b.tips[i];
      const travel = Math.hypot(p.x - q.x, p.z - q.z);
      return new Vector3(lerp(p.x, q.x, k),
        lerp(height(p, t), height(q, t), k) + arc * Math.min(0.015, travel * 0.4),
        lerp(p.z, q.z, k));
    });
    return { wrist, tips };
  }
}
