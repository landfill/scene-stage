import { clock, escape as e, textIndex, works, type Work } from '../catalog';
import { HOLDEM } from '../games/holdem/meta';
import { watchedText } from '../room/rental';
import { VENUES, venueById, venueOf, type VenueId } from './layout';
import { icon } from './marquees';
import { recitalScenes } from './recital-scenes';

export type Item = { slug: string; title: string; caption: string; venue: VenueId; work?: Work };
export const items: Item[] = [
  ...[...works].reverse().map(w => ({
    slug: w.slug, title: w.title, caption: w.subtitle, venue: venueOf(w), work: w,
  })),
  { slug: HOLDEM.slug, title: HOLDEM.title, caption: HOLDEM.line, venue: 'cafe' },
  { slug: 'stepchase', title: 'StepChase', caption: '거리 오락기 · 스텝체이스', venue: 'cafe' },
];

// 둘러보기에서는 다섯 장소에서 한 편씩 꺼낸다. 같은 장소 안에서는 최신 순이다.
const collections = VENUES.map(v => items.filter(i => i.venue === v.id));
const tour: Item[] = [];
for (let n = 0; n < Math.max(...collections.map(c => c.length)); n++) {
  for (const c of collections) if (c[n]) tour.push(c[n]);
}
const search = new Map(items.map(i => {
  const v = venueById(i.venue)!;
  const extra = i.work ? [] : [i.title, i.caption, '게임'];
  return [i, textIndex(i.work, [v.name, v.kind, v.en, ...extra])];
}));

export function programItems(order: string, query: string) {
  const list = (order === 'tour' ? tour : items).filter(i => search.get(i)!(query));
  if (order === 'short') list.sort((a, b) => (a.work?.runtime ?? Infinity) - (b.work?.runtime ?? Infinity));
  return list;
}

const label = (i: Item) => (i.slug === 'stepchase' ? '거리 오락기' : venueById(i.venue)!.name)
  + (i.work ? ' &nbsp;·&nbsp; ' + clock(i.work.runtime, false) : '');
const coverUrl = (w: Work) => e(w.cover.replace(/\.jpg$/, '.webp'));
const saveButton = (i: Item, saved: boolean) =>
  `<button type="button" class="st-save" data-save="${i.slug}" aria-label="${e(i.title)} 저장" aria-pressed="${saved}" title="저장">${icon('bookmark')}</button>`;

export function programRow(i: Item, saved: boolean, t?: number, stamp?: string) {
  const w = i.work;
  const info = t ? `${clock(t, false)}부터 이어서` : stamp ? watchedText(stamp) : i.caption;
  const name = e(i.title);
  const byline = w?.byline ? e(w.byline) : '';
  return `<div class="st-row" data-place="${i.venue}">
    <button type="button" class="st-item" data-play="${i.slug}" aria-label="${name}${byline ? ', ' + byline + ',' : ''} ${w ? t ? '이어 보기' : '재생' : '게임하기'}">
      <span class="st-cover">${w ? `<img alt="" src="${coverUrl(w)}" loading="lazy" decoding="async">` : icon('game')}
        ${w && t ? `<i style="width:${100 * t / w.runtime}%"></i>` : ''}<span>${icon('play')}</span></span>
      <span class="st-descr"><small>${label(i)}</small><strong>${name}</strong>
        ${byline ? `<span>${byline}</span>` : ''}<span${t ? ' class="st-continue"' : ''}>${e(info)}</span></span>
    </button>
    <button type="button" class="st-more" data-note="${i.slug}" aria-label="${name} 소개">소개</button>
    ${saveButton(i, saved)}
  </div>`;
}

export function programNote(i: Item, saved: boolean, t?: number) {
  const w = i.work, game = i.slug === HOLDEM.slug;
  const scenes = recitalScenes.get(i.slug);
  const original = w?.originalUrl ?? (game ? HOLDEM.originalUrl : '');
  const about = w?.description ?? (game ? HOLDEM.about : '방향을 바꾸며 계단을 올라가는 거리 오락기입니다. 연속으로 오르며 최고 기록에 도전하세요.');
  const author = w?.byline || w?.artist;
  return `<div class="st-note-head">
    <button type="button" data-return>${icon('back')} 작품 목록</button>
    ${saveButton(i, saved)}
  </div>
  <div class="st-note-body">
    <div class="st-note-cover">
      ${w ? `<img src="${coverUrl(w)}" alt="${e(w.coverAlt)}">` : icon('game')}
      <div><small>${label(i)}</small><h3 id="st-note-title" tabindex="-1">${e(i.title)}</h3>
        <p>${e(i.caption)}</p>${author ? `<p>${e(author)}</p>` : ''}</div>
    </div>
    <div class="st-note-actions">
      <button type="button" data-start="${i.slug}">${icon('play')}${t ? clock(t, false) + '부터 이어 보기' : w ? '감상하기' : '게임하기'}</button>
      ${w ? `<button type="button" data-walk="${i.slug}">포스터 앞으로</button>` : ''}
    </div>
    <p class="st-about">${e(about)}</p>
    ${w ? `<div class="st-tags">${w.tags.map(tag => `<span>#${e(tag)}</span>`).join('')}</div>` : ''}
    ${scenes ? `<section class="st-moments"><h4>장면부터 감상하기</h4><div>${scenes.map(([time, title], n) =>
      `<button type="button" data-start="${i.slug}" data-time="${time}">
        <img src="/recital-scenes/${i.slug}-${n + 1}.webp" width="320" height="180" alt="" loading="lazy">
        <time datetime="PT${time}S">${clock(time, false)}</time>${e(title)}
      </button>`).join('')}</div></section>` : ''}
    ${original ? `<a class="st-source" href="${e(original)}" target="_blank" rel="noopener noreferrer">원작 보기<span class="sr"> (새 창)</span>${icon('forward')}</a>` : ''}
  </div>`;
}
