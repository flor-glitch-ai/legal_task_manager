import { api } from '../api.js';
import { ICONS, esc, fmtDate, isUrgentDate, statusPill, toast, openModal, closeModal, confirmAction } from '../ui.js';

export async function renderTasksPage(container, ctx) {
  let statusFilter = '';
  let priorityFilter = '';
  let searchFilter = '';

  const [{ matters }, { members }] = await Promise.all([
    api('/api/matters?limit=100'),
    api('/api/team'),
  ]);

  function openTaskModal() {
    openModal(
      'Create New Task',
      `
      <form id="task-form" class="form-stack">
        <div class="form-group">
          <label>Task Title *</label>
          <input type="text" name="title" required placeholder="e.g., Draft motion for summary judgment" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Related Matter</label>
            <select name="matter_id">
              <option value="">General Firm Task</option>
              ${matters.map((m) => `<option value="${m.id}">${esc(m.title)} (${esc(m.reference_number)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Assign To</label>
            <select name="assigned_to">
              ${members.map((u) => `<option value="${u.id}" ${u.id === ctx.user.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Due Date *</label>
            <input type="date" name="due_date" required value="${new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)}" />
          </div>
          <div class="form-group">
            <label>Priority</label>
            <select name="priority">
              <option value="Low">Low</option>
              <option value="Medium" selected>Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Description</label>
          <textarea name="description" rows="2"></textarea>
        </div>
        <div id="task-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="task-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Create Task</button>
        </div>
      </form>
      `
    );
    document.getElementById('task-cancel').onclick = closeModal;
    document.getElementById('task-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/tasks', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        toast('Task created', 'success');
        closeModal();
        loadTasks();
        ctx.refreshShell();
      } catch (err) {
        const box = document.getElementById('task-err');
        box.textContent = err.message;
        box.classList.remove('hidden');
      }
    };
  }

  function openDeadlineModal() {
    openModal(
      'Add Legal / Court Deadline',
      `
      <form id="deadline-form" class="form-stack">
        <div class="form-group">
          <label>Deadline Title *</label>
          <input type="text" name="title" required placeholder="e.g., Statutory Discovery Cutoff" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Matter *</label>
            <select name="matter_id" required>
              <option value="">Select a matter...</option>
              ${matters.map((m) => `<option value="${m.id}">${esc(m.title)} (${esc(m.reference_number)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Deadline Type</label>
            <select name="deadline_type">
              <option value="Court Deadline">Court Deadline</option>
              <option value="Filing Deadline">Filing Deadline</option>
              <option value="Closing Deadline">Closing Deadline</option>
              <option value="Statutory Deadline">Statutory Deadline</option>
              <option value="Contract Deadline">Contract Deadline</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Due Date *</label>
            <input type="date" name="due_date" required value="${new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)}" />
          </div>
          <div class="form-group">
            <label>Responsible Lawyer</label>
            <select name="assigned_to">
              ${members.map((u) => `<option value="${u.id}" ${u.id === ctx.user.id ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea name="notes" rows="2"></textarea>
        </div>
        <div id="dl-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="dl-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Add Deadline</button>
        </div>
      </form>
      `
    );
    document.getElementById('dl-cancel').onclick = closeModal;
    document.getElementById('deadline-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/deadlines', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        toast('Legal deadline added', 'success');
        closeModal();
        loadTasks();
        ctx.refreshShell();
      } catch (err) {
        const box = document.getElementById('dl-err');
        box.textContent = err.message;
        box.classList.remove('hidden');
      }
    };
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Tasks &amp; Deadlines</h1>
        <p class="page-sub">Track legal deliverables, court cutoffs, and approaching or overdue deadlines.</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="btn-new-deadline">${ICONS.plus} Add Deadline</button>
        <button class="btn btn-primary" id="btn-new-task">${ICONS.plus} New Task</button>
      </div>
    </div>

    <div class="dashboard-grid">
      <!-- Tasks Table -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Action Tasks</h2>
        </div>
        <div class="filter-bar">
          <input type="text" id="t-search" class="filter-input" placeholder="Search tasks..." />
          <select id="t-status" class="filter-select">
            <option value="">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
          <select id="t-priority" class="filter-select">
            <option value="">All Priorities</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:40px;">Done</th>
                <th>Task &amp; Matter</th>
                <th>Assignee</th>
                <th>Priority</th>
                <th>Due Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="tasks-tbody"></tbody>
          </table>
        </div>
      </div>

      <!-- Legal Deadlines Panel -->
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Statutory &amp; Court Deadlines</h2>
        </div>
        <div id="deadlines-list" class="doc-list"></div>
      </div>
    </div>
  `;

  async function loadTasks() {
    const params = new URLSearchParams({ status: statusFilter, priority: priorityFilter, search: searchFilter });
    try {
      const { tasks, deadlines } = await api(`/api/tasks?${params.toString()}`);
      const tbody = document.getElementById('tasks-tbody');

      if (!tasks.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No tasks match your filters.</td></tr>';
      } else {
        const todayStr = new Date().toISOString().slice(0, 10);
        tbody.innerHTML = tasks.map((t) => {
          const overdue = t.status !== 'Completed' && t.due_date < todayStr;
          const urgent = t.status !== 'Completed' && isUrgentDate(t.due_date);
          return `
            <tr>
              <td>
                <input type="checkbox" ${t.status === 'Completed' ? 'checked' : ''} data-toggle-task="${t.id}" style="width:16px;height:16px;cursor:pointer;" />
              </td>
              <td>
                <div style="font-weight:600;${t.status === 'Completed' ? 'text-decoration:line-through;color:var(--text-muted);' : ''}">${esc(t.title)}</div>
                <div class="matter-sub-cell">${esc(t.matter_title || 'General Firm Task')}</div>
              </td>
              <td>${esc(t.assignee_name || 'Unassigned')}</td>
              <td>${statusPill(t.priority)}</td>
              <td class="${overdue || urgent ? 'date-urgent' : ''}">
                ${fmtDate(t.due_date)}
                ${overdue ? '<span class="status-pill status-overdue" style="margin-left:6px;">Overdue</span>' : ''}
              </td>
              <td>${statusPill(t.status)}</td>
              <td>
                <button class="icon-action-btn danger" title="Delete Task" data-del-task="${t.id}" data-title="${esc(t.title)}">${ICONS.trash}</button>
              </td>
            </tr>
          `;
        }).join('');

        tbody.querySelectorAll('[data-toggle-task]').forEach((cb) => {
          cb.onchange = async () => {
            await api(`/api/tasks/${cb.dataset.toggleTask}/toggle`, { method: 'PATCH' });
            toast('Task status updated', 'success');
            loadTasks();
            ctx.refreshShell();
          };
        });

        tbody.querySelectorAll('[data-del-task]').forEach((btn) => {
          btn.onclick = async () => {
            const ok = await confirmAction('Delete Task', `Delete task "${btn.dataset.title}"?`, 'Delete');
            if (!ok) return;
            try {
              await api(`/api/tasks/${btn.dataset.delTask}`, { method: 'DELETE' });
              toast('Task deleted', 'success');
              loadTasks();
              ctx.refreshShell();
            } catch (err) {
              toast(err.message, 'error');
            }
          };
        });
      }

      const dlBox = document.getElementById('deadlines-list');
      const todayStr = new Date().toISOString().slice(0, 10);
      if (!deadlines.length) {
        dlBox.innerHTML = '<div class="empty-state">No deadlines recorded.</div>';
      } else {
        dlBox.innerHTML = deadlines.map((d) => {
          const overdue = d.status !== 'Completed' && d.due_date < todayStr;
          return `
            <div class="doc-row">
              <input type="checkbox" ${d.status === 'Completed' ? 'checked' : ''} data-toggle-dl="${d.id}" style="width:16px;height:16px;cursor:pointer;" />
              <div class="doc-meta">
                <div class="doc-name" style="${d.status === 'Completed' ? 'text-decoration:line-through;color:var(--text-muted);' : ''}">${esc(d.title)}</div>
                <div class="doc-sub">${esc(d.matter_title)} · ${esc(d.deadline_type)}</div>
                <div class="doc-sub ${overdue ? 'date-urgent' : ''}">Due ${fmtDate(d.due_date)} ${overdue ? '· OVERDUE' : ''}</div>
              </div>
              ${statusPill(overdue ? 'Overdue' : d.status)}
            </div>
          `;
        }).join('');

        dlBox.querySelectorAll('[data-toggle-dl]').forEach((cb) => {
          cb.onchange = async () => {
            await api(`/api/deadlines/${cb.dataset.toggleDl}/toggle`, { method: 'PATCH' });
            toast('Deadline updated', 'success');
            loadTasks();
            ctx.refreshShell();
          };
        });
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  let debounce;
  document.getElementById('t-search').oninput = (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { searchFilter = e.target.value; loadTasks(); }, 200);
  };
  document.getElementById('t-status').onchange = (e) => { statusFilter = e.target.value; loadTasks(); };
  document.getElementById('t-priority').onchange = (e) => { priorityFilter = e.target.value; loadTasks(); };
  document.getElementById('btn-new-task').onclick = openTaskModal;
  document.getElementById('btn-new-deadline').onclick = openDeadlineModal;

  await loadTasks();
}
