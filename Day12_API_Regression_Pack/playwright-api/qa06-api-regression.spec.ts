import { randomBytes } from 'node:crypto';
import { expect, test } from '../../playwright-tests/api-fixtures';
import type { APIRequestContext } from '@playwright/test';

function uniqueTicketTitle(label: string): string {
  return `QA API ${label} ${randomBytes(6).toString('hex')}`;
}

async function createTicket(
  api: APIRequestContext,
  title: string,
  ticketData: {
    description: string;
    category: string;
    priority: string;
  },
): Promise<number> {
  const response = await api.post('/api/tickets', {
    data: {
      title,
      description: ticketData.description,
      category: ticketData.category,
      priority: ticketData.priority,
    },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  return body.ticket.id as number;
}

test.describe('QA06 API regression coverage @regression', () => {
  test('API01 - Health endpoint returns success @smoke', async ({ api }) => {
    const response = await api.get('/api/health');

    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });

  test('API02 - Unauthenticated profile request is denied @smoke', async ({
    api,
  }) => {
    const response = await api.get('/api/auth/me');

    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({
      error: 'Not authenticated.',
    });
  });

  test('API03 - Unauthenticated employee ticket list is denied', async ({
    api,
  }) => {
    const response = await api.get('/api/tickets/my-tickets');

    expect(response.status()).toBe(401);
  });

  test('API04 - Login rejects missing fields', async ({ api, ticketData }) => {
    const response = await api.post('/api/auth/login', {
      data: ticketData.api.invalidLogin,
    });

    expect(response.status()).toBe(400);
    expect((await response.json()).error).toBe(
      'Both email and password are required.',
    );
  });

  test('API05 - Login rejects an unknown synthetic account', async ({ api }) => {
    const response = await api.post('/api/auth/login', {
      data: {
        email: `qa.unknown.${randomBytes(8).toString('hex')}@example.test`,
        password: randomBytes(24).toString('hex'),
      },
    });

    expect(response.status()).toBe(401);
  });

  test('API06 - Registration creates a synthetic employee', async ({ api }) => {
    const uniqueId = randomBytes(8).toString('hex');
    const email = `qa.regression.register.${uniqueId}@example.test`;
    const response = await api.post('/api/auth/register', {
      data: {
        name: `QA regression employee ${uniqueId}`,
        email,
        password: randomBytes(24).toString('hex'),
        role: 'Employee',
      },
    });

    expect(response.status()).toBe(201);
    expect((await response.json()).user).toMatchObject({
      email,
      role: 'Employee',
    });
  });

  test('API07 - Authenticated employee can access their profile', async ({
    createAccount,
  }) => {
    const employee = await createAccount('Employee');
    const response = await employee.api.get('/api/auth/me');

    expect(response.status()).toBe(200);
    expect((await response.json()).user).toMatchObject({
      email: employee.email,
      role: 'Employee',
    });
  });

  test('API08 - Employee creates a ticket with Open status @smoke', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const title = uniqueTicketTitle('create');
    const response = await employee.api.post('/api/tickets', {
      data: {
        title,
        description: ticketData.ticket.description,
        category: ticketData.ticket.category,
        priority: ticketData.ticket.priority,
      },
    });

    expect(response.status()).toBe(201);
    expect((await response.json()).ticket).toMatchObject({
      title,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
      status: 'Open',
    });
  });

  test('API09 - Employee ticket list includes their own ticket', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const title = uniqueTicketTitle('list');
    const ticketId = await createTicket(
      employee.api,
      title,
      ticketData.ticket,
    );
    const response = await employee.api.get('/api/tickets/my-tickets');

    expect(response.status()).toBe(200);
    expect((await response.json()).tickets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: ticketId, title }),
      ]),
    );
  });

  test('API10 - Employee can retrieve their own ticket details', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const title = uniqueTicketTitle('details');
    const ticketId = await createTicket(
      employee.api,
      title,
      ticketData.ticket,
    );
    const response = await employee.api.get(`/api/tickets/${ticketId}`);

    expect(response.status()).toBe(200);
    expect((await response.json()).ticket).toMatchObject({
      id: ticketId,
      title,
      status: 'Open',
    });
  });

  test('API11 - Employee can update ticket fields', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('update'),
      ticketData.ticket,
    );
    const response = await employee.api.put(`/api/tickets/${ticketId}`, {
      data: { category: 'Network', priority: 'High' },
    });

    expect(response.status()).toBe(200);
    expect((await response.json()).ticket).toMatchObject({
      category: 'Network',
      priority: 'High',
    });
  });

  test('API12 - Ticket creation rejects an empty title', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const response = await employee.api.post('/api/tickets', {
      data: {
        title: ' ',
        description: ticketData.ticket.description,
        category: ticketData.ticket.category,
        priority: ticketData.ticket.priority,
      },
    });

    expect(response.status()).toBe(400);
  });

  test('API13 - Ticket creation rejects an unsupported category', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const response = await employee.api.post('/api/tickets', {
      data: {
        title: uniqueTicketTitle('bad-category'),
        description: ticketData.ticket.description,
        category: ticketData.invalid.category,
        priority: ticketData.ticket.priority,
      },
    });

    expect(response.status()).toBe(400);
  });

  test('API14 - Employee cannot access the global support queue', async ({
    createAccount,
  }) => {
    const employee = await createAccount('Employee');
    const response = await employee.api.get('/api/tickets/all');

    expect(response.status()).toBe(403);
  });

  test('API15 - Employee cannot update ticket status', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('employee-status'),
      ticketData.ticket,
    );
    const response = await employee.api.patch(
      `/api/tickets/${ticketId}/status`,
      { data: { status: 'Resolved' } },
    );

    expect(response.status()).toBe(403);
  });

  test('API16 - Support Staff can retrieve the global ticket queue', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    await createTicket(
      employee.api,
      uniqueTicketTitle('global-queue'),
      ticketData.ticket,
    );
    const support = await createAccount('Support Staff');
    const response = await support.api.get('/api/tickets/all');

    expect(response.status()).toBe(200);
    expect((await response.json()).tickets.length).toBeGreaterThan(0);
  });

  test('API17 - Support Staff can change ticket status', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('staff-status'),
      ticketData.ticket,
    );
    const support = await createAccount('Support Staff');
    const response = await support.api.patch(
      `/api/tickets/${ticketId}/status`,
      { data: { status: 'In Progress' } },
    );

    expect(response.status()).toBe(200);
    expect((await response.json()).ticket.status).toBe('In Progress');
  });

  test('API18 - Support Staff cannot set an unsupported ticket status', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('bad-status'),
      ticketData.ticket,
    );
    const support = await createAccount('Support Staff');
    const response = await support.api.patch(
      `/api/tickets/${ticketId}/status`,
      { data: { status: ticketData.invalid.status } },
    );

    expect(response.status()).toBe(400);
  });

  test('API19 - Employee can add and retrieve a ticket comment', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('comment'),
      ticketData.ticket,
    );
    const comment = `${ticketData.comments.staff} ${randomBytes(4).toString('hex')}`;
    const posted = await employee.api.post(
      `/api/tickets/${ticketId}/comments`,
      { data: { content: comment } },
    );
    const retrieved = await employee.api.get(
      `/api/tickets/${ticketId}/comments`,
    );

    expect(posted.status()).toBe(201);
    expect(retrieved.status()).toBe(200);
    expect((await retrieved.json()).comments).toEqual(
      expect.arrayContaining([expect.objectContaining({ content: comment })]),
    );
  });

  test('API20 - Comment creation rejects empty content', async ({
    createAccount,
    ticketData,
  }) => {
    const employee = await createAccount('Employee');
    const ticketId = await createTicket(
      employee.api,
      uniqueTicketTitle('empty-comment'),
      ticketData.ticket,
    );
    const response = await employee.api.post(
      `/api/tickets/${ticketId}/comments`,
      { data: { content: '   ' } },
    );

    expect(response.status()).toBe(400);
  });
});
