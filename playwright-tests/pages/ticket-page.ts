import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface TicketForm {
  title: string;
  description: string;
  category: string;
  priority: string;
}

export class TicketPage {
  constructor(private readonly page: Page) {}

  async openCreateForm(): Promise<void> {
    await this.page.goto('/create-ticket.html');
    await expect(this.page.locator('#createTicketForm')).toBeVisible();
  }

  async createTicket(ticket: TicketForm): Promise<void> {
    await this.openCreateForm();
    await this.page.locator('#title').fill(ticket.title);
    await this.page.locator('#description').fill(ticket.description);
    await this.page.locator('#category').selectOption(ticket.category);
    await this.page.locator('#priority').selectOption(ticket.priority);
    await this.page.locator('#submitBtn').click();
    await expect(this.page).toHaveURL(/employee-dashboard\.html/, {
      timeout: 10_000,
    });
  }

  ticketRow(title: string) {
    return this.page
      .locator('#ticketsTableBody tr')
      .filter({ hasText: title });
  }

  async openFromDashboard(
    title: string,
    role: 'employee' | 'support',
  ): Promise<void> {
    const row = this.ticketRow(title);
    await expect(row).toBeVisible();
    const linkName = role === 'employee' ? 'View Details' : 'Manage Ticket';
    await row.getByRole('link', { name: linkName }).click();
    await expect(this.page.locator('#ticketTitle')).toHaveText(title);
  }
}
