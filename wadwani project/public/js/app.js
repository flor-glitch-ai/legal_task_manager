import { api } from './api.js';
import { ICONS, esc, timeAgo, toast, closeModal, confirmAction } from './ui.js';
import { renderOverviewPage } from './pages/overview.js';
import { renderMattersPage, openMatterDetailModal } from './pages/matters.js';
import { renderDocumentsPage, openDocPreviewModal } from './pages/documents.js';
import { renderClientsPage, openClientProfileModal } from './pages/clients.js';
import { renderTasksPage } from './pages/tasks.js';
import { renderCalendarPage } from './pages/calendar.js';
import { renderTeamPage } from './pages/team.js';
import { renderReportsPage } from './pages/reports.js';
import { renderSettingsPage } from './pages/settings.js';

const PAGE_TITLES = {
  overview: 'Overview',
  matters: 'Cases / Matters',
  documents: 'Documents',
  clients: 'Clients',
  tasks: 'Tasks & Deadlines',
  calendar: 'Calendar',
  team: 'Legal Team',
  reports: 'Reports & Analytics',
  settings: 'Account Settings',
};

let currentUser = null;
let currentPage = 'overview';

// Inject static SVG icons into sidebar
document.querySelectorAll('[data-icon]').forEach((el) => {
  const key = el.dataset.icon;
  if (ICONS[key]) el.innerHTML = ICONS[key];
});

function setUser(user) {
  currentUser = user;
  if (!user) return;
  document.getElementById('sidebar-avatar').textContent = user.avatar_initials;
  document.getElementById('topbar-avatar').textContent = user.avatar_initials;
  document.getElementById('sidebar-user-name').textContent = user.full_name;
  document.getElementById('sidebar-user-role').textContent = user.role_name;

  // Hide Reports nav for Legal Assistant / Staff
  const reportsNav = document.getElementById('nav-item-reports');
  if (reportsNav) {
    reportsNav.classList.toggle('hidden', user.role_slug === 'staff');
  }
}

function applyDashboardShell(dash) {
  if (!dash) return;
  if (dash.sidebar_counts) {
    document.getElementById('nav-badge-matters').textContent = dash.sidebar_counts.matters ?? 0;
    document.getElementById('nav-badge-documents').textContent = dash.sidebar_counts.documents ?? 0;
    document.getElementById('nav-badge-tasks').textContent = dash.sidebar_counts.tasks ?? 0;
  }
  if (dash.storage) {
    document.getElementById('storage-percent').textContent = `${dash.storage.percent}%`;
    document.getElementById('storage-fill').style.width = `${dash.storage.percent}%`;
    document.getElementById('storage-meta').textContent = `${dash.storage.used_gb} GB of ${dash.storage.quota_gb} GB used`;
  }
  if (dash.settings && dash.settings.firm_name) {
    document.getElementById('topbar-firm-name').textContent = dash.settings.firm_name;
  }
  updateNotifBadge(dash.unread_notifications ?? 0);
}

function updateNotifBadge(unread) {
  const badge = document.getElementById('notif-badge');
  if (unread > 0) {
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

async function refreshShell() {
  try {
    const dash = await api('/api/dashboard');
    applyDashboardShell(dash);
  } catch {}
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('open');
}

async function navigate(page) {
  if (!currentUser) return;
  if (!PAGE_TITLES[page]) page = 'overview';
  currentPage = page;
  if (window.location.hash !== `#${page}`) {
    history.replaceState(null, '', `#${page}`);
  }

  document.getElementById('topbar-page-title').textContent = PAGE_TITLES[page];
  document.querySelectorAll('.sidebar-nav .nav-item').forEach((a) => {
    a.classList.toggle('active', a.dataset.page === page);
  });
  closeMobileSidebar();

  const container = document.getElementById('page-content');
  container.innerHTML = '<div class="loading-state">Loading...</div>';

  const ctx = {
    user: currentUser,
    setUser,
    navigate,
    refreshShell,
    applyDashboardShell,
  };

  if (page === 'overview') return renderOverviewPage(container, ctx);
  if (page === 'matters') return renderMattersPage(container, ctx);
  if (page === 'documents') return renderDocumentsPage(container, ctx);
  if (page === 'clients') return renderClientsPage(container, ctx);
  if (page === 'tasks') return renderTasksPage(container, ctx);
  if (page === 'calendar') return renderCalendarPage(container, ctx);
  if (page === 'team') return renderTeamPage(container, ctx);
  if (page === 'reports') return renderReportsPage(container, ctx);
  if (page === 'settings') return renderSettingsPage(container, ctx);
}

function showLogin() {
  currentUser = null;
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('login-view').classList.remove('hidden');
}

async function showApp(user) {
  setUser(user);
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  await refreshShell();
  const initialPage = (window.location.hash || '#overview').replace('#', '') || 'overview';
  await navigate(initialPage);
}

// Login form & demo quick buttons
document.getElementById('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.classList.add('hidden');

  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    await showApp(res.user);
    toast(`Welcome back, ${res.user.full_name}`, 'success');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
};

document.querySelectorAll('.demo-btn').forEach((btn) => {
  btn.onclick = () => {
    document.getElementById('login-email').value = btn.dataset.email;
    document.getElementById('login-password').value = 'LawFirm2026!';
    document.getElementById('login-form').requestSubmit();
  };
});

// Sidebar navigation clicks
document.querySelectorAll('.sidebar-nav .nav-item').forEach((a) => {
  a.onclick = (e) => {
    e.preventDefault();
    navigate(a.dataset.page);
  };
});

document.getElementById('sidebar-user-btn').onclick = () => navigate('settings');
document.getElementById('topbar-profile-btn').onclick = () => navigate('settings');
document.getElementById('btn-account-settings').onclick = () => navigate('settings');

document.getElementById('btn-logout').onclick = async () => {
  const ok = await confirmAction('Sign Out', 'Are you sure you want to log out of your legal workspace?', 'Logout', false);
  if (!ok) return;
  await api('/api/auth/logout', { method: 'POST' });
  showLogin();
  toast('Signed out safely');
};

// Mobile sidebar controls
document.getElementById('hamburger-btn').onclick = () => {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-backdrop').classList.add('open');
};
document.getElementById('sidebar-close-btn').onclick = closeMobileSidebar;
document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;

// Modal close controls
document.getElementById('modal-close-btn').onclick = closeModal;
document.getElementById('modal-overlay').onclick = (e) => {
  if (e.target.id === 'modal-overlay') closeModal();
};

// Notification Center
const notifBtn = document.getElementById('notif-bell-btn');
const notifDropdown = document.getElementById('notif-dropdown');

async function loadNotifications() {
  try {
    const { notifications, unread } = await api('/api/notifications');
    updateNotifBadge(unread);
    const list = document.getElementById('notif-list');
    if (!notifications.length) {
      list.innerHTML = '<div class="empty-state" style="padding:24px;">No notifications yet.</div>';
      return;
    }
    list.innerHTML = notifications.map((n) => `
      <div class="notif-item ${n.is_read ? '' : 'unread'}" data-nid="${n.id}" data-mod="${esc(n.link_module || '')}">
        <div class="notif-item-title">
          <span>${esc(n.title)}</span>
          ${n.is_read ? '' : '<span class="notif-dot"></span>'}
        </div>
        <div class="notif-item-msg">${esc(n.message)}</div>
        <div class="notif-item-time">${timeAgo(n.created_at)}</div>
      </div>
    `).join('');

    list.querySelectorAll('.notif-item').forEach((item) => {
      item.onclick = async () => {
        await api(`/api/notifications/${item.dataset.nid}/read`, { method: 'PATCH' });
        notifDropdown.classList.add('hidden');
        await refreshShell();
        if (item.dataset.mod) navigate(item.dataset.mod);
      };
    });
  } catch {}
}

notifBtn.onclick = (e) => {
  e.stopPropagation();
  const wasHidden = notifDropdown.classList.contains('hidden');
  notifDropdown.classList.toggle('hidden');
  if (wasHidden) loadNotifications();
};

document.getElementById('mark-all-read-btn').onclick = async (e) => {
  e.stopPropagation();
  await api('/api/notifications/read-all', { method: 'POST' });
  await loadNotifications();
  toast('All notifications marked read');
};

// Global Search
const searchInput = document.getElementById('global-search-input');
const searchDropdown = document.getElementById('global-search-results');
let searchTimer;

searchInput.oninput = (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (!q) {
    searchDropdown.classList.add('hidden');
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const res = await api(`/api/search?q=${encodeURIComponent(q)}`);
      const total = res.matters.length + res.clients.length + res.documents.length;
      if (!total) {
        searchDropdown.innerHTML = '<div class="empty-state" style="padding:18px;">No matching matters, clients, or documents.</div>';
        searchDropdown.classList.remove('hidden');
        return;
      }

      let html = '';
      if (res.matters.length) {
        html += '<div class="search-group-title">Matters</div>';
        html += res.matters.map((m) => `
          <div class="search-result-item" data-s-matter="${m.id}">
            <strong>${esc(m.title)}</strong>
            <span>${esc(m.reference_number)} · ${esc(m.client_name)} · ${esc(m.status)}</span>
          </div>
        `).join('');
      }
      if (res.clients.length) {
        html += '<div class="search-group-title">Clients</div>';
        html += res.clients.map((c) => `
          <div class="search-result-item" data-s-client="${c.id}">
            <strong>${esc(c.name)}</strong>
            <span>${esc(c.email)} · ${esc(c.status)}</span>
          </div>
        `).join('');
      }
      if (res.documents.length) {
        html += '<div class="search-group-title">Documents</div>';
        html += res.documents.map((d) => `
          <div class="search-result-item" data-s-doc="${d.id}">
            <strong>${esc(d.title)}</strong>
            <span>${esc(d.category)} · ${esc(d.matter_title || 'General')}</span>
          </div>
        `).join('');
      }

      searchDropdown.innerHTML = html;
      searchDropdown.classList.remove('hidden');

      searchDropdown.querySelectorAll('[data-s-matter]').forEach((el) => {
        el.onclick = () => {
          searchDropdown.classList.add('hidden');
          openMatterDetailModal(Number(el.dataset.sMatter), currentUser, () => navigate(currentPage));
        };
      });
      searchDropdown.querySelectorAll('[data-s-client]').forEach((el) => {
        el.onclick = () => {
          searchDropdown.classList.add('hidden');
          openClientProfileModal(Number(el.dataset.sClient), { user: currentUser }, () => navigate(currentPage));
        };
      });
      searchDropdown.querySelectorAll('[data-s-doc]').forEach((el) => {
        el.onclick = async () => {
          searchDropdown.classList.add('hidden');
          const docsRes = await api('/api/documents');
          const doc = docsRes.documents.find((x) => x.id === Number(el.dataset.sDoc));
          if (doc) openDocPreviewModal(doc);
        };
      });
    } catch {}
  }, 200);
};

document.addEventListener('click', (e) => {
  if (!e.target.closest('.notif-wrap')) notifDropdown.classList.add('hidden');
  if (!e.target.closest('.global-search-wrap')) searchDropdown.classList.add('hidden');
});

window.addEventListener('hashchange', () => {
  if (!currentUser) return;
  const page = (window.location.hash || '#overview').replace('#', '');
  if (page !== currentPage) navigate(page);
});

window.addEventListener('lfms:unauthorized', showLogin);

// Bootstrap session
(async () => {
  try {
    const res = await api('/api/auth/me');
    await showApp(res.user);
  } catch {
    showLogin();
  }
})();
