import type { Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { VENUES, particle, placeUrl, venueById, venueOf, yawToward, type Venue } from './layout';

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

const directions = {
  hall: '광장 북쪽 끝에',
  bar: '광장 서쪽 앞마당 너머에',
  cinema: '들머리에서 광장으로 오는 길 오른쪽에',
  gallery: '들머리에서 광장으로 오는 길 왼쪽에',
  cafe: '광장 동쪽 화단 사이 길 끝에',
};

export const CARD_LINE: SpeechLine = { kind: 'cards', before: '…거기서 콜만 안 했어도.', weight: 1 };

export function speechLines(works: Work[], displayed: Set<string>, featured: Set<string>): SpeechLine[] {
  const guides = VENUES.map((venue): SpeechLine => {
    const subject = particle(venue.name, 'subject');
    const direction = directions[venue.id];
    return {
      kind: 'guide',
      before: subject ? `${direction} ` : '',
      name: venue.name,
      after: subject ? `${subject} 있어요.` : `? ${direction} 있어요.`,
      venue,
      weight: 1,
    };
  });
  const action = { hall: '들어 보세요', bar: '들어 보세요', cinema: '보고 가세요', gallery: '만나 보세요', cafe: '앉아 보세요' };
  const recommend = (venue: Venue, title: string, work?: Work): SpeechLine => {
    const suffix = venue.game ? '에' : particle(title, 'object');
    return {
      kind: 'recommendation',
      before: suffix ? `${venue.name}에서 ` : '',
      name: `〈${title}〉`,
      after: suffix ? `${suffix} ${action[venue.id]}.` : `, ${venue.name}에서 ${action[venue.id]}.`,
      venue,
      work,
      weight: work && featured.has(work.slug) ? 4 : 1,
    };
  };
  const recommendations = works.filter((work) => displayed.has(work.slug))
    .map((work) => recommend(venueById(venueOf(work))!, work.title, work));
  const cardRoom = VENUES.find((venue) => venue.game === 'holdem');
  if (cardRoom) recommendations.push(recommend(cardRoom, HOLDEM.title));
  return [...guides, ...recommendations];
}

export function pickSpeech(lines: SpeechLine[], kind: Speaker, heard: Set<SpeechLine>, random = Math.random): SpeechLine | undefined {
  if (kind === 'cards') return heard.has(CARD_LINE) ? undefined : CARD_LINE;
  // 보행자는 안내와 추천을 반반 고른다. 다 들은 종류는 남은 쪽으로 넘긴다.
  if (kind === 'walker') {
    const first = random() < 0.5 ? 'guide' : 'recommendation';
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
