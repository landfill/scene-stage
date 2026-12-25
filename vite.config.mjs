import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import works from './src/data/works.json' with { type: 'json' };
import { CABINET_PATH, CABINET_PLAY_PATH, VENUES } from './src/street/layout.ts';
import { town, stars } from './src/street/intro-town.ts';
import { shell } from './src/room/views.ts';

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
      },
      output: { manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
  plugins: [
    {
      name: 'static-work-routes',
      // 번들이 도착하기 전에도 거리와 가게가 보인다. 모든 작품 주소는 같은 두 HTML을 쓴다.
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          const page = html.includes('<!--video-room-->')
            ? html.replace('<!--video-room-->', shell)
            : html.replace('<!--street-stars-->', stars).replace('<!--street-town-->', town);
          // WebKit은 실패한 modulepreload를 다음 문서에서도 기억한다. 첫 번들이 끊기면
          // preload-retry.ts도 실행되지 않으므로 방문자가 복구를 누를 때만 사전 요청을 갱신한다.
          return {
            html: page,
            tags: [{
              tag: 'script',
              injectTo: 'body',
              children: `document.getElementById('entry-help').addEventListener('click', function (event) {
                if (!event.target.closest('a')) return;
                for (const link of document.querySelectorAll('link[rel="modulepreload"][href^="/assets/"]')) {
                  fetch(link.href, { method: 'HEAD', mode: 'same-origin', cache: 'reload', keepalive: true }).catch(() => {});
                }
              });`,
            }],
          };
        },
      },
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
