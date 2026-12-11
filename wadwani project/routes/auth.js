const { db } = require('../db/database');
const {
  verifyPassword,
  hashPassword,
  setSessionCookie,
  clearSessionCookie,
} = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEmail } = require('../lib/validation');
const { logActivity } = require('../lib/audit');

async function handleAuth(req, res, pathname, user) {
  if (req.method === 'POST' && pathname === '/api/auth/login') {
    const body = await parseJsonBody(req);
    const email = validateEmail(body.email, 'Email');
    const password = requireString(body.password, 'Password', 1, 200);

    const found = db.prepare(`
      SELECT u.*, r.name AS role_name, r.slug AS role_slug, r.permissions_json
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE LOWER(u.email) = ?
    `).get(email);

    if (!found || !verifyPassword(password, found.password_hash)) {
      return sendError(res, 401, 'Invalid email or password.');
    }
    if (found.status !== 'Active') {
      return sendError(res, 403, 'Your account is inactive. Please contact the Firm Administrator.');
    }

    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(found.id);
    setSessionCookie(res, found.id);
    logActivity(found.id, 'signed into', 'system', null, 'Workspace', 'Authenticated session');

    let permissions = {};
    try { permissions = JSON.parse(found.permissions_json || '{}'); } catch {}

    return sendJson(res, 200, {
      user: {
        id: found.id,
        full_name: found.full_name,
        email: found.email,
        role_id: found.role_id,
        role_name: found.role_name,
        role_slug: found.role_slug,
        title: found.title,
        department: found.department,
        phone: found.phone,
        avatar_initials: found.avatar_initials,
        permissions,
      },
    });
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    if (user) {
      logActivity(user.id, 'signed out of', 'system', null, 'Workspace');
    }
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    return sendJson(res, 200, { user });
  }

  if (req.method === 'PUT' && pathname === '/api/auth/profile') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const body = await parseJsonBody(req);
    const fullName = requireString(body.full_name, 'Full name', 2, 120);
    const phone = optionalString(body.phone, 50);
    const title = optionalString(body.title, 100) || user.title;
    const department = optionalString(body.department, 100) || user.department;

    const initials = fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || user.avatar_initials;

    db.prepare(`
      UPDATE users SET full_name = ?, phone = ?, title = ?, department = ?, avatar_initials = ?
      WHERE id = ?
    `).run(fullName, phone, title, department, initials, user.id);

    logActivity(user.id, 'updated profile for', 'user', user.id, fullName);
    const updated = db.prepare(`
      SELECT u.id, u.full_name, u.email, u.role_id, u.title, u.department, u.phone, u.avatar_initials, u.status,
             r.name AS role_name, r.slug AS role_slug
      FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?
    `).get(user.id);
    return sendJson(res, 200, { user: { ...updated, permissions: user.permissions } });
  }

  if (req.method === 'PUT' && pathname === '/api/auth/password') {
    if (!user) return sendError(res, 401, 'Not authenticated');
    const body = await parseJsonBody(req);
    const currentPassword = requireString(body.current_password, 'Current password', 1, 200);
    const newPassword = requireString(body.new_password, 'New password', 8, 200);

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return sendError(res, 400, 'Current password is incorrect.');
    }
    const newHash = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
    logActivity(user.id, 'changed password for', 'user', user.id, user.full_name);
    return sendJson(res, 200, { ok: true, message: 'Password updated successfully.' });
  }

  return sendError(res, 404, 'Auth endpoint not found');
}

module.exports = { handleAuth };
