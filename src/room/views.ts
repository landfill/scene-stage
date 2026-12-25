import { BASE, categories, categoryName, clock, coverSource, escape as e, runtimeText, sorts, works, type Category, type Sort, type Work } from '../catalog';
import { stamps, stampText, watchedText } from './rental';

const paths: Record<string, string> = {
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>',
  rew: '<path d="M11.5 6v12L3 12zM21 6v12l-8.5-6z" fill="currentColor" stroke="none"/>',
  ff: '<path d="M12.5 6v12L21 12zM3 6v12l8.5-6z" fill="currentColor" stroke="none"/>',
  eject: '<path d="M12 5 4 14h16zM4 17h16v2.5H4z" fill="currentColor" stroke="none"/>',
  stop: '<path d="M6 6h12v12H6z" fill="currentColor" stroke="none"/>',
  sound: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" stroke="none"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/>',
  muted: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" stroke="none"/><path d="m15.5 9.5 5 5m0-5-5 5"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  out: '<path d="M7 17 17 7M8 7h9v9"/>',
  flip: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.3 2c-1 .8-1.8 1.3-1.8 3m0 2h.01"/>',
  left: '<path d="M15 5 8 12l7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  street: '<path d="M9 3h11v18H9M4 12h12M8 7l-5 5 5 5"/>',
  cassette: '<rect x="1" y="5" width="22" height="14" rx="1.5"/><circle cx="6" cy="11" r="2"/><circle cx="18" cy="11" r="2"/><path d="M10 11h4M6 19l1-3h10l1 3"/>',
};
export const icon = (name: keyof typeof paths | string) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square">${paths[name]}</svg>`;

const vars = (w: Work) => `--ink:${e(w.ink)};--paper:${e(w.paper)}`;
const art = (w: Work, alt = '', eager = false) =>
  `<picture><source type="image/webp" srcset="${e(coverSource(w))}"><img src="${e(w.cover)}" alt="${e(alt)}" decoding="async"${eager ? ' fetchpriority="high"' : ''} draggable="false"></picture>`;

/** VHS 슬리브 앞면 */
export function cover(w: Work, alt = '', withImage = true) {
  return `<span class="sleeve-art">${withImage ? art(w, alt) : ''}</span><span class="sleeve-strip" aria-hidden="true"><span>Scene / Stage</span><span>No. ${e(w.id)}</span></span><span class="sleeve-title"><span class="st-main${/[가-힣]/.test(w.title) ? ' ko' : w.title.length > 16 ? ' long' : ''}">${e(w.title)}</span><span class="st-sub">${e(w.subtitle)}</span></span><span class="sleeve-foot" aria-hidden="true"><span class="fmt">Video</span><span>Hi-Fi Stereo</span><i class="barcode"></i></span>`;
}

/** VHS 슬리브 뒷면: 한 줄 문구, 장면 컷, 사양, 대여 카드 */
export function back(w: Work) {
  const list = stamps(w.slug).slice(-6);
  const cells = Array.from({ length: 6 }, (_, i) =>
    list[i] ? `<span class="stamp-cell"><b>${stampText(list[i])}</b></span>` : '<span class="stamp-cell"></span>',
  ).join('');
  return `<span class="back-in"><span class="back-line">“${e(w.backline)}”</span>
  <span class="back-stills">${['18% 30%', '62% 45%', '40% 80%'].map((p) => `<span class="still" style="--crop:${p}">${art(w)}</span>`).join('')}</span>
  <span class="back-desc">${e(w.description)}</span>
  <span class="back-specs"><span>${runtimeText(w.runtime)}</span><span>HI-FI STEREO</span><span>COLOR</span></span>
  <span class="rental" aria-hidden="true"><span class="rental-head"><b>대여 카드</b><span>SS–${e(w.id)}</span></span><span class="rental-grid">${cells}</span></span>
  <span class="back-foot"><span class="badge-late">심야<br>관람 권장</span><span class="back-credit">${e(w.credits)}</span><i class="barcode"></i></span></span>`;
}

function spine(w: Work) {
  return `<span class="spine-id">${e(w.id)}</span><span class="spine-title">${e(w.spine)}</span><span class="spine-mark">S/S</span>`;
}

// 표지와 옆면의 글을 그대로 읽고 분류·길이·대여 기록을 덧붙인다.
export const tapeInfo = (w: Work, date?: string) =>
  `${categoryName(w)}, ${runtimeText(w.runtime)}. ${date ? watchedText(date) + '. ' : ''}꺼내 보기`;

/** 신작 코너: 앞면이 보이게 세워 둔 테이프 */
export function faceOut(w: Work) {
  return `<li class="slot" data-slug="${w.slug}" style="${vars(w)}">
    <button class="tape faceout" id="face-${w.slug}" data-tape="${w.slug}">
      <span class="sleeve">${cover(w)}</span>
      <span class="sr tape-info">${e(tapeInfo(w))}</span>
    </button>
  </li>`;
}

/** 분류 칸의 옆면 테이프 */
export function spineOut(w: Work, sort: Sort = 'shelf') {
  // 짧은 순이면 번호 자리에 상영 시간을 적어 정렬 결과가 눈에 보이게 한다
  const tag = sort === 'runtime' ? clock(w.runtime, false) : w.id;
  return `<li class="slot" data-slug="${w.slug}" style="${vars(w)}">
    <button class="tape spine" id="tape-${w.slug}" data-tape="${w.slug}" tabindex="-1">
      <span class="sp-id${sort === 'runtime' ? ' time' : ''}" aria-hidden="true">${e(tag)}</span>
      <span class="sp-label"><span style="--letters:${w.spine.length}">${e(w.spine)}</span></span>
      <span class="sp-mark" aria-hidden="true">VHS</span>
      <span class="sr">${w.spine !== w.title ? e(w.title) + ', ' : ''}${e(w.subtitle)}.</span>
      <span class="sr tape-info">${e(tapeInfo(w))}</span>
    </button>
  </li>`;
}

export const CORNER = 3;

// 첫 화면부터 선반을 채우되 검색 결과가 정해지기 전에는 다른 테이프의 사진을 받지 않는다.
function initialFaces() {
  return works.slice(0, CORNER).map(w => `<li class="slot" style="${vars(w)}" aria-hidden="true">
    <span class="tape faceout"><span class="sleeve">${cover(w, '', false)}</span></span>
  </li>`).join('');
}

function row(cat: Category) {
  if (cat === 'all') return '';
  const tapes = works.filter(w => w.category === cat);
  if (!tapes.length) return '';
  return `<section class="row" id="row-${cat}" data-category="${cat}" aria-labelledby="filter-${cat}">
    <div class="row-body">
      <button class="row-nav prev" data-dir="-1" aria-label="${categories[cat]} 칸 왼쪽 보기" tabindex="-1" hidden>${icon('left')}</button>
      <ul class="spines" aria-label="${categories[cat]} 테이프">${tapes.map(w => spineOut(w)).join('')}</ul>
      <button class="row-nav next" data-dir="1" aria-label="${categories[cat]} 칸 오른쪽 보기" tabindex="-1" hidden>${icon('right')}</button>
    </div>
    <div class="rail">
      <button class="rail-tag filter" id="filter-${cat}" data-category="${cat}" aria-pressed="false" title="${categories[cat]} 칸만 펼치기"><span>${categories[cat]}</span><small>${String(tapes.length).padStart(2, '0')}</small><i aria-hidden="true"></i></button>
    </div>
  </section>`;
}

export const shell = () => `
<div class="room" id="room" data-mode="room">
  <div class="ambient" aria-hidden="true"><i class="window"></i><i class="lamp"></i><i class="tv-light" id="tv-light"></i></div>
  <header class="top">
    <a class="sign" href="${BASE}" data-route aria-label="오늘의 장면 &amp; 오늘의 무대, 처음으로">
      <span class="neon" aria-hidden="true">${icon('cassette')}<span class="n1">오늘의 장<i>면</i></span><span class="n2">&amp; 오늘의 무대</span></span>
    </a>
    <div class="tools">
      <span class="open-hours" aria-hidden="true" id="wall-clock">OPEN   --:--</span>
      <button class="tool" id="sfx" aria-pressed="true">${icon('sound')}${icon('muted')}<span>효과음</span></button>
      <button class="tool" id="help" aria-label="이용 안내">${icon('help')}<span>이용 안내</span></button>
      <a class="tool street-exit" href="/" aria-label="거리로 나가기">${icon('street')}<span>거리로</span></a>
    </div>
  </header>
  <main class="floor" id="main" tabindex="-1">
    <section class="set" aria-label="TV와 비디오 데크">
      <h1 class="sr" id="deck-title" hidden></h1>
      <div class="tv" id="tv">
        <div class="tv-body">
          <div class="tv-bezel">
            <div class="screen" id="screen" data-state="off">
              <div class="preview" id="preview" aria-hidden="true"></div>
              <div class="work-host" id="work-host"></div>
              <div class="blue" aria-hidden="true"></div>
              <canvas class="tv-static" id="static" width="192" height="108" aria-hidden="true"></canvas>
              <div class="osd" aria-hidden="true"><span class="osd-tl" id="osd-tl"></span><span class="osd-tr" id="osd-tr"></span><span class="osd-c" id="osd-c"></span><span class="osd-bl" id="osd-bl"></span></div>
              <div class="glass" aria-hidden="true"></div>
              <button class="preview-open" id="preview-open"><span>${icon('cassette')}꺼내 보기</span></button>
              <button class="screen-play" id="screen-play" hidden>▶ PLAY</button>
            </div>
          </div>
          <div class="tv-chin" aria-hidden="true"><span class="tv-badge">Scene/Stage</span><span class="tv-grille"></span><span class="tv-model">Color Television</span><span class="tv-led" id="tv-led"></span></div>
        </div>
      </div>
      <div class="deck" id="deck" data-state="empty">
        <div class="deck-face">
          <div class="deck-left">
            <p class="deck-print" aria-hidden="true"><span>Video Cassette Recorder</span></p>
            <div class="deck-slot" id="deck-slot" aria-hidden="true"><span class="flap">VHS</span></div>
          </div>
          <div class="vfd" aria-hidden="true">
            <span class="vfd-mode" id="vfd-channel">CH --</span>
            <span class="vfd-pos" id="vfd-pos">--/--</span>
            <span class="vfd-mode" id="vfd-mode">NO TAPE</span>
            <span class="vfd-count" id="vfd-count">12:00</span>
            <span class="vfd-reels"><i class="reel" id="reel-a"></i><i class="reel" id="reel-b"></i></span>
            <span class="vfd-tags"><i>SP</i><i>HI-FI</i></span>
          </div>
          <div class="preview-keys" role="group" aria-label="TV 미리보기">
            <button class="key" id="preview-prev" aria-label="이전 테이프 미리보기 Prev"><i class="cap">${icon('rew')}</i><small>Prev</small></button>
            <button class="key" id="preview-play"><i class="cap">${icon('play')}바로 재생</i><small>Play</small><span class="sr"></span></button>
            <button class="key" id="preview-next" aria-label="다음 테이프 미리보기 Next"><i class="cap">${icon('ff')}</i><small>Next</small></button>
          </div>
          <div class="deck-keys" role="group" aria-label="데크 조작">
            <button class="key" id="k-eject" aria-label="테이프 꺼내기 Eject" disabled><i class="cap">${icon('eject')}</i><small>Eject</small></button>
            <button class="key" id="k-rew" aria-label="10초 뒤로 Rew" aria-keyshortcuts="ArrowLeft" disabled><i class="cap">${icon('rew')}</i><small>Rew</small></button>
            <button class="key key-play" id="k-play" aria-label="재생 Play" aria-keyshortcuts="Space K" disabled><i class="led"></i><i class="cap">${icon('play')}</i><small>Play</small></button>
            <button class="key" id="k-ff" aria-label="10초 앞으로 F.Fwd" aria-keyshortcuts="ArrowRight" disabled><i class="cap">${icon('ff')}</i><small>F.Fwd</small></button>
            <button class="key" id="k-mute" aria-label="작품 소리 끄기 Mute" aria-keyshortcuts="M" aria-pressed="false" disabled><i class="led"></i><i class="cap">${icon('sound')}</i><small>Mute</small></button>
            <button class="key" id="k-full" aria-label="전체 화면 Screen" aria-keyshortcuts="F" aria-pressed="false" disabled><i class="cap">${icon('full')}</i><small>Screen</small></button>
          </div>
        </div>
        <div class="track" id="track" hidden>
          <span class="track-time" id="track-now">0:00</span>
          <input type="range" id="k-seek" min="0" max="100" step="0.1" value="0" aria-label="재생 위치">
          <span class="track-time" id="track-end">0:00</span>
        </div>
        <p class="deck-status" id="deck-status" aria-live="polite"></p>
        <div class="remote" id="remote" hidden></div>
      </div>
    </section>
    <section class="rack" aria-labelledby="rack-title">
      <div class="rack-head">
        <h1 id="rack-title">오늘 밤, 어떤 장면을 빌려 갈까요?</h1>
      </div>
      <div class="rack-tools">
        <div class="ask">
          <label class="ask-field">${icon('search')}<input id="ask" type="search" placeholder="제목, 아티스트, 태그" maxlength="60" aria-label="테이프 찾기" autocomplete="off" enterkeyhint="search" aria-keyshortcuts="/"><kbd aria-hidden="true">/</kbd></label>
          <button type="button" class="ask-clear" id="ask-clear" aria-label="검색어 지우기" hidden>${icon('close')}</button>
        </div>
        <div class="sorts" role="group" aria-label="정렬">${Object.entries(sorts).map(([k, v]) => `<button class="sort" data-sort="${k}" aria-pressed="${k === 'shelf'}">${v}</button>`).join('')}</div>
      </div>
      <p class="rack-state" id="rack-state" hidden><span id="rack-state-text"></span><button class="filter text-btn" id="filter-all" data-category="all">전체 선반 보기</button></p>
      <div class="shelf" id="shelf">
        <section class="corner" aria-labelledby="corner-title">
          <ul class="faces" id="faces">${initialFaces()}</ul>
          <div class="rail">
            <h2 class="rail-tag" id="corner-title"><span>신작</span><small>New</small></h2>
            <div class="cover-nav" id="cover-nav" role="group" aria-label="표지로 둘러보기">
              <button data-page="-1" aria-label="이전 표지" aria-controls="faces">${icon('left')}</button>
              <span id="cover-count" aria-hidden="true">01 / ${String(Math.ceil(works.length / CORNER)).padStart(2, '0')}</span>
              <button data-page="1" aria-label="다음 표지" aria-controls="faces">${icon('right')}</button>
            </div>
          </div>
        </section>
        <div class="rows" id="rows">${(Object.keys(categories) as Category[]).map(row).join('')}</div>
      </div>
      <div class="rack-empty" id="rack-empty" hidden>
        <p>그런 테이프는 선반에 없네요. 다른 말로 물어보세요.</p>
        <div class="rack-suggest" role="group" aria-label="추천 검색어">
          <span class="suggest-label">이런 말로 찾아보세요</span>
          ${['피아노', '재즈', '복셀', '영화 장면', '시 낭송'].map((q) => `<button type="button" class="suggest-chip" data-suggest="${q}">${q}</button>`).join('')}
        </div>
      </div>
    </section>
  </main>
  <footer class="foot"><span>Scene &amp; Stage — 심야 비디오 아카이브</span><span>원본 작품과 저장소는 각 제작처에서 그대로 운영됩니다.</span></footer>
</div>
<dialog class="inspect" id="inspect" aria-labelledby="ins-title"></dialog>
<dialog class="guide" id="guide" aria-labelledby="guide-title">
  <div class="guide-card">
    <button class="ins-close" id="close-guide" aria-label="안내 닫기"><span>닫기</span>${icon('close')}</button>
    <h2 id="guide-title">이용 안내</h2>
    <ol>
      <li><b>고르기</b> 테이프를 가리키거나 데크의 ◀◀ ▶▶ 버튼으로 미리보기를 바꿔 보세요. 선반은 옆으로 밀어 넘기고, 칸 이름을 누르면 그 칸만 펼쳐집니다.</li>
      <li><b>꺼내 보기</b> 테이프를 누르면 손에 듭니다. 끌어서 돌리고, 눌러서 뒷면의 대여 카드를 확인하세요.</li>
      <li><b>데크에 넣기</b> 테이프를 데크에 넣거나 미리보기 아래의 바로 재생을 누르세요. 끝까지 보면 대여 카드에 도장이 찍힙니다.</li>
    </ol>
    <p class="guide-keys"><kbd>/</kbd> 테이프 찾기 &nbsp; <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> 선반 이동<br><kbd>Space</kbd> 재생·정지 <kbd>←</kbd><kbd>→</kbd> 10초 이동 <kbd>M</kbd> 소리 <kbd>F</kbd> 전체 화면 <kbd>Esc</kbd> 닫기</p>
  </div>
</dialog>
<p id="announce" class="sr" aria-live="polite" aria-atomic="true"></p>`;

export function inspect(w: Work, related: Work[]) {
  return `<div class="ins-wrap" style="${vars(w)}">
    <button class="ins-close" id="ins-close" aria-label="선반에 돌려놓기"><span>돌려놓기</span>${icon('close')}</button>
    <div class="ins-stage">
      <div class="case-orbit" id="case-orbit">
        <div class="case" id="case">
          <div class="face front">${cover(w, w.coverAlt)}</div>
          <div class="face back">${back(w)}</div>
          <div class="face side-l">${spine(w)}</div>
          <div class="face side-r"></div>
          <div class="face side-t"></div>
          <div class="face side-b"></div>
        </div>
        <i class="case-glare" aria-hidden="true"></i>
      </div>
      <p class="ins-tip" aria-hidden="true">끌어서 돌리고, 눌러서 뒤집어 보세요</p>
    </div>
    <div class="ins-info">
      <p class="ins-no"><span>Tape ${e(w.id)}</span><span>${categoryName(w)}</span></p>
      <h2 id="ins-title" tabindex="-1">${e(w.title)}</h2>
      ${w.byline ? `<p class="ins-byline">${e(w.byline)}</p>` : ''}
      <p class="ins-sub" lang="en">${e(w.subtitle)}</p>
      <p class="ins-desc">${e(w.description)}</p>
      <dl class="ins-meta">
        <div><dt>상영 시간</dt><dd>${runtimeText(w.runtime)}</dd></div>
        <div><dt>${w.artist ? '아티스트' : '원작'}</dt><dd>${e(w.artist || w.sourceTitle)}</dd></div>
        <div><dt>작품 출처</dt><dd>${e(w.credits)}</dd></div>
        <div><dt>감상 포인트</dt><dd>${w.tags.map(e).join(' · ')}</dd></div>
      </dl>
      <div class="ins-actions">
        <button class="btn-insert" id="ins-play"><i class="tri" aria-hidden="true"></i><span>데크에 넣고 감상</span></button>
        <button class="text-btn" id="ins-flip" aria-pressed="false">${icon('flip')}<span>뒷면 보기</span></button>
      </div>
      <p class="ins-fine">${e(w.rights)}${w.originalUrl ? ` <a href="${e(w.originalUrl)}" target="_blank" rel="noopener noreferrer">원본 서비스 ↗</a>` : ''}<br>아카이브 표지는 AI로 제작했습니다.</p>
      ${
        related.length
          ? `<div class="ins-related"><p class="mini-head">함께 빌려 간 테이프</p><div class="related-row">${related
              .map(
                (r) =>
                  `<a class="related" href="${BASE}/works/${e(r.slug)}" data-route style="${vars(r)}">${art(r)}<span><small>${e(r.id)} · ${categoryName(r)}</small><b>${e(r.title)}</b></span></a>`,
              )
              .join('')}</div></div>`
          : ''
      }
    </div>
  </div>`;
}

export function previewCard(w: Work, watched?: string) {
  return `${art(w, '', true)}<span class="pv-channel">CH ${e(w.id.slice(-2))}<small>${categoryName(w)}</small>${watched ? '<em class="pv-watched">반납</em>' : ''}</span><span class="pv-time">${clock(w.runtime, false)}</span><span class="pv-card"><b${w.title.length > 15 ? ' class="long"' : ''}>${e(w.title)}</b><span>${e(w.subtitle)}</span></span>`;
}

export function cassette(w: Work) {
  return `<span class="cs-window"><i></i><i></i></span><span class="cs-label"><b>${e(w.spine)}</b><small>No. ${e(w.id)} · SP</small></span>`;
}

export const missing = () =>
  `<div class="missing"><p class="ins-no"><span>No Signal</span></p><h2>이 테이프는 선반에 없습니다</h2><a href="${BASE}" data-route class="text-btn">선반으로 돌아가기</a></div>`;

export const relatedOf = (w: Work) =>
  w.relatedIds.map((id) => works.find((t) => t.id === id)).filter((t): t is Work => !!t);
