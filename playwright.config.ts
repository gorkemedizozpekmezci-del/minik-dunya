import { defineConfig } from '@playwright/test';

const PORT = 4174;
const WORLD_PORT = 4175;
const onGitHub = Boolean(process.env['CI']);

/**
 * There is no graphics card on GitHub. Without this, Chrome and Edge would have the processor pretend
 * to be one, which takes far too long. Now they do what they do on any computer without a card.
 */
const launchOptions = { args: onGitHub ? ['--disable-gpu', '--disable-software-rasterizer'] : [] };

/**
 * Runs against the production build: in the installed Chrome and Edge, and in the Firefox and WebKit
 * that come with Playwright (`npx playwright install firefox webkit`).
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // The computers of GitHub are small.
  workers: onGitHub ? 2 : 4,
  timeout: 60_000,
  forbidOnly: onGitHub,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-GB' },
  projects: [
    { name: 'chrome', use: { channel: 'chrome', launchOptions } },
    { name: 'edge', use: { channel: 'msedge', launchOptions } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    // The engine of Safari, which itself only runs on Apple devices.
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: [
    {
      command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: false,
      // No test ever gets to the real shared world.
      env: { VITE_WORLD_URL: `ws://localhost:${WORLD_PORT}/world` },
    },
    {
      command: 'npm run server',
      port: WORLD_PORT,
      reuseExistingServer: false,
      env: { PORT: String(WORLD_PORT), ORIGINS: `http://localhost:${PORT}` },
    },
  ],
});
