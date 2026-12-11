const crypto = require('node:crypto');
const { db } = require('../db/database');

const SESSION_SECRET = process.env.SESSION_SECRET || 'harbor-stone-llp-secret-key-2026-secure';
const COOKIE_NAME = 'lfms_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  const session = verifySession(token);
  if (!session || !session.userId) return null;

  const user = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.role_id, u.title, u.department, u.phone, u.avatar_initials, u.status,
           r.name AS role_name, r.slug AS role_slug, r.permissions_json
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.id = ? AND u.status = 'Active'
  `).get(session.userId);

  if (!user) return null;
  try {
    user.permissions = JSON.parse(user.permissions_json || '{}');
  } catch {
    user.permissions = {};
  }
  delete user.permissions_json;
  return user;
}

function setSessionCookie(res, userId) {
  const token = signSession({
    userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  });
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

function hasRole(user, allowedSlugs) {
  if (!user) return false;
  return allowedSlugs.includes(user.role_slug);
}

function canViewAllMatters(user) {
  return hasRole(user, ['admin', 'managing_partner']);
}

function canAccessMatter(user, matterId) {
  if (!user) return false;
  if (canViewAllMatters(user)) return true;
  if (user.role_slug === 'staff') return true; // Staff assists across permitted matters
  const assigned = db.prepare(`
    SELECT 1 FROM matters m
    LEFT JOIN matter_assignments ma ON ma.matter_id = m.id AND ma.user_id = ?
    WHERE m.id = ? AND (m.lead_lawyer_id = ? OR ma.user_id IS NOT NULL OR m.created_by = ?)
  `).get(user.id, matterId, user.id, user.id);
  return Boolean(assigned);
}

module.exports = {
  hashPassword,
  verifyPassword,
  getAuthenticatedUser,
  setSessionCookie,
  clearSessionCookie,
  hasRole,
  canViewAllMatters,
  canAccessMatter,
};
