import { defineConfig, devices } from '@playwright/test';

/** Phones are always held sideways. Their fine pixels are left out: without a graphics card they only cost time. */
const sideways = (name: string) => {
  const { viewport, userAgent, isMobile, hasTouch } = devices[`${name} landscape`]!;
  return { viewport, screen: viewport, userAgent, deviceScaleFactor: 1, isMobile, hasTouch };
};
const everywhere = { locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block' as const };

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  // The machines of GitHub are several times slower, and one is twice as fast as the next. The limit is there to find
  // tests that hang, not machines that are slow.
  timeout: process.env.CI ? 240_000 : 60_000,
  expect: { timeout: process.env.CI ? 20_000 : 10_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Each worker runs its own game server and database next to several browsers.
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  // Recording several browsers at once is slow, so only a second try on CI is recorded. Locally: --trace on.
  use: { ...everywhere, screenshot: 'only-on-failure', trace: 'on-first-retry' },
  webServer: { command: 'node tests/e2e/server.ts', url: `http://127.0.0.1:${process.env.E2E_PORT ?? 3499}`, stdout: 'pipe', timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
  projects: [
    { name: 'android', testIgnore: /keyboard/, use: { browserName: 'chromium', contextOptions: { ...everywhere, ...sideways('Pixel 7') } } },
    { name: 'iphone', testMatch: /(solo|devices|taps|setup)\.spec/, use: { browserName: 'webkit', contextOptions: { ...everywhere, ...sideways('iPhone 15') } } },
    { name: 'desktop', testMatch: /keyboard\.spec/, use: { browserName: 'chromium', contextOptions: { ...everywhere, viewport: { width: 1440, height: 900 } } } },
  ],
});
