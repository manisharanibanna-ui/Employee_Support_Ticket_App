const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for commenting testing
const testDbPath = path.resolve(__dirname, 'test_comments.sqlite');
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

async function runCommentTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 9 COMMENTING TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Seed Users: Alice (Emp), Charlie (Emp), Bob (Support Staff)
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
    title: 'VPN certificate expired',
    description: 'VPN client says certificate validity has ended',
    category: 'Network',
    priority: 'High',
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

  // 1. Authentication & Validation
  console.log('--- 1. Authentication & Content Validation ---');
  const unauthRes = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    body: { content: 'Test unauth comment' }
  });
  record('Unauthenticated POST /api/tickets/:id/comments Rejection (HTTP 401)', unauthRes.status === 401);

  const emptyContentRes = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: aliceCookie,
    body: { content: '   ' }
  });
  record('Empty / Whitespace Comment Rejection (HTTP 400)', emptyContentRes.status === 400);

  const notFoundRes = await makeRequest({
    method: 'POST',
    path: '/api/tickets/99999/comments',
    cookie: aliceCookie,
    body: { content: 'Valid comment' }
  });
  record('Non-existent Ticket ID Rejection (HTTP 404)', notFoundRes.status === 404);

  // 2. Scope Isolation (Charlie blocked from commenting on Alice's ticket)
  console.log('\n--- 2. Scope Isolation ---');
  const charlieAttempt = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: charlieCookie,
    body: { content: 'Unauthorized comment attempt' }
  });
  record('Charlie Blocked from Commenting on Alice Ticket (HTTP 403 Forbidden)', charlieAttempt.status === 403, `Error: ${charlieAttempt.data.error}`);

  // 3. Comments on Open Ticket by Employee and Support Staff
  console.log('\n--- 3. Commenting on Open Ticket ---');
  const aliceComment1 = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: aliceCookie,
    body: { content: 'Here is the screenshot error log: Handshake timeout.' }
  });
  record('Employee Successfully Adds Comment on Own Open Ticket (HTTP 201)',
    aliceComment1.status === 201 && aliceComment1.data.comment.author_name === 'Alice Employee');

  const bobComment1 = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: bobCookie,
    body: { content: 'Renewed certificate pushed to profile. Please test.' }
  });
  record('Support Staff Successfully Adds Comment to Ticket (HTTP 201)',
    bobComment1.status === 201 && bobComment1.data.comment.author_name === 'Bob Support');

  // 4. SPEC.md Scenario 7: Comments Allowed on Closed Tickets
  console.log('\n--- 4. Scenario 7: Comments on CLOSED Tickets ---');
  // Support staff closes ticket
  await Ticket.updateStatus(ticket.id, 'Closed');
  const closedCheck = await Ticket.findById(ticket.id);
  record('Ticket Status Confirmed as "Closed"', closedCheck.status === 'Closed');

  // Employee adds comment to Closed ticket
  const aliceCommentOnClosed = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: aliceCookie,
    body: { content: 'Verified working after restart. Thank you Bob!' }
  });
  record('Scenario 7: Employee Can Add Comment on CLOSED Ticket (HTTP 201)',
    aliceCommentOnClosed.status === 201 && aliceCommentOnClosed.data.comment.author_name === 'Alice Employee');

  // Support staff adds comment to Closed ticket
  const bobCommentOnClosed = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket.id}/comments`,
    cookie: bobCookie,
    body: { content: 'Glad to help Alice! Ticket remains closed.' }
  });
  record('Scenario 7: Support Staff Can Add Comment on CLOSED Ticket (HTTP 201)',
    bobCommentOnClosed.status === 201 && bobCommentOnClosed.data.comment.author_name === 'Bob Support');

  // 5. Verification of Complete Comments Trail via GET /api/tickets/:id
  console.log('\n--- 5. Chronological Discussion Trail Verification ---');
  const detailRes = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${ticket.id}`,
    cookie: aliceCookie
  });

  const comments = detailRes.data.comments;
  const countMatches = comments && comments.length === 4;
  record('All 4 Comments Retrieved with Ticket Details', countMatches, `Count: ${comments ? comments.length : 0}`);

  const chronological = comments &&
    comments[0].author_name === 'Alice Employee' &&
    comments[1].author_name === 'Bob Support' &&
    comments[2].author_name === 'Alice Employee' &&
    comments[3].author_name === 'Bob Support';
  record('Comments Ordered Chronologically with Author & Role Linkage', chronological);

  console.log('\n====================================================');
  console.log('TASK 9 TEST SUMMARY');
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

runCommentTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
