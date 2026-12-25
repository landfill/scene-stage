// 경로별 정적 HTML: 공유 제목·소개·표지(og)와 정식 주소(canonical)를 첫 응답에 담는다.
// 거리(첫 화면): /, 건물 앞 /{path}, 작품 /works/{slug}와 …/play, 옛 /street.
// 비디오 가게: /video, /video/works/{slug}와 …/play
import { readFile, mkdir, writeFile, access, cp } from 'node:fs/promises';
import { streetChars, workChars } from './street-font-chars.mjs';
// layout.ts는 다른 모듈을 가져오지 않아 Node가 타입만 지우고 바로 읽는다(Node 22.18 이상)
import { BAR_CHALK_CAPACITY, CABINET_PATH, CABINET_PLAY_PATH, VENUES, assignVenueWorks, placeUrl, standWorks, venueOf } from '../src/street/layout.ts';

const works = JSON.parse(await readFile('src/data/works.json', 'utf8'));
// 거리용 부분 글꼴(src/street/fonts, #102)에 빠진 글자: 작품 데이터의 글자가 빠졌으면 멈추고(간판에 그려진다), 소스의 글자는 알린다
{
  const have = new Set((await readFile('src/street/fonts/chars.txt', 'utf8')).trim());
  const lack = (set) => [...set].filter((c) => !have.has(c) && c.trim()).join('');
  const work = lack(workChars());
  if (work) throw Error(`거리용 부분 글꼴에 작품 글자가 없다: ${work} (node scripts/street-fonts.mjs로 다시 만들어 커밋)`);
  const src = lack(streetChars());
  if (src) console.warn(`거리용 부분 글꼴에 없는 글자(소스): ${src} — node scripts/street-fonts.mjs로 다시 만들면 한 장에 담긴다`);
}
// 첫 풍경은 opening.css가 HTML 안에 들어 있다. 나머지 스타일은 풍경 뒤에 두어
// 첫 페인트를 막지 않으면서 모듈 실행 전에는 원래 순서대로 적용한다.
function afterFirstView(html) {
  const styles = /<link\b[^>]*\brel="stylesheet"[^>]*>/g;
  const links = html.match(styles) ?? [];
  return html.replace(styles, '').replace('</body>', () => links.join('\n') + '\n  </body>');
}
const streetTpl = afterFirstView(await readFile('dist/index.html', 'utf8'));
const videoTpl = await readFile('dist/video/index.html', 'utf8');
const escape = (s) =>
  s.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
// 정식 주소의 출처. 미리보기 배포에서도 정식 주소는 서비스 도메인을 가리킨다
const origin = process.env.SITE_ORIGIN || 'https://artstreet.life';
const abs = (path) => new URL(path, origin).href;
const ids = new Set(works.map((work) => work.id));
if (ids.size !== works.length || new Set(works.map((w) => w.slug)).size !== works.length)
  throw Error('중복 작품 ID 또는 slug');
// 입간판에 골라 둔 곡이 그 건물 작품으로 있는지(없으면 던진다)
standWorks('hall', works);
standWorks('bar', works);
// 건물 경로는 최상위 폴더와 겹치면 안 된다
const reserved = new Set(['works', 'video', 'street', 'games', 'covers', 'media', 'assets']);
// 옛 주소(/street?at={id})의 영구 리다이렉트(vercel.json)가 건물 경로와 맞는지
const { redirects } = JSON.parse(await readFile('vercel.json', 'utf8'));
for (const v of VENUES) {
  const here = works.filter((w) => venueOf(w) === v.id);
  if (v.id === 'bar') {
    const { wall, chalk } = assignVenueWorks(v, here);
    if (wall.length > v.posters.length) throw Error(`${v.name} 벽 포스터 자리 초과: 작품/자리 ${wall.length}/${v.posters.length}`);
    if (chalk.length > BAR_CHALK_CAPACITY) throw Error(`${v.name} 칠판 수용량 초과: 작품/자리 ${chalk.length}/${BAR_CHALK_CAPACITY}`);
    const assigned = [...wall, ...chalk].map((w) => w.slug);
    const assignedSet = new Set(assigned);
    if (assigned.length !== here.length || assignedSet.size !== here.length || here.some((w) => !assignedSet.has(w.slug))) {
      throw Error(`${v.name} 벽·칠판 배정 불일치: 전체 ${here.length}곡 중 배정 ${assignedSet.size}곡`);
    }
  } else if (here.length > v.posters.length) {
    throw Error(`${v.name} 포스터 자리 초과: 작품/자리 ${here.length}/${v.posters.length}`);
  }
  if (!/^[a-z0-9-]+$/.test(v.path) || reserved.has(v.path)) throw Error('건물 경로 확인: ' + v.path);
  const legacy = redirects.find((r) => r.source === '/street' && r.has?.some((h) => h.key === 'at' && h.value === v.id));
  if (legacy?.destination !== placeUrl(v)) throw Error('vercel.json 옛 주소 확인: at=' + v.id);
}

for (const work of works) {
  if (
    !/^[a-z0-9-]+$/.test(work.slug) ||
    !['music', 'scene'].includes(work.category) ||
    // 거리 모드의 건물(src/street/layout.ts의 VenueId): 피아노 독주는 88번가 피아노홀, 그 밖의 음악은 12번가 재즈바
    !['hall', 'bar', 'cinema', 'gallery'].includes(work.venue) ||
    work.experienceType !== 'embedded' ||
    (work.originalUrl !== undefined && new URL(work.originalUrl).protocol !== 'https:') ||
    !(work.runtime > 0) ||
    !work.relatedIds.every((id) => ids.has(id))
  )
    throw Error('작품 데이터 확인: ' + work.slug);
  await access('dist' + work.cover);
  // 거리는 표지의 WebP를 쓴다(src/street/world.ts의 streetCover). 표지를 더했으면 node scripts/covers-webp.mjs
  const webp = work.cover.replace(/\.(jpe?g|png)$/i, '.webp');
  await access('dist' + webp).catch(() => {
    throw Error(`거리용 표지 WebP가 없다: ${webp} (node scripts/covers-webp.mjs로 만들어 커밋)`);
  });
}

// 정식 주소만 한 번씩 싣고, 재생 상태와 옛 주소는 검색 목록에서 뺀다.
const pages = new Set();
/** 템플릿의 제목·소개·표지를 바꾸고(준 것만) 정식 주소를 단다 */
function page(tpl, { title, desc, img, url }) {
  if (!url.endsWith('/play')) pages.add(url);
  let html = tpl
    .replace(/\s*<link rel="canonical"[^>]*>/, '')
    .replace(/\s*<meta property="og:url"[^>]*>/, '');
  if (title)
    html = html
      .replace(/<title>.*?<\/title>/, () => '<title>' + escape(title) + '</title>')
      .replace(/(property="og:title"\s+content=")[^"]*/, (_, prefix) => prefix + escape(title));
  if (desc)
    html = html
      .replace(/(name="description"\s+content=")[^"]*/, (_, prefix) => prefix + escape(desc))
      .replace(/(property="og:description"\s+content=")[^"]*/, (_, prefix) => prefix + escape(desc));
  // 공유 미리보기는 절대 주소 이미지만 읽는다
  html = html.replace(/(property="og:image"\s+content=")([^"]*)/, (_, prefix, src) => prefix + escape(abs(img ?? src)));
  return html.replace('</head>', `  <link rel="canonical" href="${escape(url)}" />\n    <meta property="og:url" content="${escape(url)}" />\n  </head>`);
}
async function put(path, html) {
  const dir = 'dist' + (path === '/' ? '' : path);
  await mkdir(dir, { recursive: true });
  await writeFile(dir + '/index.html', html);
}

// ── 거리 ──
const site = streetTpl.match(/<title>(.*?)<\/title>/)[1].split(' · ')[0];
const home = page(streetTpl, { url: abs('/') });
await put('/', home);
// 옛 주소(/street?at=&work=): 배포에서는 vercel.json이 영구 리다이렉트하고, 그 밖에서는 거리가 열려 주소를 고쳐 쓴다
await put('/street', home);
const cabinet = page(streetTpl, { title: `StepChase · ${site}`, desc: '광장 서쪽 오락기에서 하는 3D 계단 추격전.', url: abs(CABINET_PATH) });
await put(CABINET_PATH, cabinet);
await put(CABINET_PLAY_PATH, cabinet);
const newestFirst = [...works].sort((a, b) => b.featuredOrder - a.featuredOrder);
for (const v of VENUES) {
  const here = newestFirst.filter((w) => venueOf(w) === v.id);
  const html = page(streetTpl, {
    title: `${v.name} · ${site}`,
    desc: here.length ? `${v.name}(${v.kind}): ${here.map((w) => w.title).join(', ')}` : undefined,
    img: here[0]?.cover,
    url: abs(placeUrl(v)),
  });
  await put(placeUrl(v), html);
  // 작품이 없는 건물(52번가 카드룸)은 건물 주소에 /play를 붙여 들어간다
  if (v.game) await put(placeUrl(v, null, true), html);
}
for (const work of works) {
  const v = VENUES.find((x) => x.id === venueOf(work));
  for (const inside of [false, true]) {
    const html = page(streetTpl, {
      title: `${work.title}${inside ? ' 감상' : ''} · ${v.name} · ${site}`,
      desc: work.description,
      img: work.cover,
      // 감상 주소도 정식 주소는 작품 주소 하나로
      url: abs(placeUrl(null, work.slug)),
    });
    await put(placeUrl(null, work.slug, inside), html);
  }
}

// ── 비디오 가게 ──
// 가게 입구만 선반·TV 스타일을 같이 보낸다. 공용 글꼴과 각 작품 주소의 스타일은
// 브라우저가 재사용할 수 있게 외부 파일로 둔다. 파일명이 바뀌면 원래 HTML을 쓴다.
async function firstShop(html) {
  const sheet = html.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="(\/assets\/video-[\w-]+\.css)"[^>]*>/);
  if (!sheet) return html;
  const css = await readFile('dist' + sheet[1], 'utf8');
  return afterFirstView(html.replace(sheet[0], () => `<style>${css}</style>`));
}

// TV 첫 화면에 쓸 표지는 선반을 그리기 전부터 받는다. 검색·정렬·테이프를 지정한 주소는
// 선반이 결과를 고를 때까지 기다리고, 바로 재생하는 주소에서는 표지를 미리 받지 않는다.
function previewPage(work) {
  const cover = work.cover.replace(/\.(jpe?g|png)$/i, '.webp');
  return videoTpl.replace('</title>', () => `</title>
    <script data-preview="${escape(cover)}">
      if (!location.search) {
        const preview = new Image();
        preview.fetchPriority = 'high';
        preview.src = document.currentScript.dataset.preview;
      }
    </script>`);
}
// 첫 칸은 음악, 각 칸에서는 진열순이다(src/room/shelf.ts).
const ordered = [...works].sort((a, b) => a.featuredOrder - b.featuredOrder);
const firstTape = ordered.find(w => w.category === 'music') ?? ordered[0];
// 딥링크를 열 때도 데크가 켜지기 전에 TV가 최종 위치에 있어야 한다.
const playTpl = videoTpl.replace('id="room" data-mode="room"', 'id="room" data-mode="play"');
await put('/video', page(await firstShop(previewPage(firstTape)), { url: abs('/video') }));
for (const work of works) {
  for (const [suffix, label] of [
    ['', ''],
    ['/play', ' 감상'],
  ]) {
    const path = '/video/works/' + work.slug + suffix;
    await put(
      path,
      page(suffix ? playTpl : previewPage(work), { title: work.title + label + ' · 오늘의 장면과 오늘의 무대', desc: work.description, img: work.cover, url: abs(path) }),
    );
  }
}

const links = [...pages].map(url => `  <url><loc>${escape(url)}</loc></url>`).join('\n');
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${links}
</urlset>
`);
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);

// 비교 화면은 프리뷰에만 싣는다. 측정 코드와 검수 기록은 저장소에 둔다.
if (process.env.VERCEL_ENV === 'preview') {
  await cp('docs/night-tour', 'dist/tour', {
    recursive: true,
    filter: src => src === 'docs/night-tour' || /(?:index\.html|\.webp)$/.test(src),
  });
}
