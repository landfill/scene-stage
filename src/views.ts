import {
  categories,
  works,
  readShelf,
  categoryName,
  detailUrl,
  escape as e,
  homeUrl,
  type Work,
} from './catalog';

const drawings: Record<string, string> = {
  right: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  left: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  shelf: '<rect x="3" y="5" width="4" height="14" rx=".5"/><path d="M10 5v14m3-14v14m3-14 4 13"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.3 2c-1 .8-1.8 1.3-1.8 3m0 2h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  external: '<path d="M6 18 18 6M6 6h12v12"/>',
  keys: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1M7 15h10"/>',
  cassette:
    '<rect x="2" y="5" width="20" height="14" rx="1.5"/><circle cx="7.5" cy="10.5" r="1.8"/><circle cx="16.5" cy="10.5" r="1.8"/><path d="M9.5 11h5M6 18l2-3h8l2 3"/>',
};
export const icon = (name: string) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
  drawings[name] +
  '</svg>';
export const header =
  '<header class="mast"><div class="wrap mast-in"><a class="brand" href="/" data-route><img src="/cassette.svg" alt="" width="44" height="30"><span>오늘의 장면과 오늘의 무대</span></a><button class="help" id="help">' +
  icon('help') +
  '이용 안내</button></div></header>';
export const help =
  '<dialog id="guide"><div class="dialog-top"><span class="mono">ARCHIVE GUIDE</span><button id="close-guide" class="square" aria-label="안내 닫기">' +
  icon('close') +
  '</button></div><h2>선반 이용 안내</h2><p>테이프 옆면을 눌러 표지를 꺼내세요. 좌우로 밀거나 방향키를 눌러 다음 테이프를 고를 수 있습니다.</p><p>표지 또는 <b>작품 상세 보기</b>를 열고 <b>새 탭에서 감상</b>을 누르세요. 원본 탭을 닫으면 상세 화면으로 돌아옵니다.</p><p><kbd>Tab</kbd> 이동　<kbd>Enter</kbd> 열기　<kbd>Esc</kbd> 안내 닫기</p></dialog>';
export const footer =
  '<footer class="wrap foot"><span>Scene &amp; Stage Archive</span><span>오늘의 장면과 오늘의 무대</span></footer>';
const num = (n: number) => String(n).padStart(2, '0');
const cssVars = (w: Work) => '--ink:' + e(w.ink) + ';--paper:' + e(w.paper);
function cover(w: Work) {
  return `<span class="art" aria-hidden="true" style="${cssVars(w)}"><img class="art-photo" src="${e(w.cover)}" alt="" draggable="false"><span class="art-strip"><b>SCENE / STAGE</b><b>SS–${e(w.id)}</b></span><span class="art-bottom"><span class="art-title">${e(w.title)}</span><span class="art-sub">${e(w.subtitle)}</span></span><span class="art-tail"><b>VHS</b><span>STEREO</span><i class="barcode"></i></span></span>`;
}
function spine(w: Work) {
  return `<span class="spine" aria-hidden="true" style="${cssVars(w)}"><small>SS<br>${e(w.id)}</small><b>${e(w.spine)}</b><i></i><em>VHS</em></span>`;
}
function tape(w: Work, active: boolean) {
  const parts = spine(w) + cover(w);
  const attrs = `id="case-${w.slug}" class="case ${active ? 'open' : ''}" style="${cssVars(w)}"`;
  return active
    ? `<a ${attrs} href="${detailUrl(w)}" data-route aria-label="${e(w.title)} 작품 상세 보기">${parts}</a>`
    : `<button ${attrs} data-select="${w.slug}" aria-label="${e(w.title)} 테이프 선택">${parts}</button>`;
}
function info(w: Work) {
  return `<div class="info-copy"><div class="kicker"><span class="blue-line"></span>TAPE NO. ${w.id}</div><div class="statusline"><span class="cat-label">${categoryName(w)}</span>${w === works[0] ? '<span class="recommend"><i></i>오늘의 추천</span>' : ''}</div><h2 class="work-title">${e(w.title)}</h2><p class="subtitle" lang="en">${e(w.subtitle)}</p><p class="description">${e(w.description)}</p><div class="tags">${w.tags.map((t) => '<span>#' + e(t) + '</span>').join('')}</div><a id="detail-link" class="cta" href="${detailUrl(w)}" data-route>작품 상세 보기 ${icon('right')}</a></div>`;
}
function catalogRow(w: Work, selected: string, link: boolean) {
  const attrs = link
    ? `href="${detailUrl(w)}" data-route`
    : `data-select="${w.slug}" aria-pressed="${w.slug === selected}"`;
  const tag = link ? 'a' : 'button';
  return `<${tag} ${attrs} id="index-${w.slug}" class="index-item ${w.slug === selected ? 'current' : ''}"><span class="thumb" style="${cssVars(w)}"><img src="${e(w.cover)}" alt=""></span><span class="row-copy"><small class="mono">SS–${w.id} <i>/</i> ${categoryName(w)}</small><strong>${e(w.title)}</strong>${link ? '<span>' + e(w.subtitle) + '</span>' : ''}</span><span class="row-arr">${icon(link ? 'external' : 'right')}</span></${tag}>`;
}
type ShelfState = ReturnType<typeof readShelf>;
function shelf(s: ShelfState) {
  const w = s.selected,
    n = s.filtered.indexOf(w);
  return `<section class="gallery" aria-label="VHS 선반"><div class="exhibit"><div class="stage" id="stage"><div class="stage-head"><span><i></i> SHELF A</span><span>VHS COLLECTION</span></div><div class="cases">${s.filtered.map((t) => tape(t, t === w)).join('')}</div><div class="plinth"></div><i class="cross c1"></i><i class="cross c2"></i></div><div class="transport"><span class="position"><b>${num(n + 1)}</b> / ${num(s.filtered.length)}</span><span class="hint">${icon('keys')} <span class="desk-hint">방향키로 탐색</span><span class="touch-hint">좌우로 밀어 탐색</span></span><div class="transport-btns"><button class="square" id="prev" aria-label="이전 테이프" ${n === 0 ? 'disabled' : ''}>${icon('left')}</button><button class="square" id="next" aria-label="다음 테이프" ${n === s.filtered.length - 1 ? 'disabled' : ''}>${icon('right')}</button></div></div></div>${info(w)}</section>
  <section class="index"><div class="section-head"><h2>테이프 인덱스</h2><span class="mono">TAPE INDEX</span></div><div class="index-grid">${s.filtered.map((t) => catalogRow(t, w.slug, false)).join('')}</div></section>`;
}
export function home(s: ShelfState) {
  return `<main class="wrap home" id="main" tabindex="-1"><div class="intro"><div><div class="kicker"><span class="blue-line"></span>SCENE &amp; STAGE COLLECTION</div><h1>비디오 아카이브<span class="headline-dot">.</span></h1><p>음악과 영화의 순간을 담은 VHS 컬렉션</p></div><div class="collection-mark" aria-hidden="true"><b>VHS</b><span>VIDEO ARCHIVE</span></div></div><div class="toolbar"><nav class="filters" aria-label="작품 분류">${Object.entries(
    categories,
  )
    .map(
      ([key, label]) =>
        `<button id="filter-${key}" aria-pressed="${s.category === key}" data-category="${key}">${label}${key === 'all' ? ' <sup>' + num(works.length) + '</sup>' : ''}</button>`,
    )
    .join('')}</nav><div class="views" role="group" aria-label="보기 방식">${[
    ['shelf', '선반'],
    ['list', '목록'],
  ]
    .map(
      ([v, label]) =>
        `<button id="view-${v}" data-view="${v}" aria-pressed="${s.view === v}">${icon(v)}${label}</button>`,
    )
    .join('')}</div></div>
  ${!s.filtered.length ? '<p class="empty">이 분류에 등록된 작품이 없습니다.</p>' : s.view === 'shelf' ? shelf(s) : `<section class="list" aria-label="작품 목록"><div class="section-head"><h2>작품 목록</h2><span class="mono">${num(s.filtered.length)} TAPES</span></div>${s.filtered.map((t) => catalogRow(t, s.selected.slug, true)).join('')}</section>`}</main>`;
}
export function detail(w: Work) {
  const back = history.state?.home || homeUrl('all', 'shelf', w.slug);
  const related = w.relatedIds.map((id) => works.find((t) => t.id === id)).filter((t): t is Work => !!t);
  return `<main class="wrap detail" id="main" tabindex="-1"><a id="return" class="back" href="${e(back)}" data-route>${icon('left')} 아카이브로 돌아가기</a><div class="detail-grid"><figure class="detail-stage" aria-label="${e(w.coverAlt)}"><div class="single-cover">${cover(w)}</div></figure><article><div class="kicker"><span class="blue-line"></span>TAPE NO. ${w.id}</div><span class="cat-label">${categoryName(w)}</span><h1 class="work-title" tabindex="-1">${e(w.title)}</h1><p class="subtitle">${e(w.subtitle)}</p><p class="description">${e(w.description)}</p><a class="cta" href="${e(w.experienceUrl)}" target="_blank" rel="noopener noreferrer">새 탭에서 감상 ${icon('external')}</a><dl><dt>${w.artist ? '아티스트' : '원작'}</dt><dd>${e(w.artist || w.sourceTitle)}</dd><dt>작품 출처</dt><dd>${e(w.credits)}</dd><dt>감상 포인트</dt><dd>${w.tags.map(e).join(' · ')}</dd></dl><p class="rights">${e(w.rights)}<br>아카이브 표지는 AI로 제작했습니다.</p></article></div><section class="index"><div class="section-head"><h2>함께 감상할 작품</h2><span class="mono">RELATED TAPES</span></div><div class="index-grid related">${related.map((t) => catalogRow(t, '', true)).join('')}</div></section></main>`;
}
