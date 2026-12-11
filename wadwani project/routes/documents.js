const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, UPLOADS_DIR } = require('../db/database');
const { canViewAllMatters, canAccessMatter, hasRole } = require('../lib/auth');
const { sendJson, sendError, parseMultipart } = require('../lib/http');
const { optionalString, validateEnum, validatePositiveInt } = require('../lib/validation');
const { logActivity, notifyMany } = require('../lib/audit');

const ACCESS_LEVELS = ['Firm', 'Assigned Only', 'Confidential', 'Admin Only'];
const ALLOWED_EXTS = new Set(['pdf', 'doc', 'docx', 'txt', 'rtf', 'csv', 'xlsx', 'png', 'jpg', 'jpeg']);

function canViewDocument(user, doc) {
  if (hasRole(user, ['admin', 'managing_partner'])) return true;
  if (doc.access_level === 'Admin Only') return false;
  if (doc.uploaded_by === user.id) return true;
  if (doc.access_level === 'Firm') return true;
  if (doc.matter_id && canAccessMatter(user, doc.matter_id)) return true;
  return false;
}

async function handleDocuments(req, res, pathname, query, user) {
  if (!user) return sendError(res, 401, 'Authentication required');

  if (req.method === 'GET' && pathname === '/api/documents') {
    const search = (query.get('search') || '').trim();
    const category = (query.get('category') || '').trim();
    const matterId = query.get('matter_id');

    const where = ['1=1'];
    const params = [];

    if (category) {
      where.push('d.category = ?');
      params.push(category);
    }
    if (matterId) {
      where.push('d.matter_id = ?');
      params.push(Number(matterId));
    }
    if (search) {
      where.push('(d.title LIKE ? OR d.file_name LIKE ? OR d.category LIKE ? OR m.title LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const rows = db.prepare(`
      SELECT d.*, m.title AS matter_title, m.reference_number AS matter_ref,
             c.name AS client_name, u.full_name AS uploader_name
      FROM documents d
      LEFT JOIN matters m ON d.matter_id = m.id
      LEFT JOIN clients c ON d.client_id = c.id
      JOIN users u ON d.uploaded_by = u.id
      WHERE ${where.join(' AND ')}
      ORDER BY d.created_at DESC, d.id DESC
    `).all(...params);

    const visible = rows.filter((doc) => canViewDocument(user, doc));
    return sendJson(res, 200, { documents: visible });
  }

  if (req.method === 'POST' && pathname === '/api/documents') {
    const { fields, files } = await parseMultipart(req);
    if (!files.length) return sendError(res, 400, 'Please select a file to upload.');

    const file = files[0];
    const ext = path.extname(file.filename).replace('.', '').toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return sendError(res, 400, `Unsupported file format (.${ext}). Supported: PDF, DOC, DOCX, TXT, RTF, XLSX, CSV, PNG, JPG.`);
    }

    const title = optionalString(fields.title, 200) || file.filename;
    const category = optionalString(fields.category, 80) || 'Legal Filing';
    const matterId = validatePositiveInt(fields.matter_id, 'Matter', false);
    let clientId = validatePositiveInt(fields.client_id, 'Client', false);
    const accessLevel = validateEnum(fields.access_level, ACCESS_LEVELS, 'access level', 'Firm');
    const description = optionalString(fields.description, 1000);

    if (matterId) {
      const m = db.prepare('SELECT id, client_id, title, lead_lawyer_id FROM matters WHERE id = ?').get(matterId);
      if (!m) return sendError(res, 404, 'Related matter not found');
      if (!canAccessMatter(user, matterId)) return sendError(res, 403, 'No access to upload to this matter.');
      if (!clientId) clientId = m.client_id;
    }

    const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, storedName), file.data);

    const info = db.prepare(`
      INSERT INTO documents (title, file_name, stored_name, file_ext, mime_type, file_size, category, matter_id, client_id, uploaded_by, access_level, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, file.filename, storedName, ext, file.contentType, file.data.length, category, matterId, clientId, user.id, accessLevel, description);

    const docId = Number(info.lastInsertRowid);
    let matterTitle = 'General Repository';
    if (matterId) {
      const m = db.prepare('SELECT title, lead_lawyer_id FROM matters WHERE id = ?').get(matterId);
      if (m) {
        matterTitle = m.title;
        if (m.lead_lawyer_id && m.lead_lawyer_id !== user.id) {
          notifyMany([m.lead_lawyer_id], 'New Document Uploaded', `${user.full_name} uploaded "${title}" to ${m.title}.`, 'document', 'documents', docId);
        }
      }
    }

    logActivity(user.id, 'uploaded a document to', 'matter', matterId, matterTitle, title);
    const created = db.prepare(`
      SELECT d.*, m.title AS matter_title, u.full_name AS uploader_name
      FROM documents d LEFT JOIN matters m ON d.matter_id = m.id JOIN users u ON d.uploaded_by = u.id
      WHERE d.id = ?
    `).get(docId);

    return sendJson(res, 201, { document: created });
  }

  const match = pathname.match(/^\/api\/documents\/(\d+)(?:\/(download|preview))?$/);
  if (!match) return sendError(res, 404, 'Document endpoint not found');
  const docId = Number(match[1]);
  const action = match[2];

  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
  if (!doc) return sendError(res, 404, 'Document not found');
  if (!canViewDocument(user, doc)) return sendError(res, 403, 'You do not have permission to access this document.');

  const filePath = path.join(UPLOADS_DIR, doc.stored_name);

  if (req.method === 'GET' && action === 'download') {
    if (!fs.existsSync(filePath)) return sendError(res, 404, 'File missing on disk');
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': doc.mime_type || 'application/octet-stream',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${encodeURIComponent(doc.file_name)}"`,
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  if (req.method === 'GET' && action === 'preview') {
    if (!fs.existsSync(filePath)) return sendError(res, 404, 'File missing on disk');
    const stat = fs.statSync(filePath);
    if (doc.file_ext === 'pdf' || ['png', 'jpg', 'jpeg'].includes(doc.file_ext)) {
      const mime = doc.file_ext === 'pdf' ? 'application/pdf' : doc.mime_type;
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Content-Disposition': 'inline',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
    // For text-based or seeded docx text previews
    const buf = fs.readFileSync(filePath);
    const isLikelyText = doc.stored_name.endsWith('.txt') || ['txt', 'csv', 'rtf'].includes(doc.file_ext);
    if (isLikelyText) {
      return sendJson(res, 200, { preview_type: 'text', content: buf.toString('utf8'), document: doc });
    }
    return sendJson(res, 200, {
      preview_type: 'metadata',
      message: `Binary ${doc.file_ext.toUpperCase()} document (${(doc.file_size / 1024).toFixed(1)} KB). Click Download to open in Word or compatible viewer.`,
      document: doc,
    });
  }

  if (req.method === 'DELETE' && !action) {
    if (!hasRole(user, ['admin', 'managing_partner']) && doc.uploaded_by !== user.id) {
      return sendError(res, 403, 'You do not have permission to delete this document.');
    }
    db.prepare('DELETE FROM documents WHERE id = ?').run(docId);
    if (fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
    logActivity(user.id, 'deleted document', 'document', docId, doc.title);
    return sendJson(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Document endpoint not found');
}

module.exports = { handleDocuments };
