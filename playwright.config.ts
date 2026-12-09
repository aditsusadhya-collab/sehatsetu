import { defineConfig, devices } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '3100';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const distDir = process.env.NEXT_DIST_DIR ?? '.next-e2e';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'mobile-360',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 360, height: 740 },
      },
    },
  ],
  webServer: {
    command: `npx next build && npx next start -p ${port} -H 127.0.0.1`,
    url: `${baseURL}/api/v1/health`,
    env: {
      NEXT_DIST_DIR: distDir,
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
