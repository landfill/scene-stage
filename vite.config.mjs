import { defineConfig } from 'vite';
import works from './src/data/works.json' with { type: 'json' };

// 미리보기 서버도 정적 호스팅처럼 /works/{slug}, /works/{slug}/play 에 작품별 HTML을 돌려준다
const routes = new Set(works.flatMap((w) => ['/works/' + w.slug, '/works/' + w.slug + '/play']));
const rewrite = (req, _res, next) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/\/$/, '');
  if (routes.has(path)) req.url = path + '/index.html' + url.search;
  next();
};
export default defineConfig({
  assetsInclude: ['**/*.mid'],
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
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
        // 개발 서버: /works/... 는 SPA 진입점으로
        server.middlewares.use((req, _res, next) => {
          const path = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '');
          if (routes.has(path)) req.url = '/index.html';
          next();
        });
      },
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/integration/**'] },
  },
});
