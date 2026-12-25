import { defineConfig } from '@playwright/test';

const PORT = 4173;

/** Runs against the production build in the installed Chrome and Edge, the browsers that print. */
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
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
