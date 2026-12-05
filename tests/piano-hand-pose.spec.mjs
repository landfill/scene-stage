import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { MathUtils, Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { BW, WW, KEY_TOP, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { fingertipPads } from './piano-pads.mjs';
import { fingerWidth, thumbOpening, webWidths } from './piano-hand-outline.mjs';

const pieces = ['window-light', 'sunlight-in-the-fold', 'la-lampe', 'evening-chorale', 'slow-afternoon-waltz', 'la-rue-des-souvenirs'];
const distal = [0.016, 0.021, 0.022, 0.021, 0.019];
const spread = [0, 0.40, 0.30, 0.36, 0.50];
const rad = Math.PI / 180;
const direction = (bone, column = 1) => new Vector3().setFromMatrixColumn(bone.matrixWorld, column).normalize();
const position = (bone) => new Vector3().setFromMatrixPosition(bone.matrixWorld);

const blackCenters = Array.from({ length: 88 }, (_, i) => 21 + i).filter(isBlack).map(keyX);

// 내려가지 않은 건반의 윗면에서 검사한다. 손끝보다 3cm 이내의 검은건반만
// 마지막 마디의 살이나 손톱이 닿을 수 있다.
function clearsKeys(pad, tip, point) {
  const near = blackCenters.filter(x => Math.abs(x - tip.x) < 0.030);
  for (const vertex of pad.vertices) {
    point.copy(vertex).applyMatrix4(pad.bone.matrixWorld);
    if (point.z > 0 || point.z < -0.15 || point.y > KEY_TOP + 0.018) continue;
    if (point.y <= KEY_TOP) return false;
    if (point.z <= -0.061 && near.some(x => Math.abs(x - point.x) <= BW * 0.41)) return false;
  }
  return true;
}

function readHand(root, label) {
  const bone = (name) => root.getObjectByName(name + label);
  return {
    label, side: label === 'R' ? 1 : -1, wrist: bone('hand'), forearm: bone('fore'),
    digits: distal.map((_, i) => [0, 1, 2].map(j => bone(i ? `f${i}${j}` : `t${j}`))),
  };
}

for (const [index, slug] of pieces.entries()) {
  test(`CH ${10 + index} 양손의 실제 관절과 손끝 순서가 곡 전체에서 해부학 범위 안에 든다`, () => {
    const raw = JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url)));
    const piece = readPiece(raw), materials = new Materials();
    const man = new Pianist(STAGING[slug].look, materials, piece, false);
    man.root.position.set(-0.03, 0, 0.44);
    const hands = ['L', 'R'].map(s => readHand(man.root, s));
    man.root.updateMatrixWorld(true);
    for (const hand of hands) {
      const [mcp, pip, dip] = hand.digits[2].map(position);
      const fingerLength = mcp.distanceTo(pip) + pip.distanceTo(dip) + distal[2];
      const palmLength = position(hand.wrist).distanceTo(mcp);
      assert.ok(fingerLength / palmLength >= 0.8 && fingerLength / palmLength <= 0.9);
    }
    const pads = fingertipPads(man, Infinity), point = new Vector3();
    const lastNote = Math.max(...piece.notes.map(n => n.t + n.d));
    const lead = 3.2, tail = 5.5, dt = 1 / 60;
    const lastFrame = Math.ceil((lead + piece.length + tail) / dt);
    const restingNotes = hands.map((_, h) => distal.map((_, f) => piece.notes.filter(n => n.hand === h && n.finger === f)));
    const thumbs = hands.map(({ label }) => {
      const pad = pads.get('t2' + label);
      return { ...pad, cap: pad.vertices.reduce((a, b) => a.y > b.y ? a : b) };
    });
    const railTop = KEY_TOP - 0.030 + 0.040 / 2;
    let railFrames = 0, minClearance = Infinity;
    let firstViolation, violations = 0, resting = 0;
    let t, digit, label;
    function check(what, value, min, max) {
      if (Number.isFinite(value) && value >= min - 1e-7 && value <= max + 1e-7) return;
      violations++;
      firstViolation ??= `${t.toFixed(4)}초 ${label} ${digit}번 ${what} = ${value} (허용 ${min}~${max})`;
    }

    try {
      for (let frame = 0; frame <= lastFrame; frame++) {
        t = Math.min(frame * dt - lead, piece.length + tail);
        const rest = Math.max(1 - MathUtils.smoothstep(t, -1.6, -0.25), MathUtils.smoothstep(t, lastNote + 1, lastNote + 2.8));
        man.update(t, dt, rest, 0);
        man.root.updateMatrixWorld(true);
        let belowRail = false;
        for (const [h, hand] of hands.entries()) {
          const pad = thumbs[h];
          for (const v of pad.vertices) {
            point.copy(v).applyMatrix4(pad.bone.matrixWorld);
            // 엄지 끝은 전 구간에서 레일보다 높아야 하고, 그 주위 살과 손톱도
            // 레일의 실제 깊이(중심 12mm, 두께 20mm) 위에서는 닿지 않아야 한다.
            if (v !== pad.cap && (point.z < 0.002 || point.z > 0.022)) continue;
            minClearance = Math.min(minClearance, point.y - railTop);
            if (point.y < railTop) belowRail = true;
          }
          label = hand.label;
          digit = 0;
          const f = direction(hand.wrist), up = direction(hand.wrist, 2), lateral = direction(hand.wrist, 0);
          const fore = direction(hand.forearm);
          check('손목 편위', Math.atan2(fore.dot(lateral), fore.dot(f)) / rad, -20, 20);
          check('손목 굽힘', Math.asin(fore.dot(up)) / rad, -32, 32);
          check('손등 기울기', Math.atan2(lateral.y, up.y) / rad, -12, 12);
          let previousTip = -Infinity, previousLocal = -Infinity;
          const previousJoint = [-Infinity, -Infinity];
          const quiet = restingNotes[h].every(notes => !notes.some(n => t >= n.t - 0.16 && t <= n.up + 0.12));
          let previousYaw = 0;
          for (const [i, bones] of hand.digits.entries()) {
            digit = i + 1;
            const [proximal, middle, end] = bones.map(bone => direction(bone));
            const yaw = Math.atan2(proximal.dot(lateral), proximal.dot(f));
            if (quiet && i >= 2) check('쉬는 이웃 손가락 축 각도', hand.side * (yaw - previousYaw) / rad, 3, 8);
            previousYaw = yaw;
            const plane = f.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(lateral, Math.sin(yaw));
            // 회전축 부호까지 재야 위로 꺾인 마디가 양의 굽힘으로 집계되지 않는다.
            const axis = plane.clone().cross(up);
            const bend = (a, b) => Math.atan2(b.clone().cross(a).dot(axis), a.dot(b)) / rad;
            const mcp = bend(plane, proximal), pip = bend(proximal, middle), dip = bend(middle, end);
            check('가로 벌림', yaw * hand.side / rad, i ? -spread[i] / rad : -59, i ? spread[i] / rad : -4);
            check('뿌리 굽힘', mcp, i ? -15 : -12, i ? 90 : 50);
            check('중간 굽힘', pip, 0, i ? 105 : 55);
            check('끝 굽힘', dip, 0, i ? 80 : 50);
            const tip = position(bones[2]).addScaledVector(end, distal[i]);
            if (!restingNotes[h][i].some(n => t >= n.t - 0.16 && t <= n.up + 0.12)) {
              check('쉬는 뿌리 굽힘', mcp, i ? 0 : -10, 30);
              check('쉬는 중간 굽힘', pip, i ? 40 : 20, i ? 60 : 40);
              check('쉬는 끝 굽힘', dip, 15, i ? 30 : 35);
              if (rest === 0 && !clearsKeys(pads.get(bones[2].name), tip, point)) {
                violations++;
                firstViolation ??= `${t.toFixed(4)}초 ${label} ${digit}번 쉬는 손끝이 건반 윗면을 통과함`;
              }
              resting++;
            }
            const x = hand.side * tip.x, local = hand.side * tip.dot(lateral);
            if (i) {
              check('건반 축에서 손끝 간격(m)', x - previousTip, 0.015, 0.22);
              check('손바닥 축에서 손끝 간격(m)', local - previousLocal, 0.001, 0.22);
            }
            previousTip = x;
            previousLocal = local;
            for (let j = 0; j < 2; j++) {
              const knuckleX = position(bones[j + 1]).x * hand.side;
              if (i) check('중간·끝마디 좌우 순서(m)', knuckleX - previousJoint[j], 0.00001, 0.22);
              previousJoint[j] = knuckleX;
            }
          }
        }
        if (belowRail) railFrames++;
      }
    } finally {
      man.dispose();
      materials.dispose();
    }
    console.log(`엄지 끝·앞 레일 · 아래로 내려간 프레임 ${railFrames} · 최소 높이 차 ${(1000 * minClearance).toFixed(3)}mm`);
    assert.equal(railFrames, 0);
    assert.ok(resting > 0);
    console.log(`CH ${10 + index} · 60Hz · ${lastFrame + 1}프레임 · 위반 ${violations}건`);
    assert.equal(violations, 0, firstViolation);
  });
}

test('CH 15 쉬는 양손의 V자 윤곽, 손가락 굵기와 마디의 원근 단축을 잰다', () => {
  const slug = 'la-rue-des-souvenirs', t = 152.5;
  const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
  assert.ok(piece.notes.every(n => n.up < t || n.t > t));
  const materials = new Materials(), man = new Pianist(STAGING[slug].look, materials, piece, true);
  man.root.position.set(-0.03, 0, 0.44);
  try {
    for (let step = 30; step >= 0; step--) man.update(t - step / 60, 1 / 60, 0, 1);
    man.root.updateMatrixWorld(true);
    const skin = man.root.children.find(mesh => mesh.isSkinnedMesh && mesh.material.sheen && mesh.material.vertexColors);
    const { position: vertices, skinIndex, skinWeight } = skin.geometry.attributes;
    const { bones, boneInverses } = skin.skeleton;
    const primary = i => bones[skinIndex.getX(i)].name;
    const local = i => new Vector3().fromBufferAttribute(vertices, i).applyMatrix4(boneInverses[skinIndex.getX(i)]);
    const world = i => skin.localToWorld(skin.getVertexPosition(i, new Vector3()));
    const projected = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const bounds = (value, min, max) => assert.ok(value >= min && value <= max, `${value} (허용 ${min}~${max})`);

    // 손바닥 삼각형과 직접 이어진 첫 고리에서 손등·손바닥 쪽 경계를 각각 찾는다.
    const seams = new Map(), caps = new Map(), indices = skin.geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = [indices[i], indices[i + 1], indices[i + 2]];
      if (!triangle.some(v => /^hand[LR]$/.test(primary(v)))) continue;
      for (const v of triangle) {
        const name = primary(v);
        if (!/^(?:t0|f[1-4]0)[LR]$/.test(name)) continue;
        if (!seams.has(name)) seams.set(name, new Set());
        seams.get(name).add(v);
      }
    }
    for (let i = 0; i < vertices.count; i++) {
      const name = primary(i);
      if (!/^(?:t2|f[1-4]2)[LR]$/.test(name) || skinWeight.getX(i) < 0.999) continue;
      if (!caps.has(name) || local(i).y > local(caps.get(name)).y) caps.set(name, i);
    }
    for (const label of ['L', 'R']) {
      const hand = readHand(man.root, label);
      // 1920×1080 전후 사진을 찍은 CH 15 152.5초 따라 치기 카메라의 광학 중심.
      // 렌즈에서 0.8m 떨어진 평면에 투영하면 사진과 같은 원근 비율로 잴 수 있다.
      const screen = p => {
        const scale = 0.8 / (1.537362760275213 - p.y);
        return { x: hand.side * (p.x + 0.047) * scale, y: -(p.z + 0.140625) * scale };
      };
      const projectMesh = project => {
        const points = Array.from({ length: vertices.count }, (_, i) => project(world(i)));
        const triangles = [];
        for (let j = 0; j < indices.length; j += 3) {
          const [a, b, c] = indices.subarray(j, j + 3);
          if (primary(a).endsWith(label)) triangles.push([points[a], points[b], points[c]]);
        }
        return { points, triangles };
      };
      const { points: projectedSkin, triangles: footprint } = projectMesh(screen);
      const outlines = [], rootWidths = [], padWidths = [];
      const lengths = hand.digits.map(([base, second, end]) => {
        const ring = [...seams.get(base.name)].sort((a, b) => local(b).z - local(a).z);
        assert.equal(ring.length, 16);
        if (base.name.startsWith('f')) {
          // 첫마디 중간과 비교해 네 MCP 각각에 둥근 손등 마디가 솟아 있는지 확인한다.
          const length = position(base).distanceTo(position(second));
          let shaftHeight = -Infinity;
          for (let i = 0; i < vertices.count; i++) {
            if (primary(i) !== base.name) continue;
            const p = local(i);
            if (p.y > 0.36 * length && p.y < 0.65 * length) shaftHeight = Math.max(shaftHeight, p.z);
          }
          bounds(local(ring[0]).z - shaftHeight, 0.003, 0.012);
        }
        const rootX = ring.map(vertex => local(vertex).x);
        rootWidths.push(Math.max(...rootX) - Math.min(...rootX));
        const bedX = [];
        const length = distal[hand.digits.findIndex(d => d[0] === base)];
        for (let i = 0; i < vertices.count; i++) {
          if (primary(i) !== end.name || skinWeight.getX(i) < 0.999) continue;
          const p = local(i);
          if (p.y >= length * 0.55 && p.y <= length * 0.8) bedX.push(p.x);
        }
        padWidths.push(Math.max(...bedX) - Math.min(...bedX));
        const border = ring.map(vertex => projectedSkin[vertex]);
        outlines.push({
          base: screen(position(base)), pip: screen(position(second)), dip: screen(position(end)), cap: projectedSkin[caps.get(end.name)],
          back: border.reduce((a, b) => a.y < b.y ? a : b), dorsal: projectedSkin[ring[0]],
        });
        return projected(world(ring[0]), world(caps.get(end.name)));
      });
      const [thumb, index, middle, ring, pinky] = lengths;
      bounds(index / middle, 0.88, 0.92);
      bounds(ring / middle, 0.94, 0.96);
      bounds(pinky / middle, 0.75, 0.80);
      bounds(thumb / index, 0.01, 0.80);
      // 실제 건반 평면에 수직 투영한 물리적 폭과 사진의 원근 윤곽을 모두 잰다.
      const topView = p => ({ x: hand.side * p.x, y: -p.z });
      const { triangles: topFootprint } = projectMesh(topView);
      const topJoints = hand.digits.map(([base, pip, dip]) => ({ base: topView(position(base)), pip: topView(position(pip)), dip: topView(position(dip)), cap: topView(world(caps.get(dip.name))) }));
      assert.ok(topJoints[4].base.y < topJoints[3].base.y);
      for (let i = 1; i <= 3; i++) {
        const separation = topJoints[i + 1].base.x - topJoints[i].base.x;
        bounds(separation / ((rootWidths[i] + rootWidths[i + 1]) / 2), 0.80, 1.10);
      }
      for (const [contour, joints, view] of [[topFootprint, topJoints, '건반 평면'], [footprint, outlines, '따라 치기']]) {
        for (let i = 1; i <= 3; i++) {
          const [mcp, mid, pip, tip] = webWidths(contour, joints[i], joints[i + 1]).map(w => 1000 * w);
          console.log(`${label} ${view} ${i + 1}·${i + 2}번 틈(mm) ${[mcp, mid, pip, tip].map(v => v.toFixed(2)).join(' / ')}`);
          bounds(mcp, 0, 1);
          bounds(mid, 1, 2);
          bounds(pip, 3, 6);
          bounds(tip, 5, 10);
          assert.ok(mid > mcp && pip > mid && tip > pip);
        }
      }
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const whiteKeyWidth = Math.abs(screen(new Vector3(WW, KEY_TOP, 0)).x - screen(new Vector3(0, KEY_TOP, 0)).x);
      for (let i = 1; i <= 4; i++) {
        const d = outlines[i];
        const ratio = fingerWidth(footprint, d) / whiteKeyWidth;
        const base = 1000 * rootWidths[i], pad = 1000 * padWidths[i];
        const [minWidth, maxWidth] = i <= 2 ? [0.75, 0.82] : i === 3 ? [0.70, 0.80] : [0.60, 0.72];
        bounds(ratio, minWidth, maxWidth);
        const [low, high] = [[18, 19], [18, 19], [16.5, 17.5], [14.5, 15.5]][i - 1];
        bounds(base, low, high);
        bounds(pad / base, 0.75, 0.84);
        const extents = [distance(d.base, d.pip), distance(d.pip, d.dip), distance(d.dip, d.cap)];
        console.log(`${label} ${i + 1}번 뿌리·끝마디 ${base.toFixed(2)}/${pad.toFixed(2)}mm · 화면 첫마디/흰건반 ${ratio.toFixed(3)} · 보이는 세 마디(mm) ${extents.map(x => (x * 1000).toFixed(1)).join('/')}`);
        const bones = hand.digits[i].map(position);
        bounds(extents[0] / bones[0].distanceTo(bones[1]), 0.90, 1.18);
        assert.ok(extents[1] < 0.80 * extents[0] && extents[2] < 0.90 * extents[1]);
      }
      const screenIndex = distance(outlines[1].dorsal, outlines[1].cap);
      const wristRatio = distance(outlines[0].back, outlines[0].cap) / screenIndex;
      const gapRatio = distance(thumbOpening(footprint, outlines[0], outlines[1]), outlines[0].cap) / screenIndex;
      bounds(wristRatio, 0.01, 0.80);
      bounds(gapRatio, 0.01, 0.80);

      // 굽힘은 그대로 두고 엄지의 수평 벌림만 닫아 검지 첫마디 위에 투영한다.
      const forward = direction(hand.wrist);
      forward.y = 0;
      forward.normalize();
      const cmc = position(hand.digits[0][0]), cap = world(caps.get(hand.digits[0][2].name));
      const [mcp, pip] = hand.digits[1].map(position);
      const reach = cmc.clone().sub(mcp).dot(forward) + projected(cmc, cap);
      const fraction = reach / pip.sub(mcp).dot(forward);
      bounds(fraction, 0, 0.5);
      console.log(`${label} 손등 경계→손끝(mm) ${lengths.map(x => (1000 * x).toFixed(2)).join(' / ')} · 모은 엄지 ${(100 * fraction).toFixed(1)}% · 엄지/검지(손목 쪽 분기, 배경 틈) ${wristRatio.toFixed(3)}, ${gapRatio.toFixed(3)}`);
    }
  } finally {
    man.dispose();
    materials.dispose();
  }
});

test('CH 15의 왼손 검지가 C4를 누를 때 옆 C♯4를 파고들지 않는다', () => {
  const slug = 'la-rue-des-souvenirs', t = 24.28;
  const piece = readPiece(JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url))));
  assert.ok(piece.notes.some(n => n.hand === 0 && n.finger === 1 && n.midi === 60 && n.t <= t && t < n.up));
  const materials = new Materials(), man = new Pianist(STAGING[slug].look, materials, piece, true);
  man.root.position.set(-0.03, 0, 0.44);
  try {
    for (let step = 30; step >= 0; step--) man.update(t - step / 60, 1 / 60, 0, 1);
    man.root.updateMatrixWorld(true);
    const v = new Vector3(), c = keyX(60), sharp = keyX(61);
    let touched = false;
    for (const mesh of man.root.children.filter(m => m.isSkinnedMesh)) {
      const { skinIndex, position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        if (!/^f1[012]L$/.test(mesh.skeleton.bones[skinIndex.getX(i)].name)) continue;
        mesh.localToWorld(mesh.getVertexPosition(i, v));
        if (v.z < -0.15 || v.z > 0) continue;
        if (Math.abs(v.x - c) < 0.008 && Math.abs(v.y - keySurface(60, v.z, 1)) < 0.001) touched = true;
        if (v.z <= -0.061 && Math.abs(v.x - sharp) <= BW * 0.41) {
          assert.ok(v.y - keySurface(61, v.z, 0) > -0.00016, `C♯4 윗면을 통과한 검지 정점 ${i}`);
        }
      }
    }
    assert.ok(touched, '검지 피부가 눌린 C4 윗면에 닿아야 한다');
  } finally {
    man.dispose();
    materials.dispose();
  }
});
