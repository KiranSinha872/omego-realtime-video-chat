import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../ui/package.json', import.meta.url));
const { io } = require('socket.io-client');

function event(socket: any, name: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out: ${name}`)), 5000);
    socket.once(name, (data: any) => { clearTimeout(timeout); resolve(data); });
  });
}

test('local signaling: match, chat, SDP, ICE, cancel, next, disconnect, nickname cleanup', async () => {
  const sockets: any[] = [];
  async function connect(nick: string, did = nick) {
    const s = io('http://localhost:8888', { auth: { nick, did }, forceNew: true, reconnection: false });
    sockets.push(s);
    await event(s, 'welcome');
    return s;
  }
  try {
    const a = await connect('test_alice');
    const b = await connect('test_bob');
    const c = await connect('test_carol');
    const searching = event(a, 'searching'); a.emit('find_match'); await searching;
    a.emit('cancel_search');
    const bSearching = event(b, 'searching'); b.emit('find_match'); await bSearching;
    const matchA = event(a, 'matched'); const matchB = event(b, 'matched');
    a.emit('find_match');
    expect((await matchA).partnerId).toBe(b.id);
    expect((await matchB).partnerId).toBe(a.id);
    const message = event(b, 'message'); a.emit('message', 'hello');
    expect(await message).toEqual({ from: 'test_alice', text: 'hello' });
    for (const [name, field, value] of [
      ['webrtc_offer', 'offer', { type: 'offer', sdp: 'local-offer' }],
      ['webrtc_answer', 'answer', { type: 'answer', sdp: 'local-answer' }],
      ['ice_candidate', 'candidate', { candidate: 'local-ice' }],
    ] as const) {
      const received = event(b, name); a.emit(name, { [field]: value, to: b.id });
      expect(await received).toEqual({ [field]: value, from: a.id });
    }
    // Paired users cannot enter another match, and outsiders cannot signal a peer.
    a.emit('find_match');
    const cSearching = event(c, 'searching'); c.emit('find_match'); await cSearching;
    let injected = false; b.once('webrtc_offer', () => { injected = true; });
    c.emit('webrtc_offer', { offer: {}, to: b.id });
    const left = event(b, 'partner_left'); a.emit('next', { partnerId: c.id }); await left;
    const ac = event(a, 'matched'); const ca = event(c, 'matched'); a.emit('find_match');
    await ac; await ca;
    expect(injected).toBe(false);
    const disconnected = event(c, 'partner_left'); a.disconnect(); await disconnected;
    const reclaimed = await connect('test_alice', 'new-device');
    expect(reclaimed.connected).toBe(true);
    // Same-device refresh must not leave the replacement nickname unclaimed.
    const replacement = await connect('test_alice', 'new-device');
    expect(reclaimed.connected).toBe(false);
    const rejected = io('http://localhost:8888', { auth: { nick: 'test_alice', did: 'other-device' }, reconnection: false });
    sockets.push(rejected); await event(rejected, 'nick_taken');
    expect(replacement.connected).toBe(true);
  } finally { sockets.forEach((s) => s.disconnect()); }
});

test('two browsers exchange real WebRTC video locally, skip, cancel and release cameras', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext({ permissions: ['camera', 'microphone'] }), browser.newContext({ permissions: ['camera', 'microphone'] })]);
  const pages = await Promise.all(contexts.map((c) => c.newPage()));
  const external: string[] = [];
  const errors: string[] = [];
  for (const page of pages) {
    page.on('request', (req) => { if (!['localhost', '127.0.0.1'].includes(new URL(req.url()).hostname)) external.push(req.url()); });
    page.on('pageerror', (error) => errors.push(error.message));
  }
  try {
    for (const [i, page] of pages.entries()) {
      await page.addInitScript(() => {
        const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        (window as any).__mediaTracks = [];
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await getUserMedia(constraints);
          (window as any).__mediaTracks.push(...stream.getTracks());
          return stream;
        };
      });
      await page.goto('/');
      await expect(page).toHaveTitle('OmeGo');
      await page.getByRole('button', { name: 'Get started' }).click();
      await page.getByPlaceholder('Enter a nickname...').fill(`browser_${i}`);
      await page.getByRole('button', { name: 'Start Chatting' }).click();
      await expect(page.getByRole('button', { name: 'Find Someone' })).toBeEnabled();
      await page.getByRole('button', { name: 'Find Someone' }).click();
    }
    for (const page of pages) {
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 }).toBeGreaterThan(0);
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    }
    const previousStreams = await Promise.all(pages.map((page) => page.locator('video').first().evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream).id)));
    await pages[0].getByRole('button', { name: 'Next', exact: true }).click();
    for (const [index, page] of pages.entries()) {
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream)?.id)).not.toBe(previousStreams[index]);
      await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 }).toBeGreaterThan(0);
    }
    await pages[0].getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(pages[0].getByRole('button', { name: 'Get started' })).toBeVisible();
    await expect.poll(() => pages[0].evaluate(() => (window as any).__mediaTracks.every((track: MediaStreamTrack) => track.readyState === 'ended'))).toBe(true);
    await expect(pages[1].getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
    await pages[1].getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(pages[1].getByRole('button', { name: 'Find Someone' })).toBeVisible();
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await Promise.all(contexts.map((c) => c.close())); }
});

test('denied camera leaves a usable local error and exit', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Denied', 'NotAllowedError')); });
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByPlaceholder('Enter a nickname...').fill('no_camera');
    await page.getByRole('button', { name: 'Start Chatting' }).click();
    await expect(page.getByText('Camera access denied', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  } finally { await context.close(); }
});

test('a match without a media route stays in connecting state', async ({ browser }) => {
  const pages = await Promise.all([browser.newPage(), browser.newPage()]);
  try {
    for (const [i, page] of pages.entries()) {
      await page.addInitScript((index) => {
        localStorage.setItem('nick', 'blocked_' + index);
        localStorage.setItem('did', 'blocked_' + index);
        // No relay available. SDP and track events still arrive.
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config?: RTCConfiguration) {
            super({ ...config, iceServers: [], iceTransportPolicy: 'relay' });
          }
        };
      }, i);
      await page.goto('/');
      await page.getByRole('button', { name: 'Find Someone' }).click();
    }
    for (const page of pages) {
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) =>
        (v.srcObject as MediaStream)?.getVideoTracks().length)).toBe(1);
      await expect(page.getByText(/Connecting\.\.\./)).toBeVisible();
      await expect(page.getByText(/network|Network/).first()).toBeVisible({ timeout: 18000 });
    }
  } finally { await Promise.all(pages.map(page => page.close())); }
});

test('mobile playback recovers from autoplay rejection with streamless tracks', async ({ browser }) => {
  const pages = await Promise.all([browser.newPage({ isMobile: true, viewport: {width: 390, height: 844} }), browser.newPage()]);
  try {
    for (const [i, page] of pages.entries()) {
      await page.addInitScript((index) => {
        localStorage.setItem('nick', 'mobile_' + index);
        localStorage.setItem('did', 'mobile_' + index);
        const addTrack = RTCPeerConnection.prototype.addTrack;
        RTCPeerConnection.prototype.addTrack = function(track) { return addTrack.call(this, track); };
        const play = HTMLMediaElement.prototype.play;
        let deny = true;
        HTMLMediaElement.prototype.play = function() {
          if (!this.muted && deny) {
            deny = false;
            return Promise.reject(new DOMException('Tap required', 'NotAllowedError'));
          }
          return play.call(this);
        };
      }, i);
      await page.goto('/');
      await page.getByRole('button', { name: 'Find Someone' }).click();
    }
    for (const [i, page] of pages.entries()) {
      await page.getByRole('button', { name: 'Tap to play video' }).click();
      await expect(page.getByText('mobile_' + (1-i), {exact:true})).toBeVisible();
      await expect.poll(() => page.locator('video').first().evaluate((v: HTMLVideoElement) =>
        v.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(3);
    }
  } finally { await Promise.all(pages.map(page => page.close())); }
});

test('same match survives simultaneous ICE restarts, congestion and a video stall', async ({ browser }) => {
  test.setTimeout(75000);
  const pages = await Promise.all([browser.newPage(), browser.newPage()]);
  const errors: string[] = [];
  try {
    for (const [i, page] of pages.entries()) {
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(index => {
        localStorage.setItem('nick', 'recover_' + index);
        localStorage.setItem('did', 'recover_' + index);
        const w = window as any;
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config?: RTCConfiguration) {
            super(config);
            w.peer = this;
          }
          async getStats(selector?: MediaStreamTrack | null) {
            const stats = new Map(await super.getStats(selector));
            stats.forEach(s => {
              if (s.kind !== 'video') return;
              if (w.congested && s.type === 'outbound-rtp') s.qualityLimitationReason = 'bandwidth';
              if (w.frozen && s.type === 'inbound-rtp') s.framesDecoded = 0;
            });
            return stats;
          }
        };
      }, i);
      await page.goto('/');
      await page.getByRole('button', {name: 'Find Someone'}).click();
      if (!i) await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
    }
    const state = (page: typeof pages[number]) => page.evaluate(() => {
      const pc = (window as any).peer as RTCPeerConnection;
      const video = document.querySelector('video')!;
      return {
        key: pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/)?.[1],
        stream: (video.srcObject as MediaStream)?.id,
        time: video.currentTime,
        cap: pc.getSenders().find(s => s.track?.kind === 'video')?.getParameters().encodings[0]?.maxBitrate,
        connected: pc.connectionState === 'connected' && pc.signalingState === 'stable',
      };
    });
    for (const page of pages) {
      await page.getByText('Call details').click();
      await expect(page.getByText(/Decoded frames · [1-9]/)).toBeVisible({ timeout: 10000 });
    }
    const before = await Promise.all(pages.map(state));
    await Promise.all(pages.map(page => page.evaluate(() => window.dispatchEvent(new Event('online')))));
    for (const [i,page] of pages.entries()) {
      await page.bringToFront();
      await expect.poll(async () => {
        const now = await state(page);
        return now.connected && !!now.key && now.key !== before[i].key && now.stream === before[i].stream &&
          now.time > before[i].time + 0.6;
      }, {timeout: 10000}).toBe(true);
      await page.locator('video').first().evaluate((video: HTMLVideoElement) =>
        new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error(JSON.stringify([document.visibilityState,video.paused,video.readyState,video.currentTime,video.videoWidth,video.getVideoPlaybackQuality().totalVideoFrames,document.querySelector('details')?.textContent]))), 12000);
          video.requestVideoFrameCallback(() => { clearTimeout(timeout); resolve(); });
        }));
    }
    const page = pages[0];
    await page.evaluate(() => { (window as any).congested = true; });
    await expect.poll(async () => (await state(page)).cap, {timeout: 9000}).toBe(320000);
    await page.evaluate(() => { (window as any).congested = false; (window as any).frozen = true; });
    const prior = await state(page);
    await expect.poll(async () => (await state(page)).key, {timeout: 19000}).not.toBe(prior.key);
    await page.evaluate(() => { (window as any).frozen = false; });
    await expect.poll(async () => (await state(page)).cap, {timeout: 15000}).toBeUndefined();
    await expect(page.getByText('recover_1', {exact:true})).toBeVisible({timeout: 10000});
    expect((await state(page)).stream).toBe(prior.stream);
    expect(errors).toEqual([]);
  } finally { await Promise.all(pages.map(page => page.close())); }
});
