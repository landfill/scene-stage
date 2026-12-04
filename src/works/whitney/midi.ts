// 원본: landfill/whitney @ 1b1627a 의 src/midi.ts (그대로 옮김)
// 최소한의 표준 MIDI 파일(SMF) 파서.
export interface SmfNote { tick: number; dur: number; pitch: number; vel: number; ch: number }
export interface SmfTrack { name: string; notes: SmfNote[]; texts: [number, string][]; lyrics: [number, string][]; program: number | null; drum: boolean }
export interface Smf { ppq: number; tempos: [number, number][]; tracks: SmfTrack[] }

export function parseSmf(b: Uint8Array): Smf {
  let p = 0;
  const str = (n: number) => { const s = String.fromCharCode(...b.subarray(p, p + n)); p += n; return s; };
  const u32 = () => { const v = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; p += 4; return v; };
  const u16 = () => { const v = (b[p] << 8) | b[p + 1]; p += 2; return v; };
  const vlq = () => { let v = 0, x: number; do { x = b[p++]; v = (v << 7) | (x & 0x7f); } while (x & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('MIDI 파일이 아닙니다');
  const hl = u32(); u16(); const ntr = u16(); const ppq = u16(); p = 8 + hl;
  const tempos: [number, number][] = [];
  const tracks: SmfTrack[] = [];
  for (let t = 0; t < ntr; t++) {
    if (str(4) !== 'MTrk') break;
    const len = u32(); const end = p + len;
    let tick = 0, run = 0;
    const on = new Map<number, [number, number]>();
    const tr: SmfTrack = { name: '', notes: [], texts: [], lyrics: [], program: null, drum: false };
    while (p < end) {
      tick += vlq();
      let st = b[p];
      if (st < 0x80) st = run; else { p++; if (st < 0xf0) run = st; }
      if (st === 0xff) {
        const ty = b[p++]; const l = vlq();
        const data = b.subarray(p, p + l);
        if (ty === 0x51 && l >= 3) tempos.push([tick, 60000000 / ((data[0] << 16) | (data[1] << 8) | data[2])]);
        else if (ty === 0x03) tr.name = String.fromCharCode(...data).trim();
        else if (ty === 0x01) tr.texts.push([tick, String.fromCharCode(...data)]);
        else if (ty === 0x05) tr.lyrics.push([tick, String.fromCharCode(...data)]);
        p += l;
      } else if (st === 0xf0 || st === 0xf7) { const l = vlq(); p += l; }
      else {
        const hi = st & 0xf0, ch = st & 0x0f;
        if (hi === 0x90 || hi === 0x80) {
          const n = b[p++], v = b[p++];
          if (ch === 9) tr.drum = true;
          const key = ch * 128 + n;
          if (hi === 0x90 && v > 0) on.set(key, [tick, v]);
          else if (on.has(key)) { const [t0, vel] = on.get(key)!; on.delete(key); tr.notes.push({ tick: t0, dur: tick - t0, pitch: n, vel, ch }); }
        } else if (hi === 0xc0) { const pg = b[p++]; if (tr.program === null && ch !== 9) tr.program = pg; }
        else if (hi === 0xd0) p += 1; else p += 2;
      }
    }
    p = end;
    tracks.push(tr);
  }
  tempos.sort((a, c) => a[0] - c[0]);
  return { ppq, tempos, tracks };
}

/** tick → 초 (템포 변화 반영) */
export function makeTickToSec(ppq: number, tempos: [number, number][]) {
  const tm = tempos.length ? tempos : ([[0, 120]] as [number, number][]);
  return (tick: number) => {
    let s = 0, lastT = 0, bpm = tm[0][1];
    for (const [tt, bp] of tm) { if (tt >= tick) break; s += ((tt - lastT) / ppq) * (60 / bpm); lastT = tt; bpm = bp; }
    return s + ((tick - lastT) / ppq) * (60 / bpm);
  };
}
