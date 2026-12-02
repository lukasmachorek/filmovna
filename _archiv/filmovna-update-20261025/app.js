const icons = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  library: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M7 2v6m10-6v6M3 11h18m-12 0v9m6-9v9"/>',
  settings: '<path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/>',
  drive: '<path d="m5 4-3 10v5h20v-5L19 4ZM2 14h20m-5 3h2m-6 0h1"/>',
  logout: '<path d="M9 4H4v16h5m5-4 4-4-4-4m-6 4h13"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  play: '<path d="m9 5 11 7-11 7V5Z"/>',
  link: '<path d="m10 13 4-4m-6 7-2 2a4.2 4.2 0 0 1-6-6l5-5a4.2 4.2 0 0 1 6 0m2 1 2-2a4.2 4.2 0 0 1 6 6l-5 5a4.2 4.2 0 0 1-6 0" transform="translate(1 1) scale(.9)"/>',
  folder: '<path d="M3 7V4h6l3 3h9v13H3V7Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  refresh: '<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18m10-18v18M3 8h4m-4 8h4m10-8h4m-4 8h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  discover: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.film}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = selector => document.querySelector(selector);
const routes = { search: ['Hledat filmy', 'search'], discover: ['Objevovat', 'discover'], saved: ['Uložené', 'heart'], downloads: ['Stahování', 'download'], library: ['Knihovna', 'library'], settings: ['Nastavení', 'settings'] };
const activeStates = ['queued', 'resolving', 'downloading', 'verifying', 'importing'];
const stateNames = { queued: 'Ve frontě', resolving: 'Připravuji stažení', downloading: 'Stahuji', verifying: 'Kontroluji video', importing: 'Ukládám na NAS', done: 'Dokončeno', failed: 'Vyžaduje pozornost', cancelled: 'Zrušeno' };
let state = { jobs: [], services: {}, config: {}, disk: {}, paused: false };
let route = location.hash.slice(1) || 'search';
let search = { query: '', results: [], page: 1, hasMore: false, busy: false, error: '', performed: false, filter: 'all' };
let libraryMovies = []; let libraryLoaded = false; let libraryError = '';
let jobFilter = 'active'; let source = null; let metadata = []; let selectedMovie = null; let lastSync = 0; let lastPreferencesSync = 0; let syncing = false; let loggedIn = false; let searchRun = 0;
let taste = { movies: [], preferences: [], loading: false, loaded: false, error: '', warning: '', library: null, personalized: false, page: 1, busy: false, undo: null, fetchedAt: 0 };
let savedFilter = 'saved'; let savedQuery = ''; let discoverySelection = null; let tasteRun = 0;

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
function transferDetails(job) {
  const timing = downloadTiming(job);
  if (!timing) return '';
  const remaining = timing.seconds === null ? 'Odhaduji zbývající čas…' : timing.seconds === 0 ? 'Dokončuji přenos…' : `Zbývá asi ${duration(timing.seconds)}`;
  return `<div class="transfer-stats"><span class="transfer-speed"><span>Rychlost</span> <strong>${bytes(timing.speed)}/s</strong></span><span class="transfer-eta" title="${esc(remaining)}">${remaining}</span></div>`;
}
async function api(path, options = {}) {
  const response = await fetch('/api' + path, { ...options, headers: { 'Content-Type': 'application/json', 'X-Filmovna': '1', ...options.headers }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  const data = await response.json();
  if (!response.ok) { if (response.status === 401 && !path.startsWith('/auth')) { loggedIn = false; showAuth(true); } throw new Error(data.error || data.message || 'Požadavek selhal.'); }
  return data;
}
function toast(message, error = false) {
  const item = document.createElement('div'); item.className = 'toast' + (error ? ' error' : ''); item.textContent = message; $('#toasts').append(item); setTimeout(() => item.remove(), 6000);
}
function loading(message = 'Načítám…') { return `<div class="loading-block"><span class="loading-dots"></span>${esc(message)}</div>`; }
function empty(title, message, action = '') { return `<div class="empty-state"><h2>${esc(title)}</h2><p>${esc(message)}</p>${action}</div>`; }
function formMessage(form, message, error = false) {
  let target = form.querySelector('.form-result');
  if (!target) { target = document.createElement('p'); target.className = 'form-result'; form.append(target); }
  target.classList.toggle('negative', error); target.textContent = message;
}
function tasteNotice() {
  return `${taste.error ? `<p class="error-message" role="alert">${esc(taste.error)}</p>` : ''}${taste.warning ? `<p class="taste-warning">${esc(taste.warning)}</p>` : ''}`;
}
function poster(movie, eager = false) {
  return movie.poster ? `<img src="${esc(movie.poster)}" alt="" loading="${eager ? 'eager' : 'lazy'}" width="342" height="513" draggable="false" referrerpolicy="no-referrer">` : `<div class="poster-missing">${icon('film')}<span>Plakát není k dispozici</span></div>`;
}
function tasteMovies() {
  const hidden = new Set(taste.preferences.map(p => p.movie.tmdbId));
  return taste.movies.filter(m => !hidden.has(m.tmdbId));
}
function movieCard(movie, saved = false) {
  return `<article class="taste-tile"><button class="movie-open" data-action="find-movie" data-id="${movie.tmdbId}" aria-label="Vyhledat ${esc(movie.title)} na Přehraj.to"><div class="taste-poster">${poster(movie)}</div><h3>${esc(movie.title)}</h3><span class="movie-facts">${movie.year || 'Rok neuveden'}${movie.rating ? ` · ${Number(movie.rating).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}/10` : ''}</span></button>${!saved && movie.reason ? `<p class="taste-reason">${esc(movie.reason)}</p>` : ''}<button class="button taste-tile-action" data-action="${saved ? 'taste-remove' : 'taste-vote'}" data-id="${movie.tmdbId}" data-status="saved" ${taste.busy || taste.loading ? 'disabled' : ''}>${icon(saved ? 'close' : 'heart')}${saved ? 'Odebrat ze seznamu' : 'Chci vidět'}</button></article>`;
}
function recommendationsHome() {
  if (!taste.loaded && taste.loading) return loading('Vybírám filmy podle tvé knihovny…');
  const movies = tasteMovies().slice(0, 6);
  return `<section class="recommendations"><div class="section-heading"><h2>${taste.personalized ? 'Mohlo by tě bavit' : 'Tipy na další večer'}</h2><a class="button text" href="#discover">Objevovat ${icon('arrow')}</a></div><p class="taste-intro">${taste.personalized ? 'Podle filmů v Jellyfinu a tvých uložených tipů.' : 'Ulož si, co tě zaujme. Další tipy se přizpůsobí tvému výběru.'}</p>${tasteNotice()}${movies.length ? `<div class="recommendation-grid">${movies.map(m => movieCard(m)).join('')}</div>` : empty('Tipy zatím nejsou dostupné.', taste.error ? 'Zkus načíst doporučení znovu.' : 'Tyhle návrhy už jsi prošel. Načti další výběr.', '<button class="button" data-action="taste-more">Načíst další tipy</button>')}</section>`;
}
function discoverContent() {
  if (!state.services.tmdb) return empty('Nejdřív připoj TMDB.', 'Odtud získáme plakáty, příběhy a podobné filmy.', '<a class="button" href="#settings">Otevřít Nastavení</a>');
  if (!taste.loaded && taste.loading) return loading('Připravuji tvůj výběr filmů…');
  const movie = tasteMovies()[0], disabled = taste.busy || taste.loading;
  const undo = `<button class="button text" data-action="taste-undo" ${!taste.undo || disabled ? 'disabled' : ''}>${icon('refresh')} Vrátit poslední volbu</button>`;
  return `${tasteNotice()}${movie ? `<article class="discovery-card" data-swipe-id="${movie.tmdbId}" aria-label="${esc(movie.title)}"><div class="discovery-poster">${poster(movie, true)}</div><div class="discovery-copy"><p class="taste-reason">${esc(movie.reason || 'Tip z TMDB')}</p><h2>${esc(movie.title)}</h2>${movie.originalTitle && movie.originalTitle !== movie.title ? `<p class="original-title">${esc(movie.originalTitle)}</p>` : ''}<p class="movie-facts">${movie.year}${movie.runtime ? ` · ${movie.runtime} min` : ''}${movie.rating ? ` · ${Number(movie.rating).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}/10 na TMDB` : ''}</p>${movie.genreNames?.length ? `<p class="discovery-genres">${esc(movie.genreNames.join(' / '))}</p>` : ''}<div class="discovery-actions"><button class="button" data-action="taste-vote" data-id="${movie.tmdbId}" data-status="dismissed" ${disabled ? 'disabled' : ''}>${icon('close')} Nezajímá</button><button class="button primary" data-action="taste-vote" data-id="${movie.tmdbId}" data-status="saved" ${disabled ? 'disabled' : ''}>${icon('heart')} Chci vidět</button></div><p class="discovery-overview" tabindex="0" aria-label="Popis filmu">${esc(movie.overview || 'Popis tohoto filmu zatím není dostupný.')}</p></div></article><div class="discovery-foot">${undo}<p>Potáhni vlevo pro Nezajímá, vpravo pro Chci vidět. Fungují i šipky na klávesnici.</p></div>` : `${empty('Tenhle výběr máš prohlédnutý.', 'Načti další filmy, nebo se vrať ke svým uloženým tipům.', `<button class="button primary" data-action="taste-more" ${disabled ? 'disabled' : ''}>Načíst další filmy</button><a class="button" href="#saved">Uložené filmy</a>`)}<div class="discovery-foot">${undo}</div>`}`;
}
function discoverPage() {
  return `${heading('Objevuj filmy po svém', 'Vpravo si film uložíš na později. Vlevo ho vyřadíš z dalších tipů.', `<button class="button" data-action="taste-refresh" ${taste.loading ? 'disabled' : ''}>${icon('refresh')} Obnovit tipy</button>`)}<div class="discovery-summary">${taste.library?.configured ? `${taste.library.count} filmů v Jellyfinu · ${taste.library.identified} s TMDB ID · ` : ''}<a href="#saved">${taste.preferences.filter(p => p.status === 'saved').length} uložených tipů</a></div><div id="discovery-content" aria-live="polite" aria-busy="${taste.loading || taste.busy}">${discoverContent()}</div>`;
}
function savedContent() {
  const preferences = taste.preferences.filter(p => p.status === savedFilter);
  const rows = preferences.filter(p => `${p.movie.title} ${p.movie.originalTitle || ''}`.toLocaleLowerCase('cs').includes(savedQuery.toLocaleLowerCase('cs')));
  if (!taste.loaded && taste.loading) return loading('Načítám tvůj seznam…');
  if (!rows.length) return empty(savedQuery ? 'Tenhle film v seznamu není.' : savedFilter === 'saved' ? 'Co si pustíš příště?' : 'Zatím žádné vyřazené filmy.', savedQuery ? 'Zkus jiný název.' : savedFilter === 'saved' ? 'V Objevování označ Chci vidět. Tipy tu na tebe počkají a kliknutím je vyhledáš na Přehraj.to.' : 'Sem se přesunou filmy označené Nezajímá. Kdykoliv můžeš svou volbu změnit.', '<a class="button" href="#discover">Objevovat filmy</a>');
  return `<div class="saved-grid">${rows.map(p => savedFilter === 'saved' ? movieCard(p.movie, true) : `<article class="dismissed-row"><div><h3>${esc(p.movie.title)}</h3><p class="movie-facts">${p.movie.year}</p></div><button class="button" data-action="taste-vote" data-id="${p.movie.tmdbId}" data-status="saved" ${taste.busy || taste.loading ? 'disabled' : ''}>${icon('heart')} Chci vidět</button><button class="button text" data-action="taste-remove" data-id="${p.movie.tmdbId}" ${taste.busy || taste.loading ? 'disabled' : ''}>Vrátit do tipů</button></article>`).join('')}</div>`;
}
function savedPage() {
  return `${heading('Uložené filmy', 'Klikni na film a vyber si soubor z Přehraj.to. Seznam máš společný na telefonu i počítači.', '<a class="button" href="#discover">' + icon('discover') + ' Objevovat</a>')}<div class="saved-toolbar"><div class="filter-tabs" aria-label="Seznam filmů">${[['saved', 'Chci vidět'], ['dismissed', 'Nezajímá']].map(([key, label]) => `<button class="filter-tab ${savedFilter === key ? 'active' : ''}" aria-pressed="${savedFilter === key}" data-action="saved-filter" data-filter="${key}">${label}<span>${taste.preferences.filter(p => p.status === key).length}</span></button>`).join('')}</div><input type="search" id="saved-query" aria-label="Hledat v uložených filmech" placeholder="Hledat v seznamu…" value="${esc(savedQuery)}"></div>${taste.error ? `<p class="error-message" role="alert">${esc(taste.error)} <button class="button text" data-action="taste-refresh">Zkusit znovu</button></p>` : ''}<div id="saved-content">${savedContent()}</div><p class="small muted">Odebráním ze seznamu se žádný film z NASu ani Jellyfinu nesmaže.</p>`;
}
function renderTaste() {
  if (!loggedIn) return;
  if (route === 'search' && !search.performed && $('#search-content')) $('#search-content').innerHTML = homeContent();
  if (route === 'discover' || route === 'saved') render();
}
async function loadTaste(force = false, page = 1) {
  if (!loggedIn || taste.loading || taste.busy || (!force && page === 1 && Date.now() - taste.fetchedAt < 30000)) return;
  const run = ++tasteRun; taste.loading = true; taste.error = ''; renderTaste();
  const results = await Promise.allSettled([api('/preferences'), state.services.tmdb ? api(force ? '/discovery/refresh' : `/discovery?page=${page}`, force ? { method: 'POST' } : {}) : Promise.resolve(null)]);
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
    taste.undo = { movie, previous }; taste.fetchedAt = 0; toast(status === 'saved' ? `${movie.title}: uloženo do Chci vidět.` : `${movie.title}: vyřazeno z tipů.`);
  } finally { taste.busy = false; renderTaste(); }
  if (route === 'discover') $('#discovery-content [data-status="saved"]')?.focus({ preventScroll: true });
}
async function removeTaste(id) {
  if (taste.busy || taste.loading) return;
  const previous = taste.preferences.find(p => p.movie.tmdbId === id); if (!previous) return;
  taste.busy = true; renderTaste();
  try { await api(`/preferences/${id}`, { method: 'DELETE' }); taste.preferences = taste.preferences.filter(p => p.movie.tmdbId !== id); taste.undo = { movie: previous.movie, previous }; taste.fetchedAt = 0; if (!taste.movies.some(m => m.tmdbId === id)) taste.movies.unshift(previous.movie); toast('Film je zpátky mezi tipy.'); }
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
async function findMovie(id) {
  const movie = tasteMovie(id); if (!movie) return;
  route = 'search'; location.hash = 'search'; render(); $('#movie-query').value = movie.title;
  await performSearch(movie.title, false, movie);
  if (discoverySelection?.tmdbId === id && !search.error && !search.results.length && movie.originalTitle && movie.originalTitle !== movie.title) { $('#movie-query').value = movie.originalTitle; await performSearch(movie.originalTitle, false, movie); }
}
let swipeStart = null;
document.addEventListener('pointerdown', event => {
  const card = event.target.closest('[data-swipe-id]');
  if (card && !taste.busy && !taste.loading && event.isPrimary && event.button === 0 && !event.target.closest('button, a, input')) swipeStart = { id: Number(card.dataset.swipeId), x: event.clientX, y: event.clientY, pointer: event.pointerId };
});
function resetSwipe() { const card = document.querySelector('[data-swipe-id]'); if (card) card.style.transform = ''; swipeStart = null; }
document.addEventListener('pointermove', event => {
  if (!swipeStart || event.pointerId !== swipeStart.pointer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = event.clientX - swipeStart.x, dy = event.clientY - swipeStart.y;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) { const card = document.querySelector('[data-swipe-id]'); if (card) card.style.transform = `translateX(${Math.max(-80, Math.min(80, dx / 3))}px) rotate(${Math.max(-3, Math.min(3, dx / 100))}deg)`; }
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
async function formTask(form, task) {
  const buttons = [...form.querySelectorAll('button')]; buttons.forEach(b => b.disabled = true); formMessage(form, 'Pracuji…');
  try { await task(); } catch (err) { formMessage(form, err.message, true); }
  finally { buttons.forEach(b => b.disabled = false); }
}
function navigation() {
  const count = state.jobs.filter(j => activeStates.includes(j.status)).length;
  const content = Object.entries(routes).map(([key, [label, glyph]]) => `<a class="nav-item ${route === key ? 'active' : ''}" href="#${key}" ${route === key ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span>${key === 'downloads' && count ? `<span class="nav-count">${count}</span>` : ''}</a>`).join('');
  $('#navigation').innerHTML = content; $('#mobile-navigation').innerHTML = content;
  $('#crumb').textContent = routes[route]?.[0] || 'Hledat filmy';
}
function updateDisk() {
  const disk = state.disk;
  $('#disk-info').textContent = disk.available ? `${bytes(disk.free)} volných z ${bytes(disk.total)}` : 'Disk zatím není připojený';
  $('#disk-fill').style.width = disk.total ? `${Math.max(0, Math.min(100, (1 - disk.free / disk.total) * 100))}%` : '0%';
}
function heading(title, description, action = '') { return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`; }
function fileTree(movie, quality = '1080p WEB-DL', extension = 'mkv') {
  const base = movie ? `${movie.title} (${movie.year}) [tmdbid-${movie.tmdbId}]` : 'Název filmu (2024) [tmdbid-123456]';
  return `<div class="file-tree"><span class="tree-folder">${icon('folder')}${esc(base)}</span><span class="tree-child">${esc(base)} - ${esc(quality)}.${esc(extension)}</span></div>`;
}
function queuePanel() {
  const jobs = state.jobs.filter(j => activeStates.includes(j.status)).reverse();
  const totalSpeed = jobs.reduce((sum, j) => sum + (downloadTiming(j)?.speed || 0), 0);
  return `<div class="panel queue-panel"><div class="panel-heading"><h2>Fronta stahování</h2><span class="small">${jobs.length} ${jobs.length === 1 ? 'film' : jobs.length > 1 && jobs.length < 5 ? 'filmy' : 'filmů'}</span></div>${jobs.length ? jobs.slice(0, 4).map(j => `<div class="queue-item"><div class="queue-item-title">${esc(j.movie.title)}</div><div class="queue-item-meta"><span>${esc(stateNames[j.status])}</span><span>${j.total ? Math.min(100, Math.floor(j.bytes / j.total * 100)) + ' %' : '—'}</span></div><progress class="progress" max="100" ${j.total ? `value="${Math.min(100, j.bytes / j.total * 100)}"` : ''} aria-label="Průběh stahování ${esc(j.movie.title)}"></progress>${transferDetails(j)}</div>`).join('') : `<div class="queue-empty">${icon('download')}<p>Všechno má svůj čas.</p>Vybraný film se tady objeví automaticky.</div>`}<div class="queue-panel-bottom"><span>${state.paused ? 'Fronta je pozastavená' : 'Celková rychlost'}</span><strong>${bytes(totalSpeed)}/s</strong></div></div><div class="queue-note">${icon('info')}<span>Stahování běží na serveru i po zavření této stránky.</span></div>`;
}
function setupNotice() {
  if (state.services.prehraj && state.services.tmdb) return '';
  return `<div class="setup-notice"><div class="notice-copy">${icon('link')}<div><h3>${state.services.prehraj ? 'Doplň metadata filmů' : 'Připoj svůj účet Přehraj.to'}</h3><p>${state.services.prehraj ? 'TMDB doplní správný název, rok a ID filmu.' : 'Jednou nastavíš, příště už jen vybíráš filmy.'}</p></div></div><a class="button" href="#settings">Nastavit ${icon('arrow')}</a></div>`;
}
function homeContent() {
  if (search.busy && !search.results.length) return loading('Hledám na Přehraj.to…');
  if (search.error) return `<div class="error-block" role="alert"><p>${esc(search.error)}</p><button class="button text" data-action="search-again">Zkusit znovu ${icon('refresh')}</button></div>`;
  if (search.performed) return resultsContent();
  if (state.services.tmdb) return recommendationsHome();
  return `<section class="empty-discovery"><p class="eyeline">Od hledání k přehrávání</p><h2>Další příběh do tvé filmové knihovny.</h2><p>Najdi film na Přehraj.to. O stažení, pojmenování a uložení pro Jellyfin se postará Filmovna.</p><div class="transfer-path"><div class="transfer-step">${icon('search')}<div>Přehraj.to<small>Vybereš si film</small></div></div><span class="transfer-arrow">→</span><div class="transfer-step">${icon('drive')}<div>Tvůj NAS<small>Stáhne a uloží</small></div></div><span class="transfer-arrow">→</span><div class="transfer-step">${icon('play')}<div>Jellyfin<small>Už jen pustíš</small></div></div></div></section><section class="naming-example"><div class="panel-heading"><h2>Každý film na svém místě</h2>${icon('folder')}</div>${fileTree(null)}<p class="naming-caption">Ukázka názvu. Skutečné údaje doplníme podle vybraného filmu a videa.</p></section>`;
}
function resultsContent() {
  const results = search.results.filter(r => search.filter === 'all' || (r.quality || '').toLowerCase().includes(search.filter));
  if (!search.results.length) return empty('Tenhle film jsme nenašli.', 'Zkus původní název, kratší dotaz nebo vlož přímý odkaz na video.', '<button class="button" data-action="direct-link">Vložit odkaz</button>');
  return `<div class="results-toolbar"><span>${search.results.length} výsledků pro „${esc(search.query)}“</span><label><span class="sr-only">Kvalita</span><select id="quality-filter" aria-label="Filtrovat podle kvality"><option value="all">Všechny kvality</option value="1080p" ${search.filter === '1080p' ? 'selected' : ''}>1080p</option><option value="720p" ${search.filter === '720p' ? 'selected' : ''}>720p</option><option value="2160p" ${search.filter === '2160p' ? 'selected' : ''}>2160p</option></select></label></div><div class="results-list">${results.map(r => `<article class="result-row">${r.thumbnail ? `<img class="result-thumb" src="${esc(r.thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="result-thumb missing">${icon('film')}</div>`}<div><h3 class="result-title">${esc(r.title)}</h3><div class="result-meta">${r.quality ? `<span class="tag">${esc(r.quality)}</span>` : ''}${r.sourceType ? `<span>${esc(r.sourceType)}</span>` : ''}${r.size ? `<span>${esc(r.size)}</span>` : ''}${r.duration ? `<span>${esc(r.duration)}</span>` : ''}</div></div><button class="button" data-action="choose-source" data-id="${esc(r.id)}" aria-label="Vybrat ${esc(r.title)}" title="Vybrat soubor">${icon('plus')}</button></article>`).join('') || empty('Tahle kvalita ve výsledcích není.', 'Zvol všechny kvality a podívej se na ostatní verze.')}<p class="small faint">Údaje ve výsledcích pochází z Přehraj.to. Rozlišení ověříme po stažení.</p></div>${search.hasMore ? `<button class="button load-more" data-action="search-more" ${search.busy ? 'disabled' : ''}>${search.busy ? 'Načítám…' : 'Načíst další výsledky'}</button>` : ''}`;
}
function searchPage() {
  return `${heading('Hledat filmy', 'Vyber si film. O zbytek se postará tvůj NAS.', `<button class="button" data-action="direct-link">${icon('link')} Vložit odkaz</button>`)}<div class="search-layout"><div class="search-column"><form id="search-form" class="search-form" role="search">${icon('search')}<input name="query" type="search" id="movie-query" placeholder="Název filmu nebo odkaz z Přehraj.to" aria-label="Název filmu nebo odkaz" value="${esc(search.query)}" maxlength="500" required autocomplete="off"><button class="button primary" type="submit">Hledat</button></form><div class="search-hints"><span>Zkus třeba</span><button class="suggestion" data-action="suggest" data-query="Big Buck Bunny">Big Buck Bunny</button><button class="suggestion" data-action="suggest" data-query="Sintel">Sintel</button><button class="suggestion" data-action="suggest" data-query="Tears of Steel">Tears of Steel</button></div><div id="setup-notice">${setupNotice()}</div><div id="search-content" aria-live="polite">${homeContent()}</div><div class="section-heading"><h2>V tvojí knihovně</h2><a class="button text" href="#library">Otevřít knihovnu ${icon('arrow')}</a></div><div id="recent-library">${recentLibrary()}</div></div><aside class="queue-aside" aria-label="Fronta stahování"><div data-queue>${queuePanel()}</div></aside></div>`;
}
function recentLibrary() {
  if (!libraryLoaded) return '<div class="library-empty">Načítám knihovnu…</div>';
  if (libraryError) return `<div class="library-empty">${esc(libraryError)}</div>`;
  const recent = [...state.jobs].filter(j => j.status === 'done').slice(0, 3).map(j => ({ ...j.movie, folder: j.output?.split(/[\\/]/).slice(-2, -1)[0] || j.movie.title }));
  const movies = recent.length ? recent : libraryMovies.slice(0, 3);
  return movies.length ? `<div class="recent-list">${movieRows(movies)}</div>` : `<div class="library-empty"><div>Zatím tu není žádný film.<p>První dokončené stahování uložíme do složky movies.</p></div>${icon('library')}</div>`;
}
function jobsContent() {
  const filters = { active: ['Probíhá', state.jobs.filter(j => activeStates.includes(j.status))], done: ['Dokončeno', state.jobs.filter(j => j.status === 'done')], failed: ['K vyřešení', state.jobs.filter(j => ['failed', 'cancelled'].includes(j.status))], all: ['Vše', state.jobs] };
  const jobs = filters[jobFilter][1];
  return `<div class="filter-tabs" role="tablist" aria-label="Stav stahování">${Object.entries(filters).map(([key, [label, items]]) => `<button class="filter-tab ${key === jobFilter ? 'active' : ''}" role="tab" aria-selected="${key === jobFilter}" data-action="job-filter" data-filter="${key}">${label}<span>${items.length}</span></button>`).join('')}</div>${jobs.length ? jobs.map(j => `<article class="job-row"><div><h3>${esc(j.movie.title)} <span class="faint">(${esc(j.movie.year)})</span></h3><p class="job-source">${esc(j.source.title)}</p><p class="job-message ${j.status === 'failed' ? 'negative' : ''}">${esc(j.message)}</p>${j.status === 'done' ? `<p class="job-source">${esc(j.output?.split(/[\\/]/).pop())}</p>` : ''}</div><div class="job-progress"><span class="job-status ${j.status === 'done' ? 'positive' : ''}">${j.status === 'done' ? icon('check') : ''} ${esc(stateNames[j.status])}</span>${activeStates.includes(j.status) ? `<progress class="progress" max="100" ${j.total ? `value="${Math.min(100, j.bytes / j.total * 100)}"` : ''} aria-label="Průběh ${esc(j.movie.title)}"></progress><span class="small faint">${bytes(j.bytes)}${j.total ? ' / ' + bytes(j.total) : ''}</span>${transferDetails(j)}` : ''}${j.quality ? `<span class="job-quality">${esc(j.quality)}</span>` : ''}</div><div class="job-actions">${['queued', 'resolving', 'downloading'].includes(j.status) ? `<button class="button" data-action="cancel-job" data-id="${j.id}">Zrušit</button>` : ['failed', 'cancelled'].includes(j.status) ? `<button class="button" data-action="retry-job" data-id="${j.id}">Opakovat</button><button class="icon-button" data-action="restart-job" data-id="${j.id}" title="Stáhnout znovu od začátku" aria-label="Stáhnout od začátku">${icon('refresh')}</button>` : j.status === 'done' && !j.refreshed ? `<button class="button" data-action="refresh-jellyfin">Obnovit Jellyfin</button>` : ''}</div></article>`).join('') : empty(jobFilter === 'active' ? 'Fronta je prázdná.' : 'Zatím žádná stahování.', jobFilter === 'active' ? 'Najdi si film a přidej ho do fronty. Server se postará o zbytek.' : 'Tady se objeví úlohy odpovídající vybranému stavu.', '<a class="button" href="#search">Hledat filmy</a>')}`;
}
function downloadsPage() {
  return `${heading('Stahování', 'Od prvního bajtu po hotový film v Jellyfinu.', `<button class="button" data-action="toggle-queue">${icon(state.paused ? 'play' : 'pause')}${state.paused ? 'Spustit frontu' : 'Pozastavit frontu'}</button>`)}<div id="jobs-content">${jobsContent()}</div><p class="security-note">Pozastavení fronty nechá aktuální film dokončit. Čekající úlohy se spustí až po obnovení fronty.</p>`;
}
function movieRows(movies) {
  return movies.map((m, i) => `<article class="movie-list-row"><span class="movie-number">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(m.title)}</h3><p class="small">${esc(m.folder)}</p></div><span class="movie-year">${m.year || '—'}</span></article>`).join('');
}
function libraryContent(query = '') {
  if (!libraryLoaded) return loading('Čtu složku s filmy…');
  if (libraryError) return empty('Knihovna není dostupná.', libraryError, '<button class="button" data-action="reload-library">Zkusit znovu</button>');
  const movies = libraryMovies.filter(m => m.title.toLocaleLowerCase('cs').includes(query.toLocaleLowerCase('cs')));
  if (!libraryMovies.length) return empty('Tady bude tvoje filmotéka.', 'Složka movies je zatím prázdná. Vyhledej první film a Filmovna ho sem uloží.', '<a class="button" href="#search">Najít první film</a>');
  return movies.length ? movieRows(movies) : empty('Žádný takový film v knihovně není.', 'Zkus jiný název nebo film vyhledej na Přehraj.to.');
}
function libraryPage() {
  return `${heading('Knihovna', 'Filmy ve složce usb-hdd / media / movies.', '<button class="button" data-action="refresh-jellyfin">' + icon('refresh') + ' Obnovit Jellyfin</button>')}<div class="library-toolbar"><label class="field inline-search"><span class="sr-only">Hledat v knihovně</span><input type="search" id="library-query" placeholder="Hledat v knihovně…"></label><button class="button text" data-action="reload-library">${icon('refresh')} Načíst složku</button></div><div class="small faint" id="library-count">${libraryMovies.length.toLocaleString('cs-CZ')} filmových složek</div><div id="library-content">${libraryContent()}</div>`;
}
function connection(connected, yes = 'Údaje jsou uložené') { return `<div class="connection-state"><span class="state-dot ${connected ? 'connected' : ''}"></span>${connected ? yes : 'Zatím nepřipojeno'}</div>`; }
function settingsPage() {
  return `${heading('Nastavení', 'Jednou propojíš. Potom už jen vybíráš filmy.')}<section class="settings-row"><div class="settings-description"><h2>Přehraj.to</h2><p>Připoj svůj Premium účet pro stahování původních souborů. Heslo k Přehraj.to neukládáme.</p><div id="prehraj-connection">${connection(state.services.prehraj, esc(state.services.prehrajEmail || 'Relace je uložená'))}</div></div><div class="settings-form"><form id="prehraj-form"><label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" placeholder="tvuj@email.cz" value="${esc(state.services.prehrajEmail?.includes('@') ? state.services.prehrajEmail : '')}" required maxlength="255"></label><label class="field"><span>Heslo k Přehraj.to</span><input name="password" type="password" autocomplete="current-password" placeholder="Tvoje heslo" required></label><div class="form-actions"><button class="button primary" type="submit">${state.services.prehraj ? 'Přihlásit znovu' : 'Připojit účet'}</button>${state.services.prehraj ? '<button type="button" class="button text" data-action="disconnect-prehraj">Odpojit účet</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form><details><summary>Připojit pomocí refresh tokenu</summary><p class="small muted">Pokud přihlášení vyžaduje další ověření, přihlas se na prehraj.to v prohlížeči. V nástrojích pro vývojáře otevři Application → Cookies → prehraj.to a zkopíruj hodnotu refresh_token.</p><form id="token-form"><label class="field"><span>refresh_token</span><input name="token" type="password" autocomplete="off" placeholder="Hodnota cookie z přihlášeného účtu" required></label><button type="submit" class="button">Uložit token</button><p class="form-result" aria-live="polite"></p></form></details></div></section><section class="settings-row"><div class="settings-description"><h2>Metadata filmů</h2><p>TMDB doplní název, rok a jednoznačné ID. Před stažením vybereš správný film.</p><p><a class="text-link" href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">Získat TMDB API token ↗</a></p><div id="tmdb-connection">${connection(state.services.tmdb)}</div></div><form id="tmdb-form" class="settings-form"><label class="field"><span>TMDB API Read Access Token</span><input name="token" type="password" autocomplete="off" placeholder="${state.services.tmdb ? 'Token je uložený. Vyplň pro změnu.' : 'Vlož API Read Access Token'}"><span class="hint">Použij dlouhý Read Access Token, nikoli krátký API Key. Bez tokenu lze údaje filmu vyplnit ručně.</span></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-tmdb">Ověřit připojení</button>${state.services.tmdb ? '<button class="button text" type="button" data-action="remove-tmdb">Odpojit</button>' : ''}</div><p class="form-result" aria-live="polite"></p></form></section><section class="settings-row"><div class="settings-description"><h2>Jellyfin</h2><p>Po dokončení stahování spustíme obnovu knihovny. Adresa musí být dostupná z kontejneru Filmovny.</p><p>API klíč vytvoříš v Jellyfinu: Ovládací panel → API klíče.</p><div id="jellyfin-connection">${connection(state.services.jellyfin)}</div></div><form id="jellyfin-form" class="settings-form"><label class="field"><span>Adresa serveru</span><input name="url" type="url" placeholder="http://192.168.1.10:8096" value="${esc(state.config.jellyfinUrl || '')}" required><span class="hint">Použij IP adresu NASu nebo název kontejneru ve společné síti.</span></label><label class="field"><span>API klíč Jellyfinu</span><input name="key" type="password" autocomplete="off" placeholder="${state.services.jellyfin ? 'Klíč je uložený. Vyplň pro změnu.' : 'Vlož API klíč'}"></label><div class="form-actions"><button class="button primary" type="submit">Uložit</button><button class="button" type="button" data-action="test-jellyfin">Ověřit připojení</button></div><p class="form-result" aria-live="polite"></p></form></section><section class="settings-row"><div class="settings-description"><h2>Ukládání na NAS</h2><p>Hotové filmy přesuneme do knihovny až po kontrole videa. Stejný film v další kvalitě dostane soubor ve stejné složce.</p>${connection(state.disk.available && state.disk.writable, 'Složka je dostupná pro zápis')}</div><div class="settings-form"><label class="field"><span>Složka dostupná aplikaci</span><input readonly value="${esc(state.config.moviesDir || '/movies')}"><span class="hint">V Dockeru připoj skutečnou cestu usb-hdd/media/movies k /movies. Cestu na NASu změníš v nastavení svazků kontejneru.</span></label><div class="storage-format">Složka: Movie Name (year) [tmdbid-ID]<br>Soubor: Movie Name (year) [tmdbid-ID] - quality-type.ext</div><div class="form-actions"><button class="button" data-action="test-storage">${icon('drive')} Ověřit úložiště</button></div><p class="form-result" aria-live="polite"></p></div></section><p class="security-note">${icon('shield')} Přihlašovací relace a API klíče jsou na serveru uložené šifrovaně. Zálohuj celou datovou složku včetně secret.key. Aplikaci používej v domácí síti nebo přes vlastní HTTPS přístup.</p>`;
}
function render() {
  if (!routes[route]) route = 'search';
  navigation(); updateDisk();
  $('#main').innerHTML = ({ search: searchPage, discover: discoverPage, saved: savedPage, downloads: downloadsPage, library: libraryPage, settings: settingsPage })[route]();
  document.title = `${routes[route][0]} · Filmovna`;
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
  document.querySelectorAll('[data-action="saved-filter"]').forEach(button => {
    button.querySelector('span').textContent = taste.preferences.filter(p => p.status === button.dataset.filter).length;
  });
}

async function syncState(renderPage = false) {
  if (!loggedIn || syncing) return;
  syncing = true;
  try {
    state = await api('/state'); lastSync = Date.now();
    if (renderPage) render(); else {
      navigation(); updateDisk();
      if (route === 'search') { $('[data-queue]').innerHTML = queuePanel(); $('#setup-notice').innerHTML = setupNotice(); $('#recent-library').innerHTML = recentLibrary(); }
      if (route === 'downloads') $('#jobs-content').innerHTML = jobsContent();
    }
    await syncSavedPreferences();
  } catch (err) { if (renderPage) toast(err.message, true); }
  finally { syncing = false; }
}
async function loadLibrary() {
  try { libraryMovies = (await api('/library')).movies; libraryLoaded = true; libraryError = ''; }
  catch (err) { libraryError = err.message; libraryLoaded = true; }
  if (route === 'library') { $('#library-content').innerHTML = libraryContent($('#library-query')?.value || ''); $('#library-count').textContent = `${libraryMovies.length.toLocaleString('cs-CZ')} filmových složek`; }
  if (route === 'search' && $('#recent-library')) $('#recent-library').innerHTML = recentLibrary();
}
async function performSearch(query, more = false, movie = null) {
  if (!more) discoverySelection = movie;
  if (/^https?:\/\//i.test(query)) { try { source = await api('/source', { method: 'POST', body: { url: query } }); openDownload(); } catch (err) { toast(err.message, true); } return; }
  if (query.trim().length < 2) { toast('Napiš alespoň 2 znaky.', true); return; }
  const run = ++searchRun;
  search = { ...search, query: query.trim(), busy: true, error: '', performed: true, ...(!more ? { results: [], page: 1, filter: 'all' } : {}) };
  if (route === 'search') $('#search-content').innerHTML = homeContent();
  try {
    const result = await api(`/search?q=${encodeURIComponent(search.query)}&page=${more ? search.page + 1 : 1}`);
    if (run !== searchRun) return;
    const all = more ? [...search.results, ...result.results] : result.results;
    search.results = [...new Map(all.map(r => [r.url, r])).values()]; search.page = result.page; search.hasMore = result.hasMore;
  } catch (err) { if (run === searchRun) search.error = err.message; }
  finally { if (run === searchRun) { search.busy = false; if (route === 'search') $('#search-content').innerHTML = homeContent(); } }
}
function showAuth(configured) {
  const dialog = $('#auth-dialog');
  dialog.innerHTML = `<div class="auth-brand"><img src="/icon.svg" width="30" height="30" alt="">Filmovna</div><h2 id="auth-title">${configured ? 'Zpátky ve tvém kině.' : 'Tvoje kino začíná tady.'}</h2><p class="auth-description">${configured ? 'Přihlas se heslem ke své Filmovně.' : 'Zvol si heslo pro přístup do aplikace. Účet Přehraj.to a Jellyfin připojíš v dalším kroku.'}</p><form id="auth-form"><label class="field"><span>${configured ? 'Heslo do Filmovny' : 'Nové heslo do Filmovny'}</span><input name="password" type="password" minlength="10" maxlength="200" autocomplete="${configured ? 'current-password' : 'new-password'}" placeholder="Alespoň 10 znaků" required autofocus></label>${configured ? '' : '<label class="field"><span>Heslo ještě jednou</span><input name="confirm" type="password" minlength="10" autocomplete="new-password" placeholder="Zopakuj heslo" required></label>'}<button type="submit" class="button primary">${configured ? 'Přihlásit se' : 'Vytvořit svůj prostor'} ${icon('arrow')}</button><p class="form-result" aria-live="polite"></p></form><p class="auth-foot">Přehraj.to → NAS → Jellyfin</p>`;
  if (!dialog.open) dialog.showModal();
}
function showDirectLink() {
  const dialog = $('#download-dialog');
  dialog.innerHTML = `<div class="dialog-heading"><div><h2 id="download-title">Vložit odkaz</h2><p>Máš už vybraný soubor? Pošli ho rovnou na NAS.</p></div><button class="icon-button" data-action="close-dialog" aria-label="Zavřít">${icon('close')}</button></div><form id="direct-form"><label class="field"><span>Odkaz na video z Přehraj.to</span><input name="url" type="url" placeholder="https://prehraj.to/nazev-videa/…" required autofocus></label><button class="button primary" type="submit">Vybrat film ${icon('arrow')}</button><p class="form-result" aria-live="polite"></p></form>`;
  dialog.showModal();
}
function titleGuess(value) { return String(value).replace(/\.(mkv|mp4|avi|mov)$/i, '').replace(/[._]/g, ' ').split(/\b(?:19\d{2}|20\d{2}|2160p|1080p|720p|BluRay|WEB[ ._-]?DL|WEBRip)\b/i)[0].trim(); }
async function openDownload() {
  if (!state.services.prehraj) { toast('Pro stahování nejdřív připoj svůj Premium účet v Nastavení.'); location.hash = 'settings'; return; }
  metadata = []; selectedMovie = null;
  const dialog = $('#download-dialog');
  dialog.innerHTML = `<div class="dialog-heading"><div><h2 id="download-title">Vybrat správný film</h2><p>Soubor: ${esc(source.title)}</p></div><button class="icon-button" data-action="close-dialog" aria-label="Zavřít">${icon('close')}</button></div>${state.services.tmdb ? `<form id="metadata-form" class="metadata-search"><input name="query" aria-label="Hledat film v TMDB" placeholder="Název filmu" value="${esc(titleGuess(source.title))}" required><button class="button" type="submit">Hledat v TMDB</button></form><div id="metadata-results">${loading('Hledám metadata…')}</div>` : '<p class="small muted">TMDB zatím není připojené. Údaje můžeš vyplnit ručně nebo <a class="text-link" href="#settings" data-action="close-dialog">připojit TMDB v Nastavení</a>.</p>'}<details id="manual-details" ${state.services.tmdb ? '' : 'open'}><summary>Vyplnit název, rok a TMDB ID ručně</summary><div class="field"><label for="manual-title">Název filmu</label><input id="manual-title" value="${esc(titleGuess(source.title))}" maxlength="120"></div><div class="field-grid"><div class="field"><label for="manual-year">Rok</label><input id="manual-year" type="number" min="1888" max="2100" placeholder="2024" value="${esc(source.title.match(/\b(19\d{2}|20\d{2})\b/)?.[1] || '')}"></div><div class="field"><label for="manual-id">TMDB ID</label><input id="manual-id" type="number" min="1" placeholder="ID z adresy filmu na TMDB"></div></div><p class="small muted">ID najdeš v adrese filmu na themoviedb.org/movie/ID. ${state.services.tmdb ? 'Údaje ještě ověříme přes TMDB.' : 'Před stažením zkontroluj, že patří ke správnému filmu.'}</p></details><div class="download-preview" id="download-preview"><p class="small faint">Vyber film pro náhled výsledné složky.</p></div><div class="form-actions"><button class="button primary" data-action="add-job">${icon('download')} Přidat do fronty</button><button class="button" data-action="close-dialog">Zrušit</button></div><p class="download-note">Rozlišení zjistíme z videa. Typ zdroje, například WEB-DL, přidáme jen tehdy, pokud ho uvádí název souboru.</p><p class="form-result" id="download-error" role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
  if (state.services.tmdb) await metadataSearch(titleGuess(source.title), discoverySelection?.tmdbId);
}
async function metadataSearch(query, id = null) {
  const target = $('#metadata-results'); if (!target) return;
  target.innerHTML = loading('Hledám metadata…');
  try {
    metadata = (await api(id ? '/metadata?id=' + id : '/metadata?q=' + encodeURIComponent(query))).movies; selectedMovie = id ? metadata[0] || null : null;
    if (!$('#metadata-results')) return;
    target.innerHTML = metadata.length ? `<div class="metadata-results">${metadata.slice(0, 15).map((m, i) => `<label class="metadata-option">${m.poster ? `<img src="${esc(m.poster)}" alt="" loading="lazy">` : ''}<span><span class="meta-title">${esc(m.title)}</span><span class="meta-sub">${m.year || 'Rok neuveden'} · TMDB ${m.tmdbId}${m.originalTitle && m.originalTitle !== m.title ? ' · ' + esc(m.originalTitle) : ''}</span></span><input type="radio" name="metadata-choice" value="${i}" ${!m.year ? 'disabled' : ''} aria-label="Vybrat ${esc(m.title)} (${m.year || 'bez roku'})"></label>`).join('')}</div>` : '<p class="small muted">Žádná shoda. Zkus původní název nebo vyplň údaje ručně.</p>';
    if (selectedMovie && target.querySelector('input[type=radio]')) target.querySelector('input[type=radio]').checked = true;
    updatePreview();
  } catch (err) { if (target.isConnected) target.innerHTML = `<p class="error-message">${esc(err.message)}</p>`; }
}
function manualMovie() { return { title: $('#manual-title')?.value.trim(), year: Number($('#manual-year')?.value), tmdbId: Number($('#manual-id')?.value) }; }
function chosenMovie() { return $('#manual-details')?.open ? manualMovie() : selectedMovie; }
function updatePreview() {
  const movie = chosenMovie(); const target = $('#download-preview'); if (!target) return;
  target.innerHTML = movie?.title && movie?.year && movie?.tmdbId ? `${fileTree(movie, source.quality?.match(/\d+p/)?.[0] || 'rozlišení', 'ext')}<p class="naming-caption">Kvalitu a příponu doplníme po kontrole souboru.</p>` : '<p class="small faint">Vyber film pro náhled výsledné složky.</p>';
}
async function addJob(button) {
  const movie = chosenMovie();
  if (!movie?.title || !Number.isInteger(movie.year) || movie.year < 1888 || movie.year > 2100 || !Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1) { $('#download-error').textContent = 'Vyber správný film nebo vyplň název, rok a TMDB ID.'; $('#download-error').classList.add('negative'); return; }
  button.disabled = true; $('#download-error').textContent = '';
  try {
    await api('/jobs', { method: 'POST', body: { source, movie } }); $('#download-dialog').close(); toast('Film je ve frontě. Server se postará o stažení.'); await syncState();
  } catch (err) { $('#download-error').textContent = err.message; $('#download-error').classList.add('negative'); }
  finally { button.disabled = false; }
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
    if (form.id === 'direct-form') { source = await api('/source', { method: 'POST', body: { url: data.url } }); $('#download-dialog').close(); await openDownload(); }
    if (form.id === 'prehraj-form' || form.id === 'token-form') {
      await api('/prehraj/login', { method: 'POST', body: data }); form.reset(); formMessage(form, 'Přihlašovací relace je uložená. Premium se ověří při stažení.'); await syncState();
      $('#prehraj-connection').innerHTML = connection(true, esc(state.services.prehrajEmail || 'Relace je uložená'));
    }
    if (form.id === 'tmdb-form') {
      if (data.token.trim()) await api('/config', { method: 'PATCH', body: { tmdbToken: data.token.trim() } });
      form.reset(); formMessage(form, 'Token je uložený. Připojení můžeš ověřit tlačítkem vedle.'); await syncState(); $('#tmdb-connection').innerHTML = connection(state.services.tmdb);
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
    if (action === 'taste-refresh') await loadTaste(true);
    if (action === 'taste-more') await loadTaste(false, taste.page < 5 ? taste.page + 1 : 1);
    if (action === 'taste-vote') await voteMovie(Number(button.dataset.id), button.dataset.status);
    if (action === 'taste-undo') await undoTaste();
    if (action === 'taste-remove') await removeTaste(Number(button.dataset.id));
    if (action === 'saved-filter') { savedFilter = button.dataset.filter; renderTaste(); }
    if (action === 'find-movie') await findMovie(Number(button.dataset.id));
    if (action === 'logout') { await api('/auth/logout', { method: 'POST' }); loggedIn = false; showAuth(true); }
    if (action === 'suggest') { $('#movie-query').value = button.dataset.query; await performSearch(button.dataset.query); }
    if (action === 'direct-link') showDirectLink();
    if (action === 'search-again') await performSearch(search.query);
    if (action === 'search-more') await performSearch(search.query, true);
    if (action === 'choose-source') { source = search.results.find(r => r.id === button.dataset.id); await openDownload(); }
    if (action === 'close-dialog') $('#download-dialog').close();
    if (action === 'add-job') await addJob(button);
    if (action === 'job-filter') { jobFilter = button.dataset.filter; $('#jobs-content').innerHTML = jobsContent(); }
    if (['cancel-job', 'retry-job', 'restart-job'].includes(action)) {
      button.disabled = true;
      await api(`/jobs/${button.dataset.id}/${action === 'cancel-job' ? 'cancel' : action === 'restart-job' ? 'restart' : 'retry'}`, { method: 'POST' }); await syncState();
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
    if (action === 'remove-tmdb') { await api('/config', { method: 'PATCH', body: { tmdbToken: '' } }); await syncState(true); }
  } catch (err) { toast(err.message, true); }
  finally { if (button.isConnected) button.disabled = false; }
});
document.addEventListener('change', event => {
  if (event.target.id === 'quality-filter') { search.filter = event.target.value; $('#search-content').innerHTML = homeContent(); }
  if (event.target.name === 'metadata-choice') { selectedMovie = metadata[Number(event.target.value)]; $('#manual-details').open = false; updatePreview(); }
});
document.addEventListener('input', event => {
  if (event.target.id === 'saved-query') { savedQuery = event.target.value; $('#saved-content').innerHTML = savedContent(); }
  if (event.target.id === 'library-query') $('#library-content').innerHTML = libraryContent(event.target.value);
  if (event.target.id.startsWith('manual-')) { selectedMovie = null; updatePreview(); }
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
document.addEventListener('click', e => { if (e.target.closest('[data-action="reload-app"]')) location.reload(); });
setInterval(() => { if (loggedIn && !document.hidden && Date.now() - lastSync > 2500) syncState(); }, 3000);
document.addEventListener('visibilitychange', () => { if (loggedIn && !document.hidden) { syncState(); loadLibrary(); loadTaste(); } });
