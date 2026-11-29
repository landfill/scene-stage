// 코드로 만든 소리 — JS 소프트웨어 신스 (색소폰 / 패드 / 로즈 / 베이스 / 드럼)
const TWO_PI = Math.PI * 2;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const yieldUI = () => new Promise((r) => setTimeout(r, 0));

class Biq {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; }
  set(type, f, q, gdb, sr) {
    const w0 = TWO_PI * Math.min(f, sr * 0.45) / sr, c = Math.cos(w0), s = Math.sin(w0), alpha = s / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
    else if (type === 'bp') { b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
    else { const A = Math.pow(10, gdb / 40); b0 = 1 + alpha * A; b1 = -2 * c; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * c; a2 = 1 - alpha / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  p(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function makeRng(seed = 1) { let s = seed >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 * 2 - 1; }; }

// 대역 제한 웨이브테이블 (고조파 수별 캐시)
const TN = 4096;
const tabCache = new Map();
function table(kind, nH) {
  const key = kind + nH;
  let t = tabCache.get(key);
  if (t) return t;
  t = new Float32Array(TN);
  for (let n = 1; n <= nH; n++) {
    let a;
    if (kind === 'reed') { a = 1 / Math.pow(n, 1.02); if (n % 2 === 0) a *= 0.8; if (n === 2 || n === 3) a *= 1.25; }
    else if (kind === 'saw') a = 1 / n;
    else if (kind === 'pnoB') a = 1 / Math.pow(n, 0.85);
    else if (kind === 'pnoM') a = 1 / Math.pow(n, 2.1);
    else a = 1 / n; // fallback
    for (let i = 0; i < TN; i++) t[i] += a * Math.sin(TWO_PI * n * i / TN);
  }
  let mx = 0; for (let i = 0; i < TN; i++) mx = Math.max(mx, Math.abs(t[i]));
  for (let i = 0; i < TN; i++) t[i] /= mx || 1;
  tabCache.set(key, t);
  return t;
}
const tri = (() => { const t = new Float32Array(TN); for (let i = 0; i < TN; i++) { let s = 0; for (let n = 1; n < 12; n += 2) s += (n % 4 === 1 ? 1 : -1) / (n * n) * Math.sin(TWO_PI * n * i / TN); t[i] = s * 0.8 + 0.35 * Math.sin(TWO_PI * 2 * i / TN); } return t; })();
const lerpT = (T, ph) => { const x = ph * TN, i = x | 0, f = x - i; return T[i & (TN - 1)] + (T[(i + 1) & (TN - 1)] - T[i & (TN - 1)]) * f; };

// ── 색소폰 (모노포닉 보이스, 샘플 단위) ──────────────────────
// until(초) 앞에서 시작하는 음까지만 그리고 멈춘다. 다시 부르면 그 자리에서 이어 간다
function saxVoice(song, sr, dyn) {
  const notes = song.sax.map(([t, d, m]) => ({ t, d, m, fr: mtof(m) }));
  const A = 0.5;
  const lp = new Biq(), pk1 = new Biq().set('pk', 1150, 1.1, 5, sr), pk2 = new Biq().set('pk', 2700, 1.4, 3.5, sr), bp = new Biq().set('bp', 3600, 0.7, 0, sr);
  const rnd = makeRng(9);
  let ph1 = 0, ph2 = 0, lfo = 0, amp = 0, logf = Math.log(notes[0].fr), cut = 3000, cutApplied = 0;
  const kAtt = 1 - Math.exp(-1 / (sr * 0.006));
  let yieldAt = 0, i = 0;
  return async (dry, send, until) => {
  for (; i < notes.length && notes[i].t < until; i++) {
    const n = notes[i], nx = notes[i + 1], pv = notes[i - 1];
    const legato = !!pv && n.t - (pv.t + pv.d) < 0.05 + 0.0001;
    const nextLegato = !!nx && nx.t - (n.t + n.d) < 0.06;
    const L = A * dyn(n.t) * (n.d < 0.22 ? 0.86 : 1) * (legato ? 1 : 1.05);
    const tgtLogf = Math.log(n.fr);
    const nH = Math.max(3, Math.min(40, Math.floor(0.42 * sr / (n.fr * 1.15))));
    const T = table('reed', nH);
    const kf = 1 - Math.exp(-1 / (sr * (legato ? 0.016 : 0.022)));
    if (!legato) logf = tgtLogf + Math.log(0.986);
    const relTau = n.d > 1.5 ? 0.12 : 0.05;
    const kRel = 1 - Math.exp(-1 / (sr * relTau));
    const brightBase = Math.min(9000, n.fr * 4.2 + 1500 + dyn(n.t) * 3500);
    const vibMax = n.d > 0.8 ? 7 + dyn(n.t) * 9 : 0;
    const s0 = Math.floor(n.t * sr);
    const endT = n.t + n.d;
    const s1 = nx ? Math.floor(nx.t * sr) : Math.min(dry[0].length, Math.floor((endT + 1.2) * sr));
    for (let s = s0; s < s1 && s < dry[0].length; s++) {
      const t = s / sr, age = t - n.t;
      // 목표 진폭
      let tgt;
      if (age < endT - n.t - 0.0) {
        const st = legato ? 0.74 : 0.25, p1 = legato ? 0.96 : 0.9;
        if (age < 0.05) tgt = L * (st + (p1 - st) * (age / 0.05));
        else if (n.d > 0.7) {
          const a1 = n.d * 0.45, a2 = n.d - 0.1;
          if (age < a1) tgt = L * (p1 + (1.12 - p1) * ((age - 0.05) / Math.max(0.01, a1 - 0.05)));
          else if (age < a2) tgt = L * (1.12 + (0.88 - 1.12) * ((age - a1) / Math.max(0.01, a2 - a1)));
          else tgt = L * 0.88;
        } else { const rt = Math.min(n.d * 0.5, 0.2); tgt = age < rt ? L * (p1 + (1 - p1) * ((age - 0.05) / Math.max(0.01, rt - 0.05))) : L; }
      } else tgt = nextLegato ? L * 0.88 : 0;
      const k = tgt >= amp ? kAtt : kRel;
      amp += (tgt - amp) * k;
      logf += (tgtLogf - logf) * kf;
      // 비브라토 (150ms 뒤 서서히)
      let vib = 0;
      if (vibMax > 0 && age > 0.12) { const ramp = Math.min(1, (age - 0.12) / Math.min(0.5, n.d * 0.5)); const tail = endT + 0.1 - t > 0 ? 1 : 0; vib = vibMax * ramp * tail; }
      lfo += TWO_PI * 5.3 / sr; if (lfo > TWO_PI) lfo -= TWO_PI;
      const f = Math.exp(logf) * (1 + vib * Math.sin(lfo) * 0.000578);
      ph1 += f / sr; ph1 -= Math.floor(ph1);
      ph2 += f * 1.0029 / sr; ph2 -= Math.floor(ph2);
      let x = (lerpT(T, ph1) + lerpT(T, ph2)) * 0.5;
      if ((s & 31) === 0) {
        const target = brightBase;
        cut += (target - cut) * 0.3;
        if (Math.abs(cut - cutApplied) > cut * 0.02) { lp.set('lp', cut, 0.8, 0, sr); cutApplied = cut; }
      }
      x = pk2.p(pk1.p(lp.p(x)));
      const br = bp.p(rnd()) * (amp * 0.05 + L * 0.1 * Math.exp(-age / 0.05) * (legato ? 0.4 : 1));
      const y = x * amp + br;
      dry[0][s] += y; dry[1][s] += y; send[s] += y * 0.34;
    }
    if (s0 - yieldAt > sr * 4) { yieldAt = s0; await yieldUI(); }
  }
  };
}

// ── 패드 / 스트링 (두 개의 디튠 톱니를 좌우에) ─────────────
function padNotes(notes, sr, dry, send, o) {
  const N = dry[0].length;
  for (const [t, d, m] of notes) {
    const fr = mtof(m) * (o.oct || 1);
    const nH = Math.max(2, Math.min(30, Math.round(o.cut / fr)));
    const T = table('saw', nH);
    const f1 = fr * Math.pow(2, -7 / 1200), f2 = fr * Math.pow(2, 6 / 1200);
    let p1 = Math.random(), p2 = Math.random();
    const s0 = Math.floor(t * sr), end = t + d;
    const rel = Math.exp(-1 / (sr * o.rel));
    let g = 0, relG = 1;
    const last = Math.min(N, Math.floor((end + o.rel * 6) * sr));
    for (let s = s0; s < last; s++) {
      const tt = s / sr;
      if (tt < end) { const a = Math.min(1, (tt - t) / o.atk); g = a * a * (3 - 2 * a); }
      else { relG *= rel; g = relG; if (g < 0.0008) break; }
      p1 += f1 / sr; p1 -= (p1 | 0); p2 += f2 / sr; p2 -= (p2 | 0);
      const a = lerpT(T, p1) * g * o.vol, b = lerpT(T, p2) * g * o.vol;
      dry[0][s] += a * 0.8 + b * 0.2; dry[1][s] += b * 0.8 + a * 0.2; send[s] += (a + b) * 0.5 * o.send;
    }
  }
}

function rhodes(notes, sr, dry, send) {
  const N = dry[0].length;
  for (const [t, d, m, v] of notes) {
    const fr = mtof(m), s0 = Math.floor(t * sr), L = 0.2 * v;
    const last = Math.min(N, Math.floor((t + d + 2.2) * sr));
    for (let s = s0; s < last; s++) {
      const age = (s - s0) / sr;
      const beta = 0.15 + 1.45 * Math.exp(-age / 0.28);
      const ph = TWO_PI * fr * age;
      let y = Math.sin(ph + beta * Math.sin(ph));
      y += 0.05 * v * Math.exp(-age / 0.05) * Math.sin(ph * 7.01);
      let env = age < 0.006 ? age / 0.006 : 0.3 + 0.7 * Math.exp(-(age - 0.006) / 0.55);
      if (age > d + 0.1) env *= Math.exp(-(age - d - 0.1) / 0.25);
      y *= env * L;
      dry[0][s] += y * 0.9; dry[1][s] += y * 0.9; send[s] += y * 0.55;
    }
  }
}

// 어쿠스틱 피아노: 밝은 어택 테이블 + 부드러운 서스테인 테이블, 2현 디튠, 해머 노이즈
function piano(notes, sr, dry, send) {
  const N = dry[0].length, rnd = makeRng(31);
  for (const [t, d, m, v] of notes) {
    const fr = mtof(m), nH = Math.max(2, Math.min(24, Math.floor(0.42 * sr / fr)));
    const TB = table('pnoB', nH), TM = table('pnoM', Math.min(nH, 8));
    const s0 = Math.floor(t * sr), last = Math.min(N, Math.floor((t + d + 1.0) * sr));
    const tb = 0.22 + (84 - m) * 0.007, tm = 2.8 * Math.pow(2, (60 - m) / 24);
    const kb = Math.exp(-1 / (sr * tb)), km = Math.exp(-1 / (sr * tm)), kr = Math.exp(-1 / (sr * 0.16));
    let eb = 0.75 * v + 0.15, em = 1, rel = 1, p1 = 0, p2 = 0.37, hl = 0;
    const L = 0.17 * v, pan = Math.max(-0.5, Math.min(0.5, (m - 62) / 44));
    const f1 = fr / sr, f2 = fr * 1.0013 / sr, dS = Math.floor((t + d) * sr);
    for (let i = s0; i < last; i++) {
      const n = i - s0;
      const atk = n < 96 ? n / 96 : 1;
      eb *= kb; em *= km; if (i > dS) rel *= kr;
      p1 += f1; p1 -= (p1 | 0); p2 += f2; p2 -= (p2 | 0);
      let y = (lerpT(TB, p1) * eb + lerpT(TM, p1) * em) * 0.6 + (lerpT(TB, p2) * eb + lerpT(TM, p2) * em) * 0.4;
      if (n < 220) { hl += (rnd() - hl) * 0.25; y += hl * 0.5 * (1 - n / 220) * v; }
      y *= atk * rel * L;
      dry[0][i] += y * (1 - pan); dry[1][i] += y * (1 + pan); send[i] += y * 0.32;
      if (rel < 0.002) break;
    }
  }
}

function bassLine(notes, sr, dry) {
  const N = dry[0].length;
  for (const [t, d, m] of notes) {
    const fr = mtof(m), s0 = Math.floor(t * sr);
    let ph = 0; let lp = 0;
    const last = Math.min(N, Math.floor((t + d + 0.5) * sr));
    for (let s = s0; s < last; s++) {
      const age = (s - s0) / sr;
      let env = age < 0.012 ? age / 0.012 : 0.13 / 0.2 + (1 - 0.13 / 0.2) * Math.exp(-(age - 0.012) / 0.4);
      if (age > d) env *= Math.exp(-(age - d) / 0.07);
      ph += fr / sr; ph -= (ph | 0);
      lp += (lerpT(tri, ph) - lp) * 0.6;
      const y = lp * env * 0.2 * 1.0;
      dry[0][s] += y; dry[1][s] += y;
    }
  }
}

// [a, b) 초 사이에 시작하는 타격만 그린다
function drumKit(dr, sr, dry, send, a = 0, b = Infinity) {
  const N = dry[0].length, rnd = makeRng(77 + Math.floor(a));
  const inW = (t) => t >= a && t < b;
  const add = (i, y, pan, sd) => { dry[0][i] += y * (1 - pan); dry[1][i] += y * (1 + pan); send[i] += y * sd; };
  // 킥: 몸통(사인 스윕) + 비터 클릭
  for (const t of dr.kick) {
    if (!inW(t)) continue;
    const s0 = Math.floor(t * sr); let ph = 0, lp = 0;
    for (let i = s0; i < Math.min(N, s0 + Math.floor(0.7 * sr)); i++) {
      const age = (i - s0) / sr;
      const f = 38 + 52 * Math.exp(-age / 0.05);
      ph += f / sr;
      const env = (age < 0.004 ? age / 0.004 : Math.exp(-(age - 0.004) / 0.17));
      lp += (rnd() - lp) * 0.08;
      const y = Math.tanh((Math.sin(TWO_PI * ph) * env + lp * 0.5 * Math.exp(-age / 0.012)) * 1.6) * 0.62;
      add(i, y, 0, 0.08);
    }
  }
  const noiseHit = (t, v, type, freq, q, dur, vol, pan, sd) => {
    const bq = new Biq().set(type, freq, q, 0, sr), s0 = Math.floor(t * sr), len = Math.floor((dur * 1.6) * sr);
    for (let i = 0; i < len && s0 + i < N; i++) {
      const age = i / sr;
      const env = age < 0.002 ? age / 0.002 : Math.exp(-(age - 0.002) * 6.9 / dur);
      add(s0 + i, bq.p(rnd()) * env * vol * v, pan, sd);
    }
  };
  // 하이햇(닫힘): 금속성 고역
  dr.shaker.forEach(([t, v]) => {
    if (!inW(t)) return;
    const s0 = Math.floor(t * sr), bq = new Biq().set('bp', 6200, 1.2, 0, sr), b2 = new Biq().set('bp', 3800, 2, 0, sr);
    const acc = 0.75 + 0.25 * v, dur = 0.045;
    for (let i = 0; i < Math.floor(0.12 * sr) && s0 + i < N; i++) {
      const age = i / sr, env = age < 0.001 ? age / 0.001 : Math.exp(-(age - 0.001) * 6.9 / dur);
      const x = rnd();
      add(s0 + i, (bq.p(x) * 0.7 + b2.p(x) * 0.6) * env * 0.2 * acc, 0.3, 0.1);
    }
  });
  // 스네어(림/브러시): 노이즈 + 몸통 톤, 리버브 넉넉히
  for (const [t, v] of dr.snare) {
    if (!inW(t)) continue;
    noiseHit(t, 0.5 + 0.5 * v, 'bp', 1300, 0.6, 0.26, 0.75, -0.12, 0.6);
    noiseHit(t, 0.5 + 0.5 * v, 'bp', 3200, 0.9, 0.1, 0.12, -0.12, 0.5);
    const s0 = Math.floor(t * sr);
    for (let i = 0; i < Math.floor(0.3 * sr) && s0 + i < N; i++) { const age = i / sr; add(s0 + i, Math.sin(TWO_PI * (140 + 50 * Math.exp(-age / 0.025)) * age) * Math.exp(-age / 0.07) * 0.5, -0.12, 0.5); }
  }
  // 탐
  (dr.tom || []).forEach((t, k) => {
    if (!inW(t)) return;
    const s0 = Math.floor(t * sr), base = [96, 80, 66][k % 3]; let ph = 0;
    for (let i = s0; i < Math.min(N, s0 + Math.floor(0.5 * sr)); i++) {
      const age = (i - s0) / sr; ph += (base + 50 * Math.exp(-age / 0.03)) / sr;
      add(i, Math.sin(TWO_PI * ph) * Math.exp(-age / 0.2) * 0.5, [0.3, 0, -0.3][k % 3], 0.4);
    }
  });
  // 심벌 스웰 → 크래시 (섹션이 바뀌는 지점)
  for (const t of [41.14, 71.36, 136.07, 190.9, 221.1]) {
    if (!inW(t - 1.6)) continue;
    const bq = new Biq().set('bp', 7600, 0.5, 0, sr), s0 = Math.floor((t - 1.6) * sr);
    for (let i = 0; i < Math.floor(5.2 * sr) && s0 + i < N; i++) {
      if (s0 + i < 0) continue;
      const age = i / sr - 1.6;
      const env = age < 0 ? Math.pow(1 + age / 1.6, 2.2) * 0.55 : Math.exp(-age / 1.1);
      add(s0 + i, bq.p(rnd()) * env * 0.085, 0.25, 0.5);
    }
  }
}

// 홀 리버브(콤 8 + 올패스 4, 좌우 길이 차): 구간을 이어 가며 처리할 수 있게 상태를 품는다
function reverb(sr, ch) {
  const k = sr / 44100, spread = ch ? 23 : 0, fb = 0.87, damp = 0.28, pre = Math.floor(0.022 * sr);
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((n) => ({ b: new Float32Array(Math.floor((n + spread) * k)), i: 0, lp: 0 }));
  const aps = [556, 441, 341, 225].map((n) => ({ b: new Float32Array(Math.floor((n + spread) * k)), i: 0 }));
  let tone = 0;
  return (send, out, i0, i1) => {
    for (let i = i0; i < i1; i++) {
      const x = (i >= pre ? send[i - pre] : 0) * 0.085;
      let acc = 0;
      for (let c = 0; c < 8; c++) {
        const cb = combs[c], bf = cb.b, y = bf[cb.i];
        cb.lp = y * (1 - damp) + cb.lp * damp;
        bf[cb.i] = x + cb.lp * fb;
        if (++cb.i >= bf.length) cb.i = 0;
        acc += y;
      }
      for (let c = 0; c < 4; c++) {
        const ap = aps[c], bf = ap.b, bo = bf[ap.i];
        bf[ap.i] = acc + bo * 0.5;
        if (++ap.i >= bf.length) ap.i = 0;
        acc = bo - acc;
      }
      tone += (acc - tone) * 0.55;
      out[i] += tone;
    }
  };
}

// 곡 전체의 최대 진폭(리버브 포함). 앞머리를 먼저 내보내려면 끝까지 만들기 전에 음량을 정해야 해서 재 둔 값을 쓴다
const PEAK = 2.25;
export const HEAD = 24; // 먼저 내보내는 앞머리(초)

// 곡 전체를 버퍼 세 장(L·R·리버브 센드)만으로 합성 → 마스터(리버브 → 정규화 → 부드러운 클리핑 → 끝 페이드).
// 파트별 버퍼를 따로 두면 곡 길이만큼의 배열이 열두 장까지 겹쳐 메모리가 모자란 폰에서 탭이 죽는다.
// 앞머리 HEAD초가 먼저 완성되면 onHead 로 넘긴다: 그것만으로 재생을 시작하고 나머지는 그 뒤에 이어 만든다.
// (모든 악기는 음이 시작한 뒤로만 소리를 쓰므로, t초 앞에서 시작하는 음을 다 그리면 t초까지는 완성이다)
export async function renderAll(song, sr, dyn, onHead = null, tailSec = 3.6) {
  const N = Math.ceil(song.end * sr), total = N + Math.ceil(tailSec * sr);
  const L = new Float32Array(total), R = new Float32Array(total), send = new Float32Array(total);
  const dry = [L.subarray(0, N), R.subarray(0, N)], sd = send.subarray(0, N);
  const saxV = saxVoice(song, sr, dyn), revL = reverb(sr, 0), revR = reverb(sr, 1);
  const synth = async (a, b) => {
    const w = (ns) => ns.filter((n) => n[0] >= a && n[0] < b);
    await saxV(dry, sd, b);
    rhodes(w(song.rhodes), sr, dry, sd);
    padNotes(w(song.pad), sr, dry, sd, { cut: 1500, vol: 0.032, atk: 0.35, rel: 0.45, send: 0.7 });
    padNotes(w(song.strings), sr, dry, sd, { cut: 2000, vol: 0.024, atk: 0.22, rel: 0.4, send: 0.7 });
    bassLine(w(song.bass), sr, dry);
    piano(w(song.piano || []), sr, dry, sd);
    drumKit(song.drums, sr, dry, sd, a, b);
  };
  const g = 0.88 / PEAK, fadeN = Math.floor(0.6 * sr);
  let peak = 0;
  const master = (i0, i1) => {
    revL(send, L, i0, i1); revR(send, R, i0, i1);
    for (let i = i0; i < i1; i++) {
      const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > peak) peak = v;
      let f = 1; const rem = total - i; if (rem < fadeN) f = rem / fadeN;
      L[i] = Math.tanh(L[i] * g * 1.1) * f * 0.93; R[i] = Math.tanh(R[i] * g * 1.1) * f * 0.93;
    }
  };
  const hn = Math.min(N, Math.floor(HEAD * sr));
  await synth(0, HEAD); master(0, hn);
  if (onHead) onHead({ L: L.slice(0, hn), R: R.slice(0, hn) });
  await synth(HEAD, Infinity); master(hn, total);
  return { L, R, peak };
}

// 연주 강약 곡선(색소폰은 벨로시티가 모두 같으므로 코드에서 표현)
const DYN = [[0, 0.5], [13, 0.6], [40, 0.72], [68, 0.8], [80, 0.9], [99, 0.85], [133, 0.85],
  [160, 0.98], [184, 0.9], [191, 0.92], [225, 1.0], [248, 0.92], [258, 0.55], [265, 0.3]];
export function dyn(t) {
  if (t <= DYN[0][0]) return DYN[0][1];
  for (let i = 1; i < DYN.length; i++) {
    if (t <= DYN[i][0]) {
      const a = DYN[i - 1], b = DYN[i];
      const k = (t - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * (k * k * (3 - 2 * k));
    }
  }
  return DYN[DYN.length - 1][1];
}
