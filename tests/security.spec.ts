import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const require = createRequire(new URL('../ui/package.json', import.meta.url));
const { io } = require('socket.io-client');

function event(socket: any, name: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out: ${name}`)), 5000);
    socket.once(name, (value: any) => { clearTimeout(timeout); resolve(value); });
  });
}

for (const transport of ['polling', 'websocket']) {
  test(`rejects unauthorized origins over ${transport}`, async () => {
    const socket = io('http://localhost:8888', {
      transports: [transport], reconnection: false,
      extraHeaders: { Origin: 'https://untrusted.example' },
      auth: { nick: 'blocked_origin', did: 'test-device' },
    });
    try { await event(socket, 'connect_error'); expect(socket.connected).toBe(false); }
    finally { socket.disconnect(); }
  });
}

test('malformed signaling and messages are ignored without crashing or forwarding', async () => {
  const a = io('http://localhost:8888', { auth: { nick: 'secure_alice', did: 'a' }, reconnection: false });
  const b = io('http://localhost:8888', { auth: { nick: 'secure_bob', did: 'b' }, reconnection: false });
  try {
    await Promise.all([event(a, 'welcome'), event(b, 'welcome')]);
    const searching = event(a, 'searching'); a.emit('find_match'); await searching;
    const matched = Promise.all([event(a, 'matched'), event(b, 'matched')]);
    b.emit('find_match'); await matched;
    const forwarded: string[] = [];
    for (const name of ['webrtc_offer', 'webrtc_answer', 'ice_candidate', 'message']) {
      b.on(name, () => forwarded.push(name));
    }
    for (const name of ['webrtc_offer', 'webrtc_answer', 'ice_candidate']) {
      for (const payload of [undefined, null, [], 'bad', { to: b.id }, { to: b.id, offer: { type: 'offer', sdp: 123 }, candidate: { candidate: {} }, answer: [] }]) {
        a.emit(name, payload);
      }
    }
    a.emit('message', { unexpected: true });
    a.emit('message', 'x'.repeat(4001));
    const marker = event(b, 'message'); a.emit('message', 'still-working');
    expect((await marker).text).toBe('still-working');
    expect(forwarded).toEqual(['message']);
    expect(a.connected && b.connected).toBe(true);
  } finally { a.disconnect(); b.disconnect(); }
});

test('event flooding disconnects the offending socket', async () => {
  const socket = io('http://localhost:8888', { auth: { nick: 'flood_test', did: 'flood' }, reconnection: false });
  try {
    await event(socket, 'welcome');
    const disconnected = event(socket, 'disconnect');
    for (let i = 0; i < 301; i++) socket.emit('ping');
    await disconnected;
    expect(socket.connected).toBe(false);
  } finally { socket.disconnect(); }
});

test('production requires explicit HTTPS origins and checks websocket handshakes', async () => {
  const invalid = spawn('bun', ['run', 'main.ts'], {
    cwd: new URL('../api/', import.meta.url),
    env: { ...process.env, NODE_ENV: 'production', CLIENT_ORIGINS: '', PORT: '9889' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let invalidOutput = '';
  invalid.stderr.on('data', (chunk) => { invalidOutput += chunk; });
  expect((await once(invalid, 'exit'))[0]).not.toBe(0);
  expect(invalidOutput).toContain('Set CLIENT_ORIGINS');

  const server = spawn('bun', ['run', 'main.ts'], {
    cwd: new URL('../api/', import.meta.url),
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '9889', CLIENT_ORIGINS: 'https://omego.example' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.once('exit', (code) => reject(new Error(`Production server exited ${code}: ${output}`)));
      server.stdout.on('data', (chunk) => { output += chunk; if (output.includes('[OmeGo]')) resolve(); });
      server.stderr.on('data', (chunk) => { output += chunk; });
    });
    for (const origin of [undefined, 'https://untrusted.example', 'https://omego.example']) {
      const socket = io('http://127.0.0.1:9889', {
        transports: ['websocket'], reconnection: false,
        extraHeaders: origin ? { Origin: origin } : {},
        auth: { nick: 'production_test', did: 'production-device' },
      });
      try {
        await event(socket, origin === 'https://omego.example' ? 'welcome' : 'connect_error');
        expect(socket.connected).toBe(origin === 'https://omego.example');
      } finally { socket.disconnect(); }
    }
    expect(output).not.toContain('production_test');
  } finally {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await exited;
  }
});

test('a matched peer cannot crash the browser with malformed SDP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const peer = io('http://localhost:8888', { auth: { nick: 'malformed_peer', did: 'malformed-device' }, reconnection: false });
  try {
    await event(peer, 'welcome');
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByPlaceholder('Enter a nickname...').fill('malformed_target');
    await page.getByRole('button', { name: 'Start Chatting' }).click();
    const find = page.getByRole('button', { name: 'Find Someone' });
    await expect(find).toBeEnabled();
    await find.click();
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
    const matched = event(peer, 'matched'); peer.emit('find_match');
    const { partnerId } = await matched;
    const left = event(peer, 'partner_left');
    peer.emit('webrtc_offer', { to: partnerId, offer: { type: 'offer', sdp: 'not-valid-sdp' } });
    await left;
    await expect(find).toBeEnabled();
    expect(errors).toEqual([]);
  } finally { peer.disconnect(); }
});
