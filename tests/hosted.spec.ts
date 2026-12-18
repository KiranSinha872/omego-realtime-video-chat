import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const frontend = process.env.OMEGO_BASE_URL;
const backend = process.env.OMEGO_API_URL;
const require = createRequire(new URL('../ui/package.json', import.meta.url));
const { io } = require('socket.io-client');

test('hosted backend accepts its frontend and rejects other browser origins', async ({ request }) => {
  expect(frontend && backend, 'Set OMEGO_BASE_URL and OMEGO_API_URL').toBeTruthy();
  const health = await request.get(backend!);
  expect(health.ok()).toBe(true);
  expect(await health.text()).toBe('OK');
  for (const transport of ['polling', 'websocket']) {
    for (const allowed of [true, false]) {
      const socket = io(backend, {
        transports: [transport], reconnection: false, timeout: 20_000,
        extraHeaders: { Origin: allowed ? frontend : 'https://unauthorized.example' },
        auth: { nick: `hosted_${transport}`, did: 'omego-hosted-probe' },
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`Timed out: ${transport}`)), 25_000);
          socket.once('welcome', () => {
            clearTimeout(timer);
            allowed ? resolve() : reject(new Error('Unauthorized origin accepted'));
          });
          socket.once('connect_error', (error: Error) => {
            clearTimeout(timer);
            allowed ? reject(error) : resolve();
          });
        });
      } finally { socket.disconnect(); }
    }
  }
});

test('hosted browsers exchange video, rematch, leave, and cancel', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext({ isMobile: true, viewport: {width: 390, height: 844}, permissions: ['camera', 'microphone'] }), browser.newContext({ permissions: ['camera', 'microphone'] })]);
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  const run = Date.now().toString(36);
  try {
    for (const [index, page] of pages.entries()) {
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config?: RTCConfiguration) {
            super(config);
            (window as any).probePC = this;
            this.addEventListener('icecandidate', e => {
              if (e.candidate) console.info('ICE type:', e.candidate.type);
            });
          }
        };
      });
      page.on('console', line => { if (line.text().startsWith('ICE ')) console.log(index, line.text()); });
      await page.goto(frontend!);
      await expect(page).toHaveTitle('OmeGo');
      await page.getByRole('button', { name: 'Get started' }).click();
      await page.getByPlaceholder('Enter a nickname...').fill(`probe_${run}_${index}`);
      await page.getByRole('button', { name: 'Start Chatting' }).click();
      await expect(page.getByRole('button', { name: 'Find Someone' })).toBeEnabled({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Find Someone' }).click();
    }
    for (const page of pages) {
      await expect.poll(() => page.locator('video').first().evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
      await expect.poll(() => page.locator('video').first().evaluate((video: HTMLVideoElement) =>
        video.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(5);
      await expect(page.getByText(/Connecting\.\.\./)).toBeHidden();
      await expect.poll(() => page.locator('video').first().evaluate((video: HTMLVideoElement) =>
        (video.srcObject as MediaStream)?.getAudioTracks().some((track) => track.readyState === 'live')
      )).toBe(true);
    }
    await pages[0].screenshot({ path: 'artifacts/omego-hosted-video-test.png', fullPage: true });
    const previous = await Promise.all(pages.map((page) => page.locator('video').first().evaluate((video: HTMLVideoElement) => (video.srcObject as MediaStream).id)));
    const inspect = (page: typeof pages[number]) => page.evaluate(async () => {
      const pc = (window as any).probePC as RTCPeerConnection;
      let frames = 0, audio = 0;
      (await pc.getStats()).forEach(s => {
        if (s.type !== 'inbound-rtp') return;
        if (s.kind === 'video') frames += s.framesDecoded;
        if (s.kind === 'audio') audio += s.packetsReceived;
      });
      return {
        urls: pc.getConfiguration().iceServers?.flatMap(server => server.urls),
        key: pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/)?.[1],
        connected: pc.connectionState === 'connected' && pc.signalingState === 'stable',
        frames, audio,
      };
    });
    const initial = await Promise.all(pages.map(inspect));
    for (const state of initial) {
      expect(state.urls).toHaveLength(2);
      expect(state.urls?.every(url => url.startsWith('stun:'))).toBe(true);
    }
    // Simulate a network return on the answerer. The media and SDP exchange are real.
    await pages[0].evaluate(() => window.dispatchEvent(new Event('online')));
    for (const [i, page] of pages.entries()) {
      await page.bringToFront();
      await page.getByText('Call details').click();
      await expect(page.getByText(/Decoded frames · [1-9]/)).toBeVisible({timeout: 10000});
      await expect.poll(async () => {
        const now = await inspect(page);
        return now.connected && !!now.key && now.key !== initial[i].key &&
          now.frames > initial[i].frames + 10 && now.audio > initial[i].audio;
      }, {timeout: 20000}).toBe(true);
      await page.locator('video').first().evaluate((v: HTMLVideoElement) =>
        new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('No rendered video after ICE restart')), 12000);
          v.requestVideoFrameCallback(() => { clearTimeout(timeout); resolve(); });
        }));
      expect(await page.locator('video').first().evaluate((v: HTMLVideoElement) =>
        (v.srcObject as MediaStream).id)).toBe(previous[i]);
    }
    await pages[0].getByRole('button', { name: 'Next', exact: true }).click();
    for (const [index, page] of pages.entries()) {
      await expect.poll(() => page.locator('video').first().evaluate((video: HTMLVideoElement) => (video.srcObject as MediaStream)?.id), { timeout: 30_000 }).not.toBe(previous[index]);
      await expect.poll(() => page.locator('video').first().evaluate((video: HTMLVideoElement) => video.videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
    }
    await pages[0].getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(pages[0].getByRole('button', { name: 'Get started' })).toBeVisible();
    await expect(pages[1].getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
    await pages[1].getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(pages[1].getByRole('button', { name: 'Find Someone' })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await Promise.all(contexts.map((context) => context.close())); }
});
