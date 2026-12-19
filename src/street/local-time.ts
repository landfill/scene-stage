// 위치 권한이나 네트워크 없이 기기의 시간대와 DST 규칙을 따른다.
// 분침·시침과 풍경은 같은 순간에서 계산하고, 애니메이션 누적 시간과 분리한다.
const fade = (start: number, end: number, hour: number) => {
  const t = Math.max(0, Math.min(1, (hour - start) / (end - start)));
  return t * t * (3 - 2 * t);
};
export function localTime(now = new Date()) {
  const h = now.getHours(), m = now.getMinutes();
  const minutes = m + now.getSeconds() / 60;
  const hour = h + minutes / 60;
  const day = fade(5, 8, hour) - fade(17, 20, hour);
  const dawn = fade(5, 6.6, hour) - fade(6.6, 9, hour);
  const dusk = fade(16, 18.3, hour) - fade(18.3, 20, hour);
  return {
    hour, day, dawn, dusk,
    label: hour < 5 || hour >= 20 ? '밤' : hour < 9 ? '아침' : hour < 17 ? '낮' : '해 질 녘',
    display: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'),
    minuteAngle: -minutes * Math.PI / 30,
    hourAngle: -(hour % 12) * Math.PI / 6,
    lamps: 1 - fade(5.4, 7.4, hour) + fade(17.8, 19.7, hour),
    windows: 1 - fade(6, 8, hour) + fade(16.6, 18.7, hour),
  };
}
export type StreetTime = ReturnType<typeof localTime>;
