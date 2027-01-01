// 결말 공유 카드: 장면 한 컷 + 대사 + 등급 + 점수를 이미지 한 장으로 그린다
import type { Game } from './game';

const INK = '#1B1730', W = 1080, H = 1350;
export const PANEL = { x: 40, y: 40, w: 1000, h: 770 };
type X = CanvasRenderingContext2D;
export interface Card { url: string; file: File; text: string }

const BG: Record<string, string> = { S: '#FFE23D', A: '#7FD8F6', B: '#FFB65C', C: '#A79FDC', late: '#A79FDC', dirty: '#9FD0A6' };

function poly(x: X, p: number[][], fill: string, lw = 10) { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = fill; x.fill(); if (lw) { x.lineWidth = lw; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); } }
/** 만화 제목 글자 (화면의 letter()와 같은 모양) */
function letter(x: X, t: string, cx: number, base: number, size: number, max: number, fill: string, shade: string) {
  const width = (s: number) => { x.font = `${s}px "Black Han Sans"`; return [...t].map(c => (c === ' ' ? s * .28 : x.measureText(c).width) * .93); };
  let ws = width(size); const sum = ws.reduce((a, b) => a + b, 0); if (sum > max) { size *= max / sum; ws = width(size); }
  let px = cx - ws.reduce((a, b) => a + b, 0) / 2; const at = ws.map(w => { const r = px + w / 2; px += w; return r; });
  const g = x.createLinearGradient(0, -size * .78, 0, size * .1); g.addColorStop(.56, fill); g.addColorStop(.56, shade); x.textAlign = 'center'; x.lineJoin = 'round';
  const pass = (f: () => void, dx = 0, dy = 0) => [...t].forEach((c, i) => { if (c === ' ') return; x.save(); x.translate(at[i] + dx, base + dy + Math.sin(i * 2.3 + 1) * size * .05); x.rotate(Math.sin(i * 1.9 + .4) * 4 * Math.PI / 180); x.transform(1, 0, Math.tan(-7 * Math.PI / 180), 1, 0, 0); x.font = `${size}px "Black Han Sans"`; (f as any)(c); x.restore(); });
  const line = (col: string, lw: number) => ((c: string) => { x.strokeStyle = col; x.lineWidth = lw; x.strokeText(c, 0, 0); }) as any;
  pass(line('#fff', size * .32)); pass(line(INK, size * .18)); pass(line(INK, size * .18), size * .03, size * .04); pass(((c: string) => { x.fillStyle = g; x.fillText(c, 0, 0); }) as any);
}
/** 어절을 지키며 줄을 나눈다. 짝이 맞게 가장 고른 폭을 고른다 */
function wrap(x: X, t: string, max: number): string[] {
  const words = t.split(' '), fit = (m: number) => { const out: string[] = []; let l = ''; for (const w of words) { const n = l ? l + ' ' + w : w; if (l && x.measureText(n).width > m) { out.push(l); l = w; } else l = n; } out.push(l); return out; };
  const n = fit(max).length; let m = max; while (m > 120 && fit(m - 20).length === n) m -= 20; return fit(m);
}
function bubble(x: X, lines: { t: string; s: number }[], cx: number, top: number, tail: [number, number]) {
  let w = 0, h = 0; for (const l of lines) { x.font = `${l.s}px "Do Hyeon"`; w = Math.max(w, x.measureText(l.t).width); h += l.s * 1.24; } w += 84; h += 50; const l = Math.max(PANEL.x + 26, Math.min(PANEL.x + PANEL.w - 26 - w, cx - w / 2)), r = 46;
  const b = Math.max(l + 90, Math.min(l + w - 90, tail[0])); const path = () => { x.beginPath(); x.moveTo(l + r, top); x.arcTo(l + w, top, l + w, top + h, r); x.arcTo(l + w, top + h, l, top + h, r); x.lineTo(b + 30, top + h); x.lineTo(tail[0], tail[1]); x.lineTo(b - 26, top + h); x.arcTo(l, top + h, l, top, r); x.arcTo(l, top, l + w, top, r); x.closePath(); };
  path(); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 9; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke(); let y = top + 25; x.textAlign = 'center'; x.fillStyle = INK; for (const q of lines) { x.font = `${q.s}px "Do Hyeon"`; x.fillText(q.t, l + w / 2, y + q.s * .96); y += q.s * 1.24; }
}

export async function drawCard(G: Game): Promise<Card> {
  const R = G.res, shot = G.shot, win = R.why === 'win', met = win || R.why === 'break', key: string = win ? R.tier : R.why === 'break' ? 'C' : R.why;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d')!;
  let say: string[] = R.why === 'break' ? G.says.slice(-2) : [R.quote]; let who = ''; if (R.why === 'dirty') { const [a, ...b] = String(R.quote).split(': '); who = a; say = [b.join(': ')]; }
  const stats: [string, string][] = [['옷 청결도', R.clean + '%'], ['피한 횟수', R.dodged + '번'], met ? ['애프터 확률', R.af + '%'] : ['걸은 거리', R.dist + 'm']]; const score = R.score.toLocaleString() + '점', host = G.env.link.replace(/^https?:\/\/|\/$/g, '');
  const all = [...say, who, R.rank[0], R.rank[1], ...stats.flat(), '점수', score, '종로 구구주의보', host].join(''); await Promise.all([document.fonts.load('40px "Black Han Sans"', all), document.fonts.load('40px "Do Hyeon"', all)]).catch(() => 0);
  // 바탕과 망점
  x.fillStyle = BG[key]; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(27,23,48,.13)'; for (let j = 0, y = 850; y < H + 20; y += 17, j++) { const s = 1.2 + (y - 850) / 500 * 5.4; for (let i = -1; i < W / 34 + 1; i++) { x.beginPath(); x.arc(i * 34 + (j % 2) * 17, y, s, 0, 7); x.fill(); } }
  // 장면
  const P = PANEL, edge = [[P.x, P.y + 6], [P.x + P.w, P.y], [P.x + P.w - 6, P.y + P.h - 4], [P.x + 5, P.y + P.h]]; x.save(); x.beginPath(); edge.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.clip(); if (shot) x.drawImage(shot, P.x, P.y, P.w, P.h); else { x.fillStyle = '#4FC0EA'; x.fill(); } x.restore(); x.beginPath(); edge.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.lineWidth = 13; x.lineJoin = 'round'; x.strokeStyle = INK; x.stroke();
  // 말풍선
  const fs = say.join('').length > 34 ? 42 : 48; x.font = `${fs}px "Do Hyeon"`; const lines = say.flatMap(s => wrap(x, s, R.why === 'break' ? 500 : 760)).map(t => ({ t, s: fs })); if (who) lines.unshift({ t: who, s: 32 });
  const bot = P.y + 80 + lines.reduce((a, q) => a + q.s * 1.24, 0), tail: [number, number] = R.why === 'break' ? [P.x + 505, Math.max(P.y + 375, bot + 40)] : win ? [P.x + 440, bot + 44] : [P.x + P.w - 50, bot + 62]; bubble(x, lines, P.x + P.w * (win ? .5 : .7), P.y + 30, tail);
  // 등급
  const good = win && key !== 'B'; letter(x, R.rank[0], W / 2, 878, 176, 900, win ? '#FFE23D' : '#FF7A6B', win ? '#FF9F1C' : '#E32B22'); x.textAlign = 'center'; x.fillStyle = INK; x.font = '46px "Do Hyeon"'; x.fillText(R.rank[1], W / 2, 968);
  // 기록
  stats.forEach(([a, b], i) => { const l = 40 + i * 340, t = 1000, w = 320, h = 134; poly(x, [[l, t + 3], [l + w, t], [l + w - 3, t + h], [l + 4, t + h - 3]], i === 2 && met ? (good ? '#E32B22' : INK) : '#fff', 8); const on = i === 2 && met; x.textAlign = 'center'; x.fillStyle = on ? '#fff' : INK; x.font = '33px "Do Hyeon"'; x.fillText(a, l + w / 2, t + 46); x.font = '62px "Black Han Sans"'; x.fillText(b, l + w / 2, t + 110); });
  poly(x, [[40, 1156], [1040, 1152], [1036, 1256], [44, 1259]], INK, 0); x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = '44px "Do Hyeon"'; x.fillText('점수', 76, 1222); x.textAlign = 'right'; x.fillStyle = '#FFE23D'; x.font = '78px "Black Han Sans"'; x.fillText(score, 1004, 1233);
  x.fillStyle = INK; x.textAlign = 'left'; x.font = '42px "Black Han Sans"'; x.fillText('종로 구구주의보', 44, 1318); x.textAlign = 'right'; x.font = '40px "Do Hyeon"'; x.fillText(host, 1036, 1317);
  const url = cv.toDataURL('image/jpeg', .9), blob = await (await fetch(url)).blob().catch(() => null) ?? new Blob(); return { url, file: new File([blob], 'jongno-gugu.jpg', { type: 'image/jpeg' }), text: `[${R.rank[0]}] ${score}\n낙원동 비둘기를 뚫고 소개팅에 나가 보세요.\n${G.env.link}` };
}
