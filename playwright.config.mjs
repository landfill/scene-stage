import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
// Chrome 대신 특정 브라우저 실행 파일을 쓸 때: PW_EXECUTABLE=/path/to/chrome npm test
const exe = process.env.PW_EXECUTABLE;
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL,
    locale: 'ko-KR',
    ...(exe ? { launchOptions: { executablePath: exe } } : { channel: process.env.PW_CHANNEL || 'chrome' }),
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        defaultBrowserType: 'chromium',
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: true,
  },
});
