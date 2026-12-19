import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import works from './src/data/works.json' with { type: 'json' };
import { CABINET_PATH, CABINET_PLAY_PATH, VENUES } from './src/street/layout.ts';

// 거리(첫 화면, index.html)의 주소: 들머리 /, 건물 앞 /{path}, 작품 /works/{slug}와 …/play, 옛 /street.
// 비디오 가게(video/index.html)의 주소: /video, /video/works/{slug}와 …/play
const street = new Set([
  '/street',
  CABINET_PATH,
  CABINET_PLAY_PATH,
  ...VENUES.flatMap((v) => (v.game ? ['/' + v.path, '/' + v.path + '/play'] : ['/' + v.path])),
  ...works.flatMap((w) => ['/works/' + w.slug, '/works/' + w.slug + '/play']),
]);
const video = new Set(['/video', ...works.flatMap((w) => ['/video/works/' + w.slug, '/video/works/' + w.slug + '/play'])]);
const pathOf = (req) => {
  const url = new URL(req.url, 'http://localhost');
  return { url, path: url.pathname.replace(/\/$/, '') };
};
// 미리보기 서버: 빌드가 경로마다 만든 HTML(scripts/detail-pages.mjs)을 정적 호스팅처럼 돌려준다
const preview = (req, _res, next) => {
  const { url, path } = pathOf(req);
  if (street.has(path) || video.has(path)) req.url = path + '/index.html' + url.search;
  next();
};
// 개발 서버: 경로별 HTML이 없으니 거리 주소는 index.html로, 비디오 가게 주소는 video/index.html로
const dev = (req, _res, next) => {
  const { url, path } = pathOf(req);
  if (street.has(path)) req.url = '/index.html' + url.search;
  else if (video.has(path)) req.url = '/video/index.html' + url.search;
  next();
};
export default defineConfig({
  assetsInclude: ['**/*.mid'],
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        video: fileURLToPath(new URL('./video/index.html', import.meta.url)),
        // 이 PR의 미리보기에서만 별도의 공연 검토본을 연다.
        ...(process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'codex/179-souvenirs-render'
          ? { souvenirs: fileURLToPath(new URL('./docs/souvenirs-179/motion/index.html', import.meta.url)) }
          : {}),
      },
      output: { manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
  plugins: [
    {
      name: 'static-work-routes',
      configurePreviewServer(server) {
        server.middlewares.use(preview);
      },
      configureServer(server) {
        server.middlewares.use(dev);
      },
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/integration/**'] },
  },
});
