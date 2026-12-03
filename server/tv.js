// Díly seriálu na Přehraj.to: hledá celou sérii („Název S01“) a chybějící díly zvlášť („Název S01E05“).
import { normalize, titleMatches, searchNames, rankVersions, pickBest } from './versions.js';

const pad = n => String(n).padStart(2, '0');
// Kódy dílů v normalizovaném názvu: S01E03, S01E03E04, 1x03, „1. série 3. díl“.
export function episodeCodes(norm) {
  const out = [];
  for (const m of norm.matchAll(/ s(\d{1,2}) ?e(\d{1,3})(?: ?e(\d{1,3}))?(?= )/g)) {
    out.push({ season: Number(m[1]), episode: Number(m[2]) });
    if (m[3]) out.push({ season: Number(m[1]), episode: Number(m[3]) });
  }
  for (const m of norm.matchAll(/ (\d{1,2})x(\d{2,3})(?= )/g)) out.push({ season: Number(m[1]), episode: Number(m[2]) });
  for (const m of norm.matchAll(/ (\d{1,2}) (?:serie|seria|sezona|rada) (\d{1,3}) (?:dil|epizoda|cast)(?= )/g)) out.push({ season: Number(m[1]), episode: Number(m[2]) });
  return out;
}
export function seasonQueries(show, season) {
  const out = []; const seen = new Set();
  for (const title of [show.title, show.englishTitle, show.originalTitle]) {
    if (!title || !normalize(title).trim()) continue;
    const q = `${title.replace(/:/g, ' ').replace(/\s+/g, ' ').trim()} S${pad(season)}`;
    if (!seen.has(q.toLowerCase())) { seen.add(q.toLowerCase()); out.push(q); }
  }
  return out;
}

export class EpisodeFinder {
  constructor(versions, tmdb, options = {}) {
    this.versions = versions; this.tmdb = tmdb; this.pending = new Map();
    this.maxPages = options.maxPages ?? 3; this.maxRequests = options.maxRequests ?? 24;
  }
  find(id, season) {
    const key = `${id}|${season}`;
    if (!this.pending.has(key)) this.pending.set(key, this.run(id, season).finally(() => this.pending.delete(key)));
    return this.pending.get(key);
  }
  async run(id, number) {
    const [show, season] = await Promise.all([this.tmdb.show(id), this.tmdb.season(id, number)]);
    const names = searchNames(show); const queries = seasonQueries(show, number);
    if (!queries.length) throw new Error('Seriál nemá název v latince, podle kterého by šel na Přehraj.to najít.');
    const found = new Map(); const warnings = []; const used = []; let requests = 0; let stop = false;
    const collect = items => {
      let fresh = 0;
      for (const item of items) {
        if (found.has(item.url)) continue;
        const norm = normalize(item.title);
        if (!titleMatches(norm, names)) continue;
        const codes = episodeCodes(norm).filter(c => c.season === number);
        if (!codes.length) continue;
        found.set(item.url, { item, codes }); fresh++;
      }
      return fresh;
    };
    const scan = async (query, pages) => {
      used.push(query);
      for (let page = 1; page <= pages && requests < this.maxRequests && !stop; page++) {
        requests++;
        let result;
        try { result = await this.versions.page(query, page); }
        catch (err) { warnings.push(err.message || 'Přehraj.to neodpovědělo.'); if (/omezuje|ověření/.test(err.message)) stop = true; return; }
        if (!collect(result.results) || !result.hasMore) return;
      }
    };
    for (const query of queries) { if (stop || requests >= this.maxRequests) break; await scan(query, this.maxPages); }
    // Díly, které se v hledání celé série neukázaly, zkusíme ještě jednotlivě.
    const covered = () => new Set([...found.values()].flatMap(f => f.codes.map(c => c.episode)));
    for (const ep of season.episodes) {
      if (stop || requests >= this.maxRequests) break;
      if (covered().has(ep.episode) || (ep.airDate && ep.airDate > new Date().toISOString().slice(0, 10))) continue;
      await scan(`${queries[0].replace(/ S\d+$/, '')} S${pad(number)}E${pad(ep.episode)}`, 1);
    }
    if (!found.size && warnings.length) throw new Error(warnings[0]);
    const episodes = season.episodes.map(ep => {
      const candidates = [...found.values()].filter(f => f.codes.some(c => c.episode === ep.episode)).map(f => f.item);
      const runtime = ep.runtime || show.runtime || null;
      const versions = rankVersions(candidates, { ...show, year: null, runtime: runtime && runtime >= 15 ? runtime : null }).slice(0, 12);
      return { ...ep, runtime, versions };
    });
    return { show, season: { number: season.number, name: season.name }, episodes, queries: used, scanned: found.size, warnings: [...new Set(warnings)] };
  }
}
export function bestEpisodes(result, rules) {
  return result.episodes.map(ep => ({ episode: ep.episode, best: pickBest(ep.versions, rules)?.id || null }));
}
