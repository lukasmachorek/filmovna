import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rankVersions, pickBest, bestRules, describeRules, describeVersion, RES } from '../server/versions.js';
import { inspectMedia, trackLanguage } from '../server/inspect.js';
import { episodeCodes, seasonQueries, EpisodeFinder, bestEpisodes } from '../server/tv.js';
import { episodeDestination } from '../server/naming.js';
import { Notifier, ntfyTopicUrl, telegramChat } from '../server/notify.js';
import { movieHash, chooseSubtitle, subtitlePath, Subtitles } from '../server/subtitles.js';
import { Watcher } from '../server/watch.js';
import { Store } from '../server/storage.js';
import { normalize } from '../server/versions.js';
import { createApp } from '../server/index.js';

const inception = { tmdbId: 27205, title: 'Počátek', englishTitle: 'Inception', originalTitle: 'Inception', altTitles: [], year: 2010, runtime: 148 };
let n = 0;
const item = (title, extra = {}) => ({ id: `id${++n}`, url: `https://prehraj.to/x/${String(n).padStart(10, 'a')}`, title, duration: '02:28:07', size: '8.84 GB', quality: '', sourceType: '', ...extra });
// Úklid až po zavření databáze a serveru, jinak Windows soubory nepustí.
async function tempDir(t, ...closers) { const dir = await fs.mkdtemp(join(tmpdir(), 'filmovna-feat-')); t.after(async () => { for (const close of closers) await close(); await fs.rm(dir, { recursive: true, force: true }); }); return dir; }

test('best version follows language, quality and size rules', () => {
  const ranked = rankVersions([
    item('Inception 2160p CZ dabing', { size: '40 GB' }),
    item('Pocatek CZ dabing 1080p', { size: '9 GB' }),
    item('Inception 1080p CZ titulky', { size: '12 GB' }),
    item('Inception 720p', { size: '4 GB' }),
  ], inception);
  assert.match(pickBest(ranked, { lang: 'dub', minRes: 3 }).title, /2160p CZ dabing/);
  assert.match(pickBest(ranked, { lang: 'dub', minRes: 3, maxGb: 20 }).title, /Pocatek CZ dabing 1080p/);
  assert.equal(pickBest(ranked, { lang: 'dub', minRes: 4, maxGb: 20 }), null);
  assert.match(pickBest(ranked.filter(v => !/dabing/.test(v.title)), { lang: 'sub', minRes: 3 }).title, /titulky/);
  assert.match(pickBest(ranked.filter(v => /720p/.test(v.title)), { lang: 'any', minRes: 2 }).title, /720p/);
  assert.equal(pickBest([{ ...ranked[0], res: RES.CAM }], { lang: 'any', minRes: 1 }), null, 'CAM never wins');
  assert.deepEqual(bestRules({ lang: 'x', minRes: 9, maxGb: -1 }), { lang: 'dub', minRes: 3, maxGb: null });
  assert.equal(describeRules({ lang: 'sub', minRes: 2, maxGb: 12.5 }), 'CZ dabing nebo titulky, od 720p, do 12,5 GB');
  assert.equal(describeVersion(ranked[0]), 'CZ dabing · 2160p · 40 GB');
});

test('file check compares the promised language, length and resolution with the real video', () => {
  const job = { source: { title: 'Pocatek CZ dabing 1080p' }, movie: { runtime: 148 } };
  const good = inspectMedia({ width: 1920, height: 800, resolution: '1080p', duration: 148 * 60, audio: [{ lang: 'cze' }, { lang: 'eng' }], subtitles: [] }, job);
  assert.equal(good.ok, true); assert.equal(good.czAudio, true);
  const fake = inspectMedia({ width: 1280, height: 534, resolution: '720p', duration: 70 * 60, audio: [{ lang: 'eng' }], subtitles: [] }, job);
  assert.equal(fake.ok, false); assert.equal(fake.warnings.length, 3);
  assert.match(fake.warnings.join(' '), /dabing.*angličtina/); assert.match(fake.warnings.join(' '), /70 min/); assert.match(fake.warnings.join(' '), /1080p.*720p/);
  const untagged = inspectMedia({ width: 1920, height: 1080, resolution: '1080p', duration: 148 * 60, audio: [{ lang: 'und' }], subtitles: [] }, job);
  assert.equal(untagged.ok, true); assert.match(untagged.notes[0], /není v souboru označený/);
  assert.equal(trackLanguage({ lang: '', title: 'CZ dabing' }), 'cs');
  assert.equal(trackLanguage({ lang: 'slk' }), 'sk');
});

test('episode codes and Jellyfin episode paths', () => {
  assert.deepEqual(episodeCodes(normalize('Dark.S01E03.1080p.CZ')), [{ season: 1, episode: 3 }]);
  assert.deepEqual(episodeCodes(normalize('Dark S02E01E02')), [{ season: 2, episode: 1 }, { season: 2, episode: 2 }]);
  assert.deepEqual(episodeCodes(normalize('Dark 1x05 CZ')), [{ season: 1, episode: 5 }]);
  assert.deepEqual(episodeCodes(normalize('Dark - 2. série 4. díl')), [{ season: 2, episode: 4 }]);
  assert.deepEqual(episodeCodes(normalize('Dark 1080p 5.1')), []);
  assert.deepEqual(seasonQueries({ title: 'Temnota', englishTitle: 'Dark', originalTitle: 'Dark' }, 1), ['Temnota S01', 'Dark S01']);
  const dest = episodeDestination('/shows', { title: 'Dark', year: 2017, tmdbId: 70523 }, { season: 1, episode: 3 }, '1080p WEB-DL', 'mkv');
  assert.match(dest.file.replace(/\\/g, '/'), /\/shows\/Dark \(2017\) \[tmdbid-70523\]\/Season 01\/Dark \(2017\) S01E03 - 1080p WEB-DL\.mkv$/);
  assert.throws(() => episodeDestination('/shows', { title: 'Dark', year: 2017, tmdbId: 1 }, { season: 1, episode: 0 }, '1080p', 'mkv'));
});

test('season search groups uploads by episode and fills gaps with single-episode queries', async () => {
  const pages = {
    'Temnota S01|1': { results: [item('Temnota S01E01 CZ dabing 1080p', { duration: '00:52:00', size: '2 GB' }), item('Temnota S01E01 CZ titulky', { duration: '00:52:00', size: '1.5 GB' }), item('Temnota S02E01 CZ', { duration: '00:52:00' }), item('Jiný seriál S01E02', { duration: '00:52:00' })], hasMore: false },
    'Dark S01|1': { results: [], hasMore: false },
    'Temnota S01E02|1': { results: [item('Temnota.S01E02.720p.CZ.dabing', { duration: '00:50:00', size: '900 MB' })], hasMore: false },
  };
  const asked = [];
  const versions = { page: async (q, p) => { asked.push(q); return pages[`${q}|${p}`] || { results: [], hasMore: false }; } };
  const tmdb = { show: async () => ({ tmdbId: 70523, title: 'Temnota', englishTitle: 'Dark', originalTitle: 'Dark', altTitles: [], year: 2017, runtime: 52 }), season: async () => ({ number: 1, name: 'Série 1', episodes: [{ season: 1, episode: 1, name: 'Tajemství', runtime: 52 }, { season: 1, episode: 2, name: 'Lži', runtime: 50 }, { season: 1, episode: 3, name: 'Minulost a současnost', runtime: 50, airDate: '2999-01-01' }] }) };
  const result = await new EpisodeFinder(versions, tmdb).find(70523, 1);
  assert.deepEqual(asked, ['Temnota S01', 'Dark S01', 'Temnota S01E02']);
  assert.equal(result.episodes[0].versions.length, 2);
  assert.match(result.episodes[0].versions[0].title, /dabing 1080p/);
  assert.equal(result.episodes[1].versions.length, 1);
  assert.equal(result.episodes[2].versions.length, 0);
  const best = bestEpisodes(result, { lang: 'dub', minRes: 3 });
  assert.equal(best[0].best, result.episodes[0].versions[0].id); assert.equal(best[1].best, null);
});

test('notifications go to ntfy as JSON (Czech-safe) or to Telegram, without failing the job', async t => {
  const closers = []; const dir = await tempDir(t, ...[async () => { for (const c of closers) await c(); }]); const store = new Store(dir); closers.push(() => store.close());
  const calls = []; const fetcher = async (url, options) => { calls.push({ url: String(url), options }); return new Response('{}', { status: 200 }); };
  const notifier = new Notifier(store, fetcher);
  assert.deepEqual(await notifier.send('done', { title: 'x', message: 'y' }), { sent: false });
  store.set('config', { notify: { kind: 'ntfy', ntfyUrl: ntfyTopicUrl('https://ntfy.example.cz/moje-filmovna'), events: { done: true, failed: false } } });
  store.setSecret('ntfyToken', 'tk_test');
  assert.equal((await notifier.send('done', { title: 'Staženo: Počátek', message: 'Hotovo' })).sent, true);
  assert.equal(calls[0].url, 'https://ntfy.example.cz/');
  assert.deepEqual(JSON.parse(calls[0].options.body).topic, 'moje-filmovna');
  assert.equal(JSON.parse(calls[0].options.body).title, 'Staženo: Počátek');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer tk_test');
  assert.equal((await notifier.send('failed', { title: 'x', message: 'y' })).sent, false, 'disabled event');
  store.set('config', { notify: { kind: 'telegram', telegramChat: telegramChat('123456'), events: {} } }); store.setSecret('telegramToken', '1:abc');
  await notifier.send('found', { title: 'Našel jsem', message: 'CZ dabing' });
  assert.equal(calls[1].url, 'https://api.telegram.org/bot1:abc/sendMessage'); assert.equal(JSON.parse(calls[1].options.body).chat_id, '123456');
  const failing = new Notifier(store, async () => new Response('', { status: 401 }));
  assert.equal((await failing.send('done', { title: 'a', message: 'b' })).sent, false);
  await assert.rejects(failing.send('test', { title: 'a', message: 'b' }), /Telegram odmítl/);
  assert.throws(() => ntfyTopicUrl('https://ntfy.sh/'), /tématu/); assert.throws(() => telegramChat('abc'));
});

test('subtitles: hash, choice and file placed next to the video', async t => {
  const closers = []; const dir = await tempDir(t, async () => { for (const c of closers) await c(); }); const file = join(dir, 'Film (2010) [tmdbid-1] - 1080p.mkv');
  await fs.writeFile(file, Buffer.alloc(200000, 1));
  assert.equal(await movieHash(file), (200000n + 2n * (65536n / 8n) * 0x0101010101010101n & ((1n << 64n) - 1n)).toString(16).padStart(16, '0'));
  assert.equal(subtitlePath(file, 'cs'), join(dir, 'Film (2010) [tmdbid-1] - 1080p.cs.srt'));
  const pick = chooseSubtitle([{ attributes: { download_count: 900, files: [{ file_id: 1 }] } }, { attributes: { download_count: 5, moviehash_match: true, files: [{ file_id: 2 }] } }]);
  assert.equal(pick.fileId, 2); assert.equal(pick.hashMatch, true);
  const store = new Store(join(dir, 'data')); closers.push(() => store.close());
  store.setSecret('osApiKey', 'key'); const urls = [];
  const subs = new Subtitles(store, async (url, options) => {
    urls.push(String(url));
    if (String(url).includes('/subtitles?')) return Response.json({ data: [{ attributes: { language: 'cs', download_count: 3, release: 'Film.2010', files: [{ file_id: 7 }] } }] });
    if (String(url).endsWith('/download')) { assert.equal(JSON.parse(options.body).file_id, 7); return Response.json({ link: 'https://dl.opensubtitles.example/7.srt' }); }
    return new Response('1\n00:00:01,000 --> 00:00:02,000\nAhoj\n');
  });
  const result = await subs.fetchFor({ output: file, movie: { tmdbId: 27205 } });
  assert.equal(result.lang, 'cs'); assert.match(await fs.readFile(result.path, 'utf8'), /Ahoj/);
  const query = new URL(urls[0]).searchParams; assert.deepEqual([...query.keys()], ['languages', 'moviehash', 'tmdb_id', 'type']);
  assert.equal((await subs.fetchFor({ output: file, movie: { tmdbId: 27205 } })).existing, true, 'never overwrites');
});

test('watcher waits, then queues the first version that meets the rules and notifies', async t => {
  const closers = []; const dir = await tempDir(t, ...[async () => { for (const c of closers) await c(); }]); const store = new Store(dir); closers.push(() => store.close());
  let results = rankVersions([item('Inception 720p CZ titulky', { size: '3 GB' })], inception);
  const versions = { find: async () => ({ movie: inception, results }) };
  const queued = [], sent = [];
  const watcher = new Watcher({ store, versions, enqueue: async input => { queued.push(input); return { id: 'job-1' }; }, notifier: { send: async (e, m) => sent.push([e, m.title]) } });
  watcher.add(inception, true);
  let watch = await watcher.check(27205);
  assert.equal(watch.status, 'waiting'); assert.match(watch.message, /Nejblíž je CZ titulky/); assert.ok(Date.parse(watch.nextCheck) > Date.now() + 11 * 3600000);
  results = rankVersions([item('Pocatek CZ dabing 1080p', { size: '9 GB' })], inception);
  watch = await watcher.check(27205);
  assert.equal(watch.status, 'queued'); assert.equal(watch.jobId, 'job-1'); assert.equal(queued[0].movie.tmdbId, 27205);
  assert.deepEqual(sent, [['found', 'Stahuji: Počátek (2010)']]);
  await watcher.tick(); assert.equal(queued.length, 1, 'queued watches are not checked again');
});

test('API: one-click best version, watches and episode jobs', { timeout: 20000 }, async t => {
  const closers = []; const dir = await tempDir(t, async () => { for (const c of closers) await c(); }); const movies = join(dir, 'movies'); const shows = join(dir, 'shows');
  await fs.mkdir(movies); await fs.mkdir(shows); await fs.mkdir(join(movies, 'Počátek (2010) [tmdbid-27205]'));
  await fs.writeFile(join(movies, 'Počátek (2010) [tmdbid-27205]', 'Počátek (2010) [tmdbid-27205] - 1080p WEB-DL.mkv'), '');
  const ranked = rankVersions([item('Pocatek CZ dabing 1080p', { size: '9 GB' }), item('Inception 720p')], inception);
  const app = await createApp({ dataDir: join(dir, 'data'), moviesDir: movies, showsDir: shows, worker: false, integrations: false, versionFinder: { find: async () => ({ movie: inception, queries: [], scanned: 2, files: 2, results: ranked, warnings: [] }), page: async () => ({ results: [], hasMore: false }) } });
  app.prehraj.hasSession = () => true; app.worker.tick = () => {};
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${app.server.address().port}`;
  closers.push(async () => { app.server.closeAllConnections(); await app.close(); });
  let response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-filmovna': '1' }, body: JSON.stringify({ password: 'a-safe-test-password' }) });
  const headers = { cookie: response.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json', 'x-filmovna': '1' };
  const call = async (path, method = 'GET', data) => { const r = await fetch(base + path, { method, headers, ...(data ? { body: JSON.stringify(data) } : {}) }); return { status: r.status, data: await r.json() }; };
  let r = await call('/api/versions?id=27205'); assert.equal(r.data.best, ranked[0].id); assert.equal(r.data.bestLabel, 'CZ dabing · 1080p · 9 GB');
  r = await call('/api/best', 'POST', { tmdbId: 27205 }); assert.equal(r.status, 201); assert.equal(r.data.job.source.url, ranked[0].url); assert.equal(r.data.job.movie.title, 'Počátek');
  await call('/api/config', 'PATCH', { best: { lang: 'dub', minRes: 4 } });
  r = await call('/api/best', 'POST', { tmdbId: 27205 }); assert.equal(r.status, 404); assert.match(r.data.error, /od 2160p/);
  r = await call('/api/library'); assert.equal(r.data.movies[0].tmdbId, 27205); assert.equal(r.data.movies[0].files[0].quality, '1080p WEB-DL'); assert.equal(r.data.showsAvailable, true);
  r = await call('/api/jobs', 'POST', { source: { url: 'https://prehraj.to/dark-s01e03/abcdef1234', title: 'Dark S01E03 CZ' }, show: { title: 'Dark', year: 2017, tmdbId: 70523 }, episode: { season: 1, episode: 3, name: 'Minulost', runtime: 50 } });
  assert.equal(r.status, 201); assert.equal(r.data.kind, 'episode'); assert.equal(r.data.movie.title, 'Dark S01E03');
  r = await call('/api/config', 'PATCH', { notify: { kind: 'ntfy', ntfyUrl: 'https://ntfy.sh/filmovna-test' }, ntfyToken: 'tk_secret_do_not_leak', osApiKey: 'os_secret_do_not_leak', subtitles: { auto: true, langs: 'cs,sk' } }); assert.equal(r.status, 200);
  const state = await fetch(base + '/api/state', { headers }).then(x => x.text());
  assert.ok(!state.includes('do_not_leak')); const parsed = JSON.parse(state);
  assert.equal(parsed.config.notify.ntfyUrl, 'https://ntfy.sh/filmovna-test'); assert.equal(parsed.services.subtitles, true); assert.equal(parsed.config.subtitles.langs, 'cs,sk');
  r = await call('/api/config', 'PATCH', { notify: { kind: 'ntfy', ntfyUrl: 'ftp://x/y' } }); assert.equal(r.status, 400);
  r = await call('/api/watches/27205', 'DELETE'); assert.equal(r.status, 404);
});

test('API: failed or cancelled job can be removed with its partial file, Opakovat restarts when resume is impossible', { timeout: 20000 }, async t => {
  const closers = []; const dir = await tempDir(t, async () => { for (const c of closers) await c(); }); const movies = join(dir, 'movies'); const data = join(dir, 'data');
  await fs.mkdir(movies);
  const app = await createApp({ dataDir: data, moviesDir: movies, worker: false, integrations: false });
  app.worker.tick = () => {};
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${app.server.address().port}`;
  closers.push(async () => { app.server.closeAllConnections(); await app.close(); });
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-filmovna': '1' }, body: JSON.stringify({ password: 'a-safe-test-password' }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json', 'x-filmovna': '1' };
  const call = async (path, method = 'GET') => { const r = await fetch(base + path, { method, headers }); return { status: r.status, data: await r.json() }; };
  const job = (id, status, extra = {}) => app.store.saveJob({ id, status, source: { title: 'Želvy Ninja', url: `https://prehraj.to/zelvy/${id.slice(0, 10)}` }, movie: { title: 'Želvy Ninja', year: 2014, tmdbId: 98566 }, bytes: 3, total: 9, attempts: 1, ...extra });
  const part = id => join(data, 'downloads', id + '.part');
  await fs.mkdir(join(data, 'downloads'), { recursive: true });
  const failed = job('11111111-1111-4111-8111-111111111111', 'failed'); const cancelled = job('22222222-2222-4222-8222-222222222222', 'cancelled');
  const queued = job('33333333-3333-4333-8333-333333333333', 'queued');
  await fs.writeFile(part(failed.id), 'abc');
  let r = await call(`/api/jobs/${failed.id}`, 'DELETE'); assert.equal(r.status, 200);
  assert.equal(app.store.job(failed.id), null); await assert.rejects(fs.stat(part(failed.id)), { code: 'ENOENT' });
  r = await call(`/api/jobs/${cancelled.id}`, 'DELETE'); assert.equal(r.status, 200); assert.equal(app.store.job(cancelled.id), null);
  r = await call(`/api/jobs/${queued.id}`, 'DELETE'); assert.equal(r.status, 400); assert.ok(app.store.job(queued.id));
  r = await call('/api/jobs/44444444-4444-4444-8444-444444444444', 'DELETE'); assert.equal(r.status, 404);
  // Plain Opakovat keeps the partial file, but after a "cannot resume" error it starts again from zero.
  const resumable = job('55555555-5555-4555-8555-555555555555', 'failed'); await fs.writeFile(part(resumable.id), 'abc');
  r = await call(`/api/jobs/${resumable.id}/retry`, 'POST'); assert.equal(r.status, 200);
  assert.equal(app.store.job(resumable.id).bytes, 3); assert.ok(await fs.stat(part(resumable.id)));
  const broken = job('66666666-6666-4666-8666-666666666666', 'failed', { restart: true, etag: '"old"' }); await fs.writeFile(part(broken.id), 'abc');
  r = await call(`/api/jobs/${broken.id}/retry`, 'POST'); assert.equal(r.status, 200);
  const after = app.store.job(broken.id); assert.equal(after.status, 'queued'); assert.equal(after.bytes, 0); assert.equal(after.etag, null); assert.equal(after.restart, false);
  await assert.rejects(fs.stat(part(broken.id)), { code: 'ENOENT' });
});
