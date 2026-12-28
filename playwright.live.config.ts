import { defineConfig } from '@playwright/test';

/**
 * Plays on a server that is already running, at real speed, with two different browsers. It leaves a few guests behind,
 * who are forgotten after 90 days. Started by infrastructure/check-live.sh.
 */
export default defineConfig({
  testDir: 'tests/live',
  outputDir: 'test-results/live',
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  workers: 3,
  fullyParallel: true,
  reporter: [['list']],
  use: { locale: 'he-IL', timezoneId: 'Asia/Jerusalem', screenshot: 'only-on-failure' },
});
