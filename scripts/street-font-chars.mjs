// 거리와 비디오 가게에서 쓰는 글자 모음. 작품 데이터와 화면 문구에 나오는 ASCII 밖의 글자(#102).
// scripts/street-fonts.mjs가 이 글자로 부분 글꼴을 만들고, scripts/detail-pages.mjs가 빌드 때 빠진 글자를 검사한다.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const DIRS = ['src/street', 'src/player', 'src/room'];
// 카탈로그 밖에서 공용 고운바탕·고운돋움을 쓰는 자막과 리모컨도 빌드 검사에 포함한다.
const WORK_COPY = [
  'src/data/works.json', 'src/works/love-affair/index.ts',
  'src/works/piano-recital/index.ts', 'src/works/ai-popup-book/index.ts',
];
const FILES = [...WORK_COPY, 'src/catalog.ts', 'src/games/holdem/meta.ts', 'index.html', 'video/index.html', 'src/main.ts', 'src/style.css'];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const p = join(dir, f.name);
    return f.isDirectory() ? walk(p) : f.isFile() && /\.(ts|css)$/.test(f.name) ? [p] : [];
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

/** 주석은 제외한다. 템플릿 안에 또 들어 있는 템플릿과 이스케이프 문자는 TS 파서가 처리한다. */
function copy(file) {
  const source = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) return source.replace(/\/\*[\s\S]*?\*\//g, '');
  if (file.endsWith('.html')) return source.replace(/<!--[\s\S]*?-->/g, '');
  if (!file.endsWith('.ts')) return source;
  const parts = [];
  function collect(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) parts.push(node.text);
    ts.forEachChild(node, collect);
  }
  collect(ts.createSourceFile(file, source, ts.ScriptTarget.Latest));
  return parts.join('\n');
}

/** 파일 목록 → ASCII 밖 글자 집합 */
function charsOf(files) {
  const set = new Set();
  for (const f of files) for (const c of unescape(copy(f))) if (c.codePointAt(0) > 127) set.add(c);
  return set;
}

/** 거리와 비디오 가게가 함께 쓰는 글자 */
export const streetChars = () => charsOf([...DIRS.flatMap(walk), ...FILES]);
/** 작품 데이터와 공용 글꼴로 표시하는 작품 문구. 빠지면 빌드를 멈춘다. */
export const workChars = () => charsOf(WORK_COPY);
