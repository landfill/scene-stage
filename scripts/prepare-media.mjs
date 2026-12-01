// 보관 묶음(integration/sources)에서 감상에 필요한 녹음만 꺼내 public/media에 둔다.
// 원본 녹음은 저장소에 한 벌(묶음 안)만 두고, 게시 폴더에는 빌드 때 복사한다.
import { execFileSync } from 'node:child_process';
import { mkdir, stat, rename, rm, utimes, readFile, writeFile } from 'node:fs/promises';

const items = [
  {
    archive: 'integration/sources/after-the-last-word.tar.gz',
    member: 'after-the-last-word/audio/after-the-last-word.mp3',
    out: 'public/media/after-the-last-word.mp3',
  },
  // Small Hours는 녹음이 원본 HTML 안에 data URI로 들어 있다. HTML을 꺼내 녹음만 풀어 쓴다.
  {
    archive: 'integration/sources/small-hours.tar.gz',
    member: 'small-hours/index.html',
    out: 'public/media/small-hours.mp3',
    dataUri: 'audio/mpeg',
  },
  // 이별하는 돌은 피아노 한 곡과 행마다 녹음한 낭송(audio/m/NN.mp3)을 폴더째 꺼낸다.
  {
    archive: 'integration/sources/parting-stone.tar.gz',
    member: 'parting-stone/audio',
    out: 'public/media/parting-stone',
  },
  // 피아노 독주회 네 곡은 녹음이 없다. Clairkeys가 쓰는 Salamander 그랜드 피아노 표본(단삼도 간격 30개)으로 음표를 그 자리에서 연주한다.
  {
    archive: 'integration/sources/clairkeys-piano.tar.gz',
    member: 'clairkeys-piano/samples',
    out: 'public/media/piano',
  },
];
await mkdir('public/media', { recursive: true });
for (const { archive, member, out, dataUri } of items) {
  const a = await stat(archive);
  const o = await stat(out).catch(() => null);
  if (o && o.mtimeMs >= a.mtimeMs && o.size > 0) continue;
  await rm(out, { recursive: true, force: true });
  const tmp = 'public/media/.extract';
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', tmp, member]);
  if (dataUri) {
    const html = await readFile(tmp + '/' + member, 'utf8');
    const head = `data:${dataUri};base64,`;
    const at = html.indexOf(head);
    if (at < 0) throw Error(`${member}: ${dataUri} 녹음을 찾지 못했습니다`);
    const end = html.indexOf('"', at);
    await writeFile(out, Buffer.from(html.slice(at + head.length, end), 'base64'));
  } else await rename(tmp + '/' + member, out);
  await utimes(out, new Date(), new Date());
  await rm(tmp, { recursive: true, force: true });
  console.log('media:', out);
}
