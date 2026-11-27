const path = require('path');
const fs = require('fs');

// 1. Setup isolated temporary test database
const tempDbPath = path.resolve(__dirname, 'temp_test.sqlite');
if (fs.existsSync(tempDbPath)) {
  fs.unlinkSync(tempDbPath);
}
process.env.DB_PATH = tempDbPath;

const { initDatabase, db, run, get, all } = require('../src/database/db');
const User = require('../src/models/User');
const Ticket = require('../src/models/Ticket');
const Comment = require('../src/models/Comment');
const config = require('../src/config/config');

const results = [];

function recordResult(testName, passed, details = '') {
  results.push({ testName, passed, details });
  const statusSymbol = passed ? '✓ PASS' : '✗ FAIL';
  console.log(`${statusSymbol}: ${testName} ${details ? '(' + details + ')' : ''}`);
}

async function runVerification() {
  console.log('====================================================');
  console.log('STARTING AUTOMATED VERIFICATION SUITE');
  console.log(`Temporary Test Database: ${tempDbPath}`);
  console.log(`Original Main Database: ${path.resolve(__dirname, '../../database.sqlite')} (Untouched)`);
  console.log('====================================================\n');

  // Initializing schema on temporary database
  await initDatabase();

  // ----------------------------------------------------
  // TEST 1: Check Database Tables
  // ----------------------------------------------------
  console.log('--- TEST 1: Database Tables Existence & Schema ---');
  const tables = await all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';");
  const tableNames = tables.map(t => t.name).sort();
  const expectedTables = ['comments', 'tickets', 'users'].sort();
  const tablesMatch = JSON.stringify(tableNames) === JSON.stringify(expectedTables);
  recordResult('Table Creation Check', tablesMatch, `Found tables: ${tableNames.join(', ')}`);

  // Check columns on tickets table
  const ticketColumns = await all("PRAGMA table_info(tickets);");
  const ticketColNames = ticketColumns.map(c => c.name);
  const requiredTicketCols = ['id', 'title', 'description', 'category', 'priority', 'status', 'created_by', 'created_date', 'last_updated_date'];
  const hasAllTicketCols = requiredTicketCols.every(col => ticketColNames.includes(col));
  recordResult('Tickets Table Columns Specification', hasAllTicketCols, `Columns present: ${ticketColNames.join(', ')}`);

  // ----------------------------------------------------
  // TEST 2: Model Functions - User Model
  // ----------------------------------------------------
  console.log('\n--- TEST 2: User Model Operations ---');
  let emp1, emp2, staff;
  try {
    emp1 = await User.create({ name: 'Alice Employee', email: 'alice@company.com', password: 'password123', role: 'Employee' });
    emp2 = await User.create({ name: 'Charlie Staff', email: 'charlie@company.com', password: 'password123', role: 'Employee' });
    staff = await User.create({ name: 'Bob Support', email: 'bob@support.com', password: 'password123', role: 'Support Staff' });
    recordResult('User Creation (Employees & Support Staff)', !!(emp1 && emp2 && staff), `Created User IDs: ${emp1.id}, ${emp2.id}, ${staff.id}`);
  } catch (err) {
    recordResult('User Creation (Employees & Support Staff)', false, err.message);
  }

  const foundByEmail = await User.findByEmail('alice@company.com');
  recordResult('User.findByEmail', foundByEmail && foundByEmail.name === 'Alice Employee');

  const foundById = await User.findById(staff.id);
  recordResult('User.findById', foundById && foundById.role === 'Support Staff');

  const allUsers = await User.listAll();
  recordResult('User.listAll', allUsers.length === 3, `Count: ${allUsers.length}`);

  // ----------------------------------------------------
  // TEST 3: Foreign Key Constraints Verification
  // ----------------------------------------------------
  console.log('\n--- TEST 3: Foreign Key Constraint Enforcement ---');
  // Attempt to insert ticket with invalid created_by foreign key
  let fkTicketBlocked = false;
  try {
    await run("INSERT INTO tickets (title, description, category, priority, created_by) VALUES ('Test', 'Desc', 'Software', 'Low', 99999);");
  } catch (err) {
    fkTicketBlocked = err.message.includes('FOREIGN KEY');
  }
  recordResult('Ticket Non-existent Author Foreign Key Rejection', fkTicketBlocked);

  // Attempt to insert comment with invalid ticket_id
  let fkCommentTicketBlocked = false;
  try {
    await run("INSERT INTO comments (ticket_id, author_id, content) VALUES (99999, ?, 'Test comment');", [emp1.id]);
  } catch (err) {
    fkCommentTicketBlocked = err.message.includes('FOREIGN KEY');
  }
  recordResult('Comment Non-existent Ticket Foreign Key Rejection', fkCommentTicketBlocked);

  // Attempt to insert comment with invalid author_id
  let fkCommentAuthorBlocked = false;
  try {
    // We will create a real ticket first
    const dummyTicket = await Ticket.create({
      title: 'FK Test Ticket',
      description: 'Testing foreign key constraints',
      category: 'Software',
      priority: 'Low',
      created_by: emp1.id
    });
    await run("INSERT INTO comments (ticket_id, author_id, content) VALUES (?, 99999, 'Test');", [dummyTicket.id]);
  } catch (err) {
    fkCommentAuthorBlocked = err.message.includes('FOREIGN KEY');
  }
  recordResult('Comment Non-existent Author Foreign Key Rejection', fkCommentAuthorBlocked);

  // ----------------------------------------------------
  // TEST 4: Ticket Creation & Default State
  // ----------------------------------------------------
  console.log('\n--- TEST 4: Ticket Model - Creation & Defaults ---');
  let ticketAlice1, ticketAlice2, ticketCharlie1;
  try {
    ticketAlice1 = await Ticket.create({
      title: 'Laptop display flickering',
      description: 'External monitor flickers intermittently',
      category: 'Hardware',
      priority: 'High',
      created_by: emp1.id
    });
    ticketAlice2 = await Ticket.create({
      title: 'VPN Connection Timeout',
      description: 'Cannot connect to US-East VPN server',
      category: 'Network',
      priority: 'Medium',
      created_by: emp1.id
    });
    ticketCharlie1 = await Ticket.create({
      title: 'Need Git repository access',
      description: 'Please grant read/write access to mobile-app repo',
      category: 'Access',
      priority: 'Low',
      created_by: emp2.id
    });
    const defaultStatusOk = ticketAlice1.status === 'Open' && ticketAlice2.status === 'Open';
    recordResult('Ticket Creation with Default Status Open', defaultStatusOk, `Default Status: ${ticketAlice1.status}`);
    recordResult('Ticket Timestamp Generation', !!(ticketAlice1.created_date && ticketAlice1.last_updated_date));
  } catch (err) {
    recordResult('Ticket Creation', false, err.message);
  }

  // ----------------------------------------------------
  // TEST 5: Employee Scope Isolation (Employees see only their own tickets)
  // ----------------------------------------------------
  console.log('\n--- TEST 5: Scope Isolation Check ---');
  const aliceTickets = await Ticket.findByEmployee(emp1.id);
  const charlieTickets = await Ticket.findByEmployee(emp2.id);

  // Alice created dummyTicket + ticketAlice1 + ticketAlice2 = 3 tickets
  // Charlie created ticketCharlie1 = 1 ticket
  const aliceSeesOnlyOwn = aliceTickets.length === 3 && 
                           aliceTickets.every(t => t.created_by === emp1.id) &&
                           !aliceTickets.some(t => t.created_by === emp2.id);

  const charlieSeesOnlyOwn = charlieTickets.length === 1 && 
                             charlieTickets.every(t => t.created_by === emp2.id) &&
                             !charlieTickets.some(t => t.created_by === emp1.id);

  recordResult('Employee Alice views only her tickets', aliceSeesOnlyOwn, `Alice tickets count: ${aliceTickets.length}`);
  recordResult('Employee Charlie views only his tickets', charlieSeesOnlyOwn, `Charlie tickets count: ${charlieTickets.length}`);

  // ----------------------------------------------------
  // TEST 6: Support Staff Global Visibility & Status Updates
  // ----------------------------------------------------
  console.log('\n--- TEST 6: Support Staff Global View & Status Updates ---');
  // Support staff views all tickets across the organization
  const allTickets = await Ticket.findAll();
  // 3 from test 4 + 1 dummy from test 3 = 4 total tickets
  const staffCanSeeAll = allTickets.length >= 3;
  recordResult('Support Staff Global Visibility (All Org Tickets)', staffCanSeeAll, `Total org tickets visible: ${allTickets.length}`);

  // Support staff updates status: Open -> In Progress -> Resolved -> Closed
  let statusProgress = await Ticket.updateStatus(ticketAlice1.id, 'In Progress');
  recordResult('Status Update to "In Progress"', statusProgress && statusProgress.status === 'In Progress');

  let statusResolved = await Ticket.updateStatus(ticketAlice1.id, 'Resolved');
  recordResult('Status Update to "Resolved"', statusResolved && statusResolved.status === 'Resolved');

  let statusClosed = await Ticket.updateStatus(ticketAlice1.id, 'Closed');
  recordResult('Status Update to "Closed"', statusClosed && statusClosed.status === 'Closed');

  // Test invalid status rejection
  let invalidStatusBlocked = false;
  try {
    await Ticket.updateStatus(ticketAlice1.id, 'Archived');
  } catch (err) {
    invalidStatusBlocked = true;
  }
  recordResult('Invalid Status Transition Rejection', invalidStatusBlocked);

  // ----------------------------------------------------
  // TEST 7: Closed Tickets Cannot Be Edited
  // ----------------------------------------------------
  console.log('\n--- TEST 7: Closed Ticket Immutability ---');
  let editBlockedOnClosed = false;
  try {
    await Ticket.updateFields(ticketAlice1.id, {
      title: 'Tampered Title',
      description: 'Tampered Description',
      priority: 'Low'
    });
  } catch (err) {
    editBlockedOnClosed = err.message.includes('Closed tickets cannot be edited');
  }
  recordResult('Closed Ticket Field Editing Restriction', editBlockedOnClosed);

  // Verify that data was not modified
  const verifyUnchanged = await Ticket.findById(ticketAlice1.id);
  const dataRemainedUnchanged = verifyUnchanged.title === 'Laptop display flickering' && verifyUnchanged.priority === 'High';
  recordResult('Closed Ticket Data Integrity Preserved', dataRemainedUnchanged);

  // ----------------------------------------------------
  // TEST 8: Comments Can Still Be Added to Closed Tickets
  // ----------------------------------------------------
  console.log('\n--- TEST 8: Commenting on Closed Tickets ---');
  let empCommentOnClosed = null;
  let staffCommentOnClosed = null;
  try {
    empCommentOnClosed = await Comment.create({
      ticket_id: ticketAlice1.id,
      author_id: emp1.id,
      content: 'I verified the monitor works fine now. Thanks!'
    });
    staffCommentOnClosed = await Comment.create({
      ticket_id: ticketAlice1.id,
      author_id: staff.id,
      content: 'Glad to hear that Alice. Closing notes logged.'
    });
  } catch (err) {
    console.error('Error adding comment to closed ticket:', err.message);
  }

  const commentsAllowedOnClosed = !!(empCommentOnClosed && staffCommentOnClosed);
  recordResult('Comments Added to Closed Ticket by Both Roles', commentsAllowedOnClosed);

  // Verify comments retrieval with author details and chronological ordering
  const ticketComments = await Comment.findByTicketId(ticketAlice1.id);
  const commentsCorrect = ticketComments.length === 2 &&
                          ticketComments[0].author_name === 'Alice Employee' &&
                          ticketComments[0].author_role === 'Employee' &&
                          ticketComments[1].author_name === 'Bob Support' &&
                          ticketComments[1].author_role === 'Support Staff';
  recordResult('Chronological Comment History with Author & Role Linkage', commentsCorrect, `Count: ${ticketComments.length}`);

  // ----------------------------------------------------
  // TEST 9: Field Validation Constraints (Check constraints)
  // ----------------------------------------------------
  console.log('\n--- TEST 9: Validation Constraints ---');
  // Invalid category
  let invalidCategoryBlocked = false;
  try {
    await run("INSERT INTO tickets (title, description, category, priority, created_by) VALUES ('T', 'D', 'Finance', 'Low', ?);", [emp1.id]);
  } catch (err) {
    invalidCategoryBlocked = err.message.includes('CHECK constraint failed');
  }
  recordResult('Invalid Category CHECK Constraint Rejection', invalidCategoryBlocked);

  // Invalid priority
  let invalidPriorityBlocked = false;
  try {
    await run("INSERT INTO tickets (title, description, category, priority, created_by) VALUES ('T', 'D', 'Hardware', 'Critical', ?);", [emp1.id]);
  } catch (err) {
    invalidPriorityBlocked = err.message.includes('CHECK constraint failed');
  }
  recordResult('Invalid Priority CHECK Constraint Rejection', invalidPriorityBlocked);

  // Empty comment content
  let emptyCommentBlocked = false;
  try {
    await Comment.create({ ticket_id: ticketAlice1.id, author_id: emp1.id, content: '   ' });
  } catch (err) {
    emptyCommentBlocked = true;
  }
  recordResult('Empty Comment Validation Rejection', emptyCommentBlocked);

  // ----------------------------------------------------
  // Summary & Cleanup
  // ----------------------------------------------------
  console.log('\n====================================================');
  console.log('AUTOMATED VERIFICATION SUMMARY');
  console.log('====================================================');
  const total = results.length;
  const passedCount = results.filter(r => r.passed).length;
  const failedCount = total - passedCount;

  console.log(`Total Checks Executed : ${total}`);
  console.log(`Passed                 : ${passedCount}`);
  console.log(`Failed                 : ${failedCount}`);

  // Close test db connection
  db.close(() => {
    // Delete temporary test database
    if (fs.existsSync(tempDbPath)) {
      try {
        fs.unlinkSync(tempDbPath);
        console.log(`Temporary database '${tempDbPath}' cleanly deleted.`);
      } catch (e) {
        console.log('Notice: Could not immediately remove temp file (held open by process).');
      }
    }
  });

  return { total, passedCount, failedCount, results };
}

runVerification().catch(err => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
