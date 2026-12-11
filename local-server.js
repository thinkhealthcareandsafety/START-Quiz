// Minimal local Vercel-function adapter for Windows and offline development.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

process.env.START_TRIAGE_LOCAL = '1';
process.env.NODE_ENV = 'development';
process.env.ADMIN_KEY ||= '9999';

const root = path.join(__dirname, 'public');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const routes = {
  '/api/quiz': require('./api/quiz'),
  '/api/submit': require('./api/submit'),
  '/api/results': require('./api/results'),
};

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/api/')) {
    const handler = routes[pathname];
    if (!handler) return send(res, 404, JSON.stringify({ error: 'Not found.' }));
    let raw = '';
    try {
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16_384) return send(res, 413, JSON.stringify({ error: 'Request is too large.' }));
      }
      req.body = raw ? JSON.parse(raw) : {};
    } catch { return send(res, 400, JSON.stringify({ error: 'Invalid request body.' })); }
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      setHeader() { return this; },
      json(data) { send(res, this.statusCode, JSON.stringify(data)); return this; },
      end(data = '') { send(res, this.statusCode, data); return this; },
    };
    try { await handler(req, response); }
    catch (error) { console.error('Local API error:', error.message); if (!res.headersSent) send(res, 500, JSON.stringify({ error: 'Unexpected server error.' })); }
    return;
  }

  if (pathname === '/lib' || pathname.startsWith('/lib/')) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  let relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (relative === 'admin') relative = 'admin.html';
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  send(res, 200, fs.readFileSync(file), mime[path.extname(file)] || 'application/octet-stream');
});

const port = Number(process.env.PORT || 3001);
server.listen(port, '127.0.0.1', () => console.log(`START Triage local server: http://localhost:${port} (admin passcode: ${process.env.ADMIN_KEY})`));
