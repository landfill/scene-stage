// 공연 시작과 끝의 짧은 동작. 모든 시각은 첫 음이 0초인 악보 기준이다.
import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import type { HandRig } from './finger-ik';

const { smoothstep: ease, lerp } = MathUtils;
type Side = -1 | 1;

export function greetingAt(t: number, released: number, releaseScale: number) {
  if (t < -1.6) {
    const stand = 1 - ease(t, -2.32, -1.6);
    const progress = ease(t, -3.2, -2.23);
    const sway = Math.sin(2 * Math.PI * progress);
    const fold = ease(t, -2.45, -2.08) * (1 - ease(t, -2.08, -1.6));
    // 피아노 앞면과 의자 사이의 좁은 통로에서 왼발을 내딛고 오른발을 모은다.
    const shift = new Vector3(
      0.49 * (1 - progress),
      stand * (0.382 - 0.036 * Math.sin(Math.PI * progress)),
      -0.196 * (1 - ease(t, -2.36, -1.73)),
    );
    return {
      stand, shift, fold,
      bend: 0.19 * fold,
      turn: 0.08 * sway,
      tilt: 0.04 * sway,
      glance: 0.29 * (1 - progress),
      nod: 0.19 * fold,
    };
  }

  // 양손이 무릎에 돌아온 다음 마지막 잔향 동안 객석을 향해 인사한다.
  const lap = released + 1 + (releaseScale - 1) * 0.35 + 1.8 * releaseScale;
  if (t <= lap) return;
  const u = (t - lap) / 1.8;
  const turn = ease(u, 0, 0.27);
  const bow = ease(u, 0.22, 0.54) * (1 - ease(u, 0.62, 1));
  return {
    stand: 0, shift: new Vector3(), fold: 0,
    bend: 0.49 * bow,
    turn: -0.59 * turn,
    tilt: -0.10 * bow,
    glance: -1.13 * ease(u, 0, 0.24),
    nod: 0.78 * bow - 0.12 * turn,
  };
}

type Greeting = NonNullable<ReturnType<typeof greetingAt>>;

export function stepToBench(t: number, side: Side, ankle: Vector3, pitch: number) {
  const left = side < 0;
  const step = left ? ease(t, -3.2, -2.74) : ease(t, -2.74, -2.28);
  const slide = left ? ease(t, -2.16, -1.67) : ease(t, -2.09, -1.6);
  const lift = Math.sin(Math.PI * step);
  const foot = new Vector3(
    lerp(0.49 + side * 0.09, side * 0.11, step),
    0.068 + 0.048 * lift,
    -0.214 - 0.005 * step,
  ).lerp(ankle, slide);
  // 페달 위로 앞코를 올린 뒤 굽을 내려놓는다.
  foot.y += (left ? 0.025 : 0.058) * Math.sin(Math.PI * slide);
  return { ankle: foot, pitch: lerp(0.105, pitch, slide) };
}

// 준비 동작에서도 손가락의 상대 자세를 보존한다. 손목과 함께 회전·이동시킨다.
type Joint = { p: Vector3; dir: Vector3; up: Vector3 };
export function lowerArms(joints: Map<string, Joint>, hand: HandRig, cue: Greeting, shoulder: Vector3) {
  const side = hand.side;
  const suffix = side < 0 ? 'L' : 'R';
  const before = hand.wrist.clone();
  const away = cue.stand;
  const beside = shoulder.clone().add(new Vector3(side * 0.085, -0.50, -0.04 + side * cue.tilt));
  hand.wrist.lerp(beside, away);
  hand.wrist.y += 0.09 * cue.fold;
  hand.wrist.x += side * 0.075 * cue.fold;
  const q = new Quaternion().setFromEuler(new Euler(-1.28 * away, 0, -side * 1.28 * away, 'XYZ'));
  hand.f.applyQuaternion(q);
  hand.u.applyQuaternion(q);
  hand.l.applyQuaternion(q);
  for (const [name, joint] of joints) {
    if (!name.endsWith(suffix) || !/^(t\d|f\d\d)/.test(name)) continue;
    joint.p.sub(before).applyQuaternion(q).add(hand.wrist);
    joint.dir.applyQuaternion(q);
    joint.up.applyQuaternion(q);
  }
}
