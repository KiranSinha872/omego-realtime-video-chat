import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: process.env.OMEGO_BASE_URL ? '**/hosted.spec.ts' : ['**/local.spec.ts', '**/security.spec.ts'],
  timeout: process.env.OMEGO_BASE_URL ? 120_000 : 45_000,
  workers: 1,
  use: {
    baseURL: process.env.OMEGO_BASE_URL || 'http://localhost:5173',
    channel: 'chrome',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
    permissions: ['camera', 'microphone'],
  },
  webServer: process.env.OMEGO_BASE_URL ? undefined : {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
