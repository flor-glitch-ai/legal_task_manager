const { db } = require('../db/database');
const { canViewAllMatters } = require('../lib/auth');
const { sendJson, sendError } = require('../lib/http');

async function handleDashboard(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/dashboard') {
    const viewAll = canViewAllMatters(user) || user.role_slug === 'staff';
    const matterScope = viewAll
      ? '1=1'
      : `(m.lead_lawyer_id = ${user.id} OR m.created_by = ${user.id} OR EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id = m.id AND ma.user_id = ${user.id}))`;

    const activeMatters = db.prepare(`
      SELECT COUNT(*) AS cnt FROM matters m
      WHERE m.status IN ('Active', 'Pending', 'In Review') AND ${matterScope}
    `).get().cnt;

    const totalOpenMatters = db.prepare(`
      SELECT COUNT(*) AS cnt FROM matters m
      WHERE m.status != 'Archived' AND m.status != 'Closed' AND ${matterScope}
    `).get().cnt;

    const practiceAreasCount = db.prepare(`
      SELECT COUNT(DISTINCT practice_area) AS cnt FROM matters m
      WHERE m.status != 'Archived' AND ${matterScope}
    `).get().cnt;

    const documentsCount = db.prepare(`
      SELECT COUNT(*) AS cnt FROM documents d
      LEFT JOIN matters m ON d.matter_id = m.id
      WHERE (${viewAll ? '1=1' : `(d.uploaded_by = ${user.id} OR d.access_level = 'Firm' OR ${matterScope})`})
    `).get().cnt;

    const docsThisMonth = db.prepare(`
      SELECT COUNT(*) AS cnt FROM documents d
      WHERE strftime('%Y-%m', d.created_at) = strftime('%Y-%m', 'now')
    `).get().cnt;

    const upcomingDeadlines = db.prepare(`
      SELECT COUNT(*) AS cnt FROM (
        SELECT due_date FROM deadlines WHERE status = 'Upcoming' AND date(due_date) <= date('now', '+14 days')
        UNION ALL
        SELECT due_date FROM tasks WHERE status IN ('Pending', 'In Progress') AND date(due_date) <= date('now', '+14 days')
      )
    `).get().cnt;

    const pendingTasksCount = db.prepare(`
      SELECT COUNT(*) AS cnt FROM tasks
      WHERE status IN ('Pending', 'In Progress')
      ${viewAll ? '' : `AND (assigned_to = ${user.id} OR created_by = ${user.id})`}
    `).get().cnt;

    const activeClients = db.prepare(`
      SELECT COUNT(*) AS cnt FROM clients WHERE status = 'Active'
    `).get().cnt;

    const clientsThisMonth = db.prepare(`
      SELECT COUNT(*) AS cnt FROM clients
      WHERE status = 'Active' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')
    `).get().cnt;

    const recentMatters = db.prepare(`
      SELECT m.*, c.name AS client_name, u.full_name AS lead_lawyer_name, u.avatar_initials AS lead_lawyer_initials
      FROM matters m
      JOIN clients c ON m.client_id = c.id
      LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE m.status != 'Archived' AND ${matterScope}
      ORDER BY m.updated_at DESC, m.id DESC
      LIMIT 6
    `).all();

    const recentDocuments = db.prepare(`
      SELECT d.*, m.title AS matter_title, u.full_name AS uploader_name
      FROM documents d
      LEFT JOIN matters m ON d.matter_id = m.id
      JOIN users u ON d.uploaded_by = u.id
      WHERE (${viewAll ? '1=1' : `(d.uploaded_by = ${user.id} OR d.access_level = 'Firm' OR ${matterScope})`})
      ORDER BY d.created_at DESC, d.id DESC
      LIMIT 5
    `).all();

    const recentActivity = db.prepare(`
      SELECT a.*, u.full_name AS user_name, u.avatar_initials
      FROM activity_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 8
    `).all();

    const unreadNotifications = db.prepare(`
      SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0
    `).get(user.id).cnt;

    const settingsRows = db.prepare('SELECT key, value FROM system_settings').all();
    const settings = {};
    for (const s of settingsRows) settings[s.key] = s.value;

    const totalBytes = db.prepare('SELECT COALESCE(SUM(file_size), 0) AS total FROM documents').get().total;
    const baseGb = Number(settings.base_storage_gb || 76);
    const quotaGb = Number(settings.storage_quota_gb || 200);
    const usedGb = Number((baseGb + totalBytes / (1024 * 1024 * 1024)).toFixed(2));
    const storagePercent = Math.min(100, Math.round((usedGb / quotaGb) * 100));

    return sendJson(res, 200, {
      stats: {
        active_matters: activeMatters,
        total_open_matters: totalOpenMatters,
        practice_areas: practiceAreasCount,
        documents_filed: documentsCount,
        documents_this_month: docsThisMonth,
        upcoming_deadlines: upcomingDeadlines,
        pending_tasks: pendingTasksCount,
        active_clients: activeClients,
        clients_this_month: clientsThisMonth,
      },
      sidebar_counts: {
        matters: totalOpenMatters,
        documents: documentsCount,
        tasks: pendingTasksCount,
      },
      storage: {
        used_gb: usedGb,
        quota_gb: quotaGb,
        percent: storagePercent,
      },
      unread_notifications: unreadNotifications,
      settings,
      recent_matters: recentMatters,
      recent_documents: recentDocuments,
      recent_activity: recentActivity,
    });
  }

  if (req.method === 'GET' && pathname === '/api/search') {
    const q = (query.get('q') || '').trim();
    if (!q) return sendJson(res, 200, { matters: [], clients: [], documents: [] });
    const like = `%${q}%`;
    const viewAll = canViewAllMatters(user) || user.role_slug === 'staff';
    const matterScope = viewAll
      ? '1=1'
      : `(m.lead_lawyer_id = ${user.id} OR m.created_by = ${user.id} OR EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id = m.id AND ma.user_id = ${user.id}))`;

    const matters = db.prepare(`
      SELECT m.id, m.title, m.reference_number, m.status, c.name AS client_name
      FROM matters m
      JOIN clients c ON m.client_id = c.id
      WHERE ${matterScope} AND (m.title LIKE ? OR m.reference_number LIKE ? OR c.name LIKE ? OR m.practice_area LIKE ?)
      LIMIT 6
    `).all(like, like, like, like);

    const clients = db.prepare(`
      SELECT id, name, company_name, email, status
      FROM clients
      WHERE name LIKE ? OR company_name LIKE ? OR email LIKE ?
      LIMIT 6
    `).all(like, like, like);

    const documents = db.prepare(`
      SELECT d.id, d.title, d.file_ext, d.category, m.title AS matter_title
      FROM documents d
      LEFT JOIN matters m ON d.matter_id = m.id
      WHERE (d.title LIKE ? OR d.file_name LIKE ? OR d.category LIKE ?)
      LIMIT 6
    `).all(like, like, like);

    return sendJson(res, 200, { matters, clients, documents });
  }

  return sendError(res, 404, 'Dashboard endpoint not found');
}

module.exports = { handleDashboard };
