export function seerrUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Zadej platnou adresu Seerru.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Adresa Seerru musí být HTTP nebo HTTPS bez hesla a parametrů.');
  return url.href.replace(/\/$/, '');
}

// Polling also picks up requests created while Filmovna was offline. Receipts in
// SQLite keep removed/dismissed preferences from being resurrected on every sync.
export class SeerrSync {
  constructor(store, discovery, {fetcher = fetch, interval = 15000} = {}) {
    this.store = store; this.discovery = discovery; this.fetcher = fetcher; this.interval = interval; this.running = null; this.timer = null; this.stopped = false;
  }
  configured() { return Boolean(this.store.get('config', {}).seerrUrl && this.store.secret('seerrApiKey')); }
  status() { return {configured: this.configured(), ...this.store.get('seerrSyncStatus', {lastSync: null, imported: 0, error: ''})}; }
  start() {
    this.stopped = false;
    this.timer = setInterval(() => this.sync().catch(() => {}), this.interval); this.timer.unref?.();
    this.sync().catch(() => {});
  }
  async stop() { this.stopped = true; clearInterval(this.timer); await this.running?.catch(() => {}); }
  sync() {
    if (this.running) return this.running;
    if (this.stopped || !this.configured()) return Promise.resolve({imported: 0, skipped: true});
    const task = this.run(); this.running = task;
    task.then(() => { this.running = null; }, () => { this.running = null; }); return task;
  }
  async run() {
    let imported = 0;
    try {
      const config = this.store.get('config', {}), base = seerrUrl(config.seerrUrl), key = this.store.secret('seerrApiKey');
      const since = config.seerrSince ? Date.parse(config.seerrSince) : null;
      if (since !== null && !Number.isFinite(since)) throw new Error('Neplatné datum začátku synchronizace Seerru.');
      const seen = new Set(); let offset = 0, failed = 0;
      for (let page = 0; page < 100; page++) {
        if (this.stopped) break;
        const query = new URLSearchParams({take: '100', skip: String(offset), filter: 'approved', mediaType: 'movie', sort: 'added'});
        const response = await this.fetcher(`${base}/api/v1/request?${query}`, {headers: {'X-Api-Key': key, Accept: 'application/json'}, redirect: 'manual', signal: AbortSignal.timeout(15000)});
        if (!response.ok) { await response.body?.cancel(); throw new Error(`Seerr vrátil HTTP ${response.status}. Ověř připojení a API klíč.`); }
        const data = await response.json();
        if (!Array.isArray(data.results)) throw new Error('Seerr nevrátil platný seznam požadavků.');
        let fresh = 0;
        for (const request of data.results) {
          if (this.stopped) break;
          if (!Number.isSafeInteger(request.id) || request.id < 1 || seen.has(request.id)) continue;
          seen.add(request.id); fresh++;
          if (request.type !== 'movie' || request.status !== 2 || !Number.isSafeInteger(request.media?.tmdbId) || request.media.tmdbId < 1) continue;
          if (since !== null && (!Number.isFinite(Date.parse(request.createdAt)) || Date.parse(request.createdAt) < since)) continue;
          if (this.store.seerrRequest(base, request.id)) continue;
          // Metadata failure leaves this request unacknowledged, so the next
          // interval retries it instead of dropping or inventing the film.
          try {
            const movie = await this.discovery.movie(request.media.tmdbId);
            if (movie.tmdbId !== request.media.tmdbId) throw new Error('TMDB vrátil jiný film než požadovaný.');
            if (this.store.acceptSeerrRequest(base, request.id, movie)) imported++;
          } catch { failed++; }
        }
        offset += data.results.length;
        if (data.results.length < 100 || fresh === 0) break;
        if (page === 99) throw new Error('Seerr má příliš mnoho otevřených požadavků pro jednu synchronizaci.');
      }
      if (failed) throw new Error(`${failed} požadavků se nepodařilo uložit. Zopakuji je při další synchronizaci.`);
      const previous = this.store.get('seerrSyncStatus', {});
      this.store.set('seerrSyncStatus', {lastSync: new Date().toISOString(), imported: (previous.imported || 0) + imported, error: ''});
      return {imported};
    } catch (error) {
      const previous = this.store.get('seerrSyncStatus', {});
      const message = error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error.name) ? 'Seerr nebo TMDB neodpovídá. Synchronizaci zopakuji automaticky.' : String(error.message || 'Synchronizace Seerru selhala.');
      this.store.set('seerrSyncStatus', {...previous, imported: (previous.imported || 0) + imported, error: message});
      throw new Error(message);
    }
  }
}
