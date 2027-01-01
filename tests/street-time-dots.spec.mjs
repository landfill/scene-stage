import { test, expect } from '@playwright/test';
import { dispenseAt, ballRadius, coinContactAt, turnAt, dropAt, revealAt, finishAt } from '../src/street/dots-motion.ts';
import { capsulePile } from '../src/street/dots-pile.ts';
import { localDay } from '../src/street/dots-collection.ts';
import { localTime } from '../src/street/local-time.ts';
import { drawCap, caps } from '../src/street/keycaps.ts';
import {
  CLOCK_TOWER, GACHA, GACHA_POSE, MACHINES, SIGNS, START, VENUES,
  findRoute, inspectPose, overviewPose, route, signFront, slotBlocked, walkable, cabinetPose,
} from '../src/street/layout.ts';

test('같은 시각에서 시침·분침과 전광판을 계산한다', { tag: '@unit' }, () => {
  const at = (h, m = 0, s = 0) => localTime(new Date(2026, 11, 19, h, m, s));
  for (const h of [0, 12, 24]) {
    expect(at(h).hourAngle).toBeCloseTo(0);
    expect(at(h).minuteAngle).toBeCloseTo(0);
  }
  expect(at(22).hourAngle).toBeCloseTo(-5 * Math.PI / 3);
  expect(at(22, 30).hourAngle).toBeCloseTo(-10.5 * Math.PI / 6);
  expect(at(22, 30).minuteAngle).toBeCloseTo(-Math.PI);
  expect(at(23, 59, 59).display).toBe('23:59');
  expect(at(24).display).toBe('00:00');
});

test('서울의 겨울 일몰과 창문·가로등의 순서, 빛의 연속성', { tag: '@unit' }, () => {
  const at = (h, m = 0, s = 0) => localTime(new Date(Date.UTC(2026, 11, 19, h - 9, m, s)), 'Asia/Seoul');
  expect(at(12).day).toBe(1);
  expect(at(12).lamps).toBe(0);
  expect(at(22).day).toBe(0);
  expect(at(22).lamps).toBe(1);
  expect(at(6).day).toBeLessThan(at(7).day);
  expect(at(18).windows).toBeGreaterThan(at(18).lamps);
  expect(at(18).day).toBeGreaterThan(at(19).day);
  expect(at(17).dusk).toBeGreaterThan(.6);
  expect(at(17, 10).direct).toBeGreaterThan(0);
  expect(at(17, 25).direct).toBe(0);
  expect(at(19)).toMatchObject({ day: 0, direct: 0, dusk: 0, lamps: 1, windows: 1, label: '밤' });
  for (let m = 0; m < 1440; m++) {
    const before = at(0, m, 59), next = at(0, m + 1);
    for (const name of ['day', 'direct', 'lamps', 'dusk', 'dawn', 'windows']) {
      if (Math.abs(before[name] - next[name]) > 0.001) throw Error(name + ' at minute ' + m);
    }
  }
});

test('같은 현지 시각이라도 계절·반구가 다르면 해의 높이가 달라진다', { tag: '@unit' }, () => {
  const light = (zone, time) => localTime(new Date(time), zone);
  expect(light('Asia/Seoul', '2026-06-19T19:00:00+09:00').direct).toBeGreaterThan(.8);
  expect(light('Australia/Sydney', '2026-12-19T19:00:00+11:00').direct).toBeGreaterThan(.8);
  expect(light('Australia/Sydney', '2026-06-19T19:00:00+10:00').day).toBe(0);
  expect(light('America/New_York', '2026-12-19T17:00:00-05:00').direct).toBe(0);
  const ny = instant => light('America/New_York', instant).sun.elevation;
  expect(Math.abs(ny('2026-03-08T01:59:59-05:00') - ny('2026-03-08T03:00:00-04:00'))).toBeLessThan(.005);
  expect(light('Etc/Unknown', '2026-12-19T10:00:00Z').day).toBeGreaterThanOrEqual(0);
});

test('시계탑과 기계를 통과하지 않고 기계 양옆에서 광장으로 갈 수 있다', { tag: '@unit' }, () => {
  for (const obj of [CLOCK_TOWER, GACHA]) {
    expect(walkable(obj.x, obj.z)).toBe(false);
    expect(findRoute(START.x, START.z, obj.x, obj.z)).toBeNull();
  }
  expect(findRoute(START.x, START.z, GACHA_POSE.x, GACHA_POSE.z)).not.toBeNull();
  for (const side of [-1, 1]) {
    const x = GACHA.x + side * (GACHA.r + .3);
    expect(findRoute(GACHA_POSE.x, GACHA_POSE.z, x, GACHA.z)).not.toBeNull();
    expect(findRoute(x, GACHA.z, 0, 2)).not.toBeNull();
  }
});

test('기계에서 각 건물과 오락기까지 걸어가고 안내판과 포스터를 읽을 수 있다', { tag: '@unit' }, () => {
  const destinations = [...VENUES.map(overviewPose), ...MACHINES.map(cabinetPose)];
  for (const goal of destinations) {
    let at = GACHA_POSE;
    for (const leg of route(at.x, at.z, goal.x, goal.z)) {
      const steps = Math.ceil(Math.hypot(leg.x - at.x, leg.z - at.z) / .02);
      for (let i = 1; i <= steps; i++) {
        const x = at.x + (leg.x - at.x) * i / steps, z = at.z + (leg.z - at.z) * i / steps;
        if (!walkable(x, z)) throw Error('막힌 경로 ' + [x, z]);
      }
      at = leg;
    }
    expect([at.x, at.z]).toEqual([goal.x, goal.z]);
  }
  for (const sign of SIGNS) {
    const p = signFront(sign, 3);
    expect(walkable(p.x, p.z), sign.id).toBe(true);
  }
  for (const v of VENUES) for (const slot of v.posters) for (const [fov, aspect] of [[68, 390 / 844], [50, 1.6]]) {
    const p = inspectPose(v, slot, fov, aspect);
    expect(slotBlocked(v, slot, p.x, p.z), v.id).toBe(0);
    expect(findRoute(GACHA_POSE.x, GACHA_POSE.z, p.x, p.z), v.id).not.toBeNull();
  }
});

test('현지 자정에만 다음 날짜로 넘어간다', { tag: '@unit' }, () => {
  expect(localDay(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  expect(localDay(new Date(2026, 11, 31, 24))).toBe('2027-01-01');
});

test('네 캐릭터를 한 번씩 뽑은 뒤 다음 묶음을 시작한다', { tag: '@unit' }, () => {
  expect(caps.map(c => c.id)).toEqual(['felipe', 'todd', 'alfred', 'jojo']);
  for (const random of [0, 0.25, 0.50, 0.99]) {
    const counts = [0, 0, 0, 0];
    expect(drawCap(counts, () => random)).toBe(Math.floor(random * 4));
    for (let cycle = 1; cycle <= 3; cycle++) {
      for (let i = 0; i < 4; i++) counts[drawCap(counts, () => random)]++;
      expect(counts).toEqual([cycle, cycle, cycle, cycle]);
    }
  }
});

test('통 안의 캡슐은 서로 겹치지 않고 바닥이나 다른 캡슐에 닿아 있다', { tag: '@unit' }, () => {
  const pile = capsulePile();
  expect(pile).toEqual(capsulePile());
  expect(pile.length).toBeGreaterThan(80);
  const eps = 1e-6;
  for (const [i, p] of pile.entries()) {
    expect(Math.hypot(p.x, p.z) + ballRadius).toBeLessThan(.67);
    expect(p.y + ballRadius).toBeLessThan(2.365);
    expect(p.y - ballRadius).toBeGreaterThanOrEqual(1.22 - eps);
    let supported = p.y - ballRadius <= 1.22 + eps;
    for (let j = 0; j < i; j++) {
      const q = pile[j];
      const gap = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - ballRadius * 2;
      if (gap < -eps) throw Error(`캡슐 ${i}번과 ${j}번이 겹칩니다`);
      if (gap < eps && p.y > q.y) supported = true;
    }
    expect(supported).toBe(true);
  }
});

test('코인은 홈 앞에서 옆으로 서고 완전히 들어간 다음 손잡이가 돈다', { tag: '@unit' }, () => {
  expect(dispenseAt(0).coin).toBeNull();
  expect(dispenseAt(.3).coin).toMatchObject({ size: 1, tilt: 0, insert: 0 });
  const contact = dispenseAt(coinContactAt);
  expect(contact.coin).toMatchObject({ approach: 1, tilt: 1 });
  expect(contact.coin.insert).toBeGreaterThan(0);
  expect(contact.coin.insert).toBeLessThan(1);
  expect(contact.coin.lift).toBeCloseTo(0);
  expect(dispenseAt(turnAt).coin).toBeNull();
  expect(dispenseAt(turnAt + .1).angle).toBeGreaterThan(0);
  for (let ms = 0; ms <= finishAt * 1000; ms += 10) {
    const frame = dispenseAt(ms / 1000);
    if (ms < turnAt * 1000) {
      expect(frame.angle).toBe(0);
      expect(frame.visible).toBe(false);
    } else expect(frame.coin).toBeNull();
  }
});

test('손잡이가 한 바퀴 돌고 배출구에서 바닥까지 캡슐이 두 번 튄 뒤 사라진다', { tag: '@unit' }, () => {
  expect(dispenseAt(turnAt + .45).angle).toBeGreaterThan(2);
  const tray = dispenseAt(dropAt);
  expect(tray.angle).toBeCloseTo(Math.PI * 2);
  expect(tray.y).toBeCloseTo(.41);
  expect(tray.depth).toBeGreaterThan(.85);
  let bounces = 0, prev = tray, falling = true;
  for (let ms = dropAt * 1000 + 1; ms < revealAt * 1000; ms++) {
    const pose = dispenseAt(ms / 1000);
    if (!pose.visible || pose.y < ballRadius || pose.depth < prev.depth) throw Error('잘못된 궤적 ' + ms);
    if (falling && pose.y > prev.y) bounces++;
    falling = pose.y < prev.y;
    prev = pose;
  }
  expect(bounces).toBe(2);
  expect(dispenseAt(revealAt).visible).toBe(false);
  expect(dispenseAt(finishAt).close).toBe(0);
});

// 알림은 사라지므로 DOM 변경 순서도 기록한다. 모달이 한 프레임이라도 열리면 실패한다.
async function observeDraw(page) {
  await page.evaluate(() => {
    window.phases = [];
    const street = document.querySelector('#street');
    const toast = document.querySelector('.dots-toast');
    const observer = new MutationObserver(records => {
      for (const r of records) {
        if (r.attributeName === 'open') window.phases.push('dialog');
        if (r.target === street && street.dataset.dots) window.phases.push(street.dataset.dots);
        if (r.target === toast && !toast.hidden) window.phases.push('toast');
      }
    });
    observer.observe(street, { attributes: true, attributeFilter: ['data-dots'] });
    observer.observe(toast, { attributes: true, attributeFilter: ['hidden'] });
    observer.observe(document.querySelector('.dots'), { attributes: true, attributeFilter: ['open'] });
  });
}

test.describe('거리의 현지 시각과 뽑기', () => {
  test.use({ timezoneId: async ({ isMobile }, use) => {
    await use(isMobile ? 'America/New_York' : 'Asia/Seoul');
  } });

  test('같은 순간 서울은 낮, 뉴욕은 밤이며 기계에서 뽑고 자정을 지나도 자리가 유지된다', async ({ page, isMobile }) => {
    test.setTimeout(240_000);
    const root = page.locator('#street');
    const assets = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/street/dots/')) assets.push(path);
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-12-19T03:00:00Z'));
    await page.goto('/?npc=0');
    await expect(root).toHaveAttribute('data-ready', '1', { timeout: 120_000 });
    await expect(root).toHaveAttribute('data-local-time', isMobile ? '22:00' : '12:00');
    await expect(root).toHaveAttribute('data-period', isMobile ? '밤' : '낮');
    expect(await page.evaluate(() => new Date().getDate())).toBe(isMobile ? 18 : 19);
    const machine = page.locator('#dots-machine');
    await expect(machine).toBeInViewport({ ratio: 0.95 });
    await observeDraw(page);
    if (isMobile) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await machine.tap();
    } else await machine.click();
    const day = isMobile ? '2026-12-18' : '2026-12-19';
    await expect(page.locator('.st-collection b')).toHaveText('1/4', { timeout: 90_000 });
    await expect(page.locator('.dots')).toBeHidden();
    await expect(page.locator('.dots-toast')).toBeHidden({ timeout: 15_000 });
    const phases = await page.evaluate(() => window.phases.filter(phase => phase !== 'reveal'));
    expect(phases).toEqual(isMobile ? ['coin', 'turn', 'roll', 'bounce', 'toast'] : ['bounce', 'toast']);
    expect(assets.sort()).toEqual(caps.map(c => '/street/dots/' + c.id + '-small.webp').sort());
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-count b')).toHaveText('1 / 4');
    await expect(page.locator('.dots-next')).toContainText('내일 0시');
    await expect(page.locator('.dots-result')).toContainText(day.replaceAll('-', '.'));
    await page.keyboard.press('Escape');
    await expect(page.locator('.dots')).toBeHidden({ timeout: 20_000 });
    await expect(root).toHaveAttribute('data-x', GACHA_POSE.x.toFixed(2), { timeout: 20_000 });
    await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2), { timeout: 20_000 });
    const local = async (time, label) => {
      await page.clock.setFixedTime(new Date(day + 'T' + time + (isMobile ? '-05:00' : '+09:00')));
      await expect(root).toHaveAttribute('data-local-time', label, { timeout: 30_000 });
      await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2));
    };
    if (!isMobile) {
      await local('17:00:00', '17:00');
      await expect(root).toHaveAttribute('data-period', '해 질 녘');
      await local('19:00:00', '19:00');
      await expect(root).toHaveAttribute('data-period', '밤');
    }
    await local('23:58:59', '23:58');
    await local('23:59:00', '23:59');
    await local('24:00:00', '00:00');

    // 백그라운드에서 시계가 멈췄다가 다시 보이면 서머타임까지 반영한 시각으로 그린다.
    const hidden = value => page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
    await hidden(true);
    await expect(root).toHaveAttribute('data-render', 'off');
    await page.clock.setFixedTime(new Date('2027-07-01T10:07:00Z'));
    await hidden(false);
    await expect(root).toHaveAttribute('data-local-time', isMobile ? '06:07' : '19:07', { timeout: 30_000 });
    await expect(root).toHaveAttribute('data-period', isMobile ? '아침' : '해 질 녘');
    await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2));
  });
});

test.describe('하루 한 번 닷츠 키캡 수집', () => {
  test.use({ timezoneId: 'Asia/Seoul' });
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args);
      };
    });
  });

  test('한 번 눌러 코인 투입과 손잡이 회전부터 캡슐 배출과 알림까지 진행하고 원래 거리로 돌아온다', async ({ page }) => {
    // 실제 자정을 걸쳐 실행해도 두 입력은 같은 날짜다. 날짜 전환은 아래 테스트에서 확인한다.
    await page.clock.setFixedTime(new Date('2026-12-19T12:00:00+09:00'));
    await page.goto('/');
    await page.locator('.st-find').click();
    await page.locator('.st-dots').click();
    const machine = page.locator('#dots-machine');
    await expect(machine).toBeFocused();
    await expect(page.locator('.st-collection b')).toHaveText('0/4');
    await observeDraw(page);
    await machine.press('Enter');
    await expect(machine.locator('.still-coin')).toBeVisible();
    const toast = page.locator('.dots-toast');
    await expect(toast).toBeVisible({ timeout: 10_000 });
    await expect(toast).toContainText('키캡을 뽑았어요');
    await expect(toast).toContainText('내 키캡 1/4');
    const latest = await page.evaluate(() => JSON.parse(localStorage.getItem('ss-dots-v1')).latest);
    await expect(toast).toContainText(caps.find(c => c.id === latest).name);
    await expect(toast.locator('img')).toHaveAttribute('src', '/street/dots/' + latest + '-small.webp');
    await expect(toast.locator('img')).toHaveJSProperty('naturalWidth', 192);
    await expect(toast).toBeHidden({ timeout: 8000 });
    expect(await page.evaluate(() => window.phases)).toEqual(['coin', 'turn', 'roll', 'bounce', 'toast', 'reveal']);
    await expect(machine).toBeEnabled();
    await expect(machine.locator('.still-coin')).toBeHidden();
    await machine.click();
    await expect(toast).toContainText('오늘은 이미 뽑았어요');
    expect(await page.evaluate(() => window.phases.filter(phase => phase === 'coin'))).toHaveLength(1);
    await expect(page.locator('.st-collection b')).toHaveText('1/4');
  });

  test('연타와 새로고침으로 더 뽑을 수 없고 자정마다 새 종류를 얻는다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-12-19T23:59:59+09:00'));
    await page.goto('/');
    const machine = page.locator('#dots-machine');
    await expect(machine).toBeVisible();
    await expect(page.locator('#street')).toHaveAttribute('data-ready', '1');
    await machine.evaluate(b => { b.click(); b.click(); });
    const badge = page.locator('.st-collection b');
    await expect(badge).toHaveText('1/4');
    await page.reload();
    await expect(badge).toHaveText('1/4');
    const album = page.locator('.st-collection'), visit = page.locator('.dots-visit');
    await album.click();
    await expect(page.locator('.dots-result')).toContainText('처음 뽑은 날 2026.12.19');
    await expect(page.locator('.dots-caps button:disabled')).toHaveCount(3);
    await expect(visit).toBeHidden();
    const midnight = d => page.clock.setFixedTime(new Date('2026-12-' + d + 'T00:00:00+09:00'));
    for (let i = 2; i <= 4; i++) {
      await midnight(18 + i);
      await visit.click();
      await expect(page.locator('.dots')).toBeHidden();
      await expect(badge).toHaveText((i - 1) + '/4');
      await machine.click();
      await expect(badge).toHaveText(i + '/4');
      await album.click();
      await expect(visit).toBeHidden();
    }
    const firstDates = [];
    for (const cap of caps) {
      const slot = page.locator('[data-cap=' + cap.id + ']');
      await slot.click();
      await expect(slot).toHaveAttribute('aria-pressed', 'true');
      await expect(slot.locator('small')).toHaveText('1개');
      const text = await page.locator('.dots-result').innerText();
      expect(text).toContain(cap.name + ' · 처음 뽑은 날');
      firstDates.push(text.slice(-10));
    }
    expect(firstDates.sort()).toEqual(['2026.12.19', '2026.12.20', '2026.12.21', '2026.12.22']);
    await page.goBack();
    await expect(page.locator('.dots')).toBeHidden();
    await midnight(23);
    await page.reload();
    await expect(page.locator('.st-collection small')).toBeVisible();
    await machine.click();
    await expect(page.locator('.st-collection small')).toBeHidden();
    await album.click();
    await page.locator('.dots-caps button').filter({ hasText: '2개' }).click();
    await expect(page.locator('.dots-result')).not.toContainText('2026.12.23');
    await expect(page.locator('.dots-count b')).toHaveText('4 / 4');
  });

  test('수집한 네 키링의 정면과 사선을 바꿔도 수량과 날짜가 유지된다', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('ss-dots-v1', JSON.stringify({ alfred: 1, jojo: 1, todd: 1, felipe: 1 })));
    const saved = () => page.evaluate(() => localStorage.getItem('ss-dots-v1'));
    const before = await saved();
    await page.locator('.st-collection').click();
    const prize = page.locator('.dots-prize');
    for (const cap of caps) {
      await page.locator('[data-cap=' + cap.id + ']').click();
      for (const view of ['angle', 'front']) {
        await expect(prize).toHaveAttribute('src', '/street/dots/' + cap.id + '-' + view + '.webp');
        await prize.evaluate(img => img.decode());
        await expect(prize).toHaveJSProperty('naturalWidth', 512);
        await page.getByRole('button', { name: view === 'angle' ? '정면 보기' : '사선 보기' }).click();
      }
    }
    // A 512px image must not stretch the grid track past the bottom of the stage.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      const stage = await page.locator('.dots-stage').boundingBox();
      const image = await prize.boundingBox();
      expect(image.y).toBeGreaterThanOrEqual(stage.y);
      expect(image.y + image.height).toBeLessThanOrEqual(stage.y + stage.height);
      expect(image.width).toBeLessThanOrEqual(stage.width);
    }
    expect(await saved()).toBe(before);
  });

  test('상세 이미지를 못 받으면 축소본을 유지하고 다른 키캡은 정상적으로 보여 준다', async ({ page }) => {
    await page.route('**/street/dots/jojo-angle.webp', route => route.abort());
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('ss-dots-v1', JSON.stringify({ alfred: 1, jojo: 1, latest: 'jojo' })));
    await page.locator('.st-collection').click();
    const prize = page.locator('.dots-prize');
    await expect(prize).toHaveAttribute('src', '/street/dots/jojo-small.webp');
    await expect(prize).toHaveJSProperty('naturalWidth', 192);
    await expect(page.locator('.dots-angle')).toBeHidden();
    await page.locator('[data-cap=alfred]').click();
    await expect(prize).toHaveAttribute('src', '/street/dots/alfred-angle.webp');
    await expect(prize).toHaveJSProperty('naturalWidth', 512);
    await expect(page.getByRole('button', { name: '정면 보기' })).toBeVisible();
  });

  test('두 탭에서 동시에 뽑아도 한 개만 저장하고 같은 결과를 보여 준다', async ({ page, context }) => {
    const tabs = [page, await context.newPage()];
    await context.clock.setFixedTime(new Date('2026-12-19T03:00:00Z'));
    await Promise.all(tabs.map(async p => {
      await p.goto('/');
      await expect(p.locator('#street')).toHaveAttribute('data-ready', '1');
    }));
    await Promise.all(tabs.map(p => p.locator('#dots-machine').evaluate(b => b.click())));
    for (const p of tabs) {
      await expect(p.locator('.st-collection b')).toHaveText('1/4', { timeout: 10_000 });
      await p.locator('.st-collection').click();
      await expect(p.locator('.dots-visit')).toBeHidden();
      await expect(p.locator('[data-owned=true] small')).toHaveText('1개');
    }
    const selected = p => p.locator('[aria-pressed=true][data-cap]').getAttribute('data-cap');
    expect(await selected(tabs[1])).toBe(await selected(page));
  });

  test('저장소가 모두 차단돼도 창을 다시 열면 같은 키캡이 남아 있다', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
      Object.defineProperty(navigator, 'locks', {
        get() { throw new DOMException('Blocked', 'SecurityError'); },
      });
    });
    await page.locator('#dots-machine').click();
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-count b')).toHaveText('1 / 4');
    await page.locator('.dots-close').click();
    await expect(page.locator('.dots')).toBeHidden();
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-count b')).toHaveText('1 / 4');
    await expect(page.locator('.dots-note')).toContainText('임시로');
    await expect(page.locator('.dots-visit')).toBeHidden();
  });

  test('예전 수량을 유지하고 저장 공간이 부족할 때 같은 탭에 임시 보관한다', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('ss-dots-v1', JSON.stringify({ alfred: 1, jojo: 1 })));
    await page.reload();
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-result')).toHaveText('알프레드 · 보유 1개');
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === 'ss-dots-v1') throw new DOMException('Full', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await page.locator('.dots-visit').click();
    await page.locator('#dots-machine').click();
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-count b')).toHaveText('3 / 4');
    await expect(page.locator('.dots-note')).toContainText('임시로');
    await page.reload();
    await page.locator('.st-collection').click();
    await expect(page.locator('.dots-count b')).toHaveText('3 / 4');
    await expect(page.locator('.dots-visit')).toBeHidden();
  });
});
