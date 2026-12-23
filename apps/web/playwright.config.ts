import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  // Several learning pages replay full persisted histories on load, which is slow on a busy
  // machine: wait longer for each result and run fewer browsers on the small CI runner.
  expect: { timeout: 15_000 },
  workers: process.env.CI ? 2 : 4,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',
    viewport: { width: 1_440, height: 900 },
  },
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER ? undefined : {
    command: 'pnpm start',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
})
