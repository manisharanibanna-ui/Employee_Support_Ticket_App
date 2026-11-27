const path = require('path');
const fs = require('fs');
const http = require('http');

// Setup isolated test database for auth testing
const testDbPath = path.resolve(__dirname, 'test_auth.sqlite');
if (fs.existsSync(testDbPath)) {
  fs.unlinkSync(testDbPath);
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { initDatabase, db, get } = require('../src/database/db');
const app = require('../src/app');
const { requireAuth, requireRole } = require('../src/middleware/authMiddleware');

// Add test protected route to app for testing middleware
app.get('/api/test/protected', requireAuth, (req, res) => {
  res.json({ message: 'Welcome to protected route', user: req.session.user });
});

app.get('/api/test/staff-only', requireAuth, requireRole('Support Staff'), (req, res) => {
  res.json({ message: 'Welcome Support Staff' });
});

const results = [];
function record(name, passed, details = '') {
  results.push({ name, passed, details });
  console.log(`${passed ? '✓ PASS' : '✗ FAIL'}: ${name} ${details ? '(' + details + ')' : ''}`);
}

let server;
let port;
let cookie = '';

function makeRequest({ method, path, body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers
    };
    if (payload) {
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    if (cookie) {
      reqHeaders['Cookie'] = cookie;
    }

    const req = http.request({
      hostname: 'localhost',
      port,
      path,
      method,
      headers: reqHeaders
    }, (res) => {
      let data = '';
      if (res.headers['set-cookie']) {
        cookie = res.headers['set-cookie'].map(c => c.split(';')[0]).join('; ');
      }
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, data: json, headers: res.headers });
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runAuthTests() {
  console.log('====================================================');
  console.log('RUNNING TASK 3 AUTHENTICATION TEST SUITE');
  console.log('====================================================\n');

  await initDatabase();

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      port = server.address().port;
      console.log(`Test server running on port ${port}\n`);
      resolve();
    });
  });

  // 1. Employee Registration
  console.log('--- 1. Registration Tests ---');
  cookie = '';
  const regEmp = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Emma Employee',
      email: 'emma@company.com',
      password: 'mypassword123',
      role: 'Employee'
    }
  });
  record('Employee Registration', regEmp.status === 201 && regEmp.data.user.role === 'Employee', `Redirect: ${regEmp.data.redirectUrl}`);

  // Check password hash in DB
  const emmaDb = await get('SELECT password FROM users WHERE email = ?', ['emma@company.com']);
  const isHashed = emmaDb && emmaDb.password.includes(':') && emmaDb.password !== 'mypassword123';
  record('Password Hashing in Database', isHashed, 'Password securely hashed with scrypt salt');

  // Support Staff Registration
  const regStaff = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Sam Support',
      email: 'sam@support.com',
      password: 'staffpassword123',
      role: 'Support Staff'
    }
  });
  record('Support Staff Registration', regStaff.status === 201 && regStaff.data.user.role === 'Support Staff', `Redirect: ${regStaff.data.redirectUrl}`);

  // Duplicate email registration rejected
  const dupReg = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Emma Copy',
      email: 'emma@company.com',
      password: 'password123',
      role: 'Employee'
    }
  });
  record('Duplicate Email Registration Rejection', dupReg.status === 409, `Response: ${dupReg.data.error}`);

  // Validation: Invalid role
  const badRole = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Test Admin',
      email: 'admin@company.com',
      password: 'password123',
      role: 'Administrator'
    }
  });
  record('Invalid Role Rejection', badRole.status === 400, `Response: ${badRole.data.error}`);

  // Validation: Short password
  const shortPass = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Short Pass',
      email: 'short@company.com',
      password: '123',
      role: 'Employee'
    }
  });
  record('Password Minimum Length Check (< 6 chars)', shortPass.status === 400);

  // Validation: Invalid email format
  const badEmail = await makeRequest({
    method: 'POST',
    path: '/api/auth/register',
    body: {
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'password123',
      role: 'Employee'
    }
  });
  record('Invalid Email Format Rejection', badEmail.status === 400);

  // 2. Login Tests
  console.log('\n--- 2. Login Tests ---');
  // Successful employee login
  cookie = ''; // clear cookie
  const loginEmp = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'emma@company.com', password: 'mypassword123' }
  });
  record('Employee Login with Valid Credentials', loginEmp.status === 200 && loginEmp.data.user.email === 'emma@company.com');
  const empCookie = cookie;

  // Invalid password login
  const badPass = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'emma@company.com', password: 'wrongpassword' }
  });
  record('Login Rejection on Incorrect Password', badPass.status === 401, `Response: ${badPass.data.error}`);

  // Non-existent user login
  const noUser = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'nonexistent@company.com', password: 'password123' }
  });
  record('Login Rejection on Non-existent Email', noUser.status === 401);

  // Missing fields
  const missingFields = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: '', password: '' }
  });
  record('Login Rejection on Missing Fields', missingFields.status === 400);

  // 3. Session & Access Control Middleware Tests
  console.log('\n--- 3. Session & Protected Route Tests ---');
  // Unauthenticated request to protected route
  cookie = '';
  const unauthMe = await makeRequest({ method: 'GET', path: '/api/auth/me' });
  record('Unauthenticated /api/auth/me Rejection', unauthMe.status === 401);

  const unauthProtected = await makeRequest({ method: 'GET', path: '/api/test/protected' });
  record('Unauthenticated Protected Route Rejection', unauthProtected.status === 401);

  // Authenticated request with Employee session
  cookie = empCookie;
  const authMe = await makeRequest({ method: 'GET', path: '/api/auth/me' });
  record('Authenticated /api/auth/me with Session', authMe.status === 200 && authMe.data.user.name === 'Emma Employee');

  const authProtected = await makeRequest({ method: 'GET', path: '/api/test/protected' });
  record('Authenticated Employee accesses general protected route', authProtected.status === 200);

  // Employee attempting to access Support-Staff-only route -> 403 Forbidden
  const empAccessStaffRoute = await makeRequest({ method: 'GET', path: '/api/test/staff-only' });
  record('Employee Blocked from Support-Staff-Only Route (403 Forbidden)', empAccessStaffRoute.status === 403);

  // Support Staff login and access
  cookie = '';
  const loginStaff = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email: 'sam@support.com', password: 'staffpassword123' }
  });
  record('Support Staff Login', loginStaff.status === 200 && loginStaff.data.user.role === 'Support Staff');

  // Support staff accessing Support-Staff-only route -> 200 OK
  const staffAccessStaffRoute = await makeRequest({ method: 'GET', path: '/api/test/staff-only' });
  record('Support Staff Allowed to Access Staff-Only Route (200 OK)', staffAccessStaffRoute.status === 200);

  // 4. Logout Test
  console.log('\n--- 4. Logout Test ---');
  const logoutRes = await makeRequest({ method: 'POST', path: '/api/auth/logout' });
  record('Logout Execution', logoutRes.status === 200, `Message: ${logoutRes.data.message}`);

  // After logout, session is gone
  const afterLogoutMe = await makeRequest({ method: 'GET', path: '/api/auth/me' });
  record('Session Invalidation After Logout', afterLogoutMe.status === 401);

  // 5. Verification of Static UI Pages
  console.log('\n--- 5. Static UI Pages Availability ---');
  const loginPage = await makeRequest({ method: 'GET', path: '/login.html' });
  record('Login Page Available (login.html)', loginPage.status === 200);

  const registerPage = await makeRequest({ method: 'GET', path: '/register.html' });
  record('Register Page Available (register.html)', registerPage.status === 200);

  console.log('\n====================================================');
  console.log('TASK 3 TEST SUMMARY');
  console.log('====================================================');
  const total = results.length;
  const passed = results.filter(r => r.passed).length;
  console.log(`Total Tests Run : ${total}`);
  console.log(`Passed          : ${passed}`);
  console.log(`Failed          : ${total - passed}`);

  server.close(() => {
    db.close(() => {
      if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch (e) {}
      }
    });
  });
}

runAuthTests().catch(err => {
  console.error('Test suite error:', err);
  process.exit(1);
});
