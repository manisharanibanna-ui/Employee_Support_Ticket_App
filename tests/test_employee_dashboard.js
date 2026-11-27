const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for employee dashboard testing
const testDbPath = path.resolve(__dirname, 'test_dashboard.sqlite');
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

async function runDashboardTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 4 EMPLOYEE DASHBOARD TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Setup seed users
  const alice = await User.create({
    name: 'Alice Cooper',
    email: 'alice@company.com',
    password: hashPassword('password123'),
    role: 'Employee'
  });

  const charlie = await User.create({
    name: 'Charlie Brown',
    email: 'charlie@company.com',
    password: hashPassword('password123'),
    role: 'Employee'
  });

  // Seed tickets: Alice creates 2, Charlie creates 1
  const aliceTicket1 = await Ticket.create({
    title: 'Monitor flickering',
    description: 'External HDMI monitor flashes black screen',
    category: 'Hardware',
    priority: 'High',
    created_by: alice.id
  });

  const aliceTicket2 = await Ticket.create({
    title: 'VPN timeout on US-East',
    description: 'VPN gateway fails handshake after 30 seconds',
    category: 'Network',
    priority: 'Medium',
    created_by: alice.id
  });

  // Transition aliceTicket2 to 'In Progress' to test metric calculation
  await Ticket.updateStatus(aliceTicket2.id, 'In Progress');

  const charlieTicket1 = await Ticket.create({
    title: 'GitLab access token expired',
    description: 'Need group read access to frontend repo',
    category: 'Access',
    priority: 'Low',
    created_by: charlie.id
  });

  // 1. Unauthenticated request to /api/tickets/my-tickets
  console.log('--- 1. Authentication Protection ---');
  const unauthRes = await makeRequest({ method: 'GET', path: '/api/tickets/my-tickets' });
  record('Unauthenticated /api/tickets/my-tickets Rejection', unauthRes.status === 401);

  // 2. Login as Alice & check personal ticket list and metrics
  console.log('\n--- 2. Employee Scope Isolation (Alice) ---');
  const aliceLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'alice@company.com', password: 'password123' }
  });
  const aliceCookie = aliceLogin.cookie;

  const aliceTicketsRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/my-tickets',
    cookie: aliceCookie
  });

  const aliceTickets = aliceTicketsRes.data.tickets;
  const aliceStats = aliceTicketsRes.data.stats;

  const aliceOnlySeesOwn = aliceTickets.length === 2 &&
                           aliceTickets.every(t => t.created_by === alice.id) &&
                           !aliceTickets.some(t => t.created_by === charlie.id);

  record('Alice views ONLY her own tickets (Scope Isolation)', aliceOnlySeesOwn, `Count: ${aliceTickets.length}`);

  const aliceStatsCorrect = aliceStats.total === 2 &&
                            aliceStats.open === 1 &&
                            aliceStats.inProgress === 1 &&
                            aliceStats.resolved === 0 &&
                            aliceStats.closed === 0;

  record('Alice Dashboard Status Counter Metrics', aliceStatsCorrect,
    `Total: ${aliceStats.total}, Open: ${aliceStats.open}, In Progress: ${aliceStats.inProgress}`);

  // 3. Login as Charlie & check personal ticket list and metrics
  console.log('\n--- 3. Employee Scope Isolation (Charlie) ---');
  const charlieLogin = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'charlie@company.com', password: 'password123' }
  });
  const charlieCookie = charlieLogin.cookie;

  const charlieTicketsRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/my-tickets',
    cookie: charlieCookie
  });

  const charlieTickets = charlieTicketsRes.data.tickets;
  const charlieStats = charlieTicketsRes.data.stats;

  const charlieOnlySeesOwn = charlieTickets.length === 1 &&
                             charlieTickets.every(t => t.created_by === charlie.id) &&
                             !charlieTickets.some(t => t.created_by === alice.id);

  record('Charlie views ONLY his own tickets (Scope Isolation)', charlieOnlySeesOwn, `Count: ${charlieTickets.length}`);
  record('Charlie Dashboard Status Counter Metrics', charlieStats.total === 1 && charlieStats.open === 1);

  // 4. Static UI assets availability
  console.log('\n--- 4. Static Assets Availability ---');
  const dashboardHtml = await makeRequest({ method: 'GET', path: '/employee-dashboard.html' });
  record('Employee Dashboard HTML Available (employee-dashboard.html)', dashboardHtml.status === 200);

  const dashboardCss = await makeRequest({ method: 'GET', path: '/css/dashboard.css' });
  record('Dashboard CSS Available (/css/dashboard.css)', dashboardCss.status === 200);

  const dashboardJs = await makeRequest({ method: 'GET', path: '/js/employeeDashboard.js' });
  record('Employee Dashboard JS Available (/js/employeeDashboard.js)', dashboardJs.status === 200);

  console.log('\n====================================================');
  console.log('TASK 4 TEST SUMMARY');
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

runDashboardTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
