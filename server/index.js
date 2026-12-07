import http from 'node:http';
import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { Store } from './storage.js';
import { Prehraj, Tmdb, refreshJellyfin, videoUrl, jellyfinHeaders, jellyfinHttpError } from './providers.js';
import { movieBase, episodeCode } from './naming.js';
import { Worker } from './worker.js';
import { Discovery, KINDS } from './discovery.js';
import { SeerrClient, SeerrSync, seerrUrl } from './seerr.js';
import { VersionFinder, bestRules, pickBest, describeVersion, describeRules } from './versions.js';
import { EpisodeFinder, bestEpisodes } from './tv.js';
import { Watcher, watchHours, WATCH_HOURS } from './watch.js';
import { Notifier, ntfyTopicUrl, telegramChat, notifySettings, NOTIFY_EVENTS } from './notify.js';
import { Subtitles, subtitleSettings } from './subtitles.js';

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
const VIDEO = /\.(mkv|mp4|avi|mov|webm|m4v|ts|mpg)$/i;
function validId(value, message = 'Neplatné TMDB ID.') { const id = Number(value); if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError(message); return id; }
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

// ?druh=mix|trending|popular|upcoming (bez parametru mix, jak to volají starší klienti).
function discoveryKind(url) {
  const kind = url.searchParams.get('druh') || 'mix';
  if (!KINDS.includes(kind)) throw new ApiError('Neznámý druh tipů.');
  return kind;
}

export async function createApp(options = {}) {
  const dataDir = resolve(options.dataDir || process.env.DATA_DIR || join(root, 'data'));
  const moviesDir = resolve(options.moviesDir || process.env.MOVIES_DIR || join(root, 'movies'));
  if (!options.moviesDir && !process.env.MOVIES_DIR) await fs.mkdir(moviesDir, { recursive: true });
  const customMovies = !!(options.moviesDir || process.env.MOVIES_DIR);
  const showsDir = resolve(options.showsDir || process.env.SHOWS_DIR || (customMovies ? join(dirname(moviesDir), 'shows') : join(root, 'shows')));
  if (!options.showsDir && !process.env.SHOWS_DIR && !customMovies) await fs.mkdir(showsDir, { recursive: true });
  const store = new Store(dataDir);
  const prehraj = options.prehraj || new Prehraj(store);
  const tmdb = options.tmdb || new Tmdb(store);
  const seerrClient = new SeerrClient(store, options.seerrFetcher);
  const discovery = options.discovery || new Discovery(store, tmdb, seerrClient);
  const versions = options.versionFinder || new VersionFinder(prehraj, tmdb, options.versions);
  const episodes = new EpisodeFinder(versions, tmdb, options.episodes);
  const seerr = new SeerrSync(store, discovery, {fetcher: options.seerrFetcher, interval: options.seerrInterval});
  const notifier = new Notifier(store, options.notifyFetcher);
  const subtitles = new Subtitles(store, options.subtitlesFetcher);
  const rules = () => bestRules(store.get('config', {}).best);
  // „Chci vidět“ = požadavek v Seerru. Odebrání (nebo Nezajímá) zruší otevřený požadavek.
  // Selhání Seerru volbu ve Filmovně nezruší, jen se vrátí jako upozornění.
  async function seerrLink(movie, before, after) {
    if (!seerrClient.configured() || before === after) return null;
    try {
      if (after === 'saved') {
        const request = await seerrClient.requestMovie(movie.tmdbId);
        if (Number.isSafeInteger(request?.id)) store.acceptSeerrRequest(seerrClient.base(), request.id, movie);
        return { requested: true };
      }
      if (before === 'saved') return { cancelled: await seerrClient.cancelMovie(movie.tmdbId) };
      return null;
    } catch (error) { return { error: `Seerr: ${error.message}` }; }
  }
  // Po dokončení: upozornění a případně české titulky; po selhání jen upozornění.
  async function afterJob(type, job) {
    const name = job.kind === 'episode' ? job.movie.title : `${job.movie.title} (${job.movie.year})`;
    if (type === 'failed') { await notifier.send('failed', { title: `Stahování selhalo: ${name}`, message: job.message || 'Úloha vyžaduje pozornost.' }); return; }
    let subs = '';
    if (subtitles.configured() && subtitleSettings(store.get('config', {})).auto && !job.check?.czAudio) {
      try { const result = await subtitles.fetchFor(job); store.updateJob(job.id, { subtitles: result ? { lang: result.lang, release: result.release, hashMatch: !!result.hashMatch, file: result.path.split(/[\\/]/).pop() } : { missing: true } }); subs = result ? ` Přidal jsem ${result.lang === 'cs' ? 'české' : 'slovenské'} titulky.` : ' České titulky se nenašly.'; }
      catch (err) { store.updateJob(job.id, { subtitles: { error: err.message } }); }
    }
    const warn = job.check?.warnings?.length ? ` Pozor: ${job.check.warnings.join(' ')}` : '';
    await notifier.send('done', { title: `Staženo: ${name}`, message: `${job.quality || 'Hotovo'} je v knihovně.${subs}${warn}` });
  }
  const workerDependencies = { showsDir, onEvent: (type, job) => afterJob(type, job).catch(() => {}), ...options.workerDependencies };
  const worker = new Worker(store, prehraj, dataDir, moviesDir, workerDependencies);
  const removePart = id => fs.unlink(join(dataDir, 'downloads', id + '.part')).catch(e => { if (e.code !== 'ENOENT') throw e; });
  async function enqueue(input) {
    if (!prehraj.hasSession()) throw new ApiError('Nejdřív připoj svůj účet Přehraj.to v Nastavení.');
    const sourceUrl = videoUrl(input.source?.url);
    let movie, show = null, episode = null;
    if (input.episode) {
      show = { title: textField(input.show?.title, 200), year: Number(input.show?.year), tmdbId: Number(input.show?.tmdbId) };
      movieBase(show);
      episode = { season: Number(input.episode.season), episode: Number(input.episode.episode), name: textField(input.episode.name, 200), runtime: Number(input.episode.runtime) || null };
      if (!Number.isInteger(episode.season) || episode.season < 0 || episode.season > 99 || !Number.isInteger(episode.episode) || episode.episode < 1 || episode.episode > 999) throw new ApiError('Neplatné číslo série nebo dílu.');
      movie = { title: `${show.title} ${episodeCode(episode.season, episode.episode)}`, year: show.year, tmdbId: show.tmdbId, runtime: episode.runtime };
    } else {
      movie = { title: textField(input.movie?.title, 200), year: Number(input.movie?.year), tmdbId: Number(input.movie?.tmdbId) };
      movieBase(movie);
      if (store.secret('tmdbToken')) movie = await tmdb.movie(movie.tmdbId);
      movieBase(movie);
    }
    const diskState = await disk(episode ? showsDir : moviesDir);
    if (!diskState.available || !diskState.writable) throw new ApiError(episode ? 'Složka pro seriály není dostupná pro zápis. Ověř připojení svazku /shows.' : 'Cílová složka není dostupná pro zápis. Ověř připojení NASu.');
    if (store.jobs().some(j => j.source.url === sourceUrl && !['failed', 'cancelled'].includes(j.status))) throw new ApiError('Tento soubor už ve frontě nebo v dokončených úlohách je.', 409);
    const now = new Date().toISOString();
    const job = { id: randomUUID(), status: 'queued', createdAt: now, updatedAt: now, source: { url: sourceUrl, title: textField(input.source.title, 400) || movie.title }, movie, ...(episode ? { kind: 'episode', show, episode } : {}), bytes: 0, total: 0, speed: 0, attempts: 0, message: 'Čeká ve frontě.' };
    store.saveJob(job); worker.tick(); return job;
  }
  const watcher = new Watcher({ store, versions, enqueue, notifier, ...options.watcher });
  if (options.worker !== false) await worker.start();
  if (options.integrations !== false) { seerr.start(); watcher.start(); }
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
  async function disk(dir = moviesDir) {
    try {
      const result = await fs.statfs(dir);
      let writable = true; try { await fs.access(dir, 2); } catch { writable = false; }
      return { available: true, writable, free: result.bavail * result.bsize, total: result.blocks * result.bsize };
    } catch { return { available: false, writable: false, free: null, total: null }; }
  }
  function folderInfo(name) {
    const match = name.match(/^(.*?)\s*\((\d{4})\)(?:\s*\[tmdbid-(\d+)\])?/);
    return { folder: name, title: match?.[1] || name, year: match ? Number(match[2]) : null, tmdbId: match?.[3] ? Number(match[3]) : null };
  }
  async function folders(dir) {
    let entries; try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return null; }
    return entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).slice(0, 2000);
  }
  // Knihovna i s kvalitou uložených souborů, ať jde poznat, že film už máš.
  let libraryCache = null;
  async function library() {
    if (libraryCache && Date.now() - libraryCache.at < 5000) return libraryCache.value;
    const entries = await folders(moviesDir) || [];
    const movies = await Promise.all(entries.map(async e => {
      const files = await fs.readdir(join(moviesDir, e.name)).catch(() => []);
      return { ...folderInfo(e.name), files: files.filter(f => VIDEO.test(f) && !f.startsWith('.')).slice(0, 20).map(f => ({ name: f, quality: f.match(/ - ([^/]+?)\.[a-z0-9]{2,4}$/i)?.[1] || '' })), subtitles: files.filter(f => /\.srt$/i.test(f)).length };
    }));
    const showEntries = await folders(showsDir);
    const shows = (showEntries || []).map(e => folderInfo(e.name));
    const value = { movies: movies.sort((a, b) => a.title.localeCompare(b.title, 'cs')), shows: shows.sort((a, b) => a.title.localeCompare(b.title, 'cs')), showsAvailable: !!showEntries };
    libraryCache = { at: Date.now(), value }; return value;
  }
  // Díly, které už ve složce seriálu leží: { 3: ['1080p WEB-DL'] }.
  async function ownedEpisodes(show, season) {
    let base; try { base = movieBase(show); } catch { return {}; }
    const files = await fs.readdir(join(showsDir, base, `Season ${String(season).padStart(2, '0')}`)).catch(() => []);
    const owned = {};
    for (const f of files) { const m = f.match(/S(\d{2,})E(\d{2,3}) - (.+)\.[a-z0-9]{2,4}$/i); if (m && Number(m[1]) === season && VIDEO.test(f)) (owned[Number(m[2])] ||= []).push(m[3]); }
    return owned;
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
        const config = store.get('config', {});
        return json(res, 200, { jobs: store.jobs(), disk: await disk(), paused: store.get('paused', false), watches: store.watches(), services: { prehraj: prehraj.hasSession(), prehrajEmail: store.get('prehrajEmail', ''), tmdb: !!store.secret('tmdbToken'), jellyfin: !!store.secret('jellyfinKey') && !!config.jellyfinUrl, notify: notifier.status(), subtitles: subtitles.configured(), subtitlesLogin: !!store.secret('osPassword'), seerr: seerrClient.configured(), ntfyToken: !!store.secret('ntfyToken'), telegramToken: !!store.secret('telegramToken') }, config: { ...config, best: rules(), bestText: describeRules(rules()), watchHours: watchHours(config), notify: notifySettings(config), subtitles: subtitleSettings(config), moviesDir, showsDir, displayPath: 'usb-hdd/media/movies' } });
      }
      if (path === '/api/library' && req.method === 'GET') return json(res, 200, await library());
      if (path === '/api/preferences' && req.method === 'GET') return json(res, 200, { preferences: store.preferences() });
      if (path === '/api/seerr/status' && req.method === 'GET') return json(res, 200, seerr.status());
      if (path === '/api/seerr/sync' && req.method === 'POST') return json(res, 200, await seerr.sync());
      if (path === '/api/preferences' && req.method === 'POST') {
        const input = await body(req); const id = Number(input.tmdbId);
        if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !['saved', 'dismissed'].includes(input.status)) throw new ApiError('Neplatná volba filmu.');
        const before = store.preference(id)?.status;
        const saved = store.savePreference(await discovery.movie(id), input.status);
        return json(res, 200, { preference: saved, seerr: await seerrLink(saved.movie, before, input.status) });
      }
      const preference = path.match(/^\/api\/preferences\/(\d{1,10})$/);
      if (preference && req.method === 'DELETE') {
        const id = Number(preference[1]); if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError('Neplatné ID filmu.');
        const before = store.preference(id);
        store.removePreference(id); return json(res, 200, { ok: true, seerr: before ? await seerrLink(before.movie, before.status, null) : null });
      }
      if (path === '/api/discovery' && req.method === 'GET') {
        const page = Math.min(5, Math.max(1, Math.trunc(Number(url.searchParams.get('page'))) || 1));
        return json(res, 200, await discovery.feed(page, false, discoveryKind(url)));
      }
      if (path === '/api/discovery/refresh' && req.method === 'POST') return json(res, 200, await discovery.feed(1, true, discoveryKind(url)));
      if (path === '/api/search' && req.method === 'GET') {
        const q = textField(url.searchParams.get('q'), 150); if (q.length < 2) throw new ApiError('Napiš alespoň 2 znaky.');
        const page = Math.min(50, Math.max(1, Math.trunc(Number(url.searchParams.get('page'))) || 1));
        return json(res, 200, await prehraj.search(q, page));
      }
      if (path === '/api/versions' && req.method === 'GET') {
        const id = Number(url.searchParams.get('id'));
        if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw new ApiError('Zadej platné TMDB ID filmu.');
        const result = await versions.find(id); const best = pickBest(result.results, rules());
        return json(res, 200, { ...result, best: best?.id || null, bestLabel: best ? describeVersion(best) : '', rules: describeRules(rules()), watch: store.watch(id) });
      }
      // Nejlepší verze jedním klikem: vybere podle pravidel z Nastavení a rovnou přidá do fronty.
      if (path === '/api/best' && req.method === 'POST') {
        const id = validId((await body(req)).tmdbId);
        const result = await versions.find(id); const best = pickBest(result.results, rules());
        if (!best) throw new ApiError(`Žádná verze nesplňuje pravidla (${describeRules(rules())}). Vyber ručně, nebo film nech hlídat.`, 404);
        const job = await enqueue({ source: { url: best.url, title: best.title }, movie: { title: result.movie.title, year: result.movie.year, tmdbId: result.movie.tmdbId } });
        return json(res, 201, { job, label: describeVersion(best) });
      }
      // ---------- hlídání ----------
      if (path === '/api/watches' && req.method === 'GET') return json(res, 200, { watches: store.watches(), hours: watchHours(store.get('config', {})), rules: describeRules(rules()) });
      if (path === '/api/watches' && req.method === 'POST') {
        const input = await body(req); const id = validId(input.tmdbId);
        const watch = watcher.add(await tmdb.movie(id), input.auto === true);
        watcher.check(id).catch(() => {});
        return json(res, 201, { watch });
      }
      const watchAction = path.match(/^\/api\/watches\/(\d{1,10})(?:\/(check|download|auto))?$/);
      if (watchAction) {
        const id = validId(watchAction[1]); const watch = store.watch(id);
        if (!watch) throw new ApiError('Tenhle film se nehlídá.', 404);
        if (!watchAction[2] && req.method === 'DELETE') { store.removeWatch(id); return json(res, 200, { ok: true }); }
        if (watchAction[2] === 'check' && req.method === 'POST') return json(res, 200, { watch: await watcher.check(id) });
        if (watchAction[2] === 'auto' && req.method === 'POST') { const input = await body(req); return json(res, 200, { watch: store.updateWatch(id, { auto: input.auto === true }) }); }
        if (watchAction[2] === 'download' && req.method === 'POST') {
          if (!watch.found) throw new ApiError('Zatím není co stáhnout.');
          const job = await enqueue({ source: { url: watch.found.url, title: watch.found.title }, movie: watch.movie });
          return json(res, 201, { watch: store.updateWatch(id, { status: 'queued', jobId: job.id, message: `${watch.found.label} je ve frontě.` }), job });
        }
      }
      // ---------- seriály ----------
      if (path === '/api/tv/search' && req.method === 'GET') {
        const q = textField(url.searchParams.get('q'), 150); if (q.length < 2) throw new ApiError('Napiš název seriálu.');
        return json(res, 200, { shows: await tmdb.searchTv(q) });
      }
      const tvShow = path.match(/^\/api\/tv\/(\d{1,10})$/);
      if (tvShow && req.method === 'GET') return json(res, 200, { show: await tmdb.show(validId(tvShow[1])) });
      const tvSeason = path.match(/^\/api\/tv\/(\d{1,10})\/season\/(\d{1,2})$/);
      if (tvSeason && req.method === 'GET') {
        const id = validId(tvSeason[1]); const number = Number(tvSeason[2]);
        const result = await episodes.find(id, number);
        const owned = await ownedEpisodes(result.show, number);
        return json(res, 200, { ...result, best: bestEpisodes(result, rules()), owned, rules: describeRules(rules()), showsAvailable: (await disk(showsDir)).writable });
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
        if (input.best !== undefined) config.best = bestRules(input.best);
        if (input.watchHours !== undefined) { if (!WATCH_HOURS.includes(Number(input.watchHours))) throw new ApiError('Neplatný interval hlídání.'); config.watchHours = Number(input.watchHours); }
        if (input.notify !== undefined) {
          const n = input.notify || {}; const kind = ['ntfy', 'telegram'].includes(n.kind) ? n.kind : '';
          config.notify = { kind, ntfyUrl: kind === 'ntfy' ? ntfyTopicUrl(textField(n.ntfyUrl, 500)) : (config.notify?.ntfyUrl || ''), telegramChat: kind === 'telegram' ? telegramChat(textField(n.telegramChat, 64)) : (config.notify?.telegramChat || ''), events: Object.fromEntries(NOTIFY_EVENTS.map(e => [e, n.events?.[e] !== false])) };
        }
        for (const [field, name, label] of [['ntfyToken', 'ntfyToken', 'přístupový token ntfy'], ['telegramToken', 'telegramToken', 'token bota Telegramu'], ['osApiKey', 'osApiKey', 'API klíč OpenSubtitles'], ['osPassword', 'osPassword', 'heslo OpenSubtitles']]) {
          if (input[field] === undefined) continue;
          const value = typeof input[field] === 'string' ? input[field].slice(0, 4096).trim() : '';
          if (/[\r\n]/.test(value)) throw new ApiError(`Neplatný ${label}.`);
          store.setSecret(name, value || null);
        }
        if (input.subtitles !== undefined) { const t = input.subtitles || {}; config.subtitles = { auto: t.auto === true, langs: t.langs === 'cs,sk' ? 'cs,sk' : 'cs', username: textField(t.username, 100) }; subtitles.session = null; }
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
        if (service === 'notify') { const result = await notifier.send('test', { title: 'Filmovna', message: 'Upozornění fungují. Takhle ti dám vědět o staženém filmu.' }); return json(res, 200, { message: result.sent ? 'Zkušební upozornění je odeslané.' : 'Upozornění nejsou nastavená.' }); }
        if (service === 'subtitles') return json(res, 200, { message: await subtitles.test() });
        if (service === 'shows') { const result = await disk(showsDir); if (!result.available || !result.writable) throw new ApiError('Složka pro seriály není dostupná pro zápis. V Dockeru připoj složku se seriály k /shows.'); return json(res, 200, { message: 'Složka pro seriály je dostupná pro zápis.' }); }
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
      if (path === '/api/jobs' && req.method === 'POST') return json(res, 201, await enqueue(await body(req)));
      // Celá série najednou: pro každý díl nejlepší verze podle pravidel.
      if (path === '/api/tv/queue' && req.method === 'POST') {
        const input = await body(req); const id = validId(input.tmdbId); const number = Number(input.season);
        if (!Number.isInteger(number) || number < 0 || number > 99) throw new ApiError('Neplatné číslo série.');
        const wanted = Array.isArray(input.episodes) ? new Set(input.episodes.map(Number).filter(Number.isInteger)) : null;
        const result = await episodes.find(id, number); const owned = await ownedEpisodes(result.show, number);
        const added = [], skipped = [];
        for (const ep of result.episodes) {
          if (wanted && !wanted.has(ep.episode)) continue;
          const best = pickBest(ep.versions, rules());
          if (!best) { skipped.push({ episode: ep.episode, reason: 'nic podle pravidel' }); continue; }
          if (owned[ep.episode] && !wanted) { skipped.push({ episode: ep.episode, reason: 'už máš' }); continue; }
          try { added.push((await enqueue({ source: { url: best.url, title: best.title }, show: result.show, episode: { season: number, episode: ep.episode, name: ep.name, runtime: ep.runtime } })).id); }
          catch (err) { skipped.push({ episode: ep.episode, reason: err.message }); }
        }
        return json(res, 200, { added: added.length, skipped });
      }
      if (path === '/api/queue' && req.method === 'PATCH') {
        const input = await body(req); store.set('paused', input.paused === true); return json(res, 200, { paused: input.paused === true });
      }
      const subs = path.match(/^\/api\/jobs\/([a-f0-9-]{36})\/subtitles$/);
      if (subs && req.method === 'POST') {
        const job = store.job(subs[1]); if (!job) throw new ApiError('Úloha neexistuje.', 404);
        if (job.status !== 'done') throw new ApiError('Titulky jde hledat až k hotovému filmu.');
        if (!subtitles.configured()) throw new ApiError('Nejdřív vlož API klíč OpenSubtitles v Nastavení.');
        const result = await subtitles.fetchFor(job);
        const saved = result ? { lang: result.lang, release: result.release, hashMatch: !!result.hashMatch, file: result.path.split(/[\\/]/).pop() } : { missing: true };
        store.updateJob(job.id, { subtitles: saved });
        if (result) await refreshJellyfin(store);
        return json(res, 200, { subtitles: saved, message: result ? (result.existing ? 'Titulky už vedle filmu jsou.' : `${result.lang === 'cs' ? 'České' : 'Slovenské'} titulky jsou uložené${result.hashMatch ? ', přesně k tomuto souboru' : ''}.`) : 'Titulky v požadovaném jazyce se nenašly.' });
      }
      const action = path.match(/^\/api\/jobs\/([a-f0-9-]{36})\/(cancel|retry|restart)$/);
      if (action && req.method === 'POST') {
        const job = store.job(action[1]); if (!job) throw new ApiError('Úloha neexistuje.', 404);
        if (action[2] === 'cancel') worker.cancel(job.id);
        else {
          if (!['failed', 'cancelled'].includes(job.status)) throw new ApiError('Opakovat lze jen neúspěšnou nebo zrušenou úlohu.');
          // Když rozpracovaný soubor nejde navázat, Opakovat sám začne od začátku.
          const fromStart = action[2] === 'restart' || job.restart;
          if (fromStart) await removePart(job.id);
          store.updateJob(job.id, { status: 'queued', speed: 0, attempts: 0, retryAt: null, restart: false, message: 'Čeká na opakování.', ...(fromStart ? { etag: null, lastModified: null, bytes: 0, total: 0 } : {}) }); worker.tick();
        }
        return json(res, 200, { ok: true });
      }
      // Odstranit neúspěšnou nebo zrušenou úlohu i s rozpracovaným souborem.
      const one = path.match(/^\/api\/jobs\/([a-f0-9-]{36})$/);
      if (one && req.method === 'DELETE') {
        const job = store.job(one[1]); if (!job) throw new ApiError('Úloha neexistuje.', 404);
        if (!['failed', 'cancelled'].includes(job.status)) throw new ApiError('Odstranit lze jen neúspěšnou nebo zrušenou úlohu.');
        if (worker.runningId === job.id) throw new ApiError('Stahování se ještě ukončuje. Zkus to za chvíli.', 409);
        store.removeJob(job.id); await removePart(job.id);
        return json(res, 200, { ok: true });
      }
      throw new ApiError('Požadovaná funkce neexistuje.', 404);
    } catch (err) { if (!res.headersSent) json(res, err.status || 400, { error: safeError(err) }); else res.end(); }
  });
  server.requestTimeout = 90000; server.headersTimeout = 15000;
  return { server, store, worker, prehraj, seerr, watcher, notifier, subtitles, enqueue, close: async () => { discovery.flush?.(); await seerr.stop(); await watcher.stop(); await worker.stop(); await new Promise(resolve => { server.close(resolve); server.closeIdleConnections(); }); store.close(); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const app = await createApp();
  const host = process.env.HOST || '127.0.0.1'; const port = Number(process.env.PORT || 8787);
  app.server.listen(port, host, () => console.log(`Filmovna běží na http://${host}:${port}`));
  let closing = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => { if (closing) return; closing = true; await app.close(); process.exit(0); });
}
