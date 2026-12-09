import type { Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { VENUES, particle, placeUrl, venueById, venueOf, yawToward, type Venue, type VenueId } from './layout';

type Kind = 'guide' | 'recommendation';
export type SpeechPreviewKind = Kind | 'cards';
export type Speaker = SpeechPreviewKind | 'walker';
export interface SpeechLine {
  kind: Kind | 'cards';
  before: string;
  name?: string;
  after?: string;
  venue?: Venue;
  work?: Work;
  weight: number;
}

const directions: Record<VenueId, string> = {
  hall: '광장 북쪽 끝',
  bar: '광장 서쪽 앞마당',
  cinema: '들머리 오른쪽',
  gallery: '들머리 왼쪽',
  cafe: '광장 동쪽 화단 끝',
};

type LinePart = { before: string; after: string };
type WorkLineBuilder = (venue: Venue, title: string) => LinePart;

const guideBuilders: Record<VenueId, ((venue: Venue, dir: string) => LinePart)[]> = {
  hall: [
    () => ({ before: '오늘 저녁엔 ', after: '에서 귀 좀 호강시켜 보세요.' }),
    (_, dir) => ({ before: '피아노 소리에 쉬어 가려면 ', after: ` 어때요? ${dir}이에요.` }),
  ],
  bar: [
    (venue) => {
      const subject = particle(venue.name, 'subject');
      return { before: '오늘 밤 분위기 잡으려면 ', after: subject ? `${subject} 제격이에요.` : ' 어때요?' };
    },
    (_, dir) => ({ before: '밤이 좀 심심하다 싶으면 ', after: ` 들러 보세요. ${dir}이에요.` }),
  ],
  cinema: [
    () => ({ before: '오늘도 괜찮은 작품 걸렸대요. ', after: ' 상영표 보고 가세요.' }),
    (_, dir) => ({ before: '불 꺼지기 전에 ', after: ` 자리 잡으세요. ${dir}이에요.` }),
  ],
  gallery: [
    () => ({ before: '눈과 마음이 쉴 곳이 필요하면 ', after: ' 들어가 보세요. 시간 가는 줄 몰라요.' }),
    (_, dir) => ({ before: '잠시 걸음을 늦추고 싶다면 ', after: ` 들러 보세요. ${dir}이에요.` }),
  ],
  cafe: [
    () => ({ before: '', after: '에서 한몫 땡겨 보실래요? 저는 어제 다 잃었지만.' }),
    (venue, dir) => {
      const topic = particle(venue.name, 'topic');
      return { before: '오늘 운 좀 믿어 보실래요? ', after: topic ? `${topic} ${dir}이에요.` : `, ${dir}이에요.` };
    },
  ],
};

const workBuilders: Record<Exclude<VenueId, 'cafe'>, WorkLineBuilder[]> = {
  hall: [
    (venue, title) => {
      const object = particle(title, 'object');
      return {
        before: `${venue.name}에서 `,
        after: object ? `${object} 들어 보세요. 하루 피로가 싹 풀려요.` : ' 한 곡 들어 보세요. 하루 피로가 싹 풀려요.',
      };
    },
    (venue, title) => {
      const topic = particle(title, 'topic');
      return topic
        ? { before: '', after: `${topic} ${venue.name}에서 들어야 제맛이에요.` }
        : { before: `${venue.name}, `, after: ' 한 곡이면 마음이 차분해져요.' };
    },
  ],
  bar: [
    (venue, title) => {
      const subject = particle(title, 'subject');
      return { before: `${venue.name}, `, after: `${subject ?? ''} 나올 때쯤 들어가면 딱이에요.` };
    },
    (venue, title) => {
      const object = particle(title, 'object');
      return object
        ? { before: `${venue.name}에서 `, after: `${object} 틀어 놓으면 발길이 안 떨어져요.` }
        : { before: `${venue.name}, `, after: ' 흐르는 밤엔 그냥 지나치기 아쉽죠.' };
    },
  ],
  cinema: [
    (venue, title) => {
      const object = particle(title, 'object');
      return object
        ? { before: `${venue.name}에서 지금 `, after: `${object} 상영 중이래요. 팝콘은 각자.` }
        : { before: `${venue.name}, 지금 `, after: ' 상영 중이래요. 팝콘은 각자.' };
    },
    (venue, title) => {
      const subject = particle(title, 'subject');
      return { before: `지금 ${venue.name}에 `, after: `${subject ?? ''} 걸렸대요. 막 내리기 전에 보고 가세요.` };
    },
  ],
  gallery: [
    (venue, title) => {
      const subject = particle(title, 'subject');
      return { before: `${venue.name}에 `, after: `${subject ?? ''} 걸렸던데, 한참 서 있게 되더라고요.` };
    },
    (venue, title) => {
      const object = particle(title, 'object');
      return object
        ? { before: `${venue.name}에서 `, after: `${object} 보고 나면 여운이 꽤 오래 남아요.` }
        : { before: `${venue.name}, `, after: ' 앞에 서면 여운이 꽤 오래 남아요.' };
    },
  ],
};

export const CARD_LINE: SpeechLine = { kind: 'cards', before: '…거기서 콜만 안 했어도.', weight: 1 };

export function speechLines(works: Work[], displayed: Set<string>, featured: Set<string>): SpeechLine[] {
  const guides = VENUES.flatMap((venue) => {
    const dir = directions[venue.id];
    return guideBuilders[venue.id].map((build): SpeechLine => ({
      kind: 'guide',
      ...build(venue, dir),
      name: venue.name,
      venue,
      weight: 1,
    }));
  });
  const venueCounts = new Map<VenueId, number>();
  const recommendations: SpeechLine[] = [];
  for (const work of works) {
    const venueId = venueOf(work);
    const rank = venueCounts.get(venueId) ?? 0;
    venueCounts.set(venueId, rank + 1);
    if (!displayed.has(work.slug) || venueId === 'cafe') continue;
    const venue = venueById(venueId)!;
    const templates = workBuilders[venueId];
    const part = templates[rank % templates.length](venue, work.title);
    recommendations.push({
      kind: 'recommendation',
      ...part,
      name: `〈${work.title}〉`,
      venue,
      work,
      weight: featured.has(work.slug) ? 4 : 1,
    });
  }
  const cardRoom = VENUES.find((venue) => venue.game === 'holdem');
  if (cardRoom) {
    recommendations.push({
      kind: 'recommendation',
      before: `${cardRoom.name} `,
      name: `〈${HOLDEM.title}〉`,
      after: '에 앉아 보실래요? 한 판만 이겨도 본전이에요.',
      venue: cardRoom,
      weight: 1,
    });
  }
  return [...guides, ...recommendations];
}

/** 보행자가 작품 추천 대신 장소 권유(안내)를 고르는 비중 */
const GUIDE_RATIO = 0.3;

export function pickSpeech(lines: SpeechLine[], kind: Speaker, heard: Set<SpeechLine>, random = Math.random): SpeechLine | undefined {
  if (kind === 'cards') return heard.has(CARD_LINE) ? undefined : CARD_LINE;
  // 보행자는 작품 추천을 더 자주(7:3) 고른다. 다 들은 종류는 남은 쪽으로 넘긴다.
  if (kind === 'walker') {
    const first = random() < GUIDE_RATIO ? 'guide' : 'recommendation';
    return pickSpeech(lines, first, heard, random) ?? pickSpeech(lines, first === 'guide' ? 'recommendation' : 'guide', heard, random);
  }
  const available = lines.filter((line) => line.kind === kind && !heard.has(line));
  let roll = random() * available.reduce((sum, line) => sum + line.weight, 0);
  return available.find((line) => (roll -= line.weight) < 0);
}

// 이미 거리에 있는 두 사람을 바라보는 검수용 시작 자리.
export const SPEECH_STAYS = {
  guide: { x: -7.47, z: -2.32 },
  recommendation: { x: -3.1, z: -6.7 },
};
export function speechPreview(kind: SpeechPreviewKind) {
  if (kind === 'cards') return { x: 12.55, z: -10.16, yaw: yawToward(2.63, -3.61), pitch: -0.18 };
  const p = kind === 'guide' ? { x: -10.3, z: -2.35 } : { x: -5.6, z: -4.4 };
  const speaker = SPEECH_STAYS[kind];
  return { ...p, yaw: yawToward(speaker.x - p.x, speaker.z - p.z), pitch: -0.04 };
}

export interface SpeechPoint {
  x: number;
  y: number;
  /** 머리가 화면 안에 있고 가리는 것이 없다. 아니면 x·y는 화면 가장자리나 가려진 머리 자리다. */
  seen: boolean;
}
export interface SpeechVisitor {
  id: number;
  kind: Speaker;
  distance: number;
  /** 카메라 뒤에 있으면 null */
  point: () => SpeechPoint | null;
}

/** 이 거리 안에서 말을 걸고, 말하는 동안은 더 먼 거리까지 이어 간다. */
export const SPEECH_DISTANCE = 4.6;
export const SPEECH_KEEP_DISTANCE = 7;
/** 사람이 멀어지거나 가려져도 말풍선이 떠 있는 최소 시간과, 잠깐 가려졌을 때 기다리는 시간 */
const HOLD = 3;
const LOST = 1;
const FADE = 0.5;
const PAUSE = 12;

/** 글자 수에 따라 6~10초. 띄어쓰기는 세지 않는다. */
export function speechSeconds(text: string) {
  const letters = [...text.replace(/\s/g, '')].length;
  return Math.min(10, Math.max(6, 3 + letters * 0.14));
}

interface Active {
  id: number;
  start: number;
  until: number;
  /** 사람을 놓친 때(멀어짐·가려짐·화면 밖) */
  lost: number | null;
  /** 사라지기 시작한 때 */
  leaving: number | null;
}

export class StreetSpeech {
  private heard = new Set<SpeechLine>();
  private spoken = new Set<number>();
  private active: Active | null = null;
  private next = 0;
  private w = 0;
  private h = 0;
  private measuredWidth = 0;

  constructor(
    private bubble: HTMLElement,
    private live: HTMLElement,
    private lines: SpeechLine[],
    private preview: SpeechPreviewKind | null,
    private options: () => string,
    private reduced: () => boolean = () => false,
  ) {}

  /** 지금 말하고 있는 사람(사라지는 중이면 없음). 걷던 사람은 이 동안 멈춰 선다. */
  get speaker() {
    return this.active && this.active.leaving === null ? this.active.id : null;
  }

  clear(now: number) {
    if (!this.active) return;
    this.active = null;
    this.next = now + PAUSE;
    this.bubble.hidden = true;
    delete this.bubble.dataset.leaving;
    this.live.textContent = '';
  }

  update(now: number, visitors: () => SpeechVisitor[]) {
    if (!this.active && now < this.next) return;
    const nearby = visitors();
    if (this.active) {
      const active = this.active;
      const visitor = nearby.find((item) => item.id === active.id);
      const point = visitor && visitor.distance <= SPEECH_KEEP_DISTANCE ? visitor.point() : null;
      if (point) this.place(point);
      const reading = this.bubble.matches(':hover, :focus-within');
      if (active.leaving !== null) {
        // 사라지는 중에 손을 올리면 다시 붙잡는다
        if (reading) this.stay(active);
        else if (now - active.leaving >= FADE) this.clear(now);
        return;
      }
      if (point?.seen) active.lost = null;
      else active.lost ??= now;
      const gone = active.lost !== null && now - active.start >= HOLD && now - active.lost >= LOST;
      if (!reading && (gone || now >= active.until)) this.leave(now, active);
      return;
    }

    const candidates = nearby.filter((item) =>
      item.distance <= SPEECH_DISTANCE && !this.spoken.has(item.id) && (!this.preview || item.kind === this.preview),
    ).sort((a, b) => a.distance - b.distance);
    for (const visitor of candidates) {
      const point = visitor.point();
      if (!point?.seen) continue;
      const line = this.preview === 'guide'
        ? this.lines.find((item) => item.kind === 'guide' && item.venue?.id === 'bar' && !this.heard.has(item))
        : this.preview === 'recommendation'
          ? this.lines.filter((item) => item.venue?.id === 'hall' && item.work && !this.heard.has(item))
            .sort((a, b) => b.work!.featuredOrder - a.work!.featuredOrder)[0]
          : pickSpeech(this.lines, visitor.kind, this.heard);
      if (!line) continue;
      this.spoken.add(visitor.id);
      this.heard.add(line);
      const text = this.show(line, point);
      this.active = { id: visitor.id, start: now, until: now + speechSeconds(text), lost: null, leaving: null };
      return;
    }
  }

  private leave(now: number, active: Active) {
    if (this.reduced()) return this.clear(now);
    active.leaving = now;
    this.bubble.dataset.leaving = '';
  }

  private stay(active: Active) {
    active.leaving = null;
    active.lost = null;
    delete this.bubble.dataset.leaving;
  }

  private show(line: SpeechLine, point: SpeechPoint) {
    const text = this.bubble.firstElementChild!;
    text.replaceChildren(line.before);
    if (line.venue && line.name) {
      const link = document.createElement('a');
      link.href = placeUrl(line.venue, line.work?.slug) + this.options();
      link.dataset.go = line.venue.id;
      if (line.work) link.dataset.work = line.work.slug;
      link.textContent = line.name;
      text.append(link, line.after ?? '');
    }
    this.bubble.dataset.kind = line.kind;
    delete this.bubble.dataset.leaving;
    this.bubble.hidden = false;
    this.measuredWidth = 0;
    this.place(point);
    this.live.textContent = text.textContent;
    return text.textContent ?? '';
  }

  private place(point: SpeechPoint) {
    const W = innerWidth;
    if (W !== this.measuredWidth) {
      this.w = this.bubble.offsetWidth;
      this.h = this.bubble.offsetHeight;
      this.measuredWidth = W;
    }
    const x = Math.min(W - this.w - 8, Math.max(8, point.x - this.w / 2));
    const above = point.y >= this.h + 21 || point.y + this.h + 21 > innerHeight;
    const y = Math.min(innerHeight - this.h - 8, Math.max(8, point.y + (above ? -this.h - 13 : 13)));
    this.bubble.dataset.above = String(above);
    this.bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.bubble.style.setProperty('--tail-x', `${(point.x - x).toFixed(1)}px`);
  }
}
