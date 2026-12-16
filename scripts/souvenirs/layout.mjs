import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { handGeometry, compareSurfaces } from './contact.mjs';
import { dress, registerCollar } from './actor.mjs';

const { PI, sin, cos, exp, max } = Math;
const V = (...p) => new T.Vector3(...p);
let scene;
const mat = (color, roughness = .65, metalness = 0) => new T.MeshStandardMaterial({
  color, roughness, metalness, side: T.DoubleSide,
});
const piano = mat(0x0a090f, .11), ivory = mat(0xf7f3e9, .32), ebony = mat(0x151419, .23);
const horn = mat(0xe1aa93, .36), skin = mat(0xd69979, .59), wool = mat(0x1d1a24, .93);
const linen = mat(0xf6f2eb), brass = mat(0xf1b75c, .22, .83), leather = mat(0x100e11, .26);
const sole = mat(0x1a1315, .56), sock = mat(0x16141a, .89), felt = mat(0x8f2426);
const floor = mat(0x855431, .41), fallboard = mat(0x070608, .15);
const goldFrame = mat(0xc1894f, .55, .34), steel = mat(0xa7a7a3, .19, .86);
const copper = mat(0xbf734d, .27, .77), spruce = mat(0xbd895b, .58);
let pose;
function mesh(g, m, parent = scene) {
  const o = new T.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  parent.add(o);
  return o;
}
export function roundedBlock(w, d, h, r, steps = 2) {
  // Build the corner directions on a unit cube. The addon computes normals
  // with a unit-length segment offset, which inverts millimetre-size corners.
  const g = new RoundedBoxGeometry(1, 1, 1, steps, .125);
  const { position: p, normal: n } = g.attributes;
  const radius = Math.min(r, w * .5, d * .5, h * .5);
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, Math.sign(p.getX(i)) * (w * .5 - radius) + radius * n.getX(i),
      Math.sign(p.getY(i)) * (d * .5 - radius) + radius * n.getY(i),
      Math.sign(p.getZ(i)) * (h * .5 - radius) + radius * n.getZ(i));
  }
  return g;
}
function box(center, [w, d, h], m, bevel = 0, parent) {
  const g = bevel ? roundedBlock(w, d, h, bevel) : new T.BoxGeometry(w, d, h);
  const o = mesh(g, m, parent);
  o.position.copy(center);
  return o;
}
function span(a, b, radius, endRadius, m, sides = 32, parent) {
  const axis = b.clone().sub(a);
  const o = mesh(new T.CylinderGeometry(endRadius, radius, axis.length(), sides), m, parent);
  o.position.lerpVectors(a, b, .5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), axis.normalize());
  return o;
}
function path(points, r, m) {
  return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length * 2, r, 8), m);
}
function surface(rows, m, loop = false) {
  const cols = rows[0].length, indices = [];
  for (let j = 1; j < rows.length; ++j) {
    for (let k = 0; k < cols - (loop ? 0 : 1); ++k) {
      const i = (j - 1) * cols + k, next = (j - 1) * cols + (k + 1) % cols;
      indices.push(i, next, i + cols, i + cols, next, next + cols);
    }
  }
  const g = new T.BufferGeometry().setFromPoints(rows.flat());
  g.setIndex(indices);
  g.computeVertexNormals();
  return mesh(g, m);
}
function atBone(bone, frame = pose.bones[bone]) {
  const { p, basis } = frame;
  const [a, b, c] = basis.map(d => V(...d));
  return (x, y, z) => V(...p).addScaledVector(a, x).addScaledVector(b, y).addScaledVector(c, z);
}
const samples = (n, fn) => Array.from({ length: n }, (_, i) => fn(i / (n - 1), i));
const pos = name => V(...pose.bones[name].p);

// A concert sharp narrows across its width and slopes away from the player.
// Transform normals by the inverse transpose so the rim catches the light.
export function blackTop(d) {
  const base = d.length - d.blackLength, deep = .164 - base;
  const g = roundedBlock(d.black, deep, .018, .00168, 4);
  const { position: p, normal: n } = g.attributes;
  const slopeX = (d.blackTop / d.black - 1) / .018, slopeFront = (d.blackFront - base) / .018;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), u = .5 + p.getY(i) / deep, z = p.getZ(i) + .009;
    const w = 1 + z * slopeX, front = base + slopeFront * z;
    const normal = V(n.getX(i) / w, n.getY(i) * deep / (.164 - front), n.getZ(i));
    normal.z -= normal.x * x * slopeX + normal.y * (1 - u) * slopeFront;
    // Slightly crowned polish across the front breaks up the reflected
    // strip. The upper playing plane and its contact normals stay flat.
    normal.x += Math.max(0, -normal.y) * .114 * (2 * x / d.black);
    normal.normalize();
    n.setXYZ(i, ...normal.toArray());
    p.setXYZ(i, x * w, front + (.164 - front) * u, z - .018);
  }
  return g;
}

function keyboard() {
  const d = pose.keyboard;
  for (const k of pose.keys) {
    const tilt = Math.atan2(k.back - k.front, d.length);
    if (k.black) {
      const part = mesh(blackTop(d), ebony);
      part.name = 'key' + k.midi;
      part.position.set(k.x, 0, k.front);
      part.rotation.x = tilt;
      const stem = box(V(k.x, .10986, k.front - .026 + d.length * .73 * Math.tan(tilt)),
        [d.black - .0006, .1082, .019], ebony, .00072);
      stem.rotation.x = tilt;
      stem.name = 'stem' + k.midi;
    } else {
      const prev = pose.keys[k.midi - 22], next = pose.keys[k.midi - 20];
      const half = d.white / 2 - .00024;
      const left = prev?.black ? prev.x + d.black / 2 + .00086 : k.x - half;
      const right = next?.black ? next.x - d.black / 2 - .00086 : k.x + half;
      const contour = [[k.x - half, 0], [k.x + half, 0], [k.x + half, .0535],
        [right, .0535], [right, .164], [left, .164], [left, .0535], [k.x - half, .0535]];
      const shape = new T.Shape(contour.map(([x, y]) => new T.Vector2(x, y)));
      // Separate moulded cap, narrow front overhang and recessed key body.
      for (const [h, b, from] of [[.00255, .00042, 0], [.0214, .00031, .00255]]) {
        const geo = new T.ExtrudeGeometry(shape, {
          depth: h - 2 * b, bevelSize: b,
          bevelThickness: b, bevelSegments: 5, steps: 1,
        });
        if (from === 0) {
          const p = geo.attributes.position;
          for (let j = 0; j < p.count; j++) if (p.getY(j) < .001) p.setY(j, p.getY(j) - .0014);
        }
        const part = mesh(geo, ivory);
        part.name = (from === 0 ? 'key' : 'stem') + k.midi;
        part.position.z = k.front - (from + h - b) / Math.cos(tilt);
        part.rotation.x = tilt;
      }
    }
  }
  box(V(0, .157, .737), [1.23, .004, .005], felt, .00057);
  box(V(0, .1575, .725), [1.23, .003, .020], piano, .00062);
  box(V(0, .161, .727), [1.23, .006, .019], piano, .0006);
  box(V(0, .07, .666), [1.42, .194, .054], piano, .005);
  box(V(0, -.027, .686), [1.42, .015, .013], piano, .0028);
  box(V(0, -.034, .683), [1.412, .004, .003], piano, .0014);
  box(V(0, -.028, .663), [1.409, .002, .001], brass, .00042);
  box(V(0, .179, .799), [1.425, .032, .161], fallboard, .001);
  box(V(0, .192, .9), [1.425, .075, .034], piano, .004);
  box(V(0, .159, .881), [1.425, .003, .0016], brass, .00045);
  for (const i of [-1, 1]) {
    // The cheek curves into the outer rim above the final key.
    const cheek = new T.Shape();
    cheek.moveTo(-.025, .644);
    cheek.lineTo(-.025, .723);
    cheek.quadraticCurveTo(-.025, .758, .009, .759);
    cheek.bezierCurveTo(.113, .76, .151, .809, .153, .907);
    cheek.quadraticCurveTo(.154, .926, .175, .926);
    cheek.lineTo(.265, .926);
    cheek.lineTo(.265, .644);
    cheek.closePath();
    const g = new T.ExtrudeGeometry(cheek, {
      depth: .095, bevelSize: .004, bevelThickness: .004,
      bevelSegments: 5, curveSegments: 20,
    });
    g.rotateY(PI / 2);
    g.rotateX(PI / 2);
    const block = mesh(g, piano);
    block.position.x = i === 1 ? .618 : -.713;
    box(V(i * .663, .126, .694), [.096, .24, .074], piano, .003);
  }
  grandCase();
}

function hands() {
  const { geometry, tips } = handGeometry(pose);
  mesh(geometry, skin).name = 'playing hands';
  for (const side of ['L', 'R']) {
    const first = scene.children.length;
    const elbow = pos('fore' + side), wrist = pos('hand' + side);
    const along = wrist.clone().sub(elbow).normalize();
    const offset = x => wrist.clone().addScaledVector(along, x);
    const normal = V(0, 0, 1).addScaledVector(along, -along.z).normalize();
    const across = V().crossVectors(along, normal).normalize();
    function tube(sections, material) {
      const rings = sections.map(([z, w, h]) => samples(41, f => offset(z)
        .addScaledVector(across, w * cos(2 * PI * f)).addScaledVector(normal, h * sin(2 * PI * f))));
      surface(rings, material);
    }
    tube([[-.07, .034, .026], [-.024, .032, .025], [.002, .029, .018], [.008, .023, .014]], skin);
    tube([[-.047, .039, .033], [-.016, .038, .032], [.002, .036, .029], [.004, .036, .029], [.004, .034, .027], [-.014, .033, .027]], linen);
    // Four small horn buttons sewn along the outside of each cuff.
    const radial = across.clone().multiplyScalar(side === 'R' ? .895 : -.895)
      .addScaledVector(normal, -.446).normalize();
    for (let i = 0; i < 4; i++) {
      const radius = .043 + i * .00124;
      const p = offset(-.031 - i * .0124).addScaledVector(radial, radius);
      const step = d => p.clone().addScaledVector(radial, d);
      span(step(-.0022), step(.0021), .0055, .0054, sole, 20);
      span(step(.0021), step(.0029), .0054, .00455, piano, 20);
      span(step(.0029), step(.0031), .0038, .0038, wool, 18);
    }
    for (let i = 0; i < 5; i++) {
      const bone = (i ? 'f' + i + '2' : 't2') + side;
      const frame = tips[bone] ?? pose.bones[bone];
      const at = atBone(bone, frame), n = V(...frame.basis[2]);
      const w = [.00595, .0048, .0049, .0044, .00355][i];
      const nearby = new T.BufferGeometry();
      const pos = geometry.attributes.position, idx = geometry.index.array;
      const tri = [], center = V(...frame.p), check = V();
      for (let k = 0; k < idx.length; k += 3) {
        if (check.fromBufferAttribute(pos, idx[k]).distanceToSquared(center) < .04 ** 2) {
          tri.push(idx[k], idx[k + 1], idx[k + 2]);
        }
      }
      nearby.setAttribute('position', pos);
      nearby.setIndex(tri);
      const patch = new T.Mesh(nearby, skin);
      const length = [.0149, .0124, .0132, .0121, .0115][i];
      const rows = samples(19, v => samples(15, t => {
        const u = 2 * t - 1;
        const round = 1 - Math.sqrt(1 - .986 * u * u);
        const start = at(w * u * (.817 + .183 * sin(v * PI)),
          .0075 + length * v + .003 * (1 - 1.8 * v) * round, .013);
        const ray = new T.Raycaster(start, n.clone().negate(), 0, .016);
        const hit = ray.intersectObject(patch)[0];
        return hit?.point.addScaledVector(n, .000103 + .00018 * (1 - u * u) * sin(v * PI)) ?? null;
      })).filter(r => r.every(Boolean));
      nearby.dispose();
      if (rows.length >= 8) {
        const nail = surface(rows, horn);
        const coordinates = rows.flatMap((row, j) => row.flatMap((point, k) =>
          [2 * k / (row.length - 1) - 1, j / (rows.length - 1)]));
        nail.name = 'nail' + bone;
        nail.userData.tip = frame;
        nail.geometry.setAttribute('lateral', new T.Float32BufferAttribute(coordinates, 2));
      }
    }
    for (const part of scene.children.slice(first)) part.userData.wrist = side;
  }
}

// Sample fine fibres on the backs of the hands by triangle area. Each root
// lies on the actual skin and the tangent direction is relative to the wrist.
function wristHair(material) {
  const hand = scene.getObjectByName('playing hands').geometry;
  const { position, normal } = hand.attributes;
  const index = hand.index.array;
  const vertices = [], coordinates = [], faces = [];
  let seed = 72258;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const point = i => V().fromBufferAttribute(position, index[i]);
  for (const side of ['L', 'R']) {
    const wrist = pose.bones['hand' + side];
    const origin = V(...wrist.p), [across, forward, back] = wrist.basis.map(b => V(...b));
    for (let i = 0; i < index.length; i += 3) {
      const a = point(i), local = a.clone().sub(origin);
      const along = local.dot(forward);
      if (along < .004 || along > .107 || Math.abs(local.dot(across)) > .049 || local.dot(back) < .006) continue;
      const n = V().fromBufferAttribute(normal, index[i]);
      if (n.dot(back) < .34) continue;
      const ab = point(i + 1).sub(a), ac = point(i + 2).sub(a);
      const area = ab.clone().cross(ac).length() * .5;
      const taper = 1 - T.MathUtils.smoothstep(along, .012, .105);
      if (random() > area * (24000 + 119000 * taper)) continue;
      const u = Math.sqrt(random()), v = random();
      const root = a.addScaledVector(ab, u * (1 - v)).addScaledVector(ac, u * v);
      const direction = forward.clone().addScaledVector(across, (random() - .5) * 1.7);
      direction.addScaledVector(n, -n.dot(direction)).normalize();
      const lateral = V().crossVectors(direction, n);
      const length = (.0011 + .0041 * random()) * (.5 + .54 * taper);
      const radius = .000011 + .000013 * random();
      const bend = .0014 * (random() - .5), pigment = random();
      for (let j = 0; j <= 5; j++) {
        const t = j / 5, start = vertices.length;
        const center = root.clone().addScaledVector(direction, length * t)
          .addScaledVector(n, length * (.19 * sin(2.71 * t) - .014));
        for (const sign of [-1, 1]) {
          vertices.push(center.clone().addScaledVector(lateral, bend * t * t + sign * radius * (1 - .9 * t)));
          coordinates.push(pigment, t, -1);
        }
        if (j) faces.push(start - 2, start - 1, start, start, start - 1, start + 1);
      }
    }
  }
  const g = new T.BufferGeometry().setFromPoints(vertices);
  g.setIndex(faces);
  g.setAttribute('reference', new T.Float32BufferAttribute(coordinates, 3));
  g.computeVertexNormals();
  mesh(g, material).name = 'wrist hair';
}

function shoe(side) {
  const start = scene.children.length;
  const pivotAtAnkle = pos('foot' + side);
  const ankle = pivotAtAnkle.clone();
  // Leave the free foot under the knee, clear of the damper foot.
  if (side === 'L') ankle.add(V(-.018, -.141, 0));
  const yaw = side === 'R' ? -.089 : .026;
  const raw = atBone('foot' + side);
  const turn = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), yaw);
  const at = (x, y, z) => raw(x, y, z).sub(pivotAtAnkle).applyQuaternion(turn).add(ankle);
  const profile = [[-.031, .008, .047], [-.026, .026, .057], [-.012, .034, .063],
  [.009, .036, .064], [.033, .037, .056], [.059, .038, .034], [.086, .043, .015],
  [.112, .049, .007], [.139, .047, .002], [.165, .043, .001], [.184, .034, -.002],
  [.195, .024, -.009], [.199, .003, -.019]];
  const line = new T.CatmullRomCurve3(profile.map(c => V(...c)));
  const sections = samples(82, t => line.getPointAt(t));
  function bottom(y) {
    return -.047 - .000115 * exp(-(((y - .162) / .036) ** 2)) + .009 * exp(-(((y - .042) / .027) ** 2))
      + .010 * max(0, (y - .179) / .020) ** 2;
  }
  const shift = y => (side === 'R' ? -.009 : .009) * exp(-(((y - .158) / .057) ** 2));
  const rows = sections.map(({ x: y, y: w, z: h }) => samples(41, t => {
    const a = t * PI, base = bottom(y) + .008;
    const crease = exp(-(((y - .11) / .035) ** 2)) * (.0009 * cos(y * 654 + 2 * sin(a)) + .00047 * cos(y * 1086 + a));
    return at(shift(y) + w * cos(a), y, base + sin(a) ** .72 * (h - base + crease));
  }));
  const upper = surface(rows, leather);
  // 정면 구두끈부터 뒤축까지 구두 갑피 위에만 놓이는 가죽 좌표.
  const lineUV = new T.CatmullRomCurve3([
    [224, 485, 695], [322, 475, 692], [417, 402, 689], [500, 339, 688], [602, 344, 692],
    [716, 408, 701], [813, 475, 702], [909, 491, 690], [1006, 483, 657],
    [1097, 494, 619], [1159, 554, 577],
  ].map(pos => V(...pos)));
  const coat = rows.flatMap((row, i) => {
    const v = (sections[i].x + .031) / .230;
    const { x, y, z } = lineUV.getPoint(v);
    return row.flatMap((_, j) => {
      const s = j / (row.length - 1);
      const h = .045 + .918 * sin(PI * s) ** .73;
      return [x / 1672, (z - h * (z - y)) / 941, 1];
    });
  });
  upper.geometry.setAttribute('reference', new T.Float32BufferAttribute(coat, 3));
  path(rows[60], .0007, sole);
  const out = sections.map(({ x: y, y: w }) => [-1, 1].map(s => [shift(y) + s * (w + .002), y]));
  const tread = surface(out.map(([a, b]) => [at(...a, bottom(a[1])), at(...a, bottom(a[1]) + .009),
  at(...b, bottom(b[1]) + .009), at(...b, bottom(b[1]))]), sole, true);
  tread.name = 'sole' + side;
  for (let i = 0; i < 2; i++) {
    path(out.map(pair => at(...pair[i], bottom(pair[i][1]) + .008)), .0007, sole);
  }
  const rim = out.filter(([a]) => a[1] < .024);
  const edge = rim.map(pair => pair[0]).concat(rim.map(pair => pair[1]).reverse());
  // The stacked leather courses are part of the heel wall. Interpolating a
  // separate spline across its straight breast would bow it into empty space.
  const courses = [[-.06624, 0], [-.06598, .00013], [-.06563, 0]];
  for (const h of [-.063, -.06, -.056, -.052, -.05, -.047]) {
    courses.push([h - .00021, 0], [h - .00007, -.00013], [h + .00014, .00009], [h + .00028, 0]);
  }
  courses.push([-.037, 0]);
  const wall = courses.map(([z, swell]) => edge.map(([x, y]) =>
    at(x + Math.sign(x) * swell, y + (y + .004) * swell / .027, z)));
  surface(wall, sole, true).name = 'heel wall ' + side;
  surface(rim.map(([a, b]) => [at(...a, -.06624), at(...b, -.06624)]), sole).name = 'heel' + side;
  for (let k = 0; k < 5; k++) {
    const r = rows[23 + k * 3];
    path([r[12], r[16].clone().add(V(0, 0, .0014)), r[20].clone().add(V(0, 0, .002)),
    r[24].clone().add(V(0, 0, .0014)), r[28]], .00136, sock);
  }
  const foot = new T.Group();
  foot.add(...scene.children.slice(start));
  scene.add(foot);
  const heel = foot.getObjectByName('heel' + side);
  const vertices = heel.geometry.attributes.position;
  const pivot = V(0, 0, Infinity), probe = V();
  for (let i = 0; i < vertices.count; i++) {
    probe.fromBufferAttribute(vertices, i);
    if (probe.z < pivot.z) pivot.copy(probe);
  }
  const pitchAxis = V(1, 0, 0).applyQuaternion(turn);
  const roll = angle => {
    foot.quaternion.setFromAxisAngle(pitchAxis, angle);
    foot.position.copy(pivot).sub(probe.copy(pivot).applyQuaternion(foot.quaternion));
    foot.position.z -= pivot.z;
    foot.updateMatrixWorld(true);
  };
  roll(0);
  if (side === 'L') {
    // Rest the ball of the free shoe on the floor as well as its heel.
    let theta = 0;
    for (let i = 0; i < 5; i++) {
      const dz = new T.Box3().setFromObject(tread, true).min.z;
      if (Math.abs(dz) < 1e-8) break;
      theta -= dz / .144;
      roll(theta);
    }
  } else {
    const damper = scene.getObjectByName('pedal1');
    damper.updateWorldMatrix(true, false);
    // Keep the rear edge of the heel on the floor, compensate for the
    // rounded brass casting and the shoe's welt at the real contact patch.
    let theta = 0;
    for (let i = 0; i < 4; i++) {
      const dz = compareSurfaces(tread)(damper);
      if (!Number.isFinite(dz) || Math.abs(dz) > .004) throw Error('Damper outside reach');
      if (Math.abs(dz) < .00000001) break;
      theta -= dz / (pose.damper[1] - pivot.y);
      roll(theta);
    }
  }
  const knee = pos('shin' + side);
  span(ankle, knee, .032, .048, sock);
  const axis = knee.clone().sub(ankle).normalize(), right = V(1, 0, 0);
  const fore = V().crossVectors(axis, right).normalize();
  const trouser = samples(82, t => {
    const mid = ankle.clone().lerp(knee, .16 + .87 * t);
    mid.y -= .043 * T.MathUtils.smoothstep(t, .88, 1);
    return samples(51, u => {
      const a = u * 2 * PI, fold = .0034 * sin(t * 49 + 4 * cos(a)) * exp(-((t - .18) ** 2 / .03)) + .003 * sin(a * 7 + 2.5 * t);
      return mid.clone().addScaledVector(right, (.058 + .023 * t + fold) * cos(a))
        .addScaledVector(fore, (.068 + .021 * t + fold) * sin(a)).addScaledVector(axis, (.0013 + .005 * t) * sin(3 * a + 6 * t));
    });
  });
  const lower = surface(trouser, wool);
  const warp = trouser.flatMap((row, i) => row.flatMap((_, j) => {
    const t = i / (trouser.length - 1), front = sin(2 * PI * j / (row.length - 1));
    const across = front * (56 + 18 * t);
    return [829 - 111 * t + across, 1091 - 246 * t - across * .271];
  }));
  lower.geometry.setAttribute('lateral', new T.Float32BufferAttribute(warp, 2));
  path(trouser[0], .00072, wool);
  const turnUp = trouser[0].map(p => p.clone().addScaledVector(axis, -.0021));
  const inner = turnUp.map(p => p.clone().lerp(ankle.clone().lerp(knee, .16), .07));
  surface([trouser[0], turnUp, inner], wool);
  for (const part of scene.children.slice(start)) {
    part.traverse(o => { if (o.isMesh) o.userData.shoe = side; });
  }
}

// Rolled edge and tapered shank of a cast brass pedal, in its pivot frame.
export function brassPaddle() {
  const outline = [
    [0, -40], [10.8, -37.2], [16.9, -29.7], [19.45, -18], [19.05, -5],
    [16.55, 8.5], [12.73, 22], [9.66, 35], [8.89, 55], [8.6, 80], [8.4, 102],
    [8.4, 112], [7.2, 115], [0, 116],
  ];
  const loop = outline.concat(outline.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
  const plan = new T.CatmullRomCurve3(loop.map(([x, y]) => V(x * .001, y * .001, 0)), true);
  const points = [], indices = [];
  const n = 112, bevel = .00285;
  const sections = [
    ...samples(6, t => -PI * .5 + t * PI * .5).map(a => [bevel * (1 - cos(a)), -.00315 + bevel * sin(a)]),
    ...samples(6, t => t * PI * .5).map(a => [bevel * (1 - cos(a)), .00315 + bevel * sin(a)]),
  ];
  for (let i = 0; i < n; i++) {
    const p = plan.getPoint(i / n), tangent = plan.getTangent(i / n);
    const normal = V(-tangent.y, tangent.x, 0);
    for (let j = 0; j < sections.length; j++) {
      const [inset, height] = sections[j];
      const a = points.push(p.clone().addScaledVector(normal, inset).setZ(height)) - 1;
      const b = ((i + 1) % n) * sections.length + j;
      if (j) indices.push(a - 1, b - 1, a, b - 1, b, a);
    }
  }
  for (const j of [0, sections.length - 1]) {
    const rim = Array.from({ length: n }, (_, i) => i * sections.length + j);
    const cap = T.ShapeUtils.triangulateShape(rim.map(i => new T.Vector2(points[i].x, points[i].y)), []);
    for (const [a, b, c] of cap) indices.push(rim[a], rim[j ? b : c], rim[j ? c : b]);
  }
  const g = new T.BufferGeometry().setFromPoints(points).setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function pedals() {
  box(V(0, .485, .084), [.211, .106, .105], piano, .006);
  box(V(0, .485, .128), [.222, .117, .013], piano, .002);
  box(V(0, .485, .041), [.219, .113, .018], piano, .002);
  for (const side of [-1, 1]) {
    box(V(side * .079, .476, .356), [.035, .041, .463], piano, .002);
    span(V(side * .068, .50, .127), V(side * .095, .788, .60), .006, .006, brass);
  }
  for (let i = -1; i <= 1; i++) {
    const depth = i === 1 ? pose.pedal : 0;
    const root = new T.Group();
    root.position.set(.06 * i, .42, .07);
    root.rotation.x = depth * .12;
    scene.add(root);
    const paddle = mesh(brassPaddle(), brass, root);
    paddle.position.y = -.09;
    paddle.name = 'pedal' + i;
    box(V(.06 * i, .426, .069), [.038, .019, .052], ebony, .002);
    span(V(.06 * i, .455, .135), V(.06 * i, .455, .605), .0037, .0037, brass);
  }
  for (const side of ['L', 'R']) shoe(side);
  box(V(2.225, 0, -.018), [9.55, 14, .036], floor);
}

export const cameras = {
  hands: [[.35, -.52, 1.146], [.063, .041, .738], 21],
  over: [[.11, -.54, 1.39], [.037, .082, .678], 35],
  pedal: [[.60, .004, .055], [.033, .257, .086], 25],
};
export function geometry(sample) {
  pose = sample;
  scene = new T.Scene();
  keyboard();
  hands();
  pedals();
  const materials = [piano, ivory, ebony, horn, skin, wool, linen, brass, leather, sole, sock, felt, floor, fallboard];
  const { hair, neck } = dress(pose, materials, scene);
  wristHair(hair);
  materials.push(goldFrame, steel, copper, spruce);
  const collarStart = scene.children.length;
  backCollar();
  for (const part of scene.children.slice(collarStart)) registerCollar(part, neck);
  scene.updateMatrixWorld(true);
  return { scene, materials };
}

// The white neckband and the turned collar wrap behind the throat. Each
// has a separate upper seam so the linen also reads in the shoulder view.
function backCollar() {
  const center = pos('neck');
  const band = (height, width, depth, drop, tilt = 0) => samples(83, t => {
    const a = t * 1.01 - .37;
    const c = cos(a);
    return V(center.x + width * sin(a), center.y - depth * c + tilt, height - drop * (1 - c));
  });
  surface([band(.997, .069, .066, .018), band(1.047, .067, .072, .018),
  band(1.089, .061, .065, .022, .006), band(1.127, .062, .068, .023, .012),
  band(1.15, .068, .065, .026, .013)], skin);
  surface([band(1.064, .072, .074, .037), band(1.076, .070, .074, .038),
  band(1.077, .067, .069, .038), band(1.074, .065, .066, .037)], linen);
  const seam = band(1.067, .084, .081, .041);
  surface([band(.976, .144, .113, .034), band(1.021, .114, .099, .034),
  band(1.053, .096, .087, .041), seam, band(1.066, .076, .074, .043)], wool);
  path(seam, .0014, wool);
}

function patch(center, scale, m, steps = 24) {
  const o = mesh(new T.SphereGeometry(1, steps, steps / 2), m);
  o.position.copy(center);
  o.scale.set(...scale);
  return o;
}
export function stringBed({ pedal, keys }) {
  const bed = new T.Group();
  // Double-wound bass strings, then pairs and unisons. Each group fans
  // between its own tuning pins and the far bridge, leaving room at the ribs.
  for (let note = 0; note < 88; note++) {
    const f = note / 87, count = note < 10 ? 1 : note < 35 ? 2 : 3;
    const x0 = -.607 + f * 1.214;
    const far = 1.998 - 1.25 * f + .125 * sin(f * PI);
    const bass = note < 24, radius = bass ? .00075 : .000395;
    const start = V(0, 0, 0), end = V(0, 0, 0);
    for (let j = 0; j < count; j++) {
      const x = x0 + (j - (count - 1) / 2) * .00319;
      const y0 = .307 + .012 * j + .0038 * (note % 2), endX = x - .110;
      const tone = bass ? copper : steel;
      const bridge = V(endX, far, .766);
      const pin = V(x, y0, bass ? .808 : .799);
      start.addScaledVector(pin, 1 / count);
      end.addScaledVector(bridge, 1 / count);
      span(pin, bridge, radius, radius, tone, 8, bed).name = 'wire' + (21 + note) + '-' + j;
      span(V(x, y0, .744), pin.clone().add(V(.0007, 0, .012)), .0023, .00213, steel, 8, bed);
      span(pin.clone().add(V(0, 0, .001)), pin.clone().add(V(.0003, 0, .005)), .00285, .00276, tone, 12, bed);
      span(bridge.clone().setZ(.744), bridge, .00128, .00128, brass, 8, bed);
    }
    // The damper head follows the centre wire and its slope. Both the
    // individual key and the common sustain lever can lift it off the strings.
    if (note < 66) {
      const axis = end.clone().sub(start);
      const t = (.578 - .041 * note / 66 - start.y) / axis.y;
      const action = new T.Group();
      action.position.copy(start).lerp(end, t);
      action.rotation.order = 'ZXY';
      action.rotation.z = Math.atan2(-axis.x, axis.y);
      action.rotation.x = Math.atan2(axis.z, Math.hypot(axis.x, axis.y));
      action.name = 'damper' + (21 + note);
      bed.add(action);
      const lift = radius + .0085 * Math.max(pedal, keys[note].depth);
      const width = bass ? .012 : .0115;
      const length = .084 - note * .00029;
      for (const direction of [-1, 1]) {
        box(V(0, direction * .271 * length, lift + .0047),
          [width - .0011, .405 * length, .0094], felt, .00065, action);
      }
      box(V(0, 0, lift + .0105), [width, length, .0022], felt, .00039, action);
      box(V(0, 0, lift + .0171), [width, length, .011], piano, .00154, action);
      const pin = V(.00495, 0, lift + .012);
      span(pin.clone().setZ(-.034), pin, .00077, .00077, steel, 8, action);
    }
    if (note % 4 === 1) {
      const bolt = V(x0, .235, .844);
      span(bolt, bolt.clone().setZ(.864), .006, .006, goldFrame, 14, bed);
      span(bolt.clone().setZ(.864), bolt.clone().setZ(.867), .0042, .0042, steel, 10, bed);
      const slot = box(V(x0, .235, .867), [.0075, .001, .0007], piano, 0, bed);
      slot.rotation.z = note * .71;
    }
  }
  return bed;
}

function grandCase() {
  // The bass-side hinge, the rim and the iron plate all share one plan.
  const boundary = [
    [.726, .163], [.726, .31], [.724, .533], [.704, .672], [.655, .794], [.587, .899],
    [.482, 1.015], [.366, 1.126], [.288, 1.253], [.241, 1.407], [.231, 1.553],
    [.212, 1.775], [.178, 1.926], [.112, 2.046], [-.008, 2.141], [-.214, 2.206],
    [-.416, 2.19], [-.577, 2.135], [-.682, 2.012], [-.72, 1.848], [-.728, 1.545], [-.728, .16],
  ];
  const curve = new T.CatmullRomCurve3(boundary.map(([x, y]) => V(x, y, 0)));
  const contour = samples(142, u => curve.getPoint(u));
  const line = (x, y, u, z) => V(x * (1 - u), .9 + (y - .9) * (1 - u), z);
  const outside = (d, h) => contour.map(({ x, y }) => line(x, y, d, h));
  surface([outside(.009, .582), outside(0, .59), outside(0, .926), outside(.002, .93),
    outside(.062, .93), outside(.065, .926), outside(.065, .61)], piano);
  path(outside(.001, .598), .002, piano);
  path(outside(.001, .92), .0018, piano);
  function plate(r, z, h, m, raise = false, holes = []) {
    const profile = new T.Shape(outside(r, 0).map(v => new T.Vector2(v.x, v.y)));
    profile.holes.push(...holes);
    const g = new T.ExtrudeGeometry(profile, {
      depth: h, bevelEnabled: true, bevelSize: .002,
      bevelThickness: .0015, bevelSegments: 2,
    });
    if (raise) {
      g.translate(.728, 0, 0);
      g.rotateY(-.473);
      g.translate(-.728, 0, z);
    } else g.translate(0, 0, z);
    return mesh(g, m);
  }
  plate(.012, .588, .051, piano);
  plate(.055, .66, .018, spruce);
  const rib = (f, t) => {
    const x = -.63 + 1.26 * f;
    return new T.Vector2(x + (-.18 * x - .11) * t, .256 + (1.63 - 1.168 * f) * t);
  };
  const divisions = [0, .28, .58, .88, 1], holes = [];
  for (let j = 1; j < divisions.length; j++) {
    const a = divisions[j - 1] + .035, b = divisions[j] - .035;
    const corners = [rib(a, .147), rib(b, .147), rib(b, .875), rib(a, .875)];
    const cut = new T.Path(), start = corners[3].clone().lerp(corners[0], .5);
    cut.moveTo(start.x, start.y);
    for (let i = 0; i < 4; i++) {
      const here = corners[i], next = corners[(i + 1) % 4];
      const from = here.clone().lerp(corners[(i + 3) % 4], .12);
      const to = here.clone().lerp(next, .12);
      cut.lineTo(from.x, from.y);
      cut.quadraticCurveTo(here.x, here.y, to.x, to.y);
    }
    cut.lineTo(start.x, start.y);
    holes.push(cut);
  }
  // Small circular inspection holes in the casting between string groups.
  for (const [x, y, r] of [[-.49, .384, .033], [-.14, .366, .026], [.215, .343, .018]]) {
    const hole = new T.Path();
    hole.absellipse(x, y, r, r, 0, 2 * PI, false);
    holes.push(hole);
  }
  plate(.064, .709, .037, goldFrame, false, holes);
  plate(-.009, .941, .025, piano, true);
  // Folded front of the lid.
  const rise = (x, y, z = 0) => V(-.728 + (x + .728) * cos(.473) - z * sin(.473), y, .941 + (x + .728) * sin(.473) + z * cos(.473));
  const flap = box(rise(0, .354, .045), [1.403, .355, .027], piano, .003);
  flap.rotation.y = -.473;
  path(outside(-.008, 0).map(p => rise(p.x, p.y, .006)), .0018, piano);
  const stayA = V(.612, .667, .833), stayB = rise(.265, .488);
  span(stayA, stayB, .022, .012, piano);
  const joint = stayA.clone().lerp(stayB, .47);
  span(stayA, joint, .026, .021, piano, 8);
  span(stayA.clone().lerp(stayB, .463), joint, .0211, .0211, brass);
  span(stayA, stayA.clone().add(V(0, 0, .042)), .028, .024, brass);
  patch(stayB, [.021, .021, .008], brass);
  for (const y of [.275, .854, 1.61]) {
    box(V(-.729, y, .936), [.038, .089, .044], brass, .004);
    span(V(-.743, y - .049, .941), V(-.743, y + .049, .941), .007, .007, brass);
  }
  box(V(0, .195, .787), [1.334, .05, .258], piano, .003);
  scene.add(stringBed(pose));
  for (const f of divisions) {
    const x = -.63 + 1.26 * f;
    const end = V(x * .82 - .11, 1.886 - f * 1.168, .819);
    span(V(x, .256, .887), end, .023, .014, goldFrame);
    span(V(x, .256, .849), V(x, .256, .888), .024, .023, goldFrame);
    span(V(x, .256, .909), end.clone().add(V(0, 0, .014)), .0029, .0019, brass, 12);
    span(end.clone().setZ(.743), end, .023, .021, goldFrame);
    patch(end, [.027, .035, .024], goldFrame);
    span(end.clone().add(V(0, 0, .021)), end.clone().add(V(0, 0, .025)), .007, .007, steel, 12);
  }
  box(V(0, .274, .846), [1.286, .052, .037], goldFrame, .003);
  box(V(0, .272, .866), [1.247, .009, .003], brass, .0008);
  box(V(0, .321, .782), [1.263, .012, .011], felt, .002);
  box(V(0, .579, .762), [1.236, .062, .035], piano, .003);
  for (const [x, y] of [[-.603, .387], [.603, .387], [-.286, 1.952]]) {
    const shape = [[.098, .039], [.173, .042], [.401, .051], [.481, .057], [.51, .069],
    [.528, .078], [.546, .094], [.551, .109], [.568, .114]];
    surface(shape.map(([z, w]) => squareRing(x, y, z, w, .9 * w)), piano, true);
    box(V(x, y, .595), [.246, .241, .053], piano, .007);
    box(V(x, y, .568), [.224, .219, .022], piano, .006);
    box(V(x, y, .137), [.098, .096, .072], piano, .004);
    box(V(x, y, .174), [.101, .099, .009], piano, .0027);
    box(V(x, y, .099), [.091, .09, .012], brass, .002);
    span(V(x, y, .099), V(x, y, .075), .038, .035, brass);
    // Each fork swivels about the vertical pin. The two wheels share one axle.
    const wheelRoot = scene.children.length;
    const origin = V(x, y + .016, .037);
    span(origin.clone().add(V(-.036, 0, 0)), origin.clone().add(V(.036, 0, 0)), .0058, .0058, steel);
    for (const s of [-1, 1]) {
      const shell = [
        [.0105, 0], [.0105, .032], [.013, .036], [.015, .037], [.026, .037], [.028, .036],
        [.029, .034], [.029, .030], [.028, .028], [.028, .024], [.029, .021],
        [.031, .019], [.032, .010], [.033, .008], [.033, .005], [.033, .00001],
      ];
      surface(shell.map(([ax, r]) => samples(57, t =>
        origin.clone().add(V(s * ax, r * cos(2 * PI * t), r * sin(2 * PI * t))))), brass);
      const center = origin.clone().add(V(.033 * s, 0, 0));
      patch(center, [.002, .006, .006], steel, 14);
      for (const r of [.012, .0284]) {
        const groove = new T.TorusGeometry(r, .0012, 8, 48);
        groove.rotateY(PI / 2);
        const edge = mesh(groove, sole);
        edge.position.copy(origin).add(V(s * (r < .02 ? .032 : .028), 0, 0));
      }
      const tread = new T.TorusGeometry(.0358, .00125, 8, 48);
      tread.rotateY(PI / 2);
      const ring = mesh(tread, brass);
      ring.position.copy(origin).add(V(.023 * s, 0, 0));
    }
    span(V(x, y, .083), origin, .014, .011, brass);
    const fork = new T.Group();
    fork.position.set(x, y, 0);
    for (const part of scene.children.slice(wheelRoot)) {
      part.position.sub(fork.position);
      fork.add(part);
    }
    fork.rotation.z = x > 0 ? -.66 : y > 1 ? .31 : -.18;
    scene.add(fork);
  }
  bench();
}
function squareRing(x, y, z, rx, ry, count = 64) {
  const s = t => Math.sign(t) * Math.abs(t) ** .115;
  return Array.from({ length: count }, (_, j) => {
    const angle = j * 2 * PI / count;
    return V(x + rx * s(cos(angle)), y + ry * s(sin(angle)), z);
  });
}

function bench() {
  const cx = -.034, cy = -.502;
  box(V(cx, cy, .341), [.625, .36, .083], piano, .016);
  const edge = samples(329, (t, i) => {
    const q = i / 82, a = 2 * (q % 1) - 1;
    if (q < 1) return [1, a];
    if (q < 2) return [-a, 1];
    if (q < 3) return [-1, -a];
    return [q === 4 ? 1 : a, -1];
  });
  function cover(u, v, z, d = 0) {
    const s = .993 - .049 * (u * v) ** 12 - d;
    const x = u * .322 * s, y = v * .194 * s;
    const ax = sin(PI * x / .109), ay = sin(PI * y / .104);
    const seam = .0036 * (exp(-119 * ax ** 2) + exp(-119 * ay ** 2));
    const pinch = .0155 * exp(-4 * (ax * ax + ay * ay));
    const weight = max(0, (z - .398) / .067);
    const pleat = .003 * exp(-35 * (ax * ax)) + .003 * exp(-35 * ay * ay);
    return V(cx + x * (1 - pleat), cy + y * (1 - pleat),
      z - weight * (seam + pinch) - .008 * exp(-((x / .16) ** 2 + (y / .19) ** 2)));
  }
  const seam = edge.map(([u, v]) => cover(u, v, .365, .006));
  path(seam, .0022, sole);
  const side = [[.355, .037], [.367, .008], [.389, -.009], [.419, -.009], [.438, .002],
  [.453, .043], [.462, .104], [.465, .159]];
  surface(side.map(([z, d]) => edge.map(([u, v]) => cover(u, v, z, d))), leather);
  surface(samples(71, s => samples(109, t => cover(2 * t - 1, 2 * s - 1, .465, .159))), leather);
  for (const sign of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      path(side.map(([z, d]) => cover(i * .337, sign, z, d)), .00072, sole);
    }
    for (const i of [-1, 0, 1]) {
      path(side.map(([z, d]) => cover(sign, i * .55, z, d)), .00085, sole);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const o = V(cx + sx * .262, cy + sy * .141, .159);
      const profile = [[.001, .0204], [.058, .021], [.065, .024], [.067, .027], [.072, .027],
      [.074, .023], [.102, .022], [.253, .027], [.295, .032], [.318, .034]];
      surface(profile.map(([z, w]) => squareRing(o.x, o.y, z, w, w, 32)), piano, true);
      box(V(o.x, o.y, .005), [.043, .043, .01], piano, .001);
      box(V(o.x, o.y, .302), [.067, .067, .021], piano, .003);
    }
    span(V(cx + sx * .303, cy, .347), V(cx + sx * .351, cy, .347), .036, .032, piano);
    span(V(cx + sx * .351, cy, .347), V(cx + sx * .353, cy, .347), .028, .028, sole);
    for (const radius of [.020, .024, .034]) {
      const rim = new T.TorusGeometry(radius, .0016, 8, 48);
      rim.rotateY(PI / 2);
      const ring = mesh(rim, radius === .034 ? piano : brass);
      ring.position.set(cx + sx * .353, cy, .347);
    }
  }
}

// Sample the physical playing surface of each brass lever under the shoe.
export function pedalScene(sample) {
  pose = sample;
  scene = new T.Scene();
  pedals();
  scene.updateMatrixWorld(true);
  return scene;
}

export function checkPedal(sample) {
  return measurePedals(pedalScene(sample));
}

export function measurePedals(scene) {
  const heels = {}, soles = {}, levers = {};
  for (const side of ['L', 'R']) {
    const heel = scene.getObjectByName('heel' + side);
    heels[side] = new T.Box3().setFromObject(heel, true).min.z;
    const tread = scene.getObjectByName('sole' + side);
    soles[side] = new T.Box3().setFromObject(tread, true).min.z;
    const measure = compareSurfaces(tread);
    levers[side] = [-1, 0, 1].map(i => measure(scene.getObjectByName('pedal' + i)));
  }
  return { heels, soles, levers };
}
