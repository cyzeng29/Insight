import { defineConfig, devices } from '@playwright/test';

/** Several copies of the project can be tested side by side, each on its own port. */
const PORT = Number(process.env.PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 15_000,
  reporter: 'list',
  use: {
    ...devices['iPhone 15'],
    // Chromium at the size of an iPhone 15. Safari's own engine is checked on the real phone.
    defaultBrowserType: 'chromium',
    actionTimeout: 5_000,
    // Nothing here depends on how sharp the screen is, and a test computer without a graphics chip draws nine times fewer dots.
    deviceScaleFactor: 1,
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'America/Detroit',
    locale: 'en-US',
  },
  webServer: {
    command: `npx vite build --mode web --outDir ../dist-web && npx vite preview --outDir ../dist-web --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
