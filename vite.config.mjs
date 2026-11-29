import { defineConfig } from 'vite';
import works from './src/data/works.json' with { type: 'json' };

const routes = new Set(works.map((work) => '/works/' + work.slug));
export default defineConfig({
  plugins: [
    {
      name: 'static-detail-preview',
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          const url = new URL(req.url, 'http://localhost');
          const path = url.pathname.replace(/\/$/, '');
          if (routes.has(path)) req.url = path + '/index.html' + url.search;
          next();
        });
      },
    },
  ],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/integration/**'] },
  },
});
