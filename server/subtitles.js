// České (případně slovenské) titulky z OpenSubtitles.com, uložené vedle videa pro Jellyfin.
import { promises as fs } from 'node:fs';
import { dirname, basename, extname, join } from 'node:path';

const API = 'https://api.opensubtitles.com/api/v1';
const AGENT = 'Filmovna v1.3.0';
const MASK = (1n << 64n) - 1n;

// Hash OpenSubtitles: velikost souboru + součet 64bitových slov prvních a posledních 64 KiB.
export async function movieHash(file) {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const chunk = 65536; let hash = BigInt(size);
    for (const position of [0, Math.max(0, size - chunk)]) {
      const buffer = Buffer.alloc(chunk);
      const { bytesRead } = await handle.read(buffer, 0, chunk, position);
      for (let i = 0; i + 8 <= bytesRead; i += 8) hash = (hash + buffer.readBigUInt64LE(i)) & MASK;
    }
    return hash.toString(16).padStart(16, '0');
  } finally { await handle.close(); }
}
export function subtitleSettings(config = {}) {
  const s = config.subtitles || {};
  return { auto: s.auto === true, langs: s.langs === 'cs,sk' ? 'cs,sk' : 'cs', username: s.username || '' };
}
// Nejdřív přesná shoda souboru (hash), pak nejstahovanější; titulky pro neslyšící až nakonec.
export function chooseSubtitle(data) {
  const items = (data || []).map(d => d?.attributes).filter(a => a?.files?.[0]?.file_id);
  items.sort((a, b) => Number(b.moviehash_match === true) - Number(a.moviehash_match === true) || Number(a.hearing_impaired === true) - Number(b.hearing_impaired === true) || (Number(b.download_count) || 0) - (Number(a.download_count) || 0));
  const best = items[0];
  return best ? { fileId: best.files[0].file_id, release: String(best.release || best.files[0].file_name || '').slice(0, 200), hashMatch: best.moviehash_match === true, language: best.language } : null;
}
export function subtitlePath(video, lang) { return join(dirname(video), `${basename(video, extname(video))}.${lang}.srt`); }

export class Subtitles {
  constructor(store, fetcher = fetch) { this.store = store; this.fetcher = fetcher; this.session = null; }
  settings() { return subtitleSettings(this.store.get('config', {})); }
  configured() { return !!this.store.secret('osApiKey'); }
  async request(path, { method = 'GET', body, token, base = API } = {}) {
    const key = this.store.secret('osApiKey');
    if (!key) throw new Error('Nejdřív vlož API klíč OpenSubtitles v Nastavení.');
    const response = await this.fetcher(base + path, { method, headers: { 'Api-Key': key, 'User-Agent': AGENT, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
    let data = null; try { data = await response.json(); } catch { /* prázdná odpověď */ }
    if (!response.ok) {
      const detail = String(data?.message || data?.errors?.[0] || '').slice(0, 160);
      if (response.status === 401 || response.status === 403) throw new Error(`OpenSubtitles odmítlo přihlášení (HTTP ${response.status}). Ověř API klíč${this.settings().username ? ', jméno a heslo' : ''}.`);
      if (response.status === 406 || response.status === 429) throw new Error(`OpenSubtitles: vyčerpaný denní limit stahování.${detail ? ` ${detail}` : ''}`);
      throw new Error(`OpenSubtitles vrátilo chybu HTTP ${response.status}.${detail ? ` ${detail}` : ''}`);
    }
    return data;
  }
  // Přihlášení je volitelné: bez účtu funguje hledání, stahování má menší denní limit.
  async login() {
    const { username } = this.settings(); const password = this.store.secret('osPassword');
    if (!username || !password) return null;
    if (this.session && Date.now() - this.session.at < 12 * 3600000) return this.session;
    const data = await this.request('/login', { method: 'POST', body: { username, password } });
    if (!data?.token) throw new Error('OpenSubtitles nevrátilo přihlašovací token.');
    const host = /^[a-z0-9.-]+\.opensubtitles\.com$/i.test(data.base_url || '') ? data.base_url : 'api.opensubtitles.com';
    this.session = { token: data.token, base: `https://${host}/api/v1`, at: Date.now() };
    return this.session;
  }
  async search({ file, tmdbId, season, episode, lang }) {
    const params = { languages: lang };
    if (file) { try { params.moviehash = await movieHash(file); } catch { /* soubor nejde přečíst, hledáme jen podle ID */ } }
    if (season != null) Object.assign(params, { parent_tmdb_id: tmdbId, season_number: season, episode_number: episode, type: 'episode' });
    else Object.assign(params, { tmdb_id: tmdbId, type: 'movie' });
    // API vyžaduje parametry seřazené podle abecedy, jinak přesměrovává.
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '').sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, String(v)]));
    const data = await this.request(`/subtitles?${query}`);
    return chooseSubtitle(data?.data);
  }
  async download(fileId) {
    const session = await this.login();
    const data = await this.request('/download', { method: 'POST', body: { file_id: fileId, sub_format: 'srt' }, token: session?.token, base: session?.base || API });
    let link; try { link = new URL(data?.link); } catch { throw new Error('OpenSubtitles nevrátilo odkaz na titulky.'); }
    if (link.protocol !== 'https:') throw new Error('OpenSubtitles vrátilo nezabezpečený odkaz.');
    const response = await this.fetcher(link.href, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) { await response.body?.cancel(); throw new Error(`Titulky nejdou stáhnout (HTTP ${response.status}).`); }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > 4 * 1024 * 1024 || !buffer.length) throw new Error('Titulky mají neplatnou velikost.');
    return buffer;
  }
  async test() {
    await this.login();
    const found = await this.search({ tmdbId: 27205, lang: 'cs' });
    return found ? 'OpenSubtitles je připojené, české titulky se najdou.' : 'OpenSubtitles je připojené.';
  }
  // Najde a uloží titulky k hotové úloze. Existující soubor nepřepíše.
  async fetchFor(job) {
    if (!job?.output) throw new Error('Úloha ještě nemá uložený soubor.');
    const tmdbId = job.show?.tmdbId || job.movie?.tmdbId;
    const langs = this.settings().langs.split(',');
    for (const lang of langs) {
      const target = subtitlePath(job.output, lang);
      if (await fs.stat(target).then(() => true, () => false)) return { path: target, lang, existing: true, release: '' };
      const found = await this.search({ file: job.output, tmdbId, season: job.episode?.season, episode: job.episode?.episode, lang });
      if (!found) continue;
      const buffer = await this.download(found.fileId);
      await fs.writeFile(target, buffer, { flag: 'wx' });
      return { path: target, lang, release: found.release, hashMatch: found.hashMatch };
    }
    return null;
  }
}
