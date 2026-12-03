import { load } from 'cheerio';
import { CookieJar } from 'tough-cookie';
import { setTimeout as sleep } from 'node:timers/promises';
import { sourceType } from './naming.js';

const BASE = 'https://prehraj.to';
export function videoUrl(input) {
  const u = new URL(input, BASE);
  if (u.origin !== BASE || !/^\/[^/]+\/[a-f0-9]{10,32}\/?$/i.test(u.pathname) || u.username || u.password) throw new Error('Vlož odkaz na konkrétní video z prehraj.to.');
  u.search = ''; u.hash = '';
  return u.href;
}
export function allowedCdn(input) {
  const u = new URL(input);
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !['premiumcdn.net', 'prehraj.to', 'prehrajto.cz'].some(domain => host === domain || host.endsWith('.' + domain))) throw new Error('Přehraj.to vrátilo neznámý server pro stažení.');
  return u.href;
}
export function parseSearch(html) {
  const $ = load(html);
  const seen = new Set(); const results = [];
  $('a.video[href], a.video--link[href]').each((_, el) => {
    const node = $(el);
    let url; try { url = videoUrl(node.attr('href')); } catch { return; }
    if (seen.has(url)) return;
    seen.add(url);
    const title = node.find('.video__title').text().trim() || node.attr('title');
    if (!title) return;
    const rawImage = node.find('img.thumb, picture img').first().attr('src');
    let thumbnail = null;
    try { const u = new URL(rawImage, BASE); if (u.protocol === 'https:' && (u.hostname === 'thumb.prehrajto.cz' || u.hostname.endsWith('.prehraj.to'))) thumbnail = u.href; } catch { /* No thumbnail. */ }
    results.push({ id: new URL(url).pathname.split('/').pop(), title, url, thumbnail, duration: node.find('.video__tag--time').text().trim(), size: node.find('.video__tag--size').text().trim(), quality: title.match(/(?<![a-z0-9])(2160p|1440p|1080p|720p|480p|4k)(?![a-z0-9])/i)?.[1] || node.find('.format__text').text().trim(), sourceType: sourceType(title) });
  });
  return results.slice(0, 60);
}
export function parseDownload(html, location) {
  const $ = load(html);
  const candidates = [location, ...$('a[href]').map((_, e) => $(e).attr('href')).get()];
  for (const value of candidates) {
    if (!value) continue;
    try {
      const url = new URL(value, BASE);
      if (url.hostname !== 'premiumcdn.net' && !url.hostname.endsWith('.premiumcdn.net')) continue;
      return allowedCdn(url.href);
    } catch { /* Ignore unrelated links. */ }
  }
  throw new Error('Odkaz ke stažení není dostupný. Ověř Premium a přihlášení v Nastavení.');
}

export class Prehraj {
  constructor(store, fetcher = fetch) {
    this.store = store; this.fetcher = fetcher; this.lastRequest = 0; this.gate = Promise.resolve();
    const saved = store.secret('prehrajCookies');
    this.jar = saved ? CookieJar.deserializeSync(saved) : new CookieJar();
  }
  persist() { this.store.setSecret('prehrajCookies', this.jar.serializeSync()); }
  hasSession() { return this.jar.getCookiesSync(BASE).some(c => /^(refresh_token|access_token)$/i.test(c.key)); }
  async request(url, options = {}) {
    const previous = this.gate;
    let release; this.gate = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      await sleep(Math.max(0, 600 - (Date.now() - this.lastRequest)));
      this.lastRequest = Date.now();
      let current = new URL(url, BASE);
      for (let i = 0; i < 6; i++) {
        if (current.origin !== BASE) throw new Error('Neplatné přesměrování přihlášení.');
        const response = await this.fetcher(current, { ...options, headers: { 'User-Agent': 'Filmovna/1.0', Cookie: this.jar.getCookieStringSync(current.href), ...options.headers }, redirect: 'manual', signal: options.signal || AbortSignal.timeout(25000) });
        for (const cookie of response.headers.getSetCookie()) this.jar.setCookieSync(cookie, current.href);
        if (this.hasSession()) this.persist();
        if ([301, 302, 303, 307, 308].includes(response.status) && !options.noRedirect) {
          const next = new URL(response.headers.get('location'), current);
          await response.body?.cancel();
          current = next;
          if ([301, 302, 303].includes(response.status)) { options = { ...options, method: 'GET' }; delete options.body; delete options.headers; }
          continue;
        }
        if (response.status === 429) throw new Error('Přehraj.to omezuje počet požadavků. Zkus to za chvíli.');
        if (response.status >= 400) throw new Error(`Přehraj.to je nedostupné (HTTP ${response.status}).`);
        response.finalUrl = current.href;
        return response;
      }
      throw new Error('Příliš mnoho přesměrování Přehraj.to.');
    } finally { release(); }
  }
  async login(email, password) {
    const oldJar = this.jar;
    this.jar = new CookieJar();
    try {
      const page = await this.request(BASE);
      const $ = load(await page.text());
      const form = $('form').filter((_, el) => $(el).find('input[name="email"]').length && $(el).find('input[name="password"]').length && !$(el).find('input[name="check_password"]').length).first();
      if (!form.length) throw new Error('Přihlašovací formulář Přehraj.to se změnil. Použij připojení pomocí refresh tokenu.');
      const fields = new URLSearchParams();
      form.find('input[type="hidden"]').each((_, el) => { if ($(el).attr('name')) fields.set($(el).attr('name'), $(el).attr('value') || ''); });
      fields.set('email', email); fields.set('password', password); fields.set('remember_login', 'on'); fields.set('login', 'Přihlásit se');
      const action = new URL(form.attr('action') || '/', BASE);
      const response = await this.request(action.href, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: BASE }, body: fields.toString() });
      await response.body?.cancel();
      if (!this.hasSession()) throw new Error('Přihlášení se nezdařilo. Ověř údaje; pokud služba vyžaduje další ověření, použij refresh token.');
      this.persist(); this.store.set('prehrajEmail', email);
    } catch (err) { this.jar = oldJar; this.persist(); throw err; }
  }
  setToken(token) {
    if (!/^[\x21-\x7e]{10,8192}$/.test(token) || /[;,]/.test(token)) throw new Error('Neplatný refresh token.');
    this.jar = new CookieJar();
    this.jar.setCookieSync(`refresh_token=${token}; Domain=prehraj.to; Path=/; Secure; HttpOnly`, BASE);
    this.persist(); this.store.set('prehrajEmail', 'Připojeno pomocí tokenu');
  }
  logout() { this.jar = new CookieJar(); this.store.setSecret('prehrajCookies', null); this.store.set('prehrajEmail', ''); }
  async search(query, page = 1) {
    const url = `${BASE}/hledej/${encodeURIComponent(query)}${page > 1 ? `?videoListing-visualPaginator-page=${page}` : ''}`;
    const response = await this.request(url);
    const html = await response.text();
    // Bez přihlášení přesměruje Přehraj.to další stránky na výzvu k přihlášení.
    if (page > 1 && response.finalUrl?.includes('backlink=')) return { results: [], hasMore: false, page };
    const results = parseSearch(html);
    if (!results.length && /captcha|cf-chl-|just a moment/i.test(html)) throw new Error('Přehraj.to vyžaduje ověření v prohlížeči. Zkus hledání později.');
    const $ = load(html);
    const next = results.length > 0 && $('a[href*="aginator-page="]').map((_, el) => Number($(el).attr('href').match(/aginator-page=(\d+)/i)?.[1])).get().some(n => n > page);
    return { results, hasMore: next, page };
  }
  async resolve(url, signal) {
    if (!this.hasSession()) throw new Error('Nejdřív připoj Premium účet Přehraj.to v Nastavení.');
    const pageUrl = videoUrl(url);
    await (await this.request(pageUrl, { signal })).body?.cancel();
    const response = await this.request(pageUrl + '?do=download', { noRedirect: true, signal });
    return parseDownload(await response.text(), response.headers.get('location'));
  }
}

export class Tmdb {
  constructor(store, fetcher = fetch) { this.store = store; this.fetcher = fetcher; }
  async request(path, language = 'cs-CZ') {
    const token = this.store.secret('tmdbToken');
    if (!token) throw new Error('Pro hledání metadat vlož TMDB API Read Access Token v Nastavení.');
    const response = await this.fetcher(`https://api.themoviedb.org/3${path}${path.includes('?') ? '&' : '?'}language=${language}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(response.status === 401 ? 'TMDB token není platný.' : response.status === 404 ? 'Film s tímto TMDB ID neexistuje.' : 'TMDB je momentálně nedostupné.');
    return response.json();
  }
  format(movie) {
    return { tmdbId: movie.id, title: movie.title || movie.original_title, originalTitle: movie.original_title, year: Number(movie.release_date?.slice(0, 4)) || null, overview: movie.overview || '', poster: movie.poster_path ? `https://image.tmdb.org/t/p/w342${movie.poster_path}` : null, genreIds: movie.genre_ids || movie.genres?.map(g => g.id) || [], genreNames: movie.genres?.map(g => g.name) || [], rating: Number(movie.vote_average) || 0, voteCount: Number(movie.vote_count) || 0, popularity: Number(movie.popularity) || 0, releaseDate: movie.release_date || '', adult: movie.adult === true, runtime: Number(movie.runtime) || null };
  }
  async search(query) { return (await this.request(`/search/movie?include_adult=false&query=${encodeURIComponent(query)}`)).results.map(m => this.format(m)); }
  async movie(id) { return this.format(await this.request(`/movie/${id}`)); }
  // Český, anglický a původní název + alternativní názvy (CZ, SK, US, GB) pro hledání všech verzí.
  async titles(id) {
    const [cs, en] = await Promise.all([this.request(`/movie/${id}?append_to_response=alternative_titles`), this.request(`/movie/${id}`, 'en-US')]);
    const altTitles = (cs.alternative_titles?.titles || []).filter(t => ['CZ', 'SK', 'US', 'GB'].includes(t.iso_3166_1)).map(t => t.title).filter(Boolean);
    return { ...this.format(cs), englishTitle: en.title || cs.original_title || '', altTitles, imdbId: cs.imdb_id || null };
  }
  // ---------- seriály ----------
  formatShow(show) {
    return { tmdbId: show.id, kind: 'tv', title: show.name || show.original_name, originalTitle: show.original_name, year: Number(show.first_air_date?.slice(0, 4)) || null, overview: show.overview || '', poster: show.poster_path ? `https://image.tmdb.org/t/p/w342${show.poster_path}` : null, genreNames: show.genres?.map(g => g.name) || [], rating: Number(show.vote_average) || 0, voteCount: Number(show.vote_count) || 0, popularity: Number(show.popularity) || 0, adult: show.adult === true, runtime: Number(show.episode_run_time?.[0]) || null, seasons: (show.seasons || []).filter(x => x.season_number > 0 && x.episode_count > 0).map(x => ({ number: x.season_number, name: x.name || `Série ${x.season_number}`, episodes: x.episode_count, year: Number(x.air_date?.slice(0, 4)) || null })) };
  }
  async searchTv(query) { return (await this.request(`/search/tv?include_adult=false&query=${encodeURIComponent(query)}`)).results.map(s => this.formatShow(s)); }
  async show(id) {
    const [cs, en] = await Promise.all([this.request(`/tv/${id}?append_to_response=alternative_titles`), this.request(`/tv/${id}`, 'en-US')]);
    const altTitles = (cs.alternative_titles?.results || []).filter(t => ['CZ', 'SK', 'US', 'GB'].includes(t.iso_3166_1)).map(t => t.title).filter(Boolean);
    return { ...this.formatShow(cs), englishTitle: en.name || cs.original_name || '', altTitles };
  }
  async season(id, number) {
    const data = await this.request(`/tv/${id}/season/${number}`);
    return { number: data.season_number, name: data.name || `Série ${number}`, episodes: (data.episodes || []).map(e => ({ season: number, episode: e.episode_number, name: e.name || `Díl ${e.episode_number}`, runtime: Number(e.runtime) || null, airDate: e.air_date || '' })) };
  }
}

export function jellyfinHeaders(key) {
  return { Authorization: `MediaBrowser Token="${encodeURIComponent(key)}", Client="Filmovna", Version="1.0.1"` };
}

export function jellyfinHttpError(status) {
  if (status === 401 || status === 403) return `Jellyfin odmítl přihlášení (HTTP ${status}). Ověř uložený API klíč a jeho oprávnění.`;
  if (status === 404) return 'Jellyfin API nebylo nalezeno (HTTP 404). Ověř adresu, port a případnou základní cestu serveru.';
  if (status >= 300 && status < 400) return `Adresa Jellyfinu přesměrovává (HTTP ${status}). Ulož přímo konečnou adresu serveru.`;
  return `Jellyfin vrátil chybu HTTP ${status}. Ověř stav serveru.`;
}

export async function refreshJellyfin(store, fetcher = fetch) {
  const config = store.get('config', {}); const key = store.secret('jellyfinKey');
  if (!config.jellyfinUrl || !key) return { refreshed: false, message: 'Film je uložen. Jellyfin zatím není připojený.' };
  try {
    const url = new URL(config.jellyfinUrl);
    url.pathname = url.pathname.replace(/\/$/, '') + '/Library/Refresh';
    const response = await fetcher(url, { method: 'POST', headers: jellyfinHeaders(key), redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      await response.body?.cancel();
      return { refreshed: false, message: `Film je uložen. ${jellyfinHttpError(response.status)}` };
    }
    await response.body?.cancel();
    return { refreshed: true, message: 'Obnova knihovny Jellyfinu byla spuštěna.' };
  } catch { return { refreshed: false, message: 'Film je uložen, ale Jellyfin neodpovídá. Obnov knihovnu znovu.' }; }
}
