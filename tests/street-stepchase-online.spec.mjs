import { expect, test } from '@playwright/test';
import stages from '../src/games/stepchase/data/stages.json' with { type: 'json' };

// 로컬 릴레이가 브라우저 사이로 Nostr 이벤트만 전달한다. 게임 상태는 실제 WebRTC 데이터 채널을 지난다.
function localRelay() {
  const relays = new Map();
  return async (context) => {
    await context.routeWebSocket('wss://**', (socket) => {
      const url = socket.url();
      const relay = relays.get(url) ?? { events: new Map(), clients: new Map() };
      relays.set(url, relay);
      const subscriptions = new Map();
      relay.clients.set(socket, subscriptions);
      const send = (target, message) => target.send(JSON.stringify(message));
      const matches = (event, filter) =>
        event.created_at >= (filter.since ?? 0) &&
        (!filter.kinds || filter.kinds.includes(event.kind)) &&
        (!filter['#x'] || event.tags.some(([key, topic]) => key === 'x' && filter['#x'].includes(topic)));
      socket.onMessage((raw) => {
        const [type, idOrEvent, ...filters] = JSON.parse(raw);
        if (type === 'REQ') {
          subscriptions.set(idOrEvent, filters);
          for (const event of relay.events.values()) {
            if (filters.some((filter) => matches(event, filter))) send(socket, ['EVENT', idOrEvent, event]);
          }
          send(socket, ['EOSE', idOrEvent]);
        } else if (type === 'CLOSE') {
          subscriptions.delete(idOrEvent);
        } else if (type === 'EVENT') {
          const event = idOrEvent;
          relay.events.set(event.id, event);
          send(socket, ['OK', event.id, true, '']);
          for (const [target, subs] of relay.clients) {
            for (const [id, predicates] of subs) {
              if (predicates.some((filter) => matches(event, filter))) send(target, ['EVENT', id, event]);
            }
          }
        }
      });
      socket.onClose(() => relay.clients.delete(socket));
    });
  };
}

async function trackConnections(context) {
  await context.addInitScript(() => {
    const peers = [];
    const channels = new Set();
    const NativePeer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativePeer {
      constructor(...args) {
        super(...args);
        peers.push(this);
        this.addEventListener('datachannel', (event) => channels.add(event.channel));
      }
      createDataChannel(...args) {
        const channel = super.createDataChannel(...args);
        channels.add(channel);
        return channel;
      }
    };
    window.stepChaseOnline = () => ({
      connected: peers.filter((peer) => peer.connectionState === 'connected').length,
      pending: peers.filter((peer) => peer.connectionState !== 'closed').length,
      openChannels: [...channels].filter((channel) => channel.readyState === 'open').length,
      stunOnly: peers.length > 0 && peers.every((peer) => peer.getConfiguration().iceServers.every((server) =>
        [server.urls].flat().every((url) => url.startsWith('stun:')),
      )),
    });
  });
}

for (const hostRole of ['p1', 'p2']) test(`STUN 대전(방장 ${hostRole})에서 각자 보상을 저장하고 나가면 연결을 정리한다`, async ({ browser, baseURL, isMobile }) => {
  test.skip(isMobile, '독립 브라우저 컨텍스트 두 개로 검증');
  test.setTimeout(120_000);
  const relay = localRelay();
  const errors = [];
  const contexts = await Promise.all([
    browser.newContext({ baseURL, viewport: { width: 960, height: 640 } }),
    browser.newContext({ baseURL, viewport: { width: 960, height: 640 } }),
  ]);
  try {
    const [host, guest] = await Promise.all(contexts.map(async (context) => {
      await relay(context);
      await trackConnections(context);
      await context.route('**/api/turn', (route) => route.fulfill({
        json: { configured: false, turnServers: [], ttl: 0 },
      }));
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      const networkChunks = [];
      page.on('request', (request) => {
        if (/\/assets\/NetworkManager-[\w-]+\.js/.test(request.url())) networkChunks.push(request.url());
      });
      await page.goto('/games/stepchase?q=low&npc=0');
      await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 45_000 });
      await page.locator('#cabinet').click();
      await expect(page.locator('[data-action="start-match"]')).toBeVisible();
      expect(networkChunks).toEqual([]);
      await page.locator('[data-mode="online_p2p"]').click();
      await expect(page.locator('[data-action="create-online-room"]')).toBeEnabled({ timeout: 20_000 });
      expect(networkChunks).toHaveLength(1);
      return page;
    }));
    // 릴레이 구독이 끝난 뒤 두 로비 피어가 서로의 데이터 채널을 열 때까지 기다린다.
    await Promise.all([host, guest].map((page) =>
      expect(page.locator('#online-status-dot')).toContainText('2명', { timeout: 45_000 }),
    ));
    await host.locator('#online-nick-input').fill('로컬 검수 방');
    await host.locator(`[data-host-role="${hostRole}"]`).click();
    await host.locator('[data-action="create-online-room"]').click();
    await expect(host.locator('[data-action="cancel-online-room"]')).toBeVisible();
    const room = guest.locator('.room-item').filter({ hasText: '로컬 검수 방님의 방' });
    await room.getByRole('button', { name: /바로 참가/ }).click({ timeout: 25_000 });

    const trace = (page) => page.evaluate(() => window.stepChaseOnline());
    await expect(host.locator('.hud-root')).toBeVisible({ timeout: 25_000 });
    await expect(guest.locator('.hud-root')).toBeVisible({ timeout: 25_000 });
    await expect.poll(() => trace(guest)).toMatchObject({ stunOnly: true, connected: 2, openChannels: 2 });
    await expect.poll(() => trace(host)).toMatchObject({ stunOnly: true, connected: 2, openChannels: 2 });
    const altitude = guest.locator('.hud-pill .num').first();
    const before = await altitude.textContent();
    const direction = await guest.locator('[data-step-btn].hint-glow').getAttribute('data-step-btn');
    await guest.keyboard.press(direction === 'straight' ? 'ArrowRight' : 'ArrowLeft');
    await expect(altitude).not.toHaveText(before);

    // P1을 하단 몹이 따라잡으면 P2가 이긴다. 방장이 P1이면 방장이 지고, P2이면 방장이 이긴다.
    const hostWon = hostRole === 'p2';
    const hostStatus = hostWon ? /대전 승리/ : /대전 패배/;
    await expect(host.locator('.result-status')).toHaveText(hostStatus, { timeout: 20_000 });
    await expect(guest.locator('.result-status')).toHaveText(hostWon ? /대전 패배/ : /대전 승리/, { timeout: 20_000 });
    const { baseGold, baseStone } = stages.find(({ id }) => id === 1).rewards;
    const money = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('stepchase_save_v1')));
    // 방장이 두 역할의 보상을 함께 보내고, 각자 자기 승패에 맞는 보상을 저장한다(#72).
    const winReward = { gold: 150 + Math.round(baseGold * 1.15), stones: 3 + Math.max(2, baseStone) };
    const lossReward = { gold: 150 + Math.round(baseGold * 0.45), stones: 3 + 1 };
    expect(await money(host)).toMatchObject(hostWon ? winReward : lossReward);
    expect(await money(guest)).toMatchObject(hostWon ? lossReward : winReward);

    await guest.getByRole('button', { name: '거리로 나가기' }).click();
    await expect(guest.locator('#street')).toHaveAttribute('data-render', 'on');
    await expect.poll(() => trace(guest)).toMatchObject({ pending: 0, openChannels: 0 });
    await expect.poll(() => trace(host)).toMatchObject({ connected: 0, openChannels: 0 });
    await expect(host.locator('.result-status')).toHaveText(hostStatus);
    await host.getByRole('button', { name: '공개 로비로 돌아가기' }).click();
    await expect(host.locator('.lobby-notice')).toHaveText('상대 플레이어의 연결이 끊어졌습니다.');
    await host.getByRole('button', { name: '거리로 나가기' }).click();
    await expect.poll(() => trace(host)).toMatchObject({ pending: 0, openChannels: 0 });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
