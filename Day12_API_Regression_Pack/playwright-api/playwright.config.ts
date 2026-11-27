import { defineConfig } from '@playwright/test';
import baseConfig from '../../playwright.config';

export default defineConfig({
  ...baseConfig,
  testDir: '.',
  testMatch: ['api-regression.spec.ts', 'negative-api-regression.spec.ts'],
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  projects: [{ name: 'api' }],
  use: {
    ...baseConfig.use,
    baseURL: process.env.API_BASE_URL || 'http://localhost:3000',
  },
});
