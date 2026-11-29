// After the Last Word — 포스터 애니메이션 렌더러
// 원본: after-the-last-word/poster-animation/poster.template.html (palette → render 블록)
// 아카이브 이식: 시계·조작·URL·검증 블록을 덜어내고, 크기를 창이 아니라 주어진 영역 기준으로 맞춘다.
// 장면은 시각 t 하나로 결정되는 순수 함수라 재생·정지·탐색은 바깥 시계가 맡는다.
export function createPoster(canvas, score) {
'use strict';
/* =====================================================================
   palette — the eight poster inks and their value steps (명도 변형)
   ===================================================================== */
const PAL = { paper:'#EFE5CA', beam:'#DCCB9E', mustard:'#D1A85A', teal:'#5D817A',
              red:'#A65140', ink:'#262C28', navy:'#2E4256', stage:'#2D3D47' };
const h2r = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
const r2h = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2,'0')).join('');
const mix = (a, b, t) => { const A = h2r(a), B = h2r(b); return r2h(A.map((v,i) => v + (B[i]-v)*t)); };
const K = {
  ...PAL, cream: PAL.paper,
  mustardDk: mix(PAL.mustard, PAL.ink, 0.24), mustardLt: mix(PAL.mustard, PAL.paper, 0.4),
  redDk: mix(PAL.red, PAL.ink, 0.3), redLt: mix(PAL.red, PAL.paper, 0.18),
  tealDk: mix(PAL.teal, PAL.ink, 0.32), tealLt: mix(PAL.teal, PAL.paper, 0.25),
  navyDk: mix(PAL.navy, PAL.ink, 0.35), inkLt: mix(PAL.ink, PAL.paper, 0.14), inkLt2: mix(PAL.ink, PAL.teal, 0.25),
  stageLt: mix(PAL.stage, PAL.paper, 0.1),
  skin1: PAL.mustard,                                   // mustard 기본 피부
  skin2: mix(PAL.mustard, PAL.red, 0.34),               // red를 섞은 갈색 1단계
  skin3: mix(mix(PAL.mustard, PAL.red, 0.55), PAL.ink, 0.12), // 갈색 2단계
};
K.shade1 = PAL.red; K.shade2 = mix(PAL.red, PAL.ink, 0.22); K.shade3 = mix(PAL.red, PAL.ink, 0.36);
K.ear1 = mix(K.skin1, PAL.red, 0.25); K.ear2 = mix(K.skin2, PAL.red, 0.3); K.ear3 = mix(K.skin3, PAL.ink, 0.15);

let FADE = 0;                          // paper veil for resting players (0…0.25)
const fadeCache = new Map();
function col(h) {
  if (FADE < 0.005) return h;
  const q = Math.round(FADE * 100), k = h + q;
  let v = fadeCache.get(k);
  if (!v) { v = mix(h, PAL.paper, q / 100); fadeCache.set(k, v); }
  return v;
}

/* =====================================================================
   math
   ===================================================================== */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeIO = t => { t = clamp(t, 0, 1); return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; };
const hyp = Math.hypot;
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function lerpCfg(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (Array.isArray(a)) return a.map((v, i) => lerpCfg(v, b[i], t));
  const o = {}; for (const k in a) o[k] = lerpCfg(a[k], b[k], t); return o;
}
// pose-quality bookkeeping used by ATLW.validate()
const IKLOG = { on: false, worst: 0, worstWho: '', over: [] };
function ik(sx, sy, tx, ty, l1, l2, px, py, who) {
  const dx = tx - sx, dy = ty - sy, d = hyp(dx, dy) || 1e-6;
  if (IKLOG.on) { const r = d / (l1 + l2); if (r > IKLOG.worst) { IKLOG.worst = r; IKLOG.worstWho = who; }
    if (r > 1.0005) IKLOG.over.push([who, +r.toFixed(3)]); }
  const dc = clamp(d, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.01);
  const a = Math.acos(clamp((l1*l1 + dc*dc - l2*l2) / (2*l1*dc), -1, 1)), base = Math.atan2(dy, dx);
  const e1x = sx + Math.cos(base + a) * l1, e1y = sy + Math.sin(base + a) * l1;
  const e2x = sx + Math.cos(base - a) * l1, e2y = sy + Math.sin(base - a) * l1;
  const mx = (sx + tx) / 2, my = (sy + ty) / 2;
  return ((e1x - mx) * px + (e1y - my) * py) >= ((e2x - mx) * px + (e2y - my) * py) ? [e1x, e1y] : [e2x, e2y];
}

/* =====================================================================
   music — tempo, bars, sections, events, clock helpers
   ===================================================================== */
const RAW = score;
const SPT = RAW.spt, BEAT = 0.375, BAR = 1.5, BARS = 240, MUSIC_END = 360, REC_END = 363;
const RELEASE_T = 359.25, FINAL_T = 358.5;
const barT = b => (b - 1) * BAR;
const barAt = t => clamp(Math.floor(t / BAR + 1e-9) + 1, 1, BARS);
const EV = {};
for (const [p, rows] of Object.entries(RAW.parts))
  EV[p] = rows.map(r => ({ s: r[0] * SPT, e: r[1] * SPT, n: r[2], v: r[3], l: r[4], k: r[5], st: r[6] || 0, tk: r[0] }));
const SECTIONS = [
  { id:'intro',  name:'인트로',            from:1,   to:8 },
  { id:'theme',  name:'주제 제시',          from:9,   to:40 },
  { id:'tsolo',  name:'테너 솔로',          from:41,  to:72 },
  { id:'psolo',  name:'피아노 솔로',        from:73,  to:104 },
  { id:'bsolo',  name:'베이스 솔로',        from:105, to:136 },
  { id:'trades', name:'트레이딩·타악 대화',  from:137, to:168 },
  { id:'dsolo',  name:'독립 드럼 솔로',      from:169, to:200 },
  { id:'reprise',name:'주제 재현',          from:201, to:232 },
  { id:'coda',   name:'코다',              from:233, to:240 },
];
const TRADES = [[137,'tenor'],[141,'drums'],[145,'piano'],[149,'drums'],[153,'congas'],[157,'drums'],[161,'congas'],[165,'drums']];
const STAGES = [[169,176,'I'],[177,184,'II'],[185,192,'III'],[193,196,'IV'],[197,200,'V']];
const sectionAt = b => SECTIONS.find(s => b >= s.from && b <= s.to) || SECTIONS[SECTIONS.length - 1];
const PLAYERS = ['tenor','piano','bass','drums','congas'];
const PARTS_OF = { tenor:['tenor'], piano:['pianoRH','pianoLH'], bass:['bass'], drums:['drums'], congas:['congas'] };
const LABEL = { tenor:'TENOR SAX', piano:'PIANO', bass:'UPRIGHT BASS', drums:'DRUMS', congas:'CONGAS' };

function lastIdx(arr, t) { let lo = 0, hi = arr.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].s <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
// events of one limb, for percussion
const LIMB = { drums: [[],[],[],[]], congas: [[],[]] };
for (const e of EV.drums) LIMB.drums[e.l].push(e);
for (const e of EV.congas) LIMB.congas[e.l].push(e);
// bars in which each player has an attack
const PLAYS = {}; for (const p of PLAYERS) { PLAYS[p] = new Uint8Array(BARS + 2);
  for (const part of PARTS_OF[p]) for (const e of EV[part]) PLAYS[p][barAt(e.s)] = 1; }
// ensemble punches: ≥4 players attacking together, loud
const ENS = (() => { const all = []; for (const p of PLAYERS) for (const part of PARTS_OF[p]) for (const e of EV[part]) all.push([e.s, p, e.v]);
  all.sort((a, b) => a[0] - b[0]); const out = [];
  for (let i = 0; i < all.length;) { let j = i; const set = new Set(); let vs = 0;
    while (j < all.length && all[j][0] - all[i][0] < 0.03) { set.add(all[j][1]); vs += all[j][2]; j++; }
    if (set.size >= 4 && vs / (j - i) >= 70) out.push(all[i][0]); i = j; } return out; })();
function ensPulse(t) { let v = 0; const i = ENS.findIndex(x => x > t - 0.6);
  if (i < 0) return 0; for (let k = i; k < ENS.length && ENS[k] < t + 0.2; k++) { const d = t - ENS[k];
    v += d < 0 ? Math.exp(-((d / 0.06) ** 2)) : Math.exp(-d / 0.22); } return Math.min(1, v); }

/* role table — who leads, who plays, who rests (L lead, O on, S restrained support, R rest, A auto, P prepare) */
const ROLE_TABLE = [
  [1,2,'piano','R L R R R'], [3,4,'piano','R L O R R'], [5,6,'piano','R L O O R'], [7,7,'piano','R L O O O'],
  [8,8,'tenor','P L O O O'], [9,40,'tenor','L O O O A'], [41,70,'tenor','L O O O A'], [71,72,'piano','O L O O A'],
  [73,102,'piano','R L O O A'], [103,104,'bass','R O L O A'], [105,136,'bass','R S L S A'],
  [137,140,'tenor','L R S S R'], [141,144,'drums','R R R L R'], [145,148,'piano','R L S S R'], [149,152,'drums','R R R L R'],
  [153,156,'congas','R R R R L'], [157,160,'drums','R R R L R'], [161,164,'congas','R R R R L'], [165,168,'drums','R R R L R'],
  [169,199,'drums','R R R L R'], [200,200,'drums','P P P L P'], [201,232,'tenor','L O O O O'], [233,240,'all','O O O O O'],
];
const ROLE = []; // ROLE[bar] = {lead, codes:{player:code}}
for (const [a, b, lead, codes] of ROLE_TABLE) { const c = codes.split(' ');
  for (let bar = a; bar <= b; bar++) ROLE[bar] = { lead, codes: Object.fromEntries(PLAYERS.map((p, i) => [p, c[i]])) }; }
function dimTarget(p, bar, frac) {
  if (bar > BARS) return 0;
  const c = ROLE[bar].codes[p];
  if (c === 'L' || c === 'O') return 0;
  if (c === 'S') return 0.07;
  if (c === 'R') return 0.2;
  if (c === 'P') return 0.2 * (1 - sstep((frac - 0.3) / 0.7));
  /* A: lit while playing within one bar either side */
  return (PLAYS[p][bar] || PLAYS[p][bar - 1] || PLAYS[p][bar + 1]) ? 0 : 0.2;
}
function dimAt(p, t) {
  if (t >= MUSIC_END) return 0;
  const b = barAt(t), frac = (t - barT(b)) / BAR;
  const cur = dimTarget(p, b, frac), prev = b > 1 ? dimTarget(p, b - 1, 1) : 0.2;
  return lerp(prev, cur, sstep((t - barT(b)) / 0.6));
}
function leaderAt(t) { if (t >= MUSIC_END) return 'all'; return ROLE[barAt(t)].lead; }

/* =====================================================================
   scene layouts (16:9 landscape and 9:16 portrait)
   ===================================================================== */
const LAYOUTS = {
  land: { id:'land', VW:1920, VH:1080, portrait:false,
    floors:[[950, 1080]], titleH: 350,
    st: { piano:{x:95,y:985,s:0.96}, tenor:{x:838,y:1012,s:0.93,flip:true}, bass:{x:1078,y:972,s:0.93},
          drums:{x:1392,y:935,s:0.8}, congas:{x:1795,y:1004,s:0.92} },
    lab: { piano:[290,1050], tenor:[808,1050], bass:[1078,1050], drums:[1392,1050], congas:[1752,1050] },
    title: { ax:110, ay:66, fx:110, fy:300, fw:1250, deco:[1470, 116] },
    camMax: 1.3,
  },
  port: { id:'port', VW:1080, VH:1920, portrait:true,
    floors:[[1125, 1205], [1790, 1920]], titleH: 470,
    st: { piano:{x:52,y:1150,s:0.74}, drums:{x:820,y:1128,s:0.66},
          tenor:{x:230,y:1838,s:0.8,flip:true}, bass:{x:560,y:1812,s:0.8}, congas:{x:930,y:1840,s:0.8} },
    lab: { piano:[200,1180], drums:[820,1180], tenor:[200,1885], bass:[560,1885], congas:[915,1885] },
    title: { ax:70, ay:80, fx:66, fy:300, fw:930, deco:[790, 400] },
    camMax: 1.08,
  },
};
let LAY = LAYOUTS.land;

/* =====================================================================
   scene — colour-field configurations (graphic lighting) per layout
   ===================================================================== */
function fieldCfg(key, L) {
  if (!L.portrait) {
    const base = { mus:[-60,330, 720,250, 650,960, -60,960], beam:[1160,150, 1040,560, 960], beam2:[1520,0, 1600,0, 960],
      teal:[1180,-40, 1620,-40, 1960,330, 1960,960, 1720,960], circ:[1400,600,330], grv:[-1.35,-0.12,6] };
    const o = JSON.parse(JSON.stringify(base));
    switch (key) {
      case 'intro1': o.beam = [470,80, 290,360, 960]; o.circ = [1400,600,300]; o.mus = [-60,300, 740,230, 670,960, -60,960]; break;
      case 'intro2': o.beam = [640,120, 650,880, 960]; o.circ = [1400,600,305]; break;
      case 'intro3': o.beam = [640,120, 650,880, 960]; o.beam2 = [1330,80, 1400,420, 960]; break;
      case 'intro4': o.beam = [700,120, 700,900, 960]; o.beam2 = [1470,110, 1580,760, 960]; break;
      case 'intro5': o.beam2 = [1470,60, 1580,420, 960]; break;
      case 'theme': break;
      case 'tsolo': o.beam = [1010,140, 830,600, 960]; o.mus = [-60,340, 700,270, 640,960, -60,960]; o.grv = [-1.5,-0.2,6]; break;
      case 'topiano': case 'psolo': o.beam = [520,130, 330,640, 960]; o.mus = [-60,270, 800,190, 700,960, -60,960]; o.circ = [1400,610,300]; o.grv = [-1.2,0.05,5]; break;
      case 'bsolo': o.beam = [1120,80, 1080,360, 960]; o.mus = [-60,390, 620,330, 580,960, -60,960]; o.circ = [1410,600,300]; o.grv = [-1.2,-0.3,5]; break;
      case 'tTenor': o.beam = [1000,110, 830,460, 960]; o.mus = [-60,350, 700,290, 640,960, -60,960]; break;
      case 'tPiano': o.beam = [560,110, 330,560, 960]; o.mus = [-60,290, 780,220, 690,960, -60,960]; break;
      case 'tDrums': o.beam = [1330,110, 1400,520, 960]; o.circ = [1400,600,355]; o.grv = [-1.7,-0.1,6]; o.mus = [-60,360, 690,300, 630,960, -60,960]; break;
      case 'tCongas': o.beam = [1640,100, 1800,380, 960]; o.teal = [1080,-40, 1500,-40, 1960,250, 1960,960, 1600,960]; o.circ = [1390,610,310];
        o.mus = [-60,360, 690,300, 630,960, -60,960]; break;
      case 'ds1': o.circ = [1400,600,372]; o.grv = [-1.75,0.1,7]; o.beam = [1340,110, 1400,470, 960]; o.mus = [-60,400, 580,350, 540,960, -60,960]; break;
      case 'ds2': o.circ = [1500,520,420]; o.grv = [-2.7,-0.7,7]; o.beam = [1260,100, 1330,540, 960]; o.beam2 = [560,70, 1080,300, 960];
        o.teal = [1260,-40, 1700,-40, 1960,270, 1960,960, 1790,960]; o.mus = [-60,430, 520,380, 480,960, -60,960]; break;
      case 'ds3': o.circ = [1390,800,500]; o.grv = [-3.05,-0.05,7]; o.beam = [1390,150, 1400,760, 960];
        o.teal = [1210,-40, 1660,-40, 1960,300, 1960,960, 1740,960]; o.mus = [-60,330, 690,270, 640,960, -60,960]; break;
      case 'ds4': o.circ = [1405,630,555]; o.grv = [-2.95,0.55,7]; o.beam = [1380,80, 1400,400, 960];
        o.teal = [1360,-40, 1800,-40, 1960,110, 1960,960, 1850,960]; o.mus = [-60,470, 480,430, 440,960, -60,960]; break;
      case 'ds5': o.circ = [1400,598,345]; o.beam = [1150,150, 1060,820, 960]; o.beam2 = [560,70, 330,380, 960]; break;
      case 'reprise': case 'coda': o.beam2 = [560,100, 330,560, 960]; break;
      case 'final': o.beam2 = [560,110, 330,600, 960]; o.circ = [1400,600,345]; o.grv = [-1.5,-0.05,7]; break;
    }
    return o;
  }
  // portrait: two registers (piano+drums above, tenor+bass+congas below)
  const base = { mus:[-40,620, 560,540, 600,1125, -40,1125], beam:[560,110, 470,560, 1790], beam2:[860,0, 900,0, 1125],
    teal:[700,-40, 1000,-40, 1120,120, 1120,1790, 980,1790], circ:[820,880,265], grv:[-1.35,-0.12,6] };
  const o = JSON.parse(JSON.stringify(base));
  switch (key) {
    case 'intro1': o.beam = [300,70, 230,420, 1125]; break;
    case 'intro2': o.beam = [420,110, 420,700, 1790]; break;
    case 'intro3': o.beam = [420,110, 420,700, 1790]; o.beam2 = [820,70, 840,380, 1125]; break;
    case 'intro4': o.beam = [460,110, 470,760, 1790]; o.beam2 = [880,90, 900,520, 1790]; break;
    case 'intro5': o.beam2 = [880,50, 900,300, 1790]; break;
    case 'tsolo': case 'tTenor': o.beam = [420,110, 230,460, 1790]; break;
    case 'topiano': case 'psolo': case 'tPiano': o.beam = [330,100, 220,520, 1125]; o.mus = [-40,560, 600,480, 640,1125, -40,1125]; break;
    case 'bsolo': o.beam = [600,70, 560,330, 1790]; o.circ = [820,880,240]; break;
    case 'tDrums': case 'ds1': o.beam = [800,90, 820,420, 1125]; o.circ = [820,860,300]; o.grv = [-1.75,0.1,7]; break;
    case 'tCongas': o.beam = [900,80, 930,360, 1790]; o.teal = [640,-40, 940,-40, 1120,60, 1120,1790, 900,1790]; break;
    case 'ds2': o.circ = [880,820,330]; o.grv = [-2.7,-0.7,7]; o.beam = [780,90, 800,460, 1125]; o.beam2 = [300,60, 640,260, 1125]; break;
    case 'ds3': o.circ = [820,1010,380]; o.grv = [-3.05,-0.05,7]; o.beam = [820,120, 820,600, 1125]; break;
    case 'ds4': o.circ = [820,900,430]; o.grv = [-2.95,0.55,7]; o.beam = [810,70, 820,340, 1125]; o.teal = [760,-40, 1060,-40, 1120,40, 1120,1790, 1020,1790]; break;
    case 'ds5': o.beam = [560,130, 520,820, 1790]; o.beam2 = [860,90, 880,480, 1125]; break;
    case 'reprise': case 'coda': case 'final': o.beam2 = [860,90, 880,440, 1125]; break;
  }
  return o;
}
function camCfg(key, L) {
  const S = L.st, full = { cx: L.VW / 2, cy: L.VH / 2, z: 1 };
  const P = (x, y, z) => ({ cx: x, cy: y, z: Math.min(z, L.camMax) });
  if (!L.portrait) switch (key) {
    case 'tsolo': return P(930, 575, 1.05);
    case 'topiano': case 'psolo': return P(925, 575, 1.04);
    case 'bsolo': return P(985, 578, 1.07);
    case 'tTenor': return P(940, 560, 1.03);
    case 'tPiano': return P(920, 560, 1.03);
    case 'tDrums': return P(1000, 560, 1.03);
    case 'tCongas': return P(1010, 560, 1.03);
    case 'ds1': return P(1340, 630, 1.12);
    case 'ds2': return P(1360, 610, 1.18);
    case 'ds3': return P(1370, 640, 1.23);
    case 'ds4': return P(1390, 640, 1.29);
    case 'ds5': return P(1250, 600, 1.1);
    default: return full;
  }
  // portrait: gentle zooms anchored to the bottom edge so the front row and labels stay in frame
  const B = (x, z) => P(x, L.VH - L.VH / (2 * Math.min(z, L.camMax)), z);
  switch (key) {
    case 'tsolo': case 'tTenor': return B(420, 1.04);
    case 'topiano': case 'psolo': case 'tPiano': return B(470, 1.05);
    case 'bsolo': return B(560, 1.06);
    case 'tDrums': case 'ds1': case 'ds5': return B(620, 1.04);
    case 'tCongas': return B(640, 1.04);
    case 'ds2': case 'ds3': return B(600, 1.06);
    case 'ds4': return B(600, 1.08);
    default: return full;
  }
}
// segment list: [startTime, fieldKey, camKey, tweenSeconds]
const SEGS = (() => {
  const s = [];
  const add = (bar, f, c, d, off = 0) => s.push([barT(bar) + off, f, c, d]);
  add(1,'intro1','full',0.01); add(3,'intro2','full',2); add(5,'intro3','full',2); add(7,'intro4','full',2); add(8,'intro5','full',1.4);
  add(9,'theme','full',0.9); add(41,'tsolo','tsolo',2); add(71,'topiano','topiano',2); add(73,'psolo','psolo',1);
  add(103,'bsolo','full',1.8); add(105,'bsolo','bsolo',2);
  const tk = { tenor:'tTenor', drums:'tDrums', piano:'tPiano', congas:'tCongas' };
  add(137,'tTenor','tTenor',1.2);
  for (const [b, who] of TRADES.slice(1)) add(b, tk[who], tk[who], 0.8);
  add(169,'ds1','ds1',1.4); add(177,'ds2','ds2',1.6); add(185,'ds3','ds3',1.6); add(193,'ds4','ds4',1.2); add(197,'ds5','ds5',1.4);
  add(199,'ds5','full',2.2);
  add(201,'reprise','full',1.0); add(233,'coda','full',1.5);
  s.push([RELEASE_T, 'final', 'full', 0.7]);
  return s;
})();
let SEG_START = null; // per-layout precomputed start values
function prepSegs(L) {
  SEG_START = []; let prevF = fieldCfg(SEGS[0][1], L), prevC = camCfg(SEGS[0][2], L);
  for (let i = 0; i < SEGS.length; i++) {
    if (i > 0) { const [t0, f, c, d] = SEGS[i - 1]; const u = sstep((SEGS[i][0] - t0) / d);
      prevF = lerpCfg(SEG_START[i - 1].f, fieldCfg(f, L), u); prevC = lerpCfg(SEG_START[i - 1].c, camCfg(c, L), u); }
    SEG_START.push({ f: prevF, c: prevC });
  }
}
function segAt(t) { let i = 0; for (let k = 0; k < SEGS.length; k++) if (SEGS[k][0] <= t) i = k; return i; }
function fieldsAt(t) { const i = segAt(t), [t0, f, , d] = SEGS[i]; return lerpCfg(SEG_START[i].f, fieldCfg(f, LAY), sstep((t - t0) / d)); }
let CAM_FIXED = false;
function cameraAt(t) { if (CAM_FIXED) return { cx: LAY.VW / 2, cy: LAY.VH / 2, z: 1 };
  const i = segAt(t), [t0, , c, d] = SEGS[i]; const v = lerpCfg(SEG_START[i].c, camCfg(c, LAY), sstep((t - t0) / d));
  return clampCam(v); }
function clampCam(v) { const L = LAY, z = Math.max(1, v.z), hw = L.VW / 2 / z, hh = L.VH / 2 / z;
  return { cx: clamp(v.cx, hw, L.VW - hw), cy: clamp(v.cy, hh, L.VH - hh), z }; }

/* =====================================================================
   render primitives (flat colour planes, no outlines)
   ===================================================================== */
let g = null;
function poly(c, p) { g.fillStyle = col(c); g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); }
function blob(c, p) { // smooth closed curve through mid-points
  const n = p.length / 2; g.fillStyle = col(c); g.beginPath();
  const mx = (i) => (p[(i % n) * 2] + p[((i + 1) % n) * 2]) / 2, my = (i) => (p[(i % n) * 2 + 1] + p[((i + 1) % n) * 2 + 1]) / 2;
  g.moveTo(mx(n - 1), my(n - 1));
  for (let i = 0; i < n; i++) g.quadraticCurveTo(p[i * 2], p[i * 2 + 1], mx(i), my(i));
  g.closePath(); g.fill(); }
function ell(c, x, y, rx, ry, r = 0) { g.fillStyle = col(c); g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), r, 0, Math.PI * 2); g.fill(); }
function circ(c, x, y, r) { ell(c, x, y, r, r); }
function ln(c, w, x1, y1, x2, y2, cap = 'round') { g.strokeStyle = col(c); g.lineWidth = w; g.lineCap = cap;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function pl(c, w, p, cap = 'round') { g.strokeStyle = col(c); g.lineWidth = w; g.lineCap = cap; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }
function seg(c, ax, ay, bx, by, wa, wb = wa) {
  const dx = bx - ax, dy = by - ay, L = hyp(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  g.fillStyle = col(c); g.beginPath();
  g.moveTo(ax + nx * wa, ay + ny * wa); g.lineTo(bx + nx * wb, by + ny * wb); g.lineTo(bx - nx * wb, by - ny * wb); g.lineTo(ax - nx * wa, ay - ny * wa);
  g.closePath(); g.fill();
  g.beginPath(); g.arc(ax, ay, wa, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(bx, by, wb, 0, Math.PI * 2); g.fill(); }
function tube(c, pts, ws) {
  const n = pts.length / 2, Lp = [], Rp = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = pts[b * 2] - pts[a * 2], ty = pts[b * 2 + 1] - pts[a * 2 + 1]; const L = hyp(tx, ty) || 1; tx /= L; ty /= L;
    const w = ws[i]; Lp.push(pts[i * 2] - ty * w, pts[i * 2 + 1] + tx * w); Rp.push(pts[i * 2] + ty * w, pts[i * 2 + 1] - tx * w);
  }
  const p = Lp.slice(); for (let i = n - 1; i >= 0; i--) p.push(Rp[i * 2], Rp[i * 2 + 1]); poly(c, p); return { L: Lp, R: Rp };
}
function bez(p0, p1, p2, p3, n) { const o = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t;
    o.push(u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0], u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1]); } return o; }
function hitMarks(x, y, age, strength, c, up = -Math.PI / 2, spread = 0.75) {
  if (age < 0 || age > 0.09) return;
  const a = 1 - age / 0.09; g.save(); g.globalAlpha = a;
  const n = strength > 0.62 ? 3 : 2, r0 = 9 + age * 140, len = 7 + strength * 13;
  for (let i = 0; i < n; i++) { const th = up + (n === 3 ? (i - 1) * spread : (i - 0.5) * spread);
    ln(c, 3, x + Math.cos(th) * r0, y + Math.sin(th) * r0, x + Math.cos(th) * (r0 + len), y + Math.sin(th) * (r0 + len), 'butt'); }
  g.restore();
}

/* ---------- heads: angular profile / three-quarter, closed-eye line, red shade planes ---------- */
const HP = [-14,4, -22,-16, -26,-38, -23,-58, -10,-71, 8,-72, 19,-62, 22,-50, 21,-45, 31,-31, 23,-28, 24,-22, 21,-19, 23,-15, 20,-8, 14,-2, 5,3];
const HQ = [-18,4, -26,-14, -28,-38, -25,-58, -12,-72, 6,-74, 20,-66, 25,-52, 25,-45, 31,-32, 26,-29, 26,-22, 23,-13, 16,-4, 6,3];
const HAIR = {
  pomp:  [-22,-14, -28,-40, -27,-62, -15,-81, 3,-92, 22,-90, 32,-80, 27,-70, 16,-66, 8,-64, 1,-58, -4,-47, -9,-34, -15,-22],
  slick: [-20,-12, -27,-36, -26,-58, -12,-74, 8,-77, 21,-69, 23,-60, 12,-64, 0,-62, -6,-54, -9,-41, -13,-27],
  crop:  [-22,-40, -28,-50, -26,-64, -12,-78, 8,-80, 22,-72, 27,-59, 19,-64, 6,-66, -6,-63, -14,-58, -17,-50],
};
function head(sp, x, y, ang, sz, dir) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(dir * sz / 72, sz / 72);
  const tq = sp.tq;
  if (sp.hair === 'hat') poly(K.ink, [-24,-18, -29,-42, -25,-60, -12,-58, -14,-40, -19,-24]);
  if (sp.hair === 'knit') poly(K.ink, [-22,-16, -28,-40, -22,-50, -14,-40, -17,-24]);
  poly(sp.skin, tq ? HQ : HP);
  if (tq) { poly(sp.ear, [-28,-41, -21,-43, -18,-30, -24,-26]); poly(sp.shade, [-22,-30, -7,-25, -6,-11, -15,-6, -23,-15]);
    poly(sp.shade, [20,-44, 27,-32, 22,-29]); }
  else { poly(sp.ear, [-12,-41, -3,-43, -1,-30, -8,-26]); poly(sp.shade, [-4,-31, 13,-25, 13,-12, 5,-4, -7,-11]); }
  if (sp.hair === 'pomp' || sp.hair === 'slick' || sp.hair === 'crop') poly(K.ink, HAIR[sp.hair]);
  if (sp.hair === 'hat') { poly(K.ink, [-25,-62, -23,-87, 23,-87, 25,-62]); poly(sp.band, [-25,-62, -24,-71, 24,-71, 25,-62]);
    poly(K.ink, [-40,-60, -33,-66, 35,-66, 42,-60, 32,-56, -31,-56]); }
  if (sp.hair === 'knit') { poly(sp.cap, [-28,-46, -28,-63, -18,-79, 0,-85, 18,-79, 27,-64, 28,-48]); poly(sp.capDk, [-30,-43, -29,-56, 28,-56, 29,-43]);
    for (let i = 0; i < 6; i++) ln(sp.capDk, 2, -22 + i * 9, -60 + Math.abs(i - 2.5) * 2.5, -20 + i * 8, -75 + Math.abs(i - 2.5) * 4); }
  g.strokeStyle = col(K.ink); g.lineCap = 'round'; g.lineWidth = 2.8;
  const eyes = tq ? [[-5,-42, 4,-41.5, -0.5,-39], [13,-42, 18.5,-41.5, 16,-40]] : [[8,-42, 17,-41, 12.5,-38.6]];
  for (const e of eyes) { g.beginPath(); g.moveTo(e[0], e[1]); g.quadraticCurveTo(e[4], e[5], e[2], e[3]); g.stroke(); }
  g.lineWidth = 3.4;
  const brows = tq ? [[-7,-50, 5,-51.5], [12,-51.5, 19,-50]] : [[6,-50, 19,-51.5]];
  for (const b of brows) { g.beginPath(); g.moveTo(b[0], b[1] + (sp.browLift || 0)); g.lineTo(b[2], b[3] + (sp.browLift || 0)); g.stroke(); }
  if (sp.mouth !== false) poly(K.red, tq ? [10,-17, 18,-17, 17,-14, 11,-14] : [17,-19, 22.5,-18, 22,-16, 17,-16]);
  g.restore();
}
function neck(sp, x0, y0, x1, y1, w) { seg(sp.skin, x0, y0, x1, y1, w, w * 0.9);
  const dx = x1 - x0, dy = y1 - y0, L = hyp(dx, dy) || 1; // red neck shade under the jaw
  poly(sp.shade, [x1 - dy / L * w * 0.2 + dx / L * 2, y1 + dx / L * w * 0.2, x1 + dy / L * w, y1 - dx / L * w + 2,
    x1 + dy / L * w + (x0 - x1) * 0.45, y1 - dx / L * w + (y0 - y1) * 0.45, x1 - dy / L * w * 0.1 + (x0 - x1) * 0.25, y1 + (y0 - y1) * 0.25]); }
// hands: a palm mass + 2–3 thick finger bands
function palm(c, x, y, ang, rx = 12, ry = 9) { ell(c, x, y, rx, ry, ang); }
function fingers(c, x, y, tips, w = 4.4) { for (const [tx, ty] of tips) seg(c, x, y, tx, ty, w, w * 0.85); }
function gripHand(c, x, y, ang) { palm(c, x, y, ang, 11, 9.5);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let i = 0; i < 3; i++) { const o = -4 + i * 5; seg(c, x + ca * o - sa * 6, y + sa * o + ca * 6, x + ca * o + sa * 3, y + sa * o - ca * 3, 3.6); } }
function armDraw(sh, hd, l1, l2, pref, cs, wU, wF, cuff, cuffC, skin, who, cuffFrac = 0.8) {
  const el = ik(sh[0], sh[1], hd[0], hd[1], l1, l2, pref[0], pref[1], who);
  seg(cs, sh[0], sh[1], el[0], el[1], wU, wU * 0.88);
  const cx = lerp(el[0], hd[0], cuffFrac), cy = lerp(el[1], hd[1], cuffFrac);
  if (cuff) { seg(skin, cx, cy, hd[0], hd[1], wF * 0.62, wF * 0.55); seg(cs, el[0], el[1], cx, cy, wU * 0.88, wF);
    const c2x = lerp(el[0], hd[0], cuffFrac + 0.07), c2y = lerp(el[1], hd[1], cuffFrac + 0.07);
    seg(cuffC, cx, cy, c2x, c2y, wF * 0.98, wF * 0.9); }
  else seg(cs, el[0], el[1], hd[0], hd[1], wU * 0.88, wF);
  return el;
}

/* =====================================================================
   performers — motion (pure functions of time) + drawing
   ===================================================================== */
function phrasesOf(evs, gap) { const ph = []; let cur = null;
  for (const e of evs) { if (!cur || e.s - cur.e > gap) { cur = { s: e.s, e: e.e, notes: [] }; ph.push(cur); }
    cur.notes.push(e); cur.e = Math.max(cur.e, e.e); }
  for (const p of ph) { const ns = p.notes.map(x => x.n); p.lo = Math.min(...ns); p.hi = Math.max(...ns);
    p.mean = ns.reduce((a, b) => a + b, 0) / ns.length; } return ph; }
function phraseIdx(ph, t) { let lo = 0, hi = ph.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ph[m].s <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function sounding(evs, t) { const out = []; let i = lastIdx(evs, t);
  for (let k = i; k >= 0 && k > i - 40; k--) { const e = evs[k]; if (e.s <= t && t < e.e) out.push(e); if (t - e.s > 6) break; } return out; }
function pulseFrom(evs, t, tau, w = 1) { let v = 0, i = lastIdx(evs, t);
  for (let k = i; k >= 0; k--) { const d = t - evs[k].s; if (d > tau * 5) break; v += Math.exp(-d / tau) * (evs[k].v / 127) * w; } return v; }
// an "activity window": 1 inside [a-pre, b+post], ramps outside (pure)
function windowVal(ph, t, pre, post, ramp) { const i = phraseIdx(ph, t + pre);
  let best = 0; for (let k = Math.max(0, i - 1); k <= Math.min(ph.length - 1, i + 1); k++) {
    const a = ph[k].s - pre, b = ph[k].e + post; let v;
    if (t >= a && t <= b) v = 1; else if (t < a) v = 1 - sstep((a - t) / ramp); else v = 1 - sstep((t - b) / ramp);
    best = Math.max(best, v); } return best; }
function soloAmp(t) { const b = barAt(t); if (b >= 41 && b <= 72) return lerp(0.55, 1.3, (b - 41) / 31);
  if (b >= 137 && b <= 140) return 1.1; if (b >= 233) return 1.0; if (b >= 201) return 0.7; return 0.6; }

/* ---------------- tenor ---------------- */
const TEN = { ph: phrasesOf(EV.tenor, 0.55) };
// simplified tenor fingering on the written pitch (concert + M9): [oct, palm, LH1, LH2, LH3, RH1, RH2, RH3]
const FING = { 2:'111111', 3:'111111', 4:'111110', 5:'111100', 6:'111010', 7:'111000', 8:'111000', 9:'110000', 10:'100000', 11:'100000', 0:'010000', 1:'000000' };
function tenorPads(n) { if (n == null) return [0,0,0,0,0,0,0,0]; const w = n + 14, pc = w % 12;
  const palm = w >= 86, oct = w >= 74; const f = palm ? '000000' : FING[pc];
  return [oct ? 1 : 0, palm ? 1 : 0, ...f.split('').map(Number)]; }
function tenorPose(t) {
  const tt = Math.min(t, 359.9), ph = TEN.ph, i = phraseIdx(ph, tt), cur = i >= 0 ? ph[i] : null, nxt = ph[i + 1];
  const amp = soloAmp(tt);
  let breath = 0.25, arch = 0, fwd = 0, bell = 0, sound = 0, padsNote = null;
  // inhale before a phrase
  if (nxt && nxt.s - tt < 0.5 && nxt.s >= tt) breath = lerp(0.25, 1, sstep(1 - (nxt.s - tt) / 0.5));
  if (cur && tt <= cur.e + 0.6) {
    const prog = clamp((tt - cur.s) / Math.max(0.4, cur.e - cur.s), 0, 1);
    if (tt <= cur.e) { breath = Math.max(breath, lerp(1, 0.2, prog)); arch = amp * Math.sin(Math.PI * prog) ** 1.2; }
    else { const r = (tt - cur.e) / 0.6; arch = 0; breath = Math.max(breath, lerp(0.2, 0.3, r)); }
    fwd = Math.exp(-((((tt - cur.s) - 0.18) / 0.32) ** 2)) * (0.8 + 0.2 * amp);
    // pitch contour → bell / shoulder lift
    const k = lastIdx(EV.tenor, tt), e = EV.tenor[k];
    if (e && e.s >= cur.s) { const pe = EV.tenor[k - 1]; const p0 = pe && pe.s >= cur.s ? pe.n : e.n;
      const pp = lerp(p0, e.n, sstep((tt - e.s) / 0.12)); bell = clamp((pp - cur.mean) / 9, -0.6, 1);
      if (tt < e.e) { sound = 1; padsNote = e.n; } else if (tt - e.e < 0.1) padsNote = e.n; }
  }
  const horn = windowVal(ph, tt, 1.25, 1.6, 0.7);
  const restLook = 1 - horn;
  // listening: small nod on 2 & 4 when resting
  const beatPh = (tt / BEAT) % 2; const nod = restLook * 0.035 * Math.exp(-((((beatPh + 2) % 2) - 1) ** 2) / 0.02);
  const ens = ensPulse(tt);
  return { arch, fwd, breath, bell, sound, horn, pads: tenorPads(padsNote), nod, ens, look: restLook, t: tt };
}
const SAX = (() => {
  const neckP = bez([14,4],[30,7],[41,20],[40,40],6);
  const body = [40,40, 33,80, 26,120, 19,160, 13,192];
  const bow = bez([13,192],[6,238],[44,256],[61,222],8);
  const bell = bez([61,222],[66,205],[70,186],[74,160],5);
  const path = [...neckP.slice(0, -2), ...body, ...bow.slice(2), ...bell.slice(2)];
  const n = path.length / 2, ws = [];
  for (let i = 0; i < n; i++) { const y = path[i * 2 + 1]; let w;
    if (i < neckP.length / 2 - 1) w = 4.5 + i * 0.5; else if (y < 195 && i < 12) w = lerp(8, 18, clamp((y - 40) / 152, 0, 1));
    else w = 19; ws.push(w); }
  // flare the last bell points
  const nb = bell.length / 2 - 1; for (let j = 0; j < nb; j++) ws[n - 1 - j] = lerp(34, 21, j / nb);
  const padAt = (s, side = 1) => { const y = lerp(40, 192, s), x = lerp(40, 13, s), w = lerp(8, 18, s);
    return [x + side * w * 0.55, y + 2]; };
  const pads = [[30,47], padAt(0.06), padAt(0.2), padAt(0.3), padAt(0.4), padAt(0.56), padAt(0.66), padAt(0.76)];
  return { path, ws, pads, upper: padAt(0.3, -1.4), lower: padAt(0.66, -1.35), bellC: [76, 158] };
})();
const TENOR_SP = { skin: K.skin3, shade: K.shade3, ear: K.ear3, hair: 'pomp' };
function drawTenor(p) {
  // design frame faces right; station mirrors it so the tenor faces the piano
  const amp = 1;
  const hip = [2 + 22 * p.arch - 9 * p.fwd, -287 + 5 * p.fwd + 4 * p.arch];   // resting S-curve: hips forward, chest back
  const lean = -0.06 - 0.24 * p.arch + 0.21 * p.fwd - 0.04 * p.ens + 0.03 * p.look;
  const spl = 182 + 3 * p.breath;
  const sh = [hip[0] + Math.sin(lean) * spl, hip[1] - Math.cos(lean) * spl - 7 * Math.max(0, p.bell) * (1 - p.look) - 6 * p.breath];
  const dx = (sh[0] - hip[0]) / spl, dy = (sh[1] - hip[1]) / spl, fx = -dy, fy = dx;
  const T = (u, v) => [hip[0] + (sh[0] - hip[0]) * v + fx * u, hip[1] + (sh[1] - hip[1]) * v + fy * u];
  // legs (navy trousers, ink shoes)
  const kneeF = [30 + 9 * p.arch + 6 * p.fwd, -150 + 4 * p.fwd], kneeB = [-26 + 7 * p.arch, -152];
  seg(K.navyDk, ...T(-22, 0.02), ...kneeB, 23, 17); seg(K.navyDk, ...kneeB, -36, -14, 17, 13);
  poly(K.ink, [-60,-1, -54,-16, -26,-18, -18,-2]);
  seg(K.navy, ...T(10, 0.02), ...kneeF, 24, 17); seg(K.navy, ...kneeF, 22, -14, 17, 13);
  poly(K.ink, [8,-18, 30,-18, 52,-8, 54,0, 8,0]);
  // sax frame
  const mouthLocal = [23, -17];
  const nk0 = T(2, 1.0), headTilt = 0.1 + 0.07 * p.arch + 0.12 * p.horn - 0.12 * p.bell * p.horn + 0.07 * p.fwd + p.nod - 0.08 * p.look;
  const nk1 = [nk0[0] + Math.sin(lean * 0.6 + 0.12) * 20, nk0[1] - Math.cos(lean * 0.6 + 0.12) * 20];
  const hs = 74 / 72; const ca = Math.cos(headTilt), sa = Math.sin(headTilt);
  const mouth = [nk1[0] + (mouthLocal[0] * ca - mouthLocal[1] * sa) * hs, nk1[1] + (mouthLocal[0] * sa + mouthLocal[1] * ca) * hs];
  const restO = [T(30, 0.86)[0], T(30, 0.86)[1]];
  const org = [lerp(restO[0], mouth[0], p.horn), lerp(restO[1], mouth[1], p.horn)];
  const th = lerp(0.1, -0.06 - 0.2 * p.bell - 0.09 * p.arch + 0.05 * p.fwd, p.horn);
  const cs = Math.cos(th), sn = Math.sin(th);
  const SX = (x, y) => [org[0] + x * cs - y * sn, org[1] + x * sn + y * cs];
  const up = SX(...SAX.upper), lo = SX(...SAX.lower);
  // far arm (to lower stack) behind torso
  const shB = T(-8, 0.95), shF = T(30, 0.96);
  const elB = ik(shB[0], shB[1], lo[0], lo[1], 106, 102, 0.3, 1, 'tenor-far');
  seg(K.redDk, ...shB, ...elB, 17, 15); seg(K.redDk, ...elB, lo[0] - 6, lo[1] + 2, 15, 12);
  // jacket (red double-breasted) with mustard misregistration
  const J = [T(-68,1.0), T(-42,1.07), T(-12,1.09), T(14,1.07), T(42,1.03), T(52 + 3 * p.breath,0.84), T(47 + 3 * p.breath,0.64), T(31,0.42), T(40,0.12), T(46,-0.3), T(-54,-0.3), T(-46,0.1), T(-40,0.42), T(-58,0.76)].flat();
  g.save(); g.translate(-3, 3); poly(K.mustard, J); g.restore();
  poly(K.red, J);
  poly(K.cream, [...T(-14,1.07), ...T(20,1.06), ...T(5,0.6)]);
  poly(K.teal, [...T(0,1.03), ...T(7,1.03), ...T(6,0.66), ...T(2,0.64)]);
  poly(K.redDk, [...T(-12,1.06), ...T(-2,0.66), ...T(-18,0.86)]); poly(K.redDk, [...T(17,1.05), ...T(7,0.66), ...T(24,0.84)]);
  for (const [u, v] of [[-8,0.5],[17,0.5],[-8,0.36],[17,0.36]]) circ(K.ink, ...T(u, v), 3.2);
  // neck + head
  neck(TENOR_SP, ...T(1, 0.98), nk1[0], nk1[1] + 4, 12);
  head(TENOR_SP, nk1[0], nk1[1], headTilt, 74, 1);
  // saxophone: mustard body, darker shadow face, cream highlight, pads ink/cream
  g.save(); g.translate(org[0], org[1]); g.rotate(th);
  tube(K.mustard, SAX.path, SAX.ws);
  const sh2 = SAX.path.slice(10, 34).map((v, i) => i % 2 === 0 ? v - 7 : v + 1);
  tube(K.mustardDk, sh2, SAX.ws.slice(5, 17).map(w => w * 0.42));
  ell(K.cream, SAX.bellC[0], SAX.bellC[1], 35, 13, 0.2); ell(K.mustardDk, SAX.bellC[0] + 1, SAX.bellC[1] + 1, 27, 8.5, 0.2);
  pl(K.cream, 2, [45,48, 38,90, 31,130, 25,170]);
  tube(K.ink, [-2,-1, 8,1, 16,4], [3.8, 4.8, 5.4]);
  for (let k = 0; k < SAX.pads.length; k++) { const [x, y] = SAX.pads[k]; circ(p.pads[k] ? K.ink : K.cream, x, y, k < 2 ? 4.2 : 5.6); }
  g.restore();
  // hands on the horn (over the instrument)
  const padW = k => SX(...SAX.pads[k]);
  palm(TENOR_SP.skin, lo[0], lo[1], th + 0.4, 12, 10);
  fingers(TENOR_SP.skin, lo[0] + 4, lo[1], [5,6,7].map(k => { const q = padW(k); return [q[0] + (p.pads[k] ? 0 : 3), q[1] - (p.pads[k] ? 0 : 3)]; }), 4.2);
  const elF = ik(shF[0], shF[1], up[0], up[1], 106, 102, -0.5, 1, 'tenor-near');
  seg(K.red, ...shF, ...elF, 18, 16); seg(K.red, ...elF, up[0] - 5, up[1] + 3, 16, 12.5);
  seg(K.cream, lerp(elF[0], up[0], 0.78), lerp(elF[1], up[1], 0.78), up[0] - 5, up[1] + 3, 12.5, 11);
  palm(TENOR_SP.skin, up[0], up[1], th + 0.4, 12, 10);
  fingers(TENOR_SP.skin, up[0] + 4, up[1], [2,3,4].map(k => { const q = padW(k); return [q[0] + (p.pads[k] ? 0 : 3), q[1] - (p.pads[k] ? 0 : 3)]; }), 4.2);
  return { mouth, org, up, lo };
}

/* ---------------- piano ---------------- */
const PNO = { lo: 41, hi: 89, X0: 165, Lx: 225, Dx: 60, Dy: -100, H: -300 };
const pScr = (l, w, h) => [PNO.X0 + PNO.Lx * l + PNO.Dx * w, PNO.H * h + PNO.Dy * w];
const WHITE = [1,0,1,0,1,1,0,1,0,1,0,1];
const NWHITE = (() => { let n = 0; for (let p = PNO.lo; p <= PNO.hi; p++) if (WHITE[p % 12]) n++; return n; })();
function keyU(p) { let w = 0; for (let q = PNO.lo; q < p; q++) if (WHITE[q % 12]) w++; return WHITE[p % 12] ? (w + 0.5) / NWHITE : w / NWHITE; }
const KEYU = []; for (let p = PNO.lo; p <= PNO.hi; p++) KEYU[p] = keyU(p);
// u: 0 = bass end (far), 1 = treble end (near); d: 0 player edge … 1 fallboard
function kbPt(u, d) { const w = 1.32 - 1.22 * u; return pScr(-0.14 + 0.16 * d, w, 0.74); }
function chordsOf(evs) { const out = []; for (const e of evs) { const c = out[out.length - 1];
  if (c && Math.abs(c.s - e.s) < 0.012) { c.notes.push(e); c.e = Math.max(c.e, e.e); } else out.push({ s: e.s, e: e.e, notes: [e] }); }
  for (const c of out) { const us = c.notes.map(n => KEYU[n.n]); c.u = us.reduce((a, b) => a + b, 0) / us.length;
    c.span = Math.max(...c.notes.map(n => n.n)) - Math.min(...c.notes.map(n => n.n)); c.v = Math.max(...c.notes.map(n => n.v)); } return out; }
const PCH = { R: chordsOf(EV.pianoRH), L: chordsOf(EV.pianoLH) };
PCH.R.forEach(c => c.s0 = c.s); PCH.L.forEach(c => c.s0 = c.s);
const PPH = { R: phrasesOf(EV.pianoRH, 1.6), L: phrasesOf(EV.pianoLH, 2.4) };
function pianoHand(side, t) {
  const tt = Math.min(t, RELEASE_T + 0.6), ch = PCH[side], i = lastIdx(ch, tt), c = ch[i], n = ch[i + 1];
  const evs = side === 'R' ? EV.pianoRH : EV.pianoLH;
  const pressed = sounding(evs, tt).filter(e => !(tt > RELEASE_T));
  const active = windowVal(PPH[side], tt, 0.9, 1.2, 0.8);
  let u = c ? c.u : (n ? n.u : 0.5), lift = 0;
  if (pressed.length) { u = pressed.reduce((a, e) => a + KEYU[e.n], 0) / pressed.length; }
  else if (c && n) { const g0 = c.e, g1 = n.s, gap = g1 - g0; const q = clamp((tt - g0) / Math.max(0.05, gap), 0, 1);
    u = lerp(c.u, n.u, sstep((q - 0.35) / 0.65)); lift = Math.sin(Math.PI * q) * clamp(gap * 26, 5, 22); }
  else if (c) lift = clamp((tt - c.e) * 40, 0, 18);
  const att = c ? tt - c.s : 9;
  const press = pressed.length ? Math.exp(-att / 0.07) : 0;
  const kind = pressed.length >= 3 || (pressed.length === 2 && Math.abs(pressed[0].n - pressed[1].n) < 10) ? 'block'
    : pressed.length === 2 ? 'octave' : pressed.length === 1 ? 'single' : 'hover';
  return { u: clamp(u, 0.05, 0.95), lift, press, pressed, active, kind, vel: c ? c.v / 127 : 0.5, att };
}
function pianoPose(t) {
  const R = pianoHand('R', t), L = pianoHand('L', t), tt = Math.min(t, 359.9);
  const act = Math.max(R.active, L.active);
  const nod = pulseFrom(EV.pianoLH, tt, 0.18, 0.8) * act;
  const reg = ((R.u + L.u) / 2 - 0.5);
  return { R, L, act, nod: Math.min(nod, 1), reg, ens: ensPulse(tt), t: tt };
}
const PIANO_SP = { skin: K.skin2, shade: K.shade2, ear: K.ear2, hair: 'slick' };
function drawPianoCase(p) {
  const S = (l, w, h) => pScr(l, w, h);
  const out = [[0,0],[0.55,0],[0.9,0.05],[1.3,0.35],[1.6,0.75],[1.85,1.15],[1.9,1.35],[1.85,1.45]];
  // legs + lyre (ink, mustard casters)
  for (const [l, w] of [[0.1,0.12],[1.66,0.98],[0.12,1.32]]) { const a = S(l, w, 0.66), b = S(l, w, 0.02);
    seg(K.ink, a[0], a[1], b[0], b[1], 9, 6); ell(K.mustard, b[0], b[1] + 2, 8, 3.5); }
  const ly = S(0.0, 0.66, 0.66), ly2 = S(0.0, 0.66, 0.06);
  ln(K.ink, 4, ly[0] - 8, ly[1], ly2[0] - 6, ly2[1]); ln(K.ink, 4, ly[0] + 8, ly[1], ly2[0] + 6, ly2[1]);
  poly(K.ink, [ly2[0] - 16, ly2[1] - 6, ly2[0] + 16, ly2[1] - 6, ly2[0] + 16, ly2[1] + 6, ly2[0] - 16, ly2[1] + 6]);
  ln(K.mustard, 4, ly2[0] - 10, ly2[1] + 2, ly2[0] - 26, ly2[1] + 6, 'butt'); ln(K.mustard, 4, ly2[0] + 2, ly2[1] + 2, ly2[0] - 12, ly2[1] + 7, 'butt');
  // rim (side face) and keybed block
  const top = out.map(([l, w]) => S(l, w, 0.98)), bot = out.map(([l, w]) => S(l, w, 0.66));
  const rim = []; top.slice(0, 7).forEach(q => rim.push(...q)); bot.slice(0, 7).reverse().forEach(q => rim.push(...q));
  g.save(); g.translate(4, -3); poly(K.red, rim); g.restore();
  poly(K.ink, rim);
  // soundboard (inside) and strings
  const sb = []; top.forEach(q => sb.push(...q)); sb.push(...S(0, 1.45, 0.98));
  poly(K.mustardDk, sb);
  for (let k = 0; k < 7; k++) { const w = 0.25 + k * 0.17; const a = S(0.06, w, 0.98), b = S(1.25 + w * 0.42, w, 0.98); ln(K.ink, 1.5, a[0], a[1], b[0], b[1]); }
  // lid propped on the treble side, hinged on the bass side (35°)
  const al = 0.5, ca = Math.cos(al), sa = Math.sin(al);
  const R = (l, w) => S(l, 1.45 - (1.45 - w) * ca, 0.98 + (1.45 - w) * sa);
  const lidPts = [[0.3,0], ...out.slice(1)];
  const lid = []; lidPts.forEach(([l, w]) => lid.push(...R(l, w))); lid.push(...S(0.3, 1.45, 0.98));
  const pa = S(1.08, 0.1, 0.98), pb = R(1.08, 0.12); ln(K.ink, 3, pa[0], pa[1], pb[0], pb[1]);
  poly(K.ink, lid);
  const edge = []; lidPts.forEach(([l, w]) => { const q = R(l, w); edge.push(q[0] + 2, q[1] + 7); }); pl(K.teal, 3, edge);
  poly(K.ink, [...S(0, 0, 1.0), ...S(0.3, 0, 1.0), ...S(0.3, 1.45, 1.0), ...S(0, 1.45, 1.0)]); // folded front flap
  // music desk (tilted ink plate)
  poly(K.inkLt, [...S(0.06, 0.34, 0.86), ...S(0.06, 1.16, 0.86), ...S(0.12, 1.16, 1.06), ...S(0.12, 0.34, 1.06)]);
  // keybed front + cheek blocks
  poly(K.ink, [...S(-0.15, 0.04, 0.745), ...S(-0.15, 1.38, 0.745), ...S(-0.15, 1.38, 0.66), ...S(-0.15, 0.04, 0.66)]);
  poly(K.ink, [...S(-0.15, 0.03, 0.8), ...S(0.03, 0.03, 0.8), ...S(0.03, 0.1, 0.8), ...S(-0.15, 0.1, 0.8), ...S(-0.15, 0.1, 0.72), ...S(-0.15, 0.03, 0.72)]);
}
function drawKeys(p) {
  const A = kbPt(0, 0), B = kbPt(1, 0), C = kbPt(1, 1), D = kbPt(0, 1);
  poly(K.cream, [...A, ...B, ...C, ...D]);
  const pr = new Map(); for (const e of [...p.R.pressed, ...p.L.pressed]) pr.set(e.n, 1);
  for (let n = PNO.lo; n <= PNO.hi; n++) { const u = KEYU[n];
    if (WHITE[n % 12]) { if (pr.has(n)) { const w = 0.5 / NWHITE; const a = kbPt(u - w, 0.02), b = kbPt(u + w, 0.02), c = kbPt(u + w, 0.98), d = kbPt(u - w, 0.98);
        poly(K.mustard, [...a, ...b, ...c, ...d]); } }
  }
  for (let n = PNO.lo; n <= PNO.hi; n++) if (!WHITE[n % 12]) { const u = KEYU[n]; const a = kbPt(u, 0.4), b = kbPt(u, 1.0);
    ln(pr.has(n) ? K.red : K.ink, pr.has(n) ? 4.4 : 3.2, a[0], a[1], b[0], b[1], 'butt'); }
  // octave C separators (key division lines)
  for (let n = PNO.lo; n <= PNO.hi; n += 12) { const u = KEYU[n] - 0.5 / NWHITE; const a = kbPt(u, 0), b = kbPt(u, 0.4); ln(K.mustardDk, 1.5, a[0], a[1], b[0], b[1], 'butt'); }
}
function pianoHandGeo(h, side) {
  const lift = h.lift * h.active, idle = 1 - h.active;
  const base = kbPt(h.u, 0.22); const press = h.press * 3;
  let x = base[0] - 2, y = base[1] - 15 - lift + press;
  // resting on the thigh when the hand is idle
  const rest = side === 'R' ? [62, -190] : [52, -196];
  x = lerp(x, rest[0], idle); y = lerp(y, rest[1], idle);
  return { x, y, idle };
}
function drawPianist(p) {
  const tt = p.t, sw = 0.03 * Math.sin(tt * 0.9) * p.act;
  const hip = [-6, -166];
  const lean = 0.42 + 0.06 * p.act + 0.04 * p.nod - 0.03 * p.reg + sw - 0.02 * p.ens;
  const spl = 176, sh = [hip[0] + Math.sin(lean) * spl, hip[1] - Math.cos(lean) * spl];
  const dx = (sh[0] - hip[0]) / spl, dy = (sh[1] - hip[1]) / spl, fx = -dy, fy = dx;
  const T = (u, v) => [hip[0] + (sh[0] - hip[0]) * v + fx * u, hip[1] + (sh[1] - hip[1]) * v + fy * u];
  // bench (red) + legs
  poly(K.red, [-62,-150, 60,-150, 56,-128, -58,-128]); ln(K.ink, 6, -50,-128, -54,0, 'butt'); ln(K.ink, 6, 46,-128, 50,0, 'butt');
  // legs: far then near; near foot on the pedal
  const ped = pScr(-0.08, 0.6, 0.04);
  seg(K.inkLt2, ...T(-6, 0.02), 84, -176, 19, 15); seg(K.inkLt2, 84, -176, 88, -10, 14, 11); poly(K.ink, [76,-14, 110,-12, 114,0, 74,0]);
  seg(K.ink, ...T(10, 0.04), 96, -170, 20, 16); seg(K.ink, 96, -170, ped[0] - 14, ped[1] - 6, 15, 11);
  poly(K.inkLt, [ped[0] - 26, ped[1] - 14, ped[0] + 6, ped[1] - 8, ped[0] + 8, ped[1] + 2, ped[0] - 28, ped[1] + 1]);
  drawKeys(p);
  const hR = pianoHandGeo(p.R, 'R'), hL = pianoHandGeo(p.L, 'L');
  const shF = T(16, 0.96), shB = T(-12, 1.0);
  // far (left) arm behind torso
  const elB = ik(shB[0], shB[1], hL.x, hL.y, 100, 96, -0.3, 1, 'piano-LH');
  seg(K.inkLt2, ...shB, ...elB, 16, 14); seg(K.inkLt2, ...elB, hL.x - 8, hL.y + 2, 14, 11);
  seg(K.cream, lerp(elB[0], hL.x, 0.8), lerp(elB[1], hL.y, 0.8), hL.x - 7, hL.y + 2, 11, 10);
  // tuxedo torso
  const J = [T(-50,1.03), T(-12,1.08), T(14,1.07), T(36,0.99), T(40,0.72), T(30,0.4), T(36,-0.04), T(-40,-0.06), T(-44,0.4), T(-52,0.82)].flat();
  g.save(); g.translate(-3, 3); poly(K.red, J); g.restore();
  poly(K.ink, J);
  poly(K.cream, [...T(-6,1.07), ...T(14,1.06), ...T(5,0.66)]);
  poly(K.inkLt, [...T(-8,1.07), ...T(2,0.64), ...T(-14,0.84)]); poly(K.inkLt, [...T(16,1.05), ...T(7,0.66), ...T(22,0.86)]);
  poly(K.red, [...T(-4,1.02), ...T(5,0.98), ...T(14,1.02), ...T(14,0.95), ...T(5,0.98), ...T(-4,0.95)]);
  const nk0 = T(3, 0.99), ht = 0.32 + 0.1 * p.act + 0.06 * p.nod + 0.25 * (1 - p.act) * -0.4;
  const nk1 = [nk0[0] + Math.sin(lean + 0.25) * 20, nk0[1] - Math.cos(lean + 0.25) * 20];
  neck(PIANO_SP, ...T(2, 0.98), nk1[0], nk1[1] + 4, 12);
  head(PIANO_SP, nk1[0], nk1[1], ht, 72, 1);
  // hands: far hand then near arm + hand
  drawPianoHand(p.L, hL, 'L');
  const elF = ik(shF[0], shF[1], hR.x, hR.y, 100, 96, -0.2, 1, 'piano-RH');
  seg(K.ink, ...shF, ...elF, 17, 15); seg(K.ink, ...elF, hR.x - 8, hR.y + 2, 15, 12);
  seg(K.cream, lerp(elF[0], hR.x, 0.8), lerp(elF[1], hR.y, 0.8), hR.x - 7, hR.y + 2, 12, 10.5);
  drawPianoHand(p.R, hR, 'R');
}
const KNUCK = mix(K.skin2, K.red, 0.28);
function drawPianoHand(h, geo, side) {
  const skin = PIANO_SP.skin, A = kbPt(0, 0), B = kbPt(1, 0), L = hyp(B[0] - A[0], B[1] - A[1]);
  const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;               // along the keyboard (bass → treble)
  if (geo.idle > 0.6) { palm(skin, geo.x, geo.y, 0.2, 13, 9); fingers(skin, geo.x + 6, geo.y + 2, [[geo.x + 19, geo.y + 5], [geo.x + 17, geo.y + 10]], 4.2); return; }
  const tips = [];
  if (h.pressed.length) for (const e of h.pressed.slice(0, 4)) tips.push(kbPt(KEYU[e.n], WHITE[e.n % 12] ? 0.52 : 0.8));
  else for (const du of [-0.03, 0, 0.03]) { const q = kbPt(clamp(h.u + du, 0, 1), 0.45); tips.push([q[0], q[1] - 5 - h.lift * 0.5]); }
  // palm spans the notes it covers (wider for octaves / block chords)
  let lo = 1e9, hi = -1e9; for (const q of tips) { const s2 = (q[0] - geo.x) * ux + (q[1] - geo.y) * uy; lo = Math.min(lo, s2); hi = Math.max(hi, s2); }
  const half = clamp((hi - lo) / 2 + 9, 11, 26), mid = (lo + hi) / 2;
  const cx = geo.x + ux * mid * 0.8, cy = geo.y + uy * mid * 0.8, dep = 10 - h.press * 2;
  const P = (a, b) => [cx + ux * a + 1 * b, cy + uy * a - 0.15 * b];
  poly(skin, [...P(-half, -dep), ...P(half, -dep), ...P(half + 2, dep), ...P(-half - 2, dep * 0.8)]);
  poly(KNUCK, [...P(-half + 2, dep * 0.25), ...P(half, dep * 0.25), ...P(half + 2, dep), ...P(-half, dep * 0.85)]);
  const base = tips.map(q => { const s2 = (q[0] - cx) * ux + (q[1] - cy) * uy; return P(clamp(s2, -half + 3, half - 3), dep * 0.7); });
  tips.forEach((q, i) => seg(skin, base[i][0], base[i][1], q[0], q[1], h.kind === 'block' ? 4.6 : 4.2, 3.6));
  if (side === 'R' || h.kind === 'octave') { const th = P(side === 'R' ? half - 2 : -half + 2, dep); seg(skin, th[0], th[1], th[0] + 7, th[1] + 9, 4.2, 3.4); }
}

/* ---------------- bass ---------------- */
const BAS = { E: [-10, 10], lean: 0.15, open: [28, 33, 38, 43] };
BAS.u = [Math.sin(BAS.lean), -Math.cos(BAS.lean)]; BAS.n = [Math.cos(BAS.lean), Math.sin(BAS.lean)];
const bPt = (a, b) => [BAS.E[0] + a * BAS.u[0] + b * BAS.n[0], BAS.E[1] + a * BAS.u[1] + b * BAS.n[1]];
const STR_NUT = [-6, -2, 2, 6], STR_BR = [-16, -5.3, 5.3, 16], NUT_A = 600, BR_A = 165;
const strB = (s, a) => lerp(STR_BR[s], STR_NUT[s], (a - BR_A) / (NUT_A - BR_A));
// string + position for each bass note (prefer low positions, shift string when > 7 semitones)
{ let prev = 3; for (const e of EV.bass) { const b = barAt(e.s), solo = b >= 105 && b <= 136, centre = solo ? 6 : 3;
    let best = null, bc = 1e9;
    for (let k = 0; k < 4; k++) { const pos = e.n - BAS.open[k]; if (pos < 0 || pos > 12) continue;
      const c = Math.abs(pos - prev) * 0.8 + Math.abs(pos - centre) * 0.35 + (pos === 0 ? 1.2 : 0) + (pos > 10 ? (pos - 10) * 2 : 0);
      if (c < bc) { bc = c; best = k; } }
    if (best == null) best = 0; e.str = best; e.pos = clamp(e.n - BAS.open[best], 0, 12); prev = e.pos;
    e.a = NUT_A - (NUT_A - BR_A) * (1 - Math.pow(2, -e.pos / 12)); } }
const BPH = phrasesOf(EV.bass, 1.2);
function bassPose(t) {
  const tt = Math.min(t, RELEASE_T + 0.6), i = lastIdx(EV.bass, tt), c = EV.bass[i], n = EV.bass[i + 1];
  const b = barAt(tt), solo = b >= 105 && b <= 136;
  const active = windowVal(BPH, tt, 0.6, 0.8, 0.8) * (tt > RELEASE_T + 0.3 ? 0 : 1);
  // left hand position along the neck
  let la = c ? c.a : (n ? n.a : 520), lstr = c ? c.str : 2;
  if (c && n) { const shift = Math.min(0.11, (n.s - c.s) * 0.4); const q = sstep((tt - (n.s - shift)) / shift);
    la = lerp(c.a, n.a, q); lstr = q > 0.5 ? n.str : c.str; }
  const stopped = c && tt < c.e && tt <= RELEASE_T;
  // right-hand pluck cycle around each attack
  const plA = solo ? 352 : 318;
  let phase = 1, pstr = c ? c.str : 2;
  if (n && n.s - tt < 0.11 && n.s >= tt) { phase = -(n.s - tt) / 0.11; pstr = n.str; }        // approach (−1…0)
  else if (c && tt - c.s < 0.16) { phase = (tt - c.s) / 0.16; pstr = c.str; }                 // contact → follow through (0…1)
  const vib = c && tt < c.e + 0.04 && tt <= RELEASE_T ? (c.v / 127) * Math.exp(-(tt - c.s) / (solo ? 0.5 : 0.32)) : 0;
  const nod = pulseFrom(EV.bass, tt, 0.16, 1) * (solo ? 0.25 : 0.6) * active;
  return { la, lstr, stopped, plA, phase, pstr, vib, vibStr: c ? c.str : 0, vibA: c ? c.a : NUT_A, solo, active, nod, ens: ensPulse(tt), t: tt,
    hit: c ? tt - c.s : 9, vel: c ? c.v / 127 : 0 };
}
const BASS_SP = { skin: K.skin2, shade: K.shade2, ear: K.ear2, hair: 'hat', band: K.teal, tq: true };
function hwBody(a) { const P = [[38,58],[70,90],[118,100],[175,92],[215,72],[240,68],[275,79],[310,84],[345,72],[372,48],[392,18]];
  if (a <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (a <= P[i][0]) { const [a0, w0] = P[i - 1], [a1, w1] = P[i];
    const q = (a - a0) / (a1 - a0); return lerp(w0, w1, q * q * (3 - 2 * q)); } return 18; }
function drawBass(p) {
  const tt = p.t, lean = 0.05 + (p.solo ? 0.09 : 0.03) * p.active + 0.02 * p.ens;
  const hip = [6, -286], sh = [hip[0] + Math.sin(-lean) * 180, hip[1] - Math.cos(lean) * 180 + 3 * p.nod];
  const T = (u, v) => [lerp(hip[0], sh[0], v) + u, lerp(hip[1], sh[1], v)];
  // legs + shoes
  seg(K.inkLt2, -14, -280, -26, -150, 22, 17); seg(K.inkLt2, -26, -150, -32, -14, 17, 13); poly(K.ink, [-58,-2, -50,-16, -24,-18, -18,-1]);
  seg(K.ink, 24, -280, 40, -148, 23, 17); seg(K.ink, 40, -148, 46, -14, 17, 13); poly(K.ink, [30,-18, 56,-16, 70,-6, 72,1, 30,1]);
  // torso: cream shirt, navy vest
  const torso = [T(-52,1.0), T(-16,1.06), T(16,1.06), T(56,0.98), T(52,0.6), T(42,0.02), T(-40,0.0), T(-48,0.6)].flat();
  poly(K.cream, torso);
  poly(K.navy, [T(-50,0.98), T(-14,1.04), T(-4,0.6), T(4,0.6), T(14,1.04), T(54,0.96), T(50,0.6), T(42,-0.02), T(-40,-0.04), T(-46,0.6)].flat());
  poly(K.teal, [...T(-4,1.04), ...T(4,1.04), ...T(3,0.7), ...T(-3,0.7)]);
  for (const v of [0.5, 0.36, 0.22]) circ(K.cream, ...T(1, v), 2.8);
  // head (pork-pie hat, looking toward the fretting hand)
  const nk0 = T(0, 1.0), ht = (p.solo ? 0.26 : 0.12) * (0.4 + 0.6 * p.active) + 0.08 * p.nod;
  const nk1 = [nk0[0] + 6, nk0[1] - 19];
  neck(BASS_SP, nk0[0], nk0[1], nk1[0], nk1[1] + 4, 12);
  head(BASS_SP, nk1[0], nk1[1], ht, 72, 1);
  // ---- the bass ----
  const bodyL = [], bodyR = [];
  for (let a = 38; a <= 392; a += 6) { const w = hwBody(a); bodyL.push(bPt(a, -w * 0.94)); bodyR.push(bPt(a, w * 0.8)); }
  const ribs = []; for (let a = 38; a <= 392; a += 6) ribs.push(...bPt(a, hwBody(a) * 0.8 + 13));
  for (let a = 392; a >= 38; a -= 6) ribs.push(...bPt(a, hwBody(a) * 0.5));
  poly(K.redDk, ribs);
  const bod = []; bodyL.forEach(q => bod.push(...q)); bodyR.slice().reverse().forEach(q => bod.push(...q));
  g.save(); g.translate(-4, 3); poly(K.mustard, bod); g.restore();
  poly(K.red, bod);
  const hl = []; for (let a = 60; a <= 370; a += 8) hl.push(...bPt(a, -hwBody(a) * 0.94 + 8)); pl(K.cream, 2.4, hl);
  for (const sgn of [-1, 1]) { const f = []; for (let a = 190; a <= 262; a += 6) { const q = (a - 190) / 72; f.push(...bPt(a, sgn * 44 + Math.sin(q * Math.PI * 2) * 5)); } pl(K.ink, 3, f); }
  // tailpiece, bridge, endpin
  ln(K.ink, 3.4, ...bPt(0, 0), ...bPt(40, 0), 'butt');
  poly(K.ink, [...bPt(142, -15), ...bPt(142, 15), ...bPt(84, 5), ...bPt(84, -5)]);
  poly(K.mustard, [...bPt(155, -29), ...bPt(178, -23), ...bPt(178, 23), ...bPt(155, 29), ...bPt(155, 18), ...bPt(163, 12), ...bPt(163, -12), ...bPt(155, -18)]);
  // neck, pegbox, scroll
  poly(K.redDk, [...bPt(385, -14), ...bPt(385, 20), ...bPt(640, 16), ...bPt(640, -9)]);
  poly(K.ink, [...bPt(290, -17), ...bPt(290, 17), ...bPt(NUT_A, 9), ...bPt(NUT_A, -9)]);
  blob(K.red, [...bPt(636, -13), ...bPt(650, -18), ...bPt(668, -12), ...bPt(675, 2), ...bPt(668, 15), ...bPt(650, 16), ...bPt(636, 11)]);
  circ(K.redDk, ...bPt(657, 0), 6);
  for (const a of [608, 622]) { circ(K.mustard, ...bPt(a, -16), 4.6); circ(K.mustard, ...bPt(a + 7, 18), 4.6); }
  // strings (only the plucked string vibrates)
  for (let s = 0; s < 4; s++) {
    const a0 = BR_A, a1 = NUT_A; const p0 = bPt(a0, STR_BR[s]), p1 = bPt(a1, STR_NUT[s]);
    if (p.vib > 0.02 && s === p.vibStr) {
      const stopA = p.vibA, pS = bPt(stopA, strB(s, stopA)), amp = 2 + 5 * p.vib;
      const m = [(p0[0] + pS[0]) / 2, (p0[1] + pS[1]) / 2];
      g.fillStyle = col(K.cream); g.beginPath(); g.moveTo(...p0);
      g.quadraticCurveTo(m[0] + BAS.n[0] * amp, m[1] + BAS.n[1] * amp, ...pS); g.quadraticCurveTo(m[0] - BAS.n[0] * amp, m[1] - BAS.n[1] * amp, ...p0); g.fill();
      ln(K.cream, 1.6, ...pS, ...p1);
    } else ln(K.cream, s < 2 ? 2.2 : 1.7, ...p0, ...p1);
  }
  ln(K.cream, 3, ...bPt(NUT_A, -10), ...bPt(NUT_A, 10), 'butt');
  // right (far) arm plucks — comes from screen-left
  const shR = T(-46, 0.97), shL = T(48, 0.96);
  const sb = STR_BR, a = p.plA, sb0 = strB(p.pstr, a);
  let fb; const rest = p.active < 0.5;
  if (p.phase < 0) fb = sb0 + 9 * (-p.phase); else if (p.phase < 1) fb = sb0 - 17 * Math.sin(Math.min(1, p.phase * 1.6) * Math.PI / 2) * (1 - Math.max(0, p.phase - 0.6) / 0.4 * 0.6);
  else fb = sb0 - 7;
  let tip = bPt(a, fb), pal = bPt(a + 8, fb - 25);
  if (p.solo) pal = bPt(a + 14, fb - 26);
  const restPal = bPt(300, -hwBody(300) * 0.94 - 6), restTip = bPt(292, -hwBody(292) * 0.94 + 8);
  const ra = sstep((1 - p.active) * 1.6);
  pal = [lerp(pal[0], restPal[0], ra), lerp(pal[1], restPal[1], ra)]; tip = [lerp(tip[0], restTip[0], ra), lerp(tip[1], restTip[1], ra)];
  const elR = ik(shR[0], shR[1], pal[0], pal[1], 102, 98, -0.6, 0.8, 'bass-R');
  seg(K.teal, ...shR, ...elR, 17, 15); seg(K.teal, ...elR, pal[0] - 4, pal[1] + 4, 15, 12);
  seg(K.tealDk, lerp(elR[0], pal[0], 0.78), lerp(elR[1], pal[1], 0.78), lerp(elR[0], pal[0], 0.86), lerp(elR[1], pal[1], 0.86), 13, 12.5);
  palm(BASS_SP.skin, pal[0], pal[1], BAS.lean + 0.4, 12, 10);
  fingers(BASS_SP.skin, pal[0] + 2, pal[1] + 2, [tip, [tip[0] - 3, tip[1] + 9]], 4.4);
  // left (near) hand on the neck — elbow out to the side
  const la = p.la, ls = p.lstr;
  const nTip = bPt(la, strB(ls, la)), nPal = bPt(la + 10, 26);
  const elL = ik(shL[0], shL[1], nPal[0], nPal[1], 102, 98, 1, -0.15, 'bass-L');
  seg(K.teal, ...shL, ...elL, 18, 16); seg(K.teal, ...elL, nPal[0] + 4, nPal[1] + 2, 16, 12);
  seg(K.tealDk, lerp(elL[0], nPal[0], 0.8), lerp(elL[1], nPal[1], 0.8), lerp(elL[0], nPal[0], 0.88), lerp(elL[1], nPal[1], 0.88), 13, 12.5);
  palm(BASS_SP.skin, nPal[0], nPal[1], BAS.lean + 1.7, 12, 10);
  const press = p.stopped ? 0 : 3;
  fingers(BASS_SP.skin, nPal[0] - 2, nPal[1], [[nTip[0] + press, nTip[1]], [nTip[0] + 2 + press, nTip[1] + 10], [nTip[0] + 3 + press, nTip[1] + 20]], 4.3);
  return { tip };
}

/* ---------------- drums ---------------- */
const KIT = {
  kick: { x: 0, y: -92, r: 88 },
  sn: { x: 124, y: -222, rx: 58, ry: 17, h: 36 },
  th: { x: -18, y: -254, rx: 48, ry: 15, h: 44, rot: -0.12 },
  tf: { x: -190, y: -178, rx: 64, ry: 18, h: 108 },
  ride: { x: -214, y: -326, rx: 74, ry: 11, rot: 0.1 },
  crash: { x: -84, y: -404, rx: 66, ry: 10, rot: -0.16 },
  hh: { x: 206, y: -292, rx: 50, ry: 8 },
};
const TIP = { 38: [104,-226], 50: [-12,-257], 41: [-180,-181], 51: [-196,-330], 49: [-52,-409] };
const HANDC = { 0: { 38: [56,-284], 50: [-74,-304], 41: [-136,-250], 51: [-136,-338], 49: [-22,-350] },
                1: { 38: [148,-288], 50: [44,-306], 41: [-110,-252], 51: [-150,-300], 49: [-6,-352] } };
const DSH = { 0: [-58, -372], 1: [68, -376] };
const D_ARM = [100, 94];
const DRUM_NAME = { 38:'snare', 50:'high tom', 41:'floor tom', 51:'ride', 49:'crash', 36:'kick', 44:'hi-hat' };
function inSolo(t) { const b = barAt(t); return b >= 169 && b <= 200; }
function percHand(list, t, home, opts) {
  // list: events for one limb; returns tip position, hand position, contact info (pure)
  const i = lastIdx(list, t), P = list[i], N = list[i + 1];
  const tgt = e => opts.target(e);
  const hold = e => opts.dwell ? opts.dwell(e) : 0;
  if (!P && !N) return { tip: home.tip, hand: home.hand, age: 9, ev: null, rest: 1 };
  const restTip = home.tip, restHand = home.hand;
  if (!P) { const prep = Math.min(0.45, 0.35); const q = (N.s - t) / prep;
    if (q > 1) return { tip: restTip, hand: restHand, age: 9, ev: null, rest: 1 };
    const B = tgt(N); const u = sstep(1 - q); const h = opts.lift(N, 0.5) * Math.sin(Math.PI * Math.min(1, (1 - q) * 0.9 + 0.1));
    return mixHome(B, restTip, restHand, u, h, 9, null, opts, N); }
  const A = tgt(P), age = t - P.s, dw = hold(P);
  if (opts.damp && t >= opts.damp && P.s < opts.damp) return { tip: A.tip, hand: A.hand, age: 9, ev: P, rest: 0, damped: 1 };
  if (age < dw) return { tip: A.tip, hand: A.hand, age, ev: P, rest: 0, contact: 1 };
  const gap = N ? N.s - P.s : 99;
  if (!N || gap > opts.longGap) { // rebound then go home; prepare before the next stroke
    const back = clamp((age - dw) / 0.42, 0, 1);
    if (N && N.s - t < Math.min(0.5, gap * 0.4)) { const prep = Math.min(0.5, gap * 0.4); const q = (N.s - t) / prep; const B = tgt(N);
      const h = opts.lift(N, prep) * Math.sin(Math.PI * clamp(1 - q, 0, 1) * 0.85 + 0.15 * Math.PI) ;
      return mixHome(B, restTip, restHand, sstep(1 - q), h * (q < 0.15 ? q / 0.15 : 1), age, P, opts, N); }
    const h = opts.lift(P, 0.4) * Math.sin(Math.PI * Math.min(1, back * 1.2)) * (1 - back);
    return mixHome(A, restTip, restHand, 1 - sstep(back), h, age, P, opts, P);
  }
  // continuous stroke stream: travel from A to B with a lift arc peaking early (rebound), falling fast
  const u = clamp((age - dw) / Math.max(0.01, gap - dw), 0, 1);
  const B = tgt(N), h = opts.lift(N, gap);
  const arc = u < 0.42 ? Math.sin(u / 0.42 * Math.PI / 2) : Math.cos((u - 0.42) / 0.58 * Math.PI / 2);
  const m = sstep(u);
  const tip = [lerp(A.tip[0], B.tip[0], m), lerp(A.tip[1], B.tip[1], m) - h * arc];
  const hand = [lerp(A.hand[0], B.hand[0], m), lerp(A.hand[1], B.hand[1], m) - h * arc * opts.handLift];
  return { tip, hand, age, ev: P, rest: 0, lift: h * arc };
}
function mixHome(B, restTip, restHand, u, h, age, P, opts) {
  return { tip: [lerp(restTip[0], B.tip[0], u), lerp(restTip[1], B.tip[1], u) - h],
           hand: [lerp(restHand[0], B.hand[0], u), lerp(restHand[1], B.hand[1], u) - h * opts.handLift], age, ev: P, rest: 1 - u, lift: h };
}
const DRUM_OPTS = limb => ({
  target: e => ({ tip: TIP[e.n], hand: HANDC[limb][e.n] }),
  lift: (e, gap) => { const v = e.v / 127; const solo = inSolo(e.s);
    return clamp(gap * (solo ? 120 : 90), 4, solo ? 74 : 40) * (0.35 + 0.95 * v * v) * (e.st === 1 ? 0.5 : 1); },
  handLift: 0.42, longGap: 1.1, damp: RELEASE_T,
});
const DOPT = [DRUM_OPTS(0), DRUM_OPTS(1)];
const DHOME = { 0: { tip: [-96, -226], hand: [-74, -262] }, 1: { tip: [94, -238], hand: [140, -272] } };
function footPose(list, t, pre, post) { const i = lastIdx(list, t), P = list[i], N = list[i + 1]; let v = 0, age = 9;
  if (P) { age = t - P.s; v = Math.max(v, 1 - sstep(age / post)); }
  if (N && N.s - t < pre) v = Math.max(v, sstep(1 - (N.s - t) / pre) * 0.85);
  return { v, age, ev: P }; }
function cymWob(note, t) { // last hit on this cymbal → damped tilt (no endless shaking)
  let i = lastIdx(EV.drums, t); for (let k = i; k >= 0 && t - EV.drums[k].s < 1.4; k--) { const e = EV.drums[k];
    if (e.n === note) { const d = t - e.s; if (t >= RELEASE_T && e.s < RELEASE_T) return 0;
      return (note === 49 ? 0.075 : 0.03) * (e.v / 127) * Math.exp(-d / 0.28) * Math.sin(d * 26); } } return 0; }
function drumsPose(t) {
  const tt = Math.min(t, RELEASE_T + 0.8), solo = inSolo(tt);
  const R = percHand(LIMB.drums[0], tt, DHOME[0], DOPT[0]);
  const L = percHand(LIMB.drums[1], tt, DHOME[1], DOPT[1]);
  const kick = footPose(LIMB.drums[2], tt, 0.09, 0.14), hh = footPose(LIMB.drums[3], tt, 0.07, 0.16);
  const handsX = (R.hand[0] + L.hand[0]) / 2;
  const act = (1 - Math.min(R.rest, L.rest));
  const accent = Math.min(1, pulseFrom(LIMB.drums[0], tt, 0.14, 0.6) + pulseFrom(LIMB.drums[1], tt, 0.14, 0.6));
  return { R, L, kick, hh, handsX, solo, act, accent, ride: cymWob(51, tt), crash: cymWob(49, tt), ens: ensPulse(tt), t: tt };
}
const DRUM_SP = { skin: K.skin2, shade: K.shade3, ear: K.ear2, hair: 'crop', tq: true };
function drawDrumShell(d, c = K.red) {
  const top = d.y, bot = d.y + d.h;
  g.save(); g.translate(d.x, 0); if (d.rot) { g.translate(0, top); g.rotate(d.rot); g.translate(0, -top); }
  poly(c, [-d.rx, top, d.rx, top, d.rx, bot, -d.rx, bot]); ell(c, 0, bot, d.rx, d.ry);
  ell(K.cream, 0, bot, d.rx, d.ry * 0.9); ell(c, 0, bot - 5, d.rx, d.ry * 0.9);           // lower cream rim band
  for (let k = -3; k <= 3; k++) { const x = k / 3.4 * d.rx; ln(K.mustard, 2.4, x, top + 6, x, bot - 4, 'butt'); }
  ell(K.cream, 0, top + 4, d.rx + 1, d.ry + 1); ell(K.cream, 0, top, d.rx, d.ry);            // top rim band + head
  ell(K.mustardLt, 0, top, d.rx * 0.82, d.ry * 0.78);
  ell(K.cream, 0, top, d.rx * 0.8, d.ry * 0.74);
  g.restore();
}
function drawCymbal(c, rx, ry, rot, x, y, wob) { g.save(); g.translate(x, y); g.rotate(rot + wob);
  ell(K.mustardDk, 0, 2, rx, ry); ell(c, 0, 0, rx, ry); ell(K.mustardDk, 0, -1, rx * 0.16, ry * 0.7); g.restore(); }
function drawDrums(p) {
  const tt = p.t;
  // stands (behind)
  const st = (x0, y0, x1, y1) => { ln(K.ink, 3, x0, y0, x1, y1); ln(K.ink, 2.6, x0, y0, x0 - 26, y0 + 2); ln(K.ink, 2.6, x0, y0, x0 + 26, y0 + 2); ln(K.ink, 2.6, x0, y0 - 14, x0, y0); };
  st(-258, -2, KIT.ride.x, KIT.ride.y); st(-112, -36, KIT.crash.x, KIT.crash.y);
  // drummer (behind the kit): body, head, legs
  const lean = (p.solo ? 0.09 : 0.02) * p.act + 0.02 * p.accent;
  const sway = clamp((p.handsX - 40) / 260, -1, 1) * (p.solo ? 14 : 5);
  const hip = [10, -196], sh = [8 + sway + lean * 40, -376 + lean * 30 + 3 * p.accent];
  const T = (u, v) => [lerp(hip[0], sh[0], v) + u, lerp(hip[1], sh[1], v)];
  // knees (right knee bobs with the kick, left with the hi-hat pedal)
  const kr = [-92, -206 - 16 * p.kick.v], kl = [92, -200 - 9 * p.hh.v];
  seg(K.navy, -22, -196, ...kr, 22, 19); seg(K.navy, ...kr, -40, -26, 17, 13);
  seg(K.navy, 40, -196, ...kl, 22, 19); seg(K.navy, ...kl, 190, -18, 17, 13);
  poly(K.ink, [178, -26, 220, -22, 228, -10, 180, -8]);  // left shoe on the hi-hat pedal
  const torso = [T(-64,1.0), T(-20,1.06), T(22,1.06), T(72,1.0), T(58,0.5), T(46,-0.05), T(-44,-0.05), T(-56,0.5)].flat();
  poly(K.ink, torso);
  poly(K.teal, [...T(-14,1.06), ...T(0,0.9), ...T(-22,1.0)]); poly(K.teal, [...T(16,1.06), ...T(2,0.9), ...T(26,1.0)]);
  const nk0 = T(0, 1.0), nk1 = [nk0[0] - 4, nk0[1] - 20];
  neck(DRUM_SP, nk0[0], nk0[1], nk1[0], nk1[1] + 4, 12);
  const ht = -0.06 + (p.solo ? 0.12 : 0.05) + 0.05 * p.accent + clamp((p.handsX - 40) / 400, -0.1, 0.1);
  head(DRUM_SP, nk1[0], nk1[1], ht, 72, -1);
  // cymbals
  drawCymbal(K.mustard, KIT.ride.rx, KIT.ride.ry, KIT.ride.rot, KIT.ride.x, KIT.ride.y, p.ride);
  drawCymbal(K.mustard, KIT.crash.rx, KIT.crash.ry, KIT.crash.rot, KIT.crash.x, KIT.crash.y, p.crash);
  // hi-hat (top cymbal closes with the left-foot pedal)
  ln(K.ink, 3, KIT.hh.x, -6, KIT.hh.x, KIT.hh.y - 30); ln(K.ink, 2.6, KIT.hh.x, -6, KIT.hh.x - 24, 0); ln(K.ink, 2.6, KIT.hh.x, -6, KIT.hh.x + 24, 0);
  const open = 1 - p.hh.v;
  drawCymbal(K.mustard, KIT.hh.rx, KIT.hh.ry, 0, KIT.hh.x, KIT.hh.y + 4, 0);
  drawCymbal(K.mustard, KIT.hh.rx, KIT.hh.ry, 0, KIT.hh.x, KIT.hh.y - 4 - 9 * open, 0);
  // drums: floor tom, high tom, kick, snare
  ln(K.ink, 3, KIT.tf.x - 50, KIT.tf.y + KIT.tf.h - 4, KIT.tf.x - 58, 0); ln(K.ink, 3, KIT.tf.x + 50, KIT.tf.y + KIT.tf.h - 4, KIT.tf.x + 56, 0);
  drawDrumShell(KIT.tf);
  ln(K.ink, 4, -10, -175, -14, KIT.th.y + KIT.th.h);
  drawDrumShell(KIT.th);
  // kick: shell side visible, teal head, cream ring, ink logo dot; head ring answers the kick
  const kk = KIT.kick, ring = p.kick.age < 0.12 ? 1 - p.kick.age / 0.12 : 0;
  blob(K.red, [kk.x - 50, kk.y - 92, kk.x + 30, kk.y - 96, kk.x + 80, kk.y - 40, kk.x + 76, kk.y + 60, kk.x + 10, kk.y + 92, kk.x - 70, kk.y + 80, kk.x - 112, kk.y + 10, kk.x - 104, kk.y - 60]);
  for (let k = 0; k < 5; k++) { const a = -2.1 + k * 0.5; ln(K.mustard, 2.4, kk.x - 22 + Math.cos(a) * 92, kk.y - 6 + Math.sin(a) * 92, kk.x - 6 + Math.cos(a) * 90, kk.y + Math.sin(a) * 90, 'butt'); }
  circ(K.cream, kk.x, kk.y, kk.r + 2);
  circ(K.teal, kk.x, kk.y, kk.r - 5);
  g.strokeStyle = col(K.cream); g.lineWidth = 5 + 4 * ring; g.beginPath(); g.arc(kk.x, kk.y, kk.r * (0.68 + 0.05 * ring), 0, Math.PI * 2); g.stroke();
  circ(K.ink, kk.x + 2, kk.y + 30, 15);
  ln(K.ink, 3, KIT.sn.x - 40, KIT.sn.y + 30, KIT.sn.x - 52, 0); ln(K.ink, 3, KIT.sn.x + 40, KIT.sn.y + 30, KIT.sn.x + 50, 0); ln(K.ink, 3, KIT.sn.x, KIT.sn.y + 36, KIT.sn.x, -2);
  drawDrumShell(KIT.sn);
  // arms with sticks
  const stick = (hd, tp, limb) => { const dx = tp[0] - hd[0], dy = tp[1] - hd[1], L = hyp(dx, dy) || 1;
    ln(K.ink, 3.2, hd[0] - dx / L * 22, hd[1] - dy / L * 22, tp[0], tp[1]); circ(K.ink, tp[0], tp[1], 2.6); };
  for (const limb of [0, 1]) {
    const H = limb === 0 ? p.R : p.L, sho = [DSH[limb][0] + sway * 0.8, DSH[limb][1] + lean * 30 + 3 * p.accent];
    const pref = limb === 0 ? [-0.9, 0.5] : [0.9, 0.5];
    const el = ik(sho[0], sho[1], H.hand[0], H.hand[1], D_ARM[0], D_ARM[1], pref[0], pref[1], 'drums-' + limb);
    seg(K.ink, ...sho, ...el, 17, 15);
    const cx = lerp(el[0], H.hand[0], 0.12), cy = lerp(el[1], H.hand[1], 0.12);
    seg(K.teal, el[0], el[1], cx, cy, 15, 14); seg(DRUM_SP.skin, cx, cy, H.hand[0], H.hand[1], 12, 10);
    stick(H.hand, H.tip, limb);
    gripHand(DRUM_SP.skin, H.hand[0], H.hand[1], Math.atan2(H.tip[1] - H.hand[1], H.tip[0] - H.hand[0]));
  }
  // hit marks at real contact points only
  for (const H of [p.R, p.L]) if (H.ev && H.age < 0.09) { const e = H.ev, q = TIP[e.n];
    hitMarks(q[0], q[1] - 4, H.age, e.v / 127, e.n === 51 || e.n === 49 ? K.ink : K.ink); }
  if (p.kick.age < 0.09 && p.kick.ev) hitMarks(kk.x, kk.y - kk.r * 0.5, p.kick.age, p.kick.ev.v / 127, K.cream, -Math.PI / 2, 0.9);
}

/* ---------------- congas ---------------- */
const CG = { low: { x: -96, y: -290, rx: 52, ry: 15, base: -6, c: K.red, cd: K.redDk }, high: { x: 6, y: -304, rx: 42, ry: 12, base: 6, c: K.mustard, cd: K.mustardDk } };
const CSH = { 0: [-24, -440], 1: [60, -434] };
const C_ARM = [107, 103];
function congaTarget(e, limb) {
  const d = e.n === 64 ? CG.low : CG.high;
  // right hand works the left part of a head, left hand the right part (no crossing on a shared drum)
  const off = e.n === 62 ? [limb === 0 ? -0.2 : 0.35, -0.05] : e.n === 60 ? [limb === 0 ? 0.15 : 0.65, -0.35] : [limb === 0 ? 0.2 : 0.7, -0.3];
  const tip = [d.x + off[0] * d.rx, d.y + off[1] * d.ry];
  const hand = [tip[0] + (limb === 0 ? 10 : 14), tip[1] - (e.n === 62 ? 9 : 12)];
  return { tip, hand };
}
const CONGA_OPTS = limb => ({ target: e => congaTarget(e, limb),
  lift: (e, gap) => clamp(gap * 95, 8, e.n === 60 ? 58 : 44) * (0.45 + 0.8 * (e.v / 127)) * (e.n === 60 ? 1.15 : 1),
  dwell: e => e.n === 62 ? 0.15 : e.n === 60 ? 0.012 : 0.03, handLift: 0.8, longGap: 1.3, damp: null });
const COPT = [CONGA_OPTS(0), CONGA_OPTS(1)];
const CHOME = { 0: { tip: [-66, -258], hand: [-58, -266] }, 1: { tip: [64, -258], hand: [68, -268] } };
function congasPose(t) {
  const tt = Math.min(t, RELEASE_T + 0.8);
  const H = [percHand(LIMB.congas[0], tt, CHOME[0], COPT[0]), percHand(LIMB.congas[1], tt, CHOME[1], COPT[1])];
  // final damp: at 359.25 the near hand lands flat on the low conga and stays
  const damp = sstep((tt - RELEASE_T) / 0.12);
  const act = 1 - Math.min(H[0].rest, H[1].rest);
  const groove = pulseFrom(EV.congas, tt, 0.2, 1) * act;
  return { H, damp, act, groove: Math.min(1, groove), ens: ensPulse(tt), t: tt };
}
const CONGA_SP = { skin: K.skin3, shade: K.shade3, ear: K.ear3, hair: 'knit', cap: K.red, capDk: K.redDk, tq: true };
function drawConga(d) {
  const top = d.y, bot = d.base, h = bot - top;
  const sh = []; const N = 14;
  for (let i = 0; i <= N; i++) { const q = i / N, w = d.rx * (1 + 0.16 * Math.sin(q * Math.PI) - 0.22 * q); sh.push(d.x - w, top + q * h); }
  for (let i = N; i >= 0; i--) { const q = i / N, w = d.rx * (1 + 0.16 * Math.sin(q * Math.PI) - 0.22 * q); sh.push(d.x + w, top + q * h); }
  poly(d.c, sh);
  poly(d.cd, sh.slice(N * 2 + 2).map((v, i) => i % 2 === 0 ? v : v).concat(sh.slice(N * 2 + 2).filter((_, i) => false)));
  ell(d.c, d.x, bot, d.rx * 0.78, d.ry * 0.7);
  // shade side
  const sd = []; for (let i = 0; i <= N; i++) { const q = i / N, w = d.rx * (1 + 0.16 * Math.sin(q * Math.PI) - 0.22 * q); sd.push(d.x + w * 0.55, top + q * h); }
  for (let i = N; i >= 0; i--) { const q = i / N, w = d.rx * (1 + 0.16 * Math.sin(q * Math.PI) - 0.22 * q); sd.push(d.x + w, top + q * h); }
  poly(d.cd, sd);
  for (const k of [-0.75, -0.25, 0.25, 0.75]) ln(K.ink, 3.2, d.x + k * d.rx * 1.02, top + 6, d.x + k * d.rx * 1.08, top + h * 0.32, 'butt');
  ell(K.ink, d.x, top + 3, d.rx + 3, d.ry + 4);
  ell(K.cream, d.x, top, d.rx, d.ry);
}
function drawCongas(p) {
  const tt = p.t, bob = 4 * p.groove, ens = p.ens;
  const hip = [42 - 4 * p.groove, -268 + bob], sh = [20 - 6 * p.groove - 4 * ens, -440 + bob * 1.3 + 4 * ens];
  const T = (u, v) => [lerp(hip[0], sh[0], v) + u, lerp(hip[1], sh[1], v)];
  // wide stance legs
  seg(K.navy, ...T(-22, 0.02), -34, -150 + bob * 0.5, 23, 18); seg(K.navy, -34, -150 + bob * 0.5, -22, -14, 18, 13);
  poly(K.ink, [-52,-1, -46,-16, -14,-18, -8,-1]);
  seg(K.navyDk, ...T(24, 0.02), 112, -146 + bob * 0.5, 23, 18); seg(K.navyDk, 112, -146 + bob * 0.5, 104, -14, 18, 13);
  poly(K.ink, [88,-18, 116,-16, 132,-6, 132,1, 88,1]);
  // striped short-sleeve shirt (mustard / cream verticals, clipped to torso)
  const torso = [T(-58,1.0), T(-16,1.06), T(18,1.06), T(62,0.98), T(56,0.6), T(52,0.0), T(-46,0.0), T(-52,0.6)].flat();
  poly(K.mustard, torso);
  g.save(); g.beginPath(); g.moveTo(torso[0], torso[1]); for (let i = 2; i < torso.length; i += 2) g.lineTo(torso[i], torso[i + 1]); g.closePath(); g.clip();
  for (let k = -6; k <= 6; k++) { const a = T(k * 11, -0.1), b = T(k * 11, 1.1); seg(K.cream, a[0], a[1], b[0], b[1], 2.6); }
  g.restore();
  poly(K.mustardDk, [...T(-14,1.06), ...T(1,0.86), ...T(18,1.06), ...T(10,1.07), ...T(1,0.95), ...T(-6,1.07)]);
  const nk0 = T(0, 1.0), nk1 = [nk0[0] - 6, nk0[1] - 20], ht = -0.1 + 0.1 * p.act + 0.06 * p.groove;
  neck(CONGA_SP, nk0[0], nk0[1], nk1[0], nk1[1] + 4, 12);
  head(CONGA_SP, nk1[0], nk1[1], ht, 72, -1);
  // two congas: low (red) behind, high (mustard) in front
  drawConga(CG.low); drawConga(CG.high);
  // arms: far (right) then near (left); short sleeves with rolled cuff band
  for (const limb of [0, 1]) {
    const H = p.H[limb]; let hd = H.hand;
    if (limb === 1 && p.damp > 0) { const dT = [CG.low.x + 18, CG.low.y - 8]; hd = [lerp(hd[0], dT[0], p.damp), lerp(hd[1], dT[1], p.damp)]; }
    if (limb === 0 && p.damp > 0) { const dT = [CG.high.x + 10, CG.high.y - 8]; hd = [lerp(hd[0], dT[0], p.damp), lerp(hd[1], dT[1], p.damp)]; }
    const sho = [CSH[limb][0] + (sh[0] - 20), CSH[limb][1] + (sh[1] + 440)];
    const el = ik(sho[0], sho[1], hd[0], hd[1], C_ARM[0], C_ARM[1], limb === 0 ? -0.9 : 0.9, 0.4, 'congas-' + limb);
    const sl = [lerp(sho[0], el[0], 0.62), lerp(sho[1], el[1], 0.62)];
    seg(limb === 0 ? K.mustardDk : K.mustard, ...sho, ...sl, 19, 17); seg(K.cream, ...sl, lerp(sl[0], el[0], 0.35), lerp(sl[1], el[1], 0.35), 17, 16);
    seg(CONGA_SP.skin, lerp(sl[0], el[0], 0.35), lerp(sl[1], el[1], 0.35), ...el, 14, 13); seg(CONGA_SP.skin, ...el, ...hd, 13, 10.5);
    // hand shape by stroke: open = flat fingers, mute = pressed and staying, slap = cupped short
    const e = H.ev, kind = (p.damp > 0.5) ? 'mute' : e && H.age < 0.2 ? (e.n === 62 ? 'mute' : e.n === 60 ? 'slap' : 'open') : 'open';
    const dir = Math.atan2(H.tip[1] - hd[1], H.tip[0] - hd[0]);
    if (kind === 'mute') { palm(CONGA_SP.skin, hd[0], hd[1] + 2, 0.1, 15, 7.5); fingers(CONGA_SP.skin, hd[0] - 6, hd[1] + 4, [[hd[0] - 22, hd[1] + 6], [hd[0] - 20, hd[1] + 9]], 4.4); }
    else if (kind === 'slap') { palm(CONGA_SP.skin, hd[0], hd[1], dir, 12, 10);
      fingers(CONGA_SP.skin, hd[0] - 4, hd[1] + 2, [[hd[0] - 14, hd[1] + 5], [hd[0] - 13, hd[1] + 10], [hd[0] - 10, hd[1] + 13]], 4.2); }
    else { palm(CONGA_SP.skin, hd[0], hd[1], dir, 13, 9.5);
      fingers(CONGA_SP.skin, hd[0] - 4, hd[1] + 2, [[hd[0] - 22, hd[1] + 4], [hd[0] - 21, hd[1] + 9], [hd[0] - 18, hd[1] + 13]], 4.3); }
    if (e && H.age < 0.09) hitMarks(H.tip[0], H.tip[1] - 6, H.age, e.v / 127 + (e.n === 60 ? 0.3 : 0), e.n === 60 ? K.ink : K.inkLt, -Math.PI / 2, e.n === 60 ? 0.55 : 0.8);
  }
}

/* =====================================================================
   performer registry
   ===================================================================== */
const PERF = {
  piano:  { pose: pianoPose,  draw: p => { drawPianoCase(p); drawPianist(p); }, shadow: [[300, -4, 240, 12], [0, 2, 92, 10]], depth: 2 },
  tenor:  { pose: tenorPose,  draw: drawTenor,  shadow: [[0, 2, 92, 11]], depth: 4 },
  bass:   { pose: bassPose,   draw: drawBass,   shadow: [[0, 4, 100, 12]], depth: 1 },
  drums:  { pose: drumsPose,  draw: drawDrums,  shadow: [[0, 2, 300, 14]], depth: 0 },
  congas: { pose: congasPose, draw: drawCongas, shadow: [[-30, 3, 150, 12]], depth: 3 },
};
const ORDER = ['drums', 'bass', 'piano', 'congas', 'tenor'];

/* =====================================================================
   scene caches: paper grain, title, colour fields
   ===================================================================== */
const cv = canvas;
const ctx = cv.getContext('2d');
let DS = 1, CW = 0, CH = 0, DPR = 1;
let grainCv = null, titleCv = null, titleScale = 1, bgCv = null, bgKey = '';
const FONT_TITLE = 'italic 700 PXpx Georgia, "Times New Roman", Times, "Liberation Serif", serif';
const FONT_MONO = '700 PXpx ui-monospace, Menlo, Consolas, "Liberation Mono", "DejaVu Sans Mono", monospace';
function makeGrain(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  const img = x.createImageData(w, h), d = img.data, rnd = mulberry32(0xA7710);
  // low-frequency ink density (coarse value noise) + fine light/dark specks; fixed seed → identical every load
  const gw = 48, gh = 28, grid = new Float32Array((gw + 1) * (gh + 1)); for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  for (let y = 0; y < h; y++) { const gy = y / h * gh, iy = Math.floor(gy), fy = gy - iy;
    for (let xx = 0; xx < w; xx++) { const gx = xx / w * gw, ix = Math.floor(gx), fx = gx - ix;
      const a = grid[iy * (gw + 1) + ix], b = grid[iy * (gw + 1) + ix + 1], c2 = grid[(iy + 1) * (gw + 1) + ix], e = grid[(iy + 1) * (gw + 1) + ix + 1];
      const low = lerp(lerp(a, b, fx), lerp(c2, e, fx), fy);
      const r = rnd(); let v = 214 + low * 26 + (rnd() - 0.5) * 22;
      if (r < 0.012) v = 95 + rnd() * 60; else if (r > 0.985) v = 255;
      const i4 = (y * w + xx) * 4; d[i4] = v; d[i4 + 1] = v * 0.985; d[i4 + 2] = v * 0.95; d[i4 + 3] = 255; } }
  x.putImageData(img, 0, 0); return c;
}
function drawTracked(x, text, px, py, track, align = 'left') {
  let w = 0; for (const ch of text) w += x.measureText(ch).width + track; w -= track;
  let cx = align === 'center' ? px - w / 2 : align === 'right' ? px - w : px;
  for (const ch of text) { x.fillText(ch, cx, py); cx += x.measureText(ch).width + track; } return w;
}
function buildTitle() {
  const L = LAY, T = L.title; titleScale = DS * 1.3;
  titleCv = document.createElement('canvas'); titleCv.width = Math.ceil(L.VW * titleScale); titleCv.height = Math.ceil(L.titleH * titleScale);
  const x = titleCv.getContext('2d'); x.setTransform(titleScale, 0, 0, titleScale, 0, 0); x.textBaseline = 'alphabetic';
  // small fixed-width "AFTER THE" + red rule
  const ms = L.portrait ? 26 : 30; x.font = FONT_MONO.replace('PX', ms); x.fillStyle = PAL.ink;
  const w0 = drawTracked(x, 'AFTER THE', T.ax, T.ay, ms * 0.42);
  x.fillStyle = PAL.red; x.fillRect(T.ax + w0 + 26, T.ay - ms * 0.42, (L.portrait ? 360 : 520), 5);
  // giant bold-italic serif title, tightened, mustard misregistration
  let fs = 300; x.font = FONT_TITLE.replace('PX', fs);
  const track = -0.025;
  const measure = () => { let w = 0; for (const ch of 'Last Word') w += x.measureText(ch).width + fs * track; return w - fs * track; };
  fs = fs * T.fw / measure(); x.font = FONT_TITLE.replace('PX', fs);
  x.fillStyle = PAL.mustard; drawTracked(x, 'Last Word', T.fx + 5, T.fy + 4, fs * track);
  x.fillStyle = PAL.ink; drawTracked(x, 'Last Word', T.fx, T.fy, fs * track);
}
function drawFields(x, F, L) {
  // paper, mustard plane, beams, teal band (+deco), red record, floor(s)
  x.fillStyle = PAL.paper; x.fillRect(-50, -50, L.VW + 100, L.VH + 100);
  const P = (c, p) => { x.fillStyle = c; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
  P(PAL.mustard, F.mus);
  const beam = (b) => { if (b[1] + b[3] < 2) return; P(PAL.beam, [b[0] - b[1] / 2, -60, b[0] + b[1] / 2, -60, b[2] + b[3] / 2, b[4], b[2] - b[3] / 2, b[4]]); };
  beam(F.beam); beam(F.beam2);
  P(PAL.teal, F.teal);
  // deco text inside the teal band (cream, wide tracking) + cream underline
  const [dx, dy] = L.title.deco, ds = L.portrait ? 12 : 16;
  const tl = F.teal; const yA = dy - ds * 1.4;
  const edgeX = (y) => tl[0] + (tl[8] - tl[0]) * (y - tl[1]) / (tl[9] - tl[1]);
  const edgeR = (y) => y < tl[5] ? tl[2] + (tl[4] - tl[2]) * (y - tl[3]) / (tl[5] - tl[3]) : L.VW;
  const titleR = dy < L.title.fy ? L.title.fx + L.title.fw + 56 : -1e9;   // keep clear of the big title
  const cxm = (Math.max(edgeX(yA), edgeX(dy + 30), titleR) + Math.min(edgeR(yA - ds * 1.1) - 10, L.VW - 14)) / 2;
  x.font = FONT_MONO.replace('PX', ds); x.fillStyle = PAL.paper; x.textBaseline = 'alphabetic';
  const w1 = drawTracked(x, 'FIVE VOICES · ONE ROOM', cxm, yA, ds * 0.34, 'center');
  drawTracked(x, 'B♭ · 160 BPM · 240 BARS', cxm, dy + 6, ds * 0.26, 'center');
  x.fillRect(cxm - w1 / 2, dy + 18, w1, 2);
  // red record (mustard misregistration), cream grooves upper-right
  const [cx, cy, r] = F.circ;
  x.fillStyle = PAL.mustard; x.beginPath(); x.arc(cx + 4, cy + 3, r, 0, Math.PI * 2); x.fill();
  x.fillStyle = PAL.red; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  const [a0, a1, n] = F.grv; x.strokeStyle = PAL.paper; x.lineCap = 'butt';
  const nn = Math.round(n);
  for (let i = 0; i < nn; i++) { const rr = r * (0.52 + i * (0.4 / Math.max(1, nn - 1))); x.lineWidth = i % 3 === 0 ? 2.6 : 1.8;
    const sk = i * 0.07; x.beginPath(); x.arc(cx, cy, rr, a0 + sk, a1 - sk * 0.5); x.stroke(); }

  // stage floor(s) with one teal curve
  for (const [y0, y1] of L.floors) { x.fillStyle = PAL.stage; x.fillRect(-50, y0, L.VW + 100, y1 - y0 + (y1 >= L.VH ? 60 : 0));
    x.strokeStyle = PAL.teal; x.lineWidth = 3; x.beginPath(); x.moveTo(-40, y0 + (y1 - y0) * 0.62);
    x.quadraticCurveTo(L.VW * 0.45, y0 + (y1 - y0) * 0.18, L.VW + 40, y0 + (y1 - y0) * 0.5); x.stroke(); }
}

/* =====================================================================
   render — one frame for absolute time t
   ===================================================================== */
function camXform(x, cam, k = 1) { const L = LAY, z = 1 + (cam.z - 1) * k, cx = L.VW / 2 + (cam.cx - L.VW / 2) * k, cy = L.VH / 2 + (cam.cy - L.VH / 2) * k;
  x.setTransform(DS * z, 0, 0, DS * z, DS * (L.VW / 2 - cx * z), DS * (L.VH / 2 - cy * z)); }
const STATE = { t: 0 };
function render(t) {
  const L = LAY; STATE.t = t;
  const F = fieldsAt(t), cam = cameraAt(t);
  // cached background layer (fields + floor) — redrawn only when lighting/camera actually change
  const key = JSON.stringify([F, cam].map(o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v)))) + CW + 'x' + CH;
  if (key !== bgKey) { const x = bgCv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, CW, CH); camXform(x, cam); drawFields(x, F, L); bgKey = key; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.drawImage(bgCv, 0, 0);
  g = ctx; camXform(ctx, cam);
  // shadows
  for (const id of ORDER) { const S = L.st[id], P = PERF[id]; FADE = 0;
    for (const [x, y, rx, ry] of P.shadow) ell(K.ink, S.x + (S.flip ? -x : x) * S.s, S.y + y * S.s, rx * S.s, ry * S.s); }
  // performers back → front
  const poses = {};
  for (const id of ORDER) { const S = L.st[id], P = PERF[id];
    const pose = P.pose(t); poses[id] = pose; FADE = dimAt(id, t);
    ctx.save(); ctx.translate(S.x, S.y); ctx.scale(S.flip ? -S.s : S.s, S.s); P.draw(pose); ctx.restore(); }
  FADE = 0;
  // instrument labels (leader label inverted)
  const lead = leaderAt(t), ls = L.portrait ? 19 : 22;
  ctx.font = FONT_MONO.replace('PX', ls); ctx.textBaseline = 'middle';
  for (const id of PLAYERS) { const [lx, ly] = L.lab[id], txt = LABEL[id], dim = dimAt(id, t);
    let w = 0; for (const ch of txt) w += ctx.measureText(ch).width + ls * 0.3; w -= ls * 0.3;
    if (lead === id) { ctx.fillStyle = PAL.paper; ctx.fillRect(lx - w / 2 - 12, ly - ls * 0.85, w + 24, ls * 1.7); ctx.fillStyle = PAL.stage; }
    else ctx.fillStyle = mix(PAL.paper, PAL.stage, dim * 2.2);
    drawTracked(ctx, txt, lx, ly + 1, ls * 0.3, 'center');
    if (lead === 'all') { ctx.fillStyle = PAL.mustard; ctx.fillRect(lx - w / 2, ly + ls * 0.8, w, 3); } }
  // title (cached) with gentle parallax
  { const k = 0.35, z = 1 + (cam.z - 1) * k, cx = L.VW / 2 + (cam.cx - L.VW / 2) * k, cy = L.VH / 2 + (cam.cy - L.VH / 2) * k;
    ctx.setTransform(DS * z / titleScale, 0, 0, DS * z / titleScale, DS * (L.VW / 2 - cx * z), DS * (L.VH / 2 - cy * z));
    ctx.drawImage(titleCv, 0, 0); }
  // paper grain over everything (multiply, fixed)
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.14;
  ctx.drawImage(grainCv, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  return poses;
}
/* =====================================================================
   sizing / layout — 주어진 영역(w×h CSS px) 안에 맞춘다
   ===================================================================== */
function resize(aw, ah, dpr) {
  aw = Math.max(50, aw); ah = Math.max(50, ah);
  const L = aw / ah < 0.9 ? LAYOUTS.port : LAYOUTS.land; const changed = L !== LAY; LAY = L;
  const sc = Math.min(aw / L.VW, ah / L.VH), cw = Math.floor(L.VW * sc), ch = Math.floor(L.VH * sc);
  DPR = Math.min(2, dpr || 1);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  CW = Math.round(cw * DPR); CH = Math.round(ch * DPR); cv.width = CW; cv.height = CH; DS = CW / L.VW;
  grainCv = makeGrain(CW, CH); bgCv = document.createElement('canvas'); bgCv.width = CW; bgCv.height = CH; bgKey = '';
  buildTitle(); if (changed || !SEG_START) prepSegs(L);
}
function whereText(t) {
  if (t >= MUSIC_END) return '잔향 · 마지막 자세';
  const b = barAt(t), s = sectionAt(b);
  const tr = TRADES.find(([x]) => b >= x && b < x + 4);
  const st = STAGES.find(([x, z]) => b >= x && b <= z);
  return `${b}마디 · ${s.name}` + (tr && b <= 168 ? ` · ${LABEL[tr[1]]}` : st ? ` · 단계 ${st[2]}` : '');
}
return {
  render, resize, whereText,
  setCamFixed(v) { CAM_FIXED = !!v; bgKey = ''; },
  sections: SECTIONS.map((s) => ({ name: s.name, t: barT(s.from) })),
  duration: REC_END, musicEnd: MUSIC_END,
  dispose() { grainCv = titleCv = bgCv = null; cv.width = cv.height = 0; },
};
}
