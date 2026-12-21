const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const axios = require('axios');

const app = express();
const UPSTREAM = 'https://deadshot.io';
const PORT = process.env.PORT || 3000;

// serve our aimbot script
app.get('/aimbot.js', (req, res) => {
  res.type('application/javascript');
  res.sendFile(__dirname + '/aimbot.js');
});

// proxy WebSocket + everything else
app.use('/', createProxyMiddleware({
  target: UPSTREAM,
  changeOrigin: true,
  ws: true,
  secure: false,
  selfHandleResponse: false,
  onProxyReq: (proxyReq) => {
    proxyReq.setHeader('origin', UPSTREAM);
    proxyReq.setHeader('referer', UPSTREAM + '/');
  },
  onProxyRes: (proxyRes, req, res) => {
    // rewrite only HTML responses to inject the script
    const ct = proxyRes.headers['content-type'] || '';
    if (!ct.includes('text/html')) return;
    let body = [];
    proxyRes.on('data', (c) => body.push(c));
    proxyRes.on('end', () => {
      let html = Buffer.concat(body).toString('utf8');
      html = html.replace('</body>', '<script src="/aimbot.js"></script></body>');
      delete proxyRes.headers['content-length'];
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      res.end(html);
    });
  }
}));

app.listen(PORT, () => console.log('proxy on ' + PORT));
