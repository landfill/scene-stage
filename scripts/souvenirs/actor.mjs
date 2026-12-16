// Portrait model. Distances are in metres. The section measurements are in
// pixels of the close camera and millimetres along its optical axis.
// Each ring has a back surface so the shoulder camera sees the nape.
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from 'three';

const V = (...p) => new Vector3(...p);
const { sin, cos, exp, PI, max, min, abs } = Math;
const upAxis = V(0, 0, 1);
const towards = V(.735, .677, .033).normalize();
const across = V().crossVectors(upAxis, towards).normalize();
const vertical = V().crossVectors(towards, across);
const scale = 3000, range = 1.52, centerX = 729, centerY = 207;
const cameraPivot = V(-.01179603146, -.366419851, 1.177279368);
const apertureCenter = cameraPivot.clone().addScaledVector(towards, range);

function place(x, y, depth) {
  // Perspective-calibrated cross sections of the head, throat, shirt and coat.
  const d = depth * .001;
  return cameraPivot.clone().addScaledVector(towards, d)
    .addScaledVector(across, (x - centerX) * (1 - d / range) / scale)
    .addScaledVector(vertical, (centerY - y) * (1 - d / range) / scale);
}
export function portraitLens() {
  const focalPoint = place(897, 320, 83);
  const position = apertureCenter.clone().addScaledVector(across, .027).addScaledVector(vertical, .013);
  return [position.toArray(), focalPoint.toArray(), 13.94, .0105];
}

const faceSections = [
  // height, left/right outline, near profile, crown/cheek depth, far profile
  [-146, 646, 723, -3, 2, -4], [-139, 610, 755, -7, 18, -9], [-116, 544, 818, -17, 34, -13],
  [-83, 493, 866, -19, 52, -17], [-48, 449, 911, -22, 72, -23], [-24, 433, 959, -20, 79, -22], [0, 422, 1008, -18, 86, -21],
  [44, 407, 1074, -19, 97, -19], [85, 402, 1112, -21, 111, -16], [123, 398, 1127, -18, 114, -18],
  [180, 397, 1114, -22, 116, -24], [220, 398, 1127, -23, 112, -31], [266, 401, 1101, -25, 103, -30],
  [309, 409, 1073, -21, 97, -24], [348, 411, 1097, -21, 96, -20], [371, 415, 1062, -20, 91, -12],
  [384, 420, 1054, -23, 88, -10], [392, 421, 1002, -28, 86, -4], [400, 424, 972, -30, 86, 8],
  [430, 430, 967, -32, 85, 10], [449, 435, 964, -31, 82, 13], [468, 442, 956, -28, 78, 17],
  [480, 459, 948, -27, 75, 20], [492, 523, 938, -12, 75, 22], [513, 558, 921, 0, 75, 24],
  [541, 598, 901, 6, 72, 29], [555, 614, 894, 9, 71, 30], [582, 634, 876, 9, 66, 26],
  [608, 658, 850, 10, 63, 25], [631, 684, 829, 11, 63, 26], [652, 704, 816, 13, 60, 27],
  [665, 722, 804, 17, 54, 28], [674, 753, 786, 23, 43, 32], [677, 761, 775, 28, 37, 33],
];
const throat = [
  [217, 460, 736, -30, 21, -15], [300, 448, 787, -38, 42, -8], [372, 455, 798, -44, 34, -8],
  [427, 452, 795, -48, 35, -5], [484, 438, 787, -57, 40, -4], [505, 423, 777, -58, 43, -7],
  [549, 425, 760, -57, 47, -8], [591, 452, 743, -59, 50, -12], [632, 474, 728, -55, 51, -14],
  [661, 500, 715, -58, 54, -17], [686, 514, 697, -61, 59, -17], [720, 562, 684, -52, 61, -19],
  [755, 606, 658, -43, 56, -15], [780, 619, 653, -36, 32, -15],
];
const jacket = [
  [493, 419, 458, -47, -38, -48], [501, 407, 518, -44, -28, -49], [508, 378, 574, -33, -19, -45],
  [532, 359, 590, -30, 7, -41], [568, 322, 627, -16, 29, -42], [585, 297, 644, -4, 39, -40],
  [598, 246, 663, 3, 48, -43], [604, 205, 667, 5, 50, -42], [620, 112, 689, 11, 57, -39],
  [640, 68, 693, 16, 68, -35], [669, 23, 698, 19, 76, -30], [689, -6, 700, 18, 81, -27],
  [713, -27, 706, 15, 89, -19], [756, -49, 708, 8, 113, -22], [769, -56, 716, 5, 116, -23],
  [796, -72, 760, 5, 118, -24], [834, -84, 826, 6, 121, -37], [877, -87, 871, 9, 123, -58],
  [932, -91, 922, 11, 124, -69], [996, -88, 967, 12, 124, -79], [1080, 25, 945, 7, 93, -89],
  [1140, 191, 834, 5, 34, -99], [1190, 391, 732, 3, 24, -81],
];
function interpolate(rows, y) {
  let i = 0;
  while (i + 2 < rows.length && rows[i + 1][0] < y) ++i;
  const a = rows[i], b = rows[i + 1], p = rows[max(0, i - 1)], q = rows[min(rows.length - 1, i + 2)];
  const h = b[0] - a[0], s = (y - a[0]) / h;
  return a.map((v, k) => {
    const u = b[k], d0 = (b[k] - p[k]) / (b[0] - p[0]), d1 = (q[k] - a[k]) / (q[0] - a[0]);
    return v + (u - v) * s * s * (3 - 2 * s) + s * (1 - s) * h * ((1 - s) * d0 - s * d1);
  });
}
const bell = (x, y) => exp(-x * x - y * y);
function anatomy(x, y) {
  // Two orbital cavities, their upper lids and orbital rims, the nasal bridge,
  // alae, zygomatic arches, ear cartilage, lips and mental eminence.
  let h = 0;
  for (const [u, v, s] of [[813, 329, 1], [956, 383, .72]]) {
    const a = (x - u) / s, b = (y - v - .34 * (x - u)) / s;
    h -= 11 * bell(a / 59, b / 47);
    h += 4.7 * bell(a / 33, b / 18) + 6 * bell(a / 68, (b + 52) / 28);
    h += 1.2 * bell(a / 34, (b + 9 + a * a * .0027) / 4);
  }
  h += 15 * bell((x - 903 + (y - 358) * .21) / 36, (y - 392) / 84);
  h += 22 * bell((x - 890) / 42, (y - 456) / 38);
  h += 8 * bell((x - 842) / 27, (y - 456) / 19) - 2 * bell((x - 858) / 18, (y - 475) / 5);
  h += 6.8 * bell((x - 716) / 108, (y - 392) / 64) + 4 * bell((x - 955) / 51, (y - 446) / 67);
  h += 13 * bell((x - 483) / 42, (y - 283) / 85) - 5.5 * bell((x - 502) / 25, (y - 267) / 28);
  h += 5.5 * bell((x - 530) / 29, (y - 348) / 36) - 7 * bell((x - 600) / 91, (y - 445) / 79);
  h += 8 * bell((x - 819) / 74, (y - 537) / 66);
  const l = y - 547 - .275 * (x - 812);
  h += 4 * bell((x - 825) / 48, (l + 9) / 11) + 4.8 * bell((x - 821) / 42, (l - 16) / 13);
  h -= 2 * bell((x - 815) / 60, l / 4.5) + 6 * bell((x - 803) / 61, (l - 46) / 17);
  h += 12 * bell((x - 778) / 63, (y - 629) / 44);
  const hair = min(1, max(0, (223 - y - abs(x - 656) * .29 + max(0, 636 - x) * .92) / 38));
  h += hair * (2.7 * sin(x * .054 + y * .029) + 2.4 * cos(x * .025 - y * .083) + 1.43 * cos(x * .076 + y * .126));
  return h;
}
const smooth = (v) => v < 0 ? 0 : v > 1 ? 1 : v * v * (3 - 2 * v);
// Correspondence of jaw, nose tip, lashes, temples and crown across the two
// portrait lenses. Left and right values bound the sagittal silhouette.
const profile = [
  [-146, 523, 551], [-128, 498, 576], [-84, 469, 600],
  [-21, 445, 621], [66, 432, 648], [132, 423, 662],
  [203, 425, 674], [264, 425, 669], [311, 424, 657],
  [338, 424, 659], [364, 432, 662], [391, 442, 632],
  [407, 453, 623], [442, 469, 624], [463, 481, 626],
  [481, 493, 619], [505, 500, 604], [540, 507, 600],
  [566, 513, 595], [608, 525, 581], [642, 539, 572],
  [666, 549, 569], [677, 556, 563],
];
// The second portrait has one continuous UV chart across the occiput,
// jaw, throat, linen and lapels. Each row contains the optical height,
// measured horizontal limits of the model and the chart's left and right limits.
const crossSections = [
  [70, 514, 552, 523, 560], [80, 494, 567, 509, 577], [90, 470, 587, 496, 592],
  [100, 453, 604, 475, 602], [113, 441, 615, 455, 618], [127, 434, 629, 444, 633],
  [141, 430, 644, 435, 644], [155, 423, 654, 431, 653], [170, 420, 662, 428, 660],
  [190, 419, 669, 426, 669], [210, 420, 665, 425, 668], [229, 421, 659, 426, 658],
  [242, 422, 661, 426, 657], [251, 422, 650, 426, 651], [260, 425, 629, 427, 637],
  [270, 426, 633, 426, 620], [280, 421, 632, 420, 622], [290, 415, 617, 412, 625],
  [296, 404, 611, 403, 626], [300, 397, 607, 395, 621], [305, 393, 606, 391, 605],
  [310, 391, 605, 388, 602], [315, 388, 601, 385, 602], [320, 387, 597, 382, 594],
  [330, 389, 589, 373, 581], [340, 395, 583, 364, 575], [350, 390, 577, 357, 562],
  [359, 382, 559, 351, 498], [370, 373, 557, 344, 503], [380, 366, 578, 337, 512],
  [397, 356, 600, 329, 512], [412, 354, 597, 316, 514], [460, 326, 562, 298, 516],
  [535, 290, 533, 278, 503], [605, 263, 544, 269, 510],
];
const sideTarget = V(4.79, -1.072, 1.144);
const sideForward = cameraPivot.clone().sub(sideTarget).normalize();
const sideRight = V().crossVectors(sideForward, upAxis).normalize();
const sideUp = V().crossVectors(sideRight, sideForward);
const sideRange = cameraPivot.distanceTo(sideTarget);
const neckLine = [
  [220, 559], [290, 553], [316, 546], [324, 538], [333, 526], [344, 512],
  [352, 503], [360, 501], [367, 506], [373, 525], [381, 528], [398, 518],
  [417, 502], [460, 515], [495, 521], [605, 545],
];
function profileProject(p) {
  const d = p.clone().sub(cameraPivot), s = 1012 / (1 + d.dot(sideForward) / sideRange);
  return [524 + d.dot(sideRight) * s, 197 - d.dot(sideUp) * s];
}

// Fit the side silhouette by changing depth along each ray of the principal
// portrait camera. A second calibrated camera measures the contour error.
function registerDepth(p, part) {
  const [col, height] = profileProject(p);
  const bottom = part === 'head' ? 350 : 605;
  const row = max(70, min(bottom, height));
  const [, left, right, l, r] = interpolate(crossSections, row);
  let target = col + (l - left) * smooth((left + 48 - col) / 48);
  if (part === 'head') target += (r - right) * smooth((col - right + 56) / 56);
  const ray = apertureCenter.clone().sub(p);
  for (let pass = 0; pass < 4; pass++) {
    const [u, v] = profileProject(p);
    const y = max(70, min(bottom, v));
    const [, , , a, b] = interpolate(crossSections, y);
    const limit = part === 'head' ? b : interpolate(neckLine, max(220, y))[1];
    const behind = part === 'head' ? a : max(a, 349 - (y - 400) * .287);
    const desired = max(behind, min(target, limit));
    const d = p.clone().sub(cameraPivot);
    const scale = 1 + d.dot(sideForward) / sideRange;
    const denom = 1012 * ray.dot(sideRight) - (desired - 524) * ray.dot(sideForward) / sideRange;
    p.addScaledVector(ray, (desired - u) * scale / denom);
  }
  const [u, v] = profileProject(p);
  return [u, min(v, bottom)];
}

export function registerCollar(mesh, material) {
  const g = mesh.geometry, p = g.attributes.position;
  const coords = [], lateral = [];
  for (let i = 0; i < p.count; i++) {
    const v = V().fromBufferAttribute(p, i);
    lateral.push(...registerDepth(v, 'neck'));
    p.setXYZ(i, v.x, v.y, v.z);
    const d = v.clone().sub(cameraPivot), s = scale / (1 - d.dot(towards) / range);
    coords.push(centerX + s * d.dot(across), centerY - s * d.dot(vertical), 0);
  }
  g.computeVertexNormals();
  g.setAttribute('reference', new Float32BufferAttribute(coords, 3));
  g.setAttribute('lateral', new Float32BufferAttribute(lateral, 2));
  mesh.material = material;
}

function rings(rows, kind, rings, segments) {
  const p = [], uv = [], idx = [], side = [];
  const count = kind === 'head' ? 2 * segments : segments;
  const step = (rows.at(-1)[0] - rows[0][0]) / rings;
  for (let i = 0; i <= rings; i++) {
    const y = rows[0][0] + step * i;
    const [, lo, hi, left, peak, right] = interpolate(rows, y);
    const base = p.length;
    let minY = Infinity, maxY = -Infinity;
    for (let j = 0; j <= count; j++) {
      const a = (j / segments - .5) * PI, t = (sin(a) + 1) * .5;
      let x = lo + t * (hi - lo);
      const bulge = cos(a);
      let depth = left * (1 - t) + right * t + (peak - (left + right) * .5) * bulge;
      if (kind === 'head') {
        if (j <= segments) depth += anatomy(x, y) * min(1, bulge * 4);
        else depth = left * (1 - t) + right * t + bulge * (peak * .75 + 22) * smooth((y + 164) / 95) * smooth((677 - y) / 107);
        if (y < 400 && (y < 40 || x < 460 || x > 1000)) {
          x += sin(y * .22 + 7 * t) * 2.8 + sin(y * .08) * 3.7;
        }
      } else if (kind === 'collar') {
        depth += 22 * bell((x - 624) / 68, (y - 854) / 65) + 20 * bell((x - 759) / 37, (y - 853) / 71)
          + 14 * bell((x - 687) / 57, (y - 838) / 46) - 22 * bell((x - 381) / 204, (y - 647) / 118);
        depth += 3.1 * sin((x + y) * .034) * bell((x - 226) / 155, (y - 902) / 179);
        depth -= 66 * smooth((717 - y) / 156) * smooth((x - 432) / 104);
      }
      const k = p.length;
      const pt = place(x, y, depth);
      minY = min(minY, pt.y); maxY = max(maxY, pt.y);
      p.push(pt);
      uv.push(x, y, j <= segments ? depth : -999);
      if (i && j) idx.push(k - count - 2, k - 1, k, k - count - 2, k, k - count - 1);
    }
    if (kind === 'head') {
      const [, l, r] = interpolate(profile, y);
      for (let j = base; j < p.length; j++) {
        const pt = p[j], f = (pt.y - minY) / (maxY - minY), u = l + f * (r - l);
        // Retain the principal camera's rays when tightening the side profile.
        const adjust = cameraPivot.y + (u - 523) / 1020 - pt.y;
        pt.lerp(apertureCenter, .72 * adjust / (apertureCenter.y - pt.y));
        side.push(...registerDepth(pt, 'head'));
      }
    } else {
      for (let j = base; j < p.length; j++) {
        const pt = p[j];
        side.push(...registerDepth(pt, kind));
      }
    }
  }
  const geometry = new BufferGeometry().setFromPoints(p);
  geometry.setIndex(idx);
  geometry.setAttribute('reference', new Float32BufferAttribute(uv, 3));
  geometry.setAttribute('lateral', new Float32BufferAttribute(side, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function dress(actor, materials, group) {
  const headPos = V(...actor.bones.head.p).addScaledVector(V(...actor.bones.head.basis[1]), .101)
    .addScaledVector(V(...actor.bones.head.basis[2]), .004);
  const shift = headPos.sub(cameraPivot);
  const assemble = (shape, type) => {
    const m = new MeshBasicMaterial({ color: 0x56434c });
    materials.push(m);
    const piece = new Mesh(shape, m);
    piece.name = type;
    group.add(piece);
    return piece;
  };
  const face = assemble(rings(faceSections, 'head', 265, 224), 'head');
  face.position.copy(shift);
  const neck = assemble(rings(throat, 'neck', 54, 69), 'neck');
  assemble(rings(jacket, 'collar', 127, 132), 'dinner coat');
  const hair = assemble(flyaway(), 'hairline');
  hair.position.copy(shift);
  const formal = new MeshBasicMaterial({ color: 0x18141b });
  materials.push(formal);
  fitCostume(actor, formal, group);
  return { neck: neck.material, hair: hair.material };
}

// Short tapered fibres originate inside the hair mass. Each has an independent
// length, curl, elevation, falloff and terminal taper.
function flyaway() {
  const points = [], coords = [], index = [];
  function strand(x, y, z) {
    const p = place(x, y, z);
    registerDepth(p, 'head');
    points.push(p);
  }
  let seed = 91;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < 1310; i++) {
    const side = random() < .5 ? -1 : 1;
    const y0 = -127 + random() * (side < 0 ? 565 : 508);
    const extent = (22 + 81 * random()) * (random() < .5 ? -1 : 1);
    const distance = (.21 + random() ** 3) * 21, curl = 2 + random() * 7;
    const offset = 3 + random() * 13, thick = .089 + random() * .091;
    const shine = random() ** 3;
    let previous = null;
    for (let j = 0; j <= 18; j++) {
      const t = j / 18, tap = sin(PI * t), y = y0 + t * extent;
      if (y < -143 || y > (side < 0 ? 461 : 379)) break;
      const [, lo, hi, d1, , d2] = interpolate(faceSections, y);
      const x = (side < 0 ? lo : hi) + side * (distance * tap - offset + curl * sin(PI * t * 3 + i));
      const z = (side < 0 ? d1 : d2) + 17 + 8 * cos(t * PI + i);
      const a = points.length;
      const w = thick * (.05 + tap ** .4);
      const angle = previous ? Math.atan2(y - previous.y, x - previous.x) : .5 * PI;
      for (const sign of [-1, 1]) {
        strand(x + sign * w * sin(angle), y - sign * w * cos(angle), z);
        coords.push(shine, .5 + .5 * sin(t * 2 * PI + i), 0);
      }
      if (j > 0) index.push(a - 2, a, a + 1, a - 2, a + 1, a - 1);
      previous = { x, y };
    }
  }
  // Flyaways crossing the parting follow the arch of the skull.
  for (let k = 0; k < 365; k++) {
    const mid = 666 + (random() - .5) * 351;
    const extent = 38 + random() * 112, lift = 3 + random() ** 2 * 21;
    const width = .058 + .112 * random(), color = random() ** 2, offset = 3 + random() * 19;
    for (let i = 0; i <= 26; i++) {
      const f = i / 26, x = mid + (f - .5) * extent;
      const y = -146 + .00185 * (x - 667) ** 2 + offset - lift * sin(f * PI) + 4 * sin(5.4 * f + k);
      const h = 9 + sin(k + f) * 8;
      const j = points.length;
      for (const s of [-1, 1]) {
        strand(x, y + s * width * sin(f * PI) ** .4, h); coords.push(color, .5 + .5 * cos(k + f * 3), 1);
      }
      if (i > 0) index.push(j - 2, j, j + 1, j - 2, j + 1, j - 1);
    }
  }
  const g = new BufferGeometry().setFromPoints(points);
  g.setAttribute('reference', new Float32BufferAttribute(coords, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function fitCostume(actor, material, group, moving = false) {
  const pos = key => V(...actor.bones[key].p);
  const X = V(1, 0, 0), c = pos('chest');
  function tailor(rows, n, measure) {
    const mesh = [], uv = [], ix = [], front = [];
    const project = p => {
      const delta = p.clone().sub(cameraPivot), scaleAtPoint = scale / (1 - delta.dot(towards) / range);
      return [centerX + delta.dot(across) * scaleAtPoint, centerY - delta.dot(vertical) * scaleAtPoint];
    };
    for (let j = 0; j <= rows; j++) {
      const frame = measure(j / rows);
      for (let k = 0; k < n; k++) {
        const a = 2 * PI * k / n;
        const [p, u, v, sleeve = 0] = frame(cos(a), sin(a), a);
        const i = mesh.length;
        // Fit the far shoulder under the lapel as seen from the second camera.
        if (p.z > .766) {
          const [x, y] = project(p);
          const collar = x < 706 ? 766 + (x - 706) * 3.63 : 766 + (x - 706) * .84;
          // The lapel easement is for the shoulder only. A moving left
          // wrist may rise in front of the collar in the portrait view.
          const shoulderFit = moving ? (1 - smooth((sleeve - .115) / .215)) * smooth((p.z - .766) / .125) : 1;
          const move = max(0, collar - y) * smooth((x - 579) / 103) * shoulderFit / scale;
          p.z -= .852 * move;
          p.y -= .405 * move;
        }
        front.push(...project(p));
        const [sx, sy] = profileProject(p);
        const shoulder = smooth((p.z - .796) / .122);
        mesh.push(p);
        uv.push(u + (sx - u) * shoulder, v + (sy - v) * shoulder, 1 + sleeve);
        if (j) {
          const t = i + (k + 1 === n ? 1 - n : 1);
          ix.push(i - n, t - n, t, t, i, i - n);
        }
      }
    }
    const g = new BufferGeometry().setFromPoints(mesh);
    g.setAttribute('reference', new Float32BufferAttribute(uv, 3));
    g.setAttribute('lateral', new Float32BufferAttribute(front, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    group.add(new Mesh(g, material));
  }
  // Cross sections of the back, chest and coat tails. The taper is measured in
  // the side texture. The centre follows the concert's current chest bone.
  const body = [
    [.453, 170, 462, .134, 874], [.478, 196, 479, .161, 857], [.514, 236, 498, .169, 827],
    [.562, 251, 511, .167, 781], [.645, 265, 530, .154, 711], [.735, 272, 548, .155, 622],
    [.805, 274, 557, .161, 548], [.88, 292, 532, .18, 473], [.947, 323, 515, .186, 402],
    [.993, 356, 486, .165, 357], [1.022, 392, 477, .12, 316], [1.041, 403, 452, .056, 292],
  ];
  tailor(100, 96, t => {
    const [z, l, r, w, v] = interpolate(body, .453 + .588 * t);
    return (a, b, u) => {
      const ripple = .003 * cos(9 * u + t * 8) + .002 * cos(14 * u - t * 7) + .0031 * cos(32 * t + 4 * a) * (1 - t);
      const col = l + (r - l) * (.5 + b * .5);
      const back = (.019 + .016 * smooth(-b)) * smooth((t - .536) / .263);
      const x = c.x + a * (w + ripple), y = c.y + .012 + (col - 428) / 970 + ripple * b - back;
      return [V(x, y, z + .042 * max(0, b) * max(0, 1 - t * 6)), col, v];
    };
  });
  for (const side of ['L', 'R']) {
    const upper = pos('upper' + side), elbow = pos('fore' + side), wrist = pos('hand' + side);
    const s = side === 'L' ? -1 : 1;
    const arrive = elbow.clone().sub(upper).normalize(), depart = wrist.clone().sub(elbow).normalize();
    const corner = elbow.clone().addScaledVector(arrive, -.029).addScaledVector(depart, .031);
    const sections = [
      [0, upper.clone().add(V(0, 0, .045)), .006, 390, 368, 4],
      [.05, upper.clone().add(V(.006 * s, 0, .03)), .038, 391, 380, 35],
      [.13, upper.clone().add(V(.014 * s, .002, -.012)), .071, 391, 423, 60],
      [.3, upper.clone().lerp(elbow, .46).add(V(.015 * s, -.012, 0)), .063, 426, 502, 62],
      [.408, elbow.clone().addScaledVector(arrive, -.073).add(V(s * .012, -.013, 0)), .056, 450, 574, 56],
      [.49, corner, .063, 485, 618, 58],
      [.59, elbow.clone().addScaledVector(depart, .069), .055, 547, 631, 49],
      [.78, elbow.clone().lerp(wrist, .64), .047, 615, 642, 45],
      [.96, wrist.clone().addScaledVector(depart, -.019), .043, 689, 658, 42],
      [.98, wrist.clone().addScaledVector(depart, -.015), .043, 693, 658, 42],
      [1, wrist.clone().addScaledVector(depart, -.0145), .037, 695, 658, 38],
    ].map(([t, v, ...params]) => [t, ...v.toArray(), ...params]);
    tailor(104, 62, t => {
      const [, x, y, z, r, px, py, breadth] = interpolate(sections, t);
      const before = interpolate(sections, max(0, t - .001)), after = interpolate(sections, min(1, t + .001));
      const tangent = V(...after.slice(1, 4)).sub(V(...before.slice(1, 4))).normalize();
      const toward = V().crossVectors(X, tangent).normalize();
      const sideAxis = V().crossVectors(tangent, toward).normalize();
      const dx = after[5] - before[5], dy = after[6] - before[6], len = Math.hypot(dx, dy);
      return (a, b, u) => {
        const bend = bell((t - .492) / .136, 0), wrinkle = .0038 * bend * (sin(t * 144 + 4 * cos(u)) + sin(t * 72 + 2 * u));
        const dr = wrinkle + .0026 * sin(t * 24 + 7 * u) * sin(PI * t);
        // Ease the sleeve head into the back of the armhole. Let the
        // undersleeve follow the elbow without pulling the linen forward.
        const ease = .042 * (1 - smooth((t - .205) / .27));
        const v = V(x, y - ease, z).addScaledVector(sideAxis, (r + dr) * a)
          .addScaledVector(toward, (r * .95 + dr) * b);
        return [v, px + b * breadth * dy / len, py - b * breadth * dx / len, t];
      };
    });
    const hip = pos('thigh' + side), knee = pos('shin' + side);
    const dir = knee.clone().sub(hip).normalize();
    const up = V().crossVectors(X, dir).normalize();
    const shape = [
      [0, -.038, .047, 320, 849], [.11, .012, .09, 379, 842], [.41, .2, .088, 532, 837],
      [.72, .35, .086, 620, 839], [.88, .425, .085, 694, 852], [.945, .478, .068, 730, 846],
      [.985, .507, .036, 748, 844], [1, .517, .0001, 754, 846],
    ];
    tailor(65, 56, t => {
      const [, v, r, u, y] = interpolate(shape, t);
      return (a, b, phi) => {
        const r1 = r + (.0034 * sin(phi * 5 + 3 * t) + .003 * cos(7 * phi + 22 * t)) * sin(t * PI);
        const p = hip.clone().addScaledVector(dir, v * hip.distanceTo(knee) / .433)
          .addScaledVector(X, a * r1).addScaledVector(up, b * r1);
        p.z = max(p.z, .458);
        return [p, u, y - b * .86 * r * 920];
      };
    });
  }
}
