import { api } from '../api.js';
import { ICONS, esc, fmtDate, statusPill, toast, openModal, closeModal, confirmAction } from '../ui.js';

const CLIENT_TYPES = ['Corporate', 'Individual', 'Government', 'Non-Profit'];
const CLIENT_STATUSES = ['Active', 'Inactive', 'Prospect'];

async function openClientFormModal({ client = null, onSaved = null } = {}) {
  const isEdit = Boolean(client);
  openModal(
    isEdit ? `Edit Client — ${client.name}` : 'Register New Client',
    `
    <form id="client-form" class="form-stack">
      <div class="form-grid-2">
        <div class="form-group">
          <label>Client Display Name *</label>
          <input type="text" name="name" required value="${esc(client?.name || '')}" placeholder="e.g., Anderson Holdings" />
        </div>
        <div class="form-group">
          <label>Legal Entity / Company Name</label>
          <input type="text" name="company_name" value="${esc(client?.company_name || '')}" placeholder="e.g., Anderson Holdings Inc." />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Client Type</label>
          <select name="client_type">
            ${CLIENT_TYPES.map((t) => `<option value="${t}" ${client?.client_type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Status</label>
          <select name="status">
            ${CLIENT_STATUSES.map((s) => `<option value="${s}" ${(client?.status || 'Active') === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Email Address *</label>
          <input type="email" name="email" required value="${esc(client?.email || '')}" placeholder="legal@company.com" />
        </div>
        <div class="form-group">
          <label>Phone Number</label>
          <input type="text" name="phone" value="${esc(client?.phone || '')}" placeholder="+1 (415) 555-0199" />
        </div>
      </div>
      <div class="form-grid-2">
        <div class="form-group">
          <label>Primary Contact Person</label>
          <input type="text" name="primary_contact" value="${esc(client?.primary_contact || '')}" placeholder="e.g., David Anderson (GC)" />
        </div>
        <div class="form-group">
          <label>Tax ID / Reference</label>
          <input type="text" name="tax_id" value="${esc(client?.tax_id || '')}" placeholder="e.g., EIN 94-3829102" />
        </div>
      </div>
      <div class="form-group">
        <label>Address</label>
        <input type="text" name="address" value="${esc(client?.address || '')}" placeholder="Street, Suite, City, State" />
      </div>
      <div class="form-group">
        <label>Client Notes</label>
        <textarea name="notes" rows="2">${esc(client?.notes || '')}</textarea>
      </div>
      <div id="client-form-err" class="alert-error hidden"></div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="client-cancel-btn">Cancel</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Save Client' : 'Register Client'}</button>
      </div>
    </form>
    `,
    'lg'
  );

  document.getElementById('client-cancel-btn').onclick = closeModal;
  document.getElementById('client-form').onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      if (isEdit) {
        await api(`/api/clients/${client.id}`, { method: 'PUT', body: payload });
        toast('Client updated', 'success');
      } else {
        await api('/api/clients', { method: 'POST', body: payload });
        toast('New client registered', 'success');
      }
      closeModal();
      if (onSaved) onSaved();
    } catch (err) {
      const box = document.getElementById('client-form-err');
      box.textContent = err.message;
      box.classList.remove('hidden');
    }
  };
}

export async function openClientProfileModal(clientId, ctx, onChanged) {
  try {
    const { client, matters, documents } = await api(`/api/clients/${clientId}`);
    openModal(
      `Client Profile — ${client.name}`,
      `
      <div class="form-stack">
        <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;border-bottom:1px solid var(--border-subtle);">
          <div style="display:flex;gap:8px;align-items:center;">
            ${statusPill(client.status)}
            <span class="status-pill status-medium">${esc(client.client_type)}</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="cp-edit-btn">${ICONS.edit} Edit Client</button>
        </div>

        <div class="kv-grid">
          <div class="kv-item"><label>Company / Legal Name</label><div>${esc(client.company_name || client.name)}</div></div>
          <div class="kv-item"><label>Primary Contact</label><div>${esc(client.primary_contact || '—')}</div></div>
          <div class="kv-item"><label>Email</label><div>${esc(client.email)}</div></div>
          <div class="kv-item"><label>Phone</label><div>${esc(client.phone || '—')}</div></div>
          <div class="kv-item"><label>Address</label><div>${esc(client.address || '—')}</div></div>
          <div class="kv-item"><label>Tax ID</label><div>${esc(client.tax_id || '—')}</div></div>
        </div>

        ${client.notes ? `<div class="kv-item"><label>Notes</label><div style="font-weight:400;color:var(--text-secondary);">${esc(client.notes)}</div></div>` : ''}

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Connected Legal Matters (${matters.length})</strong>
          ${matters.length ? matters.map((m) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border-subtle);">
              <div>
                <div style="font-weight:600;">${esc(m.title)} <span class="ref-code">(${esc(m.reference_number)})</span></div>
                <div class="matter-sub-cell">${esc(m.practice_area)} · Lead: ${esc(m.lead_lawyer_name || 'Unassigned')}</div>
              </div>
              ${statusPill(m.status)}
            </div>
          `).join('') : '<div class="matter-sub-cell">No matters connected to this client yet.</div>'}
        </div>

        <div style="border-top:1px solid var(--border-subtle);padding-top:12px;">
          <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Client Documents (${documents.length})</strong>
          ${documents.length ? documents.map((d) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-subtle);">
              <div>
                <div style="font-weight:600;font-size:13px;">${esc(d.title)}</div>
                <div class="matter-sub-cell">${esc(d.category)} · ${fmtDate(d.created_at)}</div>
              </div>
              <a class="btn btn-secondary btn-sm" href="/api/documents/${d.id}/download">Download</a>
            </div>
          `).join('') : '<div class="matter-sub-cell">No documents linked to this client.</div>'}
        </div>
      </div>
      `,
      'lg'
    );

    document.getElementById('cp-edit-btn').onclick = () => {
      closeModal();
      openClientFormModal({ client, onSaved: onChanged });
    };
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function renderClientsPage(container, ctx) {
  let search = '';
  let status = '';
  let clientType = '';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Clients</h1>
        <p class="page-sub">Maintain client profiles, contact records, and connected legal matters.</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" id="clients-new-btn">${ICONS.plus} Register Client</button>
      </div>
    </div>

    <div class="card">
      <div class="filter-bar">
        <input type="text" id="c-search" class="filter-input" placeholder="Search client name, company, email, or primary contact..." />
        <select id="c-status" class="filter-select">
          <option value="">All Statuses</option>
          ${CLIENT_STATUSES.map((s) => `<option value="${s}">${s}</option>`).join('')}
        </select>
        <select id="c-type" class="filter-select">
          <option value="">All Client Types</option>
          ${CLIENT_TYPES.map((t) => `<option value="${t}">${t}</option>`).join('')}
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Client Name</th>
              <th>Type</th>
              <th>Primary Contact</th>
              <th>Email &amp; Phone</th>
              <th>Matters</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="clients-tbody">
            <tr><td colspan="7" class="loading-state">Loading clients...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  async function loadClients() {
    const params = new URLSearchParams({ search, status, client_type: clientType });
    try {
      const { clients } = await api(`/api/clients?${params.toString()}`);
      const tbody = document.getElementById('clients-tbody');
      if (!clients.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No clients found.</td></tr>';
        return;
      }

      tbody.innerHTML = clients.map((c) => `
        <tr>
          <td>
            <div class="matter-title-cell" data-view="${c.id}">${esc(c.name)}</div>
            <div class="matter-sub-cell">${esc(c.company_name || '')}</div>
          </td>
          <td>${esc(c.client_type)}</td>
          <td>${esc(c.primary_contact || '—')}</td>
          <td>
            <div>${esc(c.email)}</div>
            <div class="matter-sub-cell">${esc(c.phone || '')}</div>
          </td>
          <td><strong>${c.matter_count}</strong> matters · ${c.document_count} docs</td>
          <td>${statusPill(c.status)}</td>
          <td>
            <div class="actions-cell">
              <button class="icon-action-btn" title="View Client Profile" data-view="${c.id}">${ICONS.eye}</button>
              <button class="icon-action-btn" title="Edit Client" data-edit="${c.id}">${ICONS.edit}</button>
              ${['admin', 'managing_partner'].includes(ctx.user.role_slug) && c.status !== 'Inactive'
                ? `<button class="icon-action-btn danger" title="Deactivate Client" data-deact="${c.id}" data-name="${esc(c.name)}">${ICONS.archive}</button>`
                : ''}
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-view]').forEach((el) => {
        el.onclick = () => openClientProfileModal(Number(el.dataset.view), ctx, () => { loadClients(); ctx.refreshShell(); });
      });
      tbody.querySelectorAll('[data-edit]').forEach((el) => {
        el.onclick = () => {
          const c = clients.find((x) => x.id === Number(el.dataset.edit));
          openClientFormModal({ client: c, onSaved: () => { loadClients(); ctx.refreshShell(); } });
        };
      });
      tbody.querySelectorAll('[data-deact]').forEach((el) => {
        el.onclick = async () => {
          const ok = await confirmAction('Deactivate Client', `Mark "${el.dataset.name}" as Inactive?`, 'Deactivate');
          if (!ok) return;
          await api(`/api/clients/${el.dataset.deact}`, { method: 'DELETE' });
          toast('Client deactivated', 'success');
          loadClients();
          ctx.refreshShell();
        };
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  let debounce;
  document.getElementById('c-search').oninput = (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { search = e.target.value; loadClients(); }, 200);
  };
  document.getElementById('c-status').onchange = (e) => { status = e.target.value; loadClients(); };
  document.getElementById('c-type').onchange = (e) => { clientType = e.target.value; loadClients(); };
  document.getElementById('clients-new-btn').onclick = () => openClientFormModal({ onSaved: () => { loadClients(); ctx.refreshShell(); } });

  await loadClients();
}
