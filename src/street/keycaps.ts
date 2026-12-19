export const caps = [
  { id: 'felipe', name: '펠리페', color: '#256af9' },
  { id: 'todd', name: '토드', color: '#abde18' },
  { id: 'alfred', name: '알프레드', color: '#ffca17' },
  { id: 'jojo', name: '조조', color: '#ff459b' },
] as const;

// 네 가지를 한 번씩 만나는 한 묶음. 다 모으면 다음 묶음을 새 순서로 시작한다.
export function drawCap(counts: number[], random = Math.random) {
  const fewest = Math.min(...counts);
  const left = counts.flatMap((count, i) => count === fewest ? [i] : []);
  return left[Math.floor(random() * left.length)];
}

// Only the small front views are used on the street. The album loads the
// detailed renders for the selected keyring on demand.
export function charmUrl(cap: typeof caps[number], view: 'small' | 'front' | 'angle' | 'preview' = 'small') {
  return `/street/dots/${cap.id}-${view}.webp`;
}
