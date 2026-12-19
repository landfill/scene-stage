// 다섯 번지에 붙는 작은 간판. 거리에서 보이는 건물과 같은 실루엣을 쓴다.
import type { VenueId } from './layout';

const buildings: Record<VenueId, string> = {
  hall: `<path d="M6 42V17h8v-5h9V7h18v5h9v5h8v25M3 43h58M6 21h52M10 25v12m4-12v12m4-12v12m28-12v12m4-12v12m4-12v12M23 41V25h18v16M27 41V30h10v11m-5-11v11M20 39h24M17 17h30"/>
    <path class="lit" d="M8 23h12v15H8zM44 23h12v15H44zM24 26h16v12H24z"/><path d="M28 11v3m4-3v3m4-3v3"/>`,
  bar: `<path d="M6 42V21l14-9v9l14-9v9l14-9v9h10v21M3 43h58M52 20 53 5h4l1 15M51 5h8M6 24h52"/>
    <path class="lit" d="M10 41V32a4 4 0 0 1 8 0v9m4 0V32a4 4 0 0 1 8 0v9m5 0V32a4 4 0 0 1 8 0v9m4 0V32a4 4 0 0 1 8 0v9"/>
    <path d="M10 34h8m4 0h8m5 0h8m4 0h8M10 38h8m4 0h8m13 0h8M15 8V5m-1 3a1 1 0 1 0 0 .01"/>`,
  cinema: `<path d="M4 43h56M9 42V17L31 7l14 6M44 42h13V21h-6M12 19h31M14 41V31h25v10m-19-9v9m6-9v9m7-9v9m14-13v13m5-13v13"/>
    <path class="lit" d="M5 21h40l-3 7H8zM45 6h7v19h-7z"/><path d="M10 24.5h27M22 15h9m17-6v1m0 4v1m0 4v1"/>`,
  gallery: `<path d="M4 43h56M9 38V14h34v8h12v16M6 38h52M8 40.5h48M14 14V9h34v12M14 22h41M19 27h12v11M25 27v11M36 25h14v10H36z"/>
    <path class="lit" d="M10 15h32v6H10zM20 28h10v9H20zM37 34l4-5 3 3 2-1 3 3Z"/><path d="M14 17v2m4-2v2m4-2v2"/>`,
  cafe: `<path d="M4 43h56M9 42V15h46v27M7 15v-4h50v4M12 11V7h40v4M9 26h46M26 42V30h12v12M32 30v12M13 29h9v9h-9zm29 0h9v9h-9zM13 34h9m20 0h9"/>
    <path class="lit" d="m32 2 7 10-7 10-7-10zM12 18h10v5H12zM42 18h10v5H42zM27 31h10v10H27z"/>`,
};
export const facade = (id: VenueId) =>
  `<svg class="street-icon" viewBox="0 0 64 48" stroke="currentColor" fill="none" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${buildings[id]}</svg>`;

const paths = {
  compass: '<circle cx="12" cy="12" r="10" stroke-width="1.15"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2" stroke-width="1.2"/><g class="needle" stroke-width="1"><path d="M12 4.7 15 13l-3-1.2L9 13z" fill="currentColor"/><path d="M9 13l3 6.3 3-6.3" opacity=".75"/></g>',
  glass: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  tv: '<rect x="2" y="6" width="20" height="14" rx="3"/><path d="m8 2 4 4 4-4M7 20v2m10-2v2M18 10v.6m0 3v.6"/><rect x="5" y="9" width="10" height="8" rx="2"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3z"/><path class="on" d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="off" d="m16 10 5 5m0-5-5 5"/>',
  play: '<path fill="currentColor" d="m7 4 12 8-12 8z"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  forward: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  back: '<path d="M21 12H4m7-7-7 7 7 7"/>',
  game: '<path d="M8 6h8c3 0 4 3 5 8s-1 6-5 2H8c-4 4-6 3-5-2s2-8 5-8ZM8 9v5m-2.5-2.5h5M15 12v.1m2-2v.1"/>',
  jump: '<path d="m4 5 11 7-11 7zM19 5v14"/>',
  download: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
};
export const icon = (key: keyof typeof paths) => `<svg class="st-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;

export const identity = `<svg class="st-emblem" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round">
  <path d="M4 40h40M8 37V22a16 16 0 0 1 32 0v15M12 37V22a12 12 0 0 1 12-12M16 37V22a8 8 0 0 1 7-8M26 34h10V21"/>
  <path d="M31 6c1 8 2 9 9 10-7 1-8 2-9 10-1-8-2-9-9-10 7-1 8-2 9-10Z" stroke="none" fill="currentColor"/>
  <path d="m12 36 9-7h10l-7 7H12Z" fill="currentColor" opacity=".7"/>
</svg><span lang="en">Scene Stage</span>`;
