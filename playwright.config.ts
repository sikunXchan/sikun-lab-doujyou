import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4322' },
  webServer: {
    command: 'npm run build && npx astro preview --port 4322 --ignore-lock',
    url: 'http://localhost:4322/',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    // iPhoneの画面幅（ブラウザはChromiumで代用）
    { name: 'iphone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'pc', use: { viewport: { width: 1366, height: 860 } } },
  ],
});
