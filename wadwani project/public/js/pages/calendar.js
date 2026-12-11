import { api } from '../api.js';
import { ICONS, esc, fmtDate, statusPill, toast, openModal, closeModal, confirmAction } from '../ui.js';

export async function renderCalendarPage(container, ctx) {
  let viewMode = 'month'; // 'month' | 'week' | 'day'
  let cursorDate = new Date();
  let allEvents = [];

  const [{ matters }, { clients }] = await Promise.all([
    api('/api/matters?limit=100'),
    api('/api/clients'),
  ]);

  function toYmd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function openHearingModal() {
    openModal(
      'Schedule Court Hearing',
      `
      <form id="hearing-form" class="form-stack">
        <div class="form-group">
          <label>Hearing Title *</label>
          <input type="text" name="title" required placeholder="e.g., Motion to Compel Oral Argument" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Matter *</label>
            <select name="matter_id" required>
              <option value="">Select matter...</option>
              ${matters.map((m) => `<option value="${m.id}">${esc(m.title)} (${esc(m.reference_number)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Court Name *</label>
            <input type="text" name="court_name" required placeholder="e.g., U.S. District Court, N.D. Cal." />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Courtroom</label>
            <input type="text" name="courtroom" placeholder="e.g., Courtroom 4, 17th Fl" />
          </div>
          <div class="form-group">
            <label>Presiding Judge</label>
            <input type="text" name="judge_name" placeholder="e.g., Hon. Patricia Vance" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Hearing Date *</label>
            <input type="date" name="hearing_date" required value="${toYmd(cursorDate)}" />
          </div>
          <div class="form-group">
            <label>Time</label>
            <input type="time" name="hearing_time" value="09:30" />
          </div>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea name="notes" rows="2"></textarea>
        </div>
        <div id="h-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="h-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Schedule Hearing</button>
        </div>
      </form>
      `
    );
    document.getElementById('h-cancel').onclick = closeModal;
    document.getElementById('hearing-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/hearings', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        toast('Court hearing scheduled', 'success');
        closeModal();
        loadCalendar();
        ctx.refreshShell();
      } catch (err) {
        const box = document.getElementById('h-err');
        box.textContent = err.message;
        box.classList.remove('hidden');
      }
    };
  }

  function openAppointmentModal() {
    openModal(
      'Schedule Appointment / Meeting',
      `
      <form id="appt-form" class="form-stack">
        <div class="form-group">
          <label>Appointment Title *</label>
          <input type="text" name="title" required placeholder="e.g., Client Strategy Consultation" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Type</label>
            <select name="appointment_type">
              <option value="Client Consultation">Client Consultation</option>
              <option value="Internal Meeting">Internal Meeting</option>
              <option value="Deposition">Deposition</option>
              <option value="Mediation">Mediation</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div class="form-group">
            <label>Location / Link</label>
            <input type="text" name="location" value="Conference Room A" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Client (Optional)</label>
            <select name="client_id">
              <option value="">None</option>
              ${clients.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Related Matter (Optional)</label>
            <select name="matter_id">
              <option value="">None</option>
              ${matters.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Date *</label>
            <input type="date" id="appt-date" required value="${toYmd(cursorDate)}" />
          </div>
          <div class="form-group">
            <label>Start Time *</label>
            <input type="time" id="appt-time" required value="10:00" />
          </div>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <textarea name="notes" rows="2"></textarea>
        </div>
        <div id="a-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="a-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Book Appointment</button>
        </div>
      </form>
      `
    );
    document.getElementById('a-cancel').onclick = closeModal;
    document.getElementById('appt-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.start_datetime = `${document.getElementById('appt-date').value} ${document.getElementById('appt-time').value}`;
      try {
        await api('/api/appointments', { method: 'POST', body: payload });
        toast('Appointment scheduled', 'success');
        closeModal();
        loadCalendar();
        ctx.refreshShell();
      } catch (err) {
        const box = document.getElementById('a-err');
        box.textContent = err.message;
        box.classList.remove('hidden');
      }
    };
  }

  function openEventDetail(ev) {
    openModal(
      ev.title,
      `
      <div class="form-stack">
        <div style="display:flex;gap:8px;align-items:center;">
          <span class="cal-event-chip ${ev.kind}" style="margin:0;">${esc(ev.kind.toUpperCase())}</span>
          ${statusPill(ev.status)}
        </div>
        <div class="kv-grid">
          <div class="kv-item"><label>Date &amp; Time</label><div>${fmtDate(ev.date)} at ${esc(ev.time)}</div></div>
          <div class="kv-item"><label>Location / Reference</label><div>${esc(ev.location || '—')}</div></div>
        </div>
        <div class="kv-item"><label>Details</label><div>${esc(ev.subtitle)}</div></div>
        ${ev.notes ? `<div class="kv-item"><label>Notes</label><div style="font-weight:400;color:var(--text-secondary);">${esc(ev.notes)}</div></div>` : ''}
        <div class="modal-footer">
          ${ev.kind === 'hearing' ? `<button type="button" class="btn btn-secondary btn-sm" id="ev-complete-h">Mark Completed</button>` : ''}
          ${ev.kind !== 'deadline' ? `<button type="button" class="btn btn-danger btn-sm" id="ev-del-btn">Remove</button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" id="ev-close">Close</button>
        </div>
      </div>
      `
    );
    document.getElementById('ev-close').onclick = closeModal;
    const compH = document.getElementById('ev-complete-h');
    if (compH) {
      compH.onclick = async () => {
        await api(`/api/hearings/${ev.raw_id}`, { method: 'PUT', body: { status: 'Completed' } });
        toast('Hearing marked completed', 'success');
        closeModal();
        loadCalendar();
      };
    }
    const delBtn = document.getElementById('ev-del-btn');
    if (delBtn) {
      delBtn.onclick = async () => {
        const ok = await confirmAction('Remove Event', `Remove "${ev.title}" from the calendar?`, 'Remove');
        if (!ok) return;
        const url = ev.kind === 'hearing' ? `/api/hearings/${ev.raw_id}` : `/api/appointments/${ev.raw_id}`;
        await api(url, { method: 'DELETE' });
        toast('Event removed', 'success');
        closeModal();
        loadCalendar();
      };
    }
  }

  function renderView() {
    const labelEl = document.getElementById('cal-period-label');
    const bodyEl = document.getElementById('cal-body');
    const todayYmd = toYmd(new Date());

    if (viewMode === 'month') {
      const yr = cursorDate.getFullYear();
      const mo = cursorDate.getMonth();
      labelEl.textContent = cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const firstDay = new Date(yr, mo, 1);
      const startOffset = firstDay.getDay();
      const startDate = new Date(yr, mo, 1 - startOffset);

      const cells = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const ymd = toYmd(d);
        const dayEvents = allEvents.filter((e) => e.date === ymd);
        cells.push(`
          <div class="cal-cell ${d.getMonth() !== mo ? 'other-month' : ''} ${ymd === todayYmd ? 'today' : ''}">
            <span class="cal-date-num">${d.getDate()}</span>
            ${dayEvents.map((e) => `<span class="cal-event-chip ${e.kind}" data-ev-id="${esc(e.id)}" title="${esc(e.title)}">${esc(e.time)} ${esc(e.title)}</span>`).join('')}
          </div>
        `);
      }

      bodyEl.innerHTML = `
        <div class="calendar-grid">
          ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="cal-day-header">${d}</div>`).join('')}
          ${cells.join('')}
        </div>
      `;
    } else if (viewMode === 'week') {
      const start = new Date(cursorDate);
      start.setDate(cursorDate.getDate() - cursorDate.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      labelEl.textContent = `${fmtDate(toYmd(start))} – ${fmtDate(toYmd(end))}`;

      const cols = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const ymd = toYmd(d);
        const dayEvents = allEvents.filter((e) => e.date === ymd);
        cols.push(`
          <div class="cal-cell ${ymd === todayYmd ? 'today' : ''}" style="min-height:260px;">
            <div style="font-weight:700;font-size:12px;margin-bottom:8px;">
              ${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
            </div>
            ${dayEvents.length ? dayEvents.map((e) => `
              <div class="cal-event-chip ${e.kind}" data-ev-id="${esc(e.id)}" style="white-space:normal;padding:6px 8px;margin-bottom:6px;">
                <div><strong>${esc(e.time)}</strong> · ${esc(e.title)}</div>
                <div style="font-size:10.5px;opacity:0.85;">${esc(e.subtitle)}</div>
              </div>
            `).join('') : '<div class="matter-sub-cell">No events</div>'}
          </div>
        `);
      }
      bodyEl.innerHTML = `<div class="calendar-grid">${cols.join('')}</div>`;
    } else {
      const ymd = toYmd(cursorDate);
      labelEl.textContent = cursorDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const dayEvents = allEvents.filter((e) => e.date === ymd);
      bodyEl.innerHTML = `
        <div class="card-body">
          ${dayEvents.length ? dayEvents.map((e) => `
            <div class="doc-row" style="cursor:pointer;" data-ev-id="${esc(e.id)}">
              <span class="cal-event-chip ${e.kind}" style="margin:0;min-width:92px;text-align:center;">${esc(e.kind.toUpperCase())}</span>
              <div class="doc-meta">
                <div class="doc-name">${esc(e.time)} — ${esc(e.title)}</div>
                <div class="doc-sub">${esc(e.subtitle)} · ${esc(e.location || '')}</div>
              </div>
              ${statusPill(e.status)}
            </div>
          `).join('') : '<div class="empty-state">No hearings, appointments, or deadlines scheduled for this day.</div>'}
        </div>
      `;
    }

    bodyEl.querySelectorAll('[data-ev-id]').forEach((el) => {
      el.onclick = () => {
        const ev = allEvents.find((x) => x.id === el.dataset.evId);
        if (ev) openEventDetail(ev);
      };
    });
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Legal Calendar</h1>
        <p class="page-sub">Court hearings, client consultations, internal meetings, and statutory deadlines.</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" id="cal-new-appt">${ICONS.plus} Book Appointment</button>
        <button class="btn btn-primary" id="cal-new-hearing">${ICONS.plus} Schedule Hearing</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header calendar-controls">
        <div style="display:flex;align-items:center;gap:8px;">
          <button class="btn btn-secondary btn-sm" id="cal-prev">&larr;</button>
          <button class="btn btn-secondary btn-sm" id="cal-today">Today</button>
          <button class="btn btn-secondary btn-sm" id="cal-next">&rarr;</button>
          <h2 class="card-title" id="cal-period-label" style="margin-left:8px;"></h2>
        </div>
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
          <div style="display:flex;gap:8px;font-size:11.5px;">
            <span class="cal-event-chip hearing" style="margin:0;">Court Hearing</span>
            <span class="cal-event-chip appointment" style="margin:0;">Appointment</span>
            <span class="cal-event-chip deadline" style="margin:0;">Deadline</span>
          </div>
          <div class="view-tabs">
            <button class="view-tab active" data-mode="month">Month</button>
            <button class="view-tab" data-mode="week">Week</button>
            <button class="view-tab" data-mode="day">Day</button>
          </div>
        </div>
      </div>
      <div id="cal-body"></div>
    </div>
  `;

  async function loadCalendar() {
    try {
      const data = await api('/api/calendar');
      allEvents = data.events || [];
      renderView();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  document.getElementById('cal-prev').onclick = () => {
    if (viewMode === 'month') cursorDate.setMonth(cursorDate.getMonth() - 1);
    else if (viewMode === 'week') cursorDate.setDate(cursorDate.getDate() - 7);
    else cursorDate.setDate(cursorDate.getDate() - 1);
    renderView();
  };
  document.getElementById('cal-next').onclick = () => {
    if (viewMode === 'month') cursorDate.setMonth(cursorDate.getMonth() + 1);
    else if (viewMode === 'week') cursorDate.setDate(cursorDate.getDate() + 7);
    else cursorDate.setDate(cursorDate.getDate() + 1);
    renderView();
  };
  document.getElementById('cal-today').onclick = () => { cursorDate = new Date(); renderView(); };

  container.querySelectorAll('.view-tab').forEach((btn) => {
    btn.onclick = () => {
      container.querySelectorAll('.view-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      viewMode = btn.dataset.mode;
      renderView();
    };
  });

  document.getElementById('cal-new-hearing').onclick = openHearingModal;
  document.getElementById('cal-new-appt').onclick = openAppointmentModal;

  await loadCalendar();
}
