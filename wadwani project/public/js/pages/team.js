import { api } from '../api.js';
import { ICONS, esc, statusPill, toast, openModal, closeModal } from '../ui.js';

export async function renderTeamPage(container, ctx) {
  const isAdmin = ctx.user.role_slug === 'admin';
  const canManage = ['admin', 'managing_partner'].includes(ctx.user.role_slug);

  const { roles } = await api('/api/roles');

  function openMemberModal(member = null) {
    const isEdit = Boolean(member);
    openModal(
      isEdit ? `Manage Account — ${member.full_name}` : 'Add Legal Team Member',
      `
      <form id="team-form" class="form-stack">
        ${!isEdit ? `
          <div class="form-grid-2">
            <div class="form-group">
              <label>Full Name *</label>
              <input type="text" name="full_name" required placeholder="e.g., Sophia Lin" />
            </div>
            <div class="form-group">
              <label>Work Email *</label>
              <input type="email" name="email" required placeholder="sophia.lin@harborstone.law" />
            </div>
          </div>
          <div class="form-group">
            <label>Initial Password *</label>
            <input type="password" name="password" required minlength="8" value="LawFirm2026!" />
          </div>
        ` : ''}
        <div class="form-grid-2">
          <div class="form-group">
            <label>Role &amp; Access Level</label>
            <select name="role_id" ${!isAdmin ? 'disabled' : ''}>
              ${roles.map((r) => `<option value="${r.id}" ${Number(member?.role_id) === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Title</label>
            <input type="text" name="title" required value="${esc(member?.title || 'Associate Counsel')}" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Department / Practice Group</label>
            <input type="text" name="department" value="${esc(member?.department || 'Commercial Litigation')}" />
          </div>
          ${isEdit && isAdmin ? `
            <div class="form-group">
              <label>Account Status</label>
              <select name="status">
                <option value="Active" ${member.status === 'Active' ? 'selected' : ''}>Active</option>
                <option value="Inactive" ${member.status === 'Inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          ` : `
            <div class="form-group">
              <label>Phone</label>
              <input type="text" name="phone" value="${esc(member?.phone || '')}" placeholder="+1 (415) 555-0190" />
            </div>
          `}
        </div>
        <div id="team-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="team-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Account'}</button>
        </div>
      </form>
      `
    );
    document.getElementById('team-cancel').onclick = closeModal;
    document.getElementById('team-form').onsubmit = async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (isEdit) {
          await api(`/api/team/${member.id}`, { method: 'PUT', body: payload });
          toast('Team member updated', 'success');
        } else {
          await api('/api/team', { method: 'POST', body: payload });
          toast('Team member added', 'success');
        }
        closeModal();
        loadTeam();
      } catch (err) {
        const box = document.getElementById('team-err');
        box.textContent = err.message;
        box.classList.remove('hidden');
      }
    };
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Legal Team &amp; Roles</h1>
        <p class="page-sub">View lawyer workloads, manage user roles, and govern workspace access.</p>
      </div>
      <div class="header-actions">
        ${isAdmin ? `<button class="btn btn-primary" id="team-add-btn">${ICONS.plus} Add Team Member</button>` : ''}
      </div>
    </div>

    <div id="team-grid" class="cards-grid-3" style="margin-bottom:24px;"></div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Role-Based Access Control Matrix</h2>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Permissions Scope</th>
            </tr>
          </thead>
          <tbody>
            ${roles.map((r) => `
              <tr>
                <td><strong>${esc(r.name)}</strong></td>
                <td>${esc(r.description)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  async function loadTeam() {
    try {
      const { members } = await api('/api/team');
      const grid = document.getElementById('team-grid');
      grid.innerHTML = members.map((m) => `
        <div class="team-card">
          <div class="team-card-top">
            <div class="avatar-circle ${m.role_slug === 'managing_partner' ? 'avatar-gold' : 'avatar-blue'}">${esc(m.avatar_initials)}</div>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:15px;">${esc(m.full_name)}</div>
              <div class="matter-sub-cell">${esc(m.title)}</div>
            </div>
            ${statusPill(m.status)}
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary);">
            <div><strong>Role:</strong> ${esc(m.role_name)}</div>
            <div><strong>Practice Group:</strong> ${esc(m.department || 'General')}</div>
            <div><strong>Email:</strong> ${esc(m.email)}</div>
          </div>
          <div class="team-stats">
            <div>
              <div class="matter-sub-cell">Active Matters</div>
              <strong style="font-size:18px;">${m.active_matters}</strong>
            </div>
            <div>
              <div class="matter-sub-cell">Open Tasks</div>
              <strong style="font-size:18px;">${m.open_tasks}</strong>
            </div>
          </div>
          ${canManage ? `<button class="btn btn-secondary btn-sm btn-full" data-edit-member="${m.id}">${ICONS.edit} Manage Role &amp; Info</button>` : ''}
        </div>
      `).join('');

      grid.querySelectorAll('[data-edit-member]').forEach((btn) => {
        btn.onclick = () => {
          const member = members.find((x) => x.id === Number(btn.dataset.editMember));
          if (member) openMemberModal(member);
        };
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const addBtn = document.getElementById('team-add-btn');
  if (addBtn) addBtn.onclick = () => openMemberModal(null);

  await loadTeam();
}
