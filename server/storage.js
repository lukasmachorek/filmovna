import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

export class Store {
  constructor(dir) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const keyFile = join(dir, 'secret.key');
    if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32), { flag: 'wx', mode: 0o600 });
    this.key = readFileSync(keyFile);
    this.db = new DatabaseSync(join(dir, 'filmovna.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
    this.db.exec("CREATE TABLE IF NOT EXISTS preferences (tmdb_id INTEGER PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('saved','dismissed')), movie TEXT NOT NULL, updated_at TEXT NOT NULL)");
    this.db.exec('CREATE TABLE IF NOT EXISTS watches (tmdb_id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS seerr_requests (source TEXT NOT NULL, request_id INTEGER NOT NULL, tmdb_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(source,request_id))');
    try { chmodSync(join(dir, 'filmovna.sqlite'), 0o600); } catch { /* Bind mounts may not support chmod. */ }
  }
  get(key, fallback = null) {
    const row = this.db.prepare('SELECT value FROM kv WHERE key=?').get(key);
    return row ? JSON.parse(row.value) : fallback;
  }
  set(key, value) {
    this.db.prepare('INSERT INTO kv VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
  }
  seal(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    return Buffer.concat([iv, cipher.update(JSON.stringify(value)), cipher.final(), cipher.getAuthTag()]).toString('base64');
  }
  unseal(value) {
    if (!value) return null;
    const data = Buffer.from(value, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(-16));
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString());
  }
  secret(key) { return this.unseal(this.get(key)); }
  setSecret(key, value) { this.set(key, value == null ? null : this.seal(value)); }
  jobs() { return this.db.prepare('SELECT payload FROM jobs ORDER BY rowid DESC').all().map(row => JSON.parse(row.payload)); }
  job(id) {
    const row = this.db.prepare('SELECT payload FROM jobs WHERE id=?').get(id);
    return row ? JSON.parse(row.payload) : null;
  }
  saveJob(job) {
    this.db.prepare('INSERT INTO jobs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(job.id, JSON.stringify(job));
    return job;
  }
  updateJob(id, patch) {
    const job = this.job(id);
    return job ? this.saveJob({ ...job, ...patch, updatedAt: new Date().toISOString() }) : null;
  }
  removeJob(id) { this.db.prepare('DELETE FROM jobs WHERE id=?').run(id); }
  close() { this.db.close(); }
  // Hlídané filmy: čekají, až se na Přehraj.to objeví verze podle pravidel.
  watches() { return this.db.prepare('SELECT payload FROM watches ORDER BY rowid DESC').all().map(row => JSON.parse(row.payload)); }
  watch(id) { const row = this.db.prepare('SELECT payload FROM watches WHERE tmdb_id=?').get(id); return row ? JSON.parse(row.payload) : null; }
  saveWatch(watch) {
    if (!Number.isSafeInteger(watch.tmdbId) || watch.tmdbId < 1) throw new Error('Neplatné hlídání.');
    this.db.prepare('INSERT INTO watches VALUES (?,?) ON CONFLICT(tmdb_id) DO UPDATE SET payload=excluded.payload').run(watch.tmdbId, JSON.stringify(watch));
    return watch;
  }
  updateWatch(id, patch) { const watch = this.watch(id); return watch ? this.saveWatch({ ...watch, ...patch, updatedAt: new Date().toISOString() }) : null; }
  removeWatch(id) { this.db.prepare('DELETE FROM watches WHERE tmdb_id=?').run(id); }
  preferences() {
    return this.db.prepare('SELECT * FROM preferences ORDER BY updated_at DESC,tmdb_id DESC').all().map(row => ({movie:JSON.parse(row.movie),status:row.status,updatedAt:row.updated_at}));
  }
  savePreference(movie, status) {
    if (!Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1 || !['saved','dismissed'].includes(status)) throw new Error('Neplatná volba filmu.');
    const now = new Date().toISOString();
    this.db.prepare('INSERT INTO preferences VALUES (?,?,?,?) ON CONFLICT(tmdb_id) DO UPDATE SET status=excluded.status,movie=excluded.movie,updated_at=excluded.updated_at').run(movie.tmdbId,status,JSON.stringify(movie),now);
    return {movie,status,updatedAt:now};
  }
  preference(id) {
    const row = this.db.prepare('SELECT * FROM preferences WHERE tmdb_id=?').get(id);
    return row ? {movie:JSON.parse(row.movie),status:row.status,updatedAt:row.updated_at} : null;
  }
  removePreference(id) { this.db.prepare('DELETE FROM preferences WHERE tmdb_id=?').run(id); }
  seerrRequest(source, id) { return this.db.prepare('SELECT tmdb_id FROM seerr_requests WHERE source=? AND request_id=?').get(source, id); }
  acceptSeerrRequest(source, id, movie) {
    if (!source || !Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1) throw new Error('Neplatný požadavek Seerru.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.seerrRequest(source, id);
      if (previous) {
        if (previous.tmdb_id !== movie.tmdbId) throw new Error('Seerr změnil film u již přijatého požadavku.');
        this.db.exec('COMMIT'); return false;
      }
      const preference = this.db.prepare('SELECT status FROM preferences WHERE tmdb_id=?').get(movie.tmdbId);
      if (preference?.status !== 'saved') this.savePreference(movie, 'saved');
      this.db.prepare('INSERT INTO seerr_requests VALUES (?,?,?,?)').run(source, id, movie.tmdbId, new Date().toISOString());
      this.db.exec('COMMIT'); return true;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}
