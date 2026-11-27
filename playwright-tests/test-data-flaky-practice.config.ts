import path from 'node:path';
import { defineConfig } from '@playwright/test';

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} before running the test-data practice suite.`);
  }
  return value;
}

const apiBaseUrl = requiredEnvironmentVariable('QA06_DATA_API_BASE_URL');
const configuredPort = requiredEnvironmentVariable('PORT');
const qaDatabasePath = path.resolve(
  requiredEnvironmentVariable('QA06_DATA_DB_PATH'),
);
const appDatabasePath = path.resolve(
  requiredEnvironmentVariable('DB_PATH'),
);
const runId = requiredEnvironmentVariable('QA06_DATA_RUN_ID');
const apiUrl = new URL(apiBaseUrl);
const defaultDatabasePath = path.resolve(
  __dirname,
  '..',
  'database.sqlite',
);
const workingDirectoryDatabasePath = path.resolve(
  process.cwd(),
  'database.sqlite',
);

if (
  apiUrl.protocol !== 'http:' ||
  apiUrl.username ||
  apiUrl.password ||
  !['localhost', '127.0.0.1'].includes(apiUrl.hostname)
) {
  throw new Error(
    'QA06_DATA_API_BASE_URL must point to a local loopback address.',
  );
}

if (
  !apiUrl.port ||
  apiUrl.port === '3000' ||
  apiUrl.port !== configuredPort
) {
  throw new Error(
    'Use the same dedicated non-default port for PORT and QA06_DATA_API_BASE_URL.',
  );
}

if (qaDatabasePath.toLowerCase() !== appDatabasePath.toLowerCase()) {
  throw new Error(
    'DB_PATH and QA06_DATA_DB_PATH must identify the same QA database.',
  );
}

if (
  qaDatabasePath.toLowerCase() ===
    defaultDatabasePath.toLowerCase() ||
  qaDatabasePath.toLowerCase() ===
    workingDirectoryDatabasePath.toLowerCase() ||
  path.extname(qaDatabasePath).toLowerCase() !== '.sqlite'
) {
  throw new Error(
    'Refusing to run unless DB_PATH is a separate .sqlite file, not the project database.sqlite.',
  );
}

if (!/^[a-zA-Z0-9-]+$/.test(runId)) {
  throw new Error(
    'QA06_DATA_RUN_ID may contain only letters, numbers, and hyphens.',
  );
}

export default defineConfig({
  testDir: '.',
  testMatch: 'test-data-flaky-practice.spec.ts',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: apiBaseUrl,
    trace: 'off',
  },
});
