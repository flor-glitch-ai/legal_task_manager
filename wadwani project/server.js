const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

const { db, UPLOADS_DIR } = require('./db/database');
const { seedIfEmpty } = require('./db/seed');
const { getAuthenticatedUser } = require('./lib/auth');
const { sendJson, sendError, serveStatic } = require('./lib/http');

const { handleAuth } = require('./routes/auth');
const { handleDashboard } = require('./routes/dashboard');
const { handleMatters } = require('./routes/matters');
const { handleClients } = require('./routes/clients');
const { handleDocuments } = require('./routes/documents');
const { handleTasks } = require('./routes/tasks');
const { handleCalendar } = require('./routes/calendar');
const { handleTeam } = require('./routes/team');
const { handleNotifications } = require('./routes/notifications');
const { handleReports } = require('./routes/reports');
const { handleSettings } = require('./routes/settings');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Seed database with demo data on first run
seedIfEmpty();

async function requestHandler(req, res) {
  const parsedUrl = new URL(req.url, 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/\/$/, '') || '/';
  const query = parsedUrl.searchParams;

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  try {
    // --- Static file serving ---
    if (req.method === 'GET' && !pathname.startsWith('/api/') && !pathname.startsWith('/uploads/')) {
      // SPA routing: serve index.html for all non-asset paths
      const filePath = path.join(PUBLIC_DIR, pathname);
      const ext = path.extname(pathname);

      if (ext && ext !== '.html') {
        if (serveStatic(res, filePath)) return;
      }

      const indexPath = path.join(PUBLIC_DIR, 'index.html');
      if (serveStatic(res, indexPath)) return;
      return sendError(res, 404, 'Not found');
    }

    // --- Protected upload serving ---
    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
      const user = getAuthenticatedUser(req);
      if (!user) return sendError(res, 401, 'Authentication required');
      const fname = path.basename(pathname);
      const filePath = path.join(UPLOADS_DIR, fname);
      if (serveStatic(res, filePath)) return;
      return sendError(res, 404, 'File not found');
    }

    // --- API routing ---
    const user = getAuthenticatedUser(req);

    // Allow auth endpoints without session
    if (pathname.startsWith('/api/auth')) {
      return await handleAuth(req, res, pathname, user);
    }

    if (pathname.startsWith('/api/dashboard') || pathname === '/api/search') {
      return await handleDashboard(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/matters')) {
      return await handleMatters(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/clients')) {
      return await handleClients(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/documents')) {
      return await handleDocuments(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/tasks') || pathname.startsWith('/api/deadlines')) {
      return await handleTasks(req, res, pathname, query, user);
    }

    if (
      pathname.startsWith('/api/calendar') ||
      pathname.startsWith('/api/hearings') ||
      pathname.startsWith('/api/appointments')
    ) {
      return await handleCalendar(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/team') || pathname === '/api/roles') {
      return await handleTeam(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/notifications')) {
      return await handleNotifications(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/reports')) {
      return await handleReports(req, res, pathname, query, user);
    }

    if (pathname.startsWith('/api/settings') || pathname === '/api/announcements') {
      return await handleSettings(req, res, pathname, query, user);
    }

    return sendError(res, 404, `API endpoint not found: ${pathname}`);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Error on ${req.method} ${pathname}:`, err.message);
    if (!res.headersSent) {
      const isValidationError =
        err.message &&
        (err.message.includes('required') ||
          err.message.includes('Invalid') ||
          err.message.includes('must be') ||
          err.message.includes('already exists'));
      return sendError(res, isValidationError ? 400 : 500, err.message || 'Internal server error');
    }
  }
}

const server = http.createServer(requestHandler);

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('\n╔══════════════════════════════════════════════════╗');
    console.log('║   HARBOR & STONE LLP – LEGAL TASK MANAGER         ║');
    console.log('║   Legal Task Manager v1.0                          ║');
    console.log('╠══════════════════════════════════════════════════╣');
    console.log(`║   Server: http://localhost:${PORT}                     ║`);
    console.log('║                                                    ║');
    console.log('║   Demo Credentials (all roles):                   ║');
    console.log('║   Email:    jordan.miller@harborstone.law          ║');
    console.log('║   Password: LawFirm2026!                           ║');
    console.log('╚══════════════════════════════════════════════════╝\n');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[ERROR] Port ${PORT} is already in use. Try a different port:\n  PORT=3001 node server.js\n`);
    } else {
      console.error('[ERROR]', err);
    }
    process.exit(1);
  });

  process.on('SIGINT', () => {
    server.close(() => {
      db.close();
      console.log('\nServer shut down gracefully.');
      process.exit(0);
    });
  });
}

module.exports = { server, requestHandler };
