// VCSL Knight 업라이트. 왈츠에서 실제로 쓰는 두 강약과 건반 해제, 페달 녹음만 한 번에 받는다.
// scripts/knight-samples.py로 만든 묶음의 목차 뒤에는 독립적으로 디코딩할 수 있는 MP3가 이어진다.
import type { Note } from './piece';

export const root = (midi: number, step = 4) => 29 + step * Math.round((midi - 29) / step);
export const strike = (n: Note) => `v${n.v < .60 ? 1 : 2}-${root(n.midi)}`;
export const release = (n: Note) => `r-${root(n.midi, 8)}`;

export async function loadKnight(ac: AudioContext, notes: Note[], signal: AbortSignal, progress: (p: number) => void) {
  const res = await fetch('/piano/knight.bin', { signal });
  if (!res.ok) throw Error(`Knight HTTP ${res.status}`);
  const data = await res.arrayBuffer();
  const bytes = new DataView(data).getUint32(0, true);
  const index: [string, number][] = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, bytes)));
  let start = 4 + bytes;
  const files = new Map<string, ArrayBuffer>();
  for (const [name, size] of index) {
    if (size <= 0 || !Number.isInteger(size) || start + size > data.byteLength) throw Error('Knight sample size');
    files.set(name, data.slice(start, start + size));
    start += size;
  }
  const needed = new Set(['pedal-on', 'pedal-off']);
  for (const n of notes) {
    needed.add(strike(n));
    needed.add(release(n));
  }
  if (start !== data.byteLength || [...needed].some(key => !files.has(key))) throw Error('Knight sample index');
  const samples = new Map<string, AudioBuffer>();
  const decoded = await Promise.allSettled([...needed].map(async key => {
    const buf = await ac.decodeAudioData(files.get(key)!);
    if (signal.aborted) return;
    samples.set(key, buf);
    progress(samples.size / needed.size);
  }));
  if (decoded.some(d => d.status === 'rejected')) throw Error('Knight sample decode');
  return samples;
}
