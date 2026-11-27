import { expect, Page, test } from '@playwright/test';

const employeeEmail = process.env.TEST_EMPLOYEE_EMAIL!;
const employeePassword = process.env.TEST_EMPLOYEE_PASSWORD!;

test.beforeAll(() => {
  if (!employeeEmail || !employeePassword) {
    throw new Error(
      'Please configure TEST_EMPLOYEE_EMAIL and TEST_EMPLOYEE_PASSWORD.',
    );
  }
});

async function employeeLogin(page: Page) {
  await page.goto('/login.html');
  await page.locator('#email').fill(employeeEmail);
  await page.locator('#password').fill(employeePassword);
  await page.locator('#submitBtn').click();

  await expect(page).toHaveURL(/employee-dashboard\.html/, {
    timeout: 10000,
  });
}

async function submitTicket(page: Page, title: string) {
  await page.goto('/create-ticket.html');
  await page.locator('#title').fill(title);
  await page.locator('#category').selectOption('Software');
  await page.locator('#priority').selectOption('Medium');
  await page.locator('#description').fill(
    'This is an automated Playwright test ticket.',
  );
  await page.locator('#submitBtn').click();
}

test('Practice: ticket appears on the employee dashboard', async ({
  page,
}) => {
  await employeeLogin(page);

  const title = `Flaky Timing Ticket ${Date.now()}`;
  await submitTicket(page, title);

  const ticketRow = page
    .locator('#ticketsTableBody tr')
    .filter({ hasText: title });
  await expect(ticketRow).toHaveCount(1, { timeout: 10000 });
});
