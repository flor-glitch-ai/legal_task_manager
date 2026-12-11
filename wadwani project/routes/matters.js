const { db } = require('../db/database');
const { canViewAllMatters, canAccessMatter, hasRole } = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEnum, validatePositiveInt } = require('../lib/validation');
const { logActivity, notifyMany, notifyAdminsAndPartners } = require('../lib/audit');

const ALLOWED_STATUSES = ['Active', 'Pending', 'In Review', 'On Hold', 'Completed', 'Closed', 'Archived'];
const ALLOWED_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

async function handleMatters(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  const viewAll = canViewAllMatters(user) || user.role_slug === 'staff';
  const matterScope = viewAll
    ? '1=1'
    : `(m.lead_lawyer_id = ${user.id} OR m.created_by = ${user.id} OR EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id = m.id AND ma.user_id = ${user.id}))`;

  // GET /api/matters
  if (req.method === 'GET' && pathname === '/api/matters') {
    const search = (query.get('search') || '').trim();
    const status = (query.get('status') || '').trim();
    const caseType = (query.get('case_type') || '').trim();
    const includeArchived = query.get('include_archived') === '1';
    const page = Math.max(1, Number(query.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(query.get('limit') || 10)));
    const offset = (page - 1) * limit;

    const sortMap = {
      title: 'm.title',
      reference_number: 'm.reference_number',
      status: 'm.status',
      next_hearing_date: 'm.next_hearing_date',
      client_name: 'c.name',
      lead_lawyer_name: 'u.full_name',
      updated_at: 'm.updated_at',
    };
    const sortCol = sortMap[query.get('sort')] || 'm.updated_at';
    const sortOrder = query.get('order') === 'asc' ? 'ASC' : 'DESC';

    const where = [matterScope];
    const params = [];

    if (!includeArchived && !status) {
      where.push("m.status != 'Archived'");
    }
    if (status) {
      where.push('m.status = ?');
      params.push(status);
    }
    if (caseType) {
      where.push('m.case_type = ?');
      params.push(caseType);
    }
    if (search) {
      where.push('(m.title LIKE ? OR m.reference_number LIKE ? OR c.name LIKE ? OR m.practice_area LIKE ? OR u.full_name LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const total = db.prepare(`
      SELECT COUNT(*) AS cnt
      FROM matters m
      JOIN clients c ON m.client_id = c.id
      LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE ${whereSql}
    `).get(...params).cnt;

    const rows = db.prepare(`
      SELECT m.*, c.name AS client_name, u.full_name AS lead_lawyer_name, u.avatar_initials AS lead_lawyer_initials
      FROM matters m
      JOIN clients c ON m.client_id = c.id
      LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE ${whereSql}
      ORDER BY ${sortCol} ${sortOrder}, m.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return sendJson(res, 200, {
      matters: rows,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  }

  // POST /api/matters
  if (req.method === 'POST' && pathname === '/api/matters') {
    if (user.role_slug === 'staff') {
      return sendError(res, 403, 'Legal Assistants cannot create new matters directly.');
    }
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Matter title', 2, 200);
    const clientId = validatePositiveInt(body.client_id, 'Client', true);
    const practiceArea = requireString(body.practice_area || 'General Practice', 'Practice area', 2, 100);
    const caseType = requireString(body.case_type || 'Litigation', 'Case type', 2, 80);
    const status = validateEnum(body.status, ALLOWED_STATUSES, 'status', 'Active');
    const priority = validateEnum(body.priority, ALLOWED_PRIORITIES, 'priority', 'Medium');
    const courtName = optionalString(body.court_name, 200);
    const judgeName = optionalString(body.judge_name, 120);
    const opposingCounsel = optionalString(body.opposing_counsel, 200);
    const description = optionalString(body.description, 4000);
    const nextHearingDate = optionalString(body.next_hearing_date, 30);
    const leadLawyerId = validatePositiveInt(body.lead_lawyer_id, 'Lead lawyer', false) || user.id;

    let refNum = optionalString(body.reference_number, 50);
    if (!refNum) {
      const prefix = caseType.slice(0, 3).toUpperCase();
      const yr = new Date().getFullYear();
      const rand = Math.floor(100 + Math.random() * 900);
      refNum = `${prefix}-${yr}-${rand}`;
    }

    const client = db.prepare('SELECT id, name FROM clients WHERE id = ?').get(clientId);
    if (!client) return sendError(res, 404, 'Selected client not found');

    const dup = db.prepare('SELECT id FROM matters WHERE reference_number = ?').get(refNum);
    if (dup) return sendError(res, 409, `Reference number ${refNum} already exists.`);

    const info = db.prepare(`
      INSERT INTO matters (title, reference_number, client_id, practice_area, case_type, status, priority, court_name, judge_name, opposing_counsel, description, next_hearing_date, lead_lawyer_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, refNum, clientId, practiceArea, caseType, status, priority, courtName, judgeName, opposingCounsel, description, nextHearingDate, leadLawyerId, user.id);

    const matterId = Number(info.lastInsertRowid);

    db.prepare(`
      INSERT OR IGNORE INTO matter_assignments (matter_id, user_id, role_in_matter)
      VALUES (?, ?, 'Lead Counsel')
    `).run(matterId, leadLawyerId);

    if (Array.isArray(body.assigned_user_ids)) {
      const stmt = db.prepare('INSERT OR IGNORE INTO matter_assignments (matter_id, user_id, role_in_matter) VALUES (?, ?, ?)');
      for (const uid of body.assigned_user_ids) {
        const parsedId = Number(uid);
        if (Number.isInteger(parsedId) && parsedId > 0) {
          stmt.run(matterId, parsedId, 'Assigned Counsel');
        }
      }
    }

    logActivity(user.id, 'created a new matter', 'matter', matterId, title, `Reference ${refNum} for ${client.name}`);
    notifyMany([leadLawyerId, ...(body.assigned_user_ids || [])].filter((id) => Number(id) !== user.id), 'New Matter Assignment', `You have been assigned to "${title}" (${refNum}).`, 'matter', 'matters', matterId);
    notifyAdminsAndPartners(user.id, 'New Matter Created', `${user.full_name} opened "${title}" (${refNum}).`, 'matter', 'matters', matterId);

    const created = db.prepare(`
      SELECT m.*, c.name AS client_name, u.full_name AS lead_lawyer_name
      FROM matters m JOIN clients c ON m.client_id = c.id LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE m.id = ?
    `).get(matterId);

    return sendJson(res, 201, { matter: created });
  }

  // Matter-specific routes /api/matters/:id
  const detailMatch = pathname.match(/^\/api\/matters\/(\d+)(?:\/(archive|assign))?$/);
  if (!detailMatch) return sendError(res, 404, 'Matter endpoint not found');

  const matterId = Number(detailMatch[1]);
  const action = detailMatch[2];

  const existing = db.prepare('SELECT * FROM matters WHERE id = ?').get(matterId);
  if (!existing) return sendError(res, 404, 'Matter not found');
  if (!canAccessMatter(user, matterId)) {
    return sendError(res, 403, 'You do not have permission to access this matter.');
  }

  if (req.method === 'GET' && !action) {
    const matter = db.prepare(`
      SELECT m.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone,
             u.full_name AS lead_lawyer_name, u.email AS lead_lawyer_email
      FROM matters m
      JOIN clients c ON m.client_id = c.id
      LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE m.id = ?
    `).get(matterId);

    const assignments = db.prepare(`
      SELECT ma.*, u.full_name, u.email, u.title, u.avatar_initials, r.name AS role_name
      FROM matter_assignments ma
      JOIN users u ON ma.user_id = u.id
      JOIN roles r ON u.role_id = r.id
      WHERE ma.matter_id = ?
    `).all(matterId);

    const documents = db.prepare(`
      SELECT d.*, u.full_name AS uploader_name
      FROM documents d
      JOIN users u ON d.uploaded_by = u.id
      WHERE d.matter_id = ?
      ORDER BY d.created_at DESC
    `).all(matterId);

    const tasks = db.prepare(`
      SELECT t.*, u.full_name AS assignee_name
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.matter_id = ?
      ORDER BY t.due_date ASC
    `).all(matterId);

    const hearings = db.prepare(`
      SELECT * FROM hearings WHERE matter_id = ? ORDER BY hearing_date ASC, hearing_time ASC
    `).all(matterId);

    const deadlines = db.prepare(`
      SELECT d.*, u.full_name AS assignee_name
      FROM deadlines d LEFT JOIN users u ON d.assigned_to = u.id
      WHERE d.matter_id = ? ORDER BY d.due_date ASC
    `).all(matterId);

    const history = db.prepare(`
      SELECT a.*, u.full_name AS user_name, u.avatar_initials
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.entity_type = 'matter' AND a.entity_id = ?
      ORDER BY a.created_at DESC
      LIMIT 25
    `).all(matterId);

    return sendJson(res, 200, {
      matter,
      assignments,
      documents,
      tasks,
      hearings,
      deadlines,
      history,
    });
  }

  if (req.method === 'PUT' && !action) {
    const body = await parseJsonBody(req);
    const title = body.title !== undefined ? requireString(body.title, 'Matter title', 2, 200) : existing.title;
    const practiceArea = body.practice_area !== undefined ? requireString(body.practice_area, 'Practice area', 2, 100) : existing.practice_area;
    const caseType = body.case_type !== undefined ? requireString(body.case_type, 'Case type', 2, 80) : existing.case_type;
    const status = body.status !== undefined ? validateEnum(body.status, ALLOWED_STATUSES, 'status') : existing.status;
    const priority = body.priority !== undefined ? validateEnum(body.priority, ALLOWED_PRIORITIES, 'priority') : existing.priority;
    const courtName = body.court_name !== undefined ? optionalString(body.court_name, 200) : existing.court_name;
    const judgeName = body.judge_name !== undefined ? optionalString(body.judge_name, 120) : existing.judge_name;
    const opposingCounsel = body.opposing_counsel !== undefined ? optionalString(body.opposing_counsel, 200) : existing.opposing_counsel;
    const description = body.description !== undefined ? optionalString(body.description, 4000) : existing.description;
    const nextHearingDate = body.next_hearing_date !== undefined ? optionalString(body.next_hearing_date, 30) : existing.next_hearing_date;
    const clientId = body.client_id !== undefined ? validatePositiveInt(body.client_id, 'Client', true) : existing.client_id;

    let leadLawyerId = existing.lead_lawyer_id;
    if (body.lead_lawyer_id !== undefined && hasRole(user, ['admin', 'managing_partner'])) {
      leadLawyerId = validatePositiveInt(body.lead_lawyer_id, 'Lead lawyer', false);
    }

    db.prepare(`
      UPDATE matters
      SET title = ?, client_id = ?, practice_area = ?, case_type = ?, status = ?, priority = ?,
          court_name = ?, judge_name = ?, opposing_counsel = ?, description = ?, next_hearing_date = ?,
          lead_lawyer_id = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(title, clientId, practiceArea, caseType, status, priority, courtName, judgeName, opposingCounsel, description, nextHearingDate, leadLawyerId, matterId);

    const statusChanged = status !== existing.status;
    logActivity(
      user.id,
      statusChanged ? 'updated the status of' : 'updated details for',
      'matter',
      matterId,
      title,
      statusChanged ? `Status changed from ${existing.status} to ${status}` : 'Matter record updated'
    );

    if (statusChanged && existing.lead_lawyer_id && existing.lead_lawyer_id !== user.id) {
      notifyMany([existing.lead_lawyer_id], 'Matter Status Updated', `"${title}" is now ${status}.`, 'matter', 'matters', matterId);
    }

    const updated = db.prepare(`
      SELECT m.*, c.name AS client_name, u.full_name AS lead_lawyer_name
      FROM matters m JOIN clients c ON m.client_id = c.id LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE m.id = ?
    `).get(matterId);

    return sendJson(res, 200, { matter: updated });
  }

  if (req.method === 'POST' && action === 'archive') {
    if (!hasRole(user, ['admin', 'managing_partner', 'lawyer'])) {
      return sendError(res, 403, 'Insufficient permissions to archive matters.');
    }
    db.prepare("UPDATE matters SET status = 'Archived', closed_date = date('now'), updated_at = datetime('now') WHERE id = ?").run(matterId);
    logActivity(user.id, 'archived matter', 'matter', matterId, existing.title, `Reference ${existing.reference_number}`);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && action === 'assign') {
    if (!hasRole(user, ['admin', 'managing_partner'])) {
      return sendError(res, 403, 'Only Administrators and Managing Partners can assign lawyers.');
    }
    const body = await parseJsonBody(req);
    const userId = validatePositiveInt(body.user_id, 'Lawyer', true);
    const roleInMatter = requireString(body.role_in_matter || 'Assigned Counsel', 'Role in matter', 2, 80);

    db.prepare(`
      INSERT INTO matter_assignments (matter_id, user_id, role_in_matter)
      VALUES (?, ?, ?)
      ON CONFLICT(matter_id, user_id) DO UPDATE SET role_in_matter = excluded.role_in_matter
    `).run(matterId, userId, roleInMatter);

    if (body.make_lead) {
      db.prepare("UPDATE matters SET lead_lawyer_id = ?, updated_at = datetime('now') WHERE id = ?").run(userId, matterId);
    }

    const assignee = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId);
    logActivity(user.id, 'assigned lawyer to', 'matter', matterId, existing.title, `${assignee ? assignee.full_name : 'Lawyer'} (${roleInMatter})`);
    if (userId !== user.id) {
      notifyMany([userId], 'Assigned to Matter', `You were assigned to "${existing.title}" as ${roleInMatter}.`, 'matter', 'matters', matterId);
    }

    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Matter endpoint not found');
}

module.exports = { handleMatters };
