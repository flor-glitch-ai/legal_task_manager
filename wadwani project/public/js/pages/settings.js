import { api } from '../api.js';
import { esc, toast } from '../ui.js';

export async function renderSettingsPage(container, ctx) {
  const isAdmin = ctx.user.role_slug === 'admin';
  const canAnnounce = ['admin', 'managing_partner'].includes(ctx.user.role_slug);

  let settings = {};
  try {
    const res = await api('/api/settings');
    settings = res.settings || {};
  } catch {}

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Profile &amp; Account Settings</h1>
        <p class="page-sub">Manage your personal credentials, security settings, and firm-wide preferences.</p>
      </div>
    </div>

    <div class="cards-grid-2">
      <!-- Profile Form -->
      <div class="card">
        <div class="card-header"><h2 class="card-title">My Profile (${esc(ctx.user.role_name)})</h2></div>
        <div class="card-body">
          <form id="profile-form" class="form-stack">
            <div class="form-group">
              <label>Full Name *</label>
              <input type="text" name="full_name" required value="${esc(ctx.user.full_name)}" />
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>Work Email</label>
                <input type="email" value="${esc(ctx.user.email)}" readonly style="background:#F3F4F6;" />
              </div>
              <div class="form-group">
                <label>Phone</label>
                <input type="text" name="phone" value="${esc(ctx.user.phone || '')}" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>Title</label>
                <input type="text" name="title" value="${esc(ctx.user.title || '')}" />
              </div>
              <div class="form-group">
                <label>Practice Group</label>
                <input type="text" name="department" value="${esc(ctx.user.department || '')}" />
              </div>
            </div>
            <button type="submit" class="btn btn-primary">Save Profile</button>
          </form>
        </div>
      </div>

      <!-- Password Form -->
      <div class="card">
        <div class="card-header"><h2 class="card-title">Security &amp; Password</h2></div>
        <div class="card-body">
          <form id="password-form" class="form-stack">
            <div class="form-group">
              <label>Current Password *</label>
              <input type="password" name="current_password" required />
            </div>
            <div class="form-group">
              <label>New Password (min 8 characters) *</label>
              <input type="password" name="new_password" required minlength="8" />
            </div>
            <div class="form-group">
              <label>Confirm New Password *</label>
              <input type="password" name="confirm_password" required minlength="8" />
            </div>
            <button type="submit" class="btn btn-primary">Update Password</button>
          </form>
        </div>
      </div>

      ${isAdmin ? `
      <div class="card">
        <div class="card-header"><h2 class="card-title">System Configuration (Administrator)</h2></div>
        <div class="card-body">
          <form id="sys-settings-form" class="form-stack">
            <div class="form-group">
              <label>Law Firm Name</label>
              <input type="text" name="firm_name" value="${esc(settings.firm_name || 'Harbor & Stone LLP')}" />
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label>Storage Quota (GB)</label>
                <input type="number" name="storage_quota_gb" min="10" value="${esc(settings.storage_quota_gb || '200')}" />
              </div>
              <div class="form-group">
                <label>Default Timezone</label>
                <input type="text" name="default_timezone" value="${esc(settings.default_timezone || 'America/Los_Angeles')}" />
              </div>
            </div>
            <button type="submit" class="btn btn-primary">Save System Settings</button>
          </form>
        </div>
      </div>
      ` : ''}

      ${canAnnounce ? `
      <div class="card">
        <div class="card-header"><h2 class="card-title">Send Firm-Wide Announcement</h2></div>
        <div class="card-body">
          <form id="announce-form" class="form-stack">
            <div class="form-group">
              <label>Announcement Title *</label>
              <input type="text" name="title" required placeholder="e.g., Q4 Conflict Check Reminder" />
            </div>
            <div class="form-group">
              <label>Message *</label>
              <textarea name="message" rows="3" required placeholder="Broadcast an administrative alert to all active firm users..."></textarea>
            </div>
            <button type="submit" class="btn btn-primary">Broadcast Notification</button>
          </form>
        </div>
      </div>
      ` : ''}
    </div>
  `;

  document.getElementById('profile-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/auth/profile', {
        method: 'PUT',
        body: Object.fromEntries(new FormData(e.target).entries()),
      });
      ctx.setUser(res.user);
      toast('Profile updated', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  document.getElementById('password-form').onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    if (payload.new_password !== payload.confirm_password) {
      return toast('New passwords do not match.', 'error');
    }
    try {
      await api('/api/auth/password', { method: 'PUT', body: payload });
      e.target.reset();
      toast('Password updated successfully', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const sysForm = document.getElementById('sys-settings-form');
  if (sysForm) {
    sysForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/settings', {
          method: 'PUT',
          body: Object.fromEntries(new FormData(e.target).entries()),
        });
        toast('Firm settings saved', 'success');
        ctx.refreshShell();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }

  const annForm = document.getElementById('announce-form');
  if (annForm) {
    annForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/announcements', {
          method: 'POST',
          body: Object.fromEntries(new FormData(e.target).entries()),
        });
        e.target.reset();
        toast(`Announcement sent to ${res.recipients} active team members`, 'success');
        ctx.refreshShell();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }
}
