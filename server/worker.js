import { promises as fs, constants, createReadStream } from 'node:fs';
import { join, extname, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { destination, episodeDestination, resolution, sourceType } from './naming.js';
import { inspectMedia } from './inspect.js';
import { allowedCdn, refreshJellyfin } from './providers.js';
import { mediaChunks } from './transfer.js';

const runFile = promisify(execFile);
const ACTIVE = ['resolving', 'downloading', 'verifying', 'importing'];
async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function publishNoReplace(staging, target) {
  try { await fs.link(staging, target); }
  catch (err) {
    if (process.platform !== 'linux' || !['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(err.code)) throw err;
    try { await runFile('python3', [fileURLToPath(new URL('./publish.py', import.meta.url)), staging, target], { timeout: 15000, maxBuffer: 4096 }); }
    catch (error) {
      let code; try { code = JSON.parse(error.stdout).code; } catch { code = error.code; }
      const failure = new Error(code === 'EEXIST' ? 'Tato verze filmu už existuje. Soubor nebyl přepsán.' : 'Disk nepodporuje bezpečné atomické uložení. Pracovní soubor zůstal zachovaný.');
      failure.code = code; throw failure;
    }
  }
}
export async function fetchMedia(url, options = {}, fetcher = fetch) {
  let current = allowedCdn(url);
  for (let i = 0; i < 6; i++) {
    const response = await fetcher(current, { ...options, redirect: 'manual' });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('Server vrátil neplatné přesměrování.');
      current = allowedCdn(new URL(location, current).href); continue;
    }
    return response;
  }
  throw new Error('Příliš mnoho přesměrování stahování.');
}
export async function probe(file) {
  let stdout;
  try { ({ stdout } = await runFile(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { timeout: 120000, maxBuffer: 4 * 1024 * 1024, windowsHide: true })); }
  catch (err) { throw new Error(err.code === 'ENOENT' ? 'Chybí ffprobe. Použij Docker obraz nebo nainstaluj FFmpeg.' : 'Soubor neprošel kontrolou videa. Zkontroluj zdroj a stáhni ho znovu.'); }
  const result = JSON.parse(stdout);
  const video = result.streams?.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!video?.width || !video?.height || !(Number(result.format?.duration) > 0)) throw new Error('Stažený soubor není platné video.');
  const format = result.format.format_name || '';
  const extension = format.includes('matroska') ? 'mkv' : format.includes('webm') ? 'webm' : format.includes('mp4') ? 'mp4' : format.includes('avi') ? 'avi' : format.includes('mpegts') ? 'ts' : format.includes('mpeg') ? 'mpg' : null;
  if (!extension) throw new Error('Formát staženého videa není podporovaný.');
  const tracks = type => (result.streams || []).filter(s => s.codec_type === type).map(s => ({ lang: String(s.tags?.language || '').slice(0, 12), title: String(s.tags?.title || '').slice(0, 80), codec: s.codec_name || '', channels: Number(s.channels) || 0 }));
  return { resolution: resolution(video.width, video.height), extension, width: video.width, height: video.height, duration: Number(result.format.duration), codec: video.codec_name, formats: format, audio: tracks('audio'), subtitles: tracks('subtitle') };
}
export function actualExtension(original, media) {
  const ext = String(original || '').toLowerCase();
  if (['mkv', 'webm'].includes(ext) && /matroska|webm/.test(media.formats)) return ext;
  if (['mp4', 'mov', 'm4v'].includes(ext) && /mp4|mov/.test(media.formats)) return ext;
  if (['avi', 'ts', 'mpg'].includes(ext) && ext === media.extension) return ext;
  return media.extension;
}
export async function checkSpace(root, bytes = 0) {
  const space = await fs.statfs(root);
  const free = space.bavail * space.bsize;
  if (free < bytes + 256 * 1024 * 1024) throw new Error('Na disku není dost volného místa. Uvolni místo a opakuj úlohu.');
  return free;
}
// Film do složky filmů, díl seriálu do Seriál/Season 01.
export function target(root, job, quality, extension) {
  return job.kind === 'episode' ? episodeDestination(root, job.show, job.episode, quality, extension) : destination(root, job.movie, quality, extension);
}
export async function importMovie(root, part, job, media, persistIntent = () => {}) {
  const quality = [media.resolution, sourceType(job.source.title)].filter(Boolean).join(' ');
  const dest = target(root, job, quality, actualExtension(job.originalExtension, media));
  await fs.mkdir(dest.folder, { recursive: true });
  const folderStat = await fs.lstat(dest.folder);
  if (folderStat.isSymbolicLink() || !folderStat.isDirectory()) throw new Error('Cílová složka musí být skutečný adresář.');
  const staging = join(dest.folder, `.filmovna-${job.id}.ready`);
  const partStat = await fs.stat(part);
  const intent = { path: dest.file, bytes: partStat.size, hash: job.contentHash || await fileHash(part), quality, extension: actualExtension(job.originalExtension, media) };
  await persistIntent(intent);
  let existing;
  try { existing = await fs.lstat(dest.file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (existing) {
    // If the process stopped after linking, our private staging inode proves ownership.
    const staged = await fs.lstat(staging).catch(() => null);
    if (!staged || existing.isSymbolicLink() || staged.ino !== existing.ino || staged.dev !== existing.dev || existing.size !== partStat.size) throw new Error('Tento film ve stejné kvalitě už existuje. Soubor nebyl přepsán.');
  } else {
    // Staging is on the destination filesystem, so publication is atomic across mounts.
    await checkSpace(root, partStat.size);
    await fs.unlink(staging).catch(e => { if (e.code !== 'ENOENT') throw e; });
    await fs.copyFile(part, staging, constants.COPYFILE_EXCL);
    const handle = await fs.open(staging, 'r+');
    try { await handle.sync(); } finally { await handle.close(); }
    try { await publishNoReplace(staging, dest.file); }
    catch (e) { if (e.code === 'EEXIST') throw new Error('Tato verze filmu už existuje. Soubor nebyl přepsán.'); throw e; }
  }
  return { path: dest.file, folder: dest.base, quality, staging };
}

// Chyby, po kterých rozpracovaný soubor nejde navázat: Opakovat pak stáhne film od začátku.
const fromStart = message => Object.assign(new Error(`${message} Opakovat stáhne film znovu od začátku.`), { restart: true });

export class Worker {
  constructor(store, prehraj, dataDir, moviesDir, dependencies = {}) {
    this.store = store; this.prehraj = prehraj; this.dataDir = dataDir; this.moviesDir = moviesDir;
    this.showsDir = dependencies.showsDir || moviesDir; this.onEvent = dependencies.onEvent || (() => {});
    this.downloadsDir = join(dataDir, 'downloads');
    this.probe = dependencies.probe || probe; this.fetchMedia = dependencies.fetchMedia || fetchMedia;
    this.connections = Math.max(1, Math.min(4, Math.trunc(Number(dependencies.connections ?? process.env.DOWNLOAD_CONNECTIONS ?? 4)) || 1));
    this.controller = null; this.runningId = null; this.stopping = false; this.timer = null;
  }
  async start() {
    await fs.mkdir(this.downloadsDir, { recursive: true });
    for (const job of this.store.jobs()) if (ACTIVE.includes(job.status)) this.store.updateJob(job.id, { status: 'queued', speed: 0, message: 'Obnoveno po restartu.' });
    this.tick();
  }
  tick() {
    if (this.stopping || this.runningId) return;
    if (this.store.get('paused', false)) { this.schedule(); return; }
    const job = this.store.jobs().reverse().find(j => j.status === 'queued' && (!j.retryAt || Date.parse(j.retryAt) <= Date.now()));
    if (job) {
      this.runningId = job.id;
      this.current = this.process(job).catch(() => {}).finally(() => { this.runningId = null; this.controller = null; this.schedule(); });
    } else this.schedule();
  }
  schedule() { if (!this.stopping) { clearTimeout(this.timer); this.timer = setTimeout(() => this.tick(), 1200); this.timer.unref(); } }
  cancel(id) {
    const job = this.store.job(id);
    if (!job || !['queued', ...ACTIVE].includes(job.status)) throw new Error('Úlohu už nelze zrušit.');
    if (['verifying', 'importing'].includes(job.status)) throw new Error('Probíhá kontrola a ukládání. Počkej na dokončení.');
    this.store.updateJob(id, { status: 'cancelled', speed: 0, message: 'Stahování bylo zrušeno.' });
    if (this.runningId === id) this.controller?.abort();
  }
  rootFor(job) { return job.kind === 'episode' ? this.showsDir : this.moviesDir; }
  emit(type, id) { const job = this.store.job(id); if (job) Promise.resolve().then(() => this.onEvent(type, job)).catch(() => {}); }
  async stop() {
    this.stopping = true; clearTimeout(this.timer); this.controller?.abort();
    await this.current;
  }
  async process(job) {
    const controller = this.controller = new AbortController();
    let idleTimer;
    const resetTimeout = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => controller.abort(new Error('Časový limit spojení vypršel.')), 60000); idleTimer.unref(); };
    const part = join(this.downloadsDir, `${job.id}.part`);
    try {
      if (job.publishIntent && job.media) {
        const intent = job.publishIntent;
        const expected = target(this.rootFor(job), job, intent.quality, intent.extension);
        const finalStat = intent.path === expected.file ? await fs.lstat(expected.file).catch(e => { if (e.code !== 'ENOENT') throw e; return null; }) : null;
        if (finalStat) {
          if (finalStat.isSymbolicLink() || !finalStat.isFile() || finalStat.size !== intent.bytes || await fileHash(expected.file) !== intent.hash) throw new Error('Cílový soubor už existuje a nepatří k této úloze. Nebyl přepsán.');
          this.store.updateJob(job.id, { status: 'done', output: expected.file, quality: intent.quality, bytes: intent.bytes, total: intent.bytes, speed: 0, completedAt: new Date().toISOString(), message: 'Uložení bylo obnoveno po restartu.' });
          await fs.unlink(part).catch(() => {});
          await fs.unlink(join(expected.folder, `.filmovna-${job.id}.ready`)).catch(() => {});
          const refresh = await refreshJellyfin(this.store);
          this.store.updateJob(job.id, { refreshed: refresh.refreshed, message: refresh.message }); this.emit('done', job.id); return;
        }
      }
      this.store.updateJob(job.id, { status: 'resolving', message: '', speed: 0, attempts: (job.attempts || 0) + 1 });
      resetTimeout();
      await checkSpace(this.downloadsDir);
      await checkSpace(this.rootFor(job));
      const url = await this.prehraj.resolve(job.source.url, controller.signal);
      if (controller.signal.aborted) throw new Error('Spojení bylo přerušeno.');
      const stat = await fs.stat(part).catch(() => null);
      let offset = stat?.size || 0;
      const validator = job.etag && !job.etag.startsWith('W/') ? job.etag : job.lastModified;
      if (!validator) offset = 0;
      const headers = { 'Accept-Encoding': 'identity', Referer: 'https://prehraj.to/' };
      if (offset) { headers.Range = `bytes=${offset}-`; headers['If-Range'] = validator; }
      let response = await this.fetchMedia(url, { headers, signal: controller.signal });
      if (response.status === 416 && offset) {
        await response.body?.cancel(); offset = 0; delete headers.Range; delete headers['If-Range'];
        response = await this.fetchMedia(url, { headers, signal: controller.signal });
      }
      if (![200, 206].includes(response.status)) {
        await response.body?.cancel(); throw new Error(`Server odmítl stahování (HTTP ${response.status}). Zkontroluj Premium nebo opakuj úlohu.`);
      }
      const range = response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
      if (response.status === 206 && (!offset || !range || Number(range[1]) !== offset || Number(range[2]) < offset || Number(range[3]) <= Number(range[2]) || (job.total && Number(range[3]) !== job.total))) {
        await response.body?.cancel(); throw fromStart('Server vrátil nesprávný rozsah dat.');
      }
      if (response.status === 200) offset = 0;
      if (response.status === 206 && ((job.etag && response.headers.get('etag') && job.etag !== response.headers.get('etag')) || (!job.etag && job.lastModified && response.headers.get('last-modified') && job.lastModified !== response.headers.get('last-modified')))) {
        await response.body?.cancel(); throw fromStart('Soubor na serveru se změnil.');
      }
      if (response.headers.get('content-encoding') && response.headers.get('content-encoding') !== 'identity') { await response.body?.cancel(); throw fromStart('Server vrátil neočekávaně zakódovaný přenos.'); }
      const length = Number(response.headers.get('content-length')) || 0;
      const total = range && offset ? Number(range[3]) : length;
      if (/text\/|json|html/i.test(response.headers.get('content-type') || '')) { await response.body?.cancel(); throw new Error('Server místo videa vrátil stránku. Obnov přihlášení k Přehraj.to.'); }
      if (!response.body) throw new Error('Server neposlal obsah souboru.');
      await checkSpace(this.downloadsDir, Math.max(0, total - offset));
      await checkSpace(this.rootFor(job), total);
      const disposition = response.headers.get('content-disposition') || '';
      const originalExtension = (disposition.match(/filename\*?=[^;]*?\.([a-z0-9]{2,4})(?:["';]|$)/i)?.[1] || extname(new URL(url).pathname).slice(1)).toLowerCase();
      this.store.updateJob(job.id, { status: 'downloading', bytes: offset, total, etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified'), originalExtension, connections: 1 });
      const hash = createHash('sha256');
      if (offset) for await (const chunk of createReadStream(part)) hash.update(chunk);
      const handle = await fs.open(part, offset ? 'a' : 'w');
      let bytes = offset; let last = Date.now(); let lastBytes = bytes; let lastSpace = bytes;
      try {
        for await (const chunk of mediaChunks(url, response, {offset, total, headers, signal:controller.signal, connections:this.connections, onActivity:resetTimeout, onParallel:connections => this.store.updateJob(job.id, {connections})}, this.fetchMedia)) {
          if (controller.signal.aborted) throw new Error('Spojení bylo přerušeno.');
          resetTimeout();
          await handle.writeFile(chunk); hash.update(chunk); bytes += chunk.length;
          if (Date.now() - last > 600) {
            this.store.updateJob(job.id, { bytes, speed: Math.round((bytes - lastBytes) * 1000 / (Date.now() - last)) });
            last = Date.now(); lastBytes = bytes;
          }
          if (bytes - lastSpace > 16 * 1024 * 1024) { await checkSpace(this.downloadsDir); lastSpace = bytes; }
        }
        await handle.sync();
      } finally { await handle.close(); }
      clearTimeout(idleTimer);
      if (controller.signal.aborted) throw new Error('Spojení bylo přerušeno.');
      if (total && bytes !== total) throw new Error('Stažení není kompletní. Úlohu lze opakovat.');
      const contentHash = hash.digest('hex');
      this.store.updateJob(job.id, { status: 'verifying', bytes, total: bytes, speed: 0, contentHash, message: 'Kontroluji video a rozlišení.' });
      const media = await this.probe(part);
      let check = null; try { check = inspectMedia(media, job); } catch { /* kontrola je jen informativní */ }
      this.store.updateJob(job.id, { status: 'importing', media, check, message: job.kind === 'episode' ? 'Ukládám díl do knihovny.' : 'Ukládám film do knihovny.' });
      const output = await importMovie(this.rootFor(job), part, { ...job, originalExtension, contentHash }, media, intent => this.store.updateJob(job.id, { publishIntent: intent }));
      this.store.updateJob(job.id, { status: 'done', output: output.path, quality: output.quality, completedAt: new Date().toISOString(), message: job.kind === 'episode' ? 'Díl je uložen.' : 'Film je uložen.', media, check });
      await fs.unlink(output.staging).catch(() => {});
      await fs.unlink(part).catch(() => {});
      const refresh = await refreshJellyfin(this.store);
      this.store.updateJob(job.id, { refreshed: refresh.refreshed, message: refresh.message });
      this.emit('done', job.id);
    } catch (err) {
      const latest = this.store.job(job.id);
      if (latest?.status === 'cancelled' || latest?.status === 'done') return;
      if (this.stopping) { this.store.updateJob(job.id, { status: 'queued', speed: 0, message: 'Čeká na další spuštění.' }); return; }
      const attempts = latest?.attempts || 1;
      const transient = err instanceof TypeError || ['AbortError', 'TimeoutError'].includes(err.name) || controller.signal.aborted;
      const message = transient ? 'Spojení se přerušilo. Zkusím stahování znovu.' : err.code === 'ENOSPC' ? 'Disk je plný. Uvolni místo a opakuj úlohu.' : err.code === 'EACCES' ? 'Aplikace nemá oprávnění zapisovat do složky.' : err.code === 'ENOENT' ? 'Cílová složka neexistuje. Ověř připojení disku.' : (err.message || 'Stažení selhalo.');
      const retry = transient && attempts < 3;
      this.store.updateJob(job.id, { status: retry ? 'queued' : 'failed', speed: 0, message, retryAt: retry ? new Date(Date.now() + attempts * 15000).toISOString() : null, restart: !!err.restart });
      if (!retry) this.emit('failed', job.id);
    } finally { clearTimeout(idleTimer); }
  }
}
