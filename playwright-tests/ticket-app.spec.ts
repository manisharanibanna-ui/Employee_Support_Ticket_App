
import { test, expect, Page } from '@playwright/test';

// Test credentials are read from PowerShell environment variables.
const employeeEmail = process.env.TEST_EMPLOYEE_EMAIL!;
const employeePassword = process.env.TEST_EMPLOYEE_PASSWORD!;
const staffEmail = process.env.TEST_STAFF_EMAIL!;
const staffPassword = process.env.TEST_STAFF_PASSWORD!;

// Check that all credentials are available.
test.beforeAll(() => {
  if (!employeeEmail || !employeePassword || !staffEmail || !staffPassword) {
    throw new Error('Please configure all four TEST_* environment variables.');
  }
});

// Employee login helper
async function employeeLogin(page: Page) {
  await page.goto('/login.html');
  await page.locator('#email').fill(employeeEmail);
  await page.locator('#password').fill(employeePassword);
  await page.locator('#submitBtn').click();

  await expect(page).toHaveURL(/employee-dashboard\.html/, {
    timeout: 10000,
  });
}

// Support Staff login helper
async function staffLogin(page: Page) {
  await page.goto('/login.html');
  await page.locator('#email').fill(staffEmail);
  await page.locator('#password').fill(staffPassword);
  await page.locator('#submitBtn').click();

  await expect(page).toHaveURL(/support-dashboard\.html/, {
    timeout: 10000,
  });
}

// Create a ticket helper
async function createTicket(
  page: Page,
  title: string,
  category = 'Software',
  priority = 'Medium'
) {
  await page.goto('/create-ticket.html');

  await page.locator('#title').fill(title);
  await page.locator('#category').selectOption(category);
  await page.locator('#priority').selectOption(priority);
  await page.locator('#description').fill(
    'This is an automated Playwright test ticket.'
  );

  await page.locator('#submitBtn').click();

  await expect(page).toHaveURL(/employee-dashboard\.html/, {
    timeout: 10000,
  });
}

// Open a ticket from Employee Dashboard
async function openEmployeeTicket(page: Page, title: string) {
  const ticketRow = page
    .locator('#ticketsTableBody tr')
    .filter({ hasText: title });

  await expect(ticketRow).toBeVisible();
  await ticketRow.getByRole('link', { name: 'View Details' }).click();

  await expect(page.locator('#ticketTitle')).toHaveText(title);
}

// Open a ticket from Support Staff Dashboard
async function openStaffTicket(page: Page, title: string) {
  const ticketRow = page
    .locator('#ticketsTableBody tr')
    .filter({ hasText: title });

  await expect(ticketRow).toBeVisible();
  await ticketRow.getByRole('link', { name: 'Manage Ticket' }).click();

  await expect(page.locator('#ticketTitle')).toHaveText(title);
}

// Logout helper
async function logout(page: Page) {
  await page.locator('#logoutBtn').click();
  await expect(page).toHaveURL(/login\.html/, { timeout: 10000 });
}

test.describe('Critical employee and support workflows @smoke @regression', () => {
  // Focus a test during local debugging only: test.only('TC01 - Employee login', ...);

  // TC01: Employee login with valid credentials
  test('TC01 - Employee login with valid credentials', async ({ page }) => {
    await employeeLogin(page);

    await expect(page.locator('#userName')).toContainText('Employee');
  });

  // TC02: Create a ticket with valid details
  test('TC02 - Create ticket with valid details', async ({ page }) => {
    await employeeLogin(page);

    const title = `Valid Ticket ${Date.now()}`;

    await createTicket(page, title);

    await expect(
      page.locator('#ticketsTableBody')
    ).toContainText(title);
  });

  // TC05: Employee can view an existing ticket
  test('TC05 - View existing ticket details', async ({ page }) => {
    await employeeLogin(page);

    const title = `View Ticket ${Date.now()}`;

    await createTicket(page, title);
    await openEmployeeTicket(page, title);

    await expect(page.locator('#ticketDescription')).toContainText(
      'automated Playwright test ticket'
    );
  });

  // TC06: Support Staff can update ticket status
  test('TC06 - Support Staff updates ticket status', async ({ page }) => {
    await employeeLogin(page);

    const title = `Status Ticket ${Date.now()}`;

    await createTicket(page, title);

    await logout(page);
    await staffLogin(page);

    await openStaffTicket(page, title);

    await page.locator('#statusSelect').selectOption('In Progress');
    await page.locator('#updateStatusBtn').click();

    await expect(page.locator('#ticketStatusBadge')).toHaveText(
      'In Progress'
    );

    await expect(page.locator('#alertBox')).toContainText(
      'Status successfully changed to "In Progress".'
    );
  });

  // TC07: Support Staff can add a comment
  test('TC07 - Support Staff adds a comment', async ({ page }) => {
    await employeeLogin(page);

    const title = `Comment Ticket ${Date.now()}`;

    await createTicket(page, title);
    await logout(page);
    await staffLogin(page);
    await openStaffTicket(page, title);

    const comment = `Automated comment ${Date.now()}`;

    await page.locator('#commentContent').fill(comment);
    await page.locator('#submitCommentBtn').click();
    await expect(page.locator('#commentsList')).toContainText(comment);
  });
});

test.describe('Ticket options and validation @regression', () => {
  // TC03: Create tickets for three supported categories
  for (const category of ['Hardware', 'Network', 'Other']) {
    test(`TC03 - Create a ticket in the ${category} category`, async ({ page }) => {
      await employeeLogin(page);

      const title = `${category} Ticket ${Date.now()}`;

      await createTicket(page, title, category);

      const ticketRow = page
        .locator('#ticketsTableBody tr')
        .filter({ hasText: title });

      await expect(ticketRow).toContainText(category);
    });
  }

  // TC04: Create a ticket with High priority
  test('TC04 - Create ticket with High priority', async ({ page }) => {
    await employeeLogin(page);

    const title = `High Priority Ticket ${Date.now()}`;

    await createTicket(page, title, 'Software', 'High');

    const ticketRow = page
      .locator('#ticketsTableBody tr')
      .filter({ hasText: title });

    await expect(ticketRow).toContainText('High');
  });

  // TC08: Empty ticket title should not be accepted
  test('TC08 - Empty ticket title validation', async ({ page }) => {
    await employeeLogin(page);
    await page.goto('/create-ticket.html');

    await page.locator('#title').fill('');
    await page.locator('#description').fill('Test description');

    await page.locator('#submitBtn').click();

    const titleValidity = await page.locator('#title').evaluate(
      (element: HTMLInputElement) => element.checkValidity()
    );

    expect(titleValidity).toBe(false);
  });

  // TC09: Empty ticket description should not be accepted
  test('TC09 - Empty ticket description validation', async ({ page }) => {
    await employeeLogin(page);
    await page.goto('/create-ticket.html');

    await page.locator('#title').fill('Test ticket');
    await page.locator('#description').fill('');

    await page.locator('#submitBtn').click();

    const descriptionValidity = await page.locator('#description').evaluate(
      (element: HTMLTextAreaElement) => element.checkValidity()
    );

    expect(descriptionValidity).toBe(false);
  });

  // TC10: Employee must not have Support Staff status controls
  test('TC10 - Employee cannot access status controls', async ({ page }) => {
    await employeeLogin(page);

    const title = `Access Control Ticket ${Date.now()}`;

    await createTicket(page, title);
    await openEmployeeTicket(page, title);

    await expect(page.locator('#staffStatusCard')).toBeHidden();
    await expect(page.locator('#updateStatusBtn')).toBeHidden();
  });
});
