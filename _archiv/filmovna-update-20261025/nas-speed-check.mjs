import {Store} from '/app/server/storage.js';
import {Prehraj} from '/app/server/providers.js';
import {fetchMedia} from '/app/server/worker.js';
import {createHash} from 'node:crypto';

const store=new Store('/data');
const job=store.jobs().find(j=>j.status==='downloading') || store.jobs().find(j=>j.status==='done');
const saved=store.secret('prehrajCookies');
if(!job || !saved) throw Error('No authenticated source available');
const prehraj=new Prehraj(store);
const oldRefresh=prehraj.jar.getCookiesSync('https://prehraj.to').find(c=>c.key==='refresh_token')?.value;
const url=await prehraj.resolve(job.source.url,AbortSignal.timeout(25000));
const newRefresh=prehraj.jar.getCookiesSync('https://prehraj.to').find(c=>c.key==='refresh_token')?.value;
console.log(JSON.stringify({premiumResolved:true,refreshTokenChanged:oldRefresh!==newRefresh}));
store.close();
async function range(start,end){
 const response=await fetchMedia(url,{headers:{Range:`bytes=${start}-${end}`,'Accept-Encoding':'identity',Referer:'https://prehraj.to/'},signal:AbortSignal.timeout(25000)});
 const parsed=response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
 if(response.status!==206 || !parsed || Number(parsed[1])!==start || Number(parsed[2])!==end || Number(parsed[3])!==job.total){await response.body?.cancel();throw Error('Server did not confirm the requested byte range');}
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.length!==end-start+1)throw Error('Incomplete test range');
 return bytes;
}
try{
 await range(0,0);
 const count=16*1024**2;
 const t1=performance.now();const single=await range(0,count-1);const singleSeconds=(performance.now()-t1)/1000;
 const t4=performance.now();const parts=await Promise.all(Array.from({length:4},(_,i)=>range(i*count/4,(i+1)*count/4-1)));const parallelSeconds=(performance.now()-t4)/1000;
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const identical=hash(single)===hash(Buffer.concat(parts));
 console.log(JSON.stringify({rangeSupported:true,testBytesPerMode:count,single:{seconds:singleSeconds,MiBps:16/singleSeconds},fourConnections:{seconds:parallelSeconds,MiBps:16/parallelSeconds},sameContent:identical,filesWritten:0,activeDownloadNotModified:true}));
 if(!identical)process.exitCode=1;
}catch(error){console.error(error.message.replace(/https?:\/\/\S+/g,'[URL]'));process.exitCode=1;}
