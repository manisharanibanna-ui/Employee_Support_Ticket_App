import path from 'node:path';
import { defineConfig } from '@playwright/test';

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} before running the shared-state practice suite.`);
  }
  return value;
}

const apiBaseUrl = requiredEnvironmentVariable('QA06_API_BASE_URL');
const configuredPort = requiredEnvironmentVariable('PORT');
const qaDatabasePath = path.resolve(
  requiredEnvironmentVariable('QA06_DB_PATH'),
);
const appDatabasePath = path.resolve(
  requiredEnvironmentVariable('DB_PATH'),
);
const runId = requiredEnvironmentVariable('QA06_RUN_ID');
const apiUrl = new URL(apiBaseUrl);
const expectedDatabaseName = /^qa06-shared-state-[a-zA-Z0-9-]+\.sqlite$/i;

if (
  apiUrl.protocol !== 'http:' ||
  apiUrl.username ||
  apiUrl.password ||
  !['localhost', '127.0.0.1'].includes(apiUrl.hostname)
) {
  throw new Error('QA06_API_BASE_URL must point to a local loopback address.');
}

if (!apiUrl.port || apiUrl.port === '3000' || apiUrl.port !== configuredPort) {
  throw new Error('Use the same dedicated non-default port for PORT and QA06_API_BASE_URL.');
}

if (qaDatabasePath.toLowerCase() !== appDatabasePath.toLowerCase()) {
  throw new Error('DB_PATH and QA06_DB_PATH must identify the same QA database.');
}

if (
  qaDatabasePath.toLowerCase() ===
    path.resolve(process.cwd(), 'database.sqlite').toLowerCase() ||
  !expectedDatabaseName.test(path.basename(qaDatabasePath))
) {
  throw new Error(
    'Refusing to run unless DB_PATH is a separate qa06-shared-state-*.sqlite file.',
  );
}

if (!/^[a-zA-Z0-9-]+$/.test(runId)) {
  throw new Error('QA06_RUN_ID may contain only letters, numbers, and hyphens.');
}

export default defineConfig({
  testDir: '.',
  testMatch: 'shared-state-practice.spec.ts',
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: apiBaseUrl,
    trace: 'off',
  },
  projects: [
    {
      name: 'shared-state-seed',
      grep: /@qa06-seed/,
    },
    {
      name: 'shared-state-race',
      grep: /@qa06-race/,
      dependencies: ['shared-state-seed'],
    },
    {
      name: 'isolated-correction',
      grep: /@qa06-isolated/,
    },
  ],
});
