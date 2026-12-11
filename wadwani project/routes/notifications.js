const { db } = require('../db/database');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');

async function handleNotifications(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/notifications') {
    const rows = db.prepare(`
      SELECT * FROM notifications WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 50
    `).all(user.id);
    const unread = rows.filter((n) => !n.is_read).length;
    return sendJson(res, 200, { notifications: rows, unread });
  }

  if (req.method === 'POST' && pathname === '/api/notifications/read-all') {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(user.id);
    return sendJson(res, 200, { ok: true });
  }

  const match = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (req.method === 'PATCH' && match) {
    const id = Number(match[1]);
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(id, user.id);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Notifications endpoint not found');
}

module.exports = { handleNotifications };
