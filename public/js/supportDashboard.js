// Support Staff Dashboard JavaScript

let allTickets = [];
let currentUser = null;

// DOM Elements
const userNameEl = document.getElementById('userName');
const logoutBtn = document.getElementById('logoutBtn');
const ticketsTableBody = document.getElementById('ticketsTableBody');
const emptyStateEl = document.getElementById('emptyState');
const tableCardEl = document.getElementById('tableCard');
const statusFilter = document.getElementById('statusFilter');
const categoryFilter = document.getElementById('categoryFilter');
const priorityFilter = document.getElementById('priorityFilter');
const searchInput = document.getElementById('searchInput');
const errorAlert = document.getElementById('errorAlert');

// Metric elements
const statTotal = document.getElementById('statTotal');
const statOpen = document.getElementById('statOpen');
const statInProgress = document.getElementById('statInProgress');
const statResolved = document.getElementById('statResolved');
const statClosed = document.getElementById('statClosed');

/**
 * Initialize dashboard and enforce role access control
 */
async function initDashboard() {
  try {
    const authRes = await fetch('/api/auth/me');
    if (!authRes.ok) {
      window.location.href = '/login.html';
      return;
    }

    const authData = await authRes.json();
    currentUser = authData.user;

    // Strict Role Access Control: Only Support Staff may access this view
    if (currentUser.role !== 'Support Staff') {
      window.location.href = '/employee-dashboard.html';
      return;
    }

    userNameEl.textContent = `${currentUser.name} (Support Staff)`;

    await fetchAllTickets();
  } catch (err) {
    showError('Failed to initialize support dashboard. Please refresh the page.');
  }
}

/**
 * Fetch global ticket queue from API
 */
async function fetchAllTickets() {
  try {
    const res = await fetch('/api/tickets/all');
    if (res.status === 403) {
      window.location.href = '/employee-dashboard.html';
      return;
    }
    if (!res.ok) {
      throw new Error('Failed to load global tickets queue.');
    }

    const data = await res.json();
    allTickets = data.tickets || [];
    updateMetrics(data.stats);
    renderTickets(allTickets);
  } catch (err) {
    showError(err.message || 'Error loading tickets queue.');
  }
}

/**
 * Update the top stat counter cards
 */
function updateMetrics(stats) {
  if (!stats) return;
  statTotal.textContent = stats.total || 0;
  statOpen.textContent = stats.open || 0;
  statInProgress.textContent = stats.inProgress || 0;
  statResolved.textContent = stats.resolved || 0;
  statClosed.textContent = stats.closed || 0;
}

/**
 * Render tickets into the global table
 */
function renderTickets(tickets) {
  ticketsTableBody.innerHTML = '';

  if (!tickets || tickets.length === 0) {
    tableCardEl.style.display = 'none';
    emptyStateEl.style.display = 'block';
    return;
  }

  tableCardEl.style.display = 'block';
  emptyStateEl.style.display = 'none';

  tickets.forEach(ticket => {
    const tr = document.createElement('tr');

    const statusClass = ticket.status.replace(/\s+/g, '');
    const formattedDate = formatDate(ticket.created_date);

    tr.innerHTML = `
      <td><strong>#${ticket.id}</strong></td>
      <td>
        <span class="ticket-title">${escapeHtml(ticket.title)}</span>
        <span class="ticket-desc-snippet">${escapeHtml(ticket.description)}</span>
      </td>
      <td>
        <div style="font-weight: 600; color: #0f172a; font-size: 0.85rem;">
          ${escapeHtml(ticket.created_by_name || 'Employee')}
        </div>
        <div style="font-size: 0.75rem; color: #64748b;">
          ${escapeHtml(ticket.created_by_email || '')}
        </div>
      </td>
      <td>
        <span class="badge badge-category">${ticket.category}</span>
      </td>
      <td>
        <span class="badge badge-priority-${ticket.priority}">${ticket.priority}</span>
      </td>
      <td>
        <span class="badge badge-status-${statusClass}">${ticket.status}</span>
      </td>
      <td>${formattedDate}</td>
      <td>
        <a href="/ticket-detail.html?id=${ticket.id}" class="btn btn-primary" style="padding: 0.35rem 0.75rem; font-size: 0.8rem;">
          Manage Ticket
        </a>
      </td>
    `;
    ticketsTableBody.appendChild(tr);
  });
}

/**
 * Filter tickets based on status, category, priority, and search text
 */
function applyFilters() {
  const selectedStatus = statusFilter.value;
  const selectedCategory = categoryFilter.value;
  const selectedPriority = priorityFilter.value;
  const searchQuery = searchInput.value.toLowerCase().trim();

  const filtered = allTickets.filter(ticket => {
    const matchesStatus = (selectedStatus === 'All') || (ticket.status === selectedStatus);
    const matchesCategory = (selectedCategory === 'All') || (ticket.category === selectedCategory);
    const matchesPriority = (selectedPriority === 'All') || (ticket.priority === selectedPriority);

    const matchesSearch = 
      (ticket.title && ticket.title.toLowerCase().includes(searchQuery)) ||
      (ticket.description && ticket.description.toLowerCase().includes(searchQuery)) ||
      (ticket.created_by_name && ticket.created_by_name.toLowerCase().includes(searchQuery)) ||
      (ticket.created_by_email && ticket.created_by_email.toLowerCase().includes(searchQuery)) ||
      (ticket.id.toString() === searchQuery);

    return matchesStatus && matchesCategory && matchesPriority && matchesSearch;
  });

  renderTickets(filtered);
}

// Event Listeners for search & filters
statusFilter.addEventListener('change', applyFilters);
categoryFilter.addEventListener('change', applyFilters);
priorityFilter.addEventListener('change', applyFilters);
searchInput.addEventListener('input', applyFilters);

// Logout Handler
logoutBtn.addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  } catch (err) {
    window.location.href = '/login.html';
  }
});

function formatDate(dateStr) {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showError(msg) {
  errorAlert.textContent = msg;
  errorAlert.style.display = 'block';
}

document.addEventListener('DOMContentLoaded', initDashboard);
