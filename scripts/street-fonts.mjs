// 거리와 비디오 가게 공용 글꼴을 만든다(#102): 고운바탕 400·700, 고운돋움 400에서 화면 문구(street-font-chars.mjs)와
// ASCII만 남겨 src/street/fonts/에 woff2 세 벌과 등록 모듈(street-fonts.ts)을 쓴다. @fontsource의 그 굵기 조각들 가운데
// 필요한 글자를 담은 것만 합쳐 자른다(scripts/street-fonts.py, fonttools).
// 같은 이름에 unicode-range를 붙여 FontFace로 등록한다. 원작에서 @fontsource를 불러도 이 글자들은 공용 글꼴에서 온다.
// CSS가 아니라 FontFace로 등록하는 까닭: document.fonts.load(글꼴, 글자)는 그 글자와 범위가 겹치는 조각을 다 받아서,
// 간판을 그리기 전에 부분 글꼴만 기다리려면 FontFace를 손에 쥐고 load()해야 한다.
// 배포 빌드에는 fonttools가 없어서 만든 파일을 커밋한다. 작품·문구를 바꿔 글자가 늘면 로컬에서 다시 돌린다.
//   node scripts/street-fonts.mjs        (fonttools 필요: brew install fonttools)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { streetChars } from './street-font-chars.mjs';

const OUT = 'src/street/fonts';
const FACES = [
  { family: 'Gowun Batang', weight: 400, css: 'node_modules/@fontsource/gowun-batang/400.css', out: 'gowun-batang-street-400.woff2' },
  { family: 'Gowun Batang', weight: 700, css: 'node_modules/@fontsource/gowun-batang/700.css', out: 'gowun-batang-street-700.woff2' },
  { family: 'Gowun Dodum', weight: 400, css: 'node_modules/@fontsource/gowun-dodum/400.css', out: 'gowun-dodum-street-400.woff2' },
];

mkdirSync(OUT, { recursive: true });
const chars = [...streetChars()].sort();
writeFileSync(`${OUT}/chars.txt`, chars.join('') + '\n');
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const textFile = `${OUT}/.text.txt`;
writeFileSync(textFile, ascii + chars.join(''));

// pyftsubset과 같은 파이썬(fonttools가 든)으로 돌린다
const pyftsubset = execFileSync('which', ['pyftsubset'], { encoding: 'utf8' }).trim();
const python = readFileSync(pyftsubset, 'utf8').split('\n')[0].replace(/^#!/, '').trim();

/** 코드포인트 목록 → unicode-range(이어진 것은 묶는다) */
function ranges(cps) {
  const out = [];
  const hex = (n) => n.toString(16).toUpperCase();
  for (let i = 0; i < cps.length; i++) {
    let j = i;
    while (j + 1 < cps.length && cps[j + 1] === cps[j] + 1) j++;
    out.push(i === j ? `U+${hex(cps[i])}` : `U+${hex(cps[i])}-${hex(cps[j])}`);
    i = j;
  }
  return out.join(', ');
}

const faces = [];
for (const f of FACES) {
  const cps = JSON.parse(execFileSync(python, ['scripts/street-fonts.py', f.css, textFile, `${OUT}/${f.out}`], { encoding: 'utf8' }));
  faces.push({ ...f, cps });
  const missing = [...ascii, ...chars].filter((c) => !cps.includes(c.codePointAt(0)));
  console.log(`${OUT}/${f.out}: ${cps.length}자, ${Math.round(statSync(`${OUT}/${f.out}`).size / 1024)}KB${missing.length ? ` (글꼴에 없는 글자: ${missing.join('')})` : ''}`);
}
rmSync(textFile);
// 세 벌이 같은 문자 범위를 쓰는 경우 긴 unicode-range를 한 번만 내려보낸다.
const unicodeRanges = [...new Set(faces.map(f => ranges(f.cps)))];
const ts = [
  '// scripts/street-fonts.mjs가 만든다(손으로 고치지 않는다). 거리와 비디오 가게의 공용 부분 글꼴(#102)',
  ...faces.map((f, i) => `import url${i} from './${f.out}?url';`),
  '',
  ...unicodeRanges.map((range, i) => `const range${i} = '${range}';`),
  "export const STREET_FONTS: { family: string; weight: string; url: string; unicodeRange: string }[] = [",
  ...faces.map((f, i) => `  { family: '${f.family}', weight: '${f.weight}', url: url${i}, unicodeRange: range${unicodeRanges.indexOf(ranges(f.cps))} },`),
  '];',
];
writeFileSync(`${OUT}/street-fonts.ts`, ts.join('\n') + '\n');
rmSync(`${OUT}/street-fonts.css`, { force: true });
console.log(`글자 모음 ${chars.length}자 → ${OUT}/chars.txt`);
