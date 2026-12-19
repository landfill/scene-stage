export const caps = [
  { id: 'felipe', name: '펠리페', color: '#256af9', light: '#acdfff', dark: '#032691' },
  { id: 'todd', name: '토드', color: '#abde18', light: '#dcff78', dark: '#548701' },
  { id: 'alfred', name: '알프레드', color: '#ffca17', light: '#fff49e', dark: '#d48002' },
  { id: 'jojo', name: '조조', color: '#ff459b', light: '#ffadd0', dark: '#b70954' },
] as const;

// 네 가지를 한 번씩 만나는 한 묶음. 다 모으면 다음 묶음을 새 순서로 시작한다.
export function drawCap(counts: number[], random = Math.random) {
  const fewest = Math.min(...counts);
  const left = counts.flatMap((count, i) => count === fewest ? [i] : []);
  return left[Math.floor(random() * left.length)];
}

// 견본, 수집함과 실물 크기로 펼친 키링을 같은 200×200 좌표에서 그린다.
export function drawCharm(g: CanvasRenderingContext2D, cap: typeof caps[number]) {
  const ink = '#17151c';
  const body = g.createRadialGradient(70, 48, 0, 83, 67, 127);
  body.addColorStop(0, cap.light);
  body.addColorStop(0.44, cap.color);
  body.addColorStop(0.8, cap.color);
  body.addColorStop(1, cap.dark);
  const black = g.createLinearGradient(52, 41, 88, 121);
  black.addColorStop(0, '#4e4850');
  black.addColorStop(0.38, '#1a191e');
  black.addColorStop(1, '#09090c');
  const oval = (x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    g.fillStyle = fill;
    g.fill();
  };
  const shape = (d: string, fill: CanvasGradient) => {
    g.fillStyle = fill;
    g.fill(new Path2D(d));
  };
  const eye = (x: number, y: number, rx: number, ry: number) => {
    oval(x, y, rx, ry, black);
    oval(x - rx * .24, y - ry * .57, rx * .26, ry * .16, '#ffffffbf');
  };
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = ink;
  g.lineWidth = 4.5;
  switch (cap.id) {
    case 'felipe':
      shape('M32 92 C20 59 50 32 82 42 C107 17 160 35 159 72 C194 74 205 121 173 139 C182 172 136 196 109 177 C89 194 48 185 43 153 C2 151 -2 107 32 92Z', body);
      eye(86, 104, 6, 12);
      eye(114, 104, 6, 12);
      g.translate(122, 41);
      g.rotate(0.32);
      shape('M-52 5 Q-57 -22 -4 -24 Q-5 -38 1 -38 Q7 -37 4 -24 Q52 -21 50 6 Q46 19 0 14 Q-46 16 -52 5Z', black);
      break;
    case 'todd':
      shape('M39 59 C37 21 74 7 93 36 L108 36 C130 6 169 24 162 60 C215 106 188 180 101 181 C11 182 -13 105 39 59Z', body);
      for (const x of [66, 134]) {
        oval(x, 49, 19, 17, '#fffef2');
        eye(x < 100 ? x + 4 : x - 4, 48, 10, 10);
      }
      break;
    case 'alfred':
      shape('M63 38 C80 6 120 6 137 38 L185 125 Q208 179 148 181 L52 181 Q-8 179 15 125Z', body);
      g.stroke(new Path2D('M50 81 Q55 77 60 80 M88 78 Q100 69 112 78 M140 80 Q145 77 150 81'));
      for (const x of [75, 125]) {
        g.beginPath();
        g.ellipse(x, 77, 21, 25, 0, 0, 2 * Math.PI);
        g.stroke();
        g.beginPath();
        g.moveTo(x - 8, 79);
        g.quadraticCurveTo(x, 84, x + 8, 79);
        g.stroke();
      }
      shape('M97 141 Q56 111 61 146 Q56 179 97 152 L103 152 Q144 179 139 146 Q144 111 103 141Z', black);
      oval(100, 146, 7, 9, ink);
      break;
    case 'jojo':
      shape('M100 44 C59 -1 4 27 7 82 C8 117 65 164 87 178 Q100 188 113 178 C136 164 192 117 193 82 C196 27 141 -1 100 44Z', body);
      g.stroke(new Path2D('M89 88 Q100 69 111 88'));
      for (const x of [70, 130]) {
        eye(x, 89, 22, 22);
        g.beginPath();
        g.arc(x, 89, 22, 0, Math.PI * 2);
        g.stroke();
      }
  }
  g.restore();
}
