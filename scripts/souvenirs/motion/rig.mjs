// Local performance variant of the five-camera still stage. Material
// coordinates stay on the bind mesh as the player moves through the light.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from 'three';
import { withPerformance } from '../pose.mjs';
import { geometry, pedalScene, measurePedals } from '../layout.mjs';
import { fitCostume } from '../actor.mjs';
import { encodeScene, materials } from '../frames.mjs';
import { baseTime, scoreAt, frames } from './timeline.mjs';
import { number, wristFilter } from './playing.mjs';

const vec = p => new T.Vector3(...p);
const matrix = () => new T.Matrix4();
const { sin, cos, exp, abs, hypot, PI, min, max } = Math;
const smooth = (v, a, b) => T.MathUtils.smoothstep(v, a, b);
const normal = (...v) => new T.Vector3(...v).normalize();
const typed = (T, ...a) => Buffer.from(new T(a).buffer);
const fixed = m => matrix().makeBasis(...m.basis.map(vec)).setPosition(vec(m.p));
const change = (base, now) => fixed(now).multiply(fixed(base).invert());
const armKernel = wristFilter();

// Use a fingertip's actual triangle, not the nearest joint or fingernail
// vertex. The nail beds follow the dorsal skin even during thumb opposition.
function bindNails(objects, hand) {
  const { position: p } = hand.geometry.attributes, faces = hand.geometry.index.array;
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const point = new T.Vector3(), hit = new T.Vector3(), bary = new T.Vector3();
  const links = [];
  for (const nail of objects.filter(o => o.name.startsWith('nail'))) {
    const verts = nail.geometry.attributes.position;
    const n = vec(nail.userData.tip.basis[2]);
    const ray = new T.Ray(new T.Vector3(), n.clone().negate());
    const target = nail.geometry.clone(), dst = target.attributes.position;
    const bindings = [];
    const pad = Number(nail.name.endsWith('R')) * 5 + Number(nail.name.match(/f(\d)/)?.[1] || 0);
    const relevant = [];
    for (let i = 0; i < faces.length; i += 3) {
      const finger = hand.geometry.userData.pads[i / 3];
      if (finger === pad || (finger === -1 && a.fromBufferAttribute(p, faces[i]).distanceToSquared(vec(nail.userData.tip.p)) < .03 ** 2)) relevant.push(i);
    }
    for (let j = 0; j < verts.count; j++) {
      point.fromBufferAttribute(verts, j);
      ray.origin.copy(point).addScaledVector(n, .00006);
      let best = .001, found;
      for (const i of relevant) {
        const x = faces[i], y = faces[i + 1], z = faces[i + 2];
        a.fromBufferAttribute(p, x); b.fromBufferAttribute(p, y); c.fromBufferAttribute(p, z);
        if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
        const gap = point.distanceTo(hit);
        if (gap > best) continue;
        best = gap;
        T.Triangle.getBarycoord(hit, a, b, c, bary);
        const sign = T.Triangle.getNormal(a, b, c, new T.Vector3()).dot(n) < 0 ? -1 : 1;
        found = { x, y, z, w: bary.clone(), height: sign * gap };
      }
      if (!found) throw Error('Nail is not attached: ' + nail.name + ' ' + j);
      bindings.push(found);
    }
    links.push({ nail, target, dst, bindings });
  }
  return (skin, send) => {
    for (const { nail, target, dst, bindings } of links) {
      for (let j = 0; j < bindings.length; j++) {
        const { x, y, z, w, height } = bindings[j];
        a.fromBufferAttribute(skin, x); b.fromBufferAttribute(skin, y); c.fromBufferAttribute(skin, z);
        T.Triangle.getNormal(a, b, c, point);
        point.multiplyScalar(height).addScaledVector(a, w.x).addScaledVector(b, w.y).addScaledVector(c, w.z);
        dst.setXYZ(j, point.x, point.y, point.z);
      }
      target.computeVertexNormals();
      send(nail, target);
    }
  };
}

function wristFrame(pose, side) {
  const wrist = vec(pose.bones['hand' + side].p);
  const forward = wrist.clone().sub(vec(pose.bones['fore' + side].p)).normalize();
  const back = normal(0, 0, 1).addScaledVector(forward, -forward.z).normalize();
  const across = new T.Vector3().crossVectors(forward, back);
  return matrix().makeBasis(across, forward, back).setPosition(wrist);
}

// Use a short zero-phase filter for upper body inertia. Do not shift the score
// clock, pedal or any of the exact key depths at shutter centre.
function smoothRig(poses, i) {
  const current = poses[i], bones = { ...current.bones };
  const from = (k) => poses[min(poses.length - 1, max(0, i + k))];
  for (const name of ['chest', 'neck', 'head', 'upperL', 'upperR', 'handL', 'handR', 'foreL', 'foreR']) {
    const body = name === 'head' || name === 'neck' || name === 'chest';
    const filt = body ? [.04, .095, .22, .29, .22, .095, .04] : armKernel;
    const p = new T.Vector3();
    const q = new T.Quaternion(0, 0, 0, 0);
    const pivot = new T.Quaternion().setFromRotationMatrix(fixed(current.bones[name]));
    for (let j = 0; j < filt.length; j++) {
      const bone = from(j - (filt.length >> 1)).bones[name];
      p.addScaledVector(vec(bone.p), filt[j]);
      const x = new T.Quaternion().setFromRotationMatrix(fixed(bone));
      const w = filt[j] * (x.dot(pivot) < 0 ? -1 : 1);
      q.set(q.x + x.x * w, q.y + x.y * w, q.z + x.z * w, q.w + x.w * w);
    }
    q.normalize();
    const t = current.scoreTime;
    if (body || name.startsWith('upper')) {
      const elapsed = t - baseTime;
      const amplitude = .0016 * sin(elapsed * 1.62) + .00115 * (current.face.breath - .61);
      p.z += amplitude * (name === 'chest' ? .55 : 1);
      p.y += .00085 * sin(elapsed * 1.41);
      if (name === 'head') {
        // A small inclination follows each wrist arrival and recovers slowly.
        const dips = [[65.44, .027], [67.48, .044], [68.80, -.033], [70.27, .013],
        [71.64, .037], [73.48, -.017], [74.53, .04], [76.53, -.022], [77.53, .036], [79.63, -.033]];
        const tilt = dips.reduce((v, [beat, strength]) => v + strength * exp(-(((t - beat) / (t < beat ? .24 : .47)) ** 2)), 0);
        const inclination = new T.Quaternion().setFromEuler(new T.Euler(
          -tilt + .015 * sin(elapsed * 1.53), .009 * sin(elapsed * 1.96), .018 * sin(elapsed * 1.66), 'ZXY'));
        q.premultiply(inclination);
      }
    }
    bones[name] = { p: p.toArray(), basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(b => vec(b).applyQuaternion(q).toArray()) };
  }
  return { ...current, bones };
}

function bindPortrait(head) {
  const g = head.geometry, moved = g.clone();
  const { position, reference } = g.attributes, output = moved.attributes.position;
  const normal = vec([.735, .677, .033]).normalize(), vertical = vec([0, 0, 1]).addScaledVector(normal, -normal.z).normalize();
  const bell = (x, y) => exp(-x * x - y * y);
  const controls = [];
  for (let i = 0; i < position.count; i++) {
    const x = reference.getX(i), y = reference.getY(i);
    if (reference.getZ(i) < -400 || y < 145 || x < 560) continue;
    const eye1 = bell((x - 819) / 66, (y - 322 - .34 * (x - 819)) / 20);
    const eye2 = bell((x - 957) / 41, (y - 379 - .34 * (x - 957)) / 18);
    const brow = bell((x - 825) / 79, (y - 269) / 32) + bell((x - 965) / 52, (y - 324) / 29);
    const jaw = smooth(y, 506, 656) * smooth(x, 581, 752);
    const lip = bell((x - 818) / 54, (y - 560 - .26 * (x - 812)) / 19);
    const cheek = bell((x - 724) / 67, (y - 403) / 60);
    const nose = bell((x - 856) / 35, (y - 455) / 26);
    if (eye1 + eye2 + brow + jaw + lip + cheek + nose < .0002) continue;
    controls.push({ i, anchor: new T.Vector3().fromBufferAttribute(position, i), lids: eye1 + .8 * eye2, brow, jaw, lip, cheek, nose });
  }
  const v = new T.Vector3();
  return ({ face, scoreTime: t }) => {
    const breath = face.breath - .61, release = face.release - .62, effort = face.effort;
    const exhale = sin((t - baseTime) * 1.53);
    for (const { i, anchor, lids, brow, jaw, lip, cheek, nose } of controls) {
      const down = .00118 * face.blink * lids + .0013 * (effort + face.blink * .27) * brow +
        (.0017 * breath + .00077 * exhale) * jaw + (.00037 * exhale + .00071 * breath) * lip - .00079 * release * cheek;
      const forward = .00043 * face.blink * lids + .00037 * effort * brow + .00044 * breath * nose +
        .00041 * exhale * lip + .00045 * release * cheek;
      v.copy(anchor).addScaledVector(vertical, -down).addScaledVector(normal, forward);
      output.setXYZ(i, v.x, v.y, v.z);
    }
    moved.computeVertexNormals();
    return moved;
  };
}

function retarget(g, fn) {
  const copy = g.clone(), p = copy.attributes.position, v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    fn(v, i);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  copy.computeVertexNormals();
  return copy;
}

const leaves = obj => {
  const meshes = [];
  obj.traverse(child => { if (child.isMesh) meshes.push(child); });
  return meshes;
};

function rig(stage, base) {
  const { scene, materials: palette } = stage;
  const byName = name => scene.getObjectByName(name);
  const objects = leaves(scene);
  const ids = new Map(objects.map((mesh, i) => [mesh, i]));
  const hand = byName('playing hands'), skin = hand.geometry.clone();
  const setNails = bindNails(objects, hand);
  const head = byName('head'), expression = bindPortrait(head);
  const cuffs = objects.filter(o => o.userData.wrist && !o.name.startsWith('nail'));
  const suit = objects.filter(o => o.material === palette[18]);
  const neckParts = objects.filter(o => o.material === palette[15]);
  const onDamper = o => o.userData.shoe === 'R' || o.name === 'pedal1';
  const baselineFoot = objects.filter(onDamper);
  const fiber = byName('wrist hair');
  const anchors = fiber.geometry.attributes.position;
  const wristOf = [];
  for (let i = 0; i < anchors.count; i += 12) {
    const root = new T.Vector3().fromBufferAttribute(anchors, i);
    wristOf.push(root.distanceTo(vec(base.bones.handL.p)) < root.distanceTo(vec(base.bones.handR.p)) ? 'L' : 'R');
  }
  const acc = vec([0, 0, 0]);
  const pedalCache = new Map();
  return function capture(pose, palm) {
    const { scoreTime, face, pedal } = pose;
    const chunks = [], sent = new Set();
    function send(mesh, g = mesh.geometry, M = null) {
      if (sent.has(mesh) || !ids.has(mesh)) throw Error('Bad mesh binding: ' + mesh?.name);
      sent.add(mesh);
      const { position: p, normal: n } = g.attributes;
      if (p.count !== mesh.geometry.attributes.position.count) throw Error('Changing mesh topology: ' + mesh.name);
      const out = new Float32Array(p.count * 6);
      const N = M ? new T.Matrix3().getNormalMatrix(M) : null;
      for (let i = 0; i < p.count; i++) {
        acc.fromBufferAttribute(p, i);
        if (M) acc.applyMatrix4(M);
        acc.toArray(out, 6 * i);
        acc.fromBufferAttribute(n, i);
        if (N) acc.applyMatrix3(N).normalize();
        acc.toArray(out, 6 * i + 3);
      }
      chunks.push(typed(Uint32Array, ids.get(mesh), p.count), Buffer.from(out.buffer));
    }
    // Rotate each of the two independently bevelled parts of a key about
    // the action. The felt damper follows the larger of key and pedal travel.
    for (const key of pose.keys) {
      const midi = key.midi, initial = base.keys[midi - 21], length = pose.keyboard.length;
      if (key.depth !== initial.depth) {
        const angle = Math.atan2(key.back - key.front, length);
        for (const isStem of [false, true]) {
          const mesh = byName((isStem ? 'stem' : 'key') + midi);
          const tr = mesh.position.clone();
          if (key.black) tr.z = key.front + (isStem ? -.026 + length * .73 * Math.tan(angle) : 0);
          else tr.z = key.front - (isStem ? .00255 + .0214 - .00031 : .00255 - .00042) / Math.cos(angle);
          send(mesh, mesh.geometry, matrix().makeRotationX(angle).setPosition(tr));
        }
      }
      if (midi < 87) {
        const shift = .0085 * (max(key.depth, pedal) - max(initial.depth, base.pedal));
        if (!shift) continue;
        const damper = byName('damper' + midi);
        const m = damper.matrixWorld.clone().multiply(matrix().makeTranslation(0, 0, shift));
        for (const part of damper.children) send(part, part.geometry, m.clone().multiply(part.matrix));
      }
    }
    let foot;
    if (pedal !== base.pedal) {
      let kit = pedalCache.get(pedal);
      if (!kit) {
        const system = pedalScene(pose), measured = measurePedals(system);
        kit = {
          objects: leaves(system).filter(onDamper), gap: measured.levers.R[2] * 1000,
          left: measured.soles.L * 1000, heel: measured.heels.R * 1000
        };
        if (kit.objects.length !== baselineFoot.length) throw Error('Shoe binding changed');
        if (abs(kit.gap) > .01 || abs(kit.heel) > .003 || abs(kit.left) > .003) throw Error('Pedal contact lost');
        if (pedal === 0) pedalCache.set(pedal, kit);
      }
      foot = { gap: kit.gap, left: kit.left, heel: kit.heel };
      for (let j = 0; j < kit.objects.length; j++) {
        const obj = kit.objects[j];
        send(baselineFoot[j], obj.geometry, obj.matrixWorld);
      }
    }
    const skull = change(base.bones.head, pose.bones.head);
    const throat = change(base.bones.neck, pose.bones.neck);
    send(head, expression(pose), skull.clone().multiply(head.matrixWorld));
    const hair = byName('hairline');
    send(hair, hair.geometry, skull.clone().multiply(hair.matrixWorld));
    const temp = new T.Vector3();
    for (const mesh of neckParts) {
      send(mesh, retarget(mesh.geometry, v => {
        const f = .86 * smooth(v.z, 1.04, 1.152);
        temp.copy(v).applyMatrix4(skull);
        v.applyMatrix4(throat).lerp(temp, f);
      }));
    }
    const collar = byName('dinner coat');
    send(collar, collar.geometry, throat);
    const coat = new T.Group();
    fitCostume(pose, palette[18], coat, true);
    for (let i = 0; i < suit.length; i++) {
      const g = coat.children[i].geometry;
      if (i === 0) {
        send(suit[i], retarget(g, v => {
          const t = smooth(v.z, .73, 1.04);
          temp.copy(v).sub(vec(pose.bones.chest.p)).add(vec(base.bones.chest.p)).applyMatrix4(throat);
          v.lerp(temp, t);
        }));
      } else send(suit[i], g);
    }
    skin.attributes.position.array.set(palm);
    skin.computeVertexNormals();
    send(hand, skin);
    setNails(skin.attributes.position, send);
    const wrists = {};
    for (const side of ['L', 'R']) {
      const m = wristFrame(pose, side).multiply(wristFrame(base, side).invert());
      for (const cuff of cuffs) if (cuff.userData.wrist === side) send(cuff, cuff.geometry, m.clone().multiply(cuff.matrixWorld));
      wrists[side] = change(base.bones['hand' + side], pose.bones['hand' + side]);
    }
    send(fiber, retarget(fiber.geometry, (v, i) => v.applyMatrix4(wrists[wristOf[Math.floor(i / 12)]])));
    return {
      foot, buffer: Buffer.concat([
        typed(Float32Array, scoreTime, face.blink, face.effort, face.release, face.breath, face.look, pedal, 0),
        typed(Uint32Array, sent.size), ...chunks,
      ])
    };
  };
}

export async function animate(folder, destination, selection, source = 'gesture') {
  await mkdir(destination, { recursive: true });
  await withPerformance(async sample => {
    const base = sample(baseTime);
    const stage = geometry(base);
    const textureData = await Promise.all(materials.map(id => readFile(new URL('../textures/' + id + '.png', import.meta.url))));
    const scene = encodeScene(stage.scene, stage.materials, textureData);
    const engine = rig(stage, base);
    const filename = join(destination, 'stage.bin');
    try { await writeFile(filename, scene, { flag: 'wx' }); }
    catch (e) { if (e.code !== 'EEXIST' || !(await readFile(filename)).equals(scene)) throw e; }
    const poses = Array.from({ length: frames }, (_, i) => {
      const { hands, ...pose } = sample(scoreAt(i)); return pose;
    });
    const elapsed = Date.now();
    const report = [];
    for (const i of selection) {
      const pose = smoothRig(poses, i);
      const data = await readFile(join(folder, source, number(i) + '.bin'));
      const { buffer, foot } = engine(pose, new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4));
      const path = join(destination, number(i) + '.bin');
      await writeFile(path, buffer, { flag: 'wx' });
      report.push({
        i, time: pose.scoreTime, bar: pose.bar, notes: pose.held.map(n => n.midi),
        keys: pose.keys.filter(n => n.depth > 0).map(n => [n.midi, n.depth]), pedal: pose.pedal, foot
      });
      if (i % 15 === 0 || selection.length < 25) console.log('Geometry', i, buffer.length, ((Date.now() - elapsed) * .001).toFixed(2));
    }
    await writeFile(join(destination, 'measures-' + number(selection[0]) + '.json'), JSON.stringify(report), { flag: 'wx' });
  });
}
if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const [folder, dir, range, source] = process.argv.slice(2);
  const items = range.split(',').flatMap(interval => {
    const [a, b] = interval.split('-').map(Number);
    if (!(a >= 0 && a < frames) || b != null && !(a <= b && b < frames)) throw Error('Bad frame number');
    return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
  });
  await animate(folder, dir, items, source);
}
