import { Store } from '/app/server/storage.js';
import { Prehraj, Tmdb, refreshJellyfin, jellyfinHeaders } from '/app/server/providers.js';
import { Worker } from '/app/server/worker.js';
import { promises as fs } from 'node:fs';
import { join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
const main = new Store('/data');
let temp, scratch, output;
try {
  const config = main.get('config', {});
  const info = await fetch(config.jellyfinUrl + '/System/Info', { headers: jellyfinHeaders(main.secret('jellyfinKey')), signal: AbortSignal.timeout(15000) });
  console.log(JSON.stringify({ jellyfinStatus: info.status, version: info.ok ? (await info.json()).Version : null }));
  if (!info.ok) throw new Error('Jellyfin connection failed');
  const prehraj = new Prehraj(main);
  const results = (await prehraj.search('Big Buck Bunny')).results;
  console.log(JSON.stringify({ searchResults: results.length, samples: results.map(({title,size,duration})=>({title,size,duration})) }));
  const source = results.find(r => /10\s*s|10sec|10 sec/i.test(r.title) && /kB|KB|KiB/i.test(r.size));
  if (!source) throw new Error('No small public test video found; no download started');
  const movie = await new Tmdb(main).movie(10378);
  if (movie.year !== 2008 || !/buck bunny/i.test(movie.originalTitle || movie.title)) throw new Error('Test movie metadata mismatch');
  scratch = await fs.mkdtemp('/data/downloads/.smoke-');
  output = await fs.mkdtemp('/movies/.filmovna-check-');
  await fs.mkdir(join(scratch, 'downloads'));
  temp = new Store(scratch);
  const job = {id:randomUUID(),status:'queued',movie,source,bytes:0,total:0,attempts:0};
  temp.saveJob(job);
  const worker = new Worker(temp, prehraj, scratch, output);
  await worker.process(job);
  const done = temp.job(job.id);
  console.log(JSON.stringify({download:done.status,message:done.message,bytes:done.bytes,quality:done.quality,folder:done.output ? basename(join(done.output, '..')):null,file:done.output ? basename(done.output):null,media:done.media}));
  if (done.status !== 'done') throw new Error('Test download failed: '+ done.message);
  console.log(JSON.stringify({refresh:await refreshJellyfin(main)}));
} catch (error) {
  console.error(error.message.replace(/https?:\/\/\S+/g, '[URL]')); process.exitCode = 1;
} finally {
  temp?.close(); main.close();
  if (scratch?.startsWith('/data/downloads/.smoke-')) await fs.rm(scratch,{recursive:true,force:true});
  if (output?.startsWith('/movies/.filmovna-check-')) await fs.rm(output,{recursive:true,force:true});
}
