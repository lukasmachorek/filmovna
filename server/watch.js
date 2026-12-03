// Hlídání filmů: pravidelně hledá verze a ozve se (případně rovnou stáhne), až se objeví vhodná.
import { pickBest, bestRules, describeVersion } from './versions.js';

export const WATCH_HOURS = [6, 12, 24];
export function watchHours(config = {}) { return WATCH_HOURS.includes(Number(config.watchHours)) ? Number(config.watchHours) : 12; }
const DUE = ['waiting', 'error'];

export class Watcher {
  constructor({ store, versions, enqueue, notifier, interval = 10 * 60000, perTick = 3 }) {
    this.store = store; this.versions = versions; this.enqueue = enqueue; this.notifier = notifier;
    this.interval = interval; this.perTick = perTick; this.timer = null; this.running = null; this.stopped = false; this.checking = new Set();
  }
  rules() { return bestRules(this.store.get('config', {}).best); }
  start() {
    this.stopped = false;
    for (const w of this.store.watches()) if (w.status === 'checking') this.store.updateWatch(w.tmdbId, { status: 'waiting', message: 'Kontrola se přerušila restartem.' });
    this.timer = setInterval(() => this.tick().catch(() => {}), this.interval); this.timer.unref?.();
    setTimeout(() => this.tick().catch(() => {}), 30000).unref?.();
  }
  async stop() { this.stopped = true; clearInterval(this.timer); await this.running?.catch(() => {}); }
  add(movie, auto) {
    const now = new Date().toISOString(); const previous = this.store.watch(movie.tmdbId);
    return this.store.saveWatch({ ...(previous || {}), tmdbId: movie.tmdbId, movie: { tmdbId: movie.tmdbId, title: movie.title, year: movie.year, poster: movie.poster || null, runtime: movie.runtime || null, originalTitle: movie.originalTitle || '' }, auto: auto === true, status: 'waiting', found: null, jobId: null, message: 'Čeká na první kontrolu.', createdAt: previous?.createdAt || now, updatedAt: now, nextCheck: now, checks: previous?.checks || 0 });
  }
  // Kontroluje postupně a jen pár filmů najednou, ať Přehraj.to nezahltíme.
  tick() {
    if (this.running || this.stopped) return this.running || Promise.resolve();
    const task = (async () => {
      const due = this.store.watches().filter(w => DUE.includes(w.status) && Date.parse(w.nextCheck || 0) <= Date.now()).sort((a, b) => Date.parse(a.nextCheck || 0) - Date.parse(b.nextCheck || 0)).slice(0, this.perTick);
      for (const watch of due) { if (this.stopped) break; await this.check(watch.tmdbId).catch(() => {}); }
    })();
    this.running = task.finally(() => { this.running = null; });
    return this.running;
  }
  async check(id) {
    if (this.checking.has(id)) throw new Error('Tenhle film se právě kontroluje.');
    const watch = this.store.watch(id); if (!watch) throw new Error('Film se nehlídá.');
    this.checking.add(id);
    const hours = watchHours(this.store.get('config', {}));
    const next = () => new Date(Date.now() + hours * 3600000 + Math.round(Math.random() * 20 * 60000)).toISOString();
    try {
      this.store.updateWatch(id, { status: 'checking', message: 'Hledám verze…' });
      const result = await this.versions.find(id);
      const best = pickBest(result.results, this.rules());
      const checkedAt = new Date().toISOString();
      const checks = (watch.checks || 0) + 1;
      if (!best) {
        const closest = result.results[0];
        const message = closest ? `Zatím nic podle pravidel. Nejblíž je ${describeVersion(closest)}.` : 'Na Přehraj.to zatím žádná verze není.';
        return this.store.updateWatch(id, { status: 'waiting', message, checkedAt, checks, nextCheck: next(), closest: closest ? { label: describeVersion(closest), lang: closest.lang } : null });
      }
      const found = { id: best.id, url: best.url, title: best.title, label: describeVersion(best), lang: best.lang, res: best.res, size: best.size };
      const movie = result.movie;
      if (watch.auto) {
        try {
          const job = await this.enqueue({ source: { url: best.url, title: best.title }, movie: { title: movie.title, year: movie.year, tmdbId: movie.tmdbId } });
          await this.notifier?.send('found', { title: `Stahuji: ${movie.title} (${movie.year})`, message: `Hlídaný film se objevil: ${found.label}. Je ve frontě.`, click: best.url });
          return this.store.updateWatch(id, { status: 'queued', found, jobId: job.id, message: `Našel jsem ${found.label} a přidal do fronty.`, checkedAt, checks });
        } catch (err) {
          await this.notifier?.send('found', { title: `Našel jsem: ${movie.title} (${movie.year})`, message: `${found.label}. Do fronty ho přidat nešlo: ${err.message}`, click: best.url });
          return this.store.updateWatch(id, { status: 'found', found, message: `Našel jsem ${found.label}, ale do fronty ho přidat nešlo: ${err.message}`, checkedAt, checks });
        }
      }
      await this.notifier?.send('found', { title: `Našel jsem: ${movie.title} (${movie.year})`, message: `${found.label}. Stáhneš ho ve Filmovně v Uložených → Hlídám.`, click: best.url });
      return this.store.updateWatch(id, { status: 'found', found, message: `Našel jsem ${found.label}.`, checkedAt, checks });
    } catch (err) {
      return this.store.updateWatch(id, { status: 'error', message: err.message || 'Kontrola se nepovedla.', checkedAt: new Date().toISOString(), nextCheck: new Date(Date.now() + 3600000).toISOString() });
    } finally { this.checking.delete(id); }
  }
}
