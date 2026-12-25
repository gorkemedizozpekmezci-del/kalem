import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

/** `npm run screenshots` renews the pictures in `docs/`. */
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'screenshots.ts',
  projects: [{ name: 'chrome', use: { channel: 'chrome' } }],
});
