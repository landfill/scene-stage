// 보관 묶음(integration/sources)에서 감상에 필요한 녹음만 꺼내 public/media에 둔다.
// 원본 녹음은 저장소에 한 벌(묶음 안)만 두고, 게시 폴더에는 빌드 때 복사한다.
import { execFileSync } from 'node:child_process';
import { mkdir, stat, rename, rm, utimes } from 'node:fs/promises';

const items = [
  {
    archive: 'integration/sources/after-the-last-word.tar.gz',
    member: 'after-the-last-word/audio/after-the-last-word.mp3',
    out: 'public/media/after-the-last-word.mp3',
  },
];
await mkdir('public/media', { recursive: true });
for (const { archive, member, out } of items) {
  const a = await stat(archive);
  const o = await stat(out).catch(() => null);
  if (o && o.mtimeMs >= a.mtimeMs && o.size > 0) continue;
  const tmp = 'public/media/.extract';
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', tmp, member]);
  await rename(tmp + '/' + member, out);
  await utimes(out, new Date(), new Date());
  await rm(tmp, { recursive: true, force: true });
  console.log('media:', out);
}
