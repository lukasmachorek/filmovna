import { join, resolve, sep } from 'node:path';

export function safeName(value) {
  return String(value).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, ' ').replace(/[\[\]{}]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '').slice(0, 120).trim();
}
export function movieBase(movie) {
  const title = safeName(movie.title);
  if (!title || title === '.' || title === '..' || !Number.isInteger(movie.year) || movie.year < 1888 || movie.year > 2100 || !Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1) {
    throw new Error('Vyber název filmu, platný rok a TMDB ID.');
  }
  return `${title} (${movie.year}) [tmdbid-${movie.tmdbId}]`;
}
export function sourceType(text) {
  const match = String(text).match(/(?<![a-z0-9])(WEB[ ._-]?DL|WEB[ ._-]?Rip|Blu[ ._-]?Ray|BD[ ._-]?Rip|BR[ ._-]?Rip|DVD[ ._-]?Rip|HDTV|REMUX)(?![a-z0-9])/i);
  if (!match) return '';
  const key = match[0].replace(/[ ._-]/g, '').toLowerCase();
  return ({ webdl: 'WEB-DL', webrip: 'WEBRip', bluray: 'BluRay', bdrip: 'BDRip', brrip: 'BRRip', dvdrip: 'DVDRip', hdtv: 'HDTV', remux: 'REMUX' })[key];
}
export function resolution(width, height) {
  if (width >= 3800 || height >= 2100) return '2160p';
  if (width >= 2500 || height >= 1400) return '1440p';
  if (width >= 1900 || height >= 1000) return '1080p';
  if (width >= 1200 || height >= 700) return '720p';
  return `${height}p`;
}
export function destination(root, movie, quality, extension) {
  if (!/^(2160p|1440p|1080p|720p|[1-9]\d{1,3}p)( (WEB-DL|WEBRip|BluRay|BDRip|BRRip|DVDRip|HDTV|REMUX))?$/.test(quality)) throw new Error('Neplatné označení kvality.');
  if (!['mkv', 'mp4', 'avi', 'mov', 'webm', 'm4v', 'ts', 'mpg'].includes(extension)) throw new Error('Nepodporovaný formát videa.');
  const base = movieBase(movie);
  const folder = resolve(root, base);
  if (!folder.startsWith(resolve(root) + sep)) throw new Error('Neplatná cílová cesta.');
  return { base, folder, file: join(folder, `${base} - ${quality}.${extension}`) };
}
export function guessTitle(name) {
  return String(name).replace(/\.(mkv|mp4|avi|mov|webm)$/i, '').replace(/[._]/g, ' ').split(/\b(?:19\d{2}|20\d{2}|2160p|1080p|720p|BluRay|WEB[ ._-]?DL|WEBRip)\b/i)[0].replace(/\s+/g, ' ').trim();
}
const pad = n => String(n).padStart(2, '0');
export function episodeCode(season, episode) { return `S${pad(season)}E${pad(episode)}`; }
// Seriály podle Jellyfinu: Seriál (rok) [tmdbid-X]/Season 01/Seriál (rok) S01E03 - 1080p.mkv
export function episodeDestination(root, show, episode, quality, extension) {
  if (!/^(2160p|1440p|1080p|720p|[1-9]\d{1,3}p)( (WEB-DL|WEBRip|BluRay|BDRip|BRRip|DVDRip|HDTV|REMUX))?$/.test(quality)) throw new Error('Neplatné označení kvality.');
  if (!['mkv', 'mp4', 'avi', 'mov', 'webm', 'm4v', 'ts', 'mpg'].includes(extension)) throw new Error('Nepodporovaný formát videa.');
  const season = Number(episode?.season), number = Number(episode?.episode);
  if (!Number.isInteger(season) || season < 0 || season > 99 || !Number.isInteger(number) || number < 1 || number > 999) throw new Error('Neplatné číslo série nebo dílu.');
  const base = movieBase(show);
  const folder = resolve(root, base, `Season ${pad(season)}`);
  if (!folder.startsWith(resolve(root) + sep)) throw new Error('Neplatná cílová cesta.');
  const name = base.replace(/ \[tmdbid-\d+\]$/, '');
  return { base, folder, file: join(folder, `${name} ${episodeCode(season, number)} - ${quality}.${extension}`) };
}
