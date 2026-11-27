const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for support dashboard testing
const testDbPath = path.resolve(__dirname, 'test_support_dashboard.sqlite');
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

async function runSupportDashboardTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 7 SUPPORT DASHBOARD TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Setup Users: Alice (Emp), Charlie (Emp), Bob (Support Staff)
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

  // Seed tickets across different employees
  const ticketAlice = await Ticket.create({
    title: 'Monitor resolution issue',
    description: 'Display resets to 800x600 resolution randomly',
    category: 'Hardware',
    priority: 'High',
    created_by: alice.id
  });

  const ticketCharlie = await Ticket.create({
    title: 'Software license expired',
    description: 'Design suite asks for renewed activation key',
    category: 'Software',
    priority: 'Low',
    created_by: charlie.id
  });

  // Acquire sessions
  const empLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'alice@company.com', password: 'password123' }
  });
  const empCookie = empLogin.cookie;

  const staffLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'bob@support.com', password: 'password123' }
  });
  const staffCookie = staffLogin.cookie;

  // 1. Authentication & Role-Based Access Control
  console.log('--- 1. Access Control Enforcement ---');
  const unauthRes = await makeRequest({ method: 'GET', path: '/api/tickets/all' });
  record('Unauthenticated GET /api/tickets/all Rejection (HTTP 401)', unauthRes.status === 401);

  const empBlockedRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/all',
    cookie: empCookie
  });
  record('Employee Blocked from Global Queue (HTTP 403 Forbidden)', empBlockedRes.status === 403, `Response: ${empBlockedRes.data.error}`);

  // 2. SPEC.md Scenario 4: Support Staff Global Visibility
  console.log('\n--- 2. Scenario 4: Support Staff Global Visibility ---');
  const staffRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/all',
    cookie: staffCookie
  });

  const tickets = staffRes.data.tickets;
  const stats = staffRes.data.stats;

  const hasAliceTicket = tickets && tickets.some(t => t.id === ticketAlice.id && t.created_by_name === 'Alice Employee');
  const hasCharlieTicket = tickets && tickets.some(t => t.id === ticketCharlie.id && t.created_by_name === 'Charlie Employee');
  const seesAllOrgTickets = tickets && tickets.length === 2 && hasAliceTicket && hasCharlieTicket;

  record('Support Staff Successfully Accesses Global Queue (HTTP 200)', staffRes.status === 200);
  record('Scenario 4: Support Staff Sees Tickets Across ALL Employees', seesAllOrgTickets, `Total organization tickets: ${tickets ? tickets.length : 0}`);
  record('Organization-wide Status Statistics Computed', stats && stats.total === 2 && stats.open === 2);

  // 3. Query Parameter Filtering
  console.log('\n--- 3. Query Parameter Filtering ---');
  const filterHighRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/all?priority=High',
    cookie: staffCookie
  });
  const highTickets = filterHighRes.data.tickets;
  record('Filter by Priority (High)', highTickets && highTickets.length === 1 && highTickets[0].id === ticketAlice.id);

  const filterSoftwareRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/all?category=Software',
    cookie: staffCookie
  });
  const softwareTickets = filterSoftwareRes.data.tickets;
  record('Filter by Category (Software)', softwareTickets && softwareTickets.length === 1 && softwareTickets[0].id === ticketCharlie.id);

  // 4. Static UI Assets
  console.log('\n--- 4. Static UI Assets ---');
  const htmlRes = await makeRequest({ method: 'GET', path: '/support-dashboard.html' });
  record('support-dashboard.html Static Asset Available', htmlRes.status === 200);

  const jsRes = await makeRequest({ method: 'GET', path: '/js/supportDashboard.js' });
  record('supportDashboard.js Static Asset Available', jsRes.status === 200);

  console.log('\n====================================================');
  console.log('TASK 7 TEST SUMMARY');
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

runSupportDashboardTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
