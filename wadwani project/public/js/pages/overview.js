import { api } from '../api.js';
import { ICONS, esc, fmtDate, isUrgentDate, statusPill, greetingForNow, timeAgo, docTypeClass, toast, confirmAction } from '../ui.js';
import { openMatterFormModal, openMatterDetailModal } from './matters.js';
import { openUploadDocModal, openDocPreviewModal } from './documents.js';

export async function renderOverviewPage(container, ctx) {
  const tableState = {
    search: '',
    status: '',
    case_type: '',
    sort: 'updated_at',
    order: 'desc',
    page: 1,
    limit: 5,
  };

  async function loadOverview() {
    try {
      const dash = await api('/api/dashboard');
      ctx.applyDashboardShell(dash);

      const firstName = (ctx.user.full_name || 'Counsel').split(' ')[0];
      const { stats, recent_documents, recent_activity } = dash;

      container.innerHTML = `
        <div class="welcome-row">
          <div>
            <h1 class="welcome-title">${greetingForNow()}, ${esc(firstName)}</h1>
            <p class="welcome-sub">Here is what's happening across your firm today.</p>
          </div>
          <div class="header-actions">
            ${ctx.user.role_slug !== 'staff' ? `<button class="btn btn-primary" id="ov-new-matter">${ICONS.plus} New matter</button>` : ''}
          </div>
        </div>

        <section class="stats-grid" aria-label="Firm Statistics">
          <div class="stat-card" data-nav="matters">
            <div class="stat-top">
              <span class="stat-label">Active matters</span>
              <span class="stat-icon blue">${ICONS.matters}</span>
            </div>
            <div class="stat-value">${stats.active_matters}</div>
            <div class="stat-sub">Across ${stats.practice_areas} practice areas</div>
          </div>

          <div class="stat-card" data-nav="documents">
            <div class="stat-top">
              <span class="stat-label">Documents filed</span>
              <span class="stat-icon blue">${ICONS.documents}</span>
            </div>
            <div class="stat-value">${stats.documents_filed}</div>
            <div class="stat-sub">+${stats.documents_this_month} added this month</div>
          </div>

          <div class="stat-card" data-nav="tasks">
            <div class="stat-top">
              <span class="stat-label">Upcoming deadlines</span>
              <span class="stat-icon orange">${ICONS.clock}</span>
            </div>
            <div class="stat-value">${stats.upcoming_deadlines}</div>
            <div class="stat-sub">Next 14 days</div>
          </div>

          <div class="stat-card" data-nav="clients">
            <div class="stat-top">
              <span class="stat-label">Active clients</span>
              <span class="stat-icon green">${ICONS.clients}</span>
            </div>
            <div class="stat-value">${stats.active_clients}</div>
            <div class="stat-sub">${stats.clients_this_month} added this month</div>
          </div>
        </section>

        <section class="dashboard-grid">
          <!-- Left: Recent Matters Table -->
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Recent matters</h2>
              <button type="button" class="link-btn" id="ov-view-all-matters">View all matters &rarr;</button>
            </div>
            <div class="filter-bar">
              <input type="text" id="ov-m-search" class="filter-input" placeholder="Filter matters..." value="${esc(tableState.search)}" />
              <select id="ov-m-status" class="filter-select">
                <option value="">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Pending">Pending</option>
                <option value="In Review">In Review</option>
                <option value="On Hold">On Hold</option>
                <option value="Completed">Completed</option>
                <option value="Closed">Closed</option>
              </select>
              <select id="ov-m-type" class="filter-select">
                <option value="">All Types</option>
                <option value="Litigation">Litigation</option>
                <option value="Corporate">Corporate</option>
                <option value="Real Estate">Real Estate</option>
                <option value="Employment">Employment</option>
                <option value="IP & Patent">IP &amp; Patent</option>
                <option value="Advisory">Advisory</option>
              </select>
            </div>

            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="sortable" data-sort="title">Matter</th>
                    <th class="sortable" data-sort="reference_number">Reference</th>
                    <th class="sortable" data-sort="status">Status</th>
                    <th class="sortable" data-sort="next_hearing_date">Next Date</th>
                    <th class="sortable" data-sort="lead_lawyer_name">Assigned Lawyer</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody id="ov-matters-tbody">
                  <tr><td colspan="6" class="loading-state">Loading matters...</td></tr>
                </tbody>
              </table>
            </div>
            <div class="pagination-bar" id="ov-matters-pagination"></div>
          </div>

          <!-- Right Column: Recent Documents + Recent Activity -->
          <div class="dashboard-right">
            <div class="card">
              <div class="card-header">
                <h2 class="card-title">Recent documents</h2>
                <div style="display:flex;align-items:center;gap:12px;">
                  <button type="button" class="btn btn-secondary btn-sm" id="ov-upload-doc">${ICONS.upload} Upload</button>
                  <button type="button" class="link-btn" id="ov-view-all-docs">View all &rarr;</button>
                </div>
              </div>
              <div class="doc-list" id="ov-recent-docs">
                ${recent_documents.length ? recent_documents.map((d) => `
                  <div class="doc-row">
                    <div class="doc-icon-box ${docTypeClass(d.file_ext)}">${esc((d.file_ext || 'DOC').toUpperCase())}</div>
                    <div class="doc-meta">
                      <div class="doc-name">${esc(d.title)}</div>
                      <div class="doc-sub">${esc(d.matter_title || 'General')} &middot; ${fmtDate(d.created_at)}</div>
                    </div>
                    <div class="actions-cell">
                      <button class="icon-action-btn" title="View Document" data-doc-view="${d.id}">${ICONS.eye}</button>
                      <a class="icon-action-btn" title="Download Document" href="/api/documents/${d.id}/download">${ICONS.download}</a>
                    </div>
                  </div>
                `).join('') : '<div class="empty-state">No documents uploaded yet.</div>'}
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <h2 class="card-title">Recent activity</h2>
                <button type="button" class="link-btn" id="ov-view-all-activity">View all</button>
              </div>
              <div class="activity-list">
                ${recent_activity.length ? recent_activity.slice(0, 5).map((a) => `
                  <div class="activity-item">
                    <span class="activity-dot"></span>
                    <div>
                      <div class="activity-text">
                        <strong>${esc(a.user_name || 'System')}</strong> ${esc(a.action)}
                        ${a.entity_name ? `<strong>${esc(a.entity_name)}</strong>` : ''}
                      </div>
                      <div class="activity-time">${timeAgo(a.created_at)}</div>
                    </div>
                  </div>
                `).join('') : '<div class="empty-state">No activity recorded yet.</div>'}
              </div>
            </div>
          </div>
        </section>
      `;

      // Bind stat card clicks
      container.querySelectorAll('.stat-card[data-nav]').forEach((card) => {
        card.onclick = () => ctx.navigate(card.dataset.nav);
      });

      const newMatterBtn = document.getElementById('ov-new-matter');
      if (newMatterBtn) {
        newMatterBtn.onclick = () => openMatterFormModal({ onSaved: loadOverview });
      }
      document.getElementById('ov-view-all-matters').onclick = () => ctx.navigate('matters');
      document.getElementById('ov-view-all-docs').onclick = () => ctx.navigate('documents');
      document.getElementById('ov-view-all-activity').onclick = () => ctx.navigate('reports');
      document.getElementById('ov-upload-doc').onclick = () => openUploadDocModal({ onUploaded: loadOverview });

      container.querySelectorAll('[data-doc-view]').forEach((btn) => {
        btn.onclick = () => {
          const doc = recent_documents.find((d) => d.id === Number(btn.dataset.docView));
          if (doc) openDocPreviewModal(doc);
        };
      });

      // Bind table filters & sorting
      document.getElementById('ov-m-status').value = tableState.status;
      document.getElementById('ov-m-type').value = tableState.case_type;

      let debounce;
      document.getElementById('ov-m-search').oninput = (e) => {
        clearTimeout(debounce);
        debounce = setTimeout(() => { tableState.search = e.target.value; tableState.page = 1; loadRecentMattersTable(); }, 200);
      };
      document.getElementById('ov-m-status').onchange = (e) => { tableState.status = e.target.value; tableState.page = 1; loadRecentMattersTable(); };
      document.getElementById('ov-m-type').onchange = (e) => { tableState.case_type = e.target.value; tableState.page = 1; loadRecentMattersTable(); };

      container.querySelectorAll('th.sortable').forEach((th) => {
        th.onclick = () => {
          const col = th.dataset.sort;
          if (tableState.sort === col) tableState.order = tableState.order === 'asc' ? 'desc' : 'asc';
          else { tableState.sort = col; tableState.order = 'asc'; }
          loadRecentMattersTable();
        };
      });

      await loadRecentMattersTable();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function loadRecentMattersTable() {
    const params = new URLSearchParams({
      search: tableState.search,
      status: tableState.status,
      case_type: tableState.case_type,
      sort: tableState.sort,
      order: tableState.order,
      page: String(tableState.page),
      limit: String(tableState.limit),
    });

    try {
      const { matters, pagination } = await api(`/api/matters?${params.toString()}`);
      const tbody = document.getElementById('ov-matters-tbody');
      if (!tbody) return;

      if (!matters.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No matters match the current filter.</td></tr>';
      } else {
        tbody.innerHTML = matters.map((m) => `
          <tr>
            <td>
              <div class="matter-title-cell" data-view="${m.id}">${esc(m.title)}</div>
              <div class="matter-sub-cell">${esc(m.client_name)}</div>
            </td>
            <td><span class="ref-code">${esc(m.reference_number)}</span></td>
            <td>${statusPill(m.status)}</td>
            <td class="${isUrgentDate(m.next_hearing_date) && m.status === 'Active' ? 'date-urgent' : ''}">${fmtDate(m.next_hearing_date)}</td>
            <td>${esc(m.lead_lawyer_name || 'Unassigned')}</td>
            <td>
              <div class="actions-cell">
                <button class="icon-action-btn" title="View Details" data-view="${m.id}">${ICONS.eye}</button>
                <button class="icon-action-btn" title="Edit Matter" data-edit="${m.id}">${ICONS.edit}</button>
                ${ctx.user.role_slug !== 'staff' ? `<button class="icon-action-btn danger" title="Archive Matter" data-archive="${m.id}" data-title="${esc(m.title)}">${ICONS.archive}</button>` : ''}
              </div>
            </td>
          </tr>
        `).join('');

        tbody.querySelectorAll('[data-view]').forEach((el) => {
          el.onclick = () => openMatterDetailModal(Number(el.dataset.view), ctx.user, loadOverview);
        });
        tbody.querySelectorAll('[data-edit]').forEach((el) => {
          el.onclick = () => {
            const m = matters.find((x) => x.id === Number(el.dataset.edit));
            openMatterFormModal({ matter: m, onSaved: loadOverview });
          };
        });
        tbody.querySelectorAll('[data-archive]').forEach((el) => {
          el.onclick = async () => {
            const ok = await confirmAction('Archive Matter', `Archive "${el.dataset.title}"?`, 'Archive');
            if (!ok) return;
            await api(`/api/matters/${el.dataset.archive}/archive`, { method: 'POST' });
            toast('Matter archived', 'success');
            loadOverview();
          };
        });
      }

      const pag = document.getElementById('ov-matters-pagination');
      if (pag) {
        pag.innerHTML = `
          <span>Page ${pagination.page} of ${pagination.total_pages} (${pagination.total} matters)</span>
          <div class="pagination-btns">
            <button class="btn btn-secondary btn-sm" id="ov-prev" ${pagination.page <= 1 ? 'disabled' : ''}>Prev</button>
            <button class="btn btn-secondary btn-sm" id="ov-next" ${pagination.page >= pagination.total_pages ? 'disabled' : ''}>Next</button>
          </div>
        `;
        document.getElementById('ov-prev').onclick = () => { if (tableState.page > 1) { tableState.page--; loadRecentMattersTable(); } };
        document.getElementById('ov-next').onclick = () => { if (tableState.page < pagination.total_pages) { tableState.page++; loadRecentMattersTable(); } };
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  await loadOverview();
}
