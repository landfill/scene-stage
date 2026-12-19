import { locations } from './solar-zones';

// Use the representative city of the device time zone. No GPS or remote lookup.
// Fixed-offset zones have no city, so use the local meridian at a mid-latitude.
const rad = Math.PI / 180;
function sunPosition(now: Date, zone: string) {
  const point = locations[zone];
  const lat = (point ? point[0] / 100 : 35) * rad;
  const lon = point ? point[1] / 100 : -now.getTimezoneOffset() / 4;
  // Low-precision solar coordinates (US Naval Observatory). Continuous UTC days
  // since J2000 keep the sky independent of midnight and wall-clock DST jumps.
  const d = now.getTime() / 86400000 - 10957.5;
  const anomaly = rad * (357.529 + 0.98560028 * d);
  const lambda = rad * (280.459 + 0.98564736 * d + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly));
  const tilt = rad * (23.439 - 0.00000036 * d);
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(tilt) * Math.sin(lambda));
  const angle = rad * (280.46061837 + 360.98564736629 * d + lon) - ra;
  const east = -Math.cos(dec) * Math.sin(angle);
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angle);
  const north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(angle);
  return { east, up, north, elevation: Math.asin(Math.max(-1, Math.min(1, up))) / rad };
}

const fade = (start: number, end: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
};

export function localTime(now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const h = now.getHours(), m = now.getMinutes();
  const minutes = m + now.getSeconds() / 60;
  const hour = h + minutes / 60;
  const sun = sunPosition(now, zone);
  const alt = sun.elevation;
  // The disc sets before the blue hour ends. Windows light up first, then lamps.
  const direct = fade(-0.83, 11, alt);
  const day = fade(-11, 12, alt);
  const twilight = fade(-10, -1, alt) * (1 - fade(-1, 10, alt));
  const dawn = twilight * fade(-0.12, 0.12, sun.east);
  const dusk = twilight - dawn;
  const label = alt <= -10 ? '밤' : alt >= 10 ? '낮' : sun.east > 0 ? '아침' : '해 질 녘';
  return {
    hour, day, dawn, dusk, direct, sun, label,
    display: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'),
    minuteAngle: -minutes * Math.PI / 30,
    hourAngle: -(hour % 12) * Math.PI / 6,
    lamps: 1 - fade(-11, 3, alt),
    windows: 1 - fade(-6, 9, alt),
  };
}

export type StreetTime = ReturnType<typeof localTime>;
