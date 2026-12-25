// 거리와 비디오 가게가 공용 부분 글꼴(src/street/fonts, #102)을 한 번만 받는다.
// 고운바탕·고운돋움의 전체 CSS는 이 글꼴을 쓸 수 없을 때와 원작에서만 받는다.
// 진입점(entry.ts)이 일찍 불러 번들을 받는 동안 함께 받고, 간판을 그리기 전에 fontsReady(labels.ts)가 기다린다.
import { STREET_FONTS } from './fonts/street-fonts';

let ready: Promise<unknown> | null = null;
const fallback = () => Promise.all([
  import('@fontsource/gowun-batang/400.css'),
  import('@fontsource/gowun-batang/700.css'),
  import('@fontsource/gowun-dodum/400.css'),
]).catch(() => {});
export function streetFonts() {
  if (ready) return ready;
  try {
    const faces = STREET_FONTS.map(
      (f) => new FontFace(f.family, `url(${f.url}) format('woff2')`, { weight: f.weight, unicodeRange: f.unicodeRange, display: 'swap' }),
    );
    for (const f of faces) document.fonts.add(f);
    ready = Promise.all(faces.map((f) => f.load().catch(error => {
      // 받지 못한 글꼴이 같은 이름의 대체 글꼴보다 우선하지 않도록 등록을 해제한다.
      document.fonts.delete(f);
      throw error;
    }))).catch(fallback);
  } catch {
    // FontFace가 없는 브라우저: @fontsource 조각으로 그린다
    ready = fallback();
  }
  return ready;
}

// 이 모듈을 불러오는 순간 등록한다: 불 켜는 막(loading.ts)이 글자를 그리기 전이어야 막의 글자도 이 글꼴에서 온다
streetFonts();
