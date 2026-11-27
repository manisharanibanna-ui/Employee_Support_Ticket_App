const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for status update testing
const testDbPath = path.resolve(__dirname, 'test_ticket_status.sqlite');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDatabase, db } = require('../src/database/db');
const app = require('../src/app');
const User = require('../src/models/User');
const Ticket = require('../src/models/Ticket');
const { hashPassword } = require('../src/utils/auth');

const results = [];
function record(name, passed, details = '') {
  results.push({ name, passed, details });
  console.log(`${passed ? '✓ PASS' : '✗ FAIL'}: ${name} ${details ? '(' + details + ')' : ''}`);
}

let server;
let port;

function makeRequest({ method, path, body = null, cookie = '' }) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = { 'Content-Type': 'application/json' };
    if (payload) reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    if (cookie) reqHeaders['Cookie'] = cookie;

    const req = http.request({
      hostname: 'localhost',
      port,
      path,
      method,
      headers: reqHeaders
    }, (res) => {
      let data = '';
      let resCookie = cookie;
      if (res.headers['set-cookie']) {
        resCookie = res.headers['set-cookie'].map(c => c.split(';')[0]).join('; ');
      }
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, data: json, cookie: resCookie });
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTicketStatusTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 8 TICKET STATUS TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Seed Users
  const alice = await User.create({
    name: 'Alice Employee',
    email: 'alice@company.com',
    password: hashPassword('password123'),
    role: 'Employee'
  });

  const bob = await User.create({
    name: 'Bob Support',
    email: 'bob@support.com',
    password: hashPassword('password123'),
    role: 'Support Staff'
  });

  // Seed Ticket with initial status 'Open'
  const ticket = await Ticket.create({
    title: 'Cannot access internal shared drive',
    description: 'Shared network drive Z: does not map automatically',
    category: 'Network',
    priority: 'Medium',
    created_by: alice.id
  });

  // Acquire sessions
  const aliceLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'alice@company.com', password: 'password123' }
  });
  const aliceCookie = aliceLogin.cookie;

  const bobLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'bob@support.com', password: 'password123' }
  });
  const bobCookie = bobLogin.cookie;

  // 1. Authentication Check
  console.log('--- 1. Authentication Enforcement ---');
  const unauthRes = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    body: { status: 'In Progress' }
  });
  record('Unauthenticated PATCH /api/tickets/:id/status Rejection (HTTP 401)', unauthRes.status === 401);

  // 2. Scenario 5: Employee Strictly Blocked from Changing Status
  console.log('\n--- 2. Scenario 5: Employee Status Modification Rejection ---');
  const empAttempt = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    cookie: aliceCookie,
    body: { status: 'In Progress' }
  });
  record('Scenario 5: Employee Request Rejected with HTTP 403 Forbidden', empAttempt.status === 403, `Error: ${empAttempt.data.error}`);

  // Verify status in DB remains 'Open'
  const dbCheck = await Ticket.findById(ticket.id);
  record('Database Status Remained Unchanged as "Open"', dbCheck.status === 'Open');

  // 3. Scenario 5: Support Staff Allowed to Change Status
  console.log('\n--- 3. Scenario 5: Support Staff Status Transitions ---');
  // Open -> In Progress
  const toProgress = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    cookie: bobCookie,
    body: { status: 'In Progress' }
  });
  record('Support Staff Transitions Status to "In Progress" (HTTP 200)',
    toProgress.status === 200 && toProgress.data.ticket.status === 'In Progress');

  // In Progress -> Resolved
  const toResolved = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    cookie: bobCookie,
    body: { status: 'Resolved' }
  });
  record('Support Staff Transitions Status to "Resolved" (HTTP 200)',
    toResolved.status === 200 && toResolved.data.ticket.status === 'Resolved');

  // Resolved -> Closed
  const toClosed = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    cookie: bobCookie,
    body: { status: 'Closed' }
  });
  record('Support Staff Transitions Status to "Closed" (HTTP 200)',
    toClosed.status === 200 && toClosed.data.ticket.status === 'Closed');

  // 4. Invalid Status & ID Validation
  console.log('\n--- 4. Input Validations ---');
  const invalidStatusRes = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket.id}/status`,
    cookie: bobCookie,
    body: { status: 'Archived' } // Invalid status
  });
  record('Reject Invalid Status Value (HTTP 400)', invalidStatusRes.status === 400);

  const notFoundRes = await makeRequest({
    method: 'PATCH',
    path: '/api/tickets/99999/status',
    cookie: bobCookie,
    body: { status: 'Open' }
  });
  record('Non-existent Ticket ID Rejection (HTTP 404)', notFoundRes.status === 404);

  console.log('\n====================================================');
  console.log('TASK 8 TEST SUMMARY');
  console.log('====================================================');
  const total = results.length;
  const passed = results.filter(r => r.passed).length;
  console.log(`Total Checks Executed : ${total}`);
  console.log(`Passed                 : ${passed}`);
  console.log(`Failed                 : ${total - passed}`);

  server.close(() => {
    db.close(() => {
      if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch (e) {}
      }
    });
  });
}

runTicketStatusTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
