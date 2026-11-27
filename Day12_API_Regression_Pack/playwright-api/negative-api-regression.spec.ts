import {
  APIRequestContext,
  expect,
  request,
  test,
} from '@playwright/test';

const baseURL = process.env.API_BASE_URL || 'http://localhost:3000';
const validPassword = 'QaNegative!2026';

type NegativeCase = {
  name: string;
  body: Record<string, string>;
  status: number;
  error: string;
};

function syntheticEmail(label: string): string {
  return `qa.negative.${label}.${Date.now()}@example.test`;
}

const registrationCases: NegativeCase[] = [
  {
    name: 'TC-N01 - Registration rejects a missing name',
    body: {
      email: syntheticEmail('missing-name'),
      password: validPassword,
      role: 'Employee',
    },
    status: 400,
    error: 'Name is required.',
  },
  {
    name: 'TC-N02 - Registration rejects an empty name',
    body: {
      name: '   ',
      email: syntheticEmail('empty-name'),
      password: validPassword,
      role: 'Employee',
    },
    status: 400,
    error: 'Name is required.',
  },
  {
    name: 'TC-N03 - Registration rejects a missing email',
    body: {
      name: 'QA Negative Registration',
      password: validPassword,
      role: 'Employee',
    },
    status: 400,
    error: 'Email is required.',
  },
  {
    name: 'TC-N04 - Registration rejects an invalid email format',
    body: {
      name: 'QA Negative Registration',
      email: 'not-an-email',
      password: validPassword,
      role: 'Employee',
    },
    status: 400,
    error: 'Please provide a valid email address.',
  },
  {
    name: 'TC-N05 - Registration rejects a missing password',
    body: {
      name: 'QA Negative Registration',
      email: syntheticEmail('missing-password'),
      role: 'Employee',
    },
    status: 400,
    error: 'Password must be at least 6 characters long.',
  },
  {
    name: 'TC-N06 - Registration rejects a password shorter than six characters',
    body: {
      name: 'QA Negative Registration',
      email: syntheticEmail('short-password'),
      password: '12345',
      role: 'Employee',
    },
    status: 400,
    error: 'Password must be at least 6 characters long.',
  },
  {
    name: 'TC-N07 - Registration rejects a missing role',
    body: {
      name: 'QA Negative Registration',
      email: syntheticEmail('missing-role'),
      password: validPassword,
    },
    status: 400,
    error: "Role must be either 'Employee' or 'Support Staff'.",
  },
  {
    name: 'TC-N08 - Registration rejects an unsupported role',
    body: {
      name: 'QA Negative Registration',
      email: syntheticEmail('invalid-role'),
      password: validPassword,
      role: 'Administrator',
    },
    status: 400,
    error: "Role must be either 'Employee' or 'Support Staff'.",
  },
];

const loginCases: NegativeCase[] = [
  {
    name: 'TC-N09 - Login rejects a missing email',
    body: {
      password: validPassword,
    },
    status: 400,
    error: 'Both email and password are required.',
  },
  {
    name: 'TC-N10 - Login rejects a missing password',
    body: {
      email: syntheticEmail('login-missing-password'),
    },
    status: 400,
    error: 'Both email and password are required.',
  },
  {
    name: 'TC-N11 - Login rejects invalid credentials',
    body: {
      email: syntheticEmail('unknown-login'),
      password: validPassword,
    },
    status: 401,
    error: 'Invalid email or password.',
  },
];

const ticketCreationCases: NegativeCase[] = [
  {
    name: 'TC-N12 - Ticket creation rejects a missing title',
    body: {
      description: 'Synthetic negative test description.',
      category: 'Software',
      priority: 'Medium',
    },
    status: 400,
    error: 'Title is mandatory and cannot be empty.',
  },
  {
    name: 'TC-N13 - Ticket creation rejects an empty title',
    body: {
      title: '   ',
      description: 'Synthetic negative test description.',
      category: 'Software',
      priority: 'Medium',
    },
    status: 400,
    error: 'Title is mandatory and cannot be empty.',
  },
  {
    name: 'TC-N14 - Ticket creation rejects a missing description',
    body: {
      title: 'Synthetic negative test ticket',
      category: 'Software',
      priority: 'Medium',
    },
    status: 400,
    error: 'Description is mandatory and cannot be empty.',
  },
  {
    name: 'TC-N15 - Ticket creation rejects an invalid category',
    body: {
      title: 'Synthetic negative test ticket',
      description: 'Synthetic negative test description.',
      category: 'Facilities',
      priority: 'Medium',
    },
    status: 400,
    error: 'Category must be one of: Hardware, Software, Network, Access, Other',
  },
  {
    name: 'TC-N16 - Ticket creation rejects an invalid priority',
    body: {
      title: 'Synthetic negative test ticket',
      description: 'Synthetic negative test description.',
      category: 'Software',
      priority: 'Urgent',
    },
    status: 400,
    error: 'Priority must be one of: Low, Medium, High',
  },
];

const ticketUpdateCases: NegativeCase[] = [
  {
    name: 'TC-N17 - Ticket update rejects an invalid category',
    body: {
      category: 'Facilities',
    },
    status: 400,
    error: 'Category must be one of: Hardware, Software, Network, Access, Other',
  },
  {
    name: 'TC-N18 - Ticket update rejects an invalid priority',
    body: {
      priority: 'Urgent',
    },
    status: 400,
    error: 'Priority must be one of: Low, Medium, High',
  },
];

const commentCases: NegativeCase[] = [
  {
    name: 'TC-N19 - Comment creation rejects missing content',
    body: {},
    status: 400,
    error: 'Comment content cannot be empty.',
  },
  {
    name: 'TC-N20 - Comment creation rejects empty content',
    body: {
      content: '   ',
    },
    status: 400,
    error: 'Comment content cannot be empty.',
  },
];

test.describe('Negative API validation @regression', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'api',
      'API regression cases run in the API project only.',
    );
  });

  test.describe('Registration validation', () => {
    for (const testCase of registrationCases) {
      test(testCase.name, async ({ request: api }) => {
        const response = await api.post('/api/auth/register', {
          data: testCase.body,
        });

        expect(response.status()).toBe(testCase.status);
        expect((await response.json()).error).toBe(testCase.error);
      });
    }
  });

  test.describe('Login validation', () => {
    for (const testCase of loginCases) {
      test(testCase.name, async ({ request: api }) => {
        const response = await api.post('/api/auth/login', {
          data: testCase.body,
        });

        expect(response.status()).toBe(testCase.status);
        expect((await response.json()).error).toBe(testCase.error);
      });
    }
  });

  test.describe.serial('Ticket and comment validation negatives', () => {
    let api: APIRequestContext;
    let ticketId: number;

    test.beforeAll(async () => {
      api = await request.newContext({ baseURL });

      const email = syntheticEmail('ticket-owner');
      const registration = await api.post('/api/auth/register', {
        data: {
          name: 'QA Negative Ticket Owner',
          email,
          password: validPassword,
          role: 'Employee',
        },
      });
      expect(registration.status()).toBe(201);

      const ticket = await api.post('/api/tickets', {
        data: {
          title: 'Synthetic ticket for negative API tests',
          description: 'Used only as a target for validation requests.',
          category: 'Software',
          priority: 'Low',
        },
      });
      expect(ticket.status()).toBe(201);
      ticketId = (await ticket.json()).ticket.id;
    });

    test.afterAll(async () => {
      await api.dispose();
    });

    test.describe('Ticket creation validation', () => {
      for (const testCase of ticketCreationCases) {
        test(testCase.name, async () => {
          const response = await api.post('/api/tickets', {
            data: testCase.body,
          });

          expect(response.status()).toBe(testCase.status);
          expect((await response.json()).error).toBe(testCase.error);
        });
      }
    });

    test.describe('Ticket update validation', () => {
      for (const testCase of ticketUpdateCases) {
        test(testCase.name, async () => {
          const response = await api.put(`/api/tickets/${ticketId}`, {
            data: testCase.body,
          });

          expect(response.status()).toBe(testCase.status);
          expect((await response.json()).error).toBe(testCase.error);
        });
      }
    });

    test.describe('Comment validation', () => {
      for (const testCase of commentCases) {
        test(testCase.name, async () => {
          const response = await api.post(
            `/api/tickets/${ticketId}/comments`,
            { data: testCase.body },
          );

          expect(response.status()).toBe(testCase.status);
          expect((await response.json()).error).toBe(testCase.error);
        });
      }
    });
  });
});
