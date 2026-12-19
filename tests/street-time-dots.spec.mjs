import { test, expect } from '@playwright/test';
import { localTime } from '../src/street/local-time.ts';
import { drawCap, caps } from '../src/street/keycaps.ts';
import {
  CABINET_POSES, CLOCK_TOWER, GACHA, GACHA_POSE, SIGNS, START, VENUES,
  findRoute, inspectPose, overviewPose, route, signFront, slotBlocked, walkable,
} from '../src/street/layout.ts';

test('같은 시각에서 시침·분침과 전광판을 계산하고 창에 이어 가로등이 켜진다', { tag: '@unit' }, () => {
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
  expect(at(12).day).toBe(1);
  expect(at(12).lamps).toBe(0);
  expect(at(22).day).toBe(0);
  expect(at(22).lamps).toBe(1);
  expect(at(6).day).toBeLessThan(at(7).day);
  expect(at(18).windows).toBeGreaterThan(at(18).lamps);
  expect(at(18).day).toBeGreaterThan(at(19).day);
  for (let m = 0; m < 1440; m++) {
    const before = at(0, m, 59), next = at(0, m + 1);
    for (const name of ['day', 'lamps', 'dusk', 'dawn', 'windows']) {
      if (Math.abs(before[name] - next[name]) > 0.001) throw Error(name + ' at minute ' + m);
    }
  }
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
  const destinations = [...VENUES.map(overviewPose), ...Object.values(CABINET_POSES)];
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

test.describe('거리의 현지 시각과 뽑기', () => {
  test.use({ timezoneId: async ({ isMobile }, use) => {
    await use(isMobile ? 'America/New_York' : 'Asia/Seoul');
  } });

  test('같은 순간 서울은 낮, 뉴욕은 밤이며 기계에서 뽑고 자정을 지나도 자리가 유지된다', async ({ page, isMobile }) => {
    test.setTimeout(240_000);
    const root = page.locator('#street');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-12-19T03:00:00Z'));
    await page.goto('/?npc=0');
    await expect(root).toHaveAttribute('data-ready', '1', { timeout: 120_000 });
    await expect(root).toHaveAttribute('data-local-time', isMobile ? '22:00' : '12:00');
    await expect(root).toHaveAttribute('data-period', isMobile ? '밤' : '낮');
    expect(await page.evaluate(() => new Date().getDate())).toBe(isMobile ? 18 : 19);
    const machine = page.locator('#dots-machine');
    await expect(machine).toBeInViewport({ ratio: 0.95 });
    if (isMobile) await machine.tap();
    else await machine.click();
    await expect(page.locator('.dots')).toBeVisible({ timeout: 30_000 });
    for (let i = 1; i <= 4; i++) {
      await page.locator('.dots-draw').click();
      await expect(page.locator('.dots-count b')).toHaveText(i + ' / 4');
    }
    for (const c of caps) {
      await page.locator('[data-cap=' + c.id + ']').click();
      await expect(page.locator('.dots-result')).toHaveText(c.name + ' · 1개');
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.dots')).toBeHidden({ timeout: 20_000 });
    await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2), { timeout: 20_000 });
    const local = async (time, label) => {
      await page.clock.setFixedTime(new Date('2026-12-19T' + time + (isMobile ? '-05:00' : '+09:00')));
      await expect(root).toHaveAttribute('data-local-time', label, { timeout: 30_000 });
      await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2));
    };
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
    await expect(root).toHaveAttribute('data-z', GACHA_POSE.z.toFixed(2));
  });
});

test('안내에서 뽑기, 연타 방지, 뒤로 가기, 수집 복원과 저장 공간 부족 시 임시 보관', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : get.call(this, type, ...args);
    };
  });
  const open = async () => {
    await page.goto('/');
    await page.locator('.st-find').click();
    await page.locator('.st-dots').click();
  };
  await open();
  const draw = page.locator('.dots-draw'), count = page.locator('.dots-count b');
  await draw.evaluate(b => { b.click(); b.click(); });
  await expect(count).toHaveText('1 / 4');
  await page.goBack();
  await expect(page.locator('.dots')).toBeHidden();
  await expect(page.locator('.st-program')).toBeVisible();
  await open();
  await expect(count).toHaveText('1 / 4');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  for (let i = 2; i <= 4; i++) {
    await draw.click();
    await expect(count).toHaveText(i + ' / 4');
  }
  await expect(page.locator('.dots-note')).toContainText('방문하는 동안');
});
