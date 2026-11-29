// 대여 카드: 이 브라우저에서 끝까지 본 날짜를 테이프마다 기록한다.
// 방문자 한 사람의 편의 기록이라 브라우저 저장소에만 두고, 읽지 못하면 빈 카드로 보여 준다.
const KEY = 'ss-rental';
type Card = Record<string, string[]>;

function read(): Card {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
export function stamps(slug: string): string[] {
  const list = read()[slug];
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string').slice(-12) : [];
}
export function stamp(slug: string, date = new Date()) {
  const iso = date.toISOString().slice(0, 10);
  const card = read();
  card[slug] = [...stamps(slug), iso].slice(-12);
  try {
    localStorage.setItem(KEY, JSON.stringify(card));
  } catch {
    /* 저장하지 못해도 감상에는 영향이 없다 */
  }
  return iso;
}
/** 카드에 찍히는 짧은 날짜 표기: 11.29 */
export const stampText = (iso: string) => iso.slice(5).replace('-', '.');
