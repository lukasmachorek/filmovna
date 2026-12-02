import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/storage.js';
import {SeerrSync,seerrUrl} from '../server/seerr.js';
import {createApp} from '../server/index.js';

const movie=id=>({tmdbId:id,title:'Film '+id,year:2020});
const request=(id,extra={})=>({id,type:'movie',status:2,media:{tmdbId:id},createdAt:'2026-10-26T00:00:00Z',...extra});
async function fixture(t) {
 const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-seerr-'));
 const store=new Store(dir);store.testDirectory=dir;store.set('config',{seerrUrl:'http://seerr:5055'});store.setSecret('seerrApiKey','private-fixture-key');
 t.after(async()=>{store.close();await fs.rm(dir,{recursive:true,force:true});});return store;
}
test('Seerr URL supports base paths and rejects credentials, parameters and non-HTTP schemes',()=>{
 assert.equal(seerrUrl('http://nas:5055/'),'http://nas:5055');assert.equal(seerrUrl('https://nas/seerr/'),'https://nas/seerr');
 for(const url of ['ftp://nas','http://user:pass@nas','http://nas?key=secret','http://nas/#x','bad'])assert.throws(()=>seerrUrl(url));
});
test('only approved movie requests become saved preferences, without starting downloads',async t=>{
 const store=await fixture(t);store.saveJob({id:'existing',status:'done'});
 const sync=new SeerrSync(store,{movie:async id=>movie(id)},{fetcher:async(url,options)=>{
  const parsed=new URL(url);assert.equal(parsed.searchParams.get('filter'),'approved');assert.equal(parsed.searchParams.get('mediaType'),'movie');
  assert.equal(options.headers['X-Api-Key'],'private-fixture-key');assert.equal(options.redirect,'manual');
  return Response.json({results:[request(1),request(2,{status:1}),request(3,{status:3}),request(4,{type:'tv'}),request(5,{media:{tmdbId:0}})]});
 }});
 assert.deepEqual(await sync.sync(),{imported:1});assert.deepEqual(store.preferences().map(p=>p.movie.tmdbId),[1]);assert.equal(store.preferences()[0].status,'saved');assert.equal(store.jobs().length,1);
 assert.equal(sync.status().imported,1);assert.equal(sync.status().error,'');assert.ok(sync.status().lastSync);
});
test('durable receipts prevent duplicate imports and resurrection after removal or restart',async t=>{
 const store=await fixture(t);const fetcher=async()=>Response.json({results:[request(1),request(2)]});
 store.savePreference(movie(2),'dismissed');
 const sync=new SeerrSync(store,{movie:async id=>movie(id)},{fetcher});await sync.sync();
 store.removePreference(1);store.savePreference(movie(2),'dismissed');
 const reopened=new Store(store.testDirectory);
 const restarted=new SeerrSync(reopened,{movie:async()=>{throw Error('metadata must not be requested again');}},{fetcher});
 try {assert.deepEqual(await restarted.sync(),{imported:0});assert.equal(store.preferences().length,1);assert.equal(store.preferences()[0].status,'dismissed');} finally {reopened.close();}
});
test('receipt and preference commit atomically, preserve existing saved timestamps, and separate Seerr sources',async t=>{
 const store=await fixture(t);store.savePreference(movie(7),'saved');const old=store.preferences()[0].updatedAt;
 assert.equal(store.acceptSeerrRequest('one',1,movie(7)),true);assert.equal(store.preferences()[0].updatedAt,old);
 assert.equal(store.acceptSeerrRequest('one',1,movie(7)),false);assert.throws(()=>store.acceptSeerrRequest('one',1,movie(8)));
 assert.equal(store.acceptSeerrRequest('two',1,movie(8)),true);
 const original=store.savePreference;store.savePreference=()=>{throw Error('disk failure');};
 assert.throws(()=>store.acceptSeerrRequest('one',2,movie(9)));assert.equal(store.seerrRequest('one',2),undefined);
 store.savePreference=original;assert.equal(store.acceptSeerrRequest('one',2,movie(9)),true);
});
test('pagination imports all requests once and stops repeated pages',async t=>{
 const store=await fixture(t);let calls=0;
 const sync=new SeerrSync(store,{movie:async id=>movie(id)},{fetcher:async url=>{
  calls++;const skip=Number(new URL(url).searchParams.get('skip'));
  return Response.json({results:skip? [request(101)]:Array.from({length:100},(_,i)=>request(i+1))});
 }});
 assert.equal((await sync.sync()).imported,101);assert.equal(calls,2);assert.equal(store.preferences().length,101);
 calls=0;sync.fetcher=async()=>{calls++;return Response.json({results:Array.from({length:100},(_,i)=>request(i+1))});};
 assert.equal((await sync.sync()).imported,0);assert.equal(calls,2);
});
test('metadata errors retry later without blocking other requests or leaking upstream secrets',async t=>{
 const store=await fixture(t);let broken=true;
 const sync=new SeerrSync(store,{movie:async id=>{if(id===1&&broken)throw Error('token=private-fixture-key');return movie(id);}},{fetcher:async()=>Response.json({results:[request(1),request(2)]})});
 await assert.rejects(sync.sync(),/1 požadavků/);assert.deepEqual(store.preferences().map(p=>p.movie.tmdbId),[2]);assert.ok(!sync.status().error.includes('private'));
 broken=false;assert.equal((await sync.sync()).imported,1);assert.equal(sync.status().imported,2);assert.equal(sync.status().error,'');
 sync.fetcher=async()=>new Response('',{status:403});await assert.rejects(sync.sync(),/HTTP 403/);
 sync.fetcher=async()=>{throw new TypeError('http://secret upstream');};await assert.rejects(sync.sync(),/neodpovídá/);assert.ok(!sync.status().error.includes('secret'));
});
test('single-flight synchronization, optional cutoff, stopping and absent configuration',async t=>{
 const store=await fixture(t);store.set('config',{seerrUrl:'http://seerr:5055',seerrSince:'2026-10-25'});
 let release;const gate=new Promise(r=>release=r);let calls=0;
 const sync=new SeerrSync(store,{movie:async id=>movie(id)},{fetcher:async()=>{calls++;await gate;return Response.json({results:[request(1,{createdAt:'2026-01-01'}),request(2)]});}});
 const one=sync.sync(),two=sync.sync();assert.equal(one,two);release();await one;assert.equal(calls,1);assert.deepEqual(store.preferences().map(p=>p.movie.tmdbId),[2]);
 await sync.stop();assert.equal((await sync.sync()).skipped,true);
 store.set('config',{});assert.equal((await new SeerrSync(store,{}).sync()).skipped,true);
});
test('Seerr API requires session and CSRF, encrypts its key and exposes only safe status',async t=>{
 const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-seerr-api-'));
 const app=await createApp({dataDir:join(dir,'data'),moviesDir:dir,worker:false,integrations:false,discovery:{movie:async id=>movie(id)},seerrFetcher:async()=>Response.json({results:[request(1)]})});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port+'/api';
 t.after(async()=>{app.server.closeAllConnections();await app.close();await fs.rm(dir,{recursive:true,force:true});});
 assert.equal((await fetch(base+'/seerr/status')).status,401);
 const login=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json','x-filmovna':'1'},body:JSON.stringify({password:'seerr-test-password'})});
 const headers={cookie:login.headers.get('set-cookie').split(';')[0],'content-type':'application/json','x-filmovna':'1'};
 assert.equal((await fetch(base+'/config',{method:'PATCH',headers,body:JSON.stringify({seerrUrl:'http://seerr:5055',seerrApiKey:'private-fixture-key'})})).status,200);
 assert.ok(!app.store.get('seerrApiKey').includes('private-fixture-key'));assert.equal(app.store.secret('seerrApiKey'),'private-fixture-key');
 assert.equal((await fetch(base+'/seerr/sync',{method:'POST',headers:{cookie:headers.cookie}})).status,403);
 assert.equal((await fetch(base+'/seerr/sync',{method:'POST',headers})).status,200);
 assert.equal((await (await fetch(base+'/seerr/status',{headers})).json()).imported,1);
 assert.ok(!(await (await fetch(base+'/state',{headers})).text()).includes('private-fixture-key'));assert.equal(app.store.jobs().length,0);
});
