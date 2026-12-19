import { test, expect } from '@playwright/test';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import works from '../src/data/works.json' with { type: 'json' };

const categoryName = { music: '오늘의 음악', scene: '오늘의 장면' };
const seconds = (s) => s.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const counter = async (page) => seconds(await page.locator('#vfd-count').textContent());

/** 페이지 오류와 콘솔 오류를 모은다 */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
async function expectPlaying(page) {
  await expect(page.locator('#vfd-mode')).toHaveText('PLAY ▶', { timeout: 60_000 });
  const a = await counter(page);
  await expect.poll(() => counter(page), { timeout: 15_000 }).toBeGreaterThan(a);
}

async function playAndReturn(page, slug) {
  await page.getByRole('button', { name: '데크에 넣고 감상' }).click();
  await expect(page).toHaveURL(`/video/works/${slug}/play`);
  await expectPlaying(page);
  const content = page.locator('#work-host > *');
  expect(await content.count()).toBeGreaterThan(0);
  await page.goBack();
  await expect(page).toHaveURL(`/video/works/${slug}`);
  await expect(content).toHaveCount(0);
}

test.describe.configure({ timeout: 120_000 });
// 데크 재생 검사(테이프를 데크에 넣어 트는 것)는 기본 실행에서 뺀다: 무거운 작품은 GPU 없는 헤드리스에서 시간 제한을 넘긴다.
// 비디오 가게는 /video로 옮겨 두고 지켜보는 중이라, 재생까지 볼 때만 DECK=1 npm test
const skipDeck = () => test.skip(!process.env.DECK, '데크 재생 검사는 DECK=1에서만');

const representative = works.find(work => Object.hasOwn(STAGING, work.slug));
for (const work of works) {
  // 공통 데크 동작은 첫 독주회 곡이 맡고, 곡별 메타데이터와 실제 재생은 모두 확인한다.
  const smoke = Object.hasOwn(STAGING, work.slug) && work !== representative;
  const check = smoke ? '직접 접속과 곡 정보 확인' : '직접 접속과 새로고침';
  test(`${work.title} ${check}`, async ({ page, request }) => {
    const errors = smoke ? collectErrors(page) : [];
    for (const [path, label] of [
      [`/video/works/${work.slug}`, ''],
      [`/video/works/${work.slug}/play`, ' 감상'],
    ]) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      const html = await res.text();
      expect(html).toContain(`<title>${work.title}${label} ·`);
      expect(html).toContain(`content="${work.description}"`);
      // 공유 미리보기 표지는 절대 주소
      expect(html).toMatch(new RegExp(`property="og:image"\\s+content="https://[^"/]+${work.cover}"`));
      expect(html).toContain(`<link rel="canonical" href="https://`);
    }
    const visits = [() => page.goto(`/video/works/${work.slug}`)];
    if (!smoke) visits.push(() => page.reload());
    for (const nav of visits) {
      await nav();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(work.title);
      if (work.byline) await expect(dialog.locator('#ins-title + .ins-byline')).toHaveText(work.byline);
      await expect(dialog.getByRole('img', { name: work.coverAlt, exact: true })).toHaveAttribute('src', work.cover);
      if (work.originalUrl) await expect(dialog.getByRole('link', { name: '원본 서비스' })).toHaveAttribute('href', work.originalUrl);
      else await expect(dialog.getByRole('link', { name: '원본 서비스' })).toHaveCount(0);
    }
    if (smoke) {
      if (process.env.DECK) await playAndReturn(page, work.slug);
      expect(errors).toEqual([]);
      return;
    }
    await page.getByRole('button', { name: '선반에 돌려놓기' }).click();
    await expect(page).toHaveURL(new RegExp(`/video\\?tape=${work.slug}$`));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  if (smoke) continue;

  test(`${work.title} 분류 → 꺼내기 → 데크에 넣기 → 재생 → 꺼내기`, async ({ page }) => {
    skipDeck();
    const errors = collectErrors(page);
    await page.goto('/video');
    const filter = page.locator(`#filter-${work.category}`);
    await expect(filter).toContainText(categoryName[work.category]);
    await filter.click();
    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`category=${work.category}`));
    // 다른 분류의 테이프는 어둠 속으로 물러나 고를 수 없다
    await expect(page.locator('.row:not(.collapsed) .slot[data-slug]:not(.off) .spine')).toHaveCount(works.filter((w) => w.category === work.category).length);
    await expect(page.locator('.row.collapsed')).toHaveCount(Object.keys(categoryName).length - 1);
    await page.locator(`#tape-${work.slug}`).click();
    await expect(page).toHaveURL(`/video/works/${work.slug}`);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: '뒷면 보기' }).click();
    await expect(page.locator('#case')).toHaveClass(/flipped/);
    await dialog.getByRole('button', { name: '데크에 넣고 감상' }).click();
    await expect(page).toHaveURL(`/video/works/${work.slug}/play`);
    await expect(page.locator('#room')).toHaveAttribute('data-mode', 'play');
    await expectPlaying(page);
    expect(await page.locator('#work-host > *').count()).toBeGreaterThan(0);

    // 일시정지: 카운터가 멈춘다
    await page.locator('#k-play').click();
    await expect(page.locator('#vfd-mode')).toHaveText('PAUSE');
    // 카운터는 다음 화면 프레임에 고쳐 쓰인다: 멈춘 시각이 그려진 뒤에 읽는다(프레임이 느린 환경에서 1초 어긋나던 것)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const paused = await counter(page);
    await page.waitForTimeout(1500);
    expect(await counter(page)).toBe(paused);

    // 꺼내기: 손에 든 테이프로 돌아오고 화면에는 아무것도 남지 않는다
    await page.locator('#k-eject').click();
    await expect(page).toHaveURL(`/video/works/${work.slug}`);
    await expect(page.locator('#work-host > *')).toHaveCount(0);
    await expect(page.locator('#vfd-mode')).toHaveText('NO TAPE');
    // 카세트가 선반으로 돌아가는 연출이 끝나면 다시 손에 든다
    await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(`/video?category=${work.category}&tape=${work.slug}`);
    await expect(page.locator(`#tape-${work.slug}`)).toBeFocused();
    expect(errors).toEqual([]);
  });

  test(`${work.title} 세 번 넣고 꺼내도 자원이 남지 않는다`, async ({ page }) => {
    skipDeck();
    const errors = collectErrors(page);
    await page.goto(`/video/works/${work.slug}`);
    for (let i = 0; i < 3; i++) await playAndReturn(page, work.slug);
    expect(errors).toEqual([]);
  });
}

test('감상 주소로 바로 들어오면 PLAY를 눌러 시작한다', async ({ page }) => {
  skipDeck();
  await page.goto('/video/works/claude-artifact/play');
  const play = page.locator('#screen-play');
  await expect(play).toBeVisible({ timeout: 30_000 });
  await play.click();
  await expectPlaying(page);
  // 단축키: 10초 앞으로, 소리 끄기
  const before = await counter(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => counter(page)).toBeGreaterThanOrEqual(before + 9);
  await page.keyboard.press('m');
  await expect(page.locator('#k-mute')).toHaveAttribute('aria-pressed', 'true');
});

test('끝까지 보면 되감고 대여 카드에 반납 도장을 찍는다', async ({ page }) => {
  skipDeck();
  await page.goto('/video/works/claude-artifact/play');
  await page.locator('#screen-play').click();
  await expectPlaying(page);
  await page.evaluate(() => {
    const s = document.getElementById('k-seek');
    s.value = '360';
    s.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#screen')).toHaveAttribute('data-stamp', /^반납 \d\d\.\d\d$/, { timeout: 20_000 });
  await expect(page.locator('#vfd-count')).toHaveText('0:00:00');
  const card = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-rental')));
  expect(card['claude-artifact']).toHaveLength(1);
  // 손에 들면 뒷면 대여 카드에도 도장이 보인다
  await page.locator('#k-eject').click();
  await expect(page.locator('.face.back .stamp-cell b')).toHaveCount(1);
});

test('키보드로 고르고 꺼내고 돌려놓기', async ({ page, isMobile }) => {
  test.skip(isMobile, '키보드 탐색은 데스크톱에서 검사');
  await page.goto('/video');
  await page.locator('#tape-kenny-g').focus();
  // → 로 같은 칸(오늘의 음악)의 다음 테이프로 옮긴다
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tape-claude-artifact')).toBeFocused();
  await expect(page).toHaveURL('/video?tape=claude-artifact');
  await expect(page.locator('#preview .pv.in img').last()).toHaveAttribute('src', '/covers/after-the-last-word.jpg');
  // ← 로 칸의 첫 자리로 돌아와 ↓ 로 다음 칸(오늘의 장면)의 같은 자리로 옮긴다
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#tape-kenny-g')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#tape-love-affair')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '데크에 넣고 감상' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#tape-love-affair')).toBeFocused();
});

test('가게 주인에게 묻기와 정렬', async ({ page }) => {
  // 찾기 대상: 제목·부제·아티스트·원작·옆면·분류 이름·태그·소개(src/catalog.ts의 matchesText와 같다)
  const fold = (s) => s.toLowerCase().normalize('NFC').replace(/\s+/g, '');
  const hits = works.filter((w) =>
    fold([w.title, w.subtitle, w.artist ?? '', w.sourceTitle, w.spine, categoryName[w.category], ...w.tags, w.description].join(' ')).includes('피아노'),
  );
  await page.goto('/video');
  await page.locator('#ask').fill('피아노');
  await expect(page).toHaveURL(/q=%ED%94%BC%EC%95%84%EB%85%B8/);
  await expect(page.locator('#rack-state-text')).toHaveText(`“피아노” ${hits.length}개`);
  await expect(page.locator('.rows .slot[data-slug]:not(.off)')).toHaveCount(hits.length);
  for (const cat of ['music', 'scene'])
    if (!hits.some((w) => w.category === cat)) await expect(page.locator(`#row-${cat}`)).toHaveClass(/empty/);
  // Enter: 첫 결과로 포커스가 간다
  await page.locator('#ask').press('Enter');
  await expect(page.locator('.rows .spine:focus')).toHaveCount(1);
  // 새로고침해도 찾기가 남는다
  await page.reload();
  await expect(page.locator('#ask')).toHaveValue('피아노');
  await expect(page.locator('.rows .slot[data-slug]:not(.off)')).toHaveCount(hits.length);
  await page.locator('#ask').fill('없는테이프');
  await expect(page.locator('#rack-empty')).toBeVisible();
  await page.locator('#filter-all').click();
  await expect(page.locator('#ask')).toHaveValue('');
  await expect(page.locator('#rack-empty')).toBeHidden();
  await expect(page).toHaveURL('/video?tape=claude-artifact');
  await page.locator('.sort[data-sort="runtime"]').click();
  await expect(page.locator('.sort[data-sort="runtime"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/sort=runtime/);
});

test('안내 창은 Esc로 닫힌다', async ({ page }) => {
  await page.goto('/video');
  await page.locator('#help').click();
  await expect(page.locator('#guide')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#guide')).toBeHidden();
});

test('모바일 선반은 칸마다 밀어서 넘긴다', async ({ page, isMobile }) => {
  test.skip(!isMobile, '터치 스크롤은 모바일에서 검사');
  await page.goto('/video');
  const row = page.locator('#row-music .spines');
  await expect(row).toHaveCSS('overflow-x', 'auto');
  // 신작 코너의 세 표지(진열순 상위 3개)는 잘리지 않고 한 화면에 들어온다
  for (const w of [...works].sort((a, b) => a.featuredOrder - b.featuredOrder).slice(0, 3)) {
    const box = await page.locator(`#face-${w.slug}`).boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
});

test('화면 너비마다 가로 넘침이 없다', async ({ page }) => {
  for (const width of [320, 390, 844, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/video', '/video/works/kenny-g', '/video/works/love-affair/play']) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${width}px ${path}`).toBeLessThanOrEqual(0);
    }
  }
});

test('동작 줄이기에서도 넣기와 꺼내기가 끝난다', async ({ page }) => {
  skipDeck();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/video/works/love-affair');
  await page.getByRole('button', { name: '데크에 넣고 감상' }).click();
  await expectPlaying(page);
  await expect(page.locator('.cassette')).toHaveCount(0);
  await page.locator('#k-eject').click();
  await expect(page).toHaveURL('/video/works/love-affair');
});
