import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/storage.js';
import {Discovery,fromSeerr,interleave,slimPage} from '../server/discovery.js';
import {SeerrClient} from '../server/seerr.js';
import {createApp} from '../server/index.js';

const movie=(id,extra={})=>({tmdbId:id,title:`Film ${id}`,year:2020,genreIds:[1],rating:7,voteCount:200,releaseDate:'2020-01-01',...extra});
const candidate=(id,extra={},references=[])=>({movie:movie(id,extra),references});
async function fixture(t){const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-discovery-'));const store=new Store(dir);t.after(async()=>{store.close();await fs.rm(dir,{recursive:true,force:true});});return store;}
const seerrItem=(id,extra={})=>({id,mediaType:'movie',title:`Seerr ${id}`,originalTitle:`Orig ${id}`,releaseDate:'2020-05-01',genreIds:[18],voteAverage:7.5,voteCount:300,popularity:10,posterPath:`/p${id}.jpg`,overview:'Popis',adult:false,...extra});
test('Seerr result maps to a Filmovna movie with Czech genre names',()=>{
  const m=fromSeerr(seerrItem(5),{18:'Drama'});
  assert.deepEqual({id:m.tmdbId,title:m.title,year:m.year,poster:m.poster,genres:m.genreNames,rating:m.rating,runtime:m.runtime},{id:5,title:'Seerr 5',year:2020,poster:'https://image.tmdb.org/t/p/w342/p5.jpg',genres:['Drama'],rating:7.5,runtime:null});
});
test('cached Seerr pages keep only what tips need, including the Seerr status',()=>{
  const page=slimPage({page:1,results:[{...seerrItem(1),backdropPath:'/b.jpg',mediaInfo:{status:5,requests:[{id:1}],downloadStatus:[]}}]});
  assert.deepEqual(page.results[0].mediaInfo,{status:5});assert.equal(page.results[0].backdropPath,undefined);assert.equal(page.results[0].title,'Seerr 1');
  assert.deepEqual(slimPage(null),{results:[]});
});
test('interleave alternates Seerr sources and skips known, chosen, future, adult and non-movie titles',()=>{
  const pools=[
    {reason:'A',items:[seerrItem(1),seerrItem(2),seerrItem(3)]},
    {reason:'B',items:[seerrItem(1),seerrItem(10,{mediaType:'tv'}),seerrItem(11,{mediaType:'person'}),seerrItem(12,{adult:true}),seerrItem(13,{releaseDate:'2099-01-01'}),seerrItem(14,{releaseDate:''}),seerrItem(15,{mediaInfo:{status:5}}),seerrItem(16,{mediaInfo:{status:3}}),seerrItem(17,{mediaInfo:{status:7}}),seerrItem(18)]},
  ];
  const result=interleave(pools,new Set([2]),'2026-12-07');
  assert.deepEqual(result.map(r=>[r.item.id,r.reason]),[[1,'A'],[17,'B'],[3,'A'],[18,'B']]);
});
function fakeSeerr(calls,data={}){
  return {configured:()=>true,genres:async()=>{calls.push('genres');return [{id:18,name:'Drama'}];},
    recommendations:async(id,page)=>{calls.push(`recs:${id}:${page}`);return {results:data.recs?.[id]||[]};},
    discover:async(kind,page)=>{calls.push(`${kind}:${page}`);if(data.fail?.includes(kind))throw new Error('Seerr neodpovídá.');return {results:data[kind]||[]};}};
}
test('feed comes from Seerr only: recommendations for saved films, trending, popular; cached until refresh',async t=>{
  const store=await fixture(t);store.savePreference(movie(10,{title:'Počátek'}),'saved');store.savePreference(movie(20),'dismissed');
  const calls=[];let tmdbCalls=0;
  const tmdb={movie:async id=>{tmdbCalls++;return {...movie(id),title:`Český ${id}`,genreNames:['Drama'],runtime:120};}};
  const discovery=new Discovery(store,tmdb,fakeSeerr(calls,{recs:{10:[seerrItem(1),seerrItem(20)]},trending:[seerrItem(2),seerrItem(10)],popular:[seerrItem(3)]}));
  let feed=await discovery.feed();
  assert.deepEqual(feed.movies.map(m=>m.tmdbId),[1,2,3]);assert.equal(feed.source,'seerr');assert.equal(feed.personalized,true);assert.equal(feed.library,null);
  assert.equal(feed.movies[0].reason,'Podobné jako Počátek · Seerr');assert.equal(feed.movies[1].reason,'Teď frčí · Seerr');assert.equal(feed.movies[2].reason,'Oblíbené · Seerr');
  assert.equal(feed.movies[0].title,'Seerr 1','bez TMDB tokenu zůstane název ze Seerru');assert.equal(tmdbCalls,0);
  store.setSecret('tmdbToken','fixture');
  const before=calls.length;feed=await discovery.feed();assert.equal(calls.length,before,'Seerr je v mezipaměti');
  assert.equal(feed.movies[0].title,'Český 1');assert.equal(feed.movies[0].runtime,120);
  await discovery.feed(1,true);assert.ok(calls.length>before,'Obnovit tipy se ptá Seerru znovu');
});
test('single lists: trending/popular take two Seerr pages, upcoming keeps future films with their release date',async t=>{
  const store=await fixture(t);store.savePreference(movie(10),'saved');const calls=[];
  const seerr=fakeSeerr(calls,{trending:[seerrItem(1),seerrItem(2)],upcoming:[seerrItem(5,{releaseDate:'2099-03-04'}),seerrItem(6,{releaseDate:'2099-01-01',mediaInfo:{status:2}})]});
  const discovery=new Discovery(store,{},seerr);
  const trending=await discovery.feed(2,false,'trending');
  assert.deepEqual(calls.filter(c=>c.startsWith('trending')),['trending:3','trending:4']);assert.ok(!calls.some(c=>c.startsWith('recs')),'jen trendy, bez doporučení');
  assert.deepEqual(trending.movies.map(m=>[m.tmdbId,m.reason]),[[1,'Teď frčí · Seerr'],[2,'Teď frčí · Seerr']]);assert.equal(trending.kind,'trending');assert.equal(trending.personalized,false);
  const upcoming=await discovery.feed(1,false,'upcoming');
  assert.deepEqual(upcoming.movies.map(m=>m.tmdbId),[5]);assert.equal(upcoming.movies[0].reason,'Vyjde 4. 3. 2099 · Seerr');
  assert.equal((await discovery.feed(1,false,'mix')).movies.some(m=>m.tmdbId===5),false,'v mixu budoucí filmy nejsou');
  await assert.rejects(discovery.feed(1,false,'horor'),/druh/);
});
test('feed without Seerr asks to connect it; partial Seerr failure keeps the rest',async t=>{
  const store=await fixture(t);
  await assert.rejects(new Discovery(store,{},{configured:()=>false}).feed(),/Seerr/);
  await assert.rejects(new Discovery(store,{},null).feed(),/Seerr/);
  const calls=[];const feed=await new Discovery(store,{},fakeSeerr(calls,{fail:['trending'],popular:[seerrItem(3)]})).feed();
  assert.deepEqual(feed.movies.map(m=>m.tmdbId),[3]);assert.equal(feed.personalized,false);assert.match(feed.warning,/Seerru/);
  await assert.rejects(new Discovery(store,{},fakeSeerr([],{fail:['trending','popular']})).feed(1,true),/neodpovídá/);
});
test('Seerr client requests a movie, treats an existing request as done and cancels only open requests',async t=>{
  const store=await fixture(t);store.set('config',{seerrUrl:'http://seerr:5055/'});store.setSecret('seerrApiKey','fixture-key');
  const seen=[];
  const client=new SeerrClient(store,async(url,options)=>{
    seen.push(`${options.method} ${new URL(url).pathname}`);assert.equal(options.headers['X-Api-Key'],'fixture-key');
    if(options.method==='POST'){const body=JSON.parse(options.body);assert.deepEqual(body,{mediaType:'movie',mediaId:body.mediaId});return body.mediaId===9?Response.json({message:'Request for this media already exists.'},{status:409}):Response.json({id:44},{status:201});}
    if(options.method==='DELETE')return new Response(null,{status:204});
    const id=Number(new URL(url).pathname.split('/').pop());
    return Response.json({mediaInfo:id===8?{status:5,requests:[{id:1,status:2}]}:{status:3,requests:[{id:2,status:2},{id:3,status:3},{id:4,status:1}]}});
  });
  assert.equal((await client.requestMovie(7)).id,44);assert.equal(await client.requestMovie(9),null);
  assert.equal(await client.cancelMovie(8),0,'dostupný film se nechá být');
  assert.equal(await client.cancelMovie(7),2);
  assert.deepEqual(seen.filter(x=>x.startsWith('DELETE')),['DELETE /api/v1/request/2','DELETE /api/v1/request/4']);
});
test('saving to Chci vidět creates a Seerr request, removing cancels it, and Seerr outages never block the choice',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'filmovna-seerr-link-'));const seen=[];let down=false;
  const app=await createApp({dataDir:join(dir,'data'),moviesDir:dir,worker:false,integrations:false,discovery:{movie:async id=>movie(id),feed:async()=>({movies:[]})},seerrFetcher:async(url,options)=>{
    if(down)throw new TypeError('fetch failed');seen.push(`${options.method} ${new URL(url).pathname}`);
    if(options.method==='POST')return Response.json({id:70},{status:201});
    if(options.method==='DELETE')return new Response(null,{status:204});
    return Response.json({mediaInfo:{status:3,requests:[{id:70,status:2}]}});
  }});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${app.server.address().port}/api`;
  t.after(async()=>{app.server.closeAllConnections();await app.close();await fs.rm(dir,{recursive:true,force:true});});
  const login=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json','x-filmovna':'1'},body:JSON.stringify({password:'seerr-link-password'})});
  const headers={cookie:login.headers.get('set-cookie').split(';')[0],'content-type':'application/json','x-filmovna':'1'};
  const post=body=>fetch(base+'/preferences',{method:'POST',headers,body:JSON.stringify(body)}).then(r=>r.json());
  assert.equal((await post({tmdbId:5,status:'saved'})).seerr,null,'bez Seerru se nic neposílá');
  await fetch(base+'/config',{method:'PATCH',headers,body:JSON.stringify({seerrUrl:'http://seerr:5055',seerrApiKey:'fixture-key'})});
  assert.equal((await (await fetch(base+'/state',{headers})).json()).services.seerr,true);
  assert.deepEqual((await post({tmdbId:7,status:'saved'})).seerr,{requested:true});assert.deepEqual(seen,['POST /api/v1/request']);
  assert.ok(app.store.seerrRequest('http://seerr:5055',70),'požadavek je potvrzený, synchronizace ho znovu nevrátí');
  assert.deepEqual((await post({tmdbId:7,status:'saved'})).seerr,null,'opakované uložení nic nezakládá');
  assert.deepEqual((await (await fetch(base+'/preferences/7',{method:'DELETE',headers})).json()).seerr,{cancelled:1});
  assert.deepEqual(seen.slice(1),['GET /api/v1/movie/7','DELETE /api/v1/request/70']);
  await post({tmdbId:8,status:'dismissed'});assert.equal(seen.length,3,'Nezajímá u neuloženého filmu Seerr neruší');
  down=true;const offline=await post({tmdbId:9,status:'saved'});
  assert.equal(offline.preference.status,'saved');assert.match(offline.seerr.error,/Seerr/);
});
test('preferences persist and support status changes and removal without touching download jobs',async t=>{
  const store=await fixture(t);store.saveJob({id:'existing',status:'done'});store.savePreference(movie(1),'saved');store.savePreference(movie(1),'dismissed');
  assert.equal(store.preferences().length,1);assert.equal(store.preferences()[0].status,'dismissed');
  store.removePreference(1);assert.equal(store.preferences().length,0);assert.equal(store.jobs().length,1);
  assert.throws(()=>store.savePreference(movie(0),'saved'));assert.throws(()=>store.savePreference(movie(1),'deleted'));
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
  assert.equal((await fetch(base+'/discovery?druh=horor',{headers})).status,400);
  await post({tmdbId:7,status:'dismissed'});assert.equal((await (await fetch(base+'/preferences',{headers})).json()).preferences[0].status,'dismissed');
  assert.equal((await fetch(base+'/preferences/7',{method:'DELETE',headers})).status,200);assert.equal((await (await fetch(base+'/preferences',{headers})).json()).preferences.length,0);
});
