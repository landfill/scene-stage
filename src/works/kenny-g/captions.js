// 화면 문구: 기억 장면 위에 한 줄씩 덧붙여 나타났다가 함께 사라진다. 영문이 위, 한글이 바로 아래(작게).
// at: 놓일 모서리(tl/tr/bl/br, 그 샷에서 인물과 빛을 피한 자리), ink: 그 자리의 배경 밝기에 대비되는 글자색(light = 어두운 배경 위 밝은 글자, dark = 밝은 배경 위 어두운 글자),
// lines: [나타나는 시각(초), 영문, 한글], out: 사라지기 시작하는 시각. 시각은 director.js 의 샷 시간표에 맞춘다
export const CAPTIONS = [
  // 드라이브 (30–40): 밝은 노을 하늘
  { at: 'tl', ink: 'dark', out: 38.6, lines: [
    [31.4, 'To my world, fading into gray,', '잿빛으로 식어가던 나의 세상에'],
    [34.4, 'your knock at the door — and roses in bloom.', '당신이 두드린 문, 피어난 장미.']] },
  // 언덕 위의 집 (47–56): 어두운 담장
  { at: 'br', ink: 'light', out: 54.6, lines: [
    [48.4, 'No tomorrow was ever promised —', '약속된 내일은 없어도'],
    [51.0, 'so today, as if forever.', '오늘을, 영원처럼.']] },
  // 해변, 둘이 걷는다 (76–86): 햇빛에 바랜 하늘
  { at: 'tr', ink: 'dark', out: 84.6, lines: [
    [77.4, 'Wherever your fingertips touched,', '그대 손끝이 닿은 자리마다'],
    [80.4, 'a miracle that never once hurt.', '단 한 번도 아프지 않던 기적.']] },
  // 춤 (106–113.5): 어두운 실내
  { at: 'bl', ink: 'light', out: 112.4, lines: [
    [107.2, "The clearest moment in each other's eyes —", '서로의 눈동자에 비친 가장 맑은 순간,'],
    [109.8, 'carved in haste upon the heart.', '서둘러 마음에 새기던 밤.']] },
  // 나란히 앉은 의자, 손을 맞잡는다 (149–157): 보랏빛 저녁 하늘
  { at: 'tl', ink: 'light', out: 155.8, lines: [
    [150.4, 'Dusk settling over our cottage by the sea —', '바닷가 오두막에 내려앉는 저녁 어스름,'],
    [153.0, 'every breath, in your name.', '당신의 이름으로 쉬던 숨.']] },
  // 빈 옆자리 (199–207): 저녁 하늘에 어두운 나무가 걸친다
  { at: 'tr', ink: 'light', out: 205.6, lines: [
    [200.4, 'Though the sunset fell too soon,', '너무 일찍 저무는 노을이라 하여'],
    [203.0, 'how could I forget — that splendor.', '어찌 잊을까, 그 찬란함을.']] },
  // 엔딩: 혼자 걷는 해변 (214–222, 밝은 모래) → 저녁 어스름 (229–236) → 밤바다 (248.6–)
  { at: 'bl', ink: 'dark', out: 220.8, lines: [
    [215.4, 'Over the sound of breaking waves,', '부서지는 파도 소리 위로'],
    [218.0, 'a melody drifts faintly away.', '아스라이 번져가는 멜로디.']] },
  { at: 'tl', ink: 'light', out: 234.4, lines: [
    [230.6, 'Do not grieve, my love.', '슬퍼하지 말아요, 나의 사랑.']] },
  { at: 'tr', ink: 'light', out: 260.0, lines: [
    [251.6, 'In the very heart of our brightest spring,', '가장 눈부신 봄날의 한가운데서,'],
    [255.2, 'we had already lived forever.', '우리는 이미 영원을 살았으니까요.']] },
];

const IN = 1.5, OUT = 1.2;
const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// 시각 T 만으로 상태를 정하므로 탐색·일시정지에도 그대로 맞는다. T < 0 이면 모두 숨긴다
export function createCaptions(root) {
  const items = CAPTIONS.map((c) => {
    const box = document.createElement('div'); box.className = `cap ${c.at} ${c.ink}`; box.style.display = 'none';
    const ps = c.lines.map(([t, en, ko]) => {
      const p = document.createElement('div'); p.className = 'ln'; p.style.opacity = '0';
      for (const [cls, text, lang] of [['en', en, 'en'], ['ko', ko, 'ko']]) { const e = document.createElement('p'); e.className = cls; e.lang = lang; e.textContent = text; p.appendChild(e); }
      box.appendChild(p); return { p, t, o: 0 };
    });
    root.appendChild(box);
    return { box, ps, t0: c.lines[0][0], out: c.out, on: false };
  });
  // 첫 문구가 뜨기 전에 글꼴을 받아 둔다: 필요한 글자 조각만 미리 내려받아 뜨는 순간 글꼴이 바뀌지 않게
  if (document.fonts && document.fonts.load) {
    document.fonts.load("italic 700 1em 'Gowun Batang'", CAPTIONS.flatMap((c) => c.lines.map((l) => l[2])).join('')).catch(() => {});
    document.fonts.load("italic 600 1em 'Inter'", CAPTIONS.flatMap((c) => c.lines.map((l) => l[1])).join('')).catch(() => {});
  }
  return function update(T) {
    for (const it of items) {
      const on = T >= it.t0 && T < it.out + OUT;
      if (on !== it.on) { it.on = on; it.box.style.display = on ? '' : 'none'; }
      if (!on) continue;
      const fall = 1 - sstep(it.out, it.out + OUT, T);
      for (const l of it.ps) {
        const k = sstep(l.t, l.t + IN, T), o = Math.round(k * fall * 100) / 100;
        if (o !== l.o) { l.o = o; l.p.style.opacity = String(o); l.p.style.transform = `translateY(${((1 - k) * 0.35).toFixed(3)}em)`; }
      }
    }
  };
}
