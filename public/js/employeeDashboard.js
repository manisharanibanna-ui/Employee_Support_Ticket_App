// Employee Dashboard JavaScript

let allTickets = [];
let currentUser = null;

// DOM Elements
const userNameEl = document.getElementById('userName');
const logoutBtn = document.getElementById('logoutBtn');
const ticketsTableBody = document.getElementById('ticketsTableBody');
const emptyStateEl = document.getElementById('emptyState');
const tableCardEl = document.getElementById('tableCard');
const statusFilter = document.getElementById('statusFilter');
const searchInput = document.getElementById('searchInput');
const errorAlert = document.getElementById('errorAlert');

// Metric elements
const statTotal = document.getElementById('statTotal');
const statOpen = document.getElementById('statOpen');
const statInProgress = document.getElementById('statInProgress');
const statResolved = document.getElementById('statResolved');
const statClosed = document.getElementById('statClosed');

/**
 * Check authentication and load dashboard data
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

    // Ensure role boundary: if support staff lands here, redirect to support dashboard
    if (currentUser.role === 'Support Staff') {
      window.location.href = '/support-dashboard.html';
      return;
    }

    userNameEl.textContent = `${currentUser.name} (Employee)`;

    await fetchTickets();
  } catch (err) {
    showError('Failed to initialize dashboard. Please refresh the page.');
  }
}

/**
 * Fetch employee's personal tickets from API
 */
async function fetchTickets() {
  try {
    const res = await fetch('/api/tickets/my-tickets');
    if (!res.ok) {
      throw new Error('Failed to load tickets.');
    }

    const data = await res.json();
    allTickets = data.tickets || [];
    updateMetrics(data.stats);
    renderTickets(allTickets);
  } catch (err) {
    showError(err.message || 'Error loading tickets.');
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
 * Render tickets into the table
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
        <a href="/ticket-detail.html?id=${ticket.id}" class="btn btn-outline" style="padding: 0.35rem 0.75rem; font-size: 0.8rem;">
          View Details
        </a>
      </td>
    `;
    ticketsTableBody.appendChild(tr);
  });
}

/**
 * Filter tickets based on status and search query
 */
function applyFilters() {
  const selectedStatus = statusFilter.value;
  const searchQuery = searchInput.value.toLowerCase().trim();

  const filtered = allTickets.filter(ticket => {
    const matchesStatus = (selectedStatus === 'All') || (ticket.status === selectedStatus);
    const matchesSearch = (ticket.title.toLowerCase().includes(searchQuery)) ||
                          (ticket.description.toLowerCase().includes(searchQuery)) ||
                          (ticket.id.toString() === searchQuery);
    return matchesStatus && matchesSearch;
  });

  renderTickets(filtered);
}

// Event Listeners for search & filter
statusFilter.addEventListener('change', applyFilters);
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

// Run initialization
document.addEventListener('DOMContentLoaded', initDashboard);
