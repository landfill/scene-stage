// 끝까지 본 작품 표식(#124): 거리 감상실에서 끝까지 보면 대여 카드(ss-rental)에 기록하고,
// 포스터 모서리(반쪽 입장권)·안내판(줄 끝 표식)·모바일 펼친 안내판·#bill(스크린리더)에 표시한다.
import { test, expect } from '@playwright/test';

const street = (page) => page.locator('#street');

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function open(page, path = '/?q=low&npc=0') {
  await page.goto(path);
  await expect(street(page)).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
}

const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);

async function expectPlaying(page) {
  const venue = page.locator('#venue');
  await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 180_000 });
  const now = venue.locator('.v-now');
  const a = seconds(await now.textContent());
  await expect.poll(async () => seconds(await now.textContent()), { timeout: 20_000 }).toBeGreaterThan(a);
}

async function seekToEnd(page) {
  const venue = page.locator('#venue');
  await venue.locator('.v-seek').evaluate((s) => {
    s.value = String(Number(s.max) - 1);
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if ((await venue.getAttribute('data-phase')) === 'paused') await venue.locator('.v-play').click();
  await expect(venue).toHaveAttribute('data-phase', 'ended', { timeout: 30_000 });
}

function koreanDate(iso) {
  const [, m, d] = iso.split('-');
  return `${Number(m)}월 ${Number(d)}일에 봄`;
}

async function waitFrames(page, n = 3) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let left = count;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    n,
  );
}

test.describe.configure({ timeout: 300_000 });

test('감상실 ended 기록·중복 방지·다시 보기·다음 작품 전환 및 새로고침 없는 즉시 반영과 /video 대여 카드 공유', async ({ page, isMobile }) => {
  test.skip(isMobile, '감상실 완료·재재생·다음 작품·픽셀 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const coverLoaded = page.waitForResponse((r) => r.url().includes('/covers/love-affair.webp') && r.status() === 200);
  await open(page, '/works/love-affair?q=low&npc=0');
  await coverLoaded;
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await waitFrames(page, 6);

  // 초기 상태: 기록 없음
  expect(await page.evaluate(() => localStorage.getItem('ss-rental'))).toBeNull();
  await expect(page.locator('#bill .bill-watched')).toHaveCount(0);
  await expect(page.locator('.poster[data-work="love-affair"]')).not.toHaveAttribute('data-watched', /.+/);
  await expect(page.locator('#sign .line[data-work="love-affair"]')).not.toHaveAttribute('data-watched', /.+/);

  // 보기 전 포스터 오른쪽 위 모서리 캡처
  const posterBox = await page.locator('.poster[data-work="love-affair"]').boundingBox();
  expect(posterBox).not.toBeNull();
  const cornerClip = {
    x: Math.max(0, Math.floor(posterBox.x + posterBox.width * 0.52)),
    y: Math.max(0, Math.floor(posterBox.y)),
    width: Math.max(16, Math.ceil(posterBox.width * 0.48)),
    height: Math.max(16, Math.ceil(posterBox.height * 0.34)),
  };
  const beforeCorner = await page.locator('#view').screenshot({ clip: cornerClip });

  // 입장 → 끝까지 재생
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);

  const card1 = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(card1['love-affair']).toHaveLength(1);
  const iso = card1['love-affair'][0];
  expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const todayText = koreanDate(iso);

  // 같은 종료 상태에 머물러도 중복 기록되지 않는다
  await page.waitForTimeout(1000);
  const cardSame = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(cardSame['love-affair']).toHaveLength(1);

  // 다시 보기로 새로 끝까지 재생하면 1건 더 기록된다
  await venue.getByRole('button', { name: '다시 보기', exact: true }).click();
  await expect(venue).toHaveAttribute('data-phase', 'playing');
  await seekToEnd(page);
  const card2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(card2['love-affair']).toHaveLength(2);

  // 다음 상영(1917)으로 넘어가 끝까지 보면 1917도 기록된다
  await venue.locator('.v-next').click();
  await expect(page).toHaveURL(/\/works\/1917\/play/);
  await expectPlaying(page);
  await seekToEnd(page);
  const card3 = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
  expect(card3['love-affair']).toHaveLength(2);
  expect(card3['1917']).toHaveLength(1);

  // 새로고침 없이 거리로 복귀 → #bill·포스터·안내판 즉시 반영
  await venue.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#curtain')).not.toHaveClass(/on/);
  await expect(page.locator('#bill h3')).toHaveText('1917');
  await expect(page.locator('#bill .bill-watched')).toHaveText(todayText);
  await expect(page.locator('.poster[data-work="1917"]')).toHaveAttribute('data-watched', card3['1917'][0]);
  await expect(page.locator('.poster[data-work="love-affair"]')).toHaveAttribute('data-watched', iso);
  await expect(page.locator('#sign .line[data-work="1917"]')).toHaveAttribute('data-watched', card3['1917'][0]);
  await expect(page.locator('#sign .line[data-work="love-affair"]')).toHaveAttribute('data-watched', iso);
  await expect(page.locator('#sign .line[data-work="love-affair"] .sr')).toHaveText(`Love Affair — 24번가 극장에서 보기, ${todayText}`);
  await expect(page.locator('#sign .line[data-work="1917"] .sr')).toHaveText(`1917 — 24번가 극장에서 보기, ${todayText}`);
  await expect(page.locator('#sign .line[data-work="ai-popup-book"]')).not.toHaveAttribute('data-watched', /.+/);

  // 새로고침 없이 Love Affair 포스터로 돌아오면 모서리에 반쪽 입장권 오버레이가 그려져 있다
  await page.locator('#poster-prev').click();
  await expect(page.locator('#bill h3')).toHaveText('Love Affair');
  await expect(page.locator('#bill .bill-watched')).toHaveText(todayText);
  await expect(page.locator('#curtain')).not.toHaveClass(/on/);
  await waitFrames(page, 6);
  const afterCorner = await page.locator('#view').screenshot({ clip: cornerClip });
  expect(afterCorner.equals(beforeCorner), '본 작품의 포스터 모서리 표식이 즉시 표시되어야 한다').toBe(false);

  // /video 화면과 ss-rental 대여 카드 기록 공유 확인
  await page.goto('/video/works/love-affair');
  await expect(page.locator('.face.back .stamp-cell b')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('다음 방문 시 ss-rental 기록이 안내판(3D 텍스처)·포스터·#bill에 유지된다', async ({ page, isMobile }) => {
  test.skip(isMobile, '3D 안내판·포스터 재방문 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // 먼저 기록이 없는 상태의 들머리 안내판 기준 캡처
  await open(page, '/?shot=sign-entry&q=low&npc=0');
  await expect(street(page)).toHaveAttribute('data-shot', 'ready', { timeout: 60_000 });
  await waitFrames(page, 4);
  const signBefore = await page.locator('#view').screenshot();

  // ss-rental 기록 주입 후 재방문
  await page.addInitScript(() => {
    localStorage.setItem(
      'ss-rental',
      JSON.stringify({
        'love-affair': ['2026-12-08'],
        'slow-afternoon-waltz': ['2026-03-05'],
      }),
    );
  });

  await open(page, '/?shot=sign-entry&q=low&npc=0');
  await expect(street(page)).toHaveAttribute('data-shot', 'ready', { timeout: 60_000 });
  await waitFrames(page, 4);
  const signAfter = await page.locator('#view').screenshot();
  expect(signAfter.equals(signBefore), '안내판 텍스처에 본 작품 줄 끝 표식이 반영되어야 한다').toBe(false);

  // 일반 거리 진입에서 안내판 접근성 이름 확인
  await open(page, '/?q=low&npc=0');
  const nav = page.getByRole('navigation', { name: '표지판' });
  await expect(nav.getByRole('button', { name: 'Love Affair — 24번가 극장에서 보기, 12월 8일에 봄', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '느린 오후의 왈츠 · Slow Afternoon Waltz — 88번가 피아노홀에서 보기, 3월 5일에 봄', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '1917 — 24번가 극장에서 보기', exact: true })).toBeVisible();

  // 극장 포스터 앞: #bill에 '12월 8일에 봄'
  await open(page, '/works/love-affair?q=low&npc=0');
  await expect(page.locator('#bill .bill-watched')).toHaveText('12월 8일에 봄');
  await expect(page.locator('.poster[data-work="love-affair"]')).toHaveAttribute('data-watched', '2026-12-08');
  await expect(page.locator('.poster[data-work="1917"]')).not.toHaveAttribute('data-watched', /.+/);

  // 피아노홀(hallPoster CanvasTexture) 포스터 앞: #bill에 '3월 5일에 봄'
  await open(page, '/works/slow-afternoon-waltz?q=low&npc=0');
  await expect(page.locator('#bill .bill-watched')).toHaveText('3월 5일에 봄');
  await expect(page.locator('.poster[data-work="slow-afternoon-waltz"]')).toHaveAttribute('data-watched', '2026-03-05');
  expect(errors).toEqual([]);
});

test('휴대폰: 크게 펼친 안내판(#sign-sheet)에도 본 작품 표식과 스크린리더 날짜가 일관되게 반영된다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '모바일 펼친 안내판 전용');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('ss-rental', JSON.stringify({ 'love-affair': ['2026-12-08'] }));
  });

  await open(page, '/?q=low&npc=0');
  await page.locator('#sign .line').first().tap();
  const dialog = page.getByRole('dialog', { name: '아트스트리트 안내판' });
  await expect(dialog).toBeVisible();

  const watchedLine = dialog.locator('.sheet-line[data-work="love-affair"]');
  await expect(watchedLine).toHaveAttribute('data-watched', '2026-12-08');
  await expect(watchedLine).toHaveAccessibleName('Love Affair — 24번가 극장에서 보기, 12월 8일에 봄');
  await expect(watchedLine.locator('.sheet-mark svg')).toBeVisible();

  const unwatchedLine = dialog.locator('.sheet-line[data-work="1917"]');
  await expect(unwatchedLine).not.toHaveAttribute('data-watched', /.+/);
  await expect(unwatchedLine).toHaveAccessibleName('1917 — 24번가 극장에서 보기');
  await expect(unwatchedLine.locator('.sheet-mark')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('localStorage가 차단된 환경에서도 오류 없이 표식만 생략하고 감상·거리 이동이 정상 동작한다', async ({ page, isMobile }) => {
  test.skip(isMobile, '저장소 차단 폴백 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
  });

  await open(page, '/works/parting-stone?q=low&npc=0');
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#bill .bill-watched')).toHaveCount(0);
  await expect(page.locator('.poster[data-work="parting-stone"]')).not.toHaveAttribute('data-watched', /.+/);

  // 감상실 입장 → 끝까지 재생 → 복귀 → 거리 이동까지 오류 없음
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);
  await venue.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(venue).toBeHidden();
  await expect(street(page)).toHaveAttribute('data-mode', 'front');
  await expect(page.locator('#bill .bill-watched')).toHaveCount(0);
  await expect(page.locator('.poster[data-work="parting-stone"]')).not.toHaveAttribute('data-watched', /.+/);
  await expect(page.locator('#sign .line[data-work="parting-stone"]')).not.toHaveAttribute('data-watched', /.+/);

  await page.keyboard.press('Escape');
  await expect(street(page)).toHaveAttribute('data-mode', 'street');
  expect(errors).toEqual([]);
});

test('회귀(P2): 서울 자정 이후(UTC 전날) 관람 종료 시 UTC가 아닌 현지 달력 날짜로 저장·표시된다', async ({ browser, isMobile }) => {
  test.skip(isMobile, '현지 시간대 자정 경계 회귀 검증: 데스크톱 한 번');
  const context = await browser.newContext({
    timezoneId: 'Asia/Seoul',
    viewport: { width: 1440, height: 900 },
    locale: 'ko-KR',
  });
  // UTC 2026-12-09 15:30:00 = Asia/Seoul 2026-12-10 00:30:00
  await context.addInitScript(() => {
    const OrigDate = Date;
    const FIXED_MS = OrigDate.parse('2026-12-09T15:30:00Z');
    window.Date = new Proxy(OrigDate, {
      construct(target, args, newTarget) {
        return args.length === 0 ? Reflect.construct(target, [FIXED_MS], newTarget) : Reflect.construct(target, args, newTarget);
      },
      apply() {
        return new OrigDate(FIXED_MS).toString();
      },
    });
  });

  const page = await context.newPage();
  const errors = collectErrors(page);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '/works/parting-stone?q=low&npc=0');
    await page.locator('#enter').click();
    const venue = page.locator('#venue');
    await expectPlaying(page);
    await seekToEnd(page);

    const card = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental') || '{}'));
    expect(card['parting-stone']).toEqual(['2026-12-10']);

    await venue.getByRole('button', { name: '나가기', exact: true }).click();
    await expect(venue).toBeHidden();
    await expect(page.locator('#bill .bill-watched')).toHaveText('12월 10일에 봄');
    await expect(page.locator('.poster[data-work="parting-stone"]')).toHaveAttribute('data-watched', '2026-12-10');
    await expect(page.locator('#sign .line[data-work="parting-stone"] .sr')).toHaveText('이별하는 돌 — 1번가 갤러리에서 보기, 12월 10일에 봄');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('회귀(P3): 손상된 날짜 문자열은 무시하고 실제 달력의 마지막 유효 날짜만 표식에 사용한다', async ({ page, isMobile }) => {
  test.skip(isMobile, '손상 날짜 필터링 회귀 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem(
      'ss-rental',
      JSON.stringify({
        'love-affair': ['2026-12-08', '2026-02-31'],
        'slow-afternoon-waltz': ['2024-02-29'],
        '1917': ['2026-02-31', '2026-02-29', 'not-a-date', '2026-13-01'],
      }),
    );
  });

  await open(page, '/?q=low&npc=0');
  const nav = page.getByRole('navigation', { name: '표지판' });
  await expect(nav.getByRole('button', { name: 'Love Affair — 24번가 극장에서 보기, 12월 8일에 봄', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '느린 오후의 왈츠 · Slow Afternoon Waltz — 88번가 피아노홀에서 보기, 2월 29일에 봄', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '1917 — 24번가 극장에서 보기', exact: true })).toBeVisible();
  await expect(page.locator('#sign .line[data-work="1917"]')).not.toHaveAttribute('data-watched', /.+/);

  await open(page, '/works/love-affair?q=low&npc=0');
  await expect(page.locator('#bill .bill-watched')).toHaveText('12월 8일에 봄');
  await expect(page.locator('.poster[data-work="love-affair"]')).toHaveAttribute('data-watched', '2026-12-08');
  await expect(page.locator('.poster[data-work="1917"]')).not.toHaveAttribute('data-watched', /.+/);

  await open(page, '/works/1917?q=low&npc=0');
  await expect(page.locator('#bill .bill-watched')).toHaveCount(0);
  await expect(page.locator('.poster[data-work="1917"]')).not.toHaveAttribute('data-watched', /.+/);

  await open(page, '/works/slow-afternoon-waltz?q=low&npc=0');
  await expect(page.locator('#bill .bill-watched')).toHaveText('2월 29일에 봄');

  // /video 대여 카드에서도 손상된 날짜는 제외되고 유효 기록 1건만 보인다
  await page.goto('/video/works/love-affair');
  await expect(page.locator('.face.back .stamp-cell b')).toHaveText(['12.08']);
  expect(errors).toEqual([]);
});

test('회귀(P3): 빈 기록 첫 로딩에서는 반쪽 입장권 텍스처 생성·GPU 업로드가 0회이고 관람 완료 후에만 지연 생성·표시된다', async ({ page, isMobile }) => {
  test.skip(isMobile, '지연 텍스처 생성·GPU 업로드 회귀 검증: 데스크톱 한 번');
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const stubCanvases = new Set();
    const stats = (window.__watchedStubStats = { draws: 0, uploads: 0 });
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (String(text) === '입장권') {
        stubCanvases.add(this.canvas);
        stats.draws++;
      }
      return origFillText.call(this, text, ...rest);
    };
    for (const Ctor of [window.WebGL2RenderingContext, window.WebGLRenderingContext].filter(Boolean)) {
      for (const method of ['texImage2D', 'texSubImage2D']) {
        const orig = Ctor.prototype[method];
        if (typeof orig !== 'function') continue;
        Ctor.prototype[method] = function (...args) {
          const src = args[args.length - 1];
          if (src && stubCanvases.has(src)) stats.uploads++;
          return orig.apply(this, args);
        };
      }
    }
  });

  const coverLoaded = page.waitForResponse((r) => r.url().includes('/covers/love-affair.webp') && r.status() === 200);
  await open(page, '/works/love-affair?q=low&npc=0');
  await coverLoaded;
  await waitFrames(page, 6);

  // 빈 카드 첫 로딩: 배지 캔버스 생성 0회, GPU 업로드 0회
  const beforeStats = await page.evaluate(() => ({ ...window.__watchedStubStats }));
  expect(beforeStats).toEqual({ draws: 0, uploads: 0 });

  const posterBox = await page.locator('.poster[data-work="love-affair"]').boundingBox();
  expect(posterBox).not.toBeNull();
  const cornerClip = {
    x: Math.max(0, Math.floor(posterBox.x + posterBox.width * 0.52)),
    y: Math.max(0, Math.floor(posterBox.y)),
    width: Math.max(16, Math.ceil(posterBox.width * 0.48)),
    height: Math.max(16, Math.ceil(posterBox.height * 0.34)),
  };
  const beforeCorner = await page.locator('#view').screenshot({ clip: cornerClip });

  // 감상 완료 후 복귀: 배지가 지연 생성·업로드되고 화면에 표시된다
  await page.locator('#enter').click();
  const venue = page.locator('#venue');
  await expectPlaying(page);
  await seekToEnd(page);
  await venue.getByRole('button', { name: '나가기', exact: true }).click();
  await expect(venue).toBeHidden();
  await expect(page.locator('#curtain')).not.toHaveClass(/on/);
  await waitFrames(page, 6);

  const afterStats = await page.evaluate(() => ({ ...window.__watchedStubStats }));
  expect(afterStats.draws).toBe(1);
  expect(afterStats.uploads).toBeGreaterThanOrEqual(1);
  const afterCorner = await page.locator('#view').screenshot({ clip: cornerClip });
  expect(afterCorner.equals(beforeCorner), '지연 생성된 반쪽 입장권 표식이 포스터 모서리에 그려져야 한다').toBe(false);
  expect(errors).toEqual([]);
});
