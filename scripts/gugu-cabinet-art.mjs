// 〈종로 구구주의보〉 오락기(src/street/cabinet.ts)에 붙이는 그림 한 장: 브라운관 화면, 머리 간판, 옆면 주의 표지.
// 화면은 게임의 공유 그림(public/jongno-gugu/og.jpg)에서 잘라 쓴다.
//   node scripts/gugu-cabinet-art.mjs → public/street/gugu-cabinet.webp
// 크롬 실행 파일을 따로 쓰려면 PW_EXECUTABLE=/path/to/chrome
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

const data = async (path, type) => `data:${type};base64,${(await readFile(path)).toString('base64')}`;
const shot = await data('public/jongno-gugu/og.jpg', 'image/jpeg');
const font = await data('node_modules/@fontsource/black-han-sans/files/black-han-sans-korean-400-normal.woff2', 'font/woff2');
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE || undefined });
const page = await browser.newPage();
const webp = await page.evaluate(async ({ shot, font }) => {
  const INK = '#1b1730', YELLOW = '#ffe23d';
  const face = new FontFace('Sign', `url(${font})`);
  document.fonts.add(await face.load());
  const img = new Image();
  img.src = shot;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  const dots = (x, y, w, h, color, size) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.fillStyle = color;
    for (let j = 0, v = y; v < y + h + 9; v += 9, j++) {
      for (let u = x - (j % 2) * 9; u < x + w + 9; u += 18) {
        c.beginPath();
        c.arc(u, v, size((v - y) / h), 0, 7);
        c.fill();
      }
    }
    c.restore();
  };
  // 화면(왼쪽 위 512×318): 로고와 큰 비둘기가 드는 자리
  c.drawImage(img, 55, 0, 1014, 630, 0, 0, 512, 318);
  c.fillStyle = '#05172a30';
  for (let y = 0; y < 318; y += 4) c.fillRect(0, y, 512, 1);
  // 간판(왼쪽 아래 512×194)
  c.fillStyle = YELLOW;
  c.fillRect(0, 318, 512, 194);
  dots(0, 318, 512, 194, '#ff9f1c', (t) => 1 + t * 5.4);
  c.textAlign = 'center';
  c.lineJoin = 'round';
  const title = (text, x, y, size, fill) => {
    c.font = `${size}px Sign`;
    c.strokeStyle = '#fff';
    c.lineWidth = size * 0.3;
    c.strokeText(text, x, y);
    c.strokeStyle = INK;
    c.lineWidth = size * 0.17;
    c.strokeText(text, x, y);
    c.fillStyle = fill;
    c.fillText(text, x, y);
  };
  title('종로', 256, 388, 56, '#fff');
  title('구구주의보', 256, 489, 106, YELLOW);
  // 옆면(오른쪽 512×512): 노란 바탕에 비둘기 주의 표지
  c.fillStyle = YELLOW;
  c.fillRect(512, 0, 512, 512);
  dots(512, 250, 512, 262, '#ffbf2b', (t) => t * 6);
  // 몸통과 비둘기에 칠할 색 견본(cabinet.ts의 PAINT와 같은 순서). 견본 가운데 한 점만 읽는다
  ['#7d88a8', '#a9b2c8', '#2f9f78', '#a45ab8', '#f0563c'].forEach((color, i) => {
    c.fillStyle = color;
    c.fillRect(512 + i * 44, 0, 44, 28);
  });
  const tri = (inset, color) => {
    const cx = 768, top = 46 + inset * 2, base = 446 - inset, half = 236 - inset * 1.73;
    c.beginPath();
    c.moveTo(cx, top);
    c.lineTo(cx + half, base);
    c.lineTo(cx - half, base);
    c.closePath();
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = 34;
    c.fill();
    c.stroke();
  };
  tri(0, INK);
  tri(9, '#e32b22');
  tri(36, '#fff');
  c.save();
  c.translate(768, 352);
  c.scale(1.12, 1.12);
  c.fillStyle = INK;
  c.beginPath(); // 부리를 왼쪽으로 둔 비둘기 옆모습
  c.moveTo(-74, -58);
  c.quadraticCurveTo(-60, -72, -54, -74);
  c.quadraticCurveTo(-44, -98, -20, -88);
  c.quadraticCurveTo(-4, -80, -4, -58);
  c.quadraticCurveTo(2, -36, 30, -26);
  c.quadraticCurveTo(62, -14, 104, 26);
  c.lineTo(98, 40);
  c.quadraticCurveTo(66, 32, 52, 34);
  c.quadraticCurveTo(22, 54, -12, 44);
  c.quadraticCurveTo(-52, 30, -50, -14);
  c.quadraticCurveTo(-48, -38, -54, -54);
  c.closePath();
  c.fill();
  c.lineWidth = 7;
  c.strokeStyle = INK;
  for (const x of [-14, 12]) {
    c.beginPath();
    c.moveTo(x, 40);
    c.lineTo(x - 4, 70);
    c.moveTo(x - 20, 71);
    c.lineTo(x + 8, 71);
    c.stroke();
  }
  c.fillStyle = '#ff9f1c';
  c.beginPath();
  c.arc(-32, -70, 7, 0, 7);
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(-14, -2);
  c.quadraticCurveTo(20, 26, 62, 20);
  c.stroke();
  c.restore();
  return canvas.toDataURL('image/webp', 0.78).split(',')[1];
}, { shot, font });
await browser.close();
const out = 'public/street/gugu-cabinet.webp';
await writeFile(out, Buffer.from(webp, 'base64'));
console.log(out, Math.round(webp.length * 0.75 / 1024) + 'KB');
