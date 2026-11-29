import { categories, categoryName, escape as e, runtimeText, visible, works, type Category, type Work } from '../catalog';
import { stamps, stampText } from './rental';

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
};
export const icon = (name: keyof typeof paths | string) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;

const vars = (w: Work) => `--ink:${e(w.ink)};--paper:${e(w.paper)}`;

/** VHS 슬리브 앞면 */
export function cover(w: Work) {
  return `<span class="sleeve-art"><img src="${e(w.cover)}" alt="" draggable="false" decoding="async"></span><span class="sleeve-strip"><b>SCENE / STAGE</b><b>SS–${e(w.id)}</b></span><span class="sleeve-title"><span class="st-main">${e(w.title)}</span><span class="st-sub">${e(w.subtitle)}</span></span><span class="sleeve-foot"><b>VHS</b><span>HI-FI STEREO</span><i class="barcode"></i></span>`;
}

/** VHS 슬리브 뒷면: 한 줄 문구, 장면 컷, 사양, 대여 카드 */
export function back(w: Work) {
  const list = stamps(w.slug);
  const cells = Array.from({ length: 6 }, (_, i) =>
    list[i] ? `<span class="stamp-cell"><b>${stampText(list[i])}</b></span>` : '<span class="stamp-cell"></span>',
  ).join('');
  return `<span class="back-in"><span class="back-line">“${e(w.backline)}”</span>
  <span class="back-stills">${['18% 30%', '62% 45%', '40% 80%'].map((p) => `<span class="still"><img src="${e(w.cover)}" alt="" style="object-position:${p}" draggable="false"></span>`).join('')}</span>
  <span class="back-desc">${e(w.description)}</span>
  <span class="back-specs"><span>${runtimeText(w.runtime)}</span><span>HI-FI STEREO</span><span>COLOR</span></span>
  <span class="rental" aria-hidden="true"><span class="rental-head"><b>대여 카드</b><span>SS–${e(w.id)}</span></span><span class="rental-grid">${cells}</span></span>
  <span class="back-foot"><span class="badge-late">심야<br>관람 권장</span><span class="back-credit">${e(w.credits)}</span><i class="barcode"></i></span></span>`;
}

function spine(w: Work) {
  return `<span class="spine-id">SS<br>${e(w.id)}</span><span class="spine-title">${e(w.spine)}</span><span class="spine-mark">VHS</span>`;
}

export function rackItem(w: Work, category: Category, selected?: string) {
  const off = category !== 'all' && w.category !== category;
  return `<li class="slot${off ? ' off' : ''}" ${off ? 'inert' : ''} style="${vars(w)}">
    <button class="tape${w.slug === selected ? ' current' : ''}" id="tape-${w.slug}" data-tape="${w.slug}" tabindex="${w.slug === selected ? 0 : -1}" aria-label="${e(w.title)}, ${e(w.subtitle)}. ${categoryName(w)}, ${runtimeText(w.runtime)}. 꺼내 보기">
      <span class="tape-body"><span class="sleeve">${cover(w)}</span><span class="tape-side">${spine(w)}</span></span>
    </button>
    <span class="slot-tag" aria-hidden="true"><b>SS–${e(w.id)}</b>${categoryName(w)}</span>
  </li>`;
}

export function filters(category: Category) {
  return Object.entries(categories)
    .map(
      ([key, label]) =>
        `<button class="filter" id="filter-${key}" data-category="${key}" aria-pressed="${category === key}">${label}<sup>${String(key === 'all' ? works.length : works.filter((w) => w.category === key).length).padStart(2, '0')}</sup></button>`,
    )
    .join('');
}

export const shell = () => `
<div class="room" id="room" data-mode="room">
  <div class="ambient" aria-hidden="true"><i class="lamp"></i><i class="tv-light" id="tv-light"></i><i class="dust"></i></div>
  <header class="top">
    <a class="sign" href="/" data-route aria-label="오늘의 장면과 오늘의 무대, 처음으로">
      <span class="neon" aria-hidden="true"><span class="n1">오늘의 장<i>면</i></span><span class="n2">&amp; 오늘의 무대</span></span>
    </a>
    <div class="tools">
      <span class="open-hours" aria-hidden="true"><i></i><span id="wall-clock">OPEN</span></span>
      <button class="tool" id="sfx" aria-pressed="true">${icon('sound')}<span>효과음</span></button>
      <button class="tool" id="help">${icon('help')}<span>이용 안내</span></button>
    </div>
  </header>
  <main class="floor" id="main" tabindex="-1">
    <section class="set" aria-label="TV와 비디오 데크">
      <div class="tv" id="tv">
        <div class="tv-body">
          <div class="tv-bezel">
            <div class="screen" id="screen" data-state="off">
              <div class="preview" id="preview" aria-hidden="true"></div>
              <div class="work-host" id="work-host"></div>
              <div class="blue" aria-hidden="true"></div>
              <canvas class="static" id="static" width="192" height="108" aria-hidden="true"></canvas>
              <div class="osd" aria-hidden="true"><span class="osd-tl" id="osd-tl"></span><span class="osd-tr" id="osd-tr"></span><span class="osd-c" id="osd-c"></span><span class="osd-bl" id="osd-bl"></span></div>
              <div class="glass" aria-hidden="true"></div>
              <button class="screen-play" id="screen-play" hidden>${icon('play')}<span>PLAY</span></button>
            </div>
          </div>
          <div class="tv-chin" aria-hidden="true"><span class="tv-badge">SCENE/STAGE</span><span class="tv-grille"></span><span class="tv-knobs"><i></i><i></i></span><span class="tv-led" id="tv-led"></span></div>
        </div>
      </div>
      <div class="deck" id="deck">
        <div class="deck-face">
          <div class="deck-slot" id="deck-slot" aria-hidden="true"><span class="flap"></span><span class="slot-label">VIDEO CASSETTE RECORDER</span></div>
          <div class="vfd" aria-hidden="true">
            <span class="vfd-mode" id="vfd-mode">NO TAPE</span>
            <span class="vfd-count" id="vfd-count">12:00</span>
            <span class="vfd-reels"><i class="reel" id="reel-a"></i><i class="reel" id="reel-b"></i></span>
            <span class="vfd-tags"><i>HI-FI</i><i>SP</i></span>
          </div>
          <div class="deck-keys" role="group" aria-label="데크 조작">
            <button class="key" id="k-eject" aria-label="테이프 꺼내기" disabled>${icon('eject')}</button>
            <button class="key" id="k-rew" aria-label="10초 뒤로" disabled>${icon('rew')}</button>
            <button class="key key-main" id="k-play" aria-label="재생" disabled>${icon('play')}</button>
            <button class="key" id="k-ff" aria-label="10초 앞으로" disabled>${icon('ff')}</button>
            <button class="key" id="k-mute" aria-label="작품 소리 끄기" aria-pressed="false" disabled>${icon('sound')}</button>
            <button class="key" id="k-full" aria-label="전체 화면" disabled>${icon('full')}</button>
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
        <p class="kicker"><i></i>SCENE &amp; STAGE · VIDEO ARCHIVE</p>
        <h1 id="rack-title">오늘 밤, <em>어떤 장면</em>을 <br>빌려 갈까요?</h1>
        <p class="rack-lead">테이프를 꺼내 뒷면을 읽고, 데크에 넣으면 이 TV에서 바로 재생됩니다.</p>
      </div>
      <nav class="filters" id="filters" aria-label="작품 분류"></nav>
      <div class="shelf-wrap"><ul class="shelf" id="shelf" aria-label="테이프 선반"></ul><div class="shelf-board" aria-hidden="true"></div></div>
      <p class="rack-hint" aria-hidden="true"><span class="desk-only">← → 로 고르고 Enter로 꺼내기</span><span class="touch-only">옆으로 밀어 고르고, 눌러서 꺼내기</span></p>
    </section>
  </main>
  <footer class="foot"><span>Scene &amp; Stage Archive</span><span>원본 작품과 원본 저장소는 각 제작처에서 그대로 운영됩니다.</span></footer>
</div>
<dialog class="inspect" id="inspect" aria-labelledby="ins-title"></dialog>
<dialog class="guide" id="guide" aria-labelledby="guide-title">
  <div class="guide-card">
    <button class="ins-close" id="close-guide" aria-label="안내 닫기">${icon('close')}</button>
    <p class="kicker"><i></i>HOW TO RENT</p>
    <h2 id="guide-title">이용 안내</h2>
    <ol>
      <li><b>고르기</b> 선반의 테이프를 가리키면 TV에 미리보기가 나옵니다. 방향키나 밀기로도 고를 수 있습니다.</li>
      <li><b>꺼내 보기</b> 테이프를 누르면 손에 듭니다. 끌어서 돌리고, 눌러서 뒷면의 대여 카드를 확인하세요.</li>
      <li><b>데크에 넣기</b> 테이프가 데크에 들어가면 이 TV에서 바로 재생됩니다. 끝까지 보면 대여 카드에 도장이 찍힙니다.</li>
    </ol>
    <p class="guide-keys"><kbd>Space</kbd> 재생·정지 <kbd>←</kbd><kbd>→</kbd> 10초 이동 <kbd>M</kbd> 소리 <kbd>F</kbd> 전체 화면 <kbd>Esc</kbd> 닫기</p>
  </div>
</dialog>
<p id="announce" class="sr" aria-live="polite" aria-atomic="true"></p>`;

export function inspect(w: Work, related: Work[]) {
  return `<div class="ins-wrap" style="${vars(w)}">
    <button class="ins-close" id="ins-close" aria-label="선반에 돌려놓기">${icon('close')}</button>
    <div class="ins-stage">
      <div class="case-orbit" id="case-orbit">
        <div class="case" id="case">
          <div class="face front">${cover(w)}</div>
          <div class="face back">${back(w)}</div>
          <div class="face side-l">${spine(w)}</div>
          <div class="face side-r"></div>
          <div class="face side-t"></div>
          <div class="face side-b"></div>
        </div>
        <i class="case-glare" aria-hidden="true"></i>
      </div>
      <p class="ins-tip" aria-hidden="true">끌어서 돌려 보기 · 눌러서 뒤집기</p>
    </div>
    <div class="ins-info">
      <p class="kicker"><i></i>TAPE NO. ${e(w.id)} · ${categoryName(w)}</p>
      <h2 id="ins-title" tabindex="-1">${e(w.title)}</h2>
      <p class="ins-sub" lang="en">${e(w.subtitle)}</p>
      <p class="ins-desc">${e(w.description)}</p>
      <dl class="ins-meta">
        <div><dt>상영 시간</dt><dd>${runtimeText(w.runtime)}</dd></div>
        <div><dt>${w.artist ? '아티스트' : '원작'}</dt><dd>${e(w.artist || w.sourceTitle)}</dd></div>
        <div><dt>작품 출처</dt><dd>${e(w.credits)}</dd></div>
        <div><dt>감상 포인트</dt><dd>${w.tags.map(e).join(' · ')}</dd></div>
      </dl>
      <div class="ins-actions">
        <button class="btn-insert" id="ins-play">${icon('play')}<span>데크에 넣고 감상</span></button>
        <button class="btn-ghost" id="ins-flip" aria-pressed="false">${icon('flip')}<span>뒷면 보기</span></button>
      </div>
      <p class="ins-fine">${e(w.rights)} <a href="${e(w.originalUrl)}" target="_blank" rel="noopener noreferrer">원본 서비스${icon('out')}</a><br>아카이브 표지는 AI로 제작했습니다.</p>
      ${
        related.length
          ? `<div class="ins-related"><p class="mini-head">함께 빌려 간 테이프</p><div class="related-row">${related
              .map(
                (r) =>
                  `<a class="related" href="/works/${e(r.slug)}" data-route style="${vars(r)}"><img src="${e(r.cover)}" alt=""><span><small>SS–${e(r.id)} · ${categoryName(r)}</small><b>${e(r.title)}</b></span></a>`,
              )
              .join('')}</div></div>`
          : ''
      }
    </div>
  </div>`;
}

export function previewCard(w: Work) {
  return `<img src="${e(w.cover)}" alt="" draggable="false"><span class="pv-card"><small>SS–${e(w.id)} · ${categoryName(w)}</small><b>${e(w.title)}</b><span>${e(w.subtitle)}</span></span>`;
}

export function cassette(w: Work) {
  return `<span class="cs-window"><i></i><i></i></span><span class="cs-label"><b>${e(w.spine)}</b><small>SS–${e(w.id)} · SP</small></span>`;
}

export const missing = () =>
  `<div class="missing"><p class="kicker"><i></i>NO SIGNAL</p><h2>이 테이프는 선반에 없습니다</h2><a href="/" data-route class="btn-ghost">${icon('left')}<span>선반으로 돌아가기</span></a></div>`;

export const relatedOf = (w: Work) =>
  w.relatedIds.map((id) => works.find((t) => t.id === id)).filter((t): t is Work => !!t);
export { visible };
