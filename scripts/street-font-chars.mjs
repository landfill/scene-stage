// 거리(첫 화면과 감상실)가 쓰는 글자 모음: 거리 소스·작품 데이터·공용 플레이어·첫 HTML에 나오는 ASCII 밖의 글자(#102).
// scripts/street-fonts.mjs가 이 글자로 부분 글꼴을 만들고, scripts/detail-pages.mjs가 빌드 때 빠진 글자를 검사한다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIRS = ['src/street', 'src/player'];
const FILES = ['src/data/works.json', 'src/catalog.ts', 'src/games/holdem/meta.ts', 'index.html'];

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|css)$/.test(f) ? [p] : [];
  });
}

const ENTITIES = { nbsp: '\u00a0', middot: '·', rarr: '→', larr: '←', hellip: '…', ndash: '–', mdash: '—', times: '×', copy: '©' };
/** 소스에 이스케이프로 적힌 글자도 푼다: HTML 엔티티(&nbsp;, &#39;)와 \\uXXXX·\\u{…} */
const unescape = (s) =>
  s
    .replace(/&([a-z]+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
    .replace(/\\u\{([0-9a-f]+)\}/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

/** 파일 목록 → ASCII 밖 글자 집합 */
function charsOf(files) {
  const set = new Set();
  for (const f of files) for (const c of unescape(readFileSync(f, 'utf8'))) if (c.codePointAt(0) > 127) set.add(c);
  return set;
}

/** 거리 전체(소스 주석 포함)의 글자 */
export const streetChars = () => charsOf([...DIRS.flatMap(walk), ...FILES]);
/** 작품 데이터의 글자(작품을 더하면 바뀐다. 빠지면 빌드를 멈춘다) */
export const workChars = () => charsOf(['src/data/works.json']);
