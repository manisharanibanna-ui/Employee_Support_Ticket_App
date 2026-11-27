
import 'dotenv/config';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:3000';
const databasePathValue = process.env.DB_PATH;

if (!databasePathValue) {
  throw new Error('Set DB_PATH in the local .env file to a disposable QA SQLite database.');
}

const databasePath = path.resolve(databasePathValue);
const projectDatabasePath = path.resolve(__dirname, 'database.sqlite');
const testResultsPath = path.resolve(__dirname, 'test-results');
const databaseRelativePath = path.relative(testResultsPath, databasePath);

if (
  databasePath.toLowerCase() === projectDatabasePath.toLowerCase() ||
  path.extname(databasePath).toLowerCase() !== '.sqlite' ||
  databaseRelativePath.startsWith('..') ||
  path.isAbsolute(databaseRelativePath)
) {
  throw new Error('DB_PATH must point to a separate .sqlite file inside test-results.');
}

export default defineConfig({
  testDir: '.',

  fullyParallel: false,
  workers: 1,

  globalSetup: './playwright-tests/global-setup.ts',

  reporter: [['html', { outputFolder: 'playwright-report', open: 'never' }]],

  use: {
    baseURL: apiBaseUrl,
    headless: true,
    trace: 'on-first-retry',
  },

  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000/api/health',
    timeout: 60_000,
    reuseExistingServer: false,
    env: {
      PORT: '3000',
      DB_PATH: databasePath,
    },
  },

  projects: [
    {
      name: 'chromium',
      testMatch: [
        '**/playwright-tests/ticket-app.spec.ts',
        '**/playwright-tests/ui-regression.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testMatch: [
        '**/playwright-tests/ticket-app.spec.ts',
        '**/playwright-tests/ui-regression.spec.ts',
      ],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: [
        '**/playwright-tests/ticket-app.spec.ts',
        '**/playwright-tests/ui-regression.spec.ts',
      ],
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'api',
      testMatch: [
        '**/Day12_API_Regression_Pack/playwright-api/api-regression.spec.ts',
        '**/Day12_API_Regression_Pack/playwright-api/negative-api-regression.spec.ts',
        '**/Day12_API_Regression_Pack/playwright-api/qa06-api-regression.spec.ts',
      ],
    },
  ],
});
