import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Store } from '../server/storage.js';
import { movieBase, destination, resolution, sourceType, safeName } from '../server/naming.js';
import { allowedCdn, videoUrl, parseSearch, parseDownload, Prehraj, jellyfinHeaders, refreshJellyfin } from '../server/providers.js';
import { Worker, importMovie, actualExtension, fetchMedia } from '../server/worker.js';
import { createApp } from '../server/index.js';

const movie = { title: 'Big Buck Bunny', year: 2008, tmdbId: 10378 };
const media = { resolution: '1080p', extension: 'mp4', formats: 'mov,mp4,m4a,3gp,3g2,mj2' };
async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'filmovna-test-'));
  const data = join(root, 'data'); const movies = join(root, 'movies');
  await fs.mkdir(data); await fs.mkdir(movies);
  const result = { root, data, movies };
  t.after(async () => { await result.close?.(); await fs.rm(root, { recursive: true, force: true }); });
  return result;
}
function makeJob() { return { id: randomUUID(), status: 'queued', source: { title: 'Big Buck Bunny (2008) 1080p WEB-DL', url: 'https://prehraj.to/big-buck-bunny/596a585a36979' }, movie, bytes: 0, total: 0, attempts: 0 }; }
test('Jellyfin names include the same exact prefix, year, TMDB ID and quality', () => {
  assert.equal(movieBase(movie), 'Big Buck Bunny (2008) [tmdbid-10378]');
  const target = destination('/movies', movie, '1080p WEB-DL', 'mp4');
  assert.ok(target.file.endsWith('Big Buck Bunny (2008) [tmdbid-10378] - 1080p WEB-DL.mp4'));
});
test('unsafe filename characters and traversal cannot create directories outside the library', () => {
  assert.equal(safeName('A: Film / A? *'), 'A Film A');
  assert.throws(() => movieBase({ ...movie, title: '..' }));
  assert.throws(() => movieBase({ ...movie, tmdbId: NaN }));
  assert.throws(() => movieBase({ ...movie, year: 0 }));
  assert.throws(() => destination('/movies', movie, '../../data', 'mp4'));
});
test('cinematic crop uses dimensions for 1080p and does not invent source types', () => {
  assert.equal(resolution(1920, 800), '1080p');
  assert.equal(resolution(3840, 1600), '2160p');
  assert.equal(sourceType('Movie.1080p.WEB-DL.CZ'), 'WEB-DL');
  assert.equal(sourceType('Movie_1080p_WEB_DL_CZ'), 'WEB-DL');
  assert.equal(sourceType('Movie FullHD'), '');
  assert.equal(actualExtension('mov', media), 'mov');
  assert.equal(actualExtension('mkv', media), 'mp4');
});
test('only actual Prehraj video pages and trusted CDN domains are accepted', () => {
  assert.equal(videoUrl('/big-buck-bunny/596a585a36979?do=download'), 'https://prehraj.to/big-buck-bunny/596a585a36979');
  for (const url of ['http://127.0.0.1/test/596a585a36979', 'https://evil.test/test/596a585a36979', 'https://prehraj.to/hledej/foo']) assert.throws(() => videoUrl(url));
  for (const url of ['http://cdn.premiumcdn.net/file.mp4', 'https://premiumcdn.net.evil.test/file', 'https://127.0.0.1/file', 'https://user:secret@cdn.premiumcdn.net/file']) assert.throws(() => allowedCdn(url));
  assert.ok(allowedCdn('https://s1.premiumcdn.net/video.mp4').includes('premiumcdn.net'));
});
test('search parser extracts actual fields and deduplicates result cards', () => {
  const card = '<a class="video video--link" href="/bunny/596a585a36979" title="Big_Buck_Bunny_1080p"><h3 class="video__title">Big_Buck_Bunny_1080p</h3><picture><img src="https://thumb.prehrajto.cz/bunny.jpg"></picture><div class="video__tag--size">885 MB</div><div class="video__tag--time">00:09:56</div></a>';
  const results = parseSearch(card + card + '<a href="/profil/settings">Settings</a>');
  assert.equal(results.length, 1); assert.equal(results[0].quality, '1080p'); assert.equal(results[0].duration, '00:09:56'); assert.equal(results[0].size, '885 MB');
});
test('download parser accepts a real CDN redirect and rejects non-media links', () => {
  assert.equal(parseDownload('<a href="https://s1.premiumcdn.net/file.mkv?a=1&amp;b=2">Stáhnout</a>'), 'https://s1.premiumcdn.net/file.mkv?a=1&b=2');
  assert.equal(parseDownload('', 'https://s1.premiumcdn.net/file.mkv'), 'https://s1.premiumcdn.net/file.mkv');
  assert.throws(() => parseDownload('<a href="https://evil.test/file.mkv">Stáhnout</a>'));
});
test('redirect validation never sends a media request to an arbitrary server', async () => {
  let calls = 0;
  await assert.rejects(fetchMedia('https://s1.premiumcdn.net/file', {}, async () => { calls++; return new Response('', { status: 302, headers: { location: 'http://127.0.0.1/admin' } }); }));
  assert.equal(calls, 1);
});
test('Jellyfin authentication uses the current MediaBrowser scheme and escapes the token', () => {
  const headers = jellyfinHeaders('key"with spaces');
  assert.match(headers.Authorization, /^MediaBrowser /);
  assert.match(headers.Authorization, /Token="key%22with%20spaces"/);
  assert.equal(headers['X-Emby-Token'], undefined);
});
test('library refresh sends modern authentication and reports an HTTP rejection accurately', async t => {
  const f = await fixture(t); const store = new Store(f.data);
  store.set('config', { jellyfinUrl: 'http://127.0.0.1:8096/jellyfin' }); store.setSecret('jellyfinKey', 'test-api-key');
  let request;
  const result = await refreshJellyfin(store, async (url, options) => { request = { url, options }; return new Response(null, { status: 204 }); });
  assert.equal(result.refreshed, true); assert.equal(request.url.pathname, '/jellyfin/Library/Refresh');
  assert.equal(request.url.search, ''); assert.match(request.options.headers.Authorization, /Token="test-api-key"/); assert.equal(request.options.method, 'POST');
  const rejected = await refreshJellyfin(store, async () => new Response(null, { status: 401 }));
  assert.equal(rejected.refreshed, false); assert.match(rejected.message, /HTTP 401/); assert.ok(!rejected.message.includes('test-api-key')); store.close();
});
test('secrets are encrypted on disk and decrypt after reopening the database', async t => {
  const f = await fixture(t); let store = new Store(f.data);
  const secret = 'sensitive-token-that-must-not-leak';
  store.setSecret('tmdbToken', secret); assert.equal(store.secret('tmdbToken'), secret);
  assert.ok(!store.get('tmdbToken').includes(secret)); store.close();
  const db = await fs.readFile(join(f.data, 'filmovna.sqlite')); assert.ok(!db.includes(Buffer.from(secret)));
  store = new Store(f.data); assert.equal(store.secret('tmdbToken'), secret); store.close();
});
test('expired saved login cookies do not report a connected session', async t => {
  const f = await fixture(t); const store = new Store(f.data); const provider = new Prehraj(store);
  assert.equal(provider.hasSession(), false); provider.setToken('test-token-123456789'); assert.equal(provider.hasSession(), true);
  provider.logout(); assert.equal(provider.hasSession(), false); store.close();
});
test('atomic import preserves existing files and supports multiple qualities', async t => {
  const f = await fixture(t); const part = join(f.data, 'test.part'); await fs.writeFile(part, 'video-data');
  const job = makeJob(); job.originalExtension = 'mp4';
  const output = await importMovie(f.movies, part, job, media);
  assert.equal(await fs.readFile(output.path, 'utf8'), 'video-data');
  await fs.unlink(output.staging);
  await assert.rejects(importMovie(f.movies, part, { ...job, id: randomUUID() }, media), /nebyl přepsán/);
  assert.equal(await fs.readFile(output.path, 'utf8'), 'video-data');
  const other = await importMovie(f.movies, part, { ...job, id: randomUUID() }, { ...media, resolution: '720p' });
  assert.equal(output.folder, other.folder); assert.notEqual(output.path, other.path);
});
test('import can recover a stop after publication using its own staging inode', async t => {
  const f = await fixture(t); const part = join(f.data, 'test.part'); await fs.writeFile(part, 'video-data');
  const job = makeJob(); const first = await importMovie(f.movies, part, job, media);
  const recovered = await importMovie(f.movies, part, job, media); assert.equal(recovered.path, first.path);
});
test('queue completes download, verified naming and publication with a deterministic upstream', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = makeJob(); store.saveJob(job);
  await fs.mkdir(join(f.data, 'downloads'));
  const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => media, fetchMedia: async () => new Response(Buffer.from('video-fixture'), { headers: { 'content-length': '13', 'content-type': 'video/mp4', etag: '"fixture"' } }) });
  await worker.process(job);
  const final = store.job(job.id); assert.equal(final.status, 'done'); assert.equal(final.quality, '1080p WEB-DL');
  assert.equal(await fs.readFile(final.output, 'utf8'), 'video-fixture'); assert.equal(final.bytes, 13);
  assert.equal(final.refreshed, false); store.close();
});
test('a resumed download is appended only when the server confirms the exact range', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = { ...makeJob(), etag: '"fixture"', total: 6 };
  store.saveJob(job); await fs.mkdir(join(f.data, 'downloads')); await fs.writeFile(join(f.data, 'downloads', job.id + '.part'), 'abc');
  let requested;
  const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => media, fetchMedia: async (_, options) => { requested = options.headers; return new Response('def', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 3-5/6', 'content-length': '3', etag: '"fixture"' } }); } });
  await worker.process(job); const result = store.job(job.id);
  assert.equal(requested.Range, 'bytes=3-'); assert.equal(requested['If-Range'], '"fixture"'); assert.equal(result.status, 'done'); assert.equal(await fs.readFile(result.output, 'utf8'), 'abcdef'); store.close();
});
test('server ignoring Range causes a clean restart instead of corrupt append', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = { ...makeJob(), etag: '"fixture"' }; store.saveJob(job);
  await fs.mkdir(join(f.data, 'downloads')); await fs.writeFile(join(f.data, 'downloads', job.id + '.part'), 'old-');
  const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => media, fetchMedia: async () => new Response('new-data', { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': '8' } }) });
  await worker.process(job); const result = store.job(job.id); assert.equal(result.status, 'done'); assert.equal(await fs.readFile(result.output, 'utf8'), 'new-data'); store.close();
});
test('wrong Content-Range is rejected without publication', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = { ...makeJob(), etag: '"fixture"', total: 6 }; store.saveJob(job);
  await fs.mkdir(join(f.data, 'downloads')); await fs.writeFile(join(f.data, 'downloads', job.id + '.part'), 'abc');
  const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => media, fetchMedia: async () => new Response('def', { status: 206, headers: { 'content-range': 'bytes 2-4/6' } }) });
  await worker.process(job); assert.equal(store.job(job.id).status, 'failed'); assert.equal((await fs.readdir(f.movies)).length, 0); store.close();
});
test('an incomplete or HTML download never reaches the Jellyfin library', async t => {
  const f = await fixture(t); const store = new Store(f.data); await fs.mkdir(join(f.data, 'downloads'));
  for (const response of [new Response('short', { headers: { 'content-length': '100' } }), new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } })]) {
    const job = makeJob(); store.saveJob(job);
    const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => { throw new Error('Should not probe'); }, fetchMedia: async () => response });
    await worker.process(job); assert.equal(store.job(job.id).status, 'failed');
  }
  assert.equal((await fs.readdir(f.movies)).length, 0); store.close();
});
test('restart restores interrupted jobs, while a paused queue stays paused', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = { ...makeJob(), status: 'downloading' }; store.saveJob(job); store.set('paused', true);
  const worker = new Worker(store, {}, f.data, f.movies); await worker.start();
  assert.equal(store.job(job.id).status, 'queued'); assert.equal(worker.runningId, null); await worker.stop(); store.close();
});
test('restart after publication verifies checksum and finishes without downloading again', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = makeJob();
  await fs.mkdir(join(f.data, 'downloads')); const part = join(f.data, 'downloads', job.id + '.part'); await fs.writeFile(part, 'verified-video');
  let intent; const output = await importMovie(f.movies, part, job, media, value => { intent = value; });
  await fs.unlink(output.staging); store.saveJob({ ...job, status: 'queued', media, publishIntent: intent });
  const worker = new Worker(store, { resolve: async () => { throw new Error('Must not download'); } }, f.data, f.movies);
  await worker.process(store.job(job.id)); assert.equal(store.job(job.id).status, 'done'); assert.equal(store.job(job.id).output, output.path); assert.equal(await fs.readFile(output.path, 'utf8'), 'verified-video'); store.close();
});
test('a changed ETag on a resumed range cannot publish a mixed file', async t => {
  const f = await fixture(t); const store = new Store(f.data); const job = { ...makeJob(), etag: '"old"', total: 6 }; store.saveJob(job);
  await fs.mkdir(join(f.data, 'downloads')); await fs.writeFile(join(f.data, 'downloads', job.id + '.part'), 'abc');
  const worker = new Worker(store, { resolve: async () => 'https://s1.premiumcdn.net/bunny.mp4' }, f.data, f.movies, { probe: async () => media, fetchMedia: async () => new Response('def', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 3-5/6', etag: '"new"' } }) });
  await worker.process(job); assert.equal(store.job(job.id).status, 'failed'); assert.equal(store.job(job.id).restart, true); assert.match(store.job(job.id).message, /Opakovat stáhne film znovu od začátku/); assert.equal((await fs.readdir(f.movies)).length, 0); store.close();
});
test('HTTP API enforces authentication, origin and CSRF and never returns stored secrets', { timeout: 15000 }, async t => {
  const f = await fixture(t); const app = await createApp({ dataDir: f.data, moviesDir: f.movies, worker: false });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${app.server.address().port}`;
  f.close = async () => { app.server.closeAllConnections(); await app.close(); };
  assert.equal((await fetch(base + '/api/state')).status, 401);
  let response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'a-safe-test-password' }) }); assert.equal(response.status, 403);
  response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-filmovna': '1', origin: 'https://evil.test' }, body: JSON.stringify({ password: 'a-safe-test-password' }) }); assert.equal(response.status, 403);
  response = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-filmovna': '1' }, body: JSON.stringify({ password: 'a-safe-test-password' }) }); assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie').split(';')[0]; const headers = { cookie, 'content-type': 'application/json', 'x-filmovna': '1' };
  assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  response = await fetch(base + '/api/config', { method: 'PATCH', headers, body: JSON.stringify({ tmdbToken: 'tmdb-do-not-leak', jellyfinKey: 'jellyfin-do-not-leak', jellyfinUrl: 'http://192.168.1.2:8096' }) }); assert.equal(response.status, 200);
  response = await fetch(base + '/api/state', { headers }); const text = await response.text(); assert.ok(!text.includes('tmdb-do-not-leak')); assert.ok(!text.includes('jellyfin-do-not-leak')); assert.equal(JSON.parse(text).services.tmdb, true);
  response = await fetch(base + '/api/source', { method: 'POST', headers, body: JSON.stringify({ url: 'http://127.0.0.1/admin' }) }); assert.equal(response.status, 400);
  response = await fetch(base + '/api/auth/logout', { method: 'POST', headers }); assert.equal(response.status, 200);
  assert.equal((await fetch(base + '/api/state', { headers })).status, 401);
});
