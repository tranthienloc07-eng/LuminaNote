const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function readRequestBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('Payload quá lớn'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function listenOnPreferredPort(server, ports) {
  return new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      const port = idx < ports.length ? ports[idx++] : 0;
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && port !== 0) {
          tryNext();
        } else {
          reject(err);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };
    tryNext();
  });
}

async function startLocalAppServer({ distDir, getCloudApiBaseUrl }) {
  const resolvedRoot = path.resolve(distDir);
  const indexHtmlPath = path.join(resolvedRoot, 'index.html');

  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = req.url || '/';
      const parsed = new URL(rawUrl, 'http://127.0.0.1');
      const pathname = decodeURIComponent(parsed.pathname);

      if (pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, desktop: true });
      }

      if (pathname.startsWith('/api/ai/') && req.method === 'POST') {
        const baseUrl = String(getCloudApiBaseUrl() || '').trim().replace(/\/+$/, '');
        if (!baseUrl) {
          return sendJson(res, 503, {
            error:
              'Chưa cấu hình địa chỉ máy chủ AI đám mây trong mục Cài đặt -> Ứng dụng Desktop.',
          });
        }
        const bodyText = await readRequestBody(req);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        try {
          const upstream = await fetch(`${baseUrl}${pathname}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: bodyText,
            signal: controller.signal,
          });
          const respText = await upstream.text();
          res.writeHead(upstream.status, {
            'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
          });
          res.end(respText);
        } catch {
          sendJson(res, 503, {
            error:
              'Không thể kết nối máy chủ AI đám mây. Hãy kiểm tra Internet hoặc URL máy chủ trong Cài đặt.',
          });
        } finally {
          clearTimeout(timer);
        }
        return;
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const candidatePath = path.resolve(resolvedRoot, relPath);

      let filePath = null;
      if (candidatePath.startsWith(resolvedRoot) && fs.existsSync(candidatePath)) {
        const stat = fs.statSync(candidatePath);
        if (stat.isFile()) {
          filePath = candidatePath;
        }
      }

      if (!filePath) {
        if (!fs.existsSync(indexHtmlPath)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Không tìm thấy tệp giao diện LuminaNote.');
          return;
        }
        filePath = indexHtmlPath;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutableAsset = filePath.includes(`${path.sep}assets${path.sep}`);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Lỗi máy chủ cục bộ.');
    }
  });

  const preferredPorts = [41739, 41740, 41741, 41742, 41743];
  const port = await listenOnPreferredPort(server, preferredPorts);

  return {
    port,
    origin: `http://localhost:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}

module.exports = { startLocalAppServer };
