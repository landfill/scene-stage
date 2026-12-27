import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
// Chrome 대신 특정 브라우저 실행 파일을 쓸 때: PW_EXECUTABLE=/path/to/chrome npm test
const exe = process.env.PW_EXECUTABLE;
// 계산 전용 파일과 브라우저 검사에 섞인 @unit만 한 번 실행한다.
const unit = [
  /@unit\b/,
  /\b(?:evening-chorale|stepchase-turn|street-(?:crowd|memory-lamp|recital-afterglow))\.spec\.mjs\b/,
  /\bpiano-(?:expression|face-character|foot-contact|greeting|hand-(?:anatomy|bind|contact|motion|rest)|keys-and-jitter|knight|memory-ending|memory-portrait|pedal|press-depth|recital-scenes|score-sync|stage-score|thumb-release|touch|waltz-portrait)\.spec\.mjs\b/,
];
const suites = {
  piano: [
    '**/{piano-*,archive,window-light,sunlight-in-the-fold,la-lampe,evening-chorale}.spec.mjs',
    '**/street-{recital-scenes,waltz-sound}.spec.mjs',
  ],
  street: '**/{street*,stepchase-turn}.spec.mjs',
};
const phase = process.env.SCENE_TEST_PHASE;
const compute = phase === 'unit';
export default defineConfig({
  testDir: './tests',
  testMatch: suites[process.env.SCENE_TEST_SUITE],
  timeout: 45_000,
  workers: compute ? 4 : 1,
  fullyParallel: compute,
  use: {
    baseURL,
    locale: 'ko-KR',
    ...(exe ? { launchOptions: { executablePath: exe } } : { channel: process.env.PW_CHANNEL || 'chrome' }),
  },
  projects: [
    {
      name: 'desktop',
      grep: compute ? unit : undefined,
      grepInvert: phase === 'browser' ? unit : undefined,
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      grepInvert: unit,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        defaultBrowserType: 'chromium',
      },
    },
  ].filter(project => !compute || project.name === 'desktop'),
  webServer: compute ? undefined : {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: true,
  },
});
