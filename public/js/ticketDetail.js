// Ticket Detail View JavaScript

let currentUser = null;
let currentTicket = null;

// Get ticket ID from URL
const urlParams = new URLSearchParams(window.location.search);
const ticketId = urlParams.get('id');

// DOM Elements
const userNameEl = document.getElementById('userName');
const backLinkEl = document.getElementById('backLink');
const logoutBtn = document.getElementById('logoutBtn');
const alertBox = document.getElementById('alertBox');
const detailContainer = document.getElementById('detailContainer');
const notFoundContainer = document.getElementById('notFoundContainer');

// Support Staff Status Control Elements
const staffStatusCard = document.getElementById('staffStatusCard');
const statusSelect = document.getElementById('statusSelect');
const updateStatusBtn = document.getElementById('updateStatusBtn');

// Ticket Display Elements
const ticketIdBadge = document.getElementById('ticketIdBadge');
const ticketCategoryBadge = document.getElementById('ticketCategoryBadge');
const ticketPriorityBadge = document.getElementById('ticketPriorityBadge');
const ticketStatusBadge = document.getElementById('ticketStatusBadge');
const ticketTitle = document.getElementById('ticketTitle');
const metaCreatedBy = document.getElementById('metaCreatedBy');
const metaCreatedDate = document.getElementById('metaCreatedDate');
const metaUpdatedDate = document.getElementById('metaUpdatedDate');
const ticketDescription = document.getElementById('ticketDescription');
const commentsList = document.getElementById('commentsList');
const commentsCount = document.getElementById('commentsCount');
const noCommentsMsg = document.getElementById('noCommentsMsg');

// Comment Form Elements
const commentForm = document.getElementById('commentForm');
const commentContent = document.getElementById('commentContent');
const submitCommentBtn = document.getElementById('submitCommentBtn');
const closedNotice = document.getElementById('closedNotice');

/**
 * Initialize page, verify authentication, and fetch ticket details
 */
async function init() {
  if (!ticketId) {
    showError('No ticket ID provided in URL.');
    showNotFound('Invalid Request', 'Please select a valid ticket from your dashboard.');
    return;
  }

  try {
    // 1. Check user authentication
    const authRes = await fetch('/api/auth/me');
    if (!authRes.ok) {
      window.location.href = '/login.html';
      return;
    }

    const authData = await authRes.json();
    currentUser = authData.user;
    userNameEl.textContent = `${currentUser.name} (${currentUser.role})`;

    // Configure back link based on user role
    if (currentUser.role === 'Support Staff') {
      backLinkEl.href = '/support-dashboard.html';
      backLinkEl.textContent = '← Back to Staff Dashboard';
    } else {
      backLinkEl.href = '/employee-dashboard.html';
      backLinkEl.textContent = '← Back to My Tickets';
    }

    // 2. Fetch ticket details
    await fetchTicketDetails();
  } catch (err) {
    showError('Network error initializing page. Please refresh.');
  }
}

/**
 * Fetch ticket details from /api/tickets/:id
 */
async function fetchTicketDetails() {
  try {
    const res = await fetch(`/api/tickets/${ticketId}`);
    const data = await res.json();

    if (res.status === 403) {
      // Scope Isolation Enforcement (Employee attempting to view other's ticket)
      showNotFound('Access Denied (Scope Isolation)', data.error || 'Employees can only view their own tickets.');
      return;
    }

    if (res.status === 404) {
      showNotFound('Ticket Not Found', `Ticket #${ticketId} does not exist in the system.`);
      return;
    }

    if (!res.ok) {
      showError(data.error || 'Failed to retrieve ticket details.');
      return;
    }

    currentTicket = data.ticket;
    renderTicket(data.ticket);
    renderComments(data.comments || []);
  } catch (err) {
    showError('Failed to load ticket details: ' + err.message);
  }
}

/**
 * Render ticket details in UI
 */
function renderTicket(ticket) {
  detailContainer.style.display = 'block';
  notFoundContainer.style.display = 'none';

  ticketIdBadge.textContent = `#${ticket.id}`;
  ticketTitle.textContent = ticket.title;

  // Category
  ticketCategoryBadge.textContent = ticket.category;

  // Priority badge
  ticketPriorityBadge.textContent = ticket.priority;
  ticketPriorityBadge.className = `badge badge-priority-${ticket.priority}`;

  // Status badge
  const statusClass = ticket.status.replace(/\s+/g, '');
  ticketStatusBadge.textContent = ticket.status;
  ticketStatusBadge.className = `badge badge-status-${statusClass}`;

  // Metadata
  metaCreatedBy.textContent = `${ticket.created_by_name} (${ticket.created_by_email || 'Author'})`;
  metaCreatedDate.textContent = formatDateTime(ticket.created_date);
  metaUpdatedDate.textContent = formatDateTime(ticket.last_updated_date);

  // Description
  ticketDescription.textContent = ticket.description;

  // Support Staff Status Controls visibility
  if (currentUser && currentUser.role === 'Support Staff') {
    staffStatusCard.style.display = 'block';
    statusSelect.value = ticket.status;
  } else {
    staffStatusCard.style.display = 'none';
  }

  // Closed ticket notice
  if (ticket.status === 'Closed') {
    closedNotice.style.display = 'block';
  } else {
    closedNotice.style.display = 'none';
  }
}

/**
 * Render comment history
 */
function renderComments(comments) {
  commentsCount.textContent = `(${comments.length})`;
  commentsList.innerHTML = '';

  if (!comments || comments.length === 0) {
    noCommentsMsg.style.display = 'block';
    return;
  }

  noCommentsMsg.style.display = 'none';

  comments.forEach(comment => {
    const card = document.createElement('div');
    card.className = 'comment-card';

    const roleBadgeClass = comment.author_role === 'Support Staff' ? 'badge-priority-Medium' : 'badge-status-Open';

    card.innerHTML = `
      <div class="comment-header">
        <div class="comment-author-info">
          <span class="comment-author">${escapeHtml(comment.author_name)}</span>
          <span class="badge ${roleBadgeClass}" style="font-size: 0.7rem; padding: 0.15rem 0.45rem;">
            ${comment.author_role}
          </span>
        </div>
        <span class="comment-time">${formatDateTime(comment.created_date)}</span>
      </div>
      <div class="comment-body">${escapeHtml(comment.content)}</div>
    `;

    commentsList.appendChild(card);
  });
}

function showNotFound(title, message) {
  detailContainer.style.display = 'none';
  notFoundContainer.style.display = 'block';
  document.getElementById('notFoundTitle').textContent = title;
  document.getElementById('notFoundMessage').textContent = message;
}

function showError(msg) {
  alertBox.className = 'alert alert-danger';
  alertBox.textContent = msg;
  alertBox.style.display = 'block';
}

function formatDateTime(dateStr) {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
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

// Status Update Handler (Support Staff Only)
if (updateStatusBtn) {
  updateStatusBtn.addEventListener('click', async () => {
    const newStatus = statusSelect.value;
    updateStatusBtn.disabled = true;
    updateStatusBtn.textContent = 'Updating...';

    try {
      const res = await fetch(`/api/tickets/${ticketId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });

      const data = await res.json();

      if (!res.ok) {
        showError(data.error || 'Failed to update ticket status.');
        updateStatusBtn.disabled = false;
        updateStatusBtn.textContent = 'Update Status';
        return;
      }

      // Update badge
      const statusClass = newStatus.replace(/\s+/g, '');
      ticketStatusBadge.textContent = newStatus;
      ticketStatusBadge.className = `badge badge-status-${statusClass}`;

      // Toggle closed notice
      if (newStatus === 'Closed') {
        closedNotice.style.display = 'block';
      } else {
        closedNotice.style.display = 'none';
      }

      // Update last updated date
      metaUpdatedDate.textContent = formatDateTime(new Date().toISOString());

      // Show temporary success banner
      alertBox.className = 'alert alert-success';
      alertBox.textContent = `Status successfully changed to "${newStatus}".`;
      alertBox.style.display = 'block';
      setTimeout(() => {
        alertBox.style.display = 'none';
      }, 3500);

      updateStatusBtn.disabled = false;
      updateStatusBtn.textContent = 'Update Status';
    } catch (err) {
      showError('Network error updating status. Please try again.');
      updateStatusBtn.disabled = false;
      updateStatusBtn.textContent = 'Update Status';
    }
  });
}

// Comment Submission Handler (SPEC.md Scenario 7)
if (commentForm) {
  commentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = commentContent.value.trim();

    if (!content) {
      showError('Please write a comment before submitting.');
      commentContent.focus();
      return;
    }

    submitCommentBtn.disabled = true;
    submitCommentBtn.textContent = 'Posting...';

    try {
      const res = await fetch(`/api/tickets/${ticketId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
      });

      const data = await res.json();

      if (!res.ok) {
        showError(data.error || 'Failed to post comment.');
        submitCommentBtn.disabled = false;
        submitCommentBtn.textContent = 'Post Comment';
        return;
      }

      // Clear input
      commentContent.value = '';

      // Append comment to UI
      const newComment = data.comment;
      const card = document.createElement('div');
      card.className = 'comment-card';
      const roleBadgeClass = newComment.author_role === 'Support Staff' ? 'badge-priority-Medium' : 'badge-status-Open';

      card.innerHTML = `
        <div class="comment-header">
          <div class="comment-author-info">
            <span class="comment-author">${escapeHtml(newComment.author_name)}</span>
            <span class="badge ${roleBadgeClass}" style="font-size: 0.7rem; padding: 0.15rem 0.45rem;">
              ${newComment.author_role}
            </span>
          </div>
          <span class="comment-time">${formatDateTime(newComment.created_date)}</span>
        </div>
        <div class="comment-body">${escapeHtml(newComment.content)}</div>
      `;

      commentsList.appendChild(card);
      noCommentsMsg.style.display = 'none';

      // Update counter
      const currentCount = commentsList.children.length;
      commentsCount.textContent = `(${currentCount})`;

      // Refresh last updated date
      metaUpdatedDate.textContent = formatDateTime(new Date().toISOString());

      submitCommentBtn.disabled = false;
      submitCommentBtn.textContent = 'Post Comment';
    } catch (err) {
      showError('Network error posting comment. Please try again.');
      submitCommentBtn.disabled = false;
      submitCommentBtn.textContent = 'Post Comment';
    }
  });
}

// Logout handler
logoutBtn.addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  } catch (err) {
    window.location.href = '/login.html';
  }
});

document.addEventListener('DOMContentLoaded', init);
