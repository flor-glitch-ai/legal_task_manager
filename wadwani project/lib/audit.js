const { db } = require('../db/database');

function logActivity(userId, action, entityType, entityId, entityName, details = null) {
  db.prepare(`
    INSERT INTO activity_logs (user_id, action, entity_type, entity_id, entity_name, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, action, entityType, entityId || null, entityName || null, details);
}

function notifyUser(userId, title, message, type = 'info', linkModule = null, linkId = null) {
  if (!userId) return;
  db.prepare(`
    INSERT INTO notifications (user_id, title, message, type, link_module, link_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, title, message, type, linkModule, linkId || null);
}

function notifyMany(userIds, title, message, type = 'info', linkModule = null, linkId = null) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  for (const uid of uniqueIds) {
    notifyUser(uid, title, message, type, linkModule, linkId);
  }
}

function notifyAdminsAndPartners(excludeUserId, title, message, type = 'info', linkModule = null, linkId = null) {
  const rows = db.prepare(`
    SELECT u.id FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.status = 'Active' AND r.slug IN ('admin', 'managing_partner')
  `).all();
  const ids = rows.map((r) => r.id).filter((id) => id !== excludeUserId);
  notifyMany(ids, title, message, type, linkModule, linkId);
}

module.exports = {
  logActivity,
  notifyUser,
  notifyMany,
  notifyAdminsAndPartners,
};
