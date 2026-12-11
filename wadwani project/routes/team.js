const { db } = require('../db/database');
const { hasRole, hashPassword } = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEmail, validatePositiveInt, validateEnum } = require('../lib/validation');
const { logActivity } = require('../lib/audit');

async function handleTeam(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/roles') {
    const roles = db.prepare('SELECT id, name, slug, description FROM roles ORDER BY id ASC').all();
    return sendJson(res, 200, { roles });
  }

  if (req.method === 'GET' && pathname === '/api/team') {
    const members = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.role_id, u.title, u.department, u.phone, u.avatar_initials, u.status, u.last_login_at, u.created_at,
             r.name AS role_name, r.slug AS role_slug,
             (SELECT COUNT(*) FROM matters m WHERE (m.lead_lawyer_id = u.id OR EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id = m.id AND ma.user_id = u.id)) AND m.status IN ('Active', 'Pending', 'In Review')) AS active_matters,
             (SELECT COUNT(*) FROM tasks t WHERE t.assigned_to = u.id AND t.status IN ('Pending', 'In Progress')) AS open_tasks
      FROM users u
      JOIN roles r ON u.role_id = r.id
      ORDER BY r.id ASC, u.full_name ASC
    `).all();
    return sendJson(res, 200, { members });
  }

  if (req.method === 'POST' && pathname === '/api/team') {
    if (!hasRole(user, ['admin'])) {
      return sendError(res, 403, 'Only Administrators can add team members.');
    }
    const body = await parseJsonBody(req);
    const fullName = requireString(body.full_name, 'Full name', 2, 120);
    const email = validateEmail(body.email, 'Email');
    const password = requireString(body.password || 'LawFirm2026!', 'Password', 8, 200);
    const roleId = validatePositiveInt(body.role_id, 'Role', true);
    const title = requireString(body.title || 'Associate', 'Title', 2, 100);
    const department = optionalString(body.department, 100) || 'General Practice';
    const phone = optionalString(body.phone, 50);

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (existing) return sendError(res, 409, 'A user with this email already exists.');

    const initials = fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');

    const info = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, role_id, title, department, phone, avatar_initials, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `).run(fullName, email, hashPassword(password), roleId, title, department, phone, initials);

    const uid = Number(info.lastInsertRowid);
    logActivity(user.id, 'added team member', 'user', uid, fullName, title);
    return sendJson(res, 201, { id: uid });
  }

  const match = pathname.match(/^\/api\/team\/(\d+)$/);
  if (req.method === 'PUT' && match) {
    if (!hasRole(user, ['admin', 'managing_partner'])) {
      return sendError(res, 403, 'Only Administrators and Managing Partners can update team members.');
    }
    const targetId = Number(match[1]);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!target) return sendError(res, 404, 'Team member not found');

    const body = await parseJsonBody(req);
    const roleId = body.role_id !== undefined && hasRole(user, ['admin'])
      ? validatePositiveInt(body.role_id, 'Role', true)
      : target.role_id;
    const title = body.title !== undefined ? requireString(body.title, 'Title', 2, 100) : target.title;
    const department = body.department !== undefined ? optionalString(body.department, 100) : target.department;
    const status = body.status !== undefined && hasRole(user, ['admin'])
      ? validateEnum(body.status, ['Active', 'Inactive'], 'status')
      : target.status;

    db.prepare('UPDATE users SET role_id = ?, title = ?, department = ?, status = ? WHERE id = ?')
      .run(roleId, title, department, status, targetId);

    logActivity(user.id, 'updated team member', 'user', targetId, target.full_name, `Status: ${status}`);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Team endpoint not found');
}

module.exports = { handleTeam };
