// Formátování čísel a stavů, stejně jako ve webové Filmovně (public/app.js).

export const AKTIVNI = ['queued', 'resolving', 'downloading', 'verifying', 'importing'];
export const STAVY = {
  queued: 'Ve frontě', resolving: 'Připravuji stažení', downloading: 'Stahuji', verifying: 'Kontroluji video',
  importing: 'Ukládám na NAS', done: 'Hotovo', failed: 'Vyžaduje pozornost', cancelled: 'Zrušeno',
};
export const HLIDANI = { waiting: 'Hlídám', checking: 'Kontroluji', found: 'Našel jsem verzi', queued: 'Ve frontě', error: 'Chyba kontroly' };

export const cislo = (n, digits = 0) => Number(n).toLocaleString('cs-CZ', { maximumFractionDigits: digits });
export const plural = (n, one, few, many) => `${cislo(n)} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

export function bajty(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value === 0) return '0 B';
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  const i = Math.min(4, Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)));
  return `${cislo(value / 1024 ** i, i > 1 ? 1 : 0)} ${units[i]}`;
}

export function trvani(seconds) {
  const v = Math.max(0, Math.ceil(seconds));
  if (v < 60) return `${v} s`;
  if (v < 3600) return `${Math.floor(v / 60)} min`;
  if (v < 86400) return `${Math.floor(v / 3600)} h${Math.floor((v % 3600) / 60) ? ` ${Math.floor((v % 3600) / 60)} min` : ''}`;
  return `${Math.floor(v / 86400)} d${Math.floor((v % 86400) / 3600) ? ` ${Math.floor((v % 86400) / 3600)} h` : ''}`;
}

export const hodnoceni = movie => (movie?.rating ? cislo(movie.rating, 1) : '');

/** Délka filmu z minut: „2 h 28 min“. */
export function delka(minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (m <= 0) return '';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** „2010 · 2 h 28 min · ★ 8,4“ */
export function fakta(movie, { rating = true } = {}) {
  return [movie?.year, delka(movie?.runtime), rating && movie?.rating ? `★ ${hodnoceni(movie)}` : ''].filter(Boolean).join(' · ');
}
/** Totéž pro VoiceOver, bez symbolů. */
export function faktaNahlas(movie) {
  return [movie?.year, delka(movie?.runtime), movie?.rating ? `hodnocení ${hodnoceni(movie)} z 10` : ''].filter(Boolean).join(', ');
}

export function procenta(job) {
  return job.total > 0 ? Math.min(100, Math.floor((job.bytes / job.total) * 100)) : null;
}

/** „2,1 GB z 3,4 GB · 11 MB/s · zbývá asi 2 min“ – jen skutečná čísla ze serveru. */
export function prenos(job, now = Date.now()) {
  if (job.status !== 'downloading') return '';
  const parts = [job.total ? `${bajty(job.bytes)} z ${bajty(job.total)}` : bajty(job.bytes)];
  const updated = Date.parse(job.updatedAt);
  const fresh = !Number.isFinite(updated) || now - updated <= 10000;
  const speed = fresh && job.speed > 0 ? job.speed : 0;
  if (speed) {
    parts.push(`${bajty(speed)}/s`);
    if (job.total > 0) parts.push(`zbývá asi ${trvani((job.total - job.bytes) / speed)}`);
  }
  return parts.join(' · ');
}

export function pred(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 90) return 'právě teď';
  if (s < 3600) return `před ${Math.round(s / 60)} min`;
  if (s < 86400) return `před ${Math.round(s / 3600)} h`;
  return `před ${plural(Math.round(s / 86400), 'dnem', 'dny', 'dny')}`;
}

// Stupnice kvality: 2160p čtyři čtverečky, 1080p tři, 720p dva, SD jeden.
export function uroven(text) {
  const v = String(text || '').toLowerCase();
  if (/2160p|4k/.test(v)) return 4;
  if (/1440p|1080p/.test(v)) return 3;
  if (/720p/.test(v)) return 2;
  if (/(^|\D)(576|480|360|240)p|sd/.test(v)) return 1;
  return 0;
}

/** Pravděpodobný název filmu z názvu souboru: „Duna.Cast.druha.2024.1080p.WEB-DL.mkv“ → „Duna Cast druha“. */
export function odhadNazvu(soubor) {
  return String(soubor || '').replace(/\.(mkv|mp4|avi|mov)$/i, '').replace(/[._]/g, ' ')
    .split(/\b(?:19\d{2}|20\d{2}|2160p|1080p|720p|BluRay|WEB[ ._-]?DL|WEBRip|CZ|EN|titulky|dabing)\b/i)[0].replace(/\s+/g, ' ').replace(/[\s([{\-–]+$/, '').trim();
}

/** Je text odkaz (a ne název filmu)? */
export const jeOdkaz = text => /^https?:\/\//i.test(String(text || '').trim()) || /^(www\.)?prehraj\.to\//i.test(String(text || '').trim());

/** Odkaz na Přehraj.to jen pro skutečné adresy přes HTTPS. */
export function prehrajOdkaz(url) {
  return /^https:\/\/(www\.)?prehraj\.to\/[^\s]+$/i.test(String(url || '')) ? url : null;
}
