import { defineConfig } from '@playwright/test';

const PORT = 4174;

/**
 * Runs against the production build: in the installed Chrome and Edge, and in the Firefox and WebKit
 * that come with Playwright (`npx playwright install firefox webkit`).
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-GB' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } },
    { name: 'edge', use: { channel: 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    // The engine of Safari, which itself only runs on Apple devices.
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
