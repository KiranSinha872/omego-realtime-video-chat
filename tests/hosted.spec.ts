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
  try {
    for (const [index, page] of pages.entries()) {
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config?: RTCConfiguration) {
            super(config);
            console.info('ICE servers:', this.getConfiguration().iceServers?.length);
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
      await page.getByPlaceholder('Enter a nickname...').fill(`hosted_browser_${index}`);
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
