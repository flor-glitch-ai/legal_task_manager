const { db } = require('../db/database');
const { hasRole } = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString } = require('../lib/validation');
const { logActivity, notifyMany } = require('../lib/audit');

async function handleSettings(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/settings') {
    const rows = db.prepare('SELECT key, value, updated_at FROM system_settings').all();
    const settings = {};
    for (const r of rows) settings[r.key] = r.value;
    return sendJson(res, 200, { settings });
  }

  if (req.method === 'PUT' && pathname === '/api/settings') {
    if (!hasRole(user, ['admin'])) {
      return sendError(res, 403, 'Only Administrators can modify system settings.');
    }
    const body = await parseJsonBody(req);
    const allowedKeys = ['firm_name', 'firm_tagline', 'storage_quota_gb', 'default_timezone', 'conflict_check_required'];
    const stmt = db.prepare(`
      INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `);

    for (const k of allowedKeys) {
      if (body[k] !== undefined) {
        const val = String(body[k]).trim();
        if (k === 'storage_quota_gb' && (isNaN(Number(val)) || Number(val) < 10)) {
          return sendError(res, 400, 'Storage quota must be at least 10 GB.');
        }
        stmt.run(k, val);
      }
    }

    logActivity(user.id, 'updated system settings', 'settings', null, 'Firm Configuration');
    const rows = db.prepare('SELECT key, value FROM system_settings').all();
    const settings = {};
    for (const r of rows) settings[r.key] = r.value;
    return sendJson(res, 200, { settings });
  }

  if (req.method === 'POST' && pathname === '/api/announcements') {
    if (!hasRole(user, ['admin', 'managing_partner'])) {
      return sendError(res, 403, 'Only Administrators and Managing Partners can send firm announcements.');
    }
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Announcement title', 2, 160);
    const message = requireString(body.message, 'Announcement message', 2, 1000);
    const activeUsers = db.prepare("SELECT id FROM users WHERE status = 'Active'").all().map((u) => u.id);
    notifyMany(activeUsers, title, message, 'announcement', 'settings', null);
    logActivity(user.id, 'sent firm announcement', 'announcement', null, title, optionalString(message, 200));
    return sendJson(res, 201, { ok: true, recipients: activeUsers.length });
  }

  return sendError(res, 404, 'Settings endpoint not found');
}

module.exports = { handleSettings };
