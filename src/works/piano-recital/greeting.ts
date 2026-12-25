// 공연 시작과 끝의 짧은 동작. 모든 시각은 첫 음이 0초인 악보 기준이다.
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { HandRig } from './finger-ik';

const { smoothstep: ease, lerp } = MathUtils;
type Side = -1 | 1;

export function greetingAt(t: number, released: number, releaseScale: number, seatedJazz = false) {
  const lap = released + 1 + (releaseScale - 1) * .35 + 1.8 * releaseScale;
  if (seatedJazz) {
    // 무릎으로 손을 거둔 뒤에만 들어 올린다. 어깨보다 시선이 먼저 객석으로 향한다.
    const u = t - lap;
    if (u <= 0) return;
    const turn = ease(u, 0, .94);
    return {
      stand: 0, shift: new Vector3(), fold: 0,
      bend: -.026 * turn, turn: -.57 * turn, tilt: -.038 * turn,
      glance: -1.37 * ease(u, 0, .76), nod: -.143 * turn + .055 * Math.sin(Math.PI * ease(u, 2.14, 3)),
      wave: ease(u, .15, 1.03) * (1 - ease(u, 2.18, 3.03)),
      swing: Math.sin(3.4 * Math.PI * ease(u, .77, 2.34)) * (1 - ease(u, 2.12, 2.34)),
      smile: .88 * ease(u, .28, 1.1),
    };
  }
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

/** 무릎 위의 손을 객석(+X)을 향해 펴고, 두 번 작은 호를 그린 뒤 돌려놓는다. */
export function waveToAudience(hand: HandRig, lift: number, swing: number) {
  const from = new Matrix4().makeBasis(hand.l, hand.f, hand.u);
  const palm = new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(0, 1, 0), new Vector3(-1, 0, 0));
  const rotation = new Quaternion().setFromRotationMatrix(from)
    .slerp(new Quaternion().setFromRotationMatrix(palm)
      .multiply(new Quaternion().setFromEuler(new Euler(.18, .14, -.25 * swing))), lift);
  hand.f.set(0, 1, 0).applyQuaternion(rotation);
  hand.u.set(0, 0, 1).applyQuaternion(rotation);
  hand.l.set(1, 0, 0).applyQuaternion(rotation);
  hand.wrist.lerp(new Vector3(.345, 1.035, .185 + .036 * swing), lift);
  // 팔꿈치를 접으며 무릎에서 바깥쪽으로 먼저 벌려 피아노와 가슴을 피한다.
  hand.wrist.x += .095 * Math.sin(Math.PI * lift);
  return new Matrix4().makeRotationFromQuaternion(rotation).multiply(from.transpose());
}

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
