'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { WsServer } = require('./ws-lite');
const { Tap10Store } = require('./store');
const { PkManager } = require('./pk-manager');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (_err) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createAppServer(options = {}) {
  const webRoot = options.webRoot || path.join(__dirname, '..', 'web');
  const store = options.store || new Tap10Store(options.storePath);
  const pkManager = new PkManager(store);

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsed.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    if (pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'tap10-challenge',
        onlineCount: pkManager.getOnlineCount(),
        uptimeSec: Math.floor(process.uptime())
      });
    }

    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      const userId = parsed.searchParams.get('userId') || '';
      const period = parsed.searchParams.get('period') || 'day';
      return sendJson(res, 200, {
        ok: true,
        onlineCount: pkManager.getOnlineCount(),
        leaderboard: store.getLeaderboard({ period, userId, limit: 50 }),
        posts: store.listPosts({ userId, limit: 30 }).list
      });
    }

    if (pathname === '/api/leaderboard' && req.method === 'GET') {
      const period = parsed.searchParams.get('period') || 'all';
      const userId = parsed.searchParams.get('userId') || '';
      const limit = Number(parsed.searchParams.get('limit') || 50);
      return sendJson(res, 200, Object.assign({
        ok: true,
        onlineCount: pkManager.getOnlineCount()
      }, store.getLeaderboard({ period, userId, limit })));
    }

    if (pathname === '/api/score' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = store.submitScore(body);
        return sendJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (pathname === '/api/posts' && req.method === 'GET') {
      const userId = parsed.searchParams.get('userId') || '';
      const limit = Number(parsed.searchParams.get('limit') || 30);
      return sendJson(res, 200, Object.assign({ ok: true }, store.listPosts({ userId, limit })));
    }

    if (pathname === '/api/posts' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = store.createPost(body);
        return sendJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    const likeMatch = pathname.match(/^\/api\/posts\/([^/]+)\/like$/);
    if (likeMatch && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = store.toggleLike({ postId: likeMatch[1], userId: body.userId });
        return sendJson(res, result.ok ? 200 : 404, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (pathname === '/api/challenges' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = store.createChallenge(body);
        return sendJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    const challengeAttemptMatch = pathname.match(/^\/api\/challenges\/([^/]+)\/attempt$/);
    if (challengeAttemptMatch && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = store.recordChallengeAttempt(challengeAttemptMatch[1], body);
        return sendJson(res, result.ok ? 200 : 404, result);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    const challengeGetMatch = pathname.match(/^\/api\/challenges\/([^/]+)$/);
    if (challengeGetMatch && req.method === 'GET') {
      const challenge = store.getChallenge(challengeGetMatch[1]);
      if (!challenge) {
        return sendJson(res, 404, { ok: false, error: '约战链接不存在或已过期' });
      }
      return sendJson(res, 200, { ok: true, challenge });
    }

    // Serve static files from web/
    const relPath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    let fullPath = path.join(webRoot, safePath);
    if (!fullPath.startsWith(webRoot)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
      fullPath = path.join(fullPath, 'index.html');
    }
    if (!fs.existsSync(fullPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    fs.createReadStream(fullPath).pipe(res);
  });

  const wss = new WsServer(server, '/ws');
  wss.on('connection', (ws) => {
    pkManager.attach(ws);
  });

  return { server, wss, store, pkManager };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  const { server } = createAppServer();
  server.listen(port, '0.0.0.0', () => {
    console.log('[tap10-challenge] server listening on http://0.0.0.0:' + port);
  });
}

module.exports = { createAppServer };
