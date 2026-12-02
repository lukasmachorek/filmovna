import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {mediaChunks} from '../server/transfer.js';
import {Worker} from '../server/worker.js';
import {Store} from '../server/storage.js';

const url='https://test.premiumcdn.net/test.mp4';
const etag='"same-version"';
const payload=Buffer.from('abcdefghijklmnopqrstuvwxyz0123456789');
const original=(data=payload,tag=etag)=>new Response(data,{headers:{etag:tag,'content-length':String(data.length)}});
const options=(extra={})=>({offset:0,total:payload.length,headers:{Referer:'https://prehraj.to/'},connections:4,partSize:4,...extra});
function ranged(data,headers,overrides={}) {
 const [,start,end]=headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number);
 return new Response(data.subarray(start,end+1),{status:206,headers:{etag,'content-range':`bytes ${start}-${end}/${data.length}`,...overrides}});
}
async function collect(stream){const chunks=[];for await(const chunk of stream)chunks.push(chunk);return Buffer.concat(chunks);}

test('parallel ranges complete out of order but yield an identical ordered file with bounded concurrency',async()=>{
 let active=0,peak=0;const calls=[];
 const fetcher=async(_url,{headers})=>{calls.push(headers);active++;peak=Math.max(peak,active);await sleep(headers.Range==='bytes=4-7'?15:1);active--;return ranged(payload,headers);};
 let used=0;
 assert.deepEqual(await collect(mediaChunks(url,original(),options({onParallel:n=>used=n}),fetcher)),payload);
 assert.equal(used,4);assert.equal(peak,4);
 assert.ok(calls.every(h=>h['If-Range']===etag&&h.Referer==='https://prehraj.to/'));
 assert.deepEqual(calls.map(h=>h.Range),['bytes=0-3','bytes=4-7','bytes=8-11','bytes=12-15','bytes=16-19','bytes=20-23','bytes=24-27','bytes=28-31','bytes=32-35']);
});
test('resumed parallel ranges begin at the contiguous saved prefix',async()=>{
 const calls=[];const offset=7;
 const actual=await collect(mediaChunks(url,original(payload.subarray(offset)),options({offset}),async(_url,{headers})=>{calls.push(headers.Range);return ranged(payload,headers);}));
 assert.deepEqual(actual,payload.subarray(offset));assert.equal(calls[0],'bytes=7-10');assert.equal(calls.at(-1),'bytes=35-35');
});
test('servers that ignore ranges or send an invalid first range retain the original stream',async()=>{
 for(const response of [new Response('ignored'),new Response('abcd',{status:206,headers:{etag,'content-range':'bytes 1-4/36'}})]){
   let used=false;
   assert.deepEqual(await collect(mediaChunks(url,original(),options({onParallel:()=>used=true}),async()=>response)),payload);
   assert.equal(used,false);
 }
});
test('weak validators, small files and single-connection mode do not attempt parallel requests',async()=>{
 for(const [response,extra] of [[original(payload,'W/"weak"'),{}],[original(payload,''),{}],[original(),{connections:1}],[original(),{partSize:100}]]){
   assert.deepEqual(await collect(mediaChunks(url,response,options(extra),()=>assert.fail('Unexpected range request'))),payload);
 }
});
test('a changed version after the probe is rejected before yielding mismatched data',async()=>{
 const accepted=[];
 await assert.rejects(async()=>{
  for await(const chunk of mediaChunks(url,original(),options(),async(_url,{headers})=>ranged(payload,headers,headers.Range==='bytes=4-7'?{etag:'"changed"'}:{})))accepted.push(chunk);
 },/Server nepotvrdil/);
 assert.deepEqual(Buffer.concat(accepted),payload.subarray(0,4));
});
test('a truncated later part retains only a contiguous correct prefix',async()=>{
 const accepted=[];
 await assert.rejects(async()=>{
  for await(const chunk of mediaChunks(url,original(),options(),async(_url,{headers})=>headers.Range==='bytes=8-11'?new Response('i',{status:206,headers:{etag,'content-range':'bytes 8-11/36'}}):ranged(payload,headers)))accepted.push(chunk);
 },TypeError);
 assert.deepEqual(Buffer.concat(accepted),payload.subarray(0,8));
});
test('stopping consumption aborts every pending range without unhandled rejections',async()=>{
 let cancelled=0;
 const iterator=mediaChunks(url,original(),options(),async(_url,{headers,signal})=>{
   if(headers.Range==='bytes=0-3')return ranged(payload,headers);
   return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{cancelled++;reject(signal.reason);},{once:true}));
 });
 assert.deepEqual((await iterator.next()).value,payload.subarray(0,4));
 await iterator.return();assert.equal(cancelled,4);
});
test('worker imports a complete file from four connections with the correct checksum',async(t)=>{
 const root=await fs.mkdtemp(join(tmpdir(),'filmovna-parallel-'));
 const data=join(root,'data'),movies=join(root,'movies');await fs.mkdir(join(data,'downloads'),{recursive:true});await fs.mkdir(movies);
 const store=new Store(data);t.after(async()=>{store.close();await fs.rm(root,{recursive:true,force:true});});
 const bytes=Buffer.alloc(20*1024**2);for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
 const job={id:randomUUID(),status:'queued',source:{title:'Public test 1080p WEB-DL',url:'https://prehraj.to/test/596a585a36979'},movie:{title:'Public test',year:2008,tmdbId:10378},bytes:0,total:0,attempts:0};store.saveJob(job);
 const worker=new Worker(store,{resolve:async()=>url},data,movies,{connections:4,probe:async()=>({width:1920,height:1080,resolution:'1080p',extension:'mp4',formats:'mp4'}),fetchMedia:async(_url,{headers})=>headers.Range?ranged(bytes,headers):original(bytes)});
 await worker.process(job);const done=store.job(job.id);
 assert.equal(done.status,'done',done.message);assert.equal(done.connections,4);
 const hash=b=>createHash('sha256').update(b).digest('hex');
 assert.equal(done.contentHash,hash(bytes));assert.equal(hash(await fs.readFile(done.output)),hash(bytes));
});
