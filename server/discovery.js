// Tipy na filmy dává Seerr: jeho doporučení k uloženým filmům, trendy a populární filmy.
// Filmovna nic nepřepočítává, jen vyřadí, co už znáš (uložené, Nezajímá) nebo co Seerr už má.
import {SEERR_KNOWN} from './seerr.js';

const HOUR = 3600000;
const SEEDS = 4; // z kolika posledních uložených filmů brát doporučení Seerru
// Druhy tipů: mix (pro tebe), trendy, populární a filmy, které teprve vyjdou.
export const KINDS = ['mix', 'trending', 'popular', 'upcoming'];
const LISTS = {trending: {ttl: 3 * HOUR, reason: 'Teď frčí · Seerr'}, popular: {ttl: 6 * HOUR, reason: 'Populární · Seerr'}, upcoming: {ttl: 6 * HOUR, reason: 'Brzy vyjde · Seerr'}};
const czDate = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('cs-CZ', {day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague'});

async function mapLimit(values, fn, concurrency = 4) {
  const output = new Array(values.length); let next = 0;
  await Promise.all(Array.from({length: Math.min(concurrency, values.length)}, async () => { while (next < values.length) { const i = next++; output[i] = await fn(values[i], i); } }));
  return output;
}

/** Výsledek ze Seerru ve tvaru filmu Filmovny. */
export function fromSeerr(item, genreNames = {}) {
  const genreIds = Array.isArray(item.genreIds) ? item.genreIds : [];
  return {tmdbId: item.id, title: item.title || item.originalTitle || '', originalTitle: item.originalTitle || '', year: Number(item.releaseDate?.slice(0, 4)) || null, overview: item.overview || '', poster: item.posterPath ? `https://image.tmdb.org/t/p/w342${item.posterPath}` : null, genreIds, genreNames: genreIds.map(id => genreNames[id]).filter(Boolean), rating: Number(item.voteAverage) || 0, voteCount: Number(item.voteCount) || 0, popularity: Number(item.popularity) || 0, releaseDate: item.releaseDate || '', adult: item.adult === true, runtime: null};
}

/**
 * Proloží zdroje Seerru (doporučení ke každému uloženému filmu, trendy, populární) jeden po druhém,
 * aby žádný zdroj nepřehlušil ostatní. Pořadí uvnitř zdroje je pořadí Seerru.
 */
export function interleave(pools, excluded = new Set(), today = new Date().toISOString().slice(0, 10), {future = false} = {}) {
  const seen = new Set(excluded), queues = pools.map(pool => ({...pool, i: 0})), result = [];
  const fits = item => item && (!item.mediaType || item.mediaType === 'movie') && Number.isSafeInteger(item.id) && item.id > 0 && !seen.has(item.id) && item.adult !== true && (item.title || item.originalTitle) && item.releaseDate && (future || item.releaseDate <= today) && !SEERR_KNOWN.has(item.mediaInfo?.status);
  for (let added = true; added;) {
    added = false;
    for (const queue of queues) {
      while (queue.i < queue.items.length) {
        const item = queue.items[queue.i++];
        if (!fits(item)) continue;
        seen.add(item.id); result.push({item, reason: queue.reason}); added = true; break;
      }
    }
  }
  return result;
}

// Ze stránky Seerru si pamatujeme jen to, co tipy potřebují (celé odpovědi jsou zbytečně velké).
const SLIM = ['id', 'mediaType', 'title', 'originalTitle', 'releaseDate', 'genreIds', 'voteAverage', 'voteCount', 'popularity', 'posterPath', 'overview', 'adult'];
export function slimPage(data) {
  return {results: (Array.isArray(data?.results) ? data.results : []).map(item => ({...Object.fromEntries(SLIM.filter(k => item[k] !== undefined).map(k => [k, item[k]])), ...(item.mediaInfo ? {mediaInfo: {status: item.mediaInfo.status}} : {})}))};
}

export class Discovery {
  constructor(store, tmdb, seerr) { this.store = store; this.tmdb = tmdb; this.seerr = seerr; this.cache = store.get('discoveryCache', {}); this.pending = new Map(); }
  async cached(key, loader, ttl = 24 * HOUR) {
    const item = this.cache[key]; if (item && Date.now() - item.at < ttl) return item.value;
    if (this.pending.has(key)) return this.pending.get(key);
    const task = (async () => { const value = await loader(); this.cache[key] = {at: Date.now(), value}; const entries = Object.entries(this.cache).sort((a, b) => b[1].at - a[1].at).slice(0, 400); this.cache = Object.fromEntries(entries); this.persist(); return value; })();
    this.pending.set(key, task); try { return await task; } finally { this.pending.delete(key); }
  }
  // Zápis do SQLite je na SD kartě pomalý: změny se sloučí a uloží jednou.
  persist() {
    if (this.saving) return;
    this.saving = setTimeout(() => { this.saving = null; try { this.store.set('discoveryCache', this.cache); } catch { /* databáze už je zavřená */ } }, 300);
    this.saving.unref?.();
  }
  flush() { if (this.saving) { clearTimeout(this.saving); this.saving = null; this.store.set('discoveryCache', this.cache); } }
  movie(id) { return this.cached(`movie:${id}`, () => this.tmdb.movie(id), 7 * 24 * HOUR); }
  forget(prefix) { this.cache = Object.fromEntries(Object.entries(this.cache).filter(([key]) => !key.startsWith(prefix))); this.persist(); }
  async feed(page = 1, force = false, kind = 'mix') {
    if (!KINDS.includes(kind)) throw new Error('Neznámý druh tipů.');
    if (!this.seerr?.configured()) throw new Error('Tipy na filmy dává Seerr. Připoj ho v Nastavení (adresa a API klíč).');
    if (force) this.forget('seerr:');
    const preferences = this.store.preferences(), saved = preferences.filter(p => p.status === 'saved');
    const warnings = [];
    const safe = async (fn, fallback) => { try { return await fn(); } catch (error) { warnings.push(error.message); return fallback; } };
    const list = (name, p) => safe(() => this.cached(`seerr:${name}:${p}`, async () => slimPage(await this.seerr.discover(name, p)), LISTS[name].ttl), {results: []});
    const genres = Object.fromEntries((await safe(() => this.cached('seerr:genres', () => this.seerr.genres(), 7 * 24 * HOUR), [])).map(g => [g.id, g.name]));
    const seeds = kind === 'mix' ? saved.slice(0, SEEDS).map(p => p.movie) : [];
    let pools;
    if (kind === 'mix') {
      const recommended = await mapLimit(seeds, async seed => ({reason: `Podobné jako ${seed.title} · Seerr`, items: (await safe(() => this.cached(`seerr:recs:${seed.tmdbId}:${page}`, async () => slimPage(await this.seerr.recommendations(seed.tmdbId, page))), {results: []})).results || []}));
      const [trending, popular] = await Promise.all([list('trending', page), list('popular', page)]);
      pools = [...recommended, {reason: LISTS.trending.reason, items: trending.results || []}, {reason: 'Oblíbené · Seerr', items: popular.results || []}];
    } else {
      // Jeden seznam Seerru: dvě jeho stránky na jednu stránku Filmovny, ať po vyřazení zbude dost karet.
      const pages = await Promise.all([list(kind, 2 * page - 1), list(kind, 2 * page)]);
      pools = [{reason: LISTS[kind].reason, items: pages.flatMap(p => p.results || [])}];
    }
    if (pools.every(pool => !pool.items.length) && warnings.length) throw new Error(warnings[0]);
    const picked = interleave(pools, new Set(preferences.map(p => p.movie.tmdbId)), undefined, {future: kind === 'upcoming'}).slice(0, 40);
    // Seerr občas vrátí anglický název; český název, žánry a délku doplní TMDB (týden v mezipaměti).
    const tmdbReady = Boolean(this.store.secret('tmdbToken'));
    const movies = await mapLimit(picked, async ({item, reason}) => {
      const base = fromSeerr(item, genres);
      const details = tmdbReady ? await this.movie(item.id).catch(() => null) : null;
      return {...base, ...(details ? {title: details.title || base.title, originalTitle: details.originalTitle || base.originalTitle, overview: details.overview || base.overview, poster: details.poster || base.poster, genreNames: details.genreNames?.length ? details.genreNames : base.genreNames, runtime: details.runtime || null} : {}), reason: kind === 'upcoming' ? `Vyjde ${czDate(item.releaseDate)} · Seerr` : reason};
    }, 8);
    return {movies, page, kind, source: 'seerr', library: null, savedCount: saved.length, personalized: seeds.length > 0, warning: warnings.length ? 'Část tipů ze Seerru se nepodařilo načíst. Ukazuji dostupné filmy.' : ''};
  }
}
