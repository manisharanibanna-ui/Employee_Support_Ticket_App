import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LoginPage } from './pages/login-page';
import { TicketPage } from './pages/ticket-page';
import { ticketTestData, TicketTestData } from './test-data';

export interface Credentials {
  email: string;
  password: string;
}

interface RegressionFixtures {
  employeeCredentials: Credentials;
  supportCredentials: Credentials;
  loginPage: LoginPage;
  ticketPage: TicketPage;
  ticketData: TicketTestData;
}

function credentials(prefix: 'EMPLOYEE' | 'STAFF'): Credentials {
  const email = process.env[`TEST_${prefix}_EMAIL`];
  const password = process.env[`TEST_${prefix}_PASSWORD`];

  if (!email || !password) {
    throw new Error(
      `Configure TEST_${prefix}_EMAIL and TEST_${prefix}_PASSWORD with a QA account.`,
    );
  }

  return { email, password };
}

export const test = base.extend<RegressionFixtures>({
  employeeCredentials: async ({}, use) => {
    await use(credentials('EMPLOYEE'));
  },
  supportCredentials: async ({}, use) => {
    await use(credentials('STAFF'));
  },
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  ticketPage: async ({ page }, use) => {
    await use(new TicketPage(page));
  },
  ticketData: async ({}, use) => {
    await use(ticketTestData);
  },
});

export { expect };
