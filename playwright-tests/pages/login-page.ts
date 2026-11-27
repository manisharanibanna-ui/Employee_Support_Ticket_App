import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export class LoginPage {
  constructor(private readonly page: Page) {}

  async signIn(
    email: string,
    password: string,
    expectedDashboard: 'employee' | 'support',
  ): Promise<void> {
    await this.page.goto('/login.html');
    await this.page.locator('#email').fill(email);
    await this.page.locator('#password').fill(password);
    await this.page.locator('#submitBtn').click();

    const dashboard =
      expectedDashboard === 'employee'
        ? /employee-dashboard\.html/
        : /support-dashboard\.html/;
    await expect(this.page).toHaveURL(dashboard, { timeout: 10_000 });
    await expect(this.page.locator('#userName')).toContainText(
      expectedDashboard === 'employee' ? '(Employee)' : '(Support Staff)',
      { timeout: 10_000 },
    );
  }

  async signOut(): Promise<void> {
    await this.page.locator('#logoutBtn').click();
    await expect(this.page).toHaveURL(/login\.html/, { timeout: 10_000 });
  }
}
