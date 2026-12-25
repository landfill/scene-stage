// 피아노 독주회의 페달 상태(#146 리뷰): MIDI가 페달을 뗀 채 두는 구간(pedalUp)에서 건반을 놓은 음은 바로 사그라들고,
// 무대 연주자의 오른발도 그 구간에서 뗀 채 있다. 브라우저 없이 곡 데이터만 읽어 확인한다.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { pedalAt, pedalUpAt, readPiece } from '../src/works/piano-recital/piece.ts';

const raw = (slug) => JSON.parse(readFileSync(new URL(`../src/works/piano-recital/data/${slug}.json`, import.meta.url)));

/**
 * 원본 MIDI를 이벤트 순서대로 읽어, 건반을 놓는 순간마다 그때 페달이 밟혀 있었는지 적는다(구현과 따로 판단한다).
 * 같은 틱 안에서도 파일에 적힌 순서를 따른다. 반환: [{ midi, hand, on, off, pedal }] (시각은 초)
 */
function releases(path, handOfTrack) {
  const d = readFileSync(new URL(path, import.meta.url));
  const div = d.readUInt16BE(12);
  const ntr = d.readUInt16BE(10);
  const vlq = (i) => {
    let v = 0;
    for (;;) {
      const b = d[i++];
      v = (v << 7) | (b & 0x7f);
      if (b < 0x80) return [v, i];
    }
  };
  const tracks = [];
  const tempos = [];
  for (let i = 14, k = 0; k < ntr; k++) {
    const end = i + 8 + d.readUInt32BE(i + 4);
    const ev = [];
    let j = i + 8,
      t = 0,
      st = 0;
    while (j < end) {
      let dt;
      [dt, j] = vlq(j);
      t += dt;
      const b = d[j];
      if (b === 0xff) {
        const type = d[j + 1];
        let len, p;
        [len, p] = vlq(j + 2);
        if (type === 0x51) tempos.push([t, (d[p] << 16) | (d[p + 1] << 8) | d[p + 2]]);
        j = p + len;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) {
        let len, p;
        [len, p] = vlq(j + 1);
        j = p + len;
        continue;
      }
      if (b & 0x80) st = d[j++];
      const n = (st & 0xf0) === 0xc0 || (st & 0xf0) === 0xd0 ? 1 : 2;
      ev.push([t, st & 0xf0, d[j], d[j + 1]]);
      j += n;
    }
    tracks.push(ev);
    i = end;
  }
  tempos.sort((a, b) => a[0] - b[0]);
  const sec = (tick) => {
    let s = 0,
      last = 0,
      us = 500000;
    for (const [tt, u] of tempos) {
      if (tt > tick) break;
      s += ((tt - last) * us) / div / 1e6;
      last = tt;
      us = u;
    }
    return s + ((tick - last) * us) / div / 1e6;
  };
  const out = [];
  tracks.forEach((ev, ti) => {
    let pedal = false;
    const held = new Map();
    for (const [t, type, a, b] of ev) {
      if (type === 0xb0 && a === 64) pedal = b >= 64;
      else if (type === 0x90 && b > 0) held.set(a, t);
      else if ((type === 0x80 || (type === 0x90 && b === 0)) && held.has(a)) {
        out.push({ midi: a, hand: handOfTrack[ti], on: sec(held.get(a)), off: sec(t), pedal });
        held.delete(a);
      }
    }
  });
  return out;
}

test('비가 그친 복도: 페달을 뗀 구간에서 놓은 음은 놓을 때 끝나고, 마지막 화음 앞의 음이 그 화음으로 번지지 않는다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const data = raw('after-the-rain-corridor');
  const P = readPiece(data);
  // 원본 MIDI: CC64가 69.136초에 꺼진 뒤 곡 끝까지 다시 켜지지 않는다
  expect(data.pedalUp.at(-1)).toEqual([69.136, null]);
  expect(pedalUpAt(P.pedalUp, 75)).toBe(true);

  // 원본 MIDI에서 페달이 올라간 채 놓은 음은 모두 놓을 때 사그라든다. 다시 밟는 틱에 놓은 음(놓기가 밟기보다 먼저)도 포함한다
  const rel = releases('../integration/sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.midi', [0, 1, 0]);
  const dry = rel.filter((r) => !r.pedal);
  expect(dry.length).toBeGreaterThan(20);
  let boundary = 0;
  for (const r of dry) {
    const n = P.notes.find((x) => x.midi === r.midi && x.hand === r.hand && Math.abs(x.t - r.on) < 0.002);
    expect(n, `${r.midi} @${r.on.toFixed(3)}`).toBeTruthy();
    expect(n.ring, `${r.midi} @${r.on.toFixed(3)} 놓음 ${r.off.toFixed(3)}`).toBeLessThanOrEqual(r.off + 0.003);
    if (data.pedalUp.some(([, b]) => b !== null && Math.abs(b - r.off) < 0.002)) boundary++;
  }
  // 리뷰의 둘째 재현: 4.091초(다시 밟는 틱)에 놓는 오른손 D(74)
  const d74 = P.notes.find((n) => n.midi === 74 && n.hand === 1 && Math.abs(n.t + n.d - 4.091) < 0.002);
  expect(d74).toBeTruthy();
  expect(d74.ring).toBeLessThanOrEqual(4.091 + 0.003);
  expect(boundary).toBeGreaterThanOrEqual(16);
  // 리뷰의 재현: 35마디 오른손 F(65)는 72.476초에 놓고, 그 뒤로 울리지 않는다
  const f = P.notes.find((n) => n.midi === 65 && n.hand === 1 && n.t > 69 && n.t < 72.4);
  expect(f).toBeTruthy();
  expect(f.ring).toBeLessThanOrEqual(72.476 + 1e-6);
  // 마지막 화음(72.476초)보다 먼저 친 음은 모두 그 화음 전에 사그라든다
  const last = Math.max(...P.notes.map((n) => n.t));
  for (const n of P.notes.filter((n) => n.t < last - 1e-6)) expect(n.ring, `${n.midi} @${n.t}`).toBeLessThanOrEqual(last + 1e-6);
});

test('비가 그친 복도: 연주자의 오른발은 페달을 떼어 두는 구간에서 뗀 채, 그 밖에서는 밟고 있다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const P = readPiece(raw('after-the-rain-corridor'));
  const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
  for (const [a, b] of P.pedalUp) {
    const end = Math.min(b, lastNote + 1.5);
    for (let m = a + 0.01; m < end; m += 0.05) expect(pedalAt(P, m, lastNote), `${m.toFixed(2)}초`).toBe(0);
  }
  // 19마디(36.136~38.864초 뗀 채)의 앞뒤는 밟고 있다
  expect(pedalAt(P, 35.5, lastNote)).toBe(1);
  expect(pedalAt(P, 39.5, lastNote)).toBe(1);
});

test('페달 구간이 없는 곡은 그대로: 떼어 두는 구간이 비어 있고 발은 갈이 순간에만 뗀다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const P = readPiece(raw('la-rue-des-souvenirs'));
  expect(P.pedalUp).toEqual([]);
  const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
  const l = P.lifts[3];
  expect(pedalAt(P, l, lastNote)).toBe(0);
  expect(pedalAt(P, l + 0.5, lastNote)).toBe(1);
});

// 접어 둔 무도회(#187): MIDI 트랙 0은 템포, 1은 오른손 보표, 2는 왼손 보표
const VALSE_MIDI = '../integration/sources/valse-en-re-mineur/valse-en-re-mineur.mid';

function checkMidiNotes(data, rel) {
  // 음 하나하나가 시작·끝·손까지 MIDI와 같다(반올림 1ms)
  expect(data.notes).toHaveLength(rel.length);
  const used = new Set();
  for (const r of rel) {
    const i = data.notes.findIndex(([midi, t, d, hand], k) =>
      !used.has(k) && midi === r.midi && hand === r.hand && Math.abs(t - r.on) < 0.0011 && Math.abs(t + d - r.off) < 0.0021);
    expect(i, `${r.midi} @${r.on.toFixed(3)}`).toBeGreaterThanOrEqual(0);
    used.add(i);
  }
}

test('세 사람의 크리스마스의 양손 601음과 페달 해제 시각이 원본 MIDI에 맞는다', () => {
  const data = raw('christmas-for-three');
  const rel = releases('../integration/sources/christmas-for-three/christmas-for-three.mid', [0, 1, 0]);
  expect(rel).toHaveLength(601);
  checkMidiNotes(data, rel);
  const piece = readPiece(data);
  expect(piece.bars).toHaveLength(56);
  expect(piece.length).toBeCloseTo(217.607, 3);
  expect(data.pedalUp).toHaveLength(75);
  expect(data.pedalUp.at(-1)).toEqual([217.383, null]);
  for (const r of rel) {
    expect(pedalUpAt(piece.pedalUp, r.off), `${r.midi} @ ${r.off}`).toBe(!r.pedal);
  }
});

test('접어 둔 무도회: 곡 데이터의 음표·손이 원본 MIDI와 같고, 템포 변화(♩=108→100→92→84)와 마지막 화음 시각이 맞는다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const data = raw('valse-en-re-mineur');
  checkMidiNotes(data, releases(VALSE_MIDI, [0, 1, 0]));
  // 첫 타건은 0초 왼손 D3, 81마디 코다(♩=100)·85마디 poco più lento(♩=92)·87마디 calando(♩=84)
  expect(data.notes[0]).toEqual([50, 0, 0.556, 0]);
  expect(data.bars).toHaveLength(88);
  expect(data.bars[80]).toBeCloseTo(133.333, 3);
  expect(data.bars[81] - data.bars[80]).toBeCloseTo(1.8, 3);
  expect(data.bars[84]).toBeCloseTo(140.533, 3);
  expect(data.bars[85] - data.bars[84]).toBeCloseTo(1.957, 3);
  expect(data.bars[86]).toBeCloseTo(144.446, 3);
  // 마지막 화음(88마디 D–A / F–A–D)은 146.589초에 치고 MIDI의 늘임(+4박)까지 151.589초에 놓는다
  const last = data.notes.filter(([, t]) => Math.abs(t - data.bars[87]) < 1e-6).map(([midi]) => midi).sort((a, b) => a - b);
  expect(last).toEqual([38, 45, 65, 69, 74]);
  expect(data.duration).toBeCloseTo(151.589, 3);
  const P = readPiece(data);
  expect(P.length).toBeCloseTo(151.589, 3);
});

test('접어 둔 무도회: 마디마다 끝에서 페달을 떼어 두고, 그 사이 놓은 음은 다음 마디로 번지지 않는다', ({ isMobile }) => {
  test.skip(isMobile, '곡 데이터 계산: 데스크톱 한 번');
  const data = raw('valse-en-re-mineur');
  const P = readPiece(data);
  // 페달 갈이 없이 88마디 모두 '밟기 → 셋째 박 무렵 떼기'이고, 마지막만 곡 끝까지 뗀다
  expect(data.lifts).toEqual([]);
  expect(data.pedalUp).toHaveLength(88);
  expect(data.pedalUp.at(-1)).toEqual([151.232, null]);
  for (const [a, b] of data.pedalUp.slice(0, -1)) {
    expect(data.bars.some((t) => Math.abs(t - b) < 0.002), `${a}→${b}`).toBe(true);
  }
  const rel = releases(VALSE_MIDI, [0, 1, 0]);
  const dry = rel.filter((r) => !r.pedal);
  expect(dry.length).toBeGreaterThan(100);
  for (const r of dry) {
    const n = P.notes.find((x) => x.midi === r.midi && x.hand === r.hand && Math.abs((x.scoreT ?? x.t) - r.on) < 0.002);
    expect(n, `${r.midi} @${r.on.toFixed(3)}`).toBeTruthy();
    expect(n.ring, `${r.midi} @${r.on.toFixed(3)} 놓음 ${r.off.toFixed(3)}`).toBeLessThanOrEqual(r.off + 0.003);
  }
  const lastNote = Math.max(...P.notes.map((n) => n.t + n.d));
  for (const [a, b] of P.pedalUp) {
    const end = Math.min(b, lastNote + 1.5);
    for (let m = a + 0.01; m < end; m += 0.05) expect(pedalAt(P, m, lastNote), `${m.toFixed(2)}초`).toBe(0);
  }
  // 마디 가운데(둘째 박)는 밟고 있다
  expect(pedalAt(P, data.bars[40] + 0.8, lastNote)).toBe(1);
});
