const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for Task 10 validation testing
const testDbPath = path.resolve(__dirname, 'test_val_access.sqlite');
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

async function runValidationTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 10 INPUT VALIDATION & RBAC TEST SUITE');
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

  const charlie = await User.create({
    name: 'Charlie Employee',
    email: 'charlie@company.com',
    password: hashPassword('password123'),
    role: 'Employee'
  });

  const bob = await User.create({
    name: 'Bob Support',
    email: 'bob@support.com',
    password: hashPassword('password123'),
    role: 'Support Staff'
  });

  // Seed Ticket for Alice
  const ticket = await Ticket.create({
    title: 'Monitor flashes black occasionally',
    description: 'Display connected via DisplayPort flashes black intermittently',
    category: 'Hardware',
    priority: 'Low',
    created_by: alice.id
  });

  // Acquire sessions
  const aliceLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'alice@company.com', password: 'password123' }
  });
  const aliceCookie = aliceLogin.cookie;

  const charlieLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'charlie@company.com', password: 'password123' }
  });
  const charlieCookie = charlieLogin.cookie;

  const bobLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'bob@support.com', password: 'password123' }
  });
  const bobCookie = bobLogin.cookie;

  // 1. Unauthenticated & Scope Isolation on PUT
  console.log('--- 1. Authentication & Scope Isolation ---');
  const unauthRes = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    body: { title: 'New title' }
  });
  record('Unauthenticated PUT /api/tickets/:id Rejection (HTTP 401)', unauthRes.status === 401);

  const charlieEditAlice = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: charlieCookie,
    body: { title: 'Malicious title update' }
  });
  record('Charlie Blocked from Editing Alice Ticket (HTTP 403 Forbidden)',
    charlieEditAlice.status === 403, `Error: ${charlieEditAlice.data.error}`);

  // 2. Authorized Edit on Open Ticket
  console.log('\n--- 2. Authorized Modification on Open Ticket ---');
  const aliceUpdate = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: {
      title: 'External monitor flashes black frequently',
      priority: 'High'
    }
  });
  record('Alice Successfully Updates Own Open Ticket (HTTP 200)',
    aliceUpdate.status === 200 &&
    aliceUpdate.data.ticket.title === 'External monitor flashes black frequently' &&
    aliceUpdate.data.ticket.priority === 'High');

  // 3. Status Tampering Prevention via PUT
  console.log('\n--- 3. Status Tampering Prevention ---');
  const tamperStatus = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: { status: 'Closed' }
  });
  record('Status Tampering via PUT Blocked (HTTP 403 Forbidden)',
    tamperStatus.status === 403, `Error: ${tamperStatus.data.error}`);

  // 4. Scenario 6: Closed Ticket Field Modification Lock
  console.log('\n--- 4. Scenario 6: Closed Ticket Immutability Lock ---');
  // Support staff closes ticket
  await Ticket.updateStatus(ticket.id, 'Closed');
  const closedTicket = await Ticket.findById(ticket.id);
  record('Ticket Status Confirmed as "Closed"', closedTicket.status === 'Closed');

  // Employee Alice attempts to edit closed ticket
  const empEditClosed = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: {
      title: 'Tampered Title After Closure',
      priority: 'Low'
    }
  });
  record('Scenario 6: Employee Edit on Closed Ticket Rejected (HTTP 409 Conflict)',
    empEditClosed.status === 409, `Error: ${empEditClosed.data.error}`);

  // Support staff attempts to edit closed ticket fields
  const staffEditClosed = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: bobCookie,
    body: {
      title: 'Staff Tampered Title After Closure'
    }
  });
  record('Scenario 6: Support Staff Edit on Closed Ticket Rejected (HTTP 409 Conflict)',
    staffEditClosed.status === 409, `Error: ${staffEditClosed.data.error}`);

  // Verify that database values were strictly preserved
  const dbVerify = await Ticket.findById(ticket.id);
  const dataIntact = dbVerify.title === 'External monitor flashes black frequently' && dbVerify.priority === 'High';
  record('Scenario 6: Database Data Intact & Immutable After Closure', dataIntact);

  // 5. Input Validation Rules on PUT
  console.log('\n--- 5. Input Validations on PUT ---');
  // Re-open ticket on DB level for validation testing
  await Ticket.updateStatus(ticket.id, 'In Progress');

  const emptyTitle = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: { title: '   ' }
  });
  record('Reject Empty Title on Update (HTTP 400)', emptyTitle.status === 400);

  const longTitle = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: { title: 'A'.repeat(201) }
  });
  record('Reject Title Exceeding 200 Characters on Update (HTTP 400)', longTitle.status === 400);

  const badCat = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: { category: 'InvalidCategory' }
  });
  record('Reject Invalid Category on Update (HTTP 400)', badCat.status === 400);

  const badPri = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie,
    body: { priority: 'UltraHigh' }
  });
  record('Reject Invalid Priority on Update (HTTP 400)', badPri.status === 400);

  console.log('\n====================================================');
  console.log('TASK 10 TEST SUMMARY');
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

runValidationTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
