import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 15000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['./tests/browser/pending-reporter.js']],
  use: {
    baseURL: 'http://localhost:3000',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000/keydrop/en/category/brass.html',
    reuseExistingServer: true,
    timeout: 30000,
  },
});
