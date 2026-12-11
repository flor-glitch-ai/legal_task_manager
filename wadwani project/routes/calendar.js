const { db } = require('../db/database');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEnum, validatePositiveInt } = require('../lib/validation');
const { logActivity, notifyMany } = require('../lib/audit');

const APPT_TYPES = ['Client Consultation', 'Internal Meeting', 'Deposition', 'Mediation', 'Other'];

async function handleCalendar(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/calendar') {
    const hearings = db.prepare(`
      SELECT h.*, m.title AS matter_title, m.reference_number AS matter_ref
      FROM hearings h
      JOIN matters m ON h.matter_id = m.id
      ORDER BY h.hearing_date ASC, h.hearing_time ASC
    `).all();

    const appointments = db.prepare(`
      SELECT a.*, c.name AS client_name, m.title AS matter_title, u.full_name AS organizer_name
      FROM appointments a
      LEFT JOIN clients c ON a.client_id = c.id
      LEFT JOIN matters m ON a.matter_id = m.id
      JOIN users u ON a.organizer_id = u.id
      ORDER BY a.start_datetime ASC
    `).all();

    const deadlines = db.prepare(`
      SELECT d.*, m.title AS matter_title, m.reference_number AS matter_ref
      FROM deadlines d
      JOIN matters m ON d.matter_id = m.id
      WHERE d.status = 'Upcoming'
      ORDER BY d.due_date ASC
    `).all();

    const events = [
      ...hearings.map((h) => ({
        id: `hearing-${h.id}`,
        raw_id: h.id,
        kind: 'hearing',
        title: h.title,
        date: h.hearing_date,
        time: h.hearing_time,
        subtitle: `${h.matter_title} · ${h.court_name}`,
        status: h.status,
        location: h.courtroom ? `${h.court_name} (${h.courtroom})` : h.court_name,
        notes: h.notes,
      })),
      ...appointments.map((a) => {
        const [d, t] = (a.start_datetime || '').split(' ');
        return {
          id: `appt-${a.id}`,
          raw_id: a.id,
          kind: 'appointment',
          title: a.title,
          date: d,
          time: t || '09:00',
          subtitle: `${a.appointment_type}${a.client_name ? ` · ${a.client_name}` : ''}`,
          status: a.status,
          location: a.location,
          notes: a.notes,
        };
      }),
      ...deadlines.map((d) => ({
        id: `deadline-${d.id}`,
        raw_id: d.id,
        kind: 'deadline',
        title: d.title,
        date: d.due_date,
        time: '17:00',
        subtitle: `${d.deadline_type} · ${d.matter_title}`,
        status: d.status,
        location: d.matter_ref,
        notes: d.notes,
      })),
    ];

    return sendJson(res, 200, { events, hearings, appointments, deadlines });
  }

  if (req.method === 'POST' && pathname === '/api/hearings') {
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Hearing title', 2, 200);
    const matterId = validatePositiveInt(body.matter_id, 'Matter', true);
    const courtName = requireString(body.court_name, 'Court name', 2, 200);
    const courtroom = optionalString(body.courtroom, 100);
    const judgeName = optionalString(body.judge_name, 120);
    const hearingDate = requireString(body.hearing_date, 'Hearing date', 8, 30);
    const hearingTime = optionalString(body.hearing_time, 20) || '09:30';
    const notes = optionalString(body.notes, 2000);

    const matter = db.prepare('SELECT id, title, lead_lawyer_id FROM matters WHERE id = ?').get(matterId);
    if (!matter) return sendError(res, 404, 'Matter not found');

    const info = db.prepare(`
      INSERT INTO hearings (title, matter_id, court_name, courtroom, judge_name, hearing_date, hearing_time, status, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?)
    `).run(title, matterId, courtName, courtroom, judgeName, hearingDate, hearingTime, notes, user.id);

    db.prepare("UPDATE matters SET next_hearing_date = ?, updated_at = datetime('now') WHERE id = ?").run(hearingDate, matterId);

    const hid = Number(info.lastInsertRowid);
    logActivity(user.id, 'scheduled hearing for', 'matter', matterId, matter.title, `${title} on ${hearingDate} ${hearingTime}`);
    if (matter.lead_lawyer_id && matter.lead_lawyer_id !== user.id) {
      notifyMany([matter.lead_lawyer_id], 'Hearing Scheduled', `"${title}" for ${matter.title} on ${hearingDate} at ${hearingTime}.`, 'hearing', 'calendar', hid);
    }

    return sendJson(res, 201, { id: hid });
  }

  if (req.method === 'POST' && pathname === '/api/appointments') {
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Appointment title', 2, 200);
    const appointmentType = validateEnum(body.appointment_type, APPT_TYPES, 'appointment type', 'Client Consultation');
    const clientId = validatePositiveInt(body.client_id, 'Client', false);
    const matterId = validatePositiveInt(body.matter_id, 'Matter', false);
    const startDatetime = requireString(body.start_datetime, 'Start date & time', 10, 40);
    const endDatetime = optionalString(body.end_datetime, 40);
    const location = optionalString(body.location, 200) || 'Conference Room A';
    const notes = optionalString(body.notes, 2000);

    const info = db.prepare(`
      INSERT INTO appointments (title, appointment_type, client_id, matter_id, organizer_id, start_datetime, end_datetime, location, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed')
    `).run(title, appointmentType, clientId, matterId, user.id, startDatetime, endDatetime, location, notes);

    const aid = Number(info.lastInsertRowid);
    logActivity(user.id, 'scheduled appointment', 'appointment', aid, title, `${startDatetime} at ${location}`);
    return sendJson(res, 201, { id: aid });
  }

  const hearingMatch = pathname.match(/^\/api\/hearings\/(\d+)$/);
  if (hearingMatch) {
    const id = Number(hearingMatch[1]);
    const existing = db.prepare('SELECT * FROM hearings WHERE id = ?').get(id);
    if (!existing) return sendError(res, 404, 'Hearing not found');
    if (req.method === 'PUT') {
      const body = await parseJsonBody(req);
      const status = validateEnum(body.status, ['Scheduled', 'Completed', 'Adjourned', 'Cancelled'], 'status', existing.status);
      const hearingDate = body.hearing_date ? requireString(body.hearing_date, 'Hearing date', 8, 30) : existing.hearing_date;
      const hearingTime = body.hearing_time ? optionalString(body.hearing_time, 20) : existing.hearing_time;
      const notes = body.notes !== undefined ? optionalString(body.notes, 2000) : existing.notes;
      db.prepare('UPDATE hearings SET status = ?, hearing_date = ?, hearing_time = ?, notes = ? WHERE id = ?')
        .run(status, hearingDate, hearingTime, notes, id);
      logActivity(user.id, `updated hearing (${status})`, 'hearing', id, existing.title);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM hearings WHERE id = ?').run(id);
      logActivity(user.id, 'removed hearing', 'hearing', id, existing.title);
      return sendJson(res, 200, { ok: true });
    }
  }

  const apptMatch = pathname.match(/^\/api\/appointments\/(\d+)$/);
  if (apptMatch) {
    const id = Number(apptMatch[1]);
    const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
    if (!existing) return sendError(res, 404, 'Appointment not found');
    if (req.method === 'PUT') {
      const body = await parseJsonBody(req);
      const status = validateEnum(body.status, ['Confirmed', 'Pending', 'Cancelled', 'Completed'], 'status', existing.status);
      db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
      logActivity(user.id, `updated appointment (${status})`, 'appointment', id, existing.title);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM appointments WHERE id = ?').run(id);
      logActivity(user.id, 'cancelled appointment', 'appointment', id, existing.title);
      return sendJson(res, 200, { ok: true });
    }
  }

  return sendError(res, 404, 'Calendar endpoint not found');
}

module.exports = { handleCalendar };
