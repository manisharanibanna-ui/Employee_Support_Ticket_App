import { randomBytes } from 'node:crypto';
import {
  APIRequestContext,
  expect,
  request,
  test,
} from '@playwright/test';

type AccountRole = 'Employee' | 'Support Staff';
type TicketStatus = 'In Progress' | 'Resolved';

interface Ticket {
  id: number;
  title: string;
  status: string;
}

interface TicketListResponse {
  tickets: Ticket[];
}

interface TicketResponse {
  ticket: Ticket;
}

interface CommentsResponse {
  comments: Array<{ content: string }>;
}

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} before running the shared-state practice suite.`);
  }
  return value;
}

const apiBaseUrl = requiredEnvironmentVariable('QA06_API_BASE_URL');
const runId = requiredEnvironmentVariable('QA06_RUN_ID');
const sharedTicketTitle = `QA06 shared-state practice ${runId}`;

async function createAuthenticatedAccount(
  role: AccountRole,
): Promise<APIRequestContext> {
  const uniqueId = randomBytes(8).toString('hex');
  const roleName = role === 'Employee' ? 'employee' : 'support';
  const email = `qa06.${roleName}.${uniqueId}@example.test`;
  const password = randomBytes(24).toString('hex');
  const api = await request.newContext({ baseURL: apiBaseUrl });

  const registration = await api.post('/api/auth/register', {
    data: {
      name: `QA06 synthetic ${role} ${uniqueId}`,
      email,
      password,
      role,
    },
  });
  expect(registration.status()).toBe(201);

  const login = await api.post('/api/auth/login', {
    data: { email, password },
  });
  expect(login.status()).toBe(200);

  return api;
}

async function createTicket(
  employeeApi: APIRequestContext,
  title: string,
): Promise<Ticket> {
  const response = await employeeApi.post('/api/tickets', {
    data: {
      title,
      description: 'Synthetic QA06 shared-state practice ticket.',
      category: 'Software',
      priority: 'Medium',
    },
  });
  expect(response.status()).toBe(201);

  const body: TicketResponse = await response.json();
  expect(body.ticket).toMatchObject({ title, status: 'Open' });
  return body.ticket;
}

async function findTicketByTitle(
  supportApi: APIRequestContext,
  title: string,
): Promise<Ticket> {
  const response = await supportApi.get('/api/tickets/all');
  expect(response.status()).toBe(200);

  const body: TicketListResponse = await response.json();
  const matches = body.tickets.filter((ticket) => ticket.title === title);
  expect(matches).toHaveLength(1);
  return matches[0];
}

async function addComment(
  api: APIRequestContext,
  ticketId: number,
  content: string,
): Promise<void> {
  const response = await api.post(`/api/tickets/${ticketId}/comments`, {
    data: { content },
  });
  expect(response.status()).toBe(201);
}

async function waitForCommentMarkers(
  api: APIRequestContext,
  ticketId: number,
  markers: readonly string[],
): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await api.get(
          `/api/tickets/${ticketId}/comments`,
        );
        expect(response.status()).toBe(200);

        const body: CommentsResponse = await response.json();
        return markers.every((marker) =>
          body.comments.some((comment) => comment.content === marker),
        );
      },
      { timeout: 20_000, intervals: [100, 250, 500] },
    )
    .toBe(true);
}

async function runSharedTicketRace(status: TicketStatus): Promise<void> {
  const supportApi = await createAuthenticatedAccount('Support Staff');

  try {
    const ticket = await findTicketByTitle(supportApi, sharedTicketTitle);
    const readyMarkers = [
      `QA06 ${runId} ready In Progress`,
      `QA06 ${runId} ready Resolved`,
    ];
    const doneMarkers = [
      `QA06 ${runId} updated In Progress`,
      `QA06 ${runId} updated Resolved`,
    ];
    const markerIndex = status === 'In Progress' ? 0 : 1;

    await addComment(supportApi, ticket.id, readyMarkers[markerIndex]);
    await waitForCommentMarkers(supportApi, ticket.id, readyMarkers);

    const update = await supportApi.patch(
      `/api/tickets/${ticket.id}/status`,
      { data: { status } },
    );
    expect(update.status()).toBe(200);

    await addComment(supportApi, ticket.id, doneMarkers[markerIndex]);
    await waitForCommentMarkers(supportApi, ticket.id, doneMarkers);

    const finalResponse = await supportApi.get(`/api/tickets/${ticket.id}`);
    expect(finalResponse.status()).toBe(200);
    const finalBody: TicketResponse = await finalResponse.json();
    expect(finalBody.ticket.status).toBe(status);
  } finally {
    await supportApi.dispose();
  }
}

async function runIsolatedTicketUpdate(status: TicketStatus): Promise<void> {
  const uniqueId = randomBytes(8).toString('hex');
  const employeeApi = await createAuthenticatedAccount('Employee');
  let supportApi: APIRequestContext | undefined;

  try {
    const ticketTitle = `QA06 isolated ${runId} ${uniqueId}`;
    const ticket = await createTicket(employeeApi, ticketTitle);
    supportApi = await createAuthenticatedAccount('Support Staff');

    const update = await supportApi.patch(
      `/api/tickets/${ticket.id}/status`,
      { data: { status } },
    );
    expect(update.status()).toBe(200);

    const finalResponse = await supportApi.get(`/api/tickets/${ticket.id}`);
    expect(finalResponse.status()).toBe(200);
    const finalBody: TicketResponse = await finalResponse.json();
    expect(finalBody.ticket).toMatchObject({
      id: ticket.id,
      title: ticketTitle,
      status,
    });
  } finally {
    if (supportApi) {
      await supportApi.dispose();
    }
    await employeeApi.dispose();
  }
}

test('Create the shared synthetic ticket @qa06-seed', async () => {
  const employeeApi = await createAuthenticatedAccount('Employee');

  try {
    await createTicket(employeeApi, sharedTicketTitle);
  } finally {
    await employeeApi.dispose();
  }
});

test.describe('Shared ticket race @qa06-race', () => {
  test.describe.configure({ mode: 'parallel' });
  test.setTimeout(60_000);

  test('Test A updates the shared ticket to In Progress', async () => {
    await runSharedTicketRace('In Progress');
  });

  test('Test B updates the shared ticket to Resolved', async () => {
    await runSharedTicketRace('Resolved');
  });
});

test.describe('Per-test ticket isolation @qa06-isolated', () => {
  test.describe.configure({ mode: 'parallel' });

  test('Isolated Test A updates its own ticket to In Progress', async () => {
    await runIsolatedTicketUpdate('In Progress');
  });

  test('Isolated Test B updates its own ticket to Resolved', async () => {
    await runIsolatedTicketUpdate('Resolved');
  });
});
