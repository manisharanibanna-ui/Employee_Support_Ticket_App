import {
  APIRequestContext,
  expect,
  request,
  test,
} from '@playwright/test';

const baseURL = process.env.API_BASE_URL || 'http://localhost:3000';
const employeePassword = 'QaEmployee!2026';

test.describe.serial('Day 13 authenticated API regression @regression', () => {
  let api: APIRequestContext;
  let employeeEmail: string;
  let ticketId: number;
  let ticketTitle: string;

  test.beforeAll(async () => {
    api = await request.newContext({
      baseURL,
      extraHTTPHeaders: {
        Accept: 'application/json',
      },
    });

    const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    employeeEmail = `qa.api.employee.${uniqueId}@example.test`;
    ticketTitle = `QA API regression ticket ${uniqueId}`;
  });

  test.afterAll(async () => {
    await api.dispose();
  });

  test.beforeEach(async ({}, testInfo) => {
    test.skip(
      testInfo.project.name !== 'api',
      'API regression cases run in the API project only.',
    );
  });

  test.describe('Health and authentication boundaries', () => {
    test('TC01 - Health check returns 200 @smoke', async () => {
      const response = await api.get('/api/health');

      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.status).toBe('ok');
      expect(body.message).toContain('API is running');
      expect(body.timestamp).toEqual(expect.any(String));
    });

    test('TC02 - Unauthorized profile access returns 401 @smoke', async () => {
      const response = await api.get('/api/auth/me');

      expect(response.status()).toBe(401);
      expect(await response.json()).toEqual({
        error: 'Not authenticated.',
      });
    });

    test('TC03 - Unauthorized ticket access returns 401', async () => {
      const response = await api.get('/api/tickets/my-tickets');

      expect(response.status()).toBe(401);
      expect((await response.json()).error).toContain('Please log in');
    });

    test('TC04 - Login with missing fields returns 400', async () => {
      const response = await api.post('/api/auth/login', {
        data: {
          email: '',
          password: '',
        },
      });

      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({
        error: 'Both email and password are required.',
      });
    });

    test('TC05 - Login with invalid credentials returns 401', async () => {
      const response = await api.post('/api/auth/login', {
        data: {
          email: `qa.api.unknown.${Date.now()}@example.test`,
          password: employeePassword,
        },
      });

      expect(response.status()).toBe(401);
      expect(await response.json()).toEqual({
        error: 'Invalid email or password.',
      });
    });
  });

  test.describe('Employee registration, login, and ticket workflow', () => {
    test('TC06 - Register a synthetic employee successfully @smoke', async () => {
      const response = await api.post('/api/auth/register', {
        data: {
          name: 'QA API Regression Employee',
          email: employeeEmail,
          password: employeePassword,
          role: 'Employee',
        },
      });

      expect(response.status()).toBe(201);
      const body = await response.json();
      expect(body.message).toBe('Registration successful.');
      expect(body.user).toMatchObject({
        name: 'QA API Regression Employee',
        email: employeeEmail,
        role: 'Employee',
      });
      expect(body.user.id).toBeDefined();
      expect(body.redirectUrl).toBe('/employee-dashboard.html');
    });

    test('TC07 - Employee login succeeds @smoke', async () => {
      const response = await api.post('/api/auth/login', {
        data: {
          email: employeeEmail,
          password: employeePassword,
        },
      });

      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.message).toBe('Login successful.');
      expect(body.user).toMatchObject({
        email: employeeEmail,
        role: 'Employee',
      });
      expect(body.redirectUrl).toBe('/employee-dashboard.html');
      const storageState = await api.storageState();
      expect(
        storageState.cookies.some((cookie) => cookie.name === 'connect.sid'),
      ).toBe(true);
    });

    test('TC08 - Authenticated employee can access their profile', async () => {
      const response = await api.get('/api/auth/me');

      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({
        user: {
          email: employeeEmail,
          role: 'Employee',
        },
      });
    });

    test('TC09 - Employee can create a ticket @smoke', async () => {
      const response = await api.post('/api/tickets', {
        data: {
          title: ticketTitle,
          description: 'Synthetic ticket created by Playwright API regression tests.',
          category: 'Software',
          priority: 'Medium',
        },
      });

      expect(response.status()).toBe(201);
      const body = await response.json();
      expect(body.message).toBe('Support ticket submitted successfully.');
      expect(body.ticket).toMatchObject({
        title: ticketTitle,
        description: 'Synthetic ticket created by Playwright API regression tests.',
        category: 'Software',
        priority: 'Medium',
        status: 'Open',
      });
      expect(body.ticket.id).toBeDefined();
      ticketId = body.ticket.id;
    });

    test('TC10 - Employee can retrieve their own tickets', async () => {
      const response = await api.get('/api/tickets/my-tickets');

      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.user).toMatchObject({
        email: employeeEmail,
        role: 'Employee',
      });
      expect(body.tickets).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: ticketId,
            title: ticketTitle,
          }),
        ]),
      );
      expect(body.stats.total).toBeGreaterThanOrEqual(1);
    });
  });
});
