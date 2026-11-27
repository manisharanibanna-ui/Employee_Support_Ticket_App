import { randomBytes } from 'node:crypto';
import { expect, request, test } from '@playwright/test';

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} before running the test-data practice suite.`);
  }
  return value;
}

const apiBaseUrl = requiredEnvironmentVariable('QA06_DATA_API_BASE_URL');
const runId = requiredEnvironmentVariable('QA06_DATA_RUN_ID');
const collidingEmail = `qa06.data.collision.${runId}@example.test`;

async function registerSyntheticEmployee(email: string): Promise<void> {
  const api = await request.newContext({ baseURL: apiBaseUrl });

  try {
    const response = await api.post('/api/auth/register', {
      data: {
        name: 'QA06 synthetic data-practice employee',
        email,
        password: randomBytes(24).toString('hex'),
        role: 'Employee',
      },
    });

    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.user).toMatchObject({
      email,
      role: 'Employee',
    });
  } finally {
    await api.dispose();
  }
}

test.describe('Shared static registration data @qa06-data-collision', () => {
  test.describe.configure({ mode: 'parallel' });

  test('Collision test A registers the shared synthetic email', async () => {
    await registerSyntheticEmployee(collidingEmail);
  });

  test('Collision test B registers the same synthetic email', async () => {
    await registerSyntheticEmployee(collidingEmail);
  });
});

test.describe('Independent registration data @qa06-data-isolated', () => {
  test.describe.configure({ mode: 'parallel' });

  test('Corrected test A registers its own synthetic email', async () => {
    const uniqueEmail =
      `qa06.data.isolated.a.${runId}.` +
      `${randomBytes(8).toString('hex')}@example.test`;
    await registerSyntheticEmployee(uniqueEmail);
  });

  test('Corrected test B registers its own synthetic email', async () => {
    const uniqueEmail =
      `qa06.data.isolated.b.${runId}.` +
      `${randomBytes(8).toString('hex')}@example.test`;
    await registerSyntheticEmployee(uniqueEmail);
  });
});
