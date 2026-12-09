// 대여 카드: 이 브라우저에서 끝까지 본 날짜를 테이프마다 기록한다.
// 방문자 한 사람의 편의 기록이라 브라우저 저장소에만 두고, 읽지 못하면 빈 카드로 보여 준다.
const KEY = 'ss-rental';
type Card = Record<string, string[]>;

function read(): Card {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Card) : {};
  } catch {
    return {};
  }
}
/** YYYY-MM-DD 형식과 실제 달력 날짜(윤년·월별 말일 포함)를 함께 검증한다 */
function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]),
    month = Number(m[2]),
    day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(year, month - 1, day);
  check.setFullYear(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
  return { year, month, day };
}
/** 기기의 현지 달력 날짜를 YYYY-MM-DD로 만든다 */
function localIso(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function validStamps(list: unknown): string[] {
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && parseIsoDate(x) !== null).slice(-12) : [];
}
export function stamps(slug: string): string[] {
  return validStamps(read()[slug]);
}
export function stamp(slug: string, date = new Date()) {
  const iso = localIso(date);
  const card = read();
  card[slug] = [...validStamps(card[slug]), iso].slice(-12);
  try {
    localStorage.setItem(KEY, JSON.stringify(card));
  } catch {
    /* 저장하지 못해도 감상에는 영향이 없다 */
  }
  return iso;
}
/** 작품마다 마지막으로 끝까지 본 날짜(ISO YYYY-MM-DD). 저장소를 읽지 못하면 빈 Map */
export function watchedMap(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [slug, list] of Object.entries(read())) {
    const valid = validStamps(list);
    if (valid.length) out.set(slug, valid[valid.length - 1]);
  }
  return out;
}
/** 이 작품을 마지막으로 끝까지 본 날짜(없거나 저장소를 못 읽으면 null) */
export function lastStamp(slug: string): string | null {
  const list = stamps(slug);
  return list.length ? list[list.length - 1] : null;
}
/** 카드에 찍히는 짧은 날짜 표기: 11.29 */
export const stampText = (iso: string) => iso.slice(5).replace('-', '.');
/** 스크린리더·작품 설명용 날짜 표기: '12월 8일에 봄' */
export function watchedText(iso: string): string {
  const d = parseIsoDate(iso);
  return d ? `${d.month}월 ${d.day}일에 봄` : '끝까지 봄';
}
