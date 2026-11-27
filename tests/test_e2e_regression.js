const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for E2E Regression
const testDbPath = path.resolve(__dirname, 'test_e2e_regression.sqlite');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDatabase, db, get } = require('../src/database/db');
const app = require('../src/app');

const results = [];
function record(scenario, name, passed, details = '') {
  results.push({ scenario, name, passed, details });
  const status = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`[${scenario}] ${status}: ${name} ${details ? '(' + details + ')' : ''}`);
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

async function runE2ESuite() {
  console.log('======================================================================');
  console.log('UNIFIED END-TO-END REGRESSION TEST SUITE: SPEC.MD SECTION 11');
  console.log('======================================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`E2E Test server listening on ephemeral port ${port}\n`);
      resolve();
    });
  });

  // ------------------------------------------------------------------
  // PRECONDITION: Register test users
  // ------------------------------------------------------------------
  console.log('--- PREPARATION: Registering Test Accounts ---');
  const regAlice = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: { name: 'Alice Employee', email: 'alice@corp.internal', password: 'password123', role: 'Employee' }
  });
  const aliceCookie = regAlice.cookie;
  const aliceUser = regAlice.data.user;

  const regCharlie = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: { name: 'Charlie Employee', email: 'charlie@corp.internal', password: 'password123', role: 'Employee' }
  });
  const charlieCookie = regCharlie.cookie;
  const charlieUser = regCharlie.data.user;

  const regBob = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: { name: 'Bob Support', email: 'bob@corp.internal', password: 'password123', role: 'Support Staff' }
  });
  const bobCookie = regBob.cookie;
  const bobUser = regBob.data.user;

  console.log(`Users registered: Alice (${aliceUser.id}), Charlie (${charlieUser.id}), Bob (${bobUser.id})\n`);

  // ------------------------------------------------------------------
  // SCENARIO 1: Successful Ticket Creation by Employee
  // ------------------------------------------------------------------
  console.log('--- SCENARIO 1: Successful Ticket Creation by Employee ---');
  const createRes1 = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: aliceCookie,
    body: {
      title: 'Docking station HDMI port malfunctioning',
      description: 'Second monitor goes black every few minutes when connected through Dell dock.',
      category: 'Hardware',
      priority: 'High'
    }
  });

  const ticket1 = createRes1.data.ticket;
  record('Scenario 1', 'HTTP 201 Response on Ticket Creation', createRes1.status === 201);
  record('Scenario 1', 'Ticket Initial Status is "Open"', ticket1 && ticket1.status === 'Open', `Status: ${ticket1 ? ticket1.status : 'N/A'}`);
  record('Scenario 1', 'Ticket Author Bound to Authenticated Employee', ticket1 && ticket1.created_by === aliceUser.id);
  record('Scenario 1', 'System Generated Creation and Updated Timestamps', ticket1 && !!(ticket1.created_date && ticket1.last_updated_date));

  // Charlie also creates a ticket
  const createResCharlie = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: charlieCookie,
    body: {
      title: 'Request Slack Enterprise license',
      description: 'Need access to core engineering communication channels.',
      category: 'Access',
      priority: 'Medium'
    }
  });
  const ticketCharlie = createResCharlie.data.ticket;

  // ------------------------------------------------------------------
  // SCENARIO 2: Validation Failure on Missing Mandatory Fields
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 2: Validation Failure on Missing Mandatory Fields ---');
  // Missing / empty title
  const failTitle1 = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: aliceCookie,
    body: { title: '', description: 'Some description', category: 'Hardware', priority: 'Low' }
  });
  record('Scenario 2', 'Rejection on Empty String Title', failTitle1.status === 400, `Error: ${failTitle1.data.error}`);

  const failTitle2 = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: aliceCookie,
    body: { title: '     ', description: 'Some description', category: 'Hardware', priority: 'Low' }
  });
  record('Scenario 2', 'Rejection on Whitespace-only Title', failTitle2.status === 400);

  // Missing / empty description
  const failDesc1 = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: aliceCookie,
    body: { title: 'Valid Title', description: '', category: 'Hardware', priority: 'Low' }
  });
  record('Scenario 2', 'Rejection on Empty String Description', failDesc1.status === 400, `Error: ${failDesc1.data.error}`);

  const failDesc2 = await makeRequest({
    method: 'POST',
    path: '/api/tickets',
    cookie: aliceCookie,
    body: { title: 'Valid Title', description: '     ', category: 'Hardware', priority: 'Low' }
  });
  record('Scenario 2', 'Rejection on Whitespace-only Description', failDesc2.status === 400);

  // ------------------------------------------------------------------
  // SCENARIO 3: Employee Scope Isolation
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 3: Employee Scope Isolation ---');
  // Alice fetches personal tickets
  const aliceQueue = await makeRequest({
    method: 'GET',
    path: '/api/tickets/my-tickets',
    cookie: aliceCookie
  });
  const aliceTickets = aliceQueue.data.tickets;
  const aliceSeesOnlyHerOwn = aliceTickets.length === 1 &&
                             aliceTickets[0].id === ticket1.id &&
                             !aliceTickets.some(t => t.created_by === charlieUser.id);
  record('Scenario 3', 'Alice Personal Queue Contains Only Her Own Tickets', aliceSeesOnlyHerOwn, `Count: ${aliceTickets.length}`);

  // Charlie fetches personal tickets
  const charlieQueue = await makeRequest({
    method: 'GET',
    path: '/api/tickets/my-tickets',
    cookie: charlieCookie
  });
  const charlieTickets = charlieQueue.data.tickets;
  const charlieSeesOnlyHisOwn = charlieTickets.length === 1 &&
                               charlieTickets[0].id === ticketCharlie.id &&
                               !charlieTickets.some(t => t.created_by === aliceUser.id);
  record('Scenario 3', 'Charlie Personal Queue Contains Only His Own Tickets', charlieSeesOnlyHisOwn, `Count: ${charlieTickets.length}`);

  // Scope Isolation on Single Ticket View (GET /api/tickets/:id)
  const charlieSpyAlice = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${ticket1.id}`,
    cookie: charlieCookie
  });
  record('Scenario 3', 'Employee Charlie Blocked from Reading Alice Ticket (HTTP 403 Forbidden)', charlieSpyAlice.status === 403);

  const aliceSpyCharlie = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${ticketCharlie.id}`,
    cookie: aliceCookie
  });
  record('Scenario 3', 'Employee Alice Blocked from Reading Charlie Ticket (HTTP 403 Forbidden)', aliceSpyCharlie.status === 403);

  // ------------------------------------------------------------------
  // SCENARIO 4: Support Staff Global Visibility
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 4: Support Staff Global Visibility ---');
  const staffQueue = await makeRequest({
    method: 'GET',
    path: '/api/tickets/all',
    cookie: bobCookie
  });
  const allOrgTickets = staffQueue.data.tickets;
  const seesAlice = allOrgTickets && allOrgTickets.some(t => t.id === ticket1.id && t.created_by_name === 'Alice Employee');
  const seesCharlie = allOrgTickets && allOrgTickets.some(t => t.id === ticketCharlie.id && t.created_by_name === 'Charlie Employee');
  const seesAll = allOrgTickets && allOrgTickets.length === 2 && seesAlice && seesCharlie;

  record('Scenario 4', 'Support Staff Receives All Tickets Across All Employees', seesAll, `Total org tickets: ${allOrgTickets ? allOrgTickets.length : 0}`);

  // Support staff can view details of any ticket
  const bobViewAlice = await makeRequest({ method: 'GET', path: `/api/tickets/${ticket1.id}`, cookie: bobCookie });
  const bobViewCharlie = await makeRequest({ method: 'GET', path: `/api/tickets/${ticketCharlie.id}`, cookie: bobCookie });
  record('Scenario 4', 'Support Staff Can Inspect Detail View of Any Employee Ticket', bobViewAlice.status === 200 && bobViewCharlie.status === 200);

  // ------------------------------------------------------------------
  // SCENARIO 5: Status Change Permissions
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 5: Status Change Permissions ---');
  // 1. Employee attempts to change status -> 403 Forbidden
  const empStatusAttempt = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket1.id}/status`,
    cookie: aliceCookie,
    body: { status: 'In Progress' }
  });
  record('Scenario 5', 'Employee Blocked from Changing Ticket Status (HTTP 403 Forbidden)', empStatusAttempt.status === 403);

  // 2. Support Staff changes status to In Progress
  const originalUpdatedTime = ticket1.last_updated_date;
  const staffStatusUpdate = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket1.id}/status`,
    cookie: bobCookie,
    body: { status: 'In Progress' }
  });
  const updatedTicket1 = staffStatusUpdate.data.ticket;
  const statusChangedToInProgress = staffStatusUpdate.status === 200 && updatedTicket1.status === 'In Progress';
  record('Scenario 5', 'Support Staff Transitions Status to "In Progress" (HTTP 200)', statusChangedToInProgress);

  // Support Staff transitions to Closed
  const staffCloseTicket = await makeRequest({
    method: 'PATCH',
    path: `/api/tickets/${ticket1.id}/status`,
    cookie: bobCookie,
    body: { status: 'Closed' }
  });
  const closedTicket1 = staffCloseTicket.data.ticket;
  record('Scenario 5', 'Support Staff Transitions Status to "Closed" (HTTP 200)', staffCloseTicket.status === 200 && closedTicket1.status === 'Closed');

  // ------------------------------------------------------------------
  // SCENARIO 6: Closed Ticket Field Modification Lock
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 6: Closed Ticket Field Modification Lock ---');
  // Employee attempts to edit closed ticket
  const empEditClosed = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket1.id}`,
    cookie: aliceCookie,
    body: {
      title: 'Tampered Title After Resolution',
      description: 'Tampered description',
      priority: 'Low'
    }
  });
  record('Scenario 6', 'Employee Attempt to Edit Closed Ticket Rejected (HTTP 409 Conflict)', empEditClosed.status === 409);

  // Support Staff attempts to edit closed ticket
  const staffEditClosed = await makeRequest({
    method: 'PUT',
    path: `/api/tickets/${ticket1.id}`,
    cookie: bobCookie,
    body: { title: 'Staff Tampered Title After Resolution' }
  });
  record('Scenario 6', 'Support Staff Attempt to Edit Closed Ticket Rejected (HTTP 409 Conflict)', staffEditClosed.status === 409);

  // Verify database record remains intact
  const dbRecord = await get('SELECT title, description, priority, category FROM tickets WHERE id = ?', [ticket1.id]);
  const dataUnchanged = dbRecord &&
                        dbRecord.title === 'Docking station HDMI port malfunctioning' &&
                        dbRecord.priority === 'High';
  record('Scenario 6', 'Original Ticket Fields Preserved Unmodified in Storage', dataUnchanged);

  // ------------------------------------------------------------------
  // SCENARIO 7: Commenting on Closed Tickets
  // ------------------------------------------------------------------
  console.log('\n--- SCENARIO 7: Commenting on Closed Tickets ---');
  // Employee posts comment on Closed ticket
  const empCommentRes = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket1.id}/comments`,
    cookie: aliceCookie,
    body: { content: 'Testing follow-up inquiry on closed ticket: Docking station works now. Thanks!' }
  });
  record('Scenario 7', 'Employee Successfully Posts Comment on Closed Ticket (HTTP 201)',
    empCommentRes.status === 201 && empCommentRes.data.comment.author_name === 'Alice Employee');

  // Support Staff posts comment on Closed ticket
  const staffCommentRes = await makeRequest({
    method: 'POST',
    path: `/api/tickets/${ticket1.id}/comments`,
    cookie: bobCookie,
    body: { content: 'You are welcome Alice. Let us know if any other dock issue arises.' }
  });
  record('Scenario 7', 'Support Staff Successfully Posts Comment on Closed Ticket (HTTP 201)',
    staffCommentRes.status === 201 && staffCommentRes.data.comment.author_name === 'Bob Support');

  // Verify comments exist in the ticket's comment trail
  const ticketDetailWithComments = await makeRequest({
    method: 'GET',
    path: `/api/tickets/${ticket1.id}`,
    cookie: aliceCookie
  });
  const commentsTrail = ticketDetailWithComments.data.comments;
  record('Scenario 7', 'Both Comments Appended to Ticket Comment Trail',
    commentsTrail && commentsTrail.length === 2 &&
    commentsTrail[0].content.includes('Testing follow-up inquiry') &&
    commentsTrail[1].content.includes('You are welcome Alice'));

  // ------------------------------------------------------------------
  // SUMMARY
  // ------------------------------------------------------------------
  console.log('\n======================================================================');
  console.log('SPEC.MD SECTION 11 ACCEPTANCE SCENARIO RESULTS');
  console.log('======================================================================');
  const scenarios = ['Scenario 1', 'Scenario 2', 'Scenario 3', 'Scenario 4', 'Scenario 5', 'Scenario 6', 'Scenario 7'];
  scenarios.forEach(sc => {
    const scChecks = results.filter(r => r.scenario === sc);
    const scPassed = scChecks.every(r => r.passed);
    console.log(`${scPassed ? '✓ PASS' : '✗ FAIL'} : ${sc} (${scChecks.filter(r => r.passed).length}/${scChecks.length} checks)`);
  });

  const total = results.length;
  const passed = results.filter(r => r.passed).length;
  console.log('----------------------------------------------------------------------');
  console.log(`Total Checks Executed : ${total}`);
  console.log(`Passed                 : ${passed}`);
  console.log(`Failed                 : ${total - passed}`);
  console.log('======================================================================');

  server.close(() => {
    db.close(() => {
      if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch (e) {}
      }
    });
  });
}

runE2ESuite().catch(err => {
  console.error('Fatal E2E test error:', err);
  process.exit(1);
});
