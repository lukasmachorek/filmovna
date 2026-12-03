import http from 'node:http';
import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { Store } from './storage.js';
import { Prehraj, Tmdb, refreshJellyfin, videoUrl, jellyfinHeaders, jellyfinHttpError } from './providers.js';
import { movieBase } from './naming.js';
import { Worker } from './worker.js';
import { Discovery } from './discovery.js';
import { SeerrSync, seerrUrl } from './seerr.js';
import { VersionFinder } from './versions.js';

const scrypt = promisify(scryptCallback);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
class ApiError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
function json(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }
async function body(req) {
  if (!String(req.headers['content-type']).includes('application/json')) throw new ApiError('Požadavek musí obsahovat JSON.', 415);
  let bytes = 0; const parts = [];
  for await (const chunk of req) { bytes += chunk.length; if (bytes > 32768) throw new ApiError('Požadavek je příliš velký.', 413); parts.push(chunk); }
  try { const value = JSON.parse(Buffer.concat(parts).toString()); if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error(); return value; }
  catch { throw new ApiError('Neplatný požadavek JSON.'); }
}
function textField(value, max = 200) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function safeError(err) {
  if (err instanceof TypeError || ['AbortError', 'TimeoutError'].includes(err.name)) return 'Služba neodpovídá. Ověř připojení a zkus to znovu.';
  if (err.code === 'EACCES') return 'Aplikace nemá přístup ke složce. Ověř oprávnění.';
  if (err.code === 'ENOENT') return 'Složka není dostupná. Ověř připojení disku.';
  return err.message || 'Požadavek se nezdařil.';
}
function jellyUrl(value) {
  let url; try { url = new URL(value); } catch { throw new ApiError('Zadej platnou adresu Jellyfinu, například http://192.168.1.10:8096.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new ApiError('Adresa Jellyfinu musí být HTTP nebo HTTPS bez hesla a parametrů.');
  return url.href.replace(/\/$/, '');
}

export async function createApp(options = {}) {
  const dataDir = resolve(options.dataDir || process.env.DATA_DIR || join(root, 'data'));
  const moviesDir = resolve(options.moviesDir || process.env.MOVIES_DIR || join(root, 'movies'));
  if (!options.moviesDir && !process.env.MOVIES_DIR) await fs.mkdir(moviesDir, { recursive: true });
  const store = new Store(dataDir);
  const prehraj = options.prehraj || new Prehraj(store);
  const tmdb = options.tmdb || new Tmdb(store);
  const discovery = options.discovery || new Discovery(store, tmdb, options.jellyfinFetcher);
  const versions = new VersionFinder(prehraj, tmdb, options.versions);
  const seerr = new SeerrSync(store, discovery, {fetcher: options.seerrFetcher, interval: options.seerrInterval});
  const worker = new Worker(store, prehraj, dataDir, moviesDir, options.workerDependencies);
  if (options.worker !== false) await worker.start();
  if (options.integrations !== false) seerr.start();
  const authAttempts = new Map();
  function session(req) {
    const token = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('filmovna_session='))?.slice('filmovna_session='.length);
    if (!token) return false;
    const hash = createHash('sha256').update(token).digest('hex');
    return store.get('sessions', []).some(item => item.hash === hash && item.expires > Date.now());
  }
  function setSession(req, res) {
    const token = randomBytes(32).toString('hex'); const expires = Date.now() + 7 * 86400000;
    const sessions = store.get('sessions', []).filter(x => x.expires > Date.now()).slice(-9);
    sessions.push({ hash: createHash('sha256').update(token).digest('hex'), expires }); store.set('sessions', sessions);
    res.setHeader('Set-Cookie', `filmovna_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${req.socket.encrypted ? '; Secure' : ''}`);
  }
  async function disk() {
    try {
      const result = await fs.statfs(moviesDir);
      let writable = true; try { await fs.access(moviesDir, 2); } catch { writable = false; }
      return { available: true, writable, free: result.bavail * result.bsize, total: result.blocks * result.bsize };
    } catch { return { available: false, writable: false, free: null, total: null }; }
  }
  async function library() {
    let entries; try { entries = await fs.readdir(moviesDir, { withFileTypes: true }); } catch { return []; }
    return entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).slice(0, 2000).map(e => {
      const match = e.name.match(/^(.*?)\s*\((\d{4})\)(?:\s*\[tmdbid-(\d+)\])?/);
      return { folder: e.name, title: match?.[1] || e.name, year: match ? Number(match[2]) : null, tmdbId: match?.[3] ? Number(match[3]) : null };
    }).sort((a, b) => a.title.localeCompare(b.title, 'cs'));
  }
  const staticFiles = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/index.html', ['index.html', 'text/html; charset=utf-8']], ['/app.js', ['app.js', 'text/javascript; charset=utf-8']], ['/styles.css', ['styles.css', 'text/css; charset=utf-8']], ['/icon.svg', ['icon.svg', 'image/svg+xml']], ['/fonts/inter-latin-ext.woff2', ['fonts/inter-latin-ext.woff2', 'font/woff2']], ['/fonts/inter-latin.woff2', ['fonts/inter-latin.woff2', 'font/woff2']], ['/fonts/bricolage-latin-ext.woff2', ['fonts/bricolage-latin-ext.woff2', 'font/woff2']], ['/fonts/bricolage-latin.woff2', ['fonts/bricolage-latin.woff2', 'font/woff2']]]);
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https://image.tmdb.org https://thumb.prehrajto.cz https://*.prehraj.to; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://localhost'); const path = url.pathname;
      if (!path.startsWith('/api/')) {
        const item = staticFiles.get(path);
        if (!item || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); res.end('Nenalezeno'); return; }
        const buffer = await fs.readFile(join(root, 'public', item[0]));
        res.writeHead(200, { 'Content-Type': item[1], 'Cache-Control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : buffer); return;
      }
      if (path === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true });
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) throw new ApiError('Nepovolený původ požadavku.', 403);
      if (['POST', 'PATCH', 'DELETE'].includes(req.method) && req.headers['x-filmovna'] !== '1') throw new ApiError('Chybí ověření požadavku.', 403);
      if (path === '/api/auth' && req.method === 'GET') return json(res, 200, { configured: !!store.get('password'), authenticated: session(req) });
      if (path === '/api/auth/login' && req.method === 'POST') {
        const ip = req.socket.remoteAddress;
        let attempt = authAttempts.get(ip) || { count: 0, since: Date.now() };
        if (Date.now() - attempt.since > 15 * 60000) attempt = { count: 0, since: Date.now() };
        if (attempt.count >= 10) throw new ApiError('Příliš mnoho pokusů. Zkus přihlášení za 15 minut.', 429);
        attempt.count++; if (authAttempts.size > 1000) authAttempts.clear(); authAttempts.set(ip, attempt);
        const input = await body(req); const password = input.password;
        if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new ApiError('Heslo musí mít 10 až 200 znaků.');
        const saved = store.get('password');
        const salt = saved?.salt || randomBytes(16).toString('hex');
        const hash = await scrypt(password, salt, 64);
        // Re-read after asynchronous hashing so only the first setup request wins.
        if (!saved && store.get('password')) throw new ApiError('Aplikace už má nastavené heslo. Přihlas se znovu.', 409);
        if (saved && !timingSafeEqual(hash, Buffer.from(saved.hash, 'hex'))) throw new ApiError('Nesprávné heslo.', 401);
        if (!saved) store.set('password', { salt, hash: hash.toString('hex') });
        authAttempts.delete(ip); setSession(req, res); return json(res, 200, { ok: true });
      }
      if (!session(req)) throw new ApiError('Přihlas se do Filmovny.', 401);
      if (path === '/api/auth/logout' && req.method === 'POST') {
        const raw = req.headers.cookie?.match(/(?:^|;\s*)filmovna_session=([^;]+)/)?.[1];
        const hash = createHash('sha256').update(raw || '').digest('hex'); store.set('sessions', store.get('sessions', []).filter(x => x.hash !== hash));
        res.setHeader('Set-Cookie', 'filmovna_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'); return json(res, 200, { ok: true });
      }
      if (path === '/api/state' && req.method === 'GET') {
        return json(res, 200, { jobs: store.jobs(), disk: await disk(), paused: store.get('paused', false), services: { prehraj: prehraj.hasSession(), prehrajEmail: store.get('prehrajEmail', ''), tmdb: !!store.secret('tmdbToken'), jellyfin: !!store.secret('jellyfinKey') && !!store.get('config', {}).jellyfinUrl }, config: { ...store.get('config', {}), moviesDir, displayPath: 'usb-hdd/media/movies' } });
      }
      if (path === '/api/library' && req.method === 'GET') return json(res, 200, { movies: await library() });
      if (path === '/api/preferences' && req.method === 'GET') return json(res, 200, { preferences: store.preferences() });
      if (path === '/api/seerr/status' && req.method === 'GET') return json(res, 200, seerr.status());
      if (path === '/api/seerr/sync' && req.method === 'POST') return json(res, 200, await seerr.sync());
      if (path === '/api/preferences' && req.method === 'POST') {
        const input = await body(req); const id = Number(input.tmdbId);
        if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !['saved', 'dismissed'].includes(input.status)) throw new ApiError('Neplatná volba filmu.');
        return json(res, 200, { preference: store.savePreference(await discovery.movie(id), input.status) });
      }
      const preference = path.match(/^\/api\/preferences\/(\d{1,10})$/);
      if (preference && req.method === 'DELETE') {
        const id = Number(preference[1]); if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError('Neplatné ID filmu.');
        store.removePreference(id); return json(res, 200, { ok: true });
      }
      if (path === '/api/discovery' && req.method === 'GET') {
        const page = Math.min(5, Math.max(1, Math.trunc(Number(url.searchParams.get('page'))) || 1));
        return json(res, 200, await discovery.feed(page));
      }
      if (path === '/api/discovery/refresh' && req.method === 'POST') return json(res, 200, await discovery.feed(1, true));
      if (path === '/api/search' && req.method === 'GET') {
        const q = textField(url.searchParams.get('q'), 150); if (q.length < 2) throw new ApiError('Napiš alespoň 2 znaky.');
        const page = Math.min(50, Math.max(1, Math.trunc(Number(url.searchParams.get('page'))) || 1));
        return json(res, 200, await prehraj.search(q, page));
      }
      if (path === '/api/versions' && req.method === 'GET') {
        const id = Number(url.searchParams.get('id'));
        if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError('Zadej platné TMDB ID filmu.');
        return json(res, 200, await versions.find(id));
      }
      if (path === '/api/metadata' && req.method === 'GET') {
        if (url.searchParams.has('id')) {
          const id = Number(url.searchParams.get('id'));
          if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError('Neplatné ID filmu.');
          return json(res, 200, { movies: [await discovery.movie(id)] });
        }
        const q = textField(url.searchParams.get('q'), 150); if (q.length < 2) throw new ApiError('Napiš název filmu.');
        return json(res, 200, { movies: await tmdb.search(q) });
      }
      if (path === '/api/source' && req.method === 'POST') {
        const input = await body(req); const url = videoUrl(input.url);
        return json(res, 200, { url, title: decodeURIComponent(new URL(url).pathname.split('/')[1]).replace(/-/g, ' '), id: new URL(url).pathname.split('/').pop() });
      }
      if (path === '/api/config' && req.method === 'PATCH') {
        const input = await body(req); const config = { ...store.get('config', {}) };
        if (input.seerrUrl !== undefined) config.seerrUrl = input.seerrUrl ? seerrUrl(textField(input.seerrUrl, 500)) : '';
        if (input.seerrApiKey !== undefined) {
          const value = textField(input.seerrApiKey, 4096); if (/[\r\n]/.test(value)) throw new ApiError('Neplatný API klíč Seerru.'); store.setSecret('seerrApiKey', value || null);
        }
        if (input.jellyfinUrl !== undefined) config.jellyfinUrl = input.jellyfinUrl ? jellyUrl(textField(input.jellyfinUrl, 500)) : '';
        if (input.tmdbToken !== undefined) {
          const value = textField(input.tmdbToken, 4096); if (/[\r\n]/.test(value)) throw new ApiError('Neplatný TMDB token.'); store.setSecret('tmdbToken', value || null);
        }
        if (input.jellyfinKey !== undefined) {
          const value = textField(input.jellyfinKey, 4096); if (/[\r\n]/.test(value)) throw new ApiError('Neplatný API klíč.'); store.setSecret('jellyfinKey', value || null);
        }
        store.set('config', config); return json(res, 200, { ok: true });
      }
      if (path === '/api/prehraj/login' && req.method === 'POST') {
        const input = await body(req);
        if (typeof input.token === 'string' && input.token.trim()) prehraj.setToken(input.token.trim());
        else {
          const email = textField(input.email, 255); if (!email.includes('@') || typeof input.password !== 'string' || !input.password || input.password.length > 1000) throw new ApiError('Vyplň e-mail a heslo k Přehraj.to.');
          await prehraj.login(email, input.password);
        }
        return json(res, 200, { ok: true });
      }
      if (path === '/api/prehraj/logout' && req.method === 'POST') { prehraj.logout(); return json(res, 200, { ok: true }); }
      if (path === '/api/connections/test' && req.method === 'POST') {
        const { service } = await body(req);
        if (service === 'tmdb') { await tmdb.movie(11); return json(res, 200, { message: 'TMDB je připojené.' }); }
        if (service === 'storage') { const result = await disk(); if (!result.available || !result.writable) throw new ApiError('Složka není dostupná pro zápis. Ověř připojení disku a oprávnění.'); return json(res, 200, { message: 'Složka je dostupná pro zápis.' }); }
        if (service === 'jellyfin') {
          const config = store.get('config', {}); const key = store.secret('jellyfinKey');
          if (!config.jellyfinUrl || !key) throw new ApiError('Nejdřív ulož adresu a API klíč Jellyfinu.');
          const response = await fetch(`${config.jellyfinUrl}/System/Info`, { headers: jellyfinHeaders(key), redirect: 'manual', signal: AbortSignal.timeout(15000) });
          if (!response.ok) { await response.body?.cancel(); throw new ApiError(jellyfinHttpError(response.status)); }
          let info;
          try { info = await response.json(); } catch { throw new ApiError('Server nevrátil odpověď Jellyfinu. Ověř adresu a port.'); }
          if (!info.Version || !info.ProductName?.toLowerCase().includes('jellyfin')) throw new ApiError('Na této adrese neodpovídá Jellyfin API. Ověř adresu a port.');
          return json(res, 200, { message: `Jellyfin ${info.Version} je připojený.` });
        }
        throw new ApiError('Neznámá služba.');
      }
      if (path === '/api/jellyfin/refresh' && req.method === 'POST') {
        const result = await refreshJellyfin(store); return json(res, result.refreshed ? 200 : 400, result);
      }
      if (path === '/api/jobs' && req.method === 'POST') {
        const input = await body(req);
        if (!prehraj.hasSession()) throw new ApiError('Nejdřív připoj svůj účet Přehraj.to v Nastavení.');
        const sourceUrl = videoUrl(input.source?.url);
        let movie = { title: textField(input.movie?.title, 200), year: Number(input.movie?.year), tmdbId: Number(input.movie?.tmdbId) };
        movieBase(movie);
        if (store.secret('tmdbToken')) movie = await tmdb.movie(movie.tmdbId);
        movieBase(movie);
        const diskState = await disk(); if (!diskState.available || !diskState.writable) throw new ApiError('Cílová složka není dostupná pro zápis. Ověř připojení NASu.');
        if (store.jobs().some(j => j.source.url === sourceUrl && !['failed', 'cancelled'].includes(j.status))) throw new ApiError('Tento soubor už ve frontě nebo v dokončených úlohách je.', 409);
        const now = new Date().toISOString();
        const job = { id: randomUUID(), status: 'queued', createdAt: now, updatedAt: now, source: { url: sourceUrl, title: textField(input.source.title, 400) || movie.title }, movie, bytes: 0, total: 0, speed: 0, attempts: 0, message: 'Čeká ve frontě.' };
        store.saveJob(job); worker.tick(); return json(res, 201, job);
      }
      if (path === '/api/queue' && req.method === 'PATCH') {
        const input = await body(req); store.set('paused', input.paused === true); return json(res, 200, { paused: input.paused === true });
      }
      const action = path.match(/^\/api\/jobs\/([a-f0-9-]{36})\/(cancel|retry|restart)$/);
      if (action && req.method === 'POST') {
        const job = store.job(action[1]); if (!job) throw new ApiError('Úloha neexistuje.', 404);
        if (action[2] === 'cancel') worker.cancel(job.id);
        else {
          if (!['failed', 'cancelled'].includes(job.status)) throw new ApiError('Opakovat lze jen neúspěšnou nebo zrušenou úlohu.');
          if (action[2] === 'restart') { await fs.unlink(join(dataDir, 'downloads', job.id + '.part')).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
          store.updateJob(job.id, { status: 'queued', speed: 0, attempts: 0, retryAt: null, message: 'Čeká na opakování.', ...(action[2] === 'restart' ? { etag: null, lastModified: null, bytes: 0, total: 0 } : {}) }); worker.tick();
        }
        return json(res, 200, { ok: true });
      }
      throw new ApiError('Požadovaná funkce neexistuje.', 404);
    } catch (err) { if (!res.headersSent) json(res, err.status || 400, { error: safeError(err) }); else res.end(); }
  });
  server.requestTimeout = 90000; server.headersTimeout = 15000;
  return { server, store, worker, prehraj, seerr, close: async () => { await seerr.stop(); await worker.stop(); await new Promise(resolve => { server.close(resolve); server.closeIdleConnections(); }); store.close(); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const app = await createApp();
  const host = process.env.HOST || '127.0.0.1'; const port = Number(process.env.PORT || 8787);
  app.server.listen(port, host, () => console.log(`Filmovna běží na http://${host}:${port}`));
  let closing = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => { if (closing) return; closing = true; await app.close(); process.exit(0); });
}
