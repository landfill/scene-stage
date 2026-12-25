import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece, keyPressure } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { autoKeyPressure, BW, WW, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
import keyPoses from '../src/works/piano-recital/data/hands/key-poses.json' with { type: 'json' };
import { fingertipPads } from './piano-fingertips.mjs';

const centers = Array.from({ length: 109 }, (_, midi) => keyX(midi));
function aboveKey(p, midi) {
  const black = isBlack(midi);
  if (Math.abs(p.x - centers[midi]) > (black ? BW * 0.41 : WW / 2 - 0.0006)) return false;
  if (p.z < -0.15 || p.z > (black ? -0.059 : 0)) return false;
  if (black || p.z >= -0.055) return true;
  return [midi - 1, midi + 1].every(k => !isBlack(k) || Math.abs(p.x - centers[k]) >= BW / 2);
}

for (const [slug, staging] of Object.entries(STAGING)) {
  test(slug + ' keeps every held fingertip on its assigned key at 120 Hz', () => {
    const url = new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url);
    const piece = readPiece(JSON.parse(readFileSync(url)));
    const man = new Pianist(
      staging.look,
      new Materials(),
      piece,
      false,
      // 등록된 곡은 시작할 때 새 화음 자세를 계산하지 않아야 한다.
      Object.freeze({ ...keyPoses }),
      undefined,
      staging.direction?.expression ?? staging.expression,
      staging.comic,
    );
    man.root.position.set(-0.03, 0, 0.44);
    const pads = fingertipPads(man);
    assert.equal(pads.length, 10);
    let min = Infinity, max = -Infinity, samples = 0;
    const point = new Vector3();
    const dt = 1 / 120;
    const mode = staging.direction?.expression?.seatedJazz ? { directed: true, ceremony: true } : undefined;
    for (let frame = 0; frame <= piece.length / dt; frame++) {
      const t = frame * dt;
      man.update(t, dt, 0, 1, mode);
      man.root.updateMatrixWorld(true);
      const sounding = piece.notes.filter(n => n.t - 0.03 <= t && t < n.up + 0.04);
      const pressure = new Map();
      for (const n of sounding) {
        const value = piece.reviewed ? keyPressure(n, t) : autoKeyPressure(n, t);
        pressure.set(n.midi, Math.max(pressure.get(n.midi) ?? 0, value));
      }
      for (const n of sounding) {
        if (t < n.t || t >= n.up) continue;
        const { bone, vertices } = pads.find(p => p.finger === n.finger && p.hand === n.hand);
        let gap = Infinity;
        for (const vertex of vertices) {
          point.copy(vertex).applyMatrix4(bone.matrixWorld);
          if (aboveKey(point, n.midi)) {
            gap = Math.min(gap, point.y - keySurface(n.midi, point.z, pressure.get(n.midi)));
          }
        }
        assert.ok(Math.abs(gap) <= 0.0002, 'MIDI ' + n.midi + ' at ' + t + 's, gap ' + gap * 1000 + 'mm');
        min = Math.min(min, gap);
        max = Math.max(max, gap);
        samples++;
      }
    }
    man.dispose();
    assert.ok(samples > 0);
    console.log(slug, samples, (min * 1000).toFixed(4), (max * 1000).toFixed(4), 'mm');
  });
}
