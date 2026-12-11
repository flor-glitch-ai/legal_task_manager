import { api } from '../api.js';
import { ICONS, esc, fmtDate, statusPill, toast } from '../ui.js';

function renderBars(items, labelKey, countKey, color = '#1A2438') {
  if (!items.length) return '<div class="empty-state">No data available</div>';
  const max = Math.max(1, ...items.map((i) => Number(i[countKey] || 0)));
  return items.map((i) => {
    const val = Number(i[countKey] || 0);
    const pct = Math.round((val / max) * 100);
    return `
      <div class="bar-chart-row">
        <div class="bar-chart-label">
          <span>${esc(i[labelKey])}</span>
          <strong>${val}</strong>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
        </div>
      </div>
    `;
  }).join('');
}

export async function renderReportsPage(container, ctx) {
  if (!['admin', 'managing_partner', 'lawyer'].includes(ctx.user.role_slug)) {
    container.innerHTML = '<div class="card"><div class="empty-state">Reports &amp; Analytics are restricted to Lawyers, Managing Partners, and Administrators.</div></div>';
    return;
  }

  try {
    const data = await api('/api/reports');
    const { matters, clients, documents, lawyer_workload, upcoming_deadlines, upcoming_hearings } = data;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Reports &amp; Analytics</h1>
          <p class="page-sub">Real-time firm metrics across caseloads, practice areas, lawyer capacity, and filings.</p>
        </div>
      </div>

      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Total Matters Handled</span><span class="stat-icon blue">${ICONS.matters}</span></div>
          <div class="stat-value">${matters.total + matters.archived}</div>
          <div class="stat-sub">${matters.active} active · ${matters.archived} archived</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Completed &amp; Closed</span><span class="stat-icon green">${ICONS.tasks}</span></div>
          <div class="stat-value">${matters.completed}</div>
          <div class="stat-sub">Successfully resolved matters</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Active Clients</span><span class="stat-icon blue">${ICONS.clients}</span></div>
          <div class="stat-value">${clients.total}</div>
          <div class="stat-sub">${clients.by_type.map((c) => `${c.cnt} ${c.client_type}`).join(' · ')}</div>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">Documents Filed</span><span class="stat-icon orange">${ICONS.documents}</span></div>
          <div class="stat-value">${documents.total}</div>
          <div class="stat-sub">+${documents.this_month} uploaded this month</div>
        </div>
      </section>

      <div class="cards-grid-2" style="margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Matters by Practice Area</h2></div>
          <div class="card-body">${renderBars(matters.by_area, 'practice_area', 'cnt', '#1A2438')}</div>
        </div>
        <div class="card">
          <div class="card-header"><h2 class="card-title">Matters by Status</h2></div>
          <div class="card-body">${renderBars(matters.by_status, 'status', 'cnt', '#3B82F6')}</div>
        </div>
      </div>

      <div class="cards-grid-2" style="margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Lawyer Workload Distribution</h2></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Lawyer</th>
                  <th>Active Matters</th>
                  <th>Total Matters</th>
                  <th>Open Tasks</th>
                </tr>
              </thead>
              <tbody>
                ${lawyer_workload.map((w) => `
                  <tr>
                    <td>
                      <div style="font-weight:600;">${esc(w.full_name)}</div>
                      <div class="matter-sub-cell">${esc(w.title)}</div>
                    </td>
                    <td><strong>${w.active_matters}</strong></td>
                    <td>${w.total_matters}</td>
                    <td>${w.open_tasks}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Document Activity by Category</h2></div>
          <div class="card-body">${renderBars(documents.by_category, 'category', 'cnt', '#16A34A')}</div>
        </div>
      </div>

      <div class="cards-grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">Upcoming Statutory Deadlines</h2></div>
          <div class="doc-list">
            ${upcoming_deadlines.length ? upcoming_deadlines.map((d) => `
              <div class="doc-row">
                <div class="doc-meta">
                  <div class="doc-name">${esc(d.title)}</div>
                  <div class="doc-sub">${esc(d.matter_title)} (${esc(d.matter_ref)}) · ${esc(d.assignee_name || 'Unassigned')}</div>
                </div>
                <span class="status-pill status-upcoming">${fmtDate(d.due_date)}</span>
              </div>
            `).join('') : '<div class="empty-state">No upcoming deadlines.</div>'}
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Scheduled Court Hearings</h2></div>
          <div class="doc-list">
            ${upcoming_hearings.length ? upcoming_hearings.map((h) => `
              <div class="doc-row">
                <div class="doc-meta">
                  <div class="doc-name">${esc(h.title)}</div>
                  <div class="doc-sub">${esc(h.matter_title)} · ${esc(h.court_name)}</div>
                </div>
                ${statusPill(`${fmtDate(h.hearing_date)} ${h.hearing_time}`)}
              </div>
            `).join('') : '<div class="empty-state">No scheduled hearings.</div>'}
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    toast(err.message, 'error');
  }
}
