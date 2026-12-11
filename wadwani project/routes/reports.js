const { db } = require('../db/database');
const { hasRole } = require('../lib/auth');
const { sendJson, sendError } = require('../lib/http');

async function handleReports(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');
  if (!hasRole(user, ['admin', 'managing_partner', 'lawyer'])) {
    return sendError(res, 403, 'Access to reports is restricted.');
  }

  if (req.method === 'GET' && pathname === '/api/reports') {
    const totalMatters = db.prepare("SELECT COUNT(*) AS cnt FROM matters WHERE status != 'Archived'").get().cnt;
    const activeMatters = db.prepare("SELECT COUNT(*) AS cnt FROM matters WHERE status IN ('Active','Pending','In Review')").get().cnt;
    const completedMatters = db.prepare("SELECT COUNT(*) AS cnt FROM matters WHERE status IN ('Completed','Closed')").get().cnt;
    const archivedMatters = db.prepare("SELECT COUNT(*) AS cnt FROM matters WHERE status = 'Archived'").get().cnt;

    const mattersByArea = db.prepare(`
      SELECT practice_area, COUNT(*) AS cnt FROM matters
      WHERE status != 'Archived'
      GROUP BY practice_area ORDER BY cnt DESC
    `).all();

    const mattersByStatus = db.prepare(`
      SELECT status, COUNT(*) AS cnt FROM matters GROUP BY status ORDER BY cnt DESC
    `).all();

    const mattersByType = db.prepare(`
      SELECT case_type, COUNT(*) AS cnt FROM matters
      WHERE status != 'Archived'
      GROUP BY case_type ORDER BY cnt DESC
    `).all();

    const lawyerWorkload = db.prepare(`
      SELECT u.full_name, u.avatar_initials, u.title, r.name AS role_name,
        COUNT(DISTINCT CASE WHEN m.status IN ('Active','Pending','In Review') THEN m.id END) AS active_matters,
        COUNT(DISTINCT m.id) AS total_matters,
        COUNT(DISTINCT CASE WHEN t.status IN ('Pending','In Progress') THEN t.id END) AS open_tasks
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN matters m ON m.lead_lawyer_id = u.id AND m.status != 'Archived'
      LEFT JOIN tasks t ON t.assigned_to = u.id
      WHERE u.status = 'Active' AND r.slug IN ('lawyer','managing_partner','admin')
      GROUP BY u.id
      ORDER BY active_matters DESC, u.full_name ASC
    `).all();

    const totalClients = db.prepare("SELECT COUNT(*) AS cnt FROM clients WHERE status = 'Active'").get().cnt;
    const totalDocuments = db.prepare("SELECT COUNT(*) AS cnt FROM documents").get().cnt;
    const docsByCategory = db.prepare(`
      SELECT category, COUNT(*) AS cnt FROM documents GROUP BY category ORDER BY cnt DESC
    `).all();
    const docsThisMonth = db.prepare(`
      SELECT COUNT(*) AS cnt FROM documents WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')
    `).get().cnt;

    const upcomingDeadlines = db.prepare(`
      SELECT d.title, d.due_date, d.deadline_type, m.title AS matter_title, m.reference_number AS matter_ref,
             u.full_name AS assignee_name
      FROM deadlines d
      JOIN matters m ON d.matter_id = m.id
      LEFT JOIN users u ON d.assigned_to = u.id
      WHERE d.status = 'Upcoming' AND date(d.due_date) >= date('now')
      ORDER BY d.due_date ASC LIMIT 10
    `).all();

    const upcomingHearings = db.prepare(`
      SELECT h.title, h.hearing_date, h.hearing_time, h.court_name, m.title AS matter_title, m.reference_number
      FROM hearings h
      JOIN matters m ON h.matter_id = m.id
      WHERE h.status = 'Scheduled' AND date(h.hearing_date) >= date('now')
      ORDER BY h.hearing_date ASC LIMIT 10
    `).all();

    const mattersOpenedMonthly = db.prepare(`
      SELECT strftime('%Y-%m', opened_date) AS month, COUNT(*) AS cnt
      FROM matters
      WHERE opened_date >= date('now', '-12 months')
      GROUP BY month ORDER BY month ASC
    `).all();

    const clientsByType = db.prepare(`
      SELECT client_type, COUNT(*) AS cnt FROM clients WHERE status = 'Active' GROUP BY client_type
    `).all();

    return sendJson(res, 200, {
      matters: {
        total: totalMatters,
        active: activeMatters,
        completed: completedMatters,
        archived: archivedMatters,
        by_area: mattersByArea,
        by_status: mattersByStatus,
        by_type: mattersByType,
        opened_monthly: mattersOpenedMonthly,
      },
      clients: {
        total: totalClients,
        by_type: clientsByType,
      },
      documents: {
        total: totalDocuments,
        by_category: docsByCategory,
        this_month: docsThisMonth,
      },
      lawyer_workload: lawyerWorkload,
      upcoming_deadlines: upcomingDeadlines,
      upcoming_hearings: upcomingHearings,
    });
  }

  return sendError(res, 404, 'Reports endpoint not found');
}

module.exports = { handleReports };
