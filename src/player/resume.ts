// 이어 보기와 장면 시각 링크(?t=, #123).
// 감상하던 자리는 이 브라우저에만 작품마다 적는다(대여 카드처럼 방문자 한 사람의 편의 기록).
// 시작 15초 안이나 끝 10초 안은 적지 않고, 이미 적힌 자리는 지운다(처음부터 다시 봐도 잃을 것이 적고, 끝까지 본 셈이다).
// 저장소를 읽거나 쓰지 못하면 아무것도 적지 않고 감상은 처음부터 한다.
const KEY = 'ss-resume';
/** 이보다 앞이면 이어 볼 자리로 적지 않는다(초) */
export const RESUME_HEAD = 15;
/** 끝에서 이만큼 안이면 이어 볼 자리로 적지 않는다(초) */
export const RESUME_TAIL = 10;

type Book = Record<string, number>;

function read(): Book {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Book) : {};
  } catch {
    return {};
  }
}
function write(book: Book) {
  try {
    if (Object.keys(book).length) localStorage.setItem(KEY, JSON.stringify(book));
    else localStorage.removeItem(KEY);
  } catch {
    /* 적지 못해도 감상에는 영향이 없다 */
  }
}

/** 이어 볼 자리로 적을 만한 시각인가: 시작 15초 뒤, 끝 10초 앞 */
export function resumable(t: number, duration: number) {
  return Number.isFinite(t) && Number.isFinite(duration) && t >= RESUME_HEAD && t <= duration - RESUME_TAIL;
}

/** 적어 둔 자리(초). 없거나 저장소를 읽지 못하면 null. 작품 길이를 주면 그 길이에서 이어 볼 만한 자리만 */
export function resumeAt(slug: string, duration?: number): number | null {
  const t = read()[slug];
  if (typeof t !== 'number' || !Number.isFinite(t)) return null;
  if (duration === undefined ? t < RESUME_HEAD : !resumable(t, duration)) return null;
  return t;
}

/** 프로그램을 열 때 저장소를 한 번만 읽고, 목록에 남아 있는 작품의 유효한 자리만 꺼낸다. */
export function resumePositions(works: readonly { slug: string; runtime: number }[]) {
  const book = read();
  const positions = new Map<string, number>();
  for (const w of works) {
    const t = book[w.slug];
    if (resumable(t, w.runtime)) positions.set(w.slug, t);
  }
  return positions;
}

/** 지금 자리를 적는다. 시작 15초 안이나 끝 10초 안이면 적어 둔 자리를 지운다 */
export function saveResume(slug: string, t: number, duration: number) {
  const book = read();
  if (resumable(t, duration)) {
    const v = Math.round(t * 10) / 10;
    if (book[slug] === v) return;
    book[slug] = v;
  } else {
    if (!(slug in book)) return;
    delete book[slug];
  }
  write(book);
}

/** 끝까지 보면 적어 둔 자리를 지운다 */
export function clearResume(slug: string) {
  const book = read();
  if (!(slug in book)) return;
  delete book[slug];
  write(book);
}

/**
 * 주소의 장면 시각(?t=)을 초로 읽는다: 95, 95.5, 95s, 1m35s, 1h2m3s.
 * 비었거나 음수이거나 숫자가 아니면 NaN(부르는 쪽이 처음부터 재생한다)
 */
export function parseSceneTime(raw: string | null | undefined): number {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return NaN;
  if (/^\d+(\.\d+)?s?$/.test(s)) return parseFloat(s);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/.exec(s);
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** 링크의 장면 시각을 작품 길이에 맞춰 쓴다: 0 이상이고 작품 길이보다 앞이면 그 시각, 아니면 처음(0) */
export function sceneStart(t: number, duration: number) {
  return Number.isFinite(t) && t >= 0 && Number.isFinite(duration) && t < duration ? t : 0;
}
