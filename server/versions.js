// Všechny verze filmu na Přehraj.to podle TMDB ID.
// Převzato z Filmíčku (app/ranking.py): hledá český, anglický i původní název,
// odfiltruje nesouvisející videa a seřadí verze podle jazyka a kvality.

// ---------- normalizace ----------
export function normalize(text) {
  const plain = String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  return ` ${plain} `; // mezery na okrajích fungují jako hranice slov
}

// ---------- jazyk ----------
export const LANG = { DUB: 5, CZ_PROBABLE: 4, SUB: 3, CZ_NAME: 2, SK_DUB: 1, OTHER: 0 };
export const LANG_LABELS = { 5: 'CZ dabing', 4: 'CZ (asi dabing)', 3: 'CZ titulky', 2: 'Český název', 1: 'SK dabing', 0: 'Jazyk neuveden' };
const CZ_DUB = / (cz ?dab\w*|czdab\w*|cesky dab\w*|ceskym dab\w*|cz audio) /;
const GENERIC_DUB = / (dabing|dabovan\w*|dab) /;
const SK_DUB = / (sk ?dab\w*|skdab\w*|slovensky dab\w*) /;
const SUB = / (cz ?tit\w*|cztit\w*|tit|titulky|titl\w*|cz ?subs?|czsubs?|ceske titulky) /;
const CZ = / (cz|cze|czech|cesky|cestina|ceske?) /;

export function detectLanguage(norm) {
  if (CZ_DUB.test(norm)) return LANG.DUB;
  const hasCz = CZ.test(norm);
  if (SK_DUB.test(norm) && !hasCz) return LANG.SK_DUB;
  if (GENERIC_DUB.test(norm)) return LANG.DUB; // na českém webu je samotný „dabing“ skoro vždy český
  if (SUB.test(norm)) return LANG.SUB;
  if (hasCz) return LANG.CZ_PROBABLE;
  return LANG.OTHER;
}

// ---------- rozlišení ----------
export const RES = { UHD: 4, FHD: 3, HD: 2, SD: 1, CAM: 0 };
const RES_LABELS = { 4: '2160p', 3: '1080p', 2: '720p', 1: 'SD?', 0: 'CAM' };
const CAM = / (cam|camrip|hdcam|ts|telesync|hdts|tc|telecine|hdtc) /;
const R4K = /2160|uhd| 4k|4k |ultra hd/;
const R1080 = / (1080p?|1080i|fullhd|full hd|fhd) /;
const R720 = / (720p?|hd|hdrip|hdtv) /;

export function detectResolution(norm) {
  if (CAM.test(norm)) return RES.CAM;
  if (R4K.test(norm)) return R1080.test(norm) ? RES.FHD : RES.UHD; // „1080p 4K,HD,CZ“ je jen spam štítků
  if (R1080.test(norm)) return RES.FHD;
  if (R720.test(norm)) return RES.HD;
  return RES.SD;
}
// GB na hodinu videa → hrubý odhad rozlišení pro soubory bez štítku
export function estimateResolution(sizeGb, seconds) {
  if (!sizeGb || !seconds) return null;
  const perHour = sizeGb / (seconds / 3600);
  if (perHour >= 14) return RES.UHD;
  if (perHour >= 2.5) return RES.FHD;
  if (perHour >= 1) return RES.HD;
  return RES.SD;
}

// ---------- údaje z výsledku ----------
export function parseSize(text) {
  const m = String(text ?? '').match(/([\d.,]+)\s*(KB|MB|GB|TB)/i);
  if (!m) return 0;
  return Number(m[1].replace(',', '.')) * { KB: 1e-6, MB: 1e-3, GB: 1, TB: 1e3 }[m[2].toUpperCase()];
}
export function parseDuration(text) {
  return String(text ?? '').trim().split(':').filter(p => /^\d+$/.test(p)).reduce((sum, part) => sum * 60 + Number(part), 0);
}
const YEAR = /(?<![\dx])(19[2-9]\d|20[0-4]\d)(?![\dx])/gi;
export function yearsIn(title) { return [...String(title).matchAll(YEAR)].map(m => Number(m[1])); }

// ---------- relevance ----------
// Za názvem následuje číslo dílu („Shrek 2“), ne zvuk 5.1 nebo 2.0.
function cleanMatch(norm, name) {
  for (let index = norm.indexOf(name); index !== -1; index = norm.indexOf(name, index + 1)) {
    const [next, after] = norm.slice(index + name.length).split(' ');
    if (!/^([2-9]|ii|iii|iv)$/.test(next) || after === '0' || after === '1') return true;
  }
  return false;
}
export function titleMatches(norm, names) {
  return names.some(name => { const n = normalize(name); return n.trim().length >= 2 && cleanMatch(norm, n); });
}
export function isRelevant(item, movie, names) {
  if (!titleMatches(normalize(item.title), names)) return false;
  const years = yearsIn(item.title);
  if (movie.year && years.length && !years.some(y => Math.abs(y - movie.year) <= 1)) return false;
  const seconds = parseDuration(item.duration);
  if (movie.runtime && seconds) {
    const minutes = seconds / 60;
    if (minutes < movie.runtime * 0.75 || minutes > movie.runtime * 1.45) return false; // trailer, epizoda, jiný film
  }
  return true;
}

// ---------- dotazy ----------
export function searchNames(movie) {
  const seen = new Set(); const out = [];
  for (const title of [movie.title, movie.englishTitle, movie.originalTitle, ...(movie.altTitles || [])]) {
    const key = normalize(title);
    if (title && key.trim() && !seen.has(key)) { seen.add(key); out.push(title); }
  }
  return out;
}
// Český, anglický i původní název, každý s rokem i bez. Přehraj.to hledá bez ohledu na diakritiku.
export function buildQueries(movie) {
  const queries = []; const seen = new Set();
  const add = query => { const q = query.replace(/:/g, ' ').replace(/\s+/g, ' ').trim(); if (q && !seen.has(q.toLowerCase())) { seen.add(q.toLowerCase()); queries.push(q); } };
  for (const title of [movie.title, movie.englishTitle, movie.originalTitle]) {
    if (!title || !normalize(title).trim()) continue; // původní název v jiném písmu (japonština…) nemá smysl hledat
    if (movie.year) add(`${title} ${movie.year}`);
    add(title);
  }
  return queries;
}

// ---------- řazení ----------
function czechOnlyName(movie) {
  const others = new Set([movie.englishTitle, movie.originalTitle].filter(Boolean).map(normalize));
  return movie.title && !others.has(normalize(movie.title)) ? movie.title : null;
}
export function annotate(item, movie = null) {
  const norm = normalize(item.title);
  let lang = detectLanguage(norm);
  if (lang === LANG.OTHER && movie) {
    const cz = czechOnlyName(movie);
    if (cz && norm.includes(normalize(cz))) lang = LANG.CZ_NAME; // nahráno pod českým názvem → nejspíš český zvuk
  }
  let res = detectResolution(norm); let estimated = false;
  const sizeGb = parseSize(item.size); const seconds = parseDuration(item.duration) || (movie?.runtime || 0) * 60;
  if (res === RES.SD) {
    const guess = estimateResolution(sizeGb, seconds);
    if (guess && guess !== RES.SD) { res = guess; estimated = true; }
  }
  return { ...item, sizeGb: Math.round(sizeGb * 100) / 100, seconds: parseDuration(item.duration), lang, langLabel: LANG_LABELS[lang], res, resEstimated: estimated, resLabel: RES_LABELS[res] };
}
function better(a, b) { return b.lang - a.lang || b.res - a.res || Number(a.resEstimated) - Number(b.resEstimated) || b.sizeGb - a.sizeGb; }

// Stejná velikost a délka = stejný soubor nahraný vícekrát. Zobrazí se jako jedna verze s kopiemi;
// jazyk a kvalitu převezme z nejpopisnějšího názvu.
export function rankVersions(items, movie) {
  const names = searchNames(movie); const groups = new Map();
  for (const item of items) {
    if (!isRelevant(item, movie, names)) continue;
    const entry = annotate(item, movie);
    const key = entry.sizeGb && entry.seconds ? `${String(entry.size).replace(/\s+/g, '').toLowerCase()}|${entry.seconds}` : entry.url;
    (groups.get(key) || groups.set(key, []).get(key)).push(entry);
  }
  return [...groups.values()].map(copies => {
    copies.sort(better);
    const [best, ...rest] = copies;
    return { ...best, copies: rest.map(c => ({ id: c.id, title: c.title, url: c.url, thumbnail: c.thumbnail, duration: c.duration, size: c.size, quality: c.quality, sourceType: c.sourceType || best.sourceType })) };
  }).sort(better);
}

// ---------- hledání ----------
const CACHE_TTL = 3600000;
export class VersionFinder {
  constructor(prehraj, tmdb, options = {}) {
    this.prehraj = prehraj; this.tmdb = tmdb; this.cache = new Map(); this.pending = new Map();
    this.maxPages = options.maxPages ?? 3; this.maxRequests = options.maxRequests ?? 12;
  }
  async page(query, page) {
    const key = `${query.toLowerCase()}|${page}`; const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value;
    const value = await this.prehraj.search(query, page);
    this.cache.delete(key); this.cache.set(key, { at: Date.now(), value });
    if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value);
    return value;
  }
  find(id) {
    if (!this.pending.has(id)) this.pending.set(id, this.run(id).finally(() => this.pending.delete(id)));
    return this.pending.get(id);
  }
  async run(id) {
    const movie = await this.tmdb.titles(id);
    const names = searchNames(movie); const queries = buildQueries(movie);
    if (!queries.length) throw new Error('Film nemá název v latince, podle kterého by šel na Přehraj.to najít.');
    const found = new Map(); const warnings = []; let requests = 0; let stop = false;
    for (const query of queries) {
      for (let page = 1; page <= this.maxPages && requests < this.maxRequests; page++) {
        requests++;
        let result;
        try { result = await this.page(query, page); }
        catch (err) {
          warnings.push(err.message || 'Přehraj.to neodpovědělo.');
          if (/omezuje|ověření/.test(err.message)) stop = true; // při blokaci nebombardujeme další dotazy
          break;
        }
        let fresh = 0;
        for (const item of result.results) {
          if (found.has(item.url)) continue;
          found.set(item.url, item);
          if (isRelevant(item, movie, names)) fresh++;
        }
        if (!result.hasMore || !fresh) break; // další stránky už by byly mimo film
      }
      if (stop || requests >= this.maxRequests) break;
    }
    if (!found.size && warnings.length) throw new Error(warnings[0]);
    const results = rankVersions([...found.values()], movie);
    return { movie, queries, scanned: found.size, files: results.reduce((sum, r) => sum + 1 + r.copies.length, 0), results, warnings: [...new Set(warnings)] };
  }
}

// ---------- nejlepší verze ----------
// Pravidla: minimální jazyk (dabing / dabing nebo titulky / cokoliv), minimální kvalita a strop velikosti.
export const BEST_DEFAULT = Object.freeze({ lang: 'dub', minRes: RES.FHD, maxGb: null });
const LANG_MIN = { dub: LANG.CZ_PROBABLE, sub: LANG.SUB, any: LANG.OTHER };
export function bestRules(input = {}) {
  const lang = Object.hasOwn(LANG_MIN, input?.lang) ? input.lang : BEST_DEFAULT.lang;
  const minRes = [RES.SD, RES.HD, RES.FHD, RES.UHD].includes(Number(input?.minRes)) ? Number(input.minRes) : BEST_DEFAULT.minRes;
  const max = Number(input?.maxGb);
  const maxGb = input?.maxGb != null && input.maxGb !== '' && Number.isFinite(max) && max > 0 && max <= 500 ? Math.round(max * 10) / 10 : null;
  return { lang, minRes, maxGb };
}
// Výsledky jsou už seřazené (jazyk → kvalita → velikost), takže první vyhovující je nejlepší.
export function pickBest(results, rules) {
  const r = bestRules(rules);
  return results.find(v => v.res > RES.CAM && v.lang >= LANG_MIN[r.lang] && !(r.lang !== 'any' && v.lang === LANG.SK_DUB) && v.res >= r.minRes && (!r.maxGb || !v.sizeGb || v.sizeGb <= r.maxGb)) || null;
}
export function describeVersion(v) {
  return [v.lang === LANG.OTHER ? 'jazyk neuveden' : v.langLabel, v.resEstimated ? `~${v.resLabel}` : v.resLabel, v.size].filter(Boolean).join(' · ');
}
export function describeRules(rules) {
  const r = bestRules(rules);
  return [{ dub: 'CZ dabing', sub: 'CZ dabing nebo titulky', any: 'jakýkoliv jazyk' }[r.lang], `od ${RES_LABELS[r.minRes] === 'SD?' ? 'SD' : RES_LABELS[r.minRes]}`, r.maxGb ? `do ${String(r.maxGb).replace('.', ',')} GB` : ''].filter(Boolean).join(', ');
}
