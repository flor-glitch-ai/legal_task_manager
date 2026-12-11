const { db } = require('../db/database');
const { hasRole } = require('../lib/auth');
const { sendJson, sendError, parseJsonBody } = require('../lib/http');
const { requireString, optionalString, validateEmail, validateEnum } = require('../lib/validation');
const { logActivity, notifyAdminsAndPartners } = require('../lib/audit');

const CLIENT_TYPES = ['Corporate', 'Individual', 'Government', 'Non-Profit'];
const CLIENT_STATUSES = ['Active', 'Inactive', 'Prospect'];

async function handleClients(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/clients') {
    const search = (query.get('search') || '').trim();
    const status = (query.get('status') || '').trim();
    const clientType = (query.get('client_type') || '').trim();

    const where = ['1=1'];
    const params = [];
    if (status) {
      where.push('c.status = ?');
      params.push(status);
    }
    if (clientType) {
      where.push('c.client_type = ?');
      params.push(clientType);
    }
    if (search) {
      where.push('(c.name LIKE ? OR c.company_name LIKE ? OR c.email LIKE ? OR c.primary_contact LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const clients = db.prepare(`
      SELECT c.*,
             (SELECT COUNT(*) FROM matters m WHERE m.client_id = c.id AND m.status != 'Archived') AS matter_count,
             (SELECT COUNT(*) FROM documents d WHERE d.client_id = c.id) AS document_count
      FROM clients c
      WHERE ${where.join(' AND ')}
      ORDER BY c.name ASC
    `).all(...params);

    return sendJson(res, 200, { clients });
  }

  if (req.method === 'POST' && pathname === '/api/clients') {
    const body = await parseJsonBody(req);
    const name = requireString(body.name, 'Client name', 2, 160);
    const companyName = optionalString(body.company_name, 160);
    const clientType = validateEnum(body.client_type, CLIENT_TYPES, 'client type', 'Corporate');
    const email = validateEmail(body.email, 'Email');
    const phone = optionalString(body.phone, 50);
    const address = optionalString(body.address, 300);
    const taxId = optionalString(body.tax_id, 60);
    const primaryContact = optionalString(body.primary_contact, 120);
    const notes = optionalString(body.notes, 2000);
    const status = validateEnum(body.status, CLIENT_STATUSES, 'status', 'Active');

    const info = db.prepare(`
      INSERT INTO clients (name, company_name, client_type, email, phone, address, tax_id, primary_contact, notes, status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(name, companyName, clientType, email, phone, address, taxId, primaryContact, notes, status, user.id);

    const clientId = Number(info.lastInsertRowid);
    logActivity(user.id, 'registered a new client', 'client', clientId, name, clientType);
    notifyAdminsAndPartners(user.id, 'New Client Registered', `${user.full_name} registered client "${name}".`, 'info', 'clients', clientId);

    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    return sendJson(res, 201, { client });
  }

  const match = pathname.match(/^\/api\/clients\/(\d+)$/);
  if (!match) return sendError(res, 404, 'Client endpoint not found');
  const clientId = Number(match[1]);
  const existing = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
  if (!existing) return sendError(res, 404, 'Client not found');

  if (req.method === 'GET') {
    const matters = db.prepare(`
      SELECT m.*, u.full_name AS lead_lawyer_name
      FROM matters m LEFT JOIN users u ON m.lead_lawyer_id = u.id
      WHERE m.client_id = ? AND m.status != 'Archived'
      ORDER BY m.updated_at DESC
    `).all(clientId);

    const documents = db.prepare(`
      SELECT d.*, m.title AS matter_title, u.full_name AS uploader_name
      FROM documents d
      LEFT JOIN matters m ON d.matter_id = m.id
      JOIN users u ON d.uploaded_by = u.id
      WHERE d.client_id = ?
      ORDER BY d.created_at DESC
    `).all(clientId);

    return sendJson(res, 200, { client: existing, matters, documents });
  }

  if (req.method === 'PUT') {
    const body = await parseJsonBody(req);
    const name = body.name !== undefined ? requireString(body.name, 'Client name', 2, 160) : existing.name;
    const companyName = body.company_name !== undefined ? optionalString(body.company_name, 160) : existing.company_name;
    const clientType = body.client_type !== undefined ? validateEnum(body.client_type, CLIENT_TYPES, 'client type') : existing.client_type;
    const email = body.email !== undefined ? validateEmail(body.email, 'Email') : existing.email;
    const phone = body.phone !== undefined ? optionalString(body.phone, 50) : existing.phone;
    const address = body.address !== undefined ? optionalString(body.address, 300) : existing.address;
    const taxId = body.tax_id !== undefined ? optionalString(body.tax_id, 60) : existing.tax_id;
    const primaryContact = body.primary_contact !== undefined ? optionalString(body.primary_contact, 120) : existing.primary_contact;
    const notes = body.notes !== undefined ? optionalString(body.notes, 2000) : existing.notes;
    const status = body.status !== undefined ? validateEnum(body.status, CLIENT_STATUSES, 'status') : existing.status;

    db.prepare(`
      UPDATE clients
      SET name = ?, company_name = ?, client_type = ?, email = ?, phone = ?, address = ?, tax_id = ?,
          primary_contact = ?, notes = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(name, companyName, clientType, email, phone, address, taxId, primaryContact, notes, status, clientId);

    logActivity(user.id, 'updated client record', 'client', clientId, name);
    const updated = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId);
    return sendJson(res, 200, { client: updated });
  }

  if (req.method === 'DELETE') {
    if (!hasRole(user, ['admin', 'managing_partner'])) {
      return sendError(res, 403, 'Only Administrators and Managing Partners can deactivate clients.');
    }
    db.prepare("UPDATE clients SET status = 'Inactive', updated_at = datetime('now') WHERE id = ?").run(clientId);
    logActivity(user.id, 'deactivated client', 'client', clientId, existing.name);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Client endpoint not found');
}

module.exports = { handleClients };
