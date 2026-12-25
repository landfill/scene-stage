// 무대와 카메라를 누적 프레임이 아닌 악보의 시각으로 구동한다.
import { MathUtils, Vector3 } from 'three';
import { cameraForCue, cueAt, legacyShotPose, type CompiledDirection, type CameraPose } from './direction';
import type { Piece } from './piece';
import type { PropKind } from './props';
import type { Beat } from './sets';

const { lerp, clamp, smoothstep: ss } = MathUtils;
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const LEAD = 3.2;
export const TAIL = 5.5;

// 직전 타건만 조회한다. 화음에서는 광량이 과해지지 않게 포화시킨다.
function accentAt(notes: Piece['notes'], m: number) {
  let lo = 0, hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].t <= m) lo = mid + 1;
    else hi = mid;
  }
  let energy = 0;
  for (let i = lo - 1; i >= 0; i--) {
    const age = m - notes[i].t;
    if (age > 0.66) break;
    energy += notes[i].v * ss(age, 0, 0.055) * (1 - ss(age, 0.055, 0.66));
  }
  return 1 - Math.exp(-energy);
}

export function stageBeat(piece: Piece, m: number, lastNote: number, motion: boolean): Beat {
  const t = Math.max(0, m);
  const i = piece.barAt(t);
  const start = piece.bars[i];
  const end = piece.bars[i + 1] ?? piece.length;
  const a = Math.floor(t * 4) / 4;
  return {
    t: m, motion,
    bar: i + 1,
    phase: clamp((t - start) / Math.max(0.01, end - start), 0, 1),
    level: lerp(piece.level(a), piece.level(a + 0.25), ss(t, a, a + 0.25)),
    accent: motion ? accentAt(piece.notes, m) : 0,
    stage: ss(m, -LEAD, -0.6) * (1 - 0.32 * ss(m, lastNote + 2.5, piece.length + TAIL)),
  };
}

/** 가로등이 먼저 밝아지고, 시선이 돌아올 때 거리의 불빛도 함께 사라진다. */
export function memoryGlow(tail: number) {
  return ss(tail, -1.4, 1.6) * (1 - ss(tail, 2.18, 3.4));
}

/** 자동 시점만 사용한다. 객석·건반·따라 치기·표지는 사용자가 고른 구도를 유지한다. */
export function concertCamera(dir: CompiledDirection, kind: PropKind, m: number, lastNote: number, aspect: number, hx: number, reduced: boolean) {
  const { cue, u } = cueAt(dir.cues, m);
  const pose = cameraForCue(cue, u, aspect, hx, reduced);
  // 기존 고정 컷의 마지막이 손 클로즈업이어도, 여운을 들으며 손을 내릴 때는 전신을 보인다.
  if (!dir.scripted && m > lastNote - 2 && (m <= lastNote + 2.35 || reduced)) {
    return {
      pose: legacyShotPose('hero', 0.5, aspect, hx, reduced),
      cue: { ...cue, shot: 'hero' as const, role: 'ending' as const },
    };
  }
  if (reduced) return { pose, cue };
  const k = clamp((1.6 - aspect) / 0.95, 0, 1);
  const d = ss(u, 0, 1);
  const tail = m - lastNote;
  if (kind === 'christmas' && tail >= 1.85) {
    // 오른손이 올라오기 직전 객석으로 자른다. 손을 내릴 때까지 표정과 손끝을 한 컷에 둔다.
    const push = ss(tail, 1.85, 4.85);
    const p = V(1.46 - .12 * push, 1.18, -.058);
    const t = V(.02, 1.005, .49 + .04 * k);
    p.lerp(t, 1 - Math.max(1, .81 / aspect));
    return { pose: { p, t, fov: 32 + 9 * k }, cue: { ...cue, shot: 'profile' as const, role: 'ending' as const } };
  }
  if (kind === 'christmas' && cue.shot === 'hero') {
    // 첫 장면부터 앉아 있는 연주자와 트리를 함께 담는다. 중간에는 전신을 가까이에서 본다.
    const wide = cue.role === 'intro' || cue.bar === 49;
    const p = wide ? V(3.45 + .15 * k, 1.3 + .15 * k, 1.43 - .58 * k) : V(2.65, 1.02, .81 + .47 * d);
    const t = wide ? V(-.5, 1.03, -.2 + .5 * k) : V(-.12, .76, .12);
    p.lerp(t, 1 - Math.max(1, .58 / aspect) * lerp(cue.zoomFrom, cue.zoomTo, d));
    return { pose: { p, t, fov: 38 + 11 * k }, cue };
  }
  if (kind === 'streetlamp' && tail >= -1.4 && tail < 3.2) {
    // 고개를 드는 얼굴에서 어깨 너머의 가로등으로 시선을 잇는다.
    if (tail < 1.48) {
      const rise = ss(tail, -.8, 1.48);
      const p = V(.39, 1.22, -.34).lerp(V(.36, 1.205, -.30), rise);
      const t = V(-.070, 1.15 + .045 * rise, .26).lerp(V(-.020, 1.15 + .045 * rise, .305), k);
      return { pose: { p, t, fov: 31 + 18 * k }, cue: { ...cue, shot: 'profile' as const, role: 'ending' as const } };
    }
    const turn = ss(tail, 1.48, 3.2);
    const p = V(.9, 1.15 + .03 * turn, .56).lerp(V(1.1, 1.11, .89), k);
    const t = V(-.08, 1.31, .17).lerp(V(-.15, 1.39, .21), k);
    return { pose: { p, t, fov: 34 + 15 * k }, cue: { ...cue, shot: 'hero' as const, role: 'ending' as const } };
  }
  // 두 손이 무릎으로 돌아올 무렵 객석에서 인사를 받는다.
  if (m > lastNote + 2.35) {
    const p = V(2.38, 1.23, 0.54).lerp(V(2.7, 1.4, 0.75), k);
    const t = V(0, 0.86, 0.29);
    return { pose: { p, t, fov: 34 + 11 * k }, cue: { ...cue, shot: 'hero' as const, role: 'ending' as const } };
  }
  if (kind === 'streetlamp' && cue.bar === 45 && cue.shot === 'profile') {
    // 43마디 거리 전경에서 연주자의 시선으로 자른 뒤, 숨을 고르며 양손까지 물러난다.
    const pull = ss(u, .14, .94);
    pose.p.set(.56, 1.145, -.20).lerp(V(1.10, 1.29, -.28), pull);
    pose.t.set(-.027, 1.154, .25).lerp(V(0, 1.0, .22), pull);
    pose.p.lerp(V(1.54, 1.25, -.3), k * pull);
    pose.t.z += .072 * k * (1 - pull);
    pose.fov = lerp(32.4, 34, pull) + 12 * k;
  } else if (kind === 'puddles' && cue.bar === 27 && cue.shot === 'profile') {
    // 절정 뒤 두 마디. 아치창을 등진 옆얼굴에서 물에 비친 건반까지 물러난다.
    const pull = ss(u, .095, 1);
    pose.p.set(.55, 1.195, -.20).lerp(V(1.35, 1.24, -.31), pull);
    pose.t.set(-.046, 1.155, .255).lerp(V(0, .985, .19), pull);
    pose.p.x += k * (.035 + .21 * pull);
    pose.t.z += .062 * k * (1 - pull);
    pose.fov = lerp(34.5, 36, pull) + 13 * k;
  } else if (kind === 'waltz' && cue.bar === 1 && cue.shot === 'hands') {
    // 착석을 마친 뒤 첫 음과 함께 건반으로 자른다.
    if (m < 0) return { pose: entrance(k, m), cue: { ...cue, shot: 'hero' as const } };
    // 반주 쪽을 먼저 비추고 오른손이 들어오기 전에 고음 쪽까지 연다.
    const open = ss(u, .14, .74);
    pose.p.set(-.81 - .06 * open - .46 * k, 1.055 + .045 * open + .24 * k, .21 + .12 * open + .24 * k);
    pose.t.set(-.15 + .09 * open, .764, -.045);
    pose.fov = 36 + 12 * k;
    return { pose, cue };
  } else if (kind === 'waltz' && cue.bar === 29 && cue.shot === 'profile') {
    // 29~36마디. 눈높이에서 양손까지 물러난 뒤, 보면대에 내려앉는 나비를 따라간다.
    const narrow = Math.max(1, .455 / aspect);
    if (u < .52) {
      const pull = ss(u, .118, .47);
      pose.p.set(.51 + .19 * k, 1.19, -.205 - .135 * k).lerp(V(1.44 + 1.01 * k, 1.21, .065), pull);
      pose.t.set(-.04 + .034 * k, 1.163, .24 - .011 * k).lerp(V(0, 1.067, .075 - .048 * k), pull);
      // 세로 화면에서는 날개와 뒤통수 양쪽에 여백을 남긴다.
      pose.p.lerp(pose.t, 1 - narrow - .12 * k * (1 - pull));
      pose.t.z += .028 * k * (1 - pull);
      pose.fov = 33 + 4 * pull + 17 * k;
    } else if (u < .70) {
      const glide = ss(u, .52, .70);
      pose.p.set(.62 + .064 * glide, 1.438 + .08 * glide, -.045 + .022 * glide);
      const settle = 1 - ss(u, .52, .575);
      pose.t.set(.31 - .008 * settle, 1.218 + .054 * settle, -.38 + .03 * settle);
      pose.p.lerp(pose.t, 1 - narrow);
      pose.fov = 23 - 6 * glide + 10 * k;
    } else {
      const drift = ss(u, .70, 1);
      pose.p.set(1.52 + .86 * k, 1.175, .145 + .34 * drift);
      pose.t.set(-.04, 1.105 - .1 * drift, .004 + .09 * k * drift);
      pose.p.lerp(pose.t, 1 - narrow);
      pose.fov = 39 + 15 * k;
    }
  } else if (kind === 'waltz' && cue.bar === 69 && cue.shot === 'profile') {
    // 최고음 뒤 한 호흡은 눈높이에 머문 뒤, 내성을 받는 양손까지 물러난다.
    const pull = ss(u, .13, .79);
    pose.p.set(.55 + .22 * k, 1.19, -.21 - .12 * k).lerp(V(1.32 + .72 * k, 1.23, -.04), pull);
    pose.t.set(-.04 + .03 * k, 1.16, .251 + .045 * k).lerp(V(0, 1.01, .16), pull);
    pose.fov = 33 + 4 * pull + 16 * k;
  } else if (kind === 'letter' && cue.bar === 33 && cue.shot === 'lid') {
    // 봉투에서 압화까지 천천히 다가간 뒤 다음 악구에서 표정을 받는다.
    pose.p.set(.735, 1.265, -.053);
    pose.t.set(.55 + .015 * k, .963, -.375 - .008 * k);
    pose.p.lerp(pose.t, -.27 * (1 - d));
    pose.fov = Math.max(28, 360 / Math.PI * Math.atan(.30 / aspect));
  } else if ((kind === 'lamp' && (cue.bar === 29 || (cue.bar === 28 && u > .74))) ||
             (kind === 'waltz' && cue.bar === 53) ||
             (kind === 'bells' && cue.bar === 9) || (kind === 'letter' && cue.bar === 35) ||
             (kind === 'window' && cue.bar === 33)) {
    // 눈높이에서 시작해 다음 호흡에 양손까지 물러난다.
    const pull = cue.bar === 28 ? 0 : ss(u, .2, .49);
    const side = kind === 'bells' || kind === 'window' || kind === 'waltz' ? -1 : 1;
    pose.p.set(side * (.51 + .19 * k), 1.195, -.205 - .135 * k)
      .lerp(V(side * (1.44 + 1.01 * k), 1.21, .065), pull);
    pose.t.set(-.036 + .018 * k, 1.164, .25 + .068 * k).lerp(V(0, 1.067, .075 - .048 * k), pull);
    // 왈츠는 다음 악구의 낮은 옥타브를 준비하는 왼손까지 담는다.
    if (kind === 'waltz') pose.t.y -= .06 * pull * (1 - k);
    pose.p.lerp(pose.t, 1 - Math.max(1, .455 / aspect));
    pose.fov = 33 + 4 * pull + 17 * k;
  } else if ((kind === 'lamp' || kind === 'window' || kind === 'bells') && cue.shot === 'hero') {
    // 창과 피아노를 잇는 대각선. 짧은 자동 큐 경계에서도 같은 속도로 이동한다.
    const progress = ss(m, 0, lastNote);
    pose.p.set(3.56 + .36 * progress, 1.07, 1.75).lerp(V(3.55, 1.25, 1.85), k);
    pose.t.set(-.62, 1.13, -.51).lerp(V(-.34, 1.07, -.16), k);
    pose.fov = 38 + 10 * k;
    // 긴 세로 화면에서도 좌측 종과 창가의 등이 잘리지 않게 한 걸음 물러선다.
    pose.t.z += (kind === 'bells' ? .30 : kind === 'lamp' ? .20 : .09) * k;
    if (kind === 'bells' || kind === 'lamp') pose.p.lerp(pose.t, -.11 * k);
    if (cue.role === 'coda') pose.p.lerp(pose.t, .13 - .25 * d - .08 * k);
    if (kind === 'window' && cue.bar === 35) {
      pose.t.y += .18;
      pose.p.lerp(pose.t, .21 - .07 * d - .15 * k);
      pose.t.z += .12 * k;
    }
  } else if (cue.shot === 'profile') {
    // 악구를 따라 눈높이에서 건반 위로 천천히 돌며 내려다본다.
    pose.p.set(1.15, 1.18 + .15 * d, -.37 + .23 * d).lerp(V(1.58, 1.25, -.3), k);
    pose.t.set(0, 1.005, 0.22);
    pose.p.lerp(pose.t, 1 - lerp(cue.zoomFrom, cue.zoomTo, d));
    pose.fov = 34 + 12 * k;
  } else if (cue.shot === 'hands') {
    if (kind === 'waltz') {
      // 옥타브 저음부터 C6까지 벌어지는 양손. 세로에서 멀리 있는 건반 끝까지 담는다.
      pose.t.z -= .10 * k;
      pose.p.y -= .16 * (1 - k);
      if (cue.bar === 61) {
        // 61~68마디를 한 번에 내려온다. 정수리 너머로 저음이 가려지지 않게 건반 위에서 출발한다.
        pose.p.lerp(V(.82 + .34 * k, 2.48 + .54 * k, .37 + .18 * k), 1 - d);
        pose.t.lerp(V(-.09, .75, .04), 1 - d);
      }
    } else {
      // 세로에서는 건반 뒤끝 쪽으로 시선을 보내고, 좁아진 가로 폭만큼 물러난다.
      pose.t.z -= .135 * k;
      pose.p.lerp(pose.t, -.055 + .04 * d - Math.max(0, .49 / aspect - 1));
      // 반복되는 손 장면은 고음·저음 쪽을 번갈아 쓴다. 절정은 원래 축에서 받는다.
      // 앞선 컷 수를 대본에서 읽으므로 중간 탐색해도 같은 쪽에서 출발한다.
      if (cue.role === 'body') {
        let bass = false;
        for (const prev of dir.cues) {
          if (prev.bar >= cue.bar) break;
          if (prev.shot === 'hands') bass = !bass;
        }
        if (bass) {
          pose.p.x = 2 * pose.t.x - pose.p.x;
          pose.p.lerp(pose.t, -.16);
          // 저음 쪽에서 보면 가까운 저음 건반이 먼저 화면 아래로 빠지므로 구도를 저음 쪽으로 3cm 옮긴다.
          pose.p.x -= .03;
          pose.t.x -= .03;
        }
        pose.p.y += (.16 * (1 - d) + .06 * Math.sin(Math.PI * d)) * (1 - k);
      }
    }
  } else if (cue.shot === 'overhead') {
    // 긴 화면에서는 손과 얼굴을 함께 담던 대각선을 유지한다.
    // 가로 화면에서는 악구를 따라 건반과 거의 평행해질 때까지 선회한다.
    pose.p.lerp(V(.18 - .13 * d, 2.69 - .1 * d, .31), 1 - k);
    pose.t.lerp(V(.022, .73, -.035), 1 - k);
    pose.fov = lerp(34, pose.fov, k);
  } else if (kind === 'puddles' && cue.shot === 'low') {
    // 세로 화면에서도 왼편 창과 그 아래 물결을 한 프레임에 담는다.
    pose.p.lerp(V(3.18, 1.02, 0.84 + d * 0.10), k);
    pose.t.lerp(V(-0.26, 0.93, 0.43), k);
    pose.t.z += 0.14 * (1 - k);
    pose.fov += 3;
  } else if (kind === 'streetlamp' && cue.bar === 43) {
    pose.p.set(3.4, 1.18, 1.55).lerp(V(3.66, 1.45, 1.69), k);
    pose.t.set(-0.28, 1.07, -0.45).lerp(V(-0.22, 0.99, -0.19), k);
    pose.p.lerp(pose.t, 1 - lerp(cue.zoomFrom, cue.zoomTo, d));
    pose.fov = 41 + 9 * k;
  } else if (kind === 'waltz' && cue.shot === 'hero') {
    pose.p.set(3.7, 1.02, 1.68).lerp(V(3.52, 1.27, 1.95), k);
    pose.t.set(-0.72, 1.06, -0.55).lerp(V(-0.44, 1.03, -0.28), k);
    pose.p.lerp(pose.t, 1 - lerp(cue.zoomFrom, cue.zoomTo, d));
    pose.fov = 39 + 9 * k;
  }
  if (m < 1.8) {
    const intro = entrance(k, m);
    const blend = 1 - ss(m, -1.6, 1.8);
    pose.p.lerp(intro.p, blend);
    pose.t.lerp(intro.t, blend);
    pose.fov = lerp(pose.fov, intro.fov, blend);
  }
  return { pose, cue };
}

function entrance(k: number, m: number): CameraPose {
  const arc = 1 - ss(m, -LEAD, 0);
  return { p: V(2.7 - .34 * arc, 1.26 - .22 * arc, 2 + .26 * arc), t: V(.16, .94, .02), fov: 40 + 10 * k };
}
