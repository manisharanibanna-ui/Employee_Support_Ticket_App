import 'dotenv/config';
import { request } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

type AccountRole = 'Employee' | 'Support Staff';

interface QaAccount {
  email: string;
  password: string;
  role: AccountRole;
}

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} in the ignored local .env file.`);
  }
  return value;
}

async function ensureAccount(
  api: APIRequestContext,
  account: QaAccount,
  name: string,
): Promise<void> {
  const login = await api.post('/api/auth/login', {
    data: {
      email: account.email,
      password: account.password,
    },
  });

  if (login.status() === 200) {
    const body = await login.json();
    if (body.user?.role !== account.role) {
      throw new Error(`Configured QA account has the wrong role (${account.role}).`);
    }
    return;
  }

  if (login.status() !== 401) {
    throw new Error(`QA account login setup failed with HTTP ${login.status()}.`);
  }

  const registration = await api.post('/api/auth/register', {
    data: {
      name,
      email: account.email,
      password: account.password,
      role: account.role,
    },
  });

  if (registration.status() !== 201) {
    throw new Error(
      `QA account registration setup failed with HTTP ${registration.status()}.`,
    );
  }
}

export default async function globalSetup(): Promise<void> {
  const apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:3000';
  const employee: QaAccount = {
    email: requiredEnvironmentVariable('TEST_EMPLOYEE_EMAIL'),
    password: requiredEnvironmentVariable('TEST_EMPLOYEE_PASSWORD'),
    role: 'Employee',
  };
  const support: QaAccount = {
    email: requiredEnvironmentVariable('TEST_STAFF_EMAIL'),
    password: requiredEnvironmentVariable('TEST_STAFF_PASSWORD'),
    role: 'Support Staff',
  };
  const api = await request.newContext({ baseURL: apiBaseUrl });

  try {
    await ensureAccount(api, employee, 'QA Regression Employee');
    await ensureAccount(api, support, 'QA Regression Support Staff');
  } finally {
    await api.dispose();
  }
}
