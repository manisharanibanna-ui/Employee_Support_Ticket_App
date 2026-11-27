const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for ticket creation testing
const testDbPath = path.resolve(__dirname, 'test_ticket_creation.sqlite');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDatabase, db } = require('../src/database/db');
const app = require('../src/app');
const User = require('../src/models/User');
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

async function runTicketCreationTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 5 TICKET CREATION TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // Create an employee user and log in
  const emp = await User.create({
    name: 'David Employee',
    email: 'david@company.com',
    password: hashPassword('password123'),
    role: 'Employee'
  });

  const loginRes = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'david@company.com', password: 'password123' }
  });
  const empCookie = loginRes.cookie;

  // 1. Authentication Protection
  console.log('--- 1. Authentication Protection ---');
  const unauthRes = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    body: { title: 'Test', description: 'Test', category: 'Software', priority: 'Low' }
  });
  record('Unauthenticated POST /api/tickets Rejection', unauthRes.status === 401);

  // 2. Scenario 1: Successful Ticket Creation
  console.log('\n--- 2. Scenario 1: Successful Ticket Creation ---');
  const createSuccess = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: 'VPN Connection Fails on macOS 14',
      description: 'Handshake times out when connecting to corporate VPN gateway.',
      category: 'Network',
      priority: 'High'
    }
  });

  const createdTicket = createSuccess.data.ticket;
  const successStatus = createSuccess.status === 201;
  const statusIsOpen = createdTicket && createdTicket.status === 'Open';
  const authorMatches = createdTicket && createdTicket.created_by === emp.id;
  const timestampsPresent = createdTicket && !!(createdTicket.created_date && createdTicket.last_updated_date);

  record('Scenario 1: Ticket Creation HTTP 201 Response', successStatus);
  record('Scenario 1: Status Defaults Automatically to "Open"', statusIsOpen, `Status: ${createdTicket ? createdTicket.status : 'N/A'}`);
  record('Scenario 1: Author Linked to Current Employee', authorMatches, `Created By User ID: ${createdTicket ? createdTicket.created_by : 'N/A'}`);
  record('Scenario 1: System Generates Created and Updated Timestamps', timestampsPresent);

  // 3. Scenario 2: Validation Failure on Missing Mandatory Fields
  console.log('\n--- 3. Scenario 2: Validation Failures on Missing Fields ---');
  // Missing / empty title
  const emptyTitle = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: '   ',
      description: 'Valid description here',
      category: 'Software',
      priority: 'Low'
    }
  });
  record('Scenario 2: Reject Empty / Whitespace-only Title', emptyTitle.status === 400, `Error: ${emptyTitle.data.error}`);

  // Missing / empty description
  const emptyDesc = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: 'Valid Title Here',
      description: '   ',
      category: 'Software',
      priority: 'Low'
    }
  });
  record('Scenario 2: Reject Empty / Whitespace-only Description', emptyDesc.status === 400, `Error: ${emptyDesc.data.error}`);

  // Title exceeding 200 characters
  const longTitle = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: 'A'.repeat(201),
      description: 'Valid description here',
      category: 'Software',
      priority: 'Low'
    }
  });
  record('Reject Title Exceeding 200 Characters', longTitle.status === 400, `Error: ${longTitle.data.error}`);

  // 4. Category & Priority Enum Validations
  console.log('\n--- 4. Enum Validations ---');
  const badCategory = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: 'Valid Title',
      description: 'Valid description',
      category: 'Finance', // Invalid category
      priority: 'Low'
    }
  });
  record('Reject Invalid Category (Must be Hardware, Software, Network, Access, Other)', badCategory.status === 400);

  const badPriority = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: empCookie,
    body: {
      title: 'Valid Title',
      description: 'Valid description',
      category: 'Software',
      priority: 'Critical' // Invalid priority
    }
  });
  record('Reject Invalid Priority (Must be Low, Medium, High)', badPriority.status === 400);

  // 5. Verification on Employee Dashboard Queue
  console.log('\n--- 5. Dashboard Synchronization ---');
  const myTicketsRes = await makeRequest({
    method: 'GET',
    path: '/api/tickets/my-tickets',
    cookie: empCookie
  });
  const myTickets = myTicketsRes.data.tickets;
  const appearsInDashboard = myTickets && myTickets.some(t => t.id === createdTicket.id);
  record('Newly Created Ticket Appears in Employee Dashboard Queue', appearsInDashboard, `Found Ticket #${createdTicket ? createdTicket.id : 'N/A'}`);

  // 6. Static UI Assets
  console.log('\n--- 6. UI Assets ---');
  const htmlRes = await makeRequest({ method: 'GET', path: '/create-ticket.html' });
  record('create-ticket.html Static Asset Available', htmlRes.status === 200);

  const jsRes = await makeRequest({ method: 'GET', path: '/js/createTicket.js' });
  record('createTicket.js Static Asset Available', jsRes.status === 200);

  console.log('\n====================================================');
  console.log('TASK 5 TEST SUMMARY');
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

runTicketCreationTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
