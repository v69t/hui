// aimbot.js — bootstrap: rewrite cross-origin deadshot.io traffic through Railway
(function () {
  const P = location.origin;
  const DS = /^https?:\/\/([a-z0-9-]+\.)*deadshot\.io(:\d+)?(\/|$)/i;
  const WS = /^wss?:\/\/([a-z0-9-]+\.)*deadshot\.io(:\d+)?(\/|$)/i;

  function log(...a) {
    console.log('[BOOT]', ...a);
    if (window.__BOOT_LOG) window.__BOOT_LOG.push(a.join(' '));
  }
  window.__BOOT_LOG = [];

  function routeHttp(raw) {
    let u;
    try { u = new URL(raw, location.href); } catch { return raw; }
    if (u.origin === P) return raw;
    if (!DS.test(u.href)) return raw;
    return P + '/__proxy?url=' + encodeURIComponent(u.href);
  }

  function routeWs(raw) {
    let u;
    try { u = new URL(raw, location.href); } catch { return raw; }
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return raw;
    if (!WS.test(u.href)) {
      if (u.host === location.host) {
        // relative WS => assume deadshot.io
        u = new URL(u.pathname + u.search, 'https://deadshot.io');
      } else {
        return raw;
      }
    }
    const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return wsProto + '//' + location.host + '/__ws?url=' + encodeURIComponent(u.href);
  }

  // fetch
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      if (typeof input === 'string') {
        input = routeHttp(input);
      } else if (input instanceof Request) {
        const routed = routeHttp(input.url);
        if (routed !== input.url) input = new Request(routed, input);
      }
    } catch (e) {}
    return origFetch.call(this, input, init);
  };

  // XHR
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try { arguments[1] = routeHttp(url); } catch (e) {}
    return origOpen.apply(this, arguments);
  };

  // WebSocket
  const OrigWS = window.WebSocket;
  function PatchedWS(url, protocols) {
    const routed = routeWs(url);
    log('WS', url, '=>', routed);
    return protocols ? new OrigWS(routed, protocols) : new OrigWS(routed);
  }
  PatchedWS.prototype = OrigWS.prototype;
  PatchedWS.CONNECTING = OrigWS.CONNECTING;
  PatchedWS.OPEN = OrigWS.OPEN;
  PatchedWS.CLOSING = OrigWS.CLOSING;
  PatchedWS.CLOSED = OrigWS.CLOSED;
  window.WebSocket = PatchedWS;

  // EventSource
  if (window.EventSource) {
    const OrigES = window.EventSource;
    window.EventSource = function (url, cfg) {
      return new OrigES(routeHttp(url), cfg);
    };
    window.EventSource.prototype = OrigES.prototype;
  }

  log('bootstrap active');
})();
