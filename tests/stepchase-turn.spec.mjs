import { expect, test } from '@playwright/test';
import handler from '../api/turn.ts';

async function request({ keyId, token, fetch, method = 'GET' }) {
  const env = ['CF_TURN_KEY_ID', 'CF_TURN_API_TOKEN'];
  const before = env.map((name) => process.env[name]);
  const originalFetch = globalThis.fetch;
  [keyId, token].forEach((value, i) => {
    if (value === undefined) delete process.env[env[i]];
    else process.env[env[i]] = value;
  });
  globalThis.fetch = fetch;
  const result = { headers: {} };
  try {
    await handler({ method }, {
      setHeader(name, value) { result.headers[name] = value; },
      status(code) {
        result.status = code;
        return { json(body) { result.body = body; } };
      },
    });
    return result;
  } finally {
    globalThis.fetch = originalFetch;
    before.forEach((value, i) => {
      if (value === undefined) delete process.env[env[i]];
      else process.env[env[i]] = value;
    });
  }
}

test('TURN 키가 빠져 있으면 상류 호출 없이 STUN으로 진행한다', async () => {
  const result = await request({ keyId: 'mock-id', fetch: () => { throw Error('unexpected upstream request'); } });
  expect(result).toEqual({
    headers: { 'Cache-Control': 'no-store, max-age=0' },
    status: 200,
    body: { configured: false, turnServers: [], ttl: 0 },
  });
});

test('TURN 키가 있으면 임시 자격만 브라우저에 건넨다', async () => {
  const credentials = { urls: ['turn:relay.example:3478', 'turns:relay.example:443'], username: 'temporary-user', credential: 'temporary-password' };
  const result = await request({
    keyId: 'mock-id',
    token: 'mock-secret',
    fetch: async (url, init) => {
      expect(url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/mock-id/credentials/generate-ice-servers');
      expect(init).toMatchObject({
        method: 'POST',
        headers: { Authorization: 'Bearer mock-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 43200 }),
      });
      return Response.json({
        iceServers: [{ urls: ['stun:relay.example:3478'] }, { ...credentials, urls: [...credentials.urls, 'stun:relay.example:443'] }],
      }, { status: 201 });
    },
  });
  expect(result).toEqual({
    headers: { 'Cache-Control': 'no-store, max-age=0' },
    status: 200,
    body: { configured: true, turnServers: [credentials], ttl: 43200 },
  });
});
