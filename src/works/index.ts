import type { Mount } from '../player/types';

// 작품 slug → 감상 모듈. 작품마다 별도 청크로 나뉘어 감상할 때만 내려받는다.
const loaders: Record<string, () => Promise<{ mount: Mount }>> = {
  'kenny-g': () => import('./kenny-g/index.js'),
  'love-affair': () => import('./love-affair/index'),
  'claude-artifact': () => import('./after-the-last-word/index'),
  '1917': () => import('./1917/index'),
  'small-hours': () => import('./small-hours/index'),
  'ai-popup-book': () => import('./ai-popup-book/index'),
  whitney: () => import('./whitney/index'),
  'parting-stone': () => import('./parting-stone/index'),
  'christmas-trio': () => import('./christmas-trio/index'),
  // 피아노 독주회: 한 모듈이 곡마다 빛과 연주자를 바꿔 연주한다
  'window-light': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('window-light') })),
  'sunlight-in-the-fold': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('sunlight-in-the-fold') })),
  'la-lampe': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('la-lampe') })),
  'evening-chorale': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('evening-chorale') })),
  'slow-afternoon-waltz': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('slow-afternoon-waltz') })),
  'la-rue-des-souvenirs': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('la-rue-des-souvenirs') })),
  'after-the-rain-corridor': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('after-the-rain-corridor') })),
  'valse-en-re-mineur': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('valse-en-re-mineur') })),
  'christmas-for-three': () => import('./piano-recital/index').then((m) => ({ mount: m.recital('christmas-for-three') })),
};
const cache = new Map<string, Promise<{ mount: Mount }>>();
const loaded = new Map<string, { mount: Mount }>();
/** 이미 받아 둔 모듈은 동기적으로 꺼낸다(사용자 제스처 안에서 바로 화면에 올리기 위해). */
export const peekWork = (slug: string) => loaded.get(slug);
export const hasPlayer = (slug: string) => slug in loaders;
export function loadWork(slug: string) {
  let p = cache.get(slug);
  if (!p) {
    p = loaders[slug]();
    p.then((m) => loaded.set(slug, m));
    p.catch(() => cache.delete(slug));
    cache.set(slug, p);
  }
  return p;
}
