import { caps, drawCap } from './keycaps';

export const collectionKey = 'ss-dots-v1';

// 거리의 시계와 같은 현지 날짜를 쓴다. 서머타임에는 하루가 24시간이 아닐 수 있다.
export function localDay(date = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0');
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
}

type Entry = { count: number; first: string };
type Collection = { items: Entry[]; lastDay: string; latest: number };
type Store = 'localStorage' | 'sessionStorage';

function day(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}
function read(store: Store): Collection | null {
  try {
    const saved = JSON.parse(window[store].getItem(collectionKey) || 'null');
    if (!saved) return null;
    // 이전 미리보기에는 캐릭터별 수량만 있다. 알 수 없는 획득일은 비워 둔다.
    const items = caps.map(({ id }) => ({
      count: Number.isSafeInteger(saved[id]) && saved[id] > 0 ? saved[id] : 0,
      first: day(saved.first?.[id]),
    }));
    const latest = caps.findIndex((c, i) => c.id === saved.latest && items[i].count > 0);
    return { items, latest, lastDay: latest >= 0 ? day(saved.lastDay) : '' };
  } catch { return null; }
}

let temporary: Collection | null = null;
export function collection() {
  const saved = read('localStorage');
  // 저장 공간이 부족하면 같은 탭의 새로고침까지, 두 저장소가 모두 막히면 방문 중에만 유지한다.
  const fallback = temporary ?? read('sessionStorage');
  if (fallback && (!saved || fallback.lastDay > saved.lastDay)) {
    return { ...fallback, persistent: false };
  }
  return {
    ...(saved ?? { items: caps.map(() => ({ count: 0, first: '' })), latest: -1, lastDay: '' }),
    persistent: true,
  };
}

function save(next: Collection) {
  const data = JSON.stringify({
    ...Object.fromEntries(caps.map(({ id }, i) => [id, next.items[i].count])),
    first: Object.fromEntries(caps.map(({ id }, i) => [id, next.items[i].first])),
    lastDay: next.lastDay,
    latest: caps[next.latest].id,
  });
  for (const store of ['localStorage', 'sessionStorage'] as const) {
    try {
      window[store].setItem(collectionKey, data);
      temporary = null;
      return;
    } catch { /* 다음 저장소를 시도한다. */ }
  }
  temporary = next;
}

// 버튼 상태와 별개로 저장 직전에 다시 확인한다. 여러 탭에서 동시에 누르면 먼저 들어온 한 번만 기록한다.
export async function drawToday() {
  const claim = () => {
    const today = localDay();
    const { items, lastDay } = collection();
    if (lastDay >= today) return null;
    const latest = drawCap(items.map(item => item.count));
    if (!items[latest].count) items[latest].first = today;
    items[latest].count++;
    save({ items, latest, lastDay: today });
    return latest;
  };
  try {
    if (navigator.locks) return await navigator.locks.request(collectionKey, claim);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
  }
  return claim();
}
