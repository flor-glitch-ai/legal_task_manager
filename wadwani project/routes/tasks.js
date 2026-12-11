const { db } = require('../db/database');
const { canViewAllMatters, hasRole } = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEnum, validatePositiveInt } = require('../lib/validation');
const { logActivity, notifyMany } = require('../lib/audit');

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const TASK_STATUSES = ['Pending', 'In Progress', 'Completed', 'Cancelled'];

async function handleTasks(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/tasks') {
    const viewAll = canViewAllMatters(user) || user.role_slug === 'staff';
    const status = (query.get('status') || '').trim();
    const priority = (query.get('priority') || '').trim();
    const search = (query.get('search') || '').trim();

    const where = ['1=1'];
    const params = [];
    if (!viewAll) {
      where.push('(t.assigned_to = ? OR t.created_by = ?)');
      params.push(user.id, user.id);
    }
    if (status) {
      where.push('t.status = ?');
      params.push(status);
    }
    if (priority) {
      where.push('t.priority = ?');
      params.push(priority);
    }
    if (search) {
      where.push('(t.title LIKE ? OR m.title LIKE ? OR u.full_name LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const tasks = db.prepare(`
      SELECT t.*, m.title AS matter_title, m.reference_number AS matter_ref,
             u.full_name AS assignee_name, u.avatar_initials AS assignee_initials
      FROM tasks t
      LEFT JOIN matters m ON t.matter_id = m.id
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE ${where.join(' AND ')}
      ORDER BY CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END, t.due_date ASC
    `).all(...params);

    const deadlines = db.prepare(`
      SELECT d.*, m.title AS matter_title, m.reference_number AS matter_ref,
             u.full_name AS assignee_name
      FROM deadlines d
      JOIN matters m ON d.matter_id = m.id
      LEFT JOIN users u ON d.assigned_to = u.id
      ORDER BY CASE WHEN d.status = 'Completed' THEN 1 ELSE 0 END, d.due_date ASC
    `).all();

    return sendJson(res, 200, { tasks, deadlines });
  }

  if (req.method === 'POST' && pathname === '/api/tasks') {
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Task title', 2, 200);
    const description = optionalString(body.description, 2000);
    const matterId = validatePositiveInt(body.matter_id, 'Matter', false);
    const assignedTo = validatePositiveInt(body.assigned_to, 'Assignee', false) || user.id;
    const priority = validateEnum(body.priority, PRIORITIES, 'priority', 'Medium');
    const status = validateEnum(body.status, TASK_STATUSES, 'status', 'Pending');
    const dueDate = requireString(body.due_date, 'Due date', 8, 30);

    const info = db.prepare(`
      INSERT INTO tasks (title, description, matter_id, assigned_to, created_by, priority, status, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, description, matterId, assignedTo, user.id, priority, status, dueDate);

    const taskId = Number(info.lastInsertRowid);
    logActivity(user.id, 'created task', 'task', taskId, title, `Due ${dueDate}`);
    if (assignedTo !== user.id) {
      notifyMany([assignedTo], 'New Task Assigned', `${user.full_name} assigned you "${title}" (Due ${dueDate}).`, 'task', 'tasks', taskId);
    }

    const task = db.prepare(`
      SELECT t.*, m.title AS matter_title, u.full_name AS assignee_name
      FROM tasks t LEFT JOIN matters m ON t.matter_id = m.id LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.id = ?
    `).get(taskId);
    return sendJson(res, 201, { task });
  }

  if (req.method === 'POST' && pathname === '/api/deadlines') {
    const body = await parseJsonBody(req);
    const title = requireString(body.title, 'Deadline title', 2, 200);
    const matterId = validatePositiveInt(body.matter_id, 'Matter', true);
    const deadlineType = requireString(body.deadline_type || 'Filing Deadline', 'Deadline type', 2, 80);
    const dueDate = requireString(body.due_date, 'Due date', 8, 30);
    const assignedTo = validatePositiveInt(body.assigned_to, 'Assignee', false) || user.id;
    const notes = optionalString(body.notes, 1000);

    const info = db.prepare(`
      INSERT INTO deadlines (title, matter_id, deadline_type, due_date, status, assigned_to, notes)
      VALUES (?, ?, ?, ?, 'Upcoming', ?, ?)
    `).run(title, matterId, deadlineType, dueDate, assignedTo, notes);

    const id = Number(info.lastInsertRowid);
    logActivity(user.id, 'added legal deadline', 'deadline', id, title, `Due ${dueDate}`);
    if (assignedTo !== user.id) {
      notifyMany([assignedTo], 'New Legal Deadline', `Deadline "${title}" is due on ${dueDate}.`, 'deadline', 'tasks', id);
    }
    return sendJson(res, 201, { id });
  }

  const deadlineToggle = pathname.match(/^\/api\/deadlines\/(\d+)\/toggle$/);
  if (req.method === 'PATCH' && deadlineToggle) {
    const id = Number(deadlineToggle[1]);
    const existing = db.prepare('SELECT * FROM deadlines WHERE id = ?').get(id);
    if (!existing) return sendError(res, 404, 'Deadline not found');
    const nextStatus = existing.status === 'Completed' ? 'Upcoming' : 'Completed';
    db.prepare('UPDATE deadlines SET status = ? WHERE id = ?').run(nextStatus, id);
    logActivity(user.id, `marked deadline ${nextStatus.toLowerCase()}`, 'deadline', id, existing.title);
    return sendJson(res, 200, { status: nextStatus });
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)(?:\/(toggle))?$/);
  if (!taskMatch) return sendError(res, 404, 'Task endpoint not found');
  const taskId = Number(taskMatch[1]);
  const action = taskMatch[2];

  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!existing) return sendError(res, 404, 'Task not found');

  if (req.method === 'PATCH' && action === 'toggle') {
    const nextStatus = existing.status === 'Completed' ? 'Pending' : 'Completed';
    const completedAt = nextStatus === 'Completed' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null;
    db.prepare('UPDATE tasks SET status = ?, completed_at = ? WHERE id = ?').run(nextStatus, completedAt, taskId);
    logActivity(user.id, nextStatus === 'Completed' ? 'completed task' : 'reopened task', 'task', taskId, existing.title);
    return sendJson(res, 200, { status: nextStatus });
  }

  if (req.method === 'PUT' && !action) {
    const body = await parseJsonBody(req);
    const title = body.title !== undefined ? requireString(body.title, 'Task title', 2, 200) : existing.title;
    const description = body.description !== undefined ? optionalString(body.description, 2000) : existing.description;
    const matterId = body.matter_id !== undefined ? validatePositiveInt(body.matter_id, 'Matter', false) : existing.matter_id;
    const assignedTo = body.assigned_to !== undefined ? validatePositiveInt(body.assigned_to, 'Assignee', false) : existing.assigned_to;
    const priority = body.priority !== undefined ? validateEnum(body.priority, PRIORITIES, 'priority') : existing.priority;
    const status = body.status !== undefined ? validateEnum(body.status, TASK_STATUSES, 'status') : existing.status;
    const dueDate = body.due_date !== undefined ? requireString(body.due_date, 'Due date', 8, 30) : existing.due_date;

    db.prepare(`
      UPDATE tasks SET title = ?, description = ?, matter_id = ?, assigned_to = ?, priority = ?, status = ?, due_date = ?
      WHERE id = ?
    `).run(title, description, matterId, assignedTo, priority, status, dueDate, taskId);

    logActivity(user.id, 'updated task', 'task', taskId, title);
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && !action) {
    if (!hasRole(user, ['admin', 'managing_partner']) && existing.created_by !== user.id) {
      return sendError(res, 403, 'Insufficient permissions to delete this task.');
    }
    db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
    logActivity(user.id, 'deleted task', 'task', taskId, existing.title);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Task endpoint not found');
}

module.exports = { handleTasks };
