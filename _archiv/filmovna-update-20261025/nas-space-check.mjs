import {Store} from '/app/server/storage.js';
import {Worker} from '/app/server/worker.js';
import {promises as fs} from 'node:fs';
import {randomUUID} from 'node:crypto';
const sd=await fs.statfs('/data'); const usb=await fs.statfs('/data/downloads');
const freeSd=sd.bavail*sd.bsize; const freeUsb=usb.bavail*usb.bsize;
const declared=freeSd+1024**3;
if (freeUsb < declared+256*1024**2) throw Error('Not enough USB space for the simulated size check');
const root=await fs.mkdtemp('/data/downloads/.space-check-');
const store=new Store(root); const id=randomUUID();
try {
 const job={id,status:'queued',source:{title:'Space check',url:'https://prehraj.to/test/596a585a36979'},movie:{title:'Space check',year:2008,tmdbId:10378},attempts:0};
 store.saveJob(job);
 const worker=new Worker(store,{resolve:async()=>'https://test.premiumcdn.net/test.mp4'},'/data','/movies',{fetchMedia:async()=>new Response('x',{headers:{'content-length':String(declared),'content-type':'video/mp4'}})});
 await worker.process(job);
 const result=store.job(id);
 if(result.status!=='failed'||!result.message.includes('není kompletní')) throw Error('Unexpected check result: '+result.message);
 console.log(JSON.stringify({largeFileSpaceCheck:'PASS: uses USB rather than system card',simulatedSize:declared,actualBytesWritten:1,freeSystem:freeSd,freeUsb}));
} finally {
 store.close(); await fs.unlink('/data/downloads/'+id+'.part').catch(e=>{if(e.code!=='ENOENT')throw e;});
 await fs.rm(root,{recursive:true,force:true});
}
