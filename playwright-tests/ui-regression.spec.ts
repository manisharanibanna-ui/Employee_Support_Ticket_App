import { randomBytes } from 'node:crypto';
import { expect, test } from './fixtures';
import { ticketTestData } from './test-data';

function uniqueTitle(label: string): string {
  return `QA UI ${label} ${randomBytes(6).toString('hex')}`;
}

test.describe('Employee and support UI regression @regression', () => {
  test('UI01 - Employee login reaches the employee dashboard @smoke', async ({
    loginPage,
    employeeCredentials,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    await expect(page.locator('#userName')).toContainText('Employee');
  });

  test('UI02 - Support Staff login reaches the support dashboard @smoke', async ({
    loginPage,
    supportCredentials,
    page,
  }) => {
    await loginPage.signIn(
      supportCredentials.email,
      supportCredentials.password,
      'support',
    );
    await expect(page.locator('h1')).toHaveText('Support Staff Queue & Triage');
  });

  test('UI03 - Employee creates a ticket with the default category and priority @smoke', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    ticketData,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('defaults');

    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });

    const row = ticketPage.ticketRow(title);
    await expect(row).toContainText(ticketData.ticket.category);
    await expect(row).toContainText(ticketData.ticket.priority);
    await expect(row).toContainText('Open');
  });

  for (const category of ticketTestData.categories) {
    test(`UI04 - Employee creates a ${category} ticket`, async ({
      loginPage,
      employeeCredentials,
      ticketPage,
      ticketData,
    }) => {
      await loginPage.signIn(
        employeeCredentials.email,
        employeeCredentials.password,
        'employee',
      );
      const title = uniqueTitle(category);

      await ticketPage.createTicket({
        title,
        description: ticketData.ticket.description,
        category,
        priority: ticketData.ticket.priority,
      });

      await expect(ticketPage.ticketRow(title)).toContainText(category);
    });
  }

  for (const priority of ticketTestData.priorities) {
    test(`UI05 - Employee creates a ${priority}-priority ticket`, async ({
      loginPage,
      employeeCredentials,
      ticketPage,
      ticketData,
    }) => {
      await loginPage.signIn(
        employeeCredentials.email,
        employeeCredentials.password,
        'employee',
      );
      const title = uniqueTitle(`${priority}-priority`);

      await ticketPage.createTicket({
        title,
        description: ticketData.ticket.description,
        category: ticketData.ticket.category,
        priority,
      });

      await expect(ticketPage.ticketRow(title)).toContainText(priority);
    });
  }

  test('UI06 - Ticket title is required', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    await ticketPage.openCreateForm();
    await page.locator('#description').fill('Synthetic description');
    await page.locator('#submitBtn').click();

    const titleIsValid = await page
      .locator('#title')
      .evaluate((element: HTMLInputElement) => element.checkValidity());
    expect(titleIsValid).toBe(false);
  });

  test('UI07 - Ticket description is required', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    await ticketPage.openCreateForm();
    await page.locator('#title').fill(uniqueTitle('missing-description'));
    await page.locator('#submitBtn').click();

    const descriptionIsValid = await page
      .locator('#description')
      .evaluate((element: HTMLTextAreaElement) => element.checkValidity());
    expect(descriptionIsValid).toBe(false);
  });

  test('UI08 - Ticket title character counter updates', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    await ticketPage.openCreateForm();
    await page.locator('#title').fill('Counter check');

    await expect(page.locator('#titleCounter')).toHaveText('13 / 200');
  });

  test('UI09 - Employee filters tickets by Open status', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('open-filter');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await page.locator('#statusFilter').selectOption('Open');

    await expect(ticketPage.ticketRow(title)).toBeVisible();
  });

  test('UI10 - Employee searches tickets by title', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('search');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await page.locator('#searchInput').fill(title);

    await expect(ticketPage.ticketRow(title)).toBeVisible();
    await expect(page.locator('#ticketsTableBody tr')).toHaveCount(1);
  });

  test('UI11 - Employee opens ticket details @smoke', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('details');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await ticketPage.openFromDashboard(title, 'employee');

    await expect(page.locator('#ticketDescription')).toContainText(
      ticketData.ticket.description,
    );
    await expect(page.locator('#ticketStatusBadge')).toHaveText('Open');
  });

  test('UI12 - Employee cannot see Support Staff status controls', async ({
    loginPage,
    employeeCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('employee-controls');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await ticketPage.openFromDashboard(title, 'employee');

    await expect(page.locator('#staffStatusCard')).toBeHidden();
    await expect(page.locator('#updateStatusBtn')).toBeHidden();
  });

  test('UI13 - Support Staff sees status controls for a ticket', async ({
    loginPage,
    employeeCredentials,
    supportCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('staff-controls');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await loginPage.signOut();
    await loginPage.signIn(
      supportCredentials.email,
      supportCredentials.password,
      'support',
    );
    await ticketPage.openFromDashboard(title, 'support');

    await expect(page.locator('#staffStatusCard')).toBeVisible();
    await expect(page.locator('#statusSelect')).toBeVisible();
  });

  test('UI14 - Support Staff updates ticket status to In Progress @smoke', async ({
    loginPage,
    employeeCredentials,
    supportCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('status-update');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await loginPage.signOut();
    await loginPage.signIn(
      supportCredentials.email,
      supportCredentials.password,
      'support',
    );
    await ticketPage.openFromDashboard(title, 'support');
    await page.locator('#statusSelect').selectOption('In Progress');
    await page.locator('#updateStatusBtn').click();

    await expect(page.locator('#ticketStatusBadge')).toHaveText('In Progress');
    await expect(page.locator('#alertBox')).toContainText(
      'Status successfully changed to "In Progress".',
    );
  });

  test('UI15 - Support Staff adds a comment to a ticket', async ({
    loginPage,
    employeeCredentials,
    supportCredentials,
    ticketPage,
    ticketData,
    page,
  }) => {
    test.setTimeout(120_000);

    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    const title = uniqueTitle('comment');
    await ticketPage.createTicket({
      title,
      description: ticketData.ticket.description,
      category: ticketData.ticket.category,
      priority: ticketData.ticket.priority,
    });
    await loginPage.signOut();
    await loginPage.signIn(
      supportCredentials.email,
      supportCredentials.password,
      'support',
    );
    await ticketPage.openFromDashboard(title, 'support');
    await page.locator('#commentContent').fill(ticketData.comments.staff);
    await page.locator('#submitCommentBtn').click();

    await expect(page.locator('#commentsList')).toContainText(
      ticketData.comments.staff,
    );
  });

  test('UI16 - Employee can log out', async ({
    loginPage,
    employeeCredentials,
    page,
  }) => {
    await loginPage.signIn(
      employeeCredentials.email,
      employeeCredentials.password,
      'employee',
    );
    await loginPage.signOut();

    await expect(page.locator('#loginForm')).toBeVisible();
  });
});
