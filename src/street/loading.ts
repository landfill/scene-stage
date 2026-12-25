// 거리에 들어올 때의 막: 밤의 아트스트리트 실루엣(88번가 피아노홀·톱니 지붕 재즈바와 굴뚝·24번가 극장·1번가 갤러리·52번가 카드룸)에
// 불이 하나씩 켜진다. 가로등 사이 줄전구가 왼쪽부터 켜지며 진행을 보이고, 창과 가로등이 그 물결을 따라 켜진다.
// 마지막에 간판(88번가 피아노홀·극장 차양·카페 네온)과 굴뚝 글자에 불이 들어오면 거리가 열린다.
// 큰 번들(three.js와 거리)을 받기 전에 뜨는 작은 모듈이다(entry.ts). three.js를 쓰지 않고 SVG와 CSS로만 그린다.
import { localTime } from './local-time';
import { refreshFailedPreloads } from '../player/preload-retry';
import { perf } from './perf';
import { program } from './program';

export interface Loading {
  /** 거리 짓기의 진행(0..1) */
  set(p: number): void;
  /** 다 지었다: 남은 불을 다 켜고 막을 걷는다(now: 기다리지 않고 바로 걷는다, 기준 화면용) */
  done(now?: boolean): Promise<void>;
  offerStill(): void;
  fail(text: string): void;
}

const W = 1600,
  H = 440,
  GY = 372; // 땅
/** 큰 번들을 받는 동안 다가가는 진행(받은 양은 알 수 없어 천천히) */
const FETCH = 0.16;
// 가로등은 간판·문·진열창을 가리지 않는 자리에
const LAMPS = [290, 590, 1010, 1338];
const LAMP_Y = 238;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v: number) => +v.toFixed(1);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** 줄전구가 왼쪽에서 오른쪽으로 켜지는 물결: x에 닿는 진행 */
const wave = (x: number) => 0.02 + 0.95 * clamp((x + 30) / (W + 60), 0, 1);

function town() {
  const r = rng(1923);
  const lit = (at: number, inner: string, cls = '') => `<g class="ld-lt${cls ? ' ' + cls : ''}" data-at="${clamp(at, 0.01, 0.995).toFixed(3)}">${inner}</g>`;
  // 창: 꺼진 유리 위에 켜지는 불(대개 따뜻한 빛, 드물게 푸른 화면 빛). 물결을 따라 켜지되 순서는 조금씩 흩어진다
  const warm = () => {
    const k = r();
    return k < 0.08 ? '#a9c0ff' : k < 0.42 ? '#ffe2b0' : '#ffc77e';
  };
  const near = (x: number) => wave(x) + (r() - 0.35) * 0.36;
  const glass = '#151b33',
    dark = '#090b17';
  const win = (x: number, y: number, w: number, h: number) => {
    const c = warm();
    return (
      `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${glass}"/>` +
      lit(near(x), `<rect x="${n(x - 4)}" y="${n(y - 4)}" width="${n(w + 8)}" height="${n(h + 8)}" fill="${c}" opacity=".16"/><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${c}"/>`) +
      `<path d="M${n(x + w / 2)} ${n(y)}v${n(h)}M${n(x)} ${n(y + h * 0.45)}h${n(w)}" stroke="${dark}" stroke-width="1.6"/>`
    );
  };
  // 아치 창(재즈바 벽돌 벽)
  const arch = (x: number, y: number, w: number, h: number) => {
    const d = `M${n(x)} ${n(y + h)}V${n(y + w / 2)}A${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(x + w)} ${n(y + w / 2)}V${n(y + h)}Z`;
    const c = warm();
    return (
      `<path d="${d}" fill="${glass}"/>` +
      lit(near(x), `<path d="${d}" fill="${c}"/><ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(w)}" ry="${n(h * 0.75)}" fill="${c}" opacity=".1"/>`) +
      `<path d="M${n(x + w / 2)} ${n(y + 2)}V${n(y + h)}M${n(x)} ${n(y + h * 0.55)}h${n(w)}" stroke="${dark}" stroke-width="1.6"/>`
    );
  };
  const out: string[] = [];

  // ── 먼 언덕과 그 위 집 불빛 ──
  out.push(
    `<path d="M0 ${GY}V300C120 282 230 268 360 276S600 300 720 286 980 250 1120 262 1380 292 1600 276V${GY}Z" fill="#0d1331"/>`,
  );
  for (let k = 0; k < 16; k++) {
    const x = 30 + r() * 1540,
      y = 290 + r() * 20;
    out.push(lit(near(x), `<circle cx="${n(x)}" cy="${n(y)}" r="1.3" fill="#ffd9a0"/>`));
  }

  // ── 뒤 건물(마을의 깊이) ──
  out.push(
    `<g fill="#0b0f24"><rect x="0" y="282" width="60" height="90"/><rect x="330" y="250" width="80" height="122"/><rect x="790" y="232" width="50" height="140"/><rect x="1070" y="240" width="60" height="132"/><rect x="1300" y="252" width="70" height="120"/><rect x="1540" y="268" width="60" height="104"/></g>`,
  );

  const main: string[] = [];
  // ── 굴뚝(재즈바 지붕 뒤로 아랫부분이 숨는다). 칠한 글자 '아트스트리트', 꼭대기의 붉은 항공등 ──
  main.push(
    `<path d="M727 300L734 64H762L769 300Z" fill="${dark}"/><rect x="730" y="57" width="36" height="9" rx="1" fill="${dark}"/><rect x="734" y="80" width="28" height="3" fill="#151a33"/><rect x="735" y="92" width="26" height="2" fill="#151a33"/>`,
    `<g font-family="'Gowun Batang', serif" font-size="16" text-anchor="middle" fill="#2c2838">${[...'아트스트리트'].map((c, k) => `<text x="748" y="${114 + k * 19}">${c}</text>`).join('')}</g>`,
    lit(0.965, `<g font-family="'Gowun Batang', serif" font-size="16" text-anchor="middle" fill="#efd2a6">${[...'아트스트리트'].map((c, k) => `<text x="748" y="${114 + k * 19}">${c}</text>`).join('')}</g>`, 'sign'),
    `<circle class="ld-blink" cx="748" cy="52" r="11" fill="#ff4b3a" fill-opacity=".24"/><circle class="ld-blink" cx="748" cy="52" r="3.2" fill="#ff5a48"/>`,
  );

  // ── 88번가 피아노홀: 넓은 공연장, 벽을 쓸어 올리는 불빛과 포스터, 가운데 유리문과 이름 ──
  main.push(`<rect x="40" y="232" width="320" height="${GY - 232}" fill="${dark}"/><rect x="34" y="225" width="332" height="9" fill="#0d1022"/>`);
  for (const [k, x] of [62, 104, 146, 254, 296, 338].entries()) {
    main.push(lit(wave(x) + 0.05 + k * 0.004, `<rect x="${x - 8}" y="240" width="16" height="${GY - 240}" fill="url(#ld-wash)"/>`));
    if (k !== 2 && k !== 5) {
      const px = x + 9,
        c = ['#c0603a', '#3a6ab0', '#e0c060', '#7a3a8a'][k % 4];
      main.push(`<rect x="${px}" y="300" width="17" height="25" fill="#11152b"/>`, lit(wave(x) + 0.08, `<rect x="${px}" y="300" width="17" height="25" fill="${c}"/><rect x="${px + 3}" y="304" width="11" height="9" fill="#fff" opacity=".28"/>`));
    }
  }
  // 줄전구 아래, 유리문 위의 벽 가운데에 붙인다. 켜진 글자와 꺼진 글자가 같은 자리를 쓴다.
  const hallName = `<text x="200" y="285" font-family="'Gowun Batang', serif" font-weight="700" font-size="16" letter-spacing="0.6" text-anchor="middle">88번가 피아노홀</text>`;
  main.push(
    `<rect x="170" y="292" width="60" height="${GY - 292}" fill="${glass}"/>`,
    lit(0.9, `<rect x="150" y="280" width="100" height="${GY - 280}" fill="url(#ld-halo-r)"/><rect x="170" y="292" width="60" height="${GY - 292}" fill="#ffd9a6"/><path d="M200 292V${GY}" stroke="#c99560" stroke-width="1.5"/>`),
    `<g fill="#24253a">${hallName}</g>`,
    lit(0.94, `<g fill="#ffe6bb" stroke="#ffb466" stroke-opacity=".35" stroke-width="2" paint-order="stroke">${hallName}</g>`, 'sign'),
  );

  // ── 재즈바: 톱니 지붕(가파른 쪽이 유리), 아치 창 ──
  const T0 = 380,
    TW = 68,
    teeth = 6;
  let roof = `M${T0} ${GY}V262`;
  for (let k = 0; k < teeth; k++) roof += `L${T0 + k * TW + 11} 222L${T0 + (k + 1) * TW} 262`;
  main.push(`<path d="${roof}V${GY}Z" fill="${dark}"/>`);
  for (let k = 0; k < teeth; k++) {
    const x = T0 + k * TW;
    const q = `M${x + 2} 260L${x + 10.5} 229L${x + 17} 231.6L${x + 9} 261Z`;
    main.push(`<path d="${q}" fill="${glass}"/>`, lit(near(x), `<path d="${q}" fill="#ffd08c"/><path d="M${x + 4} 262L${x + 13} 228L${x + 36} 240L${x + 30} 262Z" fill="#ffc77e" opacity=".12"/>`));
  }
  for (let k = 0; k < 7; k++) main.push(arch(394 + k * 55, 290, 27, 50));
  // 12번가 재즈바 Twelve Bar: 아치 창 위 호박빛 필기체 네온
  const barSign = (on: boolean) =>
    `<text x="${T0 + 120}" y="284" font-family="'Cormorant Garamond', serif" font-style="italic" font-weight="500" font-size="17" text-anchor="middle" fill="${on ? '#ffe2b0' : '#22253c'}"${on ? ' stroke="#ffab4a" stroke-opacity=".5" stroke-width="4" paint-order="stroke"' : ''}>Twelve Bar</text>`;
  main.push(barSign(false), lit(0.95, barSign(true), 'sign'));

  // ── 24번가 극장: 박공지붕에 칠한 24, 세로 간판 '극장'(전구 테두리), 차양 아래 문 ──
  main.push(
    `<path d="M815 ${GY}V250L947.5 197L1080 250V${GY}Z" fill="${dark}"/><path d="M809 252.4L947.5 193L1086 252.4" fill="none" stroke="#11152a" stroke-width="5"/>`,
    `<text x="947.5" y="243" font-family="'Barlow Condensed', sans-serif" font-weight="600" font-size="40" text-anchor="middle" fill="#171c34">24</text>`,
  );
  for (let k = 0; k < 5; k++) main.push(win(866 + k * 38, 262, 20, 24));
  main.push(
    `<rect x="925" y="328" width="46" height="${GY - 328}" fill="${glass}"/>`,
    lit(0.88, `<rect x="905" y="318" width="86" height="${GY - 318}" fill="url(#ld-halo-r)"/><rect x="925" y="328" width="46" height="${GY - 328}" fill="#ffd7a0"/><path d="M948 328V${GY}" stroke="#b88850" stroke-width="1.5"/>`),
    `<rect x="898" y="309" width="100" height="13" fill="#12162c"/>`,
  );
  const canopy: string[] = [];
  for (let k = 0; k < 13; k++) canopy.push(`<circle cx="${901 + k * 7.8}" cy="321.5" r="1.6" fill="#ffe7b8"/>`);
  main.push(lit(0.91, canopy.join(''), 'chase'));
  // 세로 간판
  const sx = 826,
    sy = 212,
    sw = 26,
    sh = 92;
  main.push(
    `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="#0e1122" stroke="#252a44" stroke-width="1.5"/>`,
    `<g font-family="'Gowun Batang', serif" font-weight="700" font-size="17" text-anchor="middle" fill="#272b45"><text x="${sx + sw / 2}" y="${sy + 38}">극</text><text x="${sx + sw / 2}" y="${sy + 68}">장</text></g>`,
  );
  const ring: string[] = [];
  for (let k = 0; k <= 8; k++) ring.push(`<circle cx="${sx}" cy="${n(sy + (k * sh) / 8)}" r="1.5"/><circle cx="${sx + sw}" cy="${n(sy + (k * sh) / 8)}" r="1.5"/>`);
  for (let k = 1; k < 3; k++) ring.push(`<circle cx="${n(sx + (k * sw) / 3)}" cy="${sy}" r="1.5"/><circle cx="${n(sx + (k * sw) / 3)}" cy="${sy + sh}" r="1.5"/>`);
  main.push(
    lit(0.92, `<rect x="${sx - 14}" y="${sy - 10}" width="${sw + 28}" height="${sh + 20}" fill="url(#ld-halo-r)"/><g font-family="'Gowun Batang', serif" font-weight="700" font-size="17" text-anchor="middle" fill="#fff0d6"><text x="${sx + sw / 2}" y="${sy + 38}">극</text><text x="${sx + sw / 2}" y="${sy + 68}">장</text></g>`, 'sign'),
    lit(0.93, `<g fill="#ffe2a8">${ring.join('')}</g>`, 'chase'),
  );

  // ── 1번가 갤러리: 3층 창, 1층 진열창에 걸린 그림 ──
  main.push(`<rect x="1105" y="214" width="220" height="${GY - 214}" fill="${dark}"/><rect x="1100" y="208" width="230" height="8" fill="#0d1022"/>`);
  for (let row = 0; row < 3; row++) for (let c = 0; c < 5; c++) main.push(win(1121 + c * 40, 226 + row * 33, 22, 22));
  const frames = ['#b8543a', '#2f5a8a', '#d4a640', '#3e6a4a', '#8a3a5a'];
  main.push(
    `<rect x="1125" y="330" width="180" height="34" fill="${glass}"/>`,
    lit(
      0.72,
      `<rect x="1110" y="320" width="210" height="52" fill="url(#ld-halo-r)"/><rect x="1125" y="330" width="180" height="34" fill="#f6ead6"/>` +
        frames.map((c, k) => `<rect x="${1136 + k * 34}" y="${336 + (k % 2) * 3}" width="${k % 2 ? 16 : 20}" height="${k % 2 ? 16 : 20}" fill="${c}" stroke="#3a3026" stroke-width="2"/>`).join(''),
    ),
  );

  // ── 52번가 카드룸: 지붕 위 네온 간판(♠ Fifty-Two), 줄무늬 차양, 불 켜진 진열창과 테이블의 사람들 ──
  main.push(
    `<rect x="1350" y="262" width="210" height="${GY - 262}" fill="${dark}"/><rect x="1346" y="256" width="218" height="8" fill="#0d1022"/>`,
    `<path d="M1392 256V232M1520 256V232" stroke="#141830" stroke-width="2"/><rect x="1384" y="226" width="144" height="22" fill="#0c0f20" stroke="#1d2238"/>`,
  );
  const spade = (cx: number, cy: number, s: number) =>
    `M${cx} ${cy - s}C${cx + s * 0.2} ${cy - s * 0.55} ${cx + s} ${cy - s * 0.2} ${cx + s} ${cy + s * 0.25}C${cx + s} ${cy + s * 0.7} ${cx + s * 0.35} ${cy + s * 0.75} ${cx + s * 0.08} ${cy + s * 0.4}L${cx + s * 0.3} ${cy + s}H${cx - s * 0.3}L${cx - s * 0.08} ${cy + s * 0.4}C${cx - s * 0.35} ${cy + s * 0.75} ${cx - s} ${cy + s * 0.7} ${cx - s} ${cy + s * 0.25}C${cx - s} ${cy - s * 0.2} ${cx - s * 0.2} ${cy - s * 0.55} ${cx} ${cy - s}Z`;
  const cafeSign = (on: boolean) =>
    `<path d="${spade(1400, 237, 7)}" fill="${on ? '#ff7a8c' : '#24233a'}"/><text x="1414" y="242.5" font-family="'Barlow Condensed', sans-serif" font-weight="600" font-size="14" letter-spacing="1.6" fill="${on ? '#ffe9d0' : '#22253c'}"${on ? ' stroke="#ff7a8c" stroke-opacity=".45" stroke-width="4" paint-order="stroke"' : ''}>Fifty-Two</text>`;
  main.push(cafeSign(false), lit(0.955, cafeSign(true), 'sign'));
  for (let k = 0; k < 4; k++) main.push(win(1372 + k * 46, 276, 24, 22));
  main.push(
    `<rect x="1372" y="334" width="166" height="${GY - 334}" fill="${glass}"/>`,
    // 테이블에 앉은 사람들: 진열창에 불이 들어와야 그림자로 보인다
    lit(
      0.8,
      `<rect x="1356" y="326" width="198" height="${GY - 326}" fill="url(#ld-halo-r)"/><rect x="1372" y="334" width="166" height="${GY - 334}" fill="#ffbd78"/>` +
        `<g fill="#3a2214"><circle cx="1404" cy="350" r="4.5"/><path d="M1396 ${GY}V362Q1404 354 1412 362V${GY}Z"/><circle cx="1452" cy="348" r="4.5"/><path d="M1444 ${GY}V360Q1452 352 1460 360V${GY}Z"/><rect x="1418" y="361" width="24" height="3"/><circle cx="1505" cy="351" r="4.2"/><path d="M1498 ${GY}V362Q1505 355 1512 362V${GY}Z"/></g>`,
    ),
  );
  let awning = '';
  for (let k = 0; k < 12; k++) {
    const x = 1366 + k * 14.5;
    awning += `<path d="M${n(x)} 318h14.5v12a7.25 5 0 0 1 -14.5 0Z" fill="${k % 2 ? '#2a1b28' : '#3a2230'}"/>`;
  }
  main.push(awning);

  // ── 나무 ──
  main.push(`<g fill="#06080f"><rect x="369" y="320" width="4" height="52"/><ellipse cx="371" cy="318" rx="20" ry="30"/><rect x="1091" y="318" width="4" height="54"/><ellipse cx="1093" cy="312" rx="17" ry="28"/></g>`);

  // ── 가로등과 줄전구 ──
  // 전구는 가로등 머리 사이에 늘어진 전선을 따라 달리고, 왼쪽부터 차례로 켜진다(진행 막대)
  const spans: [number, number, number, number][] = [[-40, 226, LAMPS[0], LAMP_Y + 4], ...LAMPS.slice(1).map((x, k) => [LAMPS[k], LAMP_Y + 4, x, LAMP_Y + 4] as [number, number, number, number]), [LAMPS[3], LAMP_Y + 4, W + 40, 226]];
  let wire = '';
  const bulbs: string[] = [];
  for (const [x1, y1, x2, y2] of spans) {
    const sag = Math.min(30, (x2 - x1) * 0.085),
      cx = (x1 + x2) / 2,
      cy = (y1 + y2) / 2 + sag * 2;
    wire += `M${x1} ${y1}Q${n(cx)} ${n(cy)} ${x2} ${y2}`;
    const m = Math.round((x2 - x1) / 24);
    for (let k = 1; k < m; k++) {
      const t = k / m,
        x = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2,
        y = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      if (x < -10 || x > W + 10) continue;
      bulbs.push(
        `<path d="M${n(x)} ${n(y)}v3" stroke="#1c2036" stroke-width="1.2"/><circle cx="${n(x)}" cy="${n(y + 5.5)}" r="2.6" fill="#262236"/>` +
          lit(wave(x), `<circle cx="${n(x)}" cy="${n(y + 5.5)}" r="10" fill="url(#ld-halo)"/><circle cx="${n(x)}" cy="${n(y + 5.5)}" r="2.6" fill="#ffdca6"/>`, 'bulb'),
      );
    }
  }
  const front: string[] = [];
  for (const x of LAMPS) {
    front.push(
      lit(wave(x), `<path d="M${x - 5} ${LAMP_Y + 6}L${x + 5} ${LAMP_Y + 6}L${x + 66} ${GY}L${x - 66} ${GY}Z" fill="url(#ld-cone)"/><ellipse cx="${x}" cy="${GY + 2}" rx="86" ry="10" fill="url(#ld-pool)"/>`),
      `<rect x="${x - 1.8}" y="${LAMP_Y + 4}" width="3.6" height="${GY - LAMP_Y - 4}" fill="#05060c"/><rect x="${x - 5}" y="${GY - 6}" width="10" height="6" fill="#05060c"/><path d="M${x - 7} ${LAMP_Y - 4}h14l-3 10h-8Z" fill="#191d33"/><path d="M${x - 8} ${LAMP_Y - 5}h16l-8 -6Z" fill="#05060c"/>`,
      lit(wave(x), `<circle cx="${x}" cy="${LAMP_Y + 1}" r="24" fill="url(#ld-halo)"/><path d="M${x - 6} ${LAMP_Y - 3}h12l-2.6 8.5h-6.8Z" fill="#fff0cf"/>`),
    );
  }
  main.push(...front, `<path d="${wire}" fill="none" stroke="#1c2036" stroke-width="1.2"/>`, ...bulbs);
  // 젖은 땅에 비친 마을은 같은 그림을 한 벌 더 뒤집어 그린다(<use>로 비추면 그 안의 불은 페이지 스타일을 받지 않아 처음부터 다 켜져 보인다)
  const body = main.join('');

  return `<svg class="ld-town" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="ld-halo"><stop offset="0" stop-color="#ffc070" stop-opacity=".55"/><stop offset="1" stop-color="#ffc070" stop-opacity="0"/></radialGradient>
    <radialGradient id="ld-halo-r" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffb466" stop-opacity=".38"/><stop offset="1" stop-color="#ffb466" stop-opacity="0"/></radialGradient>
    <radialGradient id="ld-pool"><stop offset="0" stop-color="#ffcf8f" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf8f" stop-opacity="0"/></radialGradient>
    <linearGradient id="ld-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd59a" stop-opacity=".3"/><stop offset="1" stop-color="#ffd59a" stop-opacity=".03"/></linearGradient>
    <linearGradient id="ld-wash" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffc47a" stop-opacity=".5"/><stop offset=".7" stop-color="#ffc47a" stop-opacity=".08"/><stop offset="1" stop-color="#ffc47a" stop-opacity="0"/></linearGradient>
    <linearGradient id="ld-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <mask id="ld-wet" maskUnits="userSpaceOnUse" x="0" y="${GY}" width="${W}" height="${H - GY}"><rect x="0" y="${GY}" width="${W}" height="${H - GY}" fill="url(#ld-fade)"/></mask>
  </defs>
  ${out.join('')}
  <g>${body}</g>
  <rect x="0" y="${GY}" width="${W}" height="${H - GY}" fill="#04050b"/>
  <g mask="url(#ld-wet)"><g transform="matrix(1 0 0 -1 0 ${2 * GY})">${body}</g></g>
  <path d="M0 ${GY}H${W}" stroke="#1a1f38" stroke-width="1"/>
</svg>`;
}

function stars() {
  const r = rng(77);
  let s = '';
  for (let k = 0; k < 54; k++) {
    const big = r() < 0.18;
    s += `<i style="left:${(r() * 100).toFixed(2)}%;top:${(r() * 62).toFixed(2)}%;--s:${big ? 2 : 1}px;--o:${(0.3 + r() * 0.55).toFixed(2)};animation-duration:${(2.4 + r() * 3.6).toFixed(2)}s;animation-delay:${(-r() * 6).toFixed(2)}s"></i>`;
  }
  return s;
}

function mount(): Loading {
  perf.start('mask-mount');
  const el = document.createElement('div');
  const time = localTime();
  el.className = 'loading';
  el.dataset.period = time.label;
  el.id = 'loading';
  el.setAttribute('role', 'status');
  if (program.opening) el.classList.add('ld-street');
  el.innerHTML = `<div class="ld-sky" aria-hidden="true">${stars()}<span class="ld-moon"></span></div><div class="ld-glow" aria-hidden="true"></div>
  <div class="ld-copy">
    <p class="ld-mark">아트스트리트 <i>·</i> 88번가의&nbsp;${time.label}</p>
    <p class="ld-text">${time.label === '밤' ? '거리에 불을 켜는 중' : '거리를 여는 중'}</p>
    <i class="ld-thread" aria-hidden="true"><b></b></i>
  </div>
  ${town()}`;
  document.body.append(el);
  const lights = [...el.querySelectorAll<SVGGElement>('.ld-lt')].map((g) => ({ g, at: Number(g.dataset.at) })).sort((a, b) => a.at - b.at);
  const glow = el.querySelector<HTMLElement>('.ld-glow')!;
  const copy = el.querySelector<HTMLElement>('.ld-copy')!;
  const text = el.querySelector<HTMLElement>('.ld-text')!;
  const actions = document.createElement('div');
  actions.className = 'ld-actions';
  actions.addEventListener('click', refreshFailedPreloads, true);
  const offer = () => {
    if (actions.isConnected) return;
    copy.append(actions);
  };
  let slow = 0;
  const t0 = performance.now();
  const intro = program.opening && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lightUp = 1050, fade = 450;
  // 거리가 바로 준비되어도 불은 차례로 켠다. 화면이나 키를 누르면 남은 연출만 건너뛴다.
  const input = new AbortController();
  if (intro) {
    const skip = () => input.abort();
    window.addEventListener('click', skip, { capture: true, signal: input.signal });
    window.addEventListener('keydown', skip, { signal: input.signal });
  }
  const pause = (ms: number) => new Promise<void>(resolve => {
    if (ms <= 0 || input.signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    input.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  let target = 0,
    shown = 0,
    next = 0,
    building = false,
    last = t0,
    raf = 0;
  let progress = '';
  const show = (p: number) => {
    while (next < lights.length && lights[next].at <= p) lights[next++].g.classList.add('on');
    const value = p.toFixed(3);
    if (value === progress) return;
    progress = value;
    // 마을 SVG의 모든 창과 전구에 매 프레임 진행률을 상속시키지 않는다.
    copy.style.setProperty('--p', value);
    glow.style.setProperty('--p', value);
  };
  // 진행이 한꺼번에 뛰어도(거리를 짓는 동안은 프레임이 드문드문 온다) 불은 차례로 켜진다
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const goal = building ? target : FETCH * (1 - Math.exp(-(now - t0) / 2600));
    if (goal > shown) shown = Math.min(goal, shown + Math.max((goal - shown) * dt * 4, dt * 0.1));
    show(intro ? clamp((now - t0) / lightUp, 0, shown) : shown);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  perf.end('mask-mount');
  return {
    offerStill() {
      // 3D 초기화가 길어져도 같은 주소와 장면 시각을 유지하며 사진 거리로 건너갈 수 있다.
      const url = new URL(location.href);
      url.searchParams.set('view', '2d');
      const link = document.createElement('a');
      link.href = url.href;
      link.textContent = '사진 거리로 열기';
      actions.append(link);
      slow = window.setTimeout(offer, 8000);
    },
    set(p) {
      building = true;
      target = Math.max(target, shown, FETCH + (1 - FETCH) * clamp(p, 0, 1));
    },
    async done(now) {
      clearTimeout(slow);
      perf.start('loading-done');
      const animate = !now && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (animate && intro) {
        building = true;
        target = 1;
        await pause(lightUp - (performance.now() - t0));
      }
      cancelAnimationFrame(raf);
      if (animate) {
        show(1);
        el.style.transitionDuration = fade + 'ms';
        el.classList.add('done');
        await pause(fade);
      }
      input.abort();
      el.remove();
      perf.end('loading-done');
    },
    fail(t) {
      clearTimeout(slow);
      input.abort();
      cancelAnimationFrame(raf);
      el.classList.remove('done');
      el.classList.add('fail');
      program.fail();
      text.textContent = t;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '다시 시도';
      retry.onclick = () => location.reload();
      const shop = document.createElement('a');
      shop.href = '/video';
      shop.textContent = '비디오 가게';
      actions.prepend(retry);
      actions.append(shop);
      offer();
    },
  };
}

export const loading = mount();
