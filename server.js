// 本機小伺服器：提供 index.html，並把「已擁有」存到 owned.json
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = 8765;
const DIR = __dirname;
const DATA = path.join(DIR, 'owned.json');
process.on('uncaughtException', e => { try { fs.writeFileSync(path.join(__dirname, 'error.log'), String(e && e.stack || e)); } catch (_) {} process.exit(1); });
const URL_ = `http://127.0.0.1:${PORT}/`;

let lastPing = Date.now();
let pinged = false;

function openBrowser() {
  if (process.env.POKEMON_NO_OPEN) return;
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    .filter(Boolean).map(p => path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    .find(fs.existsSync);
  if (edge) exec(`"${edge}" --app=${URL_}`);
  else exec(`start "" ${URL_}`);
}

function readOwned() {
  try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (_) { return { owned: [] }; }
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/ping') { lastPing = Date.now(); pinged = true; res.end('ok'); return; }
  if (url === '/api/owned' && req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(readOwned()));
    return;
  }
  if (url === '/api/owned' && req.method === 'PUT') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try {
        const list = JSON.parse(body).owned;
        if (!Array.isArray(list)) throw new Error('bad');
        const out = { owned: list.map(String), updatedAt: new Date().toISOString() };
        const tmp = DATA + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(out, null, 2), 'utf8');
        fs.renameSync(tmp, DATA);
        res.end('{"ok":true}');
      } catch (e) { res.statusCode = 400; res.end('{"ok":false}'); }
    });
    return;
  }
  if (url === '/' || url === '/index.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fs.readFileSync(path.join(DIR, 'index.html')));
    return;
  }
  if (url === '/max.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fs.readFileSync(path.join(DIR, 'max.html')));
    return;
  }
  if (['/now.js', '/now-data.js', '/max-data.js'].includes(url)) {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.end(fs.readFileSync(path.join(DIR, url.slice(1))));
    return;
  }
  res.statusCode = 404; res.end('not found');
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { openBrowser(); process.exit(0); } // 已在執行，直接開視窗
  else { console.error(e); process.exit(1); }
});

server.listen(PORT, '127.0.0.1', () => {
  openBrowser();
  setInterval(() => {
    const idle = Date.now() - lastPing;
    if ((pinged && idle > 20000) || (!pinged && idle > 90000)) process.exit(0);
  }, 5000);
});
