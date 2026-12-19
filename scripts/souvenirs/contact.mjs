// 건반 윗면과 옆면을 모두 검사한다. 음색과 운지는 건드리지 않고
// 촬영용 손 메시 안에서 옆 건반을 통과하는 엄지의 관절만 맞춘다.
import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const vec = p => new Vector3(...p);
const height = (k, y, d) => k.front + (k.back - k.front) * y / d.length;

// 흰건반 뒤쪽은 이웃 흑건반에 맞춰 너비가 좁아진다.
function bounds(pose, k, y) {
  const d = pose.keyboard, half = .5 * (k.black ? d.blackTop : d.white);
  let lo = k.x - half, hi = k.x + half;
  if (!k.black && y > d.length - d.blackLength - .0015) {
    const left = pose.keys[k.midi - 22], right = pose.keys[k.midi - 20];
    if (left?.black) lo = left.x + d.black / 2 + .0006;
    if (right?.black) hi = right.x - d.black / 2 - .0006;
  }
  return [lo, hi];
}

function gap(pose, key, p, padding = 0) {
  const [lo, hi] = bounds(pose, key, p.y);
  const d = pose.keyboard;
  return Math.max(p.z - height(key, p.y, d), lo + padding - p.x, p.x - hi + padding,
    (key.black ? d.blackFront : 0) + padding - p.y, p.y - d.length + padding);
}

// 가장자리 중점은 양쪽 꼭짓점의 접평면을 따라 둥글린다.
// 위치와 뼈 가중치는 같은 인덱스를 쓰므로 관절을 펴도 이음새가 벌어지지 않는다.
function refine(source) {
  const g = new BufferGeometry().setFromPoints(source.vertices.map(vec));
  g.setIndex(source.indices);
  for (const side of ['L', 'R'])
    g.setAttribute(side, new Float32BufferAttribute(source.thumbs[side].flat(), 3));
  const welded = mergeVertices(g, 1e-6);
  const values = key => Array.from({ length: welded.attributes[key].count }, (_, i) =>
    new Vector3().fromBufferAttribute(welded.attributes[key], i));
  const p = values('position'), l = values('L'), r = values('R');
  let index = [...welded.index.array];
  // Welding retains face order. All four children inherit the label of a
  // parent triangle whose three vertices belong to the same finger pad.
  const digit = i => source.fingertip[source.indices[i]];
  let pads = Array.from({ length: index.length / 3 }, (_, face) => {
    const i = face * 3, finger = digit(i);
    return finger === digit(i + 1) && finger === digit(i + 2) ? finger : -1;
  });
  for (let pass = 0; pass < 2; pass++) {
    welded.setFromPoints(p).setIndex(index);
    welded.deleteAttribute('normal');
    welded.computeVertexNormals();
    const n = values('normal'), cache = new Map(), out = [];
    function split(i, j) {
      const id = Math.min(i, j) * 1000000 + Math.max(i, j);
      if (cache.has(id)) return cache.get(id);
      const mid = p[i].clone().lerp(p[j], .5), edge = p[j].clone().sub(p[i]);
      mid.addScaledVector(n[i], -.125 * edge.dot(n[i])).addScaledVector(n[j], .125 * edge.dot(n[j]));
      const k = p.push(mid) - 1;
      for (const weights of [l, r]) weights.push(weights[i].clone().lerp(weights[j], .5));
      cache.set(id, k);
      return k;
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      const ab = split(a, b), bc = split(b, c), ca = split(c, a);
      out.push(a, ab, ca, ab, b, bc, bc, c, ca, ab, bc, ca);
    }
    index = out;
    pads = pads.flatMap(id => [id, id, id, id]);
    welded.deleteAttribute('position');
  }
  return { p, index, pads, weights: { L: l, R: r } };
}

const sumSquares = v => v.reduce((s, x) => s + x * x, 0);
function leastSquares(error, prior) {
  // 엄지 벌림, 세 관절의 굽힘과 무지구의 회전. 엄지 끝에 굽힘이 몰리지 않게 한다.
  let a = prior ?? [0, 0, 0, 0, 0], loss = error(a), lambda = .01;
  const dot = (v, w) => v.reduce((s, e, i) => s + e * w[i], 0);
  for (let loop = 0; loop < (prior ? 14 : 36); loop++) {
    const j = a.map((_, i) => {
      const b = a.slice();
      b[i] += .0001;
      return error(b).map((e, k) => (e - loss[k]) * 1e4);
    });
    const m = j.map((v, i) => [...j.map((w, k) => dot(v, w) + (i === k ? lambda : 0)), -dot(loss, v)]);
    for (let i = 0; i < a.length; i++) {
      const d = m[i][i];
      for (let k = i; k <= a.length; k++) m[i][k] /= d;
      for (let row = 0; row < a.length; row++) if (row !== i) {
        const f = m[row][i];
        for (let k = i; k <= a.length; k++) m[row][k] -= f * m[i][k];
      }
    }
    const bound = [.41, .36, .55, .27, .54];
    const b = a.map((v, i) => Math.min(bound[i], Math.max(-bound[i], v + m[i][a.length])));
    const next = error(b);
    if (sumSquares(next) < sumSquares(loss)) {
      const change = sumSquares(loss) - sumSquares(next);
      a = b; loss = next; lambda = Math.max(.001, lambda / 3);
      if (change < 1e-9) break;
    } else lambda *= 8;
  }
  return a;
}

function fitThumb(pose, note, points, weights, prior, free = false) {
  const side = note.hand ? 'R' : 'L', key = pose.keys[note.midi - 21];
  const phalanges = [0, 1, 2].map(i => pose.bones['t' + i + side]);
  const pivots = phalanges.map(b => vec(b.p));
  const [x, y] = phalanges[0].basis[1];
  const axis = new Vector3(y, -x, 0).normalize();
  const active = [];
  weights.forEach(({ x, y, z }, i) => {
    if (x + y + z > .0001) active.push({ index: i, w: [x + y + z, y + z, z], start: points[i].clone() });
  });
  const neighbors = pose.keys.filter(k => k !== key && Math.abs(k.x - key.x) < .062);
  function apply(angles, save = false) {
    const rot = [0, 1, 2].map(i => {
      const tilt = axis.clone().multiplyScalar(angles[i + 1]);
      if (i === 0) tilt.z = angles[0];
      const angle = tilt.length();
      return angle === 0 ? new Quaternion() : new Quaternion().setFromAxisAngle(tilt.normalize(), angle);
    });
    const root = pivots[0].clone().sub(vec(pose.bones['hand' + side].p));
    const shift = root.clone().applyAxisAngle(new Vector3(0, 0, 1), angles[4]).sub(root);
    const q = new Vector3(), move = new Vector3(), errors = [];
    let contact = Infinity, count = 0, stable = Infinity;
    for (const { start, index, w } of active) {
      const p = points[index].copy(start);
      for (let i = 2; i >= 0; i--) if (w[i] > 0) {
        q.copy(p).sub(pivots[i]).applyQuaternion(rot[i]).add(pivots[i]);
        p.lerp(q, w[i]);
      }
      p.addScaledVector(shift, w[0]);
      if (w[2] > .999) {
        move.add(p).sub(start);
        count++;
      }
      const dist = gap(pose, key, p, .001);
      contact = Math.min(contact, dist);
      stable = Math.min(stable, Math.max(dist, (key.black ? .067 : .014) - p.y));
      let nearest = Infinity;
      for (const n of neighbors) nearest = Math.min(nearest, gap(pose, n, p));
      errors.push(Math.min(0, nearest - .00092) * 1000);
    }
    if (save) {
      const tip = pivots[2].clone(), basis = phalanges[2].basis.map(vec);
      for (let i = 2; i >= 0; i--) {
        tip.sub(pivots[i]).applyQuaternion(rot[i]).add(pivots[i]);
        for (const v of basis) v.applyQuaternion(rot[i]);
      }
      return { p: tip.add(shift).toArray(), basis: basis.map(v => v.toArray()), angles };
    }
    return [
      ...errors, contact * 15000, stable * 1000,
      ...(prior ? angles.map((a, i) => (a - prior[i]) * 14) : []),
      ...angles.map((a, i) => a * (i === 3 ? 8 : 1.3)),
      ...move.multiplyScalar(23 / Math.max(1, count)).toArray(),
    ];
  }
  return apply(free ? prior : leastSquares(apply, prior), true);
}

export function handGeometry(pose, guides) {
  const { p, index, pads, weights } = refine(pose.hands);
  const rest = new Float32BufferAttribute(p.flatMap(v => v.toArray()), 3);
  const tips = {};
  for (const note of pose.held) {
    if (note.finger === 0) {
      const side = note.hand ? 'R' : 'L';
      tips['t2' + side] = fitThumb(pose, note, p, weights[side], guides?.[side]);
    }
  }
  // Let the thumb open before an attack and ease back after a release.
  for (const side of ['L', 'R']) {
    if (guides?.[side] && !tips['t2' + side]) {
      const hand = Number(side === 'R');
      tips['t2' + side] = fitThumb(pose, { hand, midi: 60 }, p, weights[side], guides[side], true);
    }
  }
  // 손끝의 압축 범위 안에서만 접촉면을 평평하게 한다.
  for (const note of pose.held) {
    const key = pose.keys[note.midi - 21];
    const name = (note.finger ? 'f' + note.finger + '2' : 't2') + (note.hand ? 'R' : 'L');
    const joint = vec((tips[name] ?? pose.bones[name]).p);
    let closest, minimum = Infinity;
    for (const v of p) {
      if (v.distanceToSquared(joint) > .034 ** 2) continue;
      const g = gap(pose, key, v, .0007);
      if (g < minimum) { minimum = g; closest = v; }
    }
    if (!closest || Math.abs(minimum) > .0015) throw Error('Unresolved contact at MIDI ' + note.midi);
    const pad = closest.clone();
    for (const v of p) {
      const a = Math.max(0, 1 - v.distanceTo(pad) / .01);
      if (!a) continue;
      v.z -= minimum * a * a * (3 - 2 * a);
      const h = height(key, v.y, pose.keyboard);
      const dz = v.z - h;
      if (a > .6 && dz < .0006) v.z = h + Math.max(0, dz) ** 2 / .0006;
    }
  }
  const geometry = new BufferGeometry().setFromPoints(p).setIndex(index);
  geometry.setAttribute('reference', rest);
  geometry.userData.pads = pads;
  geometry.computeVertexNormals();
  return { geometry, tips };
}

// Evaluate the actual bevels and toes in the render. In projection each pair
// of triangles overlaps in a convex polygon. Its extreme points are vertices
// contained in the other face or crossings of two edges. Linear height
// difference attains its minimum on one of these points.
function faces(mesh, pad) {
  const { index, attributes: { position } } = mesh.geometry;
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const at = i => points[index ? index.getX(i) : i];
  const list = [];
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    if (pad !== undefined && mesh.geometry.userData.pads[i / 3] !== pad) continue;
    const a = at(i), b = at(i + 1), c = at(i + 2);
    list.push({
      points: [a, b, c],
      xmin: Math.min(a.x, b.x, c.x), xmax: Math.max(a.x, b.x, c.x),
      ymin: Math.min(a.y, b.y, c.y), ymax: Math.max(a.y, b.y, c.y),
      zmin: Math.min(a.z, b.z, c.z), zmax: Math.max(a.z, b.z, c.z),
    });
  }
  return list;
}

function vertexGap(p, [a, b, c], sign) {
  const x = b.x - a.x, y = b.y - a.y, X = c.x - a.x, Y = c.y - a.y;
  const den = x * Y - X * y;
  if (Math.abs(den) < 1e-16) return Infinity;
  const u = ((p.x - a.x) * Y - (p.y - a.y) * X) / den;
  const v = (x * (p.y - a.y) - y * (p.x - a.x)) / den;
  if (u < -1e-8 || v < -1e-8 || u + v > 1.00000001) return Infinity;
  return sign * (p.z - a.z - u * (b.z - a.z) - v * (c.z - a.z));
}

function crossingGap(a, b, c, d) {
  const x = b.x - a.x, y = b.y - a.y, X = d.x - c.x, Y = d.y - c.y;
  const den = x * Y - X * y;
  if (Math.abs(den) < 1e-16) return Infinity;
  const u = ((c.x - a.x) * Y - (c.y - a.y) * X) / den;
  const v = ((c.x - a.x) * y - (c.y - a.y) * x) / den;
  if (Math.min(u, v) < -1e-8 || Math.max(u, v) > 1.00000001) return Infinity;
  return a.z + u * (b.z - a.z) - c.z - v * (d.z - c.z);
}

export function compareSurfaces(upper, pad) {
  const high = faces(upper, pad).sort((a, b) => a.zmin - b.zmin);
  return lower => {
    let minimum = Infinity;
    const low = faces(lower).sort((a, b) => b.zmax - a.zmax);
    const xmin = Math.min(...low.map(f => f.xmin)), xmax = Math.max(...low.map(f => f.xmax));
    const ymin = Math.min(...low.map(f => f.ymin)), ymax = Math.max(...low.map(f => f.ymax));
    for (const a of high) {
      if (a.zmin - low[0].zmax >= minimum) break;
      if (a.xmin > xmax || a.xmax < xmin || a.ymin > ymax || a.ymax < ymin) continue;
      for (const b of low) {
        if (a.zmin - b.zmax >= minimum) break;
        if (a.xmin > b.xmax || a.xmax < b.xmin || a.ymin > b.ymax || a.ymax < b.ymin) continue;
        for (let i = 0; i < 3; i++) {
          minimum = Math.min(minimum, vertexGap(a.points[i], b.points, 1), vertexGap(b.points[i], a.points, -1));
          for (let j = 0; j < 3; j++) {
            minimum = Math.min(minimum, crossingGap(a.points[i], a.points[(i + 1) % 3], b.points[j], b.points[(j + 1) % 3]));
          }
        }
      }
    }
    return minimum;
  };
}
