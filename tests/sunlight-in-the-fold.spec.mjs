import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { Vector3 } from 'three';
import { keyPressure, PEDAL_CHANGE, readPiece } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { BW, WW, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';

const raw = JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/sunlight-in-the-fold.json', import.meta.url)));
const piece = readPiece(raw);
const label = n => `m${piece.barAt(n.t) + 1} ${n.t}s MIDI ${n.midi}`;
const archive = kind => JSON.parse(execFileSync('tar', ['-xOf', 'integration/sources/clairkeys-piano.tar.gz',
  `clairkeys-piano/sheets/109-${kind}.json`]));

test('CH 11 plays the pitches, rhythms and tied voices of the two MusicXML staves', async ({ page }) => {
  const score = archive('score');
  const source = archive('animation');
  // 악보에서 각 성부의 음을 읽고 붙임줄을 연결한다. 운지 표기와 원본 손 번호는 읽지 않는다.
  const { events, bars, clefs } = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const clefs = [...doc.querySelectorAll('clef')].map(c => [c.getAttribute('number'), c.querySelector('sign').textContent]);
    const events = [], bars = [], ties = new Map();
    let divisions = 0, barStart = 0;
    for (const measure of doc.querySelectorAll('part > measure')) {
      bars.push(barStart);
      let time = barStart, previous = time, end = time;
      for (const e of measure.children) {
        const value = selector => e.querySelector(selector)?.textContent;
        if (value('divisions')) divisions = Number(value('divisions'));
        const duration = Number(value('duration')) / divisions;
        if (e.tagName === 'backup') time -= duration;
        if (e.tagName === 'forward') time += duration;
        if (e.tagName !== 'note') continue;
        const chord = e.querySelector('chord');
        const start = chord ? previous : time;
        previous = start;
        if (!chord) time += duration;
        end = Math.max(end, start + duration);
        if (e.querySelector('rest')) continue;

        const midi = (Number(value('pitch > octave')) + 1) * 12
          + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[value('pitch > step')] + Number(value('pitch > alter') || 0);
        const staff = Number(value('staff')), voice = Number(value('voice'));
        const key = [staff, voice, midi].join('/');
        let note;
        if (e.querySelector('tie[type="stop"]')) {
          note = ties.get(key);
          if (!note || note.start + note.duration !== start) throw Error('unmatched tie ' + key);
          note.duration += duration;
          ties.delete(key);
        } else {
          note = { midi, start, duration, staff, voice };
          events.push(note);
        }
        if (e.querySelector('tie[type="start"]')) ties.set(key, note);
      }
      barStart = end;
    }
    if (ties.size) throw Error('unfinished tie');
    return { events: events.sort((a, b) => a.start - b.start || a.midi - b.midi), bars, clefs };
  }, score.musicxml);

  assert.deepEqual(clefs, [['1', 'G'], ['2', 'F']]);
  assert.deepEqual([...new Set(events.map(n => n.staff + '/' + n.voice))].sort(), ['1/1', '1/2', '2/5']);
  assert.deepEqual([1, 2, 5].map(voice => events.filter(n => n.voice === voice).length), [231, 9, 372]);
  assert.equal(score.timingReferenceBpm, 76);
  assert.equal(bars.length, 48);
  assert.equal(bars[14] - bars[13], 4.5);
  assert.equal(piece.bars.length, bars.length);
  bars.forEach((q, i) => assert.ok(Math.abs(q * 60 / 76 - piece.bars[i]) <= 0.000501));
  assert.equal(piece.reviewed, true);
  assert.equal(events.length, 612);
  assert.equal(events.length, piece.notes.length);
  assert.equal(events.length, source.notes.length);
  for (const [i, event] of events.entries()) {
    const n = piece.notes[i], a = source.notes[i];
    assert.deepEqual([event.midi, event.staff, event.voice], [a.midi, a.staff, a.voice]);
    assert.ok(Math.abs(event.start * 60 / 76 - a.start) < 0.000001, label(n));
    assert.ok(Math.abs(event.duration * 60 / 76 - a.duration) < 0.000001, label(n));
    assert.equal(raw.notes[i][3], 2 - event.staff);
    assert.equal(n.midi, event.midi);
    assert.equal(n.scoreT, undefined);
    assert.ok(Math.abs(n.t - a.start) <= 0.000501 && Math.abs(n.d - a.duration) <= 0.000501, label(n));
  }
});

const maxSpan = [[0, 10, 12, 14, 15], [0, 0, 5, 7, 10], [0, 0, 0, 4, 7], [0, 0, 0, 0, 5]];
test('CH 11 sustains every voice and fits each attack beside the fingers still down', () => {
  const lastOnKey = new Map();
  for (const n of piece.notes) {
    assert.ok(n.up > n.t && Number.isInteger(n.finger) && n.finger >= 0 && n.finger < 5, label(n));
    assert.ok(n.ring >= n.t + n.d - 0.0011, label(n));
    assert.equal(keyPressure(n, n.t), 0);
    assert.ok(keyPressure(n, n.t + 0.016) > 0.99, label(n));
    assert.equal(keyPressure(n, n.up), 0);
    if (n.up < n.t + n.d - 0.0011) {
      assert.ok(!piece.lifts.some(t => t < n.t + n.d - 0.001 && t + PEDAL_CHANGE > n.up + 0.001), label(n));
    }
    const previous = lastOnKey.get(n.midi);
    if (previous) assert.ok(previous.up <= n.t - 0.0449, label(n));
    lastOnKey.set(n.midi, n);
    for (const held of piece.notes.filter(p => p !== n && p.hand === n.hand && p.t <= n.t && p.up > n.t)) {
      const [lo, hi] = n.finger < held.finger ? [n, held] : [held, n];
      const span = (hi.midi - lo.midi) * (n.hand ? 1 : -1);
      assert.notEqual(lo.finger, hi.finger, label(n));
      assert.ok(span > 0 && span <= maxSpan[lo.finger][hi.finger], label(n));
    }
  }
});

test('CH 11 hands the F4–A4 accompaniment to the right hand in bars 9 and 25', () => {
  for (const bar of [9, 25]) {
    const start = raw.bars[bar - 1];
    const notes = piece.notes.filter(n => n.t >= start && n.t < raw.bars[bar]);
    for (const [midi, finger] of [[65, 1], [69, 3]]) {
      const [melody, accompaniment] = notes.filter(n => n.midi === midi);
      assert.deepEqual([melody.hand, melody.finger + 1, accompaniment.hand, accompaniment.finger + 1],
        [1, finger, 1, finger]);
      assert.ok(Math.abs(melody.t + melody.d - accompaniment.t) < 0.0011);
      assert.ok(melody.up <= accompaniment.t - 0.1899);
      assert.ok(melody.ring >= melody.t + melody.d - 0.0011);
      assert.equal(keyPressure(melody, accompaniment.t - 0.02), 0);
      assert.equal(keyPressure(accompaniment, accompaniment.t), 0);
      assert.ok(keyPressure(accompaniment, accompaniment.t + 0.016) > 0.99);
    }
  }
});

test('CH 11 lifts the left wrist between the E3 thumb and the C4 middle finger in bar 33', () => {
  const bass = piece.notes.filter(n => n.hand === 0 && piece.barAt(n.t) === 32);
  const [, thumb, middle] = bass;
  assert.deepEqual([thumb.midi, thumb.finger + 1, middle.midi, middle.finger + 1], [52, 1, 60, 3]);
  assert.ok(middle.t - thumb.up >= 0.1899 && thumb.ring >= middle.t);

  const man = new Pianist(STAGING['sunlight-in-the-fold'].look, new Materials(), piece, false);
  man.root.position.set(-0.03, 0, 0.44);
  const wrist = man.root.children.find(c => c.isSkinnedMesh).skeleton.bones.find(b => b.name === 'handL');
  const [release, travel, attack] = [thumb.up, (thumb.up + middle.t) / 2, middle.t].map(t => {
    man.update(t, 1 / 120, 0, 1);
    man.root.updateMatrixWorld(true);
    return new Vector3().setFromMatrixPosition(wrist.matrixWorld);
  });
  man.dispose();
  assert.ok(release.x < travel.x && travel.x < attack.x);
  assert.ok(travel.y > Math.max(release.y, attack.y));
});

test('CH 11 uses the right thumb for B4 under the C5–A5 chord in bar 38', () => {
  const notes = piece.notes.filter(n => n.t === 118.816);
  assert.deepEqual(notes.map(n => [n.midi, n.hand, n.finger + 1]), [[71, 1, 1], [72, 1, 2], [81, 1, 5]]);
  const [held] = piece.notes.filter(n => n.t === 117.237 && n.midi === 83);
  assert.ok(held.up <= notes[0].t - 0.1899 && held.ring >= held.t + held.d - 0.0011);
});

// 스킨의 마지막 10mm 정점을 실제 끝마디 좌표로 읽는다.
function fingertipPads(man) {
  const lengths = [0.026, 0.021, 0.022, 0.021, 0.019];
  const pads = new Map();
  for (const mesh of man.root.children.filter(c => c.isSkinnedMesh)) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const index = skinIndex.getX(i), bone = mesh.skeleton.bones[index];
      const digit = bone.name.match(/^(?:t2|f([1-4])2)([LR])$/);
      if (!digit || skinWeight.getX(i) < 0.999) continue;
      const finger = Number(digit[1] ?? 0), hand = Number(digit[2] === 'R'), length = lengths[finger];
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.skeleton.boneInverses[index]);
      if (p.y < length - 0.010) continue;
      if (!pads.has(bone)) pads.set(bone, { bone, finger, hand, length, vertices: [] });
      pads.get(bone).vertices.push(p);
    }
  }
  return [...pads.values()];
}

const whiteKeys = Array.from({ length: 88 }, (_, i) => i + 21).filter(n => !isBlack(n));
const centers = Array.from({ length: 109 }, (_, m) => keyX(m));
// 마지막 마디의 화음과 앞선 모든 홑음에서, 이웃 건반 위로 넘어간 피부도 검사한다.
function keyBelow(p) {
  if (p.z < -0.15 || p.z > 0) return;
  const white = whiteKeys[Math.round((p.x - centers[21]) / WW)];
  if (white === undefined) return;
  if (p.z < -0.055) {
    for (const m of [white - 1, white + 1]) {
      if (!isBlack(m) || Math.abs(p.x - centers[m]) >= BW / 2) continue;
      if (p.z <= -0.059 && Math.abs(p.x - centers[m]) <= BW * 0.41) return m;
      return; // 검은 건반의 모따기
    }
  }
  if (Math.abs(p.x - centers[white]) <= WW / 2 - 0.0006) return white;
}

test('CH 11 places all ten animated fingertips on the moving keyboard for 48 bars', () => {
  const man = new Pianist(STAGING['sunlight-in-the-fold'].look, new Materials(), piece, false);
  man.root.position.set(-0.03, 0, 0.44);
  const pads = fingertipPads(man);
  assert.equal(pads.length, 10);
  const dt = 1 / 120, vertex = new Vector3();
  let previous = [];
  for (let frame = 0; frame <= piece.length / dt; frame++) {
    const t = frame * dt;
    man.update(t, dt, 0, 1);
    man.root.updateMatrixWorld(true);
    const down = piece.notes.filter(n => n.t <= t && t < n.up);
    const pressure = new Map(down.map(n => [n.midi, keyPressure(n, t)]));
    const tips = [];
    for (const [i, pad] of pads.entries()) {
      const { bone, length, vertices } = pad;
      const tip = new Vector3(0, length, 0).applyMatrix4(bone.matrixWorld);
      if (previous.length) assert.ok(tip.distanceTo(previous[i]) < 3.2 * dt, `tip jump at ${t}s`);
      for (const other of tips) assert.ok(tip.distanceTo(other) > 0.016, `tip collision at ${t}s`);
      tips.push(tip);
      const note = down.find(n => n.hand === pad.hand && n.finger === pad.finger);
      let contact = Infinity;
      for (const v of vertices) {
        vertex.copy(v).applyMatrix4(bone.matrixWorld);
        const midi = keyBelow(vertex);
        if (midi === undefined) continue;
        const gap = vertex.y - keySurface(midi, vertex.z, pressure.get(midi) ?? 0);
        if (midi === note?.midi) contact = Math.min(contact, gap);
        else assert.ok(gap >= -0.001, `${bone.name} enters MIDI ${midi} at ${t}s`);
      }
      if (note) assert.ok(Math.abs(contact) < 0.001, `${label(note)} at ${t}s: ${contact * 1000} mm`);
    }
    previous = tips;
  }
  man.dispose();
});
