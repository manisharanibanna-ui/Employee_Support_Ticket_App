import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface TicketTestData {
  ticket: {
    description: string;
    category: string;
    priority: string;
  };
  categories: string[];
  priorities: string[];
  invalid: {
    category: string;
    priority: string;
    status: string;
  };
  api: {
    invalidLogin: {
      email: string;
      password: string;
    };
  };
  comments: {
    staff: string;
  };
}

export const ticketTestData = JSON.parse(
  readFileSync(
    path.join(__dirname, 'data', 'ticket-test-data.json'),
    'utf8',
  ),
) as TicketTestData;
