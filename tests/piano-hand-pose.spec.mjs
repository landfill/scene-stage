import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { MathUtils, Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece } from '../src/works/piano-recital/piece.ts';
import { BW, KEY_TOP, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { fingertipPads } from './piano-pads.mjs';
import { webOpenings } from './piano-hand-outline.mjs';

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
        for (const [h, hand] of hands.entries()) {
          label = hand.label;
          digit = 0;
          const f = direction(hand.wrist), up = direction(hand.wrist, 2), lateral = direction(hand.wrist, 0);
          const fore = direction(hand.forearm);
          check('손목 편위', Math.atan2(fore.dot(lateral), fore.dot(f)) / rad, -20, 20);
          check('손목 굽힘', Math.asin(fore.dot(up)) / rad, -32, 32);
          check('손등 기울기', Math.atan2(lateral.y, up.y) / rad, -12, 12);
          let previousTip = -Infinity, previousLocal = -Infinity;
          const previousJoint = [-Infinity, -Infinity];
          for (const [i, bones] of hand.digits.entries()) {
            digit = i + 1;
            const [proximal, middle, end] = bones.map(bone => direction(bone));
            const yaw = Math.atan2(proximal.dot(lateral), proximal.dot(f));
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
              check('쉬는 중간 굽힘', pip, i ? 50 : 20, i ? 90 : 40);
              check('쉬는 끝 굽힘', dip, i ? 25 : 15, i ? 65 : 35);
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
      }
    } finally {
      man.dispose();
      materials.dispose();
    }
    assert.ok(resting > 0);
    console.log(`CH ${10 + index} · 60Hz · ${lastFrame + 1}프레임 · 위반 ${violations}건`);
    assert.equal(violations, 0, firstViolation);
  });
}

test('CH 15에서 쉬는 양손의 피부 경계와 위에서 보이는 다섯 손가락 길이를 잰다', () => {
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
      const projectedSkin = Array.from({ length: vertices.count }, (_, i) => screen(world(i)));
      const footprint = [];
      for (let j = 0; j < indices.length; j += 3) {
        if (primary(indices[j]).endsWith(label)) footprint.push([projectedSkin[indices[j]], projectedSkin[indices[j + 1]], projectedSkin[indices[j + 2]]]);
      }
      const outlines = [];
      const lengths = hand.digits.map(([base, second, end], i) => {
        const ring = [...seams.get(base.name)].sort((a, b) => local(b).z - local(a).z);
        assert.equal(ring.length, 16);
        if (i) {
          const proximal = position(base).distanceTo(position(second));
          bounds(local(ring[0]).y / proximal, 0, 0.05);
          bounds(local(ring.at(-1)).y / proximal, 0.29, 0.35);
        }
        const border = ring.map(vertex => projectedSkin[vertex]);
        const xs = border.map(p => p.x);
        outlines.push({
          base: screen(position(base)), cap: projectedSkin[caps.get(end.name)],
          back: border.reduce((a, b) => a.y < b.y ? a : b), dorsal: projectedSkin[ring[0]],
          width: Math.max(...xs) - Math.min(...xs),
        });
        return projected(world(ring[0]), world(caps.get(end.name)));
      });
      const [thumb, index, middle, ring, pinky] = lengths;
      bounds(index / middle, 0.88, 0.92);
      bounds(ring / middle, 0.94, 0.96);
      bounds(pinky / middle, 0.75, 0.80);
      bounds(thumb / index, 0.01, 0.80);
      const openings = webOpenings(footprint, outlines);
      for (const opening of openings.slice(1)) bounds(opening.offset, -0.5, 0.5);
      const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const screenIndex = distance(outlines[1].dorsal, outlines[1].cap);
      const wristRatio = distance(outlines[0].back, outlines[0].cap) / screenIndex;
      const gapRatio = distance(openings[0], outlines[0].cap) / screenIndex;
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
      console.log(`${label} 손등 경계→손끝(mm) ${lengths.map(x => (1000 * x).toFixed(2)).join(' / ')} · 모은 엄지 ${(100 * fraction).toFixed(1)}% · 엄지/검지(손목 쪽 분기, 배경 틈) ${wristRatio.toFixed(3)}, ${gapRatio.toFixed(3)} · MCP에서 틈까지(손가락 폭) ${openings.slice(1).map(p => p.offset.toFixed(3)).join(' / ')}`);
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
