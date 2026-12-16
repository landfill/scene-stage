// Let the free fingers settle towards the keyboard while another finger
// carries the weight. The corrections are rotations at the anatomical joints.
// Original skin weights keep the web between two digits continuous.
import { Quaternion, Vector3 } from 'three';

const smooth = v => (v = Math.min(1, Math.max(0, v)), v * v * (3 - 2 * v));
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const position = b => new Vector3(...b.p);
const rotate = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle);

export function restPose(mesh, piece) {
  const groups = Array.from({ length: 10 }, (_, f) => ({
    weights: [], notes: piece.notes.filter(n => n.hand * 5 + n.finger === f),
    side: f < 5 ? 'L' : 'R', name: f % 5 === 0 ? 't' : 'f' + f % 5,
  }));
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  for (let k = 0; k < skinIndex.count; ++k) {
    const links = new Map();
    for (let j = 0; j < 4; ++j) {
      const w = skinWeight.getComponent(k, j);
      if (!w) continue;
      const joint = mesh.skeleton.bones[skinIndex.getComponent(k, j)];
      const parts = /^(?:t|f([1-4]))([0-2])([LR])$/.exec(joint.name);
      if (!parts) continue;
      const finger = Number(parts[1] || 0) + (parts[3] === 'R' ? 5 : 0);
      if (!links.has(finger)) links.set(finger, [0, 0, 0]);
      const weights = links.get(finger);
      for (let l = 0; l <= Number(parts[2]); l++) weights[l] += w;
    }
    for (const [f, w] of links) groups[f].weights.push([k, w]);
  }
  return pose => {
    const t = pose.scoreTime, posed = pose.hands.vertices;
    const source = posed.map(p => new Vector3(...p));
    const p = new Vector3(), target = new Vector3();
    for (const [f, group] of groups.entries()) {
      const { weights, side, name, notes } = group;
      let wait = Infinity;
      for (const n of notes) wait = Math.min(wait, Math.max(n.t - t, t - n.up));
      const free = smooth((wait - .04) / .135);
      if (!free) continue;
      const roots = [0, 1, 2].map(i => position(pose.bones[name + i + side]));
      const sign = side === 'L' ? 1 : -1;
      const wave = Math.sin(3.88 * t + f * 1.121) + .51 * Math.sin(8.15 * t + f * .6);
      const tip = roots[2];
      let rotations;
      if (f % 5 === 0) {
        // Bring the unused thumb alongside the hand, pivoting at the
        // saddle joint and bending the two shorter phalanges independently.
        const along = tip.clone().sub(roots[0]);
        const across = new Vector3(along.y, -along.x, 0).normalize();
        const down = Math.max(0, Math.min(.134, (tip.z - .755) * 7.6));
        rotations = [rotate(Z, sign * free * (.215 + .038 * wave)),
        rotate(Z, sign * free * (.138 + .028 * wave)).multiply(rotate(across, -free * down)),
        rotate(across, free * (-.122 + .022 * wave))];
      } else {
        const aboveSharp = smooth((tip.y - .028) / .042);
        const height = tip.z - [0, .010, .014, .012, .009][f % 5];
        const aim = .738 + .014 * aboveSharp + .0028 * wave;
        const settle = free * Math.max(-.025, Math.min(.18, (height - aim) * 13));
        const spread = free * (.012 * wave + sign * [0, -.041, 0, .016, .045][f % 5]);
        rotations = [rotate(Z, spread).multiply(rotate(X, -settle)),
        rotate(X, free * (.007 + .022 * wave)), rotate(X, free * (.035 + .036 * wave))];
      }
      for (const [k, w] of weights) {
        p.copy(source[k]);
        for (let j = 2; j >= 0; j--) if (w[j] > 0) {
          target.copy(p).sub(roots[j]).applyQuaternion(rotations[j]).add(roots[j]);
          p.lerp(target, w[j]);
        }
        p.sub(source[k]);
        posed[k][0] += p.x; posed[k][1] += p.y; posed[k][2] += p.z;
      }
    }
    return pose;
  };
}
