import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/storage.js';
import {Discovery,jellyfinMovies,rankMovies} from '../server/discovery.js';
import {createApp} from '../server/index.js';

const movie=(id,extra={})=>({tmdbId:id,title:`Film ${id}`,year:2020,genreIds:[1],rating:7,voteCount:200,releaseDate:'2020-01-01',...extra});
const candidate=(id,extra={},references=[])=>({movie:movie(id,extra),references});
async function fixture(t){const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-discovery-'));const store=new Store(dir);t.after(async()=>{store.close();await fs.rm(dir,{recursive:true,force:true});});return store;}
test('Jellyfin normalization deduplicates providers case-insensitively and retains unidentified titles',()=>{
  const result=jellyfinMovies([{Type:'Movie',Name:'A',ProviderIds:{Tmdb:'12'},ProductionYear:2020},{Name:'A duplicate',ProviderIds:{tmdb:'12'}},{Name:'B',ProviderIds:{Tmdb:'bad'}},{Type:'Series',Name:'C'}]);
  assert.equal(result.length,2);assert.equal(result[0].tmdbId,12);assert.equal(result[1].tmdbId,null);
});
test('ranking excludes owned, saved, dismissed, future and adult movies, merges duplicate recommendations',()=>{
  const entries=[1,2,3,4,5,6].map(id=>candidate(id));entries.push(candidate(7,{adult:true}),candidate(8,{releaseDate:'2099-01-01'}),candidate(9,{title:'Owned title'}),candidate(6,{},[{title:'Seed',source:'saved',weight:9}]));
  const result=rankMovies(entries,[],[{movie:movie(2),status:'saved'},{movie:movie(3),status:'dismissed'}],[movie(1),movie(99,{title:'Owned title'})]);
  assert.deepEqual(result.map(m=>m.tmdbId).sort(),[4,5,6]);assert.equal(result[0].tmdbId,6);assert.match(result[0].reason,/Seed z uložených/);
});
test('saved genres change ranking and dismissed genres reduce their affinity',()=>{
  const entries=[candidate(1,{genreIds:[1]}),candidate(2,{genreIds:[2]})];
  assert.equal(rankMovies(entries,[{movie:movie(10,{genreIds:[2]}),weight:3}],[],[])[0].tmdbId,2);
  assert.equal(rankMovies(entries,[],[{movie:movie(10,{genreIds:[1]}),status:'dismissed'}],[])[0].tmdbId,2);
});
test('preferences persist and support status changes and removal without touching download jobs',async t=>{
  const store=await fixture(t);store.saveJob({id:'existing',status:'done'});store.savePreference(movie(1),'saved');store.savePreference(movie(1),'dismissed');
  assert.equal(store.preferences().length,1);assert.equal(store.preferences()[0].status,'dismissed');
  store.removePreference(1);assert.equal(store.preferences().length,0);assert.equal(store.jobs().length,1);
  assert.throws(()=>store.savePreference(movie(0),'saved'));assert.throws(()=>store.savePreference(movie(1),'deleted'));
});
test('Jellyfin sync paginates, authenticates, caches and keeps last known library on failure',async t=>{
  const store=await fixture(t);store.set('config',{jellyfinUrl:'http://nas:8096/jellyfin'});store.setSecret('jellyfinKey','fixture-key');let calls=0;
  const discovery=new Discovery(store,{},async(url,options)=>{calls++;assert.match(options.headers.Authorization,/MediaBrowser .*Token="fixture-key"/);const parsed=new URL(url);assert.equal(parsed.pathname,'/jellyfin/Items');const index=Number(parsed.searchParams.get('StartIndex'));return Response.json({Items:Array.from({length:index?1:200},(_,i)=>({Name:`Film ${index+i}`,Type:'Movie',ProviderIds:{Tmdb:String(index+i+1)}})),TotalRecordCount:201});});
  assert.equal((await discovery.library()).movies.length,201);assert.equal(calls,2);await discovery.library();assert.equal(calls,2);
  discovery.fetcher=async()=>{throw new TypeError('fetch failed');};const fallback=await discovery.library(true);assert.equal(fallback.movies.length,201);assert.match(fallback.warning,/poslední načtené/);
});
test('feed combines Jellyfin and saved seeds, excludes prior choices and caches upstream calls',async t=>{
  const store=await fixture(t);store.setSecret('tmdbToken','fixture');store.savePreference(movie(10),'saved');let requests=0;
  const tmdb={movie:async id=>movie(id),format:m=>m,request:async path=>{requests++;if(path==='/genre/movie/list')return {genres:[{id:1,name:'Drama'}]};return {results:[movie(1),movie(10),movie(11)]};}};
  const discovery=new Discovery(store,tmdb);discovery.library=async()=>({movies:[movie(1)],configured:true,syncedAt:'2026-01-01',warning:''});
  const first=await discovery.feed();assert.deepEqual(first.movies.map(m=>m.tmdbId),[11]);assert.match(first.movies[0].reason,/z uložených/);assert.equal(first.library.count,1);assert.equal(first.personalized,true);
  await discovery.feed();assert.equal(requests,4);store.savePreference(movie(11),'dismissed');assert.equal((await discovery.feed()).movies.length,0);
});
test('discovery API protects mutations, validates IDs, stores canonical metadata and reverses choices',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-discovery-api-'));let calls=0;
  const app=await createApp({dataDir:join(dir,'data'),moviesDir:dir,worker:false,discovery:{movie:async id=>{calls++;return movie(id);},feed:async page=>({movies:[movie(7)],page})}});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${app.server.address().port}/api`;
  t.after(async()=>{app.server.closeAllConnections();await app.close();await fs.rm(dir,{recursive:true,force:true});});
  assert.equal((await fetch(base+'/preferences')).status,401);
  let response=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json','x-filmovna':'1'},body:JSON.stringify({password:'discovery-test-password'})});
  const headers={cookie:response.headers.get('set-cookie').split(';')[0],'content-type':'application/json','x-filmovna':'1'};
  const post=body=>fetch(base+'/preferences',{method:'POST',headers,body:JSON.stringify(body)});
  for(const input of [{tmdbId:-1,status:'saved'},{tmdbId:1.2,status:'saved'},{tmdbId:2147483648,status:'saved'},{tmdbId:7,status:'unknown'}])assert.equal((await post(input)).status,400);
  assert.equal(calls,0);
  assert.equal((await fetch(base+'/preferences',{method:'POST',headers:{cookie:headers.cookie,'content-type':'application/json'},body:'{}'})).status,403);
  assert.equal((await post({tmdbId:7,status:'saved',movie:{title:'Forged title'}})).status,200);
  assert.equal((await (await fetch(base+'/preferences',{headers})).json()).preferences[0].movie.title,'Film 7');
  assert.equal((await (await fetch(base+'/metadata?id=7',{headers})).json()).movies[0].tmdbId,7);
  assert.equal((await (await fetch(base+'/discovery?page=100',{headers})).json()).page,5);
  await post({tmdbId:7,status:'dismissed'});assert.equal((await (await fetch(base+'/preferences',{headers})).json()).preferences[0].status,'dismissed');
  assert.equal((await fetch(base+'/preferences/7',{method:'DELETE',headers})).status,200);assert.equal((await (await fetch(base+'/preferences',{headers})).json()).preferences.length,0);
});
