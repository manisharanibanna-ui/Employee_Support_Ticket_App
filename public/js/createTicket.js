// Create Ticket JavaScript

let currentUser = null;

// DOM Elements
const createTicketForm = document.getElementById('createTicketForm');
const titleInput = document.getElementById('title');
const descriptionInput = document.getElementById('description');
const categorySelect = document.getElementById('category');
const prioritySelect = document.getElementById('priority');
const submitBtn = document.getElementById('submitBtn');
const alertBox = document.getElementById('alertBox');
const userNameEl = document.getElementById('userName');
const logoutBtn = document.getElementById('logoutBtn');
const titleCounter = document.getElementById('titleCounter');

/**
 * Check authentication on page load
 */
async function init() {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) {
      window.location.href = '/login.html';
      return;
    }

    const data = await res.json();
    currentUser = data.user;
    userNameEl.textContent = `${currentUser.name} (${currentUser.role})`;
  } catch (err) {
    window.location.href = '/login.html';
  }
}

/**
 * Title character counter
 */
titleInput.addEventListener('input', () => {
  const len = titleInput.value.length;
  titleCounter.textContent = `${len} / 200`;
  if (len >= 190) {
    titleCounter.style.color = '#ef4444';
  } else {
    titleCounter.style.color = '#94a3b8';
  }
});

function showAlert(message, type = 'danger') {
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = message;
  alertBox.style.display = 'block';
  alertBox.scrollIntoView({ behavior: 'smooth' });
}

function clearAlert() {
  alertBox.style.display = 'none';
  alertBox.textContent = '';
}

/**
 * Handle form submission
 */
createTicketForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const title = titleInput.value.trim();
  const description = descriptionInput.value.trim();
  const category = categorySelect.value;
  const priority = prioritySelect.value;

  // Client-side mandatory field validation
  if (!title) {
    showAlert('Title is mandatory. Please provide a brief summary of the issue.', 'danger');
    titleInput.focus();
    return;
  }

  if (!description) {
    showAlert('Description is mandatory. Please describe the problem in detail.', 'danger');
    descriptionInput.focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting Ticket...';

  try {
    const res = await fetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, category, priority })
    });

    const data = await res.json();

    if (!res.ok) {
      showAlert(data.error || 'Failed to submit ticket. Please check your inputs.', 'danger');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Ticket';
      return;
    }

    showAlert('Ticket submitted successfully! Redirecting to your dashboard...', 'success');
    setTimeout(() => {
      window.location.href = '/employee-dashboard.html';
    }, 1200);
  } catch (err) {
    showAlert('Network error: Unable to connect to server. Please try again.', 'danger');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit Ticket';
  }
});

/**
 * Logout
 */
logoutBtn.addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  } catch (err) {
    window.location.href = '/login.html';
  }
});

document.addEventListener('DOMContentLoaded', init);
