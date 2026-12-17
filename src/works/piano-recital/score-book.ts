// 보면대의 소품용 축약보. 같은 음표의 기보 시작점·높이와 마디 경계를
// 양쪽 페이지에 나누어 그린다. 연습용 운지는 follow.ts가 맡는다.
import * as THREE from 'three';
import { dynName, type Piece } from './piece';

const ROWS = 4;
const PER_SPREAD = 2 * ROWS;

/** 마지막 쪽도 비지 않게 한 줄에 2~3마디씩 배분한다. 각 줄의 첫 마디는 0부터. */
export function scoreLayout(bars: number) {
  const count = Math.max(1, Math.ceil(bars / (3 * PER_SPREAD)));
  const rows = count * PER_SPREAD;
  const starts = Array.from({ length: rows + 1 }, (_, i) => Math.round(i * bars / rows));
  return {
    starts,
    spreadAt(bar: number) {
      for (let i = 1; i < count; i++) if (bar < starts[i * PER_SPREAD]) return i - 1;
      return count - 1;
    },
  };
}

const degree = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const sharp = [1, 3, 6, 8, 10];

export function scoreBook(piece: Piece, title: string, by: string, meter: string | null) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 672;
  const g = c.getContext('2d')!;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const { starts, spreadAt } = scoreLayout(piece.bars.length);
  const [numerator, denominator] = (meter ?? '4/4').split('/').map(Number);
  const notes = piece.bars.map((): Piece['notes'] => []);
  for (const n of piece.notes) notes[piece.barAt(n.scoreT ?? n.t)].push(n);
  const ink = '#3d3026';
  const paper = g.createLinearGradient(0, 0, c.width, 0);
  paper.addColorStop(0, '#d6c9ae');
  paper.addColorStop(.18, '#f5eedf');
  paper.addColorStop(.47, '#e9dfcb');
  paper.addColorStop(.5, '#aa937a');
  paper.addColorStop(.53, '#e9dfcb');
  paper.addColorStop(.79, '#faf3e1');
  paper.addColorStop(1, '#dccdb3');
  const line = (x: number, y: number, x1: number, y1: number, width = 1) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x1, y1);
    g.lineWidth = width;
    g.stroke();
  };
  const treble = new Path2D('M15 35 C-4 26 15 11 18 23 C21 37 1 37 4 21 C7 10 24 6 14 -10 Q8 -7 11 7 L17 40 Q17 48 9 45 Q5 42 9 40');
  const bass = new Path2D('M5 10 C1 -4 23 -1 16 14 Q13 22 4 25 M4 9 Q7 6 9 10 L5 12 Z M20 4 h3 M20 12 h3');

  function row(index: number, y: number) {
    const from = starts[index], to = starts[index + 1];
    if (from === to) return;
    g.font = 'italic 13px serif';
    g.fillText(String(from + 1), 35, y - 12);
    g.fillText(dynName(piece.level(piece.bars[from])), 76, y + 54);
    line(35, y, 35, y + 95, 1.5);
    for (let j = 0; j < 2; j++) {
      const top = y + 67 * j;
      for (let i = 0; i < 5; i++) line(35, top + i * 7, 479, top + i * 7);
      g.save();
      g.translate(37, top);
      g.lineWidth = 2.6;
      g.stroke(j ? bass : treble);
      if (index === 0) {
        g.font = 'bold 15px serif';
        g.fillText(String(numerator), 26, 13);
        g.fillText(String(denominator), 26, 27);
      }
      g.restore();
    }
    const w = (479 - 76) / (to - from);
    for (let b = from; b < to; b++) {
      const left = 76 + (b - from) * w;
      line(left + w, y, left + w, y + 95, 1.4);
      const start = piece.bars[b];
      const span = (piece.bars[b + 1] ?? piece.length) - start;
      for (const n of notes[b]) {
        const x = left + 10 + (w - 18) * ((n.scoreT ?? n.t) - start) / span;
        const base = n.hand ? y + 28 : y + 95;
        const step = Math.floor(n.midi / 12) * 7 + degree[n.midi % 12] - (n.hand ? 37 : 25);
        const at = base - 3.5 * step;
        for (let j = -2; j >= step; j -= 2) line(x - 7, base - j * 3.5, x + 7, base - j * 3.5);
        for (let j = 10; j <= step; j += 2) line(x - 7, base - j * 3.5, x + 7, base - j * 3.5);
        if (sharp.includes(n.midi % 12)) {
          g.font = 'bold 14px serif';
          g.fillText('#', x - 12, at + 5);
        }
        const quarters = n.d / span * numerator * 4 / denominator;
        g.beginPath();
        g.ellipse(x, at, 4.6, 3.2, -.36, 0, Math.PI * 2);
        if (quarters < 1.72) g.fill();
        else { g.lineWidth = 1.9; g.stroke(); }
        if (quarters > 3.7) continue;
        const dir = step < 4 ? 1 : -1;
        const stem = x + dir * 4;
        line(stem, at, stem, at - dir * 22, 1.45);
        if (quarters < .73) line(stem, at - dir * 22, stem + 5, at - dir * 16, 2.4);
      }
    }
  }
  let spread = -1;
  const show = (bar: number) => {
    const target = spreadAt(bar);
    if (spread === target) return;
    spread = target;
    g.fillStyle = paper;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = g.strokeStyle = ink;
    for (let page = 0; page < 2; page++) {
      const number = spread * 2 + page;
      g.save();
      g.translate(512 * page, 0);
      g.textAlign = 'center';
      g.font = number ? 'italic 18px serif' : 'bold 23px serif';
      g.fillText(title, 256, 35, 390);
      g.textAlign = 'left';
      g.font = 'italic 13px serif';
      g.fillText(by, 385, 55, 92);
      for (let j = 0; j < ROWS; j++) row(number * ROWS + j, 86 + 142 * j);
      g.fillText(String(number + 1), 251, 646);
      g.restore();
    }
    map.needsUpdate = true;
  };
  show(0);
  return { map, show };
}
