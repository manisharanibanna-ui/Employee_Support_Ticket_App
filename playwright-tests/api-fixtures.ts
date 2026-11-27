import { randomBytes } from 'node:crypto';
import {
  expect,
  request,
  test as base,
} from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { ticketTestData, TicketTestData } from './test-data';

export type AccountRole = 'Employee' | 'Support Staff';

export interface AuthenticatedAccount {
  api: APIRequestContext;
  email: string;
  password: string;
}

type CreateAccount = (role: AccountRole) => Promise<AuthenticatedAccount>;

interface ApiFixtures {
  api: APIRequestContext;
  createAccount: CreateAccount;
  ticketData: TicketTestData;
}

const apiBaseUrl = process.env.API_BASE_URL || 'http://localhost:3000';

export const test = base.extend<ApiFixtures>({
  api: async ({}, use) => {
    const api = await request.newContext({ baseURL: apiBaseUrl });
    try {
      await use(api);
    } finally {
      await api.dispose();
    }
  },
  createAccount: async ({}, use) => {
    const contexts: APIRequestContext[] = [];
    const createAccount: CreateAccount = async (role) => {
      const uniqueId = randomBytes(10).toString('hex');
      const roleLabel = role === 'Employee' ? 'employee' : 'support';
      const email = `qa.regression.${roleLabel}.${uniqueId}@example.test`;
      const password = randomBytes(24).toString('hex');
      const accountApi = await request.newContext({ baseURL: apiBaseUrl });
      contexts.push(accountApi);

      const registration = await accountApi.post('/api/auth/register', {
        data: {
          name: `QA regression ${role} ${uniqueId}`,
          email,
          password,
          role,
        },
      });
      expect(registration.status()).toBe(201);

      return { api: accountApi, email, password };
    };

    try {
      await use(createAccount);
    } finally {
      await Promise.all(contexts.map((context) => context.dispose()));
    }
  },
  ticketData: async ({}, use) => {
    await use(ticketTestData);
  },
});

export { expect };
