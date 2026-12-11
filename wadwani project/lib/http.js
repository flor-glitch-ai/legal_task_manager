const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function readBodyBuffer(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large (max 25MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function parseJsonBody(req) {
  const buf = await readBodyBuffer(req, 2 * 1024 * 1024);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error('Invalid JSON payload');
  }
}

/**
 * Parses multipart/form-data without external dependencies.
 * Returns { fields: Record<string, string>, files: Array<{ fieldname, filename, contentType, data: Buffer }> }
 */
async function parseMultipart(req) {
  const ct = req.headers['content-type'] || '';
  const match = ct.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) throw new Error('Missing multipart boundary');
  const boundary = match[1] || match[2];
  const raw = await readBodyBuffer(req, 25 * 1024 * 1024);

  const boundaryBuf = Buffer.from(`--${boundary}`);
  const parts = [];
  let pos = raw.indexOf(boundaryBuf);

  while (pos !== -1) {
    const start = pos + boundaryBuf.length;
    if (raw.slice(start, start + 2).toString() === '--') break;
    const headerStart = raw[start] === 13 && raw[start + 1] === 10 ? start + 2 : start;
    const nextPos = raw.indexOf(boundaryBuf, headerStart);
    if (nextPos === -1) break;

    const partBuf = raw.slice(headerStart, nextPos - 2); // strip trailing \r\n
    const headerEnd = partBuf.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headersStr = partBuf.slice(0, headerEnd).toString('utf8');
      const content = partBuf.slice(headerEnd + 4);
      parts.push({ headersStr, content });
    }
    pos = nextPos;
  }

  const fields = {};
  const files = [];

  for (const part of parts) {
    const dispMatch = part.headersStr.match(/content-disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]*)")?/i);
    if (!dispMatch) continue;
    const fieldname = dispMatch[1];
    const filename = dispMatch[2];
    if (filename !== undefined) {
      const typeMatch = part.headersStr.match(/content-type:\s*([^\r\n]+)/i);
      files.push({
        fieldname,
        filename: path.basename(filename),
        contentType: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
        data: part.content,
      });
    } else {
      fields[fieldname] = part.content.toString('utf8');
    }
  }

  return { fields, files };
}

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

module.exports = {
  MIME_TYPES,
  sendJson,
  sendError,
  parseJsonBody,
  parseMultipart,
  serveStatic,
};
