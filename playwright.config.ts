import { defineConfig } from '@playwright/test';

const PORT = 4173;

/** Only Chromium can print from a test. */
const NO_PDF = { grepInvert: /@pdf/ };

/**
 * Runs against the production build: in the installed Chrome and Edge, and in the Firefox and WebKit
 * that come with Playwright (`npx playwright install firefox webkit`).
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  // Accessibility scans take a while on a busy machine.
  timeout: 60_000,
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-GB' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'edge', use: { channel: 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox' }, ...NO_PDF },
    // The engine of Safari, which itself only runs on Apple devices.
    { name: 'webkit', use: { browserName: 'webkit' }, ...NO_PDF },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
