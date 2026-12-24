import { BEDS, CLOCK_TOWER, LAMPS, SCULPTURE, START, TREES, WALK, type Rect, type Venue } from './layout';

type Point = { x: number; z: number };
export type Location = Point & { yaw: number; path?: (to: Venue) => Point[] };

// 3D 공간과 같은 축, 미터당 5.5칸. 건물 이름은 길을 가리지 않게 실제 정면 바깥에 둔다.
const scale = 5.5;
const X = (x: number) => +(200 + scale * x).toFixed(1);
const Y = (z: number) => +(201 + scale * z).toFixed(1);
const point = (p: Point) => `${X(p.x)},${Y(p.z)}`;
const block = (r: Rect) =>
  `<rect x="${X(r.x0)}" y="${Y(r.z0)}" width="${X(r.x1) - X(r.x0)}" height="${Y(r.z1) - Y(r.z0)}" rx="2"/>`;

function base() {
  return `<svg aria-hidden="true" viewBox="0 0 400 400" fill="none" class="st-plan">
    <defs>
      <pattern id="plan-grid" width="22" height="22" patternUnits="userSpaceOnUse">
        <path d="M22 0H0V22" stroke="#cec9ac" stroke-opacity=".13"/>
      </pattern>
      <pattern id="plan-bed" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <rect width="6" height="6" fill="#203a38"/><path d="M0 0V6" stroke="#71b396" opacity=".35"/>
      </pattern>
      <radialGradient id="plan-glow"><stop stop-color="#ffd084" stop-opacity=".54"/><stop offset="1" stop-color="#ffbd73" stop-opacity="0"/></radialGradient>
    </defs>
    <path d="M0 0H400V400H0z" fill="url(#plan-grid)"/>
    <g stroke="#d4c9a8" stroke-opacity=".2" stroke-linejoin="round">
      <path d="M-8 68H86V28H48V-8M314 -8V68H408M0 196H121V281H79V340H0M400 196H276V275H338V317H410M49 410V365H123V410M402 357H289V408"/>
      <path d="M-8 79H94V10H102V50H298V-8M308 79H410M0 182H93V90H-10M408 182H309V90H405M-8 348H91V293H137V400M408 328H299V283H263V407"/>
      <path d="M-10 210H44V270H-10M58 210H111V270H58ZM382 210H287V264H381ZM0 282H69V329H-8M356 317V278H402M400 369H302V405" fill="#e0b672" fill-opacity=".045"/>
    </g>
    <g stroke="#d5b989" stroke-opacity=".5">${WALK.map(block).join('')}</g>
    <g fill="#393747">${WALK.map(block).join('')}</g>
    <g fill="url(#plan-bed)" stroke="#649580" stroke-width=".6">${BEDS.map(block).join('')}</g>
    <path d="M182 196V373M214 196V373M129 67H271V191H129Z" stroke="#bfb5b0" opacity=".29" stroke-dasharray="2 4"/>
    <g transform="translate(${point(SCULPTURE)})" stroke="#bc9c69">
      <circle r="22" stroke-dasharray="1 3"/><circle r="17" opacity=".5"/>
      <circle r="11" fill="#252738"/><path d="m0-8 3 5 5 3-5 3-3 5-3-5-5-3 5-3Z" fill="#ffd795"/>
    </g>
    <g transform="translate(${point(CLOCK_TOWER)})" stroke="#cabda9"><circle r="7" fill="#242335"/><path d="M0-5V0L4 2"/></g>
    ${TREES.map(t => `<g transform="translate(${point(t)}) scale(${t.size})" stroke="#6d9d89" fill="#203d39">
      <circle r="10"/><circle cy="-4" cx="-3" r="6" stroke-width=".5"/><path d="M-4 1 1 5 7-2" fill="none" opacity=".6"/></g>`).join('')}
    ${LAMPS.map(l => `<g transform="translate(${point(l)})"><circle r="9" fill="url(#plan-glow)"/><circle r="1.5" fill="#ffdda4"/></g>`).join('')}
    <g transform="translate(358 36)" stroke="#efd099">
      <circle r="14" opacity=".4"/><path d="M0-20V20M-20 0H20" opacity=".35"/>
      <path d="M0-12 5 9 0 5-5 9Z"/><path d="M0-12 5 9 0 5Z" fill="#efd099"/>
    </g>
    <g class="plan-path" stroke-linejoin="round" stroke-linecap="round">
      <polyline stroke="#1a1422" stroke-width="5"/><polyline stroke="#ffdb96" stroke-width="2.5" stroke-dasharray="3 5"/>
      <circle r="4.5" fill="#ffdc92" stroke="#583818" stroke-width="2"/>
    </g>
    <g class="plan-here">
      <path d="M0 0-17-25Q0-36 17-25Z" fill="#a5edff" opacity=".22"/>
      <circle r="14" fill="#57d6ff" fill-opacity=".19" stroke="#99ebff" stroke-opacity=".41"/>
      <circle r="9" fill="#87e5ff" stroke="white" stroke-width="1.5"/>
      <path d="M0-6 4.5 4 0 2-4.5 4Z" fill="#202137"/>
    </g>
  </svg>`;
}

/** 처음 펼칠 때만 지도를 만들고, 장소를 바꿀 때는 현재 위치와 걸을 길만 고친다. */
export function drawGuideMap(container: HTMLElement, here: Location = START, to?: Venue) {
  if (!container.firstChild) container.innerHTML = base();
  container.querySelector('.plan-here')!.setAttribute('transform', `translate(${point(here)}) rotate(${-here.yaw * 180 / Math.PI})`);
  const line = container.querySelector('.plan-path')!;
  const steps = to && here.path?.(to);
  line.setAttribute('visibility', steps?.length ? 'visible' : 'hidden');
  if (!steps?.length) return '';
  const route = [here, ...steps];
  const points = route.map(point).join(' ');
  line.querySelectorAll('polyline').forEach(p => p.setAttribute('points', points));
  line.querySelector('circle')!.setAttribute('transform', `translate(${point(steps[steps.length - 1])})`);
  const distance = steps.reduce((m, p, i) => m + Math.hypot(p.x - route[i].x, p.z - route[i].z), 0);
  return distance < 1 ? '바로 앞' : `약 ${Math.round(distance)} m`;
}
