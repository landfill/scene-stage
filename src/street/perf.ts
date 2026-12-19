// 거리 첫 로딩 단계별 계측(이슈 #91).
// performance.mark/measure로 각 단계의 시작·길이(ms)를 남긴다.
// 일반 방문에서는 마크·측정만 남기고 화면·콘솔에는 아무것도 보이지 않으며 동기 GPU 대기(gl.finish)도 하지 않는다.
// 주소 옵션 ?perf=1(단 ?shot= 기준 화면이 아닐 때)에서만 콘솔 표(console.table)와 화면 구석 표를 띄운다.
// three.js를 불러오지 않아 진입점(entry.ts) 번들 크기를 늘리지 않는다.

export interface PerfStep {
  key: string;
  label: string;
  start: number;
  duration: number;
  parallel?: boolean;
  summary?: boolean;
}

export interface PerfEnv {
  gpu: string;
  quality: 'high' | 'low';
  qualityOption: 'auto' | 'high' | 'low';
  devicePixelRatio: number;
  renderDpr: number;
  viewport: string;
  canvasSize: string;
  parallelShaderCompile: boolean;
  programsBeforeFrame: number;
  programs: number;
  userAgent: string;
}

export interface PerfReport {
  env: PerfEnv;
  steps: PerfStep[];
}

const PREFIX = 'street:';
const LABELS: Record<string, string> = {
  entry: '진입점 시작',
  'mask-mount': '불 켜는 막 생성',
  bundle: '거리 번들 도착',
  fonts: '글꼴 준비 (fontsReady)',
  'world-init': 'StreetWorld 생성',
  textures: '텍스처 8장 전체 (Worker에서 나란히)',
  'tex:pavers': '텍스처: 포석',
  'tex:ring': '텍스처: 원형 포석',
  'tex:brick': '텍스처: 벽돌',
  'tex:concrete': '텍스처: 콘크리트',
  'tex:corten': '텍스처: 코르텐',
  'tex:stone': '텍스처: 돌담',
  'tex:wood': '텍스처: 나무',
  'tex:bark': '텍스처: 껍질',
  pmrem: 'PMREM 환경맵',
  materials: '재질·실내 텍스처·거울',
  signs: '안내판 생성',
  covers: '작품 표지 받기 (병렬, 거리는 기다리지 않음)',
  district: '건물·표지·명판·자연',
  shadow: '그림자 설정',
  'npc-glb': '사람 GLB 받기·파싱 (병렬)',
  'npc-build': '사람 올리기 (Crowd)',
  postfx: '하늘·조명·후처리',
  shaders: '셰이더 미리 컴파일 (compileAsync)',
  uploads: '텍스처 미리 올리기 (프레임마다 나눠)',
  'first-frame': '첫 프레임 (CPU·남은 셰이더)',
  'first-frame-gpu': '첫 프레임 GPU (gl.finish)',
  'first-frame-raf': '첫 프레임 다음 rAF',
  'loading-done': '막 걷기 (loading.done)',
  'before-fade': '합계: 막 걷기 전',
  total: '합계: 막 걷힘까지',
};

const STEP_ORDER = Object.keys(LABELS);
const PARALLEL_KEYS = new Set(['npc-glb', 'covers', 'fonts', 'pmrem', 'shaders', 'tex:pavers', 'tex:ring', 'tex:brick', 'tex:concrete', 'tex:corten', 'tex:stone', 'tex:wood', 'tex:bark']);
const SUMMARY_KEYS = new Set(['before-fade', 'total']);

function checkEnabled() {
  try {
    const q = new URLSearchParams(location.search);
    return q.get('perf') === '1' && !q.has('shot');
  } catch {
    return false;
  }
}

const enabled = checkEnabled();
const recorded = new Map<string, PerfStep>();

function safeMark(name: string) {
  try {
    performance.mark(name);
  } catch {
    /* User Timing 미지원 환경 */
  }
}

function safeMeasure(key: string, startOrOptions: string | PerformanceMeasureOptions, endMark?: string) {
  const name = PREFIX + key;
  try {
    const m =
      typeof startOrOptions === 'string'
        ? performance.measure(name, startOrOptions, endMark)
        : performance.measure(name, startOrOptions);
    const entry = m ?? performance.getEntriesByName(name, 'measure').at(-1);
    if (entry) {
      recorded.set(key, {
        key,
        label: LABELS[key] ?? key,
        start: entry.startTime,
        duration: entry.duration,
        parallel: PARALLEL_KEYS.has(key) || undefined,
        summary: SUMMARY_KEYS.has(key) || undefined,
      });
    }
  } catch {
    /* 마크 누락 또는 구형 브라우저 */
  }
}

// 진입점 시작 시각을 모듈 평가 즉시 남긴다
safeMark(PREFIX + 'entry');
safeMeasure('entry', { start: 0, end: PREFIX + 'entry' });

export const perf = {
  /** ?perf=1이고 기준 화면(?shot=)이 아닐 때만 참 */
  enabled,

  start(key: string) {
    safeMark(`${PREFIX}${key}:start`);
  },

  end(key: string) {
    const s = `${PREFIX}${key}:start`;
    const e = `${PREFIX}${key}:end`;
    safeMark(e);
    safeMeasure(key, s, e);
  },

  /** 0(탐색 시작)부터 loading.done 호출·막 걷힘까지의 합계 측정을 남긴다 */
  finalize() {
    safeMeasure('before-fade', { start: 0, end: `${PREFIX}loading-done:start` });
    safeMeasure('total', { start: 0, end: `${PREFIX}loading-done:end` });
  },

  steps(): PerfStep[] {
    const out: PerfStep[] = [];
    for (const key of STEP_ORDER) {
      const s = recorded.get(key);
      if (s) out.push(s);
    }
    for (const [key, s] of recorded) {
      if (!STEP_ORDER.includes(key)) out.push(s);
    }
    return out;
  },

  report(env: PerfEnv) {
    this.finalize();
    if (!enabled) return;
    const report: PerfReport = { env, steps: this.steps() };
    printConsole(report);
    mountOverlay(report);
  },
};

// 감상실에서는 기존 플레이어 rAF만 잰다. 작품 시간은 탐색으로 이동하므로
// 소리 진행은 AudioContext에서 따로 읽는다. 마지막 결과는 나온 뒤에도 복사할 수 있다.
let playback = '';
export function observePlayback(slug: string, audio: AudioContext, start: number) {
  let ready = 0, play = 0;
  let frames = 0, elapsed = 0, audioSeconds = 0, longest = 0;
  let last = 0, lastAudio = 0, published = 0;
  const reset = () => { last = 0; };
  document.addEventListener('visibilitychange', reset);
  const publish = () => {
    playback = [
      slug, `ready ${ready} ms`, `play ${play} ms`,
      `rAF ${elapsed ? (frames * 1000 / elapsed).toFixed(1) : '–'}/s`, `max ${Math.round(longest)} ms`,
      `audio ${audioSeconds.toFixed(2)} / ${(elapsed / 1000).toFixed(2)} s (${audio.state}, ${audio.sampleRate} Hz)`,
    ].join(' · ');
    const out = document.querySelector('#street-perf [data-env="playback"]');
    if (out) out.textContent = playback;
    published = elapsed;
  };
  return {
    ready() { ready = Math.round(performance.now() - start); publish(); },
    frame(now: number, playing: boolean) {
      if (!playing || document.hidden) return reset();
      if (!play) { play = Math.round(performance.now() - start); publish(); }
      const clock = audio.currentTime;
      if (last && now > last) {
        frames++;
        elapsed += now - last;
        longest = Math.max(longest, now - last);
        audioSeconds += clock - lastAudio;
        if (elapsed - published >= 1000) publish();
      }
      last = now;
      lastAudio = clock;
    },
    stop() {
      document.removeEventListener('visibilitychange', reset);
      publish();
    },
  };
}

function fmt(v: number) {
  return v.toFixed(1);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function formatPlainText(report: PerfReport) {
  const { env, steps } = report;
  const lines = [
    `# 거리 첫 로딩 계측 (${location.pathname}${location.search})`,
    `- GPU: ${env.gpu}`,
    `- 품질: ${env.quality} (옵션: ${env.qualityOption})`,
    `- dpr: ${env.devicePixelRatio} (렌더 ${env.renderDpr})`,
    `- 화면: ${env.viewport} (캔버스 ${env.canvasSize})`,
    `- KHR_parallel_shader_compile: ${env.parallelShaderCompile ? '지원' : '미지원'}`,
    `- programs: ${env.programsBeforeFrame} → ${env.programs}`,
    `- UA: ${env.userAgent}`,
    ...(playback ? [`- Playback: ${playback}`] : []),
    '',
    '| 단계 | 키 | 시작(ms) | 길이(ms) |',
    '| --- | --- | ---: | ---: |',
    ...steps.map((s) => `| ${s.label} | ${s.key} | ${fmt(s.start)} | ${fmt(s.duration)} |`),
  ];
  return lines.join('\n');
}

function printConsole(report: PerfReport) {
  const rows = report.steps.map((s) => ({
    단계: s.label,
    키: s.key,
    '시작(ms)': Number(fmt(s.start)),
    '길이(ms)': Number(fmt(s.duration)),
  }));
  console.info('[street:perf]', report.env);
  console.table(rows);
}

const PANEL_CSS = `
.perf-panel {
  position: fixed; right: max(10px, env(safe-area-inset-right)); bottom: max(10px, env(safe-area-inset-bottom)); z-index: 40;
  width: min(390px, calc(100vw - 20px)); max-height: min(62vh, 520px); display: flex; flex-direction: column;
  background: rgba(8, 10, 20, 0.9); color: #f1e9d8; border: 1px solid rgba(255, 207, 143, 0.3); border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55); font: 11px/1.4 ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  user-select: text; -webkit-user-select: text; pointer-events: auto;
}
.perf-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px;
  border-bottom: 1px solid rgba(255, 207, 143, 0.18); background: rgba(255, 207, 143, 0.06);
}
.perf-head strong { font-size: 11px; letter-spacing: 0.04em; color: #ffcf8f; }
.perf-actions { display: flex; gap: 6px; }
.perf-btn {
  padding: 2px 8px; border: 1px solid rgba(255, 207, 143, 0.32); border-radius: 4px; background: rgba(255, 207, 143, 0.08);
  color: #f1e9d8; font: inherit; cursor: pointer;
}
.perf-btn:hover, .perf-btn:focus-visible { background: rgba(255, 207, 143, 0.2); }
.perf-body { overflow: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 8px 10px; }
.perf-panel[data-collapsed='1'] .perf-body { display: none; }
.perf-env { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 0 0 8px; }
.perf-env dt { color: rgba(241, 233, 216, 0.65); white-space: nowrap; }
.perf-env dd { margin: 0; word-break: break-all; }
.perf-table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.perf-table th, .perf-table td { padding: 2px 4px; border-bottom: 1px solid rgba(241, 233, 216, 0.08); text-align: left; }
.perf-table th:not(:first-child), .perf-table td.num { text-align: right; white-space: nowrap; }
.perf-table th { color: rgba(255, 207, 143, 0.85); font-weight: 600; }
.perf-table tr.is-parallel td { color: rgba(241, 233, 216, 0.72); font-style: italic; }
.perf-table tr.is-summary td { font-weight: 700; color: #ffcf8f; border-top: 1px solid rgba(255, 207, 143, 0.25); }
`;

function mountOverlay(report: PerfReport) {
  document.getElementById('street-perf')?.remove();
  if (!document.getElementById('street-perf-style')) {
    const style = document.createElement('style');
    style.id = 'street-perf-style';
    style.textContent = PANEL_CSS;
    document.head.append(style);
  }
  const { env, steps } = report;
  const el = document.createElement('aside');
  el.id = 'street-perf';
  el.className = 'perf-panel';
  el.setAttribute('aria-label', '거리 로딩 계측');
  el.innerHTML = `
    <div class="perf-head">
      <strong>로딩 계측</strong>
      <div class="perf-actions">
        <button type="button" class="perf-btn" data-act="copy">복사</button>
        <button type="button" class="perf-btn" data-act="toggle" aria-expanded="true">접기</button>
      </div>
    </div>
    <div class="perf-body">
      <dl class="perf-env">
        <dt>감상실</dt><dd data-env="playback">${escapeHtml(playback || '–')}</dd>
        <dt>GPU</dt><dd data-env="gpu">${escapeHtml(env.gpu)}</dd>
        <dt>품질</dt><dd data-env="quality">${escapeHtml(env.quality)} (${escapeHtml(env.qualityOption)})</dd>
        <dt>dpr</dt><dd data-env="dpr">${env.devicePixelRatio} → ${env.renderDpr}</dd>
        <dt>화면</dt><dd data-env="viewport">${escapeHtml(env.viewport)} (${escapeHtml(env.canvasSize)})</dd>
        <dt>병렬 셰이더</dt><dd data-env="parallel">${env.parallelShaderCompile ? '지원' : '미지원'}</dd>
        <dt>programs (pre)</dt><dd data-env="programs-before">${env.programsBeforeFrame}</dd>
        <dt>programs</dt><dd data-env="programs">${env.programs}</dd>
        <dt>UA</dt><dd data-env="ua">${escapeHtml(env.userAgent)}</dd>
      </dl>
      <table class="perf-table">
        <thead>
          <tr><th>단계</th><th>시작(ms)</th><th>길이(ms)</th></tr>
        </thead>
        <tbody>
          ${steps
            .map(
              (s) =>
                `<tr data-step="${escapeHtml(s.key)}"${s.summary ? ' class="is-summary"' : s.parallel ? ' class="is-parallel"' : ''}>` +
                `<td>${escapeHtml(s.label)}</td>` +
                `<td class="num">${fmt(s.start)}</td>` +
                `<td class="num">${fmt(s.duration)}</td>` +
                `</tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  const copyBtn = el.querySelector<HTMLButtonElement>('[data-act="copy"]')!;
  const toggleBtn = el.querySelector<HTMLButtonElement>('[data-act="toggle"]')!;
  let copyTimer = 0;
  copyBtn.addEventListener('click', async () => {
    const text = formatPlainText(report);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
    }
    copyBtn.textContent = ok ? '복사됨' : '실패';
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => (copyBtn.textContent = '복사'), 1500);
  });
  toggleBtn.addEventListener('click', () => {
    const collapsed = el.dataset.collapsed === '1';
    el.dataset.collapsed = collapsed ? '0' : '1';
    toggleBtn.setAttribute('aria-expanded', String(collapsed));
    toggleBtn.textContent = collapsed ? '접기' : '펼치기';
  });
  document.body.append(el);
}
