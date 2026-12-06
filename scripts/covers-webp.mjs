// 거리용 작품 표지(WebP)를 만든다: public/covers/{이름}.jpg 옆에 같은 이름의 .webp(#99).
// 거리는 포스터·입간판·기획전 배너에 이 WebP를 쓰고, 비디오 가게와 공유 그림(og:image)은 원본 JPG를 그대로 쓴다.
// 배포 빌드에는 cwebp가 없어서, 표지를 더하거나 바꾸면 이 스크립트를 로컬에서 돌려 WebP를 함께 커밋한다.
// 빠진 WebP는 빌드 검사(scripts/detail-pages.mjs)가 잡는다.
//   node scripts/covers-webp.mjs          # 없거나 원본보다 오래된 것만
//   node scripts/covers-webp.mjs --all    # 모두 다시
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';

const all = process.argv.includes('--all');
const works = JSON.parse(await readFile('src/data/works.json', 'utf8'));
const webpOf = (cover) => cover.replace(/\.(jpe?g|png)$/i, '.webp');
let made = 0;
for (const { cover } of works) {
  const src = 'public' + cover,
    out = 'public' + webpOf(cover);
  if (out === src) continue;
  const [s, o] = await Promise.all([stat(src), stat(out).catch(() => null)]);
  if (!all && o && o.mtimeMs >= s.mtimeMs) continue;
  // 품질 80, 느린 압축(-m 6), 선명한 색 변환(-sharp_yuv): 원본 크기 그대로 두고 용량만 줄인다
  execFileSync('cwebp', ['-quiet', '-q', '80', '-m', '6', '-sharp_yuv', '-metadata', 'none', src, '-o', out]);
  const n = (await stat(out)).size;
  console.log(`${out}  ${Math.round(s.size / 1024)}KB → ${Math.round(n / 1024)}KB`);
  made++;
}
console.log(made ? `${made}장 만들었다` : '바꿀 것이 없다');
