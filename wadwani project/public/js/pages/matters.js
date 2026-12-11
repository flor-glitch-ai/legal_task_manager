import { api } from '../api.js';
import { ICONS, esc, fmtDate, isUrgentDate, statusPill, toast, openModal, closeModal, confirmAction, timeAgo } from '../ui.js';

const MATTER_STATUSES = ['Active', 'Pending', 'In Review', 'On Hold', 'Completed', 'Closed'];
const CASE_TYPES = ['Litigation', 'Corporate', 'Real Estate', 'Employment', 'IP & Patent', 'Advisory'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export async function openMatterFormModal({ matter = null, onSaved = null } = {}) {
  try {
    const [{ clients }, { members }] = await Promise.all([api('/api/clients'), api('/api/team')]);
    const lawyers = members.filter((m) => m.status === 'Active');
    const isEdit = Boolean(matter);

    openModal(
      isEdit ? `Edit Matter — ${matter.reference_number}` : 'Open New Legal Matter',
      `
      <form id="matter-form" class="form-stack">
        <div class="form-grid-2">
          <div class="form-group">
            <label>Matter Title *</label>
            <input type="text" name="title" required value="${esc(matter?.title || '')}" placeholder="e.g., Anderson v. Northstar" />
          </div>
          <div class="form-group">
            <label>Reference Number ${isEdit ? '' : '(auto if blank)'}</label>
            <input type="text" name="reference_number" ${isEdit ? 'readonly' : ''} value="${esc(matter?.reference_number || '')}" placeholder="e.g., LIT-2026-045" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Client *</label>
            <select name="client_id" required>
              <option value="">Select a client...</option>
              ${clients.map((c) => `<option value="${c.id}" ${Number(matter?.client_id) === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Assigned Lead Lawyer</label>
            <select name="lead_lawyer_id">
              ${lawyers.map((u) => `<option value="${u.id}" ${Number(matter?.lead_lawyer_id) === u.id ? 'selected' : ''}>${esc(u.full_name)} (${esc(u.role_name)})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Practice Area *</label>
            <input type="text" name="practice_area" required value="${esc(matter?.practice_area || 'Commercial Litigation')}" placeholder="e.g., Commercial Litigation" />
          </div>
          <div class="form-group">
            <label>Case Type *</label>
            <select name="case_type" required>
              ${CASE_TYPES.map((t) => `<option value="${t}" ${matter?.case_type === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Status</label>
            <select name="status">
              ${MATTER_STATUSES.map((s) => `<option value="${s}" ${(matter?.status || 'Active') === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Priority</label>
            <select name="priority">
              ${PRIORITIES.map((p) => `<option value="${p}" ${(matter?.priority || 'Medium') === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Next Hearing / Deadline</label>
            <input type="date" name="next_hearing_date" value="${esc((matter?.next_hearing_date || '').slice(0, 10))}" />
          </div>
          <div class="form-group">
            <label>Court / Forum</label>
            <input type="text" name="court_name" value="${esc(matter?.court_name || '')}" placeholder="e.g., U.S. District Court, N.D. Cal." />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Presiding Judge / Examiner</label>
            <input type="text" name="judge_name" value="${esc(matter?.judge_name || '')}" placeholder="e.g., Hon. Patricia Vance" />
          </div>
          <div class="form-group">
            <label>Opposing Counsel</label>
            <input type="text" name="opposing_counsel" value="${esc(matter?.opposing_counsel || '')}" placeholder="e.g., Morrison & Foerster LLP" />
          </div>
        </div>
        <div class="form-group">
          <label>Case Description &amp; Summary</label>
          <textarea name="description" rows="3" placeholder="Brief summary of facts, scope, and objectives...">${esc(matter?.description || '')}</textarea>
        </div>
        <div id="matter-form-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="matter-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Create Matter'}</button>
        </div>
      </form>
      `,
      'lg'
    );

    document.getElementById('matter-cancel-btn').onclick = closeModal;
    document.getElementById('matter-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        if (isEdit) {
          await api(`/api/matters/${matter.id}`, { method: 'PUT', body: payload });
          toast('Matter updated successfully', 'success');
        } else {
          await api('/api/matters', { method: 'POST', body: payload });
          toast('New matter created', 'success');
        }
        closeModal();
        if (onSaved) onSaved();
      } catch (err) {
        const errBox = document.getElementById('matter-form-err');
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    };
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function openMatterDetailModal(matterId, currentUser, onChanged = null) {
  try {
    const data = await api(`/api/matters/${matterId}`);
    const { matter, assignments, documents, tasks, hearings, history } = data;
    const canAssign = ['admin', 'managing_partner'].includes(currentUser.role_slug);
    let teamMembers = [];
    if (canAssign) {
      const t = await api('/api/team');
      teamMembers = t.members.filter((m) => m.status === 'Active');
    }

    openModal(
      `${matter.title} (${matter.reference_number})`,
      `
      <div class="form-stack">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:12px;border-bottom:1px solid var(--border-subtle);">
          <div style="display:flex;gap:8px;align-items:center;">
            ${statusPill(matter.status)}
            ${statusPill(matter.priority)}
            <span class="ref-code">${esc(matter.practice_area)}</span>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="detail-edit-matter">${ICONS.edit} Edit</button>
            ${matter.status !== 'Archived' && currentUser.role_slug !== 'staff' ? `<button type="button" class="btn btn-danger btn-sm" id="detail-archive-matter">${ICONS.archive} Archive</button>` : ''}
          </div>
        </div>

        <div class="kv-grid">
          <div class="kv-item"><label>Client</label><div>${esc(matter.client_name)}</div></div>
          <div class="kv-item"><label>Lead Lawyer</label><div>${esc(matter.lead_lawyer_name || 'Unassigned')}</div></div>
          <div class="kv-item"><label>Court / Forum</label><div>${esc(matter.court_name || 'N/A')}</div></div>
          <div class="kv-item"><label>Presiding Judge</label><div>${esc(matter.judge_name || 'N/A')}</div></div>
          <div class="kv-item"><label>Opposing Counsel</label><div>${esc(matter.opposing_counsel || 'None')}</div></div>
          <div class="kv-item"><label>Next Hearing / Deadline</label><div>${fmtDate(matter.next_hearing_date)}</div></div>
        </div>

        ${matter.description ? `<div class="kv-item"><label>Matter Summary</label><div style="font-weight:400;color:var(--text-secondary);">${esc(matter.description)}</div></div>` : ''}

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="font-size:13.5px;">Assigned Legal Team (${assignments.length})</strong>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            ${assignments.map((a) => `<span class="status-pill status-medium">${esc(a.full_name)} · ${esc(a.role_in_matter)}</span>`).join('') || '<span class="matter-sub-cell">No team members assigned</span>'}
          </div>
          ${canAssign ? `
            <form id="assign-lawyer-form" style="display:flex;gap:8px;flex-wrap:wrap;">
              <select name="user_id" class="filter-select" required>
                <option value="">Assign lawyer/staff...</option>
                ${teamMembers.map((m) => `<option value="${m.id}">${esc(m.full_name)} (${esc(m.role_name)})</option>`).join('')}
              </select>
              <input type="text" name="role_in_matter" class="filter-input" value="Assigned Counsel" placeholder="Role in matter" style="max-width:170px;" />
              <button type="submit" class="btn btn-primary btn-sm">Assign</button>
            </form>
          ` : ''}
        </div>

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Documents (${documents.length})</strong>
          ${documents.length ? documents.map((d) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-subtle);">
              <div>
                <div style="font-weight:600;font-size:13px;">${esc(d.title)}</div>
                <div class="matter-sub-cell">${esc(d.category)} · Uploaded by ${esc(d.uploader_name)} on ${fmtDate(d.created_at)}</div>
              </div>
              <a class="btn btn-secondary btn-sm" href="/api/documents/${d.id}/download">Download</a>
            </div>
          `).join('') : '<div class="matter-sub-cell">No documents filed for this matter yet.</div>'}
        </div>

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Hearings (${hearings.length}) &amp; Tasks (${tasks.length})</strong>
          ${hearings.map((h) => `<div class="matter-sub-cell" style="margin-bottom:4px;">⚖️ <strong>${esc(h.title)}</strong> — ${fmtDate(h.hearing_date)} at ${esc(h.hearing_time)} (${esc(h.court_name)})</div>`).join('')}
          ${tasks.map((t) => `<div class="matter-sub-cell" style="margin-bottom:4px;">✓ <strong>${esc(t.title)}</strong> — Due ${fmtDate(t.due_date)} (${esc(t.status)})</div>`).join('')}
          ${!hearings.length && !tasks.length ? '<div class="matter-sub-cell">No scheduled hearings or tasks.</div>' : ''}
        </div>

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Matter Audit History</strong>
          ${history.length ? history.map((h) => `
            <div class="matter-sub-cell" style="margin-bottom:4px;">
              <strong>${esc(h.user_name || 'System')}</strong> ${esc(h.action)} ${h.details ? `(${esc(h.details)})` : ''} · ${timeAgo(h.created_at)}
            </div>
          `).join('') : '<div class="matter-sub-cell">No history entries yet.</div>'}
        </div>
      </div>
      `,
      'lg'
    );

    document.getElementById('detail-edit-matter').onclick = () => {
      closeModal();
      openMatterFormModal({ matter, onSaved: onChanged });
    };

    const archBtn = document.getElementById('detail-archive-matter');
    if (archBtn) {
      archBtn.onclick = async () => {
        const ok = await confirmAction('Archive Matter', `Archive "${matter.title}" (${matter.reference_number})? It will be moved out of active matters.`, 'Archive Matter');
        if (!ok) return;
        await api(`/api/matters/${matter.id}/archive`, { method: 'POST' });
        toast('Matter archived', 'success');
        closeModal();
        if (onChanged) onChanged();
      };
    }

    const assignForm = document.getElementById('assign-lawyer-form');
    if (assignForm) {
      assignForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api(`/api/matters/${matter.id}/assign`, { method: 'POST', body: Object.fromEntries(fd.entries()) });
          toast('Lawyer assigned to matter', 'success');
          openMatterDetailModal(matterId, currentUser, onChanged);
          if (onChanged) onChanged();
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function renderMattersPage(container, ctx) {
  const state = {
    search: '',
    status: '',
    case_type: '',
    sort: 'updated_at',
    order: 'desc',
    page: 1,
    limit: 10,
    include_archived: false,
  };

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Cases &amp; Matters</h1>
        <p class="page-sub">Manage active legal matters, court dockets, case statuses, and lawyer assignments.</p>
      </div>
      <div class="header-actions">
        ${ctx.user.role_slug !== 'staff' ? `<button class="btn btn-primary" id="matters-new-btn">${ICONS.plus} New Matter</button>` : ''}
      </div>
    </div>

    <div class="card">
      <div class="filter-bar">
        <input type="text" id="m-search" class="filter-input" placeholder="Search by matter name, reference #, client, or lawyer..." />
        <select id="m-status" class="filter-select">
          <option value="">All Statuses</option>
          ${MATTER_STATUSES.map((s) => `<option value="${s}">${s}</option>`).join('')}
          <option value="Archived">Archived</option>
        </select>
        <select id="m-type" class="filter-select">
          <option value="">All Case Types</option>
          ${CASE_TYPES.map((t) => `<option value="${t}">${t}</option>`).join('')}
        </select>
        <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-secondary);cursor:pointer;">
          <input type="checkbox" id="m-archived" /> Show Archived
        </label>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th class="sortable" data-sort="title">Matter Name ↕</th>
              <th class="sortable" data-sort="client_name">Client ↕</th>
              <th class="sortable" data-sort="reference_number">Reference # ↕</th>
              <th class="sortable" data-sort="status">Status ↕</th>
              <th class="sortable" data-sort="next_hearing_date">Next Hearing / Deadline ↕</th>
              <th class="sortable" data-sort="lead_lawyer_name">Assigned Lawyer ↕</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="matters-tbody">
            <tr><td colspan="7" class="loading-state">Loading matters...</td></tr>
          </tbody>
        </table>
      </div>
      <div class="pagination-bar" id="matters-pagination"></div>
    </div>
  `;

  async function loadTable() {
    const params = new URLSearchParams({
      search: state.search,
      status: state.status,
      case_type: state.case_type,
      sort: state.sort,
      order: state.order,
      page: String(state.page),
      limit: String(state.limit),
      include_archived: state.include_archived ? '1' : '0',
    });

    try {
      const { matters, pagination } = await api(`/api/matters?${params.toString()}`);
      const tbody = document.getElementById('matters-tbody');

      if (!matters.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No legal matters match your filters.</td></tr>';
      } else {
        tbody.innerHTML = matters.map((m) => `
          <tr>
            <td>
              <div class="matter-title-cell" data-view="${m.id}">${esc(m.title)}</div>
              <div class="matter-sub-cell">${esc(m.practice_area)} · ${esc(m.case_type)}</div>
            </td>
            <td>${esc(m.client_name)}</td>
            <td><span class="ref-code">${esc(m.reference_number)}</span></td>
            <td>${statusPill(m.status)}</td>
            <td class="${isUrgentDate(m.next_hearing_date) && m.status === 'Active' ? 'date-urgent' : ''}">${fmtDate(m.next_hearing_date)}</td>
            <td>${esc(m.lead_lawyer_name || 'Unassigned')}</td>
            <td>
              <div class="actions-cell">
                <button class="icon-action-btn" title="View Matter Details" data-view="${m.id}">${ICONS.eye}</button>
                <button class="icon-action-btn" title="Edit Matter" data-edit="${m.id}">${ICONS.edit}</button>
                ${m.status !== 'Archived' && ctx.user.role_slug !== 'staff' ? `<button class="icon-action-btn danger" title="Archive Matter" data-archive="${m.id}" data-title="${esc(m.title)}">${ICONS.archive}</button>` : ''}
              </div>
            </td>
          </tr>
        `).join('');

        tbody.querySelectorAll('[data-view]').forEach((el) => {
          el.onclick = () => openMatterDetailModal(Number(el.dataset.view), ctx.user, () => { loadTable(); ctx.refreshShell(); });
        });
        tbody.querySelectorAll('[data-edit]').forEach((el) => {
          el.onclick = () => {
            const m = matters.find((x) => x.id === Number(el.dataset.edit));
            openMatterFormModal({ matter: m, onSaved: () => { loadTable(); ctx.refreshShell(); } });
          };
        });
        tbody.querySelectorAll('[data-archive]').forEach((el) => {
          el.onclick = async () => {
            const ok = await confirmAction('Archive Matter', `Are you sure you want to archive "${el.dataset.title}"?`, 'Archive');
            if (!ok) return;
            try {
              await api(`/api/matters/${el.dataset.archive}/archive`, { method: 'POST' });
              toast('Matter archived', 'success');
              loadTable();
              ctx.refreshShell();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });
      }

      const pag = document.getElementById('matters-pagination');
      pag.innerHTML = `
        <span>Showing page ${pagination.page} of ${pagination.total_pages} (${pagination.total} total matters)</span>
        <div class="pagination-btns">
          <button class="btn btn-secondary btn-sm" id="m-prev" ${pagination.page <= 1 ? 'disabled' : ''}>Previous</button>
          <button class="btn btn-secondary btn-sm" id="m-next" ${pagination.page >= pagination.total_pages ? 'disabled' : ''}>Next</button>
        </div>
      `;
      document.getElementById('m-prev').onclick = () => { if (state.page > 1) { state.page--; loadTable(); } };
      document.getElementById('m-next').onclick = () => { if (state.page < pagination.total_pages) { state.page++; loadTable(); } };
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  let debounce;
  document.getElementById('m-search').oninput = (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { state.search = e.target.value; state.page = 1; loadTable(); }, 220);
  };
  document.getElementById('m-status').onchange = (e) => { state.status = e.target.value; state.page = 1; loadTable(); };
  document.getElementById('m-type').onchange = (e) => { state.case_type = e.target.value; state.page = 1; loadTable(); };
  document.getElementById('m-archived').onchange = (e) => { state.include_archived = e.target.checked; state.page = 1; loadTable(); };

  container.querySelectorAll('th.sortable').forEach((th) => {
    th.onclick = () => {
      const col = th.dataset.sort;
      if (state.sort === col) state.order = state.order === 'asc' ? 'desc' : 'asc';
      else { state.sort = col; state.order = 'asc'; }
      loadTable();
    };
  });

  const newBtn = document.getElementById('matters-new-btn');
  if (newBtn) {
    newBtn.onclick = () => openMatterFormModal({ onSaved: () => { loadTable(); ctx.refreshShell(); } });
  }

  await loadTable();
}
