import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import works from './src/data/works.json' with { type: 'json' };

// 미리보기 서버도 정적 호스팅처럼 /works/{slug}, /works/{slug}/play 에 작품별 HTML을 돌려준다
const routes = new Set(works.flatMap((w) => ['/works/' + w.slug, '/works/' + w.slug + '/play']));
// 문화예술 거리(시제품)는 별도 진입점이다: /street → street/index.html
const pages = new Set(['/street']);
const rewrite = (req, _res, next) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/\/$/, '');
  if (routes.has(path) || pages.has(path)) req.url = path + '/index.html' + url.search;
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
        street: fileURLToPath(new URL('./street/index.html', import.meta.url)),
      },
      output: { manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
  plugins: [
    {
      name: 'static-work-routes',
      configurePreviewServer(server) {
        server.middlewares.use(rewrite);
      },
      configureServer(server) {
        // 개발 서버: /works/... 는 SPA 진입점으로, /street 는 거리 진입점으로
        server.middlewares.use((req, _res, next) => {
          const url = new URL(req.url, 'http://localhost');
          const path = url.pathname.replace(/\/$/, '');
          if (routes.has(path)) req.url = '/index.html';
          else if (pages.has(path)) req.url = path + '/index.html' + url.search;
          next();
        });
      },
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/integration/**'] },
  },
});
