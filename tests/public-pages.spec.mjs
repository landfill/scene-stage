import { test, expect } from '@playwright/test';
import works from '../src/data/works.json' with { type: 'json' };
import { VENUES, CABINET_PATH } from '../src/street/layout.ts';

test('검색용 안내 파일은 공개 페이지의 정식 주소만 한 번씩 가리킨다', async ({ request, page, isMobile }) => {
  test.skip(isMobile, '화면 크기와 무관한 빌드 결과');
  const robots = await request.get('/robots.txt');
  expect(robots.headers()['content-type']).toContain('text/plain');
  const text = await robots.text();
  expect(text).toMatch(/^User-agent: \*$/m);
  const sitemap = new URL(text.match(/^Sitemap: (.+)$/m)[1]);
  expect(sitemap.pathname).toBe('/sitemap.xml');
  const response = await request.get(sitemap.pathname);
  expect(response.headers()['content-type']).toContain('xml');
  const urls = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [...doc.querySelectorAll('urlset > url > loc')].map(loc => loc.textContent);
  }, await response.text());
  const paths = [
    '/', '/video', CABINET_PATH, ...VENUES.map(v => '/' + v.path),
    ...works.flatMap(w => ['/works/' + w.slug, '/video/works/' + w.slug]),
  ];
  expect(urls.sort()).toEqual(paths.map(path => sitemap.origin + path).sort());
  for (const url of urls) {
    const html = await (await request.get(new URL(url).pathname)).text();
    expect(html).toContain(`<link rel="canonical" href="${url}"`);
  }
});
