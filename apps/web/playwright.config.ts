import { defineConfig, devices } from '@playwright/test';

/** Prints in our own house, so the tests decide when a parcel leaves. */
const PRINT_PROVIDER = 'in_house';

const saidNo = {
  cookies: [
    {
      name: 'fg_cookies',
      value: 'no',
      domain: 'localhost',
      path: '/',
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    },
  ],
  origins: [],
};

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    // Everybody already said no to the cookie, so the question is not in the way.
    storageState: saidNo,
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
  webServer: [
    {
      command: 'node --env-file-if-exists=../../.env ../api/dist/main.js',
      url: 'http://localhost:3001/api/v1/ready',
      // The web server passes the visitor's address on, as a load balancer does in production.
      env: { TRUST_PROXY_HOPS: '1', PRINT_PROVIDER },
      reuseExistingServer: !process.env.CI,
    },
    {
      // Makes the uploaded photos ready. It has no address; the tests wait for the photos.
      command: 'node --env-file-if-exists=../../.env ../worker/dist/main.js',
      env: { PRINT_PROVIDER },
    },
    {
      command: 'pnpm start',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
