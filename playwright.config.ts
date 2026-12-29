import { defineConfig, devices } from '@playwright/test';

/** Several copies of the project can be tested side by side, each on its own port. */
const PORT = Number(process.env.PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // GitHub's computers are slow and have no graphics chip, so there the drawings take a processor's time.
  timeout: process.env.CI ? 30_000 : 15_000,
  reporter: 'list',
  use: {
    ...devices['iPhone 15'],
    // Chromium at the size of an iPhone 15. Safari's own engine is checked on the real phone.
    defaultBrowserType: 'chromium',
    actionTimeout: 5_000,
    // A test computer draws all of it without a graphics chip, and no test depends on how sharp it is.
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
