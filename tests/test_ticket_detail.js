const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for ticket detail testing
const testDbPath = path.resolve(__dirname, 'test_ticket_detail.sqlite');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDatabase, db } = require('../src/database/db');
const app = require('../src/app');
const User = require('../src/models/User');
const Ticket = require('../src/models/Ticket');
const Comment = require('../src/models/Comment');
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

async function runTicketDetailTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 6 TICKET DETAIL TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Seed Users: Alice (Emp), Charlie (Emp), Bob (Support)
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

  // Seed Tickets
  const aliceTicket = await Ticket.create({
    title: 'Keyboard key stuck',
    description: 'Spacebar on company laptop does not bounce back',
    category: 'Hardware',
    priority: 'Low',
    created_by: alice.id
  });

  const charlieTicket = await Ticket.create({
    title: 'Cannot access internal wiki',
    description: 'Confluence page gives 403 authorization error',
    category: 'Access',
    priority: 'Medium',
    created_by: charlie.id
  });

  // Seed Comment on Alice's ticket
  await Comment.create({
    ticket_id: aliceTicket.id,
    author_id: bob.id,
    content: 'Replacement keyboard ordered. ETA 2 business days.'
  });

  // Logins to acquire session cookies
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

  // 1. Authentication & Existence
  console.log('--- 1. Authentication & ID Validation ---');
  const unauthRes = await makeRequest({ method: 'GET', path: `/api/tickets/${aliceTicket.id}` });
  record('Unauthenticated GET /api/tickets/:id Rejection (HTTP 401)', unauthRes.status === 401);

  const notFoundRes = await makeRequest({ method: 'GET', path: '/api/tickets/99999', cookie: aliceCookie });
  record('Non-existent Ticket ID Rejection (HTTP 404)', notFoundRes.status === 404);

  const invalidIdRes = await makeRequest({ method: 'GET', path: '/api/tickets/invalid-id', cookie: aliceCookie });
  record('Malformed Ticket ID Rejection (HTTP 400)', invalidIdRes.status === 400);

  // 2. Personal Ticket Access (Alice views Alice's Ticket)
  console.log('\n--- 2. Authorized Personal Ticket View ---');
  const aliceViewOwn = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${aliceTicket.id}`,
    cookie: aliceCookie
  });
  const aliceTicketData = aliceViewOwn.data.ticket;
  const commentsData = aliceViewOwn.data.comments;
  const ownViewSuccess = aliceViewOwn.status === 200 &&
                         aliceTicketData.id === aliceTicket.id &&
                         aliceTicketData.created_by_name === 'Alice Employee';
  record('Employee Successfully Views Own Ticket (HTTP 200)', ownViewSuccess);
  record('Associated Comments Returned in Detail Payload', commentsData && commentsData.length === 1 && commentsData[0].author_name === 'Bob Support');

  // 3. Scope Isolation: Charlie attempts to view Alice's ticket -> 403 Forbidden
  console.log('\n--- 3. Employee Scope Isolation Enforcement (SPEC.md Scenario 3) ---');
  const charlieViewAliceTicket = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${aliceTicket.id}`,
    cookie: charlieCookie
  });
  record('Employee Charlie Blocked from Viewing Alice Ticket (HTTP 403 Forbidden)', charlieViewAliceTicket.status === 403, `Response: ${charlieViewAliceTicket.data.error}`);

  const aliceViewCharlieTicket = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${charlieTicket.id}`,
    cookie: aliceCookie
  });
  record('Employee Alice Blocked from Viewing Charlie Ticket (HTTP 403 Forbidden)', aliceViewCharlieTicket.status === 403, `Response: ${aliceViewCharlieTicket.data.error}`);

  // 4. Support Staff Global Ticket Access (Bob can view any ticket)
  console.log('\n--- 4. Support Staff Global View Access ---');
  const bobViewAliceTicket = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${aliceTicket.id}`,
    cookie: bobCookie
  });
  record('Support Staff Can View Alice Ticket (HTTP 200)', bobViewAliceTicket.status === 200);

  const bobViewCharlieTicket = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${charlieTicket.id}`,
    cookie: bobCookie
  });
  record('Support Staff Can View Charlie Ticket (HTTP 200)', bobViewCharlieTicket.status === 200);

  // 5. Static UI Assets Availability
  console.log('\n--- 5. Static UI Assets ---');
  const htmlRes = await makeRequest({ method: 'GET', path: '/ticket-detail.html' });
  record('ticket-detail.html Static Asset Available', htmlRes.status === 200);

  const jsRes = await makeRequest({ method: 'GET', path: '/js/ticketDetail.js' });
  record('ticketDetail.js Static Asset Available', jsRes.status === 200);

  console.log('\n====================================================');
  console.log('TASK 6 TEST SUMMARY');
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

runTicketDetailTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
