const express = require('express');
const http = require('http');
const httpProxy = require('http-proxy');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
const server = http.createServer(app);

const DEADSHOT = /^https?:\/\/([a-z0-9-]+\.)*deadshot\.io(:\d+)?\//i;

app.get('/aimbot.js', (req, res) => {
  res.type('application/javascript');
  res.sendFile(__dirname + '/aimbot.js');
});

// generic API proxy: /__proxy?url=https%3A%2F%2Fmatchmaking.deadshot.io%2Fattest
const apiProxy = httpProxy.createProxyServer({
  changeOrigin: true,
  secure: false,
  xfwd: true
});

apiProxy.on('proxyRes', (proxyRes, req, res) => {
  proxyRes.headers['access-control-allow-origin'] = req.headers.origin || '*';
  proxyRes.headers['access-control-allow-credentials'] = 'true';
  proxyRes.headers['access-control-allow-headers'] = req.headers['access-control-request-headers'] || '*';
});

apiProxy.on('error', (err, req, res) => {
  console.error('apiProxy error:', err.message);
  if (res && !res.headersSent) res.status(502).end('proxy error');
});

app.use('/__proxy', (req, res) => {
  const raw = req.query.url;
  if (!raw || !DEADSHOT.test(raw)) return res.status(400).end('bad target');

  let u;
  try { u = new URL(raw); } catch { return res.status(400).end('bad url'); }

  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();

  req.url = u.pathname + u.search;
  apiProxy.web(req, res, {
    target: u.origin,
    headers: {
      origin: 'https://deadshot.io',
      referer: 'https://deadshot.io/'
    },
    preserveHeaderKeyCase: true
  });
});

// main site: inject aimbot at top of <head>, not </body>
app.use('/', createProxyMiddleware({
  target: 'https://deadshot.io',
  changeOrigin: true,
  ws: false,
  secure: false,
  selfHandleResponse: true,
  onProxyReq: (proxyReq) => {
    proxyReq.setHeader('accept-encoding', 'identity');
    proxyReq.setHeader('origin', 'https://deadshot.io');
    proxyReq.setHeader('referer', 'https://deadshot.io/');
  },
  onProxyRes: (proxyRes, req, res) => {
    const ct = String(proxyRes.headers['content-type'] || '');
    if (!ct.includes('text/html')) {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      return proxyRes.pipe(res);
    }

    const chunks = [];
    proxyRes.on('data', (c) => chunks.push(c));
    proxyRes.on('end', () => {
      let html = Buffer.concat(chunks).toString('utf8');
      html = html.replace(/<head([^>]*)>/i, '<head$1><script src="/aimbot.js"></script>');

      delete proxyRes.headers['content-security-policy'];
      delete proxyRes.headers['content-security-policy-report-only'];
      delete proxyRes.headers['content-length'];

      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      res.end(html);
    });
  }
}));

// WebSocket proxy: wss://railway/__ws?url=wss%3A%2F%2Feu_rp.deadshot.io%2F...
server.on('upgrade', (req, socket, head) => {
  try {
    const u = new URL(req.url, 'https://x');
    if (u.pathname !== '/__ws') return socket.destroy();

    const raw = decodeURIComponent(u.searchParams.get('url') || '');
    if (!/^wss?:\/\/([a-z0-9-]+\.)*deadshot\.io(:\d+)?\//i.test(raw)) {
      return socket.destroy();
    }

    const target = new URL(raw);
    req.url = target.pathname + target.search;

    apiProxy.ws(req, socket, head, {
      target: target.origin,
      changeOrigin: true,
      headers: {
        origin: 'https://deadshot.io',
        referer: 'https://deadshot.io/'
      }
    });
  } catch (e) {
    socket.destroy();
  }
});

server.listen(process.env.PORT || 3000, () => {
  console.log('proxy on ' + (process.env.PORT || 3000));
});
