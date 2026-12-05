// 작품별 정적 HTML: 공유 제목·소개·표지를 첫 응답에 담는다 (/works/{slug}, /works/{slug}/play)
import { readFile, mkdir, writeFile, access } from 'node:fs/promises';

const works = JSON.parse(await readFile('src/data/works.json', 'utf8'));
const template = await readFile('dist/index.html', 'utf8');
const escape = (s) =>
  s.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
const origin = process.env.SITE_ORIGIN;
const ids = new Set(works.map((work) => work.id));
if (ids.size !== works.length || new Set(works.map((w) => w.slug)).size !== works.length)
  throw Error('중복 작품 ID 또는 slug');

for (const work of works) {
  if (
    !/^[a-z0-9-]+$/.test(work.slug) ||
    !['music', 'scene'].includes(work.category) ||
    // 거리 모드의 건물(src/street/layout.ts의 VenueId): 피아노 독주는 고치홀, 그 밖의 음악은 와인딩 룸
    !['hall', 'bar', 'cinema', 'gallery'].includes(work.venue) ||
    work.experienceType !== 'embedded' ||
    new URL(work.originalUrl).protocol !== 'https:' ||
    !(work.runtime > 0) ||
    !work.relatedIds.every((id) => ids.has(id))
  )
    throw Error('작품 데이터 확인: ' + work.slug);
  await access('dist' + work.cover);
  for (const [suffix, label] of [
    ['', ''],
    ['/play', ' 감상'],
  ]) {
    const dir = 'dist/works/' + work.slug + suffix;
    await mkdir(dir, { recursive: true });
    const title = escape(work.title + label + ' · 오늘의 장면과 오늘의 무대');
    const desc = escape(work.description);
    const img = escape(origin ? new URL(work.cover, origin).href : work.cover);
    const html = template
      .replace(/<title>.*?<\/title>/, () => '<title>' + title + '</title>')
      .replace(/(name="description"\s+content=")[^"]*/, (_, prefix) => prefix + desc)
      .replace(/(property="og:title"\s+content=")[^"]*/, (_, prefix) => prefix + title)
      .replace(/(property="og:description"\s+content=")[^"]*/, (_, prefix) => prefix + desc)
      .replace(/(property="og:image"\s+content=")[^"]*/, (_, prefix) => prefix + img);
    await writeFile(dir + '/index.html', html);
  }
}
