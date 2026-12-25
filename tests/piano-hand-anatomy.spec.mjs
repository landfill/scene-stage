import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { Vector3 } from 'three';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { readPiece, keyPressure } from '../src/works/piano-recital/piece.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';
import { autoKeyPressure, BW, WW, isBlack, keySurface, keyX } from '../src/works/piano-recital/piano.ts';
import mesh from '../src/works/piano-recital/data/hands/mesh.json' with { type: 'json' };
import { fingertipPads } from './piano-fingertips.mjs';

const nearby = Array.from({ length: 54 }, (_, k) =>
  Array.from({ length: 88 }, (_, j) => 21 + j)
    .filter((m) => isBlack(m) && Math.abs(keyX(m) - (k - 26) * WW) < WW * 1.6)
    .map((midi) => ({ midi, x: keyX(midi) })),
);
const limits = [
  [-20, 8],
  [-10, 10],
  [-10, 12],
  [-8, 22],
];

for (const [slug, stage] of Object.entries(STAGING)) {
  test(slug + ' keeps finger joints ordered and resting digits above the black keys at 60 Hz', () => {
    const piece = readPiece(
      JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))),
    );
    const man = new Pianist(
      stage.look,
      new Materials(),
      piece,
      false,
      undefined,
      undefined,
      stage.direction?.expression ?? stage.expression,
      stage.comic,
    );
    man.root.position.set(-0.03, 0, 0.44);
    const pads = fingertipPads(man).sort((a, b) => a.hand - b.hand || a.finger - b.finger);
    const failures = {
      wristYaw: 0,
      deviation: 0,
      mcp: 0,
      flexion: 0,
      thumb: 0,
      root: 0,
      idleYaw: 0,
      yaw: 0,
      forward: 0,
      arch: 0,
      spacing: 0,
      clearance: 0,
    };
    const extrema = {};
    let frames = 0;
    const mode = stage.direction?.expression?.seatedJazz ? { directed: true, ceremony: true } : undefined;
    for (let frame = 0; frame <= piece.length * 60; frame++) {
      frames++;
      const t = frame / 60;
      man.update(t, 1 / 60, 0, 1, mode);
      man.root.updateMatrixWorld(true);
      const sounding = piece.notes.filter((n) => n.t - 0.03 <= t && t < n.up + 0.04);
      const held = sounding.filter((n) => n.t <= t && t < n.up);
      const pressure = new Map();
      for (const n of sounding)
        pressure.set(
          n.midi,
          Math.max(pressure.get(n.midi) ?? 0, (piece.reviewed ? keyPressure : autoKeyPressure)(n, t)),
        );
      function record(metric, value, p, minimum = true) {
        if (!extrema[metric] || (minimum ? value < extrema[metric].value : value > extrema[metric].value)) {
          extrema[metric] = {
            value,
            t,
            hand: p.hand,
            finger: p.finger,
            midi: held.filter((n) => n.hand === p.hand).map((n) => n.midi),
          };
        }
      }
      const preparing = piece.notes.filter((n) => t >= n.t - 0.14 && t <= n.up + 0.1);
      const fingertips = [];
      let previous;
      for (const p of pads) {
        const side = p.hand ? 1 : -1;
        const wrist = man.root.getObjectByName(p.hand ? 'handR' : 'handL');
        const f = new Vector3().setFromMatrixColumn(wrist.matrixWorld, 1).normalize();
        const l = new Vector3().setFromMatrixColumn(wrist.matrixWorld, 0).normalize();
        const u = new Vector3().setFromMatrixColumn(wrist.matrixWorld, 2).normalize();
        const degrees = (x) => (x * 180) / Math.PI;
        // A positive bend rotates the next shaft towards the palm side of its
        // own plane. The sign distinguishes a backwards joint from a round arch.
        const bendDegrees = (a, b, first = a) => {
          const axis = new Vector3().crossVectors(u, first).normalize();
          return degrees(Math.atan2(new Vector3().crossVectors(a, b).dot(axis), a.dot(b)));
        };
        if (!p.finger) {
          const suffix = p.hand ? 'R' : 'L';
          const shaft = (name) =>
            new Vector3().setFromMatrixColumn(man.root.getObjectByName(name + suffix).matrixWorld, 1).normalize();
          const fore = shaft('fore'),
            wristYaw = degrees(Math.atan2(f.x, -f.z));
          const deviation = Math.abs(degrees(Math.atan2(fore.x, -fore.z)) - wristYaw);
          record('wristYaw', Math.abs(wristYaw), p, false);
          record('deviation', deviation, p, false);
          if (Math.abs(wristYaw) > 10.00001) failures.wristYaw++;
          if (deviation > 12.00001) failures.deviation++;
          const [a, b, c] = ['t0', 't1', 't2'].map(shaft);
          const cmc = -degrees(Math.asin(a.dot(u))),
            mcp = bendDegrees(a, b),
            ip = bendDegrees(b, c, a);
          record('thumbMin', cmc, p);
          record('thumbMax', cmc, p, false);
          record('thumbMcpMin', mcp, p);
          record('thumbMcpMax', mcp, p, false);
          record('thumbIpMin', ip, p);
          record('thumbIpMax', ip, p, false);
          if (cmc < -3.00001 || cmc > 55.00001 || mcp < -0.00001 || mcp > 62.00001 || ip < -0.00001 || ip > 45.00001)
            failures.thumb++;
        }
        const name = (j) => 'f' + p.finger + j + (p.hand ? 'R' : 'L');
        const v = new Vector3();
        const end = new Vector3(0, p.length, 0).applyMatrix4(p.bone.matrixWorld);
        for (const other of fingertips) if (other.distanceTo(end) < 0.016) failures.spacing++;
        fingertips.push(end);
        if (p.finger) {
          const joints = [1, 2].map((j) => man.root.getObjectByName(name(j)).getWorldPosition(new Vector3()));
          joints.push(v.set(0, p.length, 0).applyMatrix4(p.bone.matrixWorld).clone());
          const root = man.root.getObjectByName(name(0)).getWorldPosition(new Vector3());
          const dir = v.subVectors(joints[0], root).normalize();
          const dot = dir.dot(f),
            yaw = (Math.atan2(side * dir.dot(l), dot) * 180) / Math.PI;
          const phi = -degrees(Math.asin(dir.dot(u)));
          record('phi', phi, p);
          if (phi < -3.00001) failures.mcp++;
          const middleAxis = joints[1].clone().sub(joints[0]),
            distalAxis = joints[2].clone().sub(joints[1]);
          const pip = bendDegrees(dir, middleAxis.normalize()),
            dip = bendDegrees(middleAxis, distalAxis.normalize(), dir);
          record('pip', pip, p, false);
          record('dip', dip, p, false);
          if (pip < -0.00001 || dip < -0.00001 || pip > 85.00001 || dip > 65.00001) failures.flexion++;
          // At bar 70 the free fifth finger used to hook back toward its own MCP
          // as it prepared the next G. Check its arch at the reviewed instant.
          const reviewedPinky = slug === 'slow-afternoon-waltz' && frame === 6064 && p.hand === 1 && p.finger === 4;
          if (reviewedPinky || !preparing.some((n) => n.hand === p.hand && n.finger === p.finger)) {
            if (pip < 40 - 1e-5 || pip > 55 + 1e-5 || dip < 20 - 1e-5 || dip > 30 + 1e-5) failures.arch++;
          }
          const reference = mesh.hands[p.hand ? 'R' : 'L'].digits[p.finger][0].position;
          const drift = wrist.worldToLocal(root).distanceTo(new Vector3().fromArray(reference));
          record('rootMm', drift * 1000, p, false);
          if (drift > 0.002) failures.root++;
          if (!held.some((n) => n.hand === p.hand && n.finger === p.finger)) {
            record('idleYaw', Math.abs(yaw), p, false);
            if (Math.abs(yaw) > 6 + 1e-5) failures.idleYaw++;
          }
          record('yaw', Math.abs(yaw), p, false);
          if (
            held
              .filter((n) => n.hand === p.hand)
              .map((n) => n.finger)
              .sort()
              .join(',') === '0,2,4'
          )
            record('wideChordYaw', Math.abs(yaw), p, false);
          record('forward', dot, p);
          if (yaw < limits[p.finger - 1][0] - 1e-5 || yaw > limits[p.finger - 1][1] + 1e-5) failures.yaw++;
          if (dot <= 0.35) failures.forward++;
          if (p.finger > 1)
            joints.forEach((point, j) => {
              const gap = v.subVectors(point, previous[j]).dot(l) * side;
              record('lateral', gap * 1000, p);
              record('spacing', point.distanceTo(previous[j]) * 1000, p);
              if (gap <= 0 || point.distanceTo(previous[j]) < 0.014) failures.spacing++;
            });
          previous = joints;
        }
        if (held.some((n) => n.hand === p.hand && n.finger === p.finger)) continue;
        // Rigid skin vertices at the pad plus the central DIP and middle phalanx.
        const sample = (point) => {
          const keys = nearby[Math.round(point.x / WW) + 26] ?? [];
          for (const k of keys) {
            const gap = Math.max(
              Math.abs(point.x - k.x) - BW / 2,
              -0.15 - point.z,
              point.z + 0.055,
              point.y - keySurface(k.midi, point.z, pressure.get(k.midi) ?? 0),
            );
            record('clearance', gap * 1000, p);
            if (gap < -1e-7) failures.clearance++;
          }
        };
        for (const vertex of p.vertices) sample(v.copy(vertex).applyMatrix4(p.bone.matrixWorld));
        sample(p.bone.getWorldPosition(v));
        if (p.finger) sample(v.lerp(man.root.getObjectByName(name(1)).getWorldPosition(new Vector3()), 0.5));
      }
    }
    man.dispose();
    console.log(JSON.stringify({ slug, frames, failures, extrema }));
    assert.deepEqual(failures, {
      wristYaw: 0,
      deviation: 0,
      mcp: 0,
      flexion: 0,
      thumb: 0,
      root: 0,
      idleYaw: 0,
      yaw: 0,
      forward: 0,
      arch: 0,
      spacing: 0,
      clearance: 0,
    });
  });
}
