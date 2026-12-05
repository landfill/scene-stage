import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { Vector3 } from 'three';
import { readPiece, keyPressure } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { BW, WW, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';

const raw = JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/evening-chorale.json', import.meta.url)));
const staging = STAGING['evening-chorale'];
const piece = readPiece(raw);
const scoreTime = (n) => n.scoreT ?? n.t;
const label = (n) => `m${piece.barAt(scoreTime(n)) + 1} ${n.t}s MIDI ${n.midi}`;

test('CH 13 preserves both staves and their tied voices, with one anticipated bass', () => {
  const source = JSON.parse(execFileSync('tar', ['-xOf', 'integration/sources/clairkeys-piano.tar.gz', 'clairkeys-piano/sheets/107-animation.json']));
  const scoreOrder = [...piece.notes].sort((a, b) => scoreTime(a) - scoreTime(b) || a.midi - b.midi);
  assert.equal(scoreOrder.length, source.notes.length);
  for (const [i, original] of source.notes.entries()) {
    const n = scoreOrder[i];
    assert.equal(n.midi, original.midi);
    assert.equal(raw.notes[i][3], original.staff === 2 ? 0 : 1);
    assert.ok(Math.abs(scoreTime(n) - original.start) < 0.00051, label(n));
    assert.ok(Math.abs(n.d - original.duration) < 0.00051, label(n));
    assert.ok(n.ring >= scoreTime(n) + n.d - 0.0011, label(n));
  }
  const rolled = piece.notes.filter((n) => n.scoreT !== undefined);
  assert.equal(rolled.length, 1);
  const [bass] = rolled;
  assert.equal(bass.midi, 39);
  assert.equal(bass.scoreT, raw.bars[13]);
  assert.ok(Math.abs(bass.scoreT - bass.t - 0.120) < 1e-9);
  assert.ok(bass.up < bass.scoreT && bass.ring >= bass.scoreT + bass.d - 0.0011);
});

// 엄지–검지, 엄지–중지 … 순서로 두 손가락이 함께 누를 수 있는 최대 반음 수.
const maxSpan = [[0, 10, 12, 14, 15], [0, 0, 5, 7, 10], [0, 0, 0, 4, 7], [0, 0, 0, 0, 5]];
test('every attack fits the notes still physically held', () => {
  for (const n of piece.notes) {
    assert.ok(n.up > n.t && n.finger >= 0 && n.finger <= 4, label(n));
    assert.equal(keyPressure(n, n.up), 0);
    for (const a of piece.notes) {
      if (a === n || a.t > n.t) continue;
      if (a.midi === n.midi) assert.ok(a.up <= n.t - 0.0449, label(n));
      if (a.up <= n.t || a.hand !== n.hand) continue;
      const [lo, hi] = a.finger < n.finger ? [a, n] : [n, a];
      assert.notEqual(lo.finger, hi.finger, label(n));
      const span = (hi.midi - lo.midi) * (n.hand ? 1 : -1);
      assert.ok(span > 0 && span <= maxSpan[lo.finger][hi.finger], label(n));
    }
  }
});

test('opposite-hand restrike lets the key rise while the voice sustains', () => {
  const p = readPiece({ ...raw, bars: [0], notes: [[60, 0, 2, 1], [60, 1, 1, 0]] }, [[[1], [-1]]]);
  const [a, b] = p.notes;
  assert.ok(a.up < b.t && keyPressure(a, b.t - 0.02) === 0);
  assert.ok(a.ring >= b.t && keyPressure(b, b.t + 0.016) > 0.99);
});

// 실제 스킨 메시에서 각 끝마디 끝 10mm의 정점을 뼈 좌표로 읽는다.
function fingertipPads(man) {
  const lengths = [0.026, 0.021, 0.022, 0.021, 0.019];
  const pads = new Map();
  for (const mesh of man.root.children.filter((c) => c.isSkinnedMesh)) {
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const index = skinIndex.getX(i), bone = mesh.skeleton.bones[index];
      const digit = bone.name.match(/^(?:t2|f([1-4])2)([LR])$/);
      if (!digit || skinWeight.getX(i) < 0.999) continue;
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.skeleton.boneInverses[index]);
      const length = lengths[Number(digit[1] ?? 0)];
      if (p.y < length - 0.010) continue;
      if (!pads.has(bone.name)) pads.set(bone.name, { bone, length, vertices: [] });
      pads.get(bone.name).vertices.push(p);
    }
  }
  return pads;
}

test('both animated hands touch the moving key surfaces through all 16 bars', () => {
  const man = new Pianist(staging.look, new Materials(), piece, false);
  man.root.position.set(-0.03, 0, 0.44);
  const pads = fingertipPads(man);
  assert.equal(pads.size, 10);
  const dt = 1 / 120;
  let previous = [], minGap = Infinity, maxGap = -Infinity, frames = 0;
  for (let frame = 0; frame <= piece.length / dt; frame++) {
    frames++;
    const t = frame * dt;
    man.update(t, dt, 0, 1);
    man.root.updateMatrixWorld(true);
    const tips = Array.from(pads.values(), ({ bone, length }) => new Vector3(0, length, 0).applyMatrix4(bone.matrixWorld));
    tips.forEach((p, i) => {
      if (previous.length) assert.ok(p.distanceTo(previous[i]) < 3.2 * dt, `tip jump at ${t}s`);
      for (let j = 0; j < i; j++) assert.ok(p.distanceTo(tips[j]) > 0.016, `tip collision at ${t}s`);
    });
    previous = tips;
    for (const n of piece.notes.filter((n) => n.t <= t && t < n.up)) {
      const key = (n.finger ? `f${n.finger}2` : 't2') + (n.hand ? 'R' : 'L');
      const { bone, vertices } = pads.get(key);
      let gap = Infinity;
      for (const v of vertices) {
        const p = v.clone().applyMatrix4(bone.matrixWorld);
        const black = isBlack(n.midi);
        if (Math.abs(p.x - keyX(n.midi)) > (black ? BW * 0.41 : WW / 2 - 0.0006)) continue;
        if (p.z < -0.15 || p.z > (black ? -0.059 : 0)) continue;
        if (!black && p.z < -0.055 && [n.midi - 1, n.midi + 1].some((m) =>
          isBlack(m) && Math.abs(p.x - keyX(m)) < BW / 2)) continue;
        gap = Math.min(gap, p.y - keySurface(n.midi, p.z, keyPressure(n, t)));
      }
      minGap = Math.min(minGap, gap);
      maxGap = Math.max(maxGap, gap);
      assert.ok(gap >= -0.00016 && gap <= 0.00039, `${label(n)} at ${t}s: ${gap * 1000} mm`);
    }
  }
  console.log(`CH 13 · 120Hz · ${frames}프레임 · 접촉 ${(1000 * minGap).toFixed(3)}~${(1000 * maxGap).toFixed(3)}mm`);
  man.dispose();
});
