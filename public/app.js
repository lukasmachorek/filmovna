const icons = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  library: '<rect x="3" y="5" width="18" height="15"/><path d="M7 2v6m10-6v6M3 11h18m-12 0v9m6-9v9"/>',
  settings: '<path d="M4 7h10m4 0h2M4 17h4m4 0h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  logout: '<path d="M9 4H4v16h5m5-4 4-4-4-4m-6 4h13"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  play: '<path d="m8 5 11 7-11 7V5Z"/>',
  external: '<path d="M14 4h6v6m0-6-9 9m7 1v6H4V6h6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  refresh: '<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
  film: '<rect x="3" y="3" width="18" height="18"/><path d="M7 3v18m10-18v18M3 8h4m-4 8h4m10-8h4m-4 8h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  discover: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
  undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  tv: '<rect x="3" y="6" width="18" height="13"/><path d="m8 2 4 4 4-4"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Z"/><path d="M10 21h4"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.film}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Odkaz na stránku souboru na Přehraj.to, jen pro skutečné adresy Přehraj.to přes HTTPS.
function prehrajHref(url) { try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)prehraj\.to$/.test(u.hostname) ? u.href : ''; } catch { return ''; } }
function openLink(item, label = 'Ověřit na Přehraj.to') { const href = prehrajHref(item?.url); return href ? `<a class="open-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`${label}: ${item.title || 'soubor'} (nová záložka)`)}">${esc(label)}${icon('external')}</a>` : ''; }
const $ = selector => document.querySelector(selector);
const plural = (n, one, few, many) => `${n.toLocaleString('cs-CZ')} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
const routes = { search: ['Hledat filmy', 'search', 'Hledat'], discover: ['Objevovat', 'discover', 'Objevit'], saved: ['Uložené', 'heart', 'Uložené'], downloads: ['Stahování', 'download', 'Stahování'], library: ['Knihovna', 'library', 'Knihovna'], settings: ['Nastavení', 'settings', 'Nastavení'] };
const activeStates = ['queued', 'resolving', 'downloading', 'verifying', 'importing'];
const stateNames = { queued: 'Ve frontě', resolving: 'Připravuji stažení', downloading: 'Stahuji', verifying: 'Kontroluji video', importing: 'Ukládám na NAS', done: 'Dokončeno', failed: 'Vyžaduje pozornost', cancelled: 'Zrušeno' };
let state = { jobs: [], services: {}, config: {}, disk: {}, paused: false };
let route = location.hash.slice(1) || 'search';
let search = { query: '', results: [], page: 1, hasMore: false, busy: false, error: '', performed: false, filter: 'all', lang: 'all', mode: 'text', versions: null, tmdbId: null, printed: false, kind: 'films', films: null, shows: null, fromPicker: false, showId: null, show: null, season: null, seasonData: null, seasonBusy: false };
let libraryMovies = []; let libraryShows = []; let showsAvailable = false; let libraryLoaded = false; let libraryError = '';
let jobFilter = 'active'; let source = null; let metadata = []; let selectedMovie = null; let lastSync = 0; let lastPreferencesSync = 0; let syncing = false; let loggedIn = false; let searchRun = 0;
const TASTE_KINDS = [['mix', 'Pro tebe'], ['trending', 'Teď frčí'], ['popular', 'Populární'], ['upcoming', 'Brzy vyjde']];
let taste = { kind: 'mix', movies: [], preferences: [], loading: false, loaded: false, error: '', warning: '', library: null, personalized: false, page: 1, busy: false, undo: null, fetchedAt: 0 };
let savedFilter = 'saved'; let savedQuery = ''; let discoverySelection = null; let tasteRun = 0;

// ---------- formátování ----------
function bytes(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB']; const index = Math.min(4, Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)));
  return `${(value / 1024 ** index).toLocaleString('cs-CZ', { maximumFractionDigits: index > 1 ? 1 : 0 })} ${units[index]}`;
}
function downloadTiming(job, now = Date.now()) {
  if (job.status !== 'downloading') return null;
  const updated = Date.parse(job.updatedAt);
  const stale = Number.isFinite(updated) && now - updated > 10000;
  const speed = !stale && Number.isFinite(job.speed) && job.speed > 0 ? job.speed : 0;
  const knownSize = Number.isFinite(job.total) && job.total > 0 && Number.isFinite(job.bytes) && job.bytes >= 0;
  return { speed, seconds: speed && knownSize ? Math.max(0, Math.ceil((job.total - job.bytes) / speed)) : null };
}
function duration(seconds) {
  const value = Math.max(0, Math.ceil(seconds));
  if (value < 60) return `${value} s`;
  if (value < 3600) return `${Math.floor(value / 60)} min${value % 60 ? ` ${value % 60} s` : ''}`;
  if (value < 86400) return `${Math.floor(value / 3600)} h${Math.floor(value % 3600 / 60) ? ` ${Math.floor(value % 3600 / 60)} min` : ''}`;
  return `${Math.floor(value / 86400)} d${Math.floor(value % 86400 / 3600) ? ` ${Math.floor(value % 86400 / 3600)} h` : ''}`;
}
function remainingText(job) {
  const timing = downloadTiming(job); if (!timing) return '';
  return timing.seconds === null ? 'Odhaduji zbývající čas…' : timing.seconds === 0 ? 'Dokončuji přenos…' : `Zbývá asi ${duration(timing.seconds)}`;
}
function transferDetails(job) {
  const timing = downloadTiming(job); if (!timing) return '';
  return `<p class="transfer"><span>Rychlost <strong>${bytes(timing.speed)}/s</strong></span><span>${esc(remainingText(job))}</span></p>`;
}
function percent(job) { return job.total ? Math.min(100, Math.floor(job.bytes / job.total * 100)) : null; }
function progressBar(job, label) { return `<progress class="progress" max="100" ${job.total ? `value="${Math.min(100, job.bytes / job.total * 100)}"` : ''} aria-label="${esc(label)}"></progress>`; }
// Jedna stupnice kvality všude: 2160p čtyři čtverečky, 1080p tři, 720p dva, SD jeden.
function qualityLevel(text) {
  const value = String(text || '').toLowerCase();
  if (/2160p|4k/.test(value)) return 4;
  if (/1440p|1080p/.test(value)) return 3;
  if (/720p/.test(value)) return 2;
  if (/(^|\D)(576|480|360|240)p|sd/.test(value)) return 1;
  return 0;
}
function qmark(level, label) { return `<span class="qmark" data-level="${level}" role="img" aria-label="Kvalita ${esc(label || 'neuvedena')}" title="${esc(label || 'Kvalita neuvedena')}"><i></i><i></i><i></i><i></i></span>`; }
function catalogNo(id) { return id ? `<span class="catalog">TMDB ${esc(id)}</span>` : ''; }
function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000; if (!Number.isFinite(s)) return '';
  if (s < 90) return 'právě teď'; if (s < 3600) return `před ${Math.round(s / 60)} min`; if (s < 86400) return `před ${Math.round(s / 3600)} h`;
  return `před ${plural(Math.round(s / 86400), 'dnem', 'dny', 'dny')}`;
}
function until(iso) {
  const s = (Date.parse(iso) - Date.now()) / 1000; if (!Number.isFinite(s)) return '';
  if (s < 90) return 'brzy'; if (s < 3600) return `za ${Math.round(s / 60)} min`; if (s < 86400) return `za ${Math.round(s / 3600)} h`;
  return `za ${Math.round(s / 86400)} d`;
}
const langNames = { cs: 'čeština', sk: 'slovenština', eng: 'angličtina', en: 'angličtina', ger: 'němčina', deu: 'němčina', fre: 'francouzština', fra: 'francouzština', spa: 'španělština', ita: 'italština', pol: 'polština', rus: 'ruština', jpn: 'japonština', kor: 'korejština' };
function langName(code) { return langNames[code] || code || 'neoznačeno'; }
const pad2 = n => String(n).padStart(2, '0');
// ---------- už to máš ----------
function ownedInfo(id) {
  if (!id) return null;
  const lib = libraryMovies.find(m => m.tmdbId === id);
  const active = state.jobs.find(j => j.movie?.tmdbId === id && j.kind !== 'episode' && activeStates.includes(j.status));
  if (!lib && !active) return null;
  return { library: !!lib, qualities: [...new Set((lib?.files || []).map(f => f.quality).filter(Boolean))], active };
}
function ownedText(info) {
  if (!info) return '';
  const parts = [];
  if (info.library) parts.push(info.qualities.length ? `V knihovně už máš ${info.qualities.join(', ')}` : 'Složku s tímhle filmem už v knihovně máš');
  if (info.active) parts.push(info.active.status === 'queued' ? 'Jedna verze už čeká ve frontě' : 'Jedna verze se právě stahuje');
  return parts.join('. ') + '.';
}
function ownedNote(id, extra = 'Další verze se uloží vedle.') { const info = ownedInfo(id); return info ? `<p class="owned-note">${icon('check')}<span>${esc(ownedText(info))} ${esc(extra)}</span></p>` : ''; }
// ---------- hlídání ----------
const watchStates = { waiting: 'Hlídám', checking: 'Kontroluji', found: 'Našel jsem', queued: 'Ve frontě', error: 'Chyba kontroly' };
function watchOf(id) { return (state.watches || []).find(w => w.tmdbId === id) || null; }
function watchStatus(w) { return `${watchStates[w.status] || 'Hlídám'}${w.checkedAt ? `, naposledy ${ago(w.checkedAt)}` : ''}`; }

async function api(path, options = {}) {
  const response = await fetch('/api' + path, { ...options, headers: { 'Content-Type': 'application/json', 'X-Filmovna': '1', ...options.headers }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  const data = await response.json();
  if (!response.ok) { if (response.status === 401 && !path.startsWith('/auth')) { loggedIn = false; showAuth(true); } throw new Error(data.error || data.message || 'Požadavek selhal.'); }
  return data;
}
function toast(message, error = false) {
  const item = document.createElement('div'); item.className = 'toast' + (error ? ' error' : ''); item.textContent = message; $('#toasts').append(item); setTimeout(() => item.remove(), 6000);
}
function loading(message = 'Načítám…') { return `<div class="loading-block"><span class="loading-bar"></span>${esc(message)}</div>`; }
function empty(title, message, action = '') { return `<div class="empty-state"><h2 class="display-s">${esc(title)}</h2><p>${esc(message)}</p>${action ? `<div class="empty-actions">${action}</div>` : ''}</div>`; }
function formMessage(form, message, error = false) {
  let target = form.querySelector('.form-result');
  if (!target) { target = document.createElement('p'); target.className = 'form-result'; form.append(target); }
  target.classList.toggle('negative', error); target.textContent = message;
}
function heading(title, description, action = '') { return `<header class="page-head"><div><h1 class="display-l">${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${action ? `<div class="page-actions">${action}</div>` : ''}</header>`; }

// ---------- tipy a uložené ----------
function tasteNotice() {
  return `${taste.error ? `<p class="notice negative" role="alert">${esc(taste.error)}</p>` : ''}${taste.warning ? `<p class="notice">${esc(taste.warning)}</p>` : ''}`;
}
function poster(movie, eager = false) {
  return movie.poster ? `<img src="${esc(movie.poster)}" alt="" loading="${eager ? 'eager' : 'lazy'}" width="342" height="513" draggable="false" referrerpolicy="no-referrer">` : `<span class="poster-missing">${icon('film')}<span>Bez plakátu</span></span>`;
}
function tasteMovies() {
  const hidden = new Set(taste.preferences.map(p => p.movie.tmdbId));
  return taste.movies.filter(m => !hidden.has(m.tmdbId));
}
function rating(movie) { return movie.rating ? `${Number(movie.rating).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}/10` : ''; }
function movieTile(movie, saved = false) {
  const disabled = taste.busy || taste.loading ? 'disabled' : '';
  return `<article class="tile"><button class="tile-open" data-action="find-movie" data-id="${movie.tmdbId}" aria-label="Najít všechny verze filmu ${esc(movie.title)}"><span class="tile-poster">${poster(movie)}</span><span class="tile-title">${esc(movie.title)}</span><span class="tile-facts">${[movie.year || 'Rok neuveden', rating(movie)].filter(Boolean).join(' · ')}</span>${ownedInfo(movie.tmdbId)?.library ? '<span class="tile-flag">V knihovně</span>' : watchOf(movie.tmdbId) ? '<span class="tile-flag watch">Hlídám</span>' : ''}</button>${!saved && movie.reason ? `<p class="tile-reason">${esc(movie.reason)}</p>` : ''}<span class="tile-actions"><button class="button small ${saved ? '' : 'outline'}" data-action="${saved ? 'taste-remove' : 'taste-vote'}" data-id="${movie.tmdbId}" data-status="saved" ${disabled}>${icon(saved ? 'close' : 'heart')}${saved ? 'Odebrat' : 'Chci vidět'}</button>${saved && !watchOf(movie.tmdbId) && !ownedInfo(movie.tmdbId)?.library ? `<button class="button small text" data-action="watch" data-id="${movie.tmdbId}">Hlídat</button>` : ''}</span></article>`;
}
function recommendationsHome() {
  if (!taste.loaded && taste.loading) return `<section class="home-block"><h2 class="display-m">mohlo by tě bavit</h2><div class="tile-grid">${'<div class="tile skeleton"><span class="tile-poster"></span><span class="sk-line"></span></div>'.repeat(6)}</div></section>`;
  const movies = tasteMovies().slice(0, 6);
  return `<section class="home-block"><div class="block-head"><h2 class="display-m">${taste.kind !== 'mix' ? TASTE_KINDS.find(([key]) => key === taste.kind)[1].toLocaleLowerCase('cs') : taste.personalized ? 'mohlo by tě bavit' : 'tipy na další večer'}</h2><a class="text-link" href="#discover">Objevovat ${icon('arrow')}</a></div><p class="block-intro">${taste.personalized ? 'Seerr doporučuje podle tvých uložených filmů. Klepnutím najdeš všechny verze.' : 'Trendy a oblíbené filmy ze Seerru. Klepnutím na plakát najdeš všechny verze.'}</p>${tasteNotice()}${movies.length ? `<div class="tile-grid">${movies.map(m => movieTile(m)).join('')}</div>` : empty('Tipy jsi prošel.', taste.error ? 'Zkus doporučení načíst znovu.' : 'Tyhle návrhy už znáš. Načti další výběr.', '<button class="button" data-action="taste-more">Načíst další tipy</button>')}</section>`;
}
function discoverContent() {
  if (!state.services.seerr) return empty('Nejdřív připoj Seerr.', 'Tipy na filmy teď dává Seerr. Stačí jeho adresa a API klíč.', '<a class="button" href="#settings">Otevřít Nastavení</a>');
  if (!taste.loaded && taste.loading) return `<div class="plate discovery skeleton"><span class="sk-poster"></span><span class="sk-title"></span></div>`;
  const movie = tasteMovies()[0], disabled = taste.busy || taste.loading ? 'disabled' : '';
  const undo = `<button class="button text" data-action="taste-undo" ${!taste.undo || disabled ? 'disabled' : ''}>${icon('undo')} Vrátit poslední volbu</button>`;
  if (!movie) return `${tasteNotice()}${empty('Tenhle výběr máš prohlédnutý.', 'Načti další filmy, nebo se vrať ke svým uloženým tipům.', `<button class="button primary" data-action="taste-more" ${disabled}>Načíst další filmy</button><a class="button" href="#saved">Uložené filmy</a>`)}<div class="discovery-foot">${undo}</div>`;
  const others = [movie.originalTitle].filter(t => t && t !== movie.title);
  return `${tasteNotice()}<article class="plate discovery" data-swipe-id="${movie.tmdbId}" aria-label="${esc(movie.title)}"><div class="discovery-poster">${poster(movie, true)}</div><div class="discovery-copy"><p class="plate-no">${catalogNo(movie.tmdbId)}<span>${esc(movie.reason || 'Tip ze Seerru')}</span></p><h2 class="plate-title" data-len="${titleLength(movie.title)}">${esc(movie.title)}</h2>${others.length ? `<p class="plate-alt">${esc(others.join(' · '))}</p>` : ''}${ownedInfo(movie.tmdbId)?.library ? '<p class="plate-owned">Už máš v knihovně</p>' : ''}<p class="plate-facts">${[movie.year, movie.runtime ? `${movie.runtime} min` : '', rating(movie) ? `${rating(movie)} na TMDB` : '', movie.genreNames?.join(' / ')].filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</p><p class="discovery-overview" tabindex="0" aria-label="Popis filmu">${esc(movie.overview || 'Popis tohoto filmu zatím není dostupný.')}</p><div class="discovery-actions"><button class="button on-plate" data-action="taste-vote" data-id="${movie.tmdbId}" data-status="dismissed" ${disabled}>${icon('close')} Nezajímá</button><button class="button primary" data-action="taste-vote" data-id="${movie.tmdbId}" data-status="saved" ${disabled}>${icon('heart')} Chci vidět</button></div></div></article><div class="discovery-foot">${undo}<p>Potáhni vlevo pro Nezajímá, vpravo pro Chci vidět. Fungují i šipky na klávesnici.</p></div>`;
}
function discoverPage() {
  const savedCount = taste.preferences.filter(p => p.status === 'saved').length;
  return `${heading('objevovat', 'Tipy dává Seerr. Vpravo si film uložíš a v Seerru se založí požadavek. Vlevo ho vyřadíš z dalších tipů.', `<button class="button" data-action="taste-refresh" ${taste.loading ? 'disabled' : ''}>${icon('refresh')} Obnovit tipy</button>`)}<div class="toolbar"><div class="tabs" role="group" aria-label="Druh tipů">${TASTE_KINDS.map(([key, label]) => `<button class="tab" aria-pressed="${taste.kind === key}" data-action="taste-kind" data-kind="${key}">${label}</button>`).join('')}</div></div><p class="summary-line">${taste.kind === 'upcoming' ? 'Filmy, které teprve vyjdou. Ulož si je a Seerr je bude mít mezi požadavky. · ' : ''}<a class="text-link" href="#saved">${plural(savedCount, 'uložený tip', 'uložené tipy', 'uložených tipů')}</a></p><div id="discovery-content" aria-live="polite" aria-busy="${taste.loading || taste.busy}">${discoverContent()}</div>`;
}
function watchRows() {
  const query = savedQuery.toLocaleLowerCase('cs');
  const list = (state.watches || []).filter(w => `${w.movie.title} ${w.movie.originalTitle || ''}`.toLocaleLowerCase('cs').includes(query));
  if (!list.length) return empty(savedQuery ? 'Tenhle film nehlídáš.' : 'Zatím nic nehlídáš.', savedQuery ? 'Zkus jiný název.' : 'Když film ještě nemá verzi podle tvých pravidel, otevři jeho verze a zvol Hlídat film. Filmovna ho bude pravidelně hledat a ozve se.', '<a class="button" href="#search">Hledat filmy</a>');
  return `<ul class="rows watch-rows">${list.map(w => { const id = w.tmdbId; const due = ['waiting', 'error'].includes(w.status); return `<li class="row watch-row is-${esc(w.status)}"><span class="watch-state">${esc(watchStates[w.status] || 'Hlídám')}</span><span class="row-main"><button class="row-title row-link" data-action="find-watch" data-id="${id}">${esc(w.movie.title)} <span class="faint">(${esc(w.movie.year || '—')})</span></button><span class="row-sub">${esc(w.message || '')}</span><span class="row-sub">${w.checkedAt ? `Naposledy ${ago(w.checkedAt)}` : 'Ještě nekontrolováno'}${due && w.nextCheck ? ` · další kontrola ${until(w.nextCheck)}` : ''}${w.found && w.status !== 'queued' ? ` · ${openLink(w.found, 'Ověřit na Přehraj.to')}` : ''}</span></span><span class="row-actions">${w.status === 'found' ? `<button class="button small primary" data-action="watch-download" data-id="${id}">${icon('download')} Stáhnout</button>` : ''}<label class="toggle"><input type="checkbox" data-change="watch-auto" data-id="${id}" ${w.auto ? 'checked' : ''}><span>Stáhnout sám</span></label><button class="button small" data-action="watch-check" data-id="${id}" ${w.status === 'checking' ? 'disabled' : ''}>${icon('refresh')} Zkontrolovat</button><button class="button small text" data-action="unwatch" data-id="${id}">Přestat hlídat</button></span></li>`; }).join('')}</ul>`;
}
function savedContent() {
  if (savedFilter === 'watch') return watchRows();
  const preferences = taste.preferences.filter(p => p.status === savedFilter);
  const rows = preferences.filter(p => `${p.movie.title} ${p.movie.originalTitle || ''}`.toLocaleLowerCase('cs').includes(savedQuery.toLocaleLowerCase('cs')));
  if (!taste.loaded && taste.loading) return loading('Načítám tvůj seznam…');
  if (!rows.length) return empty(savedQuery ? 'Tenhle film v seznamu není.' : savedFilter === 'saved' ? 'Co si pustíš příště?' : 'Zatím žádné vyřazené filmy.', savedQuery ? 'Zkus jiný název.' : savedFilter === 'saved' ? 'V Objevování označ Chci vidět. Tipy tu počkají a klepnutím najdeš všechny jejich verze.' : 'Sem se přesunou filmy označené Nezajímá. Volbu můžeš kdykoliv změnit.', '<a class="button" href="#discover">Objevovat filmy</a>');
  const disabled = taste.busy || taste.loading ? 'disabled' : '';
  if (savedFilter === 'saved') return `<div class="tile-grid">${rows.map(p => movieTile(p.movie, true)).join('')}</div>`;
  return `<ul class="rows">${rows.map(p => `<li class="row dismissed-row"><span class="row-main"><span class="row-title">${esc(p.movie.title)}</span><span class="row-sub">${esc(p.movie.year || '')}</span></span><span class="row-actions"><button class="button small" data-action="taste-vote" data-id="${p.movie.tmdbId}" data-status="saved" ${disabled}>${icon('heart')} Chci vidět</button><button class="button small text" data-action="taste-remove" data-id="${p.movie.tmdbId}" ${disabled}>Vrátit do tipů</button></span></li>`).join('')}</ul>`;
}
function savedCount(key) { return key === 'watch' ? (state.watches || []).length : taste.preferences.filter(p => p.status === key).length; }
function savedPage() {
  return `${heading('uložené', 'Klepni na film a najdi všechny jeho verze na Přehraj.to. Seznam máte společný na telefonu i počítači.', `<a class="button" href="#discover">${icon('discover')} Objevovat</a>`)}<div class="toolbar"><div class="tabs" role="group" aria-label="Seznam filmů">${[['saved', 'Chci vidět'], ['watch', 'Hlídám'], ['dismissed', 'Nezajímá']].map(([key, label]) => `<button class="tab" aria-pressed="${savedFilter === key}" data-action="saved-filter" data-filter="${key}">${label}<span class="count">${savedCount(key)}</span></button>`).join('')}</div><label class="field-inline"><span class="sr-only">Hledat v uložených filmech</span><input type="search" id="saved-query" placeholder="Hledat v seznamu…" value="${esc(savedQuery)}"></label></div>${taste.error ? `<p class="notice negative" role="alert">${esc(taste.error)} <button class="button text" data-action="taste-refresh">Zkusit znovu</button></p>` : ''}<div id="saved-content">${savedContent()}</div><p class="fine">Odebráním ze seznamu se žádný film z NASu ani z Jellyfinu nesmaže.</p>`;
}
function renderTaste() {
  if (!loggedIn) return;
  if (route === 'search' && !search.performed && $('#search-content')) $('#search-content').innerHTML = homeContent();
  if (route === 'discover' || route === 'saved') render();
}
async function loadTaste(force = false, page = 1) {
  if (!loggedIn || taste.loading || taste.busy || (!force && page === 1 && Date.now() - taste.fetchedAt < 30000)) return;
  const run = ++tasteRun; taste.loading = true; taste.error = ''; renderTaste();
  const results = await Promise.allSettled([api('/preferences'), state.services.seerr ? api(force ? `/discovery/refresh?druh=${taste.kind}` : `/discovery?page=${page}&druh=${taste.kind}`, force ? { method: 'POST' } : {}) : Promise.resolve(null)]);
  if (run !== tasteRun) return;
  if (results[0].status === 'fulfilled') taste.preferences = results[0].value.preferences;
  else taste.error = results[0].reason.message;
  if (results[1].status === 'fulfilled' && results[1].value) {
    const data = results[1].value;
    taste.movies = page > 1 ? [...new Map([...taste.movies, ...data.movies].map(m => [m.tmdbId, m])).values()] : data.movies;
    taste.page = page; taste.library = data.library; taste.warning = data.warning; taste.personalized = data.personalized;
  } else if (results[1].status === 'rejected') taste.error = results[1].reason.message;
  taste.loading = false; taste.loaded = true; taste.fetchedAt = Date.now(); renderTaste();
}
function tasteMovie(id) { return taste.preferences.find(p => p.movie.tmdbId === id)?.movie || taste.movies.find(m => m.tmdbId === id); }
async function voteMovie(id, status) {
  if (taste.busy || taste.loading) return;
  const movie = tasteMovie(id); if (!movie) throw new Error('Film už není v seznamu. Obnov tipy.');
  const previous = taste.preferences.find(p => p.movie.tmdbId === id) || null;
  taste.busy = true; renderTaste();
  try {
    const data = await api('/preferences', { method: 'POST', body: { tmdbId: id, status } });
    taste.preferences = [data.preference, ...taste.preferences.filter(p => p.movie.tmdbId !== id)];
    taste.undo = { movie, previous }; taste.fetchedAt = 0; toast(status === 'saved' ? `${movie.title}: uloženo do Chci vidět${data.seerr?.requested ? ' a požádáno v Seerru' : ''}.` : `${movie.title}: vyřazeno z tipů.${data.seerr?.cancelled ? ' Požadavek v Seerru je zrušený.' : ''}`);
    if (data.seerr?.error) toast(data.seerr.error, true);
  } finally { taste.busy = false; renderTaste(); }
  if (route === 'discover') $('#discovery-content [data-status="saved"]')?.focus({ preventScroll: true });
}
async function removeTaste(id) {
  if (taste.busy || taste.loading) return;
  const previous = taste.preferences.find(p => p.movie.tmdbId === id); if (!previous) return;
  taste.busy = true; renderTaste();
  try { const data = await api(`/preferences/${id}`, { method: 'DELETE' }); if (data.seerr?.error) toast(data.seerr.error, true); taste.preferences = taste.preferences.filter(p => p.movie.tmdbId !== id); taste.undo = { movie: previous.movie, previous }; taste.fetchedAt = 0; if (!taste.movies.some(m => m.tmdbId === id)) taste.movies.unshift(previous.movie); toast(`Film je zpátky mezi tipy.${data.seerr?.cancelled ? ' Požadavek v Seerru je zrušený.' : ''}`); }
  finally { taste.busy = false; renderTaste(); }
}
async function undoTaste() {
  if (!taste.undo || taste.busy || taste.loading) return;
  const last = taste.undo; taste.busy = true; renderTaste();
  try {
    let restored = null;
    if (last.previous) restored = (await api('/preferences', { method: 'POST', body: { tmdbId: last.movie.tmdbId, status: last.previous.status } })).preference;
    else await api(`/preferences/${last.movie.tmdbId}`, { method: 'DELETE' });
    taste.preferences = taste.preferences.filter(p => p.movie.tmdbId !== last.movie.tmdbId); if (restored) taste.preferences.unshift(restored);
    taste.movies = [last.movie, ...taste.movies.filter(m => m.tmdbId !== last.movie.tmdbId)]; taste.undo = null; taste.fetchedAt = 0;
  } finally { taste.busy = false; renderTaste(); }
}

// ---------- hledání všech verzí podle TMDB ID ----------
async function findMovie(id) {
  const movie = tasteMovie(id) || watchOf(id)?.movie; if (!movie) return;
  search.mode = 'tmdb'; route = 'search';
  if (location.hash !== '#search') history.pushState(null, '', '#search');
  render(); window.scrollTo(0, 0);
  await performVersions(id, movie);
}
// TMDB ID z odkazu themoviedb.org, z „tmdb 27205“ nebo z čísla v režimu TMDB ID.
function tmdbId(query, mode = search.mode) {
  const text = String(query).trim();
  const match = text.match(/themoviedb\.org\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?movie\/(\d{1,10})/i) || text.match(/^tmdb(?:id)?\s*[:#-]?\s*(\d{1,10})$/i) || (mode === 'tmdb' ? text.match(/^(\d{1,10})$/) : null);
  const id = match ? Number(match[1]) : null;
  return id && id <= 2147483647 ? id : null;
}
function tmdbTvId(query) {
  const match = String(query).trim().match(/themoviedb\.org\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?tv\/(\d{1,10})/i) || String(query).trim().match(/^(?:tv|serial|seriál)\s*[:#-]?\s*(\d{1,10})$/i);
  const id = match ? Number(match[1]) : null;
  return id && id <= 2147483647 ? id : null;
}
function updateSearchContent() { if (route === 'search' && $('#search-content')) $('#search-content').innerHTML = homeContent(); }
async function performVersions(id, movie = null, fromPicker = false) {
  discoverySelection = movie || { tmdbId: id };
  const run = ++searchRun;
  search = { ...search, ...(fromPicker ? {} : { mode: 'tmdb', query: String(id), films: null, shows: null }), fromPicker, showId: null, tmdbId: id, busy: true, error: '', performed: true, results: [], page: 1, hasMore: false, filter: 'all', lang: 'all', versions: null, printed: false, pending: movie };
  syncSearchForm(); updateSearchContent();
  try {
    const result = await api(`/versions?id=${id}`);
    if (run !== searchRun) return;
    search.results = result.results; search.versions = result;
    discoverySelection = { ...result.movie };
  } catch (err) { if (run === searchRun) search.error = err.message; }
  finally { if (run === searchRun) { search.busy = false; updateSearchContent(); } }
}
// Název → filmy z TMDB → vybraný film → všechny verze.
async function performFilms(query) {
  const run = ++searchRun;
  search = { ...search, mode: 'text', query: query.trim(), kind: 'films', films: null, shows: null, fromPicker: false, showId: null, busy: true, error: '', performed: true, results: [], page: 1, hasMore: false, filter: 'all', lang: 'all', versions: null, tmdbId: null };
  updateSearchContent();
  try {
    const [films, shows] = await Promise.allSettled([api(`/metadata?q=${encodeURIComponent(search.query)}`), api(`/tv/search?q=${encodeURIComponent(search.query)}`)]);
    if (run !== searchRun) return;
    if (films.status === 'rejected' && shows.status === 'rejected') throw films.reason;
    search.films = films.status === 'fulfilled' ? films.value.movies.slice(0, 12) : [];
    search.shows = shows.status === 'fulfilled' ? shows.value.shows.slice(0, 6) : [];
  } catch (err) { if (run === searchRun) search.error = err.message; }
  finally { if (run === searchRun) { search.busy = false; updateSearchContent(); } }
}
function pickRow(movie, index) {
  const original = movie.originalTitle && movie.originalTitle.toLocaleLowerCase('cs') !== movie.title.toLocaleLowerCase('cs') ? movie.originalTitle : '';
  const facts = [movie.year || 'rok neuveden', original, rating(movie)].filter(Boolean);
  const owned = ownedInfo(movie.tmdbId);
  return `<li><button class="pick" data-action="pick-film" data-index="${index}" aria-label="Najít všechny verze filmu ${esc(movie.title)}${movie.year ? ` (${esc(movie.year)})` : ''}"><span class="pick-poster">${movie.poster ? `<img src="${esc(movie.poster)}" alt="" width="342" height="513" loading="lazy" referrerpolicy="no-referrer">` : icon('film')}</span><span class="pick-main"><span class="pick-title">${esc(movie.title)}</span><span class="pick-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}${catalogNo(movie.tmdbId)}</span>${movie.overview ? `<span class="pick-overview">${esc(movie.overview)}</span>` : ''}${owned ? `<span class="pick-owned">${esc(ownedText(owned))}</span>` : ''}</span><span class="pick-go">Najít verze ${icon('arrow')}</span></button></li>`;
}
function showPickRow(show, index) {
  const original = show.originalTitle && show.originalTitle.toLocaleLowerCase('cs') !== show.title.toLocaleLowerCase('cs') ? show.originalTitle : '';
  const facts = [show.year ? `seriál od ${show.year}` : 'seriál', original, rating(show)].filter(Boolean);
  const owned = libraryShows.some(s => s.tmdbId === show.tmdbId);
  return `<li><button class="pick" data-action="pick-show" data-index="${index}" aria-label="Vybrat díly seriálu ${esc(show.title)}"><span class="pick-poster">${show.poster ? `<img src="${esc(show.poster)}" alt="" width="342" height="513" loading="lazy" referrerpolicy="no-referrer">` : icon('tv')}</span><span class="pick-main"><span class="pick-title">${esc(show.title)}</span><span class="pick-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}${catalogNo(show.tmdbId)}</span>${show.overview ? `<span class="pick-overview">${esc(show.overview)}</span>` : ''}${owned ? '<span class="pick-owned">Složku s tímhle seriálem už máš.</span>' : ''}</span><span class="pick-go">Vybrat díly ${icon('arrow')}</span></button></li>`;
}
function filmsContent() {
  if (search.busy) return `<div class="picks-head"><h2 class="display-s">hledám film…</h2><p>Hledám „${esc(search.query)}“ v TMDB.</p></div><ol class="picks skeleton">${'<li><span class="pick"><span class="pick-poster sk-poster"></span><span class="pick-main"><span class="sk-line"></span><span class="sk-line short"></span></span></span></li>'.repeat(4)}</ol>`;
  const films = search.films || []; const shows = search.shows || [];
  const files = `<button class="button" data-action="search-files">${icon('search')} Hledat soubory na Přehraj.to</button>`;
  if (!films.length && !shows.length) return empty('takový film nenacházím', `Pro „${search.query}“ TMDB nic nenašlo. Zkus původní nebo anglický název, případně prohledej rovnou soubory na Přehraj.to.`, `${files}<button class="button" data-action="direct-link">${icon('link')} Vložit odkaz</button>`);
  const filmList = films.length ? `<ol class="picks">${films.map(pickRow).join('')}</ol>` : '';
  const showList = shows.length ? `<div class="picks-sub"><h3 class="display-xs">seriály</h3><p>Vyber seriál a sérii, najdu všechny její díly.</p></div><ol class="picks">${shows.map(showPickRow).join('')}</ol>` : '';
  const showsFirst = shows.length && (!films.length || (shows[0].popularity || 0) > (films[0].popularity || 0) * 1.5);
  const filmsHead = showsFirst && films.length ? '<div class="picks-sub"><h3 class="display-xs">filmy</h3></div>' : '';
  const count = [films.length ? plural(films.length, 'film', 'filmy', 'filmů') : '', shows.length ? plural(shows.length, 'seriál', 'seriály', 'seriálů') : ''].filter(Boolean).join(' a ');
  return `<div class="picks-head"><h2 class="display-s">${films.length && shows.length ? 'co myslíš?' : films.length ? 'který film myslíš?' : 'který seriál myslíš?'}</h2><p>${count} pro „${esc(search.query)}“. Vyber ten pravý a najdu všechny verze na Přehraj.to, česky, anglicky i v originále.</p></div>${showsFirst ? showList + filmsHead + filmList : filmList + showList}<p class="picks-foot">Hledaný film tu není? <button class="button text" data-action="search-files">Hledat soubory na Přehraj.to</button> nebo <button class="button text" data-action="direct-link">vlož odkaz</button>.</p>`;
}
function sourceById(id) {
  for (const r of search.results) { if (r.id === id) return r; const copy = r.copies?.find(c => c.id === id); if (copy) return { ...copy, langLabel: r.langLabel, resLabel: r.resLabel }; }
  return null;
}
function titleLength(title) { const n = String(title || '').length; return n <= 10 ? 's' : n <= 18 ? 'm' : n <= 30 ? 'l' : 'xl'; }
function plate(movie, result = null) {
  const names = [movie.englishTitle, movie.originalTitle].filter((t, i, all) => t && t.toLocaleLowerCase('cs') !== movie.title.toLocaleLowerCase('cs') && all.indexOf(t) === i);
  const facts = [...names, movie.year, movie.runtime ? `${movie.runtime} min` : '', movie.genreNames?.slice(0, 3).join(' / ')].filter(Boolean);
  const count = result ? `<span>${plural(result.results.length, 'verze', 'verze', 'verzí')} z ${plural(result.files, 'souboru', 'souborů', 'souborů')}</span>` : '<span>Hledám verze…</span>';
  const print = result && !search.printed ? ' print' : '';
  if (result) search.printed = true;
  return `<section class="plate${print}" aria-label="${esc(movie.title)}"><div class="plate-copy"><p class="plate-no">${catalogNo(movie.tmdbId)}${count}</p><h2 class="plate-title" data-len="${titleLength(movie.title)}">${esc(movie.title)}</h2><p class="plate-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</p></div><div class="collage" aria-hidden="true"><span class="collage-sheet"></span><span class="collage-disc"></span>${movie.poster ? `<img src="${esc(movie.poster)}" alt="" width="342" height="513" referrerpolicy="no-referrer">` : ''}</div></section>`;
}
const langFilters = [['all', 'Všechny jazyky', () => true], ['dub', 'CZ dabing', r => r.lang >= 4], ['sub', 'CZ titulky', r => r.lang === 3], ['name', 'Český název', r => r.lang === 2], ['sk', 'SK dabing', r => r.lang === 1], ['other', 'Neuvedeno', r => r.lang === 0]];
const qualityFilters = [['all', 'Každá kvalita', () => true], ['2160p', '2160p', r => r.res === 4], ['1080p', '1080p', r => r.res === 3], ['720p', '720p', r => r.res === 2], ['sd', 'Nižší', r => r.res <= 1]];
function chips(name, list, current, rows) {
  return `<div class="chips" role="group" aria-label="${name === 'lang' ? 'Jazyk' : 'Kvalita'}">${list.map(([key, label, test]) => { const count = rows.filter(test).length; return key === 'all' || count ? `<button class="chip" aria-pressed="${current === key}" data-action="version-filter" data-kind="${name}" data-value="${key}">${label}${key === 'all' ? '' : `<span class="count">${count}</span>`}</button>` : ''; }).join('')}</div>`;
}
function langClass(lang) { return lang >= 4 ? 'dub' : lang === 3 ? 'sub' : lang === 0 ? 'none' : ''; }
function versionRow(v, index) {
  const copies = v.copies?.length ? `<details class="copies"><summary>${plural(v.copies.length, 'další kopie', 'další kopie', 'dalších kopií')} stejného souboru</summary><ul>${v.copies.map(c => `<li><span>${esc(c.title)}</span><span class="copy-actions">${openLink(c, 'Přehraj.to')}<button class="button small text" data-action="choose-source" data-id="${esc(c.id)}">Stáhnout tuto</button></span></li>`).join('')}</ul></details>` : '';
  const best = v.id === search.versions?.best;
  return `<li class="version${best ? ' is-best' : ''}"><span class="v-quality">${qmark(v.res, v.resLabel)}<span class="v-res">${esc(v.resEstimated ? `~${v.resLabel}` : v.resLabel)}${v.resEstimated ? '<span class="estimate">odhad</span>' : ''}</span></span><span class="v-lang ${langClass(v.lang)}">${esc(v.lang === 0 ? 'Jazyk neuveden' : v.langLabel)}</span><span class="v-main"><span class="v-title">${esc(v.title)}</span><span class="v-source">${best ? '<span class="v-best">nejlepší podle pravidel</span>' : ''}${v.sourceType ? `<span>${esc(v.sourceType)}</span>` : ''}${openLink(v)}</span>${copies}</span><span class="v-size">${esc(v.size || '—')}</span><span class="v-time">${esc(v.duration || '—')}</span><button class="button" data-action="choose-source" data-id="${esc(v.id)}" aria-label="Stáhnout ${esc(v.title)}">${icon('download')}<span>Stáhnout</span></button></li>`;
}
function backToFilms() { return search.fromPicker && (search.films?.length || search.shows?.length) ? `<button class="button text back-link" data-action="back-to-films">${icon('back')} Zpět na výběr filmu</button>` : ''; }
function bestBar(result) {
  const id = result.movie.tmdbId; const watch = watchOf(id);
  const best = result.best ? result.results.find(r => r.id === result.best) : null;
  const watchButton = watch ? `<button class="button" data-action="unwatch" data-id="${id}">${icon('close')} Přestat hlídat</button>` : `<button class="button${best ? '' : ' primary'}" data-action="watch" data-id="${id}">${icon('eye')} Hlídat film</button>`;
  const status = watch ? ` · ${esc(watchStatus(watch))}` : best ? '' : ' · Pohlídám ho a ozvu se, až se objeví.';
  return `<section class="bestbar" aria-label="Nejlepší verze"><div class="bestbar-copy"><p class="bestbar-label">${best ? 'nejlepší podle tvých pravidel' : 'podle tvých pravidel zatím nic'}</p><p class="bestbar-pick">${best ? esc(result.bestLabel) : 'Žádná verze nesplňuje pravidla.'}</p><p class="bestbar-rules"><a class="text-link" href="#settings">Pravidla: ${esc(result.rules || '')}</a>${status}</p></div><div class="bestbar-actions">${best ? `<button class="button primary" data-action="best-download" data-id="${id}">${icon('download')} Stáhnout nejlepší</button>` : ''}${watchButton}</div></section>`;
}
function versionsContent() {
  const result = search.versions;
  if (!result) {
    const movie = search.pending || { tmdbId: search.tmdbId, title: `TMDB ${search.tmdbId}` };
    return `${backToFilms()}${plate(movie)}<div class="versions-head"><h2 class="display-s">hledám všechny verze</h2><p>Prohledávám Přehraj.to pod českým, anglickým i původním názvem. Trvá to několik sekund.</p></div><ol class="versions skeleton">${'<li class="version"><span class="sk-line short"></span><span class="sk-line"></span><span class="sk-line short"></span></li>'.repeat(5)}</ol>`;
  }
  const rows = result.results;
  const langTest = langFilters.find(f => f[0] === search.lang)?.[2] || (() => true);
  const qualityTest = qualityFilters.find(f => f[0] === search.filter)?.[2] || (() => true);
  const visible = rows.filter(r => langTest(r) && qualityTest(r));
  const queries = result.queries.map(q => `„${esc(q)}“`).join(', ');
  const warnings = result.warnings?.length ? `<p class="notice">Část hledání se nepovedla: ${esc(result.warnings.join(' '))} Výsledky můžou být neúplné.</p>` : '';
  if (!rows.length) return `${backToFilms()}${plate(result.movie, result)}${ownedNote(result.movie.tmdbId)}${warnings}${bestBar(result)}${empty('Žádná verze se nenašla.', `Na Přehraj.to jsme pod ${queries} nenašli nic, co by odpovídalo roku a délce filmu. Zkus hledat podle názvu nebo vlož přímý odkaz.`, `<button class="button" data-action="search-title" data-title="${esc(result.movie.title)}">Hledat podle názvu</button><button class="button" data-action="direct-link">${icon('link')} Vložit odkaz</button>`)}`;
  return `${backToFilms()}${plate(result.movie, result)}${ownedNote(result.movie.tmdbId)}${warnings}${bestBar(result)}<div class="versions-head"><h2 class="display-s">všechny verze</h2><p>Hledáno ${queries}. Prohledáno ${plural(result.scanned, 'soubor', 'soubory', 'souborů')}, nesouvisející videa a trailery jsou vyřazené, kopie stejného souboru sloučené.</p></div><div class="filters">${chips('lang', langFilters, search.lang, rows)}${chips('quality', qualityFilters, search.filter, rows)}</div>${visible.length ? `<ol class="versions">${visible.map(versionRow).join('')}</ol>` : empty('Tahle kombinace tu není.', 'Zruš některý filtr a podívej se na ostatní verze.')}<p class="fine">Jazyk a kvalita jsou odhad z názvu souboru, „odhad“ u kvality vychází z velikosti. Skutečné rozlišení ověříme po stažení.</p>`;
}

// ---------- seriály ----------
async function performShow(id, show = null, fromPicker = false) {
  const run = ++searchRun;
  search = { ...search, ...(fromPicker ? {} : { mode: 'tmdb', query: `tv ${id}`, films: null, shows: null }), kind: 'show', fromPicker, tmdbId: null, versions: null, results: [], showId: id, show: show ? { ...show, seasons: null } : null, season: null, seasonData: null, seasonBusy: false, busy: true, error: '', performed: true };
  syncSearchForm(); updateSearchContent();
  try {
    const data = await api(`/tv/${id}`);
    if (run !== searchRun) return;
    search.show = data.show; search.busy = false;
    const first = data.show.seasons?.[0]?.number;
    if (first == null) { updateSearchContent(); return; }
    await performSeason(first, run);
  } catch (err) { if (run === searchRun) { search.error = err.message; search.busy = false; updateSearchContent(); } }
}
async function performSeason(number, run = ++searchRun) {
  search.season = number; search.seasonData = null; search.seasonBusy = true; search.error = ''; updateSearchContent();
  try {
    const data = await api(`/tv/${search.showId}/season/${number}`);
    if (run !== searchRun) return;
    search.seasonData = data;
  } catch (err) { if (run === searchRun) search.error = err.message; }
  finally { if (run === searchRun) { search.seasonBusy = false; updateSearchContent(); } }
}
function showPlate(show) {
  const seasons = show.seasons?.length;
  const facts = [show.originalTitle && show.originalTitle !== show.title ? show.originalTitle : '', show.year ? `od ${show.year}` : '', seasons ? plural(seasons, 'série', 'série', 'sérií') : '', show.genreNames?.slice(0, 3).join(' / ')].filter(Boolean);
  return `<section class="plate" aria-label="${esc(show.title)}"><div class="plate-copy"><p class="plate-no">${catalogNo(show.tmdbId)}<span>seriál</span></p><h2 class="plate-title" data-len="${titleLength(show.title)}">${esc(show.title)}</h2><p class="plate-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</p></div><div class="collage" aria-hidden="true"><span class="collage-sheet"></span><span class="collage-disc"></span>${show.poster ? `<img src="${esc(show.poster)}" alt="" width="342" height="513" referrerpolicy="no-referrer">` : ''}</div></section>`;
}
function episodeVersion(v) { return [v.lang === 0 ? 'jazyk neuveden' : v.langLabel, v.resEstimated ? `~${v.resLabel}` : v.resLabel, v.size].filter(Boolean).join(' · '); }
function episodeRow(ep, data) {
  const bestId = data.best.find(b => b.episode === ep.episode)?.best; const best = ep.versions.find(v => v.id === bestId) || null;
  const top = best || ep.versions[0] || null; const owned = data.owned?.[ep.episode];
  const future = ep.airDate && ep.airDate > new Date().toISOString().slice(0, 10);
  const meta = [ep.runtime ? `${ep.runtime} min` : '', future ? `vyjde ${new Date(ep.airDate).toLocaleDateString('cs-CZ')}` : ''].filter(Boolean);
  const more = ep.versions.length ? `<details class="copies"><summary>${plural(ep.versions.length, 'nalezená verze', 'nalezené verze', 'nalezených verzí')}</summary><ul>${ep.versions.map(v => `<li><span>${esc(episodeVersion(v))} · ${esc(v.title)}</span><span class="copy-actions">${openLink(v, 'Přehraj.to')}<button class="button small text" data-action="episode-download" data-episode="${ep.episode}" data-id="${esc(v.id)}">Stáhnout tuto</button></span></li>`).join('')}</ul></details>` : '';
  return `<li class="episode${owned ? ' is-owned' : ''}"><span class="ep-code">S${pad2(ep.season)}E${pad2(ep.episode)}</span><span class="ep-main"><span class="ep-title">${esc(ep.name)}</span>${meta.length ? `<span class="ep-meta">${meta.map(m => `<span>${esc(m)}</span>`).join('')}</span>` : ''}${owned ? `<span class="pick-owned">Už máš: ${esc(owned.join(', '))}</span>` : ''}${more}</span><span class="ep-version">${top ? `${qmark(top.res, top.resLabel)}<span class="ep-pick"><span class="v-lang ${langClass(top.lang)}">${esc(top.lang === 0 ? 'Jazyk neuveden' : top.langLabel)}</span><span>${esc([top.resEstimated ? `~${top.resLabel}` : top.resLabel, top.size].filter(Boolean).join(' · '))}${best ? '' : ' · mimo pravidla'}</span></span>` : `<span class="faint">${future ? 'Ještě nevyšel' : 'Na Přehraj.to není'}</span>`}</span><span class="ep-actions">${top ? `<button class="button small" data-action="episode-download" data-episode="${ep.episode}" data-id="${esc(top.id)}" aria-label="Stáhnout díl ${ep.episode}">${icon('download')}<span>Stáhnout</span></button>` : ''}</span></li>`;
}
function seasonContent() {
  const data = search.seasonData;
  if (search.seasonBusy || !data) return `<div class="versions-head"><h2 class="display-s">hledám díly…</h2><p>Prohledávám Přehraj.to pod českým, anglickým i původním názvem. U celé série to trvá déle.</p></div><ol class="versions skeleton">${'<li class="version"><span class="sk-line short"></span><span class="sk-line"></span><span class="sk-line short"></span></li>'.repeat(6)}</ol>`;
  const withBest = data.best.filter(b => b.best).length;
  const toQueue = data.best.filter(b => b.best && !data.owned?.[b.episode]).length;
  const ownedCount = Object.keys(data.owned || {}).length;
  const warnings = data.warnings?.length ? `<p class="notice">Část hledání se nepovedla: ${esc(data.warnings.join(' '))} Výsledky můžou být neúplné.</p>` : '';
  const folder = data.showsAvailable ? '' : `<p class="notice negative">Složka pro seriály zatím není připojená, díly není kam uložit. V Dockeru připoj složku se seriály k /shows a ověř ji v <a class="text-link" href="#settings">Nastavení</a>.</p>`;
  return `${folder}<section class="bestbar" aria-label="Celá série"><div class="bestbar-copy"><p class="bestbar-label">${data.season.number}. série · ${plural(data.episodes.length, 'díl', 'díly', 'dílů')}</p><p class="bestbar-pick">${withBest} z ${data.episodes.length} dílů podle tvých pravidel</p><p class="bestbar-rules"><a class="text-link" href="#settings">Pravidla: ${esc(data.rules)}</a>${ownedCount ? ` · ${plural(ownedCount, 'díl', 'díly', 'dílů')} už máš` : ''}</p></div><div class="bestbar-actions"><button class="button primary" data-action="queue-season" ${toQueue ? '' : 'disabled'}>${icon('download')} ${toQueue ? `Stáhnout ${plural(toQueue, 'díl', 'díly', 'dílů')}` : 'Není co stáhnout'}</button></div></section>${warnings}<ol class="episodes">${data.episodes.map(ep => episodeRow(ep, data)).join('')}</ol><p class="fine">Hledáno ${data.queries.map(q => `„${esc(q)}“`).join(', ')}. Díly se uloží do složky seriálu po sériích, jak je čte Jellyfin. Jazyk a kvalita jsou odhad z názvu, ověříme je po stažení.</p>`;
}
function showContent() {
  const show = search.show;
  if (!show) return `${backToFilms()}<div class="versions-head"><h2 class="display-s">načítám seriál…</h2></div>`;
  const seasons = show.seasons || [];
  const chips = seasons.length ? `<div class="chips season-chips" role="group" aria-label="Série">${seasons.map(x => `<button class="chip" aria-pressed="${x.number === search.season}" data-action="pick-season" data-season="${x.number}" ${search.seasonBusy ? 'disabled' : ''}>${x.number}. série<span class="count">${x.episodes}</span></button>`).join('')}</div>` : '';
  return `${backToFilms()}${showPlate(show)}${seasons.length ? `<div class="versions-head"><h2 class="display-s">díly</h2>${chips}</div>${seasonContent()}` : empty('Seriál zatím nemá žádnou sérii.', 'TMDB u něj neuvádí žádné díly.')}`;
}
function episodeById(number, id) { const ep = search.seasonData?.episodes.find(e => e.episode === number); return ep ? { ep, version: ep.versions.find(v => v.id === id) } : null; }

// ---------- navigace a fronta ----------
function navigation() {
  const count = state.jobs.filter(j => activeStates.includes(j.status)).length;
  const items = short => Object.entries(routes).map(([key, [label, glyph, shortLabel]]) => `<a class="nav-item" href="#${key}" ${route === key ? 'aria-current="page"' : ''}>${icon(glyph)}<span class="nav-label">${short ? shortLabel : label}</span>${key === 'downloads' && count ? `<span class="nav-count" aria-label="${count} aktivních">${count}</span>` : ''}</a>`).join('');
  $('#navigation').innerHTML = items(false); $('#mobile-navigation').innerHTML = items(true);
  $('#crumb').textContent = routes[route]?.[0] || 'Hledat filmy';
  document.body.dataset.route = route;
}
function updateDisk() {
  const disk = state.disk;
  $('#disk-free').textContent = disk.available ? bytes(disk.free) : '—';
  $('#disk-info').textContent = disk.available ? `volných z ${bytes(disk.total)}` : 'Disk zatím není připojený';
  $('#disk-fill').style.width = disk.total ? `${Math.max(0, Math.min(100, (1 - disk.free / disk.total) * 100))}%` : '0%';
}
// Pořadí fronty: nejdřív právě zpracovávaný film, pak čekající v pořadí přidání.
function activeJobs() { const list = state.jobs.filter(j => activeStates.includes(j.status)).reverse(); return [...list.filter(j => j.status !== 'queued'), ...list.filter(j => j.status === 'queued')]; }
function queueColumn() {
  const jobs = activeJobs(); const [current, ...waiting] = jobs;
  const totalSpeed = jobs.reduce((sum, j) => sum + (downloadTiming(j)?.speed || 0), 0);
  const pct = current ? percent(current) : null;
  return `<div class="queue-col-inner"><div class="queue-head"><h2 class="display-m">fronta</h2>${jobs.length ? `<span>${plural(jobs.length, 'film', 'filmy', 'filmů')}</span>` : ''}</div>${current ? `<article class="qjob"><p class="qjob-title">${esc(current.movie.title)} <span class="faint">(${esc(current.movie.year)})</span></p><p class="qjob-meta">${catalogNo(current.movie.tmdbId)}<span>${esc(stateNames[current.status])}</span></p><p class="qjob-pct">${pct === null ? '—' : `${pct}&nbsp;%`}</p>${progressBar(current, `Průběh stahování ${current.movie.title}`)}<p class="qjob-meta">${current.total ? `${bytes(current.bytes)} z ${bytes(current.total)}` : 'Velikost zjišťuji'}${current.status === 'downloading' ? ` · ${esc(remainingText(current))}` : ''}</p></article>${waiting.length ? `<ol class="qwait">${waiting.slice(0, 5).map(j => `<li><span>${esc(j.movie.title)} <span class="faint">(${esc(j.movie.year)})</span></span><span class="faint">${esc(stateNames[j.status])}</span></li>`).join('')}</ol>` : ''}` : `<div class="queue-empty"><p>Fronta je prázdná.</p><p class="faint">Vybraná verze se tu objeví hned po přidání.</p></div>`}<div class="queue-foot"><span>${state.paused ? 'Fronta je pozastavená' : 'Celková rychlost'}</span><strong>${bytes(totalSpeed)}/s</strong></div><p class="queue-note">Přehraj.to → NAS → Jellyfin. Stahování běží na serveru i po zavření stránky. <a class="text-link" href="#downloads">Celá fronta</a></p></div>`;
}
function updateQueueBits() {
  const jobs = activeJobs(); const current = jobs[0];
  const rail = $('#rail-queue'); const strip = $('#queue-strip');
  if (!current) { rail.innerHTML = ''; strip.hidden = true; strip.innerHTML = ''; document.body.classList.remove('has-queue'); }
  else {
    const pct = percent(current); const more = jobs.length > 1 ? ` · +${jobs.length - 1} ve frontě` : '';
    rail.innerHTML = `<a class="rail-job" href="#downloads"><span class="rail-label">${state.paused ? 'Fronta pozastavená' : esc(stateNames[current.status])}</span><span class="rail-job-title">${esc(current.movie.title)}</span><span class="rail-job-pct">${pct === null ? '—' : `${pct}&nbsp;%`}</span>${progressBar(current, `Průběh ${current.movie.title}`)}<span class="rail-label">${esc(remainingText(current) || more.slice(3) || '')}</span></a>`;
    strip.hidden = false; document.body.classList.add('has-queue');
    strip.innerHTML = `<a href="#downloads" class="strip-link"><span class="strip-pct">${pct === null ? '—' : `${pct}&nbsp;%`}</span><span class="strip-copy"><span class="strip-title">${esc(current.movie.title)}</span><span class="strip-sub">${esc(stateNames[current.status])}${current.status === 'downloading' ? ` · ${esc(remainingText(current))}` : ''}${esc(more)}</span></span>${progressBar(current, `Průběh ${current.movie.title}`)}</a>`;
  }
  const column = $('#queue-col'); if (column) column.innerHTML = queueColumn();
}
function setupNotice() {
  if (state.services.prehraj && state.services.tmdb) return '';
  return `<div class="setup-notice"><div><h3>${state.services.prehraj ? 'Doplň metadata filmů' : 'Připoj svůj účet Přehraj.to'}</h3><p>${state.services.prehraj ? 'TMDB doplní správný název, rok a ID filmu a umožní hledat všechny verze.' : 'Jednou nastavíš, příště už jen vybíráš filmy.'}</p></div><a class="button" href="#settings">Nastavit ${icon('arrow')}</a></div>`;
}
function fileTree(movie, quality = '1080p WEB-DL', extension = 'mkv') {
  const base = movie ? `${movie.title} (${movie.year}) [tmdbid-${movie.tmdbId}]` : 'Název filmu (2024) [tmdbid-123456]';
  return `<div class="file-tree"><span class="tree-folder">${icon('folder')}${esc(base)}</span><span class="tree-child">${esc(base)} - ${esc(quality)}.${esc(extension)}</span></div>`;
}
function homeContent() {
  if (search.error) return `${search.tmdbId || search.showId ? backToFilms() : ''}<div class="error-block" role="alert"><h2 class="display-s">hledání se nepovedlo</h2><p>${esc(search.error)}</p><button class="button" data-action="search-again">${icon('refresh')} Zkusit znovu</button></div>`;
  if (search.kind === 'show' && search.showId && search.performed) return showContent();
  if (search.tmdbId && search.performed) return versionsContent();
  if (search.performed && search.kind === 'films') return filmsContent();
  if (search.busy && !search.results.length) return `<ol class="results skeleton">${'<li class="result"><span class="sk-thumb"></span><span class="sk-line"></span></li>'.repeat(5)}</ol>`;
  if (search.performed) return resultsContent();
  if (state.services.seerr) return recommendationsHome();
  return `<section class="home-block"><h2 class="display-m">od hledání k přehrávání</h2><p class="block-intro">Najdi film na Přehraj.to. O stažení, pojmenování a uložení pro Jellyfin se postará Filmovna.</p><ol class="flow"><li><strong>Přehraj.to</strong><span>vybereš verzi</span></li><li><strong>Tvůj NAS</strong><span>stáhne a uloží</span></li><li><strong>Jellyfin</strong><span>už jen pustíš</span></li></ol><h3 class="display-xs">každý film na svém místě</h3>${fileTree(null)}<p class="fine">Ukázka názvu. Skutečné údaje doplníme podle vybraného filmu a videa.</p></section>`;
}
function resultsContent() {
  const results = search.results.filter(r => search.filter === 'all' || qualityLevel(r.quality) === { '2160p': 4, '1080p': 3, '720p': 2, sd: 1 }[search.filter]);
  if (!search.results.length) return empty('Tenhle film jsme nenašli.', 'Zkus původní název, přepni na TMDB ID, nebo vlož přímý odkaz na video.', `<button class="button" data-action="set-mode" data-mode="tmdb">Hledat podle TMDB ID</button><button class="button" data-action="direct-link">${icon('link')} Vložit odkaz</button>`);
  return `<div class="results-head"><p>${plural(search.results.length, 'výsledek', 'výsledky', 'výsledků')} pro „${esc(search.query)}“</p><label class="select"><span class="sr-only">Kvalita</span><select id="quality-filter"><option value="all">Každá kvalita</option>${['2160p', '1080p', '720p'].map(q => `<option value="${q}" ${search.filter === q ? 'selected' : ''}>${q}</option>`).join('')}</select></label></div>${state.services.tmdb ? `<p class="notice">Tohle jsou jednotlivé soubory z Přehraj.to. Všechny verze najednou, česky, anglicky i v originále, najdeš, když si <button class="button text" data-action="pick-by-title">vybereš film</button>.</p>` : `<p class="notice">Všechny verze filmu najednou najdeš po <a class="text-link" href="#settings">připojení TMDB v Nastavení</a>.</p>`}<ol class="results">${results.map(r => `<li class="result">${r.thumbnail ? `<img class="result-thumb" src="${esc(r.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="result-thumb missing">${icon('film')}</span>`}<span class="r-main"><span class="r-title">${esc(r.title)}</span><span class="r-meta">${qualityLevel(r.quality) ? qmark(qualityLevel(r.quality), r.quality) : ''}${r.quality ? `<span>${esc(r.quality)}</span>` : ''}${r.sourceType ? `<span>${esc(r.sourceType)}</span>` : ''}${r.size ? `<span>${esc(r.size)}</span>` : ''}${r.duration ? `<span>${esc(r.duration)}</span>` : ''}${openLink(r)}</span></span><button class="button" data-action="choose-source" data-id="${esc(r.id)}" aria-label="Stáhnout ${esc(r.title)}">${icon('download')}<span>Stáhnout</span></button></li>`).join('') || `<li>${empty('Tahle kvalita ve výsledcích není.', 'Zvol každou kvalitu a podívej se na ostatní verze.')}</li>`}</ol><p class="fine">Údaje ve výsledcích pochází z Přehraj.to. Rozlišení ověříme po stažení.</p>${search.hasMore ? `<button class="button load-more" data-action="search-more" ${search.busy ? 'disabled' : ''}>${search.busy ? 'Načítám…' : 'Načíst další výsledky'}</button>` : ''}`;
}
function searchForm() {
  const tmdb = search.mode === 'tmdb';
  return `<form id="search-form" class="search" role="search"><fieldset class="segmented"><legend class="sr-only">Hledat podle</legend><label><input type="radio" name="mode" value="text" ${tmdb ? '' : 'checked'}><span>Název</span></label><label><input type="radio" name="mode" value="tmdb" ${tmdb ? 'checked' : ''}><span>TMDB ID</span></label></fieldset><span class="search-field">${icon('search')}<input name="query" type="search" id="movie-query" placeholder="${tmdb ? 'TMDB ID filmu, např. 27205, nebo odkaz z themoviedb.org' : 'Název filmu nebo seriálu, případně odkaz z Přehraj.to'}" aria-label="${tmdb ? 'TMDB ID nebo odkaz z themoviedb.org' : 'Název filmu nebo seriálu, nebo odkaz'}" value="${esc(search.tmdbId && tmdb ? search.tmdbId : search.query)}" maxlength="500" required autocomplete="off" ${tmdb ? 'inputmode="numeric"' : ''}></span><button class="button primary" type="submit">${tmdb ? 'Najít verze' : 'Hledat'}</button></form><p class="search-hint">${tmdb ? 'Hledá český, anglický i původní název, vyřadí trailery a jiné filmy a sloučí kopie stejného souboru. Seriál najdeš odkazem themoviedb.org/tv/… nebo „tv 1396“.' : state.services.tmdb ? `Napiš název filmu nebo seriálu, vyber ten pravý a najdu všechny verze. Zkus třeba ${['Pelíšky', 'Počátek', 'Duna'].map(q => `<button class="suggestion" data-action="suggest" data-query="${q}">${q}</button>`).join(' ')} nebo <button class="suggestion" data-action="direct-link">vlož odkaz</button>` : `Zkus třeba <button class="suggestion" data-action="suggest" data-query="Big Buck Bunny">Big Buck Bunny</button> <button class="suggestion" data-action="suggest" data-query="Sintel">Sintel</button> <button class="suggestion" data-action="suggest" data-query="Tears of Steel">Tears of Steel</button> nebo <button class="suggestion" data-action="direct-link">vlož odkaz</button>`}</p>`;
}
function syncSearchForm() {
  const form = $('#search-form'); if (!form) return;
  const typed = search.busy ? null : $('#movie-query')?.value;
  if (form.nextElementSibling?.classList.contains('search-hint')) form.nextElementSibling.remove();
  form.outerHTML = searchForm();
  if (typed != null && !search.tmdbId) $('#movie-query').value = typed;
}
function searchPage() {
  return `<div class="search-layout"><div class="search-column"><h1 class="sr-only">Hledat filmy</h1>${searchForm()}<div id="setup-notice">${setupNotice()}</div><div id="search-content" aria-live="polite">${homeContent()}</div><section class="home-block"><div class="block-head"><h2 class="display-m">v tvojí knihovně</h2><a class="text-link" href="#library">Otevřít knihovnu ${icon('arrow')}</a></div><div id="recent-library">${recentLibrary()}</div></section></div><aside id="queue-col" class="queue-col" aria-label="Fronta stahování">${queueColumn()}</aside></div>`;
}
function recentLibrary() {
  if (!libraryLoaded) return '<p class="fine">Načítám knihovnu…</p>';
  if (libraryError) return `<p class="fine">${esc(libraryError)}</p>`;
  const recent = [...state.jobs].filter(j => j.status === 'done').slice(0, 3).map(j => ({ ...j.movie, folder: j.output?.split(/[\\/]/).slice(-2, -1)[0] || j.movie.title }));
  const movies = recent.length ? recent : libraryMovies.slice(0, 3);
  return movies.length ? `<ul class="rows catalog-rows">${movieRows(movies)}</ul>` : '<p class="fine">Zatím tu není žádný film. První dokončené stahování uložíme do složky movies.</p>';
}

// ---------- stahování, knihovna, nastavení ----------
function checkBlock(j) {
  const c = j.check; if (!c) return '';
  const audio = c.czAudio ? 'český zvuk' : c.audio?.length ? `zvuk: ${[...new Set(c.audio.map(a => langName(a.language)))].join(', ')}` : '';
  const facts = [audio, c.czSubtitles ? 'české titulky v souboru' : '', c.minutes ? `${c.minutes} min` : '', j.media?.resolution || ''].filter(Boolean);
  return `<div class="job-check ${c.ok ? 'ok' : 'warn'}"><p><strong>${c.ok ? 'Kontrola v pořádku' : 'Kontrola našla problém'}</strong>${facts.length ? ` · ${esc(facts.join(' · '))}` : ''}</p>${c.warnings.map(w => `<p class="check-warn">${esc(w)}</p>`).join('')}${c.notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>`;
}
function subtitleLine(j) {
  const t = j.subtitles; if (!t) return '';
  if (t.file) return `<p class="job-sub">${icon('check')}<span>${t.lang === 'cs' ? 'České' : 'Slovenské'} titulky${t.hashMatch ? ' přesně k tomuto souboru' : ''}: ${esc(t.file)}</span></p>`;
  return `<p class="job-sub"><span>${esc(t.missing ? 'Titulky v požadovaném jazyce se nenašly.' : `Titulky: ${t.error}`)}</span></p>`;
}
function doneActions(j) {
  const subs = state.services.subtitles && !j.check?.czAudio && !j.subtitles?.file ? `<button class="button" data-action="job-subtitles" data-id="${j.id}">${j.subtitles ? 'Zkusit titulky znovu' : 'Dohledat titulky'}</button>` : '';
  return `${subs}${!j.refreshed ? '<button class="button" data-action="refresh-jellyfin">Obnovit Jellyfin</button>' : ''}`;
}
function jobsContent() {
  const filters = { active: ['Probíhá', activeJobs()], done: ['Dokončeno', state.jobs.filter(j => j.status === 'done')], failed: ['K vyřešení', state.jobs.filter(j => ['failed', 'cancelled'].includes(j.status))], all: ['Vše', state.jobs] };
  const jobs = filters[jobFilter][1];
  return `<div class="tabs" role="tablist" aria-label="Stav stahování">${Object.entries(filters).map(([key, [label, items]]) => `<button class="tab" role="tab" aria-selected="${key === jobFilter}" data-action="job-filter" data-filter="${key}">${label}<span class="count">${items.length}</span></button>`).join('')}</div>${jobs.length ? `<ol class="jobs">${jobs.map(j => { const pct = percent(j); const level = qualityLevel(j.quality); return `<li class="job ${j.status}"><div class="job-main"><p class="job-title">${esc(j.movie.title)} <span class="faint">(${esc(j.movie.year)})</span></p><p class="job-sub">${catalogNo(j.movie.tmdbId)}<span>${esc(j.source.title)}</span></p><p class="job-message ${j.status === 'failed' ? 'negative' : ''}">${esc(j.message)}</p>${j.status === 'done' && j.output ? `<p class="job-sub">${icon('folder')}<span>${esc(j.output.split(/[\\/]/).pop())}</span></p>` : ''}${j.status === 'done' ? subtitleLine(j) + checkBlock(j) : ''}</div><div class="job-state"><span class="job-status">${j.status === 'done' ? icon('check') : ''}${esc(stateNames[j.status])}</span>${activeStates.includes(j.status) && (j.status !== 'queued' || j.bytes) ? `<span class="job-pct">${pct === null ? '' : `${pct}&nbsp;%`}</span>${progressBar(j, `Průběh ${j.movie.title}`)}<span class="job-sub">${bytes(j.bytes)}${j.total ? ' z ' + bytes(j.total) : ''}</span>${transferDetails(j)}` : ''}${j.quality ? `<span class="job-quality">${level ? qmark(level, j.quality) : ''}${esc(j.quality)}</span>` : ''}</div><div class="job-actions">${['queued', 'resolving', 'downloading'].includes(j.status) ? `<button class="button" data-action="cancel-job" data-id="${j.id}">Zrušit</button>` : ['failed', 'cancelled'].includes(j.status) ? `<button class="button" data-action="retry-job" data-id="${j.id}">Opakovat</button><button class="icon-button" data-action="delete-job" data-id="${j.id}" title="Odstranit ze seznamu" aria-label="Odstranit ${esc(j.movie.title)} ze seznamu">${icon('close')}</button>` : j.status === 'done' ? doneActions(j) : ''}</div></li>`; }).join('')}</ol>` : empty(jobFilter === 'active' ? 'Fronta je prázdná.' : 'Zatím žádná stahování.', jobFilter === 'active' ? 'Najdi film, vyber verzi a přidej ji do fronty. Server se postará o zbytek.' : 'Tady se objeví úlohy odpovídající vybranému stavu.', '<a class="button" href="#search">Hledat filmy</a>')}`;
}
function downloadsPage() {
  return `${heading('stahování', 'Od prvního bajtu po hotový film v Jellyfinu.', `<button class="button" data-action="toggle-queue">${icon(state.paused ? 'play' : 'pause')}${state.paused ? 'Spustit frontu' : 'Pozastavit frontu'}</button>`)}<div id="jobs-content">${jobsContent()}</div><p class="fine">Pozastavení fronty nechá aktuální film dokončit. Čekající úlohy se spustí až po obnovení fronty.</p>`;
}
function movieRows(movies) {
  return movies.map(m => `<li class="row catalog-row"><span class="catalog-no">${m.tmdbId ? `TMDB ${esc(m.tmdbId)}` : 'bez ID'}</span><span class="row-main"><span class="row-title">${esc(m.title)}</span><span class="row-sub">${esc(m.folder)}</span></span><span class="row-year">${m.year || '—'}</span></li>`).join('');
}
function libraryContent(query = '') {
  if (!libraryLoaded) return loading('Čtu složku s filmy…');
  if (libraryError) return empty('Knihovna není dostupná.', libraryError, '<button class="button" data-action="reload-library">Zkusit znovu</button>');
  const movies = libraryMovies.filter(m => m.title.toLocaleLowerCase('cs').includes(query.toLocaleLowerCase('cs')));
  if (!libraryMovies.length) return empty('Tady bude vaše filmotéka.', 'Složka movies je zatím prázdná. Najdi první film a Filmovna ho sem uloží.', '<a class="button" href="#search">Najít první film</a>');
  return movies.length ? `<ul class="rows catalog-rows">${movieRows(movies)}</ul>` : empty('Takový film v knihovně není.', 'Zkus jiný název nebo film najdi na Přehraj.to.');
}
function showsList() {
  if (!libraryLoaded) return '<p class="fine">Čtu složku se seriály…</p>';
  if (!showsAvailable) return '<p class="fine">Složka pro seriály zatím není připojená. V Dockeru ji připoj k /shows.</p>';
  return libraryShows.length ? `<ul class="rows catalog-rows">${movieRows(libraryShows)}</ul>` : '<p class="fine">Zatím tu není žádný seriál. Vyhledej ho podle názvu a vyber sérii.</p>';
}
function libraryPage() {
  return `${heading('knihovna', 'Filmy ve složce usb-hdd / media / movies, seriály vedle nich.', `<button class="button" data-action="refresh-jellyfin">${icon('refresh')} Obnovit Jellyfin</button>`)}<div class="toolbar"><label class="field-inline"><span class="sr-only">Hledat v knihovně</span><input type="search" id="library-query" placeholder="Hledat v knihovně…"></label><span class="summary-line" id="library-count">${plural(libraryMovies.length, 'filmová složka', 'filmové složky', 'filmových složek')}</span><button class="button text" data-action="reload-library">${icon('refresh')} Načíst složku</button></div><div id="library-content">${libraryContent()}</div><section class="home-block"><h2 class="display-m">seriály</h2><div id="library-shows">${showsList()}</div></section>`;
}
function option(value, label, current) { return `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`; }
function bestSettings() {
  const b = state.config.best || {};
  return `<section class="settings-row"><div class="settings-copy"><h2 class="display-s">nejlepší verze</h2><p>Podle těchto pravidel vybírá tlačítko Stáhnout nejlepší, celé série seriálů i hlídání. Ze splňujících verzí vyhraje lepší jazyk, pak vyšší kvalita, pak větší soubor.</p><p class="rules-now">Teď: ${esc(state.config.bestText || '')}</p></div><form id="best-form" class="settings-form"><div class="field-grid"><label class="field"><span>Jazyk</span><select name="lang">${option('dub', 'CZ dabing', b.lang)}${option('sub', 'CZ dabing nebo titulky', b.lang)}${option('any', 'Jakýkoliv jazyk', b.lang)}</select></label><label class="field"><span>Nejnižší kvalita</span><select name="minRes">${option(4, '2160p', b.minRes)}${option(3, '1080p', b.minRes)}${option(2, '720p', b.minRes)}${option(1, 'Cokoliv kromě kina', b.minRes)}</select></label></div><div class="field-grid"><label class="field"><span>Největší velikost (GB)</span><input name="maxGb" type="number" min="0.5" max="500" step="0.5" inputmode="decimal" placeholder="Bez omezení" value="${esc(b.maxGb ?? '')}"><span class="hint">Prázdné pole znamená bez omezení.</span></label><label class="field"><span>Hlídané filmy kontrolovat</span><select name="watchHours">${option(6, 'Každých 6 hodin', state.config.watchHours)}${option(12, 'Každých 12 hodin', state.config.watchHours)}${option(24, 'Jednou denně', state.config.watchHours)}</select><span class="hint">Hlídané filmy najdeš v Uložených → Hlídám.</span></label></div><div class="form-actions"><button class="button primary" type="submit">Uložit pravidla</button></div><p class="form-result" aria-live="polite"></p></form></section>`;
}
function notifyStatus() { const st = state.services.notify || {}; return st.configured ? connection(true, st.error ? `Poslední pokus selhal: ${esc(st.error)}` : st.lastSent ? `Naposledy odesláno ${esc(ago(st.lastSent))}` : 'Upozornění jsou zapnutá') : connection(false); }
function notifySettingsRow() {
  const n = state.config.notify || { kind: '', events: {} }; const status = notifyStatus();
  const ev = (key, label) => `<label class="toggle"><input type="checkbox" name="ev-${key}" ${n.events?.[key] !== false ? 'checked' : ''}><span>${label}</span></label>`;
  return `<section class="settings-row"><div class="settings-copy"><h2 class="display-s">upozornění</h2><p>Zpráva na mobil, když se film stáhne, když stahování selže nebo když se objeví hlídaný film. Nejjednodušší je aplikace ntfy: nainstaluj ji, přihlas se k odběru vlastního tématu a jeho adresu vlož sem.</p><div id="notify-connection">${status}</div></div><form id="notify-form" class="settings-form"><label class="field"><span>Kam posílat</span><select name="kind" data-change="notify-kind">${option('', 'Neposílat', n.kind)}${option('ntfy', 'ntfy', n.kind)}${option('telegram', 'Telegram', n.kind)}</select></label><div class="notify-ntfy" ${n.kind === 'ntfy' ? '' : 'hidden'}><label class="field"><span>Adresa tématu</span><input name="ntfyUrl" type="url" placeholder="https://ntfy.sh/moje-filmovna-x7k2" value="${esc(n.ntfyUrl || '')}"><span class="hint">Zvol těžko uhodnutelný název tématu, kdo ho zná, vidí zprávy.</span></label><label class="field"><span>Přístupový token (nepovinný)</span><input name="ntfyToken" type="password" autocomplete="off" placeholder="${state.services.ntfyToken ? 'Token je uložený. Vyplň pro změnu.' : 'Jen pro chráněné téma'}"></label></div><div class="notify-telegram" ${n.kind === 'telegram' ? '' : 'hidden'}><label class="field"><span>Token bota</span><input name="telegramToken" type="password" autocomplete="off" placeholder="${state.services.telegramToken ? 'Token je uložený. Vyplň pro změnu.' : 'Od @BotFather'}"></label><label class="field"><span>Chat ID</span><input name="telegramChat" inputmode="numeric" placeholder="123456789" value="${esc(n.telegramChat || '')}"><span class="hint">Napiš botovi a ID zjistíš třeba přes @userinfobot.</span></label></div><fieldset class="toggles"><legend>Kdy psát</legend>${ev('done', 'Film je stažený')}${ev('failed', 'Stahování selhalo')}${ev('found', 'Hlídaný film se objevil')}</fieldset><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-notify">${icon('bell')} Poslat zkušební</button></div><p class="form-result" aria-live="polite"></p></form></section>`;
}
function subtitleSettingsRow() {
  const t = state.config.subtitles || {};
  return `<section class="settings-row"><div class="settings-copy"><h2 class="display-s">titulky</h2><p>K filmům a dílům bez českého zvuku dohledám titulky na OpenSubtitles.com a uložím je vedle videa jako Název.cs.srt, Jellyfin je najde sám. API klíč získáš zdarma po registraci v sekci API Consumers.</p><p><a class="text-link" href="https://www.opensubtitles.com/consumers" target="_blank" rel="noopener noreferrer">Získat API klíč ${icon('arrow')}</a></p><div id="subtitles-connection">${connection(state.services.subtitles)}</div></div><form id="subtitles-form" class="settings-form"><label class="field"><span>API klíč OpenSubtitles</span><input name="osApiKey" type="password" autocomplete="off" placeholder="${state.services.subtitles ? 'Klíč je uložený. Vyplň pro změnu.' : 'Vlož API klíč'}"></label><div class="field-grid"><label class="field"><span>Uživatelské jméno</span><input name="username" autocomplete="off" value="${esc(t.username || '')}" placeholder="Nepovinné"></label><label class="field"><span>Heslo</span><input name="osPassword" type="password" autocomplete="off" placeholder="${state.services.subtitlesLogin ? 'Heslo je uložené.' : 'Nepovinné'}"></label></div><p class="hint">Jméno a heslo vyplň, když OpenSubtitles stahování bez přihlášení odmítne. Ukládáme je šifrovaně.</p><label class="field"><span>Jazyk titulků</span><select name="langs">${option('cs', 'Jen české', t.langs)}${option('cs,sk', 'České, jinak slovenské', t.langs)}</select></label><label class="toggle"><input type="checkbox" name="auto" ${t.auto ? 'checked' : ''}><span>Hledat automaticky po stažení, když soubor nemá český zvuk</span></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-subtitles">Ověřit připojení</button>${state.services.subtitles ? '<button class="button text" type="button" data-action="remove-subtitles">Odpojit</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form></section>`;
}
function connection(connected, yes = 'Údaje jsou uložené') { return `<p class="connection ${connected ? 'on' : ''}"><span class="state-mark" aria-hidden="true"></span>${connected ? yes : 'Zatím nepřipojeno'}</p>`; }
function settingsPage() {
  return `${heading('nastavení', 'Jednou propojíš. Potom už jen vybíráš filmy.')}
<section class="settings-row"><div class="settings-copy"><h2 class="display-s">přehraj.to</h2><p>Premium účet pro stahování původních souborů. Heslo k Přehraj.to neukládáme.</p><div id="prehraj-connection">${connection(state.services.prehraj, esc(state.services.prehrajEmail || 'Relace je uložená'))}</div></div><div class="settings-form"><form id="prehraj-form"><label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" placeholder="tvuj@email.cz" value="${esc(state.services.prehrajEmail?.includes('@') ? state.services.prehrajEmail : '')}" required maxlength="255"></label><label class="field"><span>Heslo k Přehraj.to</span><input name="password" type="password" autocomplete="current-password" placeholder="Tvoje heslo" required></label><div class="form-actions"><button class="button primary" type="submit">${state.services.prehraj ? 'Přihlásit znovu' : 'Připojit účet'}</button>${state.services.prehraj ? '<button type="button" class="button text" data-action="disconnect-prehraj">Odpojit účet</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form><details class="more"><summary>Připojit pomocí refresh tokenu</summary><p class="fine">Když přihlášení vyžaduje další ověření, přihlas se na prehraj.to v prohlížeči. V nástrojích pro vývojáře otevři Application → Cookies → prehraj.to a zkopíruj hodnotu refresh_token.</p><form id="token-form"><label class="field"><span>refresh_token</span><input name="token" type="password" autocomplete="off" placeholder="Hodnota cookie z přihlášeného účtu" required></label><button type="submit" class="button">Uložit token</button><p class="form-result" aria-live="polite"></p></form></details></div></section>
<section class="settings-row"><div class="settings-copy"><h2 class="display-s">metadata filmů</h2><p>TMDB doplní název, rok a jednoznačné ID a umožní najít všechny verze filmu.</p><p><a class="text-link" href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">Získat TMDB API token ${icon('arrow')}</a></p><div id="tmdb-connection">${connection(state.services.tmdb)}</div></div><form id="tmdb-form" class="settings-form"><label class="field"><span>TMDB API Read Access Token</span><input name="token" type="password" autocomplete="off" placeholder="${state.services.tmdb ? 'Token je uložený. Vyplň pro změnu.' : 'Vlož API Read Access Token'}"><span class="hint">Použij dlouhý Read Access Token, ne krátký API Key. Bez tokenu lze údaje filmu vyplnit ručně.</span></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-tmdb">Ověřit připojení</button>${state.services.tmdb ? '<button class="button text" type="button" data-action="remove-tmdb">Odpojit</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form></section>
<section class="settings-row"><div class="settings-copy"><h2 class="display-s">seerr</h2><p>Seerr dává tipy na filmy v Objevování. Když si film uložíš do Chci vidět, založí se v Seerru požadavek; když ho odebereš, požadavek se zruší. Požadavky schválené v Seerru se samy objeví v Uložených.</p><p>API klíč najdeš v Seerru: Nastavení → Obecné → API klíč.</p><div id="seerr-connection">${connection(state.services.seerr, esc(state.config.seerrUrl || 'Údaje jsou uložené'))}</div></div><form id="seerr-form" class="settings-form"><label class="field"><span>Adresa Seerru</span><input name="url" type="url" autocomplete="off" placeholder="http://10.0.1.96:5056" value="${esc(state.config.seerrUrl || '')}"></label><label class="field"><span>API klíč</span><input name="key" type="password" autocomplete="off" placeholder="${state.services.seerr ? 'Klíč je uložený. Vyplň pro změnu.' : 'Vlož API klíč Seerru'}"></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button>${state.services.seerr ? '<button class="button" type="button" data-action="seerr-sync">Načíst požadavky</button><button class="button text" type="button" data-action="remove-seerr">Odpojit</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form></section>
${bestSettings()}
<section class="settings-row"><div class="settings-copy"><h2 class="display-s">jellyfin</h2><p>Po dokončení stahování spustíme obnovu knihovny. Adresa musí být dostupná z kontejneru Filmovny. API klíč vytvoříš v Jellyfinu: Ovládací panel → API klíče.</p><div id="jellyfin-connection">${connection(state.services.jellyfin)}</div></div><form id="jellyfin-form" class="settings-form"><label class="field"><span>Adresa serveru</span><input name="url" type="url" placeholder="http://192.168.1.10:8096" value="${esc(state.config.jellyfinUrl || '')}" required><span class="hint">IP adresa NASu nebo název kontejneru ve společné síti.</span></label><label class="field"><span>API klíč Jellyfinu</span><input name="key" type="password" autocomplete="off" placeholder="${state.services.jellyfin ? 'Klíč je uložený. Vyplň pro změnu.' : 'Vlož API klíč'}"></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-jellyfin">Ověřit připojení</button></div><p class="form-result" aria-live="polite"></p></form></section>
<section class="settings-row"><div class="settings-copy"><h2 class="display-s">ukládání na nas</h2><p>Hotové filmy přesuneme do knihovny až po kontrole videa. Stejný film v další kvalitě dostane soubor ve stejné složce.</p>${connection(state.disk.available && state.disk.writable, 'Složka je dostupná pro zápis')}</div><div class="settings-form"><label class="field"><span>Složka dostupná aplikaci</span><input readonly value="${esc(state.config.moviesDir || '/movies')}"><span class="hint">V Dockeru připoj skutečnou cestu usb-hdd/media/movies k /movies. Cestu na NASu změníš v nastavení svazků kontejneru.</span></label>${fileTree(null)}<label class="field"><span>Složka pro seriály</span><input readonly value="${esc(state.config.showsDir || '/shows')}"><span class="hint">Díly se ukládají jako Seriál (rok) [tmdbid-…]/Season 01/Seriál (rok) S01E03 - 1080p.mkv. V Jellyfinu ji přidej jako knihovnu Seriály.</span></label><div class="form-actions"><button class="button" data-action="test-storage">Ověřit filmy</button><button class="button" data-action="test-shows">Ověřit seriály</button></div><p class="form-result" aria-live="polite"></p></div></section>
${notifySettingsRow()}
${subtitleSettingsRow()}
<p class="fine security">${icon('shield')} Přihlašovací relace a API klíče jsou na serveru uložené šifrovaně. Zálohuj celou datovou složku včetně secret.key. Aplikaci používej v domácí síti nebo přes vlastní HTTPS přístup.</p>`;
}
function render() {
  if (!routes[route]) route = 'search';
  navigation(); updateDisk();
  $('#main').innerHTML = ({ search: searchPage, discover: discoverPage, saved: savedPage, downloads: downloadsPage, library: libraryPage, settings: settingsPage })[route]();
  updateQueueBits();
  document.title = `${routes[route][0]} · Filmovna`;
}
function refreshViews() {
  if (route === 'search') updateSearchContent();
  if (route === 'saved' || route === 'discover') render();
}
async function syncSavedPreferences() {
  if (route !== 'saved' || !taste.loaded || taste.loading || taste.busy || Date.now() - lastPreferencesSync < 15000) return;
  lastPreferencesSync = Date.now();
  const previous = taste.preferences;
  const data = await api('/preferences');
  if (taste.preferences !== previous || taste.loading || taste.busy || JSON.stringify(data.preferences) === JSON.stringify(taste.preferences)) return;
  taste.preferences = data.preferences; taste.fetchedAt = 0;
  if (route !== 'saved') return;
  const content = $('#saved-content');
  if (content) content.innerHTML = savedContent();
  document.querySelectorAll('[data-action="saved-filter"]').forEach(button => { button.querySelector('.count').textContent = savedCount(button.dataset.filter); });
}
async function syncState(renderPage = false) {
  if (!loggedIn || syncing) return;
  syncing = true;
  try {
    state = await api('/state'); lastSync = Date.now();
    if (renderPage) render(); else {
      navigation(); updateDisk(); updateQueueBits();
      if (route === 'search') { $('#setup-notice').innerHTML = setupNotice(); $('#recent-library').innerHTML = recentLibrary(); }
      if (route === 'downloads' && !document.querySelector('#jobs-content :focus')) $('#jobs-content').innerHTML = jobsContent();
      if (route === 'saved' && savedFilter === 'watch' && !document.querySelector('#saved-content :focus') && $('#saved-content')) { $('#saved-content').innerHTML = savedContent(); document.querySelectorAll('[data-action="saved-filter"]').forEach(b => { b.querySelector('.count').textContent = savedCount(b.dataset.filter); }); }
    }
    await syncSavedPreferences();
  } catch (err) { if (renderPage) toast(err.message, true); }
  finally { syncing = false; }
}
async function loadLibrary() {
  try { const data = await api('/library'); libraryMovies = data.movies; libraryShows = data.shows || []; showsAvailable = !!data.showsAvailable; libraryLoaded = true; libraryError = ''; }
  catch (err) { libraryError = err.message; libraryLoaded = true; }
  if (route === 'library') { $('#library-shows').innerHTML = showsList(); $('#library-content').innerHTML = libraryContent($('#library-query')?.value || ''); $('#library-count').textContent = plural(libraryMovies.length, 'filmová složka', 'filmové složky', 'filmových složek'); }
  if (route === 'search' && $('#recent-library')) $('#recent-library').innerHTML = recentLibrary();
}
async function performSearch(query, more = false, movie = null, files = false) {
  const tv = tmdbTvId(query); if (tv) return performShow(tv);
  let id; try { id = tmdbId(query); } catch (err) { toast(err.message, true); return; }
  if (id) return performVersions(id, movie);
  if (search.mode === 'tmdb' && !/^https?:\/\//i.test(query)) { toast('Zadej číselné TMDB ID nebo odkaz z themoviedb.org.', true); return; }
  if (!more) discoverySelection = movie;
  if (/^https?:\/\//i.test(query)) { try { source = await api('/source', { method: 'POST', body: { url: query } }); openDownload(); } catch (err) { toast(err.message, true); } return; }
  if (query.trim().length < 2) { toast('Napiš alespoň 2 znaky.', true); return; }
  if (!more && !files && state.services.tmdb) return performFilms(query);
  const run = ++searchRun;
  search = { ...search, query: query.trim(), kind: 'files', busy: true, error: '', performed: true, ...(!more ? { results: [], page: 1, filter: 'all', lang: 'all', versions: null, tmdbId: null, showId: null, fromPicker: false } : {}) };
  updateSearchContent();
  try {
    const result = await api(`/search?q=${encodeURIComponent(search.query)}&page=${more ? search.page + 1 : 1}`);
    if (run !== searchRun) return;
    const all = more ? [...search.results, ...result.results] : result.results;
    search.results = [...new Map(all.map(r => [r.url, r])).values()]; search.page = result.page; search.hasMore = result.hasMore && result.results.length > 0;
  } catch (err) { if (run === searchRun) search.error = err.message; }
  finally { if (run === searchRun) { search.busy = false; updateSearchContent(); } }
}

// ---------- dialogy ----------
function showAuth(configured) {
  const dialog = $('#auth-dialog');
  dialog.innerHTML = `<div class="auth-poster" aria-hidden="true"><span class="auth-word">filmovna</span><span class="collage-disc"></span></div><div class="auth-sheet"><h2 id="auth-title" class="display-m">${configured ? 'zpátky v kině' : 'vaše kino začíná tady'}</h2><p>${configured ? 'Přihlas se heslem ke své Filmovně.' : 'Zvol si heslo pro přístup do aplikace. Účet Přehraj.to a Jellyfin připojíš v dalším kroku.'}</p><form id="auth-form"><label class="field"><span>${configured ? 'Heslo do Filmovny' : 'Nové heslo do Filmovny'}</span><input name="password" type="password" minlength="10" maxlength="200" autocomplete="${configured ? 'current-password' : 'new-password'}" placeholder="Alespoň 10 znaků" required autofocus></label>${configured ? '' : '<label class="field"><span>Heslo ještě jednou</span><input name="confirm" type="password" minlength="10" autocomplete="new-password" placeholder="Zopakuj heslo" required></label>'}<button type="submit" class="button primary wide">${configured ? 'Přihlásit se' : 'Vytvořit svůj prostor'} ${icon('arrow')}</button><p class="form-result" aria-live="polite"></p></form><p class="fine">Přehraj.to → NAS → Jellyfin</p></div>`;
  if (!dialog.open) dialog.showModal();
}
function dialogHead(title, subtitle) { return `<div class="sheet-head"><div><h2 id="download-title" class="display-s">${esc(title)}</h2>${subtitle}</div><button class="icon-button" data-action="close-dialog" aria-label="Zavřít">${icon('close')}</button></div>`; }
function showDirectLink() {
  const dialog = $('#download-dialog');
  dialog.innerHTML = `${dialogHead('vložit odkaz', '<p>Máš už vybraný soubor? Pošli ho rovnou na NAS.</p>')}<form id="direct-form"><label class="field"><span>Odkaz na video z Přehraj.to</span><input name="url" type="url" placeholder="https://prehraj.to/nazev-videa/…" required autofocus></label><div class="form-actions"><button class="button primary" type="submit">Vybrat film ${icon('arrow')}</button></div><p class="form-result" aria-live="polite"></p></form>`;
  if (!dialog.open) dialog.showModal();
}
function titleGuess(value) { return String(value).replace(/\.(mkv|mp4|avi|mov)$/i, '').replace(/[._]/g, ' ').split(/\b(?:19\d{2}|20\d{2}|2160p|1080p|720p|BluRay|WEB[ ._-]?DL|WEBRip)\b/i)[0].trim(); }
function sourceFacts(item) {
  return [item.langLabel && item.lang !== 0 ? item.langLabel : '', item.resLabel ? (item.resEstimated ? `~${item.resLabel} odhad` : item.resLabel) : item.quality, item.sourceType, item.size, item.duration].filter(Boolean);
}
async function openDownload() {
  if (!state.services.prehraj) { toast('Pro stahování nejdřív připoj svůj Premium účet v Nastavení.'); location.hash = 'settings'; return; }
  metadata = []; selectedMovie = null;
  const dialog = $('#download-dialog'); const facts = sourceFacts(source);
  dialog.innerHTML = `${dialogHead('vybrat správný film', `<p class="sheet-source">${esc(source.title)}</p>${facts.length ? `<p class="sheet-facts">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</p>` : ''}${prehrajHref(source.url) ? `<p class="sheet-open">${openLink(source, 'Otevřít soubor na Přehraj.to')}</p>` : ''}`)}${state.services.tmdb ? `<form id="metadata-form" class="metadata-search"><label class="sr-only" for="metadata-query">Hledat film v TMDB</label><input id="metadata-query" name="query" placeholder="Název filmu" value="${esc(titleGuess(source.title))}" required><button class="button" type="submit">Hledat v TMDB</button></form><div id="metadata-results">${loading('Hledám metadata…')}</div>` : '<p class="fine">TMDB zatím není připojené. Údaje můžeš vyplnit ručně nebo <a class="text-link" href="#settings" data-action="close-dialog">připojit TMDB v Nastavení</a>.</p>'}<details id="manual-details" class="more" ${state.services.tmdb ? '' : 'open'}><summary>Vyplnit název, rok a TMDB ID ručně</summary><div class="field"><label for="manual-title">Název filmu</label><input id="manual-title" value="${esc(titleGuess(source.title))}" maxlength="120"></div><div class="field-grid"><div class="field"><label for="manual-year">Rok</label><input id="manual-year" type="number" min="1888" max="2100" placeholder="2024" value="${esc(source.title.match(/\b(19\d{2}|20\d{2})\b/)?.[1] || '')}"></div><div class="field"><label for="manual-id">TMDB ID</label><input id="manual-id" type="number" min="1" placeholder="ID z adresy filmu na TMDB"></div></div><p class="fine">ID najdeš v adrese filmu na themoviedb.org/movie/ID. ${state.services.tmdb ? 'Údaje ještě ověříme přes TMDB.' : 'Před stažením zkontroluj, že patří ke správnému filmu.'}</p></details><div class="download-preview" id="download-preview"><p class="fine">Vyber film pro náhled výsledné složky.</p></div><div class="form-actions sheet-actions"><button class="button primary" data-action="add-job">${icon('download')} Přidat do fronty</button><button class="button" data-action="close-dialog">Zrušit</button></div><p class="fine">Rozlišení zjistíme z videa. Typ zdroje, například WEB-DL, přidáme jen tehdy, když ho uvádí název souboru.</p><p class="form-result" id="download-error" role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
  if (state.services.tmdb) await metadataSearch(titleGuess(source.title), discoverySelection?.tmdbId);
}
async function metadataSearch(query, id = null) {
  const target = $('#metadata-results'); if (!target) return;
  target.innerHTML = loading('Hledám metadata…');
  try {
    metadata = (await api(id ? '/metadata?id=' + id : '/metadata?q=' + encodeURIComponent(query))).movies; selectedMovie = id ? metadata[0] || null : null;
    if (!$('#metadata-results')) return;
    target.innerHTML = metadata.length ? `<div class="metadata-results">${metadata.slice(0, 15).map((m, i) => `<label class="metadata-option">${m.poster ? `<img src="${esc(m.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="meta-poster"></span>'}<span class="meta-copy"><span class="meta-title">${esc(m.title)}</span><span class="meta-sub">${m.year || 'Rok neuveden'} · TMDB ${m.tmdbId}${m.originalTitle && m.originalTitle !== m.title ? ' · ' + esc(m.originalTitle) : ''}</span></span><input type="radio" name="metadata-choice" value="${i}" ${!m.year ? 'disabled' : ''} aria-label="Vybrat ${esc(m.title)} (${m.year || 'bez roku'})"></label>`).join('')}</div>${id ? '<p class="fine">Film je předvybraný podle TMDB ID. Jiný najdeš hledáním výše.</p>' : ''}` : '<p class="fine">Žádná shoda. Zkus původní název nebo vyplň údaje ručně.</p>';
    if (selectedMovie && target.querySelector('input[type=radio]')) target.querySelector('input[type=radio]').checked = true;
    updatePreview();
  } catch (err) { if (target.isConnected) target.innerHTML = `<p class="notice negative">${esc(err.message)}</p>`; }
}
function manualMovie() { return { title: $('#manual-title')?.value.trim(), year: Number($('#manual-year')?.value), tmdbId: Number($('#manual-id')?.value) }; }
function chosenMovie() { return $('#manual-details')?.open ? manualMovie() : selectedMovie; }
function updatePreview() {
  const movie = chosenMovie(); const target = $('#download-preview'); if (!target) return;
  const quality = source.resLabel && !source.resEstimated && /\d+p/.test(source.resLabel) ? source.resLabel : source.quality?.match(/\d+p/)?.[0] || 'rozlišení';
  target.innerHTML = movie?.title && movie?.year && movie?.tmdbId ? `${ownedNote(movie.tmdbId, 'Tahle verze se uloží vedle.')}${fileTree(movie, quality, 'ext')}<p class="fine">Kvalitu a příponu doplníme po kontrole souboru.</p>` : '<p class="fine">Vyber film pro náhled výsledné složky.</p>';
}
async function addJob(button) {
  const movie = chosenMovie();
  if (!movie?.title || !Number.isInteger(movie.year) || movie.year < 1888 || movie.year > 2100 || !Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1) { $('#download-error').textContent = 'Vyber správný film nebo vyplň název, rok a TMDB ID.'; $('#download-error').classList.add('negative'); return; }
  button.disabled = true; $('#download-error').textContent = '';
  try {
    await api('/jobs', { method: 'POST', body: { source: { url: source.url, title: source.title }, movie } }); $('#download-dialog').close(); toast('Verze je ve frontě. Server se postará o stažení.'); await syncState();
  } catch (err) { $('#download-error').textContent = err.message; $('#download-error').classList.add('negative'); }
  finally { button.disabled = false; }
}

// ---------- gesta a klávesnice v Objevování ----------
let swipeStart = null;
document.addEventListener('pointerdown', event => {
  const card = event.target.closest('[data-swipe-id]');
  if (card && !taste.busy && !taste.loading && event.isPrimary && event.button === 0 && !event.target.closest('button, a, input, .discovery-overview')) swipeStart = { id: Number(card.dataset.swipeId), x: event.clientX, y: event.clientY, pointer: event.pointerId };
});
function resetSwipe() { const card = document.querySelector('[data-swipe-id]'); if (card) card.style.transform = ''; swipeStart = null; }
document.addEventListener('pointermove', event => {
  if (!swipeStart || event.pointerId !== swipeStart.pointer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = event.clientX - swipeStart.x, dy = event.clientY - swipeStart.y;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) { const card = document.querySelector('[data-swipe-id]'); if (card) card.style.transform = `translateX(${Math.max(-80, Math.min(80, dx / 3))}px) rotate(${Math.max(-2, Math.min(2, dx / 120))}deg)`; }
});
document.addEventListener('pointercancel', resetSwipe);
document.addEventListener('pointerup', event => {
  const start = swipeStart; resetSwipe();
  if (!start || start.pointer !== event.pointerId || route !== 'discover') return;
  const dx = event.clientX - start.x, dy = event.clientY - start.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.2) voteMovie(start.id, dx > 0 ? 'saved' : 'dismissed').catch(e => toast(e.message, true));
});
document.addEventListener('keydown', event => {
  if (route !== 'discover' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]') || event.target.closest('input, textarea, select, a, [contenteditable]') || (event.target.closest('button') && !event.target.closest('[data-action="taste-vote"]'))) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const movie = tasteMovies()[0]; if (movie) { event.preventDefault(); voteMovie(movie.tmdbId, event.key === 'ArrowRight' ? 'saved' : 'dismissed').catch(e => toast(e.message, true)); }
});

// ---------- události ----------
async function formTask(form, task) {
  const buttons = [...form.querySelectorAll('button')]; buttons.forEach(b => b.disabled = true); formMessage(form, 'Pracuji…');
  try { await task(); } catch (err) { formMessage(form, err.message, true); }
  finally { buttons.forEach(b => b.disabled = false); }
}
document.addEventListener('submit', async event => {
  const form = event.target; event.preventDefault(); const data = Object.fromEntries(new FormData(form));
  if (form.id === 'search-form') return performSearch(data.query);
  if (form.id === 'metadata-form') return metadataSearch(data.query);
  await formTask(form, async () => {
    if (form.id === 'auth-form') {
      if (data.confirm !== undefined && data.password !== data.confirm) throw new Error('Hesla se neshodují.');
      await api('/auth/login', { method: 'POST', body: { password: data.password } }); loggedIn = true; $('#auth-dialog').close(); form.reset(); await syncState(true); await loadLibrary(); loadTaste();
    }
    if (form.id === 'direct-form') { source = await api('/source', { method: 'POST', body: { url: data.url } }); await openDownload(); }
    if (form.id === 'prehraj-form' || form.id === 'token-form') {
      await api('/prehraj/login', { method: 'POST', body: data }); form.reset(); formMessage(form, 'Přihlašovací relace je uložená. Premium se ověří při stažení.'); await syncState();
      $('#prehraj-connection').innerHTML = connection(true, esc(state.services.prehrajEmail || 'Relace je uložená'));
    }
    if (form.id === 'tmdb-form') {
      if (data.token.trim()) await api('/config', { method: 'PATCH', body: { tmdbToken: data.token.trim() } });
      form.reset(); formMessage(form, 'Token je uložený. Připojení můžeš ověřit tlačítkem vedle.'); await syncState(); $('#tmdb-connection').innerHTML = connection(state.services.tmdb);
    }
    if (form.id === 'seerr-form') {
      await api('/config', { method: 'PATCH', body: { seerrUrl: data.url.trim(), ...(data.key.trim() ? { seerrApiKey: data.key.trim() } : {}) } });
      form.querySelector('[name=key]').value = ''; await syncState(); $('#seerr-connection').innerHTML = connection(state.services.seerr, esc(state.config.seerrUrl || 'Údaje jsou uložené'));
      formMessage(form, state.services.seerr ? 'Uloženo. Tipy v Objevování teď dává Seerr.' : 'Doplň adresu i API klíč.'); taste.fetchedAt = 0;
    }
    if (form.id === 'best-form') {
      await api('/config', { method: 'PATCH', body: { best: { lang: data.lang, minRes: Number(data.minRes), maxGb: data.maxGb ? Number(String(data.maxGb).replace(',', '.')) : null }, watchHours: Number(data.watchHours) } });
      await syncState(); formMessage(form, `Uloženo. Teď: ${state.config.bestText}.`); const now = form.closest('.settings-row')?.querySelector('.rules-now'); if (now) now.textContent = `Teď: ${state.config.bestText}`;
    }
    if (form.id === 'notify-form') {
      const events = { done: !!data['ev-done'], failed: !!data['ev-failed'], found: !!data['ev-found'] };
      await api('/config', { method: 'PATCH', body: { notify: { kind: data.kind, ntfyUrl: data.ntfyUrl || '', telegramChat: data.telegramChat || '', events }, ...(data.ntfyToken?.trim() ? { ntfyToken: data.ntfyToken.trim() } : {}), ...(data.telegramToken?.trim() ? { telegramToken: data.telegramToken.trim() } : {}) } });
      form.elements.ntfyToken.value = ''; form.elements.telegramToken.value = '';
      await syncState(); formMessage(form, data.kind ? 'Uloženo. Zkušební zprávou ověříš, že dorazí.' : 'Upozornění jsou vypnutá.');
      $('#notify-connection').innerHTML = notifyStatus();
    }
    if (form.id === 'subtitles-form') {
      await api('/config', { method: 'PATCH', body: { subtitles: { auto: !!data.auto, langs: data.langs, username: data.username || '' }, ...(data.osApiKey?.trim() ? { osApiKey: data.osApiKey.trim() } : {}), ...(data.osPassword ? { osPassword: data.osPassword } : {}) } });
      form.elements.osApiKey.value = ''; form.elements.osPassword.value = '';
      await syncState(); formMessage(form, state.services.subtitles ? 'Uloženo. Připojení ověříš tlačítkem vedle.' : 'Uloženo. Bez API klíče titulky hledat nejde.'); $('#subtitles-connection').innerHTML = connection(state.services.subtitles);
    }
    if (form.id === 'jellyfin-form') {
      await api('/config', { method: 'PATCH', body: { jellyfinUrl: data.url, ...(data.key.trim() ? { jellyfinKey: data.key.trim() } : {}) } }); form.elements.key.value = ''; formMessage(form, 'Nastavení je uložené. Připojení můžeš ověřit.'); await syncState(); $('#jellyfin-connection').innerHTML = connection(state.services.jellyfin);
    }
  });
});
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  const action = button.dataset.action;
  if (button.tagName === 'BUTTON') event.preventDefault();
  try {
    if (action === 'taste-kind' && button.dataset.kind !== taste.kind) { taste.kind = button.dataset.kind; taste.movies = []; taste.page = 1; taste.loaded = false; taste.loading = false; taste.fetchedAt = 0; taste.undo = null; await loadTaste(false, 1); }
    if (action === 'taste-refresh') await loadTaste(true);
    if (action === 'taste-more') await loadTaste(false, taste.page < 5 ? taste.page + 1 : 1);
    if (action === 'taste-vote') await voteMovie(Number(button.dataset.id), button.dataset.status);
    if (action === 'taste-undo') await undoTaste();
    if (action === 'taste-remove') await removeTaste(Number(button.dataset.id));
    if (action === 'saved-filter') { savedFilter = button.dataset.filter; renderTaste(); }
    if (action === 'find-movie' || action === 'find-watch') await findMovie(Number(button.dataset.id));
    if (action === 'watch') { button.disabled = true; await api('/watches', { method: 'POST', body: { tmdbId: Number(button.dataset.id), auto: true } }); toast('Hlídám. Jakmile se objeví verze podle pravidel, stáhnu ji a dám vědět.'); await syncState(); refreshViews(); }
    if (action === 'unwatch') { button.disabled = true; await api(`/watches/${button.dataset.id}`, { method: 'DELETE' }); toast('Film už nehlídám.'); await syncState(); refreshViews(); }
    if (action === 'watch-check') { button.disabled = true; const { watch } = await api(`/watches/${button.dataset.id}/check`, { method: 'POST' }); toast(watch.message); await syncState(); refreshViews(); }
    if (action === 'watch-download') { button.disabled = true; await api(`/watches/${button.dataset.id}/download`, { method: 'POST' }); toast('Nalezená verze je ve frontě.'); await syncState(); refreshViews(); }
    if (action === 'best-download') { button.disabled = true; const result = await api('/best', { method: 'POST', body: { tmdbId: Number(button.dataset.id) } }); toast(`Stahuji nejlepší verzi: ${result.label}.`); await syncState(); updateSearchContent(); }
    if (action === 'pick-show') {
      const show = search.shows?.[Number(button.dataset.index)];
      if (show) { const running = performShow(show.tmdbId, show, true); const content = $('#search-content'); if (content && content.getBoundingClientRect().top < 0) content.scrollIntoView({ block: 'start' }); await running; }
    }
    if (action === 'pick-season') await performSeason(Number(button.dataset.season));
    if (action === 'episode-download') {
      const found = episodeById(Number(button.dataset.episode), button.dataset.id); const show = search.seasonData?.show;
      if (found?.version && show) {
        button.disabled = true;
        await api('/jobs', { method: 'POST', body: { source: { url: found.version.url, title: found.version.title }, show: { title: show.title, year: show.year, tmdbId: show.tmdbId }, episode: { season: found.ep.season, episode: found.ep.episode, name: found.ep.name, runtime: found.ep.runtime } } });
        toast(`Díl S${pad2(found.ep.season)}E${pad2(found.ep.episode)} je ve frontě.`); await syncState();
      }
    }
    if (action === 'queue-season') {
      button.disabled = true; const data = search.seasonData;
      const result = await api('/tv/queue', { method: 'POST', body: { tmdbId: search.showId, season: data.season.number } });
      const skipped = result.skipped.filter(x => x.reason !== 'už máš' && x.reason !== 'nic podle pravidel');
      toast(`${result.added ? `Do fronty jde ${plural(result.added, 'díl', 'díly', 'dílů')}.` : 'Žádný nový díl do fronty nepřibyl.'}${skipped.length ? ` ${plural(skipped.length, 'díl', 'díly', 'dílů')} přidat nešlo: ${skipped[0].reason}` : ''}`, !result.added && skipped.length > 0); await syncState();
    }
    if (action === 'job-subtitles') { button.disabled = true; const result = await api(`/jobs/${button.dataset.id}/subtitles`, { method: 'POST' }); toast(result.message, !result.subtitles?.file); await syncState(); if (route === 'downloads') $('#jobs-content').innerHTML = jobsContent(); }
    if (action === 'remove-subtitles') { await api('/config', { method: 'PATCH', body: { osApiKey: '', osPassword: '' } }); await syncState(true); toast('OpenSubtitles je odpojené.'); }
    if (action === 'logout') { await api('/auth/logout', { method: 'POST' }); loggedIn = false; showAuth(true); }
    if (action === 'suggest') { search.mode = 'text'; search.tmdbId = null; syncSearchForm(); $('#movie-query').value = button.dataset.query; await performSearch(button.dataset.query); }
    if (action === 'set-mode') { search.mode = button.dataset.mode; syncSearchForm(); $('#movie-query')?.focus(); }
    if (action === 'search-title') { search.mode = 'text'; search.tmdbId = null; syncSearchForm(); $('#movie-query').value = button.dataset.title; await performSearch(button.dataset.title, false, null, true); }
    if (action === 'pick-film') {
      const movie = search.films?.[Number(button.dataset.index)];
      if (movie) { const running = performVersions(movie.tmdbId, movie, true); const content = $('#search-content'); if (content && content.getBoundingClientRect().top < 0) content.scrollIntoView({ block: 'start' }); await running; }
    }
    if (action === 'back-to-films') { searchRun++; search = { ...search, kind: 'films', tmdbId: null, showId: null, show: null, seasonData: null, seasonBusy: false, versions: null, results: [], busy: false, error: '', fromPicker: false }; updateSearchContent(); }
    if (action === 'search-files') await performSearch(search.query, false, null, true);
    if (action === 'pick-by-title') await performFilms(search.query);
    if (action === 'direct-link') showDirectLink();
    if (action === 'search-again') { if (search.kind === 'show' && search.showId) { if (search.show?.seasons && search.season != null) await performSeason(search.season); else await performShow(search.showId, null, search.fromPicker); } else if (search.tmdbId) await performVersions(search.tmdbId, discoverySelection, search.fromPicker); else await performSearch(search.query, false, null, search.kind === 'files'); }
    if (action === 'search-more') await performSearch(search.query, true, null, true);
    if (action === 'version-filter') { search[button.dataset.kind === 'lang' ? 'lang' : 'filter'] = button.dataset.value; updateSearchContent(); }
    if (action === 'choose-source') { source = sourceById(button.dataset.id); if (source) await openDownload(); }
    if (action === 'close-dialog') $('#download-dialog').close();
    if (action === 'add-job') await addJob(button);
    if (action === 'job-filter') { jobFilter = button.dataset.filter; $('#jobs-content').innerHTML = jobsContent(); }
    if (['cancel-job', 'retry-job'].includes(action)) {
      button.disabled = true;
      await api(`/jobs/${button.dataset.id}/${action === 'cancel-job' ? 'cancel' : 'retry'}`, { method: 'POST' }); await syncState();
    }
    if (action === 'delete-job') {
      button.closest('.job-actions')?.querySelectorAll('button').forEach(b => { b.disabled = true; });
      await api(`/jobs/${button.dataset.id}`, { method: 'DELETE' }); await syncState();
    }
    if (action === 'toggle-queue') { await api('/queue', { method: 'PATCH', body: { paused: !state.paused } }); await syncState(true); }
    if (action === 'reload-library') { libraryLoaded = false; $('#library-content').innerHTML = loading('Čtu složku s filmy…'); await loadLibrary(); }
    if (action === 'refresh-jellyfin') { button.disabled = true; const result = await api('/jellyfin/refresh', { method: 'POST' }); toast(result.message); }
    if (action.startsWith('test-')) {
      const form = button.closest('form, .settings-form'); button.disabled = true;
      try { const result = await api('/connections/test', { method: 'POST', body: { service: action.slice(5) } }); formMessage(form, result.message); }
      catch (err) { formMessage(form, err.message, true); }
    }
    if (action === 'disconnect-prehraj') { await api('/prehraj/logout', { method: 'POST' }); await syncState(true); toast('Účet je odpojený.'); }
    if (action === 'seerr-sync') { const form = button.closest('form'); const result = await api('/seerr/sync', { method: 'POST' }); formMessage(form, result.imported ? `Nové požadavky ze Seerru v Uložených: ${result.imported}.` : 'Ze Seerru nepřibyl žádný nový požadavek.'); }
    if (action === 'remove-seerr') { await api('/config', { method: 'PATCH', body: { seerrUrl: '', seerrApiKey: '' } }); await syncState(true); toast('Seerr je odpojený. Tipy v Objevování nebudou.'); }
    if (action === 'remove-tmdb') { await api('/config', { method: 'PATCH', body: { tmdbToken: '' } }); await syncState(true); }
    if (action === 'reload-app') location.reload();
  } catch (err) { toast(err.message, true); }
  finally { if (button.isConnected && button.tagName === 'BUTTON') button.disabled = false; }
});
document.addEventListener('change', async event => {
  if (event.target.dataset.change === 'watch-auto') {
    const box = event.target; box.disabled = true;
    try { await api(`/watches/${box.dataset.id}/auto`, { method: 'POST', body: { auto: box.checked } }); toast(box.checked ? 'Až se film objeví, rovnou ho stáhnu.' : 'Až se film objeví, jen dám vědět.'); await syncState(); }
    catch (err) { box.checked = !box.checked; toast(err.message, true); }
    finally { box.disabled = false; }
  }
  if (event.target.dataset.change === 'notify-kind') { const form = event.target.form; form.querySelector('.notify-ntfy').hidden = event.target.value !== 'ntfy'; form.querySelector('.notify-telegram').hidden = event.target.value !== 'telegram'; }
  if (event.target.id === 'quality-filter') { search.filter = event.target.value; updateSearchContent(); }
  if (event.target.name === 'mode' && event.target.closest('#search-form')) { const typed = $('#movie-query').value; search.mode = event.target.value; syncSearchForm(); const input = $('#movie-query'); input.value = /^\d+$/.test(typed.trim()) || search.mode === 'text' ? typed : ''; input.focus(); }
  if (event.target.name === 'metadata-choice') { selectedMovie = metadata[Number(event.target.value)]; $('#manual-details').open = false; updatePreview(); }
});
document.addEventListener('input', event => {
  if (event.target.id === 'saved-query') { savedQuery = event.target.value; $('#saved-content').innerHTML = savedContent(); }
  if (event.target.id === 'library-query') $('#library-content').innerHTML = libraryContent(event.target.value);
  if (event.target.id?.startsWith('manual-')) { selectedMovie = null; updatePreview(); }
});
document.addEventListener('toggle', event => { if (event.target.id === 'manual-details') updatePreview(); }, true);
$('#auth-dialog').addEventListener('cancel', event => event.preventDefault());
window.addEventListener('hashchange', () => { if (location.hash === '#main') { $('#main').focus(); return; } route = location.hash.slice(1) || 'search'; render(); if (loggedIn && (route === 'library' || !libraryLoaded)) loadLibrary(); if (loggedIn && ['search', 'discover', 'saved'].includes(route)) loadTaste(); window.scrollTo(0, 0); });
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
render();
try {
  const auth = await api('/auth'); loggedIn = auth.authenticated;
  if (loggedIn) { await syncState(true); await loadLibrary(); loadTaste(); } else showAuth(auth.configured);
} catch (err) { $('#main').innerHTML = empty('Server není dostupný.', err.message, '<button class="button" data-action="reload-app">Načíst znovu</button>'); }
setInterval(() => { if (loggedIn && !document.hidden && Date.now() - lastSync > 2500) syncState(); }, 3000);
document.addEventListener('visibilitychange', () => { if (loggedIn && !document.hidden) { syncState(); loadLibrary(); loadTaste(); } });
