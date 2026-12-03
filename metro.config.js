// Jen pro náhled na webu při vývoji: s FILMOVNA_PROXY=http://127.0.0.1:8799 přepošle Metro
// požadavky /api/* na Filmovnu, takže prohlížeč nenarazí na CORS. Do iPhonu se nic z toho nedostane.
const http = require('http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const cil = process.env.FILMOVNA_PROXY;

if (cil) {
  const target = new URL(cil);
  const puvodni = config.server?.enhanceMiddleware;
  config.server = {
    ...config.server,
    enhanceMiddleware: (middleware, server) => {
      const dalsi = puvodni ? puvodni(middleware, server) : middleware;
      return (req, res, next) => {
        if (!req.url.startsWith('/api/')) return dalsi(req, res, next);
        const headers = { ...req.headers, host: target.host };
        delete headers.origin;
        delete headers.referer;
        const up = http.request(
          { hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers },
          answer => { res.writeHead(answer.statusCode, answer.headers); answer.pipe(res); },
        );
        up.on('error', () => {
          res.writeHead(502, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Testovací Filmovna neběží.' }));
        });
        req.pipe(up);
        return undefined;
      };
    },
  };
}

module.exports = config;
