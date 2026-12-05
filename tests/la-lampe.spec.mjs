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

const raw = JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/la-lampe.json', import.meta.url)));
const piece = readPiece(raw);
const label = n => `m${piece.barAt(n.t) + 1} ${n.t}s MIDI ${n.midi}`;
const archive = kind => JSON.parse(execFileSync('tar', ['-xOf', 'integration/sources/clairkeys-piano.tar.gz',
  `clairkeys-piano/sheets/108-${kind}.json`]));

test('CH 12 plays the pitches, rhythms and tied voices of the two MusicXML staves', async ({ page }) => {
  const score = archive('score');
  const source = archive('animation');
  // 악보에서 각 성부의 음을 읽고 붙임줄을 연결한다. 운지 표기와 원본 손 번호는 읽지 않는다.
  const { events, bars, clefs, tempos, meters } = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const clefs = [...doc.querySelectorAll('clef')].map(c => [c.getAttribute('number'), c.querySelector('sign').textContent]);
    const events = [], bars = [], tempos = [], meters = [], ties = new Map();
    // divisions가 2·4·12로 바뀐다. 셋잇단음표 뒤 동시음도 같은 정수 시각으로 모은다.
    const ticksPerBeat = 12;
    let divisions = 0, barStart = 0;
    for (const measure of doc.querySelectorAll('part > measure')) {
      bars.push(barStart);
      let time = barStart, previous = time, end = time;
      for (const e of measure.children) {
        const value = selector => e.querySelector(selector)?.textContent;
        if (value('divisions')) divisions = Number(value('divisions'));
        const tempo = e.querySelector('sound[tempo]');
        if (tempo) tempos.push([time, Number(tempo.getAttribute('tempo'))]);
        if (value('time > beats')) meters.push([bars.length, Number(value('time > beats')), Number(value('time > beat-type'))]);
        const duration = Number(value('duration')) * ticksPerBeat / divisions;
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
    return { events: events.sort((a, b) => a.start - b.start || a.midi - b.midi), bars, clefs, tempos, meters };
  }, score.musicxml);

  assert.deepEqual(clefs, [['1', 'G'], ['2', 'F']]);
  assert.deepEqual([...new Set(events.map(n => n.staff + '/' + n.voice))].sort(), ['1/1', '1/2', '2/5']);
  assert.deepEqual([1, 2, 5].map(voice => events.filter(n => n.voice === voice).length), [231, 18, 370]);
  assert.deepEqual(meters, [[1, 4, 4], [17, 3, 4], [25, 4, 4]]);
  assert.equal(score.timingReferenceBpm, 60);
  assert.deepEqual(tempos, [[30, 58]]);
  const seconds = ticks => (Math.min(ticks, 30) + Math.max(0, ticks - 30) * 60 / 58) / 12;
  assert.equal(bars.length, 52);
  assert.equal(piece.bars.length, bars.length);
  bars.forEach((q, i) => assert.ok(Math.abs(seconds(q) - piece.bars[i]) <= 0.000501));
  assert.equal(piece.reviewed, true);
  assert.equal(events.length, 619);
  assert.equal(raw.notes.length, events.length);
  assert.equal(source.notes.length, events.length);
  const attacks = new Map(piece.notes.map(n => [[n.t, n.midi].join('/'), n]));
  assert.equal(attacks.size, piece.notes.length);
  assert.equal(attacks.size, 618);
  const played = new Set();
  for (const [i, event] of events.entries()) {
    const a = source.notes[i], [midi, t, d, hand] = raw.notes[i];
    assert.deepEqual([event.midi, event.staff, event.voice], [a.midi, a.staff, a.voice]);
    assert.ok(Math.abs(seconds(event.start) - a.start) < 0.000001);
    assert.ok(Math.abs(seconds(event.start + event.duration) - seconds(event.start) - a.duration) < 0.000001);
    assert.deepEqual([midi, 2 - hand], [a.midi, a.staff]);
    assert.ok(Math.abs(t - a.start) <= 0.000501 && Math.abs(d - a.duration) <= 0.000501);
    const n = attacks.get([t, midi].join('/'));
    assert.ok(n, `missing attack at ${t}s, MIDI ${midi}`);
    assert.equal(n.scoreT, undefined);
    if (n.unison) assert.ok(n.unison.some(v => v.staff === a.staff && v.d === d), label(n));
    else assert.equal(n.d, d, label(n));
    played.add(n);
  }
  assert.equal(played.size, piece.notes.length);
});

const maxSpan = [[0, 10, 12, 14, 15], [0, 0, 5, 7, 10], [0, 0, 0, 4, 7], [0, 0, 0, 0, 5]];
test('CH 12 sustains every voice and fits each attack beside the fingers still down', () => {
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

test('CH 12 releases the held D♯4 before the bass staff repeats it in bar 4', () => {
  const [first, repeat] = piece.notes.filter(n => piece.barAt(n.t) === 3 && n.midi === 63);
  assert.deepEqual([first.t, first.d, repeat.t, repeat.d], [12.328, 3.103, 14.397, 1.034]);
  assert.deepEqual([first, repeat].map(n => [n.hand, n.finger + 1]), [[1, 2], [1, 2]]);
  assert.ok(Math.abs(first.up - 14.207) < 1e-8);
  assert.ok(first.ring >= first.t + first.d);
  const third = piece.notes.find(n => n.t === repeat.t && n.midi === 66);
  assert.deepEqual([third.hand, third.finger + 1], [1, 4]);
  assert.equal(keyPressure(first, repeat.t - 0.05), 0);
  assert.ok(keyPressure(repeat, repeat.t + 0.016) > 0.99);
});

test('CH 12 strikes the two simultaneous F♯4 voices in bar 32 with one finger', () => {
  const attacks = piece.notes.filter(n => n.t === 120.948);
  assert.equal(attacks.length, 1);
  const [n] = attacks;
  assert.deepEqual([n.midi, n.hand, n.finger + 1], [66, 1, 4]);
  assert.deepEqual(n.unison, [{ staff: 1, d: 0.517 }, { staff: 2, d: 0.517 }]);
  assert.ok(n.up > n.t && n.ring >= n.t + n.d);
  // 보표 순서나 기보 길이가 다를 때에도 긴 성부가 끝날 때까지 한 번만 울린다.
  const input = { ...raw, bars: [0], notes: [[66, 0, 0.5, 0], [66, 0, 1.5, 1]] };
  const unison = readPiece(input, [[[4, 4]]]).notes;
  assert.equal(unison.length, 1);
  assert.deepEqual(unison[0].unison, [{ staff: 2, d: 0.5 }, { staff: 1, d: 1.5 }]);
  assert.equal(unison[0].up, 1.5);
  assert.throws(() => readPiece(input, [[[-1, 4]]]), /유니슨/);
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

test('CH 12 lifts the right index off D♯4 and prepares the left wrist for the next bass', () => {
  const man = new Pianist(STAGING['la-lampe'].look, new Materials(), piece, false);
  man.root.position.set(-0.03, 0, 0.44);
  const pose = t => { man.update(t, 1 / 120, 0, 1); man.root.updateMatrixWorld(true); };
  const pad = fingertipPads(man).find(p => p.hand === 1 && p.finger === 1);
  const [first, repeat] = piece.notes.filter(n => piece.barAt(n.t) === 3 && n.midi === 63);
  const gap = (t, n) => {
    pose(t);
    const skin = pad.vertices.map(v => v.clone().applyMatrix4(pad.bone.matrixWorld)).filter(v => keyBelow(v) === 63);
    assert.ok(skin.length > 0);
    return Math.min(...skin.map(v => v.y - keySurface(63, v.z, keyPressure(n, t))));
  };
  assert.ok(Math.abs(gap(first.up, first)) < 0.001);
  assert.ok(gap(14.330, first) > 0.010);
  assert.ok(Math.abs(gap(14.470, repeat)) < 0.001);

  const wrist = man.root.children.find(c => c.isSkinnedMesh).skeleton.bones.find(b => b.name === 'handL');
  const [start, middle, end] = [16.276, 16.371, 16.466].map(t => {
    pose(t);
    return new Vector3().setFromMatrixPosition(wrist.matrixWorld);
  });
  assert.ok(start.x > middle.x && middle.x > end.x);
  assert.ok(middle.y > Math.max(start.y, end.y) + 0.010);
  man.dispose();
});

test('CH 12 places all ten animated fingertips on the moving keyboard for 52 bars', () => {
  const man = new Pianist(STAGING['la-lampe'].look, new Materials(), piece, false);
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
